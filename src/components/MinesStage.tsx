import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Infinity as InfinityIcon } from 'lucide-react';
import {
  CURRENCIES,
  CurrencyCode,
  formatMoney,
  formatMoneyNumber,
  roundCurrency,
} from '../engine/plinkoMath';
import {
  AutoBetAdjustRule,
  computeNextAutoBet,
  formatMinesMultiplier,
  getMinesMultiplier,
  MINE_COUNT_OPTIONS,
  MINES_GRID_SIZE,
} from '../engine/minesMath';
import {
  buildConsistentMineBoard,
  createInitialMinesState,
  finalizeMinesState,
  MinesDynamicState,
  MinesRoundPlan,
  planMinesRound,
  resolveClickIsMine,
} from '../engine/minesEngine';
import { generateStakeMinesPositions } from '../engine/provablyFair';
import { plinkoAudio } from '../engine/sound';
import { CurrencyBadgeSvg, MinesBombSvg, MinesGemSvg } from './StakeIcons';
import { SimulationMathMode } from './PaperBankrollManager';

export interface MinesBetRecord {
  id: number;
  roundNumber: number;
  mines: number;
  gemsFound: number;
  betAmount: number;
  multiplier: number;
  payout: number;
  profit: number;
  won: boolean;
  timestamp: number;
  mineTiles?: number[];
  revealedSafeTiles?: number[];
  explodedTile?: number | null;
}

interface MinesStageProps {
  balance: number;
  currency: CurrencyCode;
  mineCount: number;
  betAmount: number;
  instantBet: boolean;
  showMaxButton?: boolean;
  hotkeysEnabled: boolean;
  mathMode: SimulationMathMode;
  onMineCountChange: (nextMines: number) => void;
  onBetAmountChange: (nextBet: number) => void;
  onDebitWallet: (amount: number) => boolean;
  onSettleMinesRound: (record: Omit<MinesBetRecord, 'id' | 'timestamp'>) => void;
  getLiveBalance: () => number;
  consumeProvablyFairNonce: () => { serverSeed: string; clientSeed: string; nonce: number };
  walletBaselineSignal: { balance: number; version: number };
  onInsufficientBalance: () => void;
  onMinesActiveChange?: (active: boolean) => void;
}

type MinesMode = 'manual' | 'auto';
type RoundPhase = 'idle' | 'playing' | 'won' | 'lost';

