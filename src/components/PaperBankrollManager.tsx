import React, { useEffect, useState } from 'react';
import { ArrowUp, Coins, History, RotateCcw, Sliders } from 'lucide-react';
import {
  CURRENCIES,
  CURRENCY_LIST,
  CurrencyCode,
  formatMoney,
  formatMoneyNumber,
  roundCurrency,
} from '../engine/plinkoMath';
import { CurrencyBadgeSvg } from './StakeIcons';

export interface BankrollAuditEntry {
  id: string;
  time: string;
  action: string;
  resultingBalance: number;
  currency: CurrencyCode;
}

export type SimulationMathMode = 'fair' | 'retention';

interface PaperBankrollManagerProps {
  balance: number;
  currency: CurrencyCode;
  auditLog: BankrollAuditEntry[];
  autoResetProfitOnTopUp: boolean;
  simulateLiveBets: boolean;
  mathMode: SimulationMathMode;
  onSetExactBalance: (amount: number, actionLabel: string) => void;
  onQuickAddBalance: (delta: number) => void;
  onCurrencyChange: (next: CurrencyCode) => void;
  onResetProfit: () => void;
  onToggleAutoResetProfit: (val: boolean) => void;
  onToggleSimulateLiveBets: (val: boolean) => void;
  onMathModeChange: (mode: SimulationMathMode) => void;
  onScrollBackToTop: () => void;
}

