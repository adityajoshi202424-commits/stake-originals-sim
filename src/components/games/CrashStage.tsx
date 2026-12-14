import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Infinity as InfinityIcon,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  CURRENCIES,
  formatMoney,
  formatMoneyNumber,
  roundCurrency,
} from '../../engine/plinkoMath';
import {
  crashDurationForMultiplier,
  crashMultiplierAtTime,
  generateStakeCrashPoint,
} from '../../engine/originalsMath';
import { generateHookedCrashPoint } from '../../engine/casinoHookEngine';
import { pickUniqueUsernames } from '../../engine/usernames';
import { plinkoAudio } from '../../engine/sound';
import { CurrencyBadgeSvg, IncognitoHatSvg } from '../StakeIcons';
import { GameStageCommonProps } from './sharedTypes';

type CrashPhase = 'waiting' | 'running' | 'crashed';

interface SimCrashPlayer {
  id: string;
  user: string;
  isHidden: boolean;
  betAmount: number;
  targetCashout: number;
  cashedOutAt: number | null;
  payout: number;
}

interface FloatingCashoutPill {
  id: string;
  user: string;
  isHidden: boolean;
  multiplier: number;
  payout: number;
  isMe: boolean;
  createdAt: number;
}

const WAIT_SECONDS = 5.0;
const CRASH_PAUSE_SECONDS = 2.8;
const PILL_TTL_MS = 2300;

function formatYTick(val: number): string {
  if (val >= 100) return `${Math.round(val)}×`;
  if (val >= 10) return `${val.toFixed(1)}×`;
  return `${val.toFixed(1)}×`;
}

