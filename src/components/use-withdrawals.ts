"use client";
import { useCallback, useEffect, useState } from "react";
import { creditBalance, parsePortfolio, portfolioKey } from "@/domain/dtf-portfolio";
import { WITHDRAWALS_KEY, isClaimable, parseWithdrawals, settleOverdue, startProcessingBatch, type SettledBy, type WithdrawalRequest } from "@/domain/withdrawals";

/** Same-tab change signals (the `storage` event only fires in other tabs). */
export const WITHDRAWALS_EVENT = "fm:withdrawals";
export const PORTFOLIO_EVENT = "fm:portfolio";

const read = () => {
  try {
    return parseWithdrawals(localStorage.getItem(WITHDRAWALS_KEY));
  } catch {
    return [];
  }
};

function write(requests: WithdrawalRequest[]) {
  localStorage.setItem(WITHDRAWALS_KEY, JSON.stringify(requests));
  window.dispatchEvent(new Event(WITHDRAWALS_EVENT));
}

/** Pays a claimed request into the LP's wallet balance, once. Sample requests have no wallet to pay. */
function credit(request: WithdrawalRequest) {
  if (request.credited || request.sample) return false;
  try {
    const key = portfolioKey(`wallet:${request.lp}`);
    const next = creditBalance(parsePortfolio(localStorage.getItem(key)), request.asset, request.netUsd);
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(PORTFOLIO_EVENT, { detail: { key } }));
    return true;
  } catch {
    return false;
  }
}

/** Settles overdue requests (completed by the protocol): they become ready for the LP to claim. Returns the stored list. */
function settle(now: number) {
  const { next, settled } = settleOverdue(read(), now);
  if (!settled.length) return next;
  try {
    write(next);
  } catch {
    /* storage blocked: shown as settled, retried next time */
  }
  return next;
}

/**
 * Every withdrawal request in this browser (preview data), kept in sync across tabs and pages.
 * Overdue Standard requests are completed by the protocol as soon as anyone looks at them.
 */
export function useWithdrawals() {
  const [requests, setRequests] = useState<WithdrawalRequest[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const refresh = () => {
      const at = Date.now();
      setNow(at);
      setRequests(settle(at));
    };
    refresh();
    setReady(true);
    const onStorage = (event: StorageEvent) => event.key === WITHDRAWALS_KEY && refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener(WITHDRAWALS_EVENT, refresh);
    const timer = window.setInterval(refresh, 15_000);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(WITHDRAWALS_EVENT, refresh);
      window.clearInterval(timer);
    };
  }, []);

  /** Records a new request. Throws if storage is unavailable, so nothing is shown as submitted. */
  const add = useCallback((request: WithdrawalRequest) => {
    write([...read(), request]);
  }, []);

  /** Completes a pending request; the LP then claims it. */
  const complete = useCallback((id: string, by: Exclude<SettledBy, "lp">) => {
    const at = new Date().toISOString();
    const list = read();
    const target = list.find((r) => r.id === id);
    if (!target || target.status !== "pending") throw new Error("This request was already settled.");
    write(list.map((r) => (r.id === id ? { ...target, status: "completed" as const, settledBy: by, settledAt: at } : r)));
  }, []);

  /**
   * Claims settled requests into the LP's wallet. Throws (and pays nothing) when none of them can
   * be claimed. Returns what was paid.
   */
  const claim = useCallback((ids: string[]) => {
    const list = read();
    const targets = list.filter((r) => ids.includes(r.id) && isClaimable(r));
    if (!targets.length) throw new Error("Nothing is ready to claim yet.");
    const at = new Date().toISOString();
    const paid = new Set<string>();
    for (const r of targets) if (credit(r)) paid.add(r.id);
    if (!paid.size) throw new Error("Couldn't pay your wallet. Allow site storage and try again.");
    write(list.map((r) => (paid.has(r.id) ? { ...r, credited: true, claimedAt: at } : r)));
    return targets.filter((r) => paid.has(r.id));
  }, []);

  /** Starts paying out a pending request; it completes once confirmed (see PROCESSING_MS). */
  const startProcessing = useCallback((id: string) => {
    const list = read();
    const target = list.find((r) => r.id === id);
    if (!target || target.status !== "pending") throw new Error("This request was already settled.");
    if (target.processingAt) throw new Error("This request is already being processed.");
    write(list.map((r) => (r.id === id ? { ...r, processingAt: new Date().toISOString() } : r)));
  }, []);

  /**
   * Starts paying out several requests at once (one batch per DTF). Throws if none can be processed;
   * otherwise returns the ids started and the ids skipped because they changed meanwhile.
   */
  const startProcessingMany = useCallback((ids: string[]) => {
    const { next, started, skipped } = startProcessingBatch(read(), ids, new Date().toISOString());
    if (!started.length) throw new Error("These requests were already settled, cancelled or are being processed.");
    write(next);
    return { started, skipped };
  }, []);

  /** Marks a pending request cancelled (the caller restores the LP's position). */
  const cancel = useCallback((id: string) => {
    const list = read();
    const target = list.find((r) => r.id === id);
    if (!target || target.status !== "pending") throw new Error("This request can no longer be cancelled.");
    if (target.processingAt) throw new Error("The manager is already paying this request out, so it can't be cancelled.");
    write(list.map((r) => (r.id === id ? { ...r, status: "cancelled" as const, settledBy: "lp" as const, settledAt: new Date().toISOString() } : r)));
  }, []);

  /** Preview only: moves a request's deadline to now, to show what happens when a manager misses it. */
  const expire = useCallback((id: string) => {
    write(read().map((r) => (r.id === id && r.status === "pending" ? { ...r, dueAt: new Date(Date.now() - 1000).toISOString() } : r)));
  }, []);

  /** Adds sample requests (once) so a manager can try the flow. */
  const seed = useCallback((samples: WithdrawalRequest[]) => {
    const list = read();
    const fresh = samples.filter((s) => !list.some((r) => r.id === s.id));
    if (fresh.length) write([...list, ...fresh]);
  }, []);

  return { requests, now, ready, add, complete, claim, startProcessing, startProcessingMany, cancel, expire, seed };
}
