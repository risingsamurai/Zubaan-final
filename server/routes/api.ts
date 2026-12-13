import { Router, Request, Response } from 'express';
import { applyBillSave } from '../bills.js';
import { applyWorkerProposal } from '../workers.js';
import { applyDesignProposal } from '../designLocks.js';
import { clearSummaryCache, dueThisWeek, dailyHisaab, riskList, summaryStats } from '../summaries.js';
import { voiceMode } from '../voiceMode.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { db, getOwnerSetting, setOwnerSetting } from '../db.js';
import { geminiSpeak, GEMINI_TTS_VOICE } from '../providers/geminiTts.js';
import { geminiTranslate, ANUVAAD_ERRORS } from '../providers/geminiTranslate.js';
import { isAnuvaadLang } from '@zubaan/shared';
import { computeRisks } from '../risk.js';
import { chainParts, riskDetails, unlinkedLateParts } from '../chain.js';
import { prepareWhatsApp, phoneBaseUrl } from '../whatsapp.js';
import { orderClips, saveOwnerClip, ClipError } from '../clips.js';
import { disputeViews } from '../disputeView.js';
import { answerShopQuestion, collectedInRange, entriesInRange } from '../shopQueries.js';
import { computeSaakh, shareSnapshot, clampMonths } from '../saakh.js';
import { isDemoDb } from '../db.js';
import { emitDataChange, setBroadcaster } from '../dataBus.js';
import { detectShopQuestion, SAAKH_SHARE_DAYS } from '@zubaan/shared';
import { modelStats } from '../providers/modelRouter.js';
import { searchByMeaning } from '../search/meaning.js';
import { applyMemoryProposal, listMemory, findMemory, resetDemoMemory } from '../memory.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const audioDir = process.env.AUDIO_DIR || path.resolve(__dirname, '../../server/data/audio');
if (!fs.existsSync(audioDir)) {
  fs.mkdirSync(audioDir, { recursive: true });
}

const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB limit
  storage: multer.memoryStorage(),
});

const handleAudioUpload = (req: Request, res: Response, next: any) => {
  upload.single('audio')(req, res, (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          code: 'AUDIO_TOO_LARGE',
          message: 'Audio bahut lamba hai (5 MB se zyada)',
        });
      }
      return res.status(400).json({
        code: 'UPLOAD_ERROR',
        message: err.message || 'Audio upload error',
      });
    }
    next();
  });
};
import { computeHash, verifyChain, type StoredEvent } from '../hashchain.js';
import { checkClips, type ClipRow } from '../clipCheck.js';
import { createProposal, getPendingProposal, generateReadbackText, routeMessage } from '../assistant.js';
import { seedData } from '../seed.js';
import { isUpdatesQuestion, updatesLang, isShowQrCommand, parseAccessCommand, newFeatureCommand, designSendParts } from '@zubaan/shared';
import { getUpdates } from '../updates.js';
import { setShareUrl } from '../shareGuard.js';
import { route as sharedRoute, validatePlan, checkFastPath, voiceAck, parseProposalCorrection, applyProposalCorrection, LIVE_BROWSER_VOICE_DEFAULT } from '@zubaan/shared';
import { GeminiError, GEMINI_DEFAULT_MODEL } from '../providers/gemini.js';
import {
  getLlmAdapter,
  getCachedPlan,
  setCachedPlan,
  checkRateLimits,
  incrementRateCounters,
  type ContextPack,
} from '../providers/llm.js';
import { buildContextPack } from '../brain/contextPacker.js';
import { executePlan } from '../brain/executor.js';
import { breakerAllows, breakerFailure, breakerState, breakerSuccess } from '../brain/geminiBreaker.js';
import {
  writeOrderEventSlip,
  insertSlipMessage,
  listSlips,
  getSlipMessages,
  searchSlips,
  backfillSlips,
  buildGuestSummary,
  setCustomerPreferredLang,
  setTokenPreferredLang,
  getTokenPreferredLang,
  getCustomerPreferredLang,
  translateNote,
} from '../slipMessages.js';

export const apiRouter = Router();

// Server-Sent Events subscribers
const sseClients = new Set<(event: string, data: any) => void>();

export function broadcastDataChange(reason: string) {
  clearSummaryCache(); // cached due / hisaab / risk answers are stale after any write
  for (const client of sseClients) {
    try {
      client('data.changed', { reason, timestamp: new Date().toISOString() });
    } catch (e) {}
  }
  emitDataChange(reason); // in-process listeners (server/dataBus.ts)
}
setBroadcaster(broadcastDataChange);

// GET /api/stream (Server-Sent Events)
apiRouter.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (event: string, data: any) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sseClients.add(sendEvent);
  sendEvent('connected', { ok: true });

  req.on('close', () => {
    sseClients.delete(sendEvent);
  });
});

// GET /api/models/stats — per-model counts, p50/p90 and breaker state (no keys, no prompts)
apiRouter.get('/models/stats', (_req, res) => res.json(modelStats()));

// GET /api/search?q= — meaning search (or basic keyword search without a key); finds only, changes nothing
apiRouter.get('/search', async (req, res) => {
  const r = await searchByMeaning(Number(req.query.owner_id || 1), String(req.query.q || ''));
  res.json(r);
});

// GET /api/memory — what Zubaan remembers (read only; not hash-chained)
apiRouter.get('/memory', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  res.json({ items: listMemory(ownerId) });
});

// POST /api/memory/forget-proposal { id } — only PROPOSES the removal; it happens after the owner's yes (memory.forget)
apiRouter.post('/memory/forget-proposal', (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  const m = findMemory(ownerId, req.body?.id);
  if (!m) return res.status(404).json({ error: 'MEMORY_NOT_FOUND', message: 'That memory is not there any more.', next_step: 'Open the Memory card again.' });
  const proposal = createProposal(ownerId, 'memory.forget', { memory_id: m.id, memory_kind: m.kind, memory_subject: m.subject, memory_value: m.value }, req.body?.language || null);
  res.json({ proposal });
});

// GET /api/stats (Live counts for DeepTrace home)
apiRouter.get('/stats', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  const openPromises = (db.prepare("SELECT COUNT(*) as c FROM commitments WHERE owner_id = ? AND status != 'delivered' AND status != 'draft'").get(ownerId) as any)?.c || 0;
  const toCollect = (db.prepare("SELECT SUM(balance) as s FROM commitments WHERE owner_id = ? AND status != 'draft'").get(ownerId) as any)?.s || 0;
  const itemsAtRisk = (db.prepare("SELECT COUNT(*) as c FROM dependencies WHERE owner_id = ? AND status = 'delayed'").get(ownerId) as any)?.c || 0;
  const dueThisWeek = (db.prepare("SELECT COUNT(*) as c FROM commitments WHERE owner_id = ? AND delivery_date IS NOT NULL AND status != 'draft'").get(ownerId) as any)?.c || 0;

  // per-feature row counts for the home rows (read only; a table that is missing counts as 0)
  const n = (sql: string, ...a: unknown[]) => { try { return Number((db.prepare(sql).get(...a) as any)?.c) || 0; } catch { return 0; } };
  const counts = {
    orders: n("SELECT COUNT(*) as c FROM commitments WHERE owner_id = ? AND status != 'draft'", ownerId),
    parts: n('SELECT COUNT(*) as c FROM dependencies WHERE owner_id = ?', ownerId),
    specs: n('SELECT COUNT(*) as c FROM specs'),
    disputes: n('SELECT COUNT(*) as c FROM disputes'),
    service: n('SELECT COUNT(*) as c FROM service_entries'),
    slips: n('SELECT COUNT(DISTINCT commitment_id) as c FROM slip_messages'),
    products: n('SELECT COUNT(*) as c FROM products'),
    contacts: n('SELECT COUNT(*) as c FROM contacts'),
    events: n('SELECT COUNT(*) as c FROM events'),
    deals: n('SELECT COUNT(*) as c FROM deal_sessions'),
    cash: n('SELECT COUNT(*) as c FROM cash_entries'),
    shares: n('SELECT COUNT(*) as c FROM saakh_shares'),
    links: n('SELECT COUNT(*) as c FROM guest_tokens'),
    requests: n('SELECT COUNT(*) as c FROM requests'),
    calls: n('SELECT COUNT(*) as c FROM calls'),
    settlements: n('SELECT COUNT(*) as c FROM settlements'),
    memory: n('SELECT COUNT(*) as c FROM owner_memory WHERE owner_id = ?', ownerId),
  };
  res.json({
    openPromises,
    toCollect: toCollect || 0,
    itemsAtRisk,
    dueThisWeek,
    counts,
  });
});

function hasLlmKey(): boolean {
  return Boolean(
    process.env.LLM_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.ANTHROPIC_API_KEY
  );
}

type BrainMode = 'ai' | 'classic' | 'auto' | 'gemini';
const BRAIN_MODES: BrainMode[] = ['ai', 'classic', 'auto', 'gemini'];

function getEffectiveBrainMode(): BrainMode {
  if (BRAIN_MODES.includes(process.env.BRAIN_MODE as BrainMode)) {
    return process.env.BRAIN_MODE as BrainMode;
  }
  if (process.env.GEMINI_API_KEY) return 'gemini';
  return hasLlmKey() ? 'ai' : 'classic';
}

/** Which adapter would answer right now (no secrets). */
function describeBrain(): { provider: string; model: string } {
  if (!hasLlmKey()) return { provider: 'rules', model: 'none' };
  const a = getEffectiveBrainMode() === 'gemini' ? getLlmAdapter('gemini') : getLlmAdapter();
  return { provider: a.name, model: a.model };
}

// GET /api/config
apiRouter.get('/config', (req, res) => {
  const hasKey = hasLlmKey();
  const brainMode = getEffectiveBrainMode();
  const brain = describeBrain();
  res.json({
    speech_provider: process.env.SPEECH_PROVIDER || 'browser',
    voice_mode: voiceMode(),
    // the ONE app language (screen text + her voice), saved per owner; English when never chosen
    app_language: getOwnerSetting('app_language') || 'en-IN',
    // customer links: the npm run share tunnel / PUBLIC_BASE_URL, else the laptop's Wi-Fi IP (null: only localhost)
    link_base: phoneBaseUrl(),
    live_voice: process.env.GEMINI_BROWSER_LIVE_VOICE || LIVE_BROWSER_VOICE_DEFAULT,
    has_sarvam: Boolean(process.env.SARVAM_API_KEY),
    has_wispr: Boolean(process.env.WISPR_API_KEY),
    brain_mode: brainMode,
    has_llm_key: hasKey,
    has_gemini_key: Boolean(process.env.GEMINI_API_KEY),
    llm_provider: brain.provider,
    llm_model: brain.model,
    gemini_paused: breakerState().paused ? { until: breakerState().until, reason: breakerState().reason } : null,
    demo_mode: process.env.DEMO_MODE !== 'false',
    demo_db: isDemoDb,
    tz: process.env.TZ || 'Asia/Kolkata',
    public_base_url: process.env.PUBLIC_BASE_URL || '',
  });
});

// POST /api/config (Update public_base_url, speech_provider, and brain_mode)
apiRouter.post('/config', (req, res) => {
  const { public_base_url, speech_provider, brain_mode, app_language, share_url } = req.body;
  if (typeof share_url === 'string' && share_url.trim()) {
    // `npm run share`: links use the tunnel address, and the guard limits that address to /c/ and /w/ links
    process.env.PUBLIC_BASE_URL = share_url.trim().replace(/\/$/, '');
    setShareUrl(share_url.trim());
  }
  if (typeof app_language === 'string' && ['hi-IN', 'en-IN', 'kn-IN', 'mr-IN'].includes(app_language)) setOwnerSetting('app_language', app_language);
  if (typeof public_base_url === 'string') {
    process.env.PUBLIC_BASE_URL = public_base_url.trim();
  }
  if (typeof speech_provider === 'string') {
    process.env.SPEECH_PROVIDER = speech_provider.trim();
  }
  if (BRAIN_MODES.includes(brain_mode)) {
    process.env.BRAIN_MODE = brain_mode;
  }
  const hasKey = hasLlmKey();
  const brain = describeBrain();
  res.json({
    success: true,
    public_base_url: process.env.PUBLIC_BASE_URL || '',
    speech_provider: process.env.SPEECH_PROVIDER || 'browser',
    brain_mode: getEffectiveBrainMode(),
    app_language: getOwnerSetting('app_language') || 'en-IN',
    has_llm_key: hasKey,
    has_gemini_key: Boolean(process.env.GEMINI_API_KEY),
    llm_provider: brain.provider,
    llm_model: brain.model,
  });
});

