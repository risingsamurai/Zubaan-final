import { db } from './db.js';
import { numberToHindiWords, numberToWords, readbackFor } from '@zubaan/shared';

export interface ProposalPayload {
  kind?: string;
  customer_name?: string;
  total_amount?: number;
  advance_paid?: number;
  balance?: number;
  payment_due_date?: string;
  delivery_date?: string;
  amount?: number;
  commitment_id?: number;
  specification?: string;
  dependency_name?: string;
  expected_date?: string;
  work?: string;
  estimate?: number;
  overpayment?: number;
  [key: string]: unknown;
}

export type ReadbackLang = 'hi' | 'kn' | 'mr' | 'en';

export function normalizeReadbackLang(lang?: string | null): ReadbackLang {
  const l = (lang || 'hi').toLowerCase();
  if (l.startsWith('kn')) return 'kn';
  if (l.startsWith('mr')) return 'mr';
  if (l.startsWith('en')) return 'en';
  return 'hi';
}

function words(n: number | undefined, lang: ReadbackLang): string {
  if (n == null) return '';
  if (lang === 'hi') return numberToHindiWords(n);
  return numberToWords(n, `${lang}-IN`);
}

// Localized read-back templates. kn/mr strings are unreviewed by native speakers.
function localizedReadback(kind: string, payload: ProposalPayload, lang: ReadbackLang): string {
  const cust = payload.customer_name || 'Customer';
  const total = words(payload.total_amount, lang);
  const adv = words(payload.advance_paid, lang);
  const bal = words(payload.balance, lang);
  const amt = words(payload.amount, lang);
  const over = words(payload.overpayment, lang);
  const delivery = payload.delivery_date || '';
  const due = payload.payment_due_date || '';
  const dep = payload.dependency_name || 'Part';
  const spec = payload.specification || 'Spec';

  switch (lang) {
    case 'en': {
      switch (kind) {
        case 'order.new':
          return `${cust}. Total ${total}. Advance ${adv}. Balance ${bal}. ${delivery ? `Delivery ${delivery}.` : due ? `Payment due ${due}.` : ''} Correct?`.replace(/\s+/g, ' ').trim();
        case 'order.payment':
          return payload.overpayment && payload.overpayment > 0
            ? `Note: payment is ${over} more than the balance. ${cust} paid ${amt} in total. Confirm this overpayment?`
            : `${cust} paid ${amt}. Record it?`;
        case 'order.date':
          return `Set ${cust}'s delivery date to ${delivery}. Correct?`;
        case 'dep.delay':
          return `${dep} has not arrived. Mark it delayed?`;
        case 'dep.link':
          return payload.customer_name ? `Add ${dep} to ${cust}'s order?` : `Add ${dep}?`;
        case 'dep.update':
          return `${dep} will arrive by ${payload.expected_date || ''}. Update it?`;
        case 'spec.create':
        case 'spec.revise':
          return `Save spec "${spec}"?`;
        default:
          return 'Please confirm. Correct?';
      }
    }
    case 'mr': {
      /* unreviewed by native speaker */
      switch (kind) {
        case 'order.new':
          return `${cust}. एकूण ${total}. आगाऊ ${adv}. बाकी ${bal}. ${delivery ? `डिलिव्हरी ${delivery}.` : due ? `पेमेंट देय ${due}.` : ''} बरोबर?`;
        case 'order.payment':
          return payload.overpayment && payload.overpayment > 0
            ? `लक्षात: पेमेंट शिल्लकपेक्षा ${over} जास्त आहे. ${cust} ने एकूण ${amt} दिले. हा जास्त-paid confirm करायचा?`
            : `${cust} ने ${amt} दिले. नोंदवायची?`;
        case 'order.date':
          return `${cust} चा डिलिव्हरी तारीख ${delivery} करायचा. बरोबर?`;
        case 'dep.delay':
          return `${dep} आलेला नाही, उशीर mark करायचा?`;
        case 'dep.link':
          return `${dep} जोडायचा?`;
        case 'dep.update':
          return `${dep} ${payload.expected_date || ''} पर्यंत येईल, update करायचे?`;
        case 'spec.create':
        case 'spec.revise':
          return `स्पेक "${spec}" सेव्ह करायची?`;
        default:
          return 'कृपया पुष्टी करा. बरोबर?';
      }
    }
    case 'kn': {
      /* unreviewed by native speaker */
      switch (kind) {
        case 'order.new':
          return `${cust}. ಒಟ್ಟು ${total}. ಮುಂಗಡ ${adv}. ಬಾಕಿ ${bal}. ${delivery ? `delivery ದಿನಾಂಕ ${delivery}.` : due ? `ಪಾವತಿ ದಿನಾಂಕ ${due}.` : ''} ಸರಿ ಇದೆಯೇ?`;
        case 'order.payment':
          return payload.overpayment && payload.overpayment > 0
            ? `ಗಮನಿಸಿ: ಪಾವತಿ ${over} ಜಾಸ್ತಿ. ${cust}: ಒಟ್ಟು ${amt}. ಸರಿ ಇದೆಯೇ?`
            : `${cust}: ಪಾವತಿ ${amt}. ಸರಿ ಇದೆಯೇ?`;
        case 'order.date':
          return `${cust} delivery ದಿನಾಂಕ ${delivery}. ಸರಿ ಇದೆಯೇ?`;
        case 'dep.delay':
          return `${dep}: late. ಸರಿ ಇದೆಯೇ?`;
        case 'dep.link':
          return `${dep}: add. ಸರಿ ಇದೆಯೇ?`;
        case 'dep.update':
          return `${dep}: ${payload.expected_date || ''}. ಸರಿ ಇದೆಯೇ?`;
        case 'spec.create':
        case 'spec.revise':
          return `spec "${spec}". ಸರಿ ಇದೆಯೇ?`;
        default:
          return 'ಸರಿ ಇದೆಯೇ?';
      }
    }
    default:
      return '';
  }
}

