import {
  evaluateRetentionPhase,
  RetentionEngineState,
} from './adaptiveHook';
import {
  CardRank,
  CardSuit,
  DiceMode,
  evaluateBlackjackHand,
  getKenoHitProbability,
  getKenoPaytable,
  getWheelSegments,
  KenoRisk,
  PlayingCard,
  WheelRisk,
  WheelSegment,
  WheelSegmentsCount,
} from './originalsMath';

function nextUniform01(rng?: () => number): number {
  if (rng) return Math.max(0, Math.min(1 - 1e-12, rng()));
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function shuffleWithRng<T>(arr: T[], rng?: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextUniform01(rng) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Exponentially tilts discrete outcome probabilities over eligible outcomes
 * whose post-payout balance stays within `maxPostPayoutBalance`.
 */
function tiltDiscreteDistribution(params: {
  baseProbs: number[];
  multipliers: number[];
  targetRtp: number;
  punchy: boolean;
  currentBalance: number;
  betAmount: number;
  maxPostPayoutBalance: number;
}): number[] {
  const {
    baseProbs,
    multipliers,
    targetRtp,
    punchy,
    currentBalance,
    betAmount,
    maxPostPayoutBalance,
  } = params;
  const n = baseProbs.length;
  const afterDebit = currentBalance - betAmount;

  const eligible = new Array<boolean>(n).fill(false);
  let eligibleCount = 0;
  for (let i = 0; i < n; i++) {
    if (afterDebit + betAmount * multipliers[i] <= maxPostPayoutBalance + 1e-6) {
      eligible[i] = true;
      eligibleCount++;
    }
  }
  if (eligibleCount === 0) {
    const minM = Math.min(...multipliers);
    for (let i = 0; i < n; i++) {
      if (multipliers[i] === minM) eligible[i] = true;
    }
  }

  let minMult = Infinity;
  let maxMult = -Infinity;
  for (let i = 0; i < n; i++) {
    if (eligible[i]) {
      if (multipliers[i] < minMult) minMult = multipliers[i];
      if (multipliers[i] > maxMult) maxMult = multipliers[i];
    }
  }

  const clampedTarget = clamp(targetRtp, minMult, maxMult * 0.9);
  const scores = multipliers.map((m) => {
    const capped = Math.min(m, 35);
    if (!punchy) return Math.log(1 + capped);
    return m >= 1.5 ? Math.log(1 + capped) * 1.4 + 0.55 : Math.log(1 + capped) * 0.45;
  });

  const evalLambda = (lambda: number): { probs: number[]; rtp: number } => {
    const w = new Array<number>(n).fill(0);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (!eligible[i]) continue;
      const val = baseProbs[i] * Math.exp(lambda * scores[i]);
      w[i] = val;
      sum += val;
    }
    if (sum <= 0) {
      const idx = multipliers.indexOf(minMult);
      w[Math.max(0, idx)] = 1;
      return { probs: w, rtp: minMult };
    }
    let rtp = 0;
    for (let i = 0; i < n; i++) {
      w[i] /= sum;
      rtp += w[i] * multipliers[i];
    }
    return { probs: w, rtp };
  };

  if (maxMult - minMult < 1e-6) return evalLambda(0).probs;

  let lo = -16;
  let hi = 16;
  for (let iter = 0; iter < 28; iter++) {
    const mid = (lo + hi) / 2;
    if (evalLambda(mid).rtp < clampedTarget) lo = mid;
    else hi = mid;
  }
  return evalLambda((lo + hi) / 2).probs;
}

function sampleIndex(probs: number[], rng?: () => number): number {
  let u = nextUniform01(rng);
  for (let i = 0; i < probs.length; i++) {
    u -= probs[i];
    if (u <= 0) return i;
  }
  return probs.length - 1;
}

/* ============================================================================
   1. CRASH — Near-Miss Snaps, FOMO Spectate Moonshots & Budgeted Comebacks
   ============================================================================ */

export interface HookedCrashResult {
  crashPoint: number;
  nextState: RetentionEngineState;
}

export function generateHookedCrashPoint(params: {
  state: RetentionEngineState;
  currentBalance: number;
  betAmount: number;
  cashoutTarget: number | null;
  isSpectating: boolean;
  rng?: () => number;
}): HookedCrashResult {
  const { state, currentBalance, betAmount, cashoutTarget, isSpectating, rng } = params;

  // FOMO Spectate Hook: when player sits out, show tempting dramatic flights so they jump back in
  if (isSpectating || betAmount <= 0) {
    const u = nextUniform01(rng);
    let cp: number;
    if (u < 0.03) {
      cp = 1.0;
    } else if (u < 0.16) {
      // Occasional FOMO rocket (4x - 28x) while player is watching!
      cp = Math.round((4 + Math.pow(nextUniform01(rng), 1.8) * 24) * 100) / 100;
    } else {
      const raw = Math.floor(99 / (1 - Math.min(0.996, u))) / 100;
      cp = Math.max(1.01, Math.min(85, raw));
    }
    return { crashPoint: cp, nextState: state };
  }

  // Note: currentBalance passed here is balance BEFORE debit (so post-debit = currentBalance - betAmount)
  const decision = evaluateRetentionPhase(state, currentBalance, betAmount);
  const afterDebit = Math.max(0, currentBalance - betAmount);
  const maxSafeMult = Math.max(
    1.0,
    (decision.maxPostPayoutBalance - afterDebit) / Math.max(1e-6, betAmount)
  );

  // Target used for EV calculation (if pure manual cashout, estimate typical 2.0x ambition)
  const target = cashoutTarget !== null && cashoutTarget >= 1.01 ? cashoutTarget : 2.0;
  const projectedBal = afterDebit + betAmount * target;
  const pFair = Math.min(0.99, 0.99 / target);

  let shouldWin = false;
  if (projectedBal <= decision.maxPostPayoutBalance + 1e-6) {
    const pWin = clamp(pFair * (decision.targetRtp / 0.99), 0.015, 0.91);
    shouldWin = nextUniform01(rng) < pWin;
  }

  let cp: number;
  if (shouldWin) {
    // Clean win above target; if manual-only, still cap flight below ceiling so user can't bust the house!
    const overshoot = 1.08 + Math.pow(nextUniform01(rng), 2.1) * (decision.punchyMultipliers ? 3.2 : 1.9);
    const rawWinCp = Math.round(target * overshoot * 100) / 100;
    if (cashoutTarget === null) {
      const capped = Math.max(1.08, Math.floor(Math.min(rawWinCp, maxSafeMult) * 100) / 100);
      cp = capped;
    } else {
      cp = Math.max(Math.round((target + 0.03) * 100) / 100, rawWinCp);
    }
  } else {
    // Psychology of Crash Loss: heart-stopping near-misses just below target!
    const style = nextUniform01(rng);
    const upperCap = Math.max(1.0, Math.min(target - 0.01, maxSafeMult));
    if (upperCap <= 1.01 || style < 0.09) {
      // Instant rug-pull bust (1.00x - 1.04x)
      cp = style < 0.04 ? 1.0 : Math.round((1.01 + nextUniform01(rng) * 0.04) * 100) / 100;
    } else if (style < 0.64) {
      // Brutal near-miss: 86% to 99% of target (e.g. 1.87x - 1.98x right before 2.00x!)
      const frac = 0.86 + nextUniform01(rng) * 0.13;
      const near = Math.min(upperCap, Math.max(1.01, target * frac));
      cp = Math.floor(near * 100) / 100;
    } else {
      // Early-to-mid snap
      const span = Math.max(0.02, upperCap - 1.05);
      cp = Math.floor((1.05 + nextUniform01(rng) * span * 0.78) * 100) / 100;
    }
    if (cashoutTarget !== null && cp >= cashoutTarget) {
      cp = Math.max(1.0, Math.floor((cashoutTarget - 0.01) * 100) / 100);
    }
  }

  return {
    crashPoint: Math.max(1.0, Math.round(cp * 100) / 100),
    nextState: {
      ...decision.nextState,
      consecutiveLosses: shouldWin ? 0 : decision.nextState.consecutiveLosses + 1,
    },
  };
}

/* ============================================================================
   2. DICE — Hairline Near-Miss Slider Rolls & Below-Deposit Comebacks
   ============================================================================ */

export interface HookedDiceResult {
  roll: number;
  nextState: RetentionEngineState;
}

export function generateHookedDiceRoll(params: {
  state: RetentionEngineState;
  currentBalance: number;
  betAmount: number;
  target: number;
  mode: DiceMode;
  rng?: () => number;
}): HookedDiceResult {
  const { state, currentBalance, betAmount, target, mode, rng } = params;
  const decision = evaluateRetentionPhase(state, currentBalance, betAmount);

  const fairWinProb = clamp((mode === 'over' ? 100 - target : target) / 100, 0.02, 0.98);
  const multiplier = 0.99 / fairWinProb;
  const afterDebit = Math.max(0, currentBalance - betAmount);
  const projectedBal = afterDebit + betAmount * multiplier;

  let shouldWin = false;
  if (projectedBal <= decision.maxPostPayoutBalance + 1e-6) {
    const pWin = clamp(fairWinProb * (decision.targetRtp / 0.99), 0.005, 0.93);
    shouldWin = nextUniform01(rng) < pWin;
  }

  let roll: number;
  if (shouldWin) {
    if (mode === 'over') {
      const lo = Math.min(99.99, target + 0.01);
      roll = lo + nextUniform01(rng) * Math.max(0.01, 100 - lo);
    } else {
      const hi = Math.max(0.01, target - 0.01);
      roll = nextUniform01(rng) * hi;
    }
  } else {
    // 60% agonizing hairline near-miss right outside the green zone!
    const nearMiss = nextUniform01(rng) < 0.6;
    if (mode === 'over') {
      if (nearMiss) {
        const delta = 0.04 + Math.pow(nextUniform01(rng), 1.6) * Math.min(3.5, Math.max(0.2, target * 0.15));
        roll = Math.max(0, target - delta);
      } else {
        roll = nextUniform01(rng) * target;
      }
    } else {
      if (nearMiss) {
        const delta =
          0.04 + Math.pow(nextUniform01(rng), 1.6) * Math.min(3.5, Math.max(0.2, (100 - target) * 0.15));
        roll = Math.min(100, target + delta);
      } else {
        roll = target + nextUniform01(rng) * Math.max(0.01, 100 - target);
      }
    }
  }

  const cleanRoll = Math.round(clamp(roll, 0, 100) * 100) / 100;
  // Guarantee outcome strictly obeys win/loss decision
  const finalRoll = shouldWin
    ? mode === 'over'
      ? Math.max(Math.min(100, Math.round((target + 0.01) * 100) / 100), cleanRoll)
      : Math.min(Math.max(0, Math.round((target - 0.01) * 100) / 100), cleanRoll)
    : mode === 'over'
      ? Math.min(target, cleanRoll)
      : Math.max(target, cleanRoll);

  return {
    roll: finalRoll,
    nextState: {
      ...decision.nextState,
      consecutiveLosses: shouldWin ? 0 : decision.nextState.consecutiveLosses + 1,
    },
  };
}

/* ============================================================================
   3. LIMBO — Heart-Stopping Near-Miss Counters & Big Green Overshoots
   ============================================================================ */

export interface HookedLimboResult {
  outcome: number;
  nextState: RetentionEngineState;
}

export function generateHookedLimboOutcome(params: {
  state: RetentionEngineState;
  currentBalance: number;
  betAmount: number;
  targetMultiplier: number;
  rng?: () => number;
}): HookedLimboResult {
  const { state, currentBalance, betAmount, targetMultiplier, rng } = params;
  const target = Math.max(1.01, targetMultiplier);
  const decision = evaluateRetentionPhase(state, currentBalance, betAmount);

  const fairWinProb = clamp(0.99 / target, 0.000001, 0.9802);
  const afterDebit = Math.max(0, currentBalance - betAmount);
  const projectedBal = afterDebit + betAmount * target;

  let shouldWin = false;
  if (projectedBal <= decision.maxPostPayoutBalance + 1e-6) {
    const pWin = clamp(fairWinProb * (decision.targetRtp / 0.99), 0.000001, 0.93);
    shouldWin = nextUniform01(rng) < pWin;
  }

  let outcome: number;
  if (shouldWin) {
    // Authentic Pareto overshoot above target (thrilling green splash!)
    const u = clamp(nextUniform01(rng), 0.02, 0.992);
    const mult = target / Math.pow(1 - u * 0.72, 1.05);
    outcome = Math.max(target, Math.min(1000000, Math.round(mult * 100) / 100));
  } else {
    const style = nextUniform01(rng);
    if (style < 0.56) {
      // Agonizing near-miss: 88% to 99.4% of target (e.g., 1.94x on 2.00x!)
      const frac = 0.88 + Math.pow(nextUniform01(rng), 0.7) * 0.114;
      outcome = Math.max(1.0, Math.floor(target * frac * 100) / 100);
    } else {
      const span = Math.max(0.01, target - 1.01);
      outcome = Math.max(1.0, Math.floor((1.0 + Math.pow(nextUniform01(rng), 1.7) * span * 0.85) * 100) / 100);
    }
    if (outcome >= target) {
      outcome = Math.max(1.0, Math.floor((target - 0.01) * 100) / 100);
    }
  }

  return {
    outcome,
    nextState: {
      ...decision.nextState,
      consecutiveLosses: shouldWin ? 0 : decision.nextState.consecutiveLosses + 1,
    },
  };
}

/* ============================================================================
   4. KENO — Tilted Hypergeometric Hit Counts + Spatial Adjacent Near-Misses
   ============================================================================ */

export interface HookedKenoResult {
  drawnTiles: number[];
  hits: number;
  multiplier: number;
  nextState: RetentionEngineState;
}

export function generateHookedKenoDraw(params: {
  state: RetentionEngineState;
  currentBalance: number;
  betAmount: number;
  selectedTiles: number[];
  risk: KenoRisk;
  rng?: () => number;
}): HookedKenoResult {
  const { state, currentBalance, betAmount, selectedTiles, risk, rng } = params;
  const picks = selectedTiles.length;
  const decision = evaluateRetentionPhase(state, currentBalance, betAmount);

  const paytable = getKenoPaytable(risk, picks);
  const baseProbs: number[] = [];
  for (let h = 0; h <= picks; h++) {
    baseProbs.push(getKenoHitProbability(picks, h));
  }

  const tilted = tiltDiscreteDistribution({
    baseProbs,
    multipliers: [...paytable],
    targetRtp: decision.targetRtp,
    punchy: decision.punchyMultipliers,
    currentBalance,
    betAmount,
    maxPostPayoutBalance: decision.maxPostPayoutBalance,
  });

  const chosenHits = sampleIndex(tilted, rng);
  const multiplier = paytable[chosenHits] ?? 0;

  // Build 10-tile draw containing exactly `chosenHits` selected tiles
  const selectedSet = new Set(selectedTiles);
  const shuffledSelected = shuffleWithRng(selectedTiles, rng);
  const hitPart = shuffledSelected.slice(0, chosenHits);

  // Spatial near-miss weighting: unselected tiles orthogonally adjacent to purple picks weigh 3x heavier!
  const adjacentSet = new Set<number>();
  for (const tile of selectedTiles) {
    const idx = tile - 1;
    const r = Math.floor(idx / 8);
    const c = idx % 8;
    const dirs = [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ];
    for (const [nr, nc] of dirs) {
      if (nr >= 0 && nr < 5 && nc >= 0 && nc < 8) {
        const nTile = nr * 8 + nc + 1;
        if (!selectedSet.has(nTile)) adjacentSet.add(nTile);
      }
    }
  }

  const missNeeded = 10 - chosenHits;
  const unselectedPool: { tile: number; weight: number }[] = [];
  for (let t = 1; t <= 40; t++) {
    if (!selectedSet.has(t)) {
      unselectedPool.push({
        tile: t,
        weight: multiplier < 1 && adjacentSet.has(t) ? 3.2 : 1.0,
      });
    }
  }

  const missPart: number[] = [];
  const poolCopy = [...unselectedPool];
  for (let k = 0; k < missNeeded && poolCopy.length > 0; k++) {
    const totalW = poolCopy.reduce((s, item) => s + item.weight, 0);
    let pick = nextUniform01(rng) * totalW;
    let chosenIdx = poolCopy.length - 1;
    for (let i = 0; i < poolCopy.length; i++) {
      pick -= poolCopy[i].weight;
      if (pick <= 0) {
        chosenIdx = i;
        break;
      }
    }
    missPart.push(poolCopy[chosenIdx].tile);
    poolCopy.splice(chosenIdx, 1);
  }

  const drawnTiles = shuffleWithRng([...hitPart, ...missPart], rng);

  return {
    drawnTiles,
    hits: chosenHits,
    multiplier,
    nextState: {
      ...decision.nextState,
      consecutiveLosses: multiplier >= 1 ? 0 : decision.nextState.consecutiveLosses + 1,
    },
  };
}

/* ============================================================================
   5. WHEEL — Tilted Segment Selection + Jackpot-Adjacent Pin Near-Misses
   ============================================================================ */

export interface HookedWheelResult {
  segmentIndex: number;
  segment: WheelSegment;
  multiplier: number;
  /** Offset inside segment (-0.42..+0.42) so near-miss pins visually barely slip past jackpots! */
  sliceJitterFrac: number;
  nextState: RetentionEngineState;
}

export function generateHookedWheelSpin(params: {
  state: RetentionEngineState;
  currentBalance: number;
  betAmount: number;
  risk: WheelRisk;
  segments: WheelSegmentsCount;
  rng?: () => number;
}): HookedWheelResult {
  const { state, currentBalance, betAmount, risk, segments, rng } = params;
  const decision = evaluateRetentionPhase(state, currentBalance, betAmount);

  const ring = getWheelSegments(risk, segments);
  const ringMults = ring.map((s) => s.multiplier);
  const n = ring.length;
  const baseProbs = new Array<number>(n).fill(1 / n);

  const tilted = tiltDiscreteDistribution({
    baseProbs,
    multipliers: ringMults,
    targetRtp: decision.targetRtp,
    punchy: decision.punchyMultipliers,
    currentBalance,
    betAmount,
    maxPostPayoutBalance: decision.maxPostPayoutBalance,
  });

  let segmentIndex = sampleIndex(tilted, rng);
  const multiplier = ringMults[segmentIndex] ?? 0;
  let sliceJitterFrac = (nextUniform01(rng) - 0.5) * 0.56;

  // Physical near-miss: when landing on 0.00x, prefer a 0.00x slice directly beside the highest jackpot!
  if (multiplier === 0 && nextUniform01(rng) < 0.65) {
    const maxRingMult = Math.max(...ringMults);
    const jackpotAdjZeros: { idx: number; side: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (ringMults[i] !== 0) continue;
      const prev = ringMults[(i - 1 + n) % n];
      const next = ringMults[(i + 1) % n];
      if (prev >= maxRingMult * 0.7) jackpotAdjZeros.push({ idx: i, side: -1 });
      else if (next >= maxRingMult * 0.7) jackpotAdjZeros.push({ idx: i, side: 1 });
    }
    if (jackpotAdjZeros.length > 0) {
      const picked = jackpotAdjZeros[Math.floor(nextUniform01(rng) * jackpotAdjZeros.length)];
      segmentIndex = picked.idx;
      // Nudge pin right near the border of the jackpot segment!
      sliceJitterFrac = picked.side * (0.31 + nextUniform01(rng) * 0.11);
    }
  }

  return {
    segmentIndex,
    segment: ring[segmentIndex],
    multiplier,
    sliceJitterFrac,
    nextState: {
      ...decision.nextState,
      consecutiveLosses: multiplier >= 1 ? 0 : decision.nextState.consecutiveLosses + 1,
    },
  };
}

/* ============================================================================
   6. BLACKJACK — Silent House-Advantage Shoe Selection & Comeback Busts
   ============================================================================ */

const BJ_RANKS: readonly CardRank[] = [
  'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K',
];
const BJ_SUITS: readonly CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

function cardNumericVal(rank: CardRank): number {
  if (rank === 'A') return 11;
  if (rank === 'K' || rank === 'Q' || rank === 'J') return 10;
  return Number(rank);
}

let bjCardSeq = 1;

function makeCard(rank: CardRank, rng?: () => number, faceDown = false): PlayingCard {
  return {
    id: `bjh-${Date.now()}-${bjCardSeq++}`,
    rank,
    suit: BJ_SUITS[Math.floor(nextUniform01(rng) * BJ_SUITS.length)],
    faceDown,
  };
}

function pickWeightedRank(weights: number[], rng?: () => number): CardRank {
  const total = weights.reduce((a, b) => a + b, 0);
  let u = nextUniform01(rng) * total;
  for (let i = 0; i < BJ_RANKS.length; i++) {
    u -= weights[i];
    if (u <= 0) return BJ_RANKS[i];
  }
  return BJ_RANKS[BJ_RANKS.length - 1];
}

export function drawHookedBlackjackCard(params: {
  state: RetentionEngineState;
  currentBalance: number;
  betAmount: number;
  role: 'player-deal' | 'dealer-deal' | 'player-hit' | 'dealer-hit';
  playerCards: readonly PlayingCard[];
  dealerCards: readonly PlayingCard[];
  faceDown?: boolean;
  rng?: () => number;
}): { card: PlayingCard; nextState: RetentionEngineState } {
  const {
    state,
    currentBalance,
    betAmount,
    role,
    playerCards,
    dealerCards,
    faceDown = false,
    rng,
  } = params;
  const decision = evaluateRetentionPhase(state, currentBalance, betAmount);

  const afterDebit = Math.max(0, currentBalance - betAmount);
  const winWouldExceedCeiling = afterDebit + betAmount * 2.0 > decision.maxPostPayoutBalance + 1e-6;
  const favorPlayer = decision.punchyMultipliers && !winWouldExceedCeiling;
  const favorHouse =
    winWouldExceedCeiling ||
    decision.phase === 'profit-bleed' ||
    decision.phase === 'final-drain' ||
    (decision.phase === 'normal' && nextUniform01(rng) < 0.48);

  const weights = BJ_RANKS.map(() => 1.0);
  const pEval = evaluateBlackjackHand(playerCards, { lockSoft: true });

  if (role === 'player-hit') {
    for (let i = 0; i < BJ_RANKS.length; i++) {
      const test = evaluateBlackjackHand([
        ...playerCards,
        { id: 't', rank: BJ_RANKS[i], suit: 'spades' },
      ]);
      if (favorPlayer) {
        if (!test.isBust && test.bestTotal >= 18) weights[i] = 2.6;
        else if (test.isBust) weights[i] = 0.35;
      } else if (favorHouse) {
        if (test.isBust) weights[i] = winWouldExceedCeiling ? 3.8 : 2.1;
        else if (test.bestTotal === 21) weights[i] = 0.25;
      }
    }
  } else if (role === 'dealer-hit') {
    const targetToBeat = pEval.isBust ? 17 : pEval.bestTotal;
    for (let i = 0; i < BJ_RANKS.length; i++) {
      const test = evaluateBlackjackHand([
        ...dealerCards,
        { id: 't', rank: BJ_RANKS[i], suit: 'spades' },
      ]);
      if (favorPlayer) {
        if (test.isBust) weights[i] = 2.9;
        else if (test.bestTotal >= 17 && test.bestTotal < targetToBeat) weights[i] = 2.2;
        else if (test.bestTotal > targetToBeat && !test.isBust) weights[i] = 0.35;
      } else if (favorHouse) {
        // Classic heart-breaking dealer draw (pulls 20 or 21 to edge out player's 19/20!)
        if (!test.isBust && test.bestTotal > targetToBeat && test.bestTotal >= 17) {
          weights[i] = winWouldExceedCeiling ? 6.5 : 3.4;
        } else if (!test.isBust && test.bestTotal === targetToBeat && test.bestTotal >= 17) {
          weights[i] = 1.6;
        } else if (test.isBust) {
          weights[i] = winWouldExceedCeiling ? 0.1 : 0.38;
        }
      }
    }
  } else if (role === 'dealer-deal' && dealerCards.length === 1) {
    for (let i = 0; i < BJ_RANKS.length; i++) {
      const test = evaluateBlackjackHand([
        ...dealerCards,
        { id: 't', rank: BJ_RANKS[i], suit: 'spades' },
      ]);
      if (favorHouse) {
        if (test.bestTotal >= 19 && test.bestTotal <= 21)
          weights[i] = winWouldExceedCeiling ? 3.8 : 2.1;
        else if (test.bestTotal >= 12 && test.bestTotal <= 16) weights[i] = 0.6;
      } else if (favorPlayer) {
        if (test.bestTotal >= 12 && test.bestTotal <= 16) weights[i] = 2.1;
        else if (test.isBlackjack) weights[i] = 0.2;
      }
    }
  } else if (role === 'player-deal' && playerCards.length === 1) {
    for (let i = 0; i < BJ_RANKS.length; i++) {
      const v = cardNumericVal(BJ_RANKS[i]);
      const test = evaluateBlackjackHand([
        ...playerCards,
        { id: 't', rank: BJ_RANKS[i], suit: 'spades' },
      ]);
      if (favorPlayer && (test.bestTotal === 20 || test.bestTotal === 21)) {
        weights[i] = 2.1;
      } else if (favorHouse && test.isBlackjack) {
        weights[i] = winWouldExceedCeiling ? 0.08 : 0.45;
      } else if (favorHouse && test.bestTotal >= 13 && test.bestTotal <= 16 && v <= 9) {
        weights[i] = 1.6;
      }
    }
  }

  const chosenRank = pickWeightedRank(weights, rng);
  return {
    card: makeCard(chosenRank, rng, faceDown),
    nextState: decision.nextState,
  };
}
