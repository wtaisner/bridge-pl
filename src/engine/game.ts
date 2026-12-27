import {
  AuctionEntry,
  AuctionResult,
  Bid,
  CallOrBid,
  Card,
  Seat,
  Strain,
  Suit,
  SEATS,
  partnerOf,
  leftOf,
  partnershipOf,
} from './types';
import { dealDeck, sortHand, suitOf, rankValue, cardsOfSuit } from './cards';
import { legalCards, trickWinner, hcp, isTrump } from './rules';
import {
  bidText,
  isAuctionComplete,
  isLegalCall,
  legalCalls,
  nextToCall,
  resolveAuction,
  contractText,
} from './auction';
import { scoreDeal, ScoreResult, isGameContract } from './scoring';
import { bidCandidates, explainCall, callKey } from './bidding';
import { BotView, botChooseCard, hintCard } from './ai';

export type Phase = 'bidding' | 'play' | 'scored';

export interface TrickRecord {
  /** Karty lewy w kolejności zagrania. */
  cards: { seat: Seat; card: Card }[];
  /** Kto wziął lewę. */
  winner: Seat;
}

export interface GameState {
  phase: Phase;
  /** Kto rozdaje (i zaczyna licytację). */
  dealer: Seat;
  hands: Record<Seat, Card[]>;
  /** Historia licytacji. */
  entries: AuctionEntry[];
  /** Wynik licytacji (od momentu jej zakończenia). */
  auction: AuctionResult | null;
  /** Bieżąca lewa. */
  trick: { seat: Seat; card: Card }[];
  leader: Seat;
  turn: Seat;
  tricksNS: number;
  tricksEW: number;
  /** Zakończone lewy. */
  tricks: TrickRecord[];
  /** Lewa właśnie zakończona – pokazywana, dopóki gracz nie kliknie „Dalej”. */
  trickReview: TrickRecord | null;
  /** Czekamy na potwierdzenie zakończonej lewy (żeby zdążyć ją zobaczyć). */
  awaitingNext: boolean;
  /** Czy karty dziadka są wyłożone. */
  dummyRevealed: boolean;
  /** Wynik punktowy (po zakończeniu rozdania). */
  score: ScoreResult | null;
  /** Czy NS mają partię. */
  vulNS: boolean;
  vulEW: boolean;
  /** Liczba rozdań w sesji. */
  dealNo: number;
  /** Suma punktów sesji. */
  totalNS: number;
  totalEW: number;
  /** Komunikat dla gracza. */
  message: string;
}

export interface UndoEntry {
  state: GameState;
  label: string;
}

export function newGame(dealer: Seat = 'N', dealNo = 1, vulNS = false, vulEW = false): GameState {
  const { hands } = dealDeck();
  for (const s of SEATS) hands[s] = sortHand(hands[s]);
  return {
    phase: 'bidding',
    dealer,
    hands,
    entries: [],
    auction: null,
    trick: [],
    leader: leftOf(dealer),
    turn: dealer,
    tricksNS: 0,
    tricksEW: 0,
    tricks: [],
    trickReview: null,
    awaitingNext: false,
    dummyRevealed: false,
    score: null,
    vulNS,
    vulEW,
    dealNo,
    totalNS: 0,
    totalEW: 0,
    message: `Rozdanie ${dealNo}. Licytację zaczyna ${({ N: 'Północ', E: 'Wschód', S: 'Południe', W: 'Zachód' } as Record<Seat, string>)[dealer]}.`,
  };
}

export function cloneState(s: GameState): GameState {
  return {
    ...s,
    hands: { N: s.hands.N.slice(), E: s.hands.E.slice(), S: s.hands.S.slice(), W: s.hands.W.slice() },
    entries: s.entries.slice(),
    trick: s.trick.slice(),
    tricks: s.tricks.slice(),
    trickReview: s.trickReview ? { cards: s.trickReview.cards.slice(), winner: s.trickReview.winner } : null,
    auction: s.auction ? { ...s.auction, entries: s.auction.entries.slice() } : null,
    score: s.score ? { ...s.score } : null,
  };
}

/** Czy gracz może teraz wykonać ruch (licytacja lub zagranie karty). */
export function canAct(state: GameState, seat: Seat): boolean {
  if (state.phase === 'bidding') return state.turn === seat;
  if (state.phase === 'play') return state.turn === seat;
  return false;
}

