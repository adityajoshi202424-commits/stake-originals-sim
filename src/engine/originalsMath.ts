import { binomialCoefficient } from './plinkoMath';
import { generateStakeFloats } from './provablyFair';

export interface SeedTuple {
  serverSeed: string;
  clientSeed: string;
  nonce: number;
}

/* ============================================================================
   1. CRASH (99.00% RTP, M(t) = exp(0.06 * t))
   ============================================================================ */

export const CRASH_GROWTH_RATE = 0.06;

export function crashMultiplierFromFloat(u: number): number {
  const clamped = Math.max(0, Math.min(1 - 1e-12, u));
  if (clamped < 0.01) return 1.0;
  const raw = Math.floor(99 / (1 - clamped)) / 100;
  return Math.max(1.0, Math.min(1000000.0, raw));
}

export function generateStakeCrashPoint(seeds: SeedTuple): number {
  const [u] = generateStakeFloats(seeds.serverSeed, seeds.clientSeed, seeds.nonce, 1);
  return crashMultiplierFromFloat(u);
}

export function crashMultiplierAtTime(elapsedSec: number): number {
  return Math.exp(CRASH_GROWTH_RATE * Math.max(0, elapsedSec));
}

export function crashDurationForMultiplier(multiplier: number): number {
  if (multiplier <= 1) return 0;
  return Math.log(multiplier) / CRASH_GROWTH_RATE;
}

/* ============================================================================
   2. DICE (99.00% RTP, 0.00..100.00, Roll Over / Roll Under)
   ============================================================================ */

export type DiceMode = 'over' | 'under';

export interface DiceParams {
  mode: DiceMode;
  target: number; // [2.00, 98.00]
  winChance: number; // [2.00, 98.00]
  multiplier: number; // [1.0102, 49.5000]
}

export function computeDiceFromTarget(target: number, mode: DiceMode): DiceParams {
  const cleanTarget = Math.max(2, Math.min(98, Math.round(target * 100) / 100));
  const winChance = mode === 'over' ? 100 - cleanTarget : cleanTarget;
  const clampedChance = Math.max(2, Math.min(98, Math.round(winChance * 10000) / 10000));
  const multiplier = Math.round((99 / clampedChance) * 10000) / 10000;
  return { mode, target: cleanTarget, winChance: clampedChance, multiplier };
}

export function computeDiceFromChance(chance: number, mode: DiceMode): DiceParams {
  const cleanChance = Math.max(2, Math.min(98, Math.round(chance * 10000) / 10000));
  const target =
    mode === 'over'
      ? Math.round((100 - cleanChance) * 100) / 100
      : Math.round(cleanChance * 100) / 100;
  const multiplier = Math.round((99 / cleanChance) * 10000) / 10000;
  return { mode, target: Math.max(2, Math.min(98, target)), winChance: cleanChance, multiplier };
}

export function computeDiceFromMultiplier(mult: number, mode: DiceMode): DiceParams {
  const cleanMult = Math.max(1.0102, Math.min(49.5, mult));
  const chance = 99 / cleanMult;
  return computeDiceFromChance(chance, mode);
}

export function diceRollFromFloat(u: number): number {
  const clamped = Math.max(0, Math.min(1 - 1e-12, u));
  return Math.floor(clamped * 10001) / 100;
}

export function generateStakeDiceRoll(seeds: SeedTuple): number {
  const [u] = generateStakeFloats(seeds.serverSeed, seeds.clientSeed, seeds.nonce, 1);
  return diceRollFromFloat(u);
}

export function isDiceWin(roll: number, target: number, mode: DiceMode): boolean {
  return mode === 'over' ? roll > target : roll < target;
}

/* ============================================================================
   3. LIMBO (99.00% RTP, 1.00x .. 1,000,000.00x)
   ============================================================================ */

export function limboMultiplierFromFloat(u: number): number {
  const clamped = Math.max(0, Math.min(1 - 1e-12, u));
  const raw = Math.floor(99 / (1 - clamped)) / 100;
  return Math.max(1.0, Math.min(1000000.0, raw));
}

