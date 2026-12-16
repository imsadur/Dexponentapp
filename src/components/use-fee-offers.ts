"use client";
import { useCallback, useEffect, useState } from "react";
import { OFFERS_EVENT, OFFERS_KEY, parseOffers, type FeeOffer } from "@/domain/fee-schedule";

/**
 * Custom fee offers, kept in this browser (Preview). Managers and LPs on the same device see the same list, so
 * the whole offer → accept flow can be tried end to end. In production offers live with the vault.
 */
const read = () => {
  try {
    return parseOffers(window.localStorage.getItem(OFFERS_KEY));
  } catch {
    return [];
  }
};
/** Throws when storage is unavailable, so nothing is shown as sent. */
const write = (list: FeeOffer[]) => {
  window.localStorage.setItem(OFFERS_KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(OFFERS_EVENT));
};

export function useFeeOffers() {
  const [offers, setOffers] = useState<FeeOffer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => {
      setOffers(read());
      setNow(Date.now());
    };
    refresh();
    const onStorage = (e: StorageEvent) => e.key === OFFERS_KEY && refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener(OFFERS_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(OFFERS_EVENT, refresh);
    };
  }, []);

  /** Adds or replaces an offer. A new sent offer supersedes any earlier open or accepted one for the same LP. */
  const upsert = useCallback((offer: FeeOffer) => {
    const at = new Date().toISOString();
    const list = read().map((o) =>
      o.id !== offer.id && o.dtfId === offer.dtfId && o.lp === offer.lp && offer.status === "sent" && (o.status === "sent" || o.status === "accepted")
        ? { ...o, status: "superseded" as const, events: [...o.events, { at, label: "Replaced by a newer offer" }] }
        : o,
    );
    const i = list.findIndex((o) => o.id === offer.id);
    write(i >= 0 ? list.map((o) => (o.id === offer.id ? offer : o)) : [...list, offer]);
  }, []);

  const update = useCallback((id: string, patch: Partial<FeeOffer>, label: string) => {
    const at = new Date().toISOString();
    const list = read();
    const target = list.find((o) => o.id === id);
    if (!target) throw new Error("This offer no longer exists.");
    write(list.map((o) => (o.id === id ? { ...o, ...patch, events: [...o.events, { at, label }] } : o)));
  }, []);

  return { offers, now, upsert, update };
}