/** Kto teraz wykonuje ruch. */
export function whoseTurn(state: GameState): Seat {
  return state.turn;
}

/* ------------------------------------------------------------------ */
/*  Licytacja                                                          */
/* ------------------------------------------------------------------ */

export function applyCall(state: GameState, seat: Seat, call: CallOrBid): GameState {
  if (state.phase !== 'bidding') throw new Error('Licytacja już się zakończyła');
  if (state.turn !== seat) throw new Error('Nie twoja kolej');
  if (!isLegalCall(state.entries, seat, call)) throw new Error('Nielegalna odzywka');

  const next = cloneState(state);
  const ctx = { entries: next.entries, seat, hand: next.hands[seat] };
  const explain = explainCall(ctx, call);
  next.entries.push({ seat, call, text: bidText(call), explain });

  if (isAuctionComplete(next.entries)) {
    const auction = resolveAuction(next.entries, next.dealer);
    next.auction = auction;
    if (auction.passed) {
      // 4 pasy – rozdanie bez kontraktu, nowe rozdanie
      next.phase = 'scored';
      next.score = { ns: 0, ew: 0, tricksTaken: 0, made: true, gameMade: false, description: 'Rozdanie bez kontraktu (4 pasy) – brak punktów.' };
      next.message = 'Cztery pasy – rozdanie bez kontraktu. Kliknij „Nowe rozdanie”.';
      return next;
    }
    next.phase = 'play';
    next.leader = auction.leader;
    next.turn = auction.leader;
    next.trick = [];
    next.dummyRevealed = false;
    next.message = `Kontrakt: ${contractText(auction)}. Rozgrywający: ${seatName(auction.declarer)}. Wistuje ${seatName(auction.leader)}.`;
    return next;
  }

  next.turn = nextToCall(next.entries, next.dealer);
  next.message = `${seatName(seat)}: ${bidText(call)}`;
  return next;
}

/* ------------------------------------------------------------------ */
/*  Rozgrywka                                                          */
/* ------------------------------------------------------------------ */

export function applyPlay(state: GameState, seat: Seat, card: Card): GameState {
  if (state.phase !== 'play') throw new Error('Teraz nie ma rozgrywki');
  if (state.turn !== seat) throw new Error('Nie twoja kolej');
  const legal = legalCards(state.hands[seat], state.trick.map((t) => t.card), state.auction!.strain);
  if (!legal.includes(card)) throw new Error('Nielegalna karta');

  const next = cloneState(state);
  next.hands[seat] = next.hands[seat].filter((c) => c !== card);
  next.trick.push({ seat, card });

  // Wyłożenie dziadka po pierwszym wiście
  if (!next.dummyRevealed && next.trick.length === 1) {
    next.dummyRevealed = true;
  }

  if (next.trick.length === 4) {
    const cards = next.trick.map((t) => t.card);
    const winner = trickWinner(cards, next.auction!.strain, next.leader);
    const record: TrickRecord = { cards: next.trick.slice(), winner };
    next.tricks.push(record);
    if (partnershipOf(winner) === 'NS') next.tricksNS++;
    else next.tricksEW++;
    next.trick = [];
    next.leader = winner;
    next.turn = winner;
    // Lewa zostaje na stole (trickReview) i czeka na „Dalej”,
    // żeby gracz zdążył zobaczyć ostatnią kartę i zwycięzcę.
    next.trickReview = record;
    next.awaitingNext = true;
    return next;
  }
  next.turn = leftOf(seat);
  return next;
}

/**
 * Zamyka obejrzaną lewę. Wywoływane po kliknięciu „Dalej”.
 * Kończy rozdanie, gdy w rękach nie ma już kart.
 */
export function continuePlay(state: GameState): GameState {
  if (!state.awaitingNext) return state;
  const next = cloneState(state);
  next.awaitingNext = false;
  next.trickReview = null;
  if (next.hands.N.length === 0) return finishDeal(next);
  return next;
}

