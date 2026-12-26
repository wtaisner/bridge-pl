import { Card, Rank, RANKS, Suit, SUITS, Strain, Seat, SEATS } from './types';

export function makeCard(suit: Suit, rank: Rank): Card {
  return rank + suit;
}

export function suitOf(card: Card): Suit {
  return card[1] as Suit;
}

export function rankOf(card: Card): Rank {
  return card[0] as Rank;
}

/** Wysokość karty: 0 = dwójka, 12 = as. */
export function rankValue(card: Card): number {
  return RANKS.indexOf(rankOf(card));
}

/** Pełna talia 52 kart, posortowana. */
export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(makeCard(s, r));
  return deck;
}

/** Tasowanie Fishera-Yatesa z wstrzykiwalnym RNG (łatwe testy). */
export function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface Deal {
  /** Ręce wszystkich czterech graczy. */
  hands: Record<Seat, Card[]>;
}

/** Rozdaje karty (13 każdej ręce). */
export function dealDeck(rng: () => number = Math.random): Deal {
  const deck = shuffle(fullDeck(), rng);
  const hands = { N: [], S: [], E: [], W: [] } as unknown as Record<Seat, Card[]>;
  SEATS.forEach((seat, i) => {
    hands[seat] = deck.slice(i * 13, i * 13 + 13);
  });
  return { hands };
}

const SUIT_ORDER: Suit[] = ['S', 'H', 'D', 'C'];

/** Sortowanie: po kolorach (pik, kier, karo, trefl) i malejąco po wysokości. */
export function sortHand(cards: Card[]): Card[] {
  return cards.slice().sort((a, b) => {
    const sa = SUIT_ORDER.indexOf(suitOf(a));
    const sb = SUIT_ORDER.indexOf(suitOf(b));
    if (sa !== sb) return sa - sb;
    return rankValue(b) - rankValue(a);
  });
}

export function cardsOfSuit(cards: Card[], suit: Suit): Card[] {
  return cards.filter((c) => suitOf(c) === suit);
}

export function cardsOfSuitSorted(cards: Card[], suit: Suit): Card[] {
  return sortHand(cardsOfSuit(cards, suit));
}

/** Wysokość do porównania w kolorze atutowym (miano) lub bezatutowej. */
export function cardStrength(card: Card, strain: Strain): number {
  const v = rankValue(card);
  return v; // wysokość w tym samym kolorze wystarcza; atut obsługuje rules.ts
}

export function sameCard(a: Card, b: Card): boolean {
  return a === b;
}

export function cardText(card: Card): string {
  return rankOf(card) + ({ S: '♠', H: '♥', D: '♦', C: '♣' } as Record<Suit, string>)[suitOf(card)];
}
