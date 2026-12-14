import { binomialCoefficient, roundCurrency } from './plinkoMath';

export const MINES_GRID_SIZE = 25; // 5x5 Stake Mines board
export const MIN_MINES = 1;
export const MAX_MINES = 24;
export const STAKE_MINES_RTP = 0.99;

export const MINE_COUNT_OPTIONS: readonly number[] = Array.from(
  { length: MAX_MINES },
  (_, i) => i + 1
);

/**
 * Exact Stake Originals Mines multiplier formula (99% RTP / 1% house edge):
 * Multiplier(m, d) = 0.99 * C(25, d) / C(25 - m, d)
 * Returns 1.0 when 0 gems have been revealed yet.
 */
export function getMinesMultiplier(mineCount: number, gemsRevealed: number): number {
  const m = Math.max(MIN_MINES, Math.min(MAX_MINES, Math.floor(mineCount)));
  const maxGems = MINES_GRID_SIZE - m;
  const d = Math.max(0, Math.min(maxGems, Math.floor(gemsRevealed)));
  if (d === 0) return 1;

  const totalWays = binomialCoefficient(MINES_GRID_SIZE, d);
  const safeWays = binomialCoefficient(MINES_GRID_SIZE - m, d);
  if (safeWays <= 0) return 0;

  const raw = STAKE_MINES_RTP * (totalWays / safeWays);
  // Stake displays 2 decimal precision cleanly (4 digits for extreme multipliers)
  return Math.floor(raw * 100) / 100 >= 100
    ? Math.round(raw * 100) / 100
    : Math.round(raw * 100) / 100;
}

/**
 * Exact probability of the NEXT unrevealed tile being a safe gem (not a mine).
 */
export function getNextGemProbability(mineCount: number, gemsRevealed: number): number {
  const m = Math.max(MIN_MINES, Math.min(MAX_MINES, Math.floor(mineCount)));
  const remainingTiles = MINES_GRID_SIZE - gemsRevealed;
  const remainingGems = MINES_GRID_SIZE - m - gemsRevealed;
  if (remainingTiles <= 0 || remainingGems <= 0) return 0;
  return remainingGems / remainingTiles;
}

/**
 * Exact probability of surviving `gemsToPick` tiles without hitting any of `mineCount` mines.
 */
export function getMinesWinChance(mineCount: number, gemsToPick: number): number {
  const m = Math.max(MIN_MINES, Math.min(MAX_MINES, Math.floor(mineCount)));
  const maxGems = MINES_GRID_SIZE - m;
  const d = Math.max(0, Math.min(maxGems, Math.floor(gemsToPick)));
  if (d === 0) return 1;
  return binomialCoefficient(MINES_GRID_SIZE - m, d) / binomialCoefficient(MINES_GRID_SIZE, d);
}

/**
 * Full progression table for `mineCount` mines (1 gem up to 25 - mineCount gems).
 */
export function getMinesMultiplierTable(mineCount: number): { gems: number; multiplier: number; chance: number }[] {
  const m = Math.max(MIN_MINES, Math.min(MAX_MINES, Math.floor(mineCount)));
  const maxGems = MINES_GRID_SIZE - m;
  const rows: { gems: number; multiplier: number; chance: number }[] = [];
  for (let d = 1; d <= maxGems; d++) {
    rows.push({
      gems: d,
      multiplier: getMinesMultiplier(m, d),
      chance: getMinesWinChance(m, d),
    });
  }
  return rows;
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
 * Generates an exact uniform random placement of `mineCount` mines across the 25 tiles (0..24)
 * using Fisher-Yates partial shuffle.
 */
export function generateMinePositions(mineCount: number, rng?: () => number): Set<number> {
  const m = Math.max(MIN_MINES, Math.min(MAX_MINES, Math.floor(mineCount)));
  const pool = Array.from({ length: MINES_GRID_SIZE }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextUniform01(rng) * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return new Set(pool.slice(0, m));
}

export type AutoAdjustMode = 'reset' | 'increase';

export interface AutoBetAdjustRule {
  mode: AutoAdjustMode;
  increasePct: number; // e.g., 100 means +100% (2x bet on loss / Martingale)
}

/**
 * Computes the next Auto-mode stake following Stake's exact On Win / On Loss progression rules.
 */
export function computeNextAutoBet(params: {
  baseBet: number;
  currentBet: number;
  won: boolean;
  onWin: AutoBetAdjustRule;
  onLoss: AutoBetAdjustRule;
  maxAffordable: number;
}): number {
  const { baseBet, currentBet, won, onWin, onLoss, maxAffordable } = params;
  const rule = won ? onWin : onLoss;

  let next: number;
  if (rule.mode === 'reset') {
    next = baseBet;
  } else {
    const pct = Math.max(0, Number.isFinite(rule.increasePct) ? rule.increasePct : 0);
    next = roundCurrency(currentBet * (1 + pct / 100));
  }

  return Math.max(0.01, Math.min(next, Math.max(0.01, roundCurrency(maxAffordable))));
}

export function formatMinesMultiplier(mult: number): string {
  if (mult >= 10000) return `${Math.round(mult).toLocaleString()}×`;
  if (mult >= 1000) return `${mult.toLocaleString('en-US', { maximumFractionDigits: 1 })}×`;
  return `${mult.toFixed(2)}×`;
}
