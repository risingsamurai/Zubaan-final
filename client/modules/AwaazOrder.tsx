// client/modules/AwaazOrder.tsx — Awaaz Ka Order: customers' voice notes become DRAFT orders.
// The file is read in memory, sent once, and dropped (kept only as a File object for "retry" while the tab is open).
// The server keeps the transcript, the fields and a sha256; never the audio. Totals and dates come from code.
// "Make the order" creates the EXISTING order.new proposal; the owner's yes in the existing gate saves it.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { tx, getUiLang, noteText, voiceNoteMime, VOICE_NOTE_MAX_BYTES, VOICE_NOTE_MAX_SECONDS, VOICE_NOTE_MAX_FILES, VOICE_NOTE_ACCEPT } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics, Empty, Chip, rupees } from '../ui/Page';

type Field<T> = { value: T | null; status: 'heard' | 'guessed' | 'missing' };
export interface Note {
  id: number; file_name: string; received_at: string; status: 'needs_you' | 'ready' | 'proposed' | 'saved' | 'skipped';
  language: string | null; transcript: string | null; translation: string | null;
  fields: {
    customer_name: Field<string>; phone: Field<string>;
    items: Array<{ item: string; quantity: number | null; size: string | null; spec: string | null; status: 'heard' | 'guessed' }>;
    price: Field<number> & { per: 'each' | 'total' | 'unknown' }; wanted_by_text: Field<string>; wanted_by: string | null; unclear: string[];
  };
  customer: { name: string | null; id: number | null; step: string; candidates: Array<{ name: string; ref_id: number }> };
  past: { commitment_id: number; item: string; score: number } | null;
  questions: Array<{ field: string; text: string }>; total: number | null; proposal_id: number | null; commitment_id: number | null; sha_short: string;
}
type Local = { key: string; file: File; name: string; hint: string; status: 'processing' | 'failed'; error: string; duplicateOf?: number; pid?: string; progress?: string };

const appLang = () => (getUiLang() === 'hi' ? 'hi' : 'en');

// ── the upload queue lives at module level, so /command's drop zone can reuse it ──
let locals: Local[] = [];
const subs = new Set<() => void>();
let onNoteDone: ((n: Note) => void) | null = null;
const emit = () => subs.forEach((f) => f());
const setLocal = (key: string, patch: Partial<Local> | null) => {
  locals = patch ? locals.map((l) => (l.key === key ? { ...l, ...patch } : l)) : locals.filter((l) => l.key !== key);
  emit();
};

function readB64(file: File): Promise<string> {
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result || '').replace(/^data:[^,]*,/, ''));
    r.onerror = () => bad(r.error);
    r.readAsDataURL(file);
  });
}
function durationOf(file: File): Promise<number | null> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (v: number | null) => { URL.revokeObjectURL(url); ok(v); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => done(null);
    window.setTimeout(() => done(null), 3000);
    a.src = url;
  });
}

/** Decode any browser-playable audio to 16 kHz mono PCM16 (base64) for the fast transcription path.
 *  In memory only; null when the browser cannot decode it or it is longer than 2 minutes (the server then uses the audio path). */
async function pcm16kB64(file: File): Promise<string | null> {
  try {
    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC || typeof OfflineAudioContext === 'undefined') return null;
    const ctx = new AC();
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    void ctx.close();
    if (decoded.duration > 120) return null;
    const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
    const src = off.createBufferSource();
    src.buffer = decoded; src.connect(off.destination); src.start();
    const f32 = (await off.startRendering()).getChannelData(0);
    const i16 = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) i16[i] = Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767)));
    const bytes = new Uint8Array(i16.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  } catch { return null; }
}

