"use client";
import { ArrowDown, ArrowsClockwise, Info, Warning } from "@phosphor-icons/react";
import { useState, type CSSProperties } from "react";
import type { Farm } from "@/domain/strategy";
import { holdingsFor, type ManagerActivity } from "@/domain/manager-activity";
import { formatUsdCompact } from "@/domain/format";
import { rebalancePlan } from "@/domain/swap";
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
        Sells every asset in {name} to {base}. The DTF stays live and subscribers keep their share, now held in {base} until you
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
      <p className="mgr-warn"><Warning size={16} weight="fill" aria-hidden="true" /> Selling at once can cost more in a thin market. Subscribers see this in the DTF&apos;s activity.</p>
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
          <span>Holdings appear once the DTF is deployed and subscribers deposit.</span>
        </div>
      </section>
    );
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const available = rows.reduce((sum, r) => sum + r.available, 0);
  const inUse = total - available;
  return (
    <section className="dtfw-section" aria-labelledby="mgr-holdings-title">
      <div className="dtfw-section-head">
        <div>
          <h2 id="mgr-holdings-title">Holdings</h2>
          <p>{farm.type === "PERPETUAL" ? "Collateral in the DTF. Margin backing open positions isn't available." : "Assets in the DTF. Value reserved for pending withdrawals isn't available."}</p>
        </div>
        <span className="mgr-tag">Demo data</span>
      </div>
      <div className="panel mgr-panel">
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
      </div>
    </section>
  );
}

/**
 * Rebalanced: shows the trades that take the DTF back to its indicative allocation, then executes them
 * (preview: balances update locally and the rebalance is logged in activity; nothing is sent on-chain).
 */
export function RebalanceForm({ farm, onCancel, onConfirm }: { farm: Farm; onCancel: () => void; onConfirm: () => void }) {
  const plan = rebalancePlan(farm);
  const nothing = plan.tradedUsd < 1;
  const legs = plan.legs.filter((l) => Math.abs(l.deltaUsd) > 1 || l.target > 0);
  return (
    <div className="mgr-form">
      <p>
        Trades {farm.name || "this DTF"} back to its indicative allocation. Tokens above their target are sold, tokens below are
        bought, and tokens outside the allocation are sold to {String(farm.values.asset || "USDC")}.
      </p>
      <div className="mgr-table-wrap">
        <table className="mgr-table rebalance-table">
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col" className="numeric">Current</th>
              <th scope="col" className="numeric">Target</th>
              <th scope="col" className="numeric">Trade</th>
            </tr>
          </thead>
          <tbody>
            {legs.map((l) => (
              <tr key={l.asset}>
                <td><span className="mgr-chip-inline"><AssetIcon symbol={l.asset} size={18} /> {l.asset}</span></td>
                <td className="numeric">{l.current.toFixed(1)}%</td>
                <td className="numeric">{l.target.toFixed(l.target % 1 ? 1 : 0)}%</td>
                <td className={`numeric ${l.deltaUsd > 1 ? "positive" : l.deltaUsd < -1 ? "negative" : ""}`}>
                  {Math.abs(l.deltaUsd) <= 1 ? "—" : `${l.deltaUsd > 0 ? "Buy" : "Sell"} ${formatUsdCompact(Math.abs(l.deltaUsd))}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="mgr-estimates">
        <div><dt>Largest drift</dt><dd>{plan.maxDrift.toFixed(1)}%</dd></div>
        <div><dt>Value traded</dt><dd>{formatUsdCompact(plan.tradedUsd)}</dd></div>
        <div><dt>Est. route fee</dt><dd>{formatUsdCompact(plan.feeUsd)}</dd></div>
      </dl>
      <p className="mgr-note">
        <Info size={14} aria-hidden="true" /> Preview environment: reference prices. Balances update here and the rebalance is logged in activity. No transaction is sent.
      </p>
      <div className="modal-actions">
        <button className="button" onClick={onCancel}>Cancel</button>
        <button className="button primary" disabled={nothing} title={nothing ? "Already at the indicative allocation" : undefined} onClick={onConfirm}>
          <ArrowsClockwise size={16} /> {nothing ? "Already balanced" : "Rebalance"}
        </button>
      </div>
    </div>
  );
}