// GET /api/demo-data/preview — Preview record counts before deletion
apiRouter.get('/demo-data/preview', (req, res) => {
  const getCount = (table: string): number => {
    try {
      const row = db.prepare(`SELECT COUNT(*) as c FROM ${table}`).get() as any;
      return Number(row?.c || 0);
    } catch {
      return 0;
    }
  };

  const preview = {
    orders: getCount('commitments'),
    events: getCount('events'),
    recordings: getCount('recordings'),
    disputes: getCount('disputes'),
    dependencies: getCount('dependencies'),
    specs: getCount('specs'),
    service_entries: getCount('service_entries'),
  };
  const total = Object.values(preview).reduce((a, b) => a + b, 0);

  res.json({ ...preview, total });
});

// POST /api/demo-data/clear — Clear demo data with prior database backup
apiRouter.post('/demo-data/clear', (req, res) => {
  try {
    // 1. Write backup copy of sqlite database
    const dbDir = process.env.ZUBAAN_DATA_DIR || path.resolve(__dirname, '../../data');
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    const dbPath = path.join(dbDir, 'zubaan.db');
    const backupName = `zubaan.db.backup-${Date.now()}`;
    const backupPath = path.join(dbDir, backupName);
    if (fs.existsSync(dbPath)) {
      fs.copyFileSync(dbPath, backupPath);
    }

    // 2. Count before delete
    const counts = {
      orders: (db.prepare('SELECT COUNT(*) as c FROM commitments').get() as any)?.c || 0,
      events: (db.prepare('SELECT COUNT(*) as c FROM events').get() as any)?.c || 0,
      recordings: (db.prepare('SELECT COUNT(*) as c FROM recordings').get() as any)?.c || 0,
      disputes: (db.prepare('SELECT COUNT(*) as c FROM disputes').get() as any)?.c || 0,
      dependencies: (db.prepare('SELECT COUNT(*) as c FROM dependencies').get() as any)?.c || 0,
      specs: (db.prepare('SELECT COUNT(*) as c FROM specs').get() as any)?.c || 0,
      service_entries: (db.prepare('SELECT COUNT(*) as c FROM service_entries').get() as any)?.c || 0,
    };

    // 3. Clear data tables while preserving schema
    db.exec(`
      DELETE FROM dependency_links;
      DELETE FROM dependencies;
      DELETE FROM spec_revisions;
      DELETE FROM specs;
      DELETE FROM disputes;
      DELETE FROM service_entries;
      DELETE FROM job_cards;
      DELETE FROM assets;
      DELETE FROM recordings;
      DELETE FROM events;
      DELETE FROM guest_tokens;
      DELETE FROM sends;
      DELETE FROM proposals;
      DELETE FROM commitments;
      DELETE FROM reminders;
      DELETE FROM quotes;
      DELETE FROM broadcasts;
      DELETE FROM conversations;
      DELETE FROM customers;
    `);
    try { db.exec('DELETE FROM owner_memory;'); } catch { /* table added by migration 011 */ }

    // Ensure default owner exists
    const hasOwner = db.prepare('SELECT id FROM owners WHERE id = 1').get();
    if (!hasOwner) {
      db.prepare("INSERT OR IGNORE INTO owners (id, name, trade, language, created_at) VALUES (1, 'Ramesh Cloth Store', 'tailor', 'hi-IN', ?)").run(new Date().toISOString());
    }

    broadcastDataChange('data.cleared');

    res.json({
      ok: true,
      backup: backupName,
      counts,
      message: 'Purana demo data safalta-purvak hata diya gaya.',
    });
  } catch (err: any) {
    console.error('Error clearing demo data:', err);
    res.status(500).json({ error: 'Data clear karne mein dikkat aayi', details: err.message });
  }
});

// POST /api/demo-data/seed — Explicitly load demo seed data
apiRouter.post('/demo-data/seed', (req, res) => {
  try {
    seedData(true);
    resetDemoMemory();
    setOwnerSetting('app_language', 'en-IN'); // demo reset: the app starts in English
    broadcastDataChange('data.seeded');
    res.json({ ok: true, message: 'Demo data load ho gaya.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Demo data seed karne mein error aayi', details: err.message });
  }
});

// POST /api/demo-reset (backward compatibility)
apiRouter.post('/demo-reset', (req, res) => {
  db.exec(`
    DELETE FROM dependency_links;
    DELETE FROM dependencies;
    DELETE FROM spec_revisions;
    DELETE FROM specs;
    DELETE FROM disputes;
    DELETE FROM service_entries;
    DELETE FROM job_cards;
    DELETE FROM assets;
    DELETE FROM recordings;
    DELETE FROM events;
    DELETE FROM guest_tokens;
    DELETE FROM sends;
    DELETE FROM proposals;
    DELETE FROM commitments;
    DELETE FROM customers;
  `);
  try { db.exec('DELETE FROM slip_messages;'); } catch { /* table added by migration 002 */ }
  seedData(true);
  resetDemoMemory();
  setOwnerSetting('app_language', 'en-IN'); // demo reset: the app starts in English
  broadcastDataChange('data.reset');
  res.json({ success: true, message: 'Demo data reset successfully.' });
});

// POST /api/route (Voice / typed-command router endpoint)
apiRouter.post('/route', (req, res) => {
  const { text, owner_id = 1, language, selected_commitment_id } = req.body;
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Text required' });
  }

  const result = sharedRoute(text);
  const pending = getPendingProposal(owner_id);

  if (pending) {
    if (result.intent === 'confirm.yes' || result.intent === 'confirm.yes_and_send') {
      const confirmed = executeProposal(pending.id, owner_id);
      return res.json({
        route: result,
        executed_proposal: confirmed,
        auto_send: result.intent === 'confirm.yes_and_send',
        message: routeMessage('done', language),
      });
    } else if (result.intent === 'confirm.ask_first') {
      return res.json({
        route: result,
        pending_proposal: pending,
        ask_confirmation_first: true,
        message: routeMessage('ask_confirm', language),
      });
    } else if (result.intent === 'confirm.no') {
      db.prepare("UPDATE proposals SET status = 'rejected', resolved_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        pending.id
      );
      return res.json({
        route: result,
        cancelled_proposal: pending,
        message: routeMessage('cancelled', language),
      });
    } else if (result.intent === 'confirm.edit') {
      const payload = pending.payload;
      if (result.entities.corrected_value != null) {
        payload.total_amount = Number(result.entities.corrected_value);
      }
      if (result.entities.corrected_advance != null) {
        payload.advance_paid = Number(result.entities.corrected_advance);
      }
      if (payload.total_amount != null && payload.advance_paid != null) {
        payload.balance = payload.total_amount - payload.advance_paid;
      }
      if (result.entities.customer_name) {
        payload.customer_name = result.entities.customer_name;
      }
      if (result.entities.delivery_date) {
        payload.delivery_date = result.entities.delivery_date;
      }
      const newReadback = generateReadbackText(pending.kind, payload, language);
      db.prepare("UPDATE proposals SET payload_json = ?, readback_text = ? WHERE id = ?").run(
        JSON.stringify(payload),
        newReadback,
        pending.id
      );
      return res.json({
        route: result,
        updated_proposal: { ...pending, payload, readback_text: newReadback },
      });
    }
  }

  let proposal = null;
  const actionClause = result.clauses
    ? result.clauses.find((c) => c.needsConfirmation)
    : (result.needsConfirmation ? result : null);

  if (actionClause) {
    const entities = { ...actionClause.entities };
    // Check for payment exceeding current balance (item 4)
    if (actionClause.intent === 'order.payment' && entities.customer_name && entities.amount) {
      const comm = db.prepare(`
        SELECT balance FROM commitments
        WHERE owner_id = ? AND customer_name LIKE ?
        ORDER BY id DESC LIMIT 1
      `).get(owner_id, entities.customer_name) as { balance: number } | undefined;

      if (comm && Number(entities.amount) > comm.balance) {
        entities.current_balance = comm.balance;
        entities.overpayment = Number(entities.amount) - comm.balance;
      }
    }

    // Link a part to a real order: the named customer's latest order, else the order open on screen.
    // Without an order the part is still added (old behaviour), just not linked.
    if (actionClause.intent === 'dep.link') {
      let comm: { id: number; customer_name: string } | undefined;
      if (entities.customer_name) {
        comm = db.prepare(`
          SELECT id, customer_name FROM commitments
          WHERE owner_id = ? AND customer_name LIKE ?
          ORDER BY id DESC LIMIT 1
        `).get(owner_id, `%${String(entities.customer_name).replace(/\s+ji$/i, '')}%`) as any;
      }
      if (!comm && selected_commitment_id) {
        comm = db.prepare('SELECT id, customer_name FROM commitments WHERE owner_id = ? AND id = ?')
          .get(owner_id, Number(selected_commitment_id)) as any;
      }
      if (comm) {
        entities.commitment_id = comm.id;
        entities.customer_name = comm.customer_name;
      }
    }

    proposal = createProposal(owner_id, actionClause.intent, entities, language);
  }

  // Handle replay query: "Sharma ji ne kya bola tha" (item 5)
  if (result.intent === 'order.replay') {
    const custName = result.entities?.customer_name;
    const comm = db.prepare(`
      SELECT c.*, e.hash as event_hash, e.payload_json, e.audio_id
      FROM commitments c
      JOIN events e ON c.id = e.commitment_id
      WHERE c.owner_id = ? AND c.customer_name LIKE ?
      ORDER BY c.id DESC, e.version DESC LIMIT 1
    `).get(owner_id, `%${custName || ''}%`) as any;

    if (comm) {
      let recording: any = null;
      if (comm.audio_id) {
        recording = db.prepare('SELECT * FROM recordings WHERE id = ?').get(comm.audio_id);
      }
      if (!recording) {
        recording = db.prepare('SELECT * FROM recordings WHERE commitment_id = ? ORDER BY id DESC LIMIT 1').get(comm.id);
      }
      // only this order's own clip: never another order's recording
      const audioSha = recording?.sha256 || '';
      const audioUrl = recording ? `/api/audio/${recording.sha256}` : '';

      return res.json({
        route: result,
        replay: {
          customer_name: comm.customer_name,
          hash: comm.event_hash,
          hash_badge: comm.event_hash.slice(0, 8),
          last_event_payload: JSON.parse(comm.payload_json || '{}'),
          transcript: recording?.transcript || '',
          audio_sha256: audioSha,
          audio_url: audioUrl,
        },
        message: routeMessage('replay_found', language, { name: comm.customer_name, hash: comm.event_hash.slice(0, 8) }),
      });
    }
  }

  res.json({
    route: result,
    pending_proposal: proposal || pending,
  });
});

