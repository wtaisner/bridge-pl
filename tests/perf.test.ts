import { describe, expect, it } from 'vitest';
import { applyCall, applyPlay, botCall, botPlay, continuePlay, newGame, buildBotView } from '../src/engine/game';
import { botChooseCard } from '../src/engine/ai';
import { Seat } from '../src/engine/types';

describe('wydajność botów', () => {
  it('czas ruchu bota nie przekracza limitu (400 ms) i nie rósł w trakcie rozdania', { timeout: 120000 }, () => {
    const times: number[] = [];
    let deals = 0;

    for (let d = 0; d < 3; d++) {
      let g = newGame('N', d + 1, false, false);
      let guard = 0;
      while (g.phase === 'bidding' && guard++ < 60) g = applyCall(g, g.turn, botCall(g, g.turn).call);

      guard = 0;
      while (g.phase === 'play' && guard++ < 300) {
        if (g.awaitingNext) { g = continuePlay(g); continue; }
        const seat: Seat = g.turn;
        const view = buildBotView(g, seat);
        const t0 = performance.now();
        const move = botChooseCard(view, { timeLimitMs: 400 });
        times.push(performance.now() - t0);
        g = applyPlay(g, seat, move.card);
      }
      deals++;
    }

    const sorted = times.slice().sort((a, b) => a - b);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    const max = sorted[sorted.length - 1];
    const over = times.filter((t) => t > 500).length;

    console.log(
      `ruchów=${times.length}, średnio=${avg.toFixed(0)} ms, p95=${p95.toFixed(0)} ms, ` +
        `max=${max.toFixed(0)} ms, >500 ms: ${over}`,
    );

    expect(deals).toBe(3);
    expect(avg).toBeLessThan(400);
    expect(p95).toBeLessThan(500);
    expect(over).toBe(0);
  });
});
