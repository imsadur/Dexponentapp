import type { StrategyType } from "@/domain/strategy";

/**
 * Static explainer graphics for the strategy cards, in the style of dexponent.com's animated SVGs
 * (candles, flow lines into a "Your DTF" hub, pill chips) but static and kept subtle. No panel: the graphic
 * sits directly on the card, and chips are outlined only so they work on a selected card too.
 * They show the idea, never performance: no prices or returns. Decorative: the card text says the same.
 * Colours come from theme variables (see .sg-* in globals.css) so light and dark both work.
 */

const W = 300;
const H = 132;

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="strategy-graphic" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

type Tone = "accent" | "purple" | "pink" | "danger" | "warning" | "muted";

function Chip({ x, y, text, tone = "accent", w = 64 }: { x: number; y: number; text: string; tone?: Tone; w?: number }) {
  return (
    <g transform={`translate(${x - w / 2} ${y - 10})`}>
      <rect width={w} height="20" rx="10" className={`sg-chip sg-stroke-${tone}`} />
      <text x={w / 2} y="13.5" textAnchor="middle" className="sg-chip-text">
        {text}
      </text>
    </g>
  );
}

function Grid({ ys }: { ys: number[] }) {
  return (
    <>
      {ys.map((y) => (
        <line key={y} x1="16" y1={y} x2={W - 16} y2={y} className="sg-grid" />
      ))}
    </>
  );
}

/** Index: each token's holding sits under its indicative cap (dashed). */
function IndexGraphic() {
  const rows = [
    { t: "BTC", fill: 118, cap: 150 },
    { t: "ETH", fill: 84, cap: 118 },
    { t: "SOL", fill: 52, cap: 80 },
  ];
  return (
    <Frame>
      <Chip x={246} y={22} text="Capped" tone="purple" w={62} />
      {rows.map((r, i) => {
        const y = 50 + i * 28;
        return (
          <g key={r.t}>
            <text x="20" y={y + 8} className="sg-label">{r.t}</text>
            <rect x="56" y={y} width="220" height="10" rx="5" className="sg-track" />
            <rect x="56" y={y} width={r.fill} height="10" rx="5" className="sg-fill-purple" />
            <line x1={56 + r.cap} y1={y - 5} x2={56 + r.cap} y2={y + 15} className="sg-dash sg-stroke-purple" />
          </g>
        );
      })}
    </Frame>
  );
}

/** Spot: lending, liquidity pools and staking flow into one DTF, which compounds the yield. */
function SpotGraphic() {
  const nodes = [
    { y: 30, label: "Lending", tone: "accent" as const },
    { y: 66, label: "Liquidity pool", tone: "warning" as const },
    { y: 102, label: "Staking", tone: "accent" as const },
  ];
  const hub = { x: 226, y: 60 };
  return (
    <Frame>
      {nodes.map((n) => (
        <g key={n.label}>
          <path d={`M44 ${n.y} C 120 ${n.y}, 150 ${hub.y}, ${hub.x - 30} ${hub.y}`} className="sg-flow" />
          <circle cx="32" cy={n.y} r="11" className={`sg-node sg-stroke-${n.tone}`} />
          <circle cx="32" cy={n.y} r="4" className={`sg-fill-${n.tone}`} />
          <text x="50" y={n.y - 6} className="sg-label">{n.label}</text>
        </g>
      ))}
      <circle cx={hub.x} cy={hub.y} r="36" className="sg-halo" />
      <circle cx={hub.x} cy={hub.y} r="28" className="sg-node sg-stroke-accent sg-strong" />
      <text x={hub.x} y={hub.y - 2} textAnchor="middle" className="sg-hub">Your</text>
      <text x={hub.x} y={hub.y + 12} textAnchor="middle" className="sg-hub">DTF</text>
      <Chip x={hub.x} y={112} text="Compounds" tone="accent" w={78} />
    </Frame>
  );
}

