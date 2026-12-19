"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import Link from "next/link";
import gsap from "gsap";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Info,
  Stack as Layers3,
  Graph as Network,
  Shield,
  TrendUp as TrendingUp,
  X,
  Lightning as Zap,
  Diamond,
  Bank,
  Scales,
  CurrencyCircleDollar,
  Coins,
  HandCoins,
  Drop,
  ShieldCheck,
  ArrowsDownUp,
  Percent,
  Target,
  Umbrella,
  ArrowsClockwise,
  Crown,
  Fire,
  type Icon,
} from "@phosphor-icons/react";
import {
  TokenAAVE,
  TokenARB,
  TokenAVAX,
  TokenBTC,
  TokenDAI,
  TokenDOGE,
  TokenETH,
  TokenLINK,
  TokenOP,
  TokenSOL,
  TokenUNI,
  TokenUSDC,
  TokenUSDT,
  TokenWBTC,
  TokenCRV,
  TokenEURC,
  TokenGHO,
  TokenJUP,
  TokenLDO,
  TokenPENDLE,
  TokenPYTH,
  TokenPYUSD,
  TokenRAY,
  TokenUSDE,
  TokenPOPCAT,
  TokenHNT,
  TokenRNDR,
  ExchangeHyperliquid,
  NetworkBinanceSmartChain,
  NetworkOptimism,
  NetworkPolygon,
} from "@web3icons/react";
import {
  isBasketType,
  type Allocation,
  type RiskLevel,
  type StrategyType,
  type Values,
} from "@/domain/strategy";
import { BRAND } from "@/brand";

