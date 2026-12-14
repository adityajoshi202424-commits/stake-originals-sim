import { describe, expect, it } from 'vitest';
import {
  computeNextAutoBet,
  generateMinePositions,
  getMinesMultiplier,
  getMinesWinChance,
  getNextGemProbability,
  MINES_GRID_SIZE,
  STAKE_MINES_RTP,
} from './minesMath';

describe('Stake Mines Exact Combinatorial Math Engine', () => {
  it('matches Stake exact 99% RTP combinatorial multipliers across mine counts', () => {
    // 1 mine, 1 gem: 0.99 * 25 / 24 = 1.03125 -> 1.03x
    expect(getMinesMultiplier(1, 1)).toBeCloseTo(1.03, 2);
    // 3 mines, 1 gem: 0.99 * 25 / 22 = 1.125 -> 1.13x
    expect(getMinesMultiplier(3, 1)).toBeCloseTo(1.13, 2);
    // 3 mines, 5 gems: 0.99 * C(25,5) / C(22,5) = 1.9974 -> 2.00x
    expect(getMinesMultiplier(3, 5)).toBeCloseTo(2.0, 2);
    // 5 mines, 1 gem: 0.99 * 25 / 20 = 1.2375 -> 1.24x
    expect(getMinesMultiplier(5, 1)).toBeCloseTo(1.24, 2);
    // 24 mines, 1 gem: 0.99 * 25 / 1 = 24.75x
    expect(getMinesMultiplier(24, 1)).toBeCloseTo(24.75, 2);
    // 0 gems revealed -> 1.0x
    expect(getMinesMultiplier(3, 0)).toBe(1);
  });

  it('maintains ~99% exact expected RTP for every (mineCount, gemsPicked) pair', () => {
    for (const mines of [1, 3, 5, 10, 15, 20, 24]) {
      const maxGems = MINES_GRID_SIZE - mines;
      for (let d = 1; d <= Math.min(maxGems, 8); d++) {
        const mult = getMinesMultiplier(mines, d);
        const winChance = getMinesWinChance(mines, d);
        const ev = mult * winChance;
        expect(ev).toBeGreaterThan(STAKE_MINES_RTP - 0.015);
        expect(ev).toBeLessThan(STAKE_MINES_RTP + 0.015);
      }
    }
  });

  it('computes exact next-tile survival probability', () => {
    // 3 mines on 25 tiles -> 22/25 = 88%
    expect(getNextGemProbability(3, 0)).toBeCloseTo(22 / 25, 9);
    // After revealing 2 safe gems -> 20/23
    expect(getNextGemProbability(3, 2)).toBeCloseTo(20 / 23, 9);
    // After clearing all 22 gems -> 0
    expect(getNextGemProbability(3, 22)).toBe(0);
  });

  it('generates exact unique mine positions in 0..24', () => {
    for (const m of [1, 3, 12, 24]) {
      const positions = generateMinePositions(m);
      expect(positions.size).toBe(m);
      for (const idx of positions) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(MINES_GRID_SIZE);
      }
    }
  });

  it('computes Stake Auto On Win / On Loss bet progression accurately', () => {
    // Martingale: 100% increase on loss, reset on win
    const afterLoss1 = computeNextAutoBet({
      baseBet: 10,
      currentBet: 10,
      won: false,
      onWin: { mode: 'reset', increasePct: 0 },
      onLoss: { mode: 'increase', increasePct: 100 },
      maxAffordable: 500,
    });
    expect(afterLoss1).toBe(20);

    const afterWin = computeNextAutoBet({
      baseBet: 10,
      currentBet: 40,
      won: true,
      onWin: { mode: 'reset', increasePct: 0 },
      onLoss: { mode: 'increase', increasePct: 100 },
      maxAffordable: 500,
    });
    expect(afterWin).toBe(10);

    // Clamped to remaining wallet balance
    const clamped = computeNextAutoBet({
      baseBet: 10,
      currentBet: 40,
      won: false,
      onWin: { mode: 'reset', increasePct: 0 },
      onLoss: { mode: 'increase', increasePct: 100 },
      maxAffordable: 55,
    });
    expect(clamped).toBe(55);
  });
});
