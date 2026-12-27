import {
  AuctionEntry,
  Bid,
  CallOrBid,
  Card,
  Seat,
  Strain,
  Suit,
  SUITS,
  SUIT_SYMBOLS,
  partnerOf,
  partnershipOf,
} from './types';
import { cardsOfSuit, rankValue, suitOf } from './cards';
import { hcp, distributionPoints } from './rules';
import { bidRank, isLegalCall, lastBid, makeBid } from './auction';

export interface BidCtx {
  entries: AuctionEntry[];
  seat: Seat;
  hand: Card[];
}

export interface Candidate {
  call: CallOrBid;
  explain: string;
}

const PASS: CallOrBid = { type: 'pass' };

/* ------------------------------------------------------------------ */
/*  Pomocnicze                                                        */
/* ------------------------------------------------------------------ */

export function suitLengths(hand: Card[]): Record<Suit, number> {
  const l = { S: 0, H: 0, D: 0, C: 0 } as Record<Suit, number>;
  for (const c of hand) l[suitOf(c)]++;
  return l;
}

export function isBalanced(hand: Card[]): boolean {
  const l = suitLengths(hand);
  const s = SUITS.map((x) => l[x]).sort((a, b) => b - a);
  return (
    (s[0] === 4 && s[1] === 3 && s[2] === 3 && s[3] === 3) ||
    (s[0] === 4 && s[1] === 4 && s[2] === 3 && s[3] === 2) ||
    (s[0] === 5 && s[1] === 3 && s[2] === 3 && s[3] === 2)
  );
}

/** Czy ręka ma zatrzymanie (stopper) w danym kolorze. */
export function hasStopper(hand: Card[], suit: Suit): boolean {
  const cards = cardsOfSuit(hand, suit).map(rankValue).sort((a, b) => b - a);
  if (cards.length === 0) return false;
  if (cards[0] >= 12) return true; // A
  if (cards[0] >= 11 && cards.length >= 2) return true; // Kx
  if (cards[0] >= 10 && cards.length >= 3) return true; // Qxx
  if (cards[0] >= 9 && cards.length >= 4) return true; // Jxxx
  return false;
}

/** Wybór najdłuższego koloru (przy remisie: starszy). */
function longestSuit(hand: Card[], minLen = 1): Suit | null {
  const l = suitLengths(hand);
  let best: Suit | null = null;
  let bestLen = minLen - 1;
  for (const s of SUITS) {
    if (l[s] > bestLen) {
      best = s;
      bestLen = l[s];
    }
  }
  return best;
}

/** Kolejność kolorów: piki, kiery, karo, trefle (malejąco wg starszeństwa). */
const SUIT_PRIORITY: Suit[] = ['S', 'H', 'D', 'C'];

function suitNamePl(suit: Suit, count: number): string {
  const names: Record<Suit, [string, string, string]> = {
    S: ['pik', 'piki', 'pików'],
    H: ['kier', 'kiery', 'kierów'],
    D: ['karo', 'kara', 'kar'],
    C: ['trefl', 'trefle', 'trefli'],
  };
  const [one, few, many] = names[suit];
  if (count === 1) return one;
  if (count >= 2 && count <= 4) return few;
  return many;
}

function suitCardsPl(suit: Suit, count: number): string {
  return `${count} ${suitNamePl(suit, count)}`;
}

const SUIT_NOM_PL: Record<Strain, string> = {
  S: 'piki',
  H: 'kiery',
  D: 'kara',
  C: 'trefle',
  NT: 'bez atu',
};

function bidTextPl(level: number, strain: Strain): string {
  return `${level}${strain === 'NT' ? 'BA' : SUIT_SYMBOLS[strain]}`;
}

/* ------------------------------------------------------------------ */
/*  Otwarcia                                                          */
/* ------------------------------------------------------------------ */

