// server/search/present.ts — a search / resolve result as an executor step result: a list card (names and items from
// the database, marked strong / possible, "basic search" when no embeddings) and a template say line. Never a write.
import { voiceAck } from '@zubaan/shared';
import type { SearchResult, Resolved } from './meaning.js';

/** Results the Command Center route computed (async) for a plan step; keyed by the step object, never by its args,
 *  so nothing the model sends can stand in for a search result. */
export const STEP_RESULTS = new WeakMap<object, SearchResult | Resolved>();

export function searchStepResult(step: unknown, r: SearchResult, planLang: string, ownerLang: 'hi' | 'en') {
  const names = [...new Set(r.hits.map((h) => h.name))].slice(0, 3).join(', ');
  const say = r.hits.length ? voiceAck(planLang as any, 'searchFound', { n: r.hits.length, name: names }) : voiceAck(planLang as any, 'searchNone');
  const tag = (s: string) => (ownerLang === 'en' ? s : s === 'strong' ? 'pakka' : s === 'possible' ? 'shayad' : 'saadhi khoj');
  const visual = {
    kind: 'list', topic: 'search', source: 'database',
    title: { en: `Search: ${r.query}`, hi: `Khoj: ${r.query}` },
    items: r.hits.map((h) => ({ label: h.name, sub: h.item, tag: `${tag(h.strength)}${r.mode === 'basic' ? ` · ${tag('basic')}` : ''}`, ref_id: h.ref_id })),
  };
  return { step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'show_visual', visual, search: { mode: r.mode, model: r.model, hits: r.hits, ms: r.ms } }, spoken_reply: say };
}

export function resolveStepResult(step: unknown, r: Resolved, planLang: string) {
  const or = ` ${voiceAck(planLang as any, 'orWord')} `;
  const say = r.match ? voiceAck(planLang as any, 'resolvedTo', { name: r.match.name })
    : r.candidates.length ? voiceAck(planLang as any, 'whichOne', { name: r.candidates.map((c) => c.name).join(or) })
    : voiceAck(planLang as any, 'notFound', { name: r.input });
  return { step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'resolved', resolved: r }, spoken_reply: say };
}
