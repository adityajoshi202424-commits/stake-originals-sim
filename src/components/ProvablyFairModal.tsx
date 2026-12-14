import React, { useMemo, useState } from 'react';
import { Check, Copy, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  formatMultiplier,
  getBucketColor,
  getMultipliers,
  RISK_OPTIONS,
  RiskLevel,
  ROW_OPTIONS,
  RowCount,
} from '../engine/plinkoMath';
import { MINE_COUNT_OPTIONS } from '../engine/minesMath';
import {
  generateRandomSeed,
  generateStakeMinesPositions,
  generateStakePlinkoOutcome,
  sha256Hex,
} from '../engine/provablyFair';
import {
  generateStakeBlackjackDeck,
  generateStakeCrashPoint,
  generateStakeDiceRoll,
  generateStakeKenoDraw,
  generateStakeLimboOutcome,
  generateStakeWheelSpin,
  WHEEL_RISKS,
  WHEEL_SEGMENT_OPTIONS,
  WheelRisk,
  WheelSegmentsCount,
} from '../engine/originalsMath';
import { MinesBombSvg, MinesGemSvg } from './StakeIcons';
import { StakeGameId } from './games/sharedTypes';

export interface ProvablyFairSeedsState {
  serverSeed: string;
  nextServerSeed?: string;
  clientSeed: string;
  nonce: number;
  previousServerSeed: string | null;
  previousClientSeed: string | null;
  previousNonce: number;
}

interface ProvablyFairModalProps {
  open: boolean;
  activeGame: StakeGameId;
  seeds: ProvablyFairSeedsState;
  defaultRows: RowCount;
  defaultRisk: RiskLevel;
  defaultMines: number;
  onRotateWithNewClientSeed: (newClientSeed: string) => void;
  onClose: () => void;
}

