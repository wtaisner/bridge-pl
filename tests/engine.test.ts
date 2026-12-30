import { describe, expect, it } from 'vitest';
import { legalCards, trickWinner, hcp } from '../src/engine/rules';
import { scoreDeal } from '../src/engine/scoring';
import {
  canDouble,
  canRedouble,
  isAuctionComplete,
  isLegalCall,
  resolveAuction,
} from '../src/engine/auction';
import { bidCandidates, openingCandidates, responseToOpening } from '../src/engine/bidding';
import { botChooseCard, sampleDeal } from '../src/engine/ai';
import { humanSeats, openSeats, isFaceDown, isClickableHand } from '../src/engine/visibility';
import { applyCall, applyPlay, botCall, botPlay, buildBotView, continuePlay, newGame, type GameState } from '../src/engine/game';
import { AuctionEntry, AuctionResult, CallOrBid, Card, Seat, Strain, leftOf } from '../src/engine/types';

/* ------------------------- pomocniki ------------------------- */

const P: CallOrBid = { type: 'pass' };
const X: CallOrBid = { type: 'double' };
const B = (level: 1 | 2 | 3 | 4 | 5 | 6 | 7, strain: Strain): CallOrBid => ({ type: 'bid', level, strain });

function e(seat: Seat, call: CallOrBid): AuctionEntry {
  return { seat, call, text: '', explain: '' };
}

/** "AKQ72.KJ63.Q82.5" -> karty (piki, kiery, karo, trefle) */
function hand(spec: string): Card[] {
  const [s, h, d, c] = spec.split('.');
  const out: Card[] = [];
  for (const ch of s) out.push(ch + 'S');
  for (const ch of h) out.push(ch + 'H');
  for (const ch of d) out.push(ch + 'D');
  for (const ch of c) out.push(ch + 'C');
  return out;
}

function auctionOf(declarer: Seat, level: number, strain: Strain, doubled: 0 | 1 | 2 = 0): AuctionResult {
  return {
    declarer,
    strain,
    level,
    doubled,
    leader: 'W',
    dummy: 'N',
    entries: [],
    passed: false,
  };
}

/* ------------------------- legalnosc zagran ------------------------- */

describe('legalCards - obowiazek dolozenia do koloru', () => {
  it('musi dolozyc do koloru wyjscia', () => {
    const h = ['AS', 'KS', '2H', '3D'];
    expect(legalCards(h, ['QS'], 'NT')).toEqual(['AS', 'KS']);
  });

  it('bez koloru moze zagrac dowolna karte', () => {
    const h = ['AH', 'KH', '2D'];
    expect(legalCards(h, ['QS'], 'NT').slice().sort()).toEqual(['AH', '2D', 'KH'].sort());
  });

  it('na wyjsciu moze zagrac wszystko', () => {
    const h = ['AS', '2H', '3D'];
    expect(legalCards(h, [], 'NT')).toHaveLength(3);
  });
});

/* ------------------------- zwyciezca lewy ------------------------- */

describe('trickWinner', () => {
  it('najwyzsza karta w kolorze wyjscia (bez atu)', () => {
    expect(trickWinner(['QS', 'KS', '2S', '3S'], 'NT', 'W')).toBe('N');
  });

  it('atut bije karty w kolorze wyjscia', () => {
    expect(trickWinner(['AS', '2H', '3H', '4H'], 'H', 'N')).toBe('W');
  });

  it('karta poza kolorem i poza atutem nie wygrywa', () => {
    expect(trickWinner(['AS', 'KH', '2D', '3C'], 'NT', 'N')).toBe('N');
  });
});

/* ------------------------- punktacja ------------------------- */

