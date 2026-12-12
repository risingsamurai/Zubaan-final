// server/routes/command.ts — Zubaan Command helpers. Neither route confirms anything by itself.
//   POST /api/command/confirm   — label the owner's reply to a PENDING write (restricted classifier + code gates).
//                                 No pending proposal → 409 and the classifier is never called. The client then
//                                 sends the plain "haan"/"nahi"/correction through the EXISTING confirmation flow.
//   POST /api/command/run-steps — run the plan steps that waited behind a write, through the SAME executor
//                                 (reads run, any further write becomes a proposal needing "haan").
//   POST /api/command/tool      — one Gemini Live tool call from the Command Center: only tools of Working features
//                                 (shared/commandLive.ts), checked by validatePlan and run by executePlan. A write only
//                                 becomes a proposal (the existing "haan" gate saves). Returns the real result and a
//                                 code-made say line; the browser answers Gemini only after it has applied the result.
import express from 'express';
import { validatePlan, decideConfirm, isExactConfirmPhrase, classifyReplyOffline, isCommandServerTool, COMMAND_HIDDEN_TOOLS, toolRegistry, liveCmdLang } from '@zubaan/shared';
import { getPendingProposal } from '../assistant.js';
import { executePlan } from '../brain/executor.js';
import { classifyConfirmReply } from '../providers/geminiConfirm.js';
import { voiceMode } from '../voiceMode.js';
import { searchByMeaning, resolveReference } from '../search/meaning.js';
import { STEP_RESULTS } from '../search/present.js';

export const commandRouter = express.Router();
export const commandStats = { classifierCalls: 0 };

commandRouter.post('/command/confirm', async (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  const reply = String(req.body?.reply || '').slice(0, 300);
  const pending = getPendingProposal(ownerId) as (ReturnType<typeof getPendingProposal> & { created_at?: string }) | null;
  if (!pending) {
    return res.status(409).json({ error: 'COMMAND_NO_PENDING', message: 'Nothing is waiting for a yes.', next_step: 'Give a command first.' });
  }
  const started = Date.now();
  let out: { label: any; source: string; latency_ms: number; error?: string };
  if (isExactConfirmPhrase(reply)) out = { label: classifyReplyOffline(reply), source: 'exact', latency_ms: 0 };
  // gemini_only: no text-API call; the code lexicon decides (anything not clear is asked again)
  else if (voiceMode() === 'gemini_only') out = { label: classifyReplyOffline(reply), source: 'offline', latency_ms: 0 };
  else { commandStats.classifierCalls++; out = await classifyConfirmReply(pending.readback_text, reply); }
  const readbackAt = Date.parse(String(pending.created_at || '')) || started;
  const decision = decideConfirm(out.label, readbackAt, Date.now());
  res.json({ proposal_id: pending.id, label: out.label, source: out.source, latency_ms: out.latency_ms, error: out.error, decision });
});

commandRouter.get('/command/stats', (_req, res) => res.json(commandStats));

commandRouter.post('/command/run-steps', (req, res) => {
  const ownerId = Number(req.body?.owner_id || 1);
  const steps = Array.isArray(req.body?.steps) ? req.body.steps.slice(0, 4) : [];
  const text = String(req.body?.text || '');
  const context = req.body?.context || {};
  const validation = validatePlan({ language: context.language || 'hi', steps }, undefined, { strictArgs: false });
  if (!validation.valid) return res.status(400).json({ error: 'COMMAND_BAD_STEPS', message: validation.error, next_step: 'Say the command again.' });
  const execution = executePlan(validation.plan!, text, ownerId, { language: context.language, selectedCommitmentId: context.selected_commitment_id ?? null });
  res.json({ mode: 'ai', plan: validation.plan, execution });
});

/** Values the model must never decide: money and dates are computed by code from the owner's words. */
const MODEL_COMPUTED_ARGS: Record<string, string[]> = { order_create: ['balance'], read_daily_hisaab: ['date'] };
const NOT_READY: Record<string, string> = { hi: 'Yeh abhi taiyaar nahi hai.', en: 'That is not ready yet.' };
const WAITING: Record<string, string> = { hi: 'Pehle pichhli baat par haan ya nahi boliye.', en: 'Please say yes or no to the last one first.' };