/** Kończy rozdanie i nalicza punkty. */
export function finishDeal(state: GameState): GameState {
  const next = cloneState(state);
  const auction = next.auction!;
  const declarerNS = partnershipOf(auction.declarer) === 'NS';
  const tricksTaken = declarerNS ? next.tricksNS : next.tricksEW;
  const score = scoreDeal(auction, tricksTaken, { vulnerableNS: next.vulNS, vulnerableEW: next.vulEW });
  next.score = score;
  next.phase = 'scored';
  next.totalNS += score.ns;
  next.totalEW += score.ew;

  // Partia
  if (score.gameMade) {
    if (declarerNS) {
      next.vulNS = true;
    } else {
      next.vulEW = true;
    }
  }

  const need = auction.level + 6;
  const verdict = score.made
    ? `Kontrakt zrealizowany (${tricksTaken} lew, potrzebne ${need}).`
    : `Kontrakt nie zrealizowany (${tricksTaken} lew, potrzebne ${need}).`;
  next.message = `${verdict} ${score.description}`;
  return next;
}

/* ------------------------------------------------------------------ */
/*  Widok dla bota / podpowiedzi                                       */
/* ------------------------------------------------------------------ */

export function buildBotView(state: GameState, seat: Seat): BotView {
  const playedCards: Card[] = [];
  for (const t of state.tricks) for (const c of t.cards) playedCards.push(c.card);
  for (const t of state.trick) playedCards.push(t.card);

  const dummySeat = state.auction ? state.auction.dummy : null;
  const isDummyVisible = state.dummyRevealed && dummySeat !== null;
  const handSizes: Record<Seat, number> = {
    N: state.hands.N.length,
    E: state.hands.E.length,
    S: state.hands.S.length,
    W: state.hands.W.length,
  };
  // Dziadek (jeśli wyłożony) ma karty jawne; dla bota liczymy tylko nieznane
  return {
    seat,
    myHand: state.hands[seat],
    dummySeat: isDummyVisible ? dummySeat : null,
    dummyHand: isDummyVisible ? state.hands[dummySeat!] : null,
    playedCards,
    trick: state.trick.map((t) => t.card),
    leader: state.leader,
    strain: state.auction!.strain,
    tricksNS: state.tricksNS,
    tricksEW: state.tricksEW,
    handSizes,
    auction: state.entries,
  };
}

/** Ruch bota w fazie licytacji. */
export function botCall(state: GameState, seat: Seat): { call: CallOrBid; explain: string } {
  const ctx = { entries: state.entries, seat, hand: state.hands[seat] };
  const cands = bidCandidates(ctx);
  const chosen = cands[0];
  return { call: chosen.call, explain: chosen.explain };
}

/** Ruch bota w fazie rozgrywki. */
export function botPlay(state: GameState, seat: Seat, timeLimitMs = 400): { card: Card; reason: string } {
  const view = buildBotView(state, seat);
  const move = botChooseCard(view, { timeLimitMs });
  return { card: move.card, reason: move.reason };
}

/** Podpowiedź dla gracza (licytacja lub karta). */
export function getHint(state: GameState, seat: Seat): { text: string; call?: CallOrBid; card?: Card } {
  if (state.phase === 'bidding') {
    const ctx = { entries: state.entries, seat, hand: state.hands[seat] };
    const cands = bidCandidates(ctx);
    const best = cands[0];
    const label = bidText(best.call);
    const explain = best.explain.startsWith(label) ? best.explain : `${label} – ${best.explain}`;
    return { call: best.call, text: `Sugerowana odzywka: ${explain}` };
  }
  if (state.phase === 'play') {
    const view = buildBotView(state, seat);
    const hint = hintCard(view, 350);
    return { card: hint.card, text: hint.text };
  }
  return { text: state.message };
}

export function seatName(seat: Seat): string {
  return ({ N: 'Północ', E: 'Wschód', S: 'Południe', W: 'Zachód' } as Record<Seat, string>)[seat];
}

export function seatShort(seat: Seat): string {
  return ({ N: 'N', E: 'E', S: 'S', W: 'W' } as Record<Seat, string>)[seat];
}

/** Czy dziadek jest po stronie seniora (para NS). */
export function isDummyMine(state: GameState): boolean {
  return state.auction ? partnershipOf(state.auction.dummy) === 'NS' : false;
}

/** Kto prowadzi obie ręce (senior gra obie ręce pary NS, gdy ona rozgrywa). */
export function seniorControlsSeat(state: GameState, seat: Seat): boolean {
  if (!state.auction) return seat === 'S';
  const declarerIsNS = partnershipOf(state.auction.declarer) === 'NS';
  if (declarerIsNS) return seat === 'S' || seat === state.auction.dummy;
  return seat === 'S';
}

export { legalCalls, isGameContract };