const TOKEN_LOGOS: Partial<Record<string, typeof TokenAAVE>> = {
  AAVE: TokenAAVE,
  ARB: TokenARB,
  AVAX: TokenAVAX,
  BTC: TokenBTC,
  DAI: TokenDAI,
  DOGE: TokenDOGE,
  ETH: TokenETH,
  LINK: TokenLINK,
  OP: TokenOP,
  SOL: TokenSOL,
  UNI: TokenUNI,
  USDC: TokenUSDC,
  USDT: TokenUSDT,
  WBTC: TokenWBTC,
  // Wrapped forms without their own logo in the icon set show the underlying asset.
  CBBTC: TokenBTC,
  WETH: TokenETH,
  CRV: TokenCRV,
  EURC: TokenEURC,
  GHO: TokenGHO,
  JUP: TokenJUP,
  LDO: TokenLDO,
  PENDLE: TokenPENDLE,
  PYTH: TokenPYTH,
  PYUSD: TokenPYUSD,
  RAY: TokenRAY,
  USDE: TokenUSDE,
  POPCAT: TokenPOPCAT,
  HNT: TokenHNT,
  RENDER: TokenRNDR,
};

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Dexponent home">
      <img src={BRAND.logo} alt="" width="32" height="32" />
      <span>Dexponent</span>
    </Link>
  );
}
export function AssetIcon({ symbol, size = 24 }: { symbol: string; size?: number }) {
  const normalized = symbol.trim().toUpperCase();
  const Logo = TOKEN_LOGOS[normalized];
  return (
    <span
      className={`asset-icon ${Logo ? "brand-token-icon" : "fallback-token-icon"}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
      title={normalized}
    >
      {Logo ? (
        <Logo variant="background" size={size} />
      ) : (
        normalized.slice(0, 3)
      )}
    </span>
  );
}
/** Venues with an official token logo in the icon set; others get an initials badge (not a brand logo). */
const VENUE_LOGO_TOKEN: Record<string, string> = { uniswap: "UNI", "uniswap v3": "UNI", jupiter: "JUP", raydium: "RAY" };

/** Small mark for a trading venue (DEX / exchange), sized to sit next to a NetworkIcon. */
export function VenueIcon({ venue, size = 16 }: { venue: string; size?: number }) {
  const Logo = TOKEN_LOGOS[VENUE_LOGO_TOKEN[venue.trim().toLowerCase()] ?? ""];
  if (Logo)
    return (
      <span className="asset-icon brand-token-icon venue-icon" style={{ width: size, height: size }} aria-hidden="true" title={venue}>
        <Logo variant="background" size={size} />
      </span>
    );
  const hue = [...venue].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span className="venue-icon venue-mark" aria-hidden="true" title={venue} style={{ width: size, height: size, background: `hsl(${hue} 45% 32%)`, fontSize: Math.max(7, size * 0.5) }}>
      {venue.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase()}
    </span>
  );
}

export function AssetList({
  symbols,
  size = 18,
}: {
  symbols: string[];
  size?: number;
}) {
  return (
    <span className="asset-list">
      {symbols.map((symbol) => (
        <span className="asset-list-item" key={symbol}>
          <AssetIcon symbol={symbol} size={size} />
          <span>{symbol}</span>
        </span>
      ))}
    </span>
  );
}
export function NetworkIcon({ network, size = 24 }: { network: string; size?: number }) {
  const key = network.toLowerCase().replaceAll(" ", "-");
  const logos: Record<string, string> = {
    Arbitrum: "/brand/chains/arbitrum.png",
    Base: "/brand/chains/base.png",
    Ethereum: "/brand/chains/ethereum.png",
    Solana: "/brand/chains/solana.png",
  };
  return (
    <span
      className={`network-icon network-${key}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {logos[network] ? (
        <img src={logos[network]} alt="" />
      ) : network === "Hyperliquid" ? (
        <ExchangeHyperliquid variant="background" size={size} />
      ) : network === "Optimism" ? (
        <NetworkOptimism variant="background" size={size} />
      ) : network === "Polygon" ? (
        <NetworkPolygon variant="background" size={size} />
      ) : network === "BNB Chain" ? (
        <NetworkBinanceSmartChain variant="background" size={size} />
      ) : (
        <Layers3 size={Math.max(12, size - 8)} />
      )}
    </span>
  );
}
/** One icon per template, so templates of the same strategy type are easy to tell apart. */
const TEMPLATE_ICONS: Record<string, Icon> = {
  "blue-chip-index": Diamond,
  "large-cap-defi-index": Bank,
  "balanced-crypto-index": Scales,
  "stablecoin-index": CurrencyCircleDollar,
  "stablecoin-yield": Coins,
  "lending-optimizer": HandCoins,
  "liquidity-yield": Drop,
  "conservative-yield": ShieldCheck,
  "delta-neutral": ArrowsDownUp,
  "funding-capture": Percent,
  "market-neutral": Target,
  "hedged-yield": Umbrella,
  "solana-degen": Fire,
  "rebalanced-base": ArrowsClockwise,
  "super-base": Crown,
};

/** Icon for a template, falling back to its strategy type icon. */
export function TemplateIcon({ id, type, size = 22 }: { id: string; type: StrategyType; size?: number }) {
  const Glyph = TEMPLATE_ICONS[id];
  return Glyph ? <Glyph size={size} /> : <StrategyIcon type={type} size={size} />;
}

export function StrategyIcon({
  type,
  size = 22,
}: {
  type: StrategyType;
  size?: number;
}) {
  return type === "INDEX" ? (
    <Layers3 size={size} />
  ) : type === "SPOT" ? (
    <TrendingUp size={size} />
  ) : type === "DEGEN" ? (
    <Fire size={size} />
  ) : type === "REBALANCED" ? (
    <ArrowsClockwise size={size} />
  ) : type === "SUPER" ? (
    <Crown size={size} />
  ) : (
    <Zap size={size} />
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={`badge ${tone}`}>
      <span className="badge-dot" />
      {children}
    </span>
  );
}
export function Risk({ level }: { level: RiskLevel }) {
  return (
    <span className={`risk ${level.toLowerCase()}`}>
      <Shield size={12} />
      {level.charAt(0) + level.slice(1).toLowerCase()} risk
    </span>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function EmptyState({
  title,
  description,
  href,
  label = "Create DTF",
  icon,
}: {
  title: string;
  description: string;
  href?: string;
  label?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="icon-tile" aria-hidden="true">
        {icon ?? <Layers3 />}
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {href && (
        <Link className="button primary" href={href}>
          {label}
          <ArrowRight size={15} />
        </Link>
      )}
    </div>
  );
}
export function Notice({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <div className={`notice ${tone}`}>
      <Shield size={16} />
      <div>{children}</div>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  className,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /** Extra class on the dialog, e.g. for a wider layout. */
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={className ? `modal ${className}` : "modal"}
      aria-labelledby={id}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Metric({
  label,
  value,
  change,
  caption,
  tone,
  hint,
  extra,
  inline = false,
  suffix,
}: {
  /** Plain text, or a LabelTip when the label needs an explanation. */
  label: ReactNode;
  value: string;
  change?: string;
  caption?: ReactNode;
  tone?: "positive" | "negative";
  /** How the number is calculated; shown in a keyboard-reachable tooltip. */
  hint?: string;
  extra?: ReactNode;
  /** Show the caption to the right of the value instead of below it. */
  inline?: boolean;
  /** Small secondary figure beside the value, e.g. a percentage in brackets. */
  suffix?: ReactNode;
}) {
  const small = (
    <small>
      {change && <b className="positive">{change}</b>} {caption}
    </small>
  );
  return (
    <div className={inline || suffix ? "metric metric-inline" : "metric"}>
      <span>
        {label}
        {hint && <InfoTip label={typeof label === "string" ? `About ${label}` : "About this figure"}>{hint}</InfoTip>}
      </span>
      <AnimatedValue className={tone} value={value} />
      {suffix && <i className={`metric-suffix ${tone ?? ""}`}>{suffix}</i>}
      {small}
      {extra && <div className="metric-extra">{extra}</div>}
    </div>
  );
}

/** An info icon that reveals a short explanation on hover or keyboard focus. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <span className="tip">
      <button type="button" className="tip-trigger" aria-label={label} aria-describedby={id}>
        <Info size={12} aria-hidden="true" />
      </button>
      <span role="tooltip" id={id} className="tip-body">{children}</span>
    </span>
  );
}

/** A label with a dotted underline that explains itself in a small tooltip below, on hover or keyboard focus. */
export function LabelTip({ label, children }: { label: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <span className="label-tip">
      <span className="label-tip-text" tabIndex={0} aria-describedby={id}>{label}</span>
      <span role="tooltip" id={id} className="label-tip-body">{children}</span>
    </span>
  );
}

/** Wraps a value so its tooltip opens on hover or focus, e.g. full precision behind a rounded number. */
export function Tip({ tip, children, className = "" }: { tip: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <span className={`tip tip-inline ${className}`}>
      <span className="tip-target" tabIndex={0} aria-describedby={id}>{children}</span>
      <span role="tooltip" id={id} className="tip-body">{tip}</span>
    </span>
  );
}
export function AnimatedValue({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const match = value.match(/-?[\d,.]+/);
    if (!match || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      element.textContent = value;
      return;
    }
    const raw = match[0];
    const target = Number(raw.replaceAll(",", ""));
    if (!Number.isFinite(target)) return;
    const decimalPart = raw.split(".")[1];
    const decimals = decimalPart?.length || 0;
    const integerWidth = decimals ? 0 : raw.replace(/[^\d]/g, "").length;
    const start = match.index ?? 0;
    const prefix = value.slice(0, start);
    const suffix = value.slice(start + raw.length);
    const state = { current: 0 };
    const tween = gsap.to(state, {
      current: target,
      duration: 0.85,
      ease: "power2.out",
      onUpdate: () => {
        const absolute = Math.abs(state.current);
        let formatted = decimals
          ? absolute.toFixed(decimals)
          : Math.round(absolute).toLocaleString("en-US");
        if (integerWidth > 1 && !formatted.includes(",")) {
          formatted = formatted.padStart(integerWidth, "0");
        }
        element.textContent = `${prefix}${target < 0 ? "-" : ""}${formatted}${suffix}`;
      },
      onComplete: () => {
        element.textContent = value;
      },
    });
    return () => {
      tween.kill();
    };
  }, [value]);
  return <strong ref={ref} className={className}>{value}</strong>;
}
export function money(n: number, compact = false) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: compact ? 2 : 0,
    ...(compact ? { notation: "compact" as const } : {}),
  }).format(n);
}
export function PerformanceChart({
  points,
  mini = false,
  label = "Portfolio value",
}: {
  points: number[];
  mini?: boolean;
  label?: string;
}) {
  const id = useId().replaceAll(":", "");
  const chartRef = useRef<SVGSVGElement>(null);
  const width = 800,
    height = mini ? 70 : 230;
  const min = Math.min(...points) * 0.99,
    max = Math.max(...points) * 1.01;
  const coords = points.map(
    (v, i) =>
      `${((i / (points.length - 1)) * width).toFixed(2)},${(height - 12 - ((v - min) / (max - min)) * (height - 24)).toFixed(2)}`,
  );
  const line = coords.join(" ");
  const up = points.at(-1)! >= points[0];
  useEffect(() => {
    const chart = chartRef.current;
    const trace = chart?.querySelector<SVGPolylineElement>(".chart-trace");
    const area = chart?.querySelector<SVGPolygonElement>(".chart-area");
    if (!chart || !trace || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const length = trace.getTotalLength();
    const context = gsap.context(() => {
      gsap.fromTo(
        trace,
        { strokeDasharray: length, strokeDashoffset: length },
        { strokeDashoffset: 0, duration: mini ? 0.65 : 1.15, ease: "power2.out" },
      );
      if (area) gsap.fromTo(area, { opacity: 0 }, { opacity: 1, duration: 0.8, delay: mini ? 0.1 : 0.3 });
    }, chart);
    return () => context.revert();
  }, [line, mini]);
  return (
    <svg
      ref={chartRef}
      className={mini ? "sparkline" : "performance-chart"}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${label}; starts at ${points[0].toFixed(0)}, ends at ${points.at(-1)!.toFixed(0)}`}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            style={{ stopColor: up ? "#84d7b1" : "var(--danger)" }}
            stopOpacity="0.15"
          />
          <stop offset="100%" stopColor="#84d7b1" stopOpacity="0" />
        </linearGradient>
      </defs>
      {!mini &&
        [0.2, 0.45, 0.7, 0.95].map((y) => (
          <line
            key={y}
            x1="0"
            x2={width}
            y1={height * y}
            y2={height * y}
            className="chart-grid"
          />
        ))}
      <polygon
        className="chart-area"
        points={`0,${height} ${line} ${width},${height}`}
        fill={`url(#${id})`}
      />
      <polyline
        className="chart-trace"
        points={line}
        fill="none"
        style={{ stroke: up ? "#84d7b1" : "var(--danger)" }}
        strokeWidth={mini ? 3 : 2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function StrategyFlow({
  type,
  values,
  allocations,
  compact = false,
}: {
  type: StrategyType;
  values: Values;
  allocations: Allocation[];
  compact?: boolean;
}) {
  const steps =
    type === "INDEX"
      ? ["Indicative allocation", "Capped swaps"]
      : type === "DEGEN"
        ? ["Solana tokens", "Swaps on Jupiter"]
      : type === "REBALANCED"
        ? ["Target allocation", "Swap & rebalance"]
      : type === "SUPER"
        ? ["Target allocation", "Swap, rebalance & perps"]
      : type === "SPOT"
        ? [String(values.strategy || "Lending"), "Harvest & compound"]
        : [
            `${values.underlying || "ETH"} perpetual`,
            values.direction === "Delta Neutral"
              ? "Delta hedge"
              : "Manage exposure",
          ];
  return (
    <div className={`strategy-flow ${compact ? "compact" : ""}`}>
      <div className="flow-caption">
        <span className="eyebrow">STRATEGY FLOW</span>
        <span className="live-label">
          <span />
          Live preview
        </span>
      </div>
      <div className="flow-node deposit">
        <AssetIcon symbol={String(values.asset || "USDC")} size={29} />
        <div>
          <small>DEPOSIT</small>
          <strong>{values.asset || "USDC"}</strong>
        </div>
        <span className="node-label">Base asset</span>
      </div>
      <div className="connector">
        <ArrowDown size={14} />
      </div>
      <div className="flow-node engine">
        <span className={`icon-tile ${type.toLowerCase()}`}>
          <StrategyIcon type={type} />
        </span>
        <div>
          <small>{type}</small>
          <strong>{steps[0]}</strong>
        </div>
      </div>
      {isBasketType(type) ? (
        <>
          <div className="flow-branches" />
          <div className="asset-branches">
            {allocations
              .filter((a) => a.weight > 0)
              .map((a) => (
                <div key={a.asset}>
                  <AssetIcon symbol={a.asset} size={25} />
                  <strong>{a.asset}</strong>
                  <small>{a.weight}%</small>
                </div>
              ))}
          </div>
        </>
      ) : (
        <>
          <div className="connector">
            <ArrowDown size={14} />
          </div>
          <div className="flow-node">
            <span className="icon-tile protocol">
              <Network size={18} />
            </span>
            <div>
              <small>{type === "PERPETUAL" ? "VENUE" : "PROTOCOL"}</small>
              <strong>
                {type === "PERPETUAL"
                  ? values.venue || "Hyperliquid"
                  : values.protocol || "Aave"}
              </strong>
            </div>
            {type === "PERPETUAL" && (
              <span className="node-label">{values.leverage}×</span>
            )}
          </div>
        </>
      )}
      <div className="connector">
        <ArrowDown size={14} />
      </div>
      <div className="flow-node output">
        <span className="icon-tile">
          <Check size={18} />
        </span>
        <div>
          <small>AUTOMATION</small>
          <strong>{steps[1]}</strong>
        </div>
      </div>
      <div className="flow-foot">
        <Shield size={13} /> Your parameters. Your strategy.
      </div>
    </div>
  );
}

/* ─────────────────────────── Sortable table headers ─────────────────────────── */

export type SortDir = "asc" | "desc";
export type SortState<K extends string> = { key: K; dir: SortDir } | null;
type SortValue = number | string | null | undefined;

/** Sorts rows by one column. Empty values always go last; strings compare case-insensitively. */
export function sortRows<T, K extends string>(rows: T[], sort: SortState<K>, value: (row: T, key: K) => SortValue): T[] {
  if (!sort) return rows;
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a, sort.key);
    const y = value(b, sort.key);
    const xEmpty = x === null || x === undefined || x === "";
    const yEmpty = y === null || y === undefined || y === "";
    if (xEmpty || yEmpty) return xEmpty === yEmpty ? 0 : xEmpty ? 1 : -1;
    if (typeof x === "number" && typeof y === "number") return (x - y) * sign;
    return String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true }) * sign;
  });
}

/**
 * A table header with an ↑/↓ sort button. The first click sorts by `firstDir` (high to low for numbers and
 * dates by default), the next flips it. aria-sort tells screen readers the current order.
 */
export function SortableTh<K extends string>({
  col,
  label,
  sort,
  onSort,
  className = "",
  firstDir = "desc",
  children,
}: {
  col: K;
  /** Plain-text column name, for the button's accessible label. */
  label: string;
  sort: SortState<K>;
  onSort: (next: SortState<K>) => void;
  className?: string;
  firstDir?: SortDir;
  children?: ReactNode;
}) {
  const active = sort?.key === col ? sort.dir : null;
  const next: SortDir = active ? (active === "asc" ? "desc" : "asc") : firstDir;
  const Icon = active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ArrowsDownUp;
  return (
    <th scope="col" className={className} aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : "none"}>
      <span className="sort-th">
        {children ?? label}
        <button
          type="button"
          className={`sort-btn ${active ? "active" : ""}`}
          aria-label={`Sort by ${label}, ${next === "asc" ? "ascending" : "descending"}`}
          onClick={() => onSort({ key: col, dir: next })}
        >
          <Icon size={12} weight={active ? "bold" : "regular"} aria-hidden="true" />
        </button>
      </span>
    </th>
  );
}