export function generateStakeLimboOutcome(seeds: SeedTuple): number {
  const [u] = generateStakeFloats(seeds.serverSeed, seeds.clientSeed, seeds.nonce, 1);
  return limboMultiplierFromFloat(u);
}

export function computeLimboWinChance(targetMultiplier: number): number {
  const clamped = Math.max(1.01, Math.min(1000000, targetMultiplier));
  return 99 / clamped;
}

export function computeLimboTargetFromChance(winChancePct: number): number {
  const clamped = Math.max(0.000099, Math.min(98.01980198, winChancePct));
  return Math.max(1.01, Math.min(1000000, Math.round((99 / clamped) * 100) / 100));
}

/* ============================================================================
   4. KENO (8x5 = 40 Tiles, 10-Ball Fisher-Yates Draw, 40 Exact Paytables)
   ============================================================================ */

export type KenoRisk = 'classic' | 'low' | 'medium' | 'high';

export const KENO_RISKS: readonly KenoRisk[] = ['classic', 'low', 'medium', 'high'];

/**
 * Complete Exact Stake Keno Paytable Matrix (All 4 Risks x 1-10 Picks, indexed 0..picks).
 */
export const STAKE_KENO_PAYTABLES: Record<KenoRisk, Record<number, readonly number[]>> = {
  classic: {
    1: [0, 3.96],
    2: [0, 1.9, 4.5],
    3: [0, 1, 3.1, 10.4],
    4: [0, 0.8, 1.8, 5, 22.5],
    5: [0, 0.25, 1.4, 4.1, 16.5, 36],
    6: [0, 0, 1, 3.68, 7, 16.5, 40],
    7: [0, 0, 0.47, 3, 4.5, 14, 31, 60],
    8: [0, 0, 0, 2.2, 4, 13, 22, 55, 70],
    9: [0, 0, 0, 1.55, 3, 8, 15, 44, 60, 85],
    10: [0, 0, 0, 1.4, 2.25, 4.5, 8, 17, 50, 80, 100],
  },
  low: {
    1: [0.7, 1.85],
    2: [0, 2, 3.8],
    3: [0, 1.1, 1.38, 26],
    4: [0, 0, 2.2, 7.9, 90],
    5: [0, 0, 1.5, 4.2, 13, 300],
    6: [0, 0, 1.1, 2, 6.2, 100, 700],
    7: [0, 0, 1.1, 1.6, 3.5, 15, 225, 700],
    8: [0, 0, 1.1, 1.5, 2, 5.5, 39, 100, 800],
    9: [0, 0, 1.1, 1.3, 1.7, 2.5, 7.5, 50, 250, 1000],
    10: [0, 0, 1.1, 1.2, 1.3, 1.8, 3.5, 13, 50, 250, 1000],
  },
  medium: {
    1: [0.4, 2.75],
    2: [0, 1.8, 5.1],
    3: [0, 0, 2.8, 50],
    4: [0, 0, 1.7, 10, 100],
    5: [0, 0, 1.4, 4, 14, 390],
    6: [0, 0, 0, 3, 9, 180, 710],
    7: [0, 0, 0, 2, 7, 30, 400, 800],
    8: [0, 0, 0, 2, 4, 11, 67, 400, 900],
    9: [0, 0, 0, 2, 2.5, 5, 15, 100, 500, 1000],
    10: [0, 0, 0, 1.6, 2, 4, 7, 26, 100, 500, 1000],
  },
  high: {
    1: [0, 3.96],
    2: [0, 0, 17.1],
    3: [0, 0, 0, 81.5],
    4: [0, 0, 0, 10, 259],
    5: [0, 0, 0, 4.5, 48, 450],
    6: [0, 0, 0, 0, 11, 350, 710],
    7: [0, 0, 0, 0, 7, 90, 400, 800],
    8: [0, 0, 0, 0, 5, 20, 270, 600, 900],
    9: [0, 0, 0, 0, 4, 11, 56, 500, 800, 1000],
    10: [0, 0, 0, 0, 3.5, 8, 13, 63, 500, 800, 1000],
  },
};