describe('punktacja brydza kontraktowego', () => {
  const noVul = { vulnerableNS: false, vulnerableEW: false };
  const vul = { vulnerableNS: true, vulnerableEW: true };

  it('3 BA bez partii = 400', () => {
    const r = scoreDeal(auctionOf('S', 3, 'NT'), 9, noVul);
    expect(r.ns).toBe(400);
    expect(r.ew).toBe(-400);
    expect(r.made).toBe(true);
    expect(r.gameMade).toBe(true);
  });

  it('4S bez partii = 420', () => {
    expect(scoreDeal(auctionOf('S', 4, 'S'), 10, noVul).ns).toBe(420);
  });

  it('2S z nadwyzka = 140', () => {
    expect(scoreDeal(auctionOf('S', 2, 'S'), 9, noVul).ns).toBe(140);
  });

  it('3 BA z partia = 600', () => {
    expect(scoreDeal(auctionOf('S', 3, 'NT'), 9, vul).ns).toBe(600);
  });

  it('4S z kontra bez partii = 590', () => {
    expect(scoreDeal(auctionOf('S', 4, 'S', 1), 10, noVul).ns).toBe(590);
  });

  it('szlem maly 6S bez partii = 980', () => {
    expect(scoreDeal(auctionOf('S', 6, 'S'), 12, noVul).ns).toBe(980);
  });

  it('wpadka 2 lew bez kontry = -100', () => {
    const r = scoreDeal(auctionOf('S', 4, 'S'), 8, noVul);
    expect(r.ns).toBe(-100);
    expect(r.ew).toBe(100);
    expect(r.made).toBe(false);
  });

  it('wpadka 2 lew z kontra bez partii = -300', () => {
    expect(scoreDeal(auctionOf('S', 4, 'S', 1), 8, noVul).ns).toBe(-300);
  });

  it('wpadka 3 lew z kontra z partia = -800', () => {
    expect(scoreDeal(auctionOf('S', 4, 'S', 1), 7, vul).ns).toBe(-800);
  });

  it('kontrakt EW punktuje na korzysc EW', () => {
    const r = scoreDeal(auctionOf('E', 3, 'NT'), 9, noVul);
    expect(r.ew).toBe(400);
    expect(r.ns).toBe(-400);
  });
});

/* ------------------------- licytacja ------------------------- */

describe('legalnosc odzywek i koniec licytacji', () => {
  const after1S = [e('N', B(1, 'S'))];

  it('nie mozna licytowac nizej', () => {
    expect(isLegalCall(after1S, 'E', B(1, 'H'))).toBe(false);
    expect(isLegalCall(after1S, 'E', B(1, 'NT'))).toBe(true);
    expect(isLegalCall(after1S, 'E', B(2, 'C'))).toBe(true);
  });

  it('kontrowac moze tylko przeciwnik, nie partner', () => {
    expect(canDouble(after1S, 'E')).toBe(true);
    expect(canDouble(after1S, 'S')).toBe(false);
  });

  it('rekontra po kontrze przeciwnika (zarowno partner, jak i autor odzywki)', () => {
    const afterPartnerBidDouble = [e('N', B(1, 'S')), e('E', X)];
    expect(canRedouble(afterPartnerBidDouble, 'S')).toBe(true);
    expect(canDouble(afterPartnerBidDouble, 'W')).toBe(false);

    // F1: S otwiera 2S, W pas, N pas, E kontra -> S musi moc dac rekontre
    const afterOwnBidDouble = [e('S', B(2, 'S')), e('W', P), e('N', P), e('E', X)];
    expect(canRedouble(afterOwnBidDouble, 'S')).toBe(true);
    expect(canDouble(afterOwnBidDouble, 'S')).toBe(false);

    // Analogicznie dla N po N 1S - E pas - S pas - W kontra
    const afterNorthBidDouble = [e('N', B(1, 'S')), e('E', P), e('S', P), e('W', X)];
    expect(canRedouble(afterNorthBidDouble, 'N')).toBe(true);
    expect(canRedouble(afterNorthBidDouble, 'E')).toBe(false);
  });

  it('licytacja konczy sie po trzech pasach po odzywce', () => {
    expect(isAuctionComplete([e('N', B(1, 'S')), e('E', P), e('S', P)])).toBe(false);
    expect(isAuctionComplete([e('N', B(1, 'S')), e('E', P), e('S', P), e('W', P)])).toBe(true);
    expect(isAuctionComplete([e('N', P), e('E', P), e('S', P), e('W', P)])).toBe(true);
  });

  it('rozgrywajacym jest pierwszy z pary, ktory licytowal to miano', () => {
    const entries = [e('N', B(1, 'S')), e('E', P), e('S', B(2, 'S')), e('W', P), e('N', P), e('S', P)];
    const res = resolveAuction(entries, 'N');
    expect(res.declarer).toBe('N');
    expect(res.level).toBe(2);
    expect(res.strain).toBe('S');
    expect(res.leader).toBe('E');
    expect(res.dummy).toBe('S');
  });

  it('cztery pasy = brak kontraktu', () => {
    const entries = [e('N', P), e('E', P), e('S', P), e('W', P)];
    expect(resolveAuction(entries, 'N').passed).toBe(true);
  });
});

