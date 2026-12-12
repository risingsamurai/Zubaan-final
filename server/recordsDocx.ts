// server/recordsDocx.ts — Records "Export to Word": one .docx of the whole view for a date range.
// Read-only: it only SELECTs (via recordsRows/recordsSummary) and reads saved bill images. Nothing is written.
// Every number in it is the same code-made number the Records page shows.
import fs from 'node:fs';
import path from 'node:path';
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, HeadingLevel,
  Header, Footer, PageNumber, PageOrientation, ImageRun, ShadingType, BorderStyle, PageBreak,
} from 'docx';
import { recMoney, istDay, RECORDS_TABS, type RecordsTab } from '@zubaan/shared';
import { db, dataDir } from './db.js';
import { recordsRows, recordsSummary, rangeOf } from './records.js';

type L = 'en' | 'hi';
const FONT = 'Noto Sans';
const FONT_HI = 'Noto Sans Devanagari';

const T = {
  title: { en: 'Shop records', hi: 'दुकान का रिकॉर्ड' },
  range: { en: 'Period', hi: 'अवधि' },
  all: { en: 'All time', hi: 'शुरू से अब तक' },
  made: { en: 'Made on', hi: 'बनाया गया' },
  chain_ok: { en: 'Record chain checked: intact', hi: 'रिकॉर्ड चेन जाँची गई: सही है' },
  chain_bad: { en: 'Record chain checked: a break was found', hi: 'रिकॉर्ड चेन जाँची गई: एक टूट मिली' },
  read_only: { en: 'This file is a copy for reading. Changes in it do not change the shop records.', hi: 'यह फ़ाइल पढ़ने के लिए एक कॉपी है। इसमें बदलाव से दुकान का रिकॉर्ड नहीं बदलता।' },
  summary: { en: 'Summary', hi: 'सारांश' },
  metric: { en: 'Item', hi: 'चीज़' },
  value: { en: 'Amount', hi: 'रकम' },
  earned: { en: 'Total earned', hi: 'कुल कमाई' },
  to_collect: { en: 'To collect', hi: 'लेना बाकी' },
  overdue: { en: 'Overdue', hi: 'देरी वाला बकाया' },
  spent: { en: 'Spent', hi: 'खर्च' },
  net: { en: 'Net', hi: 'बचत' },
  orders: { en: 'Orders', hi: 'ऑर्डर' },
  not_tracked: { en: 'not tracked yet', hi: 'अभी दर्ज नहीं होता' },
  rows: { en: 'rows', hi: 'पंक्तियाँ' },
  none: { en: 'Nothing in this period.', hi: 'इस अवधि में कुछ नहीं।' },
  images: { en: 'Saved bill photos', hi: 'सेव की गई बिल फ़ोटो' },
  page: { en: 'Page', hi: 'पेज' },
  of: { en: 'of', hi: 'में से' },
  bills_s: { en: 'Supplier bills', hi: 'सप्लायर बिल' },
  workers_s: { en: 'Workers', hi: 'कारीगर' },
  expenses_s: { en: 'Expenses', hi: 'खर्चे' },
  supplier_pay_s: { en: 'Supplier payments', hi: 'सप्लायर भुगतान' },
} as const;
const t = (k: keyof typeof T, l: L) => T[k][l];

