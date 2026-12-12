// client/ui/Icon.tsx — ONE line-icon set (lucide-style, 24×24 grid, 1.5 px stroke, currentColor). No emojis in the UI:
// data that still carries an emoji (feature lists, step labels) is mapped to a line icon here.
import React from 'react';

type Shape = string | { c: [number, number, number] } | { r: [number, number, number, number, number] } | { e: [number, number, number, number] };
const P: Record<string, Shape[]> = {
  home: ['M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  notebook: [{ r: [4, 2, 16, 20, 2] }, 'M2 6h4M2 10h4M2 14h4M2 18h4M16 2v20'],
  link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
  link2: ['M9 17H7A5 5 0 0 1 7 7h2', 'M15 7h2a5 5 0 1 1 0 10h-2', 'M8 12h8'],
  trending: ['M22 7 13.5 15.5 8.5 10.5 2 17', 'M16 7h6v6'],
  camera: ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z', { c: [12, 13, 3] }],
  wrench: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z'],
  wallet: ['M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1', 'M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4'],
  messages: ['M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z', 'M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1'],
  languages: ['m5 8 6 6', 'm4 14 6-6 2-3', 'M2 5h12', 'M7 2h1', 'm22 22-5-10-5 10', 'M14 18h6'],
  store: ['M3 9l1.5-5h15L21 9', 'M4 9v11h16V9', 'M3 9h18', 'M9 20v-6h6v6'],
  calculator: [{ r: [4, 2, 16, 20, 2] }, 'M8 6h8M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01'],
  handshake: ['m11 17 2 2a1 1 0 1 0 3-3', 'm14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4', 'm21 3 1 11h-2', 'M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3', 'M3 4h8'],
  shield: ['M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z', 'm9 12 2 2 4-4'],
  settings: [{ c: [12, 12, 3] }, 'M12 2v3M12 19v3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M2 12h3M19 12h3M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12'],
  scale: ['m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z', 'm2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z', 'M7 21h10', 'M12 3v18', 'M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2'],
  ear: ['M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0', 'M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4'],
  sparkle: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z'],
  play: ['M7 4l12 8-12 8z'],
  clock: [{ c: [12, 12, 9] }, 'M12 7v5l3 2'],
  check: ['M20 6 9 17l-5-5'],
  x: ['M18 6 6 18M6 6l12 12'],
  brain: ['M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z', 'M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z', 'M12 5v13'],
  search: [{ c: [11, 11, 7] }, 'm21 21-4.3-4.3'],
  file: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z', 'M14 2v5h5', 'M16 13H8M16 17H8M10 9H8'],
  chart: ['M3 3v18h18', 'M18 17V9M13 17V5M8 17v-3'],
  mic: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'],
  database: [{ e: [12, 5, 9, 3] }, 'M3 5v14a9 3 0 0 0 18 0V5', 'M3 12a9 3 0 0 0 18 0'],
  monitor: [{ r: [2, 3, 20, 14, 2] }, 'M8 21h8M12 17v4'],
  arrowLeft: ['m12 19-7-7 7-7', 'M19 12H5'],
  chevronUp: ['m18 15-6-6-6 6'],
  chevronDown: ['m6 9 6 6 6-6'],
  help: [{ c: [12, 12, 9] }, 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3', 'M12 17h.01'],
  list: ['M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01'],
  phone: ['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z'],
  archive: [{ r: [2, 3, 20, 5, 1] }, 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8', 'M10 12h4'],
  cpu: [{ r: [5, 5, 14, 14, 2] }, { r: [9, 9, 6, 6, 1] }, 'M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3'],
  send: ['m22 2-7 20-4-9-9-4z', 'M22 2 11 13'],
  pause: [{ r: [6, 4, 4, 16, 1] }, { r: [14, 4, 4, 16, 1] }],
  user: [{ c: [12, 8, 4] }, 'M4 21a8 8 0 0 1 16 0'],
  layers: ['m12 2 10 5-10 5L2 7z', 'm2 17 10 5 10-5', 'm2 12 10 5 10-5'],
  box: ['M21 8 12 3 3 8v8l9 5 9-5z', 'M3 8l9 5 9-5', 'M12 13v8'],
  dot: [{ c: [12, 12, 3] }],
  alert: ['M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 'M12 9v4', 'M12 17h.01'],
  info: [{ c: [12, 12, 10] }, 'M12 16v-4', 'M12 8h.01'],
  exchange: ['M4 7h16', 'm16 3 4 4-4 4', 'M20 17H4', 'm8 21-4-4 4-4'],
  scissors: [{ c: [6, 6, 3] }, { c: [6, 18, 3] }, 'M20 4 8.12 15.88', 'M14.47 14.48 20 20', 'M8.12 8.12 12 12'],
  lock: [{ r: [4, 11, 16, 10, 2] }, 'M8 11V7a4 4 0 0 1 8 0v4', 'M12 15v2'],
  image: [{ r: [3, 3, 18, 18, 2] }, { c: [9, 9, 2] }, 'm21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21'],
  eyeOff: ['M9.88 9.88a3 3 0 1 0 4.24 4.24', 'M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68', 'M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61', 'M2 2l20 20'],
  captions: [{ r: [3, 5, 18, 14, 3] }, 'M7 15h4M15 15h2M7 11h2M13 11h4'],
  hand: ['M18 11V6a2 2 0 0 0-4 0v5', 'M14 10V4a2 2 0 0 0-4 0v6', 'M10 10.5V6a2 2 0 0 0-4 0v8', 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15'],
  face: [{ c: [12, 12, 10] }, 'M8 14s1.5 2 4 2 4-2 4-2', 'M9 9h.01M15 9h.01'],
  grid: [{ r: [3, 3, 7, 7, 1] }, { r: [14, 3, 7, 7, 1] }, { r: [14, 14, 7, 7, 1] }, { r: [3, 14, 7, 7, 1] }],
  volume: ['M11 5 6 9H2v6h4l5 4z', 'M15.54 8.46a5 5 0 0 1 0 7.07', 'M19.07 4.93a10 10 0 0 1 0 14.14'],
  access: [{ c: [12, 4, 2] }, 'M5 8h14', 'M12 8v6', 'm8 21 4-7 4 7'],
  rupee: ['M6 3h12', 'M6 8h12', 'm6 13 8.5 8', 'M6 13h3', 'M9 13c6.67 0 6.67-10 0-10'],
  bell: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  zap: ['M13 2 3 14h9l-1 8 10-12h-9l1-8z'],
  ruler: ['M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z', 'm14.5 12.5 2-2', 'm11.5 9.5 2-2', 'm8.5 6.5 2-2', 'm17.5 15.5 2-2'],
  printer: ['M6 9V2h12v7', 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2', { r: [6, 14, 12, 8, 0] }],
  edit: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z'],
};

/** emoji (from older data) or feature id → line icon */
const ALIAS: Record<string, string> = {
  '⚠️': 'alert', '⚠': 'alert', 'ℹ️': 'info', 'ℹ': 'info', '🔄': 'clock',
  '🏠': 'home', '📒': 'notebook', '🔗': 'link', '🔭': 'trending', '📐': 'camera', '📷': 'camera', '🔧': 'wrench', '💰': 'wallet', '💬': 'messages',
  '🗣️': 'languages', '🗣': 'languages', '🛍️': 'store', '🛍': 'store', '🧮': 'calculator', '🤝': 'handshake', '📊': 'chart', '⚙️': 'settings', '⚙': 'settings',
  '⚖️': 'scale', '⚖': 'scale', '📇': 'link2', '👂': 'ear', '🧠': 'sparkle', '✅': 'check', '✓': 'check', '⏳': 'clock', '⏸': 'clock', '🔍': 'search',
  '📂': 'file', '🎙️': 'mic', '🎙': 'mic', '📞': 'phone', '💡': 'help', '🏦': 'wallet', '🧾': 'file', '🧵': 'box', '📦': 'box', '🚚': 'box', '🛡️': 'shield', '🛡': 'shield',
  '🤖': 'cpu', '📈': 'trending', '📉': 'trending', '🌐': 'languages', '🔊': 'mic', '▶️': 'play', '▶': 'play', '⭐': 'sparkle', '📋': 'list', '🗂️': 'archive', '🗂': 'archive',
  '📝': 'file', '🕐': 'clock', '⏰': 'clock', '❌': 'x', '✕': 'x', '🧭': 'trending', '🪪': 'user', '👤': 'user', '🧑': 'user', '🖥️': 'monitor', '💾': 'database',
  ledger: 'notebook', 'promise-ledger': 'notebook', chainmind: 'link', futuresight: 'trending', 'visual-promise': 'camera', 'service-dna': 'wrench', 'daily-hisaab': 'wallet',
  baatcheet: 'messages', baatchet: 'messages', hisaab: 'wallet', anuvaad: 'languages', shop: 'store', galla: 'calculator', 'baat-pakki': 'handshake', saakh: 'shield', 'customer-link': 'link2', 'dispute-twin': 'scale',
  'live-brain': 'cpu', memory: 'archive', 'ek-sauda': 'exchange', 'awaaz-order': 'mic', 'bill-check': 'file', 'worker-wages': 'user', records: 'database',
  'smart-cut': 'scissors', 'design-lock': 'lock', 'picture-bill': 'image', blindfold: 'eyeOff', 'deaf-mode': 'captions', 'sign-speak': 'hand',
  'head-control': 'face', 'no-text': 'grid', '✂️': 'scissors', '🔏': 'lock', '🖼️': 'image', '🕶️': 'eyeOff', '♿': 'access', '🤟': 'hand', '🙂': 'face', '🔲': 'grid', '💵': 'rupee', '🪙': 'rupee',
};

export function iconKey(name: string | undefined | null): string {
  const n = String(name || '').trim();
  if (P[n]) return n;
  return ALIAS[n] || ALIAS[n.replace(/️/g, '')] || 'dot';
}

export const Icon: React.FC<{ name: string | undefined | null; size?: number; className?: string; title?: string }> = ({ name, size = 18, className = '', title }) => {
  const shapes = P[iconKey(name)];
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
      className={`shrink-0 ${className}`} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} data-icon={iconKey(name)}>
      {title && <title>{title}</title>}
      {shapes.map((s, i) => typeof s === 'string' ? <path key={i} d={s} />
        : 'c' in s ? <circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} />
        : 'e' in s ? <ellipse key={i} cx={s.e[0]} cy={s.e[1]} rx={s.e[2]} ry={s.e[3]} />
        : <rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={s.r[4]} />)}
    </svg>
  );
};