const CANDLES = [
  { o: 104, c: 94, h: 88, l: 110 },
  { o: 94, c: 99, h: 90, l: 104 },
  { o: 99, c: 82, h: 76, l: 102 },
  { o: 82, c: 88, h: 78, l: 94 },
  { o: 88, c: 70, h: 64, l: 92 },
  { o: 70, c: 76, h: 66, l: 82 },
  { o: 76, c: 58, h: 52, l: 80 },
  { o: 58, c: 62, h: 54, l: 68 },
  { o: 62, c: 44, h: 38, l: 66 },
];

/** Perpetual: a perp chart where the strategy goes long and takes profit. */
function PerpGraphic() {
  return (
    <Frame>
      <text x="18" y="24" className="sg-title">ETH-PERP · 1H</text>
      <Grid ys={[46, 76, 106]} />
      {CANDLES.map((k, i) => {
        const x = 34 + i * 26;
        const up = k.c < k.o;
        return (
          <g key={i}>
            <line x1={x} y1={k.h} x2={x} y2={k.l} className={up ? "sg-wick-up" : "sg-wick-down"} />
            <rect x={x - 6} y={Math.min(k.o, k.c)} width="12" height={Math.max(3, Math.abs(k.o - k.c))} rx="2" className={up ? "sg-fill-accent" : "sg-fill-pink"} />
          </g>
        );
      })}
      <line x1="252" y1="34" x2="252" y2="120" className="sg-dash sg-stroke-accent" />
      <circle cx="86" cy="104" r="3.5" className="sg-fill-accent" />
      <Chip x={86} y={120} text="Long" tone="accent" w={44} />
      <circle cx="242" cy="40" r="3.5" className="sg-fill-purple" />
      <Chip x={222} y={20} text="Take profit" tone="purple" w={74} />
    </Frame>
  );
}

/** Degen: memecoin prices spike and crash; swap only, very high risk. */
function DegenGraphic() {
  const line = "M16 96 L40 90 L58 98 L76 70 L92 84 L110 40 L124 58 L140 30 L156 92 L172 104 L190 76 L206 88 L224 50 L240 112 L258 100 L284 106";
  return (
    <Frame>
      <Grid ys={[46, 76, 106]} />
      <path d={`${line} L284 124 L16 124 Z`} className="sg-area-danger" />
      <path d={line} className="sg-line-danger" />
      <circle cx="140" cy="30" r="3.5" className="sg-fill-danger" />
      <circle cx="240" cy="112" r="3.5" className="sg-fill-danger" />
      <Chip x={250} y={22} text="Memecoins" tone="danger" w={72} />
      <Chip x={52} y={22} text="Swap only" tone="muted" w={68} />
    </Frame>
  );
}

/** Rebalanced: holdings drift off their targets (dashed); triangles show the way a rebalance moves each one. */
function RebalancedGraphic() {
  const bars = [
    { t: "ETH", now: 60, target: 42 },
    { t: "cbBTC", now: 34, target: 44 },
    { t: "AERO", now: 26, target: 20 },
    { t: "LINK", now: 14, target: 20 },
  ];
  const base = 104;
  return (
    <Frame>
      <Chip x={246} y={22} text="Rebalance" tone="accent" w={72} />
      {bars.map((b, i) => {
        const x = 40 + i * 52;
        const ty = base - b.target;
        const ny = base - b.now;
        return (
          <g key={b.t}>
            <rect x={x} y={ny} width="26" height={b.now} rx="3" className="sg-fill-accent sg-soft" />
            <line x1={x - 6} y1={ty} x2={x + 32} y2={ty} className="sg-dash sg-stroke-accent" />
            {/* Triangle on the bar, between its top and the target: the way a rebalance moves it. */}
            {b.now > b.target ? (
              <path d={`M${x + 9} ${(ny + ty) / 2 - 3} l8 0 l-4 6 z`} className="sg-fill-text" />
            ) : (
              <path d={`M${x + 9} ${(ny + ty) / 2 + 3} l8 0 l-4 -6 z`} className="sg-fill-text" />
            )}
            <text x={x + 13} y={base + 14} textAnchor="middle" className="sg-label">{b.t}</text>
          </g>
        );
      })}
    </Frame>
  );
}

