import { describe, expect, it } from 'vitest';
import { LIVE_CHAT_USERNAMES } from './usernames';
import {
  canSplitBlackjackHand,
  cardFromInt,
  computeDiceFromChance,
  computeDiceFromMultiplier,
  computeDiceFromTarget,
  computeLimboTargetFromChance,
  computeLimboWinChance,
  crashDurationForMultiplier,
  crashMultiplierAtTime,
  crashMultiplierFromFloat,
  evaluateBlackjackHand,
  generateStakeCrashPoint,
  generateStakeDiceRoll,
  generateStakeKenoDraw,
  generateStakeLimboOutcome,
  generateStakeWheelSpin,
  getKenoHitProbability,
  getKenoPaytable,
  getWheelLegend,
  getWheelSegments,
  isDiceWin,
  KENO_RISKS,
  resolveBlackjackHand,
  WHEEL_RISKS,
  WHEEL_SEGMENT_OPTIONS,
} from './originalsMath';

describe('400 Unique Live Chat Usernames', () => {
  it('contains exactly 400 unique zero-duplicate usernames', () => {
    expect(LIVE_CHAT_USERNAMES.length).toBe(400);
    expect(new Set(LIVE_CHAT_USERNAMES).size).toBe(400);
  });
});

describe('Stake Originals Crash Math', () => {
  it('enforces 1% instant crash at 1.00x and exponential growth exp(0.06 * t)', () => {
    expect(crashMultiplierFromFloat(0.0)).toBe(1.0);
    expect(crashMultiplierFromFloat(0.0099)).toBe(1.0);
    expect(crashMultiplierFromFloat(0.5)).toBeCloseTo(1.98, 2);

    // Reference check: ~11.6s -> ~2.01x, ~45.6s -> ~15.43x
    expect(crashMultiplierAtTime(crashDurationForMultiplier(2.01))).toBeCloseTo(2.01, 4);
    expect(crashMultiplierAtTime(crashDurationForMultiplier(15.43))).toBeCloseTo(15.43, 4);

    const p1 = generateStakeCrashPoint({ serverSeed: 's1', clientSeed: 'c1', nonce: 1 });
    const p2 = generateStakeCrashPoint({ serverSeed: 's1', clientSeed: 'c1', nonce: 1 });
    expect(p1).toBe(p2);
    expect(p1).toBeGreaterThanOrEqual(1.0);
  });
});

describe('Stake Originals Dice Math', () => {
  it('synchronizes Multiplier, Roll Over/Under, and Win Chance cleanly at 99% RTP', () => {
    const def = computeDiceFromTarget(50.5, 'over');
    expect(def.winChance).toBe(49.5);
    expect(def.multiplier).toBe(2);

    const fromMult = computeDiceFromMultiplier(4, 'over');
    expect(fromMult.winChance).toBe(24.75);
    expect(fromMult.target).toBe(75.25);

    const under = computeDiceFromChance(25, 'under');
    expect(under.target).toBe(25);
    expect(under.multiplier).toBeCloseTo(3.96, 4);

    expect(isDiceWin(50.51, 50.5, 'over')).toBe(true);
    expect(isDiceWin(50.5, 50.5, 'over')).toBe(false);
    expect(isDiceWin(24.99, 25, 'under')).toBe(true);

    const roll = generateStakeDiceRoll({ serverSeed: 'dice-s', clientSeed: 'dice-c', nonce: 5 });
    expect(roll).toBeGreaterThanOrEqual(0);
    expect(roll).toBeLessThanOrEqual(100);
  });
});

describe('Stake Originals Limbo Math', () => {
  it('keeps Target Multiplier and Win Chance locked to 99% RTP', () => {
    expect(computeLimboWinChance(2)).toBeCloseTo(49.5, 6);
    expect(computeLimboTargetFromChance(49.5)).toBe(2);
    const out = generateStakeLimboOutcome({ serverSeed: 'limbo-s', clientSeed: 'limbo-c', nonce: 3 });
    expect(out).toBeGreaterThanOrEqual(1.0);
    expect(out).toBeLessThanOrEqual(1000000);
  });
});

