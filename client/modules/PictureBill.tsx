// client/modules/PictureBill.tsx — Picture Bill: one order's bill in pictures (items, notes and coins, moons until the
// ready day) that reads itself aloud in the customer's language, for customers who do not read. Read-only.
import React, { useCallback, useEffect, useState } from 'react';
import { billLang, type PictureBill as Bill, type BillLang } from '@zubaan/shared';
import { PageHead, Empty } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { PictureBillView } from '../ui/PictureBillView';
import { useDataChanged } from '../voice/dataChanged.js';
import { pick, stopDeviceVoice } from '../voice/accessState';

export const PICTURE_BILL_EVENT = 'zubaan:picture-bill';
export const pictureBillInbox: { pick: { commitment_id?: number | null; customer_lang?: string | null } | null } = { pick: null };
const LANGS: Array<[BillLang, string]> = [['hi', 'हिंदी'], ['en', 'English'], ['kn', 'ಕನ್ನಡ'], ['mr', 'मराठी']];
// the bill-language buttons are the owner's controls: their names follow the app language (English names in English)
const LANG_EN: Record<string, string> = { hi: 'Hindi', en: 'English', kn: 'Kannada', mr: 'Marathi' };
// an order saved with no item name carries the default "Samaan": shown as "Items" in English (the saved order is unchanged)
const itemName = (i: string) => (i === 'Samaan' ? pick('Items', 'Samaan') : i);

export const PictureBill: React.FC = () => {
  const [orders, setOrders] = useState<Array<{ id: number; customer_name: string; item: string | null; total_amount: number }>>([]);
  const [id, setId] = useState<number | null>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const [lang, setLang] = useState<BillLang>('hi');
  const [problem, setProblem] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try { const j = await (await fetch('/api/commitments')).json(); setOrders(Array.isArray(j) ? j.filter((o: any) => o.status !== 'cancelled').slice(0, 80) : []); } catch { /* the list stays */ }
  }, []);
  const loadBill = useCallback(async (cid: number | null, keepLang = false) => {
    try {
      const j = await (await fetch(`/api/picture-bill${cid ? `?commitment_id=${cid}` : ''}`)).json();
      setBill(j.bill || null); setProblem(j.problem || null);
      if (j.commitment_id) setId(j.commitment_id);
      if (!keepLang && j.customer_lang) setLang(billLang(j.customer_lang));
    } catch { setProblem('error'); }
  }, []);
  useEffect(() => { void loadOrders(); }, [loadOrders]);
  // voice: the order the picture_bill tool found (by name or the open order)
  useEffect(() => {
    const take = () => {
      const p = pictureBillInbox.pick;
      pictureBillInbox.pick = null;
      void loadBill(p?.commitment_id ?? null, false).then(() => { if (p?.customer_lang) setLang(billLang(p.customer_lang)); });
    };
    take();
    window.addEventListener(PICTURE_BILL_EVENT, take);
    return () => window.removeEventListener(PICTURE_BILL_EVENT, take);
  }, [loadBill]);
  const refresh = useCallback(() => { void loadOrders(); void loadBill(id, true); }, [loadOrders, loadBill, id]);
  useDataChanged(refresh);

  return (
    <div className="zb-page pb-page" data-voice="picture-bill-screen" data-testid="picture-bill">
      <PageHead
        title={<span className="inline-flex items-center gap-2"><Icon name="image" size={20} />Picture Bill</span>}
        sub={pick('The bill as pictures that read themselves aloud in the customer\'s language: no reading needed.', 'Bill tasveeron mein, jo grahak ki bhasha mein khud bolkar sunata hai: padhna zaroori nahi.')}
        actions={
          <select data-voice="pb-pick" data-testid="pb-pick" className="sc-input pb-pick" value={id ?? ''} onChange={(e) => { const v = Number(e.target.value) || null; setId(v); void loadBill(v); }} aria-label={pick('Pick the order', 'Order chuniye')}>
            {!id && <option value="">{pick('Latest order', 'Aakhri order')}</option>}
            {orders.map((o) => <option key={o.id} value={o.id}>{o.customer_name}{o.item ? ` · ${itemName(o.item)}` : ''} · ₹{Math.round(o.total_amount || 0).toLocaleString('en-IN')}</option>)}
          </select>
        }
      />
      <div className="dlk-langs pb-langs" role="group" aria-label={pick('Language of the bill', 'Bill ki bhasha')}>
        {LANGS.map(([l, name]) => <button key={l} type="button" data-voice={`pb-lang-${l}`} data-testid={`pb-lang-${l}`} aria-pressed={lang === l} className={`dlk-lang ${lang === l ? 'dlk-lang-on' : ''}`} onClick={() => setLang(l)}>{pick(LANG_EN[l] || name, name)}</button>)}
        <button type="button" data-voice="pb-stop" className="dlk-lang" onClick={() => stopDeviceVoice()}>{pick('Stop', 'Roko')}</button>
      </div>
      {bill ? (
        <>
          <h3 className="pb-who">{bill.customer}{bill.shop ? <small> · {bill.shop}</small> : null}</h3>
          <PictureBillView bill={bill} lang={lang} where="owner" />
          <p className="zb-sub">{pick('The customer\'s own link shows the same picture bill. Amounts are from your records, worked out by code.', 'Grahak ke apne link par bhi yahi tasveer wala bill dikhta hai. Rakam aapke record se, code se nikli.')}</p>
        </>
      ) : (
        <Empty testid="pb-empty">{problem === 'no_customer' ? pick('No order for that name.', 'Is naam ka order nahi mila.') : pick('No order yet. Say: "Kavya ka picture bill dikhao".', 'Abhi koi order nahi. Boliye: "Kavya ka picture bill dikhao".')}</Empty>
      )}
    </div>
  );
};
