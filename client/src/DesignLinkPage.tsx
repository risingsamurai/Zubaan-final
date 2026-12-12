// client/src/DesignLinkPage.tsx — the customer's own page (/d/<token>): the design their tailor drew, front and back,
// in their language, with two big buttons: "Yes, this is my design" or "I want a change" (with a typed note). Once
// answered, the page shows the sealed fingerprint. No login, no microphone, no audio stored.
import React, { useEffect, useState } from 'react';
import { designLines, type DesignSpec, type DesignLang } from '@zubaan/shared';
import { DesignSketch } from '../ui/DesignSketch';
import { Icon } from '../ui/Icon';
import { deviceSay, BCP } from '../voice/accessState';
import './index.css';

interface View { shop_name: string; customer_name: string; spec: DesignSpec; spec_hash: string; status: 'sent' | 'approved' | 'changes'; customer_note: string | null; approval_hash: string | null; decided_at: string | null; lang: DesignLang | null }
const LANGS: Array<[DesignLang, string]> = [['hi', 'हिंदी'], ['en', 'English'], ['kn', 'ಕನ್ನಡ'], ['mr', 'मराठी']];
const TXT: Record<DesignLang, Record<string, string>> = {
  en: { title: 'Your design', from: 'from', front: 'Front', back: 'Back', ask: 'Is this the design you want?', yes: 'Yes, this is my design', change: 'I want a change', note: 'What should change?', send: 'Send', listen: 'Listen', approved: 'Approved. Your tailor can see it.', changes: 'Sent. Your tailor can see what to change.', seal: 'Fingerprint', sealNote: 'This code is made from the exact design and your answer. If the design were changed later, it would not match.', bad: 'This link is not valid. Ask the shop for a new link.', wait: 'Loading…' },
  hi: { title: 'आपका डिज़ाइन', from: '', front: 'आगे', back: 'पीछे', ask: 'क्या यही डिज़ाइन चाहिए?', yes: 'हाँ, यही मेरा डिज़ाइन है', change: 'मुझे बदलाव चाहिए', note: 'क्या बदलना है?', send: 'भेजिए', listen: 'सुनिए', approved: 'पक्का हो गया। दर्ज़ी को दिख रहा है।', changes: 'भेज दिया। दर्ज़ी को बदलाव दिख रहा है।', seal: 'फ़िंगरप्रिंट', sealNote: 'यह कोड ठीक इसी डिज़ाइन और आपके जवाब से बना है। बाद में डिज़ाइन बदला जाए तो यह मेल नहीं खाएगा।', bad: 'यह लिंक सही नहीं है। दुकान से नया लिंक माँगिए।', wait: 'लोड हो रहा है…' },
  kn: { title: 'ನಿಮ್ಮ ವಿನ್ಯಾಸ', from: '', front: 'ಮುಂದೆ', back: 'ಹಿಂದೆ', ask: 'ಇದೇ ವಿನ್ಯಾಸ ಬೇಕೇ?', yes: 'ಹೌದು, ಇದೇ ನನ್ನ ವಿನ್ಯಾಸ', change: 'ನನಗೆ ಬದಲಾವಣೆ ಬೇಕು', note: 'ಏನು ಬದಲಾಗಬೇಕು?', send: 'ಕಳುಹಿಸಿ', listen: 'ಕೇಳಿ', approved: 'ಒಪ್ಪಿಗೆ ಆಯಿತು. ದರ್ಜಿಗೆ ಕಾಣುತ್ತಿದೆ.', changes: 'ಕಳುಹಿಸಲಾಗಿದೆ. ದರ್ಜಿಗೆ ಬದಲಾವಣೆ ಕಾಣುತ್ತದೆ.', seal: 'ಫಿಂಗರ್‌ಪ್ರಿಂಟ್', sealNote: 'ಈ ಕೋಡ್ ಇದೇ ವಿನ್ಯಾಸ ಮತ್ತು ನಿಮ್ಮ ಉತ್ತರದಿಂದ ಮಾಡಲಾಗಿದೆ. ನಂತರ ವಿನ್ಯಾಸ ಬದಲಾದರೆ ಹೊಂದುವುದಿಲ್ಲ.', bad: 'ಈ ಲಿಂಕ್ ಸರಿಯಿಲ್ಲ. ಅಂಗಡಿಯಿಂದ ಹೊಸ ಲಿಂಕ್ ಕೇಳಿ.', wait: 'ಲೋಡ್ ಆಗುತ್ತಿದೆ…' },
  mr: { title: 'तुमचे डिझाइन', from: '', front: 'पुढे', back: 'मागे', ask: 'हेच डिझाइन हवे आहे का?', yes: 'हो, हेच माझे डिझाइन', change: 'मला बदल हवा आहे', note: 'काय बदलायचे?', send: 'पाठवा', listen: 'ऐका', approved: 'पक्के झाले. शिंप्याला दिसत आहे.', changes: 'पाठवले. शिंप्याला बदल दिसेल.', seal: 'फिंगरप्रिंट', sealNote: 'हा कोड याच डिझाइनवरून आणि तुमच्या उत्तरावरून बनला आहे. नंतर डिझाइन बदलले तर तो जुळणार नाही.', bad: 'ही लिंक बरोबर नाही. दुकानाकडून नवी लिंक मागा.', wait: 'लोड होत आहे…' },
};