export function executeProposal(proposalId: number, ownerId: number) {
  const proposalRow = db.prepare('SELECT * FROM proposals WHERE id = ?').get(proposalId) as {
    id: number;
    kind: string;
    payload_json: string;
    status: string;
  };
  if (!proposalRow || proposalRow.status !== 'pending') return null;

  const payload = JSON.parse(proposalRow.payload_json);
  const now = new Date().toISOString();

  db.prepare("UPDATE proposals SET status = 'confirmed', resolved_at = ? WHERE id = ?").run(now, proposalId);

  if (proposalRow.kind === 'order.new') {
    const custName = payload.customer_name || 'Customer';
    let cust = db.prepare('SELECT id FROM customers WHERE owner_id = ? AND name LIKE ?').get(ownerId, custName) as { id: number } | undefined;
    let customerId: number;
    if (!cust) {
      const ci = db.prepare('INSERT INTO customers (owner_id, name, created_at) VALUES (?, ?, ?)').run(ownerId, custName, now);
      customerId = Number(ci.lastInsertRowid);
    } else {
      customerId = cust.id;
    }

    const total = Number(payload.total_amount || 0);
    const advance = Number(payload.advance_paid || 0);
    const balance = total - advance;
    const item = payload.item || 'Order';

    const cStmt = db.prepare(`
      INSERT INTO commitments (owner_id, customer_id, customer_name, item, total_amount, advance_paid, balance, delivery_date, payment_due_date, status, current_version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'private_note', 1, ?, ?)
    `);
    const cInfo = cStmt.run(ownerId, customerId, custName, item, total, advance, balance, payload.delivery_date || null, payload.payment_due_date || null, now, now);
    const commitmentId = Number(cInfo.lastInsertRowid);

    const eventPayload = {
      action: 'order.created',
      customer_name: custName,
      item,
      total_amount: total,
      advance_paid: advance,
      balance,
      delivery_date: payload.delivery_date || null,
      payment_due_date: payload.payment_due_date || null,
    };
    const hash = computeHash('GENESIS', eventPayload, '', now);

    const evInfo = db.prepare(`
      INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at)
      VALUES (?, 1, 'created', 'owner', ?, 'GENESIS', ?, ?)
    `).run(commitmentId, JSON.stringify(eventPayload), hash, now);

    writeOrderEventSlip('order_summary', ownerId, commitmentId, {
      customer_name: custName,
      item: payload.item || null,
      total_amount: total,
      advance_paid: advance,
      balance,
      delivery_date: payload.delivery_date || null,
      payment_due_date: payload.payment_due_date || null,
    }, { actor: 'owner', eventId: Number(evInfo.lastInsertRowid) });

    const token = crypto.randomBytes(16).toString('hex');
    db.prepare('INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, ?, ?, ?)').run(
      token,
      'commitment',
      commitmentId,
      now
    );

    broadcastDataChange('order.created');
    return { commitment_id: commitmentId, token, hash };
  } else if (proposalRow.kind === 'order.payment') {
    const custName = payload.customer_name;
    const amount = Number(payload.amount || 0);
    const comm = db.prepare(`
      SELECT * FROM commitments
      WHERE owner_id = ? AND customer_name LIKE ?
      ORDER BY id DESC LIMIT 1
    `).get(ownerId, custName) as { id: number; balance: number; current_version: number } | undefined;

    if (comm) {
      // Do not silently cap. Record overpayment if amount > balance
      const newBal = comm.balance - amount;
      const isOverpayment = newBal < 0;
      const newVer = comm.current_version + 1;
      // Also add to advance_paid (amount received so far), exactly as POST /commitments/:id/payment
      // does, so Daily Hisaab's "collected" total includes payments confirmed by voice.
      // The hash-chained event below is unchanged.
      db.prepare('UPDATE commitments SET balance = ?, advance_paid = COALESCE(advance_paid, 0) + ?, current_version = ?, updated_at = ? WHERE id = ?').run(
        newBal,
        amount,
        newVer,
        now,
        comm.id
      );

      const lastEvent = db.prepare('SELECT hash FROM events WHERE commitment_id = ? ORDER BY version DESC LIMIT 1').get(comm.id) as { hash: string };
      const prevHash = lastEvent ? lastEvent.hash : 'GENESIS';

      const eventPayload = {
        action: 'payment.received',
        amount,
        new_balance: newBal,
        overpayment: isOverpayment ? Math.abs(newBal) : 0,
      };
      const hash = computeHash(prevHash, eventPayload, '', now);

      const payEvInfo = db.prepare(`
        INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at)
        VALUES (?, ?, 'payment', 'owner', ?, ?, ?, ?)
      `).run(comm.id, newVer, JSON.stringify(eventPayload), prevHash, hash, now);

      writeOrderEventSlip('payment', ownerId, comm.id, {
        customer_name: (comm as any).customer_name || custName,
        amount,
        balance: newBal,
      }, { actor: 'owner', eventId: Number(payEvInfo.lastInsertRowid) });

      broadcastDataChange('payment.received');
      return { commitment_id: comm.id, new_balance: newBal, overpayment: isOverpayment ? Math.abs(newBal) : 0, hash };
    }
  } else if (proposalRow.kind === 'dep.delay') {
    const depName = payload.dependency_name || 'Part';
    if (payload.dependency_id) {
      // one known part: marked late, and its expected date moved by the days the owner said (from today if it was past)
      const days = Number(payload.delay_days || 0);
      const dep = db.prepare('SELECT expected_date FROM dependencies WHERE id = ? AND owner_id = ?').get(Number(payload.dependency_id), ownerId) as { expected_date: string | null } | undefined;
      const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
      const base = dep?.expected_date && String(dep.expected_date).slice(0, 10) > today ? String(dep.expected_date).slice(0, 10) : today;
      const moved = days > 0 ? new Date(Date.parse(`${base}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10) : dep?.expected_date ?? null;
      db.prepare("UPDATE dependencies SET status = 'delayed', expected_date = ? WHERE id = ? AND owner_id = ?").run(moved, Number(payload.dependency_id), ownerId);
    } else {
      db.prepare("UPDATE dependencies SET status = 'delayed' WHERE owner_id = ? AND name LIKE ?").run(ownerId, `%${depName}%`);
    }
    broadcastDataChange('dep.delayed');
    return { dependency_delayed: depName };
  } else if (proposalRow.kind === 'order.date') {
    const custName = payload.customer_name;
    const newDate = payload.delivery_date;
    const dateComm = db.prepare(`SELECT id, customer_name, item, total_amount, advance_paid, balance FROM commitments WHERE owner_id = ? AND customer_name LIKE ? ORDER BY id DESC LIMIT 1`).get(ownerId, `%${custName}%`) as any;
    db.prepare("UPDATE commitments SET delivery_date = ?, updated_at = ? WHERE owner_id = ? AND customer_name LIKE ?").run(newDate, now, ownerId, `%${custName}%`);
    if (dateComm) {
      writeOrderEventSlip('date_change', ownerId, dateComm.id, {
        customer_name: dateComm.customer_name,
        item: dateComm.item,
        total_amount: dateComm.total_amount,
        advance_paid: dateComm.advance_paid,
        balance: dateComm.balance,
        delivery_date: newDate,
      }, { actor: 'owner' });
    }
    broadcastDataChange('order.date_updated');
    return { customer_name: custName, delivery_date: newDate };
  } else if (proposalRow.kind === 'dep.link') {
    const depName = payload.dependency_name || 'Part';
    // an existing open part is linked again (never added twice); a new one keeps its supplier and expected date
    const knownDep = payload.dependency_id ? db.prepare('SELECT id FROM dependencies WHERE id = ? AND owner_id = ?').get(Number(payload.dependency_id), ownerId) as { id: number } | undefined : undefined;
    const depId = knownDep ? knownDep.id : Number(db.prepare("INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at) VALUES (?, ?, 'part', 'needed', ?, ?, ?)").run(ownerId, depName, payload.expected_date || null, payload.supplier || null, now).lastInsertRowid);
    // Link to the order when the proposal named one (same table the order-detail "link part" button uses)
    const linkCommId = Number(payload.commitment_id);
    if (linkCommId) {
      const owned = db.prepare('SELECT id FROM commitments WHERE id = ? AND owner_id = ?').get(linkCommId, ownerId);
      const already = db.prepare('SELECT 1 FROM dependency_links WHERE dependency_id = ? AND commitment_id = ?').get(depId, linkCommId);
      if (owned && !already) {
        db.prepare('INSERT INTO dependency_links (dependency_id, commitment_id) VALUES (?, ?)').run(depId, linkCommId);
      }
    }
    broadcastDataChange('dep.linked');
    return { dependency_linked: depName, commitment_id: linkCommId || null };
  } else if (proposalRow.kind === 'spec.create' || proposalRow.kind === 'spec.revise') {
    const title = payload.specification || 'Spec';
    // Attach the spec to the named customer's latest order so it shows on that order (VisualPromise <-> order)
    const specComm = payload.customer_name
      ? db.prepare('SELECT id, customer_id FROM commitments WHERE owner_id = ? AND customer_name LIKE ? ORDER BY id DESC LIMIT 1')
          .get(ownerId, `%${String(payload.customer_name).replace(/\s+ji$/i, '')}%`) as any
      : null;
    db.prepare("INSERT INTO specs (owner_id, commitment_id, customer_id, title, status, created_at) VALUES (?, ?, ?, ?, 'draft', ?)")
      .run(ownerId, specComm?.id ?? null, specComm?.customer_id ?? null, title, now);
    broadcastDataChange('spec.updated');
    return { spec_updated: title, commitment_id: specComm?.id ?? null };
  } else if (proposalRow.kind === 'dispute.propose' || proposalRow.kind === 'dispute.close') {
    // Resolve only the dispute this proposal is about (before: every dispute of the owner).
    const target = payload.dispute_id
      ? db.prepare("SELECT d.id FROM disputes d JOIN commitments c ON c.id = d.commitment_id WHERE d.id = ? AND c.owner_id = ? AND d.status = 'open'")
          .get(Number(payload.dispute_id), ownerId) as { id: number } | undefined
      : payload.commitment_id
      ? db.prepare("SELECT d.id FROM disputes d JOIN commitments c ON c.id = d.commitment_id WHERE c.id = ? AND c.owner_id = ? AND d.status = 'open' ORDER BY d.id DESC LIMIT 1")
          .get(Number(payload.commitment_id), ownerId) as { id: number } | undefined
      : payload.customer_name
      ? db.prepare("SELECT d.id FROM disputes d JOIN commitments c ON c.id = d.commitment_id WHERE c.owner_id = ? AND c.customer_name LIKE ? AND d.status = 'open' ORDER BY d.id DESC LIMIT 1")
          .get(ownerId, `%${String(payload.customer_name).replace(/\s+ji$/i, '')}%`) as { id: number } | undefined
      : undefined;
    if (!target) return { dispute_resolved: false, error: 'DISPUTE_NOT_FOUND' };
    db.prepare("UPDATE disputes SET status = 'resolved', resolved_at = ? WHERE id = ?").run(now, target.id);
    broadcastDataChange('dispute.resolved');
    return { dispute_resolved: true, dispute_id: target.id };
  } else if (proposalRow.kind === 'customer.phone') {
    // A customer's phone number (contact detail, not hash-chained), saved only here, after the owner's yes.
    const phone = String(payload.phone || '').replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(phone)) return { phone_saved: false, error: 'PHONE_INVALID' };
    const comm = db.prepare('SELECT id, customer_id, customer_name FROM commitments WHERE id = ? AND owner_id = ?').get(Number(payload.commitment_id), ownerId) as { id: number; customer_id: number | null; customer_name: string } | undefined;
    if (!comm) return { phone_saved: false, error: 'ORDER_NOT_FOUND' };
    let customerId = comm.customer_id;
    if (!customerId) {
      const found = db.prepare('SELECT id FROM customers WHERE owner_id = ? AND name = ? ORDER BY id DESC LIMIT 1').get(ownerId, comm.customer_name) as { id: number } | undefined;
      customerId = found?.id ?? Number(db.prepare('INSERT INTO customers (owner_id, name, phone, language, created_at) VALUES (?, ?, ?, ?, ?)').run(ownerId, comm.customer_name, phone, 'hi-IN', now).lastInsertRowid);
    }
    db.prepare('UPDATE customers SET phone = ? WHERE id = ? AND owner_id = ?').run(phone, customerId, ownerId);
    broadcastDataChange('customer.phone');
    return { phone_saved: true, customer_name: comm.customer_name, commitment_id: comm.id };
  } else if (proposalRow.kind === 'memory.remember' || proposalRow.kind === 'memory.forget') {
    // Memory is not hash-chained: an additive owner_memory row, saved or removed only here, after the yes.
    const out = applyMemoryProposal(ownerId, proposalRow.kind, payload);
    broadcastDataChange('memory.updated');
    return out;
  } else if (proposalRow.kind.startsWith('worker.')) {
    // Worker Wages: additive worker tables (not hash-chained); amounts recomputed by code at the yes
    const out = applyWorkerProposal(ownerId, proposalRow.kind, payload);
    broadcastDataChange('worker.updated');
    return out;
  } else if (proposalRow.kind === 'design.send') {
    // Design Lock: an additive design_locks row with the spec fingerprint and a token link (not hash-chained)
    const out = applyDesignProposal(ownerId, proposalRow.kind, payload);
    broadcastDataChange('design.sent');
    return out;
  } else if (proposalRow.kind === 'bill.save') {
    // Bill Check: an additive bills row + supplier_prices, and the owner's own bill image (not hash-chained)
    const out = applyBillSave(ownerId, payload);
    broadcastDataChange('bill.saved');
    return out;
  } else if (proposalRow.kind === 'service.add') {
    // Real schema: service_entries hang off an asset, and the asset off the customer.
    // (The old insert named columns that do not exist and threw on "haan".)
    const custName = String(payload.customer_name || '').trim();
    const svcComm = custName
      ? db.prepare('SELECT customer_id FROM commitments WHERE owner_id = ? AND customer_name LIKE ? ORDER BY id DESC LIMIT 1')
          .get(ownerId, `%${custName.replace(/\s+ji$/i, '')}%`) as { customer_id: number | null } | undefined
      : undefined;
    const customerId = svcComm?.customer_id ?? null;
    let asset = customerId
      ? db.prepare('SELECT id FROM assets WHERE owner_id = ? AND customer_id = ? ORDER BY id DESC LIMIT 1').get(ownerId, customerId) as { id: number } | undefined
      : undefined;
    if (!asset) {
      const info = db.prepare('INSERT INTO assets (owner_id, customer_id, kind, label, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(ownerId, customerId, 'vehicle', payload.asset || custName || 'Vehicle', now);
      asset = { id: Number(info.lastInsertRowid) };
    }
    db.prepare('INSERT INTO service_entries (asset_id, date, work_done, cost, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(asset.id, now.slice(0, 10), payload.details || 'Service entry', Number(payload.amount || 0), now);
    broadcastDataChange('service.added');
    return { service_added: true, asset_id: asset.id };
  }

  return { status: 'confirmed' };
}

// Drafts (Problem 3.3: Save record as draft on utterance commit)
apiRouter.post('/drafts', (req, res) => {
  const { id, owner_id = 1, customer_name, total_amount, advance_paid, delivery_date, payment_due_date } = req.body;
  const now = new Date().toISOString();
  const total = Number(total_amount || 0);
  const advance = Number(advance_paid || 0);
  const balance = total - advance;
  const custName = customer_name || 'Customer';

  let customerId = 1;
  const cust = db.prepare('SELECT id FROM customers WHERE owner_id = ? AND name LIKE ?').get(owner_id, custName) as { id: number } | undefined;
  if (!cust) {
    const ci = db.prepare('INSERT INTO customers (owner_id, name, created_at) VALUES (?, ?, ?)').run(owner_id, custName, now);
    customerId = Number(ci.lastInsertRowid);
  } else {
    customerId = cust.id;
  }

  if (id) {
    db.prepare(`
      UPDATE commitments
      SET customer_id = ?, customer_name = ?, total_amount = ?, advance_paid = ?, balance = ?, delivery_date = ?, payment_due_date = ?, updated_at = ?
      WHERE id = ? AND owner_id = ?
    `).run(customerId, custName, total, advance, balance, delivery_date || null, payment_due_date || null, now, id, owner_id);

    const draft = db.prepare('SELECT * FROM commitments WHERE id = ?').get(id);
    return res.json({ success: true, draft_id: id, draft });
  } else {
    const info = db.prepare(`
      INSERT INTO commitments (owner_id, customer_id, customer_name, total_amount, advance_paid, balance, delivery_date, payment_due_date, status, current_version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?)
    `).run(owner_id, customerId, custName, total, advance, balance, delivery_date || null, payment_due_date || null, now, now);

    const draftId = Number(info.lastInsertRowid);
    const draft = db.prepare('SELECT * FROM commitments WHERE id = ?').get(draftId);
    return res.json({ success: true, draft_id: draftId, draft });
  }
});

apiRouter.post('/drafts/:id/confirm', (req, res) => {
  const draftId = req.params.id;
  const ownerId = Number(req.body.owner_id || 1);
  const now = new Date().toISOString();

  const draft = db.prepare('SELECT * FROM commitments WHERE id = ? AND owner_id = ?').get(draftId, ownerId) as any;
  if (!draft) return res.status(404).json({ error: 'Draft not found' });

  db.prepare("UPDATE commitments SET status = 'private_note', updated_at = ? WHERE id = ?").run(now, draftId);

  const eventPayload = {
    action: 'order.created',
    customer_name: draft.customer_name,
    total_amount: draft.total_amount,
    advance_paid: draft.advance_paid,
    balance: draft.balance,
    delivery_date: draft.delivery_date,
    payment_due_date: draft.payment_due_date,
  };
  const hash = computeHash('GENESIS', eventPayload, '', now);

  db.prepare(`
    INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at)
    VALUES (?, 1, 'created', 'owner', ?, 'GENESIS', ?, ?)
  `).run(draftId, JSON.stringify(eventPayload), hash, now);

  const token = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, ?, ?, ?)').run(
    token,
    'commitment',
    draftId,
    now
  );

  broadcastDataChange('order.created');
  res.json({ success: true, commitment_id: Number(draftId), token, hash });
});

function getPublicUrl(req: Request, path: string): string {
  // phones first: the npm run share tunnel / PUBLIC_BASE_URL, else the laptop's Wi-Fi IP; localhost only if nothing else exists
  const base = phoneBaseUrl() || `${req.protocol}://${req.get('host')}`;
  return `${base.replace(/\/$/, '')}${path}`;
}

function getOrCreateTokenForCommitment(commitmentId: number, req: Request) {
  let row = db.prepare("SELECT token FROM guest_tokens WHERE scope_type = 'commitment' AND scope_id = ? ORDER BY id DESC LIMIT 1").get(commitmentId) as { token: string } | undefined;
  if (!row) {
    const token = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();
    db.prepare("INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, 'commitment', ?, ?)").run(
      token,
      commitmentId,
      now
    );
    row = { token };
  }
  const link = getPublicUrl(req, `/c/${row.token}`);
  const wa_link = `https://wa.me/?text=${encodeURIComponent(
    `Namaste, aapka order record ho gaya hai: ${link}`
  )}`;
  return { token: row.token, link, wa_link };
}

// POST /api/commitments/:id/regenerate-link — Re-create customer link with current PUBLIC_BASE_URL
apiRouter.post('/commitments/:id/regenerate-link', (req: Request, res: Response) => {
  const commitmentId = Number(req.params.id);
  const comm = db.prepare('SELECT id, customer_name FROM commitments WHERE id = ?').get(commitmentId) as any;
  if (!comm) return res.status(404).json({ code: 'NOT_FOUND', message: 'Order record nahi mila' });

  const token = crypto.randomBytes(16).toString('hex');
  const now = new Date().toISOString();
  db.prepare("INSERT INTO guest_tokens (token, scope_type, scope_id, created_at) VALUES (?, 'commitment', ?, ?)").run(
    token,
    commitmentId,
    now
  );

  const link = getPublicUrl(req, `/c/${token}`);
  const wa_link = `https://wa.me/?text=${encodeURIComponent(
    `Namaste ${comm.customer_name || 'ji'}, aapka order record ho gaya hai: ${link}`
  )}`;

  return res.json({
    ok: true,
    token,
    link,
    wa_link,
    message: 'Naya link ban gaya!',
  });
});

// Commitments (excludes drafts)
apiRouter.get('/commitments', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const rows = db.prepare(`
    SELECT c.*, gt.token as guest_token
    FROM commitments c
    LEFT JOIN (
      SELECT scope_id, token
      FROM guest_tokens
      WHERE scope_type = 'commitment'
      GROUP BY scope_id
      HAVING MAX(id)
    ) gt ON gt.scope_id = c.id
    WHERE c.owner_id = ? AND c.status != 'draft'
    ORDER BY c.id DESC
  `).all(req.query.owner_id || 1);
  res.json(rows);
});

apiRouter.get('/commitments/:id', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const row = db.prepare(`
    SELECT c.*, gt.token as guest_token
    FROM commitments c
    LEFT JOIN (
      SELECT scope_id, token
      FROM guest_tokens
      WHERE scope_type = 'commitment'
      GROUP BY scope_id
      HAVING MAX(id)
    ) gt ON gt.scope_id = c.id
    WHERE c.id = ?
  `).get(req.params.id) as any;
  if (!row) return res.status(404).json({ error: 'Commitment not found' });
  const tokenInfo = getOrCreateTokenForCommitment(Number(req.params.id), req);

  // Connected module items
  const connectedDeps = db.prepare(`
    SELECT d.*, dl.id as link_id
    FROM dependencies d
    JOIN dependency_links dl ON dl.dependency_id = d.id
    WHERE dl.commitment_id = ?
    ORDER BY d.id DESC
  `).all(req.params.id);

  const connectedDispute = db.prepare(`
    SELECT * FROM disputes WHERE commitment_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1
  `).get(req.params.id) || null;

  const connectedSpecs = db.prepare(`
    SELECT s.*, sr.fields_json
    FROM specs s
    LEFT JOIN spec_revisions sr ON sr.spec_id = s.id AND sr.revision = s.current_revision
    WHERE s.commitment_id = ?
    ORDER BY s.id DESC
  `).all(req.params.id);

  const connectedServiceEntries = row.customer_id ? db.prepare(`
    SELECT se.*, a.label as asset_label, a.kind as asset_kind
    FROM service_entries se
    JOIN assets a ON se.asset_id = a.id
    WHERE a.customer_id = ?
    ORDER BY se.id DESC
  `).all(row.customer_id) : [];

  res.json({
    ...row,
    ...tokenInfo,
    connected_dependencies: connectedDeps,
    connected_dispute: connectedDispute,
    connected_specs: connectedSpecs,
    connected_service_entries: connectedServiceEntries,
  });
});

// Link a dependency (part) to a commitment
apiRouter.post('/commitments/:id/dependencies', (req, res) => {
  const commitmentId = Number(req.params.id);
  const comm = db.prepare('SELECT * FROM commitments WHERE id = ?').get(commitmentId) as any;
  if (!comm) return res.status(404).json({ error: 'Commitment not found' });

  const { name, dependency_id, expected_date, supplier } = req.body;
  const now = new Date().toISOString();
  let depId = dependency_id ? Number(dependency_id) : null;

  if (!depId && name && typeof name === 'string' && name.trim()) {
    const info = db.prepare(`
      INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at)
      VALUES (?, ?, 'part', 'needed', ?, ?, ?)
    `).run(comm.owner_id || 1, name.trim(), expected_date || null, supplier || 'Supplier', now);
    depId = Number(info.lastInsertRowid);
  }

  if (depId) {
    const exists = db.prepare('SELECT id FROM dependency_links WHERE dependency_id = ? AND commitment_id = ?').get(depId, commitmentId);
    if (!exists) {
      db.prepare('INSERT INTO dependency_links (dependency_id, commitment_id) VALUES (?, ?)').run(depId, commitmentId);
    }
    broadcastDataChange('dependency.linked');
    return res.json({ success: true, dependency_id: depId, commitment_id: commitmentId });
  }

  return res.status(400).json({ error: 'Missing part name or dependency_id' });
});

// Record a payment directly on a commitment
apiRouter.post('/commitments/:id/payment', (req, res) => {
  const commitmentId = Number(req.params.id);
  const amount = Number(req.body.amount || 0);
  if (!amount || amount <= 0) {
    return res.status(400).json({ error: 'Valid payment amount required' });
  }
  const comm = db.prepare('SELECT * FROM commitments WHERE id = ?').get(commitmentId) as any;
  if (!comm) return res.status(404).json({ error: 'Commitment not found' });

  const now = new Date().toISOString();
  const newBal = comm.balance - amount;
  const newAdv = (comm.advance_paid || 0) + amount;
  const newVer = (comm.current_version || 1) + 1;
  const isOverpayment = newBal < 0;

  db.prepare('UPDATE commitments SET balance = ?, advance_paid = ?, current_version = ?, updated_at = ? WHERE id = ?').run(
    newBal,
    newAdv,
    newVer,
    now,
    commitmentId
  );

  const lastEvent = db.prepare('SELECT hash FROM events WHERE commitment_id = ? ORDER BY version DESC LIMIT 1').get(commitmentId) as { hash: string } | undefined;
  const prevHash = lastEvent ? lastEvent.hash : 'GENESIS';

  const eventPayload = {
    action: 'payment.received',
    amount,
    new_balance: newBal,
    overpayment: isOverpayment ? Math.abs(newBal) : 0,
  };
  const hash = computeHash(prevHash, eventPayload, '', now);

  db.prepare(`
    INSERT INTO events (commitment_id, version, type, actor, payload_json, prev_hash, hash, created_at)
    VALUES (?, ?, 'payment', 'owner', ?, ?, ?, ?)
  `).run(commitmentId, newVer, JSON.stringify(eventPayload), prevHash, hash, now);

  broadcastDataChange('payment.received');
  res.json({ success: true, commitment_id: commitmentId, new_balance: newBal, advance_paid: newAdv, hash });
});

apiRouter.get('/commitments/:id/token', (req, res) => {
  const comm = db.prepare('SELECT id FROM commitments WHERE id = ?').get(req.params.id);
  if (!comm) return res.status(404).json({ error: 'Commitment not found' });
  const tokenInfo = getOrCreateTokenForCommitment(Number(req.params.id), req);
  res.json(tokenInfo);
});

apiRouter.post('/commitments/:id/token', (req, res) => {
  const comm = db.prepare('SELECT id FROM commitments WHERE id = ?').get(req.params.id);
  if (!comm) return res.status(404).json({ error: 'Commitment not found' });
  const tokenInfo = getOrCreateTokenForCommitment(Number(req.params.id), req);
  res.json(tokenInfo);
});

apiRouter.get('/commitments/:id/events', (req, res) => {
  const events = db.prepare(`
    SELECT e.*, r.sha256 as audio_sha256, r.transcript as audio_transcript
    FROM events e
    LEFT JOIN recordings r ON r.id = e.audio_id
    WHERE e.commitment_id = ?
    ORDER BY e.version ASC
  `).all(req.params.id);
  res.json(events);
});

apiRouter.get('/commitments/:id/verify', (req, res) => {
  const events = db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version ASC').all(req.params.id) as StoredEvent[];
  const recordings = db.prepare('SELECT id, actor, path, sha256 FROM recordings WHERE commitment_id = ?').all(req.params.id) as ClipRow[];
  const audioShaMap: Record<number, string> = {};
  for (const r of recordings) {
    audioShaMap[r.id] = r.sha256;
  }
  const result = verifyChain(events, audioShaMap);
  // and each voice clip file read again: it must still give the fingerprint above (a swapped file is caught here)
  const chainIds = new Set(events.map((e: any) => Number(e.audio_id)).filter((n) => n > 0));
  res.json({ ...result, ...checkClips(recordings, chainIds, audioDir) });
});

// Proposals
apiRouter.post('/proposals/:id/confirm', (req, res) => {
  const result = executeProposal(Number(req.params.id), Number(req.body.owner_id || 1));
  res.json({ success: true, result });
});

apiRouter.post('/proposals/:id/reject', (req, res) => {
  db.prepare("UPDATE proposals SET status = 'rejected', resolved_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    req.params.id
  );
  res.json({ success: true, message: 'Proposal cancelled' });
});

// A spoken correction to the PENDING write ("500 nahi 600", "advance 300"): parsed by code, the payload and read-back
// are updated, and nothing is saved until a new yes (same update as confirm.edit in /api/route).
apiRouter.post('/proposals/pending/amend', (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  const text = String(req.body?.text || '').slice(0, 200);
  const pending = getPendingProposal(ownerId);
  if (!pending) return res.status(409).json({ error: 'NO_PENDING', message: 'Nothing is waiting for a yes.', next_step: 'Give a command first.' });
  const c = parseProposalCorrection(text, pending.payload as Record<string, unknown>);
  if (!c) return res.status(422).json({ error: 'CORRECTION_NOT_UNDERSTOOD', message: 'The correction did not name a value I could change.', next_step: 'Say it like "500 nahi 600" or "advance 300".', proposal: pending });
  const payload = applyProposalCorrection(pending.payload as Record<string, unknown>, c);
  const readback = generateReadbackText(pending.kind, payload as any, req.body?.language);
  db.prepare("UPDATE proposals SET payload_json = ?, readback_text = ? WHERE id = ?").run(JSON.stringify(payload), readback, pending.id);
  res.json({ success: true, correction: c, proposal: { ...pending, payload, readback_text: readback } });
});

apiRouter.get('/pending-proposal', (req, res) => {
  const p = getPendingProposal(Number(req.query.owner_id || 1));
  res.json(p || null);
});

// Customers
apiRouter.get('/customers', (req, res) => {
  const rows = db.prepare('SELECT * FROM customers WHERE owner_id = ? ORDER BY name ASC').all(req.query.owner_id || 1);
  res.json(rows);
});

// Dependencies
apiRouter.get('/dependencies', (req, res) => {
  const rows = db.prepare('SELECT * FROM dependencies WHERE owner_id = ? ORDER BY id DESC').all(req.query.owner_id || 1) as any[];
  // Which orders each part affects (ChainMind <-> order)
  const linkStmt = db.prepare(`
    SELECT c.id, c.customer_name, c.delivery_date FROM dependency_links dl
    JOIN commitments c ON c.id = dl.commitment_id
    WHERE dl.dependency_id = ? ORDER BY c.id DESC
  `);
  res.json(rows.map((d) => ({ ...d, affected_orders: linkStmt.all(d.id) })));
});

apiRouter.post('/dependencies', (req, res) => {
  const { name, expected_date, supplier, owner_id = 1 } = req.body;
  const now = new Date().toISOString();
  const info = db.prepare('INSERT INTO dependencies (owner_id, name, kind, status, expected_date, supplier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    owner_id,
    name,
    'part',
    'needed',
    expected_date || null,
    supplier || 'Local',
    now
  );
  res.json({ id: info.lastInsertRowid, name, status: 'needed' });
});

apiRouter.post('/dependencies/:id/update', (req, res) => {
  const { status } = req.body;
  db.prepare('UPDATE dependencies SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ success: true });
});

// Disputes
apiRouter.get('/disputes', (req, res) => {
  const rows = db.prepare(`
    SELECT d.*, c.customer_name,
      (SELECT token FROM guest_tokens gt WHERE gt.scope_type = 'commitment' AND gt.scope_id = c.id ORDER BY gt.id DESC LIMIT 1) AS guest_token
    FROM disputes d
    JOIN commitments c ON d.commitment_id = c.id
    ORDER BY d.id DESC
  `).all();
  res.json(rows);
});

// GET /api/disputes/view — the Panch page: record, both versions, findings and suggestions (code only; nothing decided)
apiRouter.get('/disputes/view', (req, res) => {
  res.json({ items: disputeViews(Number(req.query.owner_id || 1)) });
});

// POST /api/disputes/:id/close-proposal — the tap on "Close the case" only PROPOSES (dispute.close); the yes closes it
apiRouter.post('/disputes/:id/close-proposal', (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  const d = db.prepare("SELECT d.id, d.commitment_id, c.customer_name FROM disputes d JOIN commitments c ON c.id = d.commitment_id WHERE d.id = ? AND c.owner_id = ? AND d.status = 'open'").get(Number(req.params.id), ownerId) as any;
  if (!d) return res.status(404).json({ error: 'DISPUTE_NOT_FOUND', message: 'That case is not open any more.', next_step: 'Open the Panch page again.' });
  const proposal = createProposal(ownerId, 'dispute.close', { customer_name: d.customer_name, dispute_id: d.id, commitment_id: d.commitment_id } as any, req.body?.language || null);
  res.json({ proposal });
});

apiRouter.post('/disputes/:id/close', (req, res) => {
  db.prepare("UPDATE disputes SET status = 'resolved', resolved_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    req.params.id
  );
  res.json({ success: true });
});

// Service DNA
apiRouter.get('/service-entries', (req, res) => {
  // LEFT JOIN: an entry whose asset has no customer is still listed (it was hidden before).
  // commitment_id: the customer's latest order, so ServiceDNA can open it.
  const rows = db.prepare(`
    SELECT se.*, a.label, COALESCE(c.name, a.label) as customer_name,
      (SELECT cm.id FROM commitments cm WHERE cm.customer_id = a.customer_id ORDER BY cm.id DESC LIMIT 1) AS commitment_id
    FROM service_entries se
    JOIN assets a ON se.asset_id = a.id
    LEFT JOIN customers c ON a.customer_id = c.id
    ORDER BY se.id DESC
  `).all();
  res.json(rows);
});

// Specs / VisualPromise
apiRouter.get('/specs', (req, res) => {
  // fields: the current revision's fields (VisualPromise renders s.fields; it was never returned)
  // commitment_id + customer_name: so VisualPromise can open the order the spec belongs to
  const rows = db.prepare(`
    SELECT s.*, sr.fields_json, c.customer_name
    FROM specs s
    LEFT JOIN spec_revisions sr ON sr.spec_id = s.id AND sr.revision = s.current_revision
    LEFT JOIN commitments c ON c.id = s.commitment_id
    WHERE s.owner_id = ? ORDER BY s.id DESC
  `).all(req.query.owner_id || 1) as any[];
  res.json(rows.map((s) => {
    let fields: Record<string, unknown> | null = null;
    try { fields = s.fields_json ? JSON.parse(s.fields_json) : null; } catch { fields = null; }
    return { ...s, fields };
  }));
});

// FutureSight Risk
apiRouter.get('/risk', (req, res) => {
  res.json(computeRisks(Number(req.query.owner_id || 1)));
});

// GET /api/whatsapp/:commitmentId — the code-made WhatsApp message for one order (opened by the owner's tap; never sent)
apiRouter.get('/whatsapp/:id', (req, res) => {
  const d = prepareWhatsApp(Number(req.query.owner_id || 1), Number(req.params.id));
  if (!d) return res.status(404).json({ code: 'ORDER_NOT_FOUND', message: 'That order was not found.', next_step: 'Open the order from the Promise Ledger and try again.' });
  res.setHeader('Cache-Control', 'no-store');
  res.json(d);
});
// GET /api/whatsapp/by-token/:token — the same code-made message for the order behind a customer link (the card after an
// order is saved): the customer's saved language, else the app language; amounts by code
apiRouter.get('/whatsapp/by-token/:token', (req, res) => {
  const row = db.prepare("SELECT scope_id FROM guest_tokens WHERE token = ? AND scope_type = 'commitment'").get(String(req.params.token)) as { scope_id: number } | undefined;
  const d = row ? prepareWhatsApp(Number(req.query.owner_id || 1), row.scope_id) : null;
  if (!d) return res.status(404).json({ code: 'ORDER_NOT_FOUND', message: 'That order was not found.', next_step: 'Open the order from the Promise Ledger and try again.' });
  res.setHeader('Cache-Control', 'no-store');
  res.json(d);
});

// GET /api/chain — ChainMind + FutureSight by code: open parts with the orders that need them, the orders that may be
// late (likely date, reason, suggested action) and late parts no order is linked to
apiRouter.get('/chain', (req, res) => {
  const owner = Number(req.query.owner_id || 1);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ parts: chainParts(owner), risks: riskDetails(owner), unlinked_late: unlinkedLateParts(owner) });
});

