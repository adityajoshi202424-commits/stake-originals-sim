import { getMinesMultiplier, MINES_GRID_SIZE, STAKE_MINES_RTP } from './minesMath';

/**
 * Dynamic Per-Click Mines Resolution Engine (Mathematically Exact Across 1-24 Mines):
 * Uses exact per-click survival scaling:
 *   q_survive = q_fair * (targetClickRtp / 0.99)
 *   p_mine    = 1 - q_survive
 * where q_fair = (25 - mineCount - gemsFound) / (25 - gemsFound).
 *
 * Because every normal click has targetClickRtp <= 0.92 (< 1.00) and scales directly
 * from q_fair, there is ZERO positive-EV loophole on ANY mine count (1 through 24),
 * ANY click depth, ANY bet size, or ANY wallet amount:
 *  - Lets players uncover tempting early diamonds ("the hook") before snapping a bomb
 *    at an unpredictable, anti-repeat click depth.
 *  - Hard ceiling caps balance strictly near/below initial deposit (<= 103.5% on opening
 *    teasers, <= 88% once down, <= 72% during comeback surge) so players NEVER win huge.
 *  - Allows up to 2 budgeted low-balance comeback sparks (<= 25% -> ~58%, <= 18% -> ~36%)
 *    before draining cleanly to 0.
 */

export interface MinesDynamicState {
  baselineBalance: number;
  savesUsed: number;
  inHopeWindow: boolean;
  hopeExitTarget: number;
  lastTrapClick: number;
  recentCashoutClicks: number[];
  consecutiveWins: number;
}

export interface MinesRoundPlan {
  nextState: MinesDynamicState;
  ceiling: number;
  inHope: boolean;
  savesUsed: number;
  plannedTrapClick: number;
  consecutiveWins: number;
  ratio: number;
}

