import { useEffect, useMemo, useState } from 'react';
import { CallOrBid, Card, Seat, leftOf, partnershipOf } from './engine/types';
import { contractText } from './engine/auction';
import {
  GameState,
  applyCall,
  applyPlay,
  botCall,
  botPlay,
  continuePlay,
  getHint,
  newGame,
  seatName,
} from './engine/game';
import { explainCall } from './engine/bidding';
import { getBridgeWorker } from './worker/client';
import TopBar from './components/TopBar';
import Table from './components/Table';
import BiddingBox from './components/BiddingBox';
import AuctionPanel from './components/AuctionPanel';
import ResultPanel from './components/ResultPanel';
import LastTrickPanel from './components/LastTrickPanel';
import StartScreen from './components/StartScreen';

/** Ręce, które prowadzi senior: zawsze Południe (S), a przy kontrakcie NS także dziadek. */
function humanSeats(state: GameState): Seat[] {
  if (state.phase === 'bidding') return ['S'];
  if (state.phase === 'play' && state.auction && !state.auction.passed) {
    return partnershipOf(state.auction.declarer) === 'NS' ? ['S', 'N'] : ['S'];
  }
  return [];
}

/**
 * Ręce, których karty senior widzi i w które klika:
 * swoje (S), dziadek (kto nim jest) oraz każda ręka, którą prowadzi
 * – np. gdy Południe jest dziadkiem, senior prowadzi karty Północy.
 */
function openSeats(state: GameState): Seat[] {
  const seats = new Set<Seat>(['S', ...humanSeats(state)]);
  if (state.dummyRevealed && state.auction && !state.auction.passed) {
    seats.add(state.auction.dummy);
  }
  return [...seats];
}

