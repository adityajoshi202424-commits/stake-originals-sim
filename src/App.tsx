import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart2,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Coins,
  Dice5,
  Flame,
  Gift,
  Globe,
  Headphones,
  Infinity as InfinityIcon,
  Keyboard,
  LayoutGrid,
  Maximize2,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  Spade,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  CURRENCIES,
  CURRENCY_LIST,
  CurrencyCode,
  formatMoney,
  formatMoneyNumber,
  formatProbability,
  getMultipliers,
  getTheoreticalRTP,
  RISK_OPTIONS,
  RiskLevel,
  ROW_OPTIONS,
  roundCurrency,
  RowCount,
} from './engine/plinkoMath';
import { formatMinesMultiplier, getMinesMultiplierTable } from './engine/minesMath';
import {
  generateRandomSeed,
  generateStakePlinkoOutcome,
  PlinkoDropOutcome,
} from './engine/provablyFair';
import {
  createInitialRetentionState,
  generateRetentionPlinkoDrop,
  RetentionEngineState,
} from './engine/adaptiveHook';
import { pickRandomUsername } from './engine/usernames';
import { plinkoAudio } from './engine/sound';
import {
  PlinkoBoard,
  PlinkoBoardHandle,
  RecentPlinkoBadge,
} from './components/PlinkoBoard';
import { MinesBetRecord, MinesStage } from './components/MinesStage';
import { CrashStage } from './components/games/CrashStage';
import { DiceStage } from './components/games/DiceStage';
import { LimboStage } from './components/games/LimboStage';
import { KenoStage } from './components/games/KenoStage';
import { WheelStage } from './components/games/WheelStage';
import { BlackjackStage } from './components/games/BlackjackStage';
import {
  GameStageCommonProps,
  SettledGameBet,
  StakeGameDisplayName,
  StakeGameId,
} from './components/games/sharedTypes';
import {
  CurrencyBadgeSvg,
  MinesBombSvg,
  MinesGameIcon,
  MinesGemSvg,
  PlinkoGameIcon,
  StakeMonogramSvg,
  StakeWordmarkSvg,
  WalletSvgIcon,
} from './components/StakeIcons';
import { LiveStatsBucket, LiveStatsHUD, LiveStatsState } from './components/LiveStatsHUD';
import {
  ProvablyFairModal,
  ProvablyFairSeedsState,
} from './components/ProvablyFairModal';
import { LiveBetRow, LiveBetsSection } from './components/LiveBetsSection';
import {
  BankrollAuditEntry,
  PaperBankrollManager,
  SimulationMathMode,
} from './components/PaperBankrollManager';
import {
  MobileBottomNav,
  MobileChatSheet,
  MobileNavTab,
  MobileQuickSwitcherSheet,
} from './components/MobileBottomNav';

const STORAGE_KEY = 'stake_paper_replica_v2';

const VALID_GAMES: readonly StakeGameId[] = [
  'crash',
  'dice',
  'limbo',
  'keno',
  'wheel',
  'blackjack',
  'plinko',
  'mines',
];

const GAME_CATALOG: readonly {
  id: StakeGameId;
  name: StakeGameDisplayName;
  edge: string;
  tagline: string;
  hotkeys: string;
}[] = [
  {
    id: 'crash',
    name: 'Crash',
    edge: '1.00%',
    tagline: 'Exponential multiplier curve exp(0.06t) with real-time cashouts and live multiplayer roster.',
    hotkeys: 'Space: Bet/Queue · Q: Cashout · S: ½ · D: 2×',
  },
  {
    id: 'dice',
    name: 'Dice',
    edge: '1.00%',
    tagline: 'Classic 0–100 slider with Roll Over/Under, exact 99% RTP sync, and full Auto Bet controls.',
    hotkeys: 'Space: Roll · S: ½ · D: 2×',
  },
  {
    id: 'limbo',
    name: 'Limbo',
    edge: '1.00%',
    tagline: 'High-speed Pareto multiplier target up to 1,000,000.00× with instant Win Chance sync.',
    hotkeys: 'Space: Bet · S: ½ · D: 2×',
  },
  {
    id: 'keno',
    name: 'Keno',
    edge: '1.00%',
    tagline: '8×5 40-tile board, 10-ball Fisher-Yates draw, 4 risk tables (Classic/Low/Medium/High), and live hypergeometric odds.',
    hotkeys: 'Space: Bet · S: ½ · D: 2×',
  },
  {
    id: 'wheel',
    name: 'Wheel',
    edge: '1.00%',
    tagline: '15 exact 99.00% RTP wheel configurations across Low, Medium, and High risk (10–50 segments).',
    hotkeys: 'Space: Spin · S: ½ · D: 2×',
  },
  {
    id: 'blackjack',
    name: 'Blackjack',
    edge: '0.57%',
    tagline: 'Infinite deck Stake Originals rules: Natural pays 3:2, Insurance pays 2:1, Split, Double, Dealer stands on all 17s.',
    hotkeys: 'Space: Deal/Hit · Q: Stand · W: Double · E: Split · S/D: ½/2×',
  },
  {
    id: 'plinko',
    name: 'Plinko',
    edge: '1.00%',
    tagline: 'All 36 exact Stake Plinko paytables (8–16 rows × Low, Medium, High, Expert up to 10,000×).',
    hotkeys: 'Space: Drop Ball · S: ½ · D: 2×',
  },
  {
    id: 'mines',
    name: 'Mines',
    edge: '1.00%',
    tagline: '5×5 Mines combinatorics (1–24 mines) with Manual cashout and full Auto pattern engine.',
    hotkeys: 'Space: Bet/Random Tile · Q: Cashout · S: ½ · D: 2×',
  },
];

interface PersistedReplicaState {
  paperBalance: number;
  activeCurrency: CurrencyCode;
  activeGame: StakeGameId;
  plinkoSettings: {
    rows: RowCount;
    risk: RiskLevel;
    betAmount: number;
  };
  minesSettings: {
    minesCount: number;
    betAmount: number;
  };
  provablyFairSeeds: ProvablyFairSeedsState;
  bankrollHistory: BankrollAuditEntry[];
  mathMode: SimulationMathMode;
  autoResetProfitOnTopUp: boolean;
  simulateLiveBets: boolean;
}

function createEmptyBucket(): LiveStatsBucket {
  return { profit: 0, wagered: 0, wins: 0, losses: 0, history: [0] };
}

function createEmptyLiveStats(): LiveStatsState {
  return {
    all: createEmptyBucket(),
    plinko: createEmptyBucket(),
    mines: createEmptyBucket(),
    crash: createEmptyBucket(),
    dice: createEmptyBucket(),
    limbo: createEmptyBucket(),
    keno: createEmptyBucket(),
    wheel: createEmptyBucket(),
    blackjack: createEmptyBucket(),
  };
}

function appendToBucket(
  prev: LiveStatsBucket,
  betAmount: number,
  profit: number,
  won: boolean,
  decimals: number
): LiveStatsBucket {
  const nextProfit = roundCurrency(prev.profit + profit, decimals);
  const nextWagered = roundCurrency(prev.wagered + betAmount, decimals);
  return {
    profit: nextProfit,
    wagered: nextWagered,
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (won ? 0 : 1),
    history: [...prev.history.slice(-119), nextProfit],
  };
}

