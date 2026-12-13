import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Icon } from '../ui/Icon';
import { tx, getUiLang, orderStatusUi, linkCardText, linkBaseKind, linkBaseNote } from '@zubaan/shared';

interface CommitmentDetailProps {
  commitmentId: number;
  onBack: () => void;
  publicBaseUrl?: string;
  onOpenSettings?: () => void;
  onNavigate?: (screen: string) => void;
}

export const CommitmentDetail: React.FC<CommitmentDetailProps> = ({
  commitmentId,
  onBack,
  publicBaseUrl,
  onOpenSettings,
  onNavigate,
}) => {
  const [commitment, setCommitment] = useState<any | null>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [verifyStatus, setVerifyStatus] = useState<string | null>(null);
  const [verifyOk, setVerifyOk] = useState(false);
  const [showHashDetails, setShowHashDetails] = useState(false);
  const [verifyDetails, setVerifyDetails] = useState<any | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [copyBlocked, setCopyBlocked] = useState(false);
  const [regeneratingLink, setRegeneratingLink] = useState(false);
  const [regenerateSuccess, setRegenerateSuccess] = useState(false);
  const [newPartName, setNewPartName] = useState('');
  const [linkingPart, setLinkingPart] = useState(false);

  // Regenerate Link handler
  const handleRegenerateLink = async () => {
    setRegeneratingLink(true);
    try {
      const res = await fetch(`/api/commitments/${commitmentId}/regenerate-link`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.ok && data.link) {
        setCommitment((prev: any) => prev ? { ...prev, link: data.link, wa_link: data.wa_link } : prev);
        setRegenerateSuccess(true);
        setTimeout(() => setRegenerateSuccess(false), 3000);
      }
    } catch (e) {
      console.error('Failed to regenerate link:', e);
    } finally {
      setRegeneratingLink(false);
    }
  };

  // Link Part handler
  const handleLinkPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartName.trim()) return;
    setLinkingPart(true);
    try {
      const res = await fetch(`/api/commitments/${commitmentId}/dependencies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newPartName.trim() }),
      });
      if (res.ok) {
        setNewPartName('');
        fetchCommitmentData();
      }
    } catch (err) {
      console.error('Failed to link part:', err);
    } finally {
      setLinkingPart(false);
    }
  };
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [slip, setSlip] = useState<{ messages: any[]; recordings: any[] }>({ messages: [], recordings: [] });
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const fetchCommitmentData = useCallback(() => {
    Promise.all([
      fetch(`/api/commitments/${commitmentId}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/commitments/${commitmentId}/events`).then((r) => (r.ok ? r.json() : [])),
      // the order's slip: date changes and the owner's / customer's clips (read only)
      fetch(`/api/slips/${commitmentId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([c, evs, sl]) => {
        if (c) setCommitment(c);
        if (evs) setEvents(evs);
        setSlip(sl ? { messages: sl.messages || [], recordings: sl.recordings || [] } : { messages: [], recordings: [] });
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to fetch commitment detail:', err);
        setLoading(false);
      });
  }, [commitmentId]);

  useEffect(() => {
    fetchCommitmentData();

    // Listen to Server-Sent Events for live customer response updates
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/stream');
      es.addEventListener('data.changed', () => {
        fetchCommitmentData();
      });
    } catch { }

    const handleLocalDataChange = () => fetchCommitmentData();
    window.addEventListener('data.changed', handleLocalDataChange);

    return () => {
      es?.close();
      window.removeEventListener('data.changed', handleLocalDataChange);
    };
  }, [fetchCommitmentData]);

  // Verification
  const runVerify = async () => {
    try {
      const res = await fetch(`/api/commitments/${commitmentId}/verify`);
      const data = await res.json();
      setVerifyDetails(data);
      // the chain (every saved row and fingerprint) and, for each voice clip, the file read again
      const clips: any[] = Array.isArray(data.clips) ? data.clips : [];
      const chainOk = data.valid === true;
      const clipsOk = data.clips_ok !== false;
      const parts = [chainOk ? tx('Record ki jaanch theek') : tx('Record ki jaanch fail')];
      if (clips.length) parts.push(clipsOk ? tx('Awaaz ki clip apne fingerprint se milti hai') : clips.some((c) => !c.found) ? tx('Awaaz ki clip ki file nahi mili') : tx('Awaaz ki clip save hone ke baad badli gayi'));
      setVerifyOk(chainOk && clipsOk);
      setVerifyStatus(parts.join(' · '));
    } catch {
      setVerifyOk(false);
      setVerifyStatus(tx('Record ki jaanch fail'));
    }
  };

  // Copy link handler
  const handleCopyLink = async () => {
    if (!commitment?.link) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(commitment.link);
        setLinkCopied(true);
        setLinkSent(true);
        setCopyBlocked(false);
        setTimeout(() => setLinkCopied(false), 3000);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      setCopyBlocked(true);
    }
  };

  // WhatsApp open handler
  const handleOpenWhatsApp = () => {
    if (!commitment?.wa_link) return;
    setLinkSent(true);
    window.open(commitment.wa_link, '_blank', 'noopener,noreferrer');
  };

  // Format date helper
  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return tx('Abhi tak koi jawab nahi');
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const ul = getUiLang();
      return d.toLocaleDateString(ul === 'en' ? 'en-IN' : `${ul}-IN`, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  // Format time helper
  const formatTime = (dateStr?: string | null) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
    } catch {
      return '';
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-gray-400 font-mono text-xs animate-pulse">
        {tx("Order details load ho rahe hain...")}
      </div>
    );
  }

  if (!commitment) {
    return (
      <div className="p-6 bg-[#16213e] rounded-xl border border-red-500/40 text-red-300 text-sm">
        <p className="mb-4">{tx("Order record nahi mila.")}</p>
        <button
          onClick={onBack}
          data-voice="pl-detail-back"
          className="px-3 py-1.5 bg-gray-800 text-white rounded text-xs"
        >
          {tx("← Wapas jao (Peeche Jao)")}
        </button>
      </div>
    );
  }

  // The status as one quiet line (dot colour + text in the app language)
  const lang = getUiLang();
  const statusLine = commitment.status === 'acknowledged'
    ? { dot: 'bg-teal-400', text: orderStatusUi(lang, 'confirmed') }
    : commitment.status === 'disputed'
    ? { dot: 'bg-rose-400', text: orderStatusUi(lang, 'disputed') }
    : commitment.status === 'private_note'
    ? { dot: 'bg-gray-500', text: orderStatusUi(lang, 'notSent') }
    : { dot: 'bg-amber-400', text: orderStatusUi(lang, 'waiting') };
  const isLocalhostLink = commitment.link?.includes('localhost') || commitment.link?.includes('127.0.0.1');

  // One chronological list: chain events + date changes from the slip; the created row carries the owner's statement
  type TlRow = { key: string; kind: string; at: string; title: string; sub: string; time: string; tone: 'ok' | 'wait' | 'bad' | 'plain'; audio?: string; audioKey: string; who?: string };
  const enUi = getUiLang() === 'en';
  const money = (n: unknown) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
  const ownerClip = slip.recordings.find((r: any) => r.actor === 'owner');
  const whenOf = (iso: string) => `${formatDate(iso)} ${formatTime(iso)}`;
  const timelineRows: TlRow[] = [
    ...events.map((ev: any): TlRow => {
      let p: any = {};
      try { p = JSON.parse(ev.payload_json || '{}'); } catch { /* a plain row */ }
      const base = { key: `e${ev.id}`, kind: String(ev.type), at: String(ev.created_at), time: whenOf(ev.created_at), audioKey: `e${ev.id}`, who: String(ev.actor || '') };
      const customerAudio = ev.audio_sha256 ? `/api/audio/${ev.audio_sha256}` : undefined;
      if (ev.type === 'created') {
        const sub = `${tx('Kul Rakam (Total)')} ${money(p.total_amount ?? commitment.total_amount)} · ${tx('Advance')} ${money(p.advance_paid ?? commitment.advance_paid)}`;
        return { ...base, title: tx('Order bana'), sub, tone: 'plain', audio: ownerClip ? `/api/audio/${ownerClip.sha256}` : undefined, audioKey: 'owner', who: 'owner' };
      }
      if (ev.type === 'shared') return { ...base, title: tx('Customer ko link bheja gaya'), sub: tx('Grahak ke jawab ka intezaar'), tone: 'wait' };
      if (ev.type === 'acknowledged') return { ...base, title: tx('Customer ne maana'), sub: String(p.note || ''), tone: 'ok', audio: customerAudio, who: 'customer' };
      if (ev.type === 'payment') return { ...base, title: tx('Payment mili'), sub: p.amount != null ? money(p.amount) : '', tone: 'ok' };
      if (ev.type === 'disputed') return { ...base, title: tx('Vivaad darj hua'), sub: String(p.note || p.dispute_note || ''), tone: 'bad', audio: customerAudio, who: 'customer' };
      return { ...base, title: tx(String(ev.type)), sub: '', tone: 'plain' };
    }),
    ...slip.messages.filter((m: any) => m.kind === 'date_change').map((m: any): TlRow => ({
      key: `m${m.id}`, kind: 'date_change', at: String(m.created_at), time: whenOf(m.created_at),
      title: tx('Tareekh badli'), sub: String((enUi ? m.text_en : m.text_hi) || m.original_text || ''), tone: 'wait', audioKey: `m${m.id}`,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12 animate-fadeIn" data-voice="commitment-detail-screen">
      {/* Back to the ledger (the page's only back) */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          data-voice="pl-detail-back"
          className="zb-back"
        >
          {tx("← Wapas Ledger (Peeche Jao)")}
        </button>
        <span className="text-xs font-mono text-gray-500">{tx("Order #")}{commitment.id}</span>
      </div>

      {/* Main Order Card: 24px padding (16px on phone), 24px between rows, 8px label → value, one divider */}
      <div className="flex flex-col gap-6 bg-[#141414] border border-[#262626] rounded-xl p-4 sm:p-6 shadow-xl" data-testid="order-card">
        {/* Header: customer and item (the status is the one line at the bottom) */}
        <div className="pb-6 border-b border-[#262626]">
          <span className="text-xs text-gray-400 uppercase tracking-wider block">{tx("Grahak ka record")}</span>
          <h1 className="text-3xl font-light text-white tracking-tight mt-2 break-words">
            {commitment.customer_name || 'Grahak'}
          </h1>
          <p className="text-sm text-gray-400 mt-2">
            {tx("Item:")}{' '}<span className="text-gray-200 font-medium">{commitment.item || 'Order'}</span>
          </p>
        </div>

        {/* Figures and dates: clear columns, one column on a phone */}
        <div className="grid grid-cols-1 gap-6 sm:[grid-template-columns:repeat(auto-fit,minmax(9rem,1fr))]" data-testid="order-figures">
          <div>
            <span className="text-xs text-gray-400 block">{tx("Kul Rakam (Total)")}</span>
            <span className="text-2xl font-light text-white mt-2 block">
              ₹{(commitment.total_amount ?? 0).toLocaleString('en-IN')}
            </span>
          </div>
          <div>
            <span className="text-xs text-gray-400 block">{tx("Advance Mili")}</span>
            <span className="text-2xl font-light text-emerald-400 mt-2 block">
              ₹{(commitment.advance_paid ?? 0).toLocaleString('en-IN')}
            </span>
          </div>
          <div>
            <span className="text-xs text-gray-400 block">{tx("Baaqi Rakam (Balance)")}</span>
            <span className="text-2xl font-medium text-amber-400 mt-2 block">
              ₹{(commitment.balance ?? 0).toLocaleString('en-IN')}
            </span>
          </div>
          <div data-testid="order-dates">
            <span className="text-xs text-gray-400 block break-words">{tx("Delivery / payment ki tareekh")}</span>
            <span className="text-sm text-gray-200 mt-2 block whitespace-nowrap">
              {tx("Tareekh:")}{' '}{(commitment.payment_due_date || commitment.delivery_date) ? formatDate(commitment.payment_due_date || commitment.delivery_date) : tx("Tareekh tay nahi")}
            </span>
            <span className="text-sm text-gray-500 mt-1 block">
              {tx("Banaya:")}{' '}<span className="whitespace-nowrap">{formatDate(commitment.created_at)}</span>{formatTime(commitment.created_at) ? <>, <span className="whitespace-nowrap">{formatTime(commitment.created_at)}</span></> : ''}
            </span>
          </div>
        </div>

        {/* Customer link: no inner box, no badge */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-xs uppercase text-gray-400 tracking-wider">
              {linkCardText('linkTitle', getUiLang())}
            </span>
            <span className={`text-xs ${linkSent ? 'text-emerald-400' : 'text-gray-500'}`}>
              {linkSent ? linkCardText('sent', getUiLang()) : linkCardText('notSent', getUiLang())}
            </span>
          </div>

          <p className="mt-2 text-xs font-mono text-gray-300 break-all select-all">
            {commitment.link || linkCardText('making', getUiLang())}
          </p>

          {commitment.link && !isLocalhostLink && (
            <p className={`mt-2 text-xs ${linkBaseKind(commitment.link) === 'share' ? 'text-emerald-300' : 'text-amber-400'}`} data-testid="link-base-note">{linkBaseNote(commitment.link, getUiLang())}</p>
          )}
          {isLocalhostLink && (
            <div className="mt-2 text-xs text-amber-400 flex flex-wrap items-center justify-between gap-2">
              <span>{linkBaseNote(commitment.link, getUiLang())}</span>
              {onOpenSettings && (
                <button
                  onClick={onOpenSettings}
                  data-voice="nav-settings"
                  className="underline text-amber-300 hover:text-white"
                >
                  {tx("Public URL set karein")}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 mt-4">
            <button
              onClick={handleCopyLink}
              data-voice="pl-copy-link"
              className="px-3.5 py-1.5 bg-[#2a2a2a] hover:bg-[#333333] text-white text-xs rounded flex items-center gap-1.5 transition"
            >
              {linkCopied ? linkCardText('copied', getUiLang()) : linkCardText('copy', getUiLang())}
            </button>

            <button
              onClick={handleOpenWhatsApp}
              data-voice="pl-whatsapp"
              className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium rounded flex items-center gap-1.5 transition"
            >
              {linkCardText('whatsapp', getUiLang())} ({commitment.customer_name})
            </button>

            <button
              onClick={handleRegenerateLink}
              disabled={regeneratingLink}
              data-voice="pl-regenerate-link"
              className="px-3.5 py-1.5 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-zinc-300 text-xs rounded flex items-center gap-1.5 transition border border-[#333333]"
            >
              {regenerateSuccess ? tx('Naya link ban gaya') : regeneratingLink ? tx('Link ban raha hai...') : tx('Naya link banayein')}
            </button>

            {copyBlocked && (
              <button
                onClick={handleCopyLink}
                data-voice="pl-copy-link"
                className="px-3 py-1 bg-amber-500 text-black text-xs font-bold rounded animate-pulse"
              >
                {tx("Pulsing: Yahan tap karke link copy karein")}
              </button>
            )}
          </div>
        </div>

        {/* The one quiet status line: a dot + text in the app language; no badge, no border */}
        <p className="flex items-center gap-2 text-sm text-gray-300" data-testid="order-status-line" data-status={commitment.status}>
          <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${statusLine.dot}`} />
          <span>{statusLine.text}</span>
        </p>
      </div>

      {/* Verification Card (Step 4) */}
      <div className="bg-[#141414] border border-[#262626] rounded-xl p-4 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">{tx("Record ki jaanch")}</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {tx("Har badlav aur awaaz ek hash chain se judi hai; chhed-chhaad pakdi jaati hai.")}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={runVerify}
              data-voice="pl-verify"
              className="px-4 py-2 bg-white text-black hover:bg-gray-200 text-xs font-medium rounded shadow transition"
            >
              {tx("Record jaancho")}
            </button>
          </div>
        </div>

        {/* Verification Result (One simple line) */}
        {verifyStatus && (
          <div className="mt-4 pt-3 border-t border-[#262626] flex items-center justify-between">
            <div className="flex items-center gap-2" data-testid="verify-result">
              <span className={`text-sm ${verifyOk ? 'text-emerald-400' : 'text-rose-400'}`} aria-hidden="true">
                {verifyOk ? '✓' : '✗'}
              </span>
              <span className="text-sm font-medium text-white">{verifyStatus}</span>
            </div>
            <button
              onClick={() => setShowHashDetails(!showHashDetails)}
              data-voice="pl-toggle-hash"
              className="text-xs font-mono text-gray-400 hover:text-white underline"
            >
              {showHashDetails ? tx('Details chhupao') : tx('Hash details dikhao')}
            </button>
          </div>
        )}

        {/* Cryptographic hash details (Only shown if toggled) */}
        {showHashDetails && verifyDetails && (
          <div className="mt-4 p-4 rounded bg-[#0d0d0d] border border-[#2a2a2a] text-xs font-mono space-y-2 text-gray-300">
            <div className="flex justify-between text-gray-500 border-b border-[#222] pb-2">
              <span>{tx("Chain Status:")}{' '}{verifyDetails.valid ? 'VALID' : 'BROKEN'}</span>
              <span>{tx("Events in chain:")}{' '}{events.length}</span>
            </div>
            {events.map((ev) => (
              <div key={ev.id} className="py-1 border-b border-[#1c1c1c] last:border-0">
                <span className="text-gray-400">v{ev.version} [{ev.type}]: </span>
                <span className="text-emerald-400">{ev.hash?.slice(0, 20)}...</span>
              </div>
            ))}
            {((verifyDetails.clips || []) as any[]).map((c) => (
              <div key={`clip${c.recording_id}`} className="py-1 border-b border-[#1c1c1c] last:border-0" data-testid="verify-clip">
                <span className="text-gray-400">{c.actor === 'customer' ? tx('Grahak ki awaaz') : tx('Aapki awaaz')} (SHA-256): </span>
                <span className={c.matches ? 'text-emerald-400' : 'text-rose-400'}>{String(c.sha256).slice(0, 20)}... {c.matches ? '✓' : c.found ? '✗' : tx('file nahi mili')}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Connected Items Card */}
      <div className="bg-[#141414] border border-[#262626] rounded-xl p-4 sm:p-6 shadow-lg space-y-4">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-sm font-semibold text-white">{tx("Jude Huye Module (Connected Items)")}</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {tx("Is order se judi specs, parts, dispute, aur service history.")}
            </p>
          </div>
        </div>

        {/* 1. Spec row (hidden if empty) */}
        {commitment?.connected_specs && commitment.connected_specs.length > 0 && (
          <div className="p-3 bg-[#1A1A1A] border border-[#2F2F2F] rounded-lg flex justify-between items-center text-xs">
            <div>
              <span className="font-medium text-white">{tx("Design Spec:")}</span>
              <span className="text-zinc-300 ml-1.5">{commitment.connected_specs[0].title || 'Spec'}</span>
              <span className="text-zinc-500 ml-1.5 font-mono">
                {tx("(Rev")}{' '}{commitment.connected_specs[0].current_revision || 1} • {commitment.connected_specs[0].status})
              </span>
            </div>
            <button
              onClick={() => onNavigate?.('visual-promise')}
              data-voice="pl-open-spec"
              className="px-3 py-1 bg-[#262626] hover:bg-[#333333] text-zinc-200 rounded font-medium text-xs transition"
            >
              {tx("VisualPromise Kholo →")}
            </button>
          </div>
        )}

        {/* 2. Dependencies & Delays row (hidden if empty) */}
        {commitment?.connected_dependencies && commitment.connected_dependencies.length > 0 && (
          <div className="p-3 bg-[#1A1A1A] border border-[#2F2F2F] rounded-lg flex justify-between items-center text-xs">
            <div>
              <span className="font-medium text-white">{tx("Parts & Dependencies:")}</span>
              <span className="text-zinc-300 ml-1.5">
                {commitment.connected_dependencies.map((d: any) => d.name).join(', ')}
              </span>
              {commitment.connected_dependencies.some((d: any) => d.status === 'delayed') ? (
                <span className="text-rose-400 font-medium ml-1.5">
                  ({commitment.connected_dependencies.filter((d: any) => d.status === 'delayed').length} part delayed)
                </span>
              ) : (
                <span className="text-emerald-400 font-mono ml-1.5">{tx("(Schedule par)")}</span>
              )}
            </div>
            <button
              onClick={() => onNavigate?.('chainmind')}
              data-voice="pl-open-dependencies"
              className="px-3 py-1 bg-[#262626] hover:bg-[#333333] text-zinc-200 rounded font-medium text-xs transition"
            >
              {tx("ChainMind Kholo →")}
            </button>
          </div>
        )}

        {/* 3. Dispute row (hidden if empty) */}
        {commitment?.connected_dispute && commitment.connected_dispute.status === 'open' && (
          <div className="p-3 bg-red-950/30 border border-red-500/40 rounded-lg flex justify-between items-center text-xs">
            <div>
              <span className="font-bold text-rose-400">{tx("Active Dispute / Version Conflict:")}</span>
              <span className="text-zinc-300 ml-1.5">{tx("Grahak ne sharton par aapti darj ki hai.")}</span>
            </div>
            <button
              onClick={() => onNavigate?.('dispute-twin')}
              data-voice="pl-open-dispute"
              className="px-3 py-1 bg-red-900/50 hover:bg-red-800/70 text-rose-200 rounded font-medium text-xs transition"
            >
              {tx("DisputeTwin Kholo →")}
            </button>
          </div>
        )}

        {/* 4. Service entries row (hidden if empty) */}
        {commitment?.connected_service_entries && commitment.connected_service_entries.length > 0 && (
          <div className="p-3 bg-[#1A1A1A] border border-[#2F2F2F] rounded-lg flex justify-between items-center text-xs">
            <div>
              <span className="font-medium text-white">{tx("Past Service History:")}</span>
              <span className="text-zinc-300 ml-1.5">
                {commitment.connected_service_entries.length} entries (Last: {commitment.connected_service_entries[0].work_done})
              </span>
            </div>
            <button
              onClick={() => onNavigate?.('service-dna')}
              data-voice="pl-open-service"
              className="px-3 py-1 bg-[#262626] hover:bg-[#333333] text-zinc-200 rounded font-medium text-xs transition"
            >
              {tx("ServiceDNA Kholo →")}
            </button>
          </div>
        )}

        {/* Link Part Form */}
        <form onSubmit={handleLinkPart} className="pt-2 border-t border-[#262626] flex gap-2 text-xs">
          <input
            type="text"
            value={newPartName}
            onChange={(e) => setNewPartName(e.target.value)}
            data-voice="pl-input-part"
            placeholder={tx("Part / Material jodein (e.g. Brake pad, Screen glass)...")}
            className="flex-1 bg-[#0A0A0A] border border-[#2F2F2F] rounded px-3 py-1.5 text-white placeholder-gray-500 outline-none focus:border-gray-400 font-mono"
          />
          <button
            type="submit"
            disabled={linkingPart || !newPartName.trim()}
            data-voice="pl-link-part"
            className="px-4 py-1.5 bg-[#1F1F1F] hover:bg-[#2F2F2F] text-white font-medium rounded transition border border-[#333333] disabled:opacity-50"
          >
            {linkingPart ? tx('Jod rahe hain...') : tx('+ Part jodein')}
          </button>
        </form>
      </div>

      {/* Timeline: created → confirmed → payments → date changes, oldest first, one quiet row each; play where audio exists */}
      <section className="bg-[#141414] border border-[#262626] rounded-xl p-4 sm:p-6" data-testid="order-timeline">
        <h2 className="text-sm font-semibold text-white mb-2">{tx('Kya kya hua')}</h2>
        {timelineRows.length === 0 ? (
          <p className="text-[13px] text-gray-400 py-2">{tx('Abhi tak koi jawab nahi')}</p>
        ) : (
          <ol className="zb-tl">
            {timelineRows.map((row) => (
              <li key={row.key} className="zb-tl-row" data-testid="timeline-row" data-kind={row.kind}>
                <span className={`zb-tl-dot zb-tl-${row.tone}`} aria-hidden="true" />
                <span className="zb-tl-text"><span className="text-white">{row.title}</span>{row.sub ? <span className="text-gray-400"> · {row.sub}</span> : null}</span>
                <span className="zb-tl-time">{row.time}</span>
                <span className="zb-tl-play">
                  {row.audio && (() => {
                    const play = () => {
                      if (!audioRef.current) return;
                      if (playingAudioId === row.audioKey) { audioRef.current.pause(); setPlayingAudioId(null); return; }
                      audioRef.current.src = row.audio!;
                      void audioRef.current.play().catch(() => setPlayingAudioId(null));
                      setPlayingAudioId(row.audioKey);
                    };
                    const on = playingAudioId === row.audioKey;
                    return row.who === 'owner'
                      ? <button type="button" onClick={play} data-voice="pl-play-owner" data-testid="timeline-play" aria-pressed={on} className="zb-link text-[13px]">{on ? tx('Awaaz baj rahi hai...') : tx('Aapki awaaz sunein')}</button>
                      : <button type="button" onClick={play} data-voice="pl-play-voice" data-testid="timeline-play" aria-pressed={on} className="zb-link text-[13px]">{on ? tx('Awaaz baj rahi hai...') : tx('Grahak ki awaaz sunein')}</button>;
                  })()}
                </span>
              </li>
            ))}
          </ol>
        )}
        {/* Hidden audio element for timeline playback */}
        <audio
          ref={audioRef}
          onEnded={() => setPlayingAudioId(null)}
          onError={() => setPlayingAudioId(null)}
          className="hidden"
        />
      </section>
    </div>
  );
};