/* ------------------------- SAYC ------------------------- */

describe('system licytacyjny SAYC', () => {
  it('15-17 PC w ukladzie zrownowazonym otwiera 1 BA', () => {
    const h = hand('KQ7.AJ4.KJ6.Q854');
    expect(hcp(h)).toBe(16);
    const c = openingCandidates(h);
    expect(c[0].call).toEqual({ type: 'bid', level: 1, strain: 'NT' });
    expect(c[0].explain).toContain('15–17 PC');
  });

  it('13+ PC z piecioma pikami otwiera 1S', () => {
    const h = hand('AKQ72.KJ63.Q82.5');
    const c = openingCandidates(h);
    expect(c[0].call).toEqual({ type: 'bid', level: 1, strain: 'S' });
    expect(c[0].explain).toContain('pik');
  });

  it('odpowiedz 2S z trzema pikami i 6-9 PC', () => {
    const h = hand('Q76.K54.J63.854');
    const c = responseToOpening(h, { type: 'bid', level: 1, strain: 'S' }, false);
    expect(c[0].call).toEqual({ type: 'bid', level: 2, strain: 'S' });
  });

  it('Stayman 2C po otwarciu 1 BA z czterema starszymi', () => {
    const h = hand('KQ76.J54.Q63.J85');
    const c = responseToOpening(h, { type: 'bid', level: 1, strain: 'NT' }, true);
    expect(c[0].call).toEqual({ type: 'bid', level: 2, strain: 'C' });
    expect(c[0].explain).toContain('Stayman');
  });

  it('transfer Jacoby ma pierwszenstwo przed Staymanem po 1 BA z 5 kierami', () => {
    const h = hand('KQ76.KJ543.Q6.85');
    const c = responseToOpening(h, { type: 'bid', level: 1, strain: 'NT' }, true);
    expect(c[0].call).toEqual({ type: 'bid', level: 2, strain: 'D' });
    expect(c[0].explain).toContain('Transfer');
  });

  it('Stayman 3C po otwarciu 2 BA z 11+ PC i starsza czworka', () => {
    const h = hand('AQ76.KJ54.Q63.85');
    const c = responseToOpening(h, { type: 'bid', level: 2, strain: 'NT' }, true);
    expect(c[0].call).toEqual({ type: 'bid', level: 3, strain: 'C' });
    expect(c[0].explain).toContain('Stayman');
  });

  it('nie podnosi slabo do 4 trefli po otwarciu 1C', () => {
    const h = hand('432.543.32.76543');
    const c = responseToOpening(h, { type: 'bid', level: 1, strain: 'C' }, false);
    expect(c[0].call).not.toEqual({ type: 'bid', level: 4, strain: 'C' });
  });

  it('odpowiedz na otwarcie partnera przez bidCandidates', () => {
    const h = hand('Q76.K54.J63.K854');
    const cands = bidCandidates({ entries: [e('N', B(1, 'S'))], seat: 'S', hand: h });
    expect(cands[0].call).toEqual({ type: 'bid', level: 2, strain: 'S' });
  });

  it('slaba reka pasuje', () => {
    const h = hand('432.543.5432.432');
    const c = openingCandidates(h);
    expect(c[0].call.type).toBe('pass');
  });
});

/* ------------------------- bot i probkowanie ------------------------- */