export const TAB_TITLE: Record<RecordsTab, { en: string; hi: string }> = {
  orders: { en: 'Orders', hi: 'ऑर्डर' }, payments: { en: 'Payments', hi: 'भुगतान' }, customers: { en: 'Customers', hi: 'ग्राहक' },
  suppliers: { en: 'Suppliers', hi: 'सप्लायर' }, workers: { en: 'Workers', hi: 'कारीगर' }, activity: { en: 'Activity', hi: 'गतिविधि' },
};
// Columns per tab: [field, en, hi, money?]
type Col = [string, string, string, boolean?];
export const DOCX_COLS: Record<RecordsTab, Col[]> = {
  orders: [['id', '#', '#'], ['customer', 'Customer', 'ग्राहक'], ['phone', 'Phone', 'फ़ोन'], ['item', 'Item', 'सामान'], ['total', 'Total', 'कुल', true], ['paid', 'Paid', 'मिला', true], ['balance', 'Balance', 'बाकी', true], ['due', 'Due', 'तारीख'], ['created', 'Created', 'बना'], ['status_label', 'Status', 'स्थिति']],
  payments: [['date', 'Date', 'तारीख'], ['customer', 'Customer', 'ग्राहक'], ['item', 'Item', 'सामान'], ['kind', 'Type', 'प्रकार'], ['amount', 'Amount', 'रकम', true], ['commitment_id', 'Order #', 'ऑर्डर #']],
  customers: [['customer', 'Customer', 'ग्राहक'], ['phone', 'Phone', 'फ़ोन'], ['orders', 'Orders', 'ऑर्डर'], ['billed', 'Billed', 'कुल बिल', true], ['paid', 'Paid', 'मिला', true], ['balance', 'Balance', 'बाकी', true], ['last_order', 'Last order', 'आखिरी ऑर्डर']],
  suppliers: [['supplier', 'Supplier', 'सप्लायर'], ['bills', 'Bills', 'बिल'], ['total', 'Total', 'कुल', true], ['last_bill', 'Last bill', 'आखिरी बिल'], ['flagged', 'Flagged', 'गड़बड़'], ['rate_changes', 'Rate changes', 'रेट बदले']],
  workers: [['worker', 'Worker', 'कारीगर'], ['phone', 'Phone', 'फ़ोन'], ['language', 'Language', 'भाषा'], ['pieces', 'Pieces', 'नग'], ['earned', 'Earned', 'कमाया', true], ['advances', 'Advances', 'एडवांस', true], ['paid', 'Paid', 'दिया', true], ['owed', 'Owed', 'देना बाकी', true], ['status', 'Status', 'स्थिति']],
  activity: [['date', 'Date', 'तारीख'], ['what', 'What', 'क्या'], ['who', 'Who', 'कौन'], ['actor', 'By', 'किसने'], ['amount', 'Amount', 'रकम', true], ['commitment_id', 'Order #', 'ऑर्डर #']],
};
const WIDE = (tab: RecordsTab) => DOCX_COLS[tab].length > 7;

const run = (text: string, l: L, o: { bold?: boolean; size?: number; color?: string } = {}) =>
  new TextRun({ text, bold: o.bold, size: o.size, color: o.color, font: { ascii: FONT, hAnsi: FONT, cs: FONT_HI, eastAsia: FONT_HI }, ...(l === 'hi' ? { language: { value: 'hi-IN' } } as any : {}) });
const para = (text: string, l: L, o: { bold?: boolean; size?: number; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]; after?: number } = {}) =>
  new Paragraph({ children: [run(text, l, o)], alignment: o.align, heading: o.heading, spacing: { after: o.after ?? 80 } });

const border = { style: BorderStyle.SINGLE, size: 4, color: 'D0D5DD' };
const borders = { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border };
function table(head: string[], rows: string[][], money: boolean[], l: L): Table {
  const cell = (text: string, i: number, h: boolean, zebra: boolean) => new TableCell({
    children: [new Paragraph({ children: [run(text, l, { bold: h, size: 18, color: h ? 'FFFFFF' : '1D2939' })], alignment: money[i] ? AlignmentType.RIGHT : AlignmentType.LEFT })],
    shading: h ? { type: ShadingType.CLEAR, color: 'auto', fill: '1F4E79' } : zebra ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F4F7' } : undefined,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
  });
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, borders,
    rows: [
      new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, i, true, false)) }),
      ...rows.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false, ri % 2 === 1)) })),
    ],
  });
}

