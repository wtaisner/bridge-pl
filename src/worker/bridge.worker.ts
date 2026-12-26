import { CallOrBid, Card, Seat } from '../engine/types';
import { GameState, botCall, botPlay, getHint } from '../engine/game';

export type WorkerRequest =
  | { id: number; type: 'botCall'; state: GameState; seat: Seat }
  | { id: number; type: 'botPlay'; state: GameState; seat: Seat; timeLimitMs?: number }
  | { id: number; type: 'hint'; state: GameState; seat: Seat };

export type WorkerResponse =
  | { id: number; type: 'botCall'; call: CallOrBid; explain: string }
  | { id: number; type: 'botPlay'; card: Card; reason: string }
  | { id: number; type: 'hint'; text: string; call?: CallOrBid; card?: Card }
  | { id: number; type: 'error'; message: string };

const ctx = self as unknown as {
  postMessage: (m: WorkerResponse) => void;
  onmessage: ((ev: MessageEvent) => void) | null;
};

function post(m: WorkerResponse) {
  ctx.postMessage(m);
}

ctx.onmessage = (ev: MessageEvent) => {
  const req = ev.data as WorkerRequest;
  try {
    if (req.type === 'botCall') {
      const r = botCall(req.state, req.seat);
      post({ id: req.id, type: 'botCall', call: r.call, explain: r.explain });
    } else if (req.type === 'botPlay') {
      const r = botPlay(req.state, req.seat, req.timeLimitMs ?? 400);
      post({ id: req.id, type: 'botPlay', card: r.card, reason: r.reason });
    } else if (req.type === 'hint') {
      const r = getHint(req.state, req.seat);
      post({ id: req.id, type: 'hint', text: r.text, call: r.call, card: r.card });
    } else {
      post({ id: (req as { id: number }).id, type: 'error', message: 'Nieznane żądanie' });
    }
  } catch (err) {
    post({ id: req.id, type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
