// client/voice/transcript.ts — one ordered transcript per voice session, shared by every page.
// Owner lines come from Gemini Live's input transcription (and typed lines); Zubaan's from its output transcription and
// the code-made lines the app speaks. Interim chunks of a turn update ONE line (interim, then final); a final that
// repeats the line just before it (the same turn reported twice) is not added again; nothing is dropped.
// Kept in sessionStorage, so the history survives page changes and a reload.

export type Speaker = 'owner' | 'zubaan';
export interface TranscriptLine { id: number; who: Speaker; text: string; lang: string; final: boolean; at: number }

const KEY = 'zubaan.transcript.v1';
const MAX = 300;
let lines: TranscriptLine[] = [];
let seq = 0;
const subs = new Set<(l: TranscriptLine[]) => void>();

try {
  const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(KEY) : null;
  if (raw) { lines = (JSON.parse(raw) as TranscriptLine[]).map((l) => ({ ...l, final: true })); seq = lines.reduce((m, l) => Math.max(m, l.id), 0); }
} catch { lines = []; }

function changed() {
  if (lines.length > MAX) lines = lines.slice(-MAX);
  try { sessionStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* storage full or blocked */ }
  const snap = [...lines];
  subs.forEach((fn) => fn(snap));
  if (typeof window !== 'undefined') (window as any).__zubaanTranscript = snap; // test hook
}

const norm = (s: string) => s.toLowerCase().replace(/[\s.,!?।]+/g, ' ').trim();

/** Add or update a line. `text` is the whole turn so far (Live reports the running text), not a chunk. */
export function transcriptLine(who: Speaker, text: string, final: boolean, lang = '') {
  const t = String(text || '').trim();
  if (!t) return;
  // the open (interim) line of this speaker, if it is still the newest line of that speaker
  let open: TranscriptLine | undefined;
  for (let i = lines.length - 1; i >= 0; i--) { if (lines[i].who === who) { if (!lines[i].final) open = lines[i]; break; } }
  if (open) {
    open.text = t; open.final = final; if (lang) open.lang = lang;
    changed();
    return;
  }
  // the same final turn reported twice (Live's transcript and the app's own final): one line
  const prevSame = [...lines].reverse().find((l) => l.who === who);
  // (a typed line is final first, then Live echoes it as an interim: also one line)
  if (prevSame && prevSame.final && norm(prevSame.text) === norm(t) && Date.now() - prevSame.at < 8000) return;
  lines.push({ id: ++seq, who, text: t, lang, final, at: Date.now() });
  changed();
}

export function transcriptLines(): TranscriptLine[] { return [...lines]; }
export function lastOwnerLine(): string { for (let i = lines.length - 1; i >= 0; i--) if (lines[i].who === 'owner') return lines[i].text; return ''; }
export function subscribeTranscript(fn: (l: TranscriptLine[]) => void): () => void { subs.add(fn); return () => { subs.delete(fn); }; }
export function clearTranscript() { lines = []; changed(); }
