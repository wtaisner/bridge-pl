import { describe, expect, it } from 'vitest';
import { applyCall, applyPlay, botCall, botPlay, continuePlay, newGame, type GameState } from '../src/engine/game';
import { legalCards } from '../src/engine/rules';
import { Seat } from '../src/engine/types';

/**
 * Długotrwała stabilność silnika: rozgrywamy wiele rozdań pod rząd
 * (licytacja + 13 lew + punktacja) i sprawdzamy, że stan się nie psuje.
 */
describe('stabilność: wiele rozdań pod rząd', () => {
  const DEALS = 200;
  const seats: Seat[] = ['N', 'E', 'S', 'W'];

  function playOne(start: GameState) {
    let g = start;
    let guard = 0;

    // licytacja
    while (g.phase === 'bidding' && guard++ < 60) {
      const res = botCall(g, g.turn);
      g = applyCall(g, g.turn, res.call);
    }
    expect(guard).toBeLessThan(60);

    // rozgrywka
    guard = 0;
    while (g.phase === 'play' && guard++ < 300) {
      if (g.awaitingNext) {
        g = continuePlay(g);
        continue;
      }
      const seat = g.turn;
      const res = botPlay(g, seat, 8);
      const legal = legalCards(g.hands[seat], g.trick.map((t) => t.card), g.auction!.strain);
      expect(legal.includes(res.card)).toBe(true);
      g = applyPlay(g, seat, res.card);
    }
    expect(guard).toBeLessThan(300);
    return g;
  }

  it('200 rozdań bez utraty spójności stanu', { timeout: 300000 }, () => {
    let g = newGame('N', 1, false, false);
    const timings: number[] = [];
    let playedDeals = 0;
    let passedDeals = 0;
    let totalTricks = 0;

    for (let i = 0; i < DEALS; i++) {
      const t0 = Date.now();
      g = playOne(g);
      timings.push(Date.now() - t0);

      // --- spójność po każdym rozdaniu ---
      expect(g.phase).toBe('scored');
      expect(g.score).not.toBeNull();

      if (g.auction!.passed) {
        passedDeals++;
        expect(g.tricksNS + g.tricksEW).toBe(0);
        expect(g.score!.ns).toBe(0);
        // przy 4 pasach karty zostają w rękach (rozdanie bez rozgrywki)
        const all = [...g.hands.N, ...g.hands.E, ...g.hands.S, ...g.hands.W];
        expect(all).toHaveLength(52);
      } else {
        playedDeals++;
        // po rozegraniu wszystkie karty zeszły z rąk
        const all = [...g.hands.N, ...g.hands.E, ...g.hands.S, ...g.hands.W];
        expect(all).toHaveLength(0);
        expect(g.tricksNS + g.tricksEW).toBe(13);
        totalTricks += 13;
        // suma punktów obu par = 0
        expect(g.score!.ns + g.score!.ew).toBe(0);
        // wynik sesji = suma rozdań
        expect(g.totalNS + g.totalEW).toBe(0);
      }

      // nowe rozdanie (rotacja rozdającego)
      const prevDealer = g.dealer;
      g = newGame(
        ({ N: 'E', E: 'S', S: 'W', W: 'N' } as Record<Seat, Seat>)[prevDealer],
        i + 2,
        g.vulNS,
        g.vulEW,
      );
      g.totalNS = 0;
      g.totalEW = 0;
    }

    const avg = timings.reduce((a, b) => a + b, 0) / timings.length;
    const max = Math.max(...timings);
    // średnio jedno rozdanie (52 zagrania botów) powinno być szybkie
    expect(avg).toBeLessThan(1500);
    expect(playedDeals + passedDeals).toBe(DEALS);
    // informacyjnie
    console.log(
      `200 rozdań: rozegranych=${playedDeals}, spasowanych=${passedDeals}, ` +
        `średnio=${avg.toFixed(0)} ms/rozdanie, max=${max} ms, lew=${totalTricks}`,
    );
  });

  it('pamięć nie rośnie w sposób ciągły (brak wycieku stanu)', { timeout: 180000 }, () => {
    const before = process.memoryUsage().heapUsed;
    let g = newGame('N', 1, false, false);
    for (let i = 0; i < 60; i++) {
      let guard = 0;
      while (g.phase === 'bidding' && guard++ < 60) g = applyCall(g, g.turn, botCall(g, g.turn).call);
      guard = 0;
      while (g.phase === 'play' && guard++ < 300) {
        if (g.awaitingNext) { g = continuePlay(g); continue; }
        g = applyPlay(g, g.turn, botPlay(g, g.turn, 5).card);
      }
      g = newGame('N', i + 2, g.vulNS, g.vulEW);
    }
    const after = process.memoryUsage().heapUsed;
    const growthMb = (after - before) / 1024 / 1024;
    console.log(`wzrost sterty po 60 rozdaniach: ${growthMb.toFixed(1)} MB`);
    expect(growthMb).toBeLessThan(120);
  });
});
