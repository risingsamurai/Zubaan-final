// shared/billCheck.ts — Bill Check (Feature 3; was "Bill Jaanch"). Pure: every check, total and ₹ difference here is
// computed by CODE. The model only reads the printed bill; its numbers are inputs that the owner can confirm or correct.

export type BillStatus = 'clear' | 'check';
export interface BillField<T> { value: T | null; status: BillStatus }
export interface BillLine {
  description: string;
  quantity: number | null;
  unit: string | null;
  rate: number | null;
  amount: number | null;
  status: BillStatus;
}
export interface BillTerm { kind: string; text: string; explanation: string }
export interface BillExtract {
  supplier: BillField<string>;
  bill_number: BillField<string>;
  date: BillField<string>;
  lines: BillLine[];
  tax: BillField<number>;
  discount: BillField<number>;
  total: BillField<number>;
  due_date: BillField<string>;
  delivery_date: BillField<string>;
  payment_terms: BillField<string>;
  terms: BillTerm[];
}

export type FindingKind = 'line_math' | 'total_math' | 'quantity' | 'price_rise' | 'late_delivery' | 'duplicate' | 'check_field';
export interface BillFinding {
  kind: FindingKind;
  severity: 'red' | 'amber';
  /** index into lines, when the finding is about one line */
  line: number | null;
  /** ₹ the owner may pay more than expected (positive), computed by code; 0 when not about money */
  impact: number;
  vars: Record<string, string | number>;
}

export interface PastPrice { supplier: string; item: string; unit: string | null; rate: number; bill_date: string | null }
export interface SavedBillRef { id: number; supplier: string; bill_number: string }
export interface NeedOrder { commitment_id: number; customer_name: string; delivery_date: string | null }
export interface NeedDep { id: number; name: string; supplier: string | null; expected_date: string | null; orders: NeedOrder[] }
export interface BillContext { pastPrices: PastPrice[]; savedBills: SavedBillRef[]; deps: NeedDep[] }

export const BILL_MAX_BYTES = 8 * 1024 * 1024;
export const BILL_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;

/** paise: all money math is done on whole paise so 0.1 + 0.2 never shows up as a difference */
const p = (n: number) => Math.round(n * 100);
const r = (paise: number) => paise / 100;

/** ₹ with Indian grouping; up to 2 decimals only when there are paise */
export function billMoney(n: number): string {
  const neg = n < 0;
  const v = Math.abs(n);
  const s = v.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return `${neg ? '-' : ''}₹${s}`;
}

export function normName(s: string | null | undefined): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const STOP = new Set(['the', 'and', 'for', 'per', 'mtr', 'metre', 'meter', 'pcs', 'piece', 'pieces', 'roll', 'kg', 'cloth', 'kapda']);
const tokens = (s: string) => normName(s).split(' ').filter((t) => t.length >= 3 && !STOP.has(t) && !/^\d+$/.test(t));