describe('bot - rozgrywka i probkowanie rozkladow', () => {
  function playState(): GameState {
    const g = newGame('N', 1, false, false);
    return {
      ...g,
      phase: 'play',
      auction: auctionOf('S', 3, 'NT'),
      leader: 'W',
      turn: 'W',
      dummyRevealed: true,
    };
  }

  it('bot wybiera legalna karte i podaje uzasadnienie po polsku', () => {
    const s = playState();
    const view = buildBotView(s, 'W');
    const move = botChooseCard(view, { timeLimitMs: 200, maxSamples: 4 });
    expect(s.hands.W).toContain(move.card);
    expect(move.reason.length).toBeGreaterThan(10);
  });

  it('sampleDeal daje pelne rozdanie bez duplikatow', () => {
    const s = playState();
    const view = buildBotView(s, 'W');
    const deal = sampleDeal(view, Math.random);
    const all = [...deal.N, ...deal.E, ...deal.S, ...deal.W];
    expect(all).toHaveLength(52);
    expect(new Set(all).size).toBe(52);
    expect(deal.W).toEqual(s.hands.W);
  });

  it('cale rozdanie da sie rozegrac botami', () => {
    let g = newGame('S', 1, false, false);
    let guard = 0;
    while (g.phase === 'bidding' && guard++ < 40) {
      const res = botCall(g, g.turn);
      g = applyCall(g, g.turn, res.call);
    }
    if (g.phase === 'play') {
      guard = 0;
      while (g.phase === 'play' && guard++ < 90) {
        if (g.awaitingNext) {
          g = continuePlay(g);
          continue;
        }
        const res = botPlay(g, g.turn, 30);
        g = applyPlay(g, g.turn, res.card);
      }
      expect(g.tricksNS + g.tricksEW).toBe(13);
    }
    expect(g.phase).toBe('scored');
    expect(g.score).not.toBeNull();
  });
});

/* ------------------------- zatrzymanie po lewie ------------------------- */

describe('zatrzymanie po czwartej karcie lewy', () => {
  function inPlay(): GameState {
    const g = newGame('S', 1, false, false);
    return {
      ...g,
      phase: 'play',
      auction: auctionOf('S', 3, 'NT'),
      leader: 'W',
      turn: 'W',
      dummyRevealed: true,
    };
  }

  it('po czwartej karcie lewa zostaje na stole i czeka na „Dalej”', () => {
    let g = inPlay();
    const seats: Seat[] = ['W', 'N', 'E', 'S'];
    for (let i = 0; i < 4; i++) {
      const seat = g.turn;
      const legal = legalCards(g.hands[seat], g.trick.map((x) => x.card), g.auction!.strain);
      g = applyPlay(g, seat, legal[0]);
    }
    expect(g.awaitingNext).toBe(true);
    expect(g.trickReview).not.toBeNull();
    expect(g.trickReview!.cards).toHaveLength(4);
    expect(g.trick).toHaveLength(0);
    // Lewa policzona, ale rozdanie jeszcze nie skończone
    expect(g.tricksNS + g.tricksEW).toBe(1);
    expect(g.phase).toBe('play');

    const after = continuePlay(g);
    expect(after.awaitingNext).toBe(false);
    expect(after.trickReview).toBeNull();
    expect(after.turn).toBe(g.trickReview!.winner);
  });

  it('continuePlay po ostatniej lewie kończy rozdanie i nalicza punkty', () => {
    let g = inPlay();
    let guard = 0;
    while (guard++ < 200) {
      if (g.awaitingNext) {
        g = continuePlay(g);
        if (g.phase === 'scored') break;
        continue;
      }
      if (g.phase !== 'play') break;
      const seat = g.turn;
      const legal = legalCards(g.hands[seat], g.trick.map((x) => x.card), g.auction!.strain);
      g = applyPlay(g, seat, legal[0]);
    }
    expect(g.phase).toBe('scored');
    expect(g.score).not.toBeNull();
    expect(g.tricksNS + g.tricksEW).toBe(13);
  });
});

/* ------------------------- widoczność rąk ------------------------- */

