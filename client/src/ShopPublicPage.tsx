// client/src/ShopPublicPage.tsx — /shop/<token> (the shop's products) and /p/<id> (one product with
// order-by-voice). The visitor's speech is recognised by their own browser; only the text reaches our
// server, and it is never sent to Gemini. The helper can only ask questions or submit a request.
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';
import { shopText, colourName, type ShopTextKey , SHOP_TYPE_PHRASE } from '@zubaan/shared';

type Lang = 'hi' | 'en' | 'kn' | 'mr';
const LOCALE: Record<Lang, string> = { hi: 'hi-IN', en: 'en-IN', kn: 'kn-IN', mr: 'mr-IN' };
interface PubProduct {
  id: number; name: string; category: string | null; colours: string[]; description: string | null; description_lang: string | null;
  translations: Record<string, { text: string; anuvaad: boolean }>; price: number; available: boolean; left: number; photo_url: string | null; voice_url: string | null;
}
const rs = (n: number) => Math.round(n).toLocaleString('en-IN');

function useVisitorLang(): [Lang, (l: Lang) => void] {
  const guess = (navigator.language || 'hi').slice(0, 2) as Lang;
  return useState<Lang>(['hi', 'en', 'kn', 'mr'].includes(guess) ? guess : 'hi');
}

const LangSwitch: React.FC<{ lang: Lang; setLang: (l: Lang) => void }> = ({ lang, setLang }) => {
  const pill = (l: Lang) => `rounded-full border px-2 py-0.5 text-xs ${lang === l ? 'border-zinc-300 text-white' : 'border-[#333] text-zinc-400'}`;
  return (
    <div className="flex justify-end gap-1">
      <button type="button" data-voice="shop-pub-hi" className={pill('hi')} onClick={() => setLang('hi')}>हिंदी</button>
      <button type="button" data-voice="shop-pub-en" className={pill('en')} onClick={() => setLang('en')}>English</button>
      <button type="button" data-voice="shop-pub-kn" className={pill('kn')} onClick={() => setLang('kn')}>ಕನ್ನಡ</button>
      <button type="button" data-voice="shop-pub-mr" className={pill('mr')} onClick={() => setLang('mr')}>मराठी</button>
    </div>
  );
};

/** The description in the visitor's language: the original, or a machine translation marked "anuvaad". */
function descriptionFor(p: PubProduct, lang: Lang): { text: string; anuvaad: boolean } | null {
  if (!p.description) return null;
  if (!p.description_lang || p.description_lang === lang) return { text: p.description, anuvaad: false };
  const t = p.translations?.[lang];
  return t ? { text: t.text, anuvaad: true } : { text: p.description, anuvaad: false };
}

const ErrorBox: React.FC<{ code: string; message?: string; next?: string }> = ({ code, message, next }) => (
  <div data-testid="shop-public-error" data-code={code} className="rounded-lg border border-amber-500/50 p-4 text-sm text-amber-200">
    <p>{message || code}</p>
    {next && <p className="mt-1 text-xs text-zinc-400">{code} — {next}</p>}
  </div>
);