export const ProvablyFairModal: React.FC<ProvablyFairModalProps> = ({
  open,
  activeGame,
  seeds,
  defaultRows,
  defaultRisk,
  defaultMines,
  onRotateWithNewClientSeed,
  onClose,
}) => {
  const [tab, setTab] = useState<'seeds' | 'verify'>('seeds');
  const [newClientSeedInput, setNewClientSeedInput] = useState(() => generateRandomSeed(8));
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Verify tab local state
  const [verifyGame, setVerifyGame] = useState<StakeGameId>(activeGame);
  const [vClientSeed, setVClientSeed] = useState(seeds.previousClientSeed ?? seeds.clientSeed);
  const [vServerSeed, setVServerSeed] = useState(seeds.previousServerSeed ?? seeds.serverSeed);
  const [vNonce, setVNonce] = useState<number>(Math.max(0, seeds.nonce - 1));
  const [vRows, setVRows] = useState<RowCount>(defaultRows);
  const [vRisk, setVRisk] = useState<RiskLevel>(defaultRisk);
  const [vMines, setVMines] = useState<number>(defaultMines);
  const [vWheelRisk, setVWheelRisk] = useState<WheelRisk>('medium');
  const [vWheelSegs, setVWheelSegs] = useState<WheelSegmentsCount>(30);

  const serverSeedHash = useMemo(() => sha256Hex(seeds.serverSeed), [seeds.serverSeed]);
  const nextServerSeedHash = useMemo(
    () => sha256Hex(seeds.nextServerSeed ?? `${seeds.serverSeed}:next`),
    [seeds.nextServerSeed, seeds.serverSeed]
  );

  const seedTuple = useMemo(
    () => ({
      serverSeed: vServerSeed || 'demo',
      clientSeed: vClientSeed || 'demo',
      nonce: Math.max(0, Math.floor(vNonce || 0)),
    }),
    [vServerSeed, vClientSeed, vNonce]
  );

  const plinkoVerification = useMemo(() => {
    if (verifyGame !== 'plinko') return null;
    return generateStakePlinkoOutcome({
      ...seedTuple,
      rows: vRows,
      risk: vRisk,
      betAmount: 1,
    });
  }, [verifyGame, seedTuple, vRows, vRisk]);

  const minesVerification = useMemo(() => {
    if (verifyGame !== 'mines') return null;
    return generateStakeMinesPositions({ ...seedTuple, mineCount: vMines });
  }, [verifyGame, seedTuple, vMines]);

  const crashVerification = useMemo(
    () => (verifyGame === 'crash' ? generateStakeCrashPoint(seedTuple) : null),
    [verifyGame, seedTuple]
  );

  const diceVerification = useMemo(
    () => (verifyGame === 'dice' ? generateStakeDiceRoll(seedTuple) : null),
    [verifyGame, seedTuple]
  );

  const limboVerification = useMemo(
    () => (verifyGame === 'limbo' ? generateStakeLimboOutcome(seedTuple) : null),
    [verifyGame, seedTuple]
  );

  const kenoVerification = useMemo(
    () => (verifyGame === 'keno' ? new Set(generateStakeKenoDraw(seedTuple)) : null),
    [verifyGame, seedTuple]
  );

  const wheelVerification = useMemo(
    () => (verifyGame === 'wheel' ? generateStakeWheelSpin(seedTuple, vWheelRisk, vWheelSegs) : null),
    [verifyGame, seedTuple, vWheelRisk, vWheelSegs]
  );

  const bjVerification = useMemo(
    () => (verifyGame === 'blackjack' ? generateStakeBlackjackDeck(seedTuple, 6) : null),
    [verifyGame, seedTuple]
  );

  if (!open) return null;

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedField(label);
    window.setTimeout(() => setCopiedField((prev) => (prev === label ? null : prev)), 1400);
  };

  const handleLoadPreviousForVerify = () => {
    if (!seeds.previousServerSeed) return;
    setVServerSeed(seeds.previousServerSeed);
    setVClientSeed(seeds.previousClientSeed ?? seeds.clientSeed);
    setVNonce(Math.max(0, seeds.previousNonce - 1));
    setVerifyGame(activeGame);
    setTab('verify');
  };

  return (
    <div
      className="stake-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Provably Fair"
    >
      <div className="stake-modal-card pf-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-drag-pill" aria-hidden="true" />
        <div className="stake-modal-header">
          <div className="stake-modal-title">
            <ShieldCheck size={18} className="text-emerald" />
            <h3>Fairness</h3>
          </div>
          <button type="button" className="stake-modal-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="pf-tabs-bar">
          <div className="stake-mode-toggle pf-mode-toggle">
            <button
              type="button"
              className={`stake-mode-btn ${tab === 'seeds' ? 'active' : ''}`}
              onClick={() => setTab('seeds')}
            >
              Seeds
            </button>
            <button
              type="button"
              className={`stake-mode-btn ${tab === 'verify' ? 'active' : ''}`}
              onClick={() => {
                setVerifyGame(activeGame);
                setTab('verify');
              }}
            >
              Verify
            </button>
          </div>
        </div>

        <div className="stake-modal-body">
          {tab === 'seeds' ? (
            <div className="pf-stack">
              {/* Active Client Seed */}
              <div className="stake-field">
                <div className="stake-field-label">
                  <label>Active Client Seed</label>
                </div>
                <div className="pf-readonly-row">
                  <code className="mono-val">{seeds.clientSeed}</code>
                  <button
                    type="button"
                    className="pf-inline-btn"
                    onClick={() => handleCopy('activeClient', seeds.clientSeed)}
                    title="Copy active client seed"
                  >
                    {copiedField === 'activeClient' ? (
                      <Check size={14} className="text-emerald" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                </div>
              </div>

              {/* Active Server Seed (Hashed) */}
              <div className="stake-field">
                <div className="stake-field-label">
                  <label>Active Server Seed (Hashed)</label>
                </div>
                <div className="pf-readonly-row">
                  <code className="mono-val">{serverSeedHash}</code>
                  <button
                    type="button"
                    className="pf-inline-btn"
                    onClick={() => handleCopy('hash', serverSeedHash)}
                    title="Copy SHA-256 hash"
                  >
                    {copiedField === 'hash' ? (
                      <Check size={14} className="text-emerald" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                </div>
              </div>

              {/* Total games with pair (Nonce) */}
              <div className="stake-field">
                <div className="stake-field-label">
                  <label>Total games with pair</label>
                </div>
                <div className="pf-readonly-row">
                  <strong className="mono-val">{seeds.nonce}</strong>
                </div>
              </div>

              {/* Rotate Seed Pair Section (matches pc_ref_15.png) */}
              <div className="pf-rotate-section">
                <div className="pf-rotate-heading">Rotate Seed Pair</div>
                <div className="stake-field">
                  <div className="stake-field-label">
                    <label htmlFor="pf-new-client-seed">New Client Seed</label>
                  </div>
                  <div className="pf-input-action-row">
                    <input
                      id="pf-new-client-seed"
                      type="text"
                      className="pf-text-input mono-val"
                      value={newClientSeedInput}
                      onChange={(e) => setNewClientSeedInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="pf-inline-btn"
                      onClick={() => setNewClientSeedInput(generateRandomSeed(8))}
                      title="Generate random client seed"
                    >
                      <RefreshCw size={14} />
                    </button>
                    <button
                      type="button"
                      className="pf-save-btn"
                      onClick={() => {
                        const clean = newClientSeedInput.trim() || generateRandomSeed(8);
                        onRotateWithNewClientSeed(clean);
                        setNewClientSeedInput(generateRandomSeed(8));
                      }}
                    >
                      Change
                    </button>
                  </div>
                </div>

                <div className="stake-field">
                  <div className="stake-field-label">
                    <label>Next Server Seed (Hashed)</label>
                  </div>
                  <div className="pf-readonly-row">
                    <code className="mono-val">{nextServerSeedHash}</code>
                    <button
                      type="button"
                      className="pf-inline-btn"
                      onClick={() => handleCopy('nextHash', nextServerSeedHash)}
                      title="Copy next server seed hash"
                    >
                      {copiedField === 'nextHash' ? (
                        <Check size={14} className="text-emerald" />
                      ) : (
                        <Copy size={14} />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {seeds.previousServerSeed && (
                <div className="pf-revealed-box">
                  <div className="pf-revealed-head">
                    <span>Previous Server Seed (Unhashed &amp; Verifiable)</span>
                    <button
                      type="button"
                      className="pf-verify-link"
                      onClick={handleLoadPreviousForVerify}
                    >
                      Load in Verify →
                    </button>
                  </div>
                  <div className="pf-readonly-row">
                    <code className="mono-val">{seeds.previousServerSeed}</code>
                    <button
                      type="button"
                      className="pf-inline-btn"
                      onClick={() => handleCopy('prev', seeds.previousServerSeed ?? '')}
                    >
                      {copiedField === 'prev' ? (
                        <Check size={14} className="text-emerald" />
                      ) : (
                        <Copy size={14} />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="pf-stack">
              <div className="pf-verify-grid">
                <div className="stake-field">
                  <div className="stake-field-label">
                    <label htmlFor="pf-v-game">Game</label>
                  </div>
                  <select
                    id="pf-v-game"
                    className="stake-dropdown"
                    value={verifyGame}
                    onChange={(e) => setVerifyGame(e.target.value as StakeGameId)}
                  >
                    <option value="plinko">Plinko</option>
                    <option value="mines">Mines</option>
                    <option value="crash">Crash</option>
                    <option value="dice">Dice</option>
                    <option value="limbo">Limbo</option>
                    <option value="keno">Keno</option>
                    <option value="wheel">Wheel</option>
                    <option value="blackjack">Blackjack</option>
                  </select>
                </div>

                <div className="stake-field">
                  <div className="stake-field-label">
                    <label htmlFor="pf-v-nonce">Nonce</label>
                  </div>
                  <input
                    id="pf-v-nonce"
                    type="number"
                    min="0"
                    className="pf-text-input mono-val"
                    value={vNonce}
                    onChange={(e) => setVNonce(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                  />
                </div>
              </div>

              <div className="stake-field">
                <div className="stake-field-label">
                  <label htmlFor="pf-v-client">Client Seed</label>
                </div>
                <input
                  id="pf-v-client"
                  type="text"
                  className="pf-text-input mono-val"
                  value={vClientSeed}
                  onChange={(e) => setVClientSeed(e.target.value)}
                />
              </div>

              <div className="stake-field">
                <div className="stake-field-label">
                  <label htmlFor="pf-v-server">Server Seed (Unhashed)</label>
                </div>
                <input
                  id="pf-v-server"
                  type="text"
                  className="pf-text-input mono-val"
                  value={vServerSeed}
                  onChange={(e) => setVServerSeed(e.target.value)}
                />
              </div>

              {verifyGame === 'plinko' && plinkoVerification && (
                <>
                  <div className="pf-verify-grid">
                    <div className="stake-field">
                      <div className="stake-field-label"><label>Risk</label></div>
                      <select
                        className="stake-dropdown"
                        value={vRisk}
                        onChange={(e) => setVRisk(e.target.value as RiskLevel)}
                      >
                        {RISK_OPTIONS.map((r) => (
                          <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="stake-field">
                      <div className="stake-field-label"><label>Rows</label></div>
                      <select
                        className="stake-dropdown"
                        value={vRows}
                        onChange={(e) => setVRows(Number(e.target.value) as RowCount)}
                      >
                        {ROW_OPTIONS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="pf-preview-box">
                    <div className="pf-preview-header">
                      <span>Verified Plinko Outcome</span>
                      <span
                        className="pf-verified-badge mono-val"
                        style={{
                          background: getBucketColor(plinkoVerification.bucketIndex, vRows + 1).bg,
                          color: '#05080a',
                        }}
                      >
                        Bucket #{plinkoVerification.bucketIndex} · {formatMultiplier(plinkoVerification.multiplier)}
                      </span>
                    </div>
                    <div className="pf-bucket-strip">
                      {getMultipliers(vRisk, vRows).map((m, idx) => (
                        <div
                          key={idx}
                          className={`pf-mini-bucket ${idx === plinkoVerification.bucketIndex ? 'is-hit' : ''}`}
                          style={{ background: getBucketColor(idx, vRows + 1).bg, color: '#05080a' }}
                        >
                          {m >= 1000 ? `${m / 1000}k` : m}
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {verifyGame === 'mines' && minesVerification && (
                <>
                  <div className="stake-field">
                    <div className="stake-field-label"><label>Mines</label></div>
                    <select
                      className="stake-dropdown"
                      value={vMines}
                      onChange={(e) => setVMines(Number(e.target.value))}
                    >
                      {MINE_COUNT_OPTIONS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div className="pf-preview-box">
                    <div className="pf-preview-header">
                      <span>Verified 5×5 Mines Board</span>
                      <span className="pf-mines-count mono-val">{vMines} Mines</span>
                    </div>
                    <div className="pf-mines-mini-grid">
                      {Array.from({ length: 25 }, (_, i) => {
                        const isMine = minesVerification.has(i);
                        return (
                          <div key={i} className={`pf-mini-tile ${isMine ? 'is-mine' : 'is-gem'}`}>
                            {isMine ? <MinesBombSvg /> : <MinesGemSvg />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {verifyGame === 'crash' && crashVerification !== null && (
                <div className="pf-preview-box pf-scalar-result">
                  <span>Verified Crash Point (HMAC-SHA256)</span>
                  <strong className={`mono-val ${crashVerification >= 2 ? 'text-emerald' : 'text-rose'}`}>
                    {crashVerification.toFixed(2)}×
                  </strong>
                </div>
              )}

              {verifyGame === 'dice' && diceVerification !== null && (
                <div className="pf-preview-box pf-scalar-result">
                  <span>Verified Dice Roll (0.00 – 100.00)</span>
                  <strong className="mono-val text-emerald">{diceVerification.toFixed(2)}</strong>
                </div>
              )}

              {verifyGame === 'limbo' && limboVerification !== null && (
                <div className="pf-preview-box pf-scalar-result">
                  <span>Verified Limbo Multiplier</span>
                  <strong className="mono-val text-emerald">{limboVerification.toFixed(2)}×</strong>
                </div>
              )}

              {verifyGame === 'keno' && kenoVerification && (
                <div className="pf-preview-box">
                  <div className="pf-preview-header">
                    <span>Verified 10-Ball Keno Draw</span>
                    <span className="mono-val text-emerald">
                      {Array.from(kenoVerification).sort((a, b) => a - b).join(', ')}
                    </span>
                  </div>
                  <div className="pf-keno-mini-grid">
                    {Array.from({ length: 40 }, (_, i) => {
                      const n = i + 1;
                      const hit = kenoVerification.has(n);
                      return (
                        <div key={n} className={`pf-keno-cell mono-val ${hit ? 'is-drawn' : ''}`}>
                          {n}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {verifyGame === 'wheel' && wheelVerification && (
                <>
                  <div className="pf-verify-grid">
                    <div className="stake-field">
                      <div className="stake-field-label"><label>Risk</label></div>
                      <select
                        className="stake-dropdown"
                        value={vWheelRisk}
                        onChange={(e) => setVWheelRisk(e.target.value as WheelRisk)}
                      >
                        {WHEEL_RISKS.map((r) => (
                          <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="stake-field">
                      <div className="stake-field-label"><label>Segments</label></div>
                      <select
                        className="stake-dropdown"
                        value={vWheelSegs}
                        onChange={(e) => setVWheelSegs(Number(e.target.value) as WheelSegmentsCount)}
                      >
                        {WHEEL_SEGMENT_OPTIONS.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="pf-preview-box pf-scalar-result">
                    <span>Verified Wheel Segment #{wheelVerification.segmentIndex}</span>
                    <strong className="mono-val" style={{ color: wheelVerification.segment.color }}>
                      {wheelVerification.segment.multiplier.toFixed(2)}×
                    </strong>
                  </div>
                </>
              )}

              {verifyGame === 'blackjack' && bjVerification && (
                <div className="pf-preview-box">
                  <div className="pf-preview-header">
                    <span>Verified First 6 Infinite-Deck Cards</span>
                  </div>
                  <div className="pf-bj-cards-row">
                    {bjVerification.map((c, idx) => {
                      const suitChar =
                        c.suit === 'spades' ? '♠' : c.suit === 'hearts' ? '♥' : c.suit === 'diamonds' ? '♦' : '♣';
                      const isRed = c.suit === 'hearts' || c.suit === 'diamonds';
                      return (
                        <span key={idx} className={`pf-bj-chip ${isRed ? 'is-red' : ''}`}>
                          {c.rank}
                          {suitChar}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