// Value words shown in the Hindi file in Devanagari (the stored values stay as they are).
const HI_VALUE: Record<string, string> = {
  pending: 'बाकी', due_soon: 'जल्दी देना', overdue: 'देरी हुई', completed: 'पूरा हुआ', cancelled: 'रद्द', disputed: 'विवाद',
  payment: 'भुगतान', advance: 'एडवांस', created: 'ऑर्डर बना', bill: 'बिल', worker_payment: 'कारीगर को भुगतान', worker_advance: 'कारीगर को एडवांस',
  expense: 'खर्चा', owner: 'मालिक', customer: 'ग्राहक', clear: 'साफ़', not_sent: 'नहीं भेजा', confirmed: 'माना', disputed_w: 'गलत बताया',
};
const EN_VALUE: Record<string, string> = { due_soon: 'Due soon', worker_payment: 'Worker payment', worker_advance: 'Worker advance', not_sent: 'Not sent' };
const word = (v: unknown, l: L) => { const k = String(v); return l === 'hi' ? HI_VALUE[k] ?? k : EN_VALUE[k] ?? k; };
const WORD_COLS = new Set(['status', 'kind', 'what', 'actor']);
const fmt = (v: unknown, money: boolean | undefined) => v === null || v === undefined || v === '' ? '—' : money ? recMoney(Number(v)) : String(v);

function headerFooter(l: L, shop: string, rangeText: string) {
  return {
    headers: { default: new Header({ children: [para(`${shop} · ${t('title', l)} · ${rangeText}`, l, { size: 16, color: '667085', align: AlignmentType.RIGHT })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
      run(`${t('page', l)} `, l, { size: 16, color: '667085' }),
      new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '667085', font: FONT }),
      run(` ${t('of', l)} `, l, { size: 16, color: '667085' }),
      new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '667085', font: FONT }),
    ] })] }) },
  };
}

function billImages(owner: number, r: { from: string; to: string; period: string }) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bills'").get()) return [];
  const rows = db.prepare('SELECT id, supplier, bill_number, bill_date, created_at, image_file, image_mime FROM bills WHERE owner_id = ? AND image_file IS NOT NULL ORDER BY id').all(owner) as any[];
  const out: Array<{ caption: string; data: Buffer; type: 'jpg' | 'png' | 'gif' | 'bmp' }> = [];
  for (const b of rows) {
    const day = istDay(b.bill_date || b.created_at);
    if (r.period !== 'all' && (day < r.from || day > r.to)) continue;
    const file = path.join(dataDir, 'bills', path.basename(String(b.image_file)));
    if (!fs.existsSync(file)) continue;
    const data = fs.readFileSync(file);
    const type = /png/.test(b.image_mime || '') || data.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : 'jpg';
    out.push({ caption: `${b.supplier}${b.bill_number ? ` · ${b.bill_number}` : ''} · ${day}`, data, type });
  }
  return out;
}

/** Size of a JPEG/PNG in pixels (for the aspect ratio), by reading its header. */
function imageSize(b: Buffer): { w: number; h: number } {
  if (b.subarray(0, 4).toString('hex') === '89504e47') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  let i = 2;
  while (i < b.length - 9) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return { w: 800, h: 1000 };
}

