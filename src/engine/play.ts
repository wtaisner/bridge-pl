import {
  AuctionResult,
  Card,
  Seat,
  Strain,
  Suit,
  partnerOf,
  leftOf,
  partnershipOf,
} from './types';
import { cardsOfSuitSorted, rankValue, suitOf } from './cards';
import { legalCards, trickWinner, isTrump } from './rules';

export interface PlayState {
  /** Karty w rękach wszystkich graczy. */
  hands: Record<Seat, Card[]>;
  /** Bieżąca lewa (karty w kolejności zagrania). */
  trick: Card[];
  /** Kto wyszedł w bieżącej lewie. */
  leader: Seat;
  /** Kontrakt (miano lub BA). */
  strain: Strain;
  /** Liczba lew wziętych przez parę NS. */
  tricksNS: number;
  /** Liczba lew wziętych przez parę EW. */
  tricksEW: number;
  /** Kto teraz gra. */
  turn: Seat;
}

/** Kolejność graczy w bieżącej lewie (od lidera). */
export function trickOrder(leader: Seat, count: number): Seat[] {
  const out: Seat[] = [];
  let s = leader;
  for (let i = 0; i < count; i++) {
    out.push(s);
    s = leftOf(s);
  }
  return out;
}

/** Gracz, który aktualnie wygrywa lewę (na podstawie już zagranych kart). */
export function currentWinner(state: PlayState): Seat | null {
  if (state.trick.length === 0) return null;
  return trickWinner(state.trick, state.strain, state.leader);
}

/** Czy partner gracza aktualnie wygrywa lewę. */
export function partnerWinning(state: PlayState, seat: Seat): boolean {
  const w = currentWinner(state);
  return w !== null && w === partnerOf(seat);
}

/** Czy karta zagrana przez `seat` wygrywa lewę (na razie). */
export function isWinningNow(state: PlayState, seat: Seat, card: Card): boolean {
  const testTrick = [...state.trick, card];
  return trickWinner(testTrick, state.strain, state.leader) === seat;
}

/* ------------------------------------------------------------------ */
/*  Ocena pozycji (do próbkowania PIMC)                                */
/* ------------------------------------------------------------------ */

/** Przybliżona liczba lew, które para może wziąć z najwyższych kart. */
export function estimateWinners(cards: Card[], strain: Strain): number {
  let winners = 0;
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
    const cs = cardsOfSuitSorted(cards, suit);
    if (cs.length === 0) continue;
    let top = 0;
    for (const c of cs) {
      const v = rankValue(c);
      if (v >= 10) winners += 1;
      else if (v >= 8) winners += 0.5;
      else if (v >= 6) winners += 0.2;
      top++;
      if (top >= 3) break;
    }
  }
  if (strain !== 'NT') {
    const trumps = cardsOfSuitSorted(cards, strain as Suit);
    winners += trumps.filter((c) => rankValue(c) >= 9).length * 0.7;
  }
  return winners;
}

/**
 * Szybka heurystyczna ocena pozycji z punktu widzenia pary gracza `seat`.
 * Zwraca spodziewaną liczbę lew tej pary (im więcej, tym lepiej).
 */
export function evaluateForPartnership(state: PlayState, seat: Seat): number {
  const isNS = partnershipOf(seat) === 'NS';
  const taken = isNS ? state.tricksNS : state.tricksEW;
  const myHands = isNS ? [...state.hands.N, ...state.hands.S] : [...state.hands.E, ...state.hands.W];
  const oppHands = isNS ? [...state.hands.E, ...state.hands.W] : [...state.hands.N, ...state.hands.S];

  let score = taken;
  score += estimateWinners(myHands, state.strain) * 0.55;
  score -= estimateWinners(oppHands, state.strain) * 0.45;

  if (state.strain !== 'NT') {
    const myTrumps = myHands.filter((c) => suitOf(c) === state.strain).length;
    const oppTrumps = oppHands.filter((c) => suitOf(c) === state.strain).length;
    score += (myTrumps - oppTrumps) * 0.25;
  }

  if (state.trick.length > 0) {
    const w = trickWinner(state.trick, state.strain, state.leader);
    score += partnershipOf(w) === partnershipOf(seat) ? 0.6 : -0.6;
  }
  return score;
}