function nowTimeString(): string {
  const d = new Date();
  return d.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function createDefaultPersistedState(): PersistedReplicaState {
  return {
    paperBalance: 10000,
    activeCurrency: 'USD',
    activeGame: 'crash',
    plinkoSettings: {
      rows: 16,
      risk: 'high',
      betAmount: 10,
    },
    minesSettings: {
      minesCount: 3,
      betAmount: 10,
    },
    provablyFairSeeds: {
      serverSeed: generateRandomSeed(32),
      nextServerSeed: generateRandomSeed(32),
      clientSeed: 'stake-paper-player',
      nonce: 0,
      previousServerSeed: null,
      previousClientSeed: null,
      previousNonce: 0,
    },
    bankrollHistory: [
      {
        id: 'init-0',
        time: nowTimeString(),
        action: 'Initial Paper Bankroll',
        resultingBalance: 10000,
        currency: 'USD',
      },
    ],
    mathMode: 'retention',
    autoResetProfitOnTopUp: false,
    simulateLiveBets: true,
  };
}

function loadPersistedState(): PersistedReplicaState {
  const fallback = createDefaultPersistedState();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedReplicaState>;
    const validCurrency =
      parsed.activeCurrency && parsed.activeCurrency in CURRENCIES
        ? parsed.activeCurrency
        : fallback.activeCurrency;
    const validRisk =
      parsed.plinkoSettings?.risk && RISK_OPTIONS.includes(parsed.plinkoSettings.risk)
        ? parsed.plinkoSettings.risk
        : fallback.plinkoSettings.risk;
    const validRows =
      parsed.plinkoSettings?.rows &&
      parsed.plinkoSettings.rows >= 8 &&
      parsed.plinkoSettings.rows <= 16
        ? (parsed.plinkoSettings.rows as RowCount)
        : fallback.plinkoSettings.rows;
    const validGame =
      parsed.activeGame && VALID_GAMES.includes(parsed.activeGame)
        ? parsed.activeGame
        : fallback.activeGame;

    return {
      paperBalance:
        typeof parsed.paperBalance === 'number' && Number.isFinite(parsed.paperBalance)
          ? Math.max(0, parsed.paperBalance)
          : fallback.paperBalance,
      activeCurrency: validCurrency,
      activeGame: validGame,
      plinkoSettings: {
        rows: validRows,
        risk: validRisk,
        betAmount:
          typeof parsed.plinkoSettings?.betAmount === 'number' &&
          Number.isFinite(parsed.plinkoSettings.betAmount)
            ? Math.max(0, parsed.plinkoSettings.betAmount)
            : fallback.plinkoSettings.betAmount,
      },
      minesSettings: {
        minesCount:
          typeof parsed.minesSettings?.minesCount === 'number' &&
          parsed.minesSettings.minesCount >= 1 &&
          parsed.minesSettings.minesCount <= 24
            ? Math.floor(parsed.minesSettings.minesCount)
            : fallback.minesSettings.minesCount,
        betAmount:
          typeof parsed.minesSettings?.betAmount === 'number' &&
          Number.isFinite(parsed.minesSettings.betAmount)
            ? Math.max(0, parsed.minesSettings.betAmount)
            : fallback.minesSettings.betAmount,
      },
      provablyFairSeeds:
        parsed.provablyFairSeeds &&
        typeof parsed.provablyFairSeeds.serverSeed === 'string' &&
        typeof parsed.provablyFairSeeds.clientSeed === 'string'
          ? {
              serverSeed: parsed.provablyFairSeeds.serverSeed,
              nextServerSeed: parsed.provablyFairSeeds.nextServerSeed ?? generateRandomSeed(32),
              clientSeed: parsed.provablyFairSeeds.clientSeed,
              nonce: Number(parsed.provablyFairSeeds.nonce) || 0,
              previousServerSeed: parsed.provablyFairSeeds.previousServerSeed ?? null,
              previousClientSeed: parsed.provablyFairSeeds.previousClientSeed ?? null,
              previousNonce: Number(parsed.provablyFairSeeds.previousNonce) || 0,
            }
          : fallback.provablyFairSeeds,
      bankrollHistory: Array.isArray(parsed.bankrollHistory)
        ? parsed.bankrollHistory.slice(0, 50)
        : fallback.bankrollHistory,
      mathMode: parsed.mathMode === 'retention' ? 'retention' : 'fair',
      autoResetProfitOnTopUp: Boolean(parsed.autoResetProfitOnTopUp),
      simulateLiveBets:
        typeof parsed.simulateLiveBets === 'boolean' ? parsed.simulateLiveBets : true,
    };
  } catch {
    return fallback;
  }
}

function createSeedLiveBets(currency: CurrencyCode): LiveBetRow[] {
  const presets: { game: StakeGameDisplayName; user: string; bet: number; mult: number }[] = [
    { game: 'Crash', user: 'Gourav50104', bet: 150, mult: 3.43 },
    { game: 'Dice', user: 'DiceSniper', bet: 45, mult: 2.0 },
    { game: 'Keno', user: 'KenoGod88', bet: 20, mult: 11.0 },
    { game: 'Blackjack', user: 'BlackJack21x', bet: 250, mult: 2.5 },
    { game: 'Limbo', user: 'LimboHunter', bet: 80, mult: 4.5 },
    { game: 'Wheel', user: 'WheelSpinner', bet: 100, mult: 4.0 },
    { game: 'Plinko', user: 'Plinko1000x', bet: 25, mult: 26.0 },
    { game: 'Mines', user: 'MinesSweeper', bet: 60, mult: 2.58 },
  ];
  const decimals = CURRENCIES[currency].decimals;
  const scale = currency === 'BTC' ? 0.0001 : currency === 'ETH' ? 0.002 : 1;
  const t = nowTimeString();
  return presets.map((p, idx) => {
    const betAmount = roundCurrency(p.bet * scale, decimals);
    const payout = roundCurrency(betAmount * p.mult, decimals);
    return {
      id: `seed-bet-${idx}`,
      game: p.game,
      user: p.user,
      isMe: false,
      time: t,
      betAmount,
      multiplier: p.mult,
      payout,
      currency,
    };
  });
}

const SIM_GAMES: readonly StakeGameDisplayName[] = [
  'Crash',
  'Dice',
  'Limbo',
  'Keno',
  'Wheel',
  'Blackjack',
  'Plinko',
  'Mines',
];

function createSimulatedLiveBet(currency: CurrencyCode, seq: number): LiveBetRow {
  const game = SIM_GAMES[Math.floor(Math.random() * SIM_GAMES.length)];
  const user = pickRandomUsername();
  const decimals = CURRENCIES[currency].decimals;
  const baseBets =
    currency === 'BTC'
      ? [0.0002, 0.0005, 0.001, 0.005, 0.02]
      : currency === 'ETH'
        ? [0.005, 0.01, 0.05, 0.15, 0.5]
        : [5, 10, 25, 50, 100, 250, 500];
  const betAmount = baseBets[Math.floor(Math.random() * baseBets.length)];

  const multPools: Record<StakeGameDisplayName, readonly number[]> = {
    Crash: [0, 0, 1.5, 2.0, 2.5, 3.43, 5.2, 12.4],
    Dice: [0, 0, 1.98, 2.0, 3.96, 9.9, 14.14],
    Limbo: [0, 0, 1.5, 2.0, 5.0, 10.0, 42.0],
    Keno: [0, 0, 1.8, 4.0, 11.0, 56.0, 259.0],
    Wheel: [0, 0, 1.2, 1.5, 2.0, 3.0, 4.0, 9.9],
    Blackjack: [0, 0, 1.0, 2.0, 2.0, 2.5],
    Plinko: [0.2, 0.2, 0.5, 1.0, 2.0, 4.0, 9.0, 26.0, 130.0],
    Mines: [0, 0, 1.13, 1.47, 2.58, 4.18, 10.6],
  };
  const pool = multPools[game];
  const multiplier = pool[Math.floor(Math.random() * pool.length)];
  const payout = roundCurrency(betAmount * multiplier, decimals);

  return {
    id: `sim-${Date.now()}-${seq}`,
    game,
    user,
    isMe: false,
    time: nowTimeString(),
    betAmount,
    multiplier,
    payout,
    currency,
  };
}

const NavGameIcon: React.FC<{ id: StakeGameId; size?: number; className?: string }> = ({
  id,
  size = 15,
  className = '',
}) => {
  switch (id) {
    case 'plinko':
      return <PlinkoGameIcon size={size} className={className} />;
    case 'mines':
      return <MinesGameIcon size={size} className={className} />;
    case 'crash':
      return <TrendingUp size={size} className={className} />;
    case 'dice':
      return <Dice5 size={size} className={className} />;
    case 'limbo':
      return <Target size={size} className={className} />;
    case 'keno':
      return <LayoutGrid size={size} className={className} />;
    case 'wheel':
      return <Flame size={size} className={className} />;
    case 'blackjack':
      return <Spade size={size} className={className} />;
  }
};

interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'error' | 'success';
}

