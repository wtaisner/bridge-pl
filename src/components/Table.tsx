import React from 'react';
import { Card, Seat } from '../engine/types';
import { legalCards } from '../engine/rules';
import { GameState, seatName } from '../engine/game';
import Hand from './Hand';
import CardView from './CardView';

export interface GhostTrick {
  cards: { seat: Seat; card: Card }[];
  winner: Seat;
}

interface TableProps {
  state: GameState;
  activeSeats: Seat[];
  suggested: Card | null;
  ghost: GhostTrick | null;
  onPlay: (seat: Seat, card: Card) => void;
  children?: React.ReactNode;
}

export default function Table({ state, activeSeats, suggested, ghost, onPlay, children }: TableProps) {
  const auction = state.auction;
  const dummy = state.dummyRevealed && auction ? auction.dummy : null;

  const legalFor = (seat: Seat): Card[] | null => {
    if (state.phase !== 'play' || !auction) return null;
    if (state.turn !== seat || !activeSeats.includes(seat)) return null;
    return legalCards(state.hands[seat], state.trick.map((t) => t.card), auction.strain);
  };

  const seatHand = (seat: Seat, size: number, overlap: number, layout: 'row' | 'grid' = 'row') => {
    const isDummyShown = dummy === seat;
    const faceDown = seat !== 'S' && !isDummyShown;
    const active = state.phase === 'play' && state.turn === seat && activeSeats.includes(seat);
    const legal = faceDown ? null : legalFor(seat);
    const label =
      `${seatName(seat)}${seat === 'S' ? ' (Ty)' : ''}${isDummyShown ? ' – dziadek' : ''} · ${state.hands[seat].length}`;
    return (
      <Hand
        cards={state.hands[seat]}
        size={size}
        overlap={overlap}
        layout={layout}
        faceDown={faceDown}
        playable={legal}
        suggested={active ? suggested : null}
        onPlay={(c) => onPlay(seat, c)}
        active={active}
        label={label}
      />
    );
  };

  const sideHand = (seat: Seat) => {
    if (dummy === seat) return seatHand(seat, 46, 2, 'grid');
    return seatHand(seat, 34, 26, 'row');
  };

  const shown = state.trick.length > 0 ? state.trick : ghost ? ghost.cards : [];
  const collecting = state.trick.length === 0 && !!ghost;

  return (
    <div className="table">
      <div className="table__n">{seatHand('N', 74, dummy === 'N' ? 12 : 62)}</div>
      <div className="table__w">{sideHand('W')}</div>
      <div className="table__c">
        {children}
        {shown.length > 0 && (
          <div className={`trick${collecting ? ' trick--collect' : ''}`}>
            {shown.map(({ seat, card }) => (
              <div key={card} className={`trick__slot trick__slot--${seat}`}>
                <CardView card={card} size={80} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="table__e">{sideHand('E')}</div>
      <div className="table__s">{seatHand('S', 84, 8)}</div>
    </div>
  );
}