// Guest Token Access
apiRouter.get('/guest/:token', (req, res) => {
  const token = req.params.token;
  const tokenRow = db.prepare('SELECT * FROM guest_tokens WHERE token = ?').get(token) as {
    token: string;
    scope_type: string;
    scope_id: number;
    expires_at?: string;
  } | undefined;

  if (!tokenRow) {
    return res.status(404).json({
      code: 'TOKEN_NOT_FOUND',
      message: 'Link nahi mila. Malik se naya link maangiye.',
    });
  }

  if (tokenRow.expires_at && new Date(tokenRow.expires_at).getTime() < Date.now()) {
    return res.status(410).json({
      code: 'TOKEN_EXPIRED',
      message: 'Link purana ho gaya. Malik se naya link maangiye.',
    });
  }

  if (tokenRow.scope_type === 'commitment') {
    const comm = db.prepare('SELECT * FROM commitments WHERE id = ?').get(tokenRow.scope_id) as Record<string, unknown>;
    if (!comm) {
      return res.status(404).json({
        code: 'COMMITMENT_NOT_FOUND',
        message: 'Order record nahi mila.',
      });
    }
    const events = db.prepare('SELECT * FROM events WHERE commitment_id = ? ORDER BY version ASC').all(tokenRow.scope_id);
    const custLang = getCustomerPreferredLang((comm as any).customer_id);
    const linkLang = getTokenPreferredLang(token);
    return res.json({
      type: 'commitment',
      data: { ...comm, preferred_lang: linkLang || custLang || null },
      events,
    });
  }

  return res.status(400).json({ code: 'UNSUPPORTED_SCOPE', message: 'Unsupported scope' });
});

