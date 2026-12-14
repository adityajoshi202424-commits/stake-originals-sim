import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CURRENCIES,
  formatMoney,
  roundCurrency,
} from '../../engine/plinkoMath';
import {
  BlackjackHandOutcome,
  canSplitBlackjackHand,
  evaluateBlackjackHand,
  generateStakeBlackjackDeck,
  PlayingCard,
  resolveBlackjackHand,
} from '../../engine/originalsMath';
import { drawHookedBlackjackCard } from '../../engine/casinoHookEngine';
import { plinkoAudio } from '../../engine/sound';
import { CurrencyBadgeSvg, StakeWordmarkSvg } from '../StakeIcons';
import { GameStageCommonProps } from './sharedTypes';

interface PlayerHandState {
  id: number;
  cards: PlayingCard[];
  bet: number;
  stood: boolean;
  doubled: boolean;
  isSplitHand: boolean;
  outcome: BlackjackHandOutcome | null;
}

type BjPhase = 'idle' | 'insurance' | 'player' | 'dealer' | 'settled';

const SuitGlyphSvg: React.FC<{ suit: PlayingCard['suit'] }> = ({ suit }) => {
  const isRed = suit === 'hearts' || suit === 'diamonds';
  const fill = isRed ? '#e9113c' : '#1a2c38';
  return (
    <svg viewBox="0 0 24 24" className="bj-suit-svg" fill={fill} aria-hidden="true">
      {suit === 'spades' && (
        <path d="M12 2C9 6.5 4 10 4 14.2a4.3 4.3 0 0 0 6.8 3.5c-.2 1.7-.9 3.1-2.3 4.3h7c-1.4-1.2-2.1-2.6-2.3-4.3A4.3 4.3 0 0 0 20 14.2C20 10 15 6.5 12 2Z" />
      )}
      {suit === 'hearts' && (
        <path d="M12 21.2 4.3 13.4A5.1 5.1 0 0 1 12 6.6a5.1 5.1 0 0 1 7.7 6.8L12 21.2Z" />
      )}
      {suit === 'diamonds' && <polygon points="12,2 21,12 12,22 3,12" />}
      {suit === 'clubs' && (
        <path d="M12 3a4 4 0 0 0-3.2 6.4 4.2 4.2 0 1 0 1.9 7.8c-.2 1.8-.9 3.3-2.2 4.3h7c-1.3-1-2-2.5-2.2-4.3a4.2 4.2 0 1 0 1.9-7.8A4 4 0 0 0 12 3Z" />
      )}
    </svg>
  );
};

const BjHitIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="4" y="3" width="12" height="14" rx="2" fill="#ff9d00" fillOpacity="0.22" stroke="#ff9d00" strokeWidth="1.6" />
    <path d="M10 6.5v6M7.5 10l2.5 2.5L12.5 10" stroke="#ff9d00" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BjStandIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M6.5 10.5V5.2a1.1 1.1 0 1 1 2.2 0v3.8M8.7 9V4.2a1.1 1.1 0 1 1 2.2 0V9M10.9 9V5a1.1 1.1 0 1 1 2.2 0v4.8M13.1 9.8V7.2a1.1 1.1 0 1 1 2.2 0v5.3a5 5 0 0 1-5 5h-.8a4.5 4.5 0 0 1-4.3-3.2l-1-3.3a1.1 1.1 0 0 1 2-.8l.8 1.5" stroke="#ed4163" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BjSplitIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M10 15v-3.5L5.5 7M10 11.5 14.5 7M5.5 10V7h3M14.5 10V7h-3" stroke="#4391e7" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BjDoubleIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="3" y="5" width="9" height="12" rx="1.8" stroke="#00e701" strokeWidth="1.5" />
    <rect x="8" y="3" width="9" height="12" rx="1.8" fill="#2f4553" stroke="#00e701" strokeWidth="1.5" />
    <text x="12.5" y="11.5" textAnchor="middle" fill="#00e701" fontSize="7.5" fontWeight="800">2×</text>
  </svg>
);

