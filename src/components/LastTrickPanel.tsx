import { TrickRecord, seatName } from '../engine/game';
import CardView from './CardView';

export default function LastTrickPanel({
  trick,
  onClose,
}: {
  trick: TrickRecord | null;
  onClose: () => void;
}) {
  if (!trick) return null;
  return (
    <div className="lasttrick">
      <div className="lasttrick__head">
        <span>Ostatnia lewa – wziął {seatName(trick.winner)}</span>
        <button className="btn btn--small" onClick={onClose}>
          Zamknij
        </button>
      </div>
      <div className="lasttrick__cards">
        {trick.cards.map((c) => (
          <div key={c.card} className="lasttrick__item">
            <CardView card={c.card} size={58} />
            <span className="lasttrick__seat">{c.seat}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
