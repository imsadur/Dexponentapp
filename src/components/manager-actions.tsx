"use client";
import { ArrowDown, ArrowsClockwise, ArrowsLeftRight, Bridge, CurrencyCircleDollar, Info, RocketLaunch, Target, TrendUp, Warning } from "@phosphor-icons/react";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { Farm } from "@/domain/strategy";
import { holdingsFor, managerActivity, type ManagerActionKind, type ManagerActivity } from "@/domain/manager-activity";
import { formatUsdCompact } from "@/domain/format";
import { AssetIcon } from "./ui";

/**
 * Manager actions on a live DTF. A deployed DTF's configuration is fixed; these are the
 * operations its manager runs inside it. Preview only: nothing is sent on-chain, the action is
 * recorded in the DTF's activity and the copy says so.
 */

type FormProps = { farm: Farm; onCancel: () => void; onConfirm: (entry: Omit<ManagerActivity, "id" | "at">) => void };

const PREVIEW_NOTE = "Preview environment: this is recorded in activity only. No transaction is sent.";

function PreviewNote() {
  return (
    <p className="mgr-note">
      <Info size={14} aria-hidden="true" /> {PREVIEW_NOTE}
    </p>
  );
}


/** Index: sell every holding back to the base token. LPs keep their share of the proceeds. */
export function LiquidateForm({ farm, onCancel, onConfirm }: FormProps) {
  const base = String(farm.values.asset || "USDC");
  const name = farm.name || "this DTF";
  const [typed, setTyped] = useState("");
  const confirmed = typed.trim().toLowerCase() === "liquidate";
  return (
    <div className="mgr-form">
      <p>
        Sells every asset in {name} to {base}. The DTF stays live and LPs keep their share, now held in {base} until you
        allocate again.
      </p>
      <div className="mgr-route">
        {farm.allocations.map((a) => (
          <span key={a.asset} className="mgr-chip"><AssetIcon symbol={a.asset} size={18} /> {a.asset} · {a.weight}%</span>
        ))}
        <ArrowDown size={16} className="mgr-route-arrow" aria-hidden="true" />
        <span className="mgr-chip strong"><AssetIcon symbol={base} size={18} /> {base} · 100%</span>
      </div>
      <dl className="mgr-estimates">
        <div><dt>Position value</dt><dd>{formatUsdCompact(farm.tvl)}</dd></div>
        <div><dt>Est. price impact</dt><dd>0.12%</dd></div>
        <div><dt>Est. network fee</dt><dd>$2.40</dd></div>
      </dl>
      <p className="mgr-warn"><Warning size={16} weight="fill" aria-hidden="true" /> Selling at once can cost more in a thin market. LPs see this in the DTF&apos;s activity.</p>
      <label className="mgr-field">
        <span>Type <strong>liquidate</strong> to confirm</span>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
      </label>
      <PreviewNote />
      <div className="modal-actions">
        <button className="button" onClick={onCancel}>Cancel</button>
        <button className="button danger" disabled={!confirmed} onClick={() => onConfirm({ kind: "liquidate", title: `Liquidated to ${base}`, detail: `${formatUsdCompact(farm.tvl)} across ${farm.allocations.length} assets` })}>
          Liquidate to {base}
        </button>
      </div>
    </div>
  );
}

/** Holdings tab: what the DTF holds, its value, and how much is free to act on. */
export function FarmHoldings({ farm }: { farm: Farm }) {
  const rows = holdingsFor(farm);
  if (!rows.length)
    return (
      <section className="panel mgr-panel">
        <div className="mgr-empty">
          <strong>No holdings yet</strong>
          <span>Holdings appear once the DTF is deployed and LPs deposit.</span>
        </div>
      </section>
    );
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const available = rows.reduce((sum, r) => sum + r.available, 0);
  const inUse = total - available;
  return (
    <section className="panel mgr-panel">
      <div className="mgr-panel-head">
        <div>
          <h3>Holdings</h3>
          <p>{farm.type === "PERPETUAL" ? "Collateral in the DTF. Margin backing open positions isn't available." : "Assets in the DTF. Value reserved for pending withdrawals isn't available."}</p>
        </div>
        <span className="mgr-tag">Demo data</span>
      </div>
      <div className="mgr-totals">
        <div><small>Total value</small><strong>{formatUsdCompact(total)}</strong></div>
        <div><small>Available</small><strong className="positive">{formatUsdCompact(available)}</strong></div>
        <div><small>{farm.type === "PERPETUAL" ? "In use as margin / reserved" : "Reserved for withdrawals"}</small><strong>{formatUsdCompact(inUse)}</strong></div>
      </div>
      <div className="mgr-table-wrap">
        <table className="mgr-table">
          <thead>
            <tr><th>Asset</th><th>Allocation</th><th>Balance</th><th>Value</th><th>Available</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.asset}>
                <td data-label="Asset"><span className="mgr-asset"><AssetIcon symbol={r.asset} size={26} /><strong>{r.asset}</strong></span></td>
                <td data-label="Allocation">
                  <span className="mgr-weight"><i style={{ "--w": `${Math.min(100, r.weight)}%` } as CSSProperties} aria-hidden="true" />{r.weight.toFixed(1)}%</span>
                </td>
                <td data-label="Balance">{r.amount === null ? "—" : `${r.amount.toLocaleString("en-US", { maximumFractionDigits: r.amount < 10 ? 4 : 2 })} ${r.asset}`}</td>
                <td data-label="Value">{formatUsdCompact(r.value)}</td>
                <td data-label="Available"><strong>{formatUsdCompact(r.available)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const ACTIVITY_ICONS: Record<ManagerActionKind, ReactNode> = {
  deploy: <RocketLaunch size={16} />,
  rebalance: <ArrowsClockwise size={16} />,
  liquidate: <CurrencyCircleDollar size={16} />,
  trade: <ArrowsLeftRight size={16} />,
  bridge: <Bridge size={16} />,
  order: <TrendUp size={16} />,
  limit: <Target size={16} />,
};

/** Your activity tab: every action the manager has taken in this DTF, newest first. */
export function FarmManagerActivity({ farm }: { farm: Farm }) {
  const items = managerActivity(farm);
  return (
    <section className="panel mgr-panel">
      <div className="mgr-panel-head">
        <div>
          <h3>Your activity</h3>
          <p>Actions you&apos;ve taken in this DTF. LPs see these in the DTF&apos;s public activity.</p>
        </div>
      </div>
      {items.length ? (
        <ol className="mgr-activity">
          {items.map((item) => (
            <li key={item.id} className={item.kind}>
              <span className="mgr-activity-icon" aria-hidden="true">{ACTIVITY_ICONS[item.kind]}</span>
              <div>
                <strong>{item.title}</strong>
                {item.detail && <small>{item.detail}</small>}
              </div>
              <time dateTime={item.at}>{formatWhen(item.at)}</time>
            </li>
          ))}
        </ol>
      ) : (
        <div className="mgr-empty">
          <strong>No actions yet</strong>
          <span>Rebalances, trades and bridges you make will show here.</span>
        </div>
      )}
      <p className="mgr-note"><Info size={14} aria-hidden="true" /> Preview environment: actions are recorded locally. No transactions are sent.</p>
    </section>
  );
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
