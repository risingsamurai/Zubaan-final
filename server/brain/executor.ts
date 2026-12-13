// server/brain/executor.ts — Execution engine for LLM plans with grounding, number cross-checks & safety

import { db } from '../db.js';
import { dueThisWeek, dailyHisaab, riskList } from '../summaries.js';
import { parseNumbers, parseDates, voiceAck, extractCustomerName, isInterpLang, type Plan, type PlanStep } from '@zubaan/shared';
import { createProposal, generateReadbackText, normalizeReadbackLang } from '../assistant.js';
import { executeSlipTool, SLIP_TOOLS } from './slipTools.js';
import { disputeViews, disputeLine } from '../disputeView.js';
import { answerShopQuestion } from '../shopQueries.js';
import { buildVisual } from './visual.js';
import { rememberPayload, findMemory, memoryVisual, suggestionsFor } from '../memory.js';
import { basicSearch, resolveReferenceSync } from '../search/meaning.js';
import { searchStepResult, resolveStepResult, STEP_RESULTS } from '../search/present.js';
import { prepareWhatsApp, phoneFromWords, publicBaseUrl, phoneBaseUrl } from '../whatsapp.js';
import { QR_TEXT } from '@zubaan/shared';
import { VoiceNoteError, answerVoiceNote, proposeVoiceNote, pickNote } from '../voiceNotes.js';
import { BillError, latestCheck, proposeBillSave, proposeBillRisk, billSupplierMessage } from '../bills.js';
import { recordsSummary } from '../records.js';
import { recordsAnswer } from '@zubaan/shared';
import { getUpdates } from '../updates.js';
import { DesignError, drawDesign, proposeDesignSend } from '../designLocks.js';
import { pictureBillFor } from '../pictureBill.js';
import { smartCutPlan, smartCutLine, parseCutWords, changeFor, changeLine, parseChangeWords, accessSaid, billLang, type CutGarment } from '@zubaan/shared';
import { updatesLang } from '@zubaan/shared';
import { WorkerError, owedLine, workerLink, proposeWorkerAdd, proposeRate, proposeWork, proposeAdvance, proposeSettle, proposeCorrect } from '../workers.js';
import { affectedByDelay, findOpenPart, riskDetails, dayLabel } from '../chain.js';

const SHOP_TOOLS = new Set(['customer_balance', 'order_status', 'orders_due', 'earnings', 'at_risk_orders', 'open_disputes']);

export interface PlanExecContext {
  language?: string | null;
  selectedCommitmentId?: number | null;
}

export interface ExecutionResult {
  step: PlanStep;
  success: boolean;
  action_type: 'read' | 'write' | 'nav' | 'ui';
  executed_immediately: boolean;
  result_data?: any;
  spoken_reply?: string;
  proposal?: any;
  memory_hints?: string[];
  number_mismatch?: {
    code_numbers: number[];
    model_number: number;
    notice: string;
  };
  error?: string;
  /** True when the step was not run because an earlier step is a write waiting for "haan". */
  skipped?: boolean;
}

export interface PlanExecutionReport {
  results: ExecutionResult[];
  overall_reply: string;
  proposals_created: number;
  has_clarification: boolean;
  clarification?: { question: string; options: string[] } | null;
}