describe('widoczność rąk: licytacja, wist, dziadek', () => {
  function bidding(): GameState {
    return newGame('N', 1, false, false);
  }

  function playWith(declarer: Seat, leader: Seat, dummy: Seat): GameState {
    const g = newGame('N', 1, false, false);
    return {
      ...g,
      phase: 'play',
      auction: {
        declarer,
        strain: 'S',
        level: 4,
        doubled: 0,
        leader,
        dummy,
        entries: [],
        passed: false,
      },
      leader,
      turn: leader,
      dummyRevealed: false,
    };
  }

  it('w licytacji widać tylko rękę Południa, a N/E/W są zakryte', () => {
    const s = bidding();
    expect(openSeats(s)).toEqual(['S']);
    expect(isFaceDown(s, 'S')).toBe(false);
    expect(isFaceDown(s, 'N')).toBe(true);
    expect(isFaceDown(s, 'E')).toBe(true);
    expect(isFaceDown(s, 'W')).toBe(true);
    // w licytacji senior klika tylko w swoją rękę
    expect(humanSeats(s)).toEqual(['S']);
  });

  it('przed pierwszym wistem dziadek jest zakryty (kontrakt 4♠, rozgrywa S)', () => {
    const s = playWith('S', 'W', 'N');
    expect(s.dummyRevealed).toBe(false);
    expect(isFaceDown(s, 'N')).toBe(true);
    expect(openSeats(s)).toEqual(['S']);
  });

  it('po pierwszym wiście dziadek się odkrywa i jest klikalny', () => {
    let s = playWith('S', 'W', 'N');
    const card = legalCards(s.hands.W, [], 'S')[0];
    s = applyPlay(s, 'W', card);
    expect(s.dummyRevealed).toBe(true);
    expect(isFaceDown(s, 'N')).toBe(false);
    expect(openSeats(s).sort()).toEqual(['N', 'S']);
    // senior prowadzi obie ręce pary NS
    expect(humanSeats(s).sort()).toEqual(['N', 'S']);
    expect(isClickableHand(s, 'N')).toBe(true);
    expect(isClickableHand(s, 'E')).toBe(false);
    expect(isClickableHand(s, 'W')).toBe(false);
  });

  it('kontrakt Północy: senior prowadzi N od początku, dziadek (S) jest jego własną ręką', () => {
    const s = playWith('N', 'E', 'S');
    // N rozgrywa → karty N widoczne od razu, S to własna ręka seniora
    expect(isFaceDown(s, 'N')).toBe(false);
    expect(isFaceDown(s, 'S')).toBe(false);
    expect(isFaceDown(s, 'E')).toBe(true);
    expect(isFaceDown(s, 'W')).toBe(true);
    expect(humanSeats(s).sort()).toEqual(['N', 'S']);
  });

  it('obrona przeciwko E: senior gra tylko S, dziadek przeciwnika jest odkryty i nieklikalny', () => {
    let s = playWith('E', 'S', 'W');
    expect(isFaceDown(s, 'W')).toBe(true); // przed wistem dziadek zakryty
    const card = legalCards(s.hands.S, [], 'S')[0];
    s = applyPlay(s, 'S', card);
    expect(isFaceDown(s, 'W')).toBe(false); // dziadek przeciwnika odkryty po wiście
    expect(isFaceDown(s, 'E')).toBe(true); // ręka rozgrywającego przeciwnika pozostaje zakryta
    expect(humanSeats(s)).toEqual(['S']);
    expect(isClickableHand(s, 'W')).toBe(false);
    expect(isClickableHand(s, 'E')).toBe(false);
  });

  it('po zakończeniu licytacji (4 pasy) nikt nie klika', () => {
    let s = bidding();
    for (const seat of ['N', 'E', 'S', 'W'] as Seat[]) {
      s = applyCall(s, seat, { type: 'pass' });
    }
    expect(s.phase).toBe('scored');
    expect(humanSeats(s)).toEqual([]);
  });
});

/* ------------------------- pełna checklista ------------------------- */

