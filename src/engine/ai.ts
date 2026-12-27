import {
  AuctionEntry,
  AuctionResult,
  Bid,
  Card,
  Seat,
  Strain,
  Suit,
  SUITS,
  partnerOf,
  leftOf,
  partnershipOf,
} from './types';
import { cardsOfSuit, rankValue, suitOf, sortHand, fullDeck } from './cards';
import { hcp, legalCards, trickWinner, isTrump } from './rules';
import { lastBid } from './auction';
import {
  PlayState,
  heuristicPlay,
  evaluateForPartnership,
  isWinningNow,
  findCheapestWinner,
  partnerWinning,
  currentWinner,
} from './play';

/* ------------------------------------------------------------------ */
/*  Widok gry z punktu widzenia bota                                    */
/* ------------------------------------------------------------------ */

export interface BotView {
  seat: Seat;
  myHand: Card[];
  /** Kto jest dziadkiem (jeśli karty wyłożone) i jakie ma karty. */
  dummySeat: Seat | null;
  dummyHand: Card[] | null;
  /** Wszystkie karty już zagrane w rozdaniu. */
  playedCards: Card[];
  trick: Card[];
  leader: Seat;
  strain: Strain;
  tricksNS: number;
  tricksEW: number;
  /** Liczba kart w każdej ręce (informacja publiczna). */
  handSizes: Record<Seat, number>;
  /** Historia licytacji. */
  auction: AuctionEntry[];
}

export interface BotMove {
  card: Card;
  /** Krótkie uzasadnienie po polsku. */
  reason: string;
  /** Ocena (średnia liczba lew) – do debugowania. */
  value?: number;
}

/* ------------------------------------------------------------------ */
/*  Ograniczenia rozkładu wynikające z licytacji                       */
/* ------------------------------------------------------------------ */

interface SeatConstraint {
  minHcp: number;
  maxHcp: number;
  minSuits: Partial<Record<Suit, number>>;
  maxSuits: Partial<Record<Suit, number>>;
}

function emptyConstraint(): SeatConstraint {
  return { minHcp: 0, maxHcp: 40, minSuits: {}, maxSuits: {} };
}

/** Wyprowadza przybliżone ograniczenia na ręce graczy z historii licytacji. */
export function constraintsFromAuction(auction: AuctionEntry[], seats: Seat[]): Record<Seat, SeatConstraint> {
  const out = {} as Record<Seat, SeatConstraint>;
  // Zawsze inicjalizujemy wszystkie cztery miejsca – licytacja zawiera
  // także wpisy graczy, których rąk nie próbkujemy.
  for (const s of ['N', 'E', 'S', 'W'] as Seat[]) out[s] = emptyConstraint();

  let anyBidYet = false;
  for (const e of auction) {
    const c = out[e.seat];
    if (!c) continue;
    if (e.call.type === 'pass') {
      if (!anyBidYet) c.maxHcp = Math.min(c.maxHcp, 12);
      continue;
    }
    if (e.call.type === 'double') {
      c.minHcp = Math.max(c.minHcp, 10);
      continue;
    }
    if (e.call.type === 'redouble') continue;
    anyBidYet = true;
    const b = e.call as Bid;
    if (b.strain === 'NT') {
      if (b.level === 1) {
        c.minHcp = Math.max(c.minHcp, 15);
        c.maxHcp = Math.min(c.maxHcp, 18);
      } else if (b.level === 2) {
        c.minHcp = Math.max(c.minHcp, 19);
        c.maxHcp = Math.min(c.maxHcp, 22);
      } else {
        c.minHcp = Math.max(c.minHcp, 10);
      }
    } else {
      const s = b.strain;
      if (b.level === 1) {
        c.minHcp = Math.max(c.minHcp, 11);
        c.minSuits[s] = Math.max(c.minSuits[s] ?? 0, 4);
      } else if (b.level === 2) {
        // Słabe dwa (5-10 PC, 6 kart) albo silna ręka
        c.minSuits[s] = Math.max(c.minSuits[s] ?? 0, 5);
      } else {
        c.minSuits[s] = Math.max(c.minSuits[s] ?? 0, 5);
      }
    }
  }
  return out;
}

