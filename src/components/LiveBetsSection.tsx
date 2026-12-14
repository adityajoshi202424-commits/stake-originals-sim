import React, { useState } from 'react';
import {
  Dice5,
  Flame,
  LayoutGrid,
  ShieldCheck,
  Spade,
  Target,
  TrendingUp,
} from 'lucide-react';
import { CurrencyCode, formatMoneyNumber } from '../engine/plinkoMath';
import { KenoRisk } from '../engine/originalsMath';
import { CurrencyBadgeSvg, MinesGameIcon, PlinkoGameIcon, StakeWordmarkSvg } from './StakeIcons';
import { StakeGameDisplayName, StakeGameId } from './games/sharedTypes';

export interface LiveBetRow {
  id: string;
  game: StakeGameDisplayName;
  user: string;
  isMe: boolean;
  time: string;
  betAmount: number;
  multiplier: number;
  payout: number;
  currency: CurrencyCode;
  minesSnapshot?: {
    mines: number;
    mineTiles: number[];
    revealedSafeTiles: number[];
    explodedTile: number | null;
  };
  kenoSnapshot?: {
    risk: KenoRisk;
    selected: number[];
    drawn: number[];
  };
}

interface LiveBetsSectionProps {
  allBets: LiveBetRow[];
  myBets: LiveBetRow[];
  onSelectGame: (game: StakeGameId) => void;
  onInspectBet: (row: LiveBetRow) => void;
  onOpenFairness: () => void;
  onScrollToBankroll: () => void;
}

function gameDisplayToId(name: StakeGameDisplayName): StakeGameId {
  return name.toLowerCase() as StakeGameId;
}

const GameRowIcon: React.FC<{ game: StakeGameDisplayName }> = ({ game }) => {
  switch (game) {
    case 'Plinko':
      return <PlinkoGameIcon size={15} className="live-bet-game-icon" />;
    case 'Mines':
      return <MinesGameIcon size={15} className="live-bet-game-icon" />;
    case 'Crash':
      return <TrendingUp size={14} className="live-bet-game-icon" />;
    case 'Dice':
      return <Dice5 size={14} className="live-bet-game-icon" />;
    case 'Limbo':
      return <Target size={14} className="live-bet-game-icon" />;
    case 'Keno':
      return <LayoutGrid size={14} className="live-bet-game-icon" />;
    case 'Wheel':
      return <Flame size={14} className="live-bet-game-icon" />;
    case 'Blackjack':
      return <Spade size={14} className="live-bet-game-icon" />;
  }
};

