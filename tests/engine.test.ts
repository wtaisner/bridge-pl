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
import { applyCall, applyPlay, botCall, botPlay, buildBotView, continuePlay, newGame, type GameState } from '../src/engine/game';
import { AuctionEntry, AuctionResult, CallOrBid, Card, Seat, Strain } from '../src/engine/types';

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

  it('rekontra tylko po kontrze partnera', () => {
    const afterDouble = [e('N', B(1, 'S')), e('E', X)];
    expect(canRedouble(afterDouble, 'S')).toBe(true);
    expect(canDouble(afterDouble, 'W')).toBe(false);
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