export function getKenoPaytable(risk: KenoRisk, picks: number): readonly number[] {
  const clamped = Math.max(1, Math.min(10, Math.floor(picks)));
  return STAKE_KENO_PAYTABLES[risk][clamped];
}

const C_40_10 = binomialCoefficient(40, 10);

/**
 * Exact hypergeometric probability of hitting `hits` out of `picks` selected tiles
 * when 10 numbers are drawn from 40 without replacement.
 */
export function getKenoHitProbability(picks: number, hits: number): number {
  if (hits < 0 || hits > picks || hits > 10 || picks < 1 || picks > 10) return 0;
  return (binomialCoefficient(picks, hits) * binomialCoefficient(40 - picks, 10 - hits)) / C_40_10;
}

/**
 * Provably Fair 10-number Keno draw (1..40) without replacement via shrinking pool.
 */
export function generateStakeKenoDraw(seeds: SeedTuple): number[] {
  const floats = generateStakeFloats(seeds.serverSeed, seeds.clientSeed, seeds.nonce, 10);
  const pool = Array.from({ length: 40 }, (_, i) => i + 1);
  const drawn: number[] = [];
  for (let i = 0; i < 10; i++) {
    const idx = Math.floor(floats[i] * pool.length);
    drawn.push(pool.splice(idx, 1)[0]);
  }
  return drawn;
}

/* ============================================================================
   5. WHEEL (15 Exact Stake Configurations: Low/Medium/High x 10/20/30/40/50)
   ============================================================================ */

export type WheelRisk = 'low' | 'medium' | 'high';
export type WheelSegmentsCount = 10 | 20 | 30 | 40 | 50;

export const WHEEL_RISKS: readonly WheelRisk[] = ['low', 'medium', 'high'];
export const WHEEL_SEGMENT_OPTIONS: readonly WheelSegmentsCount[] = [10, 20, 30, 40, 50];

export interface WheelSegment {
  multiplier: number;
  color: string;
}

export function getWheelColorForMultiplier(multiplier: number): string {
  if (multiplier <= 0) return '#406c82'; // slate
  if (multiplier <= 1.2) return '#d5e8f2'; // ice
  if (multiplier <= 1.5) return '#00e701'; // green
  if (multiplier <= 1.9) return '#d5e8f2'; // ice / light
  if (multiplier <= 2.0) return '#fde905'; // yellow
  if (multiplier <= 3.0) return '#7f46fd'; // violet
  if (multiplier <= 5.0) return '#ffa31a'; // orange
  return '#ff003f'; // crimson jackpot
}

interface WheelCountEntry {
  multiplier: number;
  count: number;
  color?: string;
}