function satisfies(hand: Card[], c: SeatConstraint): boolean {
  const p = hcp(hand);
  if (p < c.minHcp || p > c.maxHcp) return false;
  for (const s of SUITS) {
    const n = cardsOfSuit(hand, s).length;
    const mn = c.minSuits[s] ?? 0;
    if (n < mn) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/*  Próbkowanie rozkładów (PIMC)                                        */
/* ------------------------------------------------------------------ */

/** Losowy podział puli kart na ręce o zadanej liczebności. */
function randomSplit(pool: Card[], seats: Seat[], sizes: Record<Seat, number>, rng: () => number): Record<Seat, Card[]> | null {
  const total = seats.reduce((a, s) => a + sizes[s], 0);
  if (total !== pool.length) return null;
  const shuffled = pool.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const hands = {} as Record<Seat, Card[]>;
  let idx = 0;
  for (const s of seats) {
    hands[s] = shuffled.slice(idx, idx + sizes[s]);
    idx += sizes[s];
  }
  return hands;
}

/**
 * Próbkuje pełne rozdanie zgodne z posiadaną wiedzą (własna ręka, karty
 * dziadka, zagrane karty) oraz – w miarę możliwości – z licytacją.
 */
export function sampleDeal(view: BotView, rng: () => number = Math.random): Record<Seat, Card[]> {
  const known: Card[] = [...view.myHand, ...(view.dummyHand ?? []), ...view.playedCards];
  const knownSet = new Set(known);
  const pool = fullDeck().filter((c) => !knownSet.has(c));

  const unknownSeats: Seat[] = (['N', 'E', 'S', 'W'] as Seat[]).filter(
    (s) => s !== view.seat && s !== view.dummySeat,
  );
  const sizes: Record<Seat, number> = {
    N: view.handSizes.N,
    E: view.handSizes.E,
    S: view.handSizes.S,
    W: view.handSizes.W,
  };
  // Ręce znane mają już swoje karty; dla nieznanych liczymy rozmiar
  for (const s of unknownSeats) {
    if (s === view.seat) continue;
  }
  const constraints = constraintsFromAuction(view.auction, unknownSeats);

  let fallback: Record<Seat, Card[]> | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const split = randomSplit(pool, unknownSeats, sizes, rng);
    if (!split) break;
    if (!fallback) fallback = split;
    let ok = true;
    for (const s of unknownSeats) {
      if (!satisfies(split[s], constraints[s])) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return {
        N: view.seat === 'N' ? view.myHand : view.dummySeat === 'N' ? view.dummyHand! : split.N,
        E: view.seat === 'E' ? view.myHand : view.dummySeat === 'E' ? view.dummyHand! : split.E,
        S: view.seat === 'S' ? view.myHand : view.dummySeat === 'S' ? view.dummyHand! : split.S,
        W: view.seat === 'W' ? view.myHand : view.dummySeat === 'W' ? view.dummyHand! : split.W,
      };
    }
  }
  if (fallback) {
    return {
      N: view.seat === 'N' ? view.myHand : view.dummySeat === 'N' ? view.dummyHand! : fallback.N,
      E: view.seat === 'E' ? view.myHand : view.dummySeat === 'E' ? view.dummyHand! : fallback.E,
      S: view.seat === 'S' ? view.myHand : view.dummySeat === 'S' ? view.dummyHand! : fallback.S,
      W: view.seat === 'W' ? view.myHand : view.dummySeat === 'W' ? view.dummyHand! : fallback.W,
    };
  }
  // Ostateczność – zwykłe rozdanie (nie powinno się zdarzyć)
  return { N: [], E: [], S: [], W: [] };
}

/* ------------------------------------------------------------------ */
/*  Symulacja (playout)                                                */
/* ------------------------------------------------------------------ */

interface SimState {
  hands: Record<Seat, Card[]>;
  trick: Card[];
  leader: Seat;
  turn: Seat;
  tricksNS: number;
  tricksEW: number;
}

function cloneHands(h: Record<Seat, Card[]>): Record<Seat, Card[]> {
  return { N: h.N.slice(), E: h.E.slice(), S: h.S.slice(), W: h.W.slice() };
}

/** Rozgrywa pozostałą część rozdania heurystycznie; zwraca liczbę lew NS. */
function playout(state: SimState, strain: Strain, played: Card[]): number {
  const hands = cloneHands(state.hands);
  let trick = state.trick.slice();
  let leader = state.leader;
  let turn = state.turn;
  let ns = state.tricksNS;
  let ew = state.tricksEW;
  const playedAll = played.slice();
  let guard = 0;

  while (guard++ < 200) {
    const hand = hands[turn];
    if (hand.length === 0) break;
    const ps: PlayState = {
      hands,
      trick,
      leader,
      strain,
      tricksNS: ns,
      tricksEW: ew,
      turn,
    };
    const card = heuristicPlay({ state: ps, seat: turn, playedCards: playedAll });
    // usuń kartę z ręki
    hands[turn] = hand.filter((c) => c !== card);
    trick.push(card);
    playedAll.push(card);
    if (trick.length === 4) {
      const w = trickWinner(trick, strain, leader);
      if (partnershipOf(w) === 'NS') ns++;
      else ew++;
      trick = [];
      leader = w;
      turn = w;
    } else {
      turn = leftOf(turn);
    }
    if (hands.N.length === 0 && hands.E.length === 0 && hands.S.length === 0 && hands.W.length === 0) break;
  }
  return ns;
}

/* ------------------------------------------------------------------ */
/*  Double-dummy w końcówce (alpha-beta z limitem węzłów)              */
/* ------------------------------------------------------------------ */

interface SearchBudget {
  nodes: number;
  limit: number;
}

/**
 * Dokładna analiza końcówki (perfect information) z obcinaniem alfa-beta.
 * Zwraca liczbę lew NS. Gdy przekroczy budżet – zwraca oszacowanie heurystyczne.
 */
function doubleDummy(
  hands: Record<Seat, Card[]>,
  trick: Card[],
  leader: Seat,
  turn: Seat,
  strain: Strain,
  nsSoFar: number,
  alpha: number,
  beta: number,
  budget: SearchBudget,
): number {
  if (budget.nodes > budget.limit) {
    const ps: PlayState = { hands, trick, leader, strain, tricksNS: nsSoFar, tricksEW: 0, turn };
    return evaluateForPartnership(ps, 'N');
  }
  budget.nodes++;

  const hand = hands[turn];
  if (hand.length === 0) return nsSoFar;

  const legal = legalCards(hand, trick, strain);
  const isNS = partnershipOf(turn) === 'NS';
  let best = isNS ? -1 : 100;

  for (const card of legal) {
    const nextHands = cloneHands(hands);
    nextHands[turn] = nextHands[turn].filter((c) => c !== card);
    const nextTrick = [...trick, card];
    let value: number;
    if (nextTrick.length === 4) {
      const w = trickWinner(nextTrick, strain, leader);
      const gain = partnershipOf(w) === 'NS' ? 1 : 0;
      value = doubleDummy(nextHands, [], w, w, strain, nsSoFar + gain, alpha, beta, budget);
    } else {
      value = doubleDummy(nextHands, nextTrick, leader, leftOf(turn), strain, nsSoFar, alpha, beta, budget);
    }
    if (isNS) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
    if (budget.nodes > budget.limit) break;
  }
  return best;
}

/* ------------------------------------------------------------------ */
/*  Główna funkcja: wybór karty przez bota                             */
/* ------------------------------------------------------------------ */

export interface BotOptions {
  /** Limit czasu w milisekundach (domyślnie 400 ms). */
  timeLimitMs?: number;
  /** Generator liczb losowych (do testów). */
  rng?: () => number;
  /** Maksymalna liczba próbek rozkładów. */
  maxSamples?: number;
}

/**
 * Wybiera kartę do zagrania: PIMC (próbkowanie rozkładów + symulacje),
 * a w końcówce dokładny minimax; heurystyka jako fallback.
 */
export function botChooseCard(view: BotView, opts: BotOptions = {}): BotMove {
  const rng = opts.rng ?? Math.random;
  const timeLimit = opts.timeLimitMs ?? 400;
  const maxSamples = opts.maxSamples ?? 24;
  const start = Date.now();

  const legal = legalCards(view.myHand, view.trick, view.strain);
  if (legal.length === 0) throw new Error('Brak legalnych kart');
  if (legal.length === 1) {
    return { card: legal[0], reason: 'Jedyna legalna karta – musisz ją zagrać.' };
  }

  // Szybka heurystyka jako punkt odniesienia
  const baseState: PlayState = {
    hands: buildBaseHands(view),
    trick: view.trick,
    leader: view.leader,
    strain: view.strain,
    tricksNS: view.tricksNS,
    tricksEW: view.tricksEW,
    turn: view.seat,
  };
  const heuristicCard = heuristicPlay({
    state: baseState,
    seat: view.seat,
    playedCards: view.playedCards,
  });

  const cardsLeftInHand = view.myHand.length;
  const tricksLeft = cardsLeftInHand;

  // Końcówka (<= 3 lewy) – dokładny minimax na próbkach
  const isEndgame = tricksLeft <= 3;

  // Wartości kart
  const totals = new Map<Card, number>();
  const counts = new Map<Card, number>();
  for (const c of legal) {
    totals.set(c, 0);
    counts.set(c, 0);
  }

  let samples = 0;
  const budgetPerSample = isEndgame ? 4000 : 0;

  while (samples < maxSamples && Date.now() - start < timeLimit) {
    const deal = sampleDeal(view, rng);
    if (deal.N.length === 0) break;

    for (const card of legal) {
      if (samples > 0 && Date.now() - start >= timeLimit) break;
      // Zagraj kartę, potem rozegraj resztę
      const hands = cloneHands(deal);
      hands[view.seat] = hands[view.seat].filter((c) => c !== card);
      const nextTrick = [...view.trick, card];
      let ns: number;
      if (nextTrick.length === 4) {
        const w = trickWinner(nextTrick, view.strain, view.leader);
        const gain = partnershipOf(w) === 'NS' ? 1 : 0;
        if (isEndgame) {
          const budget: SearchBudget = { nodes: 0, limit: budgetPerSample };
          ns = doubleDummy(hands, [], w, w, view.strain, view.tricksNS + gain, -1, 100, budget);
        } else {
          ns = playout(
            {
              hands,
              trick: [],
              leader: w,
              turn: w,
              tricksNS: view.tricksNS + gain,
              tricksEW: view.tricksEW + (gain ? 0 : 1),
            },
            view.strain,
            [...view.playedCards, card],
          );
        }
      } else {
        const nextTurn = leftOf(view.seat);
        if (isEndgame) {
          const budget: SearchBudget = { nodes: 0, limit: budgetPerSample };
          ns = doubleDummy(hands, nextTrick, view.leader, nextTurn, view.strain, view.tricksNS, -1, 100, budget);
        } else {
          ns = playout(
            {
              hands,
              trick: nextTrick,
              leader: view.leader,
              turn: nextTurn,
              tricksNS: view.tricksNS,
              tricksEW: view.tricksEW,
            },
            view.strain,
            [...view.playedCards, card],
          );
        }
      }

      const valueForMe = partnershipOf(view.seat) === 'NS' ? ns : 13 - ns;
      totals.set(card, totals.get(card)! + valueForMe);
      counts.set(card, counts.get(card)! + 1);
    }
    samples++;
  }

  if (samples === 0) {
    return {
      card: heuristicCard,
      reason: explainPlay(baseState, view.seat, heuristicCard, view),
    };
  }

  // Wybór najlepszej karty (z remisami rozstrzyganymi heurystyką)
  let bestCard = heuristicCard;
  let bestValue = -Infinity;
  for (const c of legal) {
    const avg = totals.get(c)! / Math.max(1, counts.get(c)!);
    const bonus = c === heuristicCard ? 0.02 : 0;
    if (avg + bonus > bestValue) {
      bestValue = avg + bonus;
      bestCard = c;
    }
  }

  return {
    card: bestCard,
    reason: explainPlay(baseState, view.seat, bestCard, view),
    value: bestValue,
  };
}

/** Buduje „ręce” do symulacji: znane karty + puste miejsca na nieznane. */
function buildBaseHands(view: BotView): Record<Seat, Card[]> {
  const empty = { N: [], E: [], S: [], W: [] } as Record<Seat, Card[]>;
  empty[view.seat] = view.myHand.slice();
  if (view.dummySeat && view.dummyHand) empty[view.dummySeat] = view.dummyHand.slice();
  return empty;
}

/* ------------------------------------------------------------------ */
/*  Opisy zagrań po polsku (do „Podpowiedzi”)                           */
/* ------------------------------------------------------------------ */

/** Krótki opis sytuacji przy stole. */
export function explainPlay(state: PlayState, seat: Seat, card: Card, view?: BotView): string {
  const strain = state.strain;
  const suitName = ({ S: 'pik', H: 'kier', D: 'karo', C: 'trefl' } as Record<string, string>)[suitOf(card)];
  const rankNames: Record<string, string> = {
    A: 'as', K: 'król', Q: 'dama', J: 'walet', T: 'dziesiątka',
    '9': 'dziewiątka', '8': 'ósemka', '7': 'siódemka', '6': 'szóstka',
    '5': 'piątka', '4': 'czwórka', '3': 'trójka', '2': 'dwójka',
  };
  const cardName = `${rankNames[card[0]]} ${suitName}`;
  const lead = state.trick.length === 0;

  if (lead) {
    const isNT = strain === 'NT';
    const trumps = strain !== 'NT' ? cardsOfSuit(state.hands[seat], strain as Suit) : [];
    const len = cardsOfSuit(state.hands[seat], suitOf(card)).length;
    if (isNT && len >= 4) {
      return `Wyjście z najdłuższego koloru: ${cardName}. W bez atu to najlepszy sposób wyrabiania lew.`;
    }
    if (!isNT && len === 1) {
      return `Wyjście z singla (${cardName}) – po przebiciu partner może wziąć lewę atutem.`;
    }
    if (!isNT && trumps.length >= 3 && suitOf(card) === strain) {
      return `Wyjście w atut (${cardName}) – odbierasz przeciwnikom możliwość przebijania.`;
    }
    return `Wyjście ${cardName} – bezpieczne rozpoczęcie lewy z długiego koloru.`;
  }

  const ledSuit = suitOf(state.trick[0]);
  const canFollow = cardsOfSuit(state.hands[seat], ledSuit).length > 0;

  if (canFollow) {
    if (partnerWinning(state, seat)) {
      return `Partner wygrywa lewę – dokładasz najniższą kartę (${cardName}), nie marnujesz figur.`;
    }
    if (isWinningNow(state, seat, card)) {
      const rank = rankValue(card);
      if (state.trick.length === 3) {
        return `Jesteś ostatni w lewie – bierzesz ją najtańszą wygrywającą kartą (${cardName}).`;
      }
      return `Bierzesz lewę kartą ${cardName} – jest starsza od kart na stole.`;
    }
    return `Dokładasz najniższą kartę (${cardName}) – nie warto bić karty przeciwnika.`;
  }

  // Brak koloru
  if (isTrump(card, strain)) {
    return `Przebijasz atutem (${cardName}) – bez koloru wyjścia odbierasz lewę przeciwnikowi.`;
  }
  return `Zrzucasz kartę ${cardName} – nie masz koloru wyjścia, oszczędzasz atuty i figury.`;
}

/* ------------------------------------------------------------------ */
/*  Podpowiedź dla gracza (seniora)                                     */
/* ------------------------------------------------------------------ */

export interface Hint {
  card?: Card;
  text: string;
}

/** Podpowiedź karty dla gracza. */
export function hintCard(view: BotView, timeLimitMs = 300): Hint {
  const move = botChooseCard(view, { timeLimitMs, maxSamples: 16 });
  return { card: move.card, text: move.reason };
}

/** Ocena, ile lew można jeszcze wziąć (do podpowiedzi). */
export function contractStatusText(auction: AuctionResult, tricksNS: number, tricksEW: number): string {
  const declarerNS = partnershipOf(auction.declarer) === 'NS';
  const taken = declarerNS ? tricksNS : tricksEW;
  const need = auction.level + 6;
  if (taken >= need) return `Kontrakt zrealizowany (${taken} lew, potrzebne ${need}).`;
  const left = 13 - (tricksNS + tricksEW);
  if (taken + left < need) return `Kontrakt nie do zrealizowania (${taken} z ${need} lew, zostało ${left}).`;
  return `Potrzebne ${need} lew, wzięte ${taken}, zostało ${left} lew.`;
}