export const CrashStage: React.FC<GameStageCommonProps> = ({
  balance,
  currency,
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

  // Controls state
  const [mode, setMode] = useState<'manual' | 'auto'>('manual');
  const [autoSubTab, setAutoSubTab] = useState<'controls' | 'leaderboard'>('controls');
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(true);
  const [rosterOpen, setRosterOpen] = useState<boolean>(true);
  const [trendOpen, setTrendOpen] = useState<boolean>(false);

  const [betAmount, setBetAmount] = useState<number>(cfg.quickBets[1] ?? 10);
  const [betText, setBetText] = useState<string>((cfg.quickBets[1] ?? 10).toFixed(cfg.decimals));
  // null means manual-only cashout (user cleared the box)
  const [cashoutAt, setCashoutAt] = useState<number | null>(2.0);
  const [cashoutText, setCashoutText] = useState<string>('2.00');
  const [betShake, setBetShake] = useState(false);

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

  // Round state
  const [phase, setPhase] = useState<CrashPhase>('waiting');
  const [currentMult, setCurrentMult] = useState<number>(1.0);
  const [waitLeft, setWaitLeft] = useState<number>(WAIT_SECONDS);
  // Stored newest-last for Stake's left->right pill strip (newest pops in next to trend button)
  const [history, setHistory] = useState<number[]>([
    2.05, 1.48, 6.12, 2.84, 1.17, 3.43, 1.1,
  ]);
  const [simPlayers, setSimPlayers] = useState<SimCrashPlayer[]>([]);
  const [floatingPills, setFloatingPills] = useState<FloatingCashoutPill[]>([]);

  // Player participation in active / next round
  const [inRoundBet, setInRoundBet] = useState<number>(0);
  const [playerCashedAt, setPlayerCashedAt] = useState<number | null>(null);
  const [queuedNextBet, setQueuedNextBet] = useState<number>(0);

  // Live prop ref — keeps the Crash loop 100% isolated from React re-renders!
  const livePropsRef = useRef({
    currency,
    decimals: cfg.decimals,
    minStep,
    animationsEnabled,
    mathMode,
    retentionStateRef,
    onDebitWallet,
    onCreditWallet,
    onRecordBet,
    getLiveBalance,
    consumeProvablyFairNonce,
  });
  livePropsRef.current = {
    currency,
    decimals: cfg.decimals,
    minStep,
    animationsEnabled,
    mathMode,
    retentionStateRef,
    onDebitWallet,
    onCreditWallet,
    onRecordBet,
    getLiveBalance,
    consumeProvablyFairNonce,
  };

  // Refs for 60fps loop
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<CrashPhase>('waiting');
  const crashPointRef = useRef<number>(2.0);
  const crashDurationRef = useRef<number>(crashDurationForMultiplier(2.0));
  const phaseStartMsRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  const multRef = useRef<number>(1.0);
  const inRoundBetRef = useRef<number>(0);
  const playerCashedRef = useRef<number | null>(null);
  const playerCashedTimeRef = useRef<number | null>(null);
  const queuedNextBetRef = useRef<number>(0);
  const cashoutAtRef = useRef<number | null>(cashoutAt);
  cashoutAtRef.current = cashoutAt;
  const simPlayersRef = useRef<SimCrashPlayer[]>([]);
  const simTriggeredSetRef = useRef<Set<string>>(new Set());
  const floatingPillsRef = useRef<FloatingCashoutPill[]>([]);

  // Auto refs
  const autoRunningRef = useRef(false);
  const autoBaseBetRef = useRef(betAmount);
  const autoCurrBetRef = useRef(betAmount);
  const autoNetRef = useRef(0);
  const autoDoneRef = useRef(0);
  const autoRulesRef = useRef({
    limit: 0,
    onWinMode,
    onWinPct,
    onLossMode,
    onLossPct,
    stopProfit,
    stopLoss,
  });
  autoRulesRef.current = {
    limit: autoNumBets,
    onWinMode,
    onWinPct,
    onLossMode,
    onLossPct,
    stopProfit,
    stopLoss,
  };

  useEffect(() => {
    const nextDef = cfg.quickBets[1] ?? 10;
    setBetAmount(nextDef);
    setBetText(nextDef.toFixed(cfg.decimals));
  }, [currency, cfg.decimals]);

  const triggerShake = useCallback(() => {
    setBetShake(false);
    window.setTimeout(() => setBetShake(true), 10);
    window.setTimeout(() => setBetShake(false), 320);
    onInsufficientBalance();
  }, [onInsufficientBalance]);

  const performPlayerCashout = useCallback((atMult: number, atElapsedSec?: number) => {
    if (phaseRef.current !== 'running') return;
    if (inRoundBetRef.current <= 0 || playerCashedRef.current !== null) return;

    const p = livePropsRef.current;
    const stake = inRoundBetRef.current;
    const cleanMult = Math.max(1.0, Math.floor(atMult * 100) / 100);
    const payout = roundCurrency(stake * cleanMult, p.decimals);
    const profit = roundCurrency(payout - stake, p.decimals);

    playerCashedRef.current = cleanMult;
    playerCashedTimeRef.current =
      atElapsedSec !== undefined ? atElapsedSec : crashDurationForMultiplier(cleanMult);
    setPlayerCashedAt(cleanMult);
    p.onCreditWallet(payout);
    plinkoAudio.playCashout();

    const myPill: FloatingCashoutPill = {
      id: `pill-me-${Date.now()}`,
      user: 'You',
      isHidden: false,
      multiplier: cleanMult,
      payout,
      isMe: true,
      createdAt: Date.now(),
    };
    floatingPillsRef.current = [myPill, ...floatingPillsRef.current].slice(0, 5);
    setFloatingPills(floatingPillsRef.current);

    p.onRecordBet({
      game: 'Crash',
      betAmount: stake,
      multiplier: cleanMult,
      payout,
      profit,
      won: true,
    });

    // Handle Auto-bet win step
    if (autoRunningRef.current) {
      autoNetRef.current = roundCurrency(autoNetRef.current + profit, p.decimals);
      autoDoneRef.current += 1;
      setAutoDone(autoDoneRef.current);
      const r = autoRulesRef.current;
      const pStop = parseFloat(r.stopProfit);
      if (
        (r.limit > 0 && autoDoneRef.current >= r.limit) ||
        (Number.isFinite(pStop) && pStop > 0 && autoNetRef.current >= pStop)
      ) {
        autoRunningRef.current = false;
        setAutoRunning(false);
      } else {
        const nextStake =
          r.onWinMode === 'reset'
            ? autoBaseBetRef.current
            : autoCurrBetRef.current * (1 + Math.max(0, r.onWinPct) / 100);
        const cleanNext = Math.max(
          p.minStep,
          Math.min(p.getLiveBalance(), roundCurrency(nextStake, p.decimals))
        );
        autoCurrBetRef.current = cleanNext;
        setBetAmount(cleanNext);
        setBetText(cleanNext.toFixed(p.decimals));
      }
    }
  }, []);

  // Main Continuous Crash Round Loop + 60fps Canvas Renderer
  // EMPTY dependency array guarantees the round timer & rising graph NEVER reset on parent re-renders!
  useEffect(() => {
    const buildRoster = (): SimCrashPlayer[] => {
      const p = livePropsRef.current;
      const count = 24 + Math.floor(Math.random() * 14);
      const names = pickUniqueUsernames(count);
      const scale =
        p.currency === 'BTC' ? 0.00025 : p.currency === 'ETH' ? 0.0045 : p.currency === 'INR' ? 85 : 1;
      const basePool = [2, 5, 10, 20, 45, 85, 160, 340, 720, 1450];
      const roster = names.map((rawName, idx) => {
        const isHidden = Math.random() < 0.58;
        const rawBet = basePool[Math.floor(Math.random() * basePool.length)] * scale;
        const target =
          Math.random() < 0.2
            ? 1.1 + Math.random() * 0.4
            : Math.random() < 0.68
              ? 1.5 + Math.random() * 2.4
              : 3.9 + Math.random() * 16.0;
        return {
          id: `sp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          user: isHidden ? 'Hidden' : rawName,
          isHidden,
          betAmount: roundCurrency(rawBet, p.decimals),
          targetCashout: Math.round(target * 100) / 100,
          cashedOutAt: null,
          payout: 0,
        };
      });
      // Sort descending by wager just like real Stake Crash leaderboard
      roster.sort((a, b) => b.betAmount - a.betAmount);
      return roster;
    };

    const startWaitingPhase = () => {
      const p = livePropsRef.current;
      phaseRef.current = 'waiting';
      setPhase('waiting');
      multRef.current = 1.0;
      setCurrentMult(1.0);
      setWaitLeft(WAIT_SECONDS);
      setPlayerCashedAt(null);
      playerCashedRef.current = null;
      playerCashedTimeRef.current = null;
      inRoundBetRef.current = 0;
      setInRoundBet(0);
      floatingPillsRef.current = [];
      setFloatingPills([]);
      simTriggeredSetRef.current.clear();

      const roster = buildRoster();
      simPlayersRef.current = roster;
      setSimPlayers(roster);

      // Promote queued Next-Round bet OR auto-bet into this round
      if (queuedNextBetRef.current > 0) {
        inRoundBetRef.current = queuedNextBetRef.current;
        setInRoundBet(queuedNextBetRef.current);
        queuedNextBetRef.current = 0;
        setQueuedNextBet(0);
      } else if (autoRunningRef.current) {
        const stake = autoCurrBetRef.current;
        if (stake > 0 && p.getLiveBalance() + 1e-9 >= stake && p.onDebitWallet(stake)) {
          inRoundBetRef.current = stake;
          setInRoundBet(stake);
        } else {
          autoRunningRef.current = false;
          setAutoRunning(false);
        }
      }

      phaseStartMsRef.current = performance.now();
    };

    const startRunningPhase = () => {
      const p = livePropsRef.current;
      const seeds = p.consumeProvablyFairNonce();
      let cp: number;
      if (p.mathMode === 'retention') {
        const activeStake = inRoundBetRef.current;
        const preDebitBalance = p.getLiveBalance() + activeStake;
        const hooked = generateHookedCrashPoint({
          state: p.retentionStateRef.current,
          currentBalance: preDebitBalance,
          betAmount: activeStake,
          cashoutTarget: cashoutAtRef.current,
          isSpectating: activeStake <= 0,
        });
        p.retentionStateRef.current = hooked.nextState;
        cp = hooked.crashPoint;
      } else {
        cp = generateStakeCrashPoint(seeds);
      }
      crashPointRef.current = cp;
      crashDurationRef.current = crashDurationForMultiplier(cp);
      phaseRef.current = 'running';
      setPhase('running');
      phaseStartMsRef.current = performance.now();
      multRef.current = 1.0;
      setCurrentMult(1.0);
    };

    const triggerCrashBust = () => {
      const p = livePropsRef.current;
      const cp = crashPointRef.current;
      phaseRef.current = 'crashed';
      setPhase('crashed');
      multRef.current = cp;
      setCurrentMult(cp);
      phaseStartMsRef.current = performance.now();
      setHistory((prev) => [...prev.slice(-19), cp]);

      // Play bust audio only if the player actually had a live uncashed bet in this round
      if (inRoundBetRef.current > 0 && playerCashedRef.current === null) {
        plinkoAudio.playMineExplode();
        const lostStake = inRoundBetRef.current;
        p.onRecordBet({
          game: 'Crash',
          betAmount: lostStake,
          multiplier: 0,
          payout: 0,
          profit: roundCurrency(-lostStake, p.decimals),
          won: false,
        });

        if (autoRunningRef.current) {
          autoNetRef.current = roundCurrency(autoNetRef.current - lostStake, p.decimals);
          autoDoneRef.current += 1;
          setAutoDone(autoDoneRef.current);
          const r = autoRulesRef.current;
          const lStop = parseFloat(r.stopLoss);
          if (
            (r.limit > 0 && autoDoneRef.current >= r.limit) ||
            (Number.isFinite(lStop) && lStop > 0 && -autoNetRef.current >= lStop) ||
            p.getLiveBalance() < p.minStep
          ) {
            autoRunningRef.current = false;
            setAutoRunning(false);
          } else {
            const nextStake =
              r.onLossMode === 'reset'
                ? autoBaseBetRef.current
                : autoCurrBetRef.current * (1 + Math.max(0, r.onLossPct) / 100);
            const cleanNext = Math.max(
              p.minStep,
              Math.min(p.getLiveBalance(), roundCurrency(nextStake, p.decimals))
            );
            autoCurrBetRef.current = cleanNext;
            setBetAmount(cleanNext);
            setBetText(cleanNext.toFixed(p.decimals));
          }
        }
      }
    };

    startWaitingPhase();

    let rafId = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      const p = livePropsRef.current;
      const elapsedSec = Math.max(0, (now - phaseStartMsRef.current) / 1000);

      // Expire old floating cashout pills cleanly
      if (floatingPillsRef.current.length > 0) {
        const cutoff = Date.now() - PILL_TTL_MS;
        const alive = floatingPillsRef.current.filter((fp) => fp.createdAt >= cutoff);
        if (alive.length !== floatingPillsRef.current.length) {
          floatingPillsRef.current = alive;
          setFloatingPills(alive);
        }
      }

      if (phaseRef.current === 'waiting') {
        const rem = Math.max(0, WAIT_SECONDS - elapsedSec);
        if (now - lastUiSync > 50) {
          setWaitLeft(rem);
          lastUiSync = now;
        }
        if (rem <= 0) {
          startRunningPhase();
        }
      } else if (phaseRef.current === 'running') {
        const cp = crashPointRef.current;
        if (elapsedSec >= crashDurationRef.current || cp <= 1.0) {
          // Ensure exact auto-cashout hits when cp >= targetCashout even if frame jumped over boundary
          const targetCashout = cashoutAtRef.current;
          if (
            cp > 1.0 &&
            inRoundBetRef.current > 0 &&
            playerCashedRef.current === null &&
            targetCashout !== null &&
            targetCashout >= 1.01 &&
            cp >= targetCashout
          ) {
            performPlayerCashout(targetCashout, crashDurationForMultiplier(targetCashout));
          }
          triggerCrashBust();
        } else {
          const liveM = Math.min(cp, crashMultiplierAtTime(elapsedSec));
          multRef.current = liveM;

          // Auto Cashout check (only when Cashout At is set >= 1.01)
          const targetCashout = cashoutAtRef.current;
          if (
            inRoundBetRef.current > 0 &&
            playerCashedRef.current === null &&
            targetCashout !== null &&
            targetCashout >= 1.01 &&
            liveM >= targetCashout
          ) {
            performPlayerCashout(targetCashout, crashDurationForMultiplier(targetCashout));
          }

          // Trigger simulated live players cashing out
          let rosterChanged = false;
          const newlyCashed: FloatingCashoutPill[] = [];
          for (const sp of simPlayersRef.current) {
            if (
              sp.cashedOutAt === null &&
              liveM >= sp.targetCashout &&
              !simTriggeredSetRef.current.has(sp.id)
            ) {
              simTriggeredSetRef.current.add(sp.id);
              sp.cashedOutAt = sp.targetCashout;
              sp.payout = roundCurrency(sp.betAmount * sp.targetCashout, p.decimals);
              rosterChanged = true;
              newlyCashed.push({
                id: `pill-${sp.id}`,
                user: sp.user,
                isHidden: sp.isHidden,
                multiplier: sp.targetCashout,
                payout: sp.payout,
                isMe: false,
                createdAt: Date.now(),
              });
            }
          }
          if (rosterChanged) {
            setSimPlayers([...simPlayersRef.current]);
            floatingPillsRef.current = [...newlyCashed, ...floatingPillsRef.current].slice(0, 4);
            setFloatingPills(floatingPillsRef.current);
          }

          if (now - lastUiSync > 32) {
            setCurrentMult(liveM);
            lastUiSync = now;
          }
        }
      } else if (phaseRef.current === 'crashed') {
        if (elapsedSec >= CRASH_PAUSE_SECONDS) {
          startWaitingPhase();
        }
      }

      // Draw 60fps Stake Originals Crash Canvas (1:1 match to Stake Crash)
      const canvas = canvasRef.current;
      const host = containerRef.current;
      if (canvas && host) {
        const rect = host.getBoundingClientRect();
        const isMob = typeof window !== 'undefined' && window.innerWidth < 768;
        const cssW = Math.max(280, Math.floor(rect.width));
        const cssH = isMob ? 276 : Math.max(510, Math.floor(rect.height));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
          canvas.style.width = `${cssW}px`;
          canvas.style.height = `${cssH}px`;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Pure Stake deep slate canvas (#0f212e) — zero cluttered gridlines!
          ctx.fillStyle = '#0f212e';
          ctx.fillRect(0, 0, cssW, cssH);

          const axisX = isMob ? 26 : 38;
          const padL = isMob ? 50 : 72;
          const padR = isMob ? 16 : 30;
          const padT = isMob ? 56 : 70;
          const padB = isMob ? 42 : 50;
          const plotW = Math.max(120, cssW - padL - padR);
          const plotH = Math.max(120, cssH - padT - padB);
          const plotBottom = padT + plotH;

          const activeTime =
            phaseRef.current === 'waiting'
              ? 0
              : phaseRef.current === 'crashed'
                ? crashDurationRef.current
                : elapsedSec;
          const displayMult = phaseRef.current === 'waiting' ? 1.0 : multRef.current;
          const maxTime = Math.max(10, activeTime * 1.15);
          const maxMult = Math.max(1.8, displayMult * 1.18);

          // Left Vertical Y-Axis spine + tick nubs + 6 dark Stake pill badges
          ctx.strokeStyle = '#213743';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(axisX, padT);
          ctx.lineTo(axisX, plotBottom);
          ctx.stroke();

          // Small subtle horizontal ticks along Y-axis spine (between pills)
          const subTicks = 25;
          ctx.strokeStyle = 'rgba(47, 69, 83, 0.7)';
          ctx.lineWidth = 1.25;
          for (let i = 0; i <= subTicks; i++) {
            const ty = padT + (plotH * i) / subTicks;
            ctx.beginPath();
            ctx.moveTo(axisX - 3, ty);
            ctx.lineTo(axisX + 3, ty);
            ctx.stroke();
          }

          ctx.font = `700 ${isMob ? 10 : 11}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          const ySteps = 5;
          const pillW = isMob ? 36 : 46;
          const pillH = isMob ? 18 : 20;
          for (let i = 0; i <= ySteps; i++) {
            const frac = i / ySteps;
            const val = 1 + (maxMult - 1) * frac;
            const y = plotBottom - frac * plotH;
            const label = formatYTick(val);

            ctx.fillStyle = '#1a2c38';
            ctx.strokeStyle = '#263e4d';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(axisX - pillW / 2, y - pillH / 2, pillW, pillH, 4);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#b1bad3';
            ctx.fillText(label, axisX, y + 0.5);
          }

          // Clean X-Axis horizontal baseline & seconds ticks (2s, 4s, 6s, 8s, Total Xs)
          ctx.strokeStyle = 'rgba(33, 55, 67, 0.75)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(padL, plotBottom);
          ctx.lineTo(padL + plotW, plotBottom);
          ctx.stroke();

          const xSteps = 5;
          ctx.font = `700 ${isMob ? 10 : 11}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.fillStyle = '#7f95a8';
          for (let i = 1; i <= xSteps; i++) {
            const sec = Math.max(1, Math.round((maxTime * i) / xSteps));
            const x = padL + (plotW * i) / xSteps;
            if (i === xSteps) {
              ctx.textAlign = 'right';
              ctx.fillStyle = '#b1bad3';
              ctx.fillText(`Total ${Math.round(activeTime)}s`, padL + plotW, plotBottom + 16);
            } else {
              ctx.textAlign = 'center';
              ctx.fillStyle = '#7f95a8';
              ctx.fillText(`${sec}s`, x, plotBottom + 16);
            }
          }

          // Plot Stake Sweeping Concave-Up Exponential Curve when running or crashed
          if (phaseRef.current !== 'waiting' && activeTime > 0.005) {
            const samples = p.animationsEnabled ? 76 : 24;
            const tipX = padL + (activeTime / maxTime) * plotW;
            const liveHeightFrac = Math.max(0, Math.min(1, (displayMult - 1) / (maxMult - 1)));
            const tipY = plotBottom - liveHeightFrac * plotH;

            // Smooth concave-up Stake rocket sweep: starts gently near baseline and bends
            // unmistakably upward into exact (tipX, tipY) aligned with Y-axis & X-axis!
            const curvePower = Math.min(2.6, 1.85 + Math.log10(Math.max(1, displayMult)) * 0.45);
            const pts: { x: number; y: number }[] = [];
            for (let i = 0; i <= samples; i++) {
              const u = i / samples;
              const px = padL + u * (tipX - padL);
              const py = plotBottom - Math.pow(u, curvePower) * (plotBottom - tipY);
              pts.push({
                x: px,
                y: Math.max(padT, Math.min(plotBottom, py)),
              });
            }

            const isCrashed = phaseRef.current === 'crashed';
            const tip = pts[pts.length - 1];

            // Subtle brief crimson bust vignette flash on crash
            if (isCrashed && elapsedSec < 0.35) {
              const flashAlpha = (1 - elapsedSec / 0.35) * 0.16;
              ctx.fillStyle = `rgba(237, 65, 99, ${flashAlpha.toFixed(3)})`;
              ctx.fillRect(0, 0, cssW, cssH);
            }

            // Solid Stake golden-orange area fill underneath curve (#ff9d00 -> #3a4c59 on crash)
            ctx.beginPath();
            ctx.moveTo(pts[0].x, plotBottom);
            for (let i = 0; i < pts.length; i++) {
              ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.lineTo(tip.x, plotBottom);
            ctx.closePath();

            if (isCrashed) {
              ctx.fillStyle = '#3a4c59';
            } else {
              const fillGrad = ctx.createLinearGradient(0, tip.y, 0, plotBottom);
              fillGrad.addColorStop(0, '#ffa724');
              fillGrad.addColorStop(1, '#f58c00');
              ctx.fillStyle = fillGrad;
            }
            ctx.fill();

            // Crisp thick Stake curve stroke (#ffffff when flying, #557086 when crashed)
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
              ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.strokeStyle = isCrashed ? '#557086' : '#ffffff';
            ctx.lineWidth = isMob ? 4.5 : 5.5;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();

            // Subtle emerald cashout point marker if player cashed out in this round
            if (
              playerCashedRef.current !== null &&
              playerCashedTimeRef.current !== null &&
              playerCashedTimeRef.current <= activeTime &&
              activeTime > 0
            ) {
              const cu = Math.max(0, Math.min(1, playerCashedTimeRef.current / activeTime));
              const cx = padL + cu * (tipX - padL);
              const cy = Math.max(
                padT,
                Math.min(plotBottom, plotBottom - Math.pow(cu, curvePower) * (plotBottom - tipY))
              );
              ctx.save();
              ctx.fillStyle = '#00e701';
              ctx.strokeStyle = '#0f212e';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(cx, cy, isMob ? 5 : 6, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }

            // Clean leading tip circle (pure glowing white while flying, muted slate on bust)
            ctx.save();
            ctx.shadowColor = isCrashed ? 'transparent' : 'rgba(255, 255, 255, 0.9)';
            ctx.shadowBlur = isCrashed ? 0 : 14;
            ctx.fillStyle = isCrashed ? '#557086' : '#ffffff';
            ctx.beginPath();
            ctx.arc(tip.x, tip.y, isMob ? 5.5 : 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      const p = livePropsRef.current;
      // Refund any unlaunched queued bet cleanly ONLY when user actually leaves Crash
      if (queuedNextBetRef.current > 0) {
        p.onCreditWallet(queuedNextBetRef.current);
        queuedNextBetRef.current = 0;
      }
      if (phaseRef.current === 'waiting' && inRoundBetRef.current > 0) {
        p.onCreditWallet(inRoundBetRef.current);
        inRoundBetRef.current = 0;
      }
    };
  }, [performPlayerCashout]);

  const applyBet = useCallback(
    (val: number) => {
      if (!Number.isFinite(val)) return;
      const clean = Math.max(0, roundCurrency(val, cfg.decimals));
      setBetAmount(clean);
      setBetText(clean.toFixed(cfg.decimals));
    },
    [cfg.decimals]
  );

  // Manual primary CTA click
  const handleManualAction = useCallback(() => {
    plinkoAudio.playClick();
    if (phaseRef.current === 'waiting') {
      if (inRoundBetRef.current > 0) {
        const refund = inRoundBetRef.current;
        inRoundBetRef.current = 0;
        setInRoundBet(0);
        onCreditWallet(refund);
        return;
      }
      if (betAmount <= 0 || getLiveBalance() + 1e-9 < betAmount) {
        triggerShake();
        return;
      }
      if (onDebitWallet(betAmount)) {
        inRoundBetRef.current = betAmount;
        setInRoundBet(betAmount);
      }
    } else if (phaseRef.current === 'running') {
      if (inRoundBetRef.current > 0 && playerCashedRef.current === null) {
        performPlayerCashout(multRef.current);
        return;
      }
      if (queuedNextBetRef.current > 0) {
        const refund = queuedNextBetRef.current;
        queuedNextBetRef.current = 0;
        setQueuedNextBet(0);
        onCreditWallet(refund);
        return;
      }
      if (betAmount <= 0 || getLiveBalance() + 1e-9 < betAmount) {
        triggerShake();
        return;
      }
      if (onDebitWallet(betAmount)) {
        queuedNextBetRef.current = betAmount;
        setQueuedNextBet(betAmount);
      }
    } else {
      if (queuedNextBetRef.current > 0) {
        const refund = queuedNextBetRef.current;
        queuedNextBetRef.current = 0;
        setQueuedNextBet(0);
        onCreditWallet(refund);
        return;
      }
      if (betAmount <= 0 || getLiveBalance() + 1e-9 < betAmount) {
        triggerShake();
        return;
      }
      if (onDebitWallet(betAmount)) {
        queuedNextBetRef.current = betAmount;
        setQueuedNextBet(betAmount);
      }
    }
  }, [betAmount, getLiveBalance, onCreditWallet, onDebitWallet, performPlayerCashout, triggerShake]);

  const handleToggleAuto = useCallback(() => {
    plinkoAudio.playClick();
    if (autoRunningRef.current) {
      autoRunningRef.current = false;
      setAutoRunning(false);
      return;
    }
    if (betAmount <= 0 || getLiveBalance() + 1e-9 < betAmount) {
      triggerShake();
      return;
    }
    // Ensure Auto mode has a valid Cashout At target >= 1.01
    if (cashoutAtRef.current === null || cashoutAtRef.current < 1.01) {
      setCashoutAt(2.0);
      setCashoutText('2.00');
      cashoutAtRef.current = 2.0;
    }
    autoBaseBetRef.current = betAmount;
    autoCurrBetRef.current = betAmount;
    autoNetRef.current = 0;
    autoDoneRef.current = 0;
    setAutoDone(0);
    autoRunningRef.current = true;
    setAutoRunning(true);

    if (phaseRef.current === 'waiting' && inRoundBetRef.current === 0) {
      if (onDebitWallet(betAmount)) {
        inRoundBetRef.current = betAmount;
        setInRoundBet(betAmount);
      }
    }
  }, [betAmount, getLiveBalance, onDebitWallet, triggerShake]);

  // Hotkeys: Space (Bet/Queue/Cashout), Q (Cashout), S (½), D (2×)
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (mode === 'manual') handleManualAction();
      } else if (k === 'q' && phaseRef.current === 'running') {
        e.preventDefault();
        performPlayerCashout(multRef.current);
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
  }, [hotkeysEnabled, mode, betAmount, balance, handleManualAction, performPlayerCashout, applyBet]);

  const effectiveCashout = cashoutAt ?? 2.0;
  const profitOnWin =
    cashoutAt !== null
      ? roundCurrency(betAmount * Math.max(0, cashoutAt - 1), cfg.decimals)
      : 0;
  const cashedPlayersCount =
    simPlayers.filter((p) => p.cashedOutAt !== null).length + (playerCashedAt ? 1 : 0);
  const totalPlayersCount = simPlayers.length + (inRoundBet > 0 ? 1 : 0);
  const totalPoolWager = simPlayers.reduce((s, p) => s + p.betAmount, 0) + inRoundBet;

  let manualBtnLabel = 'Bet';
  let manualBtnStop = false;
  if (phase === 'waiting') {
    if (inRoundBet > 0) {
      manualBtnLabel = 'Cancel';
      manualBtnStop = true;
    } else {
      manualBtnLabel = 'Bet';
    }
  } else if (phase === 'running') {
    if (inRoundBet > 0 && playerCashedAt === null) {
      manualBtnLabel = `Cashout ${formatMoney(inRoundBet * currentMult, currency)}`;
    } else if (queuedNextBet > 0) {
      manualBtnLabel = 'Cancel (Next Round)';
      manualBtnStop = true;
    } else {
      manualBtnLabel = 'Bet (Next Round)';
    }
  } else {
    if (queuedNextBet > 0) {
      manualBtnLabel = 'Cancel (Next Round)';
      manualBtnStop = true;
    } else {
      manualBtnLabel = 'Bet (Next Round)';
    }
  }

  const visibleHistory = history.slice(-7);
  const avgHistoryMult =
    history.length > 0 ? history.reduce((sum, x) => sum + x, 0) / history.length : 1.0;

  return (
    <div className="stake-game-body">
      {/* Left 300px Control Sidebar */}
      <aside className="stake-sidebar crash-sidebar">
        <div className="stake-mode-toggle mobile-order-mode">
          <button
            type="button"
            className={`stake-mode-btn ${mode === 'manual' ? 'active' : ''}`}
            onClick={() => {
              plinkoAudio.playClick();
              autoRunningRef.current = false;
              setAutoRunning(false);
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

        {/* Auto Sub-tabs: Controls | Leaderboard */}
        {mode === 'auto' && (
          <div className="stake-sub-tabs mobile-order-mode">
            <button
              type="button"
              className={`stake-sub-tab ${autoSubTab === 'controls' ? 'active' : ''}`}
              onClick={() => setAutoSubTab('controls')}
            >
              Controls
            </button>
            <button
              type="button"
              className={`stake-sub-tab ${autoSubTab === 'leaderboard' ? 'active' : ''}`}
              onClick={() => setAutoSubTab('leaderboard')}
            >
              Leaderboard
            </button>
          </div>
        )}

        {/* Bet Amount */}
        <div className="stake-field mobile-order-bet">
          <div className="stake-field-label">
            <label htmlFor="crash-bet-input">Bet Amount</label>
            <span className="stake-field-hint mono-val">{formatMoney(betAmount, currency)}</span>
          </div>
          <div className={`stake-bet-row ${betShake ? 'input-error-shake' : ''}`}>
            <div className="stake-bet-input-wrap">
              <input
                id="crash-bet-input"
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

        {/* Cashout At with steppers */}
        <div className="stake-field mobile-order-params">
          <div className="stake-field-label">
            <label htmlFor="crash-cashout-input">Cashout At</label>
            {cashoutAt === null && <span className="stake-field-hint">Manual</span>}
          </div>
          <div className="stake-bet-row">
            <div className="stake-bet-input-wrap">
              <input
                id="crash-cashout-input"
                type="number"
                inputMode="decimal"
                min="1.01"
                step="0.1"
                placeholder="Manual"
                value={cashoutText}
                disabled={autoRunning}
                onChange={(e) => {
                  const val = e.target.value;
                  setCashoutText(val);
                  if (val.trim() === '') {
                    setCashoutAt(null);
                    return;
                  }
                  const p = parseFloat(val);
                  if (Number.isFinite(p) && p >= 1.01) {
                    setCashoutAt(Math.min(1000000, Math.round(p * 100) / 100));
                  }
                }}
                onBlur={() => {
                  if (cashoutText.trim() === '') {
                    setCashoutAt(null);
                    return;
                  }
                  const p = parseFloat(cashoutText);
                  const clamped =
                    Number.isFinite(p) && p >= 1.01
                      ? Math.min(1000000, Math.round(p * 100) / 100)
                      : 1.01;
                  setCashoutAt(clamped);
                  setCashoutText(clamped.toFixed(2));
                }}
              />
            </div>
            <button
              type="button"
              className="stake-mod-btn"
              disabled={autoRunning}
              onClick={() => {
                const next = Math.max(1.01, Math.round((effectiveCashout - 1) * 100) / 100);
                setCashoutAt(next);
                setCashoutText(next.toFixed(2));
              }}
              aria-label="Decrease Cashout At"
            >
              <ChevronDown size={15} />
            </button>
            <span className="stake-mod-sep" />
            <button
              type="button"
              className="stake-mod-btn"
              disabled={autoRunning}
              onClick={() => {
                const next = Math.round((effectiveCashout + 1) * 100) / 100;
                setCashoutAt(next);
                setCashoutText(next.toFixed(2));
              }}
              aria-label="Increase Cashout At"
            >
              <ChevronUp size={15} />
            </button>
          </div>
        </div>

        {mode === 'manual' ? (
          <div className="stake-field mobile-order-params">
            <div className="stake-field-label">
              <label>Profit on Win</label>
              <span className="stake-field-hint mono-val">
                {cashoutAt !== null ? formatMoney(profitOnWin, currency) : 'Manual'}
              </span>
            </div>
            <div className="mines-profit-box">
              <span className="mono-val">
                {cashoutAt !== null ? formatMoneyNumber(profitOnWin, currency) : '0.00'}
              </span>
              <CurrencyBadgeSvg currency={currency} size={15} />
            </div>
          </div>
        ) : autoSubTab === 'controls' ? (
          <>
            <div className="stake-field mobile-order-params">
              <div className="stake-field-label">
                <label htmlFor="crash-auto-bets">Number of Bets</label>
              </div>
              <div className="stake-bet-input-wrap standalone-input">
                <input
                  id="crash-auto-bets"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={autoNumBets}
                  disabled={autoRunning}
                  onChange={(e) =>
                    setAutoNumBets(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                  }
                />
                <button
                  type="button"
                  className="stake-inf-btn"
                  onClick={() => setAutoNumBets(0)}
                  title="Infinite"
                >
                  <InfinityIcon size={14} />
                </button>
              </div>
            </div>

            <div className="stake-field mobile-order-params">
              <div className="stake-field-label">
                <label>Profit on Win</label>
                <span className="stake-field-hint mono-val">
                  {formatMoney(profitOnWin, currency)}
                </span>
              </div>
              <div className="mines-profit-box">
                <span className="mono-val">{formatMoneyNumber(profitOnWin, currency)}</span>
                <CurrencyBadgeSvg currency={currency} size={15} />
              </div>
            </div>

            {/* Authentic Stake Auto Advanced Switch (matches mobile reference) */}
            <div className="crash-adv-row mobile-order-params">
              <span className="crash-adv-label">Advanced</span>
              <button
                type="button"
                role="switch"
                aria-checked={advancedOpen}
                className={`stake-toggle-pill ${advancedOpen ? 'is-on' : ''}`}
                onClick={() => setAdvancedOpen((v) => !v)}
              >
                <span className="stake-toggle-knob" />
              </button>
            </div>

            {advancedOpen && (
              <>
                <div className="stake-field mobile-order-params">
                  <div className="stake-field-label">
                    <label>On Win</label>
                  </div>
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
                  <div className="stake-field-label">
                    <label>On Loss</label>
                  </div>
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
                    <div className="stake-field-label">
                      <label>Stop on Profit</label>
                    </div>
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
                    <div className="stake-field-label">
                      <label>Stop on Loss</label>
                    </div>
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
          </>
        ) : null}

        {/* Primary CTA — Beneath Profit/Auto Fields on Desktop PC, Top on Mobile via CSS order */}
        {mode === 'manual' ? (
          <button
            type="button"
            className={`mobile-order-cta stake-bet-cta ${manualBtnStop ? 'stake-bet-stop' : ''}`}
            onClick={handleManualAction}
          >
            {manualBtnLabel}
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

        {/* Collapsible Live Multiplayer Crash Roster (1:1 Stake Crash Leaderboard) */}
        {(mode === 'manual' || autoSubTab === 'leaderboard') && (
          <div className="crash-roster-card mobile-order-mode">
            <button
              type="button"
              className="crash-roster-head"
              onClick={() => setRosterOpen((v) => !v)}
              aria-expanded={rosterOpen}
            >
              <span className="crash-roster-count mono-val">
                <Users size={14} />
                <span>
                  {phase === 'crashed'
                    ? `${cashedPlayersCount} / ${totalPlayersCount}`
                    : totalPlayersCount}
                </span>
              </span>
              <span className="crash-roster-right">
                <span className="crash-roster-total mono-val cell-money">
                  <CurrencyBadgeSvg currency={currency} size={14} />
                  <span>{formatMoneyNumber(totalPoolWager, currency)}</span>
                </span>
                {rosterOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </span>
            </button>

            {rosterOpen && (
              <div className="crash-roster-list">
                {inRoundBet > 0 && (
                  <div className="crash-roster-row is-me">
                    <span className="crash-roster-user text-emerald-bold">You</span>
                    <span className="crash-roster-mult mono-val">
                      {playerCashedAt ? `${playerCashedAt.toFixed(2)}×` : '-'}
                    </span>
                    <span
                      className={`crash-roster-amt mono-val ${
                        playerCashedAt
                          ? 'text-emerald-bold'
                          : phase === 'crashed'
                            ? 'text-bust-muted'
                            : ''
                      }`}
                    >
                      <CurrencyBadgeSvg currency={currency} size={13} />
                      <span>
                        {formatMoneyNumber(
                          playerCashedAt ? inRoundBet * playerCashedAt : inRoundBet,
                          currency
                        )}
                      </span>
                    </span>
                  </div>
                )}

                {simPlayers.slice(0, 18).map((p) => {
                  const busted = phase === 'crashed' && p.cashedOutAt === null;
                  return (
                    <div
                      key={p.id}
                      className={`crash-roster-row ${busted ? 'is-busted' : ''}`}
                    >
                      <span className="crash-roster-user">
                        {p.isHidden && (
                          <IncognitoHatSvg size={13} className="crash-incognito-icon" />
                        )}
                        <span className="crash-roster-name">{p.user}</span>
                      </span>
                      <span
                        className={`crash-roster-mult mono-val ${
                          p.cashedOutAt ? 'is-cashed' : 'muted-cell'
                        }`}
                      >
                        {p.cashedOutAt ? `${p.cashedOutAt.toFixed(2)}×` : '-'}
                      </span>
                      <span
                        className={`crash-roster-amt mono-val ${
                          p.cashedOutAt ? 'text-emerald-bold' : busted ? 'text-bust-muted' : ''
                        }`}
                      >
                        <CurrencyBadgeSvg currency={currency} size={13} />
                        <span>
                          {formatMoneyNumber(p.cashedOutAt ? p.payout : p.betAmount, currency)}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Right Stage: 60fps Exponential Crash Graph */}
      <div ref={containerRef} className="stake-canvas-stage crash-canvas-stage">
        {/* Top-Right Crash History Pills + Circular Trend Button (1:1 Stake) */}
        <div className="crash-top-strip">
          <div className="crash-history-pills">
            {visibleHistory.map((h, i) => (
              <span
                key={`${h}-${i}`}
                className={`orig-hist-pill mono-val ${h >= 2 ? 'is-win' : 'is-neutral'}`}
              >
                {h.toFixed(2)}×
              </span>
            ))}
          </div>
          <button
            type="button"
            className={`crash-trend-btn ${trendOpen ? 'active' : ''}`}
            onClick={() => setTrendOpen((v) => !v)}
            title="Crash History"
            aria-label="Toggle Crash History"
          >
            <TrendingUp size={15} />
          </button>
        </div>

        {/* Trend / Recent History Popover */}
        {trendOpen && (
          <div className="crash-trend-popover">
            <div className="crash-trend-head">
              <span>Last {history.length} Crashes</span>
              <span className="mono-val text-secondary">Avg {avgHistoryMult.toFixed(2)}×</span>
            </div>
            <div className="crash-trend-grid">
              {[...history].reverse().map((h, idx) => (
                <span
                  key={`tr-${idx}-${h}`}
                  className={`orig-hist-pill mono-val ${h >= 2 ? 'is-win' : 'is-neutral'}`}
                >
                  {h.toFixed(2)}×
                </span>
              ))}
            </div>
          </div>
        )}

        <canvas ref={canvasRef} className="crash-canvas" />

        {/* Centered Live Multiplier / Countdown / Crashed Badge */}
        <div className="crash-center-overlay">
          {phase === 'waiting' ? (
            <div className="crash-waiting-box">
              <div className="crash-waiting-label mono-val">
                Starting in {waitLeft.toFixed(1)}s
              </div>
              <div className="crash-waiting-bar">
                <div
                  className="crash-waiting-fill"
                  style={{
                    width: `${Math.max(0, Math.min(100, (waitLeft / WAIT_SECONDS) * 100))}%`,
                  }}
                />
              </div>
              {inRoundBet > 0 && (
                <span className="crash-locked-pill mono-val">
                  Bet Locked · {formatMoney(inRoundBet, currency)}
                </span>
              )}
            </div>
          ) : (
            <>
              <div
                className={`crash-giant-mult mono-val ${
                  phase === 'crashed' ? 'is-crashed' : ''
                }`}
              >
                {currentMult.toFixed(2)}×
              </div>
              {phase === 'crashed' && <span className="crash-bust-pill">Crashed</span>}
              {playerCashedAt !== null && (
                <span className="crash-cashed-pill mono-val">
                  Cashed Out {playerCashedAt.toFixed(2)}×
                </span>
              )}
            </>
          )}
        </div>

        {/* Floating Right-Side Live Cashout Bubbles (auto-expire after 2.3s) */}
        {floatingPills.length > 0 && (
          <div className="crash-floating-pills">
            {floatingPills.map((fp) => (
              <div key={fp.id} className={`crash-float-pill ${fp.isMe ? 'is-me' : ''}`}>
                {fp.isHidden && <IncognitoHatSvg size={11} className="crash-incognito-icon" />}
                <span className="crash-float-user">{fp.user}</span>
                <CurrencyBadgeSvg currency={currency} size={12} />
                <strong className="text-emerald mono-val">
                  +{formatMoneyNumber(fp.payout, currency)}
                </strong>
              </div>
            ))}
          </div>
        )}

        {/* Bottom-Right Network Status Dot (matches real Stake Crash) */}
        <div className="crash-network-badge">
          <span>Network Status</span>
          <span className="live-pulse-dot" />
        </div>
      </div>
    </div>
  );
};
