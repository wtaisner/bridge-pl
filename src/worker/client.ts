import type { Card, CallOrBid, Seat } from '../engine/types';
import type { GameState } from '../engine/game';
import type { WorkerRequest, WorkerResponse } from './bridge.worker';

/** Klient Web Workera: obiecuje wyniki, nigdy nie blokuje interfejsu. */
export class BridgeWorkerClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, { resolve: (v: WorkerResponse) => void; reject: (e: Error) => void }>();
  private fallback = false;

  constructor() {
    try {
      this.worker = new Worker(new URL('./bridge.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const msg = ev.data;
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.type === 'error') p.reject(new Error(msg.message));
        else p.resolve(msg);
      };
      this.worker.onerror = () => {
        this.fallback = true;
        for (const [, p] of this.pending) p.reject(new Error('Błąd workera'));
        this.pending.clear();
      };
    } catch {
      this.fallback = true;
    }
  }

  private send(req: WorkerRequest): Promise<any> {
    if (this.fallback || !this.worker) return Promise.reject(new Error('Worker niedostępny'));
    return new Promise((resolve, reject) => {
      this.pending.set(req.id, { resolve: resolve as (v: WorkerResponse) => void, reject });
      this.worker!.postMessage(req);
    });
  }

  botCall(state: GameState, seat: Seat): Promise<{ call: CallOrBid; explain: string }> {
    return this.send({ id: this.seq++, type: 'botCall', state, seat });
  }

  botPlay(state: GameState, seat: Seat, timeLimitMs = 400): Promise<{ card: Card; reason: string }> {
    return this.send({ id: this.seq++, type: 'botPlay', state, seat, timeLimitMs });
  }

  hint(state: GameState, seat: Seat): Promise<{ text: string; call?: CallOrBid; card?: Card }> {
    return this.send({ id: this.seq++, type: 'hint', state, seat });
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
  }
}

let singleton: BridgeWorkerClient | null = null;

export function getBridgeWorker(): BridgeWorkerClient {
  if (!singleton) singleton = new BridgeWorkerClient();
  return singleton;
}