const ShopGrid: React.FC<{ token: string }> = ({ token }) => {
  const [lang, setLang] = useVisitorLang();
  const [data, setData] = useState<{ shop: { name: string }; products: PubProduct[] } | null>(null);
  const [err, setErr] = useState<any>(null);
  useEffect(() => {
    fetch(`/api/public/shop/${encodeURIComponent(token)}`).then(async (r) => { const j = await r.json(); if (r.ok) setData(j); else setErr(j); })
      .catch(() => setErr({ error: 'SHOP_OFFLINE', next_step: 'Check the internet connection and reload.' }));
  }, [token]);
  return (
    <main className="min-h-screen bg-[#0E0E0E] px-5 py-8 text-zinc-200">
      <div className="mx-auto max-w-4xl space-y-4">
        <LangSwitch lang={lang} setLang={setLang} />
        {err && <ErrorBox code={err.error} message={err.message} next={err.next_step} />}
        {data && (
          <>
            <h1 className="text-2xl font-semibold text-white" data-testid="shop-public-name">{data.shop.name}</h1>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3" data-testid="shop-public-grid">
              {data.products.map((p) => (
                <a key={p.id} href={`/p/${p.id}`} data-voice="shop-pub-open" className="rounded-lg border border-[#262626] p-2 text-sm hover:border-zinc-500" data-testid="shop-public-product">
                  {p.photo_url && <img src={p.photo_url} alt={p.name} className="mb-1 h-36 w-full rounded object-cover" />}
                  <div className="text-white">{p.name}</div>
                  <div className="text-zinc-400">₹{rs(p.price)} · {shopText(lang, p.available ? 'c.available' : 'c.unavailable')}</div>
                </a>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
};

const ProductPage: React.FC<{ id: number }> = ({ id }) => {
  const [lang, setLang] = useVisitorLang();
  const [data, setData] = useState<{ product: PubProduct; shop: { name: string; token: string | null } } | null>(null);
  const [err, setErr] = useState<any>(null);
  const [log, setLog] = useState<Array<{ who: 'you' | 'shop'; text: string }>>([]);
  const [state, setState] = useState<any>(null);
  const [listening, setListening] = useState(false);
  const [typed, setTyped] = useState('');
  const [started, setStarted] = useState(false);
  const recRef = useRef<any>(null);
  const typeRef = useRef<HTMLInputElement | null>(null);
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  useEffect(() => {
    fetch(`/api/public/p/${id}`).then(async (r) => { const j = await r.json(); if (r.ok) setData(j); else setErr(j); })
      .catch(() => setErr({ error: 'SHOP_OFFLINE', next_step: 'Check the internet connection and reload.' }));
  }, [id]);

  const speak = (text: string) => {
    try { const u = new SpeechSynthesisUtterance(text); u.lang = LOCALE[lang]; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice */ }
  };

  const send = async (text: string, st = state) => {
    if (text) setLog((l) => [...l, { who: 'you', text }]);
    try {
      const r = await fetch(`/api/public/p/${id}/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, state: st, lang }) });
      const j = await r.json();
      const line = r.ok ? j.say : `${j.error === 'SHOP_RATE_LIMIT' ? shopText(lang, 'c.rateLimited') : j.message} (${j.error})`;
      if (r.ok) setState(j.state);
      setLog((l) => [...l, { who: 'shop', text: line }]);
      speak(line);
    } catch {
      setLog((l) => [...l, { who: 'shop', text: 'SHOP_OFFLINE — check the internet connection and try again.' }]);
    }
  };

  const start = async () => { setStarted(true); setState(null); setLog([]); await send('', null); };

  const listen = () => {
    if (!SR) return;
    const rec = new SR();
    rec.lang = LOCALE[lang];
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      const t = e.results?.[0]?.[0]?.transcript || '';
      // "likho" / "type karna hai": the visitor wants to type, so the text box gets the focus
      if (SHOP_TYPE_PHRASE.test(t.trim())) { typeRef.current?.focus(); return; }
      if (t) void send(t);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  if (err) return <main className="min-h-screen bg-[#0E0E0E] p-6"><ErrorBox code={err.error} message={err.message} next={err.next_step} /></main>;
  if (!data) return <main className="min-h-screen bg-[#0E0E0E]" />;
  const p = data.product;
  const desc = descriptionFor(p, lang);
  const T = (k: ShopTextKey, v?: Record<string, string | number>) => shopText(lang, k, v);
  const btn = 'rounded-md border border-[#3A3A3A] px-3 py-1.5 text-sm text-zinc-100 hover:border-zinc-300';

  return (
    <main className="min-h-screen bg-[#0E0E0E] px-5 py-6 text-zinc-200" data-testid="product-page">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          {data.shop.token ? <a href={`/shop/${data.shop.token}`} data-voice="shop-pub-back" className="text-xs text-zinc-400">← {data.shop.name}</a> : <span className="text-xs text-zinc-400">{data.shop.name}</span>}
          <LangSwitch lang={lang} setLang={setLang} />
        </div>
        {p.photo_url && <img src={p.photo_url} alt={p.name} className="w-full rounded-lg object-cover" />}
        <h1 className="text-2xl font-semibold text-white">{p.name}</h1>
        <p className="text-lg" data-testid="product-price">{T('c.price')}: ₹{rs(p.price)} · <span className={p.available ? 'text-emerald-300' : 'text-amber-300'}>{T(p.available ? 'c.available' : 'c.unavailable')}</span></p>
        {p.colours.length > 0 && <p className="text-sm text-zinc-400">{p.colours.map((c) => colourName(c, lang)).join(', ')}</p>}
        {desc && <p className="text-sm text-zinc-300" data-testid="product-desc">{desc.text}{desc.anuvaad && <span className="ml-2 rounded border border-[#444] px-1 text-xs text-zinc-400">{T('c.anuvaad')}</span>}</p>}
        {p.voice_url && <audio controls src={p.voice_url} data-voice="shop-pub-voice" className="w-full" aria-label={T('c.ownerVoice')} />}

        {p.available && (
          <section className="space-y-2 rounded-lg border border-[#2F2F2F] p-3">
            <p className="text-xs text-zinc-500" data-testid="product-notice">{T('c.notice')}</p>
            {!started
              ? <button type="button" data-voice="shop-pub-start" className={btn} onClick={() => void start()}><Icon name="mic" size={16} className="mr-1 inline" />{T('c.orderByVoice')}</button>
              : (
                <>
                  <ul className="max-h-64 space-y-1 overflow-auto text-sm" data-testid="agent-log">
                    {log.map((m, i) => <li key={i} className={m.who === 'you' ? 'text-zinc-400' : 'text-white'}>{m.who === 'you' ? '› ' : ''}{m.text}</li>)}
                  </ul>
                  {state?.step !== 'done' && (
                    <div className="flex flex-wrap gap-2">
                      {SR
                        ? <button type="button" data-voice="shop-pub-mic" className={btn} onClick={listen} disabled={listening}>{listening ? T('c.listening') : <Icon name="mic" size={18} />}</button>
                        : <p className="text-xs text-amber-300">{T('c.noSpeech')}</p>}
                      <input ref={typeRef} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={T('c.typeInstead')} data-voice="shop-pub-input"
                        className="min-w-0 flex-1 rounded-md border border-[#333] bg-transparent px-2 py-1 text-sm" />
                      <button type="button" data-voice="shop-pub-send" className={btn} onClick={() => { const t = typed.trim(); if (t) { setTyped(''); void send(t); } }}>{T('c.send')}</button>
                    </div>
                  )}
                </>
              )}
          </section>
        )}
      </div>
    </main>
  );
};

export const ShopPublicPage: React.FC = () => {
  const parts = window.location.pathname.split('/');
  if (parts[1] === 'p') return <ProductPage id={Number(parts[2])} />;
  return <ShopGrid token={parts[2] || ''} />;
};
