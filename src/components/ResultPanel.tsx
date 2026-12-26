import { GameState, seatName } from '../engine/game';
import { contractText } from '../engine/auction';
import { partnershipOf } from '../engine/types';

export default function ResultPanel({ state, onNewDeal }: { state: GameState; onNewDeal: () => void }) {
  if (state.phase !== 'scored' || !state.score) return null;
  const a = state.auction;
  const s = state.score;
  const passed = !a || a.passed;
  const nsDecl = a ? partnershipOf(a.declarer) === 'NS' : false;
  const taken = nsDecl ? state.tricksNS : state.tricksEW;

  const title = passed
    ? 'Rozdanie bez kontraktu'
    : s.made
      ? 'Kontrakt zrealizowany'
      : 'Kontrakt nie zrealizowany';

  return (
    <div className="result">
      <div className="result__card">
        <h2 className="result__title">{title}</h2>
        {a && !a.passed && (
          <p className="result__line">
            {contractText(a)} · rozgrywał {seatName(a.declarer)} · wzięte lewy: {taken} (potrzebne {a.level + 6})
          </p>
        )}
        <p className="result__desc">{s.description}</p>
        <div className="result__scores">
          <div className={s.ns >= 0 ? 'result__score result__score--plus' : 'result__score result__score--minus'}>
            My (NS): {s.ns >= 0 ? '+' : ''}
            {s.ns}
          </div>
          <div className={s.ew >= 0 ? 'result__score result__score--plus' : 'result__score result__score--minus'}>
            Oni (EW): {s.ew >= 0 ? '+' : ''}
            {s.ew}
          </div>
        </div>
        <button className="btn btn--primary btn--big" onClick={onNewDeal}>
          Nowe rozdanie
        </button>
      </div>
    </div>
  );
}