describe('checklista: rozdanie i karty', () => {
  it('każdy gracz dostaje 13 unikalnych kart (razem 52)', () => {
    for (let i = 0; i < 20; i++) {
      const g = newGame('N', i + 1, false, false);
      const all = [...g.hands.N, ...g.hands.E, ...g.hands.S, ...g.hands.W];
      expect(all).toHaveLength(52);
      expect(new Set(all).size).toBe(52);
      for (const s of ['N', 'E', 'S', 'W'] as Seat[]) expect(g.hands[s]).toHaveLength(13);
    }
  });

  it('ręka jest posortowana po kolorach (♠ ♥ ♦ ♣) i malejąco po wysokości', () => {
    const g = newGame('N', 1, false, false);
    const order = ['S', 'H', 'D', 'C'];
    const ranks = '23456789TJQKA';
    for (const s of ['N', 'E', 'S', 'W'] as Seat[]) {
      const h = g.hands[s];
      for (let i = 1; i < h.length; i++) {
        const a = order.indexOf(h[i - 1][1]);
        const b = order.indexOf(h[i][1]);
        expect(a <= b).toBe(true);
        if (a === b) expect(ranks.indexOf(h[i - 1][0]) > ranks.indexOf(h[i][0])).toBe(true);
      }
    }
  });

  it('rotacja rozdającego: N → E → S → W', () => {
    let dealer: Seat = 'N';
    const seen: Seat[] = [dealer];
    for (let i = 0; i < 3; i++) {
      dealer = leftOf(dealer);
      seen.push(dealer);
    }
    expect(seen).toEqual(['N', 'E', 'S', 'W']);
  });
});

describe('checklista: kontra i rekontra', () => {
  const P: CallOrBid = { type: 'pass' };
  const X: CallOrBid = { type: 'double' };
  const XX: CallOrBid = { type: 'redouble' };
  const B = (level: 1 | 2 | 3 | 4 | 5 | 6 | 7, strain: Strain): CallOrBid => ({ type: 'bid', level, strain });
  const e = (seat: Seat, call: CallOrBid): AuctionEntry => ({ seat, call, text: '', explain: '' });

  it('kontra tylko na odzywkę przeciwników', () => {
    const after = [e('N', B(1, 'S'))];
    expect(canDouble(after, 'E')).toBe(true);
    expect(canDouble(after, 'W')).toBe(true);
    expect(canDouble(after, 'S')).toBe(false);
    expect(canDouble(after, 'N')).toBe(false);
  });

  it('nie można kontrować własnej odzywki ani pasa', () => {
    expect(canDouble([], 'E')).toBe(false);
    expect(canDouble([e('N', P)], 'E')).toBe(false);
  });

  it('rekontra tylko po kontrze na kontrakt własnej pary', () => {
    const after = [e('N', B(1, 'S')), e('E', X)];
    expect(canRedouble(after, 'S')).toBe(true); // S jest partnerem licytującego N
    expect(canRedouble(after, 'N')).toBe(true); // N sam zalicytował – też może rekontrować po kontrze przeciwnika
    expect(canRedouble(after, 'W')).toBe(false);
    expect(canRedouble(after, 'E')).toBe(false);
  });

  it('nie można kontrować po kontrze (bez nowej odzywki)', () => {
    const after = [e('N', B(1, 'S')), e('E', X)];
    expect(canDouble(after, 'S')).toBe(false);
    expect(canDouble(after, 'W')).toBe(false);
  });

  it('nowa odzywka resetuje kontrę – można kontrować ponownie', () => {
    const after = [e('N', B(1, 'S')), e('E', X), e('S', B(2, 'S'))];
    expect(canDouble(after, 'W')).toBe(true);
    expect(canRedouble(after, 'N')).toBe(false);
  });

  it('po rekontrze nie można już kontrować', () => {
    const after = [e('N', B(1, 'S')), e('E', X), e('S', XX)];
    expect(canDouble(after, 'W')).toBe(false);
    expect(canRedouble(after, 'S')).toBe(false);
  });
});