/* ------------------------------------------------------------------ */
/*  Heurystyki zagrania                                                */
/* ------------------------------------------------------------------ */

export interface PlayContext {
  state: PlayState;
  seat: Seat;
  /** Wszystkie karty już zagrane (do wyliczenia, co jeszcze „żyje”). */
  playedCards?: Card[];
  /** Kontrakt i informacje z licytacji. */
  auction?: AuctionResult;
}

/** Czy kolor jest „wyrobiony” (wszystkie wyższe karty już zeszły). */
function isEstablishedSuit(hand: Card[], suit: Suit, played: Card[]): boolean {
  const mine = cardsOfSuitSorted(hand, suit);
  if (mine.length === 0) return false;
  const highest = rankValue(mine[0]);
  const totalHigher = 12 - highest;
  const playedHigher = played.filter((c) => suitOf(c) === suit && rankValue(c) > highest).length;
  return playedHigher >= totalHigher;
}

/** Ile kart wyższych od danej karty może jeszcze być w grze. */
function countMissingHigher(played: Card[], suit: Suit, card: Card): number {
  const v = rankValue(card);
  let missing = 0;
  for (let i = v + 1; i <= 12; i++) {
    const c = '23456789TJQKA'[i] + suit;
    if (!played.includes(c)) missing++;
  }
  return missing;
}

/** Znajduje najtańszą kartę, która aktualnie wygrywa lewę. */
export function findCheapestWinner(legal: Card[], state: PlayState, seat: Seat): Card | null {
  const winners = legal.filter((c) => isWinningNow(state, seat, c));
  if (winners.length === 0) return null;
  winners.sort((a, b) => {
    const at = isTrump(a, state.strain) ? 1 : 0;
    const bt = isTrump(b, state.strain) ? 1 : 0;
    if (at !== bt) return at - bt;
    return rankValue(a) - rankValue(b);
  });
  return winners[0];
}

/** Zrzut karty (discard) – z krótkiego koloru, niska karta. */
function discardCard(hand: Card[], legal: Card[], strain: Strain): Card {
  const nonTrump = legal.filter((c) => !isTrump(c, strain));
  const pool = nonTrump.length > 0 ? nonTrump : legal.slice();
  const lenBySuit: Record<string, number> = {};
  for (const c of hand) lenBySuit[suitOf(c)] = (lenBySuit[suitOf(c)] || 0) + 1;
  pool.sort((a, b) => {
    const la = lenBySuit[suitOf(a)] || 9;
    const lb = lenBySuit[suitOf(b)] || 9;
    if (la !== lb) return la - lb;
    return rankValue(a) - rankValue(b);
  });
  return pool[0];
}