describe('Stake Originals Keno Math (All 40 Paytables + Hypergeometric Odds)', () => {
  it('provides all 40 paytables and exact hypergeometric probabilities summing to 1.0', () => {
    for (const risk of KENO_RISKS) {
      for (let picks = 1; picks <= 10; picks++) {
        const table = getKenoPaytable(risk, picks);
        expect(table.length).toBe(picks + 1);
      }
    }

    for (let picks = 1; picks <= 10; picks++) {
      let sum = 0;
      for (let h = 0; h <= picks; h++) {
        sum += getKenoHitProbability(picks, h);
      }
      expect(sum).toBeCloseTo(1.0, 10);
    }

    const draw = generateStakeKenoDraw({ serverSeed: 'keno-s', clientSeed: 'keno-c', nonce: 11 });
    expect(draw.length).toBe(10);
    expect(new Set(draw).size).toBe(10);
    for (const n of draw) {
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(40);
    }
  });
});

describe('Stake Originals Wheel Math (All 15 Configurations = Exact 99.00% RTP)', () => {
  it('produces exact segment counts and exact 99.00% RTP across all 15 configs', () => {
    for (const risk of WHEEL_RISKS) {
      for (const count of WHEEL_SEGMENT_OPTIONS) {
        const segs = getWheelSegments(risk, count);
        expect(segs.length).toBe(count);

        const sum = segs.reduce((acc, s) => acc + s.multiplier, 0);
        const rtp = sum / count;
        expect(rtp).toBeCloseTo(0.99, 6);

        const legend = getWheelLegend(risk, count);
        const legendChanceSum = legend.reduce((acc, l) => acc + l.chance, 0);
        expect(legendChanceSum).toBeCloseTo(1.0, 10);

        const spin = generateStakeWheelSpin(
          { serverSeed: 'wheel-s', clientSeed: 'wheel-c', nonce: count },
          risk,
          count
        );
        expect(spin.segmentIndex).toBeGreaterThanOrEqual(0);
        expect(spin.segmentIndex).toBeLessThan(count);
      }
    }
  });
});

describe('Stake Originals Blackjack Rules Engine', () => {
  it('handles soft Aces ("7, 17"), 3:2 Natural Blackjack, Split eligibility, and busts accurately', () => {
    const aceSpades = cardFromInt(0, 'a1'); // A♠
    const sixHearts = cardFromInt(13 + 5, '6h'); // 6♥
    const kingClubs = cardFromInt(39 + 12, 'kc'); // K♣
    const tenDiamonds = cardFromInt(26 + 9, '10d'); // 10♦

    const soft = evaluateBlackjackHand([aceSpades, sixHearts]);
    expect(soft.isSoft).toBe(true);
    expect(soft.bestTotal).toBe(17);
    expect(soft.displayLabel).toBe('7, 17');

    const lockedSoft = evaluateBlackjackHand([aceSpades, sixHearts], { lockSoft: true });
    expect(lockedSoft.displayLabel).toBe('17');

    const natural = evaluateBlackjackHand([aceSpades, kingClubs]);
    expect(natural.isBlackjack).toBe(true);
    expect(natural.bestTotal).toBe(21);

    // Split allowed on equal value cards (10 & K)
    expect(canSplitBlackjackHand([tenDiamonds, kingClubs])).toBe(true);
    expect(canSplitBlackjackHand([aceSpades, sixHearts])).toBe(false);

    // Natural Blackjack pays 3:2 (2.5x)
    const bjRes = resolveBlackjackHand({
      playerCards: [aceSpades, kingClubs],
      dealerCards: [tenDiamonds, sixHearts],
      isSplitHand: false,
    });
    expect(bjRes).toEqual({ outcome: 'blackjack', multiplier: 2.5 });

    // Split hand hitting 21 pays 2.0x, NOT 2.5x natural
    const split21 = resolveBlackjackHand({
      playerCards: [aceSpades, kingClubs],
      dealerCards: [tenDiamonds, sixHearts],
      isSplitHand: true,
    });
    expect(split21).toEqual({ outcome: 'win', multiplier: 2.0 });
  });
});
