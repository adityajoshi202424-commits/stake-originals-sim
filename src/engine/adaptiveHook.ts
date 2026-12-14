import {
  getBucketProbabilities,
  getMultipliers,
  RiskLevel,
  roundCurrency,
  RowCount,
} from './plinkoMath';
import { PlinkoDropOutcome } from './provablyFair';

/**
 * Silent House-Edge Rollercoaster Simulation Engine:
 * Models a realistic retention curve where:
 *  1. Normal play drifts steadily downward under house edge (~91% RTP).
 *  2. Profit spikes above starting bankroll face gentle downward pressure (~82% RTP)
 *     and a hard post-payout ceiling (~103% of baseline) so lucky runs never trigger
 *     runaway cash-out windfalls.
 *  3. Deep drawdowns trigger up to 2 strictly budgeted comeback surges per deposit:
 *     - Surge #1 (at <= 24% of deposit, e.g. ₹100 left of ₹500): favors visible mid/outer
 *       multipliers to bounce ₹100 up toward ~₹300 (60% of deposit) with a HARD CEILING
 *       at 78% of deposit (e.g. <= ₹390 on ₹500 — NEVER exceeding initial deposit!).
 *     - Surge #2 (at <= 18%): one smaller second spark toward ~38% (hard ceiling 54%).
 *  4. Once those 2 budgeted comeback surges are spent, house drain (~80% RTP) ensures
 *     the player still inevitably loses their bankroll over time.
 */

export type RetentionPhase = 'normal' | 'profit-bleed' | 'hope-1' | 'hope-2' | 'final-drain';

export interface RetentionEngineState {
  /** Reference deposit/loaded bankroll for this funding cycle */
  baselineBalance: number;
  /** Number of budgeted comeback surges already consumed in this funding cycle (max 2) */
  savesUsed: number;
  /** Whether a budgeted comeback surge is currently active */
  inHopeWindow: boolean;
  /** Target balance where the active comeback surge ends */
  hopeExitTarget: number;
  /** Cap on how many boosted drops a single surge window can grant before stopping */
  hopeDropsRemaining: number;
  /** Consecutive < 1x drops */
  consecutiveLosses: number;
}

export function createInitialRetentionState(baselineBalance: number): RetentionEngineState {
  return {
    baselineBalance: Math.max(0, baselineBalance),
    savesUsed: 0,
    inHopeWindow: false,
    hopeExitTarget: 0,
    hopeDropsRemaining: 0,
    consecutiveLosses: 0,
  };
}

export interface PhaseDecision {
  phase: RetentionPhase;
  targetRtp: number;
  punchyMultipliers: boolean;
  /** Maximum post-payout balance allowed on this drop (keeps comebacks strictly below deposit) */
  maxPostPayoutBalance: number;
  nextState: RetentionEngineState;
}

const PHASE_TARGET_RTP: Record<RetentionPhase, number> = {
  normal: 0.91,
  'profit-bleed': 0.82,
  'hope-1': 2.35,
  'hope-2': 1.75,
  'final-drain': 0.80,
};

/**
 * Evaluates the current drop's target RTP, hard post-payout ceiling, and next state.
 * 100% percentage-based & scale-invariant for ANY wallet amount ($5, ₹50, ₹500, ₹10,000+)
 * and ANY cost per ball.
 */