const WHEEL_SPEC_COUNTS: Record<WheelRisk, Record<WheelSegmentsCount, readonly WheelCountEntry[]>> = {
  low: {
    10: [
      { multiplier: 0, count: 2, color: '#406c82' },
      { multiplier: 1.2, count: 7, color: '#d5e8f2' },
      { multiplier: 1.5, count: 1, color: '#00e701' },
    ],
    20: [
      { multiplier: 0, count: 4, color: '#406c82' },
      { multiplier: 1.2, count: 14, color: '#d5e8f2' },
      { multiplier: 1.5, count: 2, color: '#00e701' },
    ],
    30: [
      { multiplier: 0, count: 6, color: '#406c82' },
      { multiplier: 1.2, count: 21, color: '#d5e8f2' },
      { multiplier: 1.5, count: 3, color: '#00e701' },
    ],
    40: [
      { multiplier: 0, count: 8, color: '#406c82' },
      { multiplier: 1.2, count: 28, color: '#d5e8f2' },
      { multiplier: 1.5, count: 4, color: '#00e701' },
    ],
    50: [
      { multiplier: 0, count: 10, color: '#406c82' },
      { multiplier: 1.2, count: 35, color: '#d5e8f2' },
      { multiplier: 1.5, count: 5, color: '#00e701' },
    ],
  },
  medium: {
    10: [
      { multiplier: 0, count: 5, color: '#406c82' },
      { multiplier: 1.5, count: 2, color: '#00e701' },
      { multiplier: 1.9, count: 1, color: '#d5e8f2' },
      { multiplier: 2.0, count: 1, color: '#fde905' },
      { multiplier: 3.0, count: 1, color: '#7f46fd' },
    ],
    20: [
      { multiplier: 0, count: 10, color: '#406c82' },
      { multiplier: 1.5, count: 4, color: '#00e701' },
      { multiplier: 1.9, count: 2, color: '#d5e8f2' },
      { multiplier: 2.0, count: 2, color: '#fde905' },
      { multiplier: 3.0, count: 2, color: '#7f46fd' },
    ],
    30: [
      { multiplier: 0, count: 15, color: '#406c82' },
      { multiplier: 1.5, count: 6, color: '#00e701' },
      { multiplier: 1.7, count: 1, color: '#d5e8f2' },
      { multiplier: 2.0, count: 6, color: '#fde905' },
      { multiplier: 3.0, count: 1, color: '#7f46fd' },
      { multiplier: 4.0, count: 1, color: '#ffa31a' },
    ],
    40: [
      { multiplier: 0, count: 20, color: '#406c82' },
      { multiplier: 1.5, count: 8, color: '#00e701' },
      { multiplier: 1.6, count: 4, color: '#d5e8f2' },
      { multiplier: 2.0, count: 4, color: '#fde905' },
      { multiplier: 3.0, count: 2, color: '#7f46fd' },
      { multiplier: 3.2, count: 1, color: '#ffa31a' },
      { multiplier: 4.0, count: 1, color: '#ff5c1a' },
    ],
    50: [
      { multiplier: 0, count: 25, color: '#406c82' },
      { multiplier: 1.5, count: 10, color: '#00e701' },
      { multiplier: 1.6, count: 5, color: '#d5e8f2' },
      { multiplier: 2.0, count: 5, color: '#fde905' },
      { multiplier: 2.5, count: 1, color: '#7f46fd' },
      { multiplier: 3.0, count: 3, color: '#9c4dff' },
      { multiplier: 5.0, count: 1, color: '#ffa31a' },
    ],
  },
  high: {
    10: [
      { multiplier: 0, count: 9, color: '#406c82' },
      { multiplier: 9.9, count: 1, color: '#ff003f' },
    ],
    20: [
      { multiplier: 0, count: 19, color: '#406c82' },
      { multiplier: 19.8, count: 1, color: '#ff003f' },
    ],
    30: [
      { multiplier: 0, count: 29, color: '#406c82' },
      { multiplier: 29.7, count: 1, color: '#ff003f' },
    ],
    40: [
      { multiplier: 0, count: 39, color: '#406c82' },
      { multiplier: 39.6, count: 1, color: '#ff003f' },
    ],
    50: [
      { multiplier: 0, count: 49, color: '#406c82' },
      { multiplier: 49.5, count: 1, color: '#ff003f' },
    ],
  },
};

const wheelLayoutCache = new Map<string, WheelSegment[]>();

/**
 * Builds deterministically interleaved circular wheel segments matching Stake's exact layouts.
 */
