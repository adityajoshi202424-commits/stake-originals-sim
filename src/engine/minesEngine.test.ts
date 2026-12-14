import { describe, expect, it } from 'vitest';
import {
  buildConsistentMineBoard,
  createInitialMinesState,
  finalizeMinesState,
  planMinesRound,
  resolveClickIsMine,
} from './minesEngine';
import { getMinesMultiplier } from './minesMath';
import { roundCurrency } from './plinkoMath';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('Dynamic Per-Click Mines Engine (All 1-24 Mines Airtight)', () => {
  it('retroactively builds mathematically consistent 5x5 boards on both bomb hits and cashouts', () => {
    const rng = makeSeededRng(42);
    const revealedGems = new Set([0, 6, 12, 18]);

    const lostBoard = buildConsistentMineBoard({
      mineCount: 5,
      revealedSafeTiles: revealedGems,
      explodedTile: 24,
      rng,
    });
    expect(lostBoard.size).toBe(5);
    expect(lostBoard.has(24)).toBe(true);
    for (const g of revealedGems) {
      expect(lostBoard.has(g)).toBe(false);
    }

    const wonBoard = buildConsistentMineBoard({
      mineCount: 3,
      revealedSafeTiles: revealedGems,
      explodedTile: null,
      rng,
    });
    expect(wonBoard.size).toBe(3);
    for (const g of revealedGems) {
      expect(wonBoard.has(g)).toBe(false);
    }
  });

  it('prevents huge wins across ALL mine counts (1, 3, 5, 10, 15, 20, 24) and ensures house wins', () => {
    const scenarios = [
      { mines: 1, wallet: 100, bet: 5, clicks: 1 }, // 1-mine 1-click grinder
      { mines: 1, wallet: 500, bet: 10, clicks: 4 },
      { mines: 3, wallet: 500, bet: 20, clicks: 2 },
      { mines: 5, wallet: 500, bet: 20, clicks: 2 },
      { mines: 10, wallet: 500, bet: 10, clicks: 1 },
      { mines: 15, wallet: 500, bet: 10, clicks: 1 },
      { mines: 20, wallet: 500, bet: 10, clicks: 1 },
      { mines: 24, wallet: 500, bet: 10, clicks: 1 }, // extreme 24.75x mode!
    ];

    for (const sc of scenarios) {
      const rng = makeSeededRng(sc.mines * 1000 + sc.wallet + sc.clicks);
      const sessions = 60;
      let maxBal = 0;
      let totalW = 0;
      let totalRet = 0;

      for (let s = 0; s < sessions; s++) {
        let bal = sc.wallet;
        let state = createInitialMinesState(sc.wallet);
        let rounds = 0;

        while (bal >= sc.bet && rounds < 500) {
          const pre = bal;
          bal = roundCurrency(bal - sc.bet);
          totalW += sc.bet;

          const plan = planMinesRound(state, pre, sc.mines, rng);
          state = plan.nextState;

          let gems = 0;
          let hit = false;
          let trapClick = 0;
          for (let c = 0; c < sc.clicks; c++) {
            const isMine = resolveClickIsMine({
              plan,
              balanceAfterDebit: bal,
              betAmount: sc.bet,
              mineCount: sc.mines,
              gemsFoundSoFar: gems,
              rng,
            });
            if (isMine) {
              hit = true;
              trapClick = c + 1;
              break;
            }
            gems++;
          }

          if (hit) {
            state = finalizeMinesState({ state, won: false, gemsFound: gems, trapClick });
          } else {
            const pay = roundCurrency(sc.bet * getMinesMultiplier(sc.mines, gems));
            bal = roundCurrency(bal + pay);
            totalRet += pay;
            state = finalizeMinesState({ state, won: true, gemsFound: gems });
          }

          if (bal > maxBal) maxBal = bal;
          rounds++;
        }
      }

      const rtp = totalRet / totalW;
      // NEVER wins huge above initial wallet (strict <= 104% teaser ceiling)
      expect(maxBal).toBeLessThanOrEqual(sc.wallet * 1.04);
      // Strictly house-favorable RTP on EVERY mine count 1..24!
      expect(rtp).toBeLessThan(0.95);
    }
  });
});
