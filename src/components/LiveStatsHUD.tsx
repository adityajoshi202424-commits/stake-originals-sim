import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart2, ChevronDown, RotateCcw, X } from 'lucide-react';
import { CurrencyCode, formatMoney } from '../engine/plinkoMath';
import { CurrencyBadgeSvg } from './StakeIcons';
import { StakeGameId } from './games/sharedTypes';

export interface LiveStatsBucket {
  profit: number;
  wagered: number;
  wins: number;
  losses: number;
  history: number[];
}

export type LiveStatsScope = 'all' | StakeGameId;
export type LiveStatsState = Record<LiveStatsScope, LiveStatsBucket>;

interface LiveStatsHUDProps {
  open: boolean;
  currency: CurrencyCode;
  statsByScope: LiveStatsState;
  onReset: () => void;
  onClose: () => void;
}

export const LiveStatsHUD: React.FC<LiveStatsHUDProps> = ({
  open,
  currency,
  statsByScope,
  onReset,
  onClose,
}) => {
  const [scope, setScope] = useState<LiveStatsScope>('all');
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(24, window.innerWidth - 324) : 920,
    y: 88,
  }));
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stats = useMemo(() => statsByScope[scope] ?? statsByScope.all, [statsByScope, scope]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - draggingRef.current.startX;
      const dy = e.clientY - draggingRef.current.startY;
      const maxX = Math.max(12, window.innerWidth - 304);
      const maxY = Math.max(12, window.innerHeight - 120);
      setPos({
        x: Math.max(12, Math.min(maxX, draggingRef.current.origX + dx)),
        y: Math.max(12, Math.min(maxY, draggingRef.current.origY + dy)),
      });
    };
    const onUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 264;
    const height = 140;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0f212e';
    ctx.fillRect(0, 0, width, height);

    const pts = stats.history.length > 0 ? stats.history : [0];
    const minVal = Math.min(0, ...pts);
    const maxVal = Math.max(0, ...pts);
    const span = Math.max(0.01, maxVal - minVal);
    const padX = 10;
    const padY = 14;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;

    const toY = (v: number) => padY + plotH * (1 - (v - minVal) / span);
    const toX = (i: number) =>
      pts.length === 1 ? padX + plotW * 0.5 : padX + (i / (pts.length - 1)) * plotW;

    const zeroY = toY(0);

    ctx.save();
    ctx.strokeStyle = 'rgba(177, 186, 211, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, zeroY);
    ctx.lineTo(width - padX, zeroY);
    ctx.stroke();
    ctx.restore();

    if (pts.length < 2) {
      ctx.fillStyle = '#00e701';
      ctx.beginPath();
      ctx.arc(padX + plotW * 0.5, zeroY, 3, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const drawClippedCurve = (isAboveZero: boolean) => {
      ctx.save();
      ctx.beginPath();
      if (isAboveZero) ctx.rect(0, 0, width, zeroY);
      else ctx.rect(0, zeroY, width, height - zeroY);
      ctx.clip();

      ctx.beginPath();
      ctx.moveTo(toX(0), zeroY);
      for (let i = 0; i < pts.length; i++) ctx.lineTo(toX(i), toY(pts[i]));
      ctx.lineTo(toX(pts.length - 1), zeroY);
      ctx.closePath();
      ctx.fillStyle = isAboveZero ? 'rgba(0, 231, 1, 0.25)' : 'rgba(237, 65, 99, 0.28)';
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const x = toX(i);
        const y = toY(pts[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isAboveZero ? '#00e701' : '#ed4163';
      ctx.lineWidth = 2.1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    };

    drawClippedCurve(true);
    drawClippedCurve(false);

    const lastVal = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(toX(pts.length - 1), toY(lastVal), 3.2, 0, Math.PI * 2);
    ctx.fillStyle = lastVal >= 0 ? '#00e701' : '#ed4163';
    ctx.fill();
  }, [open, stats.history]);

  if (!open) return null;

  return (
    <div className="live-stats-backdrop" onClick={onClose}>
      <div
        className="live-stats-hud"
        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Live Stats"
      >
        <div className="sheet-drag-pill" aria-hidden="true" />
        <div
          className="live-stats-header"
          onPointerDown={(e) => {
            if (typeof window !== 'undefined' && window.innerWidth < 768) return;
            if ((e.target as HTMLElement).closest('button')) return;
            draggingRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origX: pos.x,
              origY: pos.y,
            };
          }}
        >
          <div className="live-stats-title">
            <BarChart2 size={15} className="text-secondary" />
            <span>Live Stats</span>
          </div>
          <button
            type="button"
            className="live-stats-icon-btn"
            onClick={onClose}
            title="Close Live Stats"
            aria-label="Close Live Stats"
          >
            <X size={16} />
          </button>
        </div>

        <div className="live-stats-body">
          <div className="live-stats-top-row">
            <span className="live-stats-bets-pill">
              Bets <ChevronDown size={13} />
            </span>
            <button
              type="button"
              className="live-stats-icon-btn"
              onClick={onReset}
              title="Reset Live Stats"
              aria-label="Reset Live Stats"
            >
              <RotateCcw size={15} />
            </button>
          </div>

          <div className="stake-select-wrap">
            <select
              aria-label="Filter Live Stats by game"
              className="live-stats-scope-select"
              value={scope}
              onChange={(e) => setScope(e.target.value as LiveStatsScope)}
            >
              <option value="all">All</option>
              <option value="plinko">Plinko</option>
              <option value="mines">Mines</option>
              <option value="crash">Crash</option>
              <option value="dice">Dice</option>
              <option value="limbo">Limbo</option>
              <option value="keno">Keno</option>
              <option value="wheel">Wheel</option>
              <option value="blackjack">Blackjack</option>
            </select>
            <ChevronDown size={14} className="stake-dropdown-chevron" />
          </div>

          <div className="live-stats-split-card">
            <div className="live-stats-col">
              <div className="live-stat-metric">
                <span>Profit</span>
                <strong
                  className={`mono-val live-stat-money ${
                    stats.profit >= 0 ? 'text-emerald' : 'text-rose'
                  }`}
                >
                  <span>
                    {stats.profit > 0 ? '+' : ''}
                    {formatMoney(stats.profit, currency)}
                  </span>
                  <CurrencyBadgeSvg currency={currency} size={14} />
                </strong>
              </div>
              <div className="live-stat-metric">
                <span>Wagered</span>
                <strong className="mono-val live-stat-money">
                  <span>{formatMoney(stats.wagered, currency)}</span>
                  <CurrencyBadgeSvg currency={currency} size={14} />
                </strong>
              </div>
            </div>

            <div className="live-stats-divider-v" />

            <div className="live-stats-col">
              <div className="live-stat-metric">
                <span>Wins</span>
                <strong className="mono-val text-emerald">{stats.wins.toLocaleString()}</strong>
              </div>
              <div className="live-stat-metric">
                <span>Losses</span>
                <strong className="mono-val text-rose">{stats.losses.toLocaleString()}</strong>
              </div>
            </div>
          </div>

          <div className="live-stats-chart-wrap">
            <canvas ref={canvasRef} className="live-stats-canvas" />
          </div>
        </div>
      </div>
    </div>
  );
};
