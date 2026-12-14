import { describe, expect, it } from 'vitest';
import {
  buildNaturalPathForBucket,
  createInitialRetentionState,
  evaluateRetentionPhase,
  generateRetentionPlinkoDrop,
  getTiltedBucketProbabilities,
} from './adaptiveHook';
import {
  getMultipliers,
  RISK_OPTIONS,
  roundCurrency,
  ROW_OPTIONS,
} from './plinkoMath';

// Deterministic LCG PRNG for reproducible Monte Carlo tests
function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('Silent House-Edge Rollercoaster Engine (Below-Deposit Ceiling)', () => {
  it('targets ₹300 comeback on a ₹500 deposit down to ₹100 with a hard ceiling strictly below ₹500', () => {
    const state = createInitialRetentionState(500);

    // Down to ₹100 of ₹500 (20%) -> triggers hope-1 targeting ₹300 (60%), hard ceiling ₹380 (76%)
    const hope1 = evaluateRetentionPhase(state, 100);
    expect(hope1.phase).toBe('hope-1');
    expect(hope1.punchyMultipliers).toBe(true);
    expect(hope1.nextState.hopeExitTarget).toBeCloseTo(300, 1);
    expect(hope1.maxPostPayoutBalance).toBeCloseTo(380, 1);
    expect(hope1.maxPostPayoutBalance).toBeLessThan(500);

    // Verify probabilities assign ZERO chance to any multiplier that would push ₹100 -> >= ₹500
    const probs = getTiltedBucketProbabilities('high', 16, hope1.targetRtp, true, {
      currentBalance: 100,
      betAmount: 10,
      maxPostPayoutBalance: hope1.maxPostPayoutBalance,
    });
    const mults = getMultipliers('high', 16);
    for (let i = 0; i < mults.length; i++) {
      const postBal = 100 - 10 + 10 * mults[i];
      if (postBal > 380) {
        expect(probs[i]).toBe(0);
      }
    }
    expect(probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });

  it('calibrates symmetric tilted distributions across all 27 boards', () => {
    for (const risk of RISK_OPTIONS) {
      for (const rows of ROW_OPTIONS) {
        const mults = getMultipliers(risk, rows);
        for (const [target, punchy] of [
          [0.82, false],
          [0.91, false],
          [2.35, true],
        ] as const) {
          const probs = getTiltedBucketProbabilities(risk, rows, target, punchy);
          const sum = probs.reduce((a, b) => a + b, 0);
          const rtp = probs.reduce((a, p, i) => a + p * mults[i], 0);
          expect(sum).toBeCloseTo(1, 9);
          expect(rtp).toBeCloseTo(target, 2);
          for (let i = 0; i < probs.length; i++) {
            expect(probs[i]).toBeCloseTo(probs[probs.length - 1 - i], 9);
          }
        }
      }
    }
  });

  it('bounces ₹500 -> ₹100 up to ~₹300 (never ₹600) and guarantees bust across 100 sessions', () => {
    const rng = makeSeededRng(20261205);
    const sessions = 100;
    let bustedCount = 0;
    let maxBalanceEver = 0;
    let overDepositDuringHope = 0;
    let sumHopePeak = 0;
    let totalWageredAll = 0;
    let totalReturnedAll = 0;

    for (let s = 0; s < sessions; s++) {
      let bal = 500;
      let state = createInitialRetentionState(500);
      let hopePeak = 0;
      let drops = 0;

      while (bal >= 10 && drops < 2000) {
        const preDebit = bal;
        bal = roundCurrency(bal - 10);
        const res = generateRetentionPlinkoDrop({
          state,
          currentBalance: preDebit,
          rows: 16,
          risk: 'medium',
          betAmount: 10,
          nonce: drops,
          rng,
        });
        state = res.nextState;
        bal = roundCurrency(bal + res.outcome.payout);
        totalWageredAll += 10;
        totalReturnedAll += res.outcome.payout;

        if (bal > maxBalanceEver) maxBalanceEver = bal;
        if (res.phase === 'hope-1' || res.phase === 'hope-2') {
          if (bal >= 500) overDepositDuringHope++;
        }
        if (state.savesUsed === 1 && bal > hopePeak) {
          hopePeak = bal;
        }
        drops++;
      }

      sumHopePeak += hopePeak;
      if (bal < 10) bustedCount++;
    }

    const avgHopePeak = sumHopePeak / sessions;
    const overallRtp = totalReturnedAll / totalWageredAll;

    // Never bounces above initial ₹500 deposit during a comeback (never ₹600!)
    expect(overDepositDuringHope).toBe(0);
    expect(maxBalanceEver).toBeLessThanOrEqual(520);
    // Revives ₹100 nicely around ~₹300-₹380
    expect(avgHopePeak).toBeGreaterThan(280);
    expect(avgHopePeak).toBeLessThan(430);
    // Still loses in the long run
    expect(bustedCount / sessions).toBeGreaterThan(0.95);
    expect(overallRtp).toBeLessThan(0.96);
  });

  it('scales identically by percentage across ANY wallet size and ball price (₹50, ₹500, ₹10,000)', () => {
    const configs = [
      { wallet: 50, bet: 1, risk: 'low' as const },
      { wallet: 500, bet: 1, risk: 'low' as const }, // 500-ball bankroll!
      { wallet: 500, bet: 10, risk: 'medium' as const },
      { wallet: 10000, bet: 200, risk: 'medium' as const },
    ];

    for (const cfg of configs) {
      const rng = makeSeededRng(cfg.wallet * 31 + cfg.bet);
      const sessions = 30;
      let overDeposit = 0;
      let sumPeakRatio = 0;
      let busts = 0;

      for (let s = 0; s < sessions; s++) {
        let bal = cfg.wallet;
        let state = createInitialRetentionState(cfg.wallet);
        let hopePeak = 0;
        let drops = 0;
        const maxDrops = Math.max(2500, Math.ceil((cfg.wallet / cfg.bet) * 35));

        while (bal >= cfg.bet && drops < maxDrops) {
          const pre = bal;
          bal = roundCurrency(bal - cfg.bet);
          const res = generateRetentionPlinkoDrop({
            state,
            currentBalance: pre,
            rows: 16,
            risk: cfg.risk,
            betAmount: cfg.bet,
            nonce: drops,
            rng,
          });
          state = res.nextState;
          bal = roundCurrency(bal + res.outcome.payout);
          if ((res.phase === 'hope-1' || res.phase === 'hope-2') && bal >= cfg.wallet) {
            overDeposit++;
          }
          if (state.savesUsed === 1 && bal > hopePeak) hopePeak = bal;
          drops++;
        }
        sumPeakRatio += hopePeak / cfg.wallet;
        if (bal < cfg.bet) busts++;
      }

      const avgPeakPct = sumPeakRatio / sessions;
      expect(overDeposit).toBe(0);
      // Every wallet size recovers from ~20% up into ~55%-78% of its initial deposit
      expect(avgPeakPct).toBeGreaterThan(0.54);
      expect(avgPeakPct).toBeLessThan(0.80);
      // Every wallet size still busts in the long run
      expect(busts / sessions).toBeGreaterThan(0.9);
    }
  });

  it('prevents multi-ball bursts on ₹100 wallet from falsely triggering comeback or going into profit', () => {
    const rng = makeSeededRng(777);
    for (let trial = 0; trial < 50; trial++) {
      let cashBal = 100;
      let pendingPayouts = 0;
      let state = createInitialRetentionState(100);
      const inFlight: number[] = [];

      // Launch 10 balls simultaneously before ANY ball lands (₹100 @ ₹10/ball)
      for (let b = 0; b < 10; b++) {
        const effectivePreDebit = roundCurrency(cashBal + pendingPayouts);
        cashBal = roundCurrency(cashBal - 10);
        const res = generateRetentionPlinkoDrop({
          state,
          currentBalance: effectivePreDebit,
          rows: 16,
          risk: 'high',
          betAmount: 10,
          nonce: b,
          rng,
        });
        state = res.nextState;
        pendingPayouts = roundCurrency(pendingPayouts + res.outcome.payout);
        inFlight.push(res.outcome.payout);
      }

      // Settle all 10 balls
      for (const payout of inFlight) {
        pendingPayouts = Math.max(0, roundCurrency(pendingPayouts - payout));
        cashBal = roundCurrency(cashBal + payout);
      }

      // Final balance after a 10-ball burst from ₹100 must NEVER spike to ₹130+ (strictly <= ₹102)
      expect(cashBal).toBeLessThanOrEqual(102.01);
    }
  });

  it('builds exact natural paths matching landing buckets', () => {
    const rng = makeSeededRng(99);
    for (let b = 0; b <= 16; b++) {
      const path = buildNaturalPathForBucket(16, b, rng);
      expect(path.length).toBe(16);
      expect(path.reduce<number>((a, v) => a + v, 0)).toBe(b);
    }
  });
});