describe('checklista: przebieg licytacji', () => {
  const P: CallOrBid = { type: 'pass' };
  const B = (level: 1 | 2 | 3 | 4 | 5 | 6 | 7, strain: Strain): CallOrBid => ({ type: 'bid', level, strain });
  const e = (seat: Seat, call: CallOrBid): AuctionEntry => ({ seat, call, text: '', explain: '' });

  it('cztery pasy = brak kontraktu, 0 punktów', () => {
    let g = newGame('N', 1, false, false);
    for (const seat of ['N', 'E', 'S', 'W'] as Seat[]) g = applyCall(g, seat, P);
    expect(g.phase).toBe('scored');
    expect(g.auction!.passed).toBe(true);
    expect(g.score!.ns).toBe(0);
    expect(g.score!.ew).toBe(0);
  });

  it('trzy pasy po odzywce kończą licytację', () => {
    let g = newGame('N', 1, false, false);
    g = applyCall(g, 'N', B(1, 'S'));
    expect(g.phase).toBe('bidding'); // po jednej odzywce licytacja trwa
    g = applyCall(g, 'E', P);
    g = applyCall(g, 'S', P);
    g = applyCall(g, 'W', P);
    expect(g.phase).toBe('play');
    expect(g.auction!.declarer).toBe('N');
    expect(g.auction!.strain).toBe('S');
    expect(g.auction!.level).toBe(1);
  });

  it('rozgrywającym jest pierwszy z pary, który zgłosił zwycięskie miano', () => {
    // N otwiera 1♠, S podnosi do 3♠ → rozgrywa N (pierwszy zgłosił piki)
    const entries = [
      e('N', B(1, 'S')), e('E', P), e('S', B(3, 'S')), e('W', P), e('N', P), e('S', P),
    ];
    const res = resolveAuction(entries, 'N');
    expect(res.declarer).toBe('N');
    expect(res.dummy).toBe('S');
    expect(res.leader).toBe('E');
  });

  it('gdy zwycięskie miano zgłosił tylko partner, on jest rozgrywającym', () => {
    // S otwiera 1♥, N podnosi do 2♥ → rozgrywa S
    const entries = [
      e('S', B(1, 'H')), e('W', P), e('N', B(2, 'H')), e('E', P), e('S', P), e('W', P),
    ];
    const res = resolveAuction(entries, 'S');
    expect(res.declarer).toBe('S');
    expect(res.dummy).toBe('N');
    expect(res.leader).toBe('W');
  });

  it('kontra i rekontra trafiają do wyniku licytacji', () => {
    const entries = [
      e('N', B(4, 'S')), e('E', { type: 'double' }), e('S', { type: 'redouble' }), e('W', P), e('N', P), e('E', P),
    ];
    const res = resolveAuction(entries, 'N');
    expect(res.doubled).toBe(2);
    expect(res.level).toBe(4);
  });
});

