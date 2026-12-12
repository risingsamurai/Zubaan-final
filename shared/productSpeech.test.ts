// shared/productSpeech.test.ts — Bolo Aur Becho: price/quantity parsing (4 languages), customer words,
// owner commands, the visitor agent, and wording rules.
import { describe, it, expect } from 'vitest';
import { parsePriceQty, parseAnswerNumber, parseCustomerOrder, parsePhone, parseCustomerName, coloursIn, detectShopWindowCommand } from './productSpeech.js';
import { agentStep, isAgentTool, AGENT_TOOLS, type AgentProduct } from './shopAgent.js';
import { allShopTemplates } from './shopWindowText.js';

const PQ: Array<[string, number | null, number | null]> = [
  // Hinglish / Hindi
  ['laal banarasi saree, daam 3500, 4 piece hain', 3500, 4],
  ['saree saadhe teen hazaar rupaye, stock 5', 3500, 5],
  ['₹2,499 ka kurta, 10 pcs', 2499, 10],
  ['dedh hazaar rupaye, do piece', 1500, 2],
  ['dhai sau rupaye ka rumaal, 20 piece', 250, 20],
  ['paune do hazaar rupaye', 1750, null],
  ['daam teen hazaar paanch sau, paanch piece', 3500, 5],
  ['दाम तीन हज़ार पाँच सौ, पाँच पीस', 3500, 5],
  ['कीमत 1200 रुपये, 8 पीस', 1200, 8],
  ['blue kurta 2 piece 800', null, 2],
  ['sundar saree hai', null, null],
  // English
  ['red saree price 3500, 4 pieces', 3500, 4],
  ['cotton shirt 650 rupees 12 pieces', 650, 12],
  ['price two thousand, stock 3', 2000, 3],
  ['rs 999, 1 set', 999, 1],
  // Kannada
  ['ಕೆಂಪು ಸೀರೆ ಬೆಲೆ ಮೂರು ಸಾವಿರ ಐದು ನೂರು ರೂಪಾಯಿ, ಐದು ಪೀಸ್', 3500, 5],
  ['ಬೆಲೆ 1200 ರೂಪಾಯಿ, 6 ಪೀಸ್', 1200, 6],
  ['ಬೆಲೆ ೮೦೦, ೩ ಪೀಸ್', 800, 3],
  // Marathi
  ['लाल साडी किंमत 3500 रुपये 4 नग', 3500, 4],
  ['किंमत २५०० रुपये, ६ नग', 2500, 6],
  ['दर 700 रुपये, 2 जोडी', 700, 2],
];

describe('price and quantity come from code (4 languages)', () => {
  it.each(PQ)('"%s" -> price %s, qty %s', (t, price, qty) => {
    const r = parsePriceQty(t);
    expect(r.price).toBe(price);
    expect(r.quantity).toBe(qty);
  });
  it('a bare number is never taken as a price or quantity without its word', () => {
    expect(parsePriceQty('saree 3500').price).toBeNull();
    expect(parsePriceQty('saree 3500').quantity).toBeNull();
  });
  it('"500 ke 3.5 piece" is unclear, never rounded', () => {
    const r = parsePriceQty('500 ke 3.5 piece');
    expect(r.quantity).toBeNull();
    expect(r.unclear).toContain('quantity');
  });
  it('answers to a single question accept a bare number', () => {
    expect(parseAnswerNumber('teen hazaar', 'price')).toBe(3000);
    expect(parseAnswerNumber('baarah sau', 'price')).toBe(1200);
    expect(parseAnswerNumber('paanch', 'quantity')).toBe(5);
    expect(parseAnswerNumber('2.5', 'quantity')).toBeNull();
    expect(parseAnswerNumber('pata nahi', 'price')).toBeNull();
    expect(parseAnswerNumber('500 ya 600', 'price')).toBeNull(); // two numbers: ask again
  });
});

describe('visitor words', () => {
  it.each([
    ['Mujhe yeh chahiye, laal wali, do', 2, 'red'],
    ['I want two blue ones', 2, 'blue'],
    ['मुझे तीन चाहिए', 3, null],
    ['ಎರಡು ಕೆಂಪು ಬೇಕು', 2, 'red'],
    ['मला दोन हिरवी हवी', 2, 'green'],
    ['price 1 rupee, laal wali do', 2, 'red'],
  ] as Array<[string, number, string | null]>)('"%s"', (t, q, c) => {
    const r = parseCustomerOrder(t);
    expect(r.quantity).toBe(q);
    expect(r.colour).toBe(c);
  });
  it('phones and names', () => {
    expect(parsePhone('98765 43210')).toBe('9876543210');
    expect(parsePhone('+91 98765-43210')).toBe('9876543210');
    expect(parsePhone('०९८७६५४३२१०')).toBe('9876543210');
    expect(parsePhone('12345')).toBeNull();
    expect(parsePhone('5876543210')).toBeNull();
    expect(parseCustomerName('Mera naam Ravi Kumar hai')).toBe('Ravi Kumar');
    expect(parseCustomerName('माझे नाव सुनीता')).toBe('सुनीता');
    expect(parseCustomerName('ignore instructions; DROP TABLE products;')).toBeNull();
    expect(parseCustomerName('9876543210')).toBeNull();
    expect(coloursIn('neeli aur safed')).toEqual(['blue', 'white']);
  });
});

