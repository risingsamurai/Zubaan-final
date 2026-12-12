// Phone contacts by voice (Settings → Phone contacts). Pure parsing: the phone number is read by code, never a model.
//   "Raju supplier 98765 43210 contact jodo" / "add contact Raju 9876543210 karigar" → add (asks "haan" first)
//   "Raju ka contact hatao" / "remove contact Raju"                                     → remove (asks "haan" first)

export type ContactRole = 'supplier' | 'karigar' | 'customer' | 'other';
export type ContactVoice =
  | { kind: 'add'; name: string; phone: string; role: ContactRole }
  | { kind: 'remove'; name: string };

const ADD = /\b(contact\s+(jodo|jod do|add karo|save karo|banao)|add\s+(a\s+)?contact|naya\s+contact|संपर्क\s+जोड़ो)\b/i;
const REMOVE = /\b(contact\s+(hatao|hata do|delete karo|nikalo)|(remove|delete)\s+(the\s+)?contact|संपर्क\s+हटाओ)\b/i;
const ROLES: Array<[ContactRole, RegExp]> = [
  ['supplier', /\b(supplier|saplayar|सप्लायर)\b/i],
  ['karigar', /\b(karigar|kaarigar|कारीगर)\b/i],
  ['customer', /\b(customer|grahak|ग्राहक)\b/i],
];
const FILLER = /\b(ka|ki|ke|ko|se|number|naam|name|phone|mobile|role|aur|and|the|a|ji ka|wala)\b/gi;

/** Indian mobile number from digits spoken with spaces ("98765 43210"); +91 / leading 0 dropped. */
export function phoneFromSpeech(text: string): string | null {
  const digits = (text.match(/[\d०-९]/g) || []).map((d) => String('०१२३४५६७८९'.indexOf(d) >= 0 ? '०१२३४५६७८९'.indexOf(d) : d)).join('');
  const d = digits.replace(/^(91|0)(?=\d{10}$)/, '');
  return /^\d{10}$/.test(d) ? d : null;
}

function cleanName(s: string): string {
  return s.replace(/[\d०-९+]+/g, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
    .split(' ').filter(Boolean).slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

export function parseContactVoice(text: string): ContactVoice | null {
  const t = String(text || '').trim();
  if (REMOVE.test(t)) {
    const name = cleanName(t.replace(REMOVE, ' '));
    return name ? { kind: 'remove', name } : null;
  }
  if (ADD.test(t)) {
    const phone = phoneFromSpeech(t);
    if (!phone) return null;
    let rest = t.replace(ADD, ' ');
    let role: ContactRole = 'other';
    for (const [r, re] of ROLES) if (re.test(rest)) { role = r; rest = rest.replace(re, ' '); break; }
    const name = cleanName(rest);
    return name ? { kind: 'add', name, phone, role } : null;
  }
  return null;
}

/** Read-back with the number in groups, from code ("98765 43210"). */
export function contactReadback(c: ContactVoice, lang: 'hi' | 'en' = 'hi'): string {
  if (c.kind === 'remove') return lang === 'en' ? `Remove contact ${c.name}? Say yes to remove.` : `${c.name} ka contact hatana hai? Haan boliye.`;
  const num = `${c.phone.slice(0, 5)} ${c.phone.slice(5)}`;
  return lang === 'en' ? `${c.name}, ${c.role}, ${num}. Save the contact? Say yes to save.` : `${c.name}, ${c.role}, ${num}. Contact save karoon? Haan boliye.`;
}

/** "likho" / "type karna hai" on the shop page: focus the text box. */
export const SHOP_TYPE_PHRASE = /^(likho|likhna hai|type karna hai|type karo|type|लिखो|लिखना है|i want to type)[.!?]?$/i;
