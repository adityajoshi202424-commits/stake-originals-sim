import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  binomialProbability,
  CurrencyCode,
  formatMoney,
  formatMultiplier,
  formatProbability,
  getBucketColor,
  getMultipliers,
  RiskLevel,
  RowCount,
} from '../engine/plinkoMath';
import { PlinkoDropOutcome } from '../engine/provablyFair';
import { plinkoAudio } from '../engine/sound';

export type DropSpeed = 'normal' | 'instant';

export interface ActiveBallRequest {
  id: number;
  outcome: PlinkoDropOutcome;
  speed: DropSpeed;
}

export interface RecentPlinkoBadge {
  id: number;
  multiplier: number;
  bucketIndex: number;
  totalBuckets: number;
}

export interface PlinkoBoardHandle {
  spawnBall: (req: ActiveBallRequest) => void;
  clearBalls: () => void;
}

interface PlinkoBoardProps {
  rows: RowCount;
  risk: RiskLevel;
  betAmount: number;
  currency: CurrencyCode;
  recentMultipliers: RecentPlinkoBadge[];
  onBallLand: (id: number, outcome: PlinkoDropOutcome) => void;
  onActiveCountChange?: (count: number) => void;
}

interface AnimatedBall {
  id: number;
  outcome: PlinkoDropOutcome;
  color: string;
  highlight: string;
  glow: string;
  progress: number;
  rowsPerSec: number;
  lastStruckRow: number;
  entryOffsetX: number;
  hopJitter: number[];
  trail: { x: number; y: number }[];
}

interface PinRipple {
  row: number;
  pinIndex: number;
  age: number;
  maxAge: number;
}

interface BucketBounce {
  age: number;
  duration: number;
}

interface BoardGeometry {
  width: number;
  height: number;
  centerX: number;
  topY: number;
  spacingX: number;
  spacingY: number;
  pinRadius: number;
  ballRadius: number;
  bucketTopY: number;
  bucketHeight: number;
  bucketWidth: number;
}

function getBallPaletteForRisk(risk: RiskLevel): { color: string; highlight: string; glow: string } {
  if (risk === 'high' || risk === 'expert') {
    return {
      color: '#ff3b6b',
      highlight: '#ffb3c7',
      glow: 'rgba(255, 59, 107, 0.55)',
    };
  }
  return {
    color: '#ff9500',
    highlight: '#ffe66d',
    glow: 'rgba(255, 149, 0, 0.55)',
  };
}

function computeGeometry(width: number, height: number, rows: RowCount): BoardGeometry {
  const isCompact = width < 440;
  const padX = isCompact ? 10 : Math.max(20, width * 0.055);
  const topY = isCompact ? 22 : Math.max(36, height * 0.075);
  const bucketHeight = isCompact ? 26 : 32;
  const bottomPad = isCompact ? 12 : 20;
  const bucketGapFromLastRow = isCompact ? 12 : Math.max(18, height * 0.036);

  const usableHeight = height - topY - bucketHeight - bottomPad - bucketGapFromLastRow;
  const spacingY = usableHeight / Math.max(1, rows - 1);

  const bottomPinCount = rows + 2; // row 0 = 3 pegs -> row (rows-1) = rows + 2 pegs
  const maxSpacingX = (width - padX * 2) / (bottomPinCount - 1);
  const spacingX = Math.min(maxSpacingX, spacingY * (isCompact ? 1.24 : 1.16));

  const pinRadius = Math.max(2.1, Math.min(4.5, spacingX * 0.115));
  const ballRadius = pinRadius * 1.85;
  const bucketTopY = topY + (rows - 1) * spacingY + bucketGapFromLastRow;
  const bucketWidth = Math.max(15, spacingX * 0.88);

  return {
    width,
    height,
    centerX: width / 2,
    topY,
    spacingX,
    spacingY,
    pinRadius,
    ballRadius,
    bucketTopY,
    bucketHeight,
    bucketWidth,
  };
}

function getPinPosition(geo: BoardGeometry, row: number, pinIndex: number): { x: number; y: number } {
  const pinsInRow = row + 3;
  const x = geo.centerX + (pinIndex - (pinsInRow - 1) / 2) * geo.spacingX;
  const y = geo.topY + row * geo.spacingY;
  return { x, y };
}