export function executePlan(
  plan: Plan,
  rawUtterance: string,
  ownerId: number = 1,
  execCtx?: PlanExecContext
): PlanExecutionReport {
  const report: PlanExecutionReport = {
    results: [],
    overall_reply: plan.reply_hint || 'Aadesh poora kiya',
    proposals_created: 0,
    has_clarification: !!plan.needs_clarification,
    clarification: plan.needs_clarification,
  };

  // If clarification requested by LLM, return immediately without executing actions
  if (plan.needs_clarification) {
    report.overall_reply = plan.needs_clarification.question;
    return report;
  }

  // Grounding Step 1: Deterministic number extraction from raw speech
  const parsedCodeNumbers = parseNumbers(rawUtterance);
  const codeNumbers = parsedCodeNumbers.map((n) => n.value);

  // Grounding Step 2: Deterministic date parsing from raw speech
  const parsedDates = parseDates(rawUtterance);

  const planLang = normalizeReadbackLang(execCtx?.language || plan.language);
  const ownerLang: 'hi' | 'en' = planLang === 'en' ? 'en' : 'hi';
  const slipSpoken: string[] = [];

  for (const step of plan.steps) {
    const tool = step.tool.toLowerCase().trim();
    const args = (step.args || {}) as Record<string, any>;

    // ── Multi-step safety: stop at the first write. Anything after it waits for "haan". ──
    if (report.proposals_created > 0) {
      report.results.push({
        step,
        success: false,
        action_type: 'ui',
        executed_immediately: false,
        skipped: true,
        error: 'Skipped: an earlier step is waiting for the owner\'s "haan"',
      });
      continue;
    }

    // ── Do Zubaan, Ek Sauda: open the counter interpreter. It speaks for itself (consent line) and Live is paused
    //    while it is on, so nothing is said here. The language is taken only when it is one of INTERP_LANGS. ──
    if (tool === 'interpreter_start') {
      const want = String(args.customer_language || '').toLowerCase().trim();
      report.results.push({ step, success: true, action_type: 'nav', executed_immediately: true, result_data: { client_action: 'interpreter_open', customer_language: isInterpLang(want) ? want : null }, spoken_reply: '' });
      continue;
    }

    // ── QR: the scan-to-confirm code of the latest customer link (or the selected order's); read-only, never makes a token ──
    if (tool === 'show_qr') {
      const T = QR_TEXT[ownerLang];
      const sel = execCtx?.selectedCommitmentId ?? null;
      const row = db.prepare(`SELECT g.token, c.id, c.customer_name, c.status FROM guest_tokens g JOIN commitments c ON c.id = g.scope_id
        WHERE g.scope_type = 'commitment' AND c.owner_id = ? ${sel ? 'AND c.id = ?' : ''} ORDER BY g.id DESC LIMIT 1`).get(...(sel ? [ownerId, sel] : [ownerId])) as { token: string; id: number; customer_name: string; status: string } | undefined;
      const base = phoneBaseUrl(); // the share tunnel, else the laptop's Wi-Fi IP (the card says: same Wi-Fi)
      const line = !row ? T.none : !base ? T.local : T.shown;
      report.results.push({ step, success: !!row && !!base, action_type: 'ui', executed_immediately: true,
        result_data: { client_action: 'qr_show', link: row && base ? `${base}/c/${row.token}` : null, token: row?.token || null, commitment_id: row?.id || null, customer_name: row?.customer_name || null, status: row?.status || null, problem: !row ? 'no_link' : !base ? 'no_public_url' : null },
        spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    // ── Smart Cut: measurements → pattern → cloth to buy, all by code; read-only. The owner's own words fill any gap. ──
    if (tool === 'smart_cut') {
      const said = parseCutWords(rawUtterance || '');
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
      const m: Record<string, number | undefined> = { bust: num(args.bust), waist: num(args.waist), hip: num(args.hip), shoulder: num(args.shoulder), length: num(args.length), armhole: num(args.armhole), sleeveLength: num(args.sleeve_length), sleeveRound: num(args.sleeve_round), frontNeck: num(args.front_neck), backNeck: num(args.back_neck) };
      const measures = Object.fromEntries(Object.entries({ ...said.measures, ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) }));
      const input = { garment: (args.garment === 'kurta' || args.garment === 'blouse' ? args.garment : said.garment || 'blouse') as CutGarment, measures, clothWidth: num(args.cloth_width) ?? said.clothWidth ?? 44, ratePerMetre: num(args.rate_per_metre) ?? said.ratePerMetre ?? null, usualMetres: num(args.usual_metres) ?? said.usualMetres ?? null };
      const plan = smartCutPlan(input);
      const line = smartCutLine(plan, ownerLang);
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'smart_cut_open', input, buy_cm: plan.layout.buyCm, cost: plan.costRupees, assumed: plan.assumed }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    // ── Design Lock: the sketch on screen (a draft, never saved); "send it" only proposes ──
    if (tool === 'design_lock' || tool === 'design_lock_send') {
      try {
        if (tool === 'design_lock') {
          const d = drawDesign(ownerId, { design: args.design || rawUtterance, customer: args.customer, fresh: args.fresh, commitment_id: execCtx?.selectedCommitmentId ?? null }, ownerLang);
          report.results.push({ step, success: true, action_type: 'ui', executed_immediately: true, result_data: { client_action: 'design_lock_open', spec: d.spec, changed: d.changed, customer: d.customer, commitment_id: d.commitment_id }, spoken_reply: d.line });
          report.overall_reply = d.line;
        } else {
          pushProposal(report, step, proposeDesignSend(ownerId, { customer: args.customer }, ownerLang));
        }
      } catch (e) {
        const line = e instanceof DesignError ? e.message : (ownerLang === 'en' ? 'That did not work. Try again.' : 'Nahi hua. Dobara try kijiye.');
        report.results.push({ step, success: false, action_type: 'ui', executed_immediately: false, error: e instanceof DesignError ? e.code : 'DESIGN_INTERNAL', result_data: { client_action: 'design_lock_open' }, spoken_reply: line });
        report.overall_reply = line;
      }
      continue;
    }
    // ── Picture Bill: the open / named / latest order as pictures; read-only ──
    if (tool === 'picture_bill') {
      const pb = pictureBillFor(ownerId, { commitment_id: args.customer ? null : execCtx?.selectedCommitmentId ?? null, customer: args.customer });
      const b = pb.bill;
      const line = !b ? (ownerLang === 'en' ? (pb.problem === 'no_customer' ? 'I could not find that customer\'s order.' : 'There is no order yet.') : (pb.problem === 'no_customer' ? 'Us grahak ka order nahi mila.' : 'Abhi koi order nahi hai.'))
        : ownerLang === 'en' ? `Picture bill for ${b.customer}: total ₹${b.total}, paid ₹${b.paid}, ${b.balance ? `₹${b.balance} still to pay` : 'fully paid'}. Tap "Listen" to play it in their language.`
        : `${b.customer} ka picture bill: kul ₹${b.total}, diye ₹${b.paid}, ${b.balance ? `baaki ₹${b.balance}` : 'poore paise mil gaye'}. Unki bhasha mein sunane ke liye "Suniye" dabaiye.`;
      report.results.push({ step, success: !!b, action_type: 'read', executed_immediately: true, result_data: { client_action: 'picture_bill_show', commitment_id: pb.commitment_id ?? null, customer_lang: pb.customer_lang ?? billLang(null), problem: pb.problem }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    // ── Access modes: change how this device shows and hears the app; never writes ──
    if (tool === 'access_mode') {
      const mode = String(args.mode || '');
      const known = ['blindfold', 'deaf', 'signspeak', 'headcontrol', 'notext'].includes(mode);
      const on = args.on === undefined ? true : args.on === true || args.on === 'true';
      const line = known ? accessSaid(mode as any, on, ownerLang) : (ownerLang === 'en' ? 'Opening Access.' : 'Access khol rahi hoon.');
      report.results.push({ step, success: true, action_type: 'ui', executed_immediately: true, result_data: { client_action: 'access_mode', mode: known ? mode : 'menu', on }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    // ── Blindfold Mode: open the note camera; the change is worked out by code ──
    if (tool === 'note_check') {
      const line = ownerLang === 'en' ? 'Hold the note in front of the camera.' : 'Note camera ke saamne pakdiye.';
      report.results.push({ step, success: true, action_type: 'ui', executed_immediately: true, result_data: { client_action: 'note_scan' }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    if (tool === 'change_calc') {
      const fromWords = parseChangeWords(rawUtterance || '');
      const price = Number(args.price ?? fromWords?.price), paid = Number(args.paid ?? fromWords?.paid);
      if (!Number.isFinite(price) || !Number.isFinite(paid) || price <= 0 || paid <= 0) {
        const line = ownerLang === 'en' ? 'Say the bill and what the customer gave, like "bill 365, gave 500".' : 'Bill aur grahak ne kitna diya boliye, jaise "bill 365, 500 diye".';
        report.results.push({ step, success: false, action_type: 'read', executed_immediately: true, error: 'CHANGE_NEEDS_NUMBERS', spoken_reply: line });
        report.overall_reply = line;
        continue;
      }
      const r = changeFor(price, paid);
      const line = changeLine(r, ownerLang);
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'change_show', ...r }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    // ── Updates: only when asked; at most 5 items counted and worded by code; read-only ──
    if (tool === 'get_updates') {
      const u = getUpdates(ownerId, updatesLang(rawUtterance || '', execCtx?.language || plan.language));
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'updates_show', items: u.items, all_clear: u.all_clear, checked_at: u.checked_at }, spoken_reply: u.spoken });
      report.overall_reply = u.spoken;
      continue;
    }
    // ── Records: read-only; filters and questions run straight away; answers are code-made from the records ──
    if (tool === 'records_open' || tool === 'records_ask' || tool === 'records_export') {
      const sortMap: Record<string, string> = { amount: 'total', date: 'created', balance: 'balance', name: 'customer' };
      if (tool === 'records_export') {
        const fmt = args.format === 'word' ? 'word' : 'csv';
        const line = planLang === 'en' ? (fmt === 'word' ? 'Making the Word file.' : 'Downloading this view as CSV.') : (fmt === 'word' ? 'Word file bana rahi hoon.' : 'Yeh view CSV mein download ho raha hai.');
        report.results.push({ step, success: true, action_type: 'ui', executed_immediately: true, result_data: { client_action: 'records_export', format: fmt }, spoken_reply: line });
        report.overall_reply = line;
        continue;
      }
      if (tool === 'records_open') {
        const filters = { tab: args.tab || (args.status ? 'orders' : null), status: args.status || null, period: args.period || null, q: args.q || null, sort: args.sort ? (sortMap[String(args.sort)] || null) : null };
        const line = planLang === 'en' ? 'Here are the records.' : 'Yeh rahe records.';
        report.results.push({ step, success: true, action_type: 'nav', executed_immediately: true, result_data: { client_action: 'records_open', ...filters }, spoken_reply: line });
        report.overall_reply = line;
        continue;
      }
      const period = String(args.period || (['to_collect', 'overdue', 'top_debtor', 'pending_orders'].includes(String(args.question)) ? 'all' : 'month'));
      const s = recordsSummary(ownerId, { period });
      const line = recordsAnswer(String(args.question) as any, s, period, ownerLang);
      const highlight = ({ earned: 'earned', to_collect: 'to_collect', overdue: 'overdue', spent: 'spent', net: 'net', pending_orders: 'orders', orders: 'orders', top_debtor: 'to_collect' } as Record<string, string>)[String(args.question)] || 'earned';
      const status = args.question === 'overdue' ? 'overdue' : args.question === 'pending_orders' ? 'open' : null;
      const tab = args.question === 'top_debtor' ? 'customers' : args.question === 'earned' ? 'payments' : 'orders';
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'records_open', tab, status, period, highlight, sort: args.question === 'top_debtor' ? 'balance' : null }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    // ── Worker Wages: every write only proposes (worker.*); owed is read by code; the link reuses wa_offer ──
    if (tool.startsWith('worker_')) {
      try {
        if (tool === 'worker_owed') {
          const o = owedLine(ownerId, args, ownerLang);
          report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'worker_open', worker_id: o.worker_id }, spoken_reply: o.line });
          report.overall_reply = o.line;
        } else if (tool === 'worker_send_link') {
          const k = workerLink(ownerId, args, ownerLang);
          const line = planLang === 'en' ? `Shall I open WhatsApp with ${k.worker_name}'s week?` : `${k.worker_name} ka hafta WhatsApp mein kholoon?`;
          report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'wa_offer', customer_name: k.worker_name, message: k.message, wa_url: k.wa_url, app_url: k.url, phone: k.phone }, spoken_reply: line });
          report.overall_reply = line;
        } else {
          const fn = { worker_add: proposeWorkerAdd, worker_rate_set: proposeRate, worker_log_work: proposeWork, worker_advance: proposeAdvance, worker_settle: proposeSettle, worker_correct: proposeCorrect }[tool as 'worker_add'];
          if (!fn) throw new Error('unknown worker tool');
          pushProposal(report, step, fn(ownerId, { ...args, said: rawUtterance }, ownerLang));
        }
      } catch (e) {
        const line = e instanceof WorkerError ? e.message : (planLang === 'en' ? 'That did not work. Try again.' : 'Nahi hua. Dobara try kijiye.');
        report.results.push({ step, success: false, action_type: 'ui', executed_immediately: false, error: e instanceof WorkerError ? e.code : 'WORKER_INTERNAL', result_data: { client_action: 'worker_open' }, spoken_reply: line });
        report.overall_reply = line;
      }
      continue;
    }
    // ── Bill Check: the camera opens on the page; save / at-risk only propose; the supplier message reuses wa_offer ──
    if (tool === 'bill_check') {
      const line = planLang === 'en' ? 'Show me the bill; the camera is open.' : 'Bill dikhaiye; camera khula hai.';
      report.results.push({ step, success: true, action_type: 'nav', executed_immediately: true, result_data: { client_action: 'bill_camera' }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    if (tool === 'bill_save' || tool === 'bill_message_supplier' || tool === 'bill_mark_risk') {
      const chk = latestCheck(ownerId);
      if (!chk) {
        const line = planLang === 'en' ? 'Show me a bill first.' : 'Pehle bill dikhaiye.';
        report.results.push({ step, success: false, action_type: 'ui', executed_immediately: false, error: 'BILL_CHECK_GONE', spoken_reply: line });
        report.overall_reply = line;
        continue;
      }
      try {
        if (tool === 'bill_save') pushProposal(report, step, proposeBillSave(ownerId, chk.id, ownerLang).proposal);
        else if (tool === 'bill_mark_risk') pushProposal(report, step, proposeBillRisk(ownerId, chk.id, { app_lang: ownerLang, customer: args.customer }).proposal);
        else {
          const m = billSupplierMessage(ownerId, chk.id, ownerLang);
          const who = chk.extract.supplier.value || (planLang === 'en' ? 'the supplier' : 'supplier');
          const line = !m.has_findings
            ? (planLang === 'en' ? 'This bill has no difference to send.' : 'Is bill mein bhejne layak koi farq nahi hai.')
            : (planLang === 'en' ? `Shall I open WhatsApp with this message for ${who}?` : `${who} ke liye yeh message WhatsApp mein kholoon?`);
          report.results.push({ step, success: m.has_findings, action_type: 'read', executed_immediately: true, result_data: m.has_findings ? { client_action: 'wa_offer', customer_name: who, message: m.text, wa_url: m.wa_url, app_url: '', phone: null } : {}, spoken_reply: line });
          report.overall_reply = line;
        }
      } catch (e) {
        const line = e instanceof BillError ? e.message : (planLang === 'en' ? 'That did not work. Try again.' : 'Nahi hua. Dobara try kijiye.');
        report.results.push({ step, success: false, action_type: 'ui', executed_immediately: false, error: e instanceof BillError ? e.code : 'BILL_INTERNAL', spoken_reply: line });
        report.overall_reply = line;
      }
      continue;
    }
    // ── Awaaz Ka Order: the picker opens only on a real tap, so the ghost cursor points at it. Answers are parsed by
    //    code from the owner's own words (rawUtterance); the model's values are never used for numbers. ──
    if (tool === 'voice_note_check') {
      const line = planLang === 'en' ? 'Choose the voice note; I am pointing at the button.' : 'Voice note chuniye; button dikha rahi hoon.';
      report.results.push({ step, success: true, action_type: 'nav', executed_immediately: true, result_data: { client_action: 'voice_note_pick', hint: String(args.customer_hint || '').slice(0, 80) }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }
    if (tool === 'voice_note_answer' || tool === 'voice_note_propose') {
      const note = pickNote(ownerId, Number(args.note_id) || null, tool === 'voice_note_propose' ? 'ready' : 'any');
      if (!note) {
        const line = planLang === 'en' ? 'There is no voice note waiting.' : 'Koi voice note baaki nahi hai.';
        report.results.push({ step, success: false, action_type: 'ui', executed_immediately: false, error: 'VOICE_NOTE_NOT_FOUND', spoken_reply: line });
        report.overall_reply = line;
        continue;
      }
      try {
        if (tool === 'voice_note_answer') {
          const field = String(args.field || '');
          const words = String(rawUtterance || '').trim() || String(args.words || '');
          const r = answerVoiceNote(ownerId, note.id, { field, text: words, app_lang: ownerLang });
          const next = r.note.questions[0]?.text || (planLang === 'en' ? 'Ready. Say "make the order".' : 'Taiyaar. "Order bana do" boliye.');
          report.results.push({ step, success: true, action_type: 'ui', executed_immediately: true, result_data: { client_action: 'voice_note_updated', note_id: note.id }, spoken_reply: next });
          report.overall_reply = next;
        } else {
          const r = proposeVoiceNote(ownerId, note.id, { app_lang: ownerLang });
          pushProposal(report, step, r.proposal);
        }
      } catch (e) {
        if (!(e instanceof VoiceNoteError)) throw e;
        const line = e.code === 'VOICE_NOTE_NOT_READY' ? e.next_step : e.message;
        report.results.push({ step, success: false, action_type: 'ui', executed_immediately: false, error: e.code, result_data: { client_action: 'voice_note_updated', note_id: note.id }, spoken_reply: line });
        report.overall_reply = line;
      }
      continue;
    }

    // ── WhatsApp by voice: a code-made message for one order; the app opens WhatsApp only after the owner's yes,
    //    and the owner presses send inside WhatsApp. Nothing is sent or saved here. ──
    if (tool === 'send_to_customer') {
      const resolved = resolveOrder(ownerId, args, execCtx);
      const en = planLang === 'en';
      if (resolved.kind !== 'one') {
        const line = voiceAck(planLang, 'askName');
        report.results.push({ step, success: true, action_type: 'nav', executed_immediately: true, result_data: { client_action: 'navigate', screen: 'promise-ledger' }, spoken_reply: line });
        report.overall_reply = line;
        continue;
      }
      const draft = prepareWhatsApp(ownerId, resolved.row.id);
      if (!draft) { report.results.push({ step, success: false, action_type: 'read', executed_immediately: false, error: 'ORDER_NOT_FOUND', spoken_reply: voiceAck(planLang, 'askName') }); continue; }
      const who = draft.customer_name;
      const line = draft.phone
        ? (en ? `Shall I open WhatsApp with this message for ${who}?` : `${who} ke liye yeh message WhatsApp mein kholoon?`)
        : (en ? `I don't have ${who}'s number. Say the number to save it, or say yes to open WhatsApp and choose ${who} there.`
              : `${who} ka number mere paas nahi hai. Number boliye to save kar doon, ya haan kahiye to WhatsApp khol doon, wahan ${who} ko chun lijiye.`);
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'wa_offer', ...draft }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }

    // ── Save a customer's phone number: the digits come from the owner's own words (code), then read-back + yes ──
    if (tool === 'customer_save_phone') {
      const resolved = resolveOrder(ownerId, args, execCtx);
      const phone = phoneFromWords(rawUtterance);
      if (resolved.kind !== 'one' || !phone) {
        const line = !phone
          ? (planLang === 'en' ? 'I did not catch ten digits. Please say the number again.' : 'Das ank samajh nahi aaye. Number phir se boliye.')
          : voiceAck(planLang, 'askName');
        report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: phone ? 'CUSTOMER_UNCLEAR' : 'PHONE_NOT_HEARD', spoken_reply: line });
        report.overall_reply = line;
        continue;
      }
      pushProposal(report, step, createProposal(ownerId, 'customer.phone', { customer_name: resolved.row.customer_name, commitment_id: resolved.row.id, phone } as any, planLang));
      continue;
    }

    // ── Panch page (Dispute Twin): show a case neutrally, close it after a yes, or call the Panch ──
    if (tool === 'dispute_open' || tool === 'dispute_close' || tool === 'panch_start') {
      const views = disputeViews(ownerId);
      const want = String(args.customer_name || '').toLowerCase().replace(/\s+(ji|jee)$/, '').trim();
      const open = views.filter((v) => v.status === 'open');
      const pool = tool === 'dispute_open' ? views : open;
      const v = (want ? pool.find((x) => x.customer_name.toLowerCase().includes(want) || want.includes(x.customer_name.toLowerCase().replace(/\s+(ji|jee)$/, ''))) : null) || (!want ? open[0] : null) || null;
      if (!v) {
        const line = want
          ? (ownerLang === 'en' ? `No dispute found for ${args.customer_name}.` : `${args.customer_name} ka koi vivaad nahi mila.`)
          : (ownerLang === 'en' ? 'There is no open dispute.' : 'Koi khula vivaad nahi hai.');
        report.results.push({ step, success: false, action_type: tool === 'dispute_close' ? 'write' : 'read', executed_immediately: false, error: 'DISPUTE_NOT_FOUND', spoken_reply: line, result_data: { client_action: 'navigate', screen: 'dispute-twin' } });
        report.overall_reply = line;
        continue;
      }
      if (tool === 'dispute_close') {
        pushProposal(report, step, createProposal(ownerId, 'dispute.close', { customer_name: v.customer_name, dispute_id: v.id, commitment_id: v.commitment_id } as any, planLang));
        continue;
      }
      if (tool === 'panch_start') {
        // Panch speaks its own opening line and listens to both sides; Live waits until it closes
        report.results.push({ step, success: true, action_type: 'nav', executed_immediately: true, result_data: { client_action: 'panch_open', customer_name: v.customer_name, dispute_id: v.id }, spoken_reply: '' });
        continue;
      }
      const line = disputeLine(ownerLang, v);
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'dispute_focus', dispute_id: v.id, commitment_id: v.commitment_id, customer_name: v.customer_name }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }

    // ── Writes without an existing proposal flow: open the right screen instead ──
    if (tool === 'dispute_propose' || tool === 'send_to_customer') {
      const resolved = tool === 'send_to_customer' ? resolveOrder(ownerId, args, execCtx) : null;
      report.results.push({
        step,
        success: true,
        action_type: 'nav',
        executed_immediately: true,
        // WhatsApp needs one tap by the owner (browsers block opening it from speech): open the order and POINT at
        // the button; nothing is sent by the app
        result_data: resolved?.kind === 'one'
          ? { client_action: 'open_order', commitment_id: resolved.row.id, customer_name: resolved.row.customer_name, then_point: 'pl-whatsapp' }
          : { client_action: 'navigate', screen: tool === 'dispute_propose' ? 'dispute-twin' : 'promise-ledger' },
        ...(tool === 'send_to_customer' ? { spoken_reply: voiceAck(planLang, resolved?.kind === 'one' ? 'waTapOnce' : 'askName') } : {}),
      });
      if (tool === 'send_to_customer') report.overall_reply = voiceAck(planLang, resolved?.kind === 'one' ? 'waTapOnce' : 'askName');
      continue;
    }

    // ── Additional writes mapped onto existing proposal kinds (confirm flow unchanged) ──
    if (tool === 'order_change_date') {
      const dates = parseDates(rawUtterance);
      const picked = dates.find((d) => d.type === 'delivery' || d.type === 'general') || dates[0];
      if (!picked?.date) {
        report.has_clarification = true;
        report.clarification = { question: voiceAck(planLang, 'notUnderstood'), options: [] };
        report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'No date found in the spoken words' });
        continue;
      }
      pushProposal(report, step, createProposal(ownerId, 'order.date', { customer_name: args.customer_name, delivery_date: picked.date }, planLang));
      continue;
    }

    if (tool === 'dependency_report_delay') {
      // the days are read from the owner's words by code; the read-back names the orders it touches (code dates)
      const part = findOpenPart(ownerId, String(args.name || ''));
      const days = codeNumbers.find((n) => Number.isInteger(n) && n > 0 && n <= 60) ?? 0;
      const affected = part ? affectedByDelay(ownerId, part.id, days) : [];
      pushProposal(report, step, createProposal(ownerId, 'dep.delay', {
        dependency_name: part?.name || String(args.name || 'Part'),
        ...(part ? { dependency_id: part.id } : {}),
        ...(days ? { delay_days: days } : {}),
        affected_orders: affected.map((a) => ({ name: a.name, due: a.due ? dayLabel(a.due) : '', likely: a.likely ? dayLabel(a.likely) : '' })),
      } as any, planLang));
      continue;
    }

    if (tool === 'spec_create') {
      pushProposal(report, step, createProposal(ownerId, 'spec.create', {
        customer_name: args.customer_name,
        specification: String(args.details || 'Spec'),
      }, planLang));
      continue;
    }

    if (tool === 'memory_remember') {
      const a = (step.args || {}) as any;
      const p = rememberPayload(a.kind, a.subject, a.value);
      if (!p) { report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'MEMORY_EMPTY', spoken_reply: voiceAck(planLang, 'memoryEmpty', {}) }); continue; }
      pushProposal(report, step, createProposal(ownerId, 'memory.remember', p, planLang));
      continue;
    }
    if (tool === 'memory_forget') {
      const a = (step.args || {}) as any;
      const m = findMemory(ownerId, a.memory_id, a.subject, a.value);
      if (!m) { const line = voiceAck(planLang, 'memoryNone', {}); report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'MEMORY_NOT_FOUND', spoken_reply: line }); report.overall_reply = line; continue; }
      pushProposal(report, step, createProposal(ownerId, 'memory.forget', { memory_id: m.id, memory_kind: m.kind, memory_subject: m.subject, memory_value: m.value }, planLang));
      continue;
    }
    if (tool === 'service_add_record') {
      // Amount comes from the deterministic parser, never from the model
      const amount = codeNumbers.length > 0 ? codeNumbers[0] : 0;
      pushProposal(report, step, createProposal(ownerId, 'service.add', {
        customer_name: args.customer_name,
        details: String(args.service_details || 'Service entry'),
        amount,
      }, planLang));
      continue;
    }

    // ── Order references resolved by code (name / ordinal / "selected") ──
    if (tool === 'order_open' || tool === 'nav_row' || tool === 'read_order_lookup' || tool === 'read_order_history') {
      const resolved = resolveOrder(ownerId, tool === 'nav_row' ? { ordinal: args.target } : args, execCtx);
      if (resolved.kind === 'one') {
        report.results.push({
          step,
          success: true,
          action_type: 'nav',
          executed_immediately: true,
          result_data: { client_action: 'open_order', commitment_id: resolved.row.id, customer_name: resolved.row.customer_name },
        });
      } else if (resolved.kind === 'many') {
        report.has_clarification = true;
        report.clarification = {
          question: voiceAck(planLang, 'whichOne', { name: String(args.customer_name || '') }),
          options: resolved.rows.map((r) => r.customer_name),
        };
        report.overall_reply = report.clarification.question;
        report.results.push({ step, success: false, action_type: 'nav', executed_immediately: false, error: 'More than one matching order' });
        break;
      } else {
        report.results.push({
          step,
          success: false,
          action_type: 'nav',
          executed_immediately: false,
          result_data: { client_action: 'not_found', name: String(args.customer_name || args.order_id || '') },
          error: 'No matching order',
        });
      }
      continue;
    }

    // ── Reads answered from the database, spoken from templates ──
    // meaning search: the synchronous executor uses the code-only steps (keyword search, exact/spelling/alias names);
    // the Command Center route runs the embedding search first and hands its result over in STEP_RESULTS
    if (tool === 'search_by_meaning') {
      const a = (step.args || {}) as any;
      const r = (STEP_RESULTS.get(step as object) as any) || { query: String(a.query || ''), mode: 'basic', model: null, hits: basicSearch(ownerId, String(a.query || '')), ms: 0 };
      const out: any = searchStepResult(step, r, planLang, ownerLang);
      report.results.push(out); report.overall_reply = out.spoken_reply;
      continue;
    }
    if (tool === 'resolve_reference') {
      const a = (step.args || {}) as any;
      const out: any = resolveStepResult(step, (STEP_RESULTS.get(step as object) as any) || resolveReferenceSync(ownerId, String(a.name || '')), planLang);
      report.results.push(out); report.overall_reply = out.spoken_reply;
      continue;
    }

    if (tool === 'memory_list') {
      const a = (step.args || {}) as any;
      const visual = memoryVisual(ownerId, a.subject);
      const line = voiceAck(planLang, visual.items.length ? 'memoryShown' : 'memoryNone', { n: visual.items.length });
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'show_visual', visual, memory: true }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }

    if (tool === 'show_visual') {
      const a = (step.args || {}) as Record<string, unknown>;
      const visual = buildVisual(ownerId, a.kind, a.topic, a.customer_name, a.other_name);
      const name = ownerLang === 'en' ? visual.title.en : visual.title.hi;
      const line = voiceAck(planLang, visual.items.length ? 'visualShown' : 'visualEmpty', { name, n: visual.items.length });
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: { client_action: 'show_visual', visual }, spoken_reply: line });
      report.overall_reply = line;
      continue;
    }

    // Data questions: code-made answers (names, ₹, dates from the rows), cached until the next write (server/summaries.ts)
    if (tool === 'read_risk_list' && args.customer_name) {
      // "is Meena's order at risk?": one specific answer for that order (code)
      const one = resolveOrder(ownerId, args, execCtx);
      const en = planLang === 'en';
      let say: string;
      if (one.kind !== 'one') say = voiceAck(planLang, 'askName');
      else {
        const r = riskDetails(ownerId).find((x) => x.id === one.row.id);
        const who = one.row.customer_name;
        say = r ? `${en ? `Yes, ${who}'s order may be late: ` : `Haan, ${who} ka order late ho sakta hai (anumaan): `}${en ? r.reason.en : r.reason.hi} ${en ? r.action.en : r.action.hi}`
          : (en ? `No, ${who}'s order does not look at risk: no part it needs is late.` : `Nahi, ${who} ka order risk mein nahi dikhta: iska koi part late nahi hai.`);
      }
      report.results.push({ step, success: one.kind === 'one', action_type: 'read', executed_immediately: true, result_data: one.kind === 'one' ? { client_action: 'navigate', screen: 'futuresight', ids: [one.row.id] } : { client_action: 'navigate', screen: 'futuresight' }, spoken_reply: say });
      report.overall_reply = say;
      continue;
    }
    if (tool === 'read_risk_list' || tool === 'read_blocked_orders') {
      const r = riskList(ownerId, planLang);
      report.results.push({
        step,
        success: true,
        action_type: 'read',
        executed_immediately: true,
        result_data: { client_action: 'navigate', screen: tool === 'read_risk_list' ? 'futuresight' : 'chainmind', at_risk: r.count, ids: r.items.map((x) => x.id) },
        spoken_reply: r.say,
      });
      report.overall_reply = r.say;
      continue;
    }

    if (tool === 'read_due_this_week') {
      const d = dueThisWeek(ownerId, planLang);
      report.results.push({
        step,
        success: true,
        action_type: 'read',
        executed_immediately: true,
        result_data: { client_action: 'navigate', screen: 'promise-ledger', filter: 'due_week', total: d.total, count: d.count, ids: d.items.map((x) => x.id), overdue_ids: d.overdue.items.map((x) => x.id) },
        spoken_reply: d.say,
      });
      report.overall_reply = d.say;
      continue;
    }

    if (tool === 'read_daily_hisaab') {
      const h = dailyHisaab(ownerId, planLang);
      report.results.push({
        step,
        success: true,
        action_type: 'read',
        executed_immediately: true,
        result_data: { client_action: 'navigate', screen: 'daily-hisaab', to_collect: h.to_collect, collected_today: h.collected_today },
        spoken_reply: h.say,
      });
      report.overall_reply = h.say;
      continue;
    }

    if (tool === 'read_latest_customer_clip') {
      // the customer's own clip of THIS order (the same path as "play Meena's reply"); never another order's recording
      const res = executeSlipTool('slip_play_clip', { order_ref: args.customer_name, who: 'customer' }, { ownerId, ownerLang, selectedCommitmentId: execCtx?.selectedCommitmentId ?? null });
      report.results.push({ step, success: true, action_type: 'read', executed_immediately: true, result_data: res?.result_data || { found: false }, spoken_reply: res?.spoken_reply || '' });
      if (res?.spoken_reply) slipSpoken.push(res.spoken_reply);
      continue;
    }

    // ── UI controls executed in the browser (Action Registry ids) ──
    if (
      tool === 'ui_press' || tool === 'ui_scroll' || tool === 'ui_copy_link' || tool === 'ui_open_whatsapp' ||
      tool === 'ui_verify_record' || tool === 'ui_play_voice' || tool === 'session_help' ||
      tool === 'session_stop' || tool === 'session_undo'
    ) {
      report.results.push({
        step,
        success: true,
        action_type: 'ui',
        executed_immediately: true,
        result_data: { client_action: tool, ...args },
      });
      continue;
    }

    // ── 0. BAATCHEET SLIP READ TOOLS (JSON from DB, spoken in owner language) ──
    if (SLIP_TOOLS.has(tool)) {
      const res = executeSlipTool(tool, args, {
        ownerId,
        ownerLang,
        selectedCommitmentId: execCtx?.selectedCommitmentId ?? null,
      });
      if (res) {
        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: res.result_data,
          spoken_reply: res.spoken_reply,
        });
        if (res.spoken_reply) slipSpoken.push(res.spoken_reply);
      } else {
        report.results.push({ step, success: false, action_type: 'read', executed_immediately: false, error: `Unsupported slip tool "${tool}"` });
      }
      continue;
    }

    // ── 1. WRITE ACTIONS (Always create proposals, never direct db write) ──
    if (tool === 'order_create') {
      let totalAmount = Number(args.total || args.total_amount || 0);
      let advancePaid = Number(args.advance || args.advance_paid || 0);
      let mismatchNotice: any = undefined;

      // Cross-check with deterministic parser
      if (codeNumbers.length > 0 && !codeNumbers.includes(totalAmount)) {
        mismatchNotice = {
          code_numbers: codeNumbers,
          model_number: totalAmount,
          notice: `Check: Rs ${codeNumbers[0].toLocaleString('en-IN')} (code) vs Rs ${totalAmount.toLocaleString('en-IN')} (model)`,
        };
        // Prefer deterministic code parser
        totalAmount = codeNumbers[0];
        if (codeNumbers.length > 1) {
          advancePaid = codeNumbers[1];
        }
      }

      // Grounding Step 2: Deterministic date parsing from raw speech
      const parsedDates = parseDates(rawUtterance);
      const deliveryParsed = parsedDates.find((d) => d.type === 'delivery' || d.type === 'general');
      const paymentParsed = parsedDates.find((d) => d.type === 'payment');

      const balance = Math.max(0, totalAmount - advancePaid);
      const deliveryDate = deliveryParsed?.date || args.delivery_date || null;
      const paymentDueDate = paymentParsed?.date || args.payment_due_date || null;
      const customerName = resolveCustomerName(args.customer_name, rawUtterance);
      if (!customerName) {
        // no name in the model's plan or in the owner's words: ask, never save a placeholder
        report.has_clarification = true;
        report.clarification = { question: voiceAck(planLang, 'askName'), options: [] };
        report.overall_reply = report.clarification.question;
        report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'NAME_MISSING: no customer name in the command' });
        continue;
      }
      const item = args.item || 'Samaan';

      const payload = {
        customer_name: customerName,
        total_amount: totalAmount,
        advance_paid: advancePaid,
        balance,
        delivery_date: deliveryDate,
        payment_due_date: paymentDueDate,
        item,
      };

      const proposal = createProposal(ownerId, 'order.new', payload, planLang);
      report.proposals_created++;

      report.results.push({
        step,
        success: true,
        action_type: 'write',
        executed_immediately: false,
        proposal,
        spoken_reply: withMemoryHints(proposal.readback_text, ownerId, (payload as any).customer_name, planLang),
        memory_hints: suggestionsFor(ownerId, String((payload as any).customer_name || ''), memLang(planLang)),
        number_mismatch: mismatchNotice,
      });
      continue;
    }

    if (tool === 'payment_record' || tool === 'order_record_payment') {
      let amount = Number(args.amount || 0);
      let mismatchNotice: any = undefined;

      if (codeNumbers.length > 0 && !codeNumbers.includes(amount)) {
        mismatchNotice = {
          code_numbers: codeNumbers,
          model_number: amount,
          notice: `Check: Rs ${codeNumbers[0].toLocaleString('en-IN')} (code) vs Rs ${amount.toLocaleString('en-IN')} (model)`,
        };
        amount = codeNumbers[0];
      }

      const payName = resolveCustomerName(args.customer_name, rawUtterance);
      if (!payName) {
        // no name in the model's plan or in the owner's words: ask, never save a placeholder
        report.has_clarification = true;
        report.clarification = { question: voiceAck(planLang, 'askName'), options: [] };
        report.overall_reply = report.clarification.question;
        report.results.push({ step, success: false, action_type: 'write', executed_immediately: false, error: 'NAME_MISSING: no customer name in the command' });
        continue;
      }
      const payload = {
        customer_name: payName,
        amount,
      };

      const proposal = createProposal(ownerId, 'order.payment', payload, planLang);
      report.proposals_created++;

      report.results.push({
        step,
        success: true,
        action_type: 'write',
        executed_immediately: false,
        proposal,
        spoken_reply: withMemoryHints(proposal.readback_text, ownerId, (payload as any).customer_name, planLang),
        memory_hints: suggestionsFor(ownerId, String((payload as any).customer_name || ''), memLang(planLang)),
        number_mismatch: mismatchNotice,
      });
      continue;
    }

    if (tool === 'dependency_add') {
      const parsedDates = parseDates(rawUtterance);
      const deliveryParsed = parsedDates.find((d) => d.type === 'delivery' || d.type === 'general');

      // an existing open part with this name is linked (not added twice); the order comes from the customer named
      const existing = findOpenPart(ownerId, String(args.name || args.stage || ''));
      const order = args.customer_name ? resolveOrder(ownerId, args, execCtx) : null;
      const payload = {
        dependency_name: existing?.name || args.name || args.stage || 'Part',
        expected_date: deliveryParsed?.date || existing?.expected_date || undefined,
        supplier: args.supplier || existing?.supplier || null,
        delay_days: args.delay_days ? Number(args.delay_days) : null,
        ...(existing ? { dependency_id: existing.id } : {}),
        ...(order?.kind === 'one' ? { commitment_id: order.row.id, customer_name: order.row.customer_name } : {}),
      };

      const proposal = createProposal(ownerId, 'dep.link', payload, planLang);
      report.proposals_created++;

      report.results.push({
        step,
        success: true,
        action_type: 'write',
        executed_immediately: false,
        proposal,
        spoken_reply: proposal.readback_text,
      });
      continue;
    }

    // ── 2. READ ACTIONS (Strictly isolated by owner_id) ──
    if (tool === 'read_business_query' || tool === 'read_balance_summary') {
      const queryType = args.query_type || 'total_receivable';
      const customerName = args.customer_name;

      // The six "Ask your shop" questions: code resolves the name and IST range and computes the
      // answer; the spoken line comes from an i18n template (same as the fast path).
      const shopTool = SHOP_TOOLS.has(queryType) ? queryType : (queryType === 'customer_balance' ? 'customer_balance' : null);
      if (shopTool && (customerName || !['customer_balance', 'order_status'].includes(shopTool))) {
        const answer = answerShopQuestion(ownerId, { tool: shopTool as any, name: customerName, range: args.range }, planLang);
        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: { answer },
          spoken_reply: answer.spoken,
        });
        report.overall_reply = answer.spoken;
        continue;
      }

      if (customerName) {
        // Query specific customer balance
        const row = db
          .prepare(`
            SELECT customer_name, SUM(balance) as total_bal, COUNT(*) as count
            FROM commitments
            WHERE owner_id = ? AND customer_name LIKE ? AND status != 'delivered' AND status != 'draft'
          `)
          .get(ownerId, `%${customerName}%`) as any;

        const bal = row?.total_bal || 0;
        const spoken = bal > 0
          ? `${row.customer_name || customerName} ka kul ${bal.toLocaleString('en-IN')} rupaye baaki hai.`
          : `${customerName} ka koi baaki hisaab nahi hai.`;

        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: { balance: bal, customer: customerName },
          spoken_reply: spoken,
        });
        report.overall_reply = spoken;
      } else {
        // Query total business receivable
        const row = db
          .prepare(`
            SELECT SUM(balance) as total_bal, COUNT(*) as count
            FROM commitments
            WHERE owner_id = ? AND status != 'draft'
          `)
          .get(ownerId) as any;

        const total = row?.total_bal || 0;
        const spoken = `Kul baaki hisaab ${total.toLocaleString('en-IN')} rupaye hai.`;

        report.results.push({
          step,
          success: true,
          action_type: 'read',
          executed_immediately: true,
          result_data: { total_receivable: total },
          spoken_reply: spoken,
        });
        report.overall_reply = spoken;
      }
      continue;
    }

    // ── 3. NAVIGATION & UI ACTIONS ──
    if (
      tool === 'nav_screen' ||
      tool === 'nav_open' ||
      tool === 'nav_row' ||
      tool === 'order_open' ||
      tool === 'nav_back' ||
      tool === 'nav_home' ||
      tool === 'settings_change_brain_mode' ||
      tool === 'settings_change_language' ||
      tool === 'ui_search'
    ) {
      report.results.push({
        step,
        success: true,
        action_type: tool.startsWith('nav') ? 'nav' : 'ui',
        executed_immediately: true,
        result_data: args,
      });
      continue;
    }

    // Unknown tool fallback
    report.results.push({
      step,
      success: false,
      action_type: 'ui',
      executed_immediately: false,
      error: `Unsupported tool "${tool}" in executor`,
    });
  }

  // Slip tools compose the spoken answer from DB JSON only
  if (slipSpoken.length && report.proposals_created === 0) {
    report.overall_reply = slipSpoken.join(' ').replace(/\s+/g, ' ').trim();
  }

  return report;
}

