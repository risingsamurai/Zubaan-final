// scripts/eval-deal.ts — Baat Pakki eval over eval/deal-golden.json.
//   npm run eval:deal            MOCK: the golden spans (hand-written speaker + text) go straight into the deal rules.
//                                 This measures the CODE rules only. No AI, no audio, no network.
//   npm run eval:deal -- --live  LIVE (text only): each haggle's words, WITHOUT speaker labels, go to Gemini with the
//                                 same prompt + span schema; Gemini labels the speakers; the code rules decide.
//                                 There are no audio fixtures, so this does NOT measure listening to real audio.
// Results are printed with their label; a live run with no key prints "not run".
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { resolveDeal, nextQuestion, type DealSpan } from '../shared/deal.js';
import { DEAL_PROMPT, DEAL_SCHEMA, sanitiseSpans, dealModel } from '../server/brain/dealExtractor.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const p of [path.join(root, '.env'), path.join(root, 'server', '.env')]) if (fs.existsSync(p)) dotenv.config({ path: p });
const golden = JSON.parse(fs.readFileSync(path.join(root, 'eval', 'deal-golden.json'), 'utf8'));
const ref = new Date(golden.reference);
const live = process.argv.includes('--live');

function score(c: any, spans: DealSpan[]): { ok: boolean; why: string } {
  const d = resolveDeal(spans, { reference: ref, customers: golden.customers });
  const e = c.expect;
  const q = nextQuestion(d);
  if (e.question) return q?.key === e.question ? { ok: true, why: '' } : { ok: false, why: `question ${q?.key ?? 'none'} ≠ ${e.question}` };
  if (q) return { ok: false, why: `asked ${q.key}` };
  const got = { price: d.price.value, unit: d.unit.value, quantity: d.quantity.value, total: d.total, advance: d.advance.value, balance: d.balance, date: d.date.value ?? null, customer: d.customer.value?.name };
  const bad = Object.entries(got).filter(([k, v]) => v !== e[k]).map(([k, v]) => `${k}=${v}≠${e[k]}`);
  return bad.length ? { ok: false, why: bad.join(', ') } : { ok: true, why: '' };
}

async function liveSpans(text: string): Promise<DealSpan[] | null> {
  const base = process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta';
  const r = await fetch(`${base}/models/${dealModel()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(process.env.GEMINI_API_KEY) },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: DEAL_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: `No audio for this test; the words are in the hint, one line per turn. <hint>${text}</hint>` }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 2000, responseMimeType: 'application/json', responseSchema: DEAL_SCHEMA },
    }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as any;
  const t = (j?.candidates?.[0]?.content?.parts || []).map((p: any) => p?.text || '').join('');
  try { return sanitiseSpans(JSON.parse(t)); } catch { return null; }
}

async function main() {
  let pass = 0;
  if (!live) {
    console.log('Baat Pakki eval — MOCK (hand-written spans → code rules; no AI, no audio)');
    for (const c of golden.cases) { const s = score(c, c.spans); if (s.ok) pass++; else console.log(`  ✗ ${c.id}: ${s.why}`); }
    console.log(`  MOCK: ${pass}/${golden.cases.length} golden haggles decided as expected`);
    process.exit(pass === golden.cases.length ? 0 : 1);
  }
  if (!process.env.GEMINI_API_KEY) { console.log('Baat Pakki eval — LIVE: not run (no GEMINI_API_KEY in .env).'); process.exit(0); }
  console.log(`Baat Pakki eval — LIVE text-only (model ${dealModel()}; speakers labelled by Gemini from words, no audio)`);
  let errors = 0;
  for (const c of golden.cases) {
    try {
      const spans = await liveSpans(c.spans.map((s: DealSpan) => s.text).join('\n'));
      if (!spans) { errors++; console.log(`  ✗ ${c.id}: unreadable reply`); continue; }
      const s = score(c, spans);
      if (s.ok) pass++; else console.log(`  ✗ ${c.id}: ${s.why}`);
    } catch (e: any) { errors++; console.log(`  ✗ ${c.id}: ${String(e?.message || e).replace(/AIza[0-9A-Za-z_-]+/g, '[redacted]')}`); }
    await new Promise((r) => setTimeout(r, 4500)); // free-tier pacing
  }
  console.log(`  LIVE (text-only): ${pass}/${golden.cases.length} as expected, ${errors} request errors`);
  process.exit(0);
}
main().catch((e) => { console.error(String(e?.message || e).replace(/AIza[0-9A-Za-z_-]+/g, '[redacted]')); process.exit(1); });