export default function App() {
  const initial = useMemo(() => loadPersistedState(), []);

  // Core persisted state
  const [paperBalance, setPaperBalance] = useState<number>(initial.paperBalance);
  const [currency, setCurrency] = useState<CurrencyCode>(initial.activeCurrency);
  const [activeGame, setActiveGame] = useState<StakeGameId>(initial.activeGame);
  const [rows, setRows] = useState<RowCount>(initial.plinkoSettings.rows);
  const [risk, setRisk] = useState<RiskLevel>(initial.plinkoSettings.risk);
  const [plinkoBet, setPlinkoBet] = useState<number>(initial.plinkoSettings.betAmount);
  const [plinkoBetText, setPlinkoBetText] = useState<string>(
    initial.plinkoSettings.betAmount.toFixed(CURRENCIES[initial.activeCurrency].decimals)
  );
  const [minesCount, setMinesCount] = useState<number>(initial.minesSettings.minesCount);
  const [minesBet, setMinesBet] = useState<number>(initial.minesSettings.betAmount);
  const [seeds, setSeeds] = useState<ProvablyFairSeedsState>(initial.provablyFairSeeds);
  const [auditLog, setAuditLog] = useState<BankrollAuditEntry[]>(initial.bankrollHistory);
  const [mathMode, setMathMode] = useState<SimulationMathMode>(initial.mathMode);
  const [autoResetProfitOnTopUp, setAutoResetProfitOnTopUp] = useState<boolean>(
    initial.autoResetProfitOnTopUp
  );
  const [simulateLiveBets, setSimulateLiveBets] = useState<boolean>(initial.simulateLiveBets);

  // Shell & Mobile Sheet states
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [sidebarDomain, setSidebarDomain] = useState<'casino' | 'sports'>('casino');
  const [mobileTab, setMobileTab] = useState<MobileNavTab>('casino');
  const [currencyMenuOpen, setCurrencyMenuOpen] = useState<boolean>(false);
  const [walletModalOpen, setWalletModalOpen] = useState<boolean>(false);
  const [chatSheetOpen, setChatSheetOpen] = useState<boolean>(false);
  const [quickSwitchOpen, setQuickSwitchOpen] = useState<boolean>(false);
  const [inspectedBet, setInspectedBet] = useState<LiveBetRow | null>(null);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [fairnessOpen, setFairnessOpen] = useState<boolean>(false);
  const [liveStatsOpen, setLiveStatsOpen] = useState<boolean>(false);
  const [theaterMode, setTheaterMode] = useState<boolean>(false);
  const [infoExpanded, setInfoExpanded] = useState<boolean>(false);

  // Settings Popover Controls (matches pc_ref_14.png: Volume, Instant Play, Animations, Max Amount, Hotkeys)
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [soundVolume, setSoundVolume] = useState<number>(0.75);
  const [instantBet, setInstantBet] = useState<boolean>(false);
  const [animationsEnabled, setAnimationsEnabled] = useState<boolean>(true);
  const [showMaxButton, setShowMaxButton] = useState<boolean>(false);
  const [hotkeysEnabled, setHotkeysEnabled] = useState<boolean>(true);

  // Plinko mode & live state
  const [plinkoMode, setPlinkoMode] = useState<'manual' | 'auto'>('manual');
  const [plinkoAutoCount, setPlinkoAutoCount] = useState<number>(0);
  const [plinkoAutoRunning, setPlinkoAutoRunning] = useState<boolean>(false);
  const [plinkoAutoRemaining, setPlinkoAutoRemaining] = useState<number>(0);
  const [plinkoBetShake, setPlinkoBetShake] = useState<boolean>(false);
  const [recentMultipliers, setRecentMultipliers] = useState<RecentPlinkoBadge[]>([]);
  const [activeBallCount, setActiveBallCount] = useState<number>(0);
  const [minesRoundActive, setMinesRoundActive] = useState<boolean>(false);

  // Live stats & live bets
  const [liveStats, setLiveStats] = useState<LiveStatsState>(() => createEmptyLiveStats());
  const [allBets, setAllBets] = useState<LiveBetRow[]>(() =>
    createSeedLiveBets(initial.activeCurrency)
  );
  const [myBets, setMyBets] = useState<LiveBetRow[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [walletBaselineSignal, setWalletBaselineSignal] = useState<{
    balance: number;
    version: number;
  }>({ balance: initial.paperBalance, version: 0 });

  // Authoritative synchronous refs
  const balanceRef = useRef<number>(paperBalance);
  balanceRef.current = paperBalance;
  const seedsRef = useRef<ProvablyFairSeedsState>(seeds);
  seedsRef.current = seeds;
  const plinkoBoardRef = useRef<PlinkoBoardHandle | null>(null);
  const ballIdRef = useRef<number>(1);
  const toastIdRef = useRef<number>(1);
  const simSeqRef = useRef<number>(1);
  const pendingPayoutsRef = useRef<Map<number, number>>(new Map());
  const retentionStateRef = useRef<RetentionEngineState>(
    createInitialRetentionState(initial.paperBalance)
  );
  const plinkoAutoTimerRef = useRef<number | null>(null);
  const plinkoAutoActiveRef = useRef<boolean>(false);
  const plinkoAutoLeftRef = useRef<number>(0);

  const currCfg = CURRENCIES[currency];

  useEffect(() => {
    plinkoAudio.setEnabled(soundEnabled);
    plinkoAudio.setVolume(soundVolume);
  }, [soundEnabled, soundVolume]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const payload: PersistedReplicaState = {
      paperBalance,
      activeCurrency: currency,
      activeGame,
      plinkoSettings: { rows, risk, betAmount: plinkoBet },
      minesSettings: { minesCount, betAmount: minesBet },
      provablyFairSeeds: seeds,
      bankrollHistory: auditLog.slice(0, 50),
      mathMode,
      autoResetProfitOnTopUp,
      simulateLiveBets,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [
    paperBalance,
    currency,
    activeGame,
    rows,
    risk,
    plinkoBet,
    minesCount,
    minesBet,
    seeds,
    auditLog,
    mathMode,
    autoResetProfitOnTopUp,
    simulateLiveBets,
  ]);

  useEffect(() => {
    setPlinkoBetText(plinkoBet.toFixed(currCfg.decimals));
  }, [currCfg.decimals]);

  const showToast = useCallback((message: string, tone: 'info' | 'error' | 'success' = 'info') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Simulated Stake Live Bets stream across all 8 games with 400 unique usernames
  useEffect(() => {
    if (!simulateLiveBets) return;
    let timer = 0;
    const schedule = () => {
      const delay = 1350 + Math.floor(Math.random() * 1050);
      timer = window.setTimeout(() => {
        const nextRow = createSimulatedLiveBet(currency, simSeqRef.current++);
        setAllBets((prev) => [nextRow, ...prev.slice(0, 29)]);
        schedule();
      }, delay);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [simulateLiveBets, currency]);

  const scrollToBankroll = useCallback(() => {
    setCurrencyMenuOpen(false);
    setWalletModalOpen(false);
    setMobileSidebarOpen(false);
    const el = document.getElementById('paperMoneyManager');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const scrollBackToTop = useCallback(() => {
    setMobileTab('casino');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const scrollToLiveBets = useCallback(() => {
    setMobileTab('bets');
    setMobileSidebarOpen(false);
    const el = document.getElementById('live-bets');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const appendAudit = useCallback(
    (action: string, resultingBalance: number, curr: CurrencyCode) => {
      const entry: BankrollAuditEntry = {
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowTimeString(),
        action,
        resultingBalance,
        currency: curr,
      };
      setAuditLog((prev) => [entry, ...prev.slice(0, 49)]);
    },
    []
  );

  const handleResetLiveStats = useCallback(() => {
    setLiveStats(createEmptyLiveStats());
    retentionStateRef.current = createInitialRetentionState(balanceRef.current);
    setWalletBaselineSignal((prev) => ({
      balance: balanceRef.current,
      version: prev.version + 1,
    }));
  }, []);

  const recordBetStatsAndFeed = useCallback(
    (entry: SettledGameBet) => {
      const scopeKey = entry.game.toLowerCase() as StakeGameId;
      setLiveStats((prev) => ({
        ...prev,
        all: appendToBucket(prev.all, entry.betAmount, entry.profit, entry.won, currCfg.decimals),
        [scopeKey]: appendToBucket(
          prev[scopeKey],
          entry.betAmount,
          entry.profit,
          entry.won,
          currCfg.decimals
        ),
      }));

      const liveRow: LiveBetRow = {
        id: `my-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        game: entry.game,
        user: 'You',
        isMe: true,
        time: nowTimeString(),
        betAmount: entry.betAmount,
        multiplier: entry.multiplier,
        payout: entry.payout,
        currency,
        minesSnapshot: entry.minesSnapshot,
        kenoSnapshot: entry.kenoSnapshot,
      };
      setMyBets((prev) => [liveRow, ...prev.slice(0, 29)]);
      setAllBets((prev) => [liveRow, ...prev.slice(0, 29)]);
    },
    [currency, currCfg.decimals]
  );

  const handleSetExactBalance = useCallback(
    (amount: number, actionLabel: string) => {
      const clean = Math.max(0, Math.min(999999999.99, roundCurrency(amount, currCfg.decimals)));
      balanceRef.current = clean;
      setPaperBalance(clean);
      retentionStateRef.current = createInitialRetentionState(clean);
      setWalletBaselineSignal((prev) => ({ balance: clean, version: prev.version + 1 }));
      appendAudit(actionLabel, clean, currency);
      if (autoResetProfitOnTopUp) {
        setLiveStats(createEmptyLiveStats());
      }
      showToast(`Paper balance set to ${formatMoney(clean, currency)}`, 'success');
    },
    [currCfg.decimals, currency, autoResetProfitOnTopUp, appendAudit, showToast]
  );

  const handleQuickAddBalance = useCallback(
    (delta: number) => {
      const next = Math.min(
        999999999.99,
        roundCurrency(balanceRef.current + delta, currCfg.decimals)
      );
      balanceRef.current = next;
      setPaperBalance(next);
      retentionStateRef.current = createInitialRetentionState(next);
      setWalletBaselineSignal((prev) => ({ balance: next, version: prev.version + 1 }));
      appendAudit(`Quick Top-Up (+${formatMoney(delta, currency)})`, next, currency);
      if (autoResetProfitOnTopUp) {
        setLiveStats(createEmptyLiveStats());
      }
      showToast(`Added ${formatMoney(delta, currency)} to paper balance`, 'success');
    },
    [currCfg.decimals, currency, autoResetProfitOnTopUp, appendAudit, showToast]
  );

  const handleCurrencyChange = useCallback(
    (next: CurrencyCode) => {
      if (next === currency) {
        setCurrencyMenuOpen(false);
        return;
      }
      const nextCfg = CURRENCIES[next];
      setCurrency(next);
      setCurrencyMenuOpen(false);
      const suggestedBet = nextCfg.quickBets[1] ?? 10;
      setPlinkoBet(suggestedBet);
      setPlinkoBetText(suggestedBet.toFixed(nextCfg.decimals));
      setMinesBet(suggestedBet);
      appendAudit(`Switched Display Currency to ${next}`, balanceRef.current, next);
      showToast(`Display currency switched to ${nextCfg.label}`, 'info');
    },
    [currency, appendAudit, showToast]
  );

  const consumeProvablyFairNonce = useCallback(() => {
    const current = seedsRef.current;
    const usedNonce = current.nonce;
    const updated: ProvablyFairSeedsState = {
      ...current,
      nonce: usedNonce + 1,
    };
    seedsRef.current = updated;
    setSeeds(updated);
    return {
      serverSeed: current.serverSeed,
      clientSeed: current.clientSeed,
      nonce: usedNonce,
    };
  }, []);

  const handleRotateWithNewClientSeed = useCallback(
    (newClientSeed: string) => {
      const prev = seedsRef.current;
      const promotedServer = prev.nextServerSeed ?? generateRandomSeed(32);
      const updated: ProvablyFairSeedsState = {
        serverSeed: promotedServer,
        nextServerSeed: generateRandomSeed(32),
        clientSeed: newClientSeed,
        nonce: 0,
        previousServerSeed: prev.serverSeed,
        previousClientSeed: prev.clientSeed,
        previousNonce: prev.nonce,
      };
      seedsRef.current = updated;
      setSeeds(updated);
      showToast('Seed pair rotated — previous server seed revealed', 'success');
    },
    [showToast]
  );

  const notifyInsufficientBalance = useCallback(() => {
    showToast('Insufficient paper balance — scroll down to top up funds', 'error');
  }, [showToast]);

  const triggerPlinkoBetShake = useCallback(() => {
    setPlinkoBetShake(false);
    window.setTimeout(() => setPlinkoBetShake(true), 10);
    window.setTimeout(() => setPlinkoBetShake(false), 320);
    notifyInsufficientBalance();
  }, [notifyInsufficientBalance]);

  const debitWalletSync = useCallback(
    (amount: number): boolean => {
      if (amount <= 0 || balanceRef.current + 1e-9 < amount) return false;
      const next = Math.max(0, roundCurrency(balanceRef.current - amount, currCfg.decimals));
      balanceRef.current = next;
      setPaperBalance(next);
      return true;
    },
    [currCfg.decimals]
  );

  const creditWalletSync = useCallback(
    (amount: number) => {
      if (amount <= 0) return;
      const next = roundCurrency(balanceRef.current + amount, currCfg.decimals);
      balanceRef.current = next;
      setPaperBalance(next);
    },
    [currCfg.decimals]
  );

  const applyPlinkoBet = useCallback(
    (val: number) => {
      if (!Number.isFinite(val)) return;
      const clean = Math.max(0, roundCurrency(val, currCfg.decimals));
      setPlinkoBet(clean);
      setPlinkoBetText(clean.toFixed(currCfg.decimals));
    },
    [currCfg.decimals]
  );

  const dropSinglePlinkoBall = useCallback((): boolean => {
    if (plinkoBet <= 0 || balanceRef.current + 1e-9 < plinkoBet) {
      triggerPlinkoBetShake();
      return false;
    }

    const preDebitBal = balanceRef.current;
    if (!debitWalletSync(plinkoBet)) {
      triggerPlinkoBetShake();
      return false;
    }

    const ballId = ballIdRef.current++;
    let outcome: PlinkoDropOutcome;

    if (mathMode === 'fair') {
      const seedData = consumeProvablyFairNonce();
      outcome = generateStakePlinkoOutcome({
        serverSeed: seedData.serverSeed,
        clientSeed: seedData.clientSeed,
        nonce: seedData.nonce,
        rows,
        risk,
        betAmount: plinkoBet,
        decimals: currCfg.decimals,
      });
    } else {
      let pendingSum = 0;
      pendingPayoutsRef.current.forEach((p) => {
        pendingSum += p;
      });
      const projectedBal = roundCurrency(preDebitBal + pendingSum, currCfg.decimals);
      const drop = generateRetentionPlinkoDrop({
        state: retentionStateRef.current,
        currentBalance: projectedBal,
        rows,
        risk,
        betAmount: plinkoBet,
        nonce: seedsRef.current.nonce,
        decimals: currCfg.decimals,
      });
      retentionStateRef.current = drop.nextState;
      outcome = drop.outcome;
      pendingPayoutsRef.current.set(ballId, outcome.payout);
    }

    plinkoBoardRef.current?.spawnBall({
      id: ballId,
      outcome,
      speed: instantBet || !animationsEnabled ? 'instant' : 'normal',
    });

    return true;
  }, [
    plinkoBet,
    rows,
    risk,
    mathMode,
    instantBet,
    animationsEnabled,
    currCfg.decimals,
    debitWalletSync,
    consumeProvablyFairNonce,
    triggerPlinkoBetShake,
  ]);

  const handlePlinkoBallLand = useCallback(
    (ballId: number, outcome: PlinkoDropOutcome) => {
      pendingPayoutsRef.current.delete(ballId);
      creditWalletSync(outcome.payout);

      setRecentMultipliers((prev) => [
        {
          id: ballId,
          multiplier: outcome.multiplier,
          bucketIndex: outcome.bucketIndex,
          totalBuckets: outcome.rows + 1,
        },
        ...prev.slice(0, 4),
      ]);

      recordBetStatsAndFeed({
        game: 'Plinko',
        betAmount: outcome.betAmount,
        multiplier: outcome.multiplier,
        payout: outcome.payout,
        profit: outcome.profit,
        won: outcome.multiplier >= 1,
      });
    },
    [creditWalletSync, recordBetStatsAndFeed]
  );

  const stopPlinkoAuto = useCallback(() => {
    plinkoAutoActiveRef.current = false;
    setPlinkoAutoRunning(false);
    setPlinkoAutoRemaining(0);
    if (plinkoAutoTimerRef.current !== null) {
      window.clearTimeout(plinkoAutoTimerRef.current);
      plinkoAutoTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPlinkoAuto(), [stopPlinkoAuto]);

  const togglePlinkoAuto = useCallback(() => {
    if (plinkoAutoActiveRef.current) {
      stopPlinkoAuto();
      return;
    }
    if (plinkoBet <= 0 || balanceRef.current + 1e-9 < plinkoBet) {
      triggerPlinkoBetShake();
      return;
    }

    plinkoAutoActiveRef.current = true;
    setPlinkoAutoRunning(true);
    const total = Math.max(0, Math.floor(plinkoAutoCount));
    plinkoAutoLeftRef.current = total;
    setPlinkoAutoRemaining(total);

    const step = () => {
      if (!plinkoAutoActiveRef.current) return;
      const ok = dropSinglePlinkoBall();
      if (!ok) {
        stopPlinkoAuto();
        return;
      }
      if (total > 0) {
        plinkoAutoLeftRef.current -= 1;
        setPlinkoAutoRemaining(plinkoAutoLeftRef.current);
        if (plinkoAutoLeftRef.current <= 0) {
          stopPlinkoAuto();
          return;
        }
      }
      const intervalMs = instantBet ? 110 : 280;
      plinkoAutoTimerRef.current = window.setTimeout(step, intervalMs);
    };
    step();
  }, [plinkoBet, plinkoAutoCount, instantBet, dropSinglePlinkoBall, stopPlinkoAuto, triggerPlinkoBetShake]);

  const handleSettleMinesRound = useCallback(
    (record: Omit<MinesBetRecord, 'id' | 'timestamp'>) => {
      if (record.payout > 0) {
        creditWalletSync(record.payout);
      }
      recordBetStatsAndFeed({
        game: 'Mines',
        betAmount: record.betAmount,
        multiplier: record.multiplier,
        payout: record.payout,
        profit: record.profit,
        won: record.won,
        minesSnapshot:
          record.mineTiles && record.revealedSafeTiles
            ? {
                mines: record.mines,
                mineTiles: record.mineTiles,
                revealedSafeTiles: record.revealedSafeTiles,
                explodedTile: record.explodedTile ?? null,
              }
            : undefined,
      });
    },
    [creditWalletSync, recordBetStatsAndFeed]
  );

  const handleSelectGame = useCallback(
    (game: StakeGameId) => {
      plinkoAudio.playClick();
      stopPlinkoAuto();
      setActiveGame(game);
      setMobileTab('casino');
      setMobileSidebarOpen(false);
      setSearchOpen(false);
    },
    [stopPlinkoAuto]
  );

  // Hotkeys for Plinko
  useEffect(() => {
    if (!hotkeysEnabled || activeGame !== 'plinko') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (fairnessOpen || walletModalOpen || chatSheetOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (plinkoMode === 'manual') dropSinglePlinkoBall();
      } else if (key === 's' && !plinkoAutoRunning) {
        e.preventDefault();
        applyPlinkoBet(Math.max(0, plinkoBet / 2));
      } else if (key === 'd' && !plinkoAutoRunning) {
        e.preventDefault();
        applyPlinkoBet(Math.min(balanceRef.current, plinkoBet * 2));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hotkeysEnabled,
    activeGame,
    fairnessOpen,
    walletModalOpen,
    chatSheetOpen,
    plinkoMode,
    plinkoAutoRunning,
    plinkoBet,
    dropSinglePlinkoBall,
    applyPlinkoBet,
  ]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.header-balance-wrap')) setCurrencyMenuOpen(false);
      if (!target.closest('.footer-settings-wrap')) setSettingsOpen(false);
      if (!target.closest('.header-search-wrap')) setSearchOpen(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  const getLiveBalance = useCallback(() => balanceRef.current, []);

  const commonGameProps: GameStageCommonProps = {
    balance: paperBalance,
    currency,
    instantPlay: instantBet,
    animationsEnabled,
    showMaxButton,
    hotkeysEnabled: hotkeysEnabled && !fairnessOpen && !walletModalOpen && !chatSheetOpen,
    mathMode,
    retentionStateRef,
    onDebitWallet: debitWalletSync,
    onCreditWallet: creditWalletSync,
    onRecordBet: recordBetStatsAndFeed,
    getLiveBalance,
    consumeProvablyFairNonce,
    onInsufficientBalance: notifyInsufficientBalance,
  };

  const activeGameMeta = GAME_CATALOG.find((g) => g.id === activeGame) ?? GAME_CATALOG[0];
  const plinkoRtpPct = (getTheoreticalRTP(risk, rows) * 100).toFixed(2);
  const plinkoMaxMult = getMultipliers(risk, rows)[0];
  const minesLadder = useMemo(() => getMinesMultiplierTable(minesCount), [minesCount]);

  return (
    <div className="stake-app-root">
      {/* =====================================================================
          1. STICKY TOP NAVIGATION BAR (60px PC / 56px Mobile, #1a2c38)
         ===================================================================== */}
      <header className="stake-top-header">
        <div className="header-left-cluster">
          <button
            type="button"
            className="header-icon-btn sidebar-toggle-btn desktop-only-btn"
            onClick={() => {
              plinkoAudio.playClick();
              setSidebarCollapsed((v) => !v);
            }}
            aria-label="Toggle navigation sidebar"
            title="Toggle sidebar"
          >
            <Menu size={18} />
          </button>

          <button
            type="button"
            className="stake-logo-btn"
            onClick={scrollBackToTop}
            aria-label="Stake Home"
          >
            <StakeWordmarkSvg className="header-stake-wordmark" height={28} color="#ffffff" />
            <StakeMonogramSvg className="header-stake-monogram" height={26} color="#ffffff" />
          </button>
        </div>

        {/* Center Balance Pill + Blue Wallet Button */}
        <div className="header-balance-wrap">
          <div className="header-balance-capsule">
            <button
              type="button"
              className="header-balance-btn"
              onClick={() => setCurrencyMenuOpen((v) => !v)}
              aria-expanded={currencyMenuOpen}
              aria-label="Balance and currency selector"
            >
              <span className="header-balance-amount mono-val">
                {formatMoneyNumber(paperBalance, currency)}
              </span>
              <CurrencyBadgeSvg currency={currency} size={16} />
              <ChevronDown size={13} className="header-balance-chevron" />
            </button>
            <button
              type="button"
              className="header-wallet-cta"
              onClick={() => {
                plinkoAudio.playClick();
                setCurrencyMenuOpen(false);
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  scrollToBankroll();
                } else {
                  setWalletModalOpen(true);
                }
              }}
              aria-label="Wallet"
            >
              <span className="wallet-cta-icon">
                <WalletSvgIcon size={16} />
              </span>
              <span className="wallet-cta-label">Wallet</span>
            </button>
          </div>

          {currencyMenuOpen && (
            <div className="header-popover currency-popover" role="menu">
              <div className="popover-section-label">Display Currency</div>
              {CURRENCY_LIST.map((code) => {
                const item = CURRENCIES[code];
                const isSelected = code === currency;
                return (
                  <button
                    key={code}
                    type="button"
                    role="menuitem"
                    className={`popover-currency-row ${isSelected ? 'active' : ''}`}
                    onClick={() => handleCurrencyChange(code)}
                  >
                    <span className="popover-currency-left">
                      <CurrencyBadgeSvg currency={code} size={16} />
                      <span>{item.label}</span>
                    </span>
                    <span className="mono-val popover-currency-val">
                      {formatMoneyNumber(paperBalance, code)}
                    </span>
                  </button>
                );
              })}
              <div className="popover-divider" />
              <button type="button" className="popover-manage-btn" onClick={scrollToBankroll}>
                <Coins size={14} />
                <span>Open Full Bankroll Manager ↓</span>
              </button>
            </div>
          )}
        </div>

        {/* Right Utility Cluster */}
        <div className="header-right-cluster">
          <div className="header-search-wrap">
            <button
              type="button"
              className="header-icon-btn"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search games"
              title="Search games"
            >
              <Search size={17} />
            </button>
            {searchOpen && (
              <div className="header-popover search-popover">
                <input
                  type="text"
                  className="search-popover-input"
                  placeholder="Jump to Original..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                />
                <div className="search-popover-list">
                  {GAME_CATALOG.filter((g) =>
                    g.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className="search-popover-item"
                      onClick={() => handleSelectGame(g.id)}
                    >
                      <NavGameIcon id={g.id} size={15} />
                      <span>{g.name}</span>
                      <span className="search-tag">Original</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="header-icon-btn header-user-btn"
            onClick={() => setLiveStatsOpen((v) => !v)}
            aria-label="Profile & Live Stats"
            title="Live Stats & Profile"
          >
            <User size={17} />
            <span className="online-green-dot" />
          </button>

          <button
            type="button"
            className="header-icon-btn"
            onClick={() => showToast('All notifications caught up', 'info')}
            aria-label="Notifications"
            title="Notifications"
          >
            <Bell size={17} />
          </button>

          <button
            type="button"
            className="header-icon-btn desktop-only-btn"
            onClick={() => setChatSheetOpen((v) => !v)}
            aria-label="Chat"
            title="Live Chat"
          >
            <MessageSquare size={17} />
          </button>
        </div>
      </header>

      {/* =====================================================================
          2. PLATFORM BODY: LEFT COLLAPSIBLE RAIL + MAIN CONTENT COLUMN
         ===================================================================== */}
      <div className={`stake-layout-body ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''}`}>
        {mobileSidebarOpen && (
          <div
            className="mobile-sidebar-backdrop"
            onClick={() => {
              setMobileSidebarOpen(false);
              setMobileTab('casino');
            }}
          />
        )}

        <aside
          className={`stake-left-rail ${sidebarCollapsed ? 'collapsed' : ''} ${
            mobileSidebarOpen ? 'mobile-open' : ''
          }`}
          aria-label="Main navigation"
        >
          <div className="mobile-drawer-header">
            <StakeWordmarkSvg height={22} color="#ffffff" />
            <button
              type="button"
              className="stake-modal-close"
              onClick={() => {
                setMobileSidebarOpen(false);
                setMobileTab('casino');
              }}
              aria-label="Close browse drawer"
            >
              <X size={18} />
            </button>
          </div>

          <div className="rail-domain-switch">
            <button
              type="button"
              className={`rail-domain-btn ${sidebarDomain === 'casino' ? 'active-casino' : ''}`}
              onClick={() => setSidebarDomain('casino')}
              title="Casino"
            >
              {sidebarCollapsed ? 'C' : 'Casino'}
            </button>
            {!sidebarCollapsed && (
              <button
                type="button"
                className={`rail-domain-btn ${sidebarDomain === 'sports' ? 'active-sports' : ''}`}
                onClick={() => {
                  setSidebarDomain('sports');
                  showToast('Sportsbook preview — all 8 Stake Originals are live in Casino', 'info');
                }}
              >
                Sports
              </button>
            )}
          </div>

          {/* All 8 Playable Stake Originals */}
          <div className="rail-card">
            {!sidebarCollapsed && <div className="rail-card-heading">Stake Originals</div>}
            {GAME_CATALOG.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`rail-nav-item ${activeGame === g.id ? 'active' : ''}`}
                onClick={() => handleSelectGame(g.id)}
                title={g.name}
              >
                <NavGameIcon id={g.id} size={16} className="rail-nav-icon" />
                {!sidebarCollapsed && <span>{g.name}</span>}
              </button>
            ))}
          </div>

          <div className="rail-card">
            {!sidebarCollapsed && <div className="rail-card-heading">Platform</div>}
            {[
              { label: 'Promotions', icon: Gift },
              { label: 'Affiliate', icon: Users },
              { label: 'VIP Club', icon: Trophy },
              { label: 'Blog', icon: BookOpen },
              { label: 'Forum', icon: MessageSquare },
              { label: 'Sponsorships', icon: Star },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  className="rail-nav-item"
                  onClick={() => showToast(`${item.label} — Stake Originals Suite`, 'info')}
                  title={item.label}
                >
                  <Icon size={15} className="rail-nav-icon" />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </div>

          <div className="rail-card rail-card-bottom">
            <button
              type="button"
              className="rail-nav-item"
              onClick={() => showToast('Client-side Provably Fair Sandbox', 'info')}
              title="Live Support"
            >
              <Headphones size={15} className="rail-nav-icon" />
              {!sidebarCollapsed && <span>Live Support</span>}
            </button>
            <button
              type="button"
              className="rail-nav-item"
              onClick={() => showToast('Language: English', 'info')}
              title="Language: English"
            >
              <Globe size={15} className="rail-nav-icon" />
              {!sidebarCollapsed && <span>Language: English</span>}
            </button>
            <button
              type="button"
              className="rail-nav-item rail-bankroll-link"
              onClick={scrollToBankroll}
              title="Paper Bankroll Manager"
            >
              <Coins size={15} className="rail-nav-icon" />
              {!sidebarCollapsed && <span>Paper Bankroll ↓</span>}
            </button>
          </div>
        </aside>

        {/* Main Scrollable Column */}
        <main className="stake-main-column">
          {/* Mobile Horizontal Quick-Switch Pill Bar (All 8 Playable Stake Originals) */}
          <div className="mobile-game-switcher-bar" aria-label="Stake Originals Quick Switch">
            <div className="mobile-game-pills mobile-pills-scroll">
              {GAME_CATALOG.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`mobile-game-pill ${activeGame === g.id ? 'active' : ''}`}
                  onClick={() => handleSelectGame(g.id)}
                >
                  <NavGameIcon id={g.id} size={14} />
                  <span>{g.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* =================================================================
              GAME CONTAINER CARD (1200px PC / Full-Width Mobile)
             ================================================================= */}
          <section className={`stake-game-frame ${theaterMode ? 'is-theater' : ''}`}>
            {activeGame === 'crash' && <CrashStage {...commonGameProps} />}
            {activeGame === 'dice' && <DiceStage {...commonGameProps} />}
            {activeGame === 'limbo' && <LimboStage {...commonGameProps} />}
            {activeGame === 'keno' && <KenoStage {...commonGameProps} />}
            {activeGame === 'wheel' && <WheelStage {...commonGameProps} />}
            {activeGame === 'blackjack' && <BlackjackStage {...commonGameProps} />}

            {activeGame === 'mines' && (
              <MinesStage
                balance={paperBalance}
                currency={currency}
                mineCount={minesCount}
                betAmount={minesBet}
                instantBet={instantBet}
                showMaxButton={showMaxButton}
                hotkeysEnabled={commonGameProps.hotkeysEnabled}
                mathMode={mathMode}
                onMineCountChange={setMinesCount}
                onBetAmountChange={setMinesBet}
                onDebitWallet={debitWalletSync}
                onSettleMinesRound={handleSettleMinesRound}
                getLiveBalance={getLiveBalance}
                consumeProvablyFairNonce={consumeProvablyFairNonce}
                walletBaselineSignal={walletBaselineSignal}
                onInsufficientBalance={notifyInsufficientBalance}
                onMinesActiveChange={setMinesRoundActive}
              />
            )}

            {activeGame === 'plinko' && (
              <div className="stake-game-body">
                <aside className="stake-sidebar plinko-sidebar">
                  <div className="stake-mode-toggle mobile-order-mode">
                    <button
                      type="button"
                      className={`stake-mode-btn ${plinkoMode === 'manual' ? 'active' : ''}`}
                      onClick={() => {
                        plinkoAudio.playClick();
                        stopPlinkoAuto();
                        setPlinkoMode('manual');
                      }}
                    >
                      Manual
                    </button>
                    <button
                      type="button"
                      className={`stake-mode-btn ${plinkoMode === 'auto' ? 'active' : ''}`}
                      onClick={() => {
                        plinkoAudio.playClick();
                        setPlinkoMode('auto');
                      }}
                    >
                      Auto
                    </button>
                  </div>

                  <div className="stake-field mobile-order-bet">
                    <div className="stake-field-label">
                      <label htmlFor="plinko-bet-input">Bet Amount</label>
                      <span className="stake-field-hint mono-val">
                        {formatMoney(plinkoBet, currency)}
                      </span>
                    </div>
                    <div
                      className={`stake-bet-row ${plinkoAutoRunning ? 'is-disabled' : ''} ${
                        plinkoBetShake ? 'input-error-shake' : ''
                      }`}
                    >
                      <div className="stake-bet-input-wrap">
                        <input
                          id="plinko-bet-input"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={plinkoBetText}
                          disabled={plinkoAutoRunning}
                          onChange={(e) => {
                            setPlinkoBetText(e.target.value);
                            const parsed = parseFloat(e.target.value);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              setPlinkoBet(roundCurrency(parsed, currCfg.decimals));
                            }
                          }}
                        />
                        <CurrencyBadgeSvg currency={currency} size={16} />
                      </div>
                      <button
                        type="button"
                        className="stake-mod-btn"
                        disabled={plinkoAutoRunning}
                        onClick={() => {
                          plinkoAudio.playClick();
                          applyPlinkoBet(Math.max(0, plinkoBet / 2));
                        }}
                      >
                        ½
                      </button>
                      <span className="stake-mod-sep" />
                      <button
                        type="button"
                        className="stake-mod-btn"
                        disabled={plinkoAutoRunning}
                        onClick={() => {
                          plinkoAudio.playClick();
                          applyPlinkoBet(Math.min(paperBalance, plinkoBet * 2));
                        }}
                      >
                        2×
                      </button>
                      {showMaxButton && (
                        <>
                          <span className="stake-mod-sep" />
                          <button
                            type="button"
                            className="stake-mod-btn stake-mod-max"
                            disabled={plinkoAutoRunning}
                            onClick={() => {
                              plinkoAudio.playClick();
                              applyPlinkoBet(paperBalance);
                            }}
                          >
                            Max
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="plinko-params-group mobile-order-params">
                    <div className="stake-field">
                      <div className="stake-field-label">
                        <label htmlFor="plinko-risk-select">Risk</label>
                      </div>
                      <div className="stake-select-wrap">
                        <select
                          id="plinko-risk-select"
                          className="stake-dropdown"
                          value={risk}
                          disabled={plinkoAutoRunning || activeBallCount > 0}
                          onChange={(e) => setRisk(e.target.value as RiskLevel)}
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="expert">Expert</option>
                        </select>
                        <ChevronDown size={15} className="stake-dropdown-chevron" />
                      </div>
                    </div>

                    <div className="stake-field">
                      <div className="stake-field-label">
                        <label htmlFor="plinko-rows-select">Rows</label>
                      </div>
                      <div className="stake-select-wrap">
                        <select
                          id="plinko-rows-select"
                          className="stake-dropdown"
                          value={rows}
                          disabled={plinkoAutoRunning || activeBallCount > 0}
                          onChange={(e) => setRows(Number(e.target.value) as RowCount)}
                        >
                          {ROW_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={15} className="stake-dropdown-chevron" />
                      </div>
                    </div>
                  </div>

                  {plinkoMode === 'auto' && (
                    <div className="stake-field mobile-order-params">
                      <div className="stake-field-label">
                        <label htmlFor="plinko-auto-bets">Number of Bets</label>
                      </div>
                      <div className="stake-bet-input-wrap standalone-input">
                        <input
                          id="plinko-auto-bets"
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="10000"
                          value={plinkoAutoCount}
                          disabled={plinkoAutoRunning}
                          onChange={(e) =>
                            setPlinkoAutoCount(
                              Math.max(0, Math.floor(Number(e.target.value) || 0))
                            )
                          }
                        />
                        <button
                          type="button"
                          className="stake-inf-btn"
                          disabled={plinkoAutoRunning}
                          onClick={() => setPlinkoAutoCount(0)}
                          title="Infinite bets (0)"
                        >
                          <InfinityIcon size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  {plinkoMode === 'manual' ? (
                    <button
                      type="button"
                      className="stake-bet-cta mobile-order-cta"
                      onClick={() => dropSinglePlinkoBall()}
                    >
                      Bet
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`mobile-order-cta ${
                        plinkoAutoRunning ? 'stake-bet-cta stake-bet-stop' : 'stake-bet-cta'
                      }`}
                      onClick={togglePlinkoAuto}
                    >
                      {plinkoAutoRunning
                        ? plinkoAutoRemaining > 0
                          ? `Stop Autobet (${plinkoAutoRemaining})`
                          : 'Stop Autobet'
                        : 'Start Autobet'}
                    </button>
                  )}
                </aside>

                <div className="stake-canvas-stage plinko-canvas-stage">
                  <PlinkoBoard
                    ref={plinkoBoardRef}
                    rows={rows}
                    risk={risk}
                    betAmount={plinkoBet}
                    currency={currency}
                    recentMultipliers={recentMultipliers}
                    onBallLand={handlePlinkoBallLand}
                    onActiveCountChange={setActiveBallCount}
                  />
                </div>
              </div>
            )}

            {/* Unified Game Footer Utility Bar (Settings Popover matches pc_ref_14.png) */}
            <div className="stake-game-footer">
              <div className="stake-footer-icons">
                <div className="footer-settings-wrap">
                  <button
                    type="button"
                    className={`stake-footer-icon-btn ${settingsOpen ? 'active-white' : ''}`}
                    onClick={() => setSettingsOpen((v) => !v)}
                    title="Game Settings"
                    aria-label="Game Settings"
                  >
                    <Settings size={16} />
                  </button>
                  {settingsOpen && (
                    <div className="footer-settings-popover">
                      <div className="settings-pop-vol">
                        <div className="settings-pop-row">
                          <label>
                            {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />} Volume
                          </label>
                          <span className="mono-val">
                            {soundEnabled ? `${Math.round(soundVolume * 100)}%` : 'Muted'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={soundEnabled ? soundVolume : 0}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            setSoundVolume(v);
                            setSoundEnabled(v > 0);
                          }}
                          className="settings-vol-slider"
                        />
                      </div>
                      <div className="settings-pop-row">
                        <label>
                          <Zap size={13} /> Instant Play
                        </label>
                        <input
                          type="checkbox"
                          checked={instantBet}
                          onChange={(e) => setInstantBet(e.target.checked)}
                        />
                      </div>
                      <div className="settings-pop-row">
                        <label>
                          <Sparkles size={13} /> Animations
                        </label>
                        <input
                          type="checkbox"
                          checked={animationsEnabled}
                          onChange={(e) => setAnimationsEnabled(e.target.checked)}
                        />
                      </div>
                      <div className="settings-pop-row">
                        <label>
                          <Coins size={13} /> Max Amount
                        </label>
                        <input
                          type="checkbox"
                          checked={showMaxButton}
                          onChange={(e) => setShowMaxButton(e.target.checked)}
                        />
                      </div>
                      <div className="settings-pop-row">
                        <label>
                          <Keyboard size={13} /> Hotkeys
                        </label>
                        <input
                          type="checkbox"
                          checked={hotkeysEnabled}
                          onChange={(e) => setHotkeysEnabled(e.target.checked)}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className={`stake-footer-icon-btn ${liveStatsOpen ? 'active-white' : ''}`}
                  onClick={() => {
                    plinkoAudio.playClick();
                    setLiveStatsOpen((v) => !v);
                  }}
                  title="Live Stats"
                  aria-label="Toggle Live Stats HUD"
                >
                  <BarChart2 size={16} />
                </button>

                <button
                  type="button"
                  className={`stake-footer-icon-btn desktop-only-btn ${theaterMode ? 'active-white' : ''}`}
                  onClick={() => {
                    plinkoAudio.playClick();
                    setTheaterMode((v) => !v);
                  }}
                  title="Theater Mode"
                  aria-label="Toggle Theater Mode"
                >
                  <Maximize2 size={15} />
                </button>

                <button
                  type="button"
                  className="stake-footer-icon-btn"
                  onClick={() => setSoundEnabled((v) => !v)}
                  title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
                  aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
                >
                  {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                </button>

                <button
                  type="button"
                  className={`stake-footer-icon-btn desktop-only-btn ${
                    hotkeysEnabled ? 'active-green' : ''
                  }`}
                  onClick={() => setHotkeysEnabled((v) => !v)}
                  title={activeGameMeta.hotkeys}
                  aria-label="Toggle Hotkeys"
                >
                  <Keyboard size={16} />
                </button>
              </div>

              <div className="stake-footer-watermark" aria-hidden="true">
                <StakeWordmarkSvg height={19} color="#557086" />
              </div>

              <div className="stake-footer-right">
                <button
                  type="button"
                  className="stake-fairness-btn"
                  onClick={() => {
                    plinkoAudio.playClick();
                    setFairnessOpen(true);
                  }}
                >
                  <ShieldCheck size={15} />
                  <span>Fairness</span>
                </button>
              </div>
            </div>
          </section>

          {/* =================================================================
              BELOW-GAME INFORMATION ACCORDION
             ================================================================= */}
          <section className={`stake-info-accordion ${theaterMode ? 'is-theater' : ''}`}>
            <button
              type="button"
              className="info-accordion-header"
              onClick={() => setInfoExpanded((v) => !v)}
              aria-expanded={infoExpanded}
            >
              <div className="info-accordion-left">
                <h2>{activeGameMeta.name}</h2>
                <span className="info-originals-badge">Stake Originals</span>
                <span className="info-edge-pill mono-val">Edge: {activeGameMeta.edge}</span>
              </div>
              <div className="info-accordion-right">
                <span className="info-summary-hint mono-val col-hide-sm">
                  {activeGame === 'plinko'
                    ? `${rows} Rows · ${risk.charAt(0).toUpperCase() + risk.slice(1)} · Max ${plinkoMaxMult.toLocaleString('en-US')}×`
                    : activeGame === 'mines'
                      ? `${minesCount} ${minesCount === 1 ? 'Mine' : 'Mines'} · ${25 - minesCount} Gems · 99.00% RTP`
                      : `Provably Fair · HMAC-SHA256`}
                </span>
                {infoExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </div>
            </button>

            {infoExpanded && (
              <div className="info-accordion-body">
                <div className="info-detail-grid">
                  <div>
                    <h4>
                      Stake Originals {activeGameMeta.name} ({activeGame === 'plinko' ? `${plinkoRtpPct}%` : activeGame === 'blackjack' ? '99.43%' : '99.00%'} RTP)
                    </h4>
                    <p>{activeGameMeta.tagline}</p>
                  </div>
                  <div className="info-hotkeys-box">
                    <span>Hotkeys</span>
                    <div>{activeGameMeta.hotkeys}</div>
                  </div>
                </div>
                {activeGame === 'mines' && (
                  <div className="info-ladder-strip" style={{ marginTop: 12 }}>
                    {minesLadder.slice(0, 14).map((step) => (
                      <div key={step.gems} className="info-ladder-pill">
                        <span className="ladder-gems">{step.gems} Gems</span>
                        <strong className="mono-val">{formatMinesMultiplier(step.multiplier)}</strong>
                        <span className="ladder-chance">{formatProbability(step.chance)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* =================================================================
              LIVE BETS TABLE + AUTHENTIC STAKE DARK SITE FOOTER
             ================================================================= */}
          <LiveBetsSection
            allBets={allBets}
            myBets={myBets}
            onSelectGame={handleSelectGame}
            onInspectBet={(row) => setInspectedBet(row)}
            onOpenFairness={() => setFairnessOpen(true)}
            onScrollToBankroll={scrollToBankroll}
          />

          <div className="below-fold-spacer" aria-hidden="true" />

          {/* =================================================================
              HIDDEN BELOW-THE-FOLD PAPER MONEY BANKROLL MANAGER
             ================================================================= */}
          <PaperBankrollManager
            balance={paperBalance}
            currency={currency}
            auditLog={auditLog}
            autoResetProfitOnTopUp={autoResetProfitOnTopUp}
            simulateLiveBets={simulateLiveBets}
            mathMode={mathMode}
            onSetExactBalance={handleSetExactBalance}
            onQuickAddBalance={handleQuickAddBalance}
            onCurrencyChange={handleCurrencyChange}
            onResetProfit={handleResetLiveStats}
            onToggleAutoResetProfit={setAutoResetProfitOnTopUp}
            onToggleSimulateLiveBets={setSimulateLiveBets}
            onMathModeChange={(nextMode) => {
              if (minesRoundActive) {
                showToast('Finish your active Mines round before switching math modes', 'info');
                return;
              }
              setMathMode(nextMode);
              retentionStateRef.current = createInitialRetentionState(balanceRef.current);
              setWalletBaselineSignal((prev) => ({
                balance: balanceRef.current,
                version: prev.version + 1,
              }));
              showToast(
                nextMode === 'fair'
                  ? 'Switched to Stake 99% Provably Fair HMAC-SHA256 math'
                  : 'Switched to House Retention Sim mode',
                'info'
              );
            }}
            onScrollBackToTop={scrollBackToTop}
          />
        </main>
      </div>

      {/* =====================================================================
          FIXED 5-ITEM MOBILE BOTTOM NAVIGATION BAR (< 768px)
         ===================================================================== */}
      <MobileBottomNav
        activeTab={mobileTab}
        onSelectBrowse={() => {
          plinkoAudio.playClick();
          setMobileTab('browse');
          setMobileSidebarOpen((v) => !v);
        }}
        onSelectCasino={() => {
          plinkoAudio.playClick();
          setMobileSidebarOpen(false);
          setChatSheetOpen(false);
          setQuickSwitchOpen(false);
          scrollBackToTop();
        }}
        onSelectBets={() => {
          plinkoAudio.playClick();
          scrollToLiveBets();
        }}
        onSelectSports={() => {
          plinkoAudio.playClick();
          setMobileTab('sports');
          setQuickSwitchOpen(true);
        }}
        onSelectChat={() => {
          plinkoAudio.playClick();
          setMobileTab('chat');
          setChatSheetOpen(true);
        }}
      />

      {/* =====================================================================
          OVERLAYS, BOTTOM SHEETS & MODALS
         ===================================================================== */}
      <LiveStatsHUD
        open={liveStatsOpen}
        currency={currency}
        statsByScope={liveStats}
        onReset={handleResetLiveStats}
        onClose={() => setLiveStatsOpen(false)}
      />

      <ProvablyFairModal
        open={fairnessOpen}
        activeGame={activeGame}
        seeds={seeds}
        defaultRows={rows}
        defaultRisk={risk}
        defaultMines={minesCount}
        onRotateWithNewClientSeed={handleRotateWithNewClientSeed}
        onClose={() => setFairnessOpen(false)}
      />

      <MobileChatSheet
        open={chatSheetOpen}
        onClose={() => {
          setChatSheetOpen(false);
          setMobileTab('casino');
        }}
      />

      <MobileQuickSwitcherSheet
        open={quickSwitchOpen}
        activeGame={activeGame}
        onSelectGame={handleSelectGame}
        onClose={() => {
          setQuickSwitchOpen(false);
          setMobileTab('casino');
        }}
      />

      {/* Stake Bet Receipt Modal (Mines 5x5 + Keno 8x5 visual snapshots) */}
      {inspectedBet && (
        <div
          className="stake-modal-backdrop"
          onClick={() => setInspectedBet(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Bet Details"
        >
          <div className="stake-modal-card bet-receipt-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-drag-pill" aria-hidden="true" />
            <div className="stake-modal-header">
              <div className="stake-modal-title">
                <NavGameIcon id={inspectedBet.game.toLowerCase() as StakeGameId} size={17} className="text-emerald" />
                <h3>Bet</h3>
              </div>
              <button
                type="button"
                className="stake-modal-close"
                onClick={() => setInspectedBet(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="stake-modal-body bet-receipt-body">
              <div className="bet-receipt-meta">
                <strong>
                  {inspectedBet.game}: #{inspectedBet.id.slice(-8).toUpperCase()}
                </strong>
                <span>
                  Placed by <strong>{inspectedBet.user}</strong> at {inspectedBet.time}
                </span>
              </div>

              <div className="bet-receipt-stats">
                <div className="receipt-stat-line">
                  <span>Bet</span>
                  <strong className="mono-val cell-money">
                    <span>{formatMoneyNumber(inspectedBet.betAmount, inspectedBet.currency)}</span>
                    <CurrencyBadgeSvg currency={inspectedBet.currency} size={14} />
                  </strong>
                </div>
                <div className="receipt-stat-line">
                  <span>Multiplier</span>
                  <strong className="mono-val">{inspectedBet.multiplier.toFixed(2)}×</strong>
                </div>
                <div className="receipt-stat-line">
                  <span>Payout</span>
                  <strong
                    className={`mono-val cell-money ${
                      inspectedBet.payout >= inspectedBet.betAmount ? 'text-emerald' : 'text-rose'
                    }`}
                  >
                    <span>{formatMoneyNumber(inspectedBet.payout, inspectedBet.currency)}</span>
                    <CurrencyBadgeSvg currency={inspectedBet.currency} size={14} />
                  </strong>
                </div>
              </div>

              {inspectedBet.minesSnapshot && (
                <div className="pf-mines-mini-grid receipt-mines-grid">
                  {Array.from({ length: 25 }, (_, i) => {
                    const isMine = inspectedBet.minesSnapshot!.mineTiles.includes(i);
                    const isPickedSafe = inspectedBet.minesSnapshot!.revealedSafeTiles.includes(i);
                    const isBoom = inspectedBet.minesSnapshot!.explodedTile === i;
                    return (
                      <div key={i} className={`pf-mini-tile ${isBoom ? 'is-mine' : ''}`}>
                        {isMine ? (
                          <MinesBombSvg dimmed={!isBoom} />
                        ) : (
                          <MinesGemSvg dimmed={!isPickedSafe} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {inspectedBet.kenoSnapshot && (
                <div className="pf-keno-mini-grid receipt-keno-grid">
                  {Array.from({ length: 40 }, (_, i) => {
                    const n = i + 1;
                    const sel = inspectedBet.kenoSnapshot!.selected.includes(n);
                    const drw = inspectedBet.kenoSnapshot!.drawn.includes(n);
                    const cls =
                      sel && drw
                        ? 'is-hit'
                        : drw
                          ? 'is-miss'
                          : sel
                            ? 'is-sel'
                            : '';
                    return (
                      <div key={n} className={`pf-keno-cell mono-val ${cls}`}>
                        {n}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Wallet Modal */}
      {walletModalOpen && (
        <div
          className="stake-modal-backdrop"
          onClick={() => setWalletModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Paper Wallet"
        >
          <div className="stake-modal-card wallet-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-drag-pill" aria-hidden="true" />
            <div className="stake-modal-header">
              <div className="stake-modal-title">
                <Coins size={18} className="text-emerald" />
                <h3>Wallet</h3>
              </div>
              <button
                type="button"
                className="stake-modal-close"
                onClick={() => setWalletModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="stake-modal-body wallet-modal-body">
              <div className="wallet-balance-panel">
                <span>Available Paper Balance ({currency})</span>
                <div className="wallet-balance-readout mono-val">
                  <CurrencyBadgeSvg currency={currency} size={22} />
                  <strong>{formatMoney(paperBalance, currency)}</strong>
                </div>
              </div>

              <div className="wallet-quick-grid">
                {currCfg.quickAdds.slice(0, 4).map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    className="bankroll-chip-btn"
                    onClick={() => handleQuickAddBalance(delta)}
                  >
                    +{currCfg.symbol}
                    {delta >= 1 ? delta.toLocaleString('en-US') : delta}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="scroll-top-cta wallet-full-mgr-btn"
                onClick={scrollToBankroll}
              >
                Open Full Paper Bankroll Manager ↓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="stake-toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`stake-toast toast-${t.tone}`}>
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