apiRouter.post(['/guest/:token/respond', '/guest/:token/decision'], handleAudioUpload, async (req, res) => {
  const requestId = 'req_' + crypto.randomBytes(6).toString('hex');
  const token = req.params.token;

  try {
    const tokenRow = db.prepare('SELECT * FROM guest_tokens WHERE token = ?').get(token) as {
      token: string;
      scope_type: string;
      scope_id: number;
      expires_at?: string;
    } | undefined;

    if (!tokenRow || tokenRow.scope_type !== 'commitment') {
      return res.status(404).json({
        code: 'TOKEN_NOT_FOUND',
        message: 'Link nahi mila. Malik se naya link maangiye.',
        requestId,
      });
    }

    if (tokenRow.expires_at && new Date(tokenRow.expires_at).getTime() < Date.now()) {
      return res.status(410).json({
        code: 'TOKEN_EXPIRED',
        message: 'Link purana ho gaya. Malik se naya link maangiye.',
        requestId,
      });
    }

    const commitmentId = tokenRow.scope_id;
    const comm = db.prepare('SELECT * FROM commitments WHERE id = ?').get(commitmentId) as any;
    if (!comm) {
      return res.status(404).json({
        code: 'COMMITMENT_NOT_FOUND',
        message: 'Order record nahi mila.',
        requestId,
      });
    }

    // Check oversized base64 audio (5 MB limit: string length or decoded byte size)
    if (req.body.audio_base64) {
      const cleanBase64 = String(req.body.audio_base64).replace(/^data:audio\/[^;]+;base64,/, '');
      if (cleanBase64.length > 5 * 1024 * 1024 || Buffer.byteLength(cleanBase64, 'base64') > 5 * 1024 * 1024) {
        return res.status(413).json({
          code: 'AUDIO_TOO_LARGE',
          message: 'Audio bahut lamba hai (5 MB se zyada)',
          requestId,
        });
      }
    }

    const rawDecision = String(req.body.decision || '').toLowerCase().trim();
    let isHaan = rawDecision.includes('haan') || rawDecision.includes('yes') || rawDecision.includes('sahi') || rawDecision.includes('theek');
    const note = req.body.note || (isHaan ? 'Haan' : 'Nahi');
    // Safety: a reply containing new numbers or names can never be an approval
    if (isHaan && (/\d/.test(note) || /[A-Z][a-z]+\s+[A-Z][a-z]+/.test(note))) {
      isHaan = false;
    }
    const newStatus = isHaan ? 'acknowledged' : 'disputed';

    const lastEvent = db.prepare('SELECT hash FROM events WHERE commitment_id = ? ORDER BY version DESC LIMIT 1').get(commitmentId) as { hash: string } | undefined;
    const prevHash = lastEvent ? lastEvent.hash : 'GENESIS';

    // Idempotency: same answer already recorded
    if (comm.status === newStatus) {
      return res.json({
        ok: true,
        status: newStatus,
        already_recorded: true,
        message: 'Aapka jawab pehle hi mil chuka hai.',
        hash: prevHash,
        audio_sha256: '',
        requestId,
      });
    }

    const now = new Date().toISOString();
    const newVer = (comm.current_version || 1) + 1;

    // Audio extraction: multipart (req.file) or base64 (req.body.audio_base64)
    let audioBuf: Buffer | null = null;
    let audioMime = 'audio/webm';

    if (req.file) {
      audioBuf = req.file.buffer;
      audioMime = req.file.mimetype || 'audio/webm';
    } else if (req.body.audio_base64) {
      try {
        const cleanBase64 = String(req.body.audio_base64).replace(/^data:audio\/[^;]+;base64,/, '');
        audioBuf = Buffer.from(cleanBase64, 'base64');
        audioMime = req.body.audio_mime || 'audio/webm';
      } catch (e) {
        console.warn(`[${requestId}] Audio base64 parse failed:`, e);
      }
    }

    let audioId: number | null = null;
    let finalAudioSha = '';

    if (audioBuf && audioBuf.length > 0) {
      if (audioBuf.length > 5 * 1024 * 1024) {
        return res.status(413).json({
          code: 'AUDIO_TOO_LARGE',
          message: 'Audio bahut lamba hai (5 MB se zyada)',
          requestId,
        });
      }

      try {
        finalAudioSha = crypto.createHash('sha256').update(audioBuf).digest('hex');
        const ext = audioMime.includes('wav') ? '.wav' : audioMime.includes('ogg') ? '.ogg' : '.webm';
        const targetPath = path.join(audioDir, `${finalAudioSha}${ext}`);
        fs.writeFileSync(targetPath, audioBuf);

        const recInsert = db.prepare(`
          INSERT INTO recordings (commitment_id, actor, path, mime, duration_ms, sha256, transcript, consent_text, created_at)
          VALUES (?, 'customer', ?, ?, ?, ?, ?, ?, ?)
        `).run(
          commitmentId,
          targetPath,
          audioMime,
          Number(req.body.duration_ms) || null,
          finalAudioSha,
          note,
          isHaan ? 'Grahak pushti clip' : 'Grahak apekshit vivaran',
          now
        );
        audioId = Number(recInsert.lastInsertRowid);
      } catch (err: any) {
        console.error(`[${requestId}] Audio save error, proceeding without clip:`, err);
        // Continue and record customer decision even if audio storage fails
      }
    }

    const eventAction = isHaan ? 'customer.acknowledged' : 'customer.disputed';
    const eventPayload = {
      action: eventAction,
      note,
      has_audio: Boolean(audioId),
    };

    db.prepare("UPDATE commitments SET status = ?, current_version = ?, updated_at = ? WHERE id = ?").run(
      newStatus,
      newVer,
      now,
      commitmentId
    );

    const hash = computeHash(prevHash, eventPayload, finalAudioSha, now);

    const guestEvInfo = db.prepare(`
      INSERT INTO events (commitment_id, version, type, actor, payload_json, audio_id, prev_hash, hash, created_at)
      VALUES (?, ?, ?, 'customer', ?, ?, ?, ?, ?)
    `).run(commitmentId, newVer, isHaan ? 'acknowledged' : 'disputed', JSON.stringify(eventPayload), audioId, prevHash, hash, now);

    const slipId = insertSlipMessage({
      ownerId: comm.owner_id,
      commitmentId,
      actor: 'customer',
      kind: isHaan ? 'reply' : 'dispute',
      originalText: note,
      originalLang: (req.body?.lang || req.body?.language || 'hi') as string,
      data: {
        customer_name: comm.customer_name,
        decision: isHaan ? 'haan' : 'nahi',
        note,
      },
      audioRecordingId: audioId,
      eventId: Number(guestEvInfo.lastInsertRowid),
      customerName: comm.customer_name,
      item: comm.item || '',
    });

    // Free-text customer notes: store original + other language (LLM or blank).
    // Digits/dates post-check inside translateNote discards bad translations.
    const DECLARED = String(req.body?.lang || req.body?.language || '').toLowerCase();
    const origLang: 'hi' | 'en' = DECLARED.startsWith('en') ? 'en' : DECLARED.startsWith('hi') ? 'hi' : /[\u0900-\u097F]/.test(note) ? 'hi' : 'en';
    const otherLang: 'hi' | 'en' = origLang === 'hi' ? 'en' : 'hi';
    const FREE_WORDS = /^(haan|yes|sahi|theek|nahi|no|galat|okay|ok|हाँ|हां|सही|ठीक|नहीं|गलत|’ent)?\s*$/i;
    const isFreeText = note.trim().length > 0 && !FREE_WORDS.test(note.trim());
    if (isFreeText) {
      const tr = await translateNote(note, origLang, otherLang);
      const ownCol = origLang === 'hi' ? 'text_hi' : 'text_en';
      const otherCol = origLang === 'hi' ? 'text_en' : 'text_hi';
      db.prepare(`UPDATE slip_messages SET ${ownCol} = ?, ${otherCol} = ?, translation_method = ?, original_lang = ? WHERE id = ?`)
        .run(note, tr ? tr.text : '', tr ? 'llm' : 'none', origLang, slipId);
      try {
        db.prepare(`UPDATE slip_fts SET original_text = ?, text_hi = ?, text_en = ? WHERE slip_message_id = ?`)
          .run(note, origLang === 'hi' ? note : (tr && otherLang === 'hi' ? tr.text : ''), origLang === 'en' ? note : (tr && otherLang === 'en' ? tr.text : ''), slipId);
      } catch { /* FTS optional */ }
    }

    // Sync disputes table for DisputeTwin
    if (!isHaan) {
      const ownerVersion = {
        item: comm.item,
        total_amount: comm.total_amount,
        advance_paid: comm.advance_paid,
        balance: comm.balance,
        delivery_date: comm.delivery_date,
      };
      const customerVersion = {
        dispute_note: note || 'Customer ne mana kiya / vivaran alag bataya',
        timestamp: now,
      };
      const existingDispute = db.prepare('SELECT id FROM disputes WHERE commitment_id = ?').get(commitmentId);
      if (!existingDispute) {
        db.prepare(`
          INSERT INTO disputes (commitment_id, status, owner_version_json, customer_version_json, created_at)
          VALUES (?, 'open', ?, ?, ?)
        `).run(commitmentId, JSON.stringify(ownerVersion), JSON.stringify(customerVersion), now);
      } else {
        db.prepare(`
          UPDATE disputes SET status = 'open', customer_version_json = ?, created_at = ? WHERE commitment_id = ?
        `).run(JSON.stringify(customerVersion), now, commitmentId);
      }
    } else {
      db.prepare("UPDATE disputes SET status = 'resolved', resolved_at = ? WHERE commitment_id = ?").run(now, commitmentId);
    }

    broadcastDataChange(eventAction);

    return res.json({
      ok: true,
      status: newStatus,
      hash,
      audio_sha256: finalAudioSha,
      has_audio: Boolean(audioId),
      message: isHaan
        ? 'Dhanyawaad! Aapki pushti record mein darj ho gayi hai.'
        : 'Dhanyawaad! Aapka apekshit vivaran note kar liya gaya hai.',
      requestId,
    });
  } catch (err: any) {
    console.error(`[${requestId}] Guest respond fatal error:`, err);
    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      message: 'Jawab save karne mein server par dikkat aayi. Kripya phir koshish karein.',
      requestId,
    });
  }
});