export function evaluateRetentionPhase(
  state: RetentionEngineState,
  currentBalance: number,
  betAmount = 1
): PhaseDecision {
  const baseline = Math.max(1e-6, state.baselineBalance);
  const safeBet = Math.max(0.01, betAmount);
  const ratio = Math.max(0, currentBalance / baseline);

  let savesUsed = state.savesUsed;
  let inHopeWindow = state.inHopeWindow;
  let hopeExitTarget = state.hopeExitTarget;
  let hopeDropsRemaining = state.hopeDropsRemaining;

  // Exit active comeback surge once partial recovery target is reached or drop budget runs out
  if (inHopeWindow && (currentBalance >= hopeExitTarget || hopeDropsRemaining <= 0)) {
    inHopeWindow = false;
    hopeDropsRemaining = 0;
  }

  // Trigger strictly budgeted comeback surges on deep drawdown (max 2 per deposit)
  // Drop budget scales dynamically with (targetGap / betAmount) so ₹50@₹1, ₹500@₹1,
  // ₹500@₹10, and ₹10,000@₹50 all follow the exact same percentage rollercoaster!
  if (!inHopeWindow && savesUsed === 0 && ratio <= 0.24 && currentBalance > 0) {
    inHopeWindow = true;
    savesUsed = 1;
    hopeExitTarget = baseline * 0.60; // e.g. 20% -> surges cleanly to ~60% (₹100->₹300 of ₹500)
    const gapBalls = Math.ceil(Math.max(1, (hopeExitTarget - currentBalance) / safeBet));
    hopeDropsRemaining = Math.max(16, Math.min(450, Math.ceil(gapBalls * 1.45)));
  } else if (!inHopeWindow && savesUsed === 1 && ratio <= 0.18 && currentBalance > 0) {
    inHopeWindow = true;
    savesUsed = 2;
    hopeExitTarget = baseline * 0.38; // smaller second spark: ~18% -> ~38%
    const gapBalls = Math.ceil(Math.max(1, (hopeExitTarget - currentBalance) / safeBet));
    hopeDropsRemaining = Math.max(10, Math.min(250, Math.ceil(gapBalls * 1.4)));
  }

  let phase: RetentionPhase;
  let maxPostPayoutBalance: number;

  if (inHopeWindow) {
    phase = savesUsed === 1 ? 'hope-1' : 'hope-2';
    // Hard ceiling strictly below initial deposit so comeback gives hope (₹100 -> ~₹300)
    // without ever jumping into profit (never ₹600 on a ₹500 deposit)
    maxPostPayoutBalance = savesUsed === 1 ? baseline * 0.76 : baseline * 0.52;
    hopeDropsRemaining = Math.max(0, hopeDropsRemaining - 1);
  } else if (ratio > 1.0) {
    phase = 'profit-bleed';
    maxPostPayoutBalance = baseline * 1.02;
  } else if (savesUsed >= 2) {
    phase = 'final-drain';
    maxPostPayoutBalance = baseline * 0.80;
  } else {
    phase = 'normal';
    maxPostPayoutBalance = ratio <= 0.85 ? baseline * 0.90 : baseline * 1.02;
  }

  return {
    phase,
    targetRtp: PHASE_TARGET_RTP[phase],
    punchyMultipliers: phase === 'hope-1' || phase === 'hope-2',
    maxPostPayoutBalance,
    nextState: {
      baselineBalance: state.baselineBalance,
      savesUsed,
      inHopeWindow,
      hopeExitTarget,
      hopeDropsRemaining,
      consecutiveLosses: state.consecutiveLosses,
    },
  };
}

// Fast bitmask-keyed cache so 10,000-ball instant simulations run in milliseconds
const tiltCache = new Map<string, number[]>();

/**
 * Exponentially tilts Stake's symmetric binomial distribution over buckets whose
 * post-payout balance stays within `maxPostPayoutBalance`.
 */
