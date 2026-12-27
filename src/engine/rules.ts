import { Card, Seat, Strain, Suit, SEATS, partnerOf } from './types';
import { rankValue, suitOf, sortHand, cardsOfSuit } from './cards';

/** Czy dany kolor jest atutem przy danym kontrakcie. */
export function isTrump(card: Card, strain: Strain): boolean {
  return strain !== 'NT' && suitOf(card) === strain;
}

/**
 * Karty, które gracz może legalnie zagrać.
 * @param hand karty w ręce gracza
 * @param trick karty już zagrane w tej lewie (w kolejności zagrania)
 * @param strain kontrakt (miano lub BA)
 */
export function legalCards(hand: Card[], trick: Card[], strain: Strain): Card[] {
  if (trick.length === 0) return sortHand(hand);
  const ledSuit = suitOf(trick[0]);
  const following = cardsOfSuit(hand, ledSuit);
  if (following.length > 0) return sortHand(following);
  return sortHand(hand);
}

export function isLegalCard(hand: Card[], trick: Card[], strain: Strain, card: Card): boolean {
  return legalCards(hand, trick, strain).includes(card);
}

/**
 * Zwycięzca lewy.
 * @param trick karty w kolejności zagrania
 * @param strain kontrakt
 * @param leader gracz, który wyszedł w lewie
 */
export function trickWinner(trick: Card[], strain: Strain, leader: Seat): Seat {
  if (trick.length === 0) return leader;
  const ledSuit = suitOf(trick[0]);
  let bestIdx = 0;
  let bestIsTrump = isTrump(trick[0], strain);
  for (let i = 1; i < trick.length; i++) {
    const c = trick[i];
    const cIsTrump = isTrump(c, strain);
    const sameSuit = suitOf(c) === ledSuit;
    if (cIsTrump && !bestIsTrump) {
      bestIdx = i;
      bestIsTrump = true;
    } else if (cIsTrump === bestIsTrump && sameSuit && rankValue(c) > rankValue(trick[bestIdx])) {
      bestIdx = i;
    } else if (cIsTrump === bestIsTrump && bestIsTrump && rankValue(c) > rankValue(trick[bestIdx])) {
      bestIdx = i;
    }
  }
  // Indeks w lewie odpowiada kolejności graczy zaczynając od lidera.
  const order: Seat[] = [leader];
  let s = leader;
  for (let i = 1; i < 4; i++) {
    s = ({ N: 'E', E: 'S', S: 'W', W: 'N' } as Record<Seat, Seat>)[s];
    order.push(s);
  }
  return order[bestIdx];
}

/** Kolejny gracz po danym (N->E->S->W->N). */
export function nextSeat(seat: Seat): Seat {
  return ({ N: 'E', E: 'S', S: 'W', W: 'N' } as Record<Seat, Seat>)[seat];
}

/**
 * Sprawdza, czy zagranie karty jest poprawne w pełnym kontekście gry.
 */
export function validatePlay(hand: Card[], trick: Card[], strain: Strain, card: Card): { ok: boolean; reason?: string } {
  if (!hand.includes(card)) return { ok: false, reason: 'Nie masz tej karty w ręce.' };
  if (trick.length === 0) return { ok: true };
  const ledSuit = suitOf(trick[0]);
  const following = cardsOfSuit(hand, ledSuit);
  if (following.length > 0 && suitOf(card) !== ledSuit) {
    return { ok: false, reason: 'Musisz dołożyć do koloru.' };
  }
  return { ok: true };
}

/** Pomocnicze: liczba punktów honorowych (PC) w ręce: A=4, K=3, D=2, W=1. */
export function hcp(cards: Card[]): number {
  let p = 0;
  for (const c of cards) {
    const r = c[0];
    if (r === 'A') p += 4;
    else if (r === 'K') p += 3;
    else if (r === 'Q') p += 2;
    else if (r === 'J') p += 1;
  }
  return p;
}

/** Punkty za dystrybucję (shortness) do wyceny ręki. */
export function distributionPoints(cards: Card[]): number {
  let p = 0;
  for (const s of ['S', 'H', 'D', 'C'] as Suit[]) {
    const n = cardsOfSuit(cards, s).length;
    if (n === 0) p += 3;
    else if (n === 1) p += 2;
    else if (n === 2) p += 1;
  }
  return p;
}

/** Suma punktów (PC + dystrybucja) do licytacji. */
export function totalPoints(cards: Card[]): number {
  return hcp(cards) + distributionPoints(cards);
}
