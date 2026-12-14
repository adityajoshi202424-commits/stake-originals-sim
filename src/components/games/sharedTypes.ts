import type { MutableRefObject } from 'react';
import { CurrencyCode } from '../../engine/plinkoMath';
import { RetentionEngineState } from '../../engine/adaptiveHook';
import { SimulationMathMode } from '../PaperBankrollManager';
import { LiveBetRow } from '../LiveBetsSection';

export type StakeGameId =
  | 'plinko'
  | 'mines'
  | 'crash'
  | 'dice'
  | 'limbo'
  | 'keno'
  | 'wheel'
  | 'blackjack';

export type StakeGameDisplayName =
  | 'Plinko'
  | 'Mines'
  | 'Crash'
  | 'Dice'
  | 'Limbo'
  | 'Keno'
  | 'Wheel'
  | 'Blackjack';

export interface SettledGameBet {
  game: StakeGameDisplayName;
  betAmount: number;
  multiplier: number;
  payout: number;
  profit: number;
  won: boolean;
  minesSnapshot?: LiveBetRow['minesSnapshot'];
  kenoSnapshot?: LiveBetRow['kenoSnapshot'];
}

export interface GameStageCommonProps {
  balance: number;
  currency: CurrencyCode;
  instantPlay: boolean;
  animationsEnabled: boolean;
  showMaxButton: boolean;
  hotkeysEnabled: boolean;
  mathMode: SimulationMathMode;
  retentionStateRef: MutableRefObject<RetentionEngineState>;
  onDebitWallet: (amount: number) => boolean;
  onCreditWallet: (amount: number) => void;
  onRecordBet: (bet: SettledGameBet) => void;
  getLiveBalance: () => number;
  consumeProvablyFairNonce: () => { serverSeed: string; clientSeed: string; nonce: number };
  onInsufficientBalance: () => void;
}