export function getTiltedBucketProbabilities(
  risk: RiskLevel,
  rows: RowCount,
  targetRtp: number,
  punchy = false,
  ceilingParams?: { currentBalance: number; betAmount: number; maxPostPayoutBalance: number }
): number[] {
  const fair = getBucketProbabilities(rows);
  const multipliers = getMultipliers(risk, rows);

  // Build symmetric eligibility bitmask of buckets that stay under the post-payout ceiling
  let eligibleMask = 0;
  if (ceilingParams) {
    const { currentBalance, betAmount, maxPostPayoutBalance } = ceilingParams;
    const afterDebit = currentBalance - betAmount;
    for (let i = 0; i < multipliers.length; i++) {
      if (afterDebit + betAmount * multipliers[i] <= maxPostPayoutBalance + 1e-6) {
        eligibleMask |= 1 << i;
      }
    }
    // Safety fallback if bet itself makes every bucket exceed ceiling: allow lowest-multiplier slots
    if (eligibleMask === 0) {
      const minM = Math.min(...multipliers);
      for (let i = 0; i < multipliers.length; i++) {
        if (multipliers[i] === minM) {
          eligibleMask |= 1 << i;
        }
      }
    }
  } else {
    eligibleMask = (1 << multipliers.length) - 1;
  }

  const cacheKey = `${risk}-${rows}-${targetRtp.toFixed(3)}-${punchy ? 'p' : 's'}-${eligibleMask}`;
  const cached = tiltCache.get(cacheKey);
  if (cached) return cached;

  let minMult = Infinity;
  let maxMult = -Infinity;
  for (let i = 0; i < multipliers.length; i++) {
    if ((eligibleMask & (1 << i)) !== 0) {
      if (multipliers[i] < minMult) minMult = multipliers[i];
      if (multipliers[i] > maxMult) maxMult = multipliers[i];
    }
  }

  const clampedTarget = Math.max(minMult * 1.02, Math.min(targetRtp, maxMult * 0.85));

  const scores = multipliers.map((m) => {
    const capped = Math.min(m, 30);
    if (!punchy) return Math.log(1 + capped);
    return m >= 2 ? Math.log(1 + capped) * 1.45 + 0.6 : Math.log(1 + capped) * 0.45;
  });

  const evaluate = (lambda: number): { probs: number[]; rtp: number } => {
    const weights = new Array<number>(fair.length);
    let sum = 0;
    for (let i = 0; i < fair.length; i++) {
      const w = (eligibleMask & (1 << i)) !== 0 ? fair[i] * Math.exp(lambda * scores[i]) : 0;
      weights[i] = w;
      sum += w;
    }
    let rtp = 0;
    for (let i = 0; i < weights.length; i++) {
      weights[i] /= sum;
      rtp += weights[i] * multipliers[i];
    }
    return { probs: weights, rtp };
  };

  if (maxMult - minMult < 1e-6) {
    const probs = evaluate(0).probs;
    tiltCache.set(cacheKey, probs);
    return probs;
  }

  let lo = -14;
  let hi = 14;
  for (let iter = 0; iter < 26; iter++) {
    const mid = (lo + hi) / 2;
    if (evaluate(mid).rtp < clampedTarget) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const probs = evaluate((lo + hi) / 2).probs;
  tiltCache.set(cacheKey, probs);
  return probs;
}

function nextUniform01(rng?: () => number): number {
  if (rng) return rng();
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

/**
 * Generates a natural-looking peg bounce path of length `rows`
 * containing exactly `bucketIndex` Right (1) steps via Fisher-Yates shuffle.
 */
export function buildNaturalPathForBucket(
  rows: RowCount,
  bucketIndex: number,
  rng?: () => number
): (0 | 1)[] {
  const path = new Array<0 | 1>(rows);
  for (let i = 0; i < rows; i++) {
    path[i] = i < bucketIndex ? 1 : 0;
  }
  for (let i = rows - 1; i > 0; i--) {
    const j = Math.floor(nextUniform01(rng) * (i + 1));
    const tmp = path[i];
    path[i] = path[j];
    path[j] = tmp;
  }
  return path;
}

export interface RetentionDropResult {
  outcome: PlinkoDropOutcome;
  nextState: RetentionEngineState;
  phase: RetentionPhase;
}

/**
 * Generates the next Plinko drop using the silent house-edge rollercoaster engine
 * with strict below-deposit comeback ceiling.
 */
export function generateRetentionPlinkoDrop(params: {
  state: RetentionEngineState;
  currentBalance: number;
  rows: RowCount;
  risk: RiskLevel;
  betAmount: number;
  nonce: number;
  decimals?: number;
  rng?: () => number;
}): RetentionDropResult {
  const { state, currentBalance, rows, risk, betAmount, nonce, decimals = 2, rng } = params;
  const decision = evaluateRetentionPhase(state, currentBalance, betAmount);
  const probs = getTiltedBucketProbabilities(
    risk,
    rows,
    decision.targetRtp,
    decision.punchyMultipliers,
    {
      currentBalance,
      betAmount,
      maxPostPayoutBalance: decision.maxPostPayoutBalance,
    }
  );
  const multipliers = getMultipliers(risk, rows);

  const u = nextUniform01(rng);
  let cumulative = 0;
  let bucketIndex = probs.length - 1;
  for (let i = 0; i < probs.length; i++) {
    cumulative += probs[i];
    if (u <= cumulative) {
      bucketIndex = i;
      break;
    }
  }

  const path = buildNaturalPathForBucket(rows, bucketIndex, rng);
  const multiplier = multipliers[bucketIndex];
  const payout = roundCurrency(betAmount * multiplier, decimals);
  const profit = roundCurrency(payout - betAmount, decimals);

  const nextState: RetentionEngineState = {
    ...decision.nextState,
    consecutiveLosses: multiplier < 1 ? state.consecutiveLosses + 1 : 0,
  };

  return {
    outcome: {
      path,
      bucketIndex,
      multiplier,
      betAmount,
      payout,
      profit,
      rows,
      risk,
      nonce,
    },
    nextState,
    phase: decision.phase,
  };
}