export const DesignLinkPage: React.FC = () => {
  const token = window.location.pathname.split('/d/')[1]?.split(/[/?#]/)[0] || '';
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState(false);
  const [lang, setLang] = useState<DesignLang>(() => { const b = (navigator.language || 'hi').slice(0, 2); return (['en', 'hi', 'kn', 'mr'].includes(b) ? b : 'hi') as DesignLang; });
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(`/api/design-link/${encodeURIComponent(token)}`).then(async (r) => { const j = await r.json(); if (!r.ok) setErr(true); else { setV(j); if (j.lang) setLang(j.lang); } }).catch(() => setErr(true));
  }, [token]);
  const t = TXT[lang];
  const decide = async (decision: 'approve' | 'change') => {
    setBusy(true);
    try {
      const r = await fetch(`/api/design-link/${encodeURIComponent(token)}/decision`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision, note: decision === 'change' ? note : undefined }) });
      const j = await r.json();
      if (r.ok || r.status === 409) {
        const again = await (await fetch(`/api/design-link/${encodeURIComponent(token)}`)).json();
        setV(again); setAsking(false);
      } else if (j?.message) alert(j.message);
    } catch { /* the buttons stay; the customer can try again */ } finally { setBusy(false); }
  };
  if (err) return <main className="dlk-page" data-testid="dlink-error"><p className="dlk-bad">{t.bad}</p></main>;
  if (!v) return <main className="dlk-page"><p className="dlk-muted">{t.wait}</p></main>;
  const lines = designLines(v.spec, lang, 'deva'); // Hindi in Devanagari, like the rest of this page
  return (
    <main className="dlk-page" lang={lang} data-testid="dlink-page">
      <nav className="dlk-langs" aria-label="Language">
        {LANGS.map(([l, name]) => <button key={l} type="button" data-voice={`dlink-lang-${l}`} aria-pressed={lang === l} className={`dlk-lang ${lang === l ? 'dlk-lang-on' : ''}`} onClick={() => setLang(l)}>{name}</button>)}
      </nav>
      <p className="dlk-muted">{v.shop_name}</p>
      <h1 className="dlk-title">{t.title} · {v.customer_name}</h1>
      <div className="dlk-sketches">
        <DesignSketch spec={v.spec} view="front" label={t.front} light testid="dlink-front" />
        <DesignSketch spec={v.spec} view="back" label={t.back} light testid="dlink-back" />
      </div>
      <ul className="dlk-lines" data-testid="dlink-lines">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <button type="button" data-voice="dlink-listen" className="dlk-listen" onClick={() => void deviceSay(lines.join('. '), BCP[lang] || 'hi-IN')}><Icon name="volume" size={18} /> {t.listen}</button>
      {v.status === 'sent' ? (
        <section className="dlk-ask">
          <p className="dlk-q">{t.ask}</p>
          {!asking ? (
            <div className="dlk-btns">
              <button type="button" data-voice="dlink-approve" data-testid="dlink-approve" disabled={busy} className="dlk-yes" onClick={() => void decide('approve')}><Icon name="check" size={20} /> {t.yes}</button>
              <button type="button" data-voice="dlink-change" data-testid="dlink-change" disabled={busy} className="dlk-no" onClick={() => setAsking(true)}><Icon name="edit" size={20} /> {t.change}</button>
            </div>
          ) : (
            <div className="dlk-btns">
              <textarea data-voice="dlink-note" data-testid="dlink-note" className="dlk-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={t.note} aria-label={t.note} />
              <button type="button" data-voice="dlink-send" data-testid="dlink-send" disabled={busy} className="dlk-no" onClick={() => void decide('change')}>{t.send}</button>
            </div>
          )}
        </section>
      ) : (
        <section className={`dlk-done ${v.status === 'approved' ? 'dlk-done-ok' : 'dlk-done-change'}`} data-testid="dlink-done" data-status={v.status}>
          <p className="dlk-q"><Icon name={v.status === 'approved' ? 'check' : 'edit'} size={22} /> {v.status === 'approved' ? t.approved : t.changes}</p>
          {v.customer_note && <p className="dlk-muted">“{v.customer_note}”</p>}
          <p className="dlk-seal"><span>{t.seal}</span><code data-testid="dlink-seal">{(v.approval_hash || v.spec_hash).slice(0, 16)}</code></p>
          <p className="dlk-muted">{t.sealNote}</p>
        </section>
      )}
    </main>
  );
};
