// server/providers/geminiUiText.ts — screen text of the Command Center in a language without reviewed strings
// (anything but hi / en / kn / mr). Gemini translates the English table once per language; the result is
// cached on disk (data folder) and always shown with an "unreviewed translation" badge. Placeholders such as
// {label} must survive; numbers and dates are never in this table (code formats them). Offline / quota:
// the English table is returned with fallback: true, and the badge says so.
import fs from 'node:fs';
import path from 'node:path';
import { commandTextTable, finalReplyText, liveCmdLang, DO_NOT_TRANSLATE, namesKept } from '@zubaan/shared';
import { GEMINI_DEFAULT_MODEL } from './gemini.js';
import { primaryModel, reportModel } from './modelRouter.js';
import { dataDir } from '../db.js';

const BASE_DEFAULT = 'https://generativelanguage.googleapis.com/v1beta';
const memo = new Map<string, Record<string, string>>();
const BANNED = /\b(proof|guaranteed|legally binding|will)\b/i;

export interface UiTextResult { lang: string; strings: Record<string, string>; reviewed: boolean; fallback: boolean; code?: string }

function cacheFile(code: string) { return path.join(dataDir, `ui-text-${code}.json`); }

/** Every placeholder of the source is still there, and nothing new was added. */
export function placeholdersKept(src: Record<string, string>, out: Record<string, string>): boolean {
  for (const k of Object.keys(src)) {
    const a = (src[k].match(/\{\w+\}/g) || []).sort().join();
    const b = (String(out[k] ?? '').match(/\{\w+\}/g) || []).sort().join();
    // A key that is empty in the source (en 'stopped') may stay empty.
    if (a !== b || (String(src[k] ?? '').trim() && !String(out[k] ?? '').trim())) return false;
  }
  return true;
}

export async function commandUiText(langIn: string, fetchImpl: typeof fetch = fetch): Promise<UiTextResult> {
  const lang = liveCmdLang(langIn);
  const en = commandTextTable('en');
  if (!lang) return { lang: 'en', strings: en, reviewed: true, fallback: true, code: 'UI_LANG_UNKNOWN' };
  if (lang.code === 'en' || lang.code === 'hi') return { lang: lang.code, strings: commandTextTable(lang.code), reviewed: true, fallback: false };
  const hit = memo.get(lang.code);
  if (hit) return { lang: lang.code, strings: hit, reviewed: false, fallback: false };
  try {
    const cached = JSON.parse(fs.readFileSync(cacheFile(lang.code), 'utf8'));
    if (placeholdersKept(en, cached) && namesKept(en, cached)) { memo.set(lang.code, cached); return { lang: lang.code, strings: cached, reviewed: false, fallback: false }; }
  } catch { /* not cached yet */ }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { lang: lang.code, strings: en, reviewed: false, fallback: true, code: 'UI_TEXT_OFFLINE' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  const model = process.env.GEMINI_MODEL || primaryModel('lite') || GEMINI_DEFAULT_MODEL;
  const t0 = Date.now();
  try {
    const r = await fetchImpl(`${process.env.GEMINI_API_BASE || BASE_DEFAULT}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `Translate the values of this JSON object of short app screen labels into ${lang.name}, simple and polite, for a small shop owner. Keep every key. Keep every {placeholder} exactly. Never translate these names, keep them exactly as written: ${DO_NOT_TRANSLATE.join(', ')}. Return only the JSON object.` }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(en) }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 2000 },
      }),
      signal: ctrl.signal,
    });
    reportModel(model, r.ok, r.status, Date.now() - t0);
    if (!r.ok) return { lang: lang.code, strings: en, reviewed: false, fallback: true, code: r.status === 429 ? 'UI_TEXT_RATE_LIMIT' : 'UI_TEXT_UPSTREAM' };
    const j: any = await r.json();
    const out = JSON.parse(finalReplyText(j?.candidates?.[0]?.content?.parts) || '{}');
    if (!placeholdersKept(en, out) || !namesKept(en, out) || Object.values(out).some((v) => BANNED.test(String(v)))) return { lang: lang.code, strings: en, reviewed: false, fallback: true, code: 'UI_TEXT_REJECTED' };
    memo.set(lang.code, out);
    try { fs.writeFileSync(cacheFile(lang.code), JSON.stringify(out)); } catch { /* cache is optional */ }
    return { lang: lang.code, strings: out, reviewed: false, fallback: false };
  } catch (e: any) {
    return { lang: lang.code, strings: en, reviewed: false, fallback: true, code: e?.name === 'AbortError' ? 'UI_TEXT_TIMEOUT' : 'UI_TEXT_NETWORK' };
  } finally {
    clearTimeout(timer);
  }
}