export function getWheelSegments(risk: WheelRisk, count: WheelSegmentsCount): WheelSegment[] {
  const key = `${risk}-${count}`;
  const cached = wheelLayoutCache.get(key);
  if (cached) return cached;

  const entries = WHEEL_SPEC_COUNTS[risk][count];
  const zeroEntry = entries.find((e) => e.multiplier === 0)!;
  const nonZeroPool: WheelSegment[] = [];
  for (const e of entries) {
    if (e.multiplier === 0) continue;
    for (let i = 0; i < e.count; i++) {
      nonZeroPool.push({
        multiplier: e.multiplier,
        color: e.color ?? getWheelColorForMultiplier(e.multiplier),
      });
    }
  }

  // Spread non-zero types evenly among themselves first (sort by highest mult spaced out)
  const arrangedNonZero: WheelSegment[] = new Array(nonZeroPool.length);
  if (nonZeroPool.length > 0) {
    // Deterministic stride shuffle so colors alternate attractively like Stake Wheel
    const sorted = [...nonZeroPool].sort((a, b) => a.multiplier - b.multiplier);
    const half = Math.ceil(sorted.length / 2);
    let write = 0;
    for (let i = 0; i < half; i++) {
      arrangedNonZero[write++] = sorted[i];
      if (i + half < sorted.length) {
        arrangedNonZero[write++] = sorted[sorted.length - 1 - i];
      }
    }
  }

  const result: WheelSegment[] = [];
  const totalZeros = zeroEntry.count;
  const totalNonZero = arrangedNonZero.length;

  if (risk === 'high') {
    // 1 jackpot segment at index 0, remaining 0.00x
    result.push(arrangedNonZero[0]);
    for (let i = 0; i < totalZeros; i++) {
      result.push({ multiplier: 0, color: '#406c82' });
    }
  } else if (totalZeros === totalNonZero) {
    // Exact 1:1 alternation (Medium risk: every other segment is 0.00x!)
    for (let i = 0; i < totalNonZero; i++) {
      result.push(arrangedNonZero[i]);
      result.push({ multiplier: 0, color: '#406c82' });
    }
  } else {
    // Proportional even interleaving (Low risk: 2 zeros per 10 segments)
    let zPlaced = 0;
    let nzPlaced = 0;
    for (let slot = 0; slot < count; slot++) {
      const targetZerosByNow = Math.floor(((slot + 1) * totalZeros) / count);
      if (zPlaced < targetZerosByNow && zPlaced < totalZeros) {
        result.push({ multiplier: 0, color: '#406c82' });
        zPlaced++;
      } else if (nzPlaced < totalNonZero) {
        result.push(arrangedNonZero[nzPlaced++]);
      } else {
        result.push({ multiplier: 0, color: '#406c82' });
        zPlaced++;
      }
    }
  }

  wheelLayoutCache.set(key, result);
  return result;
}

export interface WheelLegendEntry {
  multiplier: number;
  color: string;
  count: number;
  chance: number;
}

export function getWheelLegend(risk: WheelRisk, count: WheelSegmentsCount): WheelLegendEntry[] {
  const entries = WHEEL_SPEC_COUNTS[risk][count];
  return entries.map((e) => ({
    multiplier: e.multiplier,
    color: e.color ?? getWheelColorForMultiplier(e.multiplier),
    count: e.count,
    chance: e.count / count,
  }));
}

export function generateStakeWheelSpin(
  seeds: SeedTuple,
  risk: WheelRisk,
  segmentsCount: WheelSegmentsCount
): { segmentIndex: number; segment: WheelSegment } {
  const [u] = generateStakeFloats(seeds.serverSeed, seeds.clientSeed, seeds.nonce, 1);
  const segs = getWheelSegments(risk, segmentsCount);
  const segmentIndex = Math.floor(u * segs.length);
  return { segmentIndex, segment: segs[segmentIndex] };
}

/* ============================================================================
   6. BLACKJACK (Infinite Deck, 3:2 Natural, 2:1 Insurance, Split, Double, S17)
   ============================================================================ */

export type CardSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type CardRank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface PlayingCard {
  id: string;
  rank: CardRank;
  suit: CardSuit;
  faceDown?: boolean;
}