export default function App() {
  const worker = useMemo(() => getBridgeWorker(), []);
  const [state, setState] = useState<GameState>(() => newGame('N', 1, false, false));
  const [started, setStarted] = useState(false);
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [hint, setHint] = useState('');
  const [hintCall, setHintCall] = useState<CallOrBid | null>(null);
  const [suggested, setSuggested] = useState<Card | null>(null);
  const [thinking, setThinking] = useState<Seat | null>(null);
  const [hoverExplain, setHoverExplain] = useState('');
  const [showLast, setShowLast] = useState(false);

  const activeSeats = humanSeats(state);
  const activeKey = activeSeats.join('');
  const open = openSeats(state);

  /* ---------------- pętla botów ---------------- */
  const turnKey = `${state.dealNo}:${state.phase}:${state.entries.length}:${state.tricks.length}:${state.trick.length}:${state.turn}:${activeKey}:${state.awaitingNext}`;

  useEffect(() => {
    if (!started) return;
    if (state.phase === 'scored') return;
    if (state.awaitingNext) return;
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
            setUndoStack((st) => [...st, snapshot].slice(-40));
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
            setUndoStack((st) => [...st, snapshot].slice(-40));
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
  }, [turnKey, started]);

  /* ---------------- ruch seniora ---------------- */
  const onCall = (call: CallOrBid) => {
    if (state.phase !== 'bidding' || state.turn !== 'S') return;
    try {
      const next = applyCall(state, 'S', call);
      setUndoStack((st) => [...st, state].slice(-40));
      setState(next);
      setHint('');
      setHintCall(null);
      setHoverExplain('');
    } catch {
      setHint('Ta odzywka nie jest teraz możliwa.');
    }
  };

  const onPlay = (seat: Seat, card: Card) => {
    if (state.phase !== 'play' || state.awaitingNext) return;
    if (state.turn !== seat) return;
    if (!activeSeats.includes(seat)) return;
    try {
      const next = applyPlay(state, seat, card);
      setUndoStack((st) => [...st, state].slice(-40));
      setState(next);
      setHint('');
      setSuggested(null);
    } catch {
      setHint('Tej karty nie można teraz zagrać.');
    }
  };

  /** Zamknięcie obejrzanej lewy (przycisk „Dalej”). */
  const onNextTrick = () => {
    if (!state.awaitingNext) return;
    const next = continuePlay(state);
    setUndoStack((st) => [...st, state].slice(-40));
    setState(next);
    setHint('');
    setSuggested(null);
  };

  /* ---------------- cofanie ---------------- */
  /**
   * Cofa o jeden ruch w obrębie tej samej fazy (licytacja albo rozgrywka).
   * Nigdy nie przeskakuje z rozgrywki do licytacji.
   */
  const onUndo = () => {
    if (undoStack.length === 0) return;
    const stack = undoStack.slice();
    const phase = state.phase;
    let target: GameState | null = null;
    let guard = 0;
    while (stack.length > 0 && guard++ < 12) {
      const s = stack.pop()!;
      if (s.phase !== phase) break;
      // Stany „obejrzyj lewę” pomijamy – wracamy od razu do zagrania karty.
      if (s.awaitingNext) continue;
      target = s;
      if (humanSeats(s).includes(s.turn)) break;
    }
    if (!target) return;
    setUndoStack(stack);
    setState(target);
    setHint('');
    setHintCall(null);
    setSuggested(null);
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
    setShowLast(false);
  };

  /* ---------------- start gry ---------------- */
  const onStart = () => {
    const g = newGame('N', 1, false, false);
    setState(g);
    setUndoStack([]);
    setHint('');
    setHintCall(null);
    setSuggested(null);
    setShowLast(false);
    setStarted(true);
  };

  /* ---------------- podpowiedź ---------------- */
  const onHint = async () => {
    if (state.phase === 'scored' || state.awaitingNext) return;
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

  // Czytelnie: kto rozgrywa, kto wistuje i kto jest dziadkiem (z dopiskiem, czy to nasz dziadek).
  const subLine = auction && !auction.passed
    ? `Rozgrywa: ${seatName(auction.declarer)}${auction.declarer === 'S' ? ' (Ty)' : ''}` +
      ` · Wistuje: ${seatName(auction.leader)}` +
      ` · Dziadek: ${seatName(auction.dummy)}${nsDecl ? ' (Wasz – klikasz jego karty)' : ' (przeciwników)'}`
    : `Rozdaje: ${seatName(state.dealer)}`;

  const metaLine =
    `Rozdanie ${state.dealNo} · Partia: ${state.vulNS ? 'My' : '–'}/${state.vulEW ? 'Oni' : '–'}` +
    ` · Wynik sesji – My: ${state.totalNS}, Oni: ${state.totalEW}`;

  const message = thinking ? `${seatName(thinking)} myśli…` : state.message;
  const lastTrick = state.tricks.length > 0 ? state.tricks[state.tricks.length - 1] : null;

  const review = state.awaitingNext && state.trickReview;
  const reviewText = review
    ? `Lewa wzięta przez: ${seatName(review.winner)} (${partnershipOf(review.winner) === 'NS' ? 'My' : 'Oni'}). ` +
      `Stan: My ${state.tricksNS} : Oni ${state.tricksEW}.`
    : '';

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
        canUndo={undoStack.length > 0 && !state.awaitingNext}
        hintDisabled={state.phase === 'scored' || state.awaitingNext || !activeSeats.includes(state.turn)}
        hasLastTrick={!!lastTrick}
        onHint={onHint}
        onUndo={onUndo}
        onNewDeal={onNewDeal}
        onLastTrick={() => setShowLast((v) => !v)}
      />

      <div className="main">
        <div className="table-wrap">
          <Table
            state={state}
            activeSeats={activeSeats}
            openSeats={open}
            suggested={suggested}
            onPlay={onPlay}
          >
            {state.phase === 'bidding' && state.turn !== 'S' && (
              <div className="waiting">Licytuje {seatName(state.turn)}…</div>
            )}
            {review && (
              <div className="review">
                <div className="review__text">{reviewText}</div>
                <button className="btn btn--primary btn--big" onClick={onNextTrick}>
                  Dalej
                </button>
              </div>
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

      {!started && <StartScreen onStart={onStart} />}
    </div>
  );
}