// ── Apni Bhasha: Baatcheet slips (owner-scoped) ──────────────────────────────

function ownerSlipLang(ownerId: number): 'hi' | 'en' {
  // the ONE app language (Settings / voice), else the owner's stored language; hi and en have slip text
  const app = getOwnerSetting('app_language', ownerId);
  const row = app ? null : db.prepare('SELECT language FROM owners WHERE id = ?').get(ownerId) as any;
  return String(app || row?.language || 'hi-IN').toLowerCase().startsWith('en') ? 'en' : 'hi';
}

// GET /api/slips?owner_id — one row per order with last message in owner's language
apiRouter.get('/slips', (req, res) => {
  const ownerId = Number(req.query.owner_id || req.body?.owner_id || 1);
  backfillSlips(ownerId); // idempotent: skips orders that already have slips
  res.json({ slips: listSlips(ownerId, ownerSlipLang(ownerId)) });
});

// GET /api/slips/search?q=&owner_id — search across hi/en/original + customer/item
apiRouter.get('/slips/search', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  const q = String(req.query.q || '');
  res.json({ query: q, hits: searchSlips(ownerId, q, ownerSlipLang(ownerId)) });
});

// GET /api/slips/:commitmentId?owner_id — full slip timeline + verify hash
apiRouter.get('/slips/:commitmentId', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  const commitmentId = Number(req.params.commitmentId);
  const comm = db.prepare('SELECT * FROM commitments WHERE id = ? AND owner_id = ?').get(commitmentId, ownerId) as any;
  if (!comm) {
    return res.status(404).json({ code: 'NOT_FOUND', message: 'Slip nahi mili.' });
  }
  const messages = getSlipMessages(commitmentId, ownerId);
  const lastEvent = db.prepare('SELECT hash, version FROM events WHERE commitment_id = ? ORDER BY version DESC LIMIT 1').get(commitmentId) as any;
  // owner and customer clips only (with duration and transcript for the player)
  const recordings = orderClips(ownerId, commitmentId).map((c) => ({ id: c.recording_id, sha256: c.sha256, actor: c.actor, created_at: c.created_at, transcript: c.transcript, duration_ms: c.duration_ms }));
  res.json({
    commitment: comm,
    messages,
    verify: {
      line: 'timestamped record that supports a claim',
      last_hash: lastEvent?.hash || null,
      last_version: lastEvent?.version || 0,
    },
    recordings,
  });
});

// POST /api/orders/:id/owner-clip — the owner's own statement of a SAVED order (16 kHz WAV, kept in memory until the
// yes saved the order). Linked to the order's summary slip; the hash chain is not touched. One per order.
apiRouter.post('/orders/:id/owner-clip', (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  try {
    const buf = Buffer.from(String(req.body?.audio_base64 || ''), 'base64');
    const r = saveOwnerClip(ownerId, Number(req.params.id), buf, audioDir, { transcript: req.body?.transcript, duration_ms: req.body?.duration_ms });
    broadcastDataChange('slip.clip');
    res.json({ ok: true, ...r, audio_url: `/api/audio/${r.sha256}` });
  } catch (e: any) {
    if (e instanceof ClipError) return res.status(e.status).json({ error: e.code, message: e.message, next_step: e.next_step });
    res.status(500).json({ error: 'CLIP_SAVE_FAILED', message: 'The recording could not be saved.', next_step: 'The order is saved; try again later.' });
  }
});

// POST /api/slips/backfill?owner_id — explicit backfill for existing orders
apiRouter.post('/slips/backfill', (req, res) => {
  const ownerId = Number(req.body?.owner_id || req.query.owner_id || 1);
  const created = backfillSlips(ownerId);
  res.json({ created, owner_id: ownerId });
});

// GET /api/guest/:token/summary?lang=hi|en — order summary in one language (DB values only)
apiRouter.get('/guest/:token/summary', (req, res) => {
  const tokenRow = db.prepare('SELECT * FROM guest_tokens WHERE token = ?').get(req.params.token) as any;
  if (!tokenRow || tokenRow.scope_type !== 'commitment') {
    return res.status(404).json({ code: 'TOKEN_NOT_FOUND', message: 'Link nahi mila.' });
  }
  const comm = db.prepare('SELECT * FROM commitments WHERE id = ?').get(tokenRow.scope_id) as any;
  if (!comm) return res.status(404).json({ code: 'COMMITMENT_NOT_FOUND', message: 'Order record nahi mila.' });
  const qLang = String(req.query.lang || '').toLowerCase();
  const lang: 'hi' | 'en' = qLang.startsWith('en') ? 'en' : 'hi';
  res.json({
    lang,
    text_hi: buildGuestSummary(comm, 'hi'),
    text_en: buildGuestSummary(comm, 'en'),
    text: buildGuestSummary(comm, lang),
  });
});

