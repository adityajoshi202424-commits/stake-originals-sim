export type RiskLevel = 'low' | 'medium' | 'high' | 'expert';

export type RowCount = 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16;

export type CurrencyCode = 'USD' | 'INR' | 'USDT' | 'BTC' | 'ETH';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  label: string;
  decimals: number;
  quickAdds: readonly number[];
  quickBets: readonly number[];
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  USD: {
    code: 'USD',
    symbol: '$',
    label: 'USD ($)',
    decimals: 2,
    quickAdds: [100, 500, 1000, 10000, 100000, 1000000],
    quickBets: [1, 5, 10, 25, 100],
  },
  INR: {
    code: 'INR',
    symbol: '₹',
    label: 'INR (₹)',
    decimals: 2,
    quickAdds: [100, 500, 1000, 10000, 100000, 1000000],
    quickBets: [10, 50, 100, 500, 1000],
  },
  USDT: {
    code: 'USDT',
    symbol: '₮',
    label: 'USDT (₮)',
    decimals: 2,
    quickAdds: [100, 500, 1000, 10000, 100000, 1000000],
    quickBets: [1, 5, 10, 25, 100],
  },
  BTC: {
    code: 'BTC',
    symbol: '₿',
    label: 'BTC (₿)',
    decimals: 6,
    quickAdds: [0.01, 0.05, 0.1, 1, 5, 10],
    quickBets: [0.0001, 0.0005, 0.001, 0.01, 0.1],
  },
  ETH: {
    code: 'ETH',
    symbol: 'Ξ',
    label: 'ETH (Ξ)',
    decimals: 6,
    quickAdds: [0.1, 0.5, 1, 5, 10, 50],
    quickBets: [0.001, 0.005, 0.01, 0.05, 0.1],
  },
};

export const CURRENCY_LIST: readonly CurrencyCode[] = ['USD', 'INR', 'USDT', 'BTC', 'ETH'];
export const ROW_OPTIONS: readonly RowCount[] = [8, 9, 10, 11, 12, 13, 14, 15, 16];
export const RISK_OPTIONS: readonly RiskLevel[] = ['low', 'medium', 'high', 'expert'];

/**
 * Exact 36-configuration Stake Originals Plinko paytables (8-16 rows x Low, Medium, High, Expert).
 * Every table is symmetric and mathematically calibrated to ~99.0% RTP (1.00% house edge).
 */
const HALF_MULTIPLIERS: Record<RiskLevel, Record<RowCount, readonly number[]>> = {
  low: {
    8: [5.6, 2.1, 1.1, 1, 0.5],
    9: [5.6, 2, 1.6, 1, 0.7],
    10: [8.9, 3, 1.4, 1.1, 1, 0.5],
    11: [8.4, 3, 1.9, 1.3, 1, 0.7],
    12: [10, 3, 1.6, 1.4, 1.1, 1, 0.5],
    13: [8.1, 4, 3, 1.9, 1.2, 0.9, 0.7],
    14: [7.1, 4, 1.9, 1.4, 1.3, 1.1, 1, 0.5],
    15: [15, 8, 3, 2, 1.5, 1.1, 1, 0.7],
    16: [16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1, 0.5],
  },
  medium: {
    8: [13, 3, 1.3, 0.7, 0.4],
    9: [18, 4, 1.7, 0.9, 0.5],
    10: [22, 5, 2, 1.4, 0.6, 0.4],
    11: [24, 6, 3, 1.8, 0.7, 0.5],
    12: [33, 11, 4, 2, 1.1, 0.6, 0.3],
    13: [43, 13, 6, 3, 1.3, 0.7, 0.4],
    14: [58, 15, 7, 4, 1.9, 1, 0.5, 0.2],
    15: [88, 18, 11, 5, 3, 1.3, 0.5, 0.3],
    16: [110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3],
  },
  high: {
    8: [29, 4, 1.5, 0.3, 0.2],
    9: [43, 7, 2, 0.6, 0.2],
    10: [76, 10, 3, 0.9, 0.3, 0.2],
    11: [120, 14, 5.2, 1.4, 0.4, 0.2],
    12: [170, 24, 8.1, 2, 0.7, 0.2, 0.2],
    13: [260, 37, 11, 4, 1, 0.2, 0.2],
    14: [420, 56, 18, 5, 1.9, 0.3, 0.2, 0.2],
    15: [620, 83, 27, 8, 3, 0.5, 0.2, 0.2],
    16: [1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2],
  },
  expert: {
    8: [50, 4.6, 1.1, 0.1, 0.1],
    9: [100, 7.8, 1.5, 0.2, 0.1],
    10: [201, 11, 2, 0.6, 0.1, 0.1],
    11: [324, 16, 4, 1.1, 0.2, 0.1],
    12: [619, 30, 6, 1.5, 0.4, 0.1, 0.1],
    13: [1012, 52, 10, 3, 0.6, 0.1, 0.1],
    14: [2369, 80, 16, 3, 1.2, 0.2, 0.1, 0.1],
    15: [5000, 125, 23, 6, 1.8, 0.2, 0.1, 0.1],
    16: [10000, 216, 26, 7, 2.5, 1.1, 0.1, 0.1, 0.1],
  },
};

function expandSymmetric(half: readonly number[], rows: RowCount): readonly number[] {
  const isEvenRows = rows % 2 === 0;
  const mirroredRight = isEvenRows
    ? half.slice(0, -1).reverse()
    : half.slice().reverse();
  return Object.freeze([...half, ...mirroredRight]);
}