const RANKS: readonly CardRank[] = [
  'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K',
];
const SUITS: readonly CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export function cardFromInt(val: number, id: string, faceDown = false): PlayingCard {
  const clean = ((Math.floor(val) % 52) + 52) % 52;
  return {
    id,
    rank: RANKS[clean % 13],
    suit: SUITS[Math.floor(clean / 13)],
    faceDown,
  };
}

export function cardBlackjackValue(rank: CardRank): number {
  if (rank === 'A') return 11;
  if (rank === 'K' || rank === 'Q' || rank === 'J' || rank === '10') return 10;
  return Number(rank);
}

/**
 * Generates an infinite-deck sequence of Provably Fair Blackjack cards for a round.
 */
export function generateStakeBlackjackDeck(seeds: SeedTuple, count = 24): PlayingCard[] {
  const floats = generateStakeFloats(seeds.serverSeed, seeds.clientSeed, seeds.nonce, count);
  return floats.map((u, idx) => cardFromInt(Math.floor(u * 52), `c-${seeds.nonce}-${idx}`));
}

export interface BlackjackHandEval {
  hardTotal: number;
  bestTotal: number;
  isSoft: boolean;
  isBlackjack: boolean;
  isBust: boolean;
  /** Formatted Stake score pill label: e.g. "7, 17" while live soft, "21", "19" */
  displayLabel: string;
}

export function evaluateBlackjackHand(
  cards: readonly PlayingCard[],
  options?: { lockSoft?: boolean; isSplitHand?: boolean }
): BlackjackHandEval {
  const visible = cards.filter((c) => !c.faceDown);
  let total = 0;
  let aces = 0;
  for (const c of visible) {
    if (c.rank === 'A') {
      aces += 1;
      total += 11;
    } else {
      total += cardBlackjackValue(c.rank);
    }
  }

  let softAces = aces;
  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces -= 1;
  }

  const hardTotal = visible.reduce((sum, c) => sum + (c.rank === 'A' ? 1 : cardBlackjackValue(c.rank)), 0);
  const isSoft = softAces > 0 && total <= 21;
  const isBust = total > 21;
  const isBlackjack = !options?.isSplitHand && visible.length === 2 && total === 21;

  let displayLabel = String(total);
  if (isSoft && total < 21 && !options?.lockSoft && hardTotal !== total) {
    displayLabel = `${hardTotal}, ${total}`;
  }

  return {
    hardTotal,
    bestTotal: total,
    isSoft,
    isBlackjack,
    isBust,
    displayLabel,
  };
}

export function canSplitBlackjackHand(cards: readonly PlayingCard[]): boolean {
  if (cards.length !== 2) return false;
  return cardBlackjackValue(cards[0].rank) === cardBlackjackValue(cards[1].rank);
}

export type BlackjackHandOutcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';

export function resolveBlackjackHand(params: {
  playerCards: readonly PlayingCard[];
  dealerCards: readonly PlayingCard[];
  isSplitHand: boolean;
}): { outcome: BlackjackHandOutcome; multiplier: number } {
  const pEval = evaluateBlackjackHand(params.playerCards, {
    lockSoft: true,
    isSplitHand: params.isSplitHand,
  });
  const dEval = evaluateBlackjackHand(params.dealerCards, { lockSoft: true });

  if (pEval.isBust) return { outcome: 'bust', multiplier: 0 };
  if (pEval.isBlackjack && !dEval.isBlackjack) return { outcome: 'blackjack', multiplier: 2.5 };
  if (!pEval.isBlackjack && dEval.isBlackjack) return { outcome: 'lose', multiplier: 0 };
  if (pEval.isBlackjack && dEval.isBlackjack) return { outcome: 'push', multiplier: 1.0 };
  if (dEval.isBust) return { outcome: 'win', multiplier: 2.0 };
  if (pEval.bestTotal > dEval.bestTotal) return { outcome: 'win', multiplier: 2.0 };
  if (pEval.bestTotal < dEval.bestTotal) return { outcome: 'lose', multiplier: 0 };
  return { outcome: 'push', multiplier: 1.0 };
}