async function sendOne(l: Local) {
  const lang = appLang();
  setLocal(l.key, { status: 'processing', error: '' });
  try {
    const duration = await durationOf(l.file);
    if (duration != null && duration > VOICE_NOTE_MAX_SECONDS) { setLocal(l.key, { status: 'failed', error: noteText(lang, 'tooLong') }); return; }
    const audio_b64 = await readB64(l.file);
    const pcm16_b64 = /\.wav$/i.test(l.name) ? null : await pcm16kB64(l.file); // a WAV is converted on the server
    const pid = `vn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    setLocal(l.key, { pid, progress: noteText(lang, 'processing') });
    // progress from the server's model call: processing (seconds) / Gemini busy, retrying / earlier result
    const poll = window.setInterval(async () => {
      try {
        const p = await fetch(`/api/voice-notes/progress/${pid}`).then((x) => x.json()) as { state: string; seconds?: number };
        const line = p.state === 'busy' || p.state === 'next' ? noteText(lang, 'busy') : p.state === 'cached' ? noteText(lang, 'cached') : `${noteText(lang, 'processing')} ${p.seconds ?? 0} s`;
        if (locals.some((x) => x.key === l.key && x.status === 'processing')) setLocal(l.key, { progress: line });
      } catch { /* the next tick tries again */ }
    }, 1000);
    const r = await fetch('/api/voice-notes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio_b64, mime: l.file.type, file_name: l.name, duration_s: duration, received_at: new Date(l.file.lastModified || Date.now()).toISOString(), hint: l.hint, app_lang: lang, progress_id: pid, ...(pcm16_b64 ? { pcm16_b64 } : {}) }),
    }).finally(() => window.clearInterval(poll));
    const j = await r.json().catch(() => null);
    if (r.ok && j?.note) { setLocal(l.key, null); onNoteDone?.(j.note); return; }
    setLocal(l.key, { status: 'failed', error: String(j?.message || noteText(lang, 'noModel')), duplicateOf: j?.error === 'VOICE_NOTE_DUPLICATE' ? Number(j.existing_id) : undefined });
  } catch {
    setLocal(l.key, { status: 'failed', error: noteText(lang, 'noModel') });
  }
}

/** Checks type, size and count, then uploads one by one. Used by this page and by /command's drop zone. */
export async function uploadVoiceNotes(files: File[], hint: string): Promise<string | null> {
  const lang = appLang();
  if (files.length > VOICE_NOTE_MAX_FILES) return noteText(lang, 'tooMany');
  const added: Local[] = [];
  let firstError: string | null = null;
  for (const file of files) {
    const key = `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const err = !voiceNoteMime(file.name, file.type) ? noteText(lang, 'badType') : file.size > VOICE_NOTE_MAX_BYTES ? noteText(lang, 'tooBig') : '';
    const l: Local = { key, file, name: file.name, hint, status: err ? 'failed' : 'processing', error: err };
    locals = [l, ...locals];
    if (err) firstError = firstError || err; else added.push(l);
  }
  emit();
  for (const l of added) await sendOne(l);
  return firstError;
}

const STATUS: Record<string, string> = {
  processing: 'Sun rahi hoon', failed: 'Nahi ho paya', needs_you: 'Aapka kaam', ready: 'Pakka karne ko taiyaar',
  proposed: 'Haan ka intezaar', saved: 'Save hua', skipped: 'Chhod diya',
};
const tone = (s: string) => (s === 'saved' || s === 'ready' ? 'ok' : s === 'failed' ? 'bad' : s === 'skipped' ? undefined : 'wait') as any;

