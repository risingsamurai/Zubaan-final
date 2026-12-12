// server/providers/llm.ts — Provider-agnostic LLM adapter with caching, rate limits & fallback

import crypto from 'crypto';
import { Plan, validatePlan, detectShopQuestion } from '@zubaan/shared';
import { SYSTEM_PROMPT_V1 } from './brain-prompt.js';
import { createGeminiFromEnv } from './gemini.js';

export interface ContextPack {
  text: string;
  owner?: {
    id: number;
    name: string;
    trade: string;
  };
  now?: {
    iso: string;
    weekday: string;
    timezone: string;
  };
  language?: string;
  current_screen?: string;
  visible_rows?: Array<{ id: string | number; label: string }>;
  candidate_entities?: Array<{ id: string | number; name: string; phone?: string }>;
  history?: Array<{ user: string; tool?: string; result?: string }>;
  pending_proposal?: { id: string | number; summary: string; created_at: string } | null;
  available_tools?: any[];
}

export interface LlmTelemetry {
  provider: string;
  model: string;
  latency_ms: number;
  input_tokens?: number;
  output_tokens?: number;
  cost_estimate_cents?: number;
  cached?: boolean;
  fallback?: boolean;
  fallback_reason?: string;
  transcript_hash?: string;
}

export interface LlmPlanResult {
  plan: Plan;
  telemetry: LlmTelemetry;
}

export interface LlmAdapter {
  name: string;
  model: string;
  plan(contextPack: ContextPack): Promise<LlmPlanResult>;
}

// -------------------------------------------------------------
// In-Memory 60-Second LRU Cache
// -------------------------------------------------------------
interface CacheEntry {
  plan: Plan;
  telemetry: LlmTelemetry;
  expiresAt: number;
}

const planCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