/** Same item or supplier by code: equal after normalising, one contains the other, or they share a real word. */
export function sameThing(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normName(a);
  const y = normName(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const tb = new Set(tokens(y));
  return tokens(x).some((t) => tb.has(t));
}

/** A quantity written in a part's name ("Silk 50 m", "buttons x 200") — the amount the owner ordered. */
export function quantityInName(name: string): number | null {
  const m = String(name).match(/(\d+(?:\.\d+)?)\s*(?:m\b|mtr|metre|meter|kg|pcs|pieces|piece|nos|x)?/i);
  return m ? Number(m[1]) : null;
}

/** sum of line amounts ± tax/discount, in rupees (code) */
export function billExpectedTotal(x: BillExtract): number {
  const lines = x.lines.reduce((s, l) => s + p(Number(l.amount ?? 0)), 0);
  return r(lines + p(Number(x.tax.value ?? 0)) - p(Number(x.discount.value ?? 0)));
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86400000);

/** Every check, by code. Fields the owner has not confirmed ("check") are listed first and still checked. */
export function checkBill(x: BillExtract, ctx: BillContext): BillFinding[] {
  const out: BillFinding[] = [];
  const supplier = x.supplier.value || '';

  // 0. numbers the owner should confirm before trusting the findings
  x.lines.forEach((l, i) => {
    if (l.status === 'check') out.push({ kind: 'check_field', severity: 'amber', line: i, impact: 0, vars: { field: l.description || `line ${i + 1}` } });
  });
  if (x.total.status === 'check') out.push({ kind: 'check_field', severity: 'amber', line: null, impact: 0, vars: { field: 'total' } });

  // 1. arithmetic per line: quantity × rate = amount
  x.lines.forEach((l, i) => {
    if (l.quantity == null || l.rate == null || l.amount == null) return;
    const want = Math.round(l.quantity * p(l.rate));
    const got = p(l.amount);
    if (Math.abs(got - want) >= 1) {
      out.push({ kind: 'line_math', severity: 'red', line: i, impact: r(got - want), vars: { item: l.description, qty: l.quantity, rate: billMoney(l.rate), want: billMoney(r(want)), got: billMoney(l.amount), diff: billMoney(r(Math.abs(got - want))) } });
    }
  });

  // 2. the total: sum of lines ± tax/discount
  if (x.total.value != null) {
    const want = p(billExpectedTotal(x));
    const got = p(x.total.value);
    if (Math.abs(got - want) >= 1) {
      out.push({ kind: 'total_math', severity: 'red', line: null, impact: r(got - want), vars: { want: billMoney(r(want)), got: billMoney(r(got)), diff: billMoney(r(Math.abs(got - want))) } });
    }
  }

  // 3. against what the owner ordered (ChainMind parts from this supplier)
  const myDeps = ctx.deps.filter((d) => !d.supplier || !supplier || sameThing(d.supplier, supplier));
  x.lines.forEach((l, i) => {
    if (l.quantity == null) return;
    const dep = myDeps.find((d) => sameThing(d.name, l.description) && quantityInName(d.name) != null);
    const ordered = dep ? quantityInName(dep.name) : null;
    if (dep && ordered != null && Math.abs(ordered - l.quantity) > 1e-9) {
      const extra = l.quantity - ordered;
      const impact = l.rate != null ? r(Math.round(extra * p(l.rate))) : 0;
      out.push({ kind: 'quantity', severity: extra > 0 ? 'red' : 'amber', line: i, impact, vars: { item: l.description, billed: l.quantity, ordered, unit: l.unit || '', part: dep.name, diff: billMoney(Math.abs(impact)) } });
    }
  });

  // 4. against the last price from the same supplier for the same item
  x.lines.forEach((l, i) => {
    if (l.rate == null) return;
    const last = ctx.pastPrices
      .filter((pp) => sameThing(pp.supplier, supplier) && sameThing(pp.item, l.description))
      .sort((a, b) => String(b.bill_date || '').localeCompare(String(a.bill_date || '')))[0];
    if (last && p(l.rate) > p(last.rate)) {
      const per = r(p(l.rate) - p(last.rate));
      const impact = l.quantity != null ? r(Math.round(l.quantity * p(per))) : per;
      out.push({ kind: 'price_rise', severity: 'amber', line: i, impact, vars: { item: l.description, old: billMoney(last.rate), now: billMoney(l.rate), per: billMoney(per), diff: billMoney(impact), when: last.bill_date || '' } });
    }
  });

  // 5. delivery date against the dates the linked orders need
  const deliv = x.delivery_date.value;
  if (deliv && /^\d{4}-\d{2}-\d{2}/.test(deliv)) {
    for (const d of myDeps) {
      if (!x.lines.some((l) => sameThing(d.name, l.description))) continue;
      for (const o of d.orders) {
        if (!o.delivery_date) continue;
        const late = daysBetween(o.delivery_date, deliv);
        if (late > 0) out.push({ kind: 'late_delivery', severity: 'red', line: null, impact: 0, vars: { part: d.name, dep_id: d.id, customer: o.customer_name, commitment_id: o.commitment_id, need: o.delivery_date.slice(0, 10), arrives: deliv.slice(0, 10), days: late } });
      }
    }
  }

  // 6. the same bill saved before
  const no = normName(x.bill_number.value);
  if (no) {
    const dup = ctx.savedBills.find((b) => normName(b.bill_number) === no && sameThing(b.supplier, supplier));
    if (dup) out.push({ kind: 'duplicate', severity: 'red', line: null, impact: 0, vars: { bill: x.bill_number.value || '', id: dup.id } });
  }
  return out;
}

/** "2 things to check · ₹240 more than expected" — counts and the ₹ sum, by code (check_field rows are not counted as money). */
export function billSummary(findings: BillFinding[]): { count: number; extra: number } {
  const money = findings.filter((f) => f.kind !== 'check_field' && f.kind !== 'total_math');
  const extra = r(money.reduce((s, f) => s + Math.max(0, p(f.impact)), 0));
  return { count: findings.filter((f) => f.kind !== 'check_field').length, extra };
}

type L = 'en' | 'hi';
const T: Record<L, Record<string, string>> = {
  en: {
    none: 'This bill matches your records. Nothing to check.',
    summary: '{n} {things} to check',
    summaryMoney: '{n} {things} to check · {extra} more than expected',
    line_math: '{item}: {qty} × {rate} is {want}, the bill says {got} ({diff} off).',
    total_math: 'The lines add up to {want}, the bill total is {got} ({diff} off).',
    quantity: '{item}: billed {billed} {unit}, you ordered {ordered} {unit} ({diff}).',
    price_rise: '{item}: rate {now}, last time {old} (+{per} each, {diff} on this bill).',
    late_delivery: '{part} arrives {arrives}; {customer}\'s order needs it by {need} ({days} days late).',
    duplicate: 'Bill {bill} from this supplier is already saved.',
    check_field: 'Please check this number: {field}.',
    terms: 'Explanation, not legal advice.',
    message: 'Namaste {supplier} ji. About bill {bill}: {lines} Please check and send a corrected bill. Thank you.',
  },
  hi: {
    none: 'Yeh bill aapke record se milta hai. Kuch check karne ko nahi.',
    summary: '{n} {things} check karni hain',
    summaryMoney: '{n} {things} check karni hain · {extra} zyada lag raha hai',
    line_math: '{item}: {qty} × {rate} = {want}, bill mein {got} ({diff} ka farq).',
    total_math: 'Lines ka jod {want}, bill ka total {got} ({diff} ka farq).',
    quantity: '{item}: bill mein {billed} {unit}, aapne {ordered} {unit} mangaya tha ({diff}).',
    price_rise: '{item}: rate {now}, pichhli baar {old} (+{per} har ek, is bill par {diff}).',
    late_delivery: '{part} {arrives} ko aayega; {customer} ke order ko {need} tak chahiye ({days} din late).',
    duplicate: 'Is supplier ka bill {bill} pehle se save hai.',
    check_field: 'Yeh number check kijiye: {field}.',
    terms: 'Samjhaane ke liye, kanooni salaah nahi.',
    message: 'Namaste {supplier} ji. Bill {bill} ke baare mein: {lines} Kripya check karke sahi bill bhejiye. Dhanyavaad.',
  },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
const lang = (l?: string | null): L => (String(l || '').startsWith('hi') ? 'hi' : 'en');

export function billText(l: string | null | undefined, key: string, vars: Record<string, string | number> = {}): string {
  const t = T[lang(l)];
  return fill(t[key] ?? T.en[key] ?? key, vars).replace(/\s+/g, ' ').replace(/ \(\)/g, '').trim();
}
export function findingText(l: string | null | undefined, f: BillFinding): string { return billText(l, f.kind, f.vars); }
export function summaryLine(l: string | null | undefined, findings: BillFinding[]): string {
  const s = billSummary(findings);
  if (!s.count) return billText(l, 'none');
  const things = lang(l) === 'hi' ? (s.count === 1 ? 'baat' : 'baatein') : (s.count === 1 ? 'thing' : 'things');
  return billText(l, s.extra > 0 ? 'summaryMoney' : 'summary', { n: s.count, things, extra: billMoney(s.extra) });
}
/** The spoken line: the summary plus at most the top 2 money findings. */
export function spokenSummary(l: string | null | undefined, findings: BillFinding[]): string {
  const top = findings.filter((f) => f.kind !== 'check_field').sort((a, b) => (a.severity === b.severity ? Math.abs(b.impact) - Math.abs(a.impact) : a.severity === 'red' ? -1 : 1)).slice(0, 2);
  return [summaryLine(l, findings) + '.', ...top.map((f) => findingText(l, f))].join(' ');
}
/** Polite supplier message (WhatsApp ask → yes → open; the owner presses send). Lists only the money/quantity findings. */
export function supplierMessage(l: string | null | undefined, x: BillExtract, findings: BillFinding[]): string {
  const rows = findings.filter((f) => ['line_math', 'total_math', 'quantity', 'price_rise'].includes(f.kind)).map((f) => findingText(l, f));
  return billText(l, 'message', { supplier: x.supplier.value || '', bill: x.bill_number.value || '', lines: rows.join(' ') });
}

/** Apply an owner's correction of one extracted number ("check this" → clear). Returns a new extract. */
export function confirmBillField(x: BillExtract, field: string, line: number | null, value: number | null): BillExtract {
  const y: BillExtract = JSON.parse(JSON.stringify(x));
  if (line != null && y.lines[line]) {
    const l = y.lines[line];
    if (field === 'quantity' || field === 'rate' || field === 'amount') (l as any)[field] = value ?? (l as any)[field];
    l.status = 'clear';
  } else if (field === 'total' || field === 'tax' || field === 'discount') {
    const f = (y as any)[field] as BillField<number>;
    if (value != null) f.value = value;
    f.status = 'clear';
  }
  return y;
}

/** The model's raw JSON → a safe BillExtract (strings trimmed, numbers parsed, unknown statuses → 'check'). */
export function normalizeBill(raw: any): BillExtract {
  const num = (v: unknown): number | null => {
    if (v == null || v === '') return null;
    const n = Number(String(v).replace(/[₹,\s]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const st = (s: unknown): BillStatus => (s === 'clear' ? 'clear' : 'check');
  const sf = (f: any): BillField<string> => ({ value: f?.value != null && String(f.value).trim() ? String(f.value).trim().slice(0, 200) : null, status: st(f?.status) });
  const nf = (f: any): BillField<number> => ({ value: num(f?.value), status: f?.value == null ? 'clear' : st(f?.status) });
  return {
    supplier: sf(raw?.supplier), bill_number: sf(raw?.bill_number), date: sf(raw?.date),
    lines: (Array.isArray(raw?.lines) ? raw.lines : []).slice(0, 60).map((l: any) => ({
      description: String(l?.description || '').trim().slice(0, 120), quantity: num(l?.quantity), unit: l?.unit ? String(l.unit).slice(0, 16) : null,
      rate: num(l?.rate), amount: num(l?.amount), status: st(l?.status),
    })),
    tax: nf(raw?.tax), discount: nf(raw?.discount), total: nf(raw?.total),
    due_date: sf(raw?.due_date), delivery_date: sf(raw?.delivery_date), payment_terms: sf(raw?.payment_terms),
    terms: (Array.isArray(raw?.terms) ? raw.terms : []).slice(0, 8).map((t: any) => ({ kind: String(t?.kind || 'other').slice(0, 30), text: String(t?.text || '').slice(0, 300), explanation: String(t?.explanation || '').slice(0, 300) })),
  };
}