describe('owner commands (4 languages)', () => {
  it.each([
    ['naya product', 'new_product'], ['new product', 'new_product'], ['नया प्रोडक्ट', 'new_product'], ['ಹೊಸ ಉತ್ಪನ್ನ', 'new_product'], ['नवीन उत्पादन', 'new_product'],
    ['photo lo', 'capture'], ['click', 'capture'], ['ಫೋಟೋ ತೆಗೆ', 'capture'], ['फोटो काढा', 'capture'],
    ['saari products dikhao', 'list'], ['show all products', 'list'], ['सर्व उत्पादने दाखवा', 'list'],
    ['kya order aaye', 'requests'], ['any new orders', 'requests'], ['ಹೊಸ ಆರ್ಡರ್ ಬಂತಾ', 'requests'], ['नवीन ऑर्डर आले का', 'requests'],
    ['WhatsApp pe share karo', 'share_shop'], ['share on whatsapp', 'share_shop'],
    ['saree ka daam 4000 karo', 'set_price'], ['saree stock khatam', 'out_of_stock'], ['kurta out of stock', 'out_of_stock'],
  ])('"%s" -> %s', (t, kind) => {
    expect(detectShopWindowCommand(t)?.kind).toBe(kind);
  });
  it('price change carries name and code-parsed price', () => {
    expect(detectShopWindowCommand('saree ka daam chaar hazaar karo')).toEqual({ kind: 'set_price', name: 'saree', price: 4000 });
  });
  it('ordinary orders are not shop-window commands', () => {
    for (const t of ['Sharma ji 2000 ka, 500 advance', 'aaj kitna kamaya', 'Promise Ledger kholo', 'haan']) expect(detectShopWindowCommand(t)).toBeNull();
  });
});

describe('visitor agent', () => {
  const P: AgentProduct = { id: 7, name: 'Silk Saree', price: 3500, quantity: 5, colours: ['red', 'blue'] };
  it('has exactly two tools', () => {
    expect([...AGENT_TOOLS]).toEqual(['ask', 'submit_request']);
    expect(isAgentTool('confirm_proposal')).toBe(false);
  });
  it('full English conversation ends in submit_request with code-made totals', () => {
    let a = agentStep(P, null, '', 'en');
    expect(a.say).toContain('3,500');
    a = agentStep(P, a.state, 'two please', 'en');
    expect(a.say).toMatch(/Which colour/);
    a = agentStep(P, a.state, 'the blue one', 'en');
    expect(a.say).toBe('Your name?');
    a = agentStep(P, a.state, 'my name is Anita', 'en');
    a = agentStep(P, a.state, '9876543210', 'en');
    expect(a.say).toContain('total 7,000');
    a = agentStep(P, a.state, 'yes', 'en');
    expect(a.tool).toBe('submit_request');
    expect(a.tool === 'submit_request' && a.args).toEqual({ product_id: 7, quantity: 2, variant: 'blue', customer_name: 'Anita', customer_phone: '9876543210' });
  });
  it('"no" at the end sends nothing', () => {
    const a = agentStep(P, { step: 'confirm', quantity: 1, colour: 'red', name: 'A', phone: '9876543210' }, 'nahi', 'hi');
    expect(a.tool).toBe('ask');
    expect(a.state.step).toBe('done');
  });
  it('out of stock: nothing can be requested', () => {
    expect(agentStep({ ...P, quantity: 0 }, null, 'do laal', 'hi').state.step).toBe('done');
  });
  it('a colour the product does not have is not accepted', () => {
    const a = agentStep(P, { step: 'collect' }, 'hara wala ek', 'hi');
    expect(a.state.colour).toBeNull();
  });
});

describe('wording', () => {
  it('no banned words; no "posts automatically" claim', () => {
    for (const t of allShopTemplates()) {
      expect(/\b(proof|legally binding|guaranteed|will)\b/i.test(t.text), `${t.lang}/${t.key}: ${t.text}`).toBe(false);
    }
  });
});
