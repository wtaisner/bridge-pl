import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame, type GameState } from '../src/engine/game';

/**
 * Test protokołu Web Workera: symulujemy `self` z worker.ts i sprawdzamy,
 * że odpowiada na botCall / botPlay / hint poprawnymi komunikatami.
 */
describe('Web Worker: protokół', () => {
  const prevSelf = (globalThis as any).self;

  afterEach(() => {
    if (prevSelf === undefined) delete (globalThis as any).self;
    else (globalThis as any).self = prevSelf;
  });
  it('odpowiada na botCall, botPlay i hint', async () => {
    const posted: any[] = [];
    const fakeSelf: any = {
      postMessage: (m: any) => posted.push(m),
      onmessage: null,
    };
    (globalThis as any).self = fakeSelf;

    vi.resetModules();
    await import('../src/worker/bridge.worker');

    expect(typeof fakeSelf.onmessage).toBe('function');

    // --- botCall ---
    const g: GameState = newGame('N', 1, false, false);
    fakeSelf.onmessage({ data: { id: 1, type: 'botCall', state: g, seat: 'N' } });
    expect(posted).toHaveLength(1);
    expect(posted[0].id).toBe(1);
    expect(posted[0].type).toBe('botCall');
    expect(posted[0].call).toBeDefined();
    expect(typeof posted[0].explain).toBe('string');
    expect(posted[0].explain.length).toBeGreaterThan(3);

    // --- botPlay (po ustawieniu fazy rozgrywki) ---
    const playState: GameState = {
      ...g,
      phase: 'play',
      auction: {
        declarer: 'S', strain: 'NT', level: 3, doubled: 0,
        leader: 'W', dummy: 'N', entries: [], passed: false,
      },
      leader: 'W',
      turn: 'W',
      dummyRevealed: true,
    };
    fakeSelf.onmessage({ data: { id: 2, type: 'botPlay', state: playState, seat: 'W', timeLimitMs: 100 } });
    expect(posted).toHaveLength(2);
    expect(posted[1].type).toBe('botPlay');
    expect(playState.hands.W).toContain(posted[1].card);
    expect(typeof posted[1].reason).toBe('string');

    // --- hint ---
    fakeSelf.onmessage({ data: { id: 3, type: 'hint', state: playState, seat: 'W' } });
    expect(posted).toHaveLength(3);
    expect(posted[2].type).toBe('hint');
    expect(typeof posted[2].text).toBe('string');
    expect(posted[2].text.length).toBeGreaterThan(5);

    // --- błędne żądanie => komunikat error, nie wyjątek ---
    fakeSelf.onmessage({ data: { id: 4, type: 'nieznane' } });
    expect(posted[3].type).toBe('error');
    expect(posted[3].id).toBe(4);
  });

  it('worker jest bezstanowy – 500 wywołań nie zmienia wyniku', { timeout: 60000 }, async () => {
    const posted: any[] = [];
    const fakeSelf: any = { postMessage: (m: any) => posted.push(m), onmessage: null };
    (globalThis as any).self = fakeSelf;
    vi.resetModules();
    await import('../src/worker/bridge.worker');

    const g: GameState = newGame('N', 1, false, false);
    const first: string[] = [];
    for (let i = 0; i < 500; i++) {
      fakeSelf.onmessage({ data: { id: i, type: 'botCall', state: g, seat: 'N' } });
      if (i < 5) first.push(posted[posted.length - 1].call.type + JSON.stringify(posted[posted.length - 1].call));
    }
    expect(posted).toHaveLength(500);
    // ten sam stan wejściowy => ta sama odzywka (brak stanu w workerze)
    for (let i = 5; i < 500; i++) {
      const c = posted[i].call;
      const key = c.type + JSON.stringify(c);
      expect(first).toContain(key);
    }
  });
});