export function openingCandidates(hand: Card[]): Candidate[] {
  const pts = hcp(hand);
  const len = suitLengths(hand);
  const bal = isBalanced(hand);
  const c: Candidate[] = [];

  // 2♣ - silne sztuczne
  if (pts >= 22 || (pts >= 20 && !bal)) {
    c.push({ call: makeBid(2, 'C'), explain: `Sztuczne, bardzo silna ręka: ${pts} PC (22+ PC lub 20+ PC bez układu zrównoważonego).` });
  }
  // 2BA - 20-21 PC, zrównoważona
  if (bal && pts >= 20 && pts <= 21) {
    c.push({ call: makeBid(2, 'NT'), explain: `Zrównoważona ręka, 20–21 PC.` });
  }
  // 1BA - 15-17 PC, zrównoważona
  if (bal && pts >= 15 && pts <= 17) {
    c.push({ call: makeBid(1, 'NT'), explain: `Zrównoważona ręka, 15–17 PC.` });
  }

  // Otwarcia słabe na poziomie 3 (7+ kart, 6-10 PC)
  if (pts >= 6 && pts <= 10) {
    for (const s of SUIT_PRIORITY) {
      if (len[s] >= 7) {
        c.push({
          call: makeBid(3, s),
          explain: `Blokujące: ${suitCardsPl(s, len[s])} i tylko ${pts} PC (układ słaby, długi kolor).`,
        });
        break;
      }
    }
  }

  // Słabe dwa (6 kart, 5-10 PC) - tylko kiery i piki (prostsze, klasyczne)
  if (pts >= 5 && pts <= 10) {
    for (const s of ['S', 'H'] as Suit[]) {
      if (len[s] >= 6) {
        c.push({
          call: makeBid(2, s),
          explain: `Słabe dwa: ${suitCardsPl(s, len[s])}, ${pts} PC (5–10 PC, blokujące).`,
        });
        break;
      }
    }
  }

  // Otwarcia 1 w kolor (12-21 PC)
  if (pts >= 12 && pts <= 21) {
    let suit: Suit | null = null;
    // Preferuj starszy 5-kartowy
    for (const s of ['S', 'H'] as Suit[]) if (len[s] >= 5) { suit = s; break; }
    if (!suit) {
      const l = longestSuit(hand, 1);
      suit = l;
    }
    if (suit) {
      const n = len[suit];
      const extra = n >= 5 ? '5+' : `${n}`;
      c.push({
        call: makeBid(1, suit),
        explain: `${extra} ${suitNamePl(suit, n >= 5 ? 5 : n)}, ${pts} PC (otwarcie 12–21 PC).`,
      });
      // Przy 4-4 w kolorach starszych pokaż też drugi starszy
      const other = (['S', 'H'] as Suit[]).find((x) => x !== suit)!;
      if (len[suit] === 4 && len[other] === 4) {
        c.push({
          call: makeBid(1, other),
          explain: `${suitCardsPl(other, 4)} i ${suitCardsPl(suit, 4)}, ${pts} PC (otwarcie 12–21 PC).`,
        });
      }
      // Przy 4-4 w kolorach młodszych
      if (len[suit] <= 4 && len.D === 4 && len.C === 4) {
        const m = suit === 'D' ? 'C' : 'D';
        c.push({
          call: makeBid(1, m),
          explain: `${suitCardsPl(m, 4)} i ${suitCardsPl(suit, 4)}, ${pts} PC (otwarcie 12–21 PC).`,
        });
      }
    }
  }

  // Słaba ręka - pas
  if (pts < 12 && c.length === 0) {
    c.push({ call: PASS, explain: `Pas – tylko ${pts} PC, za słaba ręka na otwarcie (potrzeba 12 PC).` });
  }
  return c;
}

/* ------------------------------------------------------------------ */
/*  Odpowiedzi na otwarcie                                            */
/* ------------------------------------------------------------------ */

function raiseLevel(level: number, suit: Suit, pts: number, support: number): Candidate {
  return {
    call: makeBid(level as Bid['level'], suit),
    explain: `Podniesienie do ${bidTextPl(level, suit)}: ${support} ${suitNamePl(suit, support)} w ręce, ${pts} PC.`,
  };
}

