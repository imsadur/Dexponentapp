import type { StrategyType } from "./strategy";

/**
 * Manager stake: the manager's own capital in their DTF.
 *
 * - Subscribers can deposit up to `capMultiple` × the stake (e.g. $1,000 stake → $100,000 cap).
 * - Adding more stake raises the cap. Each addition is locked for the protocol's lock period from the day it's added.
 * - After the lock, the manager withdraws in parts: at most `maxWithdrawPct` of the stake at a time, once every
 *   `withdrawEveryDays`, and never so much that the cap falls below what subscribers already hold.
 *
 * The protocol sets these rules, not the manager. Values are placeholders until the contracts fix them.
 */
export const STAKE_RULES = {
  capMultiple: 100,
  minStakeUsd: 100,
  defaultStakeUsd: 1_000,
  /** Quick picks in the creation flow. */
  presetsUsd: [1_000, 10_000, 50_000],
  /** Lock per strategy type, in days. Riskier strategies lock longer. */
  lockDays: { SPOT: 120, INDEX: 180, REBALANCED: 180, PERPETUAL: 365, SUPER: 365, DEGEN: 365 } as Record<StrategyType, number>,
  maxWithdrawPct: 25,
  withdrawEveryDays: 30,
} as const;

const DAY = 86_400_000;
const cents = (n: number) => Math.round(n * 100) / 100;

export type StakeEvent = { kind: "add" | "withdraw"; usd: number; at: string };

export const raiseCap = (stakeUsd: number) => cents(Math.max(0, stakeUsd) * STAKE_RULES.capMultiple);
export const lockDaysFor = (type: StrategyType) => STAKE_RULES.lockDays[type] ?? 365;

/** "4 months", "6 months", "1 year": how the lock reads in the UI. */
export function lockLabel(days: number) {
  if (days % 365 === 0) return days === 365 ? "1 year" : `${days / 365} years`;
  const months = Math.round(days / 30);
  return `${months} month${months === 1 ? "" : "s"}`;
}

/** Problem with a stake amount entered at creation or as a top-up, or null. */
export function stakeError(usd: number, { initial }: { initial: boolean }) {
  if (!Number.isFinite(usd) || usd <= 0) return initial ? "Add your stake to launch." : "Enter an amount.";
  if (initial && usd < STAKE_RULES.minStakeUsd) return `Stake at least $${STAKE_RULES.minStakeUsd.toLocaleString("en-US")}.`;
  return null;
}

export type StakeStatus = {
  stake: number;
  locked: number;
  unlocked: number;
  cap: number;
  /** Subscriber capital already in the DTF, USD. */
  used: number;
  /** How much more subscribers can deposit before the cap. */
  room: number;
  /** When the earliest locked part unlocks (ISO), if any is locked. */
  nextUnlockAt: string | null;
  /** Largest withdrawal allowed now, USD. */
  maxWithdraw: number;
  /** Why nothing can be withdrawn now, if so. */
  withdrawBlock: string | null;
  /** When the next withdrawal is allowed (ISO), if the 30-day gap applies. */
  nextWithdrawAt: string | null;
};

/**
 * Where the stake stands: how much is locked, the cap and room left, and what can be withdrawn now.
 * Withdrawals come out of the oldest unlocked additions first.
 */
export function stakeStatus(events: StakeEvent[], type: StrategyType, used: number, now = Date.now()): StakeStatus {
  const lock = lockDaysFor(type) * DAY;
  const adds = events.filter((e) => e.kind === "add").sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const withdrawn = events.filter((e) => e.kind === "withdraw").reduce((s, e) => s + e.usd, 0);
  const stake = cents(adds.reduce((s, e) => s + e.usd, 0) - withdrawn);
  let lockedGross = 0;
  let nextUnlock: number | null = null;
  for (const a of adds) {
    const unlockAt = Date.parse(a.at) + lock;
    if (unlockAt > now) {
      lockedGross += a.usd;
      nextUnlock = nextUnlock === null ? unlockAt : Math.min(nextUnlock, unlockAt);
    }
  }
  const locked = cents(Math.min(stake, lockedGross));
  const unlocked = cents(Math.max(0, stake - locked));
  const cap = raiseCap(stake);
  const room = cents(Math.max(0, cap - used));
  const lastWithdraw = events.filter((e) => e.kind === "withdraw").reduce((m, e) => Math.max(m, Date.parse(e.at)), 0);
  const gapEnds = lastWithdraw ? lastWithdraw + STAKE_RULES.withdrawEveryDays * DAY : 0;
  // Keep enough stake to back what subscribers already hold.
  const backing = used / STAKE_RULES.capMultiple;
  const max = cents(Math.max(0, Math.min(unlocked, (stake * STAKE_RULES.maxWithdrawPct) / 100, stake - backing)));
  const withdrawBlock =
    stake <= 0
      ? "No stake to withdraw."
      : unlocked <= 0
        ? `Your stake is locked until ${dateShort(nextUnlock)}.`
        : gapEnds > now
          ? `One withdrawal every ${STAKE_RULES.withdrawEveryDays} days. Next on ${dateShort(gapEnds)}.`
          : max <= 0
            ? `Subscribers hold ${usdShort(used)}, so your stake must stay at least ${usdShort(backing)}.`
            : null;
  return {
    stake,
    locked,
    unlocked,
    cap,
    used: cents(used),
    room,
    nextUnlockAt: nextUnlock === null ? null : new Date(nextUnlock).toISOString(),
    maxWithdraw: withdrawBlock ? 0 : max,
    withdrawBlock,
    nextWithdrawAt: gapEnds > now ? new Date(gapEnds).toISOString() : null,
  };
}

/** Problem with a withdrawal amount, or null. */
export function stakeWithdrawError(usd: number, status: StakeStatus) {
  if (status.withdrawBlock) return status.withdrawBlock;
  if (!Number.isFinite(usd) || usd <= 0) return "Enter an amount.";
  if (usd > status.maxWithdraw + 1e-9) return `You can withdraw up to ${usdShort(status.maxWithdraw)} now.`;
  return null;
}

/** Subscriber deposits above the room left under the cap are refused. */
export function capError(amountUsd: number, room: number | null) {
  // Empty or invalid amounts are the amount validator's job, not the cap's.
  if (room === null || !(amountUsd > 0) || amountUsd <= room + 1e-9) return null;
  return room <= 0 ? "This DTF is full" : `Only ${usdShort(room)} left before this DTF is full`;
}

function dateShort(ms: number | null) {
  return ms === null ? "—" : new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
function usdShort(n: number) {
  return `$${cents(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
