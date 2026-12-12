// client/modules/ShopWindow.tsx — "Bolo Aur Becho": the owner lists products by voice.
// Flow: "naya product" (camera) -> "photo lo" -> describe it aloud (clip kept) -> code reads price and
// pieces, Gemini (if set up) suggests name/colours/description -> read-back -> "haan" saves.
// App routes speech here through shopController.handle(); every write waits for "haan".
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { detectShopWindowCommand, shopText, colourName, tx } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { PageHead, Metrics, Empty, Chip } from '../ui/Page';

export interface ShopReply { say: string; proposal?: any }
/** Set while the screen is mounted. handle() returns null when the words are not for this screen. */
export const shopController: { handle: ((text: string) => Promise<ShopReply | null>) | null; busy: () => boolean } = { handle: null, busy: () => false };

type Stage = 'idle' | 'camera' | 'describe' | 'thinking' | 'ask_price' | 'ask_quantity' | 'confirm_save' | 'confirm_price' | 'confirm_out';
interface Draft { id: string; name: string; colours: string[]; description: string; price: number | null; quantity: number | null; missing: Array<'price' | 'quantity'>; ai_status: string }
interface Product { id: number; name: string; price: number; quantity: number; status: string; colours_json: string; photo_sha256: string | null; voice_sha256: string | null; translations_json: string }
interface Req { id: number; product_name: string; quantity: number; variant: string | null; total: number; customer_name: string; customer_phone: string; status: string }

const YES = /^(haan|yes|ha|haan ji|ಹೌದು|होय|हो|हाँ|हां)$/i;
const NO = /^(nahi|no|nahin|ಇಲ್ಲ|नाही|नहीं)$/i;
const rs = (n: number) => Math.round(n).toLocaleString('en-IN');