// POST /api/guest/:token/lang — store the customer's language choice (link + customer)
apiRouter.post('/guest/:token/lang', (req, res) => {
  const tokenRow = db.prepare('SELECT * FROM guest_tokens WHERE token = ?').get(req.params.token) as any;
  if (!tokenRow || tokenRow.scope_type !== 'commitment') {
    return res.status(404).json({ code: 'TOKEN_NOT_FOUND', message: 'Link nahi mila.' });
  }
  const lang = String(req.body?.lang || req.body?.language || '').toLowerCase();
  const normalized = lang.startsWith('en') ? 'en' : lang.startsWith('hi') ? 'hi' : null;
  if (!normalized) return res.status(400).json({ code: 'BAD_LANG', message: 'Language hi or en' });
  setTokenPreferredLang(req.params.token, normalized);
  const comm = db.prepare('SELECT customer_id FROM commitments WHERE id = ?').get(tokenRow.scope_id) as any;
  setCustomerPreferredLang(comm?.customer_id, normalized);
  res.json({ ok: true, lang: normalized });
});

// POST /api/guest/:token/classify — classify a free-text customer reply.
// Local word lists first; LLM only for unclear, and never approves replies
// that contain new numbers or names.
apiRouter.post('/guest/:token/classify', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return res.json({ decision: 'unclear', source: 'empty' });
  const lower = text.toLowerCase();
  const hasDevanagari = /[\u0900-\u097F]/.test(text);

  const YES = ['haan', 'han', 'yes', 'sahi', 'theek', 'ok', 'okay', 'correct', 'हाँ', 'हां', 'सही', 'ठीक', 'बिल्कुल'];
  const NO = ['nahi', 'nahin', 'no', 'galat', 'wrong', 'नहीं', 'गलत', 'ग़लत'];
  const hasNum = /\d/.test(text);
  const hasName = /[A-Z][a-z]+\s+[A-Z][a-z]+/.test(text) || /\b\d{3,}\b/.test(text);

  const yesHit = YES.some((w) => lower.includes(w) || text.includes(w));
  const noHit = NO.some((w) => lower.includes(w) || text.includes(w));
  // Guard first: replies containing new numbers or names can never approve
  if (yesHit && (hasNum || hasName)) {
    return res.json({ decision: 'other', source: 'guard', reason: 'contains_numbers_or_names' });
  }
  if (yesHit && !noHit) return res.json({ decision: 'yes', source: 'local' });
  if (noHit && !yesHit) return res.json({ decision: 'no', source: 'local' });

  // Unclear: LLM allowed only to return yes/no/edit/other — never approve
  // replies containing new numbers or names.
  if (hasNum || hasName) {
    return res.json({ decision: 'other', source: 'guard', reason: 'contains_numbers_or_names' });
  }
  const key = process.env.GROQ_API_KEY || process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '';
  if (!key) return res.json({ decision: 'other', source: 'no_key' });
  try {
    const provider = (process.env.LLM_PROVIDER || '').toLowerCase();
    const baseUrl = provider === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1';
    const model = process.env.LLM_MODEL || (provider === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 20,
        messages: [
          { role: 'system', content: 'Classify the customer reply about an order. Reply with exactly one word: yes, no, edit, or other.' },
          { role: 'user', content: text },
        ],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return res.json({ decision: 'other', source: 'llm_error' });
    const json = (await resp.json()) as any;
    const out = String(json.choices?.[0]?.message?.content || '').toLowerCase().trim();
    const decision = ['yes', 'no', 'edit', 'other'].find((d) => out.startsWith(d)) || 'other';
    // Final guard: AI cannot turn a numeric/name-laden reply into an approval
    if ((decision === 'yes' || decision === 'no') && (hasNum || hasName)) {
      return res.json({ decision: 'other', source: 'guard' });
    }
    return res.json({ decision, source: 'llm' });
  } catch {
    return res.json({ decision: 'other', source: 'llm_error' });
  }
});

// POST /api/tts — server TTS fallback. Sarvam bulbul when SARVAM_API_KEY is set,
// otherwise 404 so the client shows large on-screen text instead of wrong-language voice.
// Ask your shop: read-only answers computed by code. Body: { text } or { tool, name?, range? }.
apiRouter.post('/ask', (req, res) => {
  const { text, tool, name, range, language } = req.body || {};
  const ownerId = Number(req.body?.owner_id || 1);
  const q = tool ? { tool, name, range } : detectShopQuestion(String(text || ''));
  if (!q) return res.status(400).json({ error: 'ASK_NOT_A_QUESTION', message: 'That is not a shop question I can answer.', next_step: 'Try: "Sharma ji ka kitna baaki hai" or "aaj kitna kamaya".' });
  res.json(answerShopQuestion(ownerId, q as any, String(language || 'hi')));
});

// The shop's common answers (due this week, today's hisaab, risk list): the SAME code-made, cached numbers the voice
// tools speak, for the screens' metric strips. Read only.
apiRouter.get('/summary', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  const lang = String(req.query.lang || 'en');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ due: dueThisWeek(ownerId, lang), hisaab: dailyHisaab(ownerId, lang), risk: riskList(ownerId, lang), cache: summaryStats });
});

// Money collected in an IST range — the same function "aaj kitna kamaya" uses.
apiRouter.get('/hisaab', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  const ranges = ['today', 'this_week', 'this_month', 'all'] as const;
  res.json(Object.fromEntries(ranges.map((r) => [r, collectedInRange(ownerId, r)])));
});

// Today's money entries (new orders with their advance, payments): the rows behind "collected today". Read only.
apiRouter.get('/hisaab/entries', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries: entriesInRange(ownerId, 'today') });
});

// ── Saakh: the shop's record for a loan conversation. Read-only report; share links hold aggregates only. ──
apiRouter.get('/saakh', (req, res) => {
  const ownerId = Number(req.query.owner_id || 1);
  res.setHeader('Cache-Control', 'no-store');
  res.json(computeSaakh(db, ownerId, req.query.months, new Date(), isDemoDb));
});

function publicLinkWarning(base: string): 'local' | 'tunnel' | null {
  if (!process.env.PUBLIC_BASE_URL || /localhost|127\.0\.0\.1/.test(base)) return 'local';
  if (/trycloudflare\.com/.test(base)) return 'tunnel';
  return null;
}

// Called by the client only after the owner said "haan" to the share question.
apiRouter.post('/saakh/share', (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  const months = clampMonths(req.body?.months);
  const snap = shareSnapshot(computeSaakh(db, ownerId, months, new Date(), isDemoDb));
  const token = crypto.randomBytes(16).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SAAKH_SHARE_DAYS * 86400000);
  db.prepare('INSERT INTO saakh_shares (token, owner_id, months, snapshot_json, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(token, ownerId, months, JSON.stringify(snap), now.toISOString(), expires.toISOString());
  const base = (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  res.json({ token, url: `${base}/saakh/${token}`, expires_at: expires.toISOString(), warning: publicLinkWarning(base) });
});

// "link band karo": close every open Saakh link of this owner.
apiRouter.post('/saakh/revoke', (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  const r = db.prepare('UPDATE saakh_shares SET revoked_at = ? WHERE owner_id = ? AND revoked_at IS NULL AND expires_at > ?')
    .run(new Date().toISOString(), ownerId, new Date().toISOString());
  res.json({ revoked: r.changes });
});

apiRouter.get('/saakh/public/:token', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const row = db.prepare('SELECT snapshot_json, expires_at, revoked_at FROM saakh_shares WHERE token = ?').get(String(req.params.token)) as
    { snapshot_json: string; expires_at: string; revoked_at: string | null } | undefined;
  if (!row) return res.status(404).json({ error: 'SAAKH_NOT_FOUND', message: 'This link was not found.', next_step: 'Ask the shop owner for a new link.' });
  if (row.revoked_at || row.expires_at <= new Date().toISOString()) {
    return res.status(410).json({ error: 'SAAKH_EXPIRED', message: 'This link has expired or was closed.', next_step: 'Ask the shop owner for a new link.' });
  }
  res.json({ report: JSON.parse(row.snapshot_json), expires_at: row.expires_at });
});

// Anuvaad (live translator): one utterance in, one translation out. Nothing is stored.
apiRouter.post('/anuvaad', async (req, res) => {
  const { text, from, to } = req.body || {};
  if (!text || typeof text !== 'string' || !isAnuvaadLang(from) || !isAnuvaadLang(to) || from === to) {
    return res.status(400).json({ error: 'ANUVAAD_BAD_REQUEST', message: 'Need text and two different languages (hi, en, kn, mr).', next_step: 'Pick both languages and speak again.' });
  }
  const r = await geminiTranslate(text, from, to);
  if (!r.ok) {
    const e = ANUVAAD_ERRORS[r.code];
    return res.status(r.code === 'ANUVAAD_OFFLINE' ? 503 : 502).json({ error: r.code, ...e });
  }
  res.json({ translation: r.translation, from, to, check: r.check, model: r.model });
});

apiRouter.post('/tts', async (req, res) => {
  const { text, lang, provider } = req.body || {};
  if (!text || typeof text !== 'string') return res.status(400).json({ error: 'tts_no_text', message: 'No text to speak.', next_step: 'Send { text }.' });
  // Gemini voice (Leda) when the owner picked it in Settings. Failure -> the browser voice speaks.
  if (provider === 'gemini') {
    const r = await geminiSpeak(text);
    if (r.ok) {
      res.set('Content-Type', 'audio/wav');
      res.set('X-Zubaan-Voice', `gemini:${GEMINI_TTS_VOICE}`);
      return res.send(r.wav);
    }
    return res.status(r.code === 'TTS_NO_KEY' ? 404 : 502).json({ error: r.code, message: 'Gemini voice is not available right now.', next_step: 'The browser voice is used instead.' });
  }
  const key = process.env.SARVAM_API_KEY || '';
  if (!key) {
    return res.status(404).json({ error: 'tts_unavailable' });
  }
  try {
    // Speak in the asked language; never send Kannada or Marathi text as Hindi.
    const l = String(lang || '').toLowerCase();
    const target = l.startsWith('en') ? 'en-IN' : l.startsWith('kn') ? 'kn-IN' : l.startsWith('mr') ? 'mr-IN' : 'hi-IN';
    const r = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: text.slice(0, 1000),
        target_language_code: target,
        speaker: 'anushka',
        model: 'bulbul:v2',
      }),
    });
    if (!r.ok) return res.status(502).json({ error: 'tts_upstream' });
    const j = (await r.json()) as any;
    const b64 = j.audios?.[0];
    if (!b64) return res.status(502).json({ error: 'tts_empty' });
    res.set('Content-Type', 'audio/wav');
    res.send(Buffer.from(b64, 'base64'));
  } catch {
    res.status(502).json({ error: 'tts_failed' });
  }
});

// Audio streaming endpoint
apiRouter.get('/audio/:hash', (req, res) => {
  const hash = req.params.hash;
  const recording = db.prepare('SELECT * FROM recordings WHERE sha256 = ?').get(hash) as any;
  let filePath = recording?.path;
  let mime = recording?.mime || 'audio/webm';

  if (!filePath || !fs.existsSync(filePath)) {
    const candidates = [
      path.join(audioDir, `${hash}.webm`),
      path.join(audioDir, `${hash}.wav`),
      path.join(audioDir, `${hash}.ogg`),
    ];
    const hit = candidates.find((p) => fs.existsSync(p));
    if (hit) {
      filePath = hit;
      mime = hit.endsWith('.wav') ? 'audio/wav' : 'audio/webm';
    } else {
      return res.status(404).json({ error: 'Audio file not found' });
    }
  }

  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const partialStart = parts[0];
    const partialEnd = parts[1];
    const start = parseInt(partialStart, 10);
    const end = partialEnd ? parseInt(partialEnd, 10) : total - 1;
    const chunksize = end - start + 1;
    const stream = fs.createReadStream(filePath, { start, end });
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': mime,
    });
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': total,
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