const CardView: React.FC<{
  card: PlayingCard;
  index: number;
  borderState?: 'active' | 'win' | 'lose' | 'push' | 'none';
}> = ({ card, index, borderState = 'none' }) => {
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  return (
    <div
      className={`bj-card-slot border-${borderState}`}
      style={{
        marginLeft: index === 0 ? 0 : undefined,
        marginTop: `${index * 6}px`,
        zIndex: index + 1,
      }}
    >
      <div className={`bj-card-inner ${card.faceDown ? 'is-facedown' : ''}`}>
        {/* Front Face */}
        <div className={`bj-card-face bj-card-front ${isRed ? 'is-red' : 'is-black'}`}>
          <div className="bj-card-corner">
            <span className="bj-card-rank">{card.rank}</span>
            <SuitGlyphSvg suit={card.suit} />
          </div>
        </div>
        {/* Royal-Blue Stake Back Face */}
        <div className="bj-card-face bj-card-back">
          <StakeWordmarkSvg height={16} color="#ffffff" />
        </div>
      </div>
    </div>
  );
};

export const BlackjackStage: React.FC<GameStageCommonProps> = ({
  balance,
  currency,
  instantPlay,
  animationsEnabled,
  showMaxButton,
  hotkeysEnabled,
  mathMode,
  retentionStateRef,
  onDebitWallet,
  onCreditWallet,
  onRecordBet,
  getLiveBalance,
  consumeProvablyFairNonce,
  onInsufficientBalance,
}) => {
  const cfg = CURRENCIES[currency];

  const [betAmount, setBetAmount] = useState<number>(cfg.quickBets[1] ?? 10);
  const [betText, setBetText] = useState<string>((cfg.quickBets[1] ?? 10).toFixed(cfg.decimals));
  const [betShake, setBetShake] = useState(false);

  const [phase, setPhase] = useState<BjPhase>('idle');
  const [dealerCards, setDealerCards] = useState<PlayingCard[]>([]);
  const [hands, setHands] = useState<PlayerHandState[]>([]);
  const [activeHandIdx, setActiveHandIdx] = useState<number>(0);
  const [insuranceStake, setInsuranceStake] = useState<number>(0);
  const [insuranceBannerText, setInsuranceBannerText] = useState<string | null>(null);

  const deckRef = useRef<PlayingCard[]>([]);
  const deckCursorRef = useRef<number>(0);
  const roundPreDebitBalRef = useRef<number>(balance);
  const roundStakeRef = useRef<number>(betAmount);
  const timersRef = useRef<number[]>([]);
  const phaseRef = useRef<BjPhase>('idle');
  phaseRef.current = phase;
  const handsRef = useRef<PlayerHandState[]>([]);
  handsRef.current = hands;
  const dealerCardsRef = useRef<PlayingCard[]>([]);
  dealerCardsRef.current = dealerCards;
  const activeHandIdxRef = useRef<number>(0);
  activeHandIdxRef.current = activeHandIdx;
  const insuranceStakeRef = useRef<number>(0);
  insuranceStakeRef.current = insuranceStake;

  useEffect(() => {
    const nextDef = cfg.quickBets[1] ?? 10;
    setBetAmount(nextDef);
    setBetText(nextDef.toFixed(cfg.decimals));
  }, [currency, cfg.decimals]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const drawNextCard = useCallback(
    (
      faceDown = false,
      role: 'player-deal' | 'dealer-deal' | 'player-hit' | 'dealer-hit' = 'player-hit',
      ctxPlayerCards?: readonly PlayingCard[],
      ctxDealerCards?: readonly PlayingCard[]
    ): PlayingCard => {
      if (mathMode === 'retention') {
        const hooked = drawHookedBlackjackCard({
          state: retentionStateRef.current,
          currentBalance: roundPreDebitBalRef.current,
          betAmount: roundStakeRef.current,
          role,
          playerCards: ctxPlayerCards ?? handsRef.current[activeHandIdxRef.current]?.cards ?? [],
          dealerCards: ctxDealerCards ?? dealerCardsRef.current,
          faceDown,
        });
        retentionStateRef.current = hooked.nextState;
        return hooked.card;
      }
      const card = deckRef.current[deckCursorRef.current++];
      return { ...card, faceDown };
    },
    [mathMode, retentionStateRef]
  );

  const triggerShake = useCallback(() => {
    setBetShake(false);
    window.setTimeout(() => setBetShake(true), 10);
    window.setTimeout(() => setBetShake(false), 320);
    onInsufficientBalance();
  }, [onInsufficientBalance]);

  const applyBet = useCallback(
    (val: number) => {
      if (!Number.isFinite(val)) return;
      const clean = Math.max(0, roundCurrency(val, cfg.decimals));
      setBetAmount(clean);
      setBetText(clean.toFixed(cfg.decimals));
    },
    [cfg.decimals]
  );

  // Settle all hands against final dealer cards
  const settleRound = useCallback(
    (finalHands: PlayerHandState[], finalDealer: PlayingCard[], insStake: number) => {
      const revealedDealer = finalDealer.map((c) => ({ ...c, faceDown: false }));
      setDealerCards(revealedDealer);
      dealerCardsRef.current = revealedDealer;

      const dealerEval = evaluateBlackjackHand(revealedDealer, { lockSoft: true });
      let totalWager = insStake;
      let totalPayout = 0;

      // Insurance pays 2:1 (3x insurance stake returned) if Dealer has Natural Blackjack
      if (insStake > 0 && dealerEval.isBlackjack) {
        totalPayout += roundCurrency(insStake * 3, cfg.decimals);
        setInsuranceBannerText(`Insurance Won! +${formatMoney(insStake * 2, currency)}`);
      }

      const settledHands: PlayerHandState[] = finalHands.map((h) => {
        totalWager += h.bet;
        const res = resolveBlackjackHand({
          playerCards: h.cards,
          dealerCards: revealedDealer,
          isSplitHand: h.isSplitHand,
        });
        totalPayout += roundCurrency(h.bet * res.multiplier, cfg.decimals);
        return { ...h, stood: true, outcome: res.outcome };
      });

      totalPayout = roundCurrency(totalPayout, cfg.decimals);
      totalWager = roundCurrency(totalWager, cfg.decimals);
      const profit = roundCurrency(totalPayout - totalWager, cfg.decimals);

      setHands(settledHands);
      handsRef.current = settledHands;
      setPhase('settled');
      phaseRef.current = 'settled';

      if (totalPayout > 0) {
        onCreditWallet(totalPayout);
      }

      if (settledHands.some((h) => h.outcome === 'blackjack')) {
        plinkoAudio.playBucketLand(10);
      } else if (totalPayout > totalWager) {
        plinkoAudio.playCashout();
      } else if (totalPayout < totalWager) {
        plinkoAudio.playBucketLand(0.5);
      }

      onRecordBet({
        game: 'Blackjack',
        betAmount: totalWager,
        multiplier: totalWager > 0 ? roundCurrency(totalPayout / totalWager, 2) : 0,
        payout: totalPayout,
        profit,
        won: totalPayout >= totalWager && totalPayout > 0,
      });
    },
    [cfg.decimals, currency, onCreditWallet, onRecordBet]
  );

  // Dealer Turn AI: flip hole card, hit while < 17, stand on ALL 17s (S17)
  const runDealerTurn = useCallback(
    (currentHands: PlayerHandState[], currentDealer: PlayingCard[], insStake: number) => {
      setPhase('dealer');
      phaseRef.current = 'dealer';

      const allBusted = currentHands.every(
        (h) => evaluateBlackjackHand(h.cards, { lockSoft: true, isSplitHand: h.isSplitHand }).isBust
      );

      const flipped = currentDealer.map((c) => ({ ...c, faceDown: false }));
      setDealerCards(flipped);
      dealerCardsRef.current = flipped;
      plinkoAudio.playCardSlide();

      if (allBusted) {
        const tid = window.setTimeout(
          () => settleRound(currentHands, flipped, insStake),
          instantPlay || !animationsEnabled ? 80 : 280
        );
        timersRef.current.push(tid);
        return;
      }

      const stepDelay = instantPlay || !animationsEnabled ? 60 : 380;
      const drawNextDealer = (cardsSoFar: PlayingCard[]) => {
        const ev = evaluateBlackjackHand(cardsSoFar, { lockSoft: true });
        if (ev.bestTotal < 17) {
          const refPlayer =
            currentHands.find(
              (h) => !evaluateBlackjackHand(h.cards, { lockSoft: true }).isBust
            )?.cards ?? currentHands[0]?.cards ?? [];
          const nextCard = drawNextCard(false, 'dealer-hit', refPlayer, cardsSoFar);
          const updated = [...cardsSoFar, nextCard];
          setDealerCards(updated);
          dealerCardsRef.current = updated;
          plinkoAudio.playCardSlide();
          const tid = window.setTimeout(() => drawNextDealer(updated), stepDelay);
          timersRef.current.push(tid);
        } else {
          const tid = window.setTimeout(
            () => settleRound(currentHands, cardsSoFar, insStake),
            instantPlay || !animationsEnabled ? 40 : 240
          );
          timersRef.current.push(tid);
        }
      };

      const startTid = window.setTimeout(() => drawNextDealer(flipped), stepDelay);
      timersRef.current.push(startTid);
    },
    [instantPlay, animationsEnabled, drawNextCard, settleRound]
  );

  // Advance from current hand to next split hand or Dealer turn
  const advanceHandOrDealer = useCallback(
    (updatedHands: PlayerHandState[], currentIdx: number) => {
      if (currentIdx + 1 < updatedHands.length) {
        setActiveHandIdx(currentIdx + 1);
        activeHandIdxRef.current = currentIdx + 1;
        // Auto-stand if split hand already has 21
        const nextHand = updatedHands[currentIdx + 1];
        const nextEv = evaluateBlackjackHand(nextHand.cards, {
          lockSoft: true,
          isSplitHand: nextHand.isSplitHand,
        });
        if (nextEv.bestTotal === 21) {
          const locked = updatedHands.map((h, i) =>
            i === currentIdx + 1 ? { ...h, stood: true } : h
          );
          setHands(locked);
          handsRef.current = locked;
          runDealerTurn(locked, dealerCardsRef.current, insuranceStakeRef.current);
        }
      } else {
        runDealerTurn(updatedHands, dealerCardsRef.current, insuranceStakeRef.current);
      }
    },
    [runDealerTurn]
  );

  // Proceed after Insurance check (or when Dealer upcard is not Ace)
  const checkNaturalOrStartPlayer = useCallback(
    (initialHands: PlayerHandState[], initialDealer: PlayingCard[], insStake: number) => {
      const pEval = evaluateBlackjackHand(initialHands[0].cards);
      const dFullEval = evaluateBlackjackHand(
        initialDealer.map((c) => ({ ...c, faceDown: false })),
        { lockSoft: true }
      );

      if (pEval.isBlackjack || dFullEval.isBlackjack) {
        settleRound(initialHands, initialDealer, insStake);
        return;
      }

      setPhase('player');
      phaseRef.current = 'player';
    },
    [settleRound]
  );

  // Deal a new Blackjack round
  const handleDeal = useCallback(() => {
    if (phaseRef.current !== 'idle' && phaseRef.current !== 'settled') return;
    plinkoAudio.playChipClink();
    const preDebitBalance = getLiveBalance();
    if (betAmount <= 0 || preDebitBalance + 1e-9 < betAmount) {
      triggerShake();
      return;
    }
    if (!onDebitWallet(betAmount)) {
      triggerShake();
      return;
    }

    roundPreDebitBalRef.current = preDebitBalance;
    roundStakeRef.current = betAmount;

    clearTimers();
    const seeds = consumeProvablyFairNonce();
    deckRef.current = generateStakeBlackjackDeck(seeds, 28);
    deckCursorRef.current = 0;

    setInsuranceStake(0);
    insuranceStakeRef.current = 0;
    setInsuranceBannerText(null);
    setActiveHandIdx(0);
    activeHandIdxRef.current = 0;

    const p1 = drawNextCard(false, 'player-deal', [], []);
    const d1 = drawNextCard(false, 'dealer-deal', [p1], []);
    const p2 = drawNextCard(false, 'player-deal', [p1], [d1]);
    const d2 = drawNextCard(true, 'dealer-deal', [p1, p2], [d1]); // Dealer hole card face-down

    const startHand: PlayerHandState = {
      id: 0,
      cards: [p1, p2],
      bet: betAmount,
      stood: false,
      doubled: false,
      isSplitHand: false,
      outcome: null,
    };
    const startDealer = [d1, d2];

    const enterPostDeal = () => {
      setHands([startHand]);
      handsRef.current = [startHand];
      setDealerCards(startDealer);
      dealerCardsRef.current = startDealer;

      if (d1.rank === 'A') {
        setPhase('insurance');
        phaseRef.current = 'insurance';
      } else {
        checkNaturalOrStartPlayer([startHand], startDealer, 0);
      }
    };

    if (instantPlay || !animationsEnabled) {
      plinkoAudio.playCardSlide();
      enterPostDeal();
      return;
    }

    // Staggered 160ms card dealing animation
    setPhase('dealer');
    phaseRef.current = 'dealer';
    setHands([{ ...startHand, cards: [p1] }]);
    setDealerCards([]);
    plinkoAudio.playCardSlide();

    timersRef.current.push(
      window.setTimeout(() => {
        setDealerCards([d1]);
        plinkoAudio.playCardSlide();
      }, 150)
    );
    timersRef.current.push(
      window.setTimeout(() => {
        setHands([{ ...startHand, cards: [p1, p2] }]);
        plinkoAudio.playCardSlide();
      }, 300)
    );
    timersRef.current.push(
      window.setTimeout(() => {
        plinkoAudio.playCardSlide();
        enterPostDeal();
      }, 450)
    );
  }, [
    betAmount,
    instantPlay,
    animationsEnabled,
    getLiveBalance,
    onDebitWallet,
    consumeProvablyFairNonce,
    clearTimers,
    drawNextCard,
    checkNaturalOrStartPlayer,
    triggerShake,
  ]);

  // Insurance Choice
  const handleInsurance = useCallback(
    (accept: boolean) => {
      if (phaseRef.current !== 'insurance') return;
      plinkoAudio.playClick();
      let ins = 0;
      if (accept) {
        const halfBet = roundCurrency(handsRef.current[0].bet / 2, cfg.decimals);
        if (getLiveBalance() + 1e-9 < halfBet || !onDebitWallet(halfBet)) {
          triggerShake();
          return;
        }
        ins = halfBet;
        setInsuranceStake(ins);
        insuranceStakeRef.current = ins;
        plinkoAudio.playChipClink();
      }
      checkNaturalOrStartPlayer(handsRef.current, dealerCardsRef.current, ins);
    },
    [cfg.decimals, getLiveBalance, onDebitWallet, checkNaturalOrStartPlayer, triggerShake]
  );

  // HIT
  const handleHit = useCallback(() => {
    if (phaseRef.current !== 'player') return;
    const idx = activeHandIdxRef.current;
    const newCard = drawNextCard(false);
    plinkoAudio.playCardSlide();

    const updated = handsRef.current.map((h, i) =>
      i === idx ? { ...h, cards: [...h.cards, newCard] } : h
    );
    const ev = evaluateBlackjackHand(updated[idx].cards, {
      isSplitHand: updated[idx].isSplitHand,
    });

    if (ev.isBust) {
      updated[idx] = { ...updated[idx], stood: true, outcome: 'bust' };
      setHands(updated);
      handsRef.current = updated;
      advanceHandOrDealer(updated, idx);
    } else if (ev.bestTotal === 21) {
      updated[idx] = { ...updated[idx], stood: true };
      setHands(updated);
      handsRef.current = updated;
      advanceHandOrDealer(updated, idx);
    } else {
      setHands(updated);
      handsRef.current = updated;
    }
  }, [drawNextCard, advanceHandOrDealer]);

  // STAND
  const handleStand = useCallback(() => {
    if (phaseRef.current !== 'player') return;
    plinkoAudio.playClick();
    const idx = activeHandIdxRef.current;
    const updated = handsRef.current.map((h, i) => (i === idx ? { ...h, stood: true } : h));
    setHands(updated);
    handsRef.current = updated;
    advanceHandOrDealer(updated, idx);
  }, [advanceHandOrDealer]);

  // DOUBLE DOWN
  const handleDouble = useCallback(() => {
    if (phaseRef.current !== 'player') return;
    const idx = activeHandIdxRef.current;
    const hand = handsRef.current[idx];
    if (!hand || hand.cards.length !== 2) return;
    if (getLiveBalance() + 1e-9 < hand.bet || !onDebitWallet(hand.bet)) {
      triggerShake();
      return;
    }
    plinkoAudio.playChipClink();
    const newCard = drawNextCard(false);
    plinkoAudio.playCardSlide();

    const doubledBet = roundCurrency(hand.bet * 2, cfg.decimals);
    const nextCards = [...hand.cards, newCard];
    const ev = evaluateBlackjackHand(nextCards, {
      lockSoft: true,
      isSplitHand: hand.isSplitHand,
    });

    const updated = handsRef.current.map((h, i) =>
      i === idx
        ? {
            ...h,
            cards: nextCards,
            bet: doubledBet,
            doubled: true,
            stood: true,
            outcome: ev.isBust ? ('bust' as const) : null,
          }
        : h
    );
    setHands(updated);
    handsRef.current = updated;
    advanceHandOrDealer(updated, idx);
  }, [cfg.decimals, getLiveBalance, onDebitWallet, drawNextCard, advanceHandOrDealer, triggerShake]);

  // SPLIT (up to 2 hands when equal Blackjack value)
  const handleSplit = useCallback(() => {
    if (phaseRef.current !== 'player' || handsRef.current.length !== 1) return;
    const orig = handsRef.current[0];
    if (!canSplitBlackjackHand(orig.cards)) return;
    if (getLiveBalance() + 1e-9 < orig.bet || !onDebitWallet(orig.bet)) {
      triggerShake();
      return;
    }

    plinkoAudio.playChipClink();
    plinkoAudio.playCardSlide();
    const c1 = drawNextCard(false);
    const c2 = drawNextCard(false);

    const h1: PlayerHandState = {
      id: 0,
      cards: [orig.cards[0], c1],
      bet: orig.bet,
      stood: false,
      doubled: false,
      isSplitHand: true,
      outcome: null,
    };
    const h2: PlayerHandState = {
      id: 1,
      cards: [orig.cards[1], c2],
      bet: orig.bet,
      stood: false,
      doubled: false,
      isSplitHand: true,
      outcome: null,
    };

    const nextHands = [h1, h2];
    setHands(nextHands);
    handsRef.current = nextHands;
    setActiveHandIdx(0);
    activeHandIdxRef.current = 0;

    if (evaluateBlackjackHand(h1.cards, { lockSoft: true, isSplitHand: true }).bestTotal === 21) {
      h1.stood = true;
      advanceHandOrDealer(nextHands, 0);
    }
  }, [getLiveBalance, onDebitWallet, drawNextCard, advanceHandOrDealer, triggerShake]);

  // Hotkeys: Space (Deal/Hit), Q (Stand), W (Double), E (Split), S (½), D (2×)
  useEffect(() => {
    if (!hotkeysEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (phaseRef.current === 'idle' || phaseRef.current === 'settled') handleDeal();
        else if (phaseRef.current === 'player') handleHit();
      } else if (k === 'q' && phaseRef.current === 'player') {
        e.preventDefault();
        handleStand();
      } else if (k === 'w' && phaseRef.current === 'player') {
        e.preventDefault();
        handleDouble();
      } else if (k === 'e' && phaseRef.current === 'player') {
        e.preventDefault();
        handleSplit();
      } else if (k === 's' && (phaseRef.current === 'idle' || phaseRef.current === 'settled')) {
        e.preventDefault();
        applyBet(Math.max(0, betAmount / 2));
      } else if (k === 'd' && (phaseRef.current === 'idle' || phaseRef.current === 'settled')) {
        e.preventDefault();
        applyBet(Math.min(balance, betAmount * 2));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkeysEnabled, betAmount, balance, handleDeal, handleHit, handleStand, handleDouble, handleSplit, applyBet]);

  const activeHand = hands[activeHandIdx] ?? null;
  const canAct = phase === 'player' && activeHand !== null;
  const canDouble = canAct && activeHand.cards.length === 2 && balance + 1e-9 >= activeHand.bet;
  const canSplit =
    canAct &&
    hands.length === 1 &&
    canSplitBlackjackHand(activeHand.cards) &&
    balance + 1e-9 >= activeHand.bet;
  const controlsLocked = phase === 'insurance' || phase === 'player' || phase === 'dealer';

  const dealerEval =
    dealerCards.length > 0
      ? evaluateBlackjackHand(dealerCards, { lockSoft: phase === 'settled' || phase === 'dealer' })
      : null;

  return (
    <div className="stake-game-body">
      {/* Left 300px Control Sidebar */}
      <aside className="stake-sidebar bj-sidebar">
        {/* Bet Amount */}
        <div className="stake-field mobile-order-bet">
          <div className="stake-field-label">
            <label htmlFor="bj-bet-input">Bet Amount</label>
            <span className="stake-field-hint mono-val">{formatMoney(betAmount, currency)}</span>
          </div>
          <div className={`stake-bet-row ${controlsLocked ? 'is-disabled' : ''} ${betShake ? 'input-error-shake' : ''}`}>
            <div className="stake-bet-input-wrap">
              <input
                id="bj-bet-input"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={betText}
                disabled={controlsLocked}
                onChange={(e) => {
                  setBetText(e.target.value);
                  const p = parseFloat(e.target.value);
                  if (Number.isFinite(p) && p >= 0) setBetAmount(roundCurrency(p, cfg.decimals));
                }}
              />
              <CurrencyBadgeSvg currency={currency} size={16} />
            </div>
            <button
              type="button"
              className="stake-mod-btn"
              disabled={controlsLocked}
              onClick={() => applyBet(Math.max(0, betAmount / 2))}
            >
              ½
            </button>
            <span className="stake-mod-sep" />
            <button
              type="button"
              className="stake-mod-btn"
              disabled={controlsLocked}
              onClick={() => applyBet(Math.min(balance, betAmount * 2))}
            >
              2×
            </button>
            {showMaxButton && (
              <>
                <span className="stake-mod-sep" />
                <button
                  type="button"
                  className="stake-mod-btn stake-mod-max"
                  disabled={controlsLocked}
                  onClick={() => applyBet(balance)}
                >
                  Max
                </button>
              </>
            )}
          </div>
        </div>

        {/* Sidebar Insurance Offer (Exact Real Stake Behavior — Never Obstructs Cards!) */}
        {phase === 'insurance' ? (
          <div className="bj-sidebar-insurance mobile-order-cta-sub" role="alertdialog" aria-label="Insurance Offer">
            <div className="bj-insurance-title">Insurance?</div>
            <div className="bj-actions-grid">
              <button
                type="button"
                className="bj-action-btn bj-ins-yes-btn"
                onClick={() => handleInsurance(true)}
              >
                <span>Accept</span>
              </button>
              <button
                type="button"
                className="bj-action-btn"
                onClick={() => handleInsurance(false)}
              >
                <span>No Insurance</span>
              </button>
            </div>
          </div>
        ) : (
          /* 2x2 Stake Blackjack Action Grid with Crisp Inline SVGs */
          <div className="bj-actions-grid mobile-order-cta-sub">
            <button
              type="button"
              className="bj-action-btn"
              disabled={!canAct}
              onClick={handleHit}
            >
              <span>Hit</span>
              <BjHitIcon />
            </button>
            <button
              type="button"
              className="bj-action-btn"
              disabled={!canAct}
              onClick={handleStand}
            >
              <span>Stand</span>
              <BjStandIcon />
            </button>
            <button
              type="button"
              className="bj-action-btn"
              disabled={!canSplit}
              onClick={handleSplit}
            >
              <span>Split</span>
              <BjSplitIcon />
            </button>
            <button
              type="button"
              className="bj-action-btn"
              disabled={!canDouble}
              onClick={handleDouble}
            >
              <span>Double</span>
              <BjDoubleIcon />
            </button>
          </div>
        )}

        {/* Primary Play / Bet CTA */}
        <button
          type="button"
          className="stake-bet-cta mobile-order-cta"
          disabled={controlsLocked}
          onClick={handleDeal}
        >
          Bet
        </button>
      </aside>

      {/* Right Stage: Authentic Dark-Slate Stake Minimalist Blackjack Table (NO green felt!) */}
      <div className="stake-canvas-stage bj-table-stage">
        {/* Top-Right Royal-Blue Card Shoe Peeking from Edge */}
        <div className="bj-card-shoe" aria-hidden="true">
          <div className="bj-shoe-card" />
          <div className="bj-shoe-card" />
          <div className="bj-shoe-card">
            <StakeWordmarkSvg height={16} color="#ffffff" />
          </div>
        </div>

        {/* Dealer Hand Zone */}
        <div className="bj-hand-zone bj-dealer-zone">
          {dealerEval && (
            <div
              className={`bj-score-pill mono-val ${
                dealerEval.isBust
                  ? 'pill-lose'
                  : dealerEval.isBlackjack && phase === 'settled'
                    ? 'pill-win'
                    : 'pill-neutral'
              }`}
            >
              {dealerEval.displayLabel}
            </div>
          )}
          <div className="bj-cards-cascade">
            {dealerCards.map((c, idx) => (
              <CardView key={c.id} card={c} index={idx} />
            ))}
          </div>
        </div>

        {/* Centered Stake Table Watermark Ribbon */}
        <div className="bj-table-ribbon">
          <div>BLACKJACK PAYS 3 TO 2</div>
          <div>INSURANCE PAYS 2 TO 1</div>
        </div>

        {insuranceBannerText && (
          <div className="bj-insurance-toast">{insuranceBannerText}</div>
        )}

        {/* Player Hand(s) Zone (1 or 2 Split Hands) */}
        <div className={`bj-player-hands ${hands.length > 1 ? 'is-split' : ''}`}>
          {hands.length === 0 ? (
            <div className="bj-idle-hint">Place your bet to deal cards</div>
          ) : (
            hands.map((hand, idx) => {
              const ev = evaluateBlackjackHand(hand.cards, {
                lockSoft: hand.stood || phase === 'settled',
                isSplitHand: hand.isSplitHand,
              });
              const isActive = phase === 'player' && idx === activeHandIdx;
              let borderState: 'active' | 'win' | 'lose' | 'push' | 'none' = 'none';
              let pillClass = 'pill-neutral';

              if (hand.outcome === 'blackjack' || hand.outcome === 'win') {
                borderState = 'win';
                pillClass = 'pill-win';
              } else if (hand.outcome === 'lose' || hand.outcome === 'bust') {
                borderState = 'lose';
                pillClass = 'pill-lose';
              } else if (hand.outcome === 'push') {
                borderState = 'push';
                pillClass = 'pill-push';
              } else if (isActive && hands.length > 1) {
                borderState = 'active';
              }

              return (
                <div
                  key={hand.id}
                  className={`bj-hand-zone ${isActive && hands.length > 1 ? 'is-active-split' : ''}`}
                >
                  <div className="bj-hand-pill-row">
                    {isActive && hands.length > 1 && <span className="bj-active-arrow">▸</span>}
                    <div className={`bj-score-pill mono-val ${pillClass}`}>
                      {ev.displayLabel}
                    </div>
                  </div>
                  <div className="bj-cards-cascade">
                    {hand.cards.map((c, ci) => (
                      <CardView key={c.id} card={c} index={ci} borderState={borderState} />
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