export const AwaazOrder: React.FC<{
  language: string;
  speak: (line: string) => Promise<void>;
  presentProposal: (p: any) => Promise<void>;
  sendToCustomer: (name: string) => Promise<void>;
  openOrder: (id: number) => void;
}> = ({ speak, presentProposal, sendToCustomer, openOrder }) => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [, force] = useState(0);
  const [hint, setHint] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [showText, setShowText] = useState(false);
  const [answer, setAnswer] = useState('');
  const [msg, setMsg] = useState('');
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const offered = useRef<Set<number>>(new Set());
  const lang = appLang();

  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/voice-notes?lang=${lang}`);
      if (!r.ok) return;
      const j = await r.json();
      setNotes(j.items); setCounts(j.counts);
      // after the owner's yes: offer the customer link (WhatsApp ask → yes → open; the owner presses send)
      for (const n of j.items as Note[]) {
        if (n.status === 'saved' && n.customer.name && offered.current.has(-n.id)) {
          offered.current.delete(-n.id); offered.current.add(n.id);
          void sendToCustomer(n.customer.name);
        }
      }
    } catch { /* offline */ }
  }, [lang, sendToCustomer]);
  useDataChanged(refresh);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    onNoteDone = (n) => {
      setSelected(n.id); void refresh();
      const line = n.questions.length ? n.questions[0].text
        : lang === 'en' ? `${n.customer.name}: ${n.fields.items.map((i) => i.item).join(', ')}, total ${rupees(n.total)}. Say "make the order".`
          : `${n.customer.name}: ${n.fields.items.map((i) => i.item).join(', ')}, kul ${rupees(n.total)}. "Order bana do" boliye.`;
      void speak(line);
    };
    const pick = (e: Event) => { const h = String((e as CustomEvent).detail?.hint || ''); if (h) setHint(h); };
    window.addEventListener('zubaan:voice-note-pick', pick);
    return () => { subs.delete(f); onNoteDone = null; window.removeEventListener('zubaan:voice-note-pick', pick); };
  }, [refresh, speak, lang]);

  const add = async (files: File[]) => {
    setMsg('');
    if (!files.length) return;
    const err = await uploadVoiceNotes(files, hint.trim());
    if (err) setMsg(err);
  };
  const note = notes.find((n) => n.id === selected) || notes.find((n) => n.status === 'needs_you' || n.status === 'ready') || null;

  const post = async (path: string, body: any) => {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, app_lang: lang }) });
    return { ok: r.ok, j: await r.json().catch(() => null) };
  };
  const sendAnswer = async () => {
    if (!note || !note.questions.length || !answer.trim()) return;
    const { ok, j } = await post(`/api/voice-notes/${note.id}/answer`, { field: note.questions[0].field, text: answer });
    setAnswer('');
    if (!ok) { setMsg(String(j?.message || '')); return; }
    setMsg(''); await refresh();
    const next = j?.note?.questions?.[0]?.text;
    if (next) void speak(next);
  };
  const propose = async () => {
    if (!note) return;
    const { ok, j } = await post(`/api/voice-notes/${note.id}/propose`, {});
    if (!ok) { setMsg(String(j?.message || '')); if (j?.next_step) void speak(j.next_step); return; }
    offered.current.add(-note.id);
    await refresh();
    await presentProposal(j.proposal);
  };
  const skip = async () => { if (note) { await post(`/api/voice-notes/${note.id}/skip`, {}); await refresh(); } };

  const field = (label: string, value: React.ReactNode, st: string, key: string) => (
    <div data-testid="vn-field" data-field={key} data-status={st} className="flex items-baseline gap-2 text-sm">
      <span className="w-24 shrink-0 text-zinc-500">{label}</span>
      <span className="min-w-0 flex-1 text-zinc-100">{value ?? '—'}</span>
      {st !== 'missing' && <Chip tone={st === 'heard' ? 'ok' : 'wait'}>{st === 'heard' ? tx('Suna') : tx('Jaanch lijiye')}</Chip>}
    </div>
  );
  const per = (p: string) => (p === 'each' ? tx('har piece') : p === 'total' ? tx('kul') : '');

  return (
    <div className="zb-page" data-testid="vn-page">
      <PageHead
        title={tx('Voice Note Order')}
        sub={tx('Grahak ka voice note daaliye; Zubaan use draft order banati hai.')}
        actions={<>
          <label className="sr-only" htmlFor="vn-hint">{tx('Kisne bheja? naam ya phone')}</label>
          <input id="vn-hint" data-voice="vn-hint" className="zb-btn w-48" value={hint} placeholder={tx('Kisne bheja? naam ya phone')} onChange={(e) => setHint(e.target.value)} />
          <button type="button" data-voice="vn-pick" className="zb-btn zb-btn-primary" onClick={() => input.current?.click()}>{tx('Voice note chuniye')}</button>
          <input ref={input} type="file" multiple accept={VOICE_NOTE_ACCEPT} className="hidden" data-testid="vn-input" data-voice="vn-file"
            onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; void add(fs); }} />
        </>}
      />
      <Metrics testid="vn-metrics" items={[
        { label: tx('Note'), value: notes.length + locals.length, testid: 'vn-metric-notes' },
        { label: tx('Aapka kaam'), value: counts.needs_you || 0, tone: counts.needs_you ? 'wait' : undefined, testid: 'vn-metric-needs' },
        { label: tx('Pakka karne ko taiyaar'), value: counts.ready || 0, tone: counts.ready ? 'ok' : undefined, testid: 'vn-metric-ready' },
        { label: tx('Save hua'), value: counts.saved || 0, testid: 'vn-metric-saved' },
      ]} />

      <div
        className={`mt-3 rounded-lg border border-dashed px-3 py-2 text-xs ${drag ? 'border-sky-400 text-sky-200' : 'border-zinc-700 text-zinc-500'}`}
        data-testid="vn-drop"
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void add(Array.from(e.dataTransfer.files || [])); }}
      >
        {tx('Voice note yahan chhodiye')} · .ogg .opus .m4a .mp3 .wav .webm · 10 MB · 5 min · {tx('Audio save nahi hota; sirf likha hua aur fingerprint rakha jaata hai.')}
      </div>
      {msg && <div className="mt-2 text-sm text-amber-200" data-testid="vn-error">{msg}</div>}

      {!notes.length && !locals.length ? (
        <Empty testid="vn-empty">{tx('Abhi koi voice note nahi. "voice note check karo" boliye, ya file yahan chhodiye.')}</Empty>
      ) : (
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ul className="space-y-1" data-testid="vn-queue">
            {locals.map((l) => (
              <li key={l.key} data-testid="vn-row" data-status={l.status} className="flex items-center gap-2 rounded border border-zinc-800 px-2 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <Chip tone={tone(l.status)}>{tx(STATUS[l.status])}</Chip>
                {l.status === 'processing' && l.progress && <span className="text-xs text-zinc-400" data-testid="vn-progress">{l.progress}</span>}
                {l.status === 'processing' && l.pid
                  && <button type="button" data-voice="vn-cancel" className="zb-btn" onClick={() => void fetch(`/api/voice-notes/progress/${l.pid}/cancel`, { method: 'POST' })}>{tx('Radd Karo')}</button>}
                {l.status === 'failed' && l.duplicateOf == null && voiceNoteMime(l.name, l.file.type) && l.file.size <= VOICE_NOTE_MAX_BYTES
                  && <button type="button" data-voice="vn-retry" className="zb-btn" onClick={() => void sendOne(l)}>{tx('Phir try karo')}</button>}
                {l.status === 'failed' && <span className={`text-xs ${l.duplicateOf != null ? 'text-sky-300' : 'text-amber-200'}`} data-testid={l.duplicateOf != null ? 'vn-duplicate' : 'vn-row-error'}>{l.error}</span>}
              </li>
            ))}
            {notes.map((n) => (
              <li key={n.id}>
                <button type="button" data-voice="vn-open" data-testid="vn-row" data-status={n.status} aria-pressed={note?.id === n.id}
                  className={`flex w-full items-center gap-2 rounded border px-2 py-1.5 text-left text-sm ${note?.id === n.id ? 'border-sky-500' : 'border-zinc-800'}`}
                  onClick={() => setSelected(n.id)}>
                  <span className="min-w-0 flex-1 truncate">{n.customer.name || n.file_name}</span>
                  {n.total != null && <span className="text-zinc-400">{rupees(n.total)}</span>}
                  <Chip tone={tone(n.status)}>{tx(STATUS[n.status])}</Chip>
                </button>
              </li>
            ))}
          </ul>

          {note && (
            <section className="rounded-lg border border-zinc-800 p-3" data-testid="vn-card" data-note-id={note.id} data-status={note.status}>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase text-zinc-500">{note.language || '—'}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-zinc-500">{note.file_name} · {note.sha_short}</span>
                <button type="button" data-voice="vn-transcript-toggle" aria-expanded={showText} className="zb-btn" onClick={() => setShowText((v) => !v)}>{tx('Baat dikhao')}</button>
              </div>
              {showText && (
                <div className="mt-2 space-y-1 text-sm" data-testid="vn-transcript">
                  <div><span className="text-zinc-500">{tx('Asli baat')}: </span>{note.transcript}</div>
                  <div><span className="text-zinc-500">{tx('Anuvaad')}: </span>{note.translation}</div>
                </div>
              )}
              <div className="mt-2 space-y-1">
                <div data-testid="vn-customer">
                  {field(tx('Grahak'), note.customer.name ? <>{note.customer.name}{note.customer.step === 'new' && <span className="text-xs text-zinc-500"> · {tx('naya grahak')}</span>}</> : null,
                    note.customer.name ? (note.customer.step === 'new' || note.fields.customer_name.status === 'guessed' ? 'guessed' : 'heard') : 'missing', 'customer')}
                </div>
                {note.fields.items.map((i, k) => (
                  <React.Fragment key={k}>{field(tx('Saamaan'), `${i.quantity ?? 1} × ${i.item}${i.spec ? `, ${i.spec}` : ''}${i.size ? `, ${i.size}` : ''}`, i.status, 'item')}</React.Fragment>
                ))}
                {!note.fields.items.length && field(tx('Saamaan'), null, 'missing', 'item')}
                {field(tx('Daam'), note.fields.price.value != null ? `${rupees(note.fields.price.value)} ${per(note.fields.price.per)}` : null, note.fields.price.status, 'price')}
                {field(tx('Kab tak'), note.fields.wanted_by ? `${note.fields.wanted_by}${note.fields.wanted_by_text.value ? ` (${note.fields.wanted_by_text.value})` : ''}` : note.fields.wanted_by_text.value, note.fields.wanted_by_text.status, 'date')}
                {field(tx('Kul'), note.total != null ? rupees(note.total) : null, note.total != null ? 'heard' : 'missing', 'total')}
              </div>
              {note.fields.unclear.length > 0 && (
                <div className="mt-2 text-xs text-amber-200" data-testid="vn-unclear">{tx('Saaf nahi suna')}: {note.fields.unclear.join(' · ')}</div>
              )}
              {note.past && (
                <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400" data-testid="vn-past">
                  <span>{tx('Pichla order')}: {note.past.item}</span>
                  {note.past.commitment_id > 0 && <button type="button" data-voice="vn-open-past" className="zb-btn"
                    onClick={() => openOrder(note.past!.commitment_id)}>{tx('Order kholo')}</button>}
                </div>
              )}
              {note.questions.length > 0 && (note.status === 'needs_you' || note.status === 'ready') && (
                <div className="mt-3 space-y-1">
                  <div className="text-sm text-amber-100" data-testid="vn-question" data-field={note.questions[0].field}>{note.questions[0].text}</div>
                  <div className="flex gap-2">
                    <label className="sr-only" htmlFor="vn-answer-input">{tx('Jawab')}</label>
                    <input id="vn-answer-input" data-voice="vn-answer-input" className="zb-btn min-w-0 flex-1" value={answer} placeholder={tx('Jawab')}
                      onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void sendAnswer(); }} />
                    <button type="button" data-voice="vn-answer" className="zb-btn" onClick={() => void sendAnswer()}>{tx('Jawab bhejo')}</button>
                  </div>
                </div>
              )}
              {(note.status === 'needs_you' || note.status === 'ready') && (
                <div className="mt-3 flex gap-2">
                  <button type="button" data-voice="vn-propose" className="zb-btn zb-btn-primary" disabled={note.status !== 'ready'} onClick={() => void propose()}>{tx('Order banao')}</button>
                  <button type="button" data-voice="vn-skip" className="zb-btn" onClick={() => void skip()}>{tx('Chhodo')}</button>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};

export default AwaazOrder;
