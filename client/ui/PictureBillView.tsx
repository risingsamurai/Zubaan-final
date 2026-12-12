// client/ui/PictureBillView.tsx — one bill as pictures: the items, the total / paid / still-to-pay as notes and coins,
// and the ready day as moons. Used in the owner's Picture Bill page and on the customer's own link. Reads aloud in
// the customer's language with the device voice. Every number comes from shared/pictureBill.ts.
import React, { useState } from 'react';
import { pictureBillSpeech, SPEECH_LANG, type PictureBill, type BillLang } from '@zubaan/shared';
import { MoneyPictures, ItemArt, DayArt } from './Money';
import { Icon } from './Icon';
import { deviceSay } from '../voice/accessState';

const ROW = {
  total: { en: 'Total', hi: 'कुल', kn: 'ಒಟ್ಟು', mr: 'एकूण' }, paid: { en: 'Paid', hi: 'दिए', kn: 'ಕೊಟ್ಟದ್ದು', mr: 'दिले' },
  due: { en: 'Still to pay', hi: 'बाकी', kn: 'ಬಾಕಿ', mr: 'बाकी' }, ready: { en: 'Ready', hi: 'तैयार', kn: 'ಸಿದ್ಧ', mr: 'तयार' },
  listen: { en: 'Listen', hi: 'सुनिए', kn: 'ಕೇಳಿ', mr: 'ऐका' }, settled: { en: 'Fully paid', hi: 'पूरे पैसे मिल गए', kn: 'ಪೂರ್ತಿ ಕೊಟ್ಟಿದ್ದೀರಿ', mr: 'पूर्ण पैसे दिले' },
} as const;

export const PictureBillView: React.FC<{ bill: PictureBill; lang: BillLang; where: 'owner' | 'guest'; compact?: boolean }> = ({ bill, lang, where, compact }) => {
  const [playing, setPlaying] = useState(false);
  const listen = async () => { setPlaying(true); await deviceSay(pictureBillSpeech(bill, lang), SPEECH_LANG[lang]); setPlaying(false); };
  const size = compact ? 52 : 70;
  return (
    <div className={`pb-card ${compact ? 'pb-compact' : ''}`} data-testid="pb-card" lang={lang} data-lang-native>
      <div className="pb-items" data-testid="pb-items">
        {bill.items.map((it, i) => (
          <span key={i} className="pb-item">
            {Array.from({ length: Math.min(it.count, 3) }).map((_, j) => <ItemArt key={j} picture={it.picture} size={compact ? 54 : 76} />)}
            {it.count > 3 && <b className="mn-times">×{it.count}</b>}
          </span>
        ))}
        {where === 'guest'
          ? <button type="button" data-voice="guest-pb-listen" data-testid="guest-pb-listen" className={`pb-listen ${playing ? 'pb-listen-on' : ''}`} onClick={() => void listen()} aria-label={ROW.listen[lang]}><Icon name="volume" size={compact ? 22 : 28} /><span>{ROW.listen[lang]}</span></button>
          : <button type="button" data-voice="pb-listen" data-testid="pb-listen" className={`pb-listen ${playing ? 'pb-listen-on' : ''}`} onClick={() => void listen()} aria-label={ROW.listen[lang]}><Icon name="volume" size={compact ? 22 : 28} /><span>{ROW.listen[lang]}</span></button>}
      </div>
      <div className="pb-rows">
        <div className="pb-row" data-testid="pb-total"><span className="pb-tag pb-tag-total"><Icon name="file" size={20} />{ROW.total[lang]}</span><b className="pb-num">₹{bill.total.toLocaleString('en-IN')}</b><MoneyPictures pieces={bill.totalPieces} size={size} /></div>
        <div className="pb-row" data-testid="pb-paid"><span className="pb-tag pb-tag-paid"><Icon name="check" size={20} />{ROW.paid[lang]}</span><b className="pb-num">₹{bill.paid.toLocaleString('en-IN')}</b><MoneyPictures pieces={bill.paidPieces} size={size} /></div>
        {bill.settled
          ? <div className="pb-row pb-row-settled" data-testid="pb-settled"><span className="pb-tag pb-tag-paid"><Icon name="check" size={20} />{ROW.settled[lang]}</span></div>
          : <div className="pb-row pb-row-due" data-testid="pb-due"><span className="pb-tag pb-tag-due"><Icon name="clock" size={20} />{ROW.due[lang]}</span><b className="pb-num">₹{bill.balance.toLocaleString('en-IN')}</b><MoneyPictures pieces={bill.balancePieces} size={size} /></div>}
        {bill.due && <div className="pb-row" data-testid="pb-ready"><span className="pb-tag"><Icon name="clock" size={20} />{ROW.ready[lang]}</span><DayArt due={bill.due} testid="pb-days" /></div>}
      </div>
    </div>
  );
};
