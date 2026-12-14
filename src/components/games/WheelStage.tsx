import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Infinity as InfinityIcon } from 'lucide-react';
import {
  CURRENCIES,
  formatMoney,
  formatProbability,
  roundCurrency,
} from '../../engine/plinkoMath';
import {
  generateStakeWheelSpin,
  getWheelLegend,
  getWheelSegments,
  WHEEL_RISKS,
  WHEEL_SEGMENT_OPTIONS,
  WheelRisk,
  WheelSegmentsCount,
} from '../../engine/originalsMath';
import { generateHookedWheelSpin } from '../../engine/casinoHookEngine';
import { plinkoAudio } from '../../engine/sound';
import { CurrencyBadgeSvg } from '../StakeIcons';
import { GameStageCommonProps } from './sharedTypes';

export const WheelStage: React.FC<GameStageCommonProps> = ({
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
  const [risk, setRisk] = useState<WheelRisk>('medium');
  const [segmentsCount, setSegmentsCount] = useState<WheelSegmentsCount>(30);
  const [betShake, setBetShake] = useState(false);

  const [spinning, setSpinning] = useState(false);
  const [lastResult, setLastResult] = useState<{ multiplier: number; color: string } | null>(null);
  const [hoveredMult, setHoveredMult] = useState<number | null>(null);

  // Full Real Stake Wheel Auto Controls
  const [autoNumBets, setAutoNumBets] = useState<number>(0);
  const [onWinMode, setOnWinMode] = useState<'reset' | 'increase'>('reset');
  const [onWinPct, setOnWinPct] = useState<number>(0);
  const [onLossMode, setOnLossMode] = useState<'reset' | 'increase'>('reset');
  const [onLossPct, setOnLossPct] = useState<number>(0);
  const [stopProfit, setStopProfit] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoDone, setAutoDone] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(0);
  const pointerTiltRef = useRef<number>(0);
  const hoveredMultRef = useRef<number | null>(null);
  hoveredMultRef.current = hoveredMult;
  const lastResultColorRef = useRef<string | null>(null);
  lastResultColorRef.current = lastResult?.color ?? null;
  const spinRafRef = useRef<number | null>(null);
  const autoRunningRef = useRef(false);
  const autoTimerRef = useRef<number | null>(null);
  const autoBaseBetRef = useRef(betAmount);
  const autoCurrBetRef = useRef(betAmount);
  const autoNetRef = useRef(0);
  const autoDoneRef = useRef(0);

  const segments = useMemo(
    () => getWheelSegments(risk, segmentsCount),
    [risk, segmentsCount]
  );
  const legend = useMemo(
    () => getWheelLegend(risk, segmentsCount),
    [risk, segmentsCount]
  );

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
      if (spinRafRef.current !== null) cancelAnimationFrame(spinRafRef.current);
    };
  }, [stopAuto]);

  const drawWheel = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const isMob = typeof window !== 'undefined' && window.innerWidth < 768;
    const size = isMob ? Math.min(286, Math.floor(window.innerWidth * 0.76)) : 376;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2 + 8;
    const outerR = size * 0.43;
    const bandThick = isMob ? 20 : 25;
    const innerR = outerR - bandThick;
    const segAngle = (Math.PI * 2) / segments.length;

    // Outer charcoal bezel ring (#213743)
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 9, 0, Math.PI * 2);
    ctx.fillStyle = '#213743';
    ctx.fill();

    // Inner dark slate core
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 1, 0, Math.PI * 2);
    ctx.fillStyle = '#0f212e';
    ctx.fill();

    const rot = rotationRef.current;
    const hl = hoveredMultRef.current;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const a0 = rot + i * segAngle - Math.PI / 2;
      const a1 = a0 + segAngle;
      const dimmed = hl !== null && seg.multiplier !== hl;

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();

      ctx.save();
      ctx.globalAlpha = dimmed ? 0.24 : 1;
      ctx.fillStyle = seg.color;
      ctx.fill();
      ctx.strokeStyle = '#0f212e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // Concentric inner dark ring (glows with landed segment accent color like Stake Wheel)
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.46, 0, Math.PI * 2);
    ctx.strokeStyle = lastResultColorRef.current ?? '#213743';
    ctx.lineWidth = lastResultColorRef.current ? 3 : 2;
    ctx.stroke();

    // Outer bezel boundary pegs
    ctx.fillStyle = '#557086';
    for (let i = 0; i < segments.length; i++) {
      const a = rot + i * segAngle - Math.PI / 2;
      const px = cx + Math.cos(a) * (outerR + 4.5);
      const py = cy + Math.sin(a) * (outerR + 4.5);
      ctx.beginPath();
      ctx.arc(px, py, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top 12 O'Clock Crimson Teardrop Pointer Pin (#ff4d6d)
    ctx.save();
    ctx.translate(cx, cy - outerR - 12);
    ctx.rotate(pointerTiltRef.current);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;

    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.bezierCurveTo(10, 12, 11, 0, 0, -4);
    ctx.bezierCurveTo(-11, 0, -10, 12, 0, 26);
    ctx.closePath();
    ctx.fillStyle = '#ff4d6d';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 5, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#0f212e';
    ctx.fill();
    ctx.restore();
  }, [segments]);

  useEffect(() => {
    drawWheel();
    const onResize = () => drawWheel();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawWheel, hoveredMult]);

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

  const spinWheel = useCallback(
    (stake: number, onComplete?: (res: { won: boolean; profit: number }) => void): boolean => {
      if (spinning) return false;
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
      const segAngle = (Math.PI * 2) / segmentsCount;
      let segmentIndex: number;
      let segment: { multiplier: number; color: string };
      let naturalOffset: number;

      if (mathMode === 'retention') {
        const hooked = generateHookedWheelSpin({
          state: retentionStateRef.current,
          currentBalance: preDebitBalance,
          betAmount: stake,
          risk,
          segments: segmentsCount,
        });
        retentionStateRef.current = hooked.nextState;
        segmentIndex = hooked.segmentIndex;
        segment = hooked.segment;
        naturalOffset = hooked.sliceJitterFrac * segAngle;
      } else {
        const fair = generateStakeWheelSpin(seeds, risk, segmentsCount);
        segmentIndex = fair.segmentIndex;
        segment = fair.segment;
        naturalOffset = (Math.random() - 0.5) * 0.52 * segAngle;
      }

      const targetCenter = -(segmentIndex + 0.5) * segAngle + naturalOffset;
      const startRot = rotationRef.current;
      const normalizedStart = ((startRot % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const normalizedTarget = ((targetCenter % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const deltaMod = (normalizedTarget - normalizedStart + Math.PI * 2) % (Math.PI * 2);
      const fullSpins = instantPlay || !animationsEnabled ? 1 : 5;
      const finalRot = startRot + fullSpins * Math.PI * 2 + deltaMod;

      const durationMs = instantPlay || !animationsEnabled ? 200 : 2400;
      const startTs = performance.now();
      let lastCrossedIdx = Math.floor(startRot / segAngle);

      setSpinning(true);

      const finishSpin = () => {
        rotationRef.current = finalRot;
        pointerTiltRef.current = 0;
        lastResultColorRef.current = segment.color;
        drawWheel();
        setSpinning(false);
        setLastResult({ multiplier: segment.multiplier, color: segment.color });

        const payout = roundCurrency(stake * segment.multiplier, cfg.decimals);
        const profit = roundCurrency(payout - stake, cfg.decimals);
        const won = segment.multiplier >= 1;
        if (payout > 0) {
          onCreditWallet(payout);
        }
        plinkoAudio.playBucketLand(segment.multiplier);

        onRecordBet({
          game: 'Wheel',
          betAmount: stake,
          multiplier: segment.multiplier,
          payout,
          profit,
          won,
        });

        onComplete?.({ won, profit });
      };

      if (spinRafRef.current !== null) cancelAnimationFrame(spinRafRef.current);

      const frame = (now: number) => {
        const t = Math.min(1, (now - startTs) / durationMs);
        const eased = 1 - Math.pow(1 - t, 5);
        const curRot = startRot + (finalRot - startRot) * eased;
        rotationRef.current = curRot;

        const crossedIdx = Math.floor(curRot / segAngle);
        if (crossedIdx !== lastCrossedIdx) {
          lastCrossedIdx = crossedIdx;
          pointerTiltRef.current = -0.22;
          plinkoAudio.playWheelTick();
        } else {
          pointerTiltRef.current *= 0.82;
        }

        drawWheel();

        if (t < 1) {
          spinRafRef.current = requestAnimationFrame(frame);
        } else {
          spinRafRef.current = null;
          finishSpin();
        }
      };

      spinRafRef.current = requestAnimationFrame(frame);
      return true;
    },
    [
      spinning,
      risk,
      segmentsCount,
      instantPlay,
      animationsEnabled,
      mathMode,
      retentionStateRef,
      cfg.decimals,
      getLiveBalance,
      onDebitWallet,
      onCreditWallet,
      consumeProvablyFairNonce,
      onRecordBet,
      drawWheel,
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
      const stake = autoCurrBetRef.current;
      if (getLiveBalance() < minStep || getLiveBalance() + 1e-9 < stake) {
        stopAuto();
        return;
      }
      const ok = spinWheel(stake, ({ won, profit }) => {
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

        autoTimerRef.current = window.setTimeout(step, instantPlay ? 150 : 420);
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
    getLiveBalance,
    spinWheel,
    stopAuto,
    triggerShake,
  ]);

  // Hotkeys: Space (Spin), S (½), D (2×)
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (mode === 'manual') spinWheel(betAmount);
      } else if (k === 's' && !spinning && !autoRunningRef.current) {
        e.preventDefault();
        applyBet(Math.max(0, betAmount / 2));
      } else if (k === 'd' && !spinning && !autoRunningRef.current) {
        e.preventDefault();
        applyBet(Math.min(balance, betAmount * 2));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkeysEnabled, mode, betAmount, balance, spinning, spinWheel, applyBet]);

  const locked = spinning || autoRunning;
  const hoveredLegend = legend.find((l) => l.multiplier === hoveredMult) ?? null;

  return (
    <div className="stake-game-body">
      {/* Left 300px Control Sidebar — Exact Real Stake Wheel Order */}
      <aside className="stake-sidebar wheel-sidebar">
        <div className="stake-mode-toggle mobile-order-mode">
          <button
            type="button"
            className={`stake-mode-btn ${mode === 'manual' ? 'active' : ''}`}
            disabled={spinning}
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
            disabled={spinning}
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
            <label htmlFor="wheel-bet-input">Bet Amount</label>
            <span className="stake-field-hint mono-val">{formatMoney(betAmount, currency)}</span>
          </div>
          <div className={`stake-bet-row ${locked ? 'is-disabled' : ''} ${betShake ? 'input-error-shake' : ''}`}>
            <div className="stake-bet-input-wrap">
              <input
                id="wheel-bet-input"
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

        {/* Risk & Segments */}
        <div className="plinko-params-group mobile-order-params">
          <div className="stake-field">
            <div className="stake-field-label"><label htmlFor="wheel-risk-select">Risk</label></div>
            <div className="stake-select-wrap">
              <select
                id="wheel-risk-select"
                className="stake-dropdown"
                value={risk}
                disabled={locked}
                onChange={(e) => {
                  setRisk(e.target.value as WheelRisk);
                  setLastResult(null);
                }}
              >
                {WHEEL_RISKS.map((r) => (
                  <option key={r} value={r}>
                    {r.charAt(0).toUpperCase() + r.slice(1)}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} className="stake-dropdown-chevron" />
            </div>
          </div>

          <div className="stake-field">
            <div className="stake-field-label"><label htmlFor="wheel-seg-select">Segments</label></div>
            <div className="stake-select-wrap">
              <select
                id="wheel-seg-select"
                className="stake-dropdown"
                value={segmentsCount}
                disabled={locked}
                onChange={(e) => {
                  setSegmentsCount(Number(e.target.value) as WheelSegmentsCount);
                  setLastResult(null);
                }}
              >
                {WHEEL_SEGMENT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} className="stake-dropdown-chevron" />
            </div>
          </div>
        </div>

        {mode === 'auto' && (
          <>
            <div className="stake-field mobile-order-params">
              <div className="stake-field-label"><label htmlFor="wheel-auto-bets">Number of Bets</label></div>
              <div className="stake-bet-input-wrap standalone-input">
                <input
                  id="wheel-auto-bets"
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
            disabled={spinning}
            onClick={() => spinWheel(betAmount)}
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

      {/* Right Stage: High-DPI Wheel Ring + Center Result + Bottom Legend Cards */}
      <div className="stake-canvas-stage wheel-stage">
        <div className="wheel-canvas-wrap">
          <canvas ref={canvasRef} className="wheel-canvas" />
          {lastResult && (
            <div
              className="wheel-center-readout mono-val"
              style={{
                color: lastResult.multiplier <= 0 ? '#b1bad3' : lastResult.color,
              }}
            >
              {lastResult.multiplier.toFixed(2)}×
            </div>
          )}
        </div>

        <div className="wheel-legend-wrap" onMouseLeave={() => setHoveredMult(null)}>
          {hoveredLegend && (
            <div className="keno-ladder-tooltip wheel-legend-tooltip">
              <div>
                <span>Profit on Win</span>
                <strong
                  className={`mono-val ${
                    hoveredLegend.multiplier >= 1 ? 'text-emerald' : 'text-rose'
                  }`}
                >
                  {hoveredLegend.multiplier >= 1 ? '+' : ''}
                  {formatMoney(betAmount * (hoveredLegend.multiplier - 1), currency)}
                </strong>
              </div>
              <div>
                <span>Chance</span>
                <strong className="mono-val">
                  {hoveredLegend.count}/{segmentsCount} ({formatProbability(hoveredLegend.chance)})
                </strong>
              </div>
            </div>
          )}

          <div
            className="wheel-legend-strip"
            style={{ gridTemplateColumns: `repeat(${legend.length}, minmax(0, 1fr))` }}
          >
            {legend.map((item) => {
              const isHit = lastResult?.multiplier === item.multiplier;
              return (
                <button
                  key={item.multiplier}
                  type="button"
                  className={`wheel-legend-card mono-val ${isHit ? 'is-landed' : ''}`}
                  style={{ borderBottomColor: item.color }}
                  onMouseEnter={() => setHoveredMult(item.multiplier)}
                  onClick={() =>
                    setHoveredMult((prev) => (prev === item.multiplier ? null : item.multiplier))
                  }
                >
                  {item.multiplier.toFixed(2)}×
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
