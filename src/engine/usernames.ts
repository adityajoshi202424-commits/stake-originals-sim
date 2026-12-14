/**
 * Verified 400 unique Stake-style usernames (zero duplicates) for Live Bets,
 * Live Community Chat, and Crash Live Multiplayer Leaderboard.
 */
export const LIVE_CHAT_USERNAMES: readonly string[] = [
  // Crypto & DeFi (1-50)
  'SatoshiFlip', 'SolanaSniper', 'JitoTipper', 'EthWhale99', 'BtcMaxi_0x',
  'DeFiDegen42', 'GweiHunter', 'GasFeePain', 'RugPullSurvivor', 'PumpFunKing',
  'LedgerLocked', 'VaultedBTC', 'UsdtPrinter', 'TetherLord', 'HodlTillZero',
  'WAGMI_2026', 'NGMI_Vibes', 'MoonBoy777', 'ApeInHard', 'LiquidatedX',
  'PerpTrader9', 'Leverage100x', 'ShortSqueezed', 'BullRunRavi', 'BearMarketPro',
  'MetaMasker', 'PhantomVault', 'HyperLiquid8', 'DexScreener', 'MemecoinZ',
  'OnChainGhost', 'BlockHeight', 'HashRate99', 'NonceZero', 'SeedPhraseX',
  'ColdWalletK', 'StakeWhale88', 'KryptonAce', 'AltcoinAndy', 'PepeMaximus',
  'DogeFather07', 'ShibaRunner', 'BonkMaster', 'WifHatHolder', 'ArbBot_Pro',
  'MevSearcher', 'FlashLoaned', 'YieldFarmerX', 'TokenBurner', 'ChainLink99',

  // High-Roller & Originals (51-100)
  'AllInOrBust', 'MartingaleX', 'HighRollerK', 'VIP_Obsidian', 'PlatinumIV',
  'DiamondVIP7', 'RakebackKing', 'ReloadReady', 'WeeklyBonus', 'MonthlyDrop',
  'Plinko1000x', 'LimboHunter', 'Crash200x', 'MinesSweeper', 'KenoGod88',
  'DiceSniper', 'WheelSpinner', 'BlackJack21x', 'DoubleDown9', 'SplitAcesPro',
  'SoftSeventeen', 'NoBustZone', 'HitMeAgain', 'StandOn20', 'DealerBusted',
  'MaxWinOnly', 'GreenPayout', 'ProfitModeOn', 'TiltControl', 'ZeroHouseEdge',
  'LuckBox999', 'VarianceKing', 'EdgeLord77', 'CashoutEarly', 'GreedKillsMe',
  'OneMoreSpin', 'LastBulletX', 'FullSendBet', 'SendItNow99', 'RawBalance',
  'Vaulted10k', 'BigJuiceWin', 'MegaHit2026', 'UltraMulti', 'JackpotChaser',
  'SpinDoctorX', 'RollOver98', 'UnderTwoPct', 'GemFinder24', 'BombDodger',

  // South Asian & Everyday Handles (101-150)
  'Aarav_07', 'RohanVlogs', 'KabirPlayz', 'VihaanX', 'Reyansh_99',
  'SiddharthK', 'DevanshPro', 'KaranSingh8', 'ArjunM_01', 'Pranav_OP',
  'Gourav50104', 'Hasrat25', 'VikramBets', 'Nikhil_GG', 'Rishabh_21',
  'IshaanG_09', 'VarunD_X', 'AniketSharma', 'Mayank_007', 'SaurabhRaj',
  'Shubham_24', 'YashwantK', 'Deepak_IND', 'PiyushVerma', 'Tushar_98',
  'AkashPatel', 'Manish_Live', 'RahulDrifts', 'KunalB_88', 'NamanS_2026',
  'Abhishek_04', 'MohitKumar9', 'Ayush_YT', 'ChiragJain', 'Kartik_360',
  'Sanket_M', 'Pratik_777', 'OmkarDesai', 'Tejas_OP', 'NitinRao_11',
  'Gaurav_2002', 'SumitMehta', 'VivekNair', 'SameerKhan', 'Tarun_009',
  'Parth_G', 'Lakshya99', 'Dhruv_Ace', 'Raghav_X1', 'Anshul_23',

  // Global Everyday Handles (151-200)
  'Alex_V', 'Marcus94', 'Liam_UK', 'Noah_CA', 'LucasBR_10',
  'Mateo_ARG', 'Sofia_M', 'Chloe_99', 'Hannah_K', 'Daniel_DE',
  'Lukas_AT', 'Jonas_SE', 'Emil_NO', 'Mikkel_DK', 'Sven_NL',
  'Hugo_FR', 'Theo_75', 'Enzo_IT', 'Marco_RM', 'Diego_MX',
  'Carlos_ES', 'Javier_08', 'Pedro_PT', 'Rafael_SP', 'Thiago_RJ',
  'Bruno_1998', 'Gabriel_X', 'Felipe_GG', 'Matheus99', 'Igor_PL',
  'Kamil_92', 'Piotr_WAW', 'Tomasz_K', 'Jakub_CZ', 'Marek_SK',
  'Ivan_BG', 'Nikola_RS', 'Luka_HR', 'Andrei_RO', 'Vlad_UA',
  'Dmitry_91', 'Artem_KZ', 'Kerem_TR', 'Emre_IST', 'Caner_34',
  'Yusuf_97', 'Omar_DXB', 'Tariq_AE', 'Zaid_KSA', 'Hassan_22',

  // East Asian, SEA & Oceania (201-250)
  'Kenji_JP', 'Haruto_88', 'RenTakahashi', 'Yuki_Tokyo', 'Sora_99',
  'MinJun_KR', 'JiHoon_01', 'SeungHo_GG', 'Hyun_777', 'TaeYang_X',
  'WeiChen_SG', 'JunWei_MY', 'ZhiHao_88', 'KaiXuan', 'Darren_SG',
  'RyanTan_96', 'MarcusLim', 'JasonNg_21', 'Kelvin_HK', 'IvanChan',
  'Budi_ID', 'Rizky_IDN', 'Dimas_JKT', 'Fajar_99', 'Reza_Play',
  'Nattapong_TH', 'Somchai_BKK', 'TuanAnh_VN', 'MinhDuc_88', 'HoangNam',
  'Carlo_PH', 'Marky_MNL', 'Jayson_PH', 'Paolo_09', 'Angelo_24',
  'Lachlan_AU', 'Jacko_SYD', 'Callum_MEL', 'Brodie_NZ', 'Toby_AU99',
  'Mitch_QLD', 'Sammy_PER', 'Kieran_NZ', 'Dylan_04', 'Aidan_95',
  'Connor_IE', 'Sean_DUB', 'Ryan_SCO', 'Callum_UK', 'Owen_WAL',

  // Gaming, Racing & Esports (251-300)
  'SparkyCOD', 'ShadowBet', 'VortexAim', 'Snipez_4K', 'ClutchOrKick',
  'NoScope99', 'HeadshotX', 'FragMaster', 'ZeroPingPro', 'LagSwitch',
  'FlickShot7', 'AceClutch', 'RadiantVal', 'GlobalElite', 'ApexPred_X',
  'WraithMain', 'JettDash', 'ReynaDiff', 'SovaLineup', 'OmenSmoke',
  'GhostRecon8', 'PhantomOps', 'Tactical99', 'StealthK', 'NightHawkX',
  'CyberWolf7', 'NeonViper', 'PixelReaper', 'GlitchKing', 'ByteCrusher',
  'TurboDrift', 'NitroBoost', 'ApexRacer', 'MidnightRun', 'StreetKing9',
  'DriftGod_X', 'Redline9k', 'Boosted2JZ', 'GTR_Skyline', 'SupraMK4',
  'KobeFade24', 'MambaMent', 'DunkMaster', 'GoalMachine', 'Striker_10',
  'Freekick9', 'TopBinsFC', 'CleanSheet', 'HatTrickX', 'MatchPoint',

  // Streamer & Live Chat Personas (301-350)
  'RentMoneyGone', 'CoffeeAndBets', '3AM_Session', 'SleepIsWeak', 'BrokeAgain',
  'WifeDontKnow', 'HideTheReceipt', 'JustOneMore', 'TrustTheSeed', 'RiggedCheck',
  'FairnessGuy', 'SeedRotator', 'ClickFast99', 'SpacebarSpam', 'AutoBetAndy',
  'TurboModeOn', 'InstantPlayX', 'NoAnimations', 'LowRiskLarry', 'HighRiskHank',
  'ExpertMode16', 'RowSixteen', 'CenterBucket', 'EdgeHunter', 'ZeroPointTwo',
  'GreenScreen', 'RedCandle99', 'CandleWick', 'StopLossHit', 'TakeProfit',
  'PaperHandsX', 'DiamondGrip', 'IceInVeins', 'ColdBlooded', 'CalmUnderFire',
  'LuckySocks', 'FourLeaf99', 'RabbitFoot', 'KarmaPays', 'VibeCheck26',
  'PizzaFund', 'LamboSoon', 'CivicTurbo', 'BusPassNow', 'NoodleDiet',
  'RamenKing9', 'BobaAddict', 'MatchaLover', 'EspressoShot', 'RedBullWing',

  // Minimal Modern Handles (351-400)
  'kairo', 'zenith_x', 'nyx99', 'velox', 'krypt0',
  'solis', 'vanta_b', 'orion7', 'lyra_k', 'draco_v',
  'aether', 'novax', 'zephyr_', 'prism8', 'quasar',
  'helix_0', 'cipherx', 'matrix9', 'vector_', 'scalar',
  'kronos', 'titan_x', 'atlas99', 'apollo7', 'hermes_',
  'valkyrie', 'fenrir', 'odin_01', 'thor_x', 'loki_88',
  'ronin_k', 'shogun7', 'kitsune', 'raiden_', 'shinobi',
  'maverick', 'renegade', 'outlaw9', 'bandit_', 'nomad_x',
  'strider', 'ranger7', 'hunter_', 'falcon9', 'condor',
  'panther', 'jaguar_', 'cobra_x', 'viper99', 'mantis7',
];

export function pickRandomUsername(): string {
  return LIVE_CHAT_USERNAMES[Math.floor(Math.random() * LIVE_CHAT_USERNAMES.length)];
}

export function pickUniqueUsernames(count: number): string[] {
  const n = Math.min(count, LIVE_CHAT_USERNAMES.length);
  const pool = [...LIVE_CHAT_USERNAMES];
  for (let i = pool.length - 1; i > pool.length - 1 - n; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(pool.length - n);
}