export const LiveBetsSection: React.FC<LiveBetsSectionProps> = ({
  allBets,
  myBets,
  onSelectGame,
  onInspectBet,
  onOpenFairness,
  onScrollToBankroll,
}) => {
  const [tab, setTab] = useState<'all' | 'my' | 'high'>('all');

  const rows =
    tab === 'my'
      ? myBets
      : tab === 'high'
        ? allBets.filter((b) => b.betAmount >= 50 || b.payout >= 150 || b.multiplier >= 5)
        : allBets;

  return (
    <>
      <section className="stake-live-bets" id="live-bets">
        <div className="live-bets-toolbar">
          <div className="live-bets-tabs" role="tablist" aria-label="Live Bets Feed">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              className={`live-bets-tab ${tab === 'all' ? 'active' : ''}`}
              onClick={() => setTab('all')}
            >
              All Bets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'my'}
              className={`live-bets-tab ${tab === 'my' ? 'active' : ''}`}
              onClick={() => setTab('my')}
            >
              My Bets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'high'}
              className={`live-bets-tab ${tab === 'high' ? 'active' : ''}`}
              onClick={() => setTab('high')}
            >
              High Rollers
            </button>
          </div>
          <span className="live-bets-live-pill">
            <span className="live-pulse-dot" />
            Live Feed
          </span>
        </div>

        <div className="live-bets-table-wrap">
          <table className="live-bets-table">
            <thead>
              <tr>
                <th>Game</th>
                <th>User</th>
                <th className="col-hide-sm">Time</th>
                <th className="col-right">Bet Amount</th>
                <th className="col-right">Multiplier</th>
                <th className="col-right">Payout</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="live-bets-empty">
                    {tab === 'my'
                      ? 'Place a bet in any Stake Original to see your bets here.'
                      : 'Waiting for high-roller bets...'}
                  </td>
                </tr>
              ) : (
                rows.slice(0, 14).map((row) => {
                  const isWin = row.multiplier >= 1 && row.payout > 0;
                  return (
                    <tr
                      key={row.id}
                      className={`live-bet-clickable-row ${row.isMe ? 'is-user-row' : ''}`}
                      onClick={() => onInspectBet(row)}
                    >
                      <td>
                        <button
                          type="button"
                          className="live-bet-game-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectGame(gameDisplayToId(row.game));
                          }}
                        >
                          <GameRowIcon game={row.game} />
                          <span>{row.game}</span>
                        </button>
                      </td>
                      <td>
                        <span className={row.isMe ? 'live-bet-me' : 'live-bet-user'}>
                          {row.user}
                        </span>
                      </td>
                      <td className="col-hide-sm mono-val muted-cell">{row.time}</td>
                      <td className="col-right mono-val">
                        <span className="cell-money">
                          <span>{formatMoneyNumber(row.betAmount, row.currency)}</span>
                          <CurrencyBadgeSvg currency={row.currency} size={14} />
                        </span>
                      </td>
                      <td className="col-right mono-val">
                        <span className={isWin ? 'text-primary-bold' : 'muted-cell'}>
                          {row.multiplier.toFixed(2)}×
                        </span>
                      </td>
                      <td className="col-right mono-val">
                        <span className={`cell-money ${isWin ? 'text-emerald-bold' : 'muted-cell'}`}>
                          <span>
                            {row.payout > 0
                              ? formatMoneyNumber(row.payout, row.currency)
                              : `-${formatMoneyNumber(row.betAmount, row.currency)}`}
                          </span>
                          <CurrencyBadgeSvg currency={row.currency} size={14} />
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="stake-site-footer">
        <div className="stake-site-footer-inner">
          <div className="stake-footer-columns">
            <div className="stake-footer-col">
              <h4>Originals</h4>
              <button type="button" onClick={() => onSelectGame('crash')}>Crash</button>
              <button type="button" onClick={() => onSelectGame('dice')}>Dice</button>
              <button type="button" onClick={() => onSelectGame('limbo')}>Limbo</button>
              <button type="button" onClick={() => onSelectGame('keno')}>Keno</button>
            </div>
            <div className="stake-footer-col">
              <h4>More Originals</h4>
              <button type="button" onClick={() => onSelectGame('wheel')}>Wheel</button>
              <button type="button" onClick={() => onSelectGame('blackjack')}>Blackjack</button>
              <button type="button" onClick={() => onSelectGame('plinko')}>Plinko</button>
              <button type="button" onClick={() => onSelectGame('mines')}>Mines</button>
            </div>
            <div className="stake-footer-col">
              <h4>Support</h4>
              <button type="button" onClick={onOpenFairness}>Fairness</button>
              <span>Help Center</span>
              <span>Live Support</span>
              <span>Gamble Aware</span>
            </div>
            <div className="stake-footer-col">
              <h4>About Us</h4>
              <span>VIP Club</span>
              <span>Affiliate</span>
              <span>Privacy Policy</span>
              <span>Terms of Service</span>
            </div>
            <div className="stake-footer-col">
              <h4>Currencies</h4>
              <button type="button" onClick={onScrollToBankroll}>Paper Bankroll</button>
              <span>USD · INR · USDT</span>
              <span>BTC · ETH</span>
            </div>
          </div>

          <div className="stake-footer-bottom">
            <div className="stake-footer-brand">
              <StakeWordmarkSvg height={24} color="#b1bad3" />
              <span className="stake-footer-copy">
                © {new Date().getFullYear()} Stake Originals Suite · 8 Provably Fair Games.
              </span>
            </div>
            <div className="stake-footer-seals">
              <span className="stake-seal-pill">18+</span>
              <button type="button" className="stake-seal-pill seal-fair" onClick={onOpenFairness}>
                <ShieldCheck size={14} className="text-emerald" />
                <span>Provably Fair · 99% RTP</span>
              </button>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
};
