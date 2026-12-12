// Memory (Part 8): learned by code, told only through the yes gate, suggestions never inside a saved write.
import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from './db.js';
import { learnFromOrders, isGenericItem, pruneGenericMemory, listMemory, suggestionsFor, rememberPayload, findMemory, memoryVisual, resetDemoMemory } from './memory.js';
import { executePlan } from './brain/executor.js';
import { executeProposal } from './routes/api.js';
import { resolveReferenceSync } from './search/meaning.js';

const OWNER = 77; // own shop: saakh.test.ts adds up owner 7's orders
const now = new Date().toISOString();
function addOrder(name: string, item: string, advance = 0, owner = OWNER) {
  db.prepare("INSERT INTO commitments (owner_id, customer_name, item, total_amount, advance_paid, balance, status, current_version, created_at, updated_at) VALUES (?, ?, ?, 1000, ?, ?, 'confirmed', 1, ?, ?)")
    .run(owner, name, item, advance, 1000 - advance, now, now);
}
const plan = (tool: string, args: Record<string, unknown>) => ({ language: 'en', steps: [{ tool, args, confidence: 0.9 }], needs_clarification: null, reply_hint: '' }) as any;

beforeAll(() => {
  initDb();
  db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Memory test shop', ?)").run(OWNER, now);
  addOrder('Kavita Rao', 'kurta', 300);
  addOrder('Kavita Rao ji', 'Kurta', 200);
  addOrder('Kavita Rao', 'blouse', 100);
  addOrder('Imran Khan', 'shirt');
});

describe('learned by code', () => {
  it('same item twice → usual_item; 3 orders → habit; advances → habit', () => {
    learnFromOrders(OWNER);
    const rows = listMemory(OWNER);
    expect(rows.some((r) => r.kind === 'usual_item' && /kurta/i.test(r.value) && r.evidence_count === 2 && r.source === 'learned')).toBe(true);
    expect(rows.some((r) => r.kind === 'habit' && r.value === 'regular customer' && r.evidence_count === 3)).toBe(true);
    expect(rows.some((r) => r.value === 'usually pays an advance')).toBe(true);
    expect(rows.some((r) => r.subject === 'Imran Khan')).toBe(false); // one order: nothing learned
    const before = rows.length;
    learnFromOrders(OWNER); // idempotent
    expect(listMemory(OWNER).length).toBe(before);
  });
});

describe('generic words are never learned', () => {
  it('isGenericItem: samaan / item / order / maal / cheez / goods, in every script; real items pass', () => {
    for (const g of ['samaan', 'Saman', '2 item', 'order', 'Order ka samaan', 'cheez', 'goods', 'maal', 'सामान', 'माल', 'ऑर्डर', 'ಸಾಮಾನು', 'ವಸ್ತು', 'वस्तू', '']) expect(isGenericItem(g), g).toBe(true);
    for (const r of ['kurta', 'blouse', 'brake pad', 'शर्ट', 'samaan ki almari']) expect(isGenericItem(r), r).toBe(false);
  });
  it('two "samaan" orders → no usual_item; an old generic or single-order row is removed (memory rows only)', () => {
    const OWNER = 71; // own shop: other files (Saakh) count owner 7's orders
    db.prepare("INSERT OR IGNORE INTO owners (id, name, created_at) VALUES (?, 'Generic memory test shop', ?)").run(OWNER, now);
    addOrder('Afra', 'samaan', 0, OWNER); addOrder('Afra ji', 'Samaan', 0, OWNER); addOrder('Kavita Rao', 'kurta', 0, OWNER); addOrder('Kavita Rao', 'Kurta', 0, OWNER);
    const ins = db.prepare("INSERT INTO owner_memory (owner_id, kind, subject, value, source, evidence_count, created_at, updated_at) VALUES (?, ?, ?, ?, 'learned', ?, ?, ?)");
    ins.run(OWNER, 'usual_item', 'Afra ji', 'Samaan', 2, now, now);
    ins.run(OWNER, 'usual_item', 'Imran Khan', 'shirt', 1, now, now);
    ins.run(OWNER, 'note', 'Afra ji', 'samaan', 1, now, now); // not a usual_item: untouched
    const events = (db.prepare('SELECT COUNT(*) AS n FROM events').get() as any)?.n;
    learnFromOrders(OWNER);
    const rows = listMemory(OWNER);
    expect(rows.some((r) => r.kind === 'usual_item' && /samaan/i.test(r.value))).toBe(false);
    expect(rows.some((r) => r.kind === 'usual_item' && r.subject === 'Imran Khan')).toBe(false);
    expect(rows.some((r) => r.kind === 'note' && r.subject === 'Afra ji')).toBe(true);
    expect(rows.some((r) => r.kind === 'usual_item' && /kurta/i.test(r.value))).toBe(true);
    expect(pruneGenericMemory(OWNER)).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS n FROM events').get() as any)?.n).toBe(events);
  });
});