const memLang = (l?: string | null): 'hi' | 'en' => (l === 'en' ? 'en' : 'hi');
/** Memory only SUGGESTS: its lines are said before the read-back; the stored readback_text and payload stay as they are. */
function withMemoryHints(readback: string, ownerId: number, name: unknown, lang?: string | null): string {
  const hints = suggestionsFor(ownerId, String(name || ''), memLang(lang));
  return hints.length ? hints.join(' ') + ' ' + readback : readback;
}

function pushProposal(report: PlanExecutionReport, step: PlanStep, proposal: ReturnType<typeof createProposal>) {
  report.proposals_created++;
  report.results.push({
    step,
    success: true,
    action_type: 'write',
    executed_immediately: false,
    proposal,
    spoken_reply: proposal.readback_text,
  });
}

type OrderRow = { id: number; customer_name: string };
type ResolvedOrder = { kind: 'one'; row: OrderRow } | { kind: 'many'; rows: OrderRow[] } | { kind: 'none' };

const ORDINAL_INDEX: Record<string, number> = {
  first: 0, pehla: 0, pahla: 0, '1': 0, latest: 0, naya: 0,
  second: 1, doosra: 1, dusra: 1, '2': 1,
  third: 2, teesra: 2, tisra: 2, '3': 2,
  last: -1, aakhri: -1, purana: -1,
};

