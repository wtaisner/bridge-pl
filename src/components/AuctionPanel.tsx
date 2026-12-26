import { useEffect, useRef } from 'react';
import { AuctionEntry } from '../engine/types';
import { seatShort } from '../engine/game';

export default function AuctionPanel({ entries }: { entries: AuctionEntry[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length]);

  return (
    <aside className="auction">
      <h2 className="auction__title">Przebieg licytacji</h2>
      <div className="auction__list" ref={ref}>
        {entries.length === 0 && <p className="auction__empty">Licytacja jeszcze się nie zaczęła.</p>}
        {entries.map((e, i) => (
          <div key={i} className={`auc${e.seat === 'S' ? ' auc--me' : ''}`}>
            <div className="auc__head">
              <span className="auc__seat">{seatShort(e.seat)}</span>
              <span className="auc__bid">{e.text}</span>
            </div>
            <div className="auc__explain">{e.explain}</div>
          </div>
        ))}
      </div>
    </aside>
  );
}