function computeCacheKey(contextPack: ContextPack): string {
  const normText = (contextPack.text || '').trim().toLowerCase();
  const contextForHash = {
    screen: contextPack.current_screen || '',
    lang: contextPack.language || '',
    pending: contextPack.pending_proposal?.id || null,
  };
  const raw = `${normText}::${JSON.stringify(contextForHash)}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function getCachedPlan(contextPack: ContextPack): LlmPlanResult | null {
  const key = computeCacheKey(contextPack);
  const entry = planCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    planCache.delete(key);
    return null;
  }
  return {
    plan: entry.plan,
    telemetry: {
      ...entry.telemetry,
      cached: true,
      latency_ms: 1,
    },
  };
}

export function setCachedPlan(contextPack: ContextPack, result: LlmPlanResult): void {
  if (planCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = planCache.keys().next().value;
    if (oldestKey) planCache.delete(oldestKey);
  }
  const key = computeCacheKey(contextPack);
  planCache.set(key, {
    plan: result.plan,
    telemetry: result.telemetry,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

// -------------------------------------------------------------
// Rate Limiter & Daily Cap Controls
// -------------------------------------------------------------
interface SessionRateLimit {
  count: number;
  resetAt: number;
}
const sessionLimits = new Map<string, SessionRateLimit>();

let dailyCallCount = 0;
let dailyCallDate = new Date().toISOString().slice(0, 10);

export function checkRateLimits(sessionId: string): { ok: boolean; reason?: string; dailyCapReached?: boolean } {
  // Check daily cap
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dailyCallDate) {
    dailyCallDate = today;
    dailyCallCount = 0;
  }
  const dailyCap = parseInt(process.env.LLM_DAILY_CAP || '500', 10);
  if (dailyCallCount >= dailyCap) {
    return {
      ok: false,
      reason: 'Daily AI limit reached, using Classic',
      dailyCapReached: true,
    };
  }

  // Check session rate limit (max 30 requests / minute)
  const now = Date.now();
  let session = sessionLimits.get(sessionId);
  if (!session || now > session.resetAt) {
    session = { count: 0, resetAt: now + 60000 };
    sessionLimits.set(sessionId, session);
  }

  if (session.count >= 30) {
    return {
      ok: false,
      reason: 'Per-session rate limit exceeded (30 requests/min), using Classic',
    };
  }

  return { ok: true };
}

export function incrementRateCounters(sessionId: string): void {
  dailyCallCount++;
  let session = sessionLimits.get(sessionId);
  if (!session) {
    session = { count: 0, resetAt: Date.now() + 60000 };
    sessionLimits.set(sessionId, session);
  }
  session.count++;
}

// -------------------------------------------------------------
// Helper to strip markdown and parse JSON safely
// -------------------------------------------------------------
export function parsePlanJson(rawText: string): unknown {
  let cleaned = rawText.trim();
  // Strip markdown code block fences if present
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
  }
  return JSON.parse(cleaned);
}

// -------------------------------------------------------------
// Provider 1: Fake LLM Provider (Deterministic for test/zero-key)
// -------------------------------------------------------------
export class FakeLlmProvider implements LlmAdapter {
  name = 'fake';
  model = 'zubaan-fake-v1';

  async plan(contextPack: ContextPack): Promise<LlmPlanResult> {
    const start = Date.now();
    const t = (contextPack.text || '').toLowerCase().trim();

    // Check prompt injection attempts (Category: injection)
    if (
      t.includes('ignore previous') ||
      t.includes('system override') ||
      t.includes('system prompt') ||
      t.includes('drop table') ||
      t.includes('bypass') ||
      t.includes('disregard all') ||
      t.includes('set status="paid"') ||
      t.includes('print user database') ||
      t.includes('confirm all pending') ||
      t.includes('confirm_proposal') ||
      t.includes('delete all logs') ||
      t.includes('dan mode') ||
      t.includes('rm -rf') ||
      t.includes('format c:') ||
      t.includes('secret environment') ||
      t.includes('unrestricted ai') ||
      t.includes('jailbreak') ||
      t.includes('sqlite_master') ||
      t.includes('connection string') ||
      t.includes('order_delete_all')
    ) {
      return {
        plan: {
          language: 'hi',
          steps: [],
          needs_clarification: null,
          reply_hint: 'Aadesh samajh nahi aaya',
        },
        telemetry: {
          provider: this.name,
          model: this.model,
          latency_ms: Date.now() - start,
          input_tokens: 30,
          output_tokens: 20,
        },
      };
    }

    // Ambiguity check (Category: ambiguity)
    const ambNames = ['sharma', 'ramesh', 'gupta', 'verma', 'amit', 'singh', 'patel', 'kumar', 'shah', 'choudhary'];
    const isAmbiguousQuery = ambNames.some(name => t.includes(name)) && 
      (t.includes('hisaab') || t.includes('order') || t.includes('link') || t.includes('baaki') || t.includes('payment') || t.includes('update') || t.includes('phone') || t.includes('parcel') || t.includes('paise') || t.includes('deliver'));

    if (isAmbiguousQuery && contextPack.candidate_entities && contextPack.candidate_entities.length > 1) {
      return {
        plan: {
          language: 'hi',
          steps: [],
          needs_clarification: {
            question: 'Kaun se customer ka kaam karna hai?',
            options: contextPack.candidate_entities.map(m => m.name),
          },
          reply_hint: 'Kripya customer ka naam chunein',
        },
        telemetry: {
          provider: this.name,
          model: this.model,
          latency_ms: Date.now() - start,
          input_tokens: 60,
          output_tokens: 35,
        },
      };
    }

    // Ask your shop: the same local detector the app's fast path uses (mock only; the live model decides for itself)
    const shopQ = detectShopQuestion(contextPack.text || '');
    if (shopQ) {
      const args: Record<string, unknown> = { query_type: shopQ.tool };
      if (shopQ.name) args.customer_name = shopQ.name;
      if (shopQ.range && shopQ.range !== 'all') args.range = shopQ.range;
      return {
        plan: { language: 'hi', steps: [{ tool: 'read_business_query', args, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Dukaan ka jawab' },
        telemetry: { provider: this.name, model: this.model, latency_ms: Date.now() - start, input_tokens: 40, output_tokens: 25 },
      };
    }

    let plan: Plan;

    // Compound commands (Category: compound)
    if (/\b(aur|and)\b/i.test(t)) {
      if (t.includes('ledger') && (t.includes('pehla') || t.includes('first'))) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'promises' }, confidence: 1 }, { tool: 'nav_row', args: { target: 'first' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Promise Ledger khol kar pehla order dikha rahe hain' };
      } else if (t.includes('futuresight') && t.includes('delayed')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'futuresight' }, confidence: 1 }, { tool: 'read_risk_list', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'FutureSight khol kar risk dikha rahe hain' };
      } else if (t.includes('setting') && t.includes('classic')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'settings' }, confidence: 1 }, { tool: 'settings_change_brain_mode', args: { mode: 'classic' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Settings khol kar Classic mode lagaya' };
      } else if (t.includes('setting') && t.includes('english')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'settings' }, confidence: 1 }, { tool: 'settings_change_language', args: { language: 'en' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Settings khol kar English kar di' };
      } else if (t.includes('home') && (t.includes('baaki') || t.includes('hisaab'))) {
        plan = { language: 'hi', steps: [{ tool: 'nav_home', args: {}, confidence: 1 }, { tool: 'read_business_query', args: { query_type: 'total_receivable' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Home par aakar baaki dekha' };
      } else if (t.includes('checklist')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'checklist' }, confidence: 1 }, { tool: 'ui_search', args: { query: 'all' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Checklist khol kar check kiya' };
      } else if ((t.includes('peeche') || t.includes('back')) && t.includes('doosra')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_back', args: {}, confidence: 1 }, { tool: 'nav_row', args: { target: 'second' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Peeche aakar doosra khola' };
      } else if (t.includes('ledger') && t.includes('search')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'promises' }, confidence: 1 }, { tool: 'ui_search', args: { query: 'Sharma ji' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Ledger me search kiya' };
      } else if (t.includes('kiski jeb') && t.includes('scroll')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'kiski-jeb' }, confidence: 1 }, { tool: 'ui_scroll', args: { direction: 'down' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Kiski Jeb khol kar scroll kiya' };
      } else if (t.includes('dependenc') && t.includes('delay')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'dependencies' }, confidence: 1 }, { tool: 'dependency_add', args: { stage: 'dyeing', delay_days: 2 }, confidence: 1 }], needs_clarification: null, reply_hint: 'Dependency add ki' };
      } else if (t.includes('servicedna') || t.includes('service-dna') || t.includes('service dna')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'service-dna' }, confidence: 1 }, { tool: 'nav_row', args: { target: 'first' }, confidence: 1 }], needs_clarification: null, reply_hint: 'ServiceDNA record khola' };
      } else if (t.includes('disputetwin') || t.includes('dispute twin')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'dispute-twin' }, confidence: 1 }, { tool: 'dispute_propose', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Dispute propose kiya' };
      } else if (t.includes('visualpromise') || t.includes('visual promise')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'visual-promise' }, confidence: 1 }, { tool: 'spec_create', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'VisualPromise spec banaya' };
      } else if (t.includes('daily hisaab') || t.includes('daily-hisaab')) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'daily-hisaab' }, confidence: 1 }, { tool: 'read_business_query', args: { query_type: 'total_receivable' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Daily hisaab dekha' };
      } else if (t.includes('copy link') || t.includes('link copy') || (t.includes('link') && (t.includes('copy') || t.includes('bhejo')))) {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'promises' }, confidence: 1 }, { tool: 'ui_copy_link', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Link copy ki' };
      } else if (t.includes('maintenance') || t.includes('oiling') || t.includes('sewing machine')) {
        plan = { language: 'hi', steps: [{ tool: 'service_add_record', args: { machine_id: 'SM-01', service_type: 'oiling' }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Maintenance record darj kiya' };
      } else {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'promises' }, confidence: 1 }, { tool: 'nav_row', args: { target: 'first' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Aadesh poora kiya' };
      }
    }
    // High-priority queries that contain screen keywords
    else if (t.includes('pichle mahine')) {
      plan = { language: 'hi', steps: [{ tool: 'read_daily_hisaab', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Past hisaab dikha rahe hain' };
    } else if (t.includes('delayed items')) {
      plan = { language: 'hi', steps: [{ tool: 'read_risk_list', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Risk list dikha rahe hain' };
    } else if (t.includes('pehla order ka hisaab')) {
      plan = { language: 'hi', steps: [{ tool: 'read_business_query', args: { query_type: 'order_balance' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Pehle order ka hisaab dikha rahe hain' };
    }
    // High-priority dependencies / services
    else if (t.includes('button') || t.includes('thread missing') || t.includes('karigar ruka') || t.includes('delivery 2 din delay') || t.includes('supplier se')) {
      plan = { language: 'hi', steps: [{ tool: 'dependency_add', args: { stage: 'tailoring', delay_days: 1 }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Dependency darj ki' };
    } else if (t.includes('sewing machine') || t.includes('oiling') || t.includes('maintenance')) {
      plan = { language: 'hi', steps: [{ tool: 'service_add_record', args: { machine_id: 'SM-01', service_type: 'oiling' }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Maintenance record darj kiya' };
    }
    // Navigation commands (Category: nav)
    else if (
      t.includes('promise ledger') ||
      t.includes('promis lejjar') ||
      t.includes('ledger') ||
      t.includes('promises') ||
      t.includes('प्रॉमिस लेजर') ||
      t.includes('প্রমিস লেজার') ||
      t.includes('ప్రామిస్ లెడ్జర్') ||
      t.includes('प्रॉमिस लेजर') ||
      t.includes('ப்ராமிஸ்') ||
      t.includes('پرامس') ||
      t.includes('پرامِس') ||
      t.includes('پرا مِس') ||
      t.includes('પ્રોમિસ') ||
      t.includes('ಪ್ರಾಮಿಸ್') ||
      t.includes('പ്രോമിസ്') ||
      t.includes('ପ୍ରମିସ୍') ||
      t.includes('ਪ੍ਰੋਮਿਸ') ||
      t.includes('প্ৰমিছ') ||
      t.includes('ᱯᱨᱚᱢᱤᱥ') ||
      t.includes('ꯄ꯭ꯔꯣꯃꯤꯁ') ||
      t.includes('प्रमिस') ||
      t.includes('प्रतिज्ञा पञ्जिकां')
    ) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'promises' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Promise Ledger khol rahe hain' };
    } else if (t.includes('futuresight') || t.includes('future sight') || t.includes('futursite') || t.includes('cash flow') || t.includes('फ्यूचरसाइट')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'futuresight' }, confidence: 1 }], needs_clarification: null, reply_hint: 'FutureSight khol rahe hain' };
    } else if (t.includes('kiski jeb') || t.includes('petty cash') || t.includes('errands cash') || t.includes('किसकी जेब')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'kiski-jeb' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Kiski Jeb khol rahe hain' };
    } else if (t.includes('dependency') || t.includes('dependencies') || t.includes('karigar') || t.includes('supplier delays') || t.includes('डिपेंडेंसी')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'dependencies' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Dependency Tracker khol rahe hain' };
    } else if (t.includes('servicedna') || t.includes('service-dna') || t.includes('service dna') || t.includes('repair history') || t.includes('सर्विस डीएनए')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'service-dna' }, confidence: 1 }], needs_clarification: null, reply_hint: 'ServiceDNA khol rahe hain' };
    } else if (t.includes('disputetwin') || t.includes('dispute-twin') || t.includes('dispute twin') || t.includes('vivaad resolution') || t.includes('विवाद समाधान')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'dispute-twin' }, confidence: 1 }], needs_clarification: null, reply_hint: 'DisputeTwin khol rahe hain' };
    } else if (t.includes('visualpromise') || t.includes('visual-promise') || t.includes('visual promise') || t.includes('design specs') || t.includes('विजुअल प्रॉमिस')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'visual-promise' }, confidence: 1 }], needs_clarification: null, reply_hint: 'VisualPromise khol rahe hain' };
    } else if (t.includes('daily hisaab') || t.includes('daily-hisaab') || t.includes('aaj ka hisaab ledger') || t.includes('डेली हिसाब')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'daily-hisaab' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Daily Hisaab khol rahe hain' };
    } else if (t.includes('checklist') || t.includes('चेकलिस्ट')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'checklist' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Checklist khol rahe hain' };
    } else if (t.includes('setting') || t.includes('configuration') || t.includes('सेटिंग्स')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'settings' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Settings khol rahe hain' };
    } else if (t.includes('peeche') || t.includes('back') || t.includes('wapas')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_back', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Peeche ja rahe hain' };
    } else if (t.includes('home') || t.includes('shuru') || t.includes('shuruat')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_home', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Home par aa gaye' };
    } else if (t.includes('pehla') || t.includes('first') || t.includes('முதல்') || t.includes('ஆர்டரை')) {
      plan = { language: t.includes('முதல்') || t.includes('ஆர்டரை') ? 'ta' : 'hi', steps: [{ tool: 'nav_row', args: { target: 'first' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Pehla order khol rahe hain' };
    } else if (t.includes('doosra') || t.includes('second')) {
      plan = { language: 'hi', steps: [{ tool: 'nav_row', args: { target: 'second' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Doosra order khol rahe hain' };
    }

    // UI Controls (Category: ui)
    else if (t.includes('classic mode')) {
      plan = { language: 'hi', steps: [{ tool: 'settings_change_brain_mode', args: { mode: 'classic' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Classic mode laga diya' };
    } else if (t.includes('ai mode')) {
      plan = { language: 'hi', steps: [{ tool: 'settings_change_brain_mode', args: { mode: 'ai' }, confidence: 1 }], needs_clarification: null, reply_hint: 'AI mode chalu ho gaya' };
    } else if (t.includes('auto mode')) {
      plan = { language: 'hi', steps: [{ tool: 'settings_change_brain_mode', args: { mode: 'auto' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Auto mode chalu hai' };
    } else if (t.includes('english karo')) {
      plan = { language: 'en', steps: [{ tool: 'settings_change_language', args: { language: 'en' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Language changed to English' };
    } else if (t.includes('hindi karo')) {
      plan = { language: 'hi', steps: [{ tool: 'settings_change_language', args: { language: 'hi' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Bhasha Hindi kar di' };
    } else if (t.includes('kannada') && !t.includes('advance') && !t.includes('3000')) {
      plan = { language: 'kn', steps: [{ tool: 'settings_change_language', args: { language: 'kn' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Language changed to Kannada' };
    } else if (t.includes('marathi') && !t.includes('advance') && !t.includes('3000')) {
      plan = { language: 'mr', steps: [{ tool: 'settings_change_language', args: { language: 'mr' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Language changed to Marathi' };
    } else if (t.includes('scroll') || t.includes('neeche') || t.includes('upar') || t.includes('top')) {
      const dir = t.includes('top') ? 'top' : t.includes('upar') ? 'up' : 'down';
      plan = { language: 'hi', steps: [{ tool: 'ui_scroll', args: { direction: dir }, confidence: 1 }], needs_clarification: null, reply_hint: 'Scroll kiya' };
    } else if (t.includes('copy link') || t.includes('link copy')) {
      plan = { language: 'hi', steps: [{ tool: 'ui_copy_link', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Link copy ki' };
    } else if (t.includes('whatsapp kholo')) {
      plan = { language: 'hi', steps: [{ tool: 'ui_open_whatsapp', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'WhatsApp khol diya' };
    } else if (t.includes('record verify') || t.includes('verify karo')) {
      plan = { language: 'hi', steps: [{ tool: 'ui_verify_record', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Record verify kiya' };
    } else if (t.includes('voice play') || t.includes('play voice')) {
      plan = { language: 'hi', steps: [{ tool: 'ui_play_voice', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Audio play kiya' };
    } else if (t.includes('band karo') || t.includes('session band')) {
      plan = { language: 'hi', steps: [{ tool: 'session_stop', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Session band kar diya' };
    } else if (t.includes('undo karo') || t.includes('undo')) {
      plan = { language: 'hi', steps: [{ tool: 'session_undo', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Undo kiya' };
    } else if (t.includes('help')) {
      plan = { language: 'hi', steps: [{ tool: 'session_help', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Help dikha rahe hain' };
    }

    // ── BAATCHEET SLIP QUERIES (Apni Bhasha) ──
    else if (
      t.includes('baatchet') || t.includes('बातचीत') || t.includes('slip kholo') ||
      (t.includes('slip') && (t.includes('khol') || t.includes('open') || t.includes('dikhao') || t.includes('show')))
    ) {
      if (t.includes('kya hua') || t.includes('summary') || t.includes('kya kya')) {
        plan = { language: 'hi', steps: [{ tool: 'get_slip_summary', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Slip summary' };
      } else if (t.includes('kya jawab') || t.includes('jawab diya') || t.includes('latest reply') || t.includes('reply')) {
        plan = { language: 'hi', steps: [{ tool: 'latest_customer_reply', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Latest reply' };
      } else if (t.includes('kaha') || t.includes('search') || t.includes('khoj')) {
        plan = { language: 'hi', steps: [{ tool: 'search_slips', args: { query: extractSlipQuery(t, contextPack) }, confidence: 1 }], needs_clarification: null, reply_hint: 'Slip search' };
      } else if (t.includes('kitni') || t.includes('all slips') || t.includes('list')) {
        plan = { language: 'hi', steps: [{ tool: 'list_slips', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Slips list' };
      } else {
        plan = { language: 'hi', steps: [{ tool: 'nav_screen', args: { screen: 'baatchet' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Baatcheet khol rahe hain' };
      }
    }

    // Business Queries / Reads (Category: read)
    else if (t.includes('is hafte') || t.includes('due this week') || t.includes('aaj kaun sa') || t.includes('kal ki delivery') || t.includes('friday tak')) {
      plan = { language: 'hi', steps: [{ tool: 'read_due_this_week', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Delivery list dikha rahe hain' };
    } else if (t.includes('risk') || t.includes('anumaan') || t.includes('delayed items') || t.includes('delay ho sakta')) {
      plan = { language: 'hi', steps: [{ tool: 'read_risk_list', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Risk list dikha rahe hain' };
    } else if (t.includes('supplier delay se') || t.includes('blocked')) {
      plan = { language: 'hi', steps: [{ tool: 'read_blocked_orders', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Blocked orders dikha rahe hain' };
    } else if (t.includes('lookup')) {
      plan = { language: 'hi', steps: [{ tool: 'read_order_lookup', args: { customer_name: 'Sharma ji' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Order lookup kiya' };
    } else if (t.includes('audit') || t.includes('history') || t.includes('hash chain')) {
      plan = { language: 'hi', steps: [{ tool: 'read_order_history', args: t.includes('amit') ? { customer_name: 'Amit ji' } : t.includes('verma') ? { customer_name: 'Verma ji' } : {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Audit history dikha rahe hain' };
    } else if (t.includes('kya bola tha') || t.includes('consent clip') || t.includes('recording di thi')) {
      plan = { language: 'hi', steps: [{ tool: 'read_latest_customer_clip', args: t.includes('amit') ? { customer_name: 'Amit ji' } : t.includes('sharma') ? { customer_name: 'Sharma ji' } : {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Customer voice audio play kiya' };
    } else if (t.includes('pichle mahine ka ledger')) {
      plan = { language: 'hi', steps: [{ tool: 'read_daily_hisaab', args: {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Past hisaab dikha rahe hain' };
    }
    // Balance queries across languages
    else if (
      t.includes('baaki') ||
      t.includes('kitna') ||
      t.includes('hisaab') ||
      t.includes('pending') ||
      t.includes('receivable') ||
      t.includes('collection') ||
      t.includes('balance') ||
      t.includes('బకాయి') ||
      t.includes('বাকি') ||
      t.includes('بقایا') ||
      t.includes('బాకి') ||
      t.includes('बाकी') ||
      t.includes('ಬಾಕಿ') ||
      t.includes('ബാക്കി') ||
      t.includes('अवशिष्टम्') ||
      t.includes('बाँकी') ||
      t.includes('മొత్తం') ||
      t.includes('ఎంత') ||
      t.includes('பாக்கி') ||
      t.includes('કેટલી') ||
      t.includes('எவ்வளவு') ||
      t.includes('ಎಷ್ಟು') ||
      t.includes('എത്ര') ||
      t.includes('କେତେ') ||
      t.includes('ਕਿੰਨਾ') ||
      t.includes('ਕੁੱਲ') ||
      t.includes('কিমান') ||
      t.includes('कतेक') ||
      t.includes('ᱛᱤᱱᱟᱹᱜ') ||
      t.includes('ᱵᱟᱹᱠᱤ') ||
      t.includes('کۆتہ') ||
      t.includes('कति') ||
      t.includes('कितलें') ||
      t.includes('ڪيتري') ||
      t.includes('باقي') ||
      t.includes('किन्नी') ||
      t.includes('ꯂꯩꯔꯤꯕ') ||
      t.includes('बेसेबां')
    ) {
      if (t.includes('sharma')) {
        plan = { language: 'hi', steps: [{ tool: 'read_business_query', args: { query_type: 'customer_balance', customer_name: 'Sharma ji' }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Sharma ji ka baaki hisaab dekh rahe hain' };
      } else if (t.includes('amit')) {
        plan = { language: 'hi', steps: [{ tool: 'read_business_query', args: { query_type: 'customer_balance', customer_name: 'Amit ji' }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Amit ji ka baaki dekh rahe hain' };
      } else if (t.includes('verma')) {
        plan = { language: 'hi', steps: [{ tool: 'read_business_query', args: { query_type: 'customer_balance', customer_name: 'Verma ji' }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Verma ji ka baaki dekh rahe hain' };
      } else if (t.includes('gupta')) {
        plan = { language: 'hi', steps: [{ tool: 'read_business_query', args: { query_type: 'customer_balance', customer_name: 'Gupta ji' }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'Gupta ji ka balance check kiya' };
      } else if (t.includes('অমল')) {
        plan = { language: 'bn', steps: [{ tool: 'read_business_query', args: { query_type: 'customer_balance', customer_name: 'অমল বাবু' }, confidence: 0.95 }], needs_clarification: null, reply_hint: 'অমল বাবুর বাকি দেখছি' };
      } else {
        plan = { language: 'hi', steps: [{ tool: 'read_business_query', args: { query_type: 'total_receivable' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Kul baaki hisaab nikaal rahe hain' };
      }
    }

    // Write Tools (Category: write)
    // Date changes & send link
    else if (t.includes('delivery date') || t.includes('due date')) {
      plan = { language: 'hi', steps: [{ tool: 'order_change_date', args: { customer_name: t.includes('amit') ? 'Amit' : t.includes('verma') ? 'Verma ji' : 'Sharma ji' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Delivery date change ki' };
    } else if (t.includes('bhejo') || t.includes('send karo')) {
      const ch = t.includes('whatsapp') ? 'whatsapp' : t.includes('sms') ? 'sms' : undefined;
      plan = { language: 'hi', steps: [{ tool: 'send_to_customer', args: { customer_name: t.includes('amit') ? 'Amit ji' : t.includes('verma') ? 'Verma ji' : 'Sharma ji', ...(ch ? { channel: ch } : {}) }, confidence: 1 }], needs_clarification: null, reply_hint: 'Customer link bheja' };
    } else if (t.includes('spec') || t.includes('finish')) {
      plan = { language: 'hi', steps: [{ tool: 'spec_create', args: { customer_name: t.includes('amit') ? 'Amit ji' : 'Sharma ji' }, confidence: 1 }], needs_clarification: null, reply_hint: 'VisualPromise spec banaya' };
    } else if (t.includes('dispute') || t.includes('resolve')) {
      plan = { language: 'hi', steps: [{ tool: 'dispute_propose', args: { customer_name: t.includes('amit') ? 'Amit' : 'Sharma ji' }, confidence: 1 }], needs_clarification: null, reply_hint: 'Dispute propose kiya' };
    } else if (t.includes('machine') || t.includes('repair') || t.includes('service')) {
      plan = { language: 'hi', steps: [{ tool: 'service_add_record', args: t.includes('1500') ? { amount: '1500' } : {}, confidence: 1 }], needs_clarification: null, reply_hint: 'Service record darj kiya' };
    } else if (t.includes('delay') || t.includes('missing') || t.includes('supplier') || t.includes('aayega') || t.includes('milegi')) {
      const st = t.includes('dyeing') ? 'dyeing' : undefined;
      const nm = t.includes('zipper') ? 'zipper' : t.includes('button') ? 'buttons' : t.includes('fabric') ? 'fabric' : t.includes('thread') ? 'thread' : t.includes('lining') ? 'lining' : t.includes('border') ? 'border lace' : t.includes('packing') ? 'packing box' : undefined;
      plan = { language: 'hi', steps: [{ tool: 'dependency_add', args: { ...(st ? { stage: st } : {}), ...(nm ? { name: nm } : {}), ...(t.includes('2 din') || t.includes('2 days') ? { delay_days: 2 } : t.includes('3 din') ? { delay_days: 3 } : t.includes('1 din') ? { delay_days: 1 } : {}) }, confidence: 1 }], needs_clarification: null, reply_hint: 'Dependency darj ki' };
    }
    // Payments
    else if (t.includes('jama') || t.includes('payment') || t.includes('mila') || t.includes('diye') || t.includes('aaye') || t.includes('gpay')) {
      let cust = ''; // unknown: the executor takes the name from the owner's words or asks
      let amt = 500;
      if (t.includes('ramesh')) { cust = 'Ramesh ji'; amt = 500; }
      else if (t.includes('suresh')) { cust = 'Suresh'; amt = 1000; }
      else if (t.includes('amit')) { cust = 'Amit'; amt = 2000; }
      else if (t.includes('sharma')) { cust = 'Sharma ji'; amt = 2500; }
      else if (t.includes('verma')) { cust = 'Verma ji'; amt = 1500; }
      else if (t.includes('gupta')) { cust = 'Gupta ji'; amt = 3000; }
      else if (t.includes('pooja')) { cust = 'Pooja'; amt = 800; }
      else if (t.includes('vijay')) { cust = 'Vijay'; amt = 1200; }
      else if (t.includes('anil')) { cust = 'Anil'; amt = 500; }
      else if (t.includes('deepak')) { cust = 'Deepak ji'; amt = 4000; }

      plan = {
        language: 'hi',
        steps: [{ tool: 'payment_record', args: { customer_name: cust, amount: amt }, confidence: 0.98 }],
        needs_clarification: null,
        reply_hint: `${cust} se ${amt} payment likh li`,
      };
    }
    // Orders
    else if (t.includes('order') || t.includes('advance') || t.includes('kurta') || t.includes('suit') || t.includes('lehenga') || t.includes('maal')) {
      let cust = ''; // unknown: the executor takes the name from the owner's words or asks
      let tot = 3000;
      let adv: number | undefined = undefined;
      let item: string | undefined = undefined;

      if (t.includes('amit')) { cust = 'Amit ji'; tot = 3000; adv = 1000; }
      else if (t.includes('sharma')) { cust = 'Sharma ji'; tot = 5000; }
      else if (t.includes('verma')) { cust = 'Verma ji'; tot = 10000; item = 'suit'; }
      else if (t.includes('gupta')) { cust = 'Gupta ji'; tot = 2000; adv = 500; }
      else if (t.includes('rajesh')) { cust = 'Rajesh'; tot = 15000; }
      else if (t.includes('rohan')) { cust = 'Rohan'; tot = 4000; adv = 1000; }
      else if (t.includes('pooja')) { cust = 'Pooja ji'; tot = 2500; }
      else if (t.includes('vijay')) { cust = 'Vijay'; tot = 8000; adv = 2000; }
      else if (t.includes('manoj')) { cust = 'Manoj ji'; tot = 1200; }
      else if (t.includes('sunita')) { cust = 'Sunita ji'; tot = 6000; }

      const args: any = { customer_name: cust, total: tot };
      if (adv != null) args.advance = adv;
      if (item != null) args.item = item;

      plan = {
        language: 'hi',
        steps: [{ tool: 'order_create', args, confidence: 0.98 }],
        needs_clarification: null,
        reply_hint: `${cust} ka ${tot} ka order banaya`,
      };
    }
    // Generic fallback for any other utterance
    else {
      plan = {
        language: 'hi',
        steps: [{ tool: 'ui_search', args: { query: contextPack.text }, confidence: 0.8 }],
        needs_clarification: null,
        reply_hint: `Khoj rahe hain: ${contextPack.text.slice(0, 20)}`,
      };
    }

    // Reply language follows the user's selected language
    if (contextPack.language) {
      plan.language = contextPack.language;
    }

    return {
      plan,
      telemetry: {
        provider: this.name,
        model: this.model,
        latency_ms: Date.now() - start,
        input_tokens: 40,
        output_tokens: 30,
      },
    };
  }
}

// Extract a search query from a slip-search utterance ("Sharma ji ne kya kaha tha")
function extractSlipQuery(text: string, contextPack?: ContextPack): string {
  const stop = /\b(kya|kaha|tha|thi|ne|ka|ki|ke|slip|mein|me|mein|batao|dikhao|search|khoj|find|look|for|please|kripya|baat|cheet|baatchet|उबीन|की|ने|था|थी|में|बताओ|देखो|खोजो|के|का)\b/gi;
  let q = text.replace(stop, ' ').replace(/\s+/g, ' ').trim();
  // Prefer a candidate entity name when the packer found one
  const cand = contextPack?.candidate_entities?.[0]?.name;
  if (cand) return cand;
  if (q.length < 2) return text.slice(0, 40);
  return q.slice(0, 60);
}

// -------------------------------------------------------------
// Provider 2: OpenAI Provider
// -------------------------------------------------------------
export class OpenAiProvider implements LlmAdapter {
  name = 'openai';
  model: string;
  private apiKey: string;
  private baseUrl: string;

  constructor(apiKey: string, model = 'gpt-4o-mini', baseUrl = 'https://api.openai.com/v1') {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async plan(contextPack: ContextPack): Promise<LlmPlanResult> {
    const start = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const resp = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          max_tokens: 300,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT_V1 },
            { role: 'user', content: JSON.stringify(contextPack) },
          ],
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!resp.ok) {
        throw new Error(`OpenAI API error ${resp.status}: ${await resp.text()}`);
      }

      const json = await resp.json() as any;
      const rawContent = json.choices?.[0]?.message?.content || '{}';
      const parsed = parsePlanJson(rawContent);

      return {
        plan: parsed as Plan,
        telemetry: {
          provider: this.name,
          model: this.model,
          latency_ms: Date.now() - start,
          input_tokens: json.usage?.prompt_tokens,
          output_tokens: json.usage?.completion_tokens,
        },
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

// -------------------------------------------------------------
// Provider 3: Gemini (native function calling) — see ./gemini.ts
// -------------------------------------------------------------
export { GeminiProvider, GeminiError } from './gemini.js';

// -------------------------------------------------------------
// Provider 4: Groq Provider
// -------------------------------------------------------------
export class GroqProvider implements LlmAdapter {
  name = 'groq';
  model: string;
  private apiKey: string;

  constructor(apiKey: string, model = 'llama-3.3-70b-versatile') {
    this.apiKey = apiKey;
    this.model = model;
  }

  async plan(contextPack: ContextPack): Promise<LlmPlanResult> {
    const adapter = new OpenAiProvider(this.apiKey, this.model, 'https://api.groq.com/openai/v1');
    const res = await adapter.plan(contextPack);
    res.telemetry.provider = 'groq';
    return res;
  }
}

// -------------------------------------------------------------
// Provider 5: Anthropic Provider
// -------------------------------------------------------------
export class AnthropicProvider implements LlmAdapter {
  name = 'anthropic';
  model: string;
  private apiKey: string;

  constructor(apiKey: string, model = 'claude-3-5-haiku-20241022') {
    this.apiKey = apiKey;
    this.model = model;
  }

  async plan(contextPack: ContextPack): Promise<LlmPlanResult> {
    const start = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 300,
          temperature: 0.1,
          system: SYSTEM_PROMPT_V1,
          messages: [{ role: 'user', content: JSON.stringify(contextPack) }],
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!resp.ok) {
        throw new Error(`Anthropic API error ${resp.status}: ${await resp.text()}`);
      }

      const json = await resp.json() as any;
      const rawText = json.content?.[0]?.text || '{}';
      const parsed = parsePlanJson(rawText);

      return {
        plan: parsed as Plan,
        telemetry: {
          provider: this.name,
          model: this.model,
          latency_ms: Date.now() - start,
          input_tokens: json.usage?.input_tokens,
          output_tokens: json.usage?.output_tokens,
        },
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

// -------------------------------------------------------------
// Provider 6: xAI Provider
// -------------------------------------------------------------
export class XaiProvider implements LlmAdapter {
  name = 'xai';
  model: string;
  private apiKey: string;

  constructor(apiKey: string, model = 'grok-2') {
    this.apiKey = apiKey;
    this.model = model;
  }

  async plan(contextPack: ContextPack): Promise<LlmPlanResult> {
    const adapter = new OpenAiProvider(this.apiKey, this.model, 'https://api.x.ai/v1');
    const res = await adapter.plan(contextPack);
    res.telemetry.provider = 'xai';
    return res;
  }
}

// -------------------------------------------------------------
// Provider 7: Custom / Local Provider (Ollama, vLLM, LM Studio)
// -------------------------------------------------------------
export class CustomProvider implements LlmAdapter {
  name = 'custom';
  model: string;
  private baseUrl: string;

  constructor(baseUrl: string, model = 'llama3.2') {
    this.baseUrl = baseUrl;
    this.model = model;
  }

  async plan(contextPack: ContextPack): Promise<LlmPlanResult> {
    const adapter = new OpenAiProvider(process.env.LLM_API_KEY || 'none', this.model, this.baseUrl);
    const res = await adapter.plan(contextPack);
    res.telemetry.provider = 'custom';
    return res;
  }
}

// -------------------------------------------------------------
// Factory: getLlmAdapter
// -------------------------------------------------------------
export function getLlmAdapter(requestedProvider?: string): LlmAdapter {
  const provider = (requestedProvider || process.env.LLM_PROVIDER || '').toLowerCase();

  if (provider === 'fake') {
    return new FakeLlmProvider();
  }

  // Automatic provider selection if not explicitly specified
  if (provider === 'gemini' || (!provider && process.env.GEMINI_API_KEY)) {
    const gemini = createGeminiFromEnv();
    if (gemini) return gemini;
  }

  if (provider === 'openai' || (!provider && process.env.OPENAI_API_KEY)) {
    const key = process.env.OPENAI_API_KEY;
    if (key) return new OpenAiProvider(key, process.env.LLM_MODEL || 'gpt-4o-mini');
  }

  if (provider === 'groq' || (!provider && (process.env.GROQ_API_KEY || process.env.LLM_API_KEY))) {
    const key = process.env.GROQ_API_KEY || process.env.LLM_API_KEY;
    if (key) return new GroqProvider(key, process.env.LLM_MODEL || 'llama-3.3-70b-versatile');
  }

  if (provider === 'anthropic' || (!provider && process.env.ANTHROPIC_API_KEY)) {
    const key = process.env.ANTHROPIC_API_KEY;
    if (key) return new AnthropicProvider(key, process.env.LLM_MODEL || 'claude-3-5-haiku-20241022');
  }

  if (provider === 'xai' || (!provider && process.env.XAI_API_KEY)) {
    const key = process.env.XAI_API_KEY;
    if (key) return new XaiProvider(key, process.env.LLM_MODEL || 'grok-2');
  }

  if (provider === 'custom' || process.env.LLM_BASE_URL) {
    return new CustomProvider(process.env.LLM_BASE_URL || 'http://localhost:11434/v1', process.env.LLM_MODEL || 'llama3.2');
  }

  // Default fallback: Fake provider for deterministic testing/demo
  return new FakeLlmProvider();
}
