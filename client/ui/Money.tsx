// client/ui/Money.tsx — notes and coins drawn as pictures (colour and number of each Indian note, coins round), and the
// pictures of items and days used by Picture Bill and Blindfold. The amounts come from shared code (moneyPieces,
// changeFor); this file only draws them.
import React from 'react';
import type { MoneyPiece, ItemPicture, DayPicture } from '@zubaan/shared';

const NOTE: Record<number, { bg: string; ink: string }> = {
  2000: { bg: '#f0abfc', ink: '#701a75' }, 500: { bg: '#a8a29e', ink: '#1c1917' }, 200: { bg: '#fbbf24', ink: '#451a03' },
  100: { bg: '#c4b5fd', ink: '#2e1065' }, 50: { bg: '#67e8f9', ink: '#083344' }, 20: { bg: '#bef264', ink: '#1a2e05' }, 10: { bg: '#d6a77a', ink: '#431407' },
};

export const Note: React.FC<{ value: number; size?: number }> = ({ value, size = 64 }) => {
  const c = NOTE[value] || NOTE[10]; const w = size, h = size * 0.48;
  return (
    <svg width={w} height={h} viewBox="0 0 100 48" className="mn-note" role="img" aria-label={`₹${value}`}>
      <rect x="1" y="1" width="98" height="46" rx="4" fill={c.bg} stroke={c.ink} strokeOpacity=".35" />
      <circle cx="74" cy="24" r="13" fill="none" stroke={c.ink} strokeOpacity=".35" strokeWidth="1.5" />
      <rect x="8" y="8" width="3" height="32" fill={c.ink} opacity=".25" />
      <text x="40" y="32" textAnchor="middle" fontSize="22" fontWeight="800" fill={c.ink} fontFamily="system-ui, sans-serif">{value}</text>
    </svg>
  );
};
export const Coin: React.FC<{ value: number; size?: number }> = ({ value, size = 40 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" className="mn-coin" role="img" aria-label={`₹${value}`}>
    <circle cx="20" cy="20" r="18.5" fill={value === 5 ? '#fcd34d' : '#d1d5db'} stroke={value === 5 ? '#92400e' : '#4b5563'} strokeWidth="1.5" />
    <circle cx="20" cy="20" r="14" fill="none" stroke={value === 5 ? '#92400e' : '#4b5563'} strokeOpacity=".35" />
    <text x="20" y="26" textAnchor="middle" fontSize="16" fontWeight="800" fill={value === 5 ? '#78350f' : '#111827'} fontFamily="system-ui, sans-serif">{value}</text>
  </svg>
);

/** "₹135 = 100 + 20 + 10 + 5": each note or coin drawn, counts as repeated pictures (max 4, then ×n). */
export const MoneyPictures: React.FC<{ pieces: MoneyPiece[]; size?: number; testid?: string }> = ({ pieces, size = 64, testid }) => (
  <div className="mn-row" data-testid={testid}>
    {pieces.length === 0 && <span className="mn-zero">₹0</span>}
    {pieces.map((p) => (
      <span key={p.value} className="mn-group">
        {Array.from({ length: Math.min(p.count, 4) }).map((_, i) => p.coin ? <Coin key={i} value={p.value} size={size * 0.6} /> : <Note key={i} value={p.value} size={size} />)}
        {p.count > 4 && <b className="mn-times">×{p.count}</b>}
      </span>
    ))}
  </div>
);

// item pictures: simple line drawings (a reader-free bill)
const ITEM_ART: Record<ItemPicture, string> = {
  blouse: 'M30 18 L40 12 Q50 22 60 12 L70 18 L82 34 L72 40 L68 34 L68 62 L32 62 L32 34 L28 40 L18 34 Z',
  kurta: 'M34 10 L44 8 Q50 18 56 8 L66 10 L84 34 L76 40 L68 30 L70 90 L30 90 L32 30 L24 40 L16 34 Z M50 14 L50 32',
  saree: 'M30 10 Q50 4 70 10 L74 90 L26 90 Z M30 10 Q60 40 74 90 M40 90 Q46 60 30 10',
  lehenga: 'M38 10 L62 10 L64 30 L36 30 Z M36 30 L62 30 L84 90 L16 90 Z M30 60 L70 60',
  shirt: 'M32 12 L44 8 L50 18 L56 8 L68 12 L84 30 L74 38 L68 30 L68 86 L32 86 L32 30 L26 38 L16 30 Z M50 18 L50 86',
  pant: 'M30 10 L70 10 L74 90 L56 90 L50 36 L44 90 L26 90 Z',
  dress: 'M38 10 L62 10 L60 34 L80 88 L20 88 L40 34 Z M40 34 L60 34',
  scissors: 'M30 70 m-10 0 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 M70 70 m-10 0 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 M36 62 L66 14 M64 62 L34 14',
  needle: 'M20 80 L76 20 M72 24 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M30 70 Q10 50 40 40 Q70 30 50 80',
  bag: 'M22 34 L78 34 L72 88 L28 88 Z M38 34 Q38 14 50 14 Q62 14 62 34',
  phone: 'M34 10 L66 10 Q70 10 70 14 L70 86 Q70 90 66 90 L34 90 Q30 90 30 86 L30 14 Q30 10 34 10 Z M46 80 L54 80',
  bike: 'M24 70 m-14 0 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0 M76 70 m-14 0 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0 M24 70 L42 44 L62 44 L76 70 M42 44 L36 34 L48 34 M62 44 L58 30 L68 30',
  box: 'M20 32 L50 18 L80 32 L80 72 L50 86 L20 72 Z M20 32 L50 46 L80 32 M50 46 L50 86',
};
export const ItemArt: React.FC<{ picture: ItemPicture; size?: number }> = ({ picture, size = 72 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" className="mn-item" role="img" aria-label={picture}>
    <path d={ITEM_ART[picture] || ITEM_ART.box} fill="rgba(45,212,191,.12)" stroke="#5eead4" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
  </svg>
);

/** Days as pictures: one moon per night to wait (up to 14), a calendar page beyond that, a red page when late. */
export const DayArt: React.FC<{ due: DayPicture; testid?: string }> = ({ due, testid }) => {
  const page = (tone: string) => (
    <svg width="74" height="80" viewBox="0 0 74 80" role="img" aria-label={due.ymd}>
      <rect x="3" y="8" width="68" height="68" rx="8" fill="#f8fafc" stroke={tone} strokeWidth="3" />
      <rect x="3" y="8" width="68" height="18" rx="8" fill={tone} />
      <circle cx="20" cy="8" r="4" fill="#0f172a" /><circle cx="54" cy="8" r="4" fill="#0f172a" />
      <text x="37" y="62" textAnchor="middle" fontSize="30" fontWeight="800" fill="#0f172a" fontFamily="system-ui, sans-serif">{due.day}</text>
      {Array.from({ length: 12 }).map((_, i) => <rect key={i} x={8 + (i % 6) * 10} y={i < 6 ? 30 : 68} width="6" height="3" rx="1" fill={i + 1 === due.month ? tone : '#cbd5e1'} />)}
      {due.when === 'past' && <path d="M14 34 L60 72 M60 34 L14 72" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" opacity=".8" />}
    </svg>
  );
  if (due.when === 'past') return <div className="mn-days" data-testid={testid} data-when="past">{page('#ef4444')}</div>;
  if (due.when === 'today') return <div className="mn-days" data-testid={testid} data-when="today"><Sun /></div>;
  if (due.nights > 14) return <div className="mn-days" data-testid={testid} data-when="later">{page('#2dd4bf')}</div>;
  return (
    <div className="mn-days" data-testid={testid} data-when={due.when}>
      {Array.from({ length: due.nights }).map((_, i) => <Moon key={i} />)}
      <Sun />
    </div>
  );
};
const Moon = () => <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><path d="M20 4 A12 12 0 1 0 26 21 A10 10 0 1 1 20 4 Z" fill="#c7d2fe" /></svg>;
const Sun = () => <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="8" fill="#fbbf24" />{Array.from({ length: 8 }).map((_, i) => { const a = (i * Math.PI) / 4; return <line key={i} x1={20 + Math.cos(a) * 12} y1={20 + Math.sin(a) * 12} x2={20 + Math.cos(a) * 17} y2={20 + Math.sin(a) * 17} stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />; })}</svg>;
