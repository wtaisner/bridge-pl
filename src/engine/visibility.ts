import { Seat, partnershipOf } from './types';
import { GameState } from './game';

/**
 * Ręce, które prowadzi senior (w które klika).
 * Zawsze Południe (S); gdy kontrakt należy do pary NS – także Północ (N),
 * bo senior prowadzi wtedy obie ręce (swoją i dziadka/rozgrywającego).
 */
export function humanSeats(state: GameState): Seat[] {
  if (state.phase === 'bidding') return ['S'];
  if (state.phase === 'play' && state.auction && !state.auction.passed) {
    return partnershipOf(state.auction.declarer) === 'NS' ? ['S', 'N'] : ['S'];
  }
  return [];
}

/**
 * Ręce, których karty senior widzi (odkryte na stole).
 *
 * Zasady:
 *  - Własna ręka (S) jest zawsze widoczna.
 *  - Ręka rozgrywającego-partnera (N) jest widoczna od początku rozgrywki,
 *    bo senior ją prowadzi.
 *  - Dziadek odkrywa się dopiero po pierwszym wiście (dummyRevealed).
 *  - Przed pierwszym wistem (i w licytacji) ręce N, E, W są zakryte.
 */
export function openSeats(state: GameState): Seat[] {
  const seats = new Set<Seat>(['S']);
  const a = state.auction;
  if (state.phase === 'play' && a && !a.passed) {
    if (a.declarer === 'N') seats.add('N');
    if (state.dummyRevealed) seats.add(a.dummy);
  }
  return [...seats];
}

/** Czy karty danej ręki są zakryte (widok z tyłu). */
export function isFaceDown(state: GameState, seat: Seat): boolean {
  return !openSeats(state).includes(seat);
}

/** Czy senior może kliknąć kartę w danej ręce (o ile to jej kolej). */
export function isClickableHand(state: GameState, seat: Seat): boolean {
  return humanSeats(state).includes(seat);
}