export function responseToOpening(hand: Card[], partnerBid: Bid, partnerOpenedNT: boolean): Candidate[] {
  const pts = hcp(hand);
  const len = suitLengths(hand);
  const bal = isBalanced(hand);
  const c: Candidate[] = [];
  const strain = partnerBid.strain;

  /* ---------- Odpowiedź na 1BA ---------- */
  if (partnerOpenedNT && strain === 'NT' && partnerBid.level === 1) {
    const majors = (['S', 'H'] as Suit[]).filter((s) => len[s] >= 4);
    if (pts >= 8 && majors.length > 0) {
      c.push({ call: makeBid(2, 'C'), explain: `Stayman: pytanie o starszy 4-kartowy kolor (${majors.map((s) => suitCardsPl(s, len[s])).join(', ')}, ${pts} PC).` });
    }
    for (const s of ['H', 'S'] as Suit[]) {
      if (len[s] >= 5) {
        const t = s === 'H' ? 'D' : 'H';
        c.push({
          call: makeBid(2, t),
          explain: `Transfer (Jacoby) na ${suitNamePl(s, 5)}: partner musi zalicytować ${bidTextPl(2, s)}; ${suitCardsPl(s, len[s])}, ${pts} PC.`,
        });
      }
    }
    if (pts >= 8 && pts <= 9) c.push({ call: makeBid(2, 'NT'), explain: `Inwit do 3 BA: zrównoważona ręka, 8–9 PC.` });
    if (pts >= 10) c.push({ call: makeBid(3, 'NT'), explain: `Końcówka: 3 BA, ${pts} PC bez starszego 5-kartowego.` });
    if (pts >= 16 && bal) c.push({ call: makeBid(4, 'NT'), explain: `Inwit ilościowy do 6 BA: ${pts} PC, ręka zrównoważona.` });
    if (pts <= 7) c.push({ call: PASS, explain: `Pas – tylko ${pts} PC, brak starszego 5-kartowego.` });
    return c;
  }

  /* ---------- Odpowiedź na 2BA ---------- */
  if (strain === 'NT' && partnerBid.level === 2) {
    if (pts >= 5) c.push({ call: makeBid(3, 'NT'), explain: `Końcówka 3 BA: ${pts} PC naprzeciw 20–21 PC partnera.` });
    if (pts >= 11 && (['S', 'H'] as Suit[]).some((s) => len[s] >= 4)) {
      c.push({ call: makeBid(3, 'C'), explain: `Stayman (3♣): pytanie o starszy 4-kartowy kolor, ${pts} PC.` });
    }
    if (pts <= 4) c.push({ call: PASS, explain: `Pas – tylko ${pts} PC, brak szans na końcówkę.` });
    return c;
  }

  /* ---------- Odpowiedź na 2♣ (sztuczne, silne) ---------- */
  if (partnerBid.level === 2 && strain === 'C') {
    c.push({ call: makeBid(2, 'D'), explain: `Odpowiedź oczekująca (2♦) – mówi o braku własnej odzywki, daje partnerowi podać kolor.` });
    if (pts >= 10) {
      const s = longestSuit(hand, 5);
      if (s) c.push({ call: makeBid(2, s), explain: `Naturalna odpowiedź: ${suitCardsPl(s, len[s])}, ${pts} PC.` });
    }
    if (pts >= 8 && bal) c.push({ call: makeBid(2, 'NT'), explain: `Zrównoważona ręka, ${pts} PC.` });
    return c;
  }

  /* ---------- Odpowiedź na słabe dwa (2♥/2♠) ---------- */
  if (partnerBid.level === 2 && (strain === 'H' || strain === 'S')) {
    const support = len[strain];
    if (support >= 3 && pts >= 13) c.push(raiseLevel(4, strain, pts, support));
    else if (support >= 2 && pts >= 10) c.push(raiseLevel(3, strain, pts, support));
    if (pts >= 15 && bal && support <= 2) c.push({ call: makeBid(2, 'NT'), explain: `Pytanie/opis: 15+ PC, zrównoważona ręka bez poparcia.` });
    if (support <= 2 && pts < 15) c.push({ call: PASS, explain: `Pas – brak poparcia (${support} ${suitNamePl(strain, support)}) i za mało punktów.` });
    return c;
  }

  /* ---------- Odpowiedź na blok 3 w kolor ---------- */
  if (partnerBid.level === 3 && strain !== 'NT') {
    const blockSuit = strain as Suit;
    const support = len[blockSuit];
    if (support >= 3 && pts >= 12) c.push(raiseLevel(4, blockSuit, pts, support));
    if (pts >= 15 && bal) c.push({ call: makeBid(3, 'NT'), explain: `3 BA: ${pts} PC, zrównoważona ręka, zatrzymania w kolorach bokiem.` });
    c.push({ call: PASS, explain: `Pas – słaba ręka (${pts} PC), brak poparcia na końcówkę.` });
    return c;
  }

  /* ---------- Odpowiedź na otwarcie 1 w kolor ---------- */
  const openedSuit = strain as Suit;
  const support = len[openedSuit];
  const newSuitAt1 = (['S', 'H', 'D', 'C'] as Suit[]).filter(
    (s) => s !== openedSuit && len[s] >= 4 && bidRank(makeBid(1, s)) > bidRank(makeBid(1, openedSuit)),
  );

  // Poparcie partnera
  if (support >= 5 && pts <= 9) c.push(raiseLevel(4, openedSuit, pts, support));
  if (support >= 4 && pts >= 10 && pts <= 12) c.push(raiseLevel(3, openedSuit, pts, support));
  if (support >= 3 && pts >= 6 && pts <= 9) c.push(raiseLevel(2, openedSuit, pts, support));
  if (support >= 4 && pts >= 13) c.push(raiseLevel(4, openedSuit, pts, support));

  // Nowy kolor na poziomie 1 (6+ PC)
  if (pts >= 6) {
    for (const s of SUIT_PRIORITY) {
      if (newSuitAt1.includes(s)) {
        // "do góry" - najtańszy możliwy nowy kolor
        c.push({
          call: makeBid(1, s),
          explain: `Nowy kolor na poziomie 1: ${suitCardsPl(s, len[s])}, ${pts} PC (6+ PC, 4+ karty).`,
        });
        break;
      }
    }
  }

  // 1BA (6-9 PC bez nowego koloru na 1)
  if (pts >= 6 && pts <= 9 && newSuitAt1.length === 0) {
    c.push({ call: makeBid(1, 'NT'), explain: `1 BA: zrównoważona ręka, 6–9 PC, brak nowego koloru na poziomie 1.` });
  }

  // Nowy kolor na poziomie 2 (10+ PC)
  if (pts >= 10) {
    const s = SUIT_PRIORITY.find((x) => x !== strain && len[x] >= 4);
    if (s) {
      c.push({
        call: makeBid(2, s),
        explain: `Nowy kolor na poziomie 2: ${suitCardsPl(s, len[s])}, ${pts} PC (10+ PC, 4+ karty).`,
      });
    }
  }

  // 2BA / 3BA
  if (bal && pts >= 13 && pts <= 15 && support < 3) {
    c.push({ call: makeBid(2, 'NT'), explain: `2 BA: zrównoważona ręka, 13–15 PC, brak poparcia partnera.` });
  }
  if (bal && pts >= 16 && pts <= 19 && support < 3) {
    c.push({ call: makeBid(3, 'NT'), explain: `3 BA: zrównoważona ręka, 16–19 PC, brak poparcia partnera.` });
  }

  // Skok w nowy kolor (16+ PC, 5+ kart)
  if (pts >= 16) {
    const s = SUIT_PRIORITY.find((x) => x !== strain && len[x] >= 5);
    if (s) {
      c.push({
        call: makeBid(2, s),
        explain: `Skok w nowy kolor: ${suitCardsPl(s, len[s])}, ${pts} PC (16+ PC, 5+ kart).`,
      });
    }
  }

  // Pas gdy nic nie pasuje
  if (c.length === 0) {
    c.push({ call: PASS, explain: `Pas – tylko ${pts} PC, brak odpowiedzi pasującej do otwarcia.` });
  }
  return c;
}

