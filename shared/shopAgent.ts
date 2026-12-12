// shared/shopAgent.ts — the visitor's order-by-voice helper on /p/<id>. Pure code, no AI: the
// customer's words are never sent to Gemini. Its only tools are `ask` and `submit_request`.
// Quantity, colour, name and phone are parsed by code; the price always comes from the product.
import { parseCustomerOrder, parsePhone, parseCustomerName, coloursIn } from './productSpeech.js';
import { shopText, colourName } from './shopWindowText.js';

export const AGENT_TOOLS = ['ask', 'submit_request'] as const;
export type AgentTool = (typeof AGENT_TOOLS)[number];

export interface AgentProduct { id: number; name: string; price: number; quantity: number; colours: string[] }
export interface AgentState {
  step: 'start' | 'collect' | 'name' | 'phone' | 'confirm' | 'done';
  quantity?: number | null;
  colour?: string | null;
  name?: string | null;
  phone?: string | null;
}
export type AgentAction =
  | { tool: 'ask'; say: string; state: AgentState }
  | { tool: 'submit_request'; say: string; state: AgentState; args: { product_id: number; quantity: number; variant: string | null; customer_name: string; customer_phone: string } };

const YES = /^(haan|han|ha|haa|haanji|haan ji|yes|yeah|ok|okay|theek hai|thik hai|bhej do|send|send it|हाँ|हां|ठीक है|भेज दो|ಹೌದು|ಸರಿ|ಕಳುಹಿಸಿ|हो|होय|पाठवा)$/;
const NO = /^(nahi|nahin|na|no|nope|mat bhejo|cancel|नहीं|नही|मत भेजो|ಬೇಡ|ಇಲ್ಲ|नाही|नको)$/;
const clean = (s: string) => s.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();

export function isAgentTool(x: unknown): x is AgentTool {
  return typeof x === 'string' && (AGENT_TOOLS as readonly string[]).includes(x);
}

function variantText(colour: string | null | undefined, lang: string): string {
  return colour ? ` (${colourName(colour, lang)})` : '';
}

function nextQuestion(p: AgentProduct, s: AgentState, lang: string): AgentAction {
  const ask = (say: string, st: AgentState): AgentAction => ({ tool: 'ask', say, state: st });
  if (p.colours.length >= 2 && !s.colour) return ask(shopText(lang, 'c.askColour', { colours: p.colours.map((c) => colourName(c, lang)).join(', ') }), { ...s, step: 'collect' });
  if (!s.quantity) return ask(shopText(lang, 'c.askQty'), { ...s, step: 'collect' });
  if (s.quantity > p.quantity) return ask(shopText(lang, 'c.tooMany', { n: p.quantity }), { ...s, quantity: null, step: 'collect' });
  if (!s.name) return ask(shopText(lang, 'c.askName'), { ...s, step: 'name' });
  if (!s.phone) return ask(shopText(lang, 'c.askPhone'), { ...s, step: 'phone' });
  const total = Math.round(p.price * s.quantity * 100) / 100;
  return ask(shopText(lang, 'c.confirm', {
    qty: s.quantity, product: p.name, variant: variantText(s.colour, lang), total: total.toLocaleString('en-IN'), name: s.name, phone: s.phone,
  }), { ...s, step: 'confirm' });
}

/** One turn: what the visitor said -> the next action. `text` empty = first greeting. */
export function agentStep(p: AgentProduct, state: AgentState | null | undefined, text: string, lang: string): AgentAction {
  const s: AgentState = { step: 'start', quantity: null, colour: null, name: null, phone: null, ...(state || {}) };
  if (p.quantity <= 0) return { tool: 'ask', say: shopText(lang, 'c.outOfStock'), state: { ...s, step: 'done' } };
  if (s.step === 'done') return { tool: 'ask', say: shopText(lang, 'c.sent'), state: s };
  const t = clean(text || '');
  if (!t) {
    if (p.colours.length === 1) s.colour = p.colours[0];
    return { tool: 'ask', say: shopText(lang, 'c.greet', { product: p.name, price: p.price.toLocaleString('en-IN') }), state: { ...s, step: 'collect' } };
  }

  if (s.step === 'confirm') {
    if (YES.test(t)) {
      return {
        tool: 'submit_request', say: shopText(lang, 'c.sent'), state: { ...s, step: 'done' },
        args: { product_id: p.id, quantity: s.quantity!, variant: s.colour ?? null, customer_name: s.name!, customer_phone: s.phone! },
      };
    }
    if (NO.test(t)) return { tool: 'ask', say: shopText(lang, 'c.cancelled'), state: { step: 'done', quantity: null, colour: null, name: null, phone: null } };
    // a correction while confirming ("teen chahiye", "neela") falls through to collecting
  }

  if (s.step === 'name') {
    const name = parseCustomerName(text);
    if (name) s.name = name;
    return nextQuestion(p, s, lang);
  }
  if (s.step === 'phone') {
    const phone = parsePhone(text);
    if (!phone) return { tool: 'ask', say: shopText(lang, 'c.badPhone'), state: s };
    s.phone = phone;
    return nextQuestion(p, s, lang);
  }

  // collecting: colour and quantity (code-parsed); the colour must be one this product has
  const words = parseCustomerOrder(text);
  const said = coloursIn(text).find((c) => p.colours.includes(c));
  if (said) s.colour = said;
  if (p.colours.length === 1) s.colour = p.colours[0];
  if (words.quantity) s.quantity = words.quantity;
  if (words.unclearQuantity) return { tool: 'ask', say: shopText(lang, 'c.askQty'), state: { ...s, step: 'collect' } };
  return nextQuestion(p, s, lang);
}
