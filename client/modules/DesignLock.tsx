// client/modules/DesignLock.tsx — Design Lock: the customer describes the design ("boat neck, deep back, puff sleeves"),
// code draws the front and back sketch, the owner sends it, and the customer approves it on their own phone. The
// approval seals a fingerprint (SHA-256 of the exact spec + the decision + the time). Sending only PROPOSES design.send:
// the owner's yes in the existing gate saves it. WhatsApp opens only on the owner's own tap.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defaultDesign, cleanDesign, designChoices, designSketchSvg, designName, designLines, designLine, type DesignSpec, type DesignLang } from '@zubaan/shared';
import { PageHead, Chip, Empty, SideSheet, Facts } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { DesignSketch } from '../ui/DesignSketch';
import { useDataChanged } from '../voice/dataChanged.js';
import { pick, appLang2 } from '../voice/accessState';

export const DESIGN_LOCK_EVENT = 'zubaan:design-lock';
export const designLockInbox: { draft: { spec: DesignSpec; changed: string[]; customer: string | null; commitment_id: number | null } | null } = { draft: null };

interface Lock { id: number; customer_name: string; commitment_id: number | null; status: 'sent' | 'approved' | 'changes'; spec: DesignSpec; spec_hash: string; approval_hash: string | null; customer_note: string | null; created_at: string; decided_at: string | null; link: string | null }
const FIELDS = ['garment', 'neckFront', 'neckBack', 'sleeve', 'sleeveStyle', 'length', 'opening'] as const;
const FLAGS = ['dori', 'piping', 'lining', 'princess', 'slit'] as const;
const FIELD_LABEL: Record<string, [string, string]> = {
  garment: ['Garment', 'Kapda'], neckFront: ['Front neck', 'Aage ka gala'], neckBack: ['Back neck', 'Peeche ka gala'], sleeve: ['Sleeves', 'Baju'],
  sleeveStyle: ['Sleeve style', 'Baju ka style'], length: ['Length', 'Lambai'], opening: ['Opening', 'Khulne ki jagah'],
};
const statusChip = (s: Lock['status']) => s === 'approved' ? <Chip tone="ok">{pick('Approved', 'Pakka')}</Chip> : s === 'changes' ? <Chip tone="bad">{pick('Change asked', 'Badlav maanga')}</Chip> : <Chip tone="wait">{pick('Waiting for customer', 'Grahak ka intezaar')}</Chip>;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(appLang2() === 'en' ? 'en-IN' : 'hi-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');