/* ------------------------------------------------------------------ */
/*  Dalsza licytacja (rebidy)                                         */
/* ------------------------------------------------------------------ */

export function continuingCandidates(ctx: BidCtx): Candidate[] {
  const { entries, seat, hand } = ctx;
  const pts = hcp(hand);
  const len = suitLengths(hand);
  const bal = isBalanced(hand);
  const c: Candidate[] = [];
  const lb = lastBid(entries)!;
  const partnerBid = lb.call as Bid;
  const partnerStrain = partnerBid.strain;

  // Poparcie koloru partnera
  if (partnerStrain !== 'NT') {
    const support = len[partnerStrain];
    if (support >= 4 && pts >= 13) c.push(raiseLevel(4, partnerStrain, pts, support));
    if (support >= 4 && pts >= 10 && pts <= 12) c.push(raiseLevel(3, partnerStrain, pts, support));
    if (support >= 3 && pts >= 6 && pts <= 9) c.push(raiseLevel(2, partnerStrain, pts, support));
  }

  // Własny długi kolor
  const mySuit = SUIT_PRIORITY.find((s) => s !== partnerStrain && len[s] >= 6);
  if (mySuit) {
    const lvl = bidRank(makeBid(2, mySuit)) > bidRank(partnerBid) ? 2 : 3;
    c.push({
      call: makeBid(lvl as Bid['level'], mySuit),
      explain: `Powtórzenie własnego koloru: ${suitCardsPl(mySuit, len[mySuit])}, ${pts} PC.`,
    });
  }

  // BA
  if (bal) {
    if (pts >= 18) c.push({ call: makeBid(3, 'NT'), explain: `3 BA: zrównoważona ręka, ${pts} PC.` });
    else if (pts >= 15) c.push({ call: makeBid(2, 'NT'), explain: `2 BA: zrównoważona ręka, ${pts} PC.` });
    else if (pts >= 12) c.push({ call: makeBid(1, 'NT'), explain: `1 BA: zrównoważona ręka, ${pts} PC.` });
  }

  // Nowy kolor
  const other = SUIT_PRIORITY.find((s) => s !== partnerStrain && len[s] >= 4);
  if (other && pts >= 11) {
    const lvl = bidRank(makeBid(1, other)) > bidRank(partnerBid) ? 1 : 2;
    c.push({
      call: makeBid(lvl as Bid['level'], other),
      explain: `Nowy kolor: ${suitCardsPl(other, len[other])}, ${pts} PC.`,
    });
  }

  if (c.length === 0) {
    c.push({ call: PASS, explain: `Pas – brak dalszej odzywki (${pts} PC).` });
  }
  return c;
}

