import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Infinity as InfinityIcon, RefreshCw } from 'lucide-react';
import {
  CURRENCIES,
  formatMoney,
  formatMoneyNumber,
  roundCurrency,
} from '../../engine/plinkoMath';
import {
  computeDiceFromChance,
  computeDiceFromMultiplier,
  computeDiceFromTarget,
  DiceMode,
  generateStakeDiceRoll,
  isDiceWin,
} from '../../engine/originalsMath';
import { generateHookedDiceRoll } from '../../engine/casinoHookEngine';
import { plinkoAudio } from '../../engine/sound';
import { CurrencyBadgeSvg } from '../StakeIcons';
import { GameStageCommonProps } from './sharedTypes';

interface DiceRollEntry {
  id: number;
  roll: number;
  won: boolean;
}

export const DiceStage: React.FC<GameStageCommonProps> = ({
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

  // Synced Stake Dice Parameters
  const [diceMode, setDiceMode] = useState<DiceMode>('over');
  const [target, setTarget] = useState<number>(50.5);
  const [multiplier, setMultiplier] = useState<number>(2.0);
  const [winChance, setWinChance] = useState<number>(49.5);
  const [multInput, setMultInput] = useState<string>('2.0000');
  const [chanceInput, setChanceInput] = useState<string>('49.5000');

  // Result state
  const [lastRoll, setLastRoll] = useState<DiceRollEntry | null>(null);
  const [history, setHistory] = useState<DiceRollEntry[]>([]);
  const [rollPopKey, setRollPopKey] = useState(0);

  // Authentic Real Stake Dice Auto Controls (NO non-Stake strategy dropdown!)
  const [autoNumBets, setAutoNumBets] = useState<number>(0);
  const [onWinMode, setOnWinMode] = useState<'reset' | 'increase'>('reset');
  const [onWinPct, setOnWinPct] = useState<number>(0);
  const [onLossMode, setOnLossMode] = useState<'reset' | 'increase'>('reset');
  const [onLossPct, setOnLossPct] = useState<number>(0);
  const [stopProfit, setStopProfit] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoDone, setAutoDone] = useState(0);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const rollIdRef = useRef(1);
  const autoRunningRef = useRef(false);
  const autoTimerRef = useRef<number | null>(null);
  const autoBaseBetRef = useRef(betAmount);
  const autoCurrBetRef = useRef(betAmount);
  const autoNetRef = useRef(0);
  const autoDoneRef = useRef(0);
  const lastDragTickValRef = useRef(50);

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

  useEffect(() => () => stopAuto(), [stopAuto]);

  const syncFromTarget = useCallback((nextTarget: number, nextMode: DiceMode) => {
    const p = computeDiceFromTarget(nextTarget, nextMode);
    setDiceMode(p.mode);
    setTarget(p.target);
    setMultiplier(p.multiplier);
    setWinChance(p.winChance);
    setMultInput(p.multiplier.toFixed(4));
    setChanceInput(p.winChance.toFixed(4));
  }, []);

  const handleToggleRollMode = useCallback(() => {
    plinkoAudio.playClick();
    const nextMode: DiceMode = diceMode === 'over' ? 'under' : 'over';
    syncFromTarget(100 - target, nextMode);
  }, [diceMode, target, syncFromTarget]);

  const updateTargetFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const stepped = Math.max(2, Math.min(98, Math.round(pct)));
      if (stepped !== lastDragTickValRef.current) {
        lastDragTickValRef.current = stepped;
        plinkoAudio.playWheelTick();
      }
      syncFromTarget(stepped, diceMode);
    },
    [diceMode, syncFromTarget]
  );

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

  const executeSingleRoll = useCallback(
    (stake: number): { ok: boolean; won: boolean; profit: number } => {
      const preDebitBalance = getLiveBalance();
      if (stake <= 0 || preDebitBalance + 1e-9 < stake) {
        triggerShake();
        return { ok: false, won: false, profit: 0 };
      }
      if (!onDebitWallet(stake)) {
        triggerShake();
        return { ok: false, won: false, profit: 0 };
      }

      const seeds = consumeProvablyFairNonce();
      let roll: number;
      if (mathMode === 'retention') {
        const hooked = generateHookedDiceRoll({
          state: retentionStateRef.current,
          currentBalance: preDebitBalance,
          betAmount: stake,
          target,
          mode: diceMode,
        });
        retentionStateRef.current = hooked.nextState;
        roll = hooked.roll;
      } else {
        roll = generateStakeDiceRoll(seeds);
      }
      const won = isDiceWin(roll, target, diceMode);
      const payout = won ? roundCurrency(stake * multiplier, cfg.decimals) : 0;
      const profit = roundCurrency(payout - stake, cfg.decimals);

      if (payout > 0) {
        onCreditWallet(payout);
        plinkoAudio.playBucketLand(multiplier);
      } else {
        plinkoAudio.playDiceRoll();
      }

      const entry: DiceRollEntry = { id: rollIdRef.current++, roll, won };
      setLastRoll(entry);
      setRollPopKey((k) => k + 1);
      setHistory((prev) => [entry, ...prev.slice(0, 7)]);

      onRecordBet({
        game: 'Dice',
        betAmount: stake,
        multiplier: won ? multiplier : 0,
        payout,
        profit,
        won,
      });

      return { ok: true, won, profit };
    },
    [
      target,
      diceMode,
      multiplier,
      mathMode,
      retentionStateRef,
      cfg.decimals,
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
      const res = executeSingleRoll(autoCurrBetRef.current);
      if (!res.ok) {
        stopAuto();
        return;
      }

      autoNetRef.current = roundCurrency(autoNetRef.current + res.profit, cfg.decimals);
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

      const ruleMode = res.won ? onWinMode : onLossMode;
      const rulePct = res.won ? onWinPct : onLossPct;
      const rawNext =
        ruleMode === 'reset'
          ? autoBaseBetRef.current
          : autoCurrBetRef.current * (1 + Math.max(0, rulePct) / 100);
      const nextStake = Math.max(minStep, Math.min(latestBal, roundCurrency(rawNext, cfg.decimals)));

      autoCurrBetRef.current = nextStake;
      setBetAmount(nextStake);
      setBetText(nextStake.toFixed(cfg.decimals));

      const delay = instantPlay ? 90 : 280;
      autoTimerRef.current = window.setTimeout(step, delay);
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
    executeSingleRoll,
    getLiveBalance,
    stopAuto,
    triggerShake,
  ]);

  // Hotkeys: Space (Roll), S (½), D (2×)
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (mode === 'manual') executeSingleRoll(betAmount);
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
  }, [hotkeysEnabled, mode, betAmount, balance, executeSingleRoll, applyBet]);

  const profitOnWin = roundCurrency(betAmount * Math.max(0, multiplier - 1), cfg.decimals);
  const leftColor = diceMode === 'over' ? '#ed4163' : '#00e701';
  const rightColor = diceMode === 'over' ? '#00e701' : '#ed4163';

  return (
    <div className="stake-game-body">
      {/* Left 300px Control Sidebar — Exact Real Stake Desktop Order (Bet at bottom on PC, top on mobile) */}
      <aside className="stake-sidebar dice-sidebar">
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
            <label htmlFor="dice-bet-input">Bet Amount</label>
            <span className="stake-field-hint mono-val">{formatMoney(betAmount, currency)}</span>
          </div>
          <div className={`stake-bet-row ${autoRunning ? 'is-disabled' : ''} ${betShake ? 'input-error-shake' : ''}`}>
            <div className="stake-bet-input-wrap">
              <input
                id="dice-bet-input"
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
              <div className="stake-field-label"><label htmlFor="dice-auto-bets">Number of Bets</label></div>
              <div className="stake-bet-input-wrap standalone-input">
                <input
                  id="dice-auto-bets"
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

        {/* Primary CTA — Bottom on Desktop PC (exact real Stake), Top on Mobile via CSS order */}
        {mode === 'manual' ? (
          <button
            type="button"
            className="stake-bet-cta mobile-order-cta"
            onClick={() => executeSingleRoll(betAmount)}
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

      {/* Right Stage: Authentic Stake Dice Slider & 3-Column Parameter Bar */}
      <div className="stake-canvas-stage dice-stage">
        <div className="originals-history-bar">
          {history.map((h) => (
            <span
              key={h.id}
              className={`orig-hist-pill mono-val ${h.won ? 'is-win' : 'is-neutral'}`}
            >
              {h.roll.toFixed(2)}
            </span>
          ))}
        </div>

        <div className="dice-slider-assembly">
          <div className="dice-result-lane">
            {lastRoll && (
              <div
                key={rollPopKey}
                className={`dice-result-cube ${lastRoll.won ? 'is-win' : 'is-loss'} ${
                  instantPlay || !animationsEnabled ? 'no-anim' : ''
                }`}
                style={{ left: `${Math.max(4, Math.min(96, lastRoll.roll))}%` }}
              >
                <span className="mono-val">{lastRoll.roll.toFixed(2)}</span>
              </div>
            )}
          </div>

          {/* 0 / 25 / 50 / 75 / 100 Scale Markers + Notch Triangles */}
          <div className="dice-scale-row mono-val">
            {[0, 25, 50, 75, 100].map((v) => (
              <span key={v} style={{ left: `${v}%` }}>
                {v}
                <i className="dice-scale-notch" aria-hidden="true" />
              </span>
            ))}
          </div>

          <div className="dice-stadium-capsule">
            <div
              ref={trackRef}
              className="dice-inner-track-wrap"
              onPointerDown={(e) => {
                if (autoRunning) return;
                draggingRef.current = true;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                updateTargetFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                updateTargetFromClientX(e.clientX);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
            >
              <div className="dice-inner-track">
                <div
                  className="dice-track-left"
                  style={{ width: `${target}%`, backgroundColor: leftColor }}
                />
                <div
                  className="dice-track-right"
                  style={{ width: `${100 - target}%`, backgroundColor: rightColor }}
                />
              </div>

              <div
                className="dice-blue-thumb"
                style={{ left: `${target}%` }}
                role="slider"
                aria-label="Dice roll target"
                aria-valuemin={2}
                aria-valuemax={98}
                aria-valuenow={target}
              >
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </div>

        <div className="dice-bottom-card">
          <div className="stake-field">
            <div className="stake-field-label"><label htmlFor="dice-mult-input">Multiplier</label></div>
            <div className="stake-bet-input-wrap standalone-input">
              <input
                id="dice-mult-input"
                type="number"
                inputMode="decimal"
                step="0.01"
                value={multInput}
                disabled={autoRunning}
                onChange={(e) => {
                  setMultInput(e.target.value);
                  const p = parseFloat(e.target.value);
                  if (Number.isFinite(p) && p >= 1.0102 && p <= 49.5) {
                    const next = computeDiceFromMultiplier(p, diceMode);
                    setTarget(next.target);
                    setMultiplier(next.multiplier);
                    setWinChance(next.winChance);
                    setChanceInput(next.winChance.toFixed(4));
                  }
                }}
                onBlur={() => setMultInput(multiplier.toFixed(4))}
              />
              <span className="param-suffix">×</span>
            </div>
          </div>

          <div className="stake-field">
            <div className="stake-field-label">
              <label>{diceMode === 'over' ? 'Roll Over' : 'Roll Under'}</label>
            </div>
            <button
              type="button"
              className="dice-mode-box"
              disabled={autoRunning}
              onClick={handleToggleRollMode}
            >
              <span className="mono-val">{target.toFixed(2)}</span>
              <RefreshCw size={14} className="text-secondary" />
            </button>
          </div>

          <div className="stake-field">
            <div className="stake-field-label"><label htmlFor="dice-chance-input">Win Chance</label></div>
            <div className="stake-bet-input-wrap standalone-input">
              <input
                id="dice-chance-input"
                type="number"
                inputMode="decimal"
                step="0.1"
                value={chanceInput}
                disabled={autoRunning}
                onChange={(e) => {
                  setChanceInput(e.target.value);
                  const p = parseFloat(e.target.value);
                  if (Number.isFinite(p) && p >= 2 && p <= 98) {
                    const next = computeDiceFromChance(p, diceMode);
                    setTarget(next.target);
                    setMultiplier(next.multiplier);
                    setWinChance(next.winChance);
                    setMultInput(next.multiplier.toFixed(4));
                  }
                }}
                onBlur={() => setChanceInput(winChance.toFixed(4))}
              />
              <span className="param-suffix">%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