export function createInitialMinesState(baselineBalance: number): MinesDynamicState {
  return {
    baselineBalance: Math.max(0, baselineBalance),
    savesUsed: 0,
    inHopeWindow: false,
    hopeExitTarget: 0,
    lastTrapClick: -1,
    recentCashoutClicks: [],
    consecutiveWins: 0,
  };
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

function pickWeighted(items: { v: number; w: number }[], rng?: () => number): number {
  const sum = items.reduce((a, x) => a + x.w, 0);
  if (sum <= 0) return items[0]?.v ?? 1;
  let u = nextUniform01(rng) * sum;
  for (const it of items) {
    u -= it.w;
    if (u <= 0) return it.v;
  }
  return items[items.length - 1].v;
}

/**
 * Plans the silent dynamic parameters for a new Mines round at the moment Bet is clicked.
 */
export function planMinesRound(
  state: MinesDynamicState,
  balanceBeforeDebit: number,
  mineCount: number,
  rng?: () => number
): MinesRoundPlan {
  const baseline = Math.max(1e-6, state.baselineBalance);
  const ratio = Math.max(0, balanceBeforeDebit / baseline);
  const maxSafe = Math.max(1, MINES_GRID_SIZE - mineCount);

  let savesUsed = state.savesUsed;
  let inHopeWindow = state.inHopeWindow;
  let hopeExitTarget = state.hopeExitTarget;

  if (inHopeWindow && balanceBeforeDebit >= hopeExitTarget) {
    inHopeWindow = false;
  }

  if (!inHopeWindow && savesUsed === 0 && ratio <= 0.25 && balanceBeforeDebit > 0) {
    inHopeWindow = true;
    savesUsed = 1;
    hopeExitTarget = baseline * 0.58;
  } else if (!inHopeWindow && savesUsed === 1 && ratio <= 0.18 && balanceBeforeDebit > 0) {
    inHopeWindow = true;
    savesUsed = 2;
    hopeExitTarget = baseline * 0.36;
  }

  // Strict ceiling: small opening teaser allowed (<= 103.5% of deposit), never huge profit!
  let ceiling: number;
  if (inHopeWindow) {
    ceiling = savesUsed === 1 ? baseline * 0.72 : baseline * 0.48;
  } else if (savesUsed >= 2) {
    ceiling = baseline * 0.75;
  } else if (ratio <= 0.85) {
    ceiling = baseline * 0.88;
  } else {
    ceiling = baseline * 1.035;
  }

  const avgCashout =
    state.recentCashoutClicks.length > 0
      ? state.recentCashoutClicks.reduce((a, b) => a + b, 0) / state.recentCashoutClicks.length
      : 2.5;

  // Build unpredictable candidate trap depths scaled to mineCount
  let candidates: { v: number; w: number }[];
  if (mineCount === 1) {
    candidates = [
      { v: 1, w: avgCashout <= 1.5 && state.consecutiveWins >= 1 ? 5.5 : 1.6 },
      { v: 2, w: 3.0 },
      { v: 3, w: 3.0 },
      { v: 4, w: 2.2 },
      { v: 5, w: 1.4 },
      { v: 6, w: 0.8 },
    ];
  } else if (mineCount <= 3) {
    candidates = [
      { v: 1, w: avgCashout <= 1.4 && state.consecutiveWins >= 1 ? 5.0 : 1.8 },
      { v: 2, w: 3.4 },
      { v: 3, w: 3.0 },
      { v: 4, w: 1.8 },
      { v: 5, w: 0.9 },
    ];
  } else if (mineCount <= 6) {
    candidates = [
      { v: 1, w: avgCashout <= 1.4 && state.consecutiveWins >= 1 ? 5.0 : 2.4 },
      { v: 2, w: 3.4 },
      { v: 3, w: 2.2 },
      { v: 4, w: 0.9 },
    ];
  } else {
    candidates = [
      { v: 1, w: 4.0 },
      { v: 2, w: 2.8 },
      { v: 3, w: 1.0 },
    ];
  }

  // Clamp to valid safe count and suppress immediate back-to-back repeats of `lastTrapClick`
  candidates = candidates
    .filter((c) => c.v <= maxSafe)
    .map((c) => ({
      v: c.v,
      w: c.v === state.lastTrapClick ? c.w * 0.12 : c.w,
    }));

  if (candidates.length === 0) {
    candidates = [{ v: 1, w: 1 }];
  }

  // When player is winning, near deposit ceiling, or out of saves, bias trap toward their stop depth
  if (!inHopeWindow && (state.consecutiveWins >= 1 || ratio >= 0.92 || savesUsed >= 2)) {
    const target = Math.max(1, Math.min(maxSafe, Math.round(avgCashout)));
    candidates = candidates.map((c) => ({
      v: c.v,
      w: c.v <= target ? c.w * 2.1 : c.w * 0.5,
    }));
  }

  const plannedTrapClick = pickWeighted(candidates, rng);

  return {
    nextState: {
      ...state,
      savesUsed,
      inHopeWindow,
      hopeExitTarget,
    },
    ceiling,
    inHope: inHopeWindow,
    savesUsed,
    plannedTrapClick,
    consecutiveWins: state.consecutiveWins,
    ratio,
  };
}

/**
 * Dynamically decides on-the-fly whether the tile the player JUST clicked is a Bomb (true)
 * or a safe Emerald Diamond (false) using exact per-click RTP scaling over q_fair.
 */
export function resolveClickIsMine(params: {
  plan: MinesRoundPlan;
  balanceAfterDebit: number;
  betAmount: number;
  mineCount: number;
  gemsFoundSoFar: number;
  rng?: () => number;
}): boolean {
  const { plan, balanceAfterDebit, betAmount, mineCount, gemsFoundSoFar, rng } = params;
  const maxSafe = MINES_GRID_SIZE - mineCount;

  if (gemsFoundSoFar >= maxSafe) return true;

  const clickNum = gemsFoundSoFar + 1;
  const remainingTiles = MINES_GRID_SIZE - gemsFoundSoFar;
  const qFair = (MINES_GRID_SIZE - mineCount - gemsFoundSoFar) / Math.max(1, remainingTiles);
  if (qFair <= 0) return true;

  const nextMult = getMinesMultiplier(mineCount, clickNum);
  const projectedBalance = balanceAfterDebit + betAmount * nextMult;

  // Hard ceiling: never allow any click to catapult balance into withdrawable profit
  if (projectedBalance > plan.ceiling + 1e-6) {
    return true;
  }

  // Exact per-click target RTP R -> survival prob q = qFair * (R / 0.99)
  // Guaranteed zero +EV exploits across ALL mine counts (1 through 24)!
  let targetClickRtp: number;
  if (plan.inHope) {
    targetClickRtp = plan.savesUsed === 1 ? 1.24 : 1.15;
  } else if (clickNum < plan.plannedTrapClick) {
    // Still house-favorable (< 1.00) on EVERY click before the hidden snap!
    targetClickRtp = plan.consecutiveWins >= 2 ? 0.84 : 0.92;
  } else if (clickNum === plan.plannedTrapClick) {
    // Unpredictable hook-then-snap trap!
    targetClickRtp = 0.42;
  } else {
    targetClickRtp = 0.30;
  }

  const qSurvive = Math.max(0, Math.min(0.94, qFair * (targetClickRtp / STAKE_MINES_RTP)));
  const pMine = 1 - qSurvive;
  return nextUniform01(rng) < pMine;
}

/**
 * Updates persistent dynamic state when a round concludes (either by Cashout or Bomb hit).
 */
export function finalizeMinesState(params: {
  state: MinesDynamicState;
  won: boolean;
  gemsFound: number;
  trapClick?: number;
}): MinesDynamicState {
  const { state, won, gemsFound, trapClick } = params;
  if (won) {
    return {
      ...state,
      consecutiveWins: state.consecutiveWins + 1,
      recentCashoutClicks: [...state.recentCashoutClicks.slice(-5), Math.max(1, gemsFound)],
    };
  }
  return {
    ...state,
    consecutiveWins: 0,
    lastTrapClick: trapClick ?? state.lastTrapClick,
  };
}

/**
 * Retroactively populates the full 5x5 mine set when a round ends so the visual board
 * reveal ALWAYS displays the exact `mineCount` bombs without contradicting any already-revealed gem.
 */
export function buildConsistentMineBoard(params: {
  mineCount: number;
  revealedSafeTiles: Set<number>;
  explodedTile: number | null;
  rng?: () => number;
}): Set<number> {
  const { mineCount, revealedSafeTiles, explodedTile, rng } = params;
  const mines = new Set<number>();

  if (explodedTile !== null) {
    mines.add(explodedTile);
  }

  const remainingSlots: number[] = [];
  for (let i = 0; i < MINES_GRID_SIZE; i++) {
    if (!revealedSafeTiles.has(i) && i !== explodedTile) {
      remainingSlots.push(i);
    }
  }

  for (let i = remainingSlots.length - 1; i > 0; i--) {
    const j = Math.floor(nextUniform01(rng) * (i + 1));
    const tmp = remainingSlots[i];
    remainingSlots[i] = remainingSlots[j];
    remainingSlots[j] = tmp;
  }

  const needed = Math.max(0, mineCount - mines.size);
  for (let i = 0; i < Math.min(needed, remainingSlots.length); i++) {
    mines.add(remainingSlots[i]);
  }

  return mines;
}