/** Wybór wyjścia z ręki (lider lewy). */
export function chooseLead(
  hand: Card[],
  strain: Strain,
  played: Card[],
  legal: Card[],
): Card {
  const isNT = strain === 'NT';

  // 1. Kolor wyrobiony – wyjdź najwyższą kartą z wyrobionego koloru
  for (const s of ['S', 'H', 'D', 'C'] as Suit[]) {
    const cs = cardsOfSuitSorted(hand, s);
    if (cs.length > 0 && isEstablishedSuit(hand, s, played)) return cs[0];
  }

  // 2. Wyjście z sekwensu (K z KQ, D z QJ, ...)
  const sequences: Array<[string, string]> = [
    ['K', 'Q'],
    ['Q', 'J'],
    ['J', 'T'],
    ['T', '9'],
  ];
  for (const s of ['S', 'H', 'D', 'C'] as Suit[]) {
    const cs = cardsOfSuitSorted(hand, s);
    if (cs.length < 2 || isTrump(cs[0], strain)) continue;
    for (const [a, b] of sequences) {
      const hasA = cs.some((c) => c[0] === a);
      const hasB = cs.some((c) => c[0] === b);
      if (hasA && hasB) return cs.find((c) => c[0] === a)!;
    }
  }

  // 3. Bez atu – najdłuższy kolor, czwarta karta od góry
  if (isNT) {
    let bestSuit: Suit | null = null;
    let bestLen = 0;
    for (const s of ['S', 'H', 'D', 'C'] as Suit[]) {
      const cs = cardsOfSuitSorted(hand, s);
      if (cs.length > bestLen) {
        bestSuit = s;
        bestLen = cs.length;
      }
    }
    if (bestSuit && bestLen >= 4) {
      const cs = cardsOfSuitSorted(hand, bestSuit);
      return cs[3] ?? cs[cs.length - 1];
    }
    if (bestSuit) {
      const cs = cardsOfSuitSorted(hand, bestSuit);
      return cs[cs.length - 1];
    }
    return legal[0];
  }

  // 4. Kontrakt kolorowy – singleton (nie as), potem atut, potem długi kolor bokiem
  const trumpSuit = strain as Suit;
  for (const s of ['S', 'H', 'D', 'C'] as Suit[]) {
    if (s === trumpSuit) continue;
    const cs = cardsOfSuitSorted(hand, s);
    if (cs.length === 1 && cs[0][0] !== 'A') return cs[0];
  }
  const trumps = cardsOfSuitSorted(hand, trumpSuit);
  if (trumps.length >= 3) return trumps[trumps.length - 1];

  let bestSuit: Suit | null = null;
  let bestLen = 0;
  for (const s of ['S', 'H', 'D', 'C'] as Suit[]) {
    if (s === trumpSuit) continue;
    const cs = cardsOfSuitSorted(hand, s);
    if (cs.length > bestLen) {
      bestSuit = s;
      bestLen = cs.length;
    }
  }
  if (bestSuit) {
    const cs = cardsOfSuitSorted(hand, bestSuit);
    return cs[cs.length - 1];
  }
  return trumps[0] ?? legal[0];
}

/**
 * Wybór karty przez heurystykę (szybki, deterministyczny algorytm).
 */
export function heuristicPlay(ctx: PlayContext): Card {
  const { state, seat } = ctx;
  const hand = state.hands[seat];
  const legal = legalCards(hand, state.trick, state.strain);
  if (legal.length === 1) return legal[0];
  const played = ctx.playedCards ?? [];
  const strain = state.strain;

  /* ========== WYJŚCIE ========== */
  if (state.trick.length === 0) return chooseLead(hand, strain, played, legal);

  /* ========== DOŁOŻENIE ========== */
  const ledSuit = suitOf(state.trick[0]);
  const partnerIsWinning = partnerWinning(state, seat);
  const canFollow = legal.every((c) => suitOf(c) === ledSuit);

  if (canFollow) {
    const sorted = cardsOfSuitSorted(legal, ledSuit);
    // Partner wygrywa – nie przebijaj, zrzuć najniższą
    if (partnerIsWinning) return sorted[sorted.length - 1];

    const winningCard = findCheapestWinner(legal, state, seat);
    const isLastToPlay = state.trick.length === 3;
    if (winningCard) {
      if (isLastToPlay) return winningCard;
      // Karta wysoka (pewna) – bierz lewę
      if (rankValue(winningCard) >= 10) return winningCard;
      // Niska karta może zostać przebita – lepiej zrzucić najniższą
      return sorted[sorted.length - 1];
    }
    return sorted[sorted.length - 1];
  }

  // Nie mamy koloru wyjścia
  if (partnerIsWinning) return discardCard(hand, legal, strain);

  // Przeciwnik wygrywa – spróbuj przebić atutem
  if (strain !== 'NT') {
    const cheapestTrump = findCheapestWinner(legal, state, seat);
    if (cheapestTrump && isTrump(cheapestTrump, strain)) {
      // Przebijaj tylko gdy warto (ostatni gracz lub karta wysoka)
      if (state.trick.length === 3 || rankValue(cheapestTrump) <= 9) return cheapestTrump;
    }
  }
  return discardCard(hand, legal, strain);
}
