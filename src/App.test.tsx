import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from './App';
import { MinesStage } from './components/MinesStage';
import { CrashStage } from './components/games/CrashStage';
import { DiceStage } from './components/games/DiceStage';
import { LimboStage } from './components/games/LimboStage';
import { KenoStage } from './components/games/KenoStage';
import { WheelStage } from './components/games/WheelStage';
import { BlackjackStage } from './components/games/BlackjackStage';
import { GameStageCommonProps } from './components/games/sharedTypes';
import { createInitialRetentionState } from './engine/adaptiveHook';

const mockCommon: GameStageCommonProps = {
  balance: 10000,
  currency: 'USD',
  instantPlay: false,
  animationsEnabled: true,
  showMaxButton: false,
  hotkeysEnabled: true,
  mathMode: 'retention',
  retentionStateRef: { current: createInitialRetentionState(10000) },
  onDebitWallet: () => true,
  onCreditWallet: () => {},
  onRecordBet: () => {},
  getLiveBalance: () => 10000,
  consumeProvablyFairNonce: () => ({
    serverSeed: 'test-server',
    clientSeed: 'test-client',
    nonce: 0,
  }),
  onInsufficientBalance: () => {},
};

describe('Stake Originals 8-Game Suite SSR Render', () => {
  it('renders global shell, all 8 Originals links, Mobile Bottom Nav, Live Bets, and below-fold Bankroll Manager', () => {
    const html = renderToString(<App />);
    for (const label of [
      'Stake',
      'Wallet',
      'Crash',
      'Dice',
      'Limbo',
      'Keno',
      'Wheel',
      'Blackjack',
      'Plinko',
      'Mines',
      'Fairness',
      'All Bets',
      'High Rollers',
      'Mobile Navigation',
      'Browse',
      'Casino',
      'Sports',
      'Chat',
      'Paper Money Bankroll &amp; Sandbox Controls',
      'Scroll Back to Stake View',
    ]) {
      expect(html).toContain(label);
    }
  });

  it('renders all 7 individual game stages (Mines, Crash, Dice, Limbo, Keno, Wheel, Blackjack) cleanly', () => {
    const renderPlain = (el: React.ReactElement) =>
      renderToString(el).replace(/<!-- -->/g, '');

    const minesHtml = renderPlain(
      <MinesStage
        balance={10000}
        currency="USD"
        mineCount={3}
        betAmount={10}
        instantBet={false}
        hotkeysEnabled={true}
        mathMode="fair"
        onMineCountChange={() => {}}
        onBetAmountChange={() => {}}
        onDebitWallet={() => true}
        onSettleMinesRound={() => {}}
        getLiveBalance={() => 10000}
        consumeProvablyFairNonce={mockCommon.consumeProvablyFairNonce}
        walletBaselineSignal={{ balance: 10000, version: 0 }}
        onInsufficientBalance={() => {}}
      />
    );
    expect(minesHtml).toContain('5 by 5 Mines Board');
    expect(minesHtml).toContain('22 Gems');

    const crashHtml = renderPlain(<CrashStage {...mockCommon} />);
    expect(crashHtml).toContain('Cashout At');
    expect(crashHtml).toContain('Profit on Win');
    expect(crashHtml).toContain('Network Status');
    expect(crashHtml).toContain('Toggle Crash History');
    expect(crashHtml).toContain('Starting in 5.0s');

    const diceHtml = renderPlain(<DiceStage {...mockCommon} />);
    expect(diceHtml).toContain('Roll Over');
    expect(diceHtml).toContain('Win Chance');
    expect(diceHtml).not.toContain('Select Strategy');
    expect(diceHtml).not.toContain('Martingale');

    const limboHtml = renderPlain(<LimboStage {...mockCommon} />);
    expect(limboHtml).toContain('Target Multiplier');
    expect(limboHtml).toContain('1.00×');

    const kenoHtml = renderPlain(<KenoStage {...mockCommon} />);
    expect(kenoHtml).toContain('8 by 5 Keno Board');
    expect(kenoHtml).toContain('Keno tile 40');

    const wheelHtml = renderPlain(<WheelStage {...mockCommon} />);
    expect(wheelHtml).toContain('Segments');
    expect(wheelHtml).toContain('4.00×');

    const bjHtml = renderPlain(<BlackjackStage {...mockCommon} />);
    expect(bjHtml).toContain('BLACKJACK PAYS 3 TO 2');
    expect(bjHtml).toContain('INSURANCE PAYS 2 TO 1');
    expect(bjHtml).toContain('Split');
    expect(bjHtml).toContain('Double');
  });
});