export const ShopWindow: React.FC<{ language: string }> = ({ language }) => {
  const L = String(language || 'hi').slice(0, 2);
  const [stage, setStageState] = useState<Stage>('idle');
  const stageRef = useRef<Stage>('idle');
  const setStage = (s: Stage) => { stageRef.current = s; setStageState(s); };
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [requests, setRequests] = useState<Req[]>([]);
  const [shopLink, setShopLink] = useState<{ url: string; whatsapp: string; warning: string | null } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const pendingEdit = useRef<{ id: number; name: string; price?: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const photoRef = useRef<Blob | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const clipRef = useRef<Blob | null>(null);

  const refresh = useCallback(() => {
    fetch('/api/products').then((r) => r.json()).then((j) => setProducts(j.products || [])).catch(() => {});
    fetch('/api/requests').then((r) => r.json()).then((j) => setRequests(j.requests || [])).catch(() => {});
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  // the shop link is a read: show it with the page (sharing still needs one tap in WhatsApp)
  useEffect(() => { fetch('/api/shop/link').then((r) => r.json()).then((j) => j?.url && setShopLink(j)).catch(() => {}); }, []);
  useDataChanged(refresh);

  const stopCamera = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  useEffect(() => () => { stopCamera(); recRef.current?.state === 'recording' && recRef.current.stop(); }, []);

  // Attach the stream once the <video> exists (it renders only in the camera stage).
  useEffect(() => {
    const v = videoRef.current;
    if (stage !== 'camera' || !v || !streamRef.current || v.srcObject === streamRef.current) return;
    v.srcObject = streamRef.current;
    void v.play().catch(() => {});
  }, [stage]);

  const openCamera = async (): Promise<string> => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
      streamRef.current = s;
      setStage('camera');
      setPreview(null);
      setDraft(null);
      return shopText(L, 'cameraOn');
    } catch {
      setStage('idle');
      return shopText(L, 'noCamera');
    }
  };

  /** Frame -> canvas (max 1280px) -> JPEG. Re-encoding drops any camera metadata; the server strips again. */
  const capture = async (): Promise<string> => {
    const v = videoRef.current;
    if (!v || !streamRef.current || !v.videoWidth) return shopText(L, 'needPhoto');
    const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    if (!blob) return shopText(L, 'needPhoto');
    photoRef.current = blob;
    setPreview(URL.createObjectURL(blob));
    stopCamera();
    // keep the owner's own description as a clip (owner audio only)
    clipRef.current = null;
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(mic);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => { clipRef.current = chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null; mic.getTracks().forEach((t) => t.stop()); };
      rec.start();
      recRef.current = rec;
    } catch { recRef.current = null; }
    setStage('describe');
    return shopText(L, 'captured');
  };

  const stopClip = () => new Promise<void>((resolve) => {
    const rec = recRef.current;
    recRef.current = null;
    if (!rec || rec.state !== 'recording') return resolve();
    rec.addEventListener('stop', () => setTimeout(resolve, 0), { once: true });
    rec.stop();
  });

  const readback = (d: Draft) => shopText(L, 'readback', { name: d.name, price: rs(d.price || 0), qty: d.quantity ?? 0 });
  const nextFor = (d: Draft): string => {
    if (d.missing[0] === 'price') { setStage('ask_price'); return shopText(L, 'askPrice'); }
    if (d.missing[0] === 'quantity') { setStage('ask_quantity'); return shopText(L, 'askQty'); }
    setStage('confirm_save');
    return readback(d);
  };
  const keepDraft = (d: Draft) => { draftRef.current = d; setDraft(d); };

  const describe = async (text: string): Promise<string> => {
    setStage('thinking');
    await stopClip();
    const fd = new FormData();
    fd.append('photo', photoRef.current!, 'photo.jpg');
    fd.append('transcript', text);
    fd.append('lang', L);
    try {
      const r = await fetch('/api/products/draft', { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) { setStage('idle'); setNotice(`${j.error}: ${j.message} ${j.next_step}`); return `${j.message} ${j.next_step}`; }
      keepDraft(j.draft);
      setNotice(j.ai_notice ? `${j.ai_notice.code}: ${j.ai_notice.message} ${j.ai_notice.next_step || ''}` : null);
      const lead = j.ai_notice ? `${shopText(L, 'noAi')} ` : '';
      return lead + nextFor(j.draft);
    } catch {
      setStage('describe');
      return 'PRODUCT_DRAFT_FAILED — the server did not answer. Say the description again.';
    }
  };

  const answer = async (text: string): Promise<string> => {
    const d = draftRef.current!;
    const r = await fetch(`/api/products/draft/${d.id}/answer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    const j = await r.json();
    if (!r.ok) { setStage('idle'); return `${j.message} ${j.next_step}`; }
    keepDraft(j.draft);
    if (!j.accepted) return shopText(L, j.field === 'quantity' ? 'unclearQty' : 'unclearPrice');
    return nextFor(j.draft);
  };

  const save = async (): Promise<string> => {
    const d = draftRef.current!;
    const fd = new FormData();
    fd.append('draft_id', d.id);
    if (clipRef.current) fd.append('voice', clipRef.current, 'voice.webm');
    const r = await fetch('/api/products', { method: 'POST', body: fd });
    const j = await r.json();
    setStage('idle');
    if (!r.ok) return `${j.message} ${j.next_step}`;
    keepDraft(null as any);
    setPreview(null);
    refresh();
    return shopText(L, 'saved');
  };

  const findOne = async (name: string): Promise<Product | null> => {
    const j = await (await fetch(`/api/products/find?name=${encodeURIComponent(name)}`)).json();
    return j.products?.length === 1 ? j.products[0] : null;
  };

  const handle = useCallback(async (text: string): Promise<ShopReply | null> => {
    const t = text.trim();
    const st = stageRef.current;
    const cmd = detectShopWindowCommand(t);

    if (st === 'confirm_save' || st === 'confirm_price' || st === 'confirm_out') {
      if (YES.test(t)) {
        if (st === 'confirm_save') return { say: await save() };
        const e = pendingEdit.current!;
        pendingEdit.current = null;
        setStage('idle');
        const r = await fetch(`/api/products/${e.id}/${st === 'confirm_price' ? 'price' : 'out'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ price: e.price }) });
        const j = await r.json();
        if (!r.ok) return { say: `${j.message} ${j.next_step}` };
        refresh();
        return { say: st === 'confirm_price' ? shopText(L, 'priceSet', { name: e.name, price: rs(e.price!) }) : shopText(L, 'outSet', { name: e.name }) };
      }
      if (NO.test(t)) { setStage('idle'); pendingEdit.current = null; return { say: shopText(L, 'cancelled') }; }
    }
    if (cmd?.kind === 'new_product') return { say: await openCamera() };
    if (cmd?.kind === 'capture') return { say: st === 'camera' ? await capture() : shopText(L, 'needPhoto') };
    if (st === 'describe' && !cmd) return { say: await describe(t) };
    if ((st === 'ask_price' || st === 'ask_quantity') && !cmd) return { say: await answer(t) };
    if (cmd?.kind === 'list' || cmd?.kind === 'open') {
      const j = await (await fetch('/api/products')).json();
      const ps: Product[] = j.products || [];
      return { say: ps.length ? shopText(L, 'listSome', { n: ps.length, names: ps.slice(0, 5).map((p) => `${p.name} ${rs(p.price)}`).join(', ') }) : shopText(L, 'listNone') };
    }
    if (cmd?.kind === 'set_price' || cmd?.kind === 'out_of_stock') {
      const p = await findOne(cmd.name);
      if (!p) return { say: shopText(L, 'notFoundProduct', { name: cmd.name }) };
      if (cmd.kind === 'set_price') {
        pendingEdit.current = { id: p.id, name: p.name, price: cmd.price };
        setStage('confirm_price');
        return { say: shopText(L, 'askSetPrice', { name: p.name, price: rs(cmd.price) }) };
      }
      pendingEdit.current = { id: p.id, name: p.name };
      setStage('confirm_out');
      return { say: shopText(L, 'askOut', { name: p.name }) };
    }
    if (cmd?.kind === 'share_shop') {
      const j = await (await fetch('/api/shop/link')).json();
      setShopLink(j);
      return { say: shopText(L, 'shareShop') };
    }
    if (cmd?.kind === 'requests') {
      const j = await (await fetch('/api/requests')).json();
      const pending: Req[] = (j.requests || []).filter((r: Req) => r.status === 'pending');
      setRequests(j.requests || []);
      if (!pending.length) return { say: shopText(L, 'reqNone') };
      const first = pending[0];
      const r = await fetch(`/api/requests/${first.id}/propose`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language }) });
      const pj = await r.json();
      const line = shopText(L, 'reqSome', { n: pending.length, name: first.customer_name, qty: first.quantity, product: first.product_name, variant: first.variant ? ` (${colourName(first.variant, L)})` : '', total: rs(first.total) });
      if (!r.ok) return { say: `${line} ${pj.message} ${pj.next_step}` };
      return { say: line, proposal: pj.pending_proposal };
    }
    return null;
  }, [L, language, refresh]);

  useEffect(() => {
    shopController.handle = handle;
    shopController.busy = () => stageRef.current !== 'idle';
    return () => { shopController.handle = null; shopController.busy = () => false; };
  }, [handle]);

  const say = (text: string) => { void handle(text).then((r) => r && window.dispatchEvent(new CustomEvent('zubaan:shop-say', { detail: r }))); };
  const pendingReqs = requests.filter((r) => r.status === 'pending');

  const openWhatsApp = async (id: number) => {
    const j = await (await fetch(`/api/requests/${id}/whatsapp`)).json();
    if (j.url) window.open(j.url, '_blank', 'noopener');
  };

  const live = products.filter((p) => p.status !== 'out_of_stock');
  const linkNote = shopLink?.warning === 'local' ? tx('PUBLIC_BASE_URL set nahi hai: yeh link sirf is computer par khulega.') : shopLink?.warning ? tx('Yeh trycloudflare pata hai: server restart par badal jaata hai.') : null;

  return (
    <div className="zb-page" data-testid="shop-window" data-stage={stage}>
      <PageHead title={tx('Bolo Aur Becho')} sub={tx('Saamaan bolkar dukaan mein daalo; grahak link se bolkar order dete hain.')} actions={<>
        <button type="button" data-voice="shop-new" className="zb-btn zb-btn-primary" onClick={() => say('naya product')}>{tx('Naya product')}</button>
        {stage === 'camera' && <button type="button" data-voice="shop-capture" className="zb-btn" onClick={() => say('photo lo')}>{tx('Photo lo')}</button>}
        <button type="button" data-voice="shop-requests" className="zb-btn" onClick={() => say('kya order aaye')}>{tx('Kya order aaye?')}{pendingReqs.length ? ` (${pendingReqs.length})` : ''}</button>
        <button type="button" data-voice="shop-share" className="zb-btn" onClick={() => say('WhatsApp pe share karo')}>{tx('Dukaan share karo')}</button>
      </>} />
      <Metrics testid="shop-metrics" items={[
        { label: tx('Products'), value: products.length },
        { label: tx('Stock mein'), value: live.length, tone: live.length ? 'ok' : undefined },
        { label: tx('Stock khatam'), value: products.length - live.length, tone: products.length - live.length ? 'wait' : undefined },
        { label: tx('Naye request'), value: pendingReqs.length, tone: pendingReqs.length ? 'wait' : undefined },
      ]} />

      {notice && <p className="text-xs text-amber-300" data-testid="shop-notice">{notice}</p>}

      {stage === 'camera' && (
        <video ref={videoRef} muted playsInline data-testid="shop-camera" className="w-full max-w-md rounded-lg border border-[#2F2F2F] bg-black" />
      )}

      {(preview || draft) && (
        <section className="zb-card" data-testid="shop-draft">
          <div className="flex flex-wrap gap-4">
            {preview && <img src={preview} alt="" className="h-32 w-32 rounded object-cover" />}
            <div className="min-w-[200px] flex-1 space-y-1 text-[13px] text-zinc-200">
              {stage === 'describe' && <p className="text-zinc-400">{shopText(L, 'captured')}</p>}
              {stage === 'thinking' && <p className="text-zinc-400">{shopText(L, 'thinking')}</p>}
              {draft && (
                <>
                  <p className="text-[15px] font-medium text-white" data-testid="shop-draft-name">{draft.name}</p>
                  <p className="tabular-nums" data-testid="shop-draft-price">₹{draft.price != null ? rs(draft.price) : '—'} · {draft.quantity ?? '—'} {tx('piece')}</p>
                  {draft.colours.length > 0 && <p className="text-xs text-zinc-400">{draft.colours.map((c) => colourName(c, L)).join(', ')}</p>}
                  <p className="text-xs text-zinc-400">{draft.description}</p>
                </>
              )}
              {stage === 'confirm_save' && (
                <div className="zb-actions pt-1">
                  <button type="button" data-voice="shop-save-yes" className="zb-btn zb-btn-primary" onClick={() => say('haan')}>{tx('Haan')}</button>
                  <button type="button" data-voice="shop-save-no" className="zb-btn" onClick={() => say('nahi')}>{tx('Nahi')}</button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {shopLink && (
        <div className="zb-shoplink" data-testid="shop-link">
          <span className="text-gray-400">{tx('Dukaan ka link')}</span>
          <span className="font-mono text-zinc-100 break-all">{shopLink.url}</span>
          <a href={shopLink.whatsapp} target="_blank" rel="noreferrer" data-voice="shop-wa" className="zb-btn inline-flex items-center">WhatsApp</a>
          {linkNote && <span className="w-full text-xs text-amber-300">{linkNote}</span>}
        </div>
      )}

      {requests.length > 0 && (
        <section className="space-y-2" data-testid="shop-requests-list">
          <h3 className="zb-section">{tx('Order request')}</h3>
          <div className="zb-compact" style={{ display: 'flex' }}>
            {requests.map((r) => (
              <div key={r.id} data-testid="shop-request" data-status={r.status} className="zb-crow">
                <span className="zb-c1 font-medium">{r.customer_name}</span>
                <span className="zb-c2 zb-num">₹{rs(r.total)}</span>
                <span className="zb-c3">{r.quantity} {r.product_name}{r.variant ? ` (${colourName(r.variant, L)})` : ''}</span>
                <span className="zb-c4">
                  {r.status === 'accepted'
                    ? <button type="button" data-voice="shop-req-wa" className="zb-btn" onClick={() => void openWhatsApp(r.id)}>WhatsApp</button>
                    : r.status === 'proposed' ? <Chip tone="wait">{tx('Haan ka intezaar')}</Chip> : r.status === 'pending' ? <Chip tone="wait">{tx('Naya')}</Chip> : null}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="zb-section">{tx('Products')}</h3>
        {products.length === 0 ? (
          <Empty testid="shop-empty">{tx('Abhi koi product nahi. Boliye: "naya product"')}</Empty>
        ) : (
          <div className="zb-pgrid" data-testid="shop-products">
            {products.map((p) => (
              <div key={p.id} className="zb-pcard" data-testid="shop-product" data-status={p.status}>
                {p.photo_sha256 ? <img src={`/api/public/p/${p.id}/photo`} alt="" /> : <div className="zb-pcard-noimg" />}
                <div className="zb-pcard-body">
                  <div className="truncate text-[13px] text-zinc-100" title={p.name}>{p.name}</div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="zb-num text-white">₹{rs(p.price)}</span>
                    {p.status === 'out_of_stock' ? <Chip tone="bad">{tx('Stock khatam')}</Chip> : <span className="text-gray-400">{p.quantity} {tx('piece')}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