export function generateReadbackText(kind: string, payload: ProposalPayload, lang?: string | null): string {
  // Hindi and English: shared one-script templates that name exactly what will be saved (shared/readback.ts)
  const shared = readbackFor(kind, payload, lang);
  if (shared) return shared;
  const rbLang = normalizeReadbackLang(lang);
  if (rbLang !== 'hi') {
    const localized = localizedReadback(kind, payload, rbLang);
    if (localized) return localized;
  }
  switch (kind) {
    case 'order.new': {
      const cust = payload.customer_name || 'Customer';
      const totalWords = payload.total_amount != null ? numberToHindiWords(payload.total_amount) : '';
      const advWords = payload.advance_paid != null ? numberToHindiWords(payload.advance_paid) : '';
      const balWords = payload.balance != null ? numberToHindiWords(payload.balance) : '';
      const dateStr = payload.delivery_date
        ? `Delivery ${payload.delivery_date}.`
        : payload.payment_due_date
        ? `Paisa dene ki tareekh ${payload.payment_due_date}.`
        : '';
      return `${cust}. Total ${totalWords}. Advance ${advWords}. Baaki ${balWords}. ${dateStr} Sahi hai?`.trim();
    }
    case 'order.payment': {
      const cust = payload.customer_name || 'Customer';
      const amtWords = payload.amount != null ? numberToHindiWords(payload.amount) : '';
      if (payload.overpayment && payload.overpayment > 0) {
        const overWords = numberToHindiWords(payload.overpayment);
        return `Dhyan dein: payment baaki balance se ${overWords} zyada hai. ${cust} ne kul ${amtWords} diye. Kya yeh overpayment confirm karein?`;
      }
      return `${cust} ne ${amtWords} diye. Jama karein?`;
    }
    case 'order.date': {
      const cust = payload.customer_name || 'Customer';
      return `${cust} ka delivery date ${payload.delivery_date || ''} kar rahe hain. Sahi hai?`;
    }
    case 'dep.delay': {
      return `${payload.dependency_name || 'Part'} nahi aaya, delay mark karein?`;
    }
    case 'dep.link': {
      return payload.customer_name
        ? `${payload.customer_name} ke order mein ${payload.dependency_name || 'Part'} jodein?`
        : `${payload.dependency_name || 'Part'} add karein?`;
    }
    case 'dep.update': {
      return `${payload.dependency_name || 'Part'} ${payload.expected_date || ''} tak aayega, update karein?`;
    }
    default:
      return 'Kripya pushti karein. Sahi hai?';
  }
}