describe('checklista: punktacja – pełny przegląd', () => {
  const nv = { vulnerableNS: false, vulnerableEW: false };
  const v = { vulnerableNS: true, vulnerableEW: true };
  const a = (level: number, strain: Strain, doubled: 0 | 1 | 2 = 0): AuctionResult => ({
    declarer: 'S', strain, level, doubled, leader: 'W', dummy: 'N', entries: [], passed: false,
  });

  it('próg kontraktu = 6 + poziom', () => {
    expect(scoreDeal(a(1, 'S'), 6, nv).made).toBe(false); // 1♠ wymaga 7 lew
    expect(scoreDeal(a(1, 'S'), 7, nv).made).toBe(true);
    expect(scoreDeal(a(1, 'S'), 5, nv).made).toBe(false);
    expect(scoreDeal(a(7, 'NT'), 13, nv).made).toBe(true);
    expect(scoreDeal(a(7, 'NT'), 12, nv).made).toBe(false);
  });

  it('częściówka: +50 premii', () => {
    const r = scoreDeal(a(2, 'S'), 8, nv); // 60 za lewy + 50 = 110
    expect(r.ns).toBe(110);
    expect(r.gameMade).toBe(false);
  });

  it('dograna bez partii: +300, po partii: +500', () => {
    expect(scoreDeal(a(4, 'S'), 10, nv).ns).toBe(420); // 120 + 300
    expect(scoreDeal(a(4, 'S'), 10, v).ns).toBe(620); // 120 + 500
    expect(scoreDeal(a(3, 'NT'), 9, nv).ns).toBe(400); // 100 + 300
    expect(scoreDeal(a(3, 'NT'), 9, v).ns).toBe(600); // 100 + 500
  });

  it('szlemik: +500 bez partii / +750 po partii', () => {
    expect(scoreDeal(a(6, 'S'), 12, nv).ns).toBe(980); // 180 + 300 + 500
    expect(scoreDeal(a(6, 'S'), 12, v).ns).toBe(1430); // 180 + 500 + 750
  });

  it('szlem: +1000 bez partii / +1500 po partii', () => {
    // 7♠ = 210 za lewy + 300 (dograna) + 1000 (szlem wielki) = 1510
    expect(scoreDeal(a(7, 'S'), 13, nv).ns).toBe(1510);
    // po partii: 210 + 500 + 1500 = 2210
    expect(scoreDeal(a(7, 'S'), 13, v).ns).toBe(2210);
  });

  it('nadróbki bez kontry: 20 za trefl/karo, 30 za kier/pik/BA', () => {
    expect(scoreDeal(a(2, 'C'), 9, nv).ns).toBe(110); // 40 + 50 + 20
    expect(scoreDeal(a(2, 'S'), 9, nv).ns).toBe(140); // 60+50+30
    expect(scoreDeal(a(1, 'NT'), 8, nv).ns).toBe(120); // 40+50+30
  });

  it('nadróbki z kontrą: 100 bez partii / 200 po partii za lewę', () => {
    // 3♠ z kontrą, 10 lew bez partii: 180 + 300 (dograna) + 50 (za obrazę) + 100 (nadróbka) = 630
    expect(scoreDeal(a(3, 'S', 1), 10, nv).ns).toBe(630);
    // 3♠ z kontrą, 10 lew po partii: 180 + 500 (dograna) + 50 (za obrazę) + 200 (nadróbka) = 930
    expect(scoreDeal(a(3, 'S', 1), 10, v).ns).toBe(930);
  });

  it('nadróbki z rekontrą: 200 bez partii / 400 po partii za lewę', () => {
    // 3♠ z rekontrą, 10 lew bez partii: 360 + 300 + 100 + 200 = 960
    expect(scoreDeal(a(3, 'S', 2), 10, nv).ns).toBe(960);
    // 3♠ z rekontrą, 10 lew po partii: 360 + 500 + 100 + 400 = 1360
    expect(scoreDeal(a(3, 'S', 2), 10, v).ns).toBe(1360);
  });

  it('wpadki bez kontry: 50 bez partii / 100 po partii za lewę', () => {
    expect(scoreDeal(a(4, 'S'), 9, nv).ns).toBe(-50);
    expect(scoreDeal(a(4, 'S'), 9, v).ns).toBe(-100);
    expect(scoreDeal(a(4, 'S'), 7, nv).ns).toBe(-150);
  });

  it('wpadki z kontrą: 100/300/500 bez partii, 200/300 po partii', () => {
    expect(scoreDeal(a(4, 'S', 1), 9, nv).ns).toBe(-100);
    expect(scoreDeal(a(4, 'S', 1), 8, nv).ns).toBe(-300);
    expect(scoreDeal(a(4, 'S', 1), 7, nv).ns).toBe(-500);
    expect(scoreDeal(a(4, 'S', 1), 6, nv).ns).toBe(-800);
    expect(scoreDeal(a(4, 'S', 1), 9, v).ns).toBe(-200);
    expect(scoreDeal(a(4, 'S', 1), 8, v).ns).toBe(-500);
    expect(scoreDeal(a(4, 'S', 1), 7, v).ns).toBe(-800);
  });

  it('wpadki z rekontrą: podwojone kary', () => {
    expect(scoreDeal(a(4, 'S', 2), 9, nv).ns).toBe(-200);
    expect(scoreDeal(a(4, 'S', 2), 8, nv).ns).toBe(-600);
  });

  it('premia za obrazę: +50 za kontrę, +100 za rekontrę', () => {
    const x = scoreDeal(a(1, 'S', 1), 7, nv); // 60 + 50 (częściówka) + 50 (kontra) = 160
    expect(x.ns).toBe(160);
    const xx = scoreDeal(a(1, 'S', 2), 7, nv); // 120 + 300 (dograna) + 100 = 520
    expect(xx.ns).toBe(520);
  });
});
