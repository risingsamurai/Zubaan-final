// client/ui/QrConfirmCard.tsx — "Scan to confirm": a QR of the customer link, made on this computer (no web service).
// While it is open it asks the server every 3 s whether the customer has answered, and flips to "Customer confirmed"
// when they say yes on their own phone (the existing customer-link flow records that; nothing is written here).
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { getUiLang, linkCardText } from '@zubaan/shared';
// owner-side text: the app language (English, or Hindi in Devanagari)
const L = (k: Parameters<typeof linkCardText>[0]) => linkCardText(k, getUiLang());

const isLocal = (link: string) => /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(link);
export const tokenOf = (link: string) => (link.match(/\/c\/([A-Za-z0-9_-]{8,64})/) || [])[1] || null;

export const QrConfirmCard: React.FC<{ link: string; big?: boolean; onBig?: () => void }> = ({ link, big, onBig }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [status, setStatus] = useState<'waiting' | 'confirmed' | 'disputed'>('waiting');
  const local = isLocal(link);
  const token = tokenOf(link);

  useEffect(() => {
    if (local) { setSrc(null); return; }
    let live = true;
    QRCode.toDataURL(link, { margin: 1, width: 512, errorCorrectionLevel: 'M' }).then((u) => { if (live) setSrc(u); }).catch(() => setSrc(null));
    return () => { live = false; };
  }, [link, local]);

  useEffect(() => {
    if (!token || local) return;
    setStatus('waiting');
    let stop = false;
    const tick = async () => {
      try {
        const j = await (await fetch(`/api/link-status/${token}`)).json();
        if (stop) return;
        if (j.confirmed) { setStatus('confirmed'); return; }
        if (j.disputed) { setStatus('disputed'); return; }
      } catch { /* try again on the next tick */ }
      if (!stop) window.setTimeout(tick, 3000);
    };
    void tick();
    return () => { stop = true; };
  }, [token, local]);

  if (local) {
    return <p className="text-xs text-amber-300 mb-2" data-testid="qr-local">{L('localNote')}</p>;
  }
  return (
    <div className="mb-3 flex flex-col items-center gap-2" data-testid="qr-card" data-status={status}>
      <div className="text-xs uppercase tracking-wide text-gray-300">{L('scan')}</div>
      {src && <img src={src} alt={L('scan')} data-testid="qr-code" className="rounded bg-white p-1" style={{ width: big ? 280 : 160, height: big ? 280 : 160 }} />}
      <span data-testid="qr-status" className={`text-xs px-2 py-0.5 rounded border ${status === 'confirmed' ? 'bg-emerald-950 text-emerald-300 border-emerald-700' : status === 'disputed' ? 'bg-red-950 text-red-300 border-red-800' : 'bg-[#1d1d1d] text-gray-300 border-[#333]'}`}>
        {status === 'confirmed' ? `✓ ${L('confirmed')}` : status === 'disputed' ? L('disputed') : L('waiting')}
      </span>
      {onBig && !big && <button type="button" data-voice="qr-show" data-testid="qr-big" onClick={onBig} className="text-xs underline text-gray-400 hover:text-white">{L('bigQr')}</button>}
    </div>
  );
};
