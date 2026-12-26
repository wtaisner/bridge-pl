import {
  AuctionEntry,
  AuctionResult,
  Bid,
  CallOrBid,
  Seat,
  Strain,
  SEATS,
  SUIT_SYMBOLS,
  partnerOf,
  leftOf,
} from './types';

const STRAIN_ORDER: Strain[] = ['C', 'D', 'H', 'S', 'NT'];

export function bidRank(bid: Bid): number {
  return (bid.level - 1) * 5 + STRAIN_ORDER.indexOf(bid.strain);
}

export function makeBid(level: Bid['level'], strain: Strain): Bid {
  return { type: 'bid', level, strain };
}

export function bidText(call: CallOrBid): string {
  if (call.type === 'pass') return 'Pas';
  if (call.type === 'double') return 'Kontra';
  if (call.type === 'redouble') return 'Rekontra';
  return `${call.level}${SUIT_SYMBOLS[call.strain]}`;
}

/** Ostatnia odzywka (nie-pas) w licytacji. */
export function lastBid(entries: AuctionEntry[]): AuctionEntry | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].call.type === 'bid') return entries[i];
  }
  return null;
}

/** Ostatnia kontra/rekontra. */
export function lastDouble(entries: AuctionEntry[]): AuctionEntry | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const t = entries[i].call.type;
    if (t === 'double' || t === 'redouble') return entries[i];
    if (t === 'bid') return null;
  }
  return null;
}

/** Czy w licytacji padła już kontra na bieżący kontrakt (i nie została przebita). */
export function isDoubled(entries: AuctionEntry[]): boolean {
  const d = lastDouble(entries);
  return !!d && d.call.type === 'double';
}

export function isRedoubled(entries: AuctionEntry[]): boolean {
  const d = lastDouble(entries);
  return !!d && d.call.type === 'redouble';
}

/** Czy dany gracz może zalicytować kontrę. */
export function canDouble(entries: AuctionEntry[], seat: Seat): boolean {
  const lb = lastBid(entries);
  if (!lb) return false;
  const bidder = lb.seat;
  const bidderIsOpponent = bidder === leftOf(seat) || bidder === leftOf(leftOf(leftOf(seat)));
  if (!bidderIsOpponent) return false;
  // Nie można kontrować, jeśli już jest kontra lub rekontra na ten kontrakt
  return !isDoubled(entries) && !isRedoubled(entries);
}

/** Czy gracz może zalicytować rekontrę. */
export function canRedouble(entries: AuctionEntry[], seat: Seat): boolean {
  const lb = lastBid(entries);
  if (!lb) return false;
  const bidderIsPartner = lb.seat === partnerOf(seat);
  if (!bidderIsPartner) return false;
  return isDoubled(entries);
}

/** Czy odzywka jest legalna w danej licytacji. */
export function isLegalCall(entries: AuctionEntry[], seat: Seat, call: CallOrBid): boolean {
  if (call.type === 'pass') return true;
  if (call.type === 'double') return canDouble(entries, seat);
  if (call.type === 'redouble') return canRedouble(entries, seat);
  const lb = lastBid(entries);
  if (!lb) return true;
  if (lb.call.type !== 'bid') return true;
  return bidRank(call) > bidRank(lb.call);
}

/** Wszystkie legalne odzywki dla gracza (do UI). */
export function legalCalls(entries: AuctionEntry[], seat: Seat): CallOrBid[] {
  const calls: CallOrBid[] = [{ type: 'pass' }];
  if (canDouble(entries, seat)) calls.push({ type: 'double' });
  if (canRedouble(entries, seat)) calls.push({ type: 'redouble' });
  const lb = lastBid(entries);
  const minRank = lb && lb.call.type === 'bid' ? bidRank(lb.call) + 1 : 0;
  for (let lvl = 1; lvl <= 7; lvl++) {
    for (const st of STRAIN_ORDER) {
      const b = makeBid(lvl as Bid['level'], st);
      if (bidRank(b) >= minRank) calls.push(b);
    }
  }
  return calls;
}

/**
 * Sprawdza, czy licytacja się zakończyła.
 * Kończy się po 4 pasach (na początku) lub po 3 pasach po ostatniej odzywce.
 */
export function isAuctionComplete(entries: AuctionEntry[]): boolean {
  if (entries.length < 4) return false;
  const last3 = entries.slice(-3);
  if (!last3.every((e) => e.call.type === 'pass')) return false;
  // Jeśli w całej licytacji nie było odzywki - 4 pasy = spasowane
  return true;
}

/** Kto teraz licytuje (następny po ostatnim wpisie). */
export function nextToCall(entries: AuctionEntry[], dealer: Seat): Seat {
  if (entries.length === 0) return dealer;
  const last = entries[entries.length - 1].seat;
  return leftOf(last);
}

/**
 * Wylicza wynik zakończonej licytacji.
 */
export function resolveAuction(entries: AuctionEntry[], dealer: Seat): AuctionResult {
  const lb = lastBid(entries);
  if (!lb || lb.call.type !== 'bid') {
    return {
      declarer: dealer,
      strain: 'NT',
      level: 0,
      doubled: 0,
      leader: dealer,
      dummy: dealer,
      entries,
      passed: true,
    };
  }
  const bid = lb.call;
  // Rozgrywający: pierwszy z pary, który zaproponował to miano
  const partnership = lb.seat === 'N' || lb.seat === 'S' ? 'NS' : 'EW';
  let declarer = lb.seat;
  for (const e of entries) {
    if (e.call.type !== 'bid') continue;
    const p = e.seat === 'N' || e.seat === 'S' ? 'NS' : 'EW';
    if (p !== partnership) continue;
    if (e.call.strain === bid.strain) {
      declarer = e.seat;
      break;
    }
  }
  const doubled: 0 | 1 | 2 = isRedoubled(entries) ? 2 : isDoubled(entries) ? 1 : 0;
  return {
    declarer,
    strain: bid.strain,
    level: bid.level,
    doubled,
    leader: leftOf(declarer),
    dummy: partnerOf(declarer),
    entries,
    passed: false,
  };
}

/** Opis kontraktu po polsku, np. "3 BA" / "4♠ z kontrą". */
export function contractText(a: AuctionResult): string {
  if (a.passed) return 'Bez kontraktu (4 pasy)';
  const suffix = a.doubled === 1 ? ' z kontrą' : a.doubled === 2 ? ' z rekontrą' : '';
  const strainName =
    a.strain === 'NT' ? 'BA' : SUIT_SYMBOLS[a.strain];
  return `${a.level}${strainName}${suffix}`;
}

/** Kolejność graczy zaczynając od lidera lewy. */
export function playOrder(leader: Seat): Seat[] {
  const order: Seat[] = [leader];
  for (let i = 1; i < 4; i++) order.push(leftOf(order[i - 1]));
  return order;
}

export { SEATS };
