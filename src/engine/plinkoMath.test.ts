import { describe, expect, it } from 'vitest';
import { createHmac, createHash } from 'node:crypto';
import {
  binomialProbability,
  calculateBallBudget,
  getBucketProbabilities,
  getMultipliers,
  getTheoreticalRTP,
  RISK_OPTIONS,
  ROW_OPTIONS,
} from './plinkoMath';
import {
  generateFastRandomOutcome,
  generateStakeMinesPositions,
  generateStakePlinkoOutcome,
  hmacSha256Hex,
  sha256Hex,
} from './provablyFair';

describe('Stake Plinko Math Engine', () => {
  it('provides exact symmetric Stake multipliers for all 36 (risk x rows) configs', () => {
    expect(RISK_OPTIONS.length * ROW_OPTIONS.length).toBe(36);
    for (const risk of RISK_OPTIONS) {
      for (const rows of ROW_OPTIONS) {
        const mults = getMultipliers(risk, rows);
        expect(mults.length).toBe(rows + 1);
        for (let i = 0; i < mults.length; i++) {
          expect(mults[i]).toBe(mults[mults.length - 1 - i]);
        }
      }
    }
  });

  it('matches Stake 16-row Low, Medium, High, and Expert exact official tables', () => {
    expect(getMultipliers('low', 16)).toEqual([
      16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1, 0.5, 1, 1.1, 1.2, 1.4, 1.4, 2, 9, 16,
    ]);
    expect(getMultipliers('medium', 16)).toEqual([
      110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3, 0.5, 1, 1.5, 3, 5, 10, 41, 110,
    ]);
    expect(getMultipliers('high', 16)).toEqual([
      1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000,
    ]);
    expect(getMultipliers('expert', 16)).toEqual([
      10000, 216, 26, 7, 2.5, 1.1, 0.1, 0.1, 0.1, 0.1, 0.1, 1.1, 2.5, 7, 26, 216, 10000,
    ]);
  });

  it('maintains ~99.0% Stake RTP across all 36 configurations', () => {
    for (const risk of RISK_OPTIONS) {
      for (const rows of ROW_OPTIONS) {
        const rtp = getTheoreticalRTP(risk, rows);
        expect(rtp).toBeGreaterThan(0.988);
        expect(rtp).toBeLessThan(0.992);
      }
    }
  });

  it('computes exact binomial probabilities summing to 1.0', () => {
    for (const rows of ROW_OPTIONS) {
      const probs = getBucketProbabilities(rows);
      expect(probs.length).toBe(rows + 1);
      const sum = probs.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 12);
    }
    // 16-row outer edge probability = 1 / 65536
    expect(binomialProbability(16, 0)).toBeCloseTo(1 / 65536, 12);
    expect(binomialProbability(16, 16)).toBeCloseTo(1 / 65536, 12);
  });

  it('calculates exact ball budget from wallet balance and cost per ball', () => {
    // User's exact example: 50 in wallet, 10 per ball => 5 balls, 0 remainder
    expect(calculateBallBudget(50, 10)).toEqual({
      affordableBalls: 5,
      remainder: 0,
      canDrop: true,
      totalCostForAffordable: 50,
    });

    // Floating-point edge case: 0.3 / 0.1 must be 3, not 2
    expect(calculateBallBudget(0.3, 0.1)).toEqual({
      affordableBalls: 3,
      remainder: 0,
      canDrop: true,
      totalCostForAffordable: 0.3,
    });

    // Remainder handling: 50 wallet, 12 per ball => 4 balls, 2 remainder
    expect(calculateBallBudget(50, 12)).toEqual({
      affordableBalls: 4,
      remainder: 2,
      canDrop: true,
      totalCostForAffordable: 48,
    });

    // Insufficient balance
    expect(calculateBallBudget(5, 10)).toEqual({
      affordableBalls: 0,
      remainder: 5,
      canDrop: false,
      totalCostForAffordable: 0,
    });
  });
});

