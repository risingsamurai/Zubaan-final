// client/modules/PhoneContacts.tsx — Settings → Phone contacts. Only saved contacts whose number is also on
// the server's CALL_ALLOWLIST can be called. Shows whether calling is set up (names of missing env vars only).
import React, { useCallback, useEffect, useState } from 'react';
import { tx } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { Metrics, Empty } from '../ui/Page';

interface Contact { id: number; name: string; phone_masked: string; role: string; language: string | null }
interface Setup { provider: string; missing: string[]; public_ok: boolean; public_problem: string | null; warning: string | null; allowlist_count: number; ready: boolean }

export const PhoneContacts: React.FC = () => {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('supplier');
  const [lang, setLang] = useState('hi');
  const [msg, setMsg] = useState<string | null>(null);

  const refresh = useCallback(() => {
    fetch('/api/contacts').then((r) => r.json()).then((j) => setContacts(j.contacts || [])).catch(() => {});
    fetch('/api/calls/setup').then((r) => r.json()).then(setSetup).catch(() => {});
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);

  const add = async (v?: { name: string; phone: string; role: string }): Promise<boolean> => {
    setMsg(null);
    const body = { name: v?.name ?? name, phone: v?.phone ?? phone, role: v?.role ?? role, language: lang };
    const r = await fetch('/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(`${j.error}: ${j.message} ${j.next_step || ''}`); return false; }
    setName(''); setPhone('');
    refresh();
    return true;
  };
  const remove = async (id: number) => {
    await fetch(`/api/contacts/${id}/remove`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    refresh();
  };
  // Voice (App parses, asks "haan" first): fill the form, then press the same Add / Remove handlers as the buttons
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      const c = d.contact;
      if (!c) return;
      if (d.action === 'fill' && c.kind === 'add') { setName(c.name); setPhone(c.phone); setRole(c.role); return; }
      if (d.action !== 'confirm') return;
      if (c.kind === 'add') { void add({ name: c.name, phone: c.phone, role: c.role }).then((ok) => d.done?.(ok)); return; }
      const hit = contacts.find((x) => x.name.toLowerCase() === String(c.name).toLowerCase()) || contacts.find((x) => x.name.toLowerCase().includes(String(c.name).toLowerCase()));
      if (!hit) { d.done?.(false); return; }
      void remove(hit.id).then(() => d.done?.(true));
    };
    window.addEventListener('zubaan:contact-voice', on);
    return () => window.removeEventListener('zubaan:contact-voice', on);
  });

  const input = 'h-8 min-w-0 rounded-md border border-white/10 bg-[#0f0f0f] px-2 text-[13px] text-zinc-100';
  const count = (r: string) => contacts.filter((c) => c.role === r).length;

  return (
    <div className="space-y-3 py-2" data-testid="phone-contacts" style={{ containerType: 'inline-size' }}>
      <div>
        <span className="block text-sm font-medium text-gray-200">{tx('Phone contacts')}</span>
        <span className="text-xs text-gray-400">{tx('Zubaan sirf in numbers par call kar sakta hai, aur tabhi jab ye server .env ke CALL_ALLOWLIST mein bhi hon. Call AI karta hai aur pehle yahi batata hai.')}</span>
      </div>
      <Metrics testid="contact-metrics" items={[
        { label: tx("Phone contacts"), value: contacts.length },
        { label: tx("Supplier"), value: count("supplier") },
        { label: tx("Karigar"), value: count("karigar") },
        { label: tx("Customer"), value: count("customer") },
      ]} />
      {setup && (
        <div className={`text-xs ${setup.ready ? 'text-emerald-300' : 'text-amber-300'}`} data-testid="call-setup">
          {setup.ready
            ? `${tx('Calling is set up')} (${setup.provider}, ${setup.allowlist_count} allowlist)`
            : `${tx('Call abhi set nahi hai')}: ${[...setup.missing, ...(setup.public_problem ? [setup.public_problem] : [])].join(', ')}`}
          {setup.warning === 'tunnel' && ` · ${tx('trycloudflare address changes on restart')}`}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tx('Name')} data-voice="contact-name" className={input} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" data-voice="contact-phone" className={input} inputMode="tel" />
        <select value={role} onChange={(e) => setRole(e.target.value)} data-voice="contact-role" className={input}>
          <option value="supplier">{tx('Supplier')}</option>
          <option value="karigar">{tx('Karigar')}</option>
          <option value="customer">{tx('Customer')}</option>
          <option value="other">{tx('Other')}</option>
        </select>
        <select value={lang} onChange={(e) => setLang(e.target.value)} data-voice="contact-lang" className={input}>
          <option value="hi">हिन्दी</option>
          <option value="en">English</option>
          <option value="kn">ಕನ್ನಡ</option>
          <option value="mr">मराठी</option>
        </select>
        <button type="button" data-voice="contact-add" onClick={() => void add()} className="zb-btn">{tx('Add contact')}</button>
      </div>
      {msg && <div className="text-xs text-amber-300">{msg}</div>}
      {contacts.length === 0 ? <Empty testid="contact-empty">{tx('Abhi koi contact nahi. Boliye: "Raju supplier 98765 43210 contact jodo"')}</Empty> : (
      <div className="zb-compact" style={{ display: 'flex' }}>
        {contacts.map((c) => (
          <div key={c.id} className="zb-crow" data-testid="contact-row">
            <span className="zb-c1 font-medium">{c.name}</span>
            <span className="zb-c2"><button type="button" data-voice="contact-remove" onClick={() => void remove(c.id)} className="text-xs text-zinc-500 hover:text-zinc-200">{tx('Remove')}</button></span>
            <span className="zb-c3 tabular-nums">{c.phone_masked}</span>
            <span className="zb-c4 text-gray-400">{tx(c.role === 'supplier' ? 'Supplier' : c.role === 'karigar' ? 'Karigar' : c.role === 'customer' ? 'Customer' : 'Other')} · {c.language || '—'}</span>
          </div>
        ))}
      </div>)}
    </div>
  );
};
