"use client";
import { Info, LockSimple } from "@phosphor-icons/react";
import { useState } from "react";
import { farmStakeEvents } from "@/domain/dtf";
import { lockDaysFor, lockLabel, raiseCap, STAKE_RULES, stakeError, stakeStatus, stakeWithdrawError, type StakeEvent, type StakeStatus } from "@/domain/manager-stake";
import type { Farm, StrategyType, Values } from "@/domain/strategy";
import { isPreviewWallet, useApp } from "./provider";
import { LabelTip, Modal } from "./ui";

const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const usdShort = (n: number) => (n >= 1_000_000 ? `$${+(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${+(n / 1_000).toFixed(1)}K` : usd(n));

/** The stake entered in the creation flow. Unset means the default; "" means cleared by the manager. */
export function stakeOf(values: Values): number {
  const raw = values.managerStake;
  if (raw === undefined) return STAKE_RULES.defaultStakeUsd;
  return raw === "" ? NaN : Number(raw);
}

/** Creation flow: "Your stake". Quick picks like a pool-size chooser, a custom amount, and what it unlocks. */
export function StakeSection({ type, values, asset, error, onChange }: { type: StrategyType; values: Values; asset: string; error?: string; onChange: (usd: number | "") => void }) {
  const stake = stakeOf(values);
  const valid = Number.isFinite(stake) && stake > 0;
  const lock = lockDaysFor(type);
  return (
    <div className="stk">
      <div className="stk-picks" role="radiogroup" aria-label="Stake amount">
        {STAKE_RULES.presetsUsd.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={stake === p} className="stk-pick" onClick={() => onChange(p)}>
            <strong>{usdShort(p)}</strong>
            <small>Raise up to {usdShort(raiseCap(p))}</small>
          </button>
        ))}
      </div>
      <div className="ws-field">
        <div className="ws-label">
          <label htmlFor="ws-stake">Or enter an amount</label>
          <span className="ws-label-aside">Paid in {asset} · min {usd(STAKE_RULES.minStakeUsd)}</span>
        </div>
        <div className="ws-affix" data-invalid={!!error}>
          <span>$</span>
          <input
            id="ws-stake"
            type="number"
            min={STAKE_RULES.minStakeUsd}
            step="any"
            aria-invalid={!!error}
            aria-describedby={error ? "ws-stake-error" : undefined}
            value={Number.isFinite(stake) ? stake : ""}
            onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
          />
        </div>
        {error && <p id="ws-stake-error" className="field-error ws-error">{error}</p>}
      </div>
      <dl className="stk-summary">
        <div>
          <dt><LabelTip label="Subscribers can deposit up to">{STAKE_RULES.capMultiple}× your stake. Add more stake later to raise it.</LabelTip></dt>
          <dd><strong>{valid ? usd(raiseCap(stake)) : "—"}</strong></dd>
        </div>
        <div>
          <dt><LabelTip label="Locked for">Set by Dexponent for {type.charAt(0) + type.slice(1).toLowerCase()} DTFs. Each top-up locks for the same period from the day you add it.</LabelTip></dt>
          <dd><LockSimple size={14} aria-hidden="true" /> {lockLabel(lock)} from launch</dd>
        </div>
        <div>
          <dt><LabelTip label="Withdrawing">You can&apos;t take it all out at once, and never so much that the cap falls below what subscribers hold.</LabelTip></dt>
          <dd>Up to {STAKE_RULES.maxWithdrawPct}% at a time · every {STAKE_RULES.withdrawEveryDays} days</dd>
        </div>
      </dl>
      <p className="stk-note"><Info size={14} aria-hidden="true" /> Deposited from your wallet when you deploy. You confirm it in your wallet.</p>
    </div>
  );
}

/* ───────────────────────── manager workspace ───────────────────────── */

/**
 * "Your stake" on the manager's DTF overview: how much is locked, the deposit cap it sets, and Add / Withdraw.
 * Preview wallets record changes locally; live wallets can't change the stake until the vault contract supports it.
 */
