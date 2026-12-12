// client/modules/Baatcheet.tsx — Baatcheet Slip screen (Apni Bhasha, hi/en)
import React, { useEffect, useState, useCallback } from 'react';
import { ClipPlayer } from '../ui/ClipPlayer.js';
import { PageHead, Metrics, Empty, Chip, type Tone } from '../ui/Page';

interface SlipRow {
  commitment_id: number;
  customer_name: string;
  item: string | null;
  status: string;
  balance: number;
  total_amount: number;
  last_kind: string;
  last_text: string;
  last_actor: string;
  last_at: string;
  message_count: number;
}

interface SlipMessage {
  id: number;
  actor: string;
  kind: string;
  original_text: string;
  original_lang: string;
  text_hi: string;
  text_en: string;
  translation_method: string;
  audio_recording_id: number | null;
  event_id: number | null;
  created_at: string;
}

interface SlipRecording { id: number; sha256: string; actor: 'owner' | 'customer'; created_at: string; transcript: string | null; duration_ms: number | null }

interface SearchHit {
  slip_message_id: number;
  commitment_id: number;
  customer_name: string;
  item: string | null;
  actor: string;
  kind: string;
  matched_text: string;
  matched_lang: string;
  snippet: string;
  created_at: string;
}

const STR = {
  hi: {
    title: 'बातचीत',
    sub: 'हर ऑर्डर की एक पर्ची: ग्राहक का हर जवाब, खोज सकते हैं',
    mSlips: 'पर्चियाँ', mReplied: 'जवाब आए', mWaiting: 'जवाब का इंतज़ार', mDisputes: 'आपत्ति',
    item: 'सामान', lastMessage: 'आखिरी बात', when: 'कब', statusH: 'हाल', results: 'नतीजे', noHits: 'कुछ नहीं मिला। कोई और शब्द बोलिए।',
    status: { acknowledged: 'ग्राहक ने माना', disputed: 'आपत्ति', shared: 'जवाब का इंतज़ार', private_note: 'सिर्फ़ आपका नोट', delivered: 'दे दिया', draft: 'ड्राफ़्ट' } as Record<string, string>,
    searchPlaceholder: 'खोजें: नाम, शब्द, रकम…',
    search: 'खोजें',
    empty: 'अभी कोई पर्ची नहीं। ऑर्डर पक्का होते ही बनती है। बोलिए: "नया ऑर्डर"।',
    messages: 'संदेश',
    verify: 'timestamped record that supports a claim',
    original: 'मूल',
    translated: 'अनुवाद',
    automatic: 'अनुवाद (automatic)',
    noTranslation: 'अनुवाद उपलब्ध नहीं',
    back: '← सभी slips',
    customer: 'ग्राहक',
    lastReply: 'आखिरी जवाब',
    play: 'चलाएँ',
    pause: 'रोकें',
    heard: 'सुना गया:',
    ownerClip: 'आपकी आवाज़',
    customerClip: 'ग्राहक की आवाज़',
    otherClips: 'रिकॉर्डिंग',
    matchedIn: 'मिले:',
    openSlip: 'स्लिप खोलें',
    loading: 'लोड हो रहा है…',
    kindLabels: {
      order_summary: 'ऑर्डर सारांश', reply: 'जवाब', note: 'नोट',
      payment: 'पेमेंट', date_change: 'तारीख बदली', dispute: 'आपत्ति', system: 'सिस्टम',
    } as Record<string, string>,
    actorLabels: { owner: 'आप', customer: 'ग्राहक', system: 'सिस्टम' } as Record<string, string>,
  },
  en: {
    title: 'Customer Chats',
    sub: 'One slip per order: every customer reply, searchable',
    mSlips: 'Slips', mReplied: 'Replied', mWaiting: 'Waiting for reply', mDisputes: 'Objections',
    item: 'Item', lastMessage: 'Last message', when: 'When', statusH: 'Status', results: 'results', noHits: 'Nothing found. Try another word.',
    status: { acknowledged: 'Customer agreed', disputed: 'Objection', shared: 'Waiting for reply', private_note: 'Your note only', delivered: 'Delivered', draft: 'Draft' } as Record<string, string>,
    searchPlaceholder: 'Search: name, word, amount…',
    search: 'Search',
    empty: 'No slips yet. A slip starts when an order is saved. Say: "new order".',
    messages: 'messages',
    verify: 'timestamped record that supports a claim',
    original: 'Original',
    translated: 'Translation',
    automatic: 'Translation (automatic)',
    noTranslation: 'Translation not available',
    back: '← All slips',
    customer: 'Customer',
    lastReply: 'Last reply',
    play: 'Play',
    pause: 'Pause',
    heard: 'Heard:',
    ownerClip: 'Your voice',
    customerClip: 'Customer\'s voice',
    otherClips: 'Recordings',
    matchedIn: 'Matched in:',
    openSlip: 'Open slip',
    loading: 'Loading…',
    kindLabels: {
      order_summary: 'Order summary', reply: 'Reply', note: 'Note',
      payment: 'Payment', date_change: 'Date change', dispute: 'Dispute', system: 'System',
    } as Record<string, string>,
    actorLabels: { owner: 'You', customer: 'Customer', system: 'System' } as Record<string, string>,
  },
};

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export const Baatcheet: React.FC<{
  language?: string;
  focusCommitmentId?: number | null;
  onFocusHandled?: () => void;
  /** voice "play Meena's reply": this recording plays once the slip has loaded */
  playRecordingId?: number | null;
  onPlayHandled?: () => void;
}> = ({
  language = 'hi-IN',
  focusCommitmentId,
  onFocusHandled,
  playRecordingId,
  onPlayHandled,
}) => {
  const lang: 'hi' | 'en' = String(language).toLowerCase().startsWith('en') ? 'en' : 'hi';
  const s = STR[lang];

  const [slips, setSlips] = useState<SlipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [showOriginal, setShowOriginal] = useState<Record<number, boolean>>({});

  const loadSlips = useCallback(() => {
    setLoading(true);
    fetch('/api/slips?owner_id=1')
      .then((r) => r.json())
      .then((j) => setSlips(j.slips || []))
      .catch(() => setSlips([]))
      .finally(() => setLoading(false));
  }, []);

  const loadDetail = useCallback((id: number) => {
    setDetailLoading(true);
    fetch(`/api/slips/${id}?owner_id=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setDetail(j))
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
  }, []);

  useEffect(() => { loadSlips(); }, [loadSlips]);

  useEffect(() => {
    if (focusCommitmentId) {
      setSelected(focusCommitmentId);
      loadDetail(focusCommitmentId);
      onFocusHandled?.();
    }
  }, [focusCommitmentId, loadDetail, onFocusHandled]);

  useEffect(() => {
    if (selected != null) loadDetail(selected);
  }, [selected, loadDetail]);

  const doSearch = () => {
    const q = query.trim();
    if (!q) { setHits(null); return; }
    setSearching(true);
    fetch(`/api/slips/search?owner_id=1&q=${encodeURIComponent(q)}`)
      .then((r) => r.json())
      .then((j) => setHits(j.hits || []))
      .catch(() => setHits([]))
      .finally(() => setSearching(false));
  };

  const openHit = (h: SearchHit) => {
    setQuery('');
    setHits(null);
    setSelected(h.commitment_id);
  };

  const msgText = (m: SlipMessage): string => {
    const showOrig = showOriginal[m.id];
    if (showOrig) return m.original_text;
    const primary = lang === 'en' ? (m.text_en || m.text_hi) : (m.text_hi || m.text_en);
    return primary || m.original_text;
  };

  const recFor = (recId: number | null): SlipRecording | null => {
    if (!recId || !detail?.recordings) return null;
    return (detail.recordings as SlipRecording[]).find((r) => r.id === recId) || null;
  };
  const player = (rec: SlipRecording) => (
    <ClipPlayer
      key={rec.id}
      src={`/api/audio/${rec.sha256}`}
      recordingId={rec.id}
      durationMs={rec.duration_ms}
      transcript={rec.transcript}
      whoLabel={rec.actor === 'owner' ? s.ownerClip : s.customerClip}
      whenLabel={fmtTime(rec.created_at)}
      labels={{ play: s.play, pause: s.pause, heard: s.heard }}
      autoPlay={playRecordingId === rec.id}
      onAutoPlayed={onPlayHandled}
    />
  );

  // ── Slip detail view ──
  if (selected != null) {
    const comm = detail?.commitment;
    const messages: SlipMessage[] = detail?.messages || [];
    return (
      <div className="zb-page" data-voice="bc-slip-detail">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => { setSelected(null); setDetail(null); }}
            data-voice="bc-back"
            className="zb-back"
          >
            {s.back}
          </button>
        </div>
        {comm && <PageHead title={`${comm.customer_name}${comm.item ? ` · ${comm.item}` : ''}`} sub={s.status[comm.status] || ''} />}

        {detail?.verify && (
          <div className="text-xs font-mono text-gray-500 border border-zinc-800 rounded-lg px-3 py-2">
            {s.verify}{detail.verify.last_hash ? ` · hash ${String(detail.verify.last_hash).slice(0, 12)}… v${detail.verify.last_version}` : ''}
          </div>
        )}

        {detailLoading && <p className="text-xs text-gray-500">{s.loading}</p>}

        <div className="space-y-3">
          {messages.map((m) => {
            const isCustomer = m.actor === 'customer';
            const orig = showOriginal[m.id];
            const otherText = orig
              ? (lang === 'en' ? (m.text_en || '') : (m.text_hi || ''))
              : (lang === 'en' ? (m.text_hi || '') : (m.text_en || ''));
            const rec = recFor(m.audio_recording_id);
            return (
              <div key={m.id} className={`flex ${isCustomer ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${isCustomer ? 'bg-[#0f3460] text-white' : 'bg-zinc-800 text-gray-100'}`}>
                  <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-gray-400 mb-1">
                    <span>{s.actorLabels[m.actor] || m.actor}</span>
                    <span>·</span>
                    <span>{s.kindLabels[m.kind] || m.kind}</span>
                    <span>·</span>
                    <span>{fmtTime(m.created_at)}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{msgText(m)}</p>
                  {m.translation_method === 'llm' && !orig && (
                    <p className="text-xs text-amber-400/80 mt-1">{s.automatic}</p>
                  )}
                  {orig && otherText && (
                    <p className="text-xs text-gray-400 mt-1 border-t border-white/10 pt-1">{otherText}</p>
                  )}
                  {!orig && !otherText && m.translation_method === 'none' && m.original_lang !== (lang === 'en' ? 'en' : 'hi') && (
                    <p className="text-xs text-gray-500 mt-1">{s.noTranslation}</p>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      onClick={() => setShowOriginal((p) => ({ ...p, [m.id]: !p[m.id] }))}
                      data-voice="bc-msg-lang"
                      data-msg-id={m.id}
                      className="text-xs px-2 py-0.5 rounded bg-black/30 text-gray-300 hover:text-white"
                    >
                      {orig ? `${s.translated} ⇄` : `${s.original} ⇄`}
                    </button>
                  </div>
                  {rec && player(rec)}
                </div>
              </div>
            );
          })}
          {(() => {
            // clips of this order not attached to a message (older replies): listed so none is hidden
            const linked = new Set(messages.map((m) => m.audio_recording_id).filter(Boolean));
            const rest = ((detail?.recordings || []) as SlipRecording[]).filter((r) => !linked.has(r.id));
            if (!rest.length) return null;
            return (
              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 px-4 py-3" data-testid="bc-other-clips">
                <div className="text-xs uppercase tracking-wide text-gray-400">{s.otherClips}</div>
                {rest.map((r) => player(r))}
              </div>
            );
          })()}
          {!detailLoading && messages.length === 0 && (
            <p className="text-xs text-gray-500 text-center py-6">{s.empty}</p>
          )}
        </div>
      </div>
    );
  }

  // ── List view ──
  const statusOf = (st: string): { label: string; tone: Tone } => {
    const t = s.status[st] || s.status.private_note;
    return { label: t, tone: st === 'acknowledged' || st === 'delivered' ? 'ok' : st === 'disputed' ? 'bad' : st === 'shared' ? 'wait' : undefined };
  };
  const replied = slips.filter((r) => r.status === 'acknowledged' || r.status === 'disputed' || r.status === 'delivered').length;
  const waiting = slips.filter((r) => r.status === 'shared').length;
  const disputes = slips.filter((r) => r.status === 'disputed').length;
  return (
    <div className="zb-page" data-voice="bc-slip-list" data-testid="baatcheet-page">
      <PageHead title={s.title} sub={s.sub} />
      <Metrics testid="bc-metrics" items={[
        { label: s.mSlips, value: slips.length },
        { label: s.mReplied, value: replied, tone: replied ? 'ok' : undefined },
        { label: s.mWaiting, value: waiting, tone: waiting ? 'wait' : undefined },
        { label: s.mDisputes, value: disputes, tone: disputes ? 'bad' : undefined },
      ]} />

      <div className="zb-form">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }}
          placeholder={s.searchPlaceholder}
          data-voice="bc-search"
        />
        <button onClick={doSearch} data-voice="bc-search" className="zb-btn">{searching ? '…' : s.search}</button>
      </div>

      {hits !== null && (
        <>
          <h3 className="zb-section">{hits.length} {s.results}</h3>
          {hits.length === 0 ? <Empty>{s.noHits}</Empty> : (
            <div className="zb-compact" style={{ display: 'flex' }} data-testid="bc-hits">
              {hits.map((h) => (
                <button key={h.slip_message_id} type="button" onClick={() => openHit(h)} data-voice="bc-open-slip" className="zb-crow">
                  <span className="zb-c1"><span className="font-medium">{h.customer_name}</span>{h.item ? <span className="text-gray-400"> · {h.item}</span> : null}</span>
                  <span className="zb-c2 text-gray-400 text-xs">{fmtTime(h.created_at)}</span>
                  <span className="zb-c3" style={{ gridColumn: '1 / -1' }}>{h.snippet} <span className="text-gray-500">· {s.kindLabels[h.kind] || h.kind}</span></span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {hits === null && (loading ? <Empty>{s.loading}</Empty> : slips.length === 0 ? <Empty testid="bc-empty">{s.empty}</Empty> : (
        <>
          <div className="zb-table-wrap zb-wide">
            <table className="zb-table" data-testid="bc-table">
              <thead><tr><th>{s.customer}</th><th>{s.item}</th><th>{s.lastMessage}</th><th>{s.when}</th><th>{s.statusH}</th></tr></thead>
              <tbody>
                {slips.map((row) => {
                  const st = statusOf(row.status);
                  return (
                    <tr key={row.commitment_id} className="zb-click" data-voice="bc-open-slip" data-testid="bc-row" onClick={() => setSelected(row.commitment_id)}>
                      <td className="font-medium text-white">{row.customer_name}</td>
                      <td className="text-gray-400">{row.item || '—'}</td>
                      <td className="zb-wrap"><span className="text-gray-500">{s.actorLabels[row.last_actor] || row.last_actor}: </span><span className="line-clamp-1">{row.last_text}</span></td>
                      <td className="text-gray-400">{fmtTime(row.last_at)}</td>
                      <td><Chip tone={st.tone}>{st.label}</Chip></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="zb-compact">
            {slips.map((row) => {
              const st = statusOf(row.status);
              return (
                <button key={row.commitment_id} type="button" onClick={() => setSelected(row.commitment_id)} data-voice="bc-open-slip" className="zb-crow">
                  <span className="zb-c1"><span className="font-medium">{row.customer_name}</span>{row.item ? <span className="text-gray-400"> · {row.item}</span> : null}</span>
                  <span className="zb-c2"><Chip tone={st.tone}>{st.label}</Chip></span>
                  <span className="zb-c3">{row.last_text}</span>
                  <span className="zb-c4 text-gray-400">{fmtTime(row.last_at)}</span>
                </button>
              );
            })}
          </div>
        </>
      ))}
    </div>
  );
};
