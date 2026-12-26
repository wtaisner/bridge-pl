import { AuctionEntry, CallOrBid, Strain, SUIT_SYMBOLS } from '../engine/types';
import { canDouble, canRedouble, isLegalCall } from '../engine/auction';
import { callKey } from '../engine/bidding';

const LEVELS: Array<1 | 2 | 3 | 4 | 5 | 6 | 7> = [1, 2, 3, 4, 5, 6, 7];
const STRAINS: Strain[] = ['C', 'D', 'H', 'S', 'NT'];

interface Props {
  entries: AuctionEntry[];
  onCall: (call: CallOrBid) => void;
  onExplain: (call: CallOrBid | null) => void;
  hintCall: CallOrBid | null;
  explain: string;
}

export default function BiddingBox({ entries, onCall, onExplain, hintCall, explain }: Props) {
  const hintKey = hintCall ? callKey(hintCall) : '';
  const btnClass = (call: CallOrBid, extra = '') =>
    ['bid-btn', extra, callKey(call) === hintKey ? 'bid-btn--hint' : ''].join(' ').trim();

  return (
    <div className="bidding-box" onMouseLeave={() => onExplain(null)}>
      <div className="bidding-box__title">Twój ruch – wybierz odzywkę</div>
      <div className="bidding-box__special">
        <button
          className={btnClass({ type: 'pass' }, 'bid-btn--pass')}
          onClick={() => onCall({ type: 'pass' })}
          onMouseEnter={() => onExplain({ type: 'pass' })}
        >
          Pas
        </button>
        <button
          className={btnClass({ type: 'double' })}
          disabled={!canDouble(entries, 'S')}
          onClick={() => onCall({ type: 'double' })}
          onMouseEnter={() => onExplain({ type: 'double' })}
        >
          Kontra
        </button>
        <button
          className={btnClass({ type: 'redouble' })}
          disabled={!canRedouble(entries, 'S')}
          onClick={() => onCall({ type: 'redouble' })}
          onMouseEnter={() => onExplain({ type: 'redouble' })}
        >
          Rekontra
        </button>
      </div>

      <div className="bidding-box__grid">
        {LEVELS.map((lvl) =>
          STRAINS.map((st) => {
            const call: CallOrBid = { type: 'bid', level: lvl, strain: st };
            const legal = isLegalCall(entries, 'S', call);
            const red = st === 'H' || st === 'D';
            return (
              <button
                key={`${lvl}${st}`}
                className={btnClass(call, red ? 'bid-btn--red' : 'bid-btn--black')}
                disabled={!legal}
                onClick={() => onCall(call)}
                onMouseEnter={() => onExplain(call)}
              >
                {lvl}
                {SUIT_SYMBOLS[st]}
              </button>
            );
          }),
        )}
      </div>

      <div className="bidding-box__explain">
        {explain || 'Najedź kursorem na odzywkę, aby zobaczyć jej opis.'}
      </div>
    </div>
  );
}