function getBucketCenterX(geo: BoardGeometry, rows: RowCount, bucketIndex: number): number {
  return geo.centerX + (bucketIndex - rows / 2) * geo.spacingX;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export const PlinkoBoard = React.forwardRef<PlinkoBoardHandle, PlinkoBoardProps>(
  function PlinkoBoard(
    { rows, risk, betAmount, currency, recentMultipliers, onBallLand, onActiveCountChange },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const ballsRef = useRef<AnimatedBall[]>([]);
    const ripplesRef = useRef<PinRipple[]>([]);
    const bouncesRef = useRef<Map<number, BucketBounce>>(new Map());
    const onBallLandRef = useRef(onBallLand);
    const onActiveCountRef = useRef(onActiveCountChange);
    const rowsRef = useRef(rows);
    const riskRef = useRef(risk);

    onBallLandRef.current = onBallLand;
    onActiveCountRef.current = onActiveCountChange;
    rowsRef.current = rows;
    riskRef.current = risk;

    const [hoveredBucket, setHoveredBucket] = useState<number | null>(null);
    const [boardSize, setBoardSize] = useState<{ width: number; height: number }>({
      width: 780,
      height: 580,
    });
    const hoveredBucketRef = useRef<number | null>(null);
    hoveredBucketRef.current = hoveredBucket;

    const multipliers = useMemo(() => getMultipliers(risk, rows), [risk, rows]);

    useEffect(() => {
      ripplesRef.current = [];
      bouncesRef.current.clear();
    }, [rows, risk]);

    const notifyActiveCount = useCallback(() => {
      onActiveCountRef.current?.(ballsRef.current.length);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        spawnBall(req: ActiveBallRequest) {
          const palette = getBallPaletteForRisk(req.outcome.risk);
          const hopJitter: number[] = [];
          for (let i = 0; i <= req.outcome.rows; i++) {
            hopJitter.push((Math.random() - 0.5) * 0.12);
          }

          const baseSpeed = req.speed === 'instant' ? 22 : 5.8;
          const speedJitter = 0.94 + Math.random() * 0.12;

          ballsRef.current.push({
            id: req.id,
            outcome: req.outcome,
            color: palette.color,
            highlight: palette.highlight,
            glow: palette.glow,
            progress: -0.92,
            rowsPerSec: baseSpeed * speedJitter,
            lastStruckRow: -1,
            entryOffsetX: (Math.random() - 0.5) * 0.2,
            hopJitter,
            trail: [],
          });
          notifyActiveCount();
        },
        clearBalls() {
          ballsRef.current = [];
          ripplesRef.current = [];
          bouncesRef.current.clear();
          notifyActiveCount();
        },
      }),
      [notifyActiveCount]
    );

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const rect = el.getBoundingClientRect();
        const w = Math.max(296, Math.floor(rect.width));
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
        let h: number;
        if (vw <= 375) {
          h = 300;
        } else if (vw < 768) {
          h = 344;
        } else {
          h = Math.max(460, Math.min(560, Math.floor(w * 0.72)));
        }
        setBoardSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      };
      update();
      const observer = new ResizeObserver(update);
      observer.observe(el);
      window.addEventListener('resize', update);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', update);
      };
    }, []);

    // 60fps Canvas Render Loop
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let rafId = 0;
      let lastTs = performance.now();

      const render = (now: number) => {
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.floor(boardSize.width * dpr);
        const targetH = Math.floor(boardSize.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        ctx.save();
        ctx.scale(dpr, dpr);

        const currentRows = rowsRef.current;
        const currentRisk = riskRef.current;
        const currentMults = getMultipliers(currentRisk, currentRows);
        const geo = computeGeometry(boardSize.width, boardSize.height, currentRows);

        // Deep #0f212e Stake stage surface
        ctx.fillStyle = '#0f212e';
        ctx.fillRect(0, 0, geo.width, geo.height);

        // Update 320ms expanding peg ripple rings
        const ripples = ripplesRef.current;
        for (let i = ripples.length - 1; i >= 0; i--) {
          ripples[i].age += dt;
          if (ripples[i].age >= ripples[i].maxAge) {
            ripples.splice(i, 1);
          }
        }

        for (const ripple of ripples) {
          const pos = getPinPosition(geo, ripple.row, ripple.pinIndex);
          const t = ripple.age / ripple.maxAge;
          const easeOut = 1 - (1 - t) * (1 - t);
          const r = geo.pinRadius + easeOut * (geo.pinRadius * 2.2);
          const alpha = (1 - t) * 0.45;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
          ctx.fill();
        }

        // Crisp white circular pegs (3 on row 0 up to rows+2 on final row)
        ctx.fillStyle = '#ffffff';
        for (let r = 0; r < currentRows; r++) {
          const pinsInRow = r + 3;
          for (let p = 0; p < pinsInRow; p++) {
            const pos = getPinPosition(geo, r, p);
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, geo.pinRadius, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Update bucket landing compression (90ms down + 160ms spring back = 250ms)
        bouncesRef.current.forEach((bounce, idx) => {
          bounce.age += dt;
          if (bounce.age >= bounce.duration) {
            bouncesRef.current.delete(idx);
          }
        });

        const totalBuckets = currentRows + 1;
        const hoverIdx = hoveredBucketRef.current;
        const isSmallCanvas = geo.width < 440;
        const fontSize = isSmallCanvas
          ? currentRows >= 14
            ? 8.8
            : currentRows >= 11
              ? 10
              : 11
          : currentRows >= 15
            ? Math.max(9.5, Math.min(11.5, geo.bucketWidth * 0.34))
            : currentRows >= 12
              ? Math.max(10.5, Math.min(12.5, geo.bucketWidth * 0.34))
              : Math.max(11.5, Math.min(13, geo.bucketWidth * 0.32));

        for (let i = 0; i < totalBuckets; i++) {
          const cx = getBucketCenterX(geo, currentRows, i);
          const scheme = getBucketColor(i, totalBuckets);
          const bounce = bouncesRef.current.get(i);

          let offsetY = 0;
          let flashAlpha = 0;
          if (bounce) {
            // 90ms depress by 4px, 160ms spring back
            if (bounce.age < 0.09) {
              offsetY = (bounce.age / 0.09) * 4;
            } else {
              const backT = Math.min(1, (bounce.age - 0.09) / 0.16);
              offsetY = (1 - backT) * 4;
            }
            flashAlpha = (1 - bounce.age / bounce.duration) * 0.55;
          }

          const isHovered = hoverIdx === i;
          const x = cx - geo.bucketWidth / 2;
          const y = geo.bucketTopY + offsetY + (isHovered ? -2 : 0);
          const radius = 5;

          // Darker 3px 3D bottom lip
          ctx.fillStyle = scheme.shadow;
          roundRectPath(ctx, x, y + 3, geo.bucketWidth, geo.bucketHeight, radius);
          ctx.fill();

          // Bucket body
          if (isHovered || flashAlpha > 0.02) {
            ctx.save();
            ctx.shadowColor = scheme.glow;
            ctx.shadowBlur = isHovered ? 12 : 16 * flashAlpha;
            ctx.fillStyle = scheme.bg;
            roundRectPath(ctx, x, y, geo.bucketWidth, geo.bucketHeight, radius);
            ctx.fill();
            ctx.restore();
          } else {
            ctx.fillStyle = scheme.bg;
            roundRectPath(ctx, x, y, geo.bucketWidth, geo.bucketHeight, radius);
            ctx.fill();
          }

          // Specular border flash on impact
          if (flashAlpha > 0.02) {
            ctx.save();
            ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(0.95, flashAlpha * 1.4).toFixed(3)})`;
            ctx.lineWidth = 1.6;
            roundRectPath(ctx, x + 0.8, y + 0.8, geo.bucketWidth - 1.6, geo.bucketHeight - 1.6, radius);
            ctx.stroke();
            ctx.restore();
          }

          // Multiplier text label (supports up to 10000x cleanly)
          const mult = currentMults[i];
          const label =
            mult >= 10000
              ? geo.bucketWidth < 38
                ? '10k'
                : '10000×'
              : mult >= 1000 && geo.bucketWidth < 34
                ? `${mult}`
                : `${mult}×`;
          ctx.fillStyle = scheme.text;
          ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, cx, y + geo.bucketHeight * 0.52, geo.bucketWidth - 3);
        }

        // Update and draw all active balls
        const balls = ballsRef.current;
        let removedAny = false;

        for (let i = balls.length - 1; i >= 0; i--) {
          const ball = balls[i];
          const bRows = ball.outcome.rows;

          if (bRows !== currentRows) {
            balls.splice(i, 1);
            removedAny = true;
            onBallLandRef.current(ball.id, ball.outcome);
            continue;
          }

          ball.progress += dt * ball.rowsPerSec;

          const struckRow = Math.floor(ball.progress);
          if (struckRow >= 0 && struckRow < bRows && struckRow > ball.lastStruckRow) {
            ball.lastStruckRow = struckRow;
            let rights = 0;
            for (let k = 0; k < struckRow; k++) rights += ball.outcome.path[k];
            ripplesRef.current.push({
              row: struckRow,
              pinIndex: rights + 1,
              age: 0,
              maxAge: 0.32,
            });
            plinkoAudio.playPegHit(struckRow / bRows);
          }

          if (ball.progress >= bRows) {
            const bucketIdx = ball.outcome.bucketIndex;
            bouncesRef.current.set(bucketIdx, { age: 0, duration: 0.25 });
            plinkoAudio.playBucketLand(ball.outcome.multiplier);
            balls.splice(i, 1);
            removedAny = true;
            onBallLandRef.current(ball.id, ball.outcome);
            continue;
          }

          let bx: number;
          let by: number;
          const contactOffset = geo.pinRadius + geo.ballRadius * 0.88;

          if (ball.progress < 0) {
            const t = Math.max(0, Math.min(1, ball.progress + 1));
            const targetPin = getPinPosition(geo, 0, 1);
            const startX = targetPin.x + ball.entryOffsetX * geo.spacingX;
            const startY = geo.topY - geo.spacingY * 1.1;
            bx = startX + (targetPin.x - startX) * t;
            by = startY + (targetPin.y - contactOffset - startY) * (t * t);
          } else {
            const seg = Math.floor(ball.progress);
            const t = ball.progress - seg;

            let rightsBefore = 0;
            for (let k = 0; k < seg; k++) rightsBefore += ball.outcome.path[k];
            const stepDir = ball.outcome.path[seg];
            const rightsAfter = rightsBefore + stepDir;

            const fromPin = getPinPosition(geo, seg, rightsBefore + 1);
            const x0 = fromPin.x;
            const y0 = fromPin.y - contactOffset;

            let x1: number;
            let y1: number;
            if (seg + 1 < bRows) {
              const nextPin = getPinPosition(geo, seg + 1, rightsAfter + 1);
              x1 = nextPin.x;
              y1 = nextPin.y - contactOffset;
            } else {
              x1 = getBucketCenterX(geo, bRows, rightsAfter);
              y1 = geo.bucketTopY + 2;
            }

            const easeX = 1 - Math.pow(1 - t, 1.35);
            const arcPush = (stepDir === 1 ? 1 : -1) * Math.sin(Math.PI * t) * geo.spacingX * 0.085;
            const microVar = Math.sin(Math.PI * t) * (ball.hopJitter[seg] ?? 0) * geo.spacingX;
            bx = x0 + (x1 - x0) * easeX + arcPush + microVar;

            const bounceHeight = geo.spacingY * (seg === bRows - 1 ? 0.22 : 0.31);
            by = y0 + (y1 - y0) * (t * t) - bounceHeight * Math.sin(Math.PI * t);
          }

          ball.trail.push({ x: bx, y: by });
          if (ball.trail.length > 6) ball.trail.shift();

          for (let ti = 0; ti < ball.trail.length - 1; ti++) {
            const pt = ball.trail[ti];
            const ratio = (ti + 1) / ball.trail.length;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, geo.ballRadius * ratio * 0.68, 0, Math.PI * 2);
            ctx.fillStyle = ball.glow.replace('0.55', (ratio * 0.24).toFixed(3));
            ctx.fill();
          }

          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
          const ballGrad = ctx.createRadialGradient(
            bx - geo.ballRadius * 0.32,
            by - geo.ballRadius * 0.32,
            geo.ballRadius * 0.1,
            bx,
            by,
            geo.ballRadius
          );
          ballGrad.addColorStop(0, ball.highlight);
          ballGrad.addColorStop(0.5, ball.color);
          ballGrad.addColorStop(1, ball.color);

          ctx.beginPath();
          ctx.arc(bx, by, geo.ballRadius, 0, Math.PI * 2);
          ctx.fillStyle = ballGrad;
          ctx.fill();
          ctx.restore();
        }

        if (removedAny) {
          notifyActiveCount();
        }

        ctx.restore();
        rafId = requestAnimationFrame(render);
      };

      rafId = requestAnimationFrame(render);
      return () => cancelAnimationFrame(rafId);
    }, [boardSize, notifyActiveCount]);

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const geo = computeGeometry(boardSize.width, boardSize.height, rows);

        if (my >= geo.bucketTopY - 8 && my <= geo.bucketTopY + geo.bucketHeight + 10) {
          const totalBuckets = rows + 1;
          for (let i = 0; i < totalBuckets; i++) {
            const cx = getBucketCenterX(geo, rows, i);
            if (Math.abs(mx - cx) <= geo.bucketWidth / 2 + 2) {
              setHoveredBucket(i);
              return;
            }
          }
        }
        setHoveredBucket(null);
      },
      [boardSize, rows]
    );

    const tooltipInfo = useMemo(() => {
      if (hoveredBucket === null || hoveredBucket >= multipliers.length) return null;
      const geo = computeGeometry(boardSize.width, boardSize.height, rows);
      const cx = getBucketCenterX(geo, rows, hoveredBucket);
      const mult = multipliers[hoveredBucket];
      const prob = binomialProbability(rows, hoveredBucket);
      const profitOnWin = betAmount * (mult - 1);

      const clampedLeft = Math.max(118, Math.min(boardSize.width - 118, cx));
      return {
        left: clampedLeft,
        top: Math.max(12, geo.bucketTopY - 82),
        mult,
        prob,
        profitOnWin,
      };
    }, [hoveredBucket, multipliers, boardSize, rows, betAmount]);

    return (
      <div ref={containerRef} className="plinko-board-container">
        <canvas
          ref={canvasRef}
          style={{ width: boardSize.width, height: boardSize.height }}
          className="plinko-canvas"
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerMove}
          onPointerLeave={() => setHoveredBucket(null)}
        />

        {/* Floating Recent Multipliers Vertical Stack (Last 5 Landed Badges) */}
        {recentMultipliers.length > 0 && (
          <div className="plinko-recent-stack" aria-label="Recent Multipliers">
            {recentMultipliers.slice(0, 5).map((item) => {
              const col = getBucketColor(item.bucketIndex, item.totalBuckets);
              return (
                <div
                  key={item.id}
                  className="plinko-recent-pill mono-val"
                  style={{
                    backgroundColor: col.bg,
                    boxShadow: `0 3px 0 ${col.shadow}`,
                    color: '#05080a',
                  }}
                >
                  {formatMultiplier(item.multiplier)}
                </div>
              );
            })}
          </div>
        )}

        {/* Bucket Hover Odds Tooltip */}
        {tooltipInfo && (
          <div
            className="bucket-tooltip"
            style={{
              left: `${tooltipInfo.left}px`,
              top: `${tooltipInfo.top}px`,
            }}
          >
            <div className="bucket-tooltip-row">
              <div>
                <span className="bucket-tooltip-label">Profit on Win</span>
                <strong
                  className={`mono-val ${tooltipInfo.profitOnWin >= 0 ? 'text-emerald' : 'text-rose'}`}
                >
                  {tooltipInfo.profitOnWin >= 0 ? '+' : ''}
                  {formatMoney(tooltipInfo.profitOnWin, currency)}
                </strong>
              </div>
              <div>
                <span className="bucket-tooltip-label">Chance</span>
                <strong className="mono-val">{formatProbability(tooltipInfo.prob)}</strong>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