commandRouter.post('/command/tool', async (req, res) => {
  const t0 = performance.now();
  const ownerId = Number(req.body?.owner_id || 1);
  const name = String(req.body?.name || '');
  const text = String(req.body?.text || '').slice(0, 500);
  const context = req.body?.context || {};
  const lang = context.language === 'en-IN' || context.language === 'en' ? 'en' : 'hi';
  // A reply language without code templates gets the line in Hindi/English plus say_in: Gemini says it in
  // that language and the number guard checks that no number changed.
  const replyLang = liveCmdLang(context.reply);
  const sayIn = replyLang && !['hi', 'en'].includes(replyLang.code) ? replyLang.name : undefined;
  if (!isCommandServerTool(name)) {
    return res.status(400).json({ tool_result: { ok: false, error: 'COMMAND_TOOL_NOT_READY', say: NOT_READY[lang], reason: COMMAND_HIDDEN_TOOLS[name] || 'Not a Command Center tool.', say_in: sayIn } });
  }
  const def = toolRegistry.get(name)!;
  if (def.kind === 'write' && getPendingProposal(ownerId)) {
    return res.status(409).json({ tool_result: { ok: false, error: 'WAITING_FOR_OWNER', say: WAITING[lang], say_in: sayIn } });
  }
  const args: Record<string, unknown> = { ...(req.body?.args && typeof req.body.args === 'object' ? req.body.args : {}) };
  for (const k of MODEL_COMPUTED_ARGS[name] || []) delete args[k];
  const validation = validatePlan({ language: lang, steps: [{ tool: name, args }] }, undefined, { strictArgs: false });
  if (!validation.valid) {
    return res.status(400).json({ tool_result: { ok: false, error: 'COMMAND_BAD_ARGS', say: lang === 'en' ? 'I could not use that. Please say it again.' : 'Yeh samajh nahi aaya, dobara boliye.', detail: validation.error, say_in: sayIn } });
  }
  // meaning search runs here (async: embeddings); the executor then shapes the result like any other read
  const st: any = validation.plan!.steps[0];
  if (name === 'search_by_meaning') STEP_RESULTS.set(st, await searchByMeaning(ownerId, String(st.args?.query || '')));
  if (name === 'resolve_reference') STEP_RESULTS.set(st, await resolveReference(ownerId, String(st.args?.name || '')));
  const tCheck = performance.now();
  const execution = executePlan(validation.plan!, text, ownerId, { language: context.language, selectedCommitmentId: context.selected_commitment_id ?? null });
  const tExec = performance.now();
  const r: any = execution.results?.[0] || {};
  const say = String(r.proposal?.readback_text || r.spoken_reply || execution.overall_reply || '');
  const ok = Boolean(r.success || r.proposal);
  res.json({
    mode: 'ai',
    plan: validation.plan,
    execution,
    tool_result: { ok, say, error: ok ? undefined : String(r.error || r.result_data?.client_action || 'COMMAND_TOOL_FAILED'), proposal: Boolean(r.proposal), say_in: sayIn },
    // real server stages (ms from the request arriving): plan checked (validatePlan), tool + database done (executePlan)
    timing: { check_ms: Math.round((tCheck - t0) * 10) / 10, exec_ms: Math.round((tExec - t0) * 10) / 10 },
  });
});

/** Number-guard log: which numbers Gemini added (no audio, no text, no names). */
export const guardLog: Array<{ at: string; extra: number[]; lines: number }> = [];
commandRouter.post('/command/guard', (req, res) => {
  const extra = (Array.isArray(req.body?.extra) ? req.body.extra : []).map(Number).filter(Number.isFinite).slice(0, 10);
  const kind = req.body?.kind === 'language' ? 'language' : 'number';
  const entry = { at: new Date().toISOString(), kind, extra, lines: Number(req.body?.lines) || 0 };
  guardLog.push(entry);
  if (guardLog.length > 100) guardLog.shift();
  if (kind === 'language') console.warn('[command] language guard: Gemini opened in English though the reply language is not English; audio cut, the app line said instead');
  else console.warn(`[command] number guard: Gemini said ${extra.join(', ') || '?'} not in the code-made line(s); line re-said in the device voice`);
  res.json({ logged: true });
});
commandRouter.get('/command/guard', (_req, res) => res.json(guardLog));

/** Command Center screen text for a language (reviewed for hi/en; machine-translated and cached otherwise). */
commandRouter.get('/command/ui-text', async (req, res) => {
  const { commandUiText } = await import('../providers/geminiUiText.js');
  res.json(await commandUiText(String(req.query.lang || 'en')));
});
