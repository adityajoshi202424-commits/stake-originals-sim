import { describe, expect, it } from 'vitest';
import { createInitialRetentionState } from './adaptiveHook';
import {
  drawHookedBlackjackCard,
  generateHookedCrashPoint,
  generateHookedDiceRoll,
  generateHookedKenoDraw,
  generateHookedLimboOutcome,
  generateHookedWheelSpin,
} from './casinoHookEngine';
import { evaluateBlackjackHand, isDiceWin } from './originalsMath';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('Unified Silent House-Edge, Near-Miss & Comeback Hook Engine (6 Games)', () => {
  it('Crash: caps profit near deposit, delivers comeback surges, and drains to house over 60 sessions', () => {
    let maxPeakRatio = 0;
    let totalEndedBelowStart = 0;
    let comebacksTriggered = 0;

    for (let sess = 0; sess < 60; sess++) {
      const rng = makeSeededRng(1000 + sess);
      const start = 500;
      let bal = start;
      let st = createInitialRetentionState(start);
      let peak = bal;

      for (let r = 0; r < 600 && bal >= 10; r++) {
        const res = generateHookedCrashPoint({
          state: st,
          currentBalance: bal,
          betAmount: 10,
          cashoutTarget: 2.0,
          isSpectating: false,
          rng,
        });
        st = res.nextState;
        if (st.savesUsed > 0) comebacksTriggered++;
        bal -= 10;
        if (res.crashPoint >= 2.0) bal += 20;
        if (bal > peak) peak = bal;
      }

      if (peak / start > maxPeakRatio) maxPeakRatio = peak / start;
      if (bal < start) totalEndedBelowStart++;
    }

    expect(maxPeakRatio).toBeLessThanOrEqual(1.06);
    expect(totalEndedBelowStart).toBe(60);
    expect(comebacksTriggered).toBeGreaterThan(20);
  });

  it('Dice: produces near-miss losses, respects deposit ceiling, and house always wins', () => {
    let nearMisses = 0;
    let losses = 0;
    let endedBelow = 0;
    let maxPeakRatio = 0;

    for (let sess = 0; sess < 50; sess++) {
      const rng = makeSeededRng(2000 + sess);
      const start = 1000;
      let bal = start;
      let st = createInitialRetentionState(start);
      let peak = bal;

      for (let r = 0; r < 500 && bal >= 20; r++) {
        const res = generateHookedDiceRoll({
          state: st,
          currentBalance: bal,
          betAmount: 20,
          target: 50.5,
          mode: 'over',
          rng,
        });
        st = res.nextState;
        bal -= 20;
        if (isDiceWin(res.roll, 50.5, 'over')) {
          bal += 40;
        } else {
          losses++;
          if (res.roll >= 46.5 && res.roll <= 50.5) nearMisses++;
        }
        if (bal > peak) peak = bal;
      }
      maxPeakRatio = Math.max(maxPeakRatio, peak / start);
      if (bal < start) endedBelow++;
    }

    expect(maxPeakRatio).toBeLessThanOrEqual(1.06);
    expect(endedBelow).toBe(50);
    expect(nearMisses / Math.max(1, losses)).toBeGreaterThan(0.4);
  });

  it('Limbo: respects ceiling and generates agonizing near-miss counters on losses', () => {
    let nearMisses = 0;
    let losses = 0;
    let maxPeakRatio = 0;
    let endedBelow = 0;

    for (let sess = 0; sess < 50; sess++) {
      const rng = makeSeededRng(3000 + sess);
      const start = 500;
      let bal = start;
      let st = createInitialRetentionState(start);
      let peak = bal;

      for (let r = 0; r < 500 && bal >= 10; r++) {
        const res = generateHookedLimboOutcome({
          state: st,
          currentBalance: bal,
          betAmount: 10,
          targetMultiplier: 2.0,
          rng,
        });
        st = res.nextState;
        bal -= 10;
        if (res.outcome >= 2.0) bal += 20;
        else {
          losses++;
          if (res.outcome >= 1.75 && res.outcome < 2.0) nearMisses++;
        }
        if (bal > peak) peak = bal;
      }
      maxPeakRatio = Math.max(maxPeakRatio, peak / start);
      if (bal < start) endedBelow++;
    }

    expect(maxPeakRatio).toBeLessThanOrEqual(1.06);
    expect(endedBelow).toBe(50);
    expect(nearMisses / Math.max(1, losses)).toBeGreaterThan(0.35);
  });

  it('Keno: draws 10 unique valid tiles with exact hit count and enforces below-deposit ceiling', () => {
    let maxPeakRatio = 0;
    let endedBelow = 0;
    const picks = [1, 2, 3, 9, 10, 11];

    for (let sess = 0; sess < 40; sess++) {
      const rng = makeSeededRng(4000 + sess);
      const start = 500;
      let bal = start;
      let st = createInitialRetentionState(start);
      let peak = bal;

      for (let r = 0; r < 350 && bal >= 10; r++) {
        const res = generateHookedKenoDraw({
          state: st,
          currentBalance: bal,
          betAmount: 10,
          selectedTiles: picks,
          risk: 'medium',
          rng,
        });
        st = res.nextState;
        expect(res.drawnTiles).toHaveLength(10);
        expect(new Set(res.drawnTiles).size).toBe(10);
        const actualHits = res.drawnTiles.filter((t) => picks.includes(t)).length;
        expect(actualHits).toBe(res.hits);
        bal -= 10;
        bal += 10 * res.multiplier;
        if (bal > peak) peak = bal;
      }
      maxPeakRatio = Math.max(maxPeakRatio, peak / start);
      if (bal < start) endedBelow++;
    }

    expect(maxPeakRatio).toBeLessThanOrEqual(1.06);
    expect(endedBelow).toBe(40);
  });

  it('Wheel: lands valid segment indices, enforces ceiling, and drains smoothly to house', () => {
    let maxPeakRatio = 0;
    let endedBelow = 0;

    for (let sess = 0; sess < 40; sess++) {
      const rng = makeSeededRng(5000 + sess);
      const start = 500;
      let bal = start;
      let st = createInitialRetentionState(start);
      let peak = bal;

      for (let r = 0; r < 400 && bal >= 10; r++) {
        const res = generateHookedWheelSpin({
          state: st,
          currentBalance: bal,
          betAmount: 10,
          risk: 'medium',
          segments: 30,
          rng,
        });
        st = res.nextState;
        expect(res.segmentIndex).toBeGreaterThanOrEqual(0);
        expect(res.segmentIndex).toBeLessThan(30);
        bal -= 10;
        bal += 10 * res.multiplier;
        if (bal > peak) peak = bal;
      }
      maxPeakRatio = Math.max(maxPeakRatio, peak / start);
      if (bal < start) endedBelow++;
    }

    expect(maxPeakRatio).toBeLessThanOrEqual(1.06);
    expect(endedBelow).toBe(40);
  });

  it('Blackjack: draws valid cards and maintains silent house advantage over 300 hands', () => {
    const rng = makeSeededRng(6000);
    const start = 1000;
    let bal = start;
    let st = createInitialRetentionState(start);

    for (let h = 0; h < 300 && bal >= 10; h++) {
      const preBal = bal;
      bal -= 10;
      const pCards = [];
      const dCards = [];
      for (let i = 0; i < 2; i++) {
        const dp = drawHookedBlackjackCard({
          state: st,
          currentBalance: preBal,
          betAmount: 10,
          role: 'player-deal',
          playerCards: pCards,
          dealerCards: dCards,
          rng,
        });
        st = dp.nextState;
        pCards.push(dp.card);

        const dd = drawHookedBlackjackCard({
          state: st,
          currentBalance: preBal,
          betAmount: 10,
          role: 'dealer-deal',
          playerCards: pCards,
          dealerCards: dCards,
          rng,
        });
        st = dd.nextState;
        dCards.push(dd.card);
      }

      while (evaluateBlackjackHand(pCards).bestTotal < 17) {
        const hit = drawHookedBlackjackCard({
          state: st,
          currentBalance: preBal,
          betAmount: 10,
          role: 'player-hit',
          playerCards: pCards,
          dealerCards: dCards,
          rng,
        });
        st = hit.nextState;
        pCards.push(hit.card);
      }
      const pe = evaluateBlackjackHand(pCards);
      if (!pe.isBust) {
        while (evaluateBlackjackHand(dCards).bestTotal < 17) {
          const hit = drawHookedBlackjackCard({
            state: st,
            currentBalance: preBal,
            betAmount: 10,
            role: 'dealer-hit',
            playerCards: pCards,
            dealerCards: dCards,
            rng,
          });
          st = hit.nextState;
          dCards.push(hit.card);
        }
        const de = evaluateBlackjackHand(dCards);
        if (de.isBust || pe.bestTotal > de.bestTotal) bal += pe.isBlackjack ? 25 : 20;
        else if (pe.bestTotal === de.bestTotal) bal += 10;
      }
    }

    expect(bal).toBeLessThan(start);
  });
});
