import React, { useState } from 'react';
import { Dice5, Flame, LayoutGrid, Send, Spade, Target, TrendingUp, X } from 'lucide-react';
import { pickRandomUsername } from '../engine/usernames';
import {
  BetsTabSvg,
  BrowseTabSvg,
  CasinoTabSvg,
  ChatTabSvg,
  MinesGameIcon,
  PlinkoGameIcon,
  SportsTabSvg,
} from './StakeIcons';
import { StakeGameId } from './games/sharedTypes';

export type MobileNavTab = 'browse' | 'casino' | 'bets' | 'sports' | 'chat';

interface MobileBottomNavProps {
  activeTab: MobileNavTab;
  onSelectBrowse: () => void;
  onSelectCasino: () => void;
  onSelectBets: () => void;
  onSelectSports: () => void;
  onSelectChat: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectBrowse,
  onSelectCasino,
  onSelectBets,
  onSelectSports,
  onSelectChat,
}) => (
  <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
    <button
      type="button"
      className={`mobile-tab-btn ${activeTab === 'browse' ? 'active' : ''}`}
      onClick={onSelectBrowse}
    >
      <BrowseTabSvg />
      <span>Browse</span>
    </button>
    <button
      type="button"
      className={`mobile-tab-btn ${activeTab === 'casino' ? 'active' : ''}`}
      onClick={onSelectCasino}
    >
      <CasinoTabSvg />
      <span>Casino</span>
    </button>
    <button
      type="button"
      className={`mobile-tab-btn ${activeTab === 'bets' ? 'active' : ''}`}
      onClick={onSelectBets}
    >
      <BetsTabSvg />
      <span>Bets</span>
    </button>
    <button
      type="button"
      className={`mobile-tab-btn ${activeTab === 'sports' ? 'active' : ''}`}
      onClick={onSelectSports}
    >
      <SportsTabSvg />
      <span>Sports</span>
    </button>
    <button
      type="button"
      className={`mobile-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
      onClick={onSelectChat}
    >
      <span className="mobile-tab-icon-wrap">
        <ChatTabSvg />
        <span className="mobile-chat-live-dot" />
      </span>
      <span>Chat</span>
    </button>
  </nav>
);

interface ChatMsg {
  id: string;
  user: string;
  vip: string;
  text: string;
  isRain?: boolean;
}

const INITIAL_CHAT: ChatMsg[] = [
  { id: 'c1', user: 'Plinko1000x', vip: 'Platinum IV', text: 'Just hit 130× on 16-row High Plinko!!' },
  { id: 'c2', user: 'StakeRainBot', vip: 'Rain', text: 'Rain Drop: +$500 virtual rain distributed to active players!', isRain: true },
  { id: 'c3', user: 'Gourav50104', vip: 'Gold', text: 'Crash just ran to 15.43× and I cashed at 12×!' },
  { id: 'c4', user: 'KenoGod88', vip: 'Diamond', text: '800× Keno High risk hit 8/9 gems!!' },
  { id: 'c5', user: 'BlackJack21x', vip: 'Silver', text: 'Split Aces and doubled down for 21 on both hands!' },
  { id: 'c6', user: 'DiceSniper', vip: 'Bronze', text: 'Roll Over 93.00 Martingale printing right now' },
];

export const MobileChatSheet: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const [messages, setMessages] = useState<ChatMsg[]>(INITIAL_CHAT);
  const [draft, setDraft] = useState('');

  if (!open) return null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    setMessages((prev) => [
      ...prev.slice(-24),
      {
        id: `me-${Date.now()}`,
        user: 'You',
        vip: 'VIP',
        text: clean,
      },
      {
        id: `reply-${Date.now()}`,
        user: pickRandomUsername(),
        vip: 'Gold',
        text: 'GL!! Sending green vibes 🔥',
      },
    ]);
    setDraft('');
  };

  return (
    <div
      className="stake-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Live Community Chat"
    >
      <div className="stake-modal-card mobile-chat-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-drag-pill" aria-hidden="true" />
        <div className="stake-modal-header">
          <div className="stake-modal-title">
            <span className="live-pulse-dot" />
            <h3>Stake: English Chat</h3>
          </div>
          <button type="button" className="stake-modal-close" onClick={onClose} aria-label="Close Chat">
            <X size={18} />
          </button>
        </div>
        <div className="chat-messages-list">
          {messages.map((m) => (
            <div key={m.id} className={`chat-msg-row ${m.isRain ? 'is-rain' : ''}`}>
              <span className="chat-vip-tag">{m.vip}</span>
              <strong className={m.user === 'You' ? 'text-emerald' : ''}>{m.user}:</strong>{' '}
              <span>{m.text}</span>
            </div>
          ))}
        </div>
        <form className="chat-input-form" onSubmit={handleSend}>
          <input
            type="text"
            className="pf-text-input chat-text-input"
            placeholder="Type your message..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="chat-send-btn" aria-label="Send message">
            <Send size={16} />
          </button>
        </form>
      </div>
    </div>
  );
};

const ALL_ORIGINALS_META: {
  id: StakeGameId;
  name: string;
  desc: string;
  icon: React.FC<{ size?: number; className?: string }>;
}[] = [
  { id: 'crash', name: 'Crash', desc: 'Live exponential curve · Auto cashout & roster', icon: TrendingUp },
  { id: 'dice', name: 'Dice', desc: '0–100 slider · Roll Over/Under · Exact 99% RTP', icon: Dice5 },
  { id: 'limbo', name: 'Limbo', desc: 'Up to 1,000,000× target multiplier', icon: Target },
  { id: 'keno', name: 'Keno', desc: '8×5 grid · 4 risks · 10-ball emerald draw', icon: LayoutGrid },
  { id: 'wheel', name: 'Wheel', desc: '15 exact 99% RTP rings · 10–50 segments', icon: Flame },
  { id: 'blackjack', name: 'Blackjack', desc: '3:2 natural · 2:1 Insurance · Split & Double', icon: Spade },
  { id: 'plinko', name: 'Plinko', desc: '36 paytables (8–16 rows) · Up to 10,000×', icon: PlinkoGameIcon },
  { id: 'mines', name: 'Mines', desc: '5×5 grid · 1–24 mines · Manual & Auto', icon: MinesGameIcon },
];

export const MobileQuickSwitcherSheet: React.FC<{
  open: boolean;
  activeGame: StakeGameId;
  onSelectGame: (game: StakeGameId) => void;
  onClose: () => void;
}> = ({ open, activeGame, onSelectGame, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="stake-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Switch Stake Original Game"
    >
      <div className="stake-modal-card quick-switch-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-drag-pill" aria-hidden="true" />
        <div className="stake-modal-header">
          <div className="stake-modal-title">
            <h3>All 8 Stake Originals</h3>
          </div>
          <button type="button" className="stake-modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="stake-modal-body quick-switch-body">
          {ALL_ORIGINALS_META.map((g) => {
            const Icon = g.icon;
            return (
              <button
                key={g.id}
                type="button"
                className={`quick-game-card ${activeGame === g.id ? 'active' : ''}`}
                onClick={() => {
                  onSelectGame(g.id);
                  onClose();
                }}
              >
                <Icon size={20} className="text-emerald" />
                <div>
                  <strong>{g.name}</strong>
                  <span>{g.desc}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
