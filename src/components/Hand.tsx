import { Card } from '../engine/types';
import CardView from './CardView';

export interface HandProps {
  cards: Card[];
  size?: number;
  faceDown?: boolean;
  playable?: Card[] | null;
  suggested?: Card | null;
  onPlay?: (card: Card) => void;
  active?: boolean;
  overlap?: number;
  label?: string;
  layout?: 'row' | 'grid';
}

export default function Hand({
  cards,
  size = 82,
  faceDown,
  playable,
  suggested,
  onPlay,
  active,
  overlap = 10,
  label,
  layout = 'row',
}: HandProps) {
  // Zakryta ręka nigdy nie jest klikalna – karty są odwrócone.
  const playSet = faceDown || !playable ? null : new Set(playable);

  return (
    <div className={`hand${active ? ' hand--active' : ''}${faceDown ? ' hand--down' : ''}`}>
      {label && (
        <div className="hand__label">
          {label}
          {active && (
            <>
              {' · '}
              <span className="hand__turn">Twój ruch</span>
            </>
          )}
        </div>
      )}
      <div className={layout === 'grid' ? 'hand__cards hand__cards--grid' : 'hand__cards'}>
        {cards.map((c, i) => {
          const canPlay = !!playSet && playSet.has(c) && !!onPlay;
          const dimmed = !!playSet && !canPlay;
          return (
            <CardView
              key={c}
              card={c}
              faceDown={faceDown}
              size={size}
              onClick={canPlay ? () => onPlay!(c) : undefined}
              dimmed={dimmed}
              suggested={!faceDown && suggested === c}
              style={layout === 'row' && i > 0 ? { marginLeft: -overlap } : undefined}
            />
          );
        })}
      </div>
    </div>
  );
}
