// Podstawowe typy brydża kontraktowego.

export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';
export type Seat = 'N' | 'E' | 'S' | 'W';

/** Karta, np. "AS" = as pik, "TD" = dziesiątka karo. */
export type Card = string;

/** Kolor zdefiniowany (miano) albo bezatutowa. */
export type Strain = Suit | 'NT';

/** Odzywka licytacyjna. */
export interface Bid {
  type: 'bid';
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  strain: Strain;
}

/** Pasy, kontra, rekontra. */
export interface PassCall {
  type: 'pass';
}
export interface DoubleCall {
  type: 'double';
}
export interface RedoubleCall {
  type: 'redouble';
}
export type Call = PassCall | DoubleCall | RedoubleCall;

export type CallOrBid = Bid | Call;

/** Wpis w licytacji z numerem gracza i opisem po polsku. */
export interface AuctionEntry {
  seat: Seat;
  call: CallOrBid;
  text: string;
  explain: string;
}

/** Wynik licytacji. */
export interface AuctionResult {
  /** Kto wygrał licytację (rozgrywający). */
  declarer: Seat;
  /** Kolor/kierunek kontraktu. */
  strain: Strain;
  /** Poziom kontraktu (1-7). */
  level: number;
  /** Kontra na kontrakt: 0 = bez, 1 = kontra, 2 = rekontra. */
  doubled: 0 | 1 | 2;
  /** Kto wistuje (lewy przeciwnik rozgrywającego). */
  leader: Seat;
  /** Kto jest dziadkiem. */
  dummy: Seat;
  /** Wszystkie odzywki po kolei. */
  entries: AuctionEntry[];
  /** Czy kontrakt jest spasowany (4 pasy na początku). */
  passed: boolean;
}

/** Karta zagrana na stół z informacją kto ją położył. */
export interface PlayedCard {
  seat: Seat;
  card: Card;
}

/** Wynik pojedynczego rozdania (do punktacji). */
export interface DealResult {
  /** Liczba wziętych lew przez parę NS. */
  tricksNS: number;
  /** Liczba wziętych lew przez parę EW. */
  tricksEW: number;
}

export const SEATS: Seat[] = ['N', 'E', 'S', 'W'];
export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

/** Nazwy kolorów po polsku (mianowniki). */
export const SUIT_NAMES_PL: Record<Strain, string> = {
  S: 'piki',
  H: 'kier',
  D: 'karo',
  C: 'trefl',
  NT: 'bez atu',
};

/** Krótkie symbole kolorów. */
export const SUIT_SYMBOLS: Record<Strain, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
  NT: 'BA',
};

export const SEAT_NAMES_PL: Record<Seat, string> = {
  N: 'Północ',
  E: 'Wschód',
  S: 'Południe',
  W: 'Zachód',
};

export function isSuit(x: Strain): x is Suit {
  return x !== 'NT';
}

/** Para graczy (my = NS, oni = EW). */
export type Partnership = 'NS' | 'EW';

export function partnershipOf(seat: Seat): Partnership {
  return seat === 'N' || seat === 'S' ? 'NS' : 'EW';
}

export function partnerOf(seat: Seat): Seat {
  return ({ N: 'S', S: 'N', E: 'W', W: 'E' } as Record<Seat, Seat>)[seat];
}

export function leftOf(seat: Seat): Seat {
  return ({ N: 'E', E: 'S', S: 'W', W: 'N' } as Record<Seat, Seat>)[seat];
}

export function rightOf(seat: Seat): Seat {
  return ({ N: 'W', W: 'S', S: 'E', E: 'N' } as Record<Seat, Seat>)[seat];
}
