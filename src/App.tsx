import { useEffect, useMemo, useState } from 'react';
import { CallOrBid, Card, Seat, leftOf, partnershipOf } from './engine/types';
import { contractText } from './engine/auction';
import {
  GameState,
  applyCall,
  applyPlay,
  botCall,
  botPlay,
  getHint,
  newGame,
  seatName,
} from './engine/game';
import { explainCall } from './engine/bidding';
import { getBridgeWorker } from './worker/client';
import TopBar from './components/TopBar';
import Table from './components/Table';
import type { GhostTrick } from './components/Table';
import BiddingBox from './components/BiddingBox';
import AuctionPanel from './components/AuctionPanel';
import ResultPanel from './components/ResultPanel';
import LastTrickPanel from './components/LastTrickPanel';

/** Ręce, które prowadzi senior: zawsze Południe (S), a przy kontrakcie NS także dziadek. */
function humanSeats(state: GameState): Seat[] {
  if (state.phase === 'bidding') return ['S'];
  if (state.phase === 'play' && state.auction && !state.auction.passed) {
    return partnershipOf(state.auction.declarer) === 'NS' ? ['S', 'N'] : ['S'];
  }
  return [];
}

export default function App() {
  const worker = useMemo(() => getBridgeWorker(), []);
  const [state, setState] = useState<GameState>(() => newGame('N', 1, false, false));
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [hint, setHint] = useState('');
  const [hintCall, setHintCall] = useState<CallOrBid | null>(null);
  const [suggested, setSuggested] = useState<Card | null>(null);
  const [thinking, setThinking] = useState<Seat | null>(null);
  const [hoverExplain, setHoverExplain] = useState('');
  const [ghost, setGhost] = useState<GhostTrick | null>(null);
  const [showLast, setShowLast] = useState(false);

  const activeSeats = humanSeats(state);
  const activeKey = activeSeats.join('');

  /* ---------------- pętla botów ---------------- */
  const turnKey = `${state.dealNo}:${state.phase}:${state.entries.length}:${state.tricks.length}:${state.trick.length}:${state.turn}:${activeKey}`;

  useEffect(() => {
    if (state.phase === 'scored') return;
    if (activeSeats.includes(state.turn)) return;

    let cancelled = false;
    const snapshot = state;
    const seat = state.turn;
    setThinking(seat);

    const delay = snapshot.phase === 'bidding' ? 450 : 700;
    const timer = window.setTimeout(() => {
      (async () => {
        try {
          if (snapshot.phase === 'bidding') {
            let res: { call: CallOrBid; explain: string };
            try {
              res = await worker.botCall(snapshot, seat);
            } catch {
              res = botCall(snapshot, seat);
            }
            if (cancelled) return;
            const next = applyCall(snapshot, seat, res.call);
            setUndoStack((st) => [...st, snapshot].slice(-24));
            setState(next);
          } else {
            let res: { card: Card; reason: string };
            try {
              res = await worker.botPlay(snapshot, seat, 400);
            } catch {
              res = botPlay(snapshot, seat, 150);
            }
            if (cancelled) return;
            const next = applyPlay(snapshot, seat, res.card);
            setUndoStack((st) => [...st, snapshot].slice(-24));
            setState(next);
          }
        } catch {
          if (!cancelled) setHint('Ups – bot nie mógł wykonać ruchu. Spróbuj jeszcze raz.');
        } finally {
          if (!cancelled) setThinking(null);
        }
      })();
    }, delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setThinking(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  /* ---------------- animacja zbierania lewy ---------------- */
  const tricksCount = state.tricks.length;
  const trickLen = state.trick.length;

  useEffect(() => {
    if (state.phase === 'play' && trickLen === 0 && tricksCount > 0) {
      const last = state.tricks[tricksCount - 1];
      setGhost({ cards: last.cards, winner: last.winner });
      const t = window.setTimeout(() => setGhost(null), 560);
      return () => window.clearTimeout(t);
    }
    setGhost(null);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tricksCount, trickLen, state.phase]);

  /* ---------------- ruch seniora ---------------- */
  const onCall = (call: CallOrBid) => {
    if (state.phase !== 'bidding' || state.turn !== 'S') return;
    try {
      const next = applyCall(state, 'S', call);
      setUndoStack((st) => [...st, state].slice(-24));
      setState(next);
      setHint('');
      setHintCall(null);
      setHoverExplain('');
    } catch {
      setHint('Ta odzywka nie jest teraz możliwa.');
    }
  };

  const onPlay = (seat: Seat, card: Card) => {
    if (state.phase !== 'play' || state.turn !== seat) return;
    if (!activeSeats.includes(seat)) return;
    try {
      const next = applyPlay(state, seat, card);
      setUndoStack((st) => [...st, state].slice(-24));
      setState(next);
      setHint('');
      setSuggested(null);
    } catch {
      setHint('Tej karty nie można teraz zagrać.');
    }
  };

  /* ---------------- cofanie ---------------- */
  const onUndo = () => {
    if (undoStack.length === 0) return;
    const stack = undoStack.slice();
    let target: GameState | null = null;
    let guard = 0;
    while (stack.length > 0 && guard++ < 12) {
      const s = stack.pop()!;
      target = s;
      if (s.phase !== 'scored' && humanSeats(s).includes(s.turn)) break;
    }
    if (!target) return;
    setUndoStack(stack);
    setState(target);
    setHint('');
    setHintCall(null);
    setSuggested(null);
    setGhost(null);
  };

  /* ---------------- nowe rozdanie ---------------- */
  const onNewDeal = () => {
    const dealer = leftOf(state.dealer);
    const g = newGame(dealer, state.dealNo + 1, state.vulNS, state.vulEW);
    g.totalNS = state.totalNS;
    g.totalEW = state.totalEW;
    setState(g);
    setUndoStack([]);
    setHint('');
    setHintCall(null);
    setSuggested(null);
    setGhost(null);
    setShowLast(false);
  };

  /* ---------------- podpowiedź ---------------- */
  const onHint = async () => {
    if (state.phase === 'scored') return;
    const seat = state.turn;
    if (!activeSeats.includes(seat)) {
      setHint(`Poczekaj – teraz ruch ma ${seatName(seat)}.`);
      return;
    }
    setHint('Liczę podpowiedź…');
    try {
      let res: { text: string; call?: CallOrBid; card?: Card };
      try {
        res = await worker.hint(state, seat);
      } catch {
        res = getHint(state, seat);
      }
      setHint(res.text);
      setHintCall(res.call ?? null);
      setSuggested(res.card ?? null);
    } catch {
      setHint('Nie udało się obliczyć podpowiedzi.');
    }
  };

  const onExplain = (call: CallOrBid | null) => {
    if (!call) {
      setHoverExplain('');
      return;
    }
    try {
      setHoverExplain(explainCall({ entries: state.entries, seat: 'S', hand: state.hands.S }, call));
    } catch {
      setHoverExplain('');
    }
  };

  /* ---------------- teksty w nagłówku ---------------- */
  const auction = state.auction;
  const nsDecl = auction ? partnershipOf(auction.declarer) === 'NS' : false;
  const target = auction && !auction.passed ? auction.level + 6 : 0;

  const myLine = nsDecl && target ? `My: ${state.tricksNS} / Cel: ${target}` : `My: ${state.tricksNS}`;
  const theirLine = !nsDecl && target ? `Oni: ${state.tricksEW} / Cel: ${target}` : `Oni: ${state.tricksEW}`;

  const contractLine = auction
    ? auction.passed
      ? 'Bez kontraktu (4 pasy)'
      : `${contractText(auction)} – rozgrywa ${seatName(auction.declarer)}`
    : 'Licytacja trwa';

  const subLine =
    auction && !auction.passed
      ? `Wistuje: ${seatName(auction.leader)} · Dziadek: ${seatName(auction.dummy)}`
      : `Rozdaje: ${seatName(state.dealer)}`;

  const metaLine =
    `Rozdanie ${state.dealNo} · Partia: ${state.vulNS ? 'My' : '–'}/${state.vulEW ? 'Oni' : '–'}` +
    ` · Wynik sesji – My: ${state.totalNS}, Oni: ${state.totalEW}`;

  const message = thinking ? `${seatName(thinking)} myśli…` : state.message;
  const lastTrick = state.tricks.length > 0 ? state.tricks[state.tricks.length - 1] : null;

  return (
    <div className="app">
      <TopBar
        contractLine={contractLine}
        subLine={subLine}
        metaLine={metaLine}
        message={message}
        hint={hint}
        myLine={myLine}
        theirLine={theirLine}
        canUndo={undoStack.length > 0}
        hintDisabled={state.phase === 'scored' || !activeSeats.includes(state.turn)}
        hasLastTrick={!!lastTrick}
        onHint={onHint}
        onUndo={onUndo}
        onNewDeal={onNewDeal}
        onLastTrick={() => setShowLast((v) => !v)}
      />

      <div className="main">
        <div className="table-wrap">
          <Table state={state} activeSeats={activeSeats} suggested={suggested} ghost={ghost} onPlay={onPlay}>
            {state.phase === 'bidding' && state.turn !== 'S' && (
              <div className="waiting">Licytuje {seatName(state.turn)}…</div>
            )}
          </Table>

          {showLast && <LastTrickPanel trick={lastTrick} onClose={() => setShowLast(false)} />}
          <ResultPanel state={state} onNewDeal={onNewDeal} />
        </div>

        <div className="side">
          <AuctionPanel entries={state.entries} />
          {state.phase === 'bidding' && state.turn === 'S' && (
            <BiddingBox
              entries={state.entries}
              onCall={onCall}
              onExplain={onExplain}
              hintCall={hintCall}
              explain={hoverExplain}
            />
          )}
        </div>
      </div>
    </div>
  );
}