/* ------------------------------------------------------------------ */
/*  Licytacja konkurencyjna                                           */
/* ------------------------------------------------------------------ */

export function competitiveCandidates(ctx: BidCtx): Candidate[] {
  const { entries, seat, hand } = ctx;
  const pts = hcp(hand);
  const len = suitLengths(hand);
  const bal = isBalanced(hand);
  const c: Candidate[] = [];
  const lb = lastBid(entries)!;
  const oppBid = lb.call as Bid;
  const oppStrain = oppBid.strain;

  const partnerBidEntry = [...entries].reverse().find((e) => e.seat === partnerOf(seat) && e.call.type === 'bid');
  const partnerBid = partnerBidEntry ? (partnerBidEntry.call as Bid) : null;

  const unbid = (['S', 'H', 'D', 'C'] as Suit[]).filter((s) => {
    const b = entries.some((e) => e.call.type === 'bid' && e.call.strain === s);
    return !b;
  });

  // Poparcie partnera w konkurencji
  if (partnerBid && partnerBid.strain !== 'NT') {
    const support = len[partnerBid.strain];
    if (support >= 3) {
      if (pts >= 10 && support >= 4) c.push(raiseLevel(4, partnerBid.strain, pts, support));
      else if (pts >= 8) {
        const lvl = Math.max(2, oppBid.level + 1);
        if (lvl <= 5) c.push(raiseLevel(lvl, partnerBid.strain, pts, support));
      }
    }
  }

  // Kontra wywoławcza
  const canTakeoutDouble =
    !partnerBid &&
    pts >= 12 &&
    unbid.length > 0 &&
    unbid.every((s) => len[s] >= 3 || (s === 'S' || s === 'H' ? len[s] >= 3 : len[s] >= 3));
  if (canTakeoutDouble && isLegalCall(entries, seat, { type: 'double' })) {
    c.push({
      call: { type: 'double' },
      explain: `Kontra wywoławcza: ${pts} PC, poparcie w nie licytowanych kolorach (${unbid.map((s) => suitCardsPl(s, len[s])).join(', ')}).`,
    });
  }
  if (!partnerBid && pts >= 17 && isLegalCall(entries, seat, { type: 'double' })) {
    c.push({ call: { type: 'double' }, explain: `Kontra wywoławcza: silna ręka, ${pts} PC.` });
  }

  // Wkroczenie nowym kolorem
  for (const s of SUIT_PRIORITY) {
    if (s === oppStrain) continue;
    if (len[s] < 5) continue;
    const minLvl = Math.max(1, oppBid.level);
    const lvl = bidRank(makeBid(minLvl as Bid['level'], s)) > bidRank(oppBid) ? minLvl : minLvl + 1;
    if (lvl > 3) continue;
    if (lvl === 1 && pts >= 8 && pts <= 16) {
      c.push({
        call: makeBid(1, s),
        explain: `Wkroczenie 1${SUIT_SYMBOLS[s]}: ${suitCardsPl(s, len[s])}, ${pts} PC (8–16 PC).`,
      });
      break;
    }
    if (lvl === 2 && pts >= 10 && pts <= 16) {
      c.push({
        call: makeBid(2, s),
        explain: `Wkroczenie 2${SUIT_SYMBOLS[s]}: ${suitCardsPl(s, len[s])}, ${pts} PC (10–16 PC).`,
      });
      break;
    }
    if (lvl === 3 && pts >= 6 && pts <= 10 && len[s] >= 7) {
      c.push({
        call: makeBid(3, s),
        explain: `Blokujące wkroczenie 3${SUIT_SYMBOLS[s]}: ${suitCardsPl(s, len[s])}, ${pts} PC.`,
      });
      break;
    }
  }

  // 1BA w konkurencji
  if (pts >= 15 && pts <= 18 && bal && hasStopper(hand, oppStrain === 'NT' ? 'S' : oppStrain)) {
    c.push({
      call: makeBid(1, 'NT'),
      explain: `1 BA w konkurencji: zrównoważona ręka, ${pts} PC, zatrzymanie w kolorze przeciwnika.`,
    });
  }

  // Kontra karna na kontrakt przeciwnika (silna ręka z lewami w kolorze)
  if (pts >= 15 && oppBid.level >= 3 && isLegalCall(entries, seat, { type: 'double' })) {
    c.push({ call: { type: 'double' }, explain: `Kontra karna: silna ręka (${pts} PC) na wysokim kontrakcie przeciwnika.` });
  }

  // Pas
  c.push({ call: PASS, explain: `Pas – brak dogodnej odzywki (${pts} PC).` });
  return c;
}