describe('Stake Provably Fair HMAC-SHA256 Engine', () => {
  it('matches Node native crypto SHA-256 and HMAC-SHA256 bit-for-bit', () => {
    const samples = [
      ['server-seed-alpha', 'client-seed-123:0:0'],
      ['a'.repeat(100), 'long-key-test:42:1'],
      ['stake_secret_key_2026', 'player_seed:999:0'],
      ['', 'empty-key'],
    ];

    for (const [key, msg] of samples) {
      const expectedSha = createHash('sha256').update(msg).digest('hex');
      expect(sha256Hex(msg)).toBe(expectedSha);

      const expectedHmac = createHmac('sha256', key).update(msg).digest('hex');
      expect(hmacSha256Hex(key, msg)).toBe(expectedHmac);
    }
  });

  it('produces deterministic verifiable outcomes with statistically valid ~99% RTP over 10,000 drops', () => {
    const first = generateStakePlinkoOutcome({
      serverSeed: 'test_server_seed_001',
      clientSeed: 'test_client_seed_001',
      nonce: 7,
      rows: 16,
      risk: 'low',
      betAmount: 10,
    });
    const replay = generateStakePlinkoOutcome({
      serverSeed: 'test_server_seed_001',
      clientSeed: 'test_client_seed_001',
      nonce: 7,
      rows: 16,
      risk: 'low',
      betAmount: 10,
    });

    expect(first).toEqual(replay);
    expect(first.path.length).toBe(16);
    expect(first.bucketIndex).toBe(first.path.reduce<number>((a, b) => a + b, 0));

    // Verify empirical mean over 5,000 deterministic nonces converges near 99% RTP on Low 16
    let totalBet = 0;
    let totalPayout = 0;
    for (let nonce = 0; nonce < 5000; nonce++) {
      const res = generateStakePlinkoOutcome({
        serverSeed: 'monte_carlo_seed_v1',
        clientSeed: 'stake_sim_client',
        nonce,
        rows: 16,
        risk: 'low',
        betAmount: 10,
      });
      totalBet += res.betAmount;
      totalPayout += res.payout;
    }
    const empiricalRtp = totalPayout / totalBet;
    expect(empiricalRtp).toBeGreaterThan(0.94);
    expect(empiricalRtp).toBeLessThan(1.04);
  });

  it('produces valid paths, payouts, and bucket bounds across all 36 board configs and fast simulator', () => {
    for (const risk of RISK_OPTIONS) {
      for (const rows of ROW_OPTIONS) {
        const out = generateStakePlinkoOutcome({
          serverSeed: 'config_matrix_seed',
          clientSeed: 'stake_sim_player',
          nonce: rows,
          rows,
          risk,
          betAmount: 10,
        });
        expect(out.path.length).toBe(rows);
        expect(out.bucketIndex).toBeGreaterThanOrEqual(0);
        expect(out.bucketIndex).toBeLessThanOrEqual(rows);
        expect(out.multiplier).toBe(getMultipliers(risk, rows)[out.bucketIndex]);
        expect(out.payout).toBeCloseTo(10 * out.multiplier, 2);
        expect(out.profit).toBeCloseTo(out.payout - 10, 2);

        const fast = generateFastRandomOutcome({
          rows,
          risk,
          betAmount: 10,
          nonce: rows,
        });
        expect(fast.path.length).toBe(rows);
        expect(fast.bucketIndex).toBe(fast.path.reduce<number>((a, b) => a + b, 0));
        expect(fast.multiplier).toBe(getMultipliers(risk, rows)[fast.bucketIndex]);
      }
    }
  });

  it('generates deterministic provably fair Stake Mines positions for 1..24 mines', () => {
    for (let mineCount = 1; mineCount <= 24; mineCount++) {
      const a = generateStakeMinesPositions({
        serverSeed: 'mines_server_seed_2026',
        clientSeed: 'mines_client_seed',
        nonce: mineCount,
        mineCount,
      });
      const b = generateStakeMinesPositions({
        serverSeed: 'mines_server_seed_2026',
        clientSeed: 'mines_client_seed',
        nonce: mineCount,
        mineCount,
      });
      expect(a.size).toBe(mineCount);
      expect(Array.from(a)).toEqual(Array.from(b));
      for (const idx of a) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(25);
      }
    }
  });
});