export const DesignLock: React.FC<{ presentProposal: (p: unknown) => Promise<void>; speak: (line: string) => Promise<void> }> = ({ presentProposal, speak }) => {
  const L = appLang2();
  const [spec, setSpec] = useState<DesignSpec>(defaultDesign('blouse'));
  const [changed, setChanged] = useState<string[]>([]);
  const [words, setWords] = useState('');
  const [customer, setCustomer] = useState('');
  const [orderId, setOrderId] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [locks, setLocks] = useState<Lock[]>([]);
  const [open, setOpen] = useState<Lock | null>(null);
  const [link, setLink] = useState<{ link: string | null; wa_url: string | null; problem: string | null } | null>(null);
  const known = useRef<Set<number> | null>(null);

  const load = useCallback(async () => {
    try {
      const j = await (await fetch('/api/design-locks')).json();
      const items: Lock[] = j.items || [];
      setLocks(items);
      // a design just sent after the owner's yes: open it, so the WhatsApp button is one tap away
      if (known.current) { const fresh = items.find((x) => !known.current!.has(x.id)); if (fresh) setOpen(fresh); }
      known.current = new Set(items.map((x) => x.id));
      if (j.draft && !designLockInbox.draft) { setSpec(cleanDesign(j.draft.spec)); setCustomer((c) => c || j.draft.customer || ''); setOrderId(j.draft.commitment_id ?? null); }
    } catch { setMsg(pick('Could not load the designs.', 'Design load nahi hue.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useDataChanged(load);

  // voice: the draft the design_lock tool drew (same spec the voice line described)
  useEffect(() => {
    const take = () => {
      const d = designLockInbox.draft; if (!d) return;
      designLockInbox.draft = null;
      setSpec(cleanDesign(d.spec)); setChanged(d.changed || []); if (d.customer) setCustomer(d.customer); setOrderId(d.commitment_id ?? null);
    };
    take();
    window.addEventListener(DESIGN_LOCK_EVENT, take);
    return () => window.removeEventListener(DESIGN_LOCK_EVENT, take);
  }, []);
  useEffect(() => { if (!changed.length) return; const t = setTimeout(() => setChanged([]), 2600); return () => clearTimeout(t); }, [changed]);

  // keep the server's draft the same as the screen, so "send it" by voice sends exactly what is drawn
  const sync = useRef<number | null>(null);
  const push = useCallback((s: DesignSpec, c: string) => {
    if (sync.current) window.clearTimeout(sync.current);
    sync.current = window.setTimeout(() => { void fetch('/api/design-locks/draw', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spec: s, customer: c || undefined, commitment_id: orderId || undefined, app_lang: L }) }).catch(() => {}); }, 350);
  }, [orderId, L]);

  const draw = async (fresh = false) => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/design-locks/draw', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ design: fresh ? '' : words, fresh, customer: customer || undefined, app_lang: L }) });
      const j = await r.json();
      if (!r.ok) { setMsg(j.message || pick('That did not work.', 'Nahi hua.')); return; }
      setSpec(cleanDesign(j.spec)); setChanged(j.changed || []); if (j.customer) setCustomer(j.customer); setOrderId(j.commitment_id ?? null);
      if (!fresh) setWords('');
      if (!fresh && words.trim() && !(j.changed || []).length) setMsg(pick('No design word found. Say it like "boat neck, puff sleeves, deep back".', 'Koi design shabd nahi mila. Aise boliye: "boat neck, puff sleeves, peeche gehra gala".'));
    } catch { setMsg(pick('That did not work.', 'Nahi hua.')); } finally { setBusy(false); }
  };
  const setField = (k: string, v: string | boolean) => {
    const next = cleanDesign({ ...spec, [k]: v, ...(k === 'garment' ? { length: undefined } : {}) });
    setSpec(next); setChanged([k]); push(next, customer);
  };
  const send = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/design-locks/propose', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spec, customer: customer || undefined, commitment_id: orderId || undefined, app_lang: L }) });
      const j = await r.json();
      if (!r.ok) { setMsg(j.message || pick('That did not work.', 'Nahi hua.')); return; }
      await presentProposal(j.proposal);
    } catch { setMsg(pick('That did not work.', 'Nahi hua.')); } finally { setBusy(false); }
  };
  useEffect(() => {
    setLink(null);
    if (!open) return;
    fetch(`/api/design-locks/${open.id}/link?lang=${L}`).then((r) => r.json()).then(setLink).catch(() => {});
  }, [open, L]);

  const choices = designChoices(spec.garment);
  const lines = designLines(spec, L as DesignLang);
  const waiting = locks.filter((x) => x.status === 'sent').length;
  return (
    <div className="zb-page dl-page" data-voice="design-lock-screen" data-testid="design-lock">
      <PageHead
        title={<span className="inline-flex items-center gap-2"><Icon name="lock" size={20} />Design Lock</span>}
        sub={pick('Say the design: code draws the front and back; the customer approves it on their phone and the approval is sealed with a fingerprint.', 'Design boliye: code aage-peeche ka sketch banata hai; grahak phone par pakka karta hai aur fingerprint se seal hota hai.')}
        actions={<>
          <button type="button" className="zb-btn" data-voice="dl-listen" data-testid="dl-listen" onClick={() => void speak(designLine(spec, L))}><Icon name="volume" size={14} className="mr-1 inline" />{pick('Listen', 'Sunao')}</button>
          <button type="button" className="zb-btn" data-voice="dl-fresh" data-testid="dl-fresh" onClick={() => void draw(true)}>{pick('New design', 'Naya design')}</button>
          <button type="button" className="zb-btn zb-btn-primary" data-voice="dl-send" data-testid="dl-send" disabled={busy} onClick={() => void send()}><Icon name="send" size={14} className="mr-1 inline" />{pick('Send to customer', 'Grahak ko bhejo')}</button>
        </>}
      />
      <div className="dl-say">
        <input data-voice="dl-words" data-testid="dl-words" className="sc-input dl-words" value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void draw(); }}
          placeholder={pick('e.g. boat neck, deep U back, puff sleeves, dori', 'jaise: boat neck, peeche gehra U, puff baju, dori')} aria-label={pick('Describe the design', 'Design bataiye')} />
        <input data-voice="dl-customer" data-testid="dl-customer" className="sc-input dl-cust" value={customer} onChange={(e) => { setCustomer(e.target.value); setOrderId(null); }} placeholder={pick('Customer', 'Grahak')} aria-label={pick('Customer for the design', 'Grahak ka naam')} />
        <button type="button" className="zb-btn zb-btn-primary" data-voice="dl-draw" data-testid="dl-draw" disabled={busy} onClick={() => void draw()}>{pick('Draw', 'Banao')}</button>
      </div>
      {msg && <p className="zb-note" data-testid="dl-msg">{msg}</p>}

      <div className="dl-stage">
        <div className="dl-sketches" data-testid="dl-sketches">
          <DesignSketch spec={spec} view="front" label={pick('Front', 'Aage')} testid="dl-front" />
          <DesignSketch spec={spec} view="back" label={pick('Back', 'Peeche')} testid="dl-back" />
        </div>
        <div className="zb-card dl-picks">
          <ul className="dl-lines" data-testid="dl-lines">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          <div className="dl-fields">
            {FIELDS.map((k) => (
              <label key={k} className={`dl-field ${changed.includes(k) ? 'dl-changed' : ''}`}>
                <span>{pick(FIELD_LABEL[k][0], FIELD_LABEL[k][1])}</span>
                <select data-voice={`dl-field-${k}`} data-testid={`dl-field-${k}`} className="sc-input" value={(spec as any)[k]} disabled={k === 'sleeveStyle' && spec.sleeve === 'sleeveless'}
                  onChange={(e) => setField(k, e.target.value)} aria-label={pick(FIELD_LABEL[k][0], FIELD_LABEL[k][1])}>
                  {choices[k].map((v) => <option key={v} value={v}>{k === 'garment' ? designName(v, null, L) : designName(k, v, L)}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="dl-flags">
            {FLAGS.map((k) => (
              <button key={k} type="button" data-voice={`dl-flag-${k}`} data-testid={`dl-flag-${k}`} aria-pressed={spec[k]} onClick={() => setField(k, !spec[k])}
                className={`zb-filter ${spec[k] ? 'dl-flag-on' : ''} ${changed.includes(k) ? 'dl-changed' : ''}`}>
                {spec[k] ? <Icon name="check" size={12} /> : null}{designName(k, null, L)}
              </button>
            ))}
          </div>
          <p className="zb-sub">{customer ? pick(`For ${customer}.`, `${customer} ke liye.`) : pick('Name the customer before sending.', 'Bhejne se pehle grahak ka naam boliye.')}</p>
        </div>
      </div>

      <h3 className="zb-section">{pick(`Sent designs${waiting ? ` · ${waiting} waiting` : ''}`, `Bheje gaye design${waiting ? ` · ${waiting} intezaar mein` : ''}`)}</h3>
      {!locks.length ? <Empty testid="dl-empty">{pick('No design sent yet. Say: "Kavya blouse: boat neck, puff sleeves, send it".', 'Abhi koi design nahi bheja. Boliye: "Kavya blouse: boat neck, puff sleeves, bhej do".')}</Empty> : (
        <div className="dl-list" data-testid="dl-list">
          {locks.map((x) => (
            <button key={x.id} type="button" data-voice="dl-open" data-testid="dl-row" className="dl-row" onClick={() => setOpen(x)}>
              <span className="dl-row-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: designSketchSvg(x.spec, 'front', { ink: '#e5e7eb', paper: '#0b0f14', accent: '#2dd4bf' }) }} />
              <span className="dl-row-main"><b>{x.customer_name}</b><small>{designLines(x.spec, L).slice(0, 3).join(' · ')}</small></span>
              <span className="dl-row-side">{statusChip(x.status)}<small>{when(x.decided_at || x.created_at)}</small></span>
            </button>
          ))}
        </div>
      )}

      <SideSheet open={!!open} title={open ? `${open.customer_name} · Design Lock` : ''} onClose={() => setOpen(null)} testid="dl-sheet">
        {open && (
          <>
            <div className="dl-sketches dl-sketches-sm">
              <DesignSketch spec={open.spec} view="front" label={pick('Front', 'Aage')} />
              <DesignSketch spec={open.spec} view="back" label={pick('Back', 'Peeche')} />
            </div>
            <Facts rows={[
              [pick('Status', 'Haal'), statusChip(open.status)],
              [pick('Design', 'Design'), designLines(open.spec, L).join(', ')],
              [pick('Fingerprint', 'Fingerprint'), <code key="h" className="dl-hash" data-testid="dl-hash">{open.spec_hash.slice(0, 16)}</code>],
              ...(open.approval_hash ? [[pick('Approval seal', 'Pakka seal'), <code key="a" className="dl-hash">{open.approval_hash.slice(0, 16)}</code>] as [React.ReactNode, React.ReactNode]] : []),
              ...(open.customer_note ? [[pick('Customer asked', 'Grahak ne kaha'), open.customer_note] as [React.ReactNode, React.ReactNode]] : []),
              [pick('Sent', 'Bheja'), when(open.created_at)],
              ...(open.decided_at ? [[pick('Answered', 'Jawab'), when(open.decided_at)] as [React.ReactNode, React.ReactNode]] : []),
            ]} />
            <p className="zb-sub">{pick('The fingerprint is a SHA-256 of the exact design; the seal adds the customer\'s answer and its time. If the design were changed later, the fingerprint would not match.', 'Fingerprint design ka SHA-256 hai; seal mein grahak ka jawab aur samay judta hai. Baad mein design badle to fingerprint mel nahi khaayega.')}</p>
            {link?.link ? (
              <div className="zb-actions">
                <button type="button" className="zb-btn" data-voice="dl-copy" data-testid="dl-copy" onClick={() => { void navigator.clipboard?.writeText(link.link!).then(() => setMsg(pick('Link copied.', 'Link copy hua.'))).catch(() => {}); }}>{pick('Copy link', 'Link copy karo')}</button>
                {link.wa_url && <a className="zb-btn zb-btn-primary" data-voice="dl-wa" data-testid="dl-wa" href={link.wa_url} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              </div>
            ) : link?.problem ? <p className="zb-note">{pick('No public address yet: run "npm run share" to send the link.', 'Abhi public address nahi hai: link bhejne ke liye "npm run share" chalaiye.')}</p> : null}
            <button type="button" className="zb-btn" data-voice="dl-close" onClick={() => setOpen(null)}>{pick('Close', 'Band karo')}</button>
          </>
        )}
      </SideSheet>
    </div>
  );
};
