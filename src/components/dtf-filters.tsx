"use client";
import { Faders, X } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import { activeRangeFilters, NO_RANGE_FILTERS, type DtfRangeFilters } from "@/domain/dtf";
import type { RiskLevel } from "@/domain/strategy";

const RISKS: { value: RiskLevel; label: string }[] = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Moderate" },
  { value: "HIGH", label: "High" },
  { value: "CRITICAL", label: "Very high" },
];

type NumKey = "minPps" | "maxPps" | "minVolume" | "minNav" | "minSubscribers";
const FIELDS: { key: NumKey; label: string; prefix?: string; placeholder: string }[] = [
  { key: "minPps", label: "Price per share, min", prefix: "$", placeholder: "0.00" },
  { key: "maxPps", label: "Price per share, max", prefix: "$", placeholder: "Any" },
  { key: "minVolume", label: "24h volume, min", prefix: "$", placeholder: "Any" },
  { key: "minNav", label: "NAV, min", prefix: "$", placeholder: "Any" },
  { key: "minSubscribers", label: "Subscribers, min", placeholder: "Any" },
];

/** "Filters (n)": price per share, volume, NAV, subscribers and risk. Applies as you type. */
export function DtfFiltersMenu({ value, onChange }: { value: DtfRangeFilters; onChange: (next: DtfRangeFilters) => void }) {
  const [open, setOpen] = useState(false);
  // Raw text per field, so "1." or "" can be typed; only valid numbers reach the filters.
  const [text, setText] = useState<Record<NumKey, string>>(() => toText(value));
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const count = activeRangeFilters(value);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        root.current?.querySelector<HTMLElement>(".sm-trigger")?.focus();
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  function setField(key: NumKey, raw: string) {
    const clean = raw.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
    setText((t) => ({ ...t, [key]: clean }));
    const n = clean === "" ? null : Number(clean);
    onChange({ ...value, [key]: n === null || !Number.isFinite(n) ? null : n });
  }
  function toggleRisk(r: RiskLevel) {
    onChange({ ...value, risks: value.risks.includes(r) ? value.risks.filter((x) => x !== r) : [...value.risks, r] });
  }
  function clear() {
    setText(toText(NO_RANGE_FILTERS));
    onChange(NO_RANGE_FILTERS);
  }
  const ppsInverted = value.minPps !== null && value.maxPps !== null && value.minPps > value.maxPps;

  return (
    <div className="sm" ref={root}>
      <button
        type="button"
        className={`sm-trigger ${count ? "active" : ""}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Faders size={16} aria-hidden="true" />
        <span>Filters ({count})</span>
      </button>
      {open && (
        <div className="sm-panel" id={panelId} role="dialog" aria-label="More filters">
          <div className="sm-panel-head">
            <strong>Filters</strong>
            <button type="button" className="icon-button" aria-label="Close filters" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>
          <div className="sm-fields">
            {FIELDS.map((f) => (
              <label key={f.key} className="sm-field">
                <span>{f.label}</span>
                <span className="sm-input" data-invalid={f.key === "maxPps" && ppsInverted ? "true" : undefined}>
                  {f.prefix && <i aria-hidden="true">{f.prefix}</i>}
                  <input inputMode="decimal" placeholder={f.placeholder} value={text[f.key]} onChange={(e) => setField(f.key, e.target.value)} />
                </span>
              </label>
            ))}
          </div>
          {ppsInverted && <p className="sm-error" role="alert">Max price is below min price, so nothing matches.</p>}
          <fieldset className="sm-risk">
            <legend>Risk</legend>
            {RISKS.map((r) => (
              <button key={r.value} type="button" aria-pressed={value.risks.includes(r.value)} onClick={() => toggleRisk(r.value)}>
                {r.label}
              </button>
            ))}
          </fieldset>
          <div className="sm-panel-foot">
            <button type="button" className="button" onClick={clear} disabled={!count}>Clear all</button>
            <button type="button" className="button primary" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

function toText(f: DtfRangeFilters): Record<NumKey, string> {
  const t = (n: number | null) => (n === null ? "" : String(n));
  return { minPps: t(f.minPps), maxPps: t(f.maxPps), minVolume: t(f.minVolume), minNav: t(f.minNav), minSubscribers: t(f.minSubscribers) };
}