export const STAKE_MULTIPLIERS: Record<RiskLevel, Record<RowCount, readonly number[]>> = {
  low: Object.fromEntries(
    ROW_OPTIONS.map((r) => [r, expandSymmetric(HALF_MULTIPLIERS.low[r], r)])
  ) as Record<RowCount, readonly number[]>,
  medium: Object.fromEntries(
    ROW_OPTIONS.map((r) => [r, expandSymmetric(HALF_MULTIPLIERS.medium[r], r)])
  ) as Record<RowCount, readonly number[]>,
  high: Object.fromEntries(
    ROW_OPTIONS.map((r) => [r, expandSymmetric(HALF_MULTIPLIERS.high[r], r)])
  ) as Record<RowCount, readonly number[]>,
  expert: Object.fromEntries(
    ROW_OPTIONS.map((r) => [r, expandSymmetric(HALF_MULTIPLIERS.expert[r], r)])
  ) as Record<RowCount, readonly number[]>,
};

export function getMultipliers(risk: RiskLevel, rows: RowCount): readonly number[] {
  return STAKE_MULTIPLIERS[risk][rows];
}

export function binomialCoefficient(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  const m = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= m; i++) {
    result = (result * (n - m + i)) / i;
  }
  return Math.round(result);
}

/**
 * Exact probability of landing in bucket `bucketIndex` (0..rows) under fair 50/50 pegs.
 */
export function binomialProbability(rows: RowCount, bucketIndex: number): number {
  if (bucketIndex < 0 || bucketIndex > rows) return 0;
  return binomialCoefficient(rows, bucketIndex) / Math.pow(2, rows);
}

export function getBucketProbabilities(rows: RowCount): number[] {
  const totalBuckets = rows + 1;
  const probs: number[] = [];
  for (let k = 0; k < totalBuckets; k++) {
    probs.push(binomialProbability(rows, k));
  }
  return probs;
}

/**
 * Exact theoretical Return-To-Player (RTP) for a given (risk, rows) board.
 */
export function getTheoreticalRTP(risk: RiskLevel, rows: RowCount): number {
  const multipliers = getMultipliers(risk, rows);
  const probs = getBucketProbabilities(rows);
  let ev = 0;
  for (let i = 0; i < multipliers.length; i++) {
    ev += probs[i] * multipliers[i];
  }
  return ev;
}

export function getTheoreticalHouseEdge(risk: RiskLevel, rows: RowCount): number {
  return 1 - getTheoreticalRTP(risk, rows);
}

export function roundCurrency(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export interface BallBudget {
  affordableBalls: number;
  remainder: number;
  canDrop: boolean;
  totalCostForAffordable: number;
}

/**
 * Computes how many balls can be dropped from `balance` at `costPerBall`.
 */
export function calculateBallBudget(balance: number, costPerBall: number): BallBudget {
  const safeBalance = Math.max(0, Number.isFinite(balance) ? balance : 0);
  const safeCost = Number.isFinite(costPerBall) ? costPerBall : 0;

  if (safeCost <= 0) {
    return {
      affordableBalls: 0,
      remainder: roundCurrency(safeBalance),
      canDrop: false,
      totalCostForAffordable: 0,
    };
  }

  const affordableBalls = Math.floor((safeBalance + 1e-9) / safeCost);
  const totalCostForAffordable = roundCurrency(affordableBalls * safeCost);
  const remainder = Math.max(0, roundCurrency(safeBalance - totalCostForAffordable));

  return {
    affordableBalls,
    remainder,
    canDrop: affordableBalls >= 1,
    totalCostForAffordable,
  };
}

export interface BucketColorScheme {
  bg: string;
  shadow: string;
  text: string;
  glow: string;
}

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Authentic Stake Plinko bucket color gradient:
 * Center: warm amber-gold (#ffc000) -> Mid: vibrant orange (#ff7816) -> Outer edges: crimson red (#ff003f)
 */
export function getBucketColor(bucketIndex: number, totalBuckets: number): BucketColorScheme {
  const center = (totalBuckets - 1) / 2;
  const normDist = center === 0 ? 0 : Math.abs(bucketIndex - center) / center;

  let r: number;
  let g: number;
  let b: number;

  if (normDist <= 0.5) {
    const t = normDist / 0.5;
    r = lerp(255, 255, t);
    g = lerp(192, 120, t);
    b = lerp(0, 22, t);
  } else {
    const t = (normDist - 0.5) / 0.5;
    r = lerp(255, 255, t);
    g = lerp(120, 0, t);
    b = lerp(22, 63, t);
  }

  const bg = rgbToHex(r, g, b);
  const shadow = rgbToHex(Math.round(r * 0.65), Math.round(g * 0.65), Math.round(b * 0.65));
  const glow = `rgba(${r}, ${g}, ${b}, 0.55)`;
  const text = '#05080a';

  return { bg, shadow, text, glow };
}

export function formatMoneyNumber(amount: number, currency: CurrencyCode): string {
  const decimals = CURRENCIES[currency].decimals;
  const abs = Math.abs(amount);
  const sign = amount < -Math.pow(10, -(decimals + 1)) ? '-' : '';
  return (
    sign +
    abs.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const cfg = CURRENCIES[currency];
  const abs = Math.abs(amount);
  const sign = amount < -Math.pow(10, -(cfg.decimals + 1)) ? '-' : '';
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  });
  return `${sign}${cfg.symbol}${formatted}`;
}

export function formatMultiplier(mult: number): string {
  if (mult >= 1000) return `${mult.toLocaleString('en-US')}×`;
  return `${mult}×`;
}

export function formatProbability(prob: number): string {
  const pct = prob * 100;
  if (pct >= 10) return `${pct.toFixed(2)}%`;
  if (pct >= 1) return `${pct.toFixed(3)}%`;
  if (pct >= 0.01) return `${pct.toFixed(4)}%`;
  return `${pct.toFixed(4)}%`;
}