export const PaperBankrollManager: React.FC<PaperBankrollManagerProps> = ({
  balance,
  currency,
  auditLog,
  autoResetProfitOnTopUp,
  simulateLiveBets,
  mathMode,
  onSetExactBalance,
  onQuickAddBalance,
  onCurrencyChange,
  onResetProfit,
  onToggleAutoResetProfit,
  onToggleSimulateLiveBets,
  onMathModeChange,
  onScrollBackToTop,
}) => {
  const cfg = CURRENCIES[currency];
  const [exactInput, setExactInput] = useState<string>(balance.toFixed(cfg.decimals));

  useEffect(() => {
    setExactInput(balance.toFixed(cfg.decimals));
  }, [balance, cfg.decimals]);

  const presets =
    currency === 'BTC'
      ? [
          { label: 'Reset to 0.1 BTC', amount: 0.1 },
          { label: 'Reset to 1 BTC', amount: 1 },
          { label: 'High Roller 25 BTC', amount: 25 },
        ]
      : currency === 'ETH'
        ? [
            { label: 'Reset to 1 ETH', amount: 1 },
            { label: 'Reset to 10 ETH', amount: 10 },
            { label: 'High Roller 250 ETH', amount: 250 },
          ]
        : [
            { label: `Reset to ${cfg.symbol}1,000`, amount: 1000 },
            { label: `Reset to ${cfg.symbol}10,000`, amount: 10000 },
            { label: `High Roller ${cfg.symbol}1,000,000`, amount: 1000000 },
          ];

  const handleApplyExact = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(exactInput);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(999999999.99, roundCurrency(parsed, cfg.decimals)));
    onSetExactBalance(clamped, `Manual Set (${formatMoney(clamped, currency)})`);
  };

  return (
    <section
      id="paperMoneyManager"
      className="bankroll-manager-section"
      aria-label="Paper Money Bankroll and Sandbox Controls"
    >
      <div className="bankroll-manager-card">
        {/* Header Bar */}
        <div className="bankroll-header">
          <div className="bankroll-title-group">
            <div className="bankroll-title-row">
              <Coins size={20} className="text-emerald" />
              <h2>Paper Money Bankroll &amp; Sandbox Controls</h2>
              <span className="sandbox-pill-badge">VIRTUAL CURRENCY • NO REAL MONEY</span>
            </div>
            <p className="bankroll-subtitle">
              Edit your virtual balance to any exact figure, switch display currencies, inspect your paper-money audit ledger, or return to the pure 1:1 Stake view.
            </p>
          </div>
          <button
            type="button"
            className="scroll-top-cta"
            onClick={onScrollBackToTop}
          >
            <ArrowUp size={16} />
            <span>Scroll Back to Stake View</span>
          </button>
        </div>

        {/* Main 2-Column Grid */}
        <div className="bankroll-grid">
          {/* Left Column: Exact Balance Editor + Quick Top-Ups + Presets */}
          <div className="bankroll-module">
            <div className="bankroll-live-balance-box">
              <span className="bankroll-label">Current Paper Balance</span>
              <div className="bankroll-big-amount mono-val">
                <CurrencyBadgeSvg currency={currency} size={26} />
                <span>{formatMoney(balance, currency)}</span>
              </div>
            </div>

            <form className="bankroll-exact-form" onSubmit={handleApplyExact}>
              <label htmlFor="exact-balance-input" className="bankroll-label">
                Set Exact Balance (0.00 – 999,999,999.99)
              </label>
              <div className="bankroll-exact-row">
                <div className="stake-bet-input-wrap standalone-input bankroll-input-wrap">
                  <input
                    id="exact-balance-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="999999999.99"
                    step="any"
                    value={exactInput}
                    onChange={(e) => setExactInput(e.target.value)}
                  />
                  <CurrencyBadgeSvg currency={currency} size={16} />
                </div>
                <button type="submit" className="bankroll-apply-btn">
                  Set Exact Balance
                </button>
              </div>
            </form>

            <div className="bankroll-chip-section">
              <span className="bankroll-label">Quick Top-Up Chips</span>
              <div className="bankroll-chips-grid">
                {cfg.quickAdds.map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    className="bankroll-chip-btn"
                    onClick={() => onQuickAddBalance(delta)}
                  >
                    +{cfg.symbol}
                    {delta >= 1 ? delta.toLocaleString('en-US') : delta}
                  </button>
                ))}
              </div>
            </div>

            <div className="bankroll-chip-section">
              <span className="bankroll-label">Preset Bankroll Resets</span>
              <div className="bankroll-presets-row">
                {presets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="bankroll-preset-btn"
                    onClick={() => onSetExactBalance(p.amount, p.label)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Currency Selector Cards + Session Controls + Audit Log */}
          <div className="bankroll-right-stack">
            {/* 5 Display Currencies */}
            <div className="bankroll-module">
              <span className="bankroll-label">Display Currency</span>
              <div className="currency-cards-grid">
                {CURRENCY_LIST.map((code) => {
                  const item = CURRENCIES[code];
                  const active = code === currency;
                  return (
                    <button
                      key={code}
                      type="button"
                      className={`currency-card-btn ${active ? 'active' : ''}`}
                      onClick={() => onCurrencyChange(code)}
                    >
                      <CurrencyBadgeSvg currency={code} size={20} />
                      <div className="currency-card-meta">
                        <strong>{item.code}</strong>
                        <span>
                          {item.symbol} · {item.decimals} dec
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sandbox & Session Controls */}
            <div className="bankroll-module bankroll-prefs-module">
              <div className="bankroll-module-head">
                <Sliders size={14} className="text-secondary" />
                <span className="bankroll-label">Sandbox &amp; Profit Preferences</span>
              </div>

              <div className="bankroll-prefs-row">
                <button
                  type="button"
                  className="bankroll-secondary-btn"
                  onClick={onResetProfit}
                >
                  <RotateCcw size={13} />
                  <span>Reset Session Profit</span>
                </button>

                <label className="bankroll-checkbox">
                  <input
                    type="checkbox"
                    checked={autoResetProfitOnTopUp}
                    onChange={(e) => onToggleAutoResetProfit(e.target.checked)}
                  />
                  <span>Auto-reset profit on top-up</span>
                </label>

                <label className="bankroll-checkbox">
                  <input
                    type="checkbox"
                    checked={simulateLiveBets}
                    onChange={(e) => onToggleSimulateLiveBets(e.target.checked)}
                  />
                  <span>Simulate Live Bets</span>
                </label>
              </div>

              <div className="bankroll-math-row">
                <span className="bankroll-label">Simulation Math Engine:</span>
                <div className="bankroll-math-pills">
                  <button
                    type="button"
                    className={`bankroll-math-pill ${mathMode === 'fair' ? 'active' : ''}`}
                    onClick={() => onMathModeChange('fair')}
                  >
                    Stake 99% Provably Fair
                  </button>
                  <button
                    type="button"
                    className={`bankroll-math-pill ${mathMode === 'retention' ? 'active' : ''}`}
                    onClick={() => onMathModeChange('retention')}
                  >
                    House Retention Sim
                  </button>
                </div>
              </div>
            </div>

            {/* Paper Money Audit Log */}
            <div className="bankroll-module bankroll-audit-module">
              <div className="bankroll-module-head">
                <History size={14} className="text-secondary" />
                <span className="bankroll-label">Paper Money Audit Log</span>
                <span className="bankroll-audit-count">{auditLog.length} entries</span>
              </div>
              <div className="bankroll-audit-list">
                {auditLog.length === 0 ? (
                  <div className="bankroll-audit-empty">
                    No manual paper-money adjustments yet.
                  </div>
                ) : (
                  auditLog.map((entry) => (
                    <div key={entry.id} className="bankroll-audit-row">
                      <span className="audit-time mono-val">{entry.time}</span>
                      <span className="audit-action">{entry.action}</span>
                      <span className="audit-bal mono-val">
                        {formatMoneyNumber(entry.resultingBalance, entry.currency)} {entry.currency}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