const PRONOUNS = /^(selected|this|that|yeh|ye|is|isko|iska|uska|usko|woh|wo|current)\b/i;

/** Resolve an order reference in code: id, "selected"/pronoun, ordinal or customer name. */
export function resolveOrder(
  ownerId: number,
  args: Record<string, any>,
  execCtx?: PlanExecContext
): ResolvedOrder {
  const all = db
    .prepare("SELECT id, customer_name FROM commitments WHERE owner_id = ? AND status != 'draft' ORDER BY id DESC")
    .all(ownerId) as OrderRow[];
  if (all.length === 0) return { kind: 'none' };

  const id = Number(args.order_id);
  if (Number.isFinite(id) && id > 0) {
    const row = all.find((r) => r.id === id);
    return row ? { kind: 'one', row } : { kind: 'none' };
  }

  const name = String(args.customer_name || args.order_ref || '').trim();
  const ordinal = String(args.ordinal || args.target || '').trim().toLowerCase();

  if ((!name || PRONOUNS.test(name)) && !ordinal && execCtx?.selectedCommitmentId) {
    const row = all.find((r) => r.id === execCtx.selectedCommitmentId);
    if (row) return { kind: 'one', row };
  }

  if (ordinal && !name) {
    const idx = ORDINAL_INDEX[ordinal.split(/\s+/)[0]];
    if (idx !== undefined) {
      const row = idx < 0 ? all[all.length - 1] : all[idx];
      return row ? { kind: 'one', row } : { kind: 'none' };
    }
  }

  if (!name) return { kind: 'none' };
  // Match on the name without honorifics ("Ravi ji" -> "ravi")
  const key = name.toLowerCase().replace(/\b(ji|sir|madam|bhai|didi|saab|sahab)\b/g, '').trim();
  if (!key) return { kind: 'none' };
  const matches = all.filter((r) => (r.customer_name || '').toLowerCase().includes(key));
  // Several orders of the same customer are one person: open the newest
  const distinctNames = new Set(matches.map((m) => m.customer_name.toLowerCase().trim()));
  if (matches.length === 0) return { kind: 'none' };
  if (distinctNames.size === 1) return { kind: 'one', row: matches[0] };
  const seen = new Set<string>();
  const rows = matches.filter((m) => {
    const k = m.customer_name.toLowerCase().trim();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { kind: 'many', rows: rows.slice(0, 4) };
}

/** Orders that may be late because a linked part is delayed (same rule as /api/risk). */
// The customer name for a write: the model's name, unless it is empty or a placeholder ("Grahak"), or the code
// parser found the fuller name in the owner's own words ("Joshi" vs "Meena Joshi"). null = ask the owner; a
// placeholder is never saved.
const PLACEHOLDER_NAME = /^(grahak|graahak|customer|unknown|none|n\/a|ग्राहक|-)?$/i;
export function resolveCustomerName(modelName: unknown, rawUtterance: string): string | null {
  const model = String(modelName ?? '').trim();
  const code = extractCustomerName(rawUtterance);
  if (!PLACEHOLDER_NAME.test(model)) {
    if (code && code.length > model.length && code.toLowerCase().includes(model.toLowerCase().replace(/\s+ji$/, ''))) return code;
    return model;
  }
  return code && !PLACEHOLDER_NAME.test(code) ? code : null;
}