/** Super: one DTF with every manager tool switched on. */
function SuperGraphic() {
  const hub = { x: 150, y: 66 };
  const spokes = [
    { x: 56, y: 32, text: "Swap", tone: "accent" as const },
    { x: 244, y: 32, text: "Rebalance", tone: "purple" as const },
    { x: 56, y: 100, text: "Buy / Sell", tone: "accent" as const },
    { x: 244, y: 100, text: "Perps", tone: "warning" as const },
  ];
  return (
    <Frame>
      {spokes.map((s) => (
        <line key={s.text} x1={hub.x} y1={hub.y} x2={s.x + (s.x < hub.x ? 1 : -1) * (s.text.length > 6 ? 38 : 28)} y2={s.y} className="sg-flow" />
      ))}
      <circle cx={hub.x} cy={hub.y} r="36" className="sg-halo" />
      <circle cx={hub.x} cy={hub.y} r="28" className="sg-node sg-stroke-warning sg-strong" />
      <text x={hub.x} y={hub.y - 2} textAnchor="middle" className="sg-hub">Super</text>
      <text x={hub.x} y={hub.y + 12} textAnchor="middle" className="sg-hub">DTF</text>
      {spokes.map((s) => (
        <Chip key={s.text} x={s.x} y={s.y} text={s.text} tone={s.tone} w={s.text.length > 6 ? 76 : 56} />
      ))}
    </Frame>
  );
}

const GRAPHICS: Record<StrategyType, () => React.ReactElement> = {
  INDEX: IndexGraphic,
  SPOT: SpotGraphic,
  PERPETUAL: PerpGraphic,
  DEGEN: DegenGraphic,
  REBALANCED: RebalancedGraphic,
  SUPER: SuperGraphic,
};

/** A template's own flow: its inputs feed one DTF, with a chip naming what it earns. */
function FlowGraphic({ inputs, chip }: { inputs: string[]; chip: string }) {
  const hub = { x: 226, y: 60 };
  const gap = inputs.length > 2 ? 36 : 44;
  const top = hub.y - ((inputs.length - 1) * gap) / 2;
  const tones = ["accent", "purple", "warning"] as const;
  return (
    <Frame>
      {inputs.map((label, i) => {
        const y = top + i * gap;
        const tone = tones[i % tones.length];
        return (
          <g key={label}>
            <path d={`M44 ${y} C 120 ${y}, 150 ${hub.y}, ${hub.x - 30} ${hub.y}`} className="sg-flow" />
            <circle cx="32" cy={y} r="11" className={`sg-node sg-stroke-${tone}`} />
            <circle cx="32" cy={y} r="4" className={`sg-fill-${tone}`} />
            <text x="50" y={y - 6} className="sg-label">{label}</text>
          </g>
        );
      })}
      <circle cx={hub.x} cy={hub.y} r="36" className="sg-halo" />
      <circle cx={hub.x} cy={hub.y} r="28" className="sg-node sg-stroke-accent sg-strong" />
      <text x={hub.x} y={hub.y - 2} textAnchor="middle" className="sg-hub">Your</text>
      <text x={hub.x} y={hub.y + 12} textAnchor="middle" className="sg-hub">DTF</text>
      <Chip x={hub.x} y={112} text={chip} tone="accent" w={Math.max(64, chip.length * 6.4 + 20)} />
    </Frame>
  );
}

export function StrategyGraphic({ type, flow }: { type: StrategyType; flow?: { inputs: string[]; chip: string } }) {
  if (flow) return <FlowGraphic inputs={flow.inputs} chip={flow.chip} />;
  const Graphic = GRAPHICS[type];
  return <Graphic />;
}
