import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Infinity as InfinityIcon } from 'lucide-react';
import {
  CURRENCIES,
  formatMoney,
  formatProbability,
  roundCurrency,
} from '../../engine/plinkoMath';
import {
  generateStakeKenoDraw,
  getKenoHitProbability,
  getKenoPaytable,
  KENO_RISKS,
  KenoRisk,
} from '../../engine/originalsMath';
import { generateHookedKenoDraw } from '../../engine/casinoHookEngine';
import { plinkoAudio } from '../../engine/sound';
import { CurrencyBadgeSvg, MinesGemSvg } from '../StakeIcons';
import { GameStageCommonProps } from './sharedTypes';

export const KenoStage: React.FC<GameStageCommonProps> = ({
  balance,
  currency,
  instantPlay,
  animationsEnabled,
  showMaxButton,
  hotkeysEnabled,
  mathMode,
  retentionStateRef,
  onDebitWallet,
  onCreditWallet,
  onRecordBet,
  getLiveBalance,
  consumeProvablyFairNonce,
  onInsufficientBalance,
}) => {
  const cfg = CURRENCIES[currency];
  const minStep = Math.pow(10, -cfg.decimals);

  const [mode, setMode] = useState<'manual' | 'auto'>('manual');
  const [betAmount, setBetAmount] = useState<number>(cfg.quickBets[1] ?? 10);
  const [betText, setBetText] = useState<string>((cfg.quickBets[1] ?? 10).toFixed(cfg.decimals));
  const [risk, setRisk] = useState<KenoRisk>('classic');
  const [betShake, setBetShake] = useState(false);

  // Authentic real Stake Keno: starts clean with 0 picks until user taps tiles or Auto Pick
  const [selectedTiles, setSelectedTiles] = useState<Set<number>>(() => new Set());
  const [drawnTiles, setDrawnTiles] = useState<number[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [settledHits, setSettledHits] = useState<number | null>(null);
  const [winPopup, setWinPopup] = useState<{ multiplier: number; payout: number } | null>(null);
  const [hoveredLadderIdx, setHoveredLadderIdx] = useState<number | null>(null);
  const [maxPickWarn, setMaxPickWarn] = useState(false);

  // Complete Real Stake Keno Auto Controls
  const [autoNumBets, setAutoNumBets] = useState<number>(0);
  const [onWinMode, setOnWinMode] = useState<'reset' | 'increase'>('reset');
  const [onWinPct, setOnWinPct] = useState<number>(0);
  const [onLossMode, setOnLossMode] = useState<'reset' | 'increase'>('reset');
  const [onLossPct, setOnLossPct] = useState<number>(0);
  const [stopProfit, setStopProfit] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoDone, setAutoDone] = useState(0);

  const drawTimersRef = useRef<number[]>([]);
  const autoRunningRef = useRef(false);
  const autoTimerRef = useRef<number | null>(null);
  const autoBaseBetRef = useRef(betAmount);
  const autoCurrBetRef = useRef(betAmount);
  const autoNetRef = useRef(0);
  const autoDoneRef = useRef(0);

  useEffect(() => {
    const nextDef = cfg.quickBets[1] ?? 10;
    setBetAmount(nextDef);
    setBetText(nextDef.toFixed(cfg.decimals));
  }, [currency, cfg.decimals]);

  const clearDrawTimers = useCallback(() => {
    for (const id of drawTimersRef.current) window.clearTimeout(id);
    drawTimersRef.current = [];
  }, []);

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
      clearDrawTimers();
      stopAuto();
    };
  }, [clearDrawTimers, stopAuto]);

  const triggerShake = useCallback(() => {
    setBetShake(false);
    window.setTimeout(() => setBetShake(true), 10);
    window.setTimeout(() => setBetShake(false), 320);
    onInsufficientBalance();
  }, [onInsufficientBalance]);

  const applyBet = useCallback(
    (val: number) => {
      if (!Number.isFinite(val)) return;
      const clean = Math.max(0, roundCurrency(val, cfg.decimals));
      setBetAmount(clean);
      setBetText(clean.toFixed(cfg.decimals));
    },
    [cfg.decimals]
  );

  const toggleTile = (num: number) => {
    if (isDrawing || autoRunning) return;
    plinkoAudio.playClick();
    setDrawnTiles([]);
    setSettledHits(null);
    setWinPopup(null);
    setSelectedTiles((prev) => {
      const next = new Set(prev);
      if (next.has(num)) {
        next.delete(num);
        return next;
      }
      if (next.size >= 10) {
        setMaxPickWarn(true);
        window.setTimeout(() => setMaxPickWarn(false), 1200);
        return prev;
      }
      next.add(num);
      return next;
    });
  };

  const handleAutoPick = () => {
    if (isDrawing || autoRunning) return;
    plinkoAudio.playClick();
    clearDrawTimers();
    setDrawnTiles([]);
    setSettledHits(null);
    setWinPopup(null);
    const pool = Array.from({ length: 40 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
    }
    setSelectedTiles(new Set(pool.slice(0, 10)));
  };

  const handleClearTable = () => {
    if (isDrawing || autoRunning) return;
    plinkoAudio.playClick();
    clearDrawTimers();
    setDrawnTiles([]);
    setSettledHits(null);
    setWinPopup(null);
    setSelectedTiles(new Set());
  };

  const runKenoRound = useCallback(
    (stake: number, onComplete?: (res: { won: boolean; profit: number }) => void): boolean => {
      const picks = Array.from(selectedTiles);
      if (picks.length === 0 || isDrawing) return false;
      const preDebitBalance = getLiveBalance();
      if (stake <= 0 || preDebitBalance + 1e-9 < stake) {
        triggerShake();
        return false;
      }
      if (!onDebitWallet(stake)) {
        triggerShake();
        return false;
      }

      clearDrawTimers();
      setWinPopup(null);
      setSettledHits(null);
      setDrawnTiles([]);
      setIsDrawing(true);

      const seeds = consumeProvablyFairNonce();
      let drawn: number[];
      if (mathMode === 'retention') {
        const hooked = generateHookedKenoDraw({
          state: retentionStateRef.current,
          currentBalance: preDebitBalance,
          betAmount: stake,
          selectedTiles: picks,
          risk,
        });
        retentionStateRef.current = hooked.nextState;
        drawn = hooked.drawnTiles;
      } else {
        drawn = generateStakeKenoDraw(seeds);
      }
      const pickSet = new Set(picks);
      const table = getKenoPaytable(risk, picks.length);

      const finalize = () => {
        const hitCount = drawn.filter((n) => pickSet.has(n)).length;
        const mult = table[hitCount] ?? 0;
        const payout = roundCurrency(stake * mult, cfg.decimals);
        const profit = roundCurrency(payout - stake, cfg.decimals);
        const won = mult >= 1;

        setDrawnTiles(drawn);
        setSettledHits(hitCount);
        setIsDrawing(false);

        if (payout > 0) {
          onCreditWallet(payout);
          setWinPopup({ multiplier: mult, payout });
          if (won) plinkoAudio.playCashout();
        }

        onRecordBet({
          game: 'Keno',
          betAmount: stake,
          multiplier: mult,
          payout,
          profit,
          won,
          kenoSnapshot: {
            risk,
            selected: picks,
            drawn,
          },
        });

        onComplete?.({ won, profit });
      };

      if (instantPlay || !animationsEnabled) {
        finalize();
        return true;
      }

      let hitsSoFar = 0;
      drawn.forEach((num, idx) => {
        const tid = window.setTimeout(() => {
          setDrawnTiles((prev) => [...prev, num]);
          if (pickSet.has(num)) {
            hitsSoFar += 1;
            plinkoAudio.playGemReveal(hitsSoFar);
          } else {
            plinkoAudio.playKenoMiss();
          }
          if (idx === drawn.length - 1) {
            finalize();
          }
        }, idx * 45);
        drawTimersRef.current.push(tid);
      });

      return true;
    },
    [
      selectedTiles,
      isDrawing,
      risk,
      mathMode,
      retentionStateRef,
      cfg.decimals,
      instantPlay,
      animationsEnabled,
      getLiveBalance,
      onDebitWallet,
      onCreditWallet,
      consumeProvablyFairNonce,
      onRecordBet,
      clearDrawTimers,
      triggerShake,
    ]
  );

  const handleToggleAuto = useCallback(() => {
    plinkoAudio.playClick();
    if (autoRunningRef.current) {
      stopAuto();
      return;
    }
    if (selectedTiles.size === 0) return;
    if (betAmount <= 0 || getLiveBalance() + 1e-9 < betAmount) {
      triggerShake();
      return;
    }

    autoRunningRef.current = true;
    setAutoRunning(true);
    autoBaseBetRef.current = betAmount;
    autoCurrBetRef.current = betAmount;
    autoNetRef.current = 0;
    autoDoneRef.current = 0;
    setAutoDone(0);

    const limit = Math.max(0, Math.floor(autoNumBets));
    const pStop = parseFloat(stopProfit);
    const lStop = parseFloat(stopLoss);

    const step = () => {
      if (!autoRunningRef.current) return;
      const stake = autoCurrBetRef.current;
      if (getLiveBalance() < minStep || getLiveBalance() + 1e-9 < stake) {
        stopAuto();
        return;
      }
      const ok = runKenoRound(stake, ({ won, profit }) => {
        if (!autoRunningRef.current) return;
        autoNetRef.current = roundCurrency(autoNetRef.current + profit, cfg.decimals);
        autoDoneRef.current += 1;
        setAutoDone(autoDoneRef.current);

        if (limit > 0 && autoDoneRef.current >= limit) {
          stopAuto();
          return;
        }
        if (Number.isFinite(pStop) && pStop > 0 && autoNetRef.current >= pStop) {
          stopAuto();
          return;
        }
        if (Number.isFinite(lStop) && lStop > 0 && -autoNetRef.current >= lStop) {
          stopAuto();
          return;
        }

        const latestBal = getLiveBalance();
        if (latestBal < minStep) {
          stopAuto();
          return;
        }

        const ruleMode = won ? onWinMode : onLossMode;
        const rulePct = won ? onWinPct : onLossPct;
        const rawNext =
          ruleMode === 'reset'
            ? autoBaseBetRef.current
            : autoCurrBetRef.current * (1 + Math.max(0, rulePct) / 100);
        const nextStake = Math.max(minStep, Math.min(latestBal, roundCurrency(rawNext, cfg.decimals)));
        autoCurrBetRef.current = nextStake;
        setBetAmount(nextStake);
        setBetText(nextStake.toFixed(cfg.decimals));

        autoTimerRef.current = window.setTimeout(step, instantPlay ? 160 : 520);
      });
      if (!ok) stopAuto();
    };
    step();
  }, [
    selectedTiles.size,
    betAmount,
    autoNumBets,
    stopProfit,
    stopLoss,
    onWinMode,
    onWinPct,
    onLossMode,
    onLossPct,
    instantPlay,
    cfg.decimals,
    minStep,
    getLiveBalance,
    runKenoRound,
    stopAuto,
    triggerShake,
  ]);

  // Hotkeys: Space (Bet), S (½), D (2×)
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (mode === 'manual') runKenoRound(betAmount);
      } else if (k === 's' && !isDrawing && !autoRunningRef.current) {
        e.preventDefault();
        applyBet(Math.max(0, betAmount / 2));
      } else if (k === 'd' && !isDrawing && !autoRunningRef.current) {
        e.preventDefault();
        applyBet(Math.min(balance, betAmount * 2));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkeysEnabled, mode, betAmount, balance, isDrawing, runKenoRound, applyBet]);

  const picksCount = selectedTiles.size;
  const activePaytable = useMemo(
    () => (picksCount > 0 ? getKenoPaytable(risk, picksCount) : []),
    [risk, picksCount]
  );
  const drawnSet = useMemo(() => new Set(drawnTiles), [drawnTiles]);
  const locked = isDrawing || autoRunning;

  return (
    <div className="stake-game-body">
      {/* Left 300px Control Sidebar — Exact Real Stake Keno Order */}
      <aside className="stake-sidebar keno-sidebar">
        <div className="stake-mode-toggle mobile-order-mode">
          <button
            type="button"
            className={`stake-mode-btn ${mode === 'manual' ? 'active' : ''}`}
            disabled={isDrawing}
            onClick={() => {
              plinkoAudio.playClick();
              stopAuto();
              setMode('manual');
            }}
          >
            Manual
          </button>
          <button
            type="button"
            className={`stake-mode-btn ${mode === 'auto' ? 'active' : ''}`}
            disabled={isDrawing}
            onClick={() => {
              plinkoAudio.playClick();
              setMode('auto');
            }}
          >
            Auto
          </button>
        </div>

        {/* Bet Amount */}
        <div className="stake-field mobile-order-bet">
          <div className="stake-field-label">
            <label htmlFor="keno-bet-input">Bet Amount</label>
            <span className="stake-field-hint mono-val">{formatMoney(betAmount, currency)}</span>
          </div>
          <div className={`stake-bet-row ${locked ? 'is-disabled' : ''} ${betShake ? 'input-error-shake' : ''}`}>
            <div className="stake-bet-input-wrap">
              <input
                id="keno-bet-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={betText}
                disabled={locked}
                onChange={(e) => {
                  setBetText(e.target.value);
                  const p = parseFloat(e.target.value);
                  if (Number.isFinite(p) && p >= 0) setBetAmount(roundCurrency(p, cfg.decimals));
                }}
              />
              <CurrencyBadgeSvg currency={currency} size={16} />
            </div>
            <button
              type="button"
              className="stake-mod-btn"
              disabled={locked}
              onClick={() => applyBet(Math.max(0, betAmount / 2))}
            >
              ½
            </button>
            <span className="stake-mod-sep" />
            <button
              type="button"
              className="stake-mod-btn"
              disabled={locked}
              onClick={() => applyBet(Math.min(balance, betAmount * 2))}
            >
              2×
            </button>
            {showMaxButton && (
              <>
                <span className="stake-mod-sep" />
                <button
                  type="button"
                  className="stake-mod-btn stake-mod-max"
                  disabled={locked}
                  onClick={() => applyBet(balance)}
                >
                  Max
                </button>
              </>
            )}
          </div>
        </div>

        {/* Risk Dropdown */}
        <div className="stake-field mobile-order-params">
          <div className="stake-field-label">
            <label htmlFor="keno-risk-select">Risk</label>
          </div>
          <div className="stake-select-wrap">
            <select
              id="keno-risk-select"
              className="stake-dropdown"
              value={risk}
              disabled={locked}
              onChange={(e) => setRisk(e.target.value as KenoRisk)}
            >
              {KENO_RISKS.map((r) => (
                <option key={r} value={r}>
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
            <ChevronDown size={15} className="stake-dropdown-chevron" />
          </div>
        </div>

        {/* Full-Width Stacked Auto Pick & Clear Table (Exact Real Stake Keno Layout!) */}
        <button
          type="button"
          className="mines-random-btn mobile-order-params"
          disabled={locked}
          onClick={handleAutoPick}
        >
          Auto Pick
        </button>

        <button
          type="button"
          className="mines-random-btn mobile-order-params"
          disabled={locked || picksCount === 0}
          onClick={handleClearTable}
        >
          Clear Table
        </button>

        {mode === 'auto' && (
          <>
            <div className="stake-field mobile-order-params">
              <div className="stake-field-label"><label htmlFor="keno-auto-bets">Number of Bets</label></div>
              <div className="stake-bet-input-wrap standalone-input">
                <input
                  id="keno-auto-bets"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={autoNumBets}
                  disabled={autoRunning}
                  onChange={(e) => setAutoNumBets(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                />
                <button type="button" className="stake-inf-btn" onClick={() => setAutoNumBets(0)}>
                  <InfinityIcon size={14} />
                </button>
              </div>
            </div>

            <div className="stake-field mobile-order-params">
              <div className="stake-field-label"><label>On Win</label></div>
              <div className="mines-rule-row">
                <button
                  type="button"
                  className={`mines-rule-btn ${onWinMode === 'reset' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnWinMode('reset')}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={`mines-rule-btn ${onWinMode === 'increase' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnWinMode('increase')}
                >
                  Increase by:
                </button>
                <div className="mines-pct-wrap">
                  <input
                    type="number"
                    min="0"
                    disabled={autoRunning || onWinMode !== 'increase'}
                    value={onWinPct}
                    onChange={(e) => setOnWinPct(Math.max(0, parseFloat(e.target.value) || 0))}
                  />
                  <span>%</span>
                </div>
              </div>
            </div>

            <div className="stake-field mobile-order-params">
              <div className="stake-field-label"><label>On Loss</label></div>
              <div className="mines-rule-row">
                <button
                  type="button"
                  className={`mines-rule-btn ${onLossMode === 'reset' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnLossMode('reset')}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={`mines-rule-btn ${onLossMode === 'increase' ? 'active' : ''}`}
                  disabled={autoRunning}
                  onClick={() => setOnLossMode('increase')}
                >
                  Increase by:
                </button>
                <div className="mines-pct-wrap">
                  <input
                    type="number"
                    min="0"
                    disabled={autoRunning || onLossMode !== 'increase'}
                    value={onLossPct}
                    onChange={(e) => setOnLossPct(Math.max(0, parseFloat(e.target.value) || 0))}
                  />
                  <span>%</span>
                </div>
              </div>
            </div>

            <div className="mines-dual-counters mobile-order-params">
              <div className="stake-field">
                <div className="stake-field-label"><label>Stop on Profit</label></div>
                <div className="stake-bet-input-wrap standalone-input">
                  <input
                    type="number"
                    inputMode="decimal"
                    placeholder="0.00"
                    disabled={autoRunning}
                    value={stopProfit}
                    onChange={(e) => setStopProfit(e.target.value)}
                  />
                </div>
              </div>
              <div className="stake-field">
                <div className="stake-field-label"><label>Stop on Loss</label></div>
                <div className="stake-bet-input-wrap standalone-input">
                  <input
                    type="number"
                    inputMode="decimal"
                    placeholder="0.00"
                    disabled={autoRunning}
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {/* Primary Bet CTA — Bottom on Desktop PC, Top on Mobile */}
        {mode === 'manual' ? (
          <button
            type="button"
            className="stake-bet-cta mobile-order-cta"
            disabled={picksCount === 0 || isDrawing}
            onClick={() => runKenoRound(betAmount)}
          >
            Bet
          </button>
        ) : (
          <button
            type="button"
            className={`mobile-order-cta stake-bet-cta ${autoRunning ? 'stake-bet-stop' : ''}`}
            disabled={!autoRunning && picksCount === 0}
            onClick={handleToggleAuto}
          >
            {autoRunning ? `Stop Autobet (${autoDone})` : 'Start Autobet'}
          </button>
        )}
      </aside>

      {/* Right Stage: 8x5 40-Tile Keno Grid + Dynamic Payout Ladder */}
      <div className="stake-canvas-stage keno-stage">
        <div className="keno-stage-inner">
          {maxPickWarn && (
            <div className="keno-max-banner">Maximum 10 numbers selected</div>
          )}

          <div className="keno-board-wrap">
            <div className="keno-grid" role="grid" aria-label="8 by 5 Keno Board">
              {Array.from({ length: 40 }, (_, i) => {
                const num = i + 1;
                const isSelected = selectedTiles.has(num);
                const isDrawn = drawnSet.has(num);
                const isHit = isSelected && isDrawn;
                const isMiss = !isSelected && isDrawn;

                let cls = 'keno-tile';
                if (isHit) cls += ' is-hit';
                else if (isMiss) cls += ' is-miss';
                else if (isSelected) cls += ' is-selected';

                return (
                  <button
                    key={num}
                    type="button"
                    className={cls}
                    disabled={locked}
                    onClick={() => toggleTile(num)}
                    aria-label={`Keno tile ${num}`}
                  >
                    {isHit && <MinesGemSvg className="keno-gem-bg" />}
                    <span className="keno-tile-num mono-val">{num}</span>
                  </button>
                );
              })}
            </div>

            {winPopup && (
              <div
                className="mines-win-overlay"
                onClick={() => setWinPopup(null)}
                role="status"
              >
                <div className="mines-win-mult mono-val">
                  {winPopup.multiplier.toFixed(2)}×
                </div>
                <div className="mines-win-divider" />
                <div className="mines-win-payout">
                  <span className="mono-val">{formatMoney(winPopup.payout, currency)}</span>
                  <CurrencyBadgeSvg currency={currency} size={17} />
                </div>
              </div>
            )}
          </div>

          {picksCount === 0 ? (
            <div className="keno-empty-ladder">
              Select 1 - 10 numbers to play
            </div>
          ) : (
            <div className="keno-ladder-wrap" onMouseLeave={() => setHoveredLadderIdx(null)}>
              {hoveredLadderIdx !== null && hoveredLadderIdx < activePaytable.length && (
                <div className="keno-ladder-tooltip">
                  <div>
                    <span>Payout</span>
                    <strong className="mono-val">{activePaytable[hoveredLadderIdx]}×</strong>
                  </div>
                  <div>
                    <span>Profit on Win</span>
                    <strong className="mono-val text-emerald">
                      {formatMoney(
                        Math.max(0, betAmount * (activePaytable[hoveredLadderIdx] - 1)),
                        currency
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Chance</span>
                    <strong className="mono-val">
                      {formatProbability(getKenoHitProbability(picksCount, hoveredLadderIdx))}
                    </strong>
                  </div>
                </div>
              )}

              <div
                className="keno-ladder-row"
                style={{ gridTemplateColumns: `repeat(${activePaytable.length}, minmax(0, 1fr))` }}
              >
                {activePaytable.map((mult, idx) => (
                  <button
                    key={`m-${idx}`}
                    type="button"
                    className={`keno-mult-cell mono-val ${
                      settledHits === idx ? 'is-landed' : ''
                    } ${hoveredLadderIdx === idx ? 'is-hovered' : ''}`}
                    onMouseEnter={() => setHoveredLadderIdx(idx)}
                    onClick={() => setHoveredLadderIdx(idx)}
                  >
                    {mult >= 1000 ? `${mult.toLocaleString('en-US')}×` : `${mult.toFixed(2)}×`}
                  </button>
                ))}
              </div>

              <div
                className="keno-ladder-row"
                style={{ gridTemplateColumns: `repeat(${activePaytable.length}, minmax(0, 1fr))` }}
              >
                {activePaytable.map((_, idx) => (
                  <button
                    key={`h-${idx}`}
                    type="button"
                    className={`keno-hit-cell mono-val ${
                      settledHits === idx ? 'is-landed' : ''
                    }`}
                    onMouseEnter={() => setHoveredLadderIdx(idx)}
                    onClick={() => setHoveredLadderIdx(idx)}
                  >
                    <span>{idx}×</span>
                    <span className="keno-hit-dot" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