/* ------------------------------------------------------------------ */
/*  Główny wybór odzywki                                              */
/* ------------------------------------------------------------------ */

export function bidCandidates(ctx: BidCtx): Candidate[] {
  const { entries, seat, hand } = ctx;
  const lb = lastBid(entries);
  const myBids = entries.filter((e) => e.seat === seat && e.call.type === 'bid');
  const partnerBids = entries.filter((e) => e.seat === partnerOf(seat) && e.call.type === 'bid');
  const oppBids = entries.filter((e) => partnershipOf(e.seat) !== partnershipOf(seat) && e.call.type === 'bid');

  let cands: Candidate[];
  if (!lb) {
    cands = openingCandidates(hand);
  } else if (partnershipOf(lb.seat) !== partnershipOf(seat)) {
    // Ostatnia odzywka przeciwnika
    cands = competitiveCandidates(ctx);
  } else {
    // Ostatnia odzywka partnera
    const pBid = lb.call as Bid;
    const wasOpening = partnerBids.length === 1 && oppBids.length === 0;
    if (myBids.length === 0 && wasOpening) {
      cands = responseToOpening(hand, pBid, pBid.level === 1 && pBid.strain === 'NT');
    } else {
      cands = continuingCandidates(ctx);
    }
  }

  // Filtruj nielegalne, deduplikuj
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const cnd of cands) {
    const key = callKey(cnd.call);
    if (seen.has(key)) continue;
    if (!isLegalCall(entries, seat, cnd.call)) continue;
    seen.add(key);
    out.push(cnd);
  }
  if (!seen.has('P')) out.push({ call: PASS, explain: 'Pas.' });
  return out;
}

export function callKey(call: CallOrBid): string {
  if (call.type === 'pass') return 'P';
  if (call.type === 'double') return 'X';
  if (call.type === 'redouble') return 'XX';
  return `${call.level}${call.strain}`;
}

/** Wybiera odzywkę bota (pierwsza z listy priorytetów). */
export function chooseCall(ctx: BidCtx): Candidate {
  const cands = bidCandidates(ctx);
  return cands[0];
}

/** Opis konkretnej odzywki w danym kontekście (do podpowiedzi i dymków). */
export function explainCall(ctx: BidCtx, call: CallOrBid): string {
  if (call.type === 'pass') return 'Pas – rezygnacja z licytacji.';
  if (call.type === 'double') {
    const lb = lastBid(ctx.entries);
    const partnerBid = lb && lb.seat === partnerOf(ctx.seat);
    return partnerBid
      ? 'Rekontra – podwojenie punktów za kontrakt.'
      : 'Kontra – propozycja kary dla przeciwników (lub wywołanie koloru).';
  }
  if (call.type === 'redouble') return 'Rekontra – podwojenie punktów kontraktu partnera.';
  const cands = bidCandidates(ctx);
  const found = cands.find((c) => callKey(c.call) === callKey(call));
  if (found) return found.explain;
  // Opis ogólny (odzywka spoza systemu tej ręki)
  const name = SUIT_NOM_PL[call.strain];
  const pts = hcp(ctx.hand);
  const len = suitLengths(ctx.hand);
  if (call.strain === 'NT') {
    return `Naturalna odzywka: bez atu, ${pts} PC w ręce (ręka zrównoważona).`;
  }
  const n = len[call.strain as Suit];
  return `Naturalna odzywka: ${name}, ${pts} PC w ręce (masz ${n} ${suitNamePl(call.strain as Suit, n)}).`;
}
