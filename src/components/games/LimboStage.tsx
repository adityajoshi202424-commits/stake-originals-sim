import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Infinity as InfinityIcon } from 'lucide-react';
import {
  CURRENCIES,
  formatMoney,
  formatMoneyNumber,
  roundCurrency,
} from '../../engine/plinkoMath';
import {
  computeLimboTargetFromChance,
  computeLimboWinChance,
  generateStakeLimboOutcome,
} from '../../engine/originalsMath';
import { generateHookedLimboOutcome } from '../../engine/casinoHookEngine';
import { plinkoAudio } from '../../engine/sound';
import { CurrencyBadgeSvg } from '../StakeIcons';
import { GameStageCommonProps } from './sharedTypes';

interface LimboHistoryEntry {
  id: number;
  result: number;
  won: boolean;
}

export const LimboStage: React.FC<GameStageCommonProps> = ({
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
  const [betShake, setBetShake] = useState(false);

  // Target Multiplier <-> Win Chance Sync
  const [targetMult, setTargetMult] = useState<number>(2.0);
  const [targetText, setTargetText] = useState<string>('2.00');
  const [chanceText, setChanceText] = useState<string>(computeLimboWinChance(2.0).toFixed(6));

  // Display state
  const [displayMult, setDisplayMult] = useState<number>(1.0);
  const [outcomeState, setOutcomeState] = useState<'idle' | 'rolling' | 'win' | 'loss'>('idle');
  const [lossShake, setLossShake] = useState(false);
  const [history, setHistory] = useState<LimboHistoryEntry[]>([]);

  // Auto controls
  const [autoNumBets, setAutoNumBets] = useState<number>(0);
  const [onWinMode, setOnWinMode] = useState<'reset' | 'increase'>('reset');
  const [onWinPct, setOnWinPct] = useState<number>(0);
  const [onLossMode, setOnLossMode] = useState<'reset' | 'increase'>('reset');
  const [onLossPct, setOnLossPct] = useState<number>(0);
  const [stopProfit, setStopProfit] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoDone, setAutoDone] = useState(0);

  const histIdRef = useRef(1);
  const animRafRef = useRef<number | null>(null);
  const pendingFinalizeRef = useRef<(() => void) | null>(null);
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
      stopAuto();
      if (animRafRef.current !== null) cancelAnimationFrame(animRafRef.current);
    };
  }, [stopAuto]);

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

  const runSingleLimbo = useCallback(
    (stake: number, onSettled?: (res: { won: boolean; profit: number }) => void): boolean => {
      // Flush any previous in-flight roll payout synchronously so rapid clicks never drop winnings
      if (pendingFinalizeRef.current) {
        if (animRafRef.current !== null) {
          cancelAnimationFrame(animRafRef.current);
          animRafRef.current = null;
        }
        const flush = pendingFinalizeRef.current;
        pendingFinalizeRef.current = null;
        flush();
      }

      const preDebitBalance = getLiveBalance();
      if (stake <= 0 || preDebitBalance + 1e-9 < stake) {
        triggerShake();
        return false;
      }
      if (!onDebitWallet(stake)) {
        triggerShake();
        return false;
      }

      const seeds = consumeProvablyFairNonce();
      let result: number;
      if (mathMode === 'retention') {
        const hooked = generateHookedLimboOutcome({
          state: retentionStateRef.current,
          currentBalance: preDebitBalance,
          betAmount: stake,
          targetMultiplier: targetMult,
        });
        retentionStateRef.current = hooked.nextState;
        result = hooked.outcome;
      } else {
        result = generateStakeLimboOutcome(seeds);
      }
      const won = result >= targetMult;
      const payout = won ? roundCurrency(stake * targetMult, cfg.decimals) : 0;
      const profit = roundCurrency(payout - stake, cfg.decimals);

      let finalized = false;
      const finalize = () => {
        if (finalized) return;
        finalized = true;
        pendingFinalizeRef.current = null;
        setDisplayMult(result);
        setOutcomeState(won ? 'win' : 'loss');
        if (won) {
          onCreditWallet(payout);
          plinkoAudio.playBucketLand(targetMult);
        } else {
          plinkoAudio.playBucketLand(0.5);
          setLossShake(false);
          window.setTimeout(() => setLossShake(true), 10);
          window.setTimeout(() => setLossShake(false), 200);
        }

        setHistory((prev) => [
          { id: histIdRef.current++, result, won },
          ...prev.slice(0, 11),
        ]);

        onRecordBet({
          game: 'Limbo',
          betAmount: stake,
          multiplier: won ? targetMult : 0,
          payout,
          profit,
          won,
        });

        onSettled?.({ won, profit });
      };

      if (instantPlay || !animationsEnabled) {
        finalize();
        return true;
      }

      pendingFinalizeRef.current = finalize;
      setOutcomeState('rolling');
      plinkoAudio.playLimboSweep();

      const start = performance.now();
      const durationMs = 240;
      const logFinal = Math.log(Math.max(1.0, result));

      const frame = (now: number) => {
        const t = Math.min(1, (now - start) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        const val = Math.exp(logFinal * eased);
        setDisplayMult(val);
        if (t < 1) {
          animRafRef.current = requestAnimationFrame(frame);
        } else {
          animRafRef.current = null;
          finalize();
        }
      };

      animRafRef.current = requestAnimationFrame(frame);
      return true;
    },
    [
      targetMult,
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
      triggerShake,
    ]
  );

  const handleToggleAuto = useCallback(() => {
    plinkoAudio.playClick();
    if (autoRunningRef.current) {
      stopAuto();
      return;
    }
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
      const ok = runSingleLimbo(autoCurrBetRef.current, ({ won, profit }) => {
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
        const nextBet =
          ruleMode === 'reset'
            ? autoBaseBetRef.current
            : autoCurrBetRef.current * (1 + Math.max(0, rulePct) / 100);
        const clamped = Math.max(minStep, Math.min(latestBal, roundCurrency(nextBet, cfg.decimals)));
        autoCurrBetRef.current = clamped;
        setBetAmount(clamped);
        setBetText(clamped.toFixed(cfg.decimals));

        autoTimerRef.current = window.setTimeout(step, instantPlay ? 80 : 180);
      });
      if (!ok) stopAuto();
    };

    step();
  }, [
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
    runSingleLimbo,
    getLiveBalance,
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
        if (mode === 'manual') runSingleLimbo(betAmount);
      } else if (k === 's' && !autoRunningRef.current) {
        e.preventDefault();
        applyBet(Math.max(0, betAmount / 2));
      } else if (k === 'd' && !autoRunningRef.current) {
        e.preventDefault();
        applyBet(Math.min(balance, betAmount * 2));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkeysEnabled, mode, betAmount, balance, runSingleLimbo, applyBet]);

  const profitOnWin = roundCurrency(betAmount * Math.max(0, targetMult - 1), cfg.decimals);

  return (
    <div className="stake-game-body">
      {/* Left 300px Control Sidebar */}
      <aside className="stake-sidebar limbo-sidebar">
        <div className="stake-mode-toggle mobile-order-mode">
          <button
            type="button"
            className={`stake-mode-btn ${mode === 'manual' ? 'active' : ''}`}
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
            <label htmlFor="limbo-bet-input">Bet Amount</label>
            <span className="stake-field-hint mono-val">{formatMoney(betAmount, currency)}</span>
          </div>
          <div className={`stake-bet-row ${autoRunning ? 'is-disabled' : ''} ${betShake ? 'input-error-shake' : ''}`}>
            <div className="stake-bet-input-wrap">
              <input
                id="limbo-bet-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={betText}
                disabled={autoRunning}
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
              disabled={autoRunning}
              onClick={() => applyBet(Math.max(0, betAmount / 2))}
            >
              ½
            </button>
            <span className="stake-mod-sep" />
            <button
              type="button"
              className="stake-mod-btn"
              disabled={autoRunning}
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
                  disabled={autoRunning}
                  onClick={() => applyBet(balance)}
                >
                  Max
                </button>
              </>
            )}
          </div>
        </div>

        {mode === 'manual' ? (
          <div className="stake-field mobile-order-params">
            <div className="stake-field-label">
              <label>Profit on Win</label>
              <span className="stake-field-hint mono-val">{formatMoney(profitOnWin, currency)}</span>
            </div>
            <div className="mines-profit-box">
              <span className="mono-val">{formatMoneyNumber(profitOnWin, currency)}</span>
              <CurrencyBadgeSvg currency={currency} size={15} />
            </div>
          </div>
        ) : (
          <>
            <div className="stake-field mobile-order-params">
              <div className="stake-field-label"><label htmlFor="limbo-auto-bets">Number of Bets</label></div>
              <div className="stake-bet-input-wrap standalone-input">
                <input
                  id="limbo-auto-bets"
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
                  onClick={() => setOnWinMode('reset')}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={`mines-rule-btn ${onWinMode === 'increase' ? 'active' : ''}`}
                  onClick={() => setOnWinMode('increase')}
                >
                  Increase by:
                </button>
                <div className="mines-pct-wrap">
                  <input
                    type="number"
                    min="0"
                    disabled={onWinMode !== 'increase'}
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
                  onClick={() => setOnLossMode('reset')}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={`mines-rule-btn ${onLossMode === 'increase' ? 'active' : ''}`}
                  onClick={() => setOnLossMode('increase')}
                >
                  Increase by:
                </button>
                <div className="mines-pct-wrap">
                  <input
                    type="number"
                    min="0"
                    disabled={onLossMode !== 'increase'}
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

        {/* Primary CTA — Bottom on Desktop PC (exact real Stake), Top on Mobile via CSS order */}
        {mode === 'manual' ? (
          <button
            type="button"
            className="stake-bet-cta mobile-order-cta"
            onClick={() => runSingleLimbo(betAmount)}
          >
            Bet
          </button>
        ) : (
          <button
            type="button"
            className={`mobile-order-cta stake-bet-cta ${autoRunning ? 'stake-bet-stop' : ''}`}
            onClick={handleToggleAuto}
          >
            {autoRunning ? `Stop Autobet (${autoDone})` : 'Start Autobet'}
          </button>
        )}
      </aside>

      {/* Right Stage: Stark Centered Multiplier + 2-Col Target/Chance Card */}
      <div className="stake-canvas-stage limbo-stage">
        <div className="originals-history-bar">
          {history.map((h) => (
            <span
              key={h.id}
              className={`orig-hist-pill mono-val ${h.won ? 'is-win' : 'is-neutral'}`}
            >
              {h.result.toFixed(2)}×
            </span>
          ))}
        </div>

        <div className="limbo-center-display">
          <div
            className={`limbo-giant-value mono-val state-${outcomeState} ${
              lossShake ? 'limbo-loss-shake' : ''
            }`}
          >
            {displayMult.toFixed(2)}×
          </div>
        </div>

        <div className="limbo-bottom-card">
          <div className="stake-field">
            <div className="stake-field-label">
              <label htmlFor="limbo-target-input">Target Multiplier</label>
            </div>
            <div className="stake-bet-input-wrap standalone-input">
              <input
                id="limbo-target-input"
                type="number"
                inputMode="decimal"
                min="1.01"
                max="1000000"
                step="0.01"
                value={targetText}
                disabled={autoRunning}
                onChange={(e) => {
                  setTargetText(e.target.value);
                  const p = parseFloat(e.target.value);
                  if (Number.isFinite(p) && p >= 1.01 && p <= 1000000) {
                    setTargetMult(p);
                    setChanceText(computeLimboWinChance(p).toFixed(6));
                  }
                }}
                onBlur={() => setTargetText(targetMult.toFixed(2))}
              />
              <span className="param-suffix">×</span>
            </div>
          </div>

          <div className="stake-field">
            <div className="stake-field-label">
              <label htmlFor="limbo-chance-input">Win Chance</label>
            </div>
            <div className="stake-bet-input-wrap standalone-input">
              <input
                id="limbo-chance-input"
                type="number"
                inputMode="decimal"
                step="0.1"
                value={chanceText}
                disabled={autoRunning}
                onChange={(e) => {
                  setChanceText(e.target.value);
                  const p = parseFloat(e.target.value);
                  if (Number.isFinite(p) && p > 0 && p <= 98.02) {
                    const nextT = computeLimboTargetFromChance(p);
                    setTargetMult(nextT);
                    setTargetText(nextT.toFixed(2));
                  }
                }}
                onBlur={() => setChanceText(computeLimboWinChance(targetMult).toFixed(6))}
              />
              <span className="param-suffix">%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