// Generic audio upload endpoint
apiRouter.post('/audio/upload', (req, res) => {
  const { audio_base64, mime = 'audio/webm', actor = 'owner', commitment_id, transcript, duration_ms } = req.body;
  if (!audio_base64) {
    return res.status(400).json({ error: 'Missing audio_base64' });
  }

  try {
    const buf = Buffer.from(audio_base64, 'base64');
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const ext = mime.includes('wav') ? '.wav' : '.webm';
    const filePath = path.join(audioDir, `${sha256}${ext}`);
    fs.writeFileSync(filePath, buf);

    const now = new Date().toISOString();
    const info = db.prepare(`
      INSERT INTO recordings (commitment_id, actor, path, mime, duration_ms, sha256, transcript, consent_text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      commitment_id || null,
      actor,
      filePath,
      mime,
      duration_ms || Math.round(buf.length / 16),
      sha256,
      transcript || null,
      actor === 'customer' ? 'Voice consent recorded' : null,
      now
    );

    res.json({
      success: true,
      id: info.lastInsertRowid,
      sha256,
      audio_url: `/api/audio/${sha256}`,
      bytes: buf.length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/link-status/:token — owner side: has the customer answered this link yet? (read-only; not reachable through the share tunnel)
apiRouter.get('/link-status/:token', (req, res) => {
  const row = db.prepare(`SELECT c.id, c.customer_name, c.status FROM guest_tokens g JOIN commitments c ON c.id = g.scope_id
    WHERE g.scope_type = 'commitment' AND g.token = ? AND c.owner_id = ?`).get(String(req.params.token), Number(req.query.owner_id || 1)) as { id: number; customer_name: string; status: string } | undefined;
  if (!row) return res.status(404).json({ error: 'LINK_NOT_FOUND', message: 'No order has this link.', next_step: 'Make the customer link again.' });
  res.json({ commitment_id: row.id, customer_name: row.customer_name, status: row.status, confirmed: row.status === 'acknowledged', disputed: row.status === 'disputed' });
});

// GET /api/updates — the same briefing for the Updates panel (read-only)
apiRouter.get('/updates', (req, res) => {
  try { res.json(getUpdates(Number(req.query.owner_id || 1), updatesLang('', String(req.query.lang || 'hi')))); }
  catch { res.status(500).json({ error: 'UPDATES_INTERNAL', message: 'Updates could not be read.', next_step: 'Try again.' }); }
});

// POST /api/brain/plan — LLM Controller endpoint
apiRouter.post('/brain/plan', async (req, res) => {
  const { text, context, mode: requestedMode } = req.body;
  const ownerId = Number(req.body.owner_id || req.query.owner_id || 1);
  const sessionId = req.headers['x-session-id']?.toString() || `owner-${ownerId}`;

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid text parameter' });
  }

  // 1. Local Control Fast Path check
  const pending = getPendingProposal(ownerId);
  const fast = checkFastPath(text, !!pending);
  if (fast.handled) {
    return res.json({
      mode: 'fast_path',
      fast_path: fast,
      plan: {
        language: 'hi',
        steps: [],
        needs_clarification: null,
        reply_hint: fast.actionId?.includes('confirm') ? 'Pushti ho gayi' : 'Radd kar diya',
      },
      telemetry: {
        provider: 'fast_path',
        model: 'local-rule',
        latency_ms: 1,
        fallback: false,
      },
    });
  }

  // 1b. "What are the updates?" in hi/en/kn/ta: answered by code at once (no model, no network), in every brain mode.
  if (isShowQrCommand(text)) {
    const plan = { language: String(context?.language || getOwnerSetting('app_language') || 'en-IN').toLowerCase().startsWith('en') ? 'en' : 'hi', steps: [{ tool: 'show_qr', args: {} }], needs_clarification: null, reply_hint: '' } as any;
    const execution = executePlan(plan, text, ownerId, { language: plan.language, selectedCommitmentId: context?.selected_commitment_id ?? null });
    return res.json({ mode: 'ai', plan, execution, telemetry: { provider: 'fast_path', model: 'local-rule', latency_ms: 1, fallback: false } });
  }
  // 1c. The new screens and access modes, by name: the same tools Gemini calls, answered by code in every brain mode.
  {
    const acc = parseAccessCommand(text);
    const cmd = acc ? null : newFeatureCommand(text);
    if (acc || cmd) {
      // ONE app language: her reply follows the app language (from the page, else the saved setting), not the words' look
      const en = String(context?.language || getOwnerSetting('app_language') || 'en-IN').toLowerCase().startsWith('en');
      const step = acc ? { tool: 'access_mode', args: { mode: acc.mode, on: acc.on } }
        : cmd === 'access_open' ? { tool: 'access_mode', args: { mode: 'menu' } }
        : cmd === 'design_lock' ? { tool: 'design_lock', args: { design: text, customer: designSendParts(text).customer ?? undefined } }
        : { tool: cmd as string, args: {} };
      // "…, Sunita ke liye, bhej do": draw, then PROPOSE the send (the owner's yes in the existing gate saves it)
      const steps: any[] = [step];
      if (cmd === 'design_lock' && designSendParts(text).send) steps.push({ tool: 'design_lock_send', args: { customer: designSendParts(text).customer ?? undefined } });
      const plan = { language: en ? 'en' : 'hi', steps, needs_clarification: null, reply_hint: '' } as any;
      const execution = executePlan(plan, text, ownerId, { language: plan.language, selectedCommitmentId: context?.selected_commitment_id ?? null });
      return res.json({ mode: 'ai', plan, execution, telemetry: { provider: 'fast_path', model: 'local-rule', latency_ms: 1, fallback: false } });
    }
  }
  if (isUpdatesQuestion(text)) {
    const plan = { language: updatesLang(text, context?.language), steps: [{ tool: 'get_updates', args: {} }], needs_clarification: null, reply_hint: '' } as any;
    const execution = executePlan(plan, text, ownerId, { language: plan.language === 'en' ? 'en' : 'hi', selectedCommitmentId: context?.selected_commitment_id ?? null });
    return res.json({ mode: 'ai', plan, execution, telemetry: { provider: 'fast_path', model: 'local-rule', latency_ms: 1, fallback: false } });
  }

  // 2. Check brain mode: classic | gemini | auto | ai (legacy: any configured provider)
  const effectiveMode = String(requestedMode || getEffectiveBrainMode());
  if (effectiveMode === 'classic') {
    return res.json({
      mode: 'classic',
      fallback: true,
      reason: 'Brain mode is classic',
    });
  }
  const wantsGemini = effectiveMode === 'gemini' || (effectiveMode === 'auto' && Boolean(process.env.GEMINI_API_KEY));
  if (effectiveMode === 'gemini' && !process.env.GEMINI_API_KEY) {
    const e = new GeminiError('GEMINI_NO_KEY', 'Gemini mode is selected but GEMINI_API_KEY is not set on the server');
    return res.json(brainFallback(e, 'gemini', GEMINI_DEFAULT_MODEL, 0));
  }
  if (effectiveMode === 'auto' && !hasLlmKey()) {
    return res.json({ mode: 'classic', fallback: true, reason: 'Auto mode: no AI key, using Classic' });
  }

  // 3. Check rate limits
  const rateCheck = checkRateLimits(sessionId);
  if (!rateCheck.ok) {
    return res.json({
      mode: 'classic',
      fallback: true,
      reason: rateCheck.reason,
      daily_cap_reached: rateCheck.dailyCapReached,
    });
  }

  // 4. Construct context pack
  const contextPack = buildContextPack({
    text,
    ownerId,
    currentScreen: context?.current_screen,
    language: context?.language,
    history: context?.history,
  });

  // 5. Check LRU cache
  const cached = getCachedPlan(contextPack);
  if (cached) {
    const execution = executePlan(cached.plan, text, ownerId, {
      language: context?.language,
      selectedCommitmentId: context?.selected_commitment_id ?? null,
    });
    return res.json({
      mode: 'ai',
      plan: cached.plan,
      execution,
      telemetry: cached.telemetry,
      cached: true,
    });
  }

  // 6. Call LLM adapter
  const adapter = wantsGemini ? getLlmAdapter('gemini') : getLlmAdapter();
  const isGemini = adapter.name === 'gemini';
  const started = Date.now();
  // AI mode with no real provider: the built-in fake adapter is for tests only (LLM_PROVIDER=fake). Without it,
  // Classic handles the command, so the owner's real words (and the real customer name) are used, never a guess.
  if (adapter.name === 'fake' && String(process.env.LLM_PROVIDER || '').toLowerCase() !== 'fake') {
    return res.json({
      mode: 'classic',
      fallback: true,
      reason: 'LLM_NO_KEY: AI mode is on but no AI key is set',
      error: { code: 'LLM_NO_KEY', message: 'AI mode is on, but no AI key is set on the server.', next_step: 'Classic mode handled this command. Add a key in server/.env to use AI mode.' },
      telemetry: { provider: 'none', model: 'none', latency_ms: 0, fallback: true, fallback_reason: 'LLM_NO_KEY' },
    });
  }
  // Circuit breaker: Gemini paused (quota or repeated failures) -> Classic at once, no timeout wait
  if (isGemini && !breakerAllows()) {
    const st = breakerState();
    return res.json({
      mode: 'classic',
      fallback: true,
      paused: { until: st.until, reason: st.reason },
      reason: `GEMINI_PAUSED: ${st.reason}`,
      error: { code: 'GEMINI_PAUSED', message: 'Gemini is paused for a few minutes.', next_step: 'Classic mode handles commands; Gemini is tried again after the pause.' },
      telemetry: { provider: adapter.name, model: adapter.model, latency_ms: 0, fallback: true, fallback_reason: 'GEMINI_PAUSED' },
    });
  }
  try {
    incrementRateCounters(sessionId);
    const result = await adapter.plan(contextPack);
    if (isGemini) breakerSuccess();

    // 7. Validate plan (Gemini: strict args — required + enum)
    const validation = validatePlan(result.plan, undefined, { strictArgs: isGemini });
    if (isGemini && (!validation.valid || validation.plan!.steps.length === 0)) {
      // Unknown/invalid tool or no tool at all: say so, never guess and never crash
      const lang = context?.language;
      return res.json({
        mode: 'not_understood',
        reply: voiceAck(lang, 'notUnderstood'),
        hint: voiceAck(lang, 'notUnderstoodHint'),
        reason: validation.valid ? 'Gemini picked no tool' : validation.error,
        raw_plan: result.plan,
        telemetry: result.telemetry,
      });
    }
    if (!validation.valid) {
      return res.json({
        mode: 'classic',
        fallback: true,
        reason: `LLM emitted invalid plan: ${validation.error}`,
        raw_plan: result.plan,
        telemetry: {
          ...result.telemetry,
          fallback: true,
          fallback_reason: validation.error,
        },
      });
    }

    // 8. Execute validated plan with grounding & safety
    const execution = executePlan(validation.plan!, text, ownerId, {
      language: context?.language,
      selectedCommitmentId: context?.selected_commitment_id ?? null,
    });

    // Cache valid plan
    setCachedPlan(contextPack, result);

    return res.json({
      mode: 'ai',
      plan: validation.plan!,
      execution,
      telemetry: result.telemetry,
      cached: false,
    });
  } catch (err: any) {
    if (err instanceof GeminiError) {
      const opened = breakerFailure(err.code);
      console.warn(`[brain] Gemini fallback ${err.code}${err.status ? ` (${err.status})` : ''}: ${err.message}${opened ? ' — Gemini paused for 5 min' : ''}`);
      const body: any = brainFallback(err, adapter.name, adapter.model, Date.now() - started);
      if (opened) { const st = breakerState(); body.paused = { until: st.until, reason: st.reason }; }
      return res.json(body);
    }
    return res.json({
      mode: 'classic',
      fallback: true,
      reason: `LLM error: ${err.message}`,
      error: { code: 'LLM_ERROR', message: String(err.message || 'AI provider failed'), next_step: 'Classic mode handled this command.' },
      telemetry: {
        provider: adapter.name,
        model: adapter.model,
        latency_ms: Date.now() - started,
        fallback: true,
        fallback_reason: err.message,
      },
    });
  }
});

function brainFallback(err: GeminiError, provider: string, model: string, latencyMs: number) {
  return {
    mode: 'classic',
    fallback: true,
    reason: `${err.code}: ${err.message}`,
    error: { code: err.code, message: err.message, next_step: err.nextStep },
    telemetry: { provider, model, latency_ms: latencyMs, fallback: true, fallback_reason: err.code },
  };
}

// POST /api/eval/golden — Export trace as golden case into eval/golden.json
apiRouter.post('/eval/golden', (req: Request, res: Response) => {
  try {
    const { utterance, language, category, expected_steps, needs_clarification, notes } = req.body;
    if (!utterance || typeof utterance !== 'string') {
      return res.status(400).json({ error: 'utterance is required' });
    }

    const goldenPath = path.resolve(__dirname, '../../eval/golden.json');
    let cases: any[] = [];
    if (fs.existsSync(goldenPath)) {
      cases = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));
    }

    const newCase = {
      id: `trace-${Date.now()}`,
      utterance: utterance.trim(),
      language: language || 'hi',
      category: category || 'write',
      expected_steps: Array.isArray(expected_steps) && expected_steps.length > 0 ? expected_steps : [{ tool: 'nav_screen', args: { screen: 'promises' } }],
      needs_clarification: Boolean(needs_clarification),
      notes: notes || `Exported from Voice Trace on ${new Date().toISOString()}`,
    };

    cases.push(newCase);
    fs.writeFileSync(goldenPath, JSON.stringify(cases, null, 2), 'utf8');

    return res.json({
      ok: true,
      case: newCase,
      totalCases: cases.length,
    });
  } catch (err: any) {
    return res.status(500).json({ error: `Failed to export golden case: ${err.message}` });
  }
});

