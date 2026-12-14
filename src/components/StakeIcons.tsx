import React, { useId } from 'react';
import { CurrencyCode } from '../engine/plinkoMath';

/**
 * Authentic calligraphic brush-script Stake wordmark SVG (matches Stake.com cursive header & card logo).
 */
export const StakeWordmarkSvg: React.FC<{
  className?: string;
  height?: number;
  color?: string;
}> = ({ className = '', height = 28, color = '#ffffff' }) => (
  <svg
    viewBox="0 0 112 38"
    height={height}
    className={className}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="Stake"
    role="img"
  >
    <text
      x="4"
      y="29"
      fill={color}
      fontFamily="'Pacifico', 'Brush Script MT', 'Segoe Script', cursive"
      fontWeight="400"
      fontSize="30"
      letterSpacing="-0.015em"
    >
      Stake
    </text>
  </svg>
);

/**
 * Compact calligraphic brush-script S monogram for mobile gameplay header (matches Stake mobile gameplay screenshots).
 */
export const StakeMonogramSvg: React.FC<{
  className?: string;
  height?: number;
  color?: string;
}> = ({ className = '', height = 26, color = '#ffffff' }) => (
  <svg
    viewBox="0 0 30 38"
    height={height}
    className={className}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="Stake"
    role="img"
  >
    <text
      x="3"
      y="29"
      fill={color}
      fontFamily="'Pacifico', 'Brush Script MT', 'Segoe Script', cursive"
      fontWeight="400"
      fontSize="30"
    >
      S
    </text>
  </svg>
);

/**
 * 16x16 circular currency badge SVGs for all 5 Master Spec currencies (USD, INR, USDT, BTC, ETH).
 */
export const CurrencyBadgeSvg: React.FC<{
  currency: CurrencyCode;
  size?: number;
  className?: string;
}> = ({ currency, size = 16, className = '' }) => {
  const palette: Record<CurrencyCode, { bg: string; fg: string; glyph: string }> = {
    USD: { bg: '#00e701', fg: '#05080a', glyph: '$' },
    INR: { bg: '#ff9933', fg: '#ffffff', glyph: '₹' },
    USDT: { bg: '#26a17b', fg: '#ffffff', glyph: '₮' },
    BTC: { bg: '#f7931a', fg: '#ffffff', glyph: '₿' },
    ETH: { bg: '#627eea', fg: '#ffffff', glyph: 'Ξ' },
  };
  const cfg = palette[currency];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      className={`currency-badge-svg ${className}`}
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="9.5" fill={cfg.bg} />
      {currency === 'ETH' ? (
        <g fill={cfg.fg}>
          <polygon points="10,3.4 6.2,10.1 10,12.2 13.8,10.1" opacity="0.95" />
          <polygon points="10,13.2 6.2,11.1 10,16.6 13.8,11.1" opacity="0.82" />
        </g>
      ) : (
        <text
          x="10"
          y="14"
          textAnchor="middle"
          fill={cfg.fg}
          fontFamily="Inter, system-ui, sans-serif"
          fontWeight="800"
          fontSize="11.5"
        >
          {cfg.glyph}
        </text>
      )}
    </svg>
  );
};

/**
 * Isometric brilliant-cut octagonal/hexagonal emerald gemstone SVG (Mobile Spec Section 5.2).
 */