describe('told by the owner: proposal first, saved only after the yes', () => {
  it('memory_remember makes a proposal and writes nothing', () => {
    const before = listMemory(OWNER).length;
    const rep = executePlan(plan('memory_remember', { kind: 'preference', subject: 'Imran Khan', value: 'likes a loose fit' }), 'yaad rakho Imran Khan ko loose fit pasand hai', OWNER);
    expect(rep.proposals_created).toBe(1);
    const p = rep.results[0].proposal;
    expect(p.kind).toBe('memory.remember');
    expect(p.readback_text).toMatch(/Imran Khan/);
    expect(p.readback_text).toMatch(/loose fit/);
    expect(listMemory(OWNER).length).toBe(before);
    executeProposal(p.id, OWNER);
    expect(listMemory(OWNER).some((r) => r.subject === 'Imran Khan' && r.value === 'likes a loose fit' && r.source === 'told')).toBe(true);
  });

  it('an empty memory is refused, no proposal', () => {
    expect(rememberPayload('note', '', 'x')).toBeNull();
    const rep = executePlan(plan('memory_remember', { subject: 'Imran Khan', value: '  ' }), 'yaad rakho', OWNER);
    expect(rep.proposals_created).toBe(0);
    expect(rep.results[0].error).toBe('MEMORY_EMPTY');
  });

  it('memory_forget proposes; removed only after the yes', () => {
    const m = findMemory(OWNER, undefined, 'Imran Khan', 'loose');
    expect(m).not.toBeNull();
    const rep = executePlan(plan('memory_forget', { subject: 'Imran Khan', value: 'loose' }), 'Imran wali baat bhool jao', OWNER);
    const p = rep.results[0].proposal;
    expect(p.kind).toBe('memory.forget');
    expect(findMemory(OWNER, m!.id)).not.toBeNull();
    executeProposal(p.id, OWNER);
    expect(findMemory(OWNER, m!.id)).toBeNull();
  });

  it('memory_forget of something not remembered: said plainly, no proposal', () => {
    const rep = executePlan(plan('memory_forget', { subject: 'Nobody Here' }), 'bhool jao', OWNER);
    expect(rep.proposals_created).toBe(0);
    expect(rep.results[0].error).toBe('MEMORY_NOT_FOUND');
  });
});

describe('suggestions only', () => {
  it('an order read-back is said with the usual item, but the saved payload and read-back are unchanged', () => {
    const rep = executePlan(plan('order_create', { customer_name: 'Kavita Rao', total: 1200, advance: 200 }), 'Kavita Rao ka 1200 ka order, 200 advance', OWNER);
    const r = rep.results[0];
    expect(r.proposal).toBeTruthy();
    expect(r.memory_hints?.some((h) => /kurta/i.test(h))).toBe(true);
    expect(r.spoken_reply).toContain(r.proposal.readback_text);
    expect(r.spoken_reply!.length).toBeGreaterThan(r.proposal.readback_text.length);
    expect(JSON.stringify(r.proposal.payload)).not.toMatch(/kurta/i); // never filled from memory
    expect(r.proposal.readback_text).not.toMatch(/Usually/);
    db.prepare("UPDATE proposals SET status = 'cancelled' WHERE id = ?").run(r.proposal.id);
  });

  it('a memory with a number is never suggested (numbers come from code only)', () => {
    db.prepare("INSERT INTO owner_memory (owner_id, kind, subject, value, source, evidence_count, created_at, updated_at) VALUES (?, 'note', 'Kavita Rao', 'pays 500 later', 'told', 1, ?, ?)").run(OWNER, now, now);
    expect(suggestionsFor(OWNER, 'Kavita Rao', 'en').some((s) => /500/.test(s))).toBe(false);
  });

  it('memory_list is a read: a list card from the table', () => {
    const rep = executePlan(plan('memory_list', { subject: 'Kavita Rao' }), 'kavita ke baare mein kya yaad hai', OWNER);
    expect(rep.proposals_created).toBe(0);
    expect(rep.results[0].action_type).toBe('read');
    expect(rep.results[0].result_data.client_action).toBe('show_visual');
    expect(memoryVisual(OWNER, 'Kavita Rao').items.length).toBeGreaterThan(0);
  });

  it('a told nickname helps resolve_reference find the customer', () => {
    db.prepare("INSERT INTO owner_memory (owner_id, kind, subject, value, source, evidence_count, created_at, updated_at) VALUES (?, 'customer_alias', 'Kavita Rao', 'Kavu', 'told', 1, ?, ?)").run(OWNER, now, now);
    const r: any = resolveReferenceSync(OWNER, 'Kavu');
    expect(JSON.stringify(r)).toMatch(/Kavita Rao/);
  });
});

describe('demo seed', () => {
  it('reset gives 4 or more entries, told ones included', () => {
    resetDemoMemory(OWNER);
    const rows = listMemory(OWNER);
    expect(rows.filter((r) => r.source === 'told').length).toBe(4);
    expect(rows.length).toBeGreaterThanOrEqual(4);
  });
});