export const MinesStage: React.FC<MinesStageProps> = ({
  balance,
  currency,
  mineCount,
  betAmount,
  instantBet,
  showMaxButton = false,
  hotkeysEnabled,
  mathMode,
  onMineCountChange,
  onBetAmountChange,
  onDebitWallet,
  onSettleMinesRound,
  getLiveBalance,
  consumeProvablyFairNonce,
  walletBaselineSignal,
  onInsufficientBalance,
  onMinesActiveChange,
}) => {
  const cfg = CURRENCIES[currency];
  const minBetStep = Math.pow(10, -cfg.decimals);

  const [mode, setMode] = useState<MinesMode>('manual');
  const [betInputText, setBetInputText] = useState<string>(betAmount.toFixed(cfg.decimals));
  const [betShake, setBetShake] = useState<boolean>(false);
  const [boardShake, setBoardShake] = useState<boolean>(false);

  // Manual round state
  const [phase, setPhase] = useState<RoundPhase>('idle');
  const [minePositions, setMinePositions] = useState<Set<number>>(new Set());
  const [revealedTiles, setRevealedTiles] = useState<Set<number>>(new Set());
  const [explodedTile, setExplodedTile] = useState<number | null>(null);
  const [activeBet, setActiveBet] = useState<number>(0);
  const [winBanner, setWinBanner] = useState<{ multiplier: number; payout: number } | null>(null);

  // Auto mode state (Full Stake Mines Auto feature set)
  const [autoSelectedTiles, setAutoSelectedTiles] = useState<Set<number>>(
    () => new Set([6, 7, 8, 12])
  );
  const [autoNumBets, setAutoNumBets] = useState<number>(0);
  const [onWinRule, setOnWinRule] = useState<AutoBetAdjustRule>({ mode: 'reset', increasePct: 0 });
  const [onLossRule, setOnLossRule] = useState<AutoBetAdjustRule>({ mode: 'reset', increasePct: 0 });
  const [autoStopProfit, setAutoStopProfit] = useState<string>('');
  const [autoStopLoss, setAutoStopLoss] = useState<string>('');
  const [autoRunning, setAutoRunning] = useState<boolean>(false);
  const [autoRoundsDone, setAutoRoundsDone] = useState<number>(0);

  const roundCounterRef = useRef<number>(1);
  const phaseRef = useRef<RoundPhase>('idle');
  const revealedTilesRef = useRef<Set<number>>(new Set());
  const fairBoardMinesRef = useRef<Set<number> | null>(null);
  const minesStateRef = useRef<MinesDynamicState>(
    createInitialMinesState(walletBaselineSignal.balance)
  );
  const activePlanRef = useRef<MinesRoundPlan | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const autoRunningRef = useRef<boolean>(false);
  const autoCurrentBetRef = useRef<number>(betAmount);
  const autoBaseBetRef = useRef<number>(betAmount);
  const autoSessionNetRef = useRef<number>(0);
  const autoDoneRef = useRef<number>(0);
  const instantBetRef = useRef<boolean>(instantBet);
  instantBetRef.current = instantBet;

  // Keep input text synced when currency decimals or external betAmount changes
  useEffect(() => {
    setBetInputText(betAmount.toFixed(cfg.decimals));
  }, [betAmount, cfg.decimals]);

  // Re-anchor Retention Sim baseline whenever user updates wallet
  useEffect(() => {
    minesStateRef.current = createInitialMinesState(walletBaselineSignal.balance);
  }, [walletBaselineSignal.version, walletBaselineSignal.balance]);

  const triggerBetShake = useCallback(() => {
    setBetShake(false);
    window.setTimeout(() => setBetShake(true), 10);
    window.setTimeout(() => setBetShake(false), 320);
    onInsufficientBalance();
  }, [onInsufficientBalance]);

  const triggerBoardShake = useCallback(() => {
    setBoardShake(false);
    window.setTimeout(() => setBoardShake(true), 10);
    window.setTimeout(() => setBoardShake(false), 240);
  }, []);

  const maxSafeGems = MINES_GRID_SIZE - mineCount;
  const gemsFound = phase === 'lost' ? Math.max(0, revealedTiles.size - 1) : revealedTiles.size;
  const gemsRemaining = Math.max(0, maxSafeGems - gemsFound);
  const currentMultiplier =
    phase === 'playing' || phase === 'won'
      ? gemsFound > 0
        ? getMinesMultiplier(mineCount, gemsFound)
        : 1
      : 1;
  const currentPayout = roundCurrency(activeBet * currentMultiplier, cfg.decimals);
  const currentProfit = gemsFound > 0 ? roundCurrency(currentPayout - activeBet, cfg.decimals) : 0;
  const autoPickCount = Math.min(autoSelectedTiles.size, maxSafeGems);

  useEffect(() => {
    onMinesActiveChange?.(phase === 'playing' || autoRunning);
  }, [phase, autoRunning, onMinesActiveChange]);

  const stopAuto = useCallback(() => {
    autoRunningRef.current = false;
    setAutoRunning(false);
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
      }
    };
  }, []);

  const handleMineSelect = (nextMines: number) => {
    onMineCountChange(nextMines);
    const maxAllowed = MINES_GRID_SIZE - nextMines;
    setAutoSelectedTiles((prev) => {
      if (prev.size <= maxAllowed) return prev;
      return new Set(Array.from(prev).slice(0, maxAllowed));
    });
  };

  const applyBetAmount = useCallback(
    (val: number) => {
      if (!Number.isFinite(val)) return;
      const clamped = Math.max(0, roundCurrency(val, cfg.decimals));
      onBetAmountChange(clamped);
      setBetInputText(clamped.toFixed(cfg.decimals));
    },
    [cfg.decimals, onBetAmountChange]
  );

  const handleBetInputChange = (text: string) => {
    setBetInputText(text);
    const parsed = parseFloat(text);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onBetAmountChange(roundCurrency(parsed, cfg.decimals));
    }
  };

  // Start a Manual Mines Round
  const handleStartManualRound = useCallback(() => {
    if (phaseRef.current === 'playing') return;
    plinkoAudio.playClick();
    const preDebitBalance = getLiveBalance();
    if (betAmount <= 0 || preDebitBalance + 1e-9 < betAmount) {
      triggerBetShake();
      return;
    }

    const debited = onDebitWallet(betAmount);
    if (!debited) {
      triggerBetShake();
      return;
    }

    if (mathMode === 'fair') {
      const seedData = consumeProvablyFairNonce();
      const fairMines = generateStakeMinesPositions({
        serverSeed: seedData.serverSeed,
        clientSeed: seedData.clientSeed,
        nonce: seedData.nonce,
        mineCount,
      });
      fairBoardMinesRef.current = fairMines;
      activePlanRef.current = null;
    } else {
      fairBoardMinesRef.current = null;
      const plan = planMinesRound(minesStateRef.current, preDebitBalance, mineCount);
      minesStateRef.current = plan.nextState;
      activePlanRef.current = plan;
    }

    setMinePositions(new Set());
    revealedTilesRef.current = new Set();
    setRevealedTiles(new Set());
    setExplodedTile(null);
    setActiveBet(betAmount);
    setWinBanner(null);
    phaseRef.current = 'playing';
    setPhase('playing');
  }, [
    betAmount,
    mineCount,
    mathMode,
    getLiveBalance,
    onDebitWallet,
    consumeProvablyFairNonce,
    triggerBetShake,
  ]);

  // Cashout an Active Manual Round
  const handleCashout = useCallback(() => {
    if (phaseRef.current !== 'playing' || revealedTilesRef.current.size === 0) return;
    const safeTiles = revealedTilesRef.current;
    const found = safeTiles.size;
    const mult = getMinesMultiplier(mineCount, found);
    const payout = roundCurrency(activeBet * mult, cfg.decimals);
    const profit = roundCurrency(payout - activeBet, cfg.decimals);

    const revealedBoardMines =
      fairBoardMinesRef.current ??
      buildConsistentMineBoard({
        mineCount,
        revealedSafeTiles: safeTiles,
        explodedTile: null,
      });

    if (mathMode === 'retention') {
      minesStateRef.current = finalizeMinesState({
        state: minesStateRef.current,
        won: true,
        gemsFound: found,
      });
    }

    fairBoardMinesRef.current = null;
    activePlanRef.current = null;
    phaseRef.current = 'won';

    setMinePositions(revealedBoardMines);
    setPhase('won');
    setWinBanner({ multiplier: mult, payout });
    plinkoAudio.playCashout();

    onSettleMinesRound({
      roundNumber: roundCounterRef.current++,
      mines: mineCount,
      gemsFound: found,
      betAmount: activeBet,
      multiplier: mult,
      payout,
      profit,
      won: true,
      mineTiles: Array.from(revealedBoardMines),
      revealedSafeTiles: Array.from(safeTiles),
      explodedTile: null,
    });
  }, [mineCount, activeBet, cfg.decimals, mathMode, onSettleMinesRound]);

  // Reveal a Tile During Active Manual Play
  const handleRevealTile = useCallback(
    (tileIdx: number) => {
      if (phaseRef.current !== 'playing') return;
      if (revealedTilesRef.current.has(tileIdx)) return;

      const safeBefore = revealedTilesRef.current;
      let hitMine = false;

      if (fairBoardMinesRef.current) {
        hitMine = fairBoardMinesRef.current.has(tileIdx);
      } else {
        const plan =
          activePlanRef.current ??
          planMinesRound(minesStateRef.current, getLiveBalance() + activeBet, mineCount);
        hitMine = resolveClickIsMine({
          plan,
          balanceAfterDebit: getLiveBalance(),
          betAmount: activeBet,
          mineCount,
          gemsFoundSoFar: safeBefore.size,
        });
      }

      const nextRevealed = new Set(safeBefore);
      nextRevealed.add(tileIdx);
      revealedTilesRef.current = nextRevealed;
      setRevealedTiles(nextRevealed);

      if (hitMine) {
        const revealedBoardMines =
          fairBoardMinesRef.current ??
          buildConsistentMineBoard({
            mineCount,
            revealedSafeTiles: safeBefore,
            explodedTile: tileIdx,
          });

        if (mathMode === 'retention') {
          minesStateRef.current = finalizeMinesState({
            state: minesStateRef.current,
            won: false,
            gemsFound: safeBefore.size,
            trapClick: safeBefore.size + 1,
          });
        }

        fairBoardMinesRef.current = null;
        activePlanRef.current = null;
        phaseRef.current = 'lost';

        setMinePositions(revealedBoardMines);
        setExplodedTile(tileIdx);
        setPhase('lost');
        setWinBanner(null);
        triggerBoardShake();
        plinkoAudio.playMineExplode();

        onSettleMinesRound({
          roundNumber: roundCounterRef.current++,
          mines: mineCount,
          gemsFound: safeBefore.size,
          betAmount: activeBet,
          multiplier: 0,
          payout: 0,
          profit: roundCurrency(-activeBet, cfg.decimals),
          won: false,
          mineTiles: Array.from(revealedBoardMines),
          revealedSafeTiles: Array.from(safeBefore),
          explodedTile: tileIdx,
        });
        return;
      }

      // Safe Emerald Gem Revealed!
      const newGemCount = nextRevealed.size;
      const multNow = getMinesMultiplier(mineCount, newGemCount);
      plinkoAudio.playGemReveal(newGemCount);

      // Auto-cashout on full board clear
      if (newGemCount >= MINES_GRID_SIZE - mineCount) {
        const payout = roundCurrency(activeBet * multNow, cfg.decimals);
        const profit = roundCurrency(payout - activeBet, cfg.decimals);

        const revealedBoardMines =
          fairBoardMinesRef.current ??
          buildConsistentMineBoard({
            mineCount,
            revealedSafeTiles: nextRevealed,
            explodedTile: null,
          });

        if (mathMode === 'retention') {
          minesStateRef.current = finalizeMinesState({
            state: minesStateRef.current,
            won: true,
            gemsFound: newGemCount,
          });
        }

        fairBoardMinesRef.current = null;
        activePlanRef.current = null;
        phaseRef.current = 'won';

        setMinePositions(revealedBoardMines);
        setPhase('won');
        setWinBanner({ multiplier: multNow, payout });
        plinkoAudio.playCashout();

        onSettleMinesRound({
          roundNumber: roundCounterRef.current++,
          mines: mineCount,
          gemsFound: newGemCount,
          betAmount: activeBet,
          multiplier: multNow,
          payout,
          profit,
          won: true,
          mineTiles: Array.from(revealedBoardMines),
          revealedSafeTiles: Array.from(nextRevealed),
          explodedTile: null,
        });
      }
    },
    [mineCount, activeBet, cfg.decimals, mathMode, getLiveBalance, onSettleMinesRound, triggerBoardShake]
  );

  // Pick Random Tile
  const handlePickRandomTile = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    const unrevealed: number[] = [];
    for (let i = 0; i < MINES_GRID_SIZE; i++) {
      if (!revealedTilesRef.current.has(i)) unrevealed.push(i);
    }
    if (unrevealed.length === 0) return;
    const pick = unrevealed[Math.floor(Math.random() * unrevealed.length)];
    handleRevealTile(pick);
  }, [handleRevealTile]);

  // Auto Mode Tile Toggle
  const handleToggleAutoTile = (tileIdx: number) => {
    if (autoRunning) return;
    plinkoAudio.playClick();
    setPhase('idle');
    setWinBanner(null);
    setExplodedTile(null);
    setAutoSelectedTiles((prev) => {
      const next = new Set(prev);
      if (next.has(tileIdx)) {
        next.delete(tileIdx);
      } else if (next.size < MINES_GRID_SIZE - mineCount) {
        next.add(tileIdx);
      }
      return next;
    });
  };

  // Auto Mode Execution Loop (Supports BOTH Provably Fair HMAC-SHA256 & Retention Sim!)
  const handleToggleAuto = useCallback(() => {
    if (autoRunningRef.current) {
      stopAuto();
      return;
    }

    const pattern = Array.from(autoSelectedTiles).slice(0, MINES_GRID_SIZE - mineCount);
    if (pattern.length === 0) return;
    if (betAmount <= 0 || getLiveBalance() + 1e-9 < betAmount) {
      triggerBetShake();
      return;
    }

    autoRunningRef.current = true;
    setAutoRunning(true);
    autoBaseBetRef.current = betAmount;
    autoCurrentBetRef.current = betAmount;
    autoSessionNetRef.current = 0;
    autoDoneRef.current = 0;
    setAutoRoundsDone(0);

    const limit = Math.max(0, Math.floor(autoNumBets));
    const profitStop = parseFloat(autoStopProfit);
    const lossStop = parseFloat(autoStopLoss);

    const executeOneAutoRound = () => {
      if (!autoRunningRef.current) return;

      const stake = autoCurrentBetRef.current;
      const preDebitBalance = getLiveBalance();
      if (stake <= 0 || preDebitBalance + 1e-9 < stake) {
        triggerBetShake();
        stopAuto();
        return;
      }

      const debited = onDebitWallet(stake);
      if (!debited) {
        stopAuto();
        return;
      }

      let mines: Set<number>;
      let safeSet = new Set<number>();
      let hitMineTile: number | null = null;

      if (mathMode === 'fair') {
        const seedData = consumeProvablyFairNonce();
        mines = generateStakeMinesPositions({
          serverSeed: seedData.serverSeed,
          clientSeed: seedData.clientSeed,
          nonce: seedData.nonce,
          mineCount,
        });
        for (const tile of pattern) {
          if (mines.has(tile)) {
            if (hitMineTile === null) hitMineTile = tile;
          } else {
            safeSet.add(tile);
          }
        }
      } else {
        const balanceAfterDebit = getLiveBalance();
        const plan = planMinesRound(minesStateRef.current, preDebitBalance, mineCount);
        minesStateRef.current = plan.nextState;

        const evalOrder = [...pattern];
        for (let i = evalOrder.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const t = evalOrder[i];
          evalOrder[i] = evalOrder[j];
          evalOrder[j] = t;
        }

        let trapClick = 0;
        for (let step = 0; step < evalOrder.length; step++) {
          const tile = evalOrder[step];
          const isMine = resolveClickIsMine({
            plan,
            balanceAfterDebit,
            betAmount: stake,
            mineCount,
            gemsFoundSoFar: safeSet.size,
          });
          if (isMine) {
            hitMineTile = tile;
            trapClick = step + 1;
            break;
          }
          safeSet.add(tile);
        }

        mines = buildConsistentMineBoard({
          mineCount,
          revealedSafeTiles: safeSet,
          explodedTile: hitMineTile,
        });
        minesStateRef.current = finalizeMinesState({
          state: minesStateRef.current,
          won: hitMineTile === null,
          gemsFound: safeSet.size,
          trapClick: hitMineTile === null ? undefined : trapClick,
        });
      }

      const won = hitMineTile === null;
      setMinePositions(mines);
      setRevealedTiles(new Set(pattern));
      setActiveBet(stake);

      let payout = 0;
      let mult = 0;
      let profit = roundCurrency(-stake, cfg.decimals);

      if (won) {
        mult = getMinesMultiplier(mineCount, pattern.length);
        payout = roundCurrency(stake * mult, cfg.decimals);
        profit = roundCurrency(payout - stake, cfg.decimals);
        setExplodedTile(null);
        setPhase('won');
        setWinBanner({ multiplier: mult, payout });
        plinkoAudio.playCashout();
      } else {
        setExplodedTile(hitMineTile);
        setPhase('lost');
        setWinBanner(null);
        triggerBoardShake();
        plinkoAudio.playMineExplode();
      }

      onSettleMinesRound({
        roundNumber: roundCounterRef.current++,
        mines: mineCount,
        gemsFound: safeSet.size,
        betAmount: stake,
        multiplier: mult,
        payout,
        profit,
        won,
        mineTiles: Array.from(mines),
        revealedSafeTiles: Array.from(safeSet),
        explodedTile: hitMineTile,
      });

      autoSessionNetRef.current = roundCurrency(autoSessionNetRef.current + profit, cfg.decimals);
      autoDoneRef.current += 1;
      setAutoRoundsDone(autoDoneRef.current);

      if (limit > 0 && autoDoneRef.current >= limit) {
        stopAuto();
        return;
      }
      if (Number.isFinite(profitStop) && profitStop > 0 && autoSessionNetRef.current >= profitStop) {
        stopAuto();
        return;
      }
      if (Number.isFinite(lossStop) && lossStop > 0 && -autoSessionNetRef.current >= lossStop) {
        stopAuto();
        return;
      }

      const latestBal = getLiveBalance();
      if (latestBal < minBetStep) {
        stopAuto();
        return;
      }

      const nextBet = computeNextAutoBet({
        baseBet: autoBaseBetRef.current,
        currentBet: stake,
        won,
        onWin: onWinRule,
        onLoss: onLossRule,
        maxAffordable: latestBal,
      });
      autoCurrentBetRef.current = roundCurrency(nextBet, cfg.decimals);
      onBetAmountChange(autoCurrentBetRef.current);

      const delayMs = instantBetRef.current ? 160 : 660;
      autoTimerRef.current = window.setTimeout(executeOneAutoRound, delayMs);
    };

    executeOneAutoRound();
  }, [
    autoSelectedTiles,
    mineCount,
    betAmount,
    autoNumBets,
    autoStopProfit,
    autoStopLoss,
    onWinRule,
    onLossRule,
    mathMode,
    cfg.decimals,
    minBetStep,
    getLiveBalance,
    onDebitWallet,
    consumeProvablyFairNonce,
    onSettleMinesRound,
    onBetAmountChange,
    triggerBetShake,
    triggerBoardShake,
    stopAuto,
  ]);

  // Spec Section 11 Hotkeys: Space (Start round / Pick random tile), S (½), D (2×), Q (Cashout)
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (mode === 'manual') {
          if (phaseRef.current === 'playing') {
            handlePickRandomTile();
          } else {
            handleStartManualRound();
          }
        }
      } else if (key === 'q' && mode === 'manual' && phaseRef.current === 'playing') {
        e.preventDefault();
        if (revealedTilesRef.current.size > 0) handleCashout();
      } else if (key === 's' && phaseRef.current !== 'playing' && !autoRunning) {
        e.preventDefault();
        applyBetAmount(Math.max(0, betAmount / 2));
      } else if (key === 'd' && phaseRef.current !== 'playing' && !autoRunning) {
        e.preventDefault();
        applyBetAmount(Math.min(balance, betAmount * 2));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hotkeysEnabled,
    mode,
    autoRunning,
    betAmount,
    balance,
    handleStartManualRound,
    handlePickRandomTile,
    handleCashout,
    applyBetAmount,
  ]);

  const isRoundEndRevealed = phase === 'won' || phase === 'lost';
  const controlsLocked = phase === 'playing' || autoRunning;

  return (
    <div className="stake-game-body">
      {/* Left 300px Control Sidebar (Thumb-first mobile ordering) */}
      <aside className="stake-sidebar mines-sidebar">
        {/* Manual / Auto Capsule Switcher */}
        <div className="stake-mode-toggle mobile-order-mode">
          <button
            type="button"
            className={`stake-mode-btn ${mode === 'manual' ? 'active' : ''}`}
            disabled={phase === 'playing'}
            onClick={() => {
              plinkoAudio.playClick();
              stopAuto();
              setMode('manual');
              setPhase('idle');
              phaseRef.current = 'idle';
              setWinBanner(null);
            }}
          >
            Manual
          </button>
          <button
            type="button"
            className={`stake-mode-btn ${mode === 'auto' ? 'active' : ''}`}
            disabled={phase === 'playing'}
            onClick={() => {
              plinkoAudio.playClick();
              setMode('auto');
              setPhase('idle');
              phaseRef.current = 'idle';
              setWinBanner(null);
            }}
          >
            Auto
          </button>
        </div>

        {/* Bet Amount Input Group (1/2, 2x, Max) */}
        <div className="stake-field mobile-order-bet">
          <div className="stake-field-label">
            <label htmlFor="mines-bet-input">Bet Amount</label>
            <span className="stake-field-hint mono-val">{formatMoney(betAmount, currency)}</span>
          </div>
          <div
            className={`stake-bet-row ${controlsLocked ? 'is-disabled' : ''} ${
              betShake ? 'input-error-shake' : ''
            }`}
          >
            <div className="stake-bet-input-wrap">
              <input
                id="mines-bet-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={betInputText}
                disabled={controlsLocked}
                onChange={(e) => handleBetInputChange(e.target.value)}
              />
              <CurrencyBadgeSvg currency={currency} size={16} />
            </div>
            <button
              type="button"
              className="stake-mod-btn"
              disabled={controlsLocked}
              onClick={() => {
                plinkoAudio.playClick();
                applyBetAmount(Math.max(0, betAmount / 2));
              }}
            >
              ½
            </button>
            <span className="stake-mod-sep" />
            <button
              type="button"
              className="stake-mod-btn"
              disabled={controlsLocked}
              onClick={() => {
                plinkoAudio.playClick();
                applyBetAmount(Math.min(balance, betAmount * 2));
              }}
            >
              2×
            </button>
            {showMaxButton && (
              <>
                <span className="stake-mod-sep" />
                <button
                  type="button"
                  className="stake-mod-btn stake-mod-max"
                  disabled={controlsLocked}
                  onClick={() => {
                    plinkoAudio.playClick();
                    applyBetAmount(balance);
                  }}
                >
                  Max
                </button>
              </>
            )}
          </div>
        </div>

        {/* State-Driven Sidebar Body */}
        {mode === 'manual' && phase === 'playing' ? (
          <>
            <div className="mines-dual-counters mobile-order-params">
              <div className="stake-field">
                <div className="stake-field-label">
                  <label>Mines</label>
                </div>
                <div className="mines-readonly-box mono-val">{mineCount}</div>
              </div>
              <div className="stake-field">
                <div className="stake-field-label">
                  <label>Gems</label>
                </div>
                <div className="mines-readonly-box mono-val">{gemsRemaining}</div>
              </div>
            </div>

            <div className="stake-field mobile-order-params">
              <div className="stake-field-label">
                <label>Total profit ({formatMinesMultiplier(currentMultiplier)})</label>
                <span className="stake-field-hint mono-val">
                  {formatMoney(Math.max(0, currentProfit), currency)}
                </span>
              </div>
              <div className="mines-profit-box">
                <span className="mono-val">
                  {formatMoneyNumber(Math.max(0, currentProfit), currency)}
                </span>
                <CurrencyBadgeSvg currency={currency} size={16} />
              </div>
            </div>

            <button
              type="button"
              className="mines-random-btn mobile-order-cta-sub"
              onClick={handlePickRandomTile}
            >
              Pick random tile
            </button>

            <button
              type="button"
              className="stake-bet-cta mobile-order-cta"
              disabled={gemsFound === 0}
              onClick={handleCashout}
            >
              {gemsFound === 0
                ? 'Cashout'
                : `Cashout ${formatMoney(currentPayout, currency)}`}
            </button>
          </>
        ) : mode === 'manual' ? (
          <>
            <div className="stake-field mobile-order-params">
              <div className="stake-field-label">
                <label htmlFor="mines-count-select">Mines</label>
                <span className="stake-field-hint">{maxSafeGems} Gems</span>
              </div>
              <div className="stake-select-wrap">
                <select
                  id="mines-count-select"
                  className="stake-dropdown"
                  value={mineCount}
                  onChange={(e) => handleMineSelect(Number(e.target.value))}
                >
                  {MINE_COUNT_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} className="stake-dropdown-chevron" />
              </div>
            </div>

            <button
              type="button"
              className="stake-bet-cta mobile-order-cta"
              onClick={handleStartManualRound}
            >
              Bet
            </button>
          </>
        ) : (
          <>
            <div className="mines-dual-counters mobile-order-params">
              <div className="stake-field">
                <div className="stake-field-label">
                  <label htmlFor="mines-auto-mines">Mines</label>
                </div>
                <div className="stake-select-wrap">
                  <select
                    id="mines-auto-mines"
                    className="stake-dropdown"
                    value={mineCount}
                    disabled={autoRunning}
                    onChange={(e) => handleMineSelect(Number(e.target.value))}
                  >
                    {MINE_COUNT_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} className="stake-dropdown-chevron" />
                </div>
              </div>

              <div className="stake-field">
                <div className="stake-field-label">
                  <label htmlFor="mines-auto-bets">Number of Bets</label>
                </div>
                <div className="stake-bet-input-wrap standalone-input">
                  <input
                    id="mines-auto-bets"
                    type="number"
                    min="0"
                    max="10000"
                    value={autoNumBets}
                    disabled={autoRunning}
                    onChange={(e) =>
                      setAutoNumBets(Math.max(0, Math.floor(Number(e.target.value))))
                    }
                  />
                  <button
                    type="button"
                    className="stake-inf-btn"
                    disabled={autoRunning}
                    onClick={() => setAutoNumBets(0)}
                    title="Infinite bets (0)"
                  >
                    <InfinityIcon size={14} />
                  </button>
                </div>
              </div>
            </div>

            {/* On Win */}
            <div className="stake-field">
              <div className="stake-field-label">
                <label>On Win</label>
              </div>
              <div className="mines-rule-row">
                <button
                  type="button"
                  className={`mines-rule-btn ${onWinRule.mode === 'reset' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnWinRule((r) => ({ ...r, mode: 'reset' }))}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={`mines-rule-btn ${onWinRule.mode === 'increase' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnWinRule((r) => ({ ...r, mode: 'increase' }))}
                >
                  Increase by:
                </button>
                <div className="mines-pct-wrap">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={autoRunning || onWinRule.mode !== 'increase'}
                    value={onWinRule.increasePct}
                    onChange={(e) =>
                      setOnWinRule((r) => ({
                        ...r,
                        increasePct: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                  />
                  <span>%</span>
                </div>
              </div>
            </div>

            {/* On Loss */}
            <div className="stake-field">
              <div className="stake-field-label">
                <label>On Loss</label>
              </div>
              <div className="mines-rule-row">
                <button
                  type="button"
                  className={`mines-rule-btn ${onLossRule.mode === 'reset' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnLossRule((r) => ({ ...r, mode: 'reset' }))}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={`mines-rule-btn ${onLossRule.mode === 'increase' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnLossRule((r) => ({ ...r, mode: 'increase' }))}
                >
                  Increase by:
                </button>
                <div className="mines-pct-wrap">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={autoRunning || onLossRule.mode !== 'increase'}
                    value={onLossRule.increasePct}
                    onChange={(e) =>
                      setOnLossRule((r) => ({
                        ...r,
                        increasePct: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                  />
                  <span>%</span>
                </div>
              </div>
            </div>

            {/* Stop on Profit & Stop on Loss */}
            <div className="mines-dual-counters">
              <div className="stake-field">
                <div className="stake-field-label">
                  <label htmlFor="mines-stop-profit">Stop on Profit</label>
                </div>
                <div className="stake-bet-input-wrap standalone-input">
                  <input
                    id="mines-stop-profit"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0.00"
                    disabled={autoRunning}
                    value={autoStopProfit}
                    onChange={(e) => setAutoStopProfit(e.target.value)}
                  />
                  <CurrencyBadgeSvg currency={currency} size={14} />
                </div>
              </div>
              <div className="stake-field">
                <div className="stake-field-label">
                  <label htmlFor="mines-stop-loss">Stop on Loss</label>
                </div>
                <div className="stake-bet-input-wrap standalone-input">
                  <input
                    id="mines-stop-loss"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0.00"
                    disabled={autoRunning}
                    value={autoStopLoss}
                    onChange={(e) => setAutoStopLoss(e.target.value)}
                  />
                  <CurrencyBadgeSvg currency={currency} size={14} />
                </div>
              </div>
            </div>

            <button
              type="button"
              className={`mobile-order-cta ${autoRunning ? 'stake-bet-cta stake-bet-stop' : 'stake-bet-cta'}`}
              disabled={!autoRunning && autoPickCount === 0}
              onClick={handleToggleAuto}
            >
              {autoRunning
                ? `Stop Autobet (${autoRoundsDone})`
                : autoPickCount === 0
                  ? 'Select tiles on grid'
                  : 'Start Autobet'}
            </button>
          </>
        )}
      </aside>

      {/* Right Stage: Centered 5x5 Mines Grid */}
      <div className="stake-canvas-stage mines-grid-stage">
        <div
          className={`mines-grid-wrapper ${instantBet ? 'instant-mode' : ''} ${
            boardShake ? 'mines-board-shake' : ''
          }`}
        >
          <div className="mines-grid" role="grid" aria-label="5 by 5 Mines Board">
            {Array.from({ length: MINES_GRID_SIZE }, (_, idx) => {
              const isMine = minePositions.has(idx);
              const isPicked = revealedTiles.has(idx);
              const isExploded = explodedTile === idx;
              const isAutoSelected = mode === 'auto' && autoSelectedTiles.has(idx);

              let tileStateClass = 'tile-hidden';
              let showGem = false;
              let showBomb = false;
              let dimmed = false;

              if (mode === 'auto' && !isRoundEndRevealed) {
                tileStateClass = isAutoSelected ? 'tile-auto-selected' : 'tile-hidden';
              } else if (isPicked && !isMine) {
                tileStateClass = isAutoSelected ? 'tile-gem tile-auto-outline' : 'tile-gem';
                showGem = true;
              } else if (isExploded) {
                tileStateClass = 'tile-exploded';
                showBomb = true;
              } else if (isRoundEndRevealed) {
                tileStateClass = isAutoSelected
                  ? 'tile-revealed-dim tile-auto-outline'
                  : 'tile-revealed-dim';
                dimmed = true;
                showGem = !isMine;
                showBomb = isMine;
              }

              const clickable =
                (mode === 'manual' && phase === 'playing' && !isPicked) ||
                (mode === 'auto' && !autoRunning);

              return (
                <button
                  key={idx}
                  type="button"
                  className={`mines-tile ${tileStateClass}`}
                  disabled={!clickable}
                  onClick={() => {
                    if (mode === 'auto') {
                      handleToggleAutoTile(idx);
                    } else {
                      handleRevealTile(idx);
                    }
                  }}
                  aria-label={`Tile ${idx + 1}`}
                >
                  {showGem && <MinesGemSvg dimmed={dimmed} />}
                  {showBomb && <MinesBombSvg dimmed={dimmed} />}
                </button>
              );
            })}
          </div>

          {/* Stake Floating Cashout Win Overlay Card */}
          {winBanner && (
            <div
              className="mines-win-overlay"
              onClick={() => setWinBanner(null)}
              role="status"
            >
              <div className="mines-win-mult mono-val">
                {formatMinesMultiplier(winBanner.multiplier)}
              </div>
              <div className="mines-win-divider" />
              <div className="mines-win-payout">
                <span className="mono-val">{formatMoney(winBanner.payout, currency)}</span>
                <CurrencyBadgeSvg currency={currency} size={18} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
