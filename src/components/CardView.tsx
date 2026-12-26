import React from 'react';
import { Card } from '../engine/types';
import { rankOf, suitOf } from '../engine/cards';

const GLYPH: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RED = '#c0261f';
const BLACK = '#14181d';

export interface CardViewProps {
  card: Card;
  faceDown?: boolean;
  size?: number;
  onClick?: () => void;
  dimmed?: boolean;
  suggested?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export default function CardView({
  card,
  faceDown,
  size = 84,
  onClick,
  dimmed,
  suggested,
  className,
  style,
}: CardViewProps) {
  const w = size;
  const h = Math.round(size * 1.42);
  const cls = ['card', dimmed ? 'card--dim' : '', suggested ? 'card--suggested' : '', className ?? '']
    .join(' ')
    .trim();

  if (faceDown) {
    return (
      <div className={cls + ' card--back'} style={{ width: w, height: h, ...style }}>
        <svg viewBox="0 0 100 142" width={w} height={h} aria-hidden="true">
          <rect x="2" y="2" width="96" height="138" rx="10" fill="#1c4f86" stroke="#0b2b4a" strokeWidth="3" />
          <rect x="11" y="11" width="78" height="120" rx="6" fill="none" stroke="#8ab6e6" strokeWidth="2" strokeDasharray="7 5" />
          <circle cx="50" cy="71" r="21" fill="#2c6cab" />
          <text x="50" y="82" textAnchor="middle" fontSize="30" fill="#d7e9ff" fontFamily="Arial, sans-serif">♠</text>
        </svg>
      </div>
    );
  }

  const suit = suitOf(card);
  const rank = rankOf(card);
  const color = suit === 'H' || suit === 'D' ? RED : BLACK;
  const glyph = GLYPH[suit];
  const label = rank === 'T' ? '10' : rank;

  const svg = (
    <svg viewBox="0 0 100 142" width={w} height={h} aria-hidden="true">
      <rect x="2" y="2" width="96" height="138" rx="10" fill="#fffdf6" stroke="#a9b3a9" strokeWidth="2" />
      <text x="8" y="30" fontSize="28" fontWeight="700" fill={color} fontFamily="Arial, sans-serif">{label}</text>
      <text x="10" y="53" fontSize="22" fill={color} fontFamily="Arial, sans-serif">{glyph}</text>
      <g transform="translate(100 142) rotate(180)">
        <text x="8" y="30" fontSize="28" fontWeight="700" fill={color} fontFamily="Arial, sans-serif">{label}</text>
        <text x="10" y="53" fontSize="22" fill={color} fontFamily="Arial, sans-serif">{glyph}</text>
      </g>
      <text x="50" y="92" textAnchor="middle" fontSize="44" fontWeight="700" fill={color} fontFamily="Arial, sans-serif">{label}</text>
      <text x="50" y="128" textAnchor="middle" fontSize="34" fill={color} fontFamily="Arial, sans-serif">{glyph}</text>
    </svg>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={cls + ' card--clickable'}
        style={{ width: w, height: h, ...style }}
        onClick={onClick}
        aria-label={`Karta ${label} ${glyph}`}
      >
        {svg}
      </button>
    );
  }

  return (
    <div className={cls} style={{ width: w, height: h, ...style }} aria-label={`Karta ${label} ${glyph}`}>
      {svg}
    </div>
  );
}