export const MinesGemSvg: React.FC<{ dimmed?: boolean; className?: string }> = ({
  dimmed = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const tableGradId = `gem-table-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      className={`mines-svg-icon mines-gem-svg ${dimmed ? 'dimmed' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={tableGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8aff8b" />
          <stop offset="100%" stopColor="#00e701" />
        </linearGradient>
      </defs>
      {/* Outer silhouette */}
      <polygon points="32,5 54,19 54,45 32,59 10,45 10,19" fill="#00a801" />
      {/* 6 perimeter crown & pavilion bevels */}
      <polygon points="10,19 32,5 32,14 19,22" fill="#9eff9f" />
      <polygon points="32,5 54,19 45,22 32,14" fill="#5cff5e" />
      <polygon points="54,19 54,45 45,42 45,22" fill="#00c801" />
      <polygon points="54,45 32,59 32,50 45,42" fill="#008f01" />
      <polygon points="32,59 10,45 19,42 32,50" fill="#00a801" />
      <polygon points="10,45 10,19 19,22 19,42" fill="#1fff20" />
      {/* Center brilliant table facet */}
      <polygon points="32,14 45,22 45,42 32,50 19,42 19,22" fill={`url(#${tableGradId})`} />
      {/* Crisp top-left specular sheen */}
      <polygon points="32,15.5 20.8,22.5 26,28 36,18" fill="#ffffff" opacity="0.45" />
    </svg>
  );
};

/**
 * Dark steel naval bomb SVG with fuse neck, curved fuse cord, and 8-point starburst spark (Mobile Spec Section 5.3).
 */
export const MinesBombSvg: React.FC<{ dimmed?: boolean; className?: string }> = ({
  dimmed = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const sphereId = `bomb-sphere-${uid}`;
  const sparkId = `bomb-spark-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      className={`mines-svg-icon mines-bomb-svg ${dimmed ? 'dimmed' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={sphereId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#566b7a" />
          <stop offset="55%" stopColor="#253542" />
          <stop offset="100%" stopColor="#131d24" />
        </radialGradient>
        <radialGradient id={sparkId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="40%" stopColor="#ffc000" />
          <stop offset="75%" stopColor="#ed4163" />
          <stop offset="100%" stopColor="#ed4163" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Curved fuse cord */}
      <path
        d="M30,13 Q33,6 42,8"
        fill="none"
        stroke="#d4a373"
        strokeWidth="2.6"
        strokeLinecap="round"
      />

      {/* Fuse neck cylinder */}
      <rect x="26" y="13" width="8" height="6" rx="2" fill="#2f4553" />
      <rect x="27.5" y="14" width="5" height="2" rx="1" fill="#557086" />

      {/* Main dark steel sphere */}
      <circle cx="30" cy="36" r="19" fill={`url(#${sphereId})`} stroke="#0a1218" strokeWidth="1.4" />
      <ellipse
        cx="23"
        cy="29"
        rx="5.5"
        ry="3"
        fill="#8ba1b3"
        opacity="0.34"
        transform="rotate(-32 23 29)"
      />

      {/* Crimson radial aura */}
      <circle cx="43" cy="8" r="11" fill={`url(#${sparkId})`} opacity="0.88" />

      {/* Outer 8-point red star */}
      <polygon
        points="43,0.5 44.8,5.6 49.6,3.4 46.8,7.8 51.5,9.5 46.4,10.8 48.2,15.5 43.8,12.2 41.5,16.5 40.6,11.4 35.8,13 39,8.8 34.8,6.5 40.2,6.2"
        fill="#ed4163"
      />
      {/* Inner gold star */}
      <polygon
        points="43,3.5 44.2,6.8 47.6,6.8 44.9,8.9 45.9,12.2 43,10.2 40.1,12.2 41.1,8.9 38.4,6.8 41.8,6.8"
        fill="#ffc000"
      />
      <circle cx="43" cy="8" r="2.1" fill="#ffffff" />
    </svg>
  );
};

/**
 * Custom triangular peg-pyramid SVG icon for Stake Originals Plinko.
 */
export const PlinkoGameIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 16,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="10" cy="3.5" r="1.6" />
    <circle cx="7.4" cy="7.8" r="1.6" />
    <circle cx="12.6" cy="7.8" r="1.6" />
    <circle cx="4.8" cy="12.1" r="1.6" />
    <circle cx="10" cy="12.1" r="1.6" />
    <circle cx="15.2" cy="12.1" r="1.6" />
    <rect x="2.2" y="15.5" width="3.2" height="2.4" rx="0.8" opacity="0.9" />
    <rect x="6.3" y="15.5" width="3.2" height="2.4" rx="0.8" opacity="0.7" />
    <rect x="10.5" y="15.5" width="3.2" height="2.4" rx="0.8" opacity="0.7" />
    <rect x="14.6" y="15.5" width="3.2" height="2.4" rx="0.8" opacity="0.9" />
  </svg>
);

/**
 * Custom spiked naval-mine SVG icon for Stake Originals Mines.
 */
export const MinesGameIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 16,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
    <path
      d="M10 1.8v2.4M10 15.8v2.4M1.8 10h2.4M15.8 10h2.4M4.2 4.2l1.7 1.7M14.1 14.1l1.7 1.7M15.8 4.2l-1.7 1.7M5.9 14.1l-1.7 1.7"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <circle cx="10" cy="10" r="4.8" />
    <circle cx="8.7" cy="8.7" r="1.2" fill="#0f212e" opacity="0.55" />
  </svg>
);

/**
 * Compact Stake Mobile Wallet Icon (for ultra-narrow viewports < 360px).
 */
export const WalletSvgIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="2" y="4.5" width="16" height="11.5" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M13 10.2h5v2.6h-5a1.3 1.3 0 0 1 0-2.6Z" fill="currentColor" />
    <path d="M4.5 4.5V3.7A1.7 1.7 0 0 1 6.2 2h7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/**
 * Mobile Bottom Tab Icons (exact Stake mobile tab bar geometry: Browse, Casino, Bets, Sports, Chat).
 */
export const BrowseTabSvg: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <path d="M3 5.5h7M3 10.5h5M3 15.5h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="14.5" cy="10.5" r="4" stroke="currentColor" strokeWidth="2" />
    <path d="M17.5 13.5 20 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const CasinoTabSvg: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <rect
      x="6.5"
      y="3.5"
      width="11"
      height="14.5"
      rx="2"
      transform="rotate(9 6.5 3.5)"
      fill="currentColor"
    />
    <rect
      x="3.2"
      y="5.5"
      width="9"
      height="12.5"
      rx="1.8"
      transform="rotate(-12 3.2 5.5)"
      fill="currentColor"
      opacity="0.45"
    />
    <path d="M12.2 8.8c0 0 2.1 1.7 2.1 3a1.4 1.4 0 0 1-2.1 1.2 1.4 1.4 0 0 1-2.1-1.2c0-1.3 2.1-3 2.1-3Z" fill="#1a2c38" />
  </svg>
);

export const BetsTabSvg: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <rect x="4" y="3" width="14" height="16" rx="2.2" stroke="currentColor" strokeWidth="1.9" />
    <path d="M7.5 8h7M7.5 11.5h7M7.5 15h4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const SportsTabSvg: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <circle cx="11" cy="11" r="8" stroke="currentColor" strokeWidth="1.9" />
    <path d="M3.4 11h15.2M11 3v16M5.4 5.6c2.4 2.2 2.4 8.6 0 10.8M16.6 5.6c-2.4 2.2-2.4 8.6 0 10.8" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const ChatTabSvg: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <path
      d="M4 5.5A2.5 2.5 0 0 1 6.5 3h9A2.5 2.5 0 0 1 18 5.5v7A2.5 2.5 0 0 1 15.5 15H9.6L5.5 18.5V15H6.5A2.5 2.5 0 0 1 4 12.5v-7Z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <circle cx="8.5" cy="9" r="1.1" fill="currentColor" />
    <circle cx="11" cy="9" r="1.1" fill="currentColor" />
    <circle cx="13.5" cy="9" r="1.1" fill="currentColor" />
  </svg>
);

/**
 * Stake Ghost/Hidden Player Incognito Hat + Sunglasses SVG (matches Stake Crash & Live Bets).
 */
export const IncognitoHatSvg: React.FC<{ size?: number; className?: string }> = ({
  size = 13,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M5.4 8.2 6.8 3.6a1.1 1.1 0 0 1 1.4-.7l1.8.55 1.8-.55a1.1 1.1 0 0 1 1.4.7l1.4 4.6H5.4Z" />
    <rect x="2.2" y="8.8" width="15.6" height="1.9" rx="0.95" />
    <circle cx="6.7" cy="14" r="2.35" />
    <circle cx="13.3" cy="14" r="2.35" />
    <path d="M8.8 13.7h2.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);
