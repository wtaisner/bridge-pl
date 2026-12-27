import React from 'react';
import { Card, Seat } from '../engine/types';
import { legalCards } from '../engine/rules';
import { GameState, seatName } from '../engine/game';
import Hand from './Hand';
import CardView from './CardView';

interface TableProps {
  state: GameState;
  /** Gracze, których karty senior prowadzi (S, a przy kontrakcie NS także N). */
  activeSeats: Seat[];
  /** Gracze, których karty są odkryte (prowadzone przez seniora + dziadek). */
  openSeats: Seat[];
  suggested: Card | null;
  onPlay: (seat: Seat, card: Card) => void;
  children?: React.ReactNode;
}

export default function Table({ state, activeSeats, openSeats, suggested, onPlay, children }: TableProps) {
  const auction = state.auction;
  const dummy = state.dummyRevealed && auction ? auction.dummy : null;
  const declarerNS = !!auction && (auction.declarer === 'N' || auction.declarer === 'S');

  const legalFor = (seat: Seat): Card[] | null => {
    if (state.phase !== 'play' || !auction) return null;
    if (state.awaitingNext) return null;
    if (state.turn !== seat || !activeSeats.includes(seat)) return null;
    return legalCards(state.hands[seat], state.trick.map((t) => t.card), auction.strain);
  };

  /**
   * Opis ręki: kto to jest, jaką rolę pełni (rozgrywający / dziadek)
   * i czy senior klika w te karty.
   */
  const handLabel = (seat: Seat): string => {
    const count = state.hands[seat].length;
    const iPlayIt = activeSeats.includes(seat);
    const name = seat === 'S' ? 'Południe (Ty)' : seatName(seat);

    // Czy dana ręka należy do naszej pary (NS) – decyduje o dopisku „partner”.
    const ourSide = seat === 'N' || seat === 'S';
    let role = '';
    if (auction && !auction.passed) {
      if (auction.declarer === seat) role = ourSide ? 'rozgrywający (partner)' : 'rozgrywający (przeciwnik)';
      else if (auction.dummy === seat) role = ourSide ? 'dziadek (partner)' : 'dziadek (przeciwnik)';
      else role = 'obrońca';
    }

    // Ręka, w którą senior klika, choć nie trzyma jej fizycznie (dziadek / partner).
    const extra =
      iPlayIt && seat !== 'S' ? ' – klikasz te karty' : '';

    return `${name}${role ? ' · ' + role : ''}${extra} · ${count}`;
  };

  const seatHand = (seat: Seat, size: number, overlap: number, layout: 'row' | 'grid' = 'row') => {
    const faceDown = !openSeats.includes(seat);
    const active = state.phase === 'play' && !state.awaitingNext && state.turn === seat && activeSeats.includes(seat);
    const legal = faceDown ? null : legalFor(seat);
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
        label={handLabel(seat)}
      />
    );
  };

  const sideHand = (seat: Seat) => {
    if (openSeats.includes(seat)) return seatHand(seat, 46, 2, 'grid');
    return seatHand(seat, 34, 26, 'row');
  };

  const shown = state.trick.length > 0 ? state.trick : state.trickReview ? state.trickReview.cards : [];
  const review = state.awaitingNext && state.trickReview;

  return (
    <div className="table">
      <div className="table__n">{seatHand('N', 74, openSeats.includes('N') ? 12 : 62)}</div>
      <div className="table__w">{sideHand('W')}</div>
      <div className="table__c">
        {children}
        {shown.length > 0 && (
          <div className={`trick${review ? ' trick--review' : ''}`}>
            {shown.map(({ seat, card }) => (
              <div
                key={card}
                className={`trick__slot trick__slot--${seat}${
                  review && review.winner === seat ? ' trick__slot--winner' : ''
                }`}
              >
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
