import React, { useEffect, useRef, useState } from 'react';
import { Card, Seat } from '../engine/types';
import { legalCards } from '../engine/rules';
import { GameState, seatName } from '../engine/game';
import { isClickableHand, isFaceDown } from '../engine/visibility';
import Hand from './Hand';
import CardView from './CardView';

interface TableProps {
  state: GameState;
  suggested: Card | null;
  onPlay: (seat: Seat, card: Card) => void;
  children?: React.ReactNode;
}

/**
 * Dobiera rozmiar kart do szerokości stołu tak, aby 13 kart ręki Południa
 * zawsze mieściło się na ekranie (1366×768, 1280×720, 1920×1080 i wąskie okna).
 */
function useTableWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 1200);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return { ref, width };
}

export default function Table({ state, suggested, onPlay, children }: TableProps) {
  const auction = state.auction;
  const { ref, width } = useTableWidth();

  // 13 kart, każda nachodzi na poprzednią o 8% szerokości → 12,04 szerokości karty
  const fit = Math.floor(Math.max(120, width - 28) / 12.04);
  const south = Math.max(46, Math.min(84, fit));
  const north = Math.max(40, Math.min(74, Math.round(south * 0.88)));
  const side = Math.max(26, Math.min(46, Math.round(south * 0.55)));
  const trickSize = width < 900 ? 62 : 80;

  const legalFor = (seat: Seat): Card[] | null => {
    if (state.phase !== 'play' || !auction) return null;
    if (state.awaitingNext) return null;
    if (state.turn !== seat) return null;
    if (!isClickableHand(state, seat)) return null;
    return legalCards(state.hands[seat], state.trick.map((t) => t.card), auction.strain);
  };

  /** Opis ręki: kto to jest, jaką rolę pełni i czy senior w nią klika. */
  const handLabel = (seat: Seat): string => {
    const count = state.hands[seat].length;
    const name = seat === 'S' ? 'Południe (Ty)' : seatName(seat);
    const ourSide = seat === 'N' || seat === 'S';

    let role = '';
    if (auction && !auction.passed) {
      if (auction.declarer === seat) role = ourSide ? 'rozgrywający (partner)' : 'rozgrywający (przeciwnik)';
      else if (auction.dummy === seat) role = ourSide ? 'dziadek (partner)' : 'dziadek (przeciwnik)';
      else role = 'obrońca';
    }

    const extra = isClickableHand(state, seat) && seat !== 'S' ? ' – klikasz te karty' : '';
    return `${name}${role ? ' · ' + role : ''}${extra} · ${count}`;
  };

  const seatHand = (seat: Seat, size: number, overlap: number, layout: 'row' | 'grid' = 'row') => {
    const faceDown = isFaceDown(state, seat);
    const active =
      state.phase === 'play' && !state.awaitingNext && state.turn === seat && isClickableHand(state, seat);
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
    if (!isFaceDown(state, seat)) return seatHand(seat, side, 2, 'grid');
    return seatHand(seat, 30, 22, 'row');
  };

  const shown = state.trick.length > 0 ? state.trick : state.trickReview ? state.trickReview.cards : [];
  const review = state.awaitingNext && state.trickReview;

  return (
    <div className="table" ref={ref}>
      <div className="table__n">{seatHand('N', north, isFaceDown(state, 'N') ? 62 : 12)}</div>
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
                <CardView card={card} size={trickSize} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="table__e">{sideHand('E')}</div>
      <div className="table__s">{seatHand('S', south, 8)}</div>
    </div>
  );
}