// Fixed server-side reply strings, localized. kn/mr unreviewed by native speakers.
export function routeMessage(
  key: 'done' | 'ask_confirm' | 'cancelled' | 'replay_found' | 'fast_confirm' | 'fast_reject' | 'fast_stop' | 'fast_undo',
  lang?: string | null,
  vars?: { name?: string; hash?: string }
): string {
  const l = normalizeReadbackLang(lang);
  const name = vars?.name || '';
  const hash = vars?.hash || '';
  const M: Record<ReadbackLang, Record<string, string>> = {
    hi: {
      done: 'Ho gaya aur tamper-evident record ban gaya.',
      ask_confirm: 'Pehle confirm karein, haan?',
      cancelled: 'Radd kiya gaya.',
      replay_found: `Customer ${name} ki clip aur hash ${hash} mil gayi.`,
      fast_confirm: 'Pushti ho gayi',
      fast_reject: 'Radd kar diya',
      fast_stop: 'Band kar diya',
      fast_undo: 'Wapas kiya',
    },
    en: {
      done: 'Done — a tamper-evident record was created.',
      ask_confirm: 'Please confirm first, okay?',
      cancelled: 'Cancelled.',
      replay_found: `Found the clip and hash ${hash} for ${name}.`,
      fast_confirm: 'Confirmed',
      fast_reject: 'Cancelled',
      fast_stop: 'Stopped',
      fast_undo: 'Undone',
    },
    mr: {
      /* unreviewed by native speaker */
      done: 'झाले — tamper-evident नोंद तयार झाली.',
      ask_confirm: 'आधी confirm करा, बरोबर?',
      cancelled: 'रद्द केले.',
      replay_found: `${name} चा clip आणि hash ${hash} सापडला.`,
      fast_confirm: 'पुष्टी झाली',
      fast_reject: 'रद्द केले',
      fast_stop: 'थांबवले',
      fast_undo: 'मागे केलं',
    },
    kn: {
      /* unreviewed by native speaker */
      done: 'ಆಯಿತು — tamper-evident record ಆಯಿತು.',
      ask_confirm: 'ಮೊದಲು confirm ಮಾಡಿ, ಸರಿ ಇದೆಯೇ?',
      cancelled: 'ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
      replay_found: `${name} clip ಮತ್ತು hash ${hash} ಸಿಗಿತು.`,
      fast_confirm: 'ದೃಢೀಕರಿಸಲಾಗಿದೆ',
      fast_reject: 'ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ',
      fast_stop: 'ನಿಲ್ಲಿಸಲಾಗಿದೆ',
      fast_undo: 'ಹಿಂದಕ್ಕೆ',
    },
  };
  return M[l][key] || M.hi[key];
}

export function createProposal(ownerId: number, kind: string, payload: ProposalPayload, lang?: string | null) {
  // An order said with only a total ("Sunita, 1200 rupees") had no balance, so the card and the read-back showed ₹0.
  // Fill it with the same sum the save uses (total − advance); nothing else changes.
  const p = payload as any;
  if (kind === 'order.new' && p && p.balance === undefined && p.total_amount !== undefined && p.total_amount !== null) {
    payload = { ...p, balance: Number(p.total_amount || 0) - Number(p.advance_paid || 0) } as ProposalPayload;
  }
  const readbackText = generateReadbackText(kind, payload, lang);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 1000).toISOString();

  const stmt = db.prepare(`
    INSERT INTO proposals (owner_id, kind, payload_json, readback_text, status, expires_at, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?)
  `);
  const info = stmt.run(ownerId, kind, JSON.stringify(payload), readbackText, expiresAt, now.toISOString());
  return {
    id: info.lastInsertRowid as number,
    kind,
    payload,
    readback_text: readbackText,
    status: 'pending',
    expires_at: expiresAt,
  };
}

export function getPendingProposal(ownerId: number) {
  const row = db.prepare(`
    SELECT * FROM proposals
    WHERE owner_id = ? AND status = 'pending'
    ORDER BY id DESC LIMIT 1
  `).get(ownerId) as { id: number; kind: string; payload_json: string; readback_text: string; expires_at: string } | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("UPDATE proposals SET status = 'expired', resolved_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      row.id
    );
    return null;
  }
  return {
    ...row,
    payload: JSON.parse(row.payload_json),
  };
}