export interface DocxResult { name: string; buffer: Buffer; counts: Record<RecordsTab, number>; images: number }
export async function recordsDocx(owner: number, q: { period?: unknown; from?: unknown; to?: unknown; lang?: unknown }, now = Date.now()): Promise<DocxResult> {
  const l: L = String(q.lang || '').startsWith('en') ? 'en' : 'hi';
  const r = rangeOf(q, now);
  const s = recordsSummary(owner, q, now);
  const shop = (db.prepare('SELECT name FROM owners WHERE id = ?').get(owner) as { name?: string } | undefined)?.name || 'Zubaan';
  const rangeText = r.period === 'all' ? t('all', l) : `${r.from} – ${r.to}`;
  const hf = headerFooter(l, shop, rangeText);
  const madeAt = new Date(now + 330 * 60000).toISOString().replace('T', ' ').slice(0, 16) + ' IST';

  const nt = (v: number | null) => (v === null ? t('not_tracked', l) : recMoney(v));
  const summaryRows: string[][] = [
    [t('earned', l), recMoney(s.earned)],
    [t('to_collect', l), `${recMoney(s.to_collect)} (${s.to_collect_count})`],
    [t('overdue', l), `${recMoney(s.overdue)} (${s.overdue_count})`],
    [t('spent', l), recMoney(s.spent.total)],
    [`   ${t('bills_s', l)}`, nt(s.spent.bills)],
    [`   ${t('workers_s', l)}`, nt(s.spent.workers)],
    [`   ${t('expenses_s', l)}`, nt(s.spent.expenses)],
    [`   ${t('supplier_pay_s', l)}`, nt(s.spent.supplier_payments)],
    [t('net', l), recMoney(s.net)],
    [t('orders', l), String(s.orders.total)],
  ];

  const cover = [
    new Paragraph({ spacing: { before: 2400 } }),
    para(shop, l, { bold: true, size: 56, color: '1F4E79', align: AlignmentType.CENTER, after: 200 }),
    para(t('title', l), l, { size: 36, align: AlignmentType.CENTER, after: 400 }),
    para(`${t('range', l)}: ${rangeText}`, l, { size: 24, align: AlignmentType.CENTER }),
    para(`${t('made', l)}: ${madeAt}`, l, { size: 24, align: AlignmentType.CENTER }),
    para(`${s.chain.ok ? t('chain_ok', l) : t('chain_bad', l)} · ${s.chain.entries}`, l, { size: 22, color: s.chain.ok ? '067647' : 'B42318', align: AlignmentType.CENTER, after: 400 }),
    para(t('read_only', l), l, { size: 18, color: '667085', align: AlignmentType.CENTER }),
    new Paragraph({ children: [new PageBreak()] }),
    para(t('summary', l), l, { heading: HeadingLevel.HEADING_1, bold: true, size: 32, after: 160 }),
    table([t('metric', l), t('value', l)], summaryRows, [false, true], l),
  ];

  const counts = {} as Record<RecordsTab, number>;
  const sections: any[] = [{ properties: {}, ...hf, children: cover }];
  for (const tab of RECORDS_TABS) {
    const { rows } = recordsRows(owner, { ...q, type: tab, lang: l });
    counts[tab] = rows.length;
    const cols = DOCX_COLS[tab];
    const body = rows.map((row) => cols.map(([k, , , m]) => {
      if (k === 'status_label') return l === 'en' ? String(row.status_label) : word(row.status, l);
      return WORD_COLS.has(k) && row[k] != null ? word(row[k], l) : fmt(row[k], m);
    }));
    sections.push({
      properties: WIDE(tab) ? { page: { size: { orientation: PageOrientation.LANDSCAPE } } } : {},
      ...hf,
      children: [
        para(`${TAB_TITLE[tab][l]} · ${rows.length} ${t('rows', l)}`, l, { heading: HeadingLevel.HEADING_1, bold: true, size: 32, after: 160 }),
        rows.length ? table(cols.map((c) => (l === 'en' ? c[1] : c[2])), body, cols.map((c) => !!c[3]), l) : para(t('none', l), l, { color: '667085' }),
      ],
    });
  }
  const imgs = billImages(owner, r);
  if (imgs.length) {
    const children: Paragraph[] = [para(t('images', l), l, { heading: HeadingLevel.HEADING_1, bold: true, size: 32, after: 160 })];
    for (const im of imgs) {
      const { w, h } = imageSize(im.data);
      const width = Math.min(450, w); const height = Math.round((width * h) / Math.max(1, w));
      const fit = height > 600 ? { width: Math.round((width * 600) / height), height: 600 } : { width, height };
      children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: im.data, type: im.type, transformation: fit })] }));
      children.push(para(im.caption, l, { size: 18, color: '667085', align: AlignmentType.CENTER, after: 240 }));
    }
    sections.push({ properties: {}, ...hf, children });
  }
  const doc = new Document({
    creator: 'Zubaan', title: `${shop} – ${t('title', l)}`,
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections,
  });
  const buffer = await Packer.toBuffer(doc);
  return { name: `zubaan-records-${r.period === 'all' ? 'all' : `${r.from}_${r.to}`}.docx`, buffer, counts, images: imgs.length };
}