export function ManagerStakeCard({ farm }: { farm: Farm }) {
  const app = useApp();
  const [now] = useState(() => Date.now());
  const [action, setAction] = useState<"add" | "withdraw" | null>(null);
  const events = farmStakeEvents(farm);
  const st = stakeStatus(events, farm.type, farm.tvl, now);
  const preview = Boolean(app.wallet) && isPreviewWallet(app.wallet!);
  const lock = lockDaysFor(farm.type);
  const pct = st.cap > 0 ? Math.min(100, (st.used / st.cap) * 100) : 100;

  function save(kind: "add" | "withdraw", amount: number) {
    const next: StakeEvent = { kind, usd: Math.round(amount * 100) / 100, at: new Date().toISOString() };
    app.saveFarm({ ...farm, stakeEvents: [...events, next], updatedAt: next.at });
    app.toast(kind === "add" ? `Added ${usd(amount)} to your stake (preview). The cap is now ${usd(raiseCap(st.stake + amount))}.` : `Withdrew ${usd(amount)} from your stake (preview).`);
    setAction(null);
  }

  return (
    <section className="dtfw-section" aria-labelledby="stk-card-title">
      <div className="dtfw-section-head">
        <div>
          <h2 id="stk-card-title">Your stake</h2>
        </div>
        <div className="stk-actions">
          <button type="button" className="button small" disabled={!preview} onClick={() => setAction("withdraw")}>Withdraw</button>
          <button type="button" className="button small primary" disabled={!preview} onClick={() => setAction("add")}>Add stake</button>
        </div>
      </div>
      <div className="panel stk-card">
        <div className="stk-figures">
          <div><span>Stake</span><strong>{usd(st.stake)}</strong></div>
          <div><span>Locked</span><strong><LockSimple size={14} aria-hidden="true" /> {usd(st.locked)}</strong>{st.nextUnlockAt && <small>Next unlock {dateShort(st.nextUnlockAt)}</small>}</div>
          <div><span>Unlocked</span><strong>{usd(st.unlocked)}</strong></div>
        </div>
        <div className="stk-cap">
          <div className="stk-cap-line">
            <span><LabelTip label="Deposit cap">{STAKE_RULES.capMultiple}× your stake. Subscribers can&apos;t deposit past it.</LabelTip></span>
            <span>{usdShort(st.used)} of {usdShort(st.cap)} · {usdShort(st.room)} left</span>
          </div>
          <span className={`stk-bar ${pct >= 90 ? "warn" : ""}`} role="img" aria-label={`${Math.round(pct)}% of the cap used`}><i style={{ width: `${pct}%` }} /></span>
        </div>
        <p className="stk-note">
          <Info size={14} aria-hidden="true" />
          {preview
            ? `Preview: changes are saved in this browser and no funds move. Each top-up locks for ${lockLabel(lock)}. Withdraw up to ${STAKE_RULES.maxWithdrawPct}% at a time, every ${STAKE_RULES.withdrawEveryDays} days.`
            : "Adding or withdrawing stake needs the vault contract, which isn't live yet."}
        </p>
      </div>
      {action && <StakeDialog kind={action} status={st} lock={lock} onClose={() => setAction(null)} onConfirm={(n) => save(action, n)} />}
    </section>
  );
}

function StakeDialog({ kind, status, lock, onClose, onConfirm }: { kind: "add" | "withdraw"; status: StakeStatus; lock: number; onClose: () => void; onConfirm: (usd: number) => void }) {
  const [text, setText] = useState("");
  const amount = text === "" ? NaN : Number(text);
  const error = text === "" ? null : kind === "add" ? stakeError(amount, { initial: false }) : stakeWithdrawError(amount, status);
  const blocked = kind === "withdraw" ? status.withdrawBlock : null;
  const ok = !blocked && text !== "" && !error;
  const after = ok ? (kind === "add" ? status.stake + amount : status.stake - amount) : status.stake;
  return (
    <Modal title={kind === "add" ? "Add stake" : "Withdraw stake"} onClose={onClose} className="stk-modal">
      {blocked ? (
        <p className="stk-blocked" role="status">{blocked}</p>
      ) : (
        <div className="ws-field">
          <div className="ws-label">
            <label htmlFor="stk-amount">Amount</label>
            <span className="ws-label-aside">{kind === "withdraw" ? `Up to ${usd(status.maxWithdraw)} now` : `Locks for ${lockLabel(lock)}`}</span>
          </div>
          <div className="ws-affix" data-invalid={!!error}>
            <span>$</span>
            <input id="stk-amount" inputMode="decimal" autoFocus value={text} aria-invalid={!!error} aria-describedby={error ? "stk-error" : undefined} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} />
            {kind === "withdraw" && <button type="button" className="ws-reset" onClick={() => setText(String(status.maxWithdraw))}>Max</button>}
          </div>
          {error && <p id="stk-error" className="field-error ws-error">{error}</p>}
        </div>
      )}
      <dl className="stk-summary">
        <div><dt>Stake after</dt><dd>{usd(after)}</dd></div>
        <div><dt>Deposit cap after</dt><dd>{usd(raiseCap(after))}</dd></div>
        {kind === "withdraw" && <div><dt>Rule</dt><dd>Up to {STAKE_RULES.maxWithdrawPct}% of your stake, once every {STAKE_RULES.withdrawEveryDays} days</dd></div>}
      </dl>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>Cancel</button>
        <button type="button" className="button primary" disabled={!ok} onClick={() => onConfirm(amount)}>
          {kind === "add" ? "Add stake" : "Withdraw"}
        </button>
      </div>
    </Modal>
  );
}

function dateShort(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
