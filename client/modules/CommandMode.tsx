// client/modules/CommandMode.tsx — Zubaan Command: a full-screen section (route /command) where the owner speaks
// naturally and the existing pipeline does the work. A robot in the centre; the live plan as circles around it.
// Every circle lights ONLY when its real event arrives (App dispatches COMMAND_EVENT at each real step: plan received,
// step executed, read-back pending, confirmed/rejected, spoken). No timers fake progress. The right panel is App's own
// module screen (reused as is, moved there with CSS). Writes still stop for "haan" — the yes is recognised by the
// restricted classifier (/api/command/confirm) and then the plain "haan" goes through the EXISTING confirmation flow.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  COMMAND_FEATURES, COMMAND_ORBS, commandText, humanStepLabel, commandSuggestions, commandLang,
  COMMAND_EXIT, COMMAND_STOP, COMMAND_CAPABILITIES, COMMAND_WHAT_IS, COMMAND_HOW_WORK, type CommandFeature,
  liveCmdLang, type LangSwitch,
} from '@zubaan/shared';
import { formatLangTag } from '@zubaan/shared';
import { HelpCard } from '../ui/HelpCard.js';
import { Icon } from '../ui/Icon.js';
import { LiveBrain, BRAIN_REPLAY_EVENT, type StageMs } from '../ui/LiveBrain.js';
import { MemoryCard } from '../ui/MemoryCard.js';
import { VisualCard, type VisualData } from '../ui/VisualCard.js';
import { recordLatency } from '../voice/latencyStats.js';
import { uploadVoiceNotes } from './AwaazOrder.js';
import { VOICE_NOTE_ACCEPT, noteText } from '@zubaan/shared';
import { useTopbarHidden } from '../ui/topBar.js';
import { useAccess } from '../voice/accessState.js';

export const COMMAND_EVENT = 'zubaan:command-event';
export function emitCommandEvent(detail: Record<string, unknown>) {
  // a stage event carries its own real time (at); every other event is stamped now
  window.dispatchEvent(new CustomEvent(COMMAND_EVENT, { detail: { ...detail, at: typeof detail.at === 'number' ? detail.at : performance.now() } }));
}

export interface CommandReply { handled: boolean; say?: string; forward?: string }
export const commandController: {
  handle: ((text: string, hasPending: boolean) => Promise<CommandReply>) | null;
} = { handle: null };

type NodeStatus = 'active' | 'ok' | 'wait' | 'fail' | 'skipped';
interface PlanNode { id: string; kind: 'heard' | 'understood' | 'step' | 'confirm' | 'done'; icon: string; label: string; status: NodeStatus; ms: number | null; detail?: string; tool?: string; args?: Record<string, unknown>; found?: string; startMs?: number; superseded?: boolean }
type RobotState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'waiting' | 'done' | 'error';

interface Props {
  language: string;
  sessionState: string;
  pendingProposal: { id: number; readback_text?: string } | null;
  selectedName?: string | null;
  onExit: () => void;
  stopSpeech: () => void;
  navigateTo: (screen: string) => void;
  runBrainData: (data: any, text: string) => Promise<void>;
  /** App's existing module screen for the current step (moved into the right panel) */
  panelHostId: string;
  /** Input / reply / screen languages of the Command Center. */
  langs?: { input: string; reply: string; screen: string };
  /** 'live' = Gemini operates the app through tools; 'browser' = offline fallback (existing brain). */
  earMode?: string;
  onLangs?: (sw: LangSwitch) => void;
  /** Mic level source: the robot's glow follows it without re-rendering. */
  micSource?: { subscribeMicLevel: (fn: (level: number) => void) => () => void } | null;
}

export const CommandMode: React.FC<Props> = ({ language, sessionState, pendingProposal, selectedName, onExit, stopSpeech, navigateTo, runBrainData, panelHostId, langs, earMode, micSource }) => {
  const L = commandLang(language);
  // Screen language other than hi/en: machine-translated Command Center text (cached on the server), with a badge.
  const [uiText, setUiText] = useState<{ lang: string; strings: Record<string, string>; fallback: boolean } | null>(null);
  useEffect(() => {
    const sc = langs?.screen;
    if (!sc || sc === 'hi' || sc === 'en') { setUiText(null); return; }
    let alive = true;
    fetch(`/api/command/ui-text?lang=${encodeURIComponent(sc)}`).then((r) => r.json()).then((j) => { if (alive) setUiText(j); }).catch(() => {});
    return () => { alive = false; };
  }, [langs?.screen]);
  const T = (k: Parameters<typeof commandText>[1], v?: Record<string, string | number>) => {
    const s = uiText && !uiText.fallback ? uiText.strings?.[k] : undefined;
    return s ? s.replace(/\{(\w+)\}/g, (_, x) => String(v?.[x] ?? '')) : commandText(language, k, v);
  };
  const [nodes, setNodes] = useState<PlanNode[]>([]);
  const [visual, setVisual] = useState<VisualData | null>(null);
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [robot, setRobot] = useState<RobotState>('idle');
  const [detail, setDetail] = useState<PlanNode | CommandFeature | null>(null);
  const [lastKind, setLastKind] = useState<{ tools?: string[]; kind?: string } | null>(null);
  const heardAt = useRef<number>(0);
  // real stage clocks of this turn (performance.now): speech end, transcript, tool call, server check/exec/done, UI rendered, first audio
  const stageAt = useRef<Record<string, number>>({});
  const [stages, setStages] = useState<StageMs | undefined>(undefined);
  const [lines, setLines] = useState<Array<{ who: 'owner' | 'zubaan'; text: string; lang: string; at: number }>>([]);
  const [note, setNote] = useState('');
  const turnOpen = useRef(false);
  const toolSeq = useRef(0);
  const robotRef = useRef<HTMLDivElement | null>(null);
  const addLine = (who: 'owner' | 'zubaan', text: string, lang: string) => setLines((ls) => [...ls, { who, text, lang, at: Date.now() }].slice(-50));
  const nodesRef = useRef<PlanNode[]>([]);
  const lastPlan = useRef<{ steps: any[]; results: any[]; text: string } | null>(null);
  const finalRef = useRef<RobotState | null>(null);
  const pendingRef = useRef(pendingProposal);
  pendingRef.current = pendingProposal;
  const setN = (f: (n: PlanNode[]) => PlanNode[]) => { nodesRef.current = f(nodesRef.current); setNodes(nodesRef.current); };
  const since = (at?: number) => Math.max(0, Math.round((at ?? performance.now()) - heardAt.current));

  // Real events from App's pipeline
  useEffect(() => {
    const on = async (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      const ms = since(d.at);
      if (d.type === 'stage') {
        const k = String(d.stage || '');
        const at = Number(d.at);
        if (!k || !Number.isFinite(at)) return;
        // the first value of each stage in a turn counts (a later tool in the same turn does not move it)
        if (stageAt.current[k] == null) stageAt.current = { ...stageAt.current, [k]: at };
        const sa = stageAt.current;
        const base = sa['speech-end'] ?? heardAt.current;
        if (!base) return;
        const rel = (x?: number) => (x == null ? undefined : Math.max(0, Math.round(x - base)));
        const next: StageMs = { transcript: rel(sa['transcript']), toolCall: rel(sa['tool-call']), check: rel(sa['check']), exec: rel(sa['exec']), serverDone: rel(sa['server-done']), uiRendered: rel(sa['ui-rendered']), firstAudio: rel(sa['first-audio']) };
        setStages(next);
        if (k === 'ui-rendered' && next.uiRendered != null && sa['speech-end'] != null) recordLatency('screen-open', next.uiRendered);
        if (k === 'first-audio' && next.firstAudio != null && sa['speech-end'] != null) recordLatency('first-audio', next.firstAudio);
        const w = window as any;
        w.__zubaanStages = w.__zubaanStages || [];
        if (k === 'speech-end' || !w.__zubaanStages.length || w.__zubaanStages[w.__zubaanStages.length - 1].__turn !== sa) w.__zubaanStages.push({ __turn: sa });
        const cur = w.__zubaanStages[w.__zubaanStages.length - 1];
        cur.__turn = sa; cur.ms = next; cur.base = sa['speech-end'] != null ? 'speech-end' : 'heard';
        if (w.__zubaanStages.length > 50) w.__zubaanStages.shift();
        return;
      }
      if (d.type === 'plan') {
        const data = d.data || {};
        if (data.mode === 'not_understood') {
          setN((n) => n.map((x) => (x.kind === 'understood' ? { ...x, status: 'fail', ms } : x)));
          setRobot('waiting');
          return;
        }
        // a "haan"/"nahi" answered by the fast path is not a new plan: keep the circles and the waiting steps
        if (data.mode === 'fast_path') return;
        const steps: any[] = data.plan?.steps || [];
        lastPlan.current = { steps, results: data.execution?.results || [], text: d.text || '' };
        if (steps.length && heardAt.current) recordLatency('first-step', ms);
        setLastKind({ tools: steps.map((s) => s.tool) });
        setN((n) => [
          ...n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok' as NodeStatus, ms, detail: `${data.telemetry?.provider || data.mode} ${data.telemetry?.model || ''}`.trim() } : x)),
          ...steps.map((s, i) => { const sl = humanStepLabel(s.tool, s.args, false, language); return { id: `step-${i}`, kind: 'step' as const, icon: sl.icon, label: sl.label, status: 'active' as NodeStatus, ms: null, detail: JSON.stringify(s.args || {}), tool: s.tool, args: s.args }; }),
        ]);
      } else if (d.type === 'route') {
        setLastKind({ kind: d.intent });
        setN((n) => [
          ...n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok' as NodeStatus, ms, detail: 'classic' } : x)),
          (() => { const tool = String(d.intent || '').replace(/\./g, '_'); const sl = humanStepLabel(tool, d.args || {}, true, language); return { id: 'step-0', kind: 'step' as const, icon: sl.icon, label: sl.label.slice(0, 32), status: 'ok' as NodeStatus, ms, tool, args: d.args || {} }; })(),
        ]);
      } else if (d.type === 'step') {
        const r = d.result || {};
        const st: NodeStatus = r.skipped ? 'skipped' : r.proposal ? 'wait' : r.success === false ? 'fail' : 'ok';
        setN((n) => n.map((x) => (x.id === `step-${d.index}` ? { ...x, status: st, ms, label: st === 'ok' && x.tool ? humanStepLabel(x.tool, x.args, true, language).label : x.label } : x)));
      } else if (d.type === 'visual') {
        setVisual(d.visual as VisualData);
        setPanelOpen(true);
        setView('brain');
      } else if (d.type === 'say') {
        setReply(String(d.text || ''));
      } else if (d.type === 'confirmed') {
        setN((n) => n.map((x) => (x.kind === 'confirm' ? { ...x, status: 'ok', ms } : x.status === 'wait' ? { ...x, status: 'ok' } : x)));
        // steps that waited behind the write: run them now through the same executor (it stops at any further write)
        const lp = lastPlan.current;
        const waiting = lp ? lp.steps.filter((_, i) => lp.results[i]?.skipped) : [];
        lastPlan.current = null;
        if (waiting.length) {
          try {
            const res = await fetch('/api/command/run-steps', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ steps: waiting, text: lp!.text, context: { language } }) });
            const data = await res.json();
            if (res.ok) {
              const offset = lp!.steps.length - waiting.length;
              (data.execution?.results || []).forEach((r: any, i: number) => {
                const st: NodeStatus = r.skipped ? 'skipped' : r.proposal ? 'wait' : r.success === false ? 'fail' : 'ok';
                setN((n) => n.map((x) => (x.id === `step-${offset + i}` ? { ...x, status: st, ms: since() } : x)));
              });
              await runBrainData(data, lp!.text);
            }
          } catch { /* the owner can say it again */ }
        }
        setN((n) => (n.some((x) => x.kind === 'done') ? n : [...n, { id: 'done', kind: 'done', icon: '✓', label: T('finished'), status: 'ok', ms: since() }]));
        finalRef.current = 'done';
        setRobot('done');
      } else if (d.type === 'rejected') {
        setN((n) => n.map((x) => (x.kind === 'confirm' ? { ...x, status: 'fail', ms } : x)));
        setRobot('idle');
      } else if (d.type === 'steps-done') {
        if (!pendingRef.current) {
          setN((n) => (n.some((x) => x.kind === 'done') || n.some((x) => x.status === 'wait') ? n : [...n, { id: 'done', kind: 'done', icon: '✓', label: T('finished'), status: 'ok', ms }]));
          finalRef.current = 'done';
          setRobot('done');
        }
      } else if (d.type === 'owner-line') {
        // Gemini Live tool mode: the owner's words as Gemini hears them. A new turn starts fresh circles.
        const text = String(d.text || '');
        if (!turnOpen.current) {
          turnOpen.current = true;
          heardAt.current = d.at ?? performance.now();
          stageAt.current = {};
          setStages(undefined);
          if (!pendingRef.current) setN(() => [{ id: 'heard', kind: 'heard', icon: '👂', label: T('heard'), status: 'active', ms: null, detail: text }]);
          setNote('');
          finalRef.current = null;
          setRobot('listening');
        }
        setTranscript(text);
        if (d.final) {
          turnOpen.current = false;
          setN((n) => n.map((x) => (x.kind === 'heard' ? { ...x, status: 'ok', ms: x.ms ?? 0, detail: text } : x)));
          addLine('owner', text, String(d.lang || ''));
        }
      } else if (d.type === 'tool-start') {
        if (['nav_open', 'open_order', 'show_visual'].includes(String(d.name))) setPanelOpen(true);
        const sl = humanStepLabel(String(d.name), d.args || {}, false, language);
        const id = `tool-${++toolSeq.current}`;
        if (heardAt.current && !nodesRef.current.some((x) => x.kind === 'step')) recordLatency('first-step', ms);
        setN((n) => {
          let next = n.some((x) => x.kind === 'heard') ? n : [{ id: 'heard', kind: 'heard' as const, icon: '👂', label: T('heard'), status: 'ok' as NodeStatus, ms: 0, detail: String(d.heard || '') }, ...n];
          next = next.map((x) => (x.kind === 'heard' && x.status === 'active' ? { ...x, status: 'ok' as NodeStatus, ms } : x));
          if (!next.some((x) => x.kind === 'understood')) next = [...next, { id: 'understood', kind: 'understood' as const, icon: '🧠', label: T('understood'), status: 'ok' as NodeStatus, ms, detail: 'gemini-live tools' }];
          // a mid-sentence correction ("Ravi ka... nahi, Sharma ka"): the same tool again in this turn with other
          // arguments; the earlier step stays on screen, struck through
          const argsKey = JSON.stringify(d.args || {});
          next = next.map((x) => (x.kind === 'step' && x.tool === String(d.name) && JSON.stringify(x.args || {}) !== argsKey && !x.superseded && x.status !== 'wait' ? { ...x, superseded: true } : x));
          next = [...next, { id, kind: 'step' as const, icon: sl.icon, label: sl.label, status: 'active' as NodeStatus, ms: null, detail: `${d.name} ${JSON.stringify(d.args || {})}`, tool: String(d.name), args: d.args || {}, startMs: ms }];
          // at most 4 step circles (the plan limit): the oldest finished step makes room
          const steps = next.filter((x) => x.kind === 'step');
          if (steps.length > 4) next = next.filter((x) => x.id !== steps[0].id);
          return next;
        });
        setLastKind({ tools: [String(d.name)] });
        setRobot('thinking');
      } else if (d.type === 'tool-done') {
        const st: NodeStatus = d.proposal ? 'wait' : d.ok ? 'ok' : 'fail';
        setN((n) => {
          const last = [...n].reverse().find((x) => x.kind === 'step' && x.status === 'active');
          return last ? n.map((x) => (x.id === last.id ? { ...x, status: st, ms, found: d.say ? String(d.say) : x.found, label: st === 'ok' && x.tool ? humanStepLabel(x.tool, x.args, true, language).label : x.label, detail: `${x.detail || ''}${d.error ? ` — ${d.error}` : ''}` } : x)) : n;
        });
        if (d.say) setReply(String(d.say));
        if (!d.ok && !d.proposal && d.error) { finalRef.current = null; setRobot('error'); setNote(String(d.error)); }
      } else if (d.type === 'model-line') {
        setReply(String(d.text || ''));
        if (d.final) {
          addLine('zubaan', String(d.text || ''), String(d.lang || ''));
          if (!pendingRef.current && nodesRef.current.some((x) => x.kind === 'step') && !nodesRef.current.some((x) => x.status === 'active' || x.status === 'wait' || x.status === 'fail')) {
            setN((n) => (n.some((x) => x.kind === 'done') ? n : [...n, { id: 'done', kind: 'done', icon: '✓', label: T('finished'), status: 'ok', ms }]));
            finalRef.current = 'done';
            setRobot('done');
          }
        }
      } else if (d.type === 'language-guard') {
        setNote(L === 'en' ? 'Gemini began in English: cut, and the line is said in your reply language.' : 'Gemini ne English mein shuru kiya: roka, line aapki bhasha mein boli gayi.');
      } else if (d.type === 'number-guard') {
        setNote(L === 'en' ? 'A number was said differently: the line is repeated by the device voice.' : 'Ek number alag bola gaya: line device awaaz mein dobara.');
      } else if (d.type === 'stopped') {
        recordLatency('stop', Number(d.ms) || 0);
        setRobot('idle');
        setNote(`ruko: ${Math.round(Number(d.ms) || 0)} ms`);
      } else if (d.type === 'unclear') {
        setReply(T('unclearNoContext'));
        setRobot('waiting');
      } else if (d.type === 'error') {
        finalRef.current = 'error';
        setRobot('error');
        setReply(String(d.text || T('error')));
      }
    };
    window.addEventListener(COMMAND_EVENT, on);
    return () => window.removeEventListener(COMMAND_EVENT, on);
  }, [language, runBrainData]);

  // A read-back is waiting: the Pushti circle turns amber
  useEffect(() => {
    if (!pendingProposal) return;
    setN((n) => (n.some((x) => x.kind === 'confirm' && x.status === 'wait')
      ? n
      : [...n, { id: `confirm-${pendingProposal.id}`, kind: 'confirm', icon: '✋', label: T('confirm'), status: 'wait', ms: since(), detail: pendingProposal.readback_text }]));
    setRobot('waiting');
  }, [pendingProposal?.id]);

  // Robot follows the real session state
  useEffect(() => {
    if (sessionState === 'SPEAKING') setRobot('speaking');
    else if (sessionState === 'THINKING') setRobot('thinking');
    else if (pendingRef.current) setRobot('waiting');
    else if (sessionState === 'LISTENING') setRobot(finalRef.current || 'listening');
  }, [sessionState]);

  // The robot's glow follows the mic level (CSS variable, no re-render per frame)
  useEffect(() => {
    if (!micSource) return;
    return micSource.subscribeMicLevel((lvl) => { robotRef.current?.style.setProperty('--zc-mic', String(Math.min(1, Math.max(0, lvl)))); });
  }, [micSource]);

  // Pre-warm: voices, server config (and with it the Gemini connection on the server)
  useEffect(() => {
    try { window.speechSynthesis?.getVoices(); } catch { /* */ }
    void fetch('/api/config').catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onExit(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit]);

  const featureByName = (said: string) => [...COMMAND_FEATURES, ...COMMAND_ORBS].find((f) => f.names.includes(said) || f.label.hi.toLowerCase() === said || f.label.en.toLowerCase() === said);

  const handle = useCallback(async (text: string, hasPending: boolean): Promise<CommandReply> => {
    const said = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
    heardAt.current = performance.now();
    stageAt.current = {};
    setStages(undefined);
    finalRef.current = null;
    setTranscript(text);
    if (COMMAND_STOP.test(said)) { stopSpeech(); setRobot('idle'); return { handled: true, say: '' }; }
    if (COMMAND_EXIT.test(said)) { onExit(); return { handled: true, say: T('bye') }; }
    // a new command: fresh circles, starting with "Suna" (a reply to a pending write keeps the plan's circles)
    if (!hasPending) setN(() => [
      { id: 'heard', kind: 'heard', icon: '👂', label: T('heard'), status: 'ok', ms: 0, detail: text },
      { id: 'understood', kind: 'understood', icon: '🧠', label: T('understood'), status: 'active', ms: null },
    ]);
    setDetail(null);
    if (COMMAND_CAPABILITIES.test(said)) {
      setN((n) => n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok', ms: since() } : x)));
      const lines = [...COMMAND_FEATURES, ...COMMAND_ORBS].filter((f) => f.verdict === 'working').map((f) => `${f.label[L]}: ${f.line[L]}`);
      return { handled: true, say: `${T('capabilitiesIntro')} ${lines.join(' ')}` };
    }
    if (COMMAND_HOW_WORK.test(said)) {
      setN((n) => n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok', ms: since() } : x)));
      setView('brain');
      window.dispatchEvent(new CustomEvent(BRAIN_REPLAY_EVENT));
      return { handled: true, say: T('brainReplaySay') };
    }
    if (COMMAND_WHAT_IS.test(said)) {
      const last = [...nodesRef.current].reverse().find((x) => x.kind !== 'heard' && x.kind !== 'understood');
      return { handled: true, say: last ? T('nodeDetail', { label: last.label, ms: last.ms ?? 0 }) : T('noNode') };
    }
    const f = featureByName(said);
    if (f) {
      setN((n) => n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok', ms: since() } : x)));
      if (f.verdict !== 'working') return { handled: true, say: T('greyed', { label: f.label[L], reason: f.reason?.[L] || '' }) };
      navigateTo(f.screen);
      setN((n) => [...n, { id: 'step-0', kind: 'step', icon: f.icon, label: f.label[L], status: 'ok', ms: since() }]);
      return { handled: true, say: T('featureOpen', { label: f.label[L] }) };
    }
    if (hasPending) {
      setRobot('thinking');
      try {
        const res = await fetch('/api/command/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reply: text, owner_id: 1 }) });
        if (res.status !== 409) {
          const j = await res.json();
          setN((n) => n.map((x) => (x.kind === 'confirm' ? { ...x, detail: `${x.detail || ''} — ${j.label?.intent} ${j.label?.confidence} (${j.source})` } : x)));
          const dcs = j.decision || { action: 'ask_again', reason: 'unclear' };
          if (dcs.action === 'confirm') return { handled: false, forward: 'haan' };
          if (dcs.action === 'reject') return { handled: false, forward: 'nahi' };
          if (dcs.action === 'change') return { handled: false, forward: dcs.text };
          setRobot('waiting');
          return { handled: true, say: T(`askAgain_${dcs.reason}` as any) };
        }
      } catch { /* fall through to the existing flow */ }
    }
    setRobot('thinking');
    return { handled: false };
  }, [language, onExit, stopSpeech, navigateTo]);

  useEffect(() => { commandController.handle = handle; return () => { commandController.handle = null; }; }, [handle]);

  const suggestions = commandSuggestions(lastKind, language);
  const say = (t: string) => { window.dispatchEvent(new CustomEvent('zubaan:command-say', { detail: { text: t } })); };
  // while a write waits for the owner's answer the robot stays amber
  const shownRobot: RobotState = pendingProposal ? 'waiting' : robot;
  // the top bars fold (chevron, Ctrl+Shift+H, voice): this sub-header folds with them
  const topbarHidden = useTopbarHidden();
  // the orbit shows at most 4 circles (the latest); the timeline below lists every step with its time
  const orbit = nodes.slice(-4);
  const activeIdx = (() => { for (let i = orbit.length - 1; i >= 0; i--) if (orbit[i].status === 'active' || orbit[i].status === 'wait') return i; return orbit.length - 1; })();
  // 4 fixed slots on the diagonals: never two circles in one place, top and bottom stay free for the robot's label
  const SLOT = [-135, -45, 45, 135].map((d) => (d * Math.PI) / 180);
  const look: [number, number] = orbit.length && activeIdx >= 0 ? [Math.cos(SLOT[activeIdx]), Math.sin(SLOT[activeIdx])] : [0, 0];
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  // desktop: the result panel (about 35%) can be collapsed; the stage then takes the whole width
  const [panelOpen, setPanelOpen] = useState(true);
  // phone: the bottom sheet shows the Live Brain or the result screen
  const [view, setView] = useState<'brain' | 'result'>('result');
  useEffect(() => { document.documentElement.dataset.zcView = view; return () => { delete document.documentElement.dataset.zcView; }; }, [view]);
  const [allSteps, setAllSteps] = useState(false);
  // ring size follows the free stage size, so no circle is cut off (desktop, phone, help card open)
  const stageRef = useRef<HTMLElement | null>(null);
  const asideRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ rx: 250, ry: 210, scale: 1, small: false, w: 800, h: 400, robot: 260 });
  // phone: while step nodes show (above and below the robot), the robot shrinks so they fit the stage
  const robotNow = box.small && orbit.length > 0 ? Math.max(72, Math.min(box.robot, box.h - 2 * (40 + 22) - 24 - 24)) : box.robot;
  const featurePts = React.useMemo(() => ellipsePoints(COMMAND_FEATURES.length, box.rx, box.ry), [box.rx, box.ry]);
  // node width from the spacing along the orbit (neighbours never touch); phone: icon-only squares
  const nodeW = box.small ? 40 : Math.max(104, Math.min(136, Math.floor(Math.min(999, ...featurePts.flatMap((pt, i) => featurePts.filter((_, j) => j !== i && Math.abs(featurePts[j][1] - pt[1]) < 50).map((q) => Math.abs(q[0] - pt[0])))) - 10)));
  // the new-feature orbs (inner ring, around the robot). Idle: labelled discs left and right of the robot, kept inside
  // the outer ring. While plan steps show: small discs hugging the robot, clear of the step circles.
  const access = useAccess();
  const busy = orbit.length > 0;
  const orbSize = busy ? (box.small ? 28 : 34) : box.small ? 36 : 54;
  const orbOrder = [...COMMAND_ORBS.filter((o) => o.side === 'left'), ...COMMAND_ORBS.filter((o) => o.side === 'right')];
  const perSide = Math.max(1, Math.ceil(orbOrder.length / 2));
  const orbPts = React.useMemo(() => {
    // idle: an arc on each side of the robot (a slightly flattened circle, so the top and bottom orbs stay clear of
    // the outer ring); busy: a row above and below the robot (desktop) or two small columns beside it (phone), clear of the steps
    const spread = perSide <= 3 ? 38 : 52;
    const ang = Array.from({ length: perSide }, (_, i) => (perSide === 1 ? 0 : -spread + (2 * spread * i) / (perSide - 1)) * Math.PI / 180);
    const pts: Array<[number, number]> = [];
    const sides: Array<-1 | 1> = [-1, 1];
    for (const side of sides) {
      for (let i = 0; i < perSide; i++) {
        if (busy && box.small) {
          const col = i % 2; const row = Math.floor(i / 2); const rows = Math.ceil(perSide / 2); const gap = orbSize + 6;
          pts.push([side * (robotNow / 2 + orbSize / 2 + 6 + col * gap), (row - (rows - 1) / 2) * gap]);
        } else if (busy) {
          // the steps sit on the four diagonals, so the orbs take a short row above the robot and one below its label
          const gap = orbSize + 8;
          pts.push([(i - (perSide - 1) / 2) * gap, side < 0 ? -(robotNow / 2 + orbSize / 2 + 14) : robotNow / 2 + orbSize / 2 + 30]);
        } else {
          const R = robotNow / 2 + orbSize / 2 + (box.small ? 12 : 26);
          const maxX = Math.max(robotNow / 2 + orbSize / 2 + 4, box.rx - (box.small ? 20 : nodeW / 2) - orbSize / 2 - 10);
          pts.push([side * Math.min(Math.cos(ang[i]) * R, maxX), Math.sin(ang[i]) * R * (perSide <= 3 ? (box.small ? 0.9 : 1) : (box.small ? 0.92 : 0.86))]);
        }
      }
    }
    return pts;
  }, [busy, box.small, box.rx, robotNow, orbSize, nodeW, perSide]);
  const orbOn = (id: string) => ({ blindfold: access.blindfold, 'deaf-mode': access.deaf, 'sign-speak': access.signspeak, 'head-control': access.headcontrol, 'no-text': access.notext } as Record<string, boolean>)[id] || false;
  const ORB_TONE: Record<string, string> = { 'smart-cut': '#fbbf24', 'design-lock': '#fb7185', 'picture-bill': '#a78bfa', 'sign-speak': '#34d399', blindfold: '#f472b6', 'deaf-mode': '#60a5fa', 'head-control': '#22d3ee', 'no-text': '#fb923c' };
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      const small = width < 640;
      const half = small ? 34 : 44; // half a circle
      const ry = Math.max(70, Math.min(260, height / 2 - half - 4));
      const rx = Math.max(ry, Math.min(360, width / 2 - half - 4));
      // the robot: as big as the stage allows (label below it); on a phone, room is kept for the step circles at its sides
      // room under the robot for its label and the "say haan" chip; on a phone the idle features sit in rows above and below
      // the orbit: node half-sizes kept inside the stage; the robot fits inside the orbit with room for its state word
      const nodeH = small ? 40 : 44; const nodeW = small ? 40 : 132;
      const orx = Math.max(90, width / 2 - nodeW / 2 - 8); const ory = Math.max(80, height / 2 - nodeH / 2 - 6);
      const robot = Math.round(Math.max(96, Math.min(small ? 170 : 260, (ory - nodeH / 2 - 14) * 2 - 30, (orx - nodeW / 2 - 16) * 2)));
      setBox({ rx: orx, ry: ory, small, scale: 1, w: width, h: height, robot });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // App's module screen (.zc-panel, fixed) is laid exactly over the right column (desktop) or the bottom sheet (phone)
  useEffect(() => {
    const el = asideRef.current;
    const root = document.documentElement;
    const place = () => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      root.style.setProperty('--zc-panel-top', `${Math.ceil(r.top)}px`); // ceil: never a pixel over the memory above
      root.style.setProperty('--zc-panel-left', `${Math.round(r.left)}px`);
      root.style.setProperty('--zc-panel-width', `${Math.round(r.width)}px`);
      root.style.setProperty('--zc-panel-height', `${Math.floor(r.height - (Math.ceil(r.top) - r.top))}px`);
      root.dataset.zcSheet = sheet ? 'open' : 'closed';
      root.dataset.zcPanel = panelOpen ? 'open' : 'closed';
    };
    place();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    if (el && ro) { ro.observe(el); const wrap = el.parentElement?.querySelector('.zc-brain-wrap'); if (wrap) ro.observe(wrap); } // the slot moves when the Live Brain or memory above it grows
    window.addEventListener('resize', place);
    return () => { ro?.disconnect(); window.removeEventListener('resize', place); };
  }, [sheet, panelOpen]);
  useEffect(() => () => { delete document.documentElement.dataset.zcSheet; delete document.documentElement.dataset.zcPanel; }, []);
  // phone: when a step opens a screen, raise the sheet once so the result is seen (the owner can hide it again)
  const sheetFor = useRef('');
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    const opened = [...nodes].reverse().find((n) => n.kind === 'step' && n.status === 'ok' && /^(nav_|order_open|read_)/.test(n.tool || ''));
    if (opened && sheetFor.current !== `${heardAt.current}:${opened.id}`) { sheetFor.current = `${heardAt.current}:${opened.id}`; setSheet(true); setView('result'); }
  }, [nodes]);
  const ownerLast = [...lines].reverse().find((l) => l.who === 'owner');
  const zubaanLast = [...lines].reverse().find((l) => l.who === 'zubaan');
  const caption = lines.slice(-2);
  const tag = (l: { lang: string }) => (l.lang ? <span className="mr-2 font-mono text-xs uppercase text-white/50">{l.lang}</span> : null);

  const vnInput = useRef<HTMLInputElement>(null);
  const [vnMsg, setVnMsg] = useState('');
  const addNotes = async (files: File[]) => {
    const audio = files.filter((f) => /^audio\//.test(f.type) || /\.(ogg|opus|m4a|mp3|wav|webm|aac)$/i.test(f.name));
    if (!audio.length) return;
    setVnMsg(noteText(L === 'en' ? 'en' : 'hi', 'processing'));
    const err = await uploadVoiceNotes(audio, '');
    setVnMsg(err || (L === 'en' ? 'Voice note added: see Voice Note Orders.' : 'Voice note jud gaya: Voice Note Order dekhiye.'));
  };
  return (
    <div onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); void addNotes(Array.from(e.dataTransfer.files)); } }} className="zc-root fixed inset-x-0 bottom-0 top-[var(--z-top,4rem)] z-40 flex flex-col bg-[var(--z-bg,#0B0F14)] text-white" data-testid="command" data-robot={shownRobot}>
      {/* slim header: voice state lives only in the pill, the language only in the top-bar dropdown */}
      <header className={`${topbarHidden ? 'hidden' : 'flex'} items-center justify-end gap-2 border-b border-white/10 px-4 py-1.5 md:px-6`} data-testid="command-subheader">
        <h1 className="sr-only">{T('title')}</h1>
        {langs && <span className="sr-only" data-testid="command-langs">{formatLangTag(langs)}</span>}
        <span className="sr-only" data-testid="command-engine">{earMode === 'live' ? 'gemini live · tools' : earMode === 'browser' ? 'offline · browser voice' : earMode === 'connecting' ? 'connecting…' : 'voice off'}</span>
        {vnMsg && <span className="text-xs text-zinc-400" data-testid="cm-voice-note-msg">{vnMsg}</span>}
        <button type="button" data-voice="cm-drop-voice-note" data-testid="cm-drop-voice-note" className="zc-ghost" onClick={() => vnInput.current?.click()}>{L === 'en' ? 'Voice note' : 'वॉइस नोट'}</button>
        <input ref={vnInput} data-voice="cm-voice-note-file" type="file" multiple accept={VOICE_NOTE_ACCEPT} className="hidden" onChange={(e) => { const fs2 = Array.from(e.target.files || []); e.target.value = ''; void addNotes(fs2); }} />
        <button type="button" data-voice="cmd-panel-toggle" data-testid="command-panel-toggle" onClick={() => setPanelOpen((o) => !o)} aria-pressed={panelOpen} className="zc-panel-toggle zc-ghost">
          <Icon name="layers" size={16} />{panelOpen ? (L === 'en' ? 'Hide panel' : 'पैनल छुपाओ') : (L === 'en' ? 'Show panel' : 'पैनल दिखाओ')}
        </button>
        <button type="button" data-voice="cmd-sheet" data-testid="command-sheet-toggle" onClick={() => setSheet((x) => !x)} className="zc-sheet-toggle zc-ghost"><Icon name="monitor" size={16} />{sheet ? (L === 'en' ? 'Hide screen' : 'स्क्रीन छुपाओ') : (L === 'en' ? 'Show screen' : 'स्क्रीन दिखाओ')}</button>
        <button type="button" data-voice="cmd-transcript-open" data-testid="command-transcript-open" onClick={() => setDrawer(true)} className="zc-ghost"><Icon name="list" size={16} />{T('transcriptBtn')}</button>
        <button type="button" data-voice="cmd-exit" onClick={onExit} className="zc-ghost"><Icon name="arrowLeft" size={16} />{T('exit')}</button>
      </header>

      <div className="zc-body flex min-h-0 flex-1">
        <div className={`zc-left flex min-w-0 flex-1 flex-col ${panelOpen ? 'lg:w-[65%] lg:flex-none' : ''}`}>
          <section ref={stageRef} className="zc-stage relative flex min-h-0 flex-1 items-center justify-center overflow-hidden" data-testid="command-stage">
            {/* the orbit: every feature as a diagram node (line icon + UPPERCASE label), dashed connectors to the robot.
                While a command runs, the feature nodes dim and the plan's steps (max 4) come forward with 01-04 chips. */}
            <svg className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible" width="1" height="1" aria-hidden="true">
              {COMMAND_FEATURES.map((f, i) => <line key={f.id} x1="0" y1="0" x2={featurePts[i][0]} y2={featurePts[i][1]} className={`zc-conn ${orbit.length ? 'zc-dim' : ''}`} />)}
            </svg>
            {COMMAND_FEATURES.map((f, i) => {
              const [fx, fy] = featurePts[i];
              const ready = f.verdict === 'working';
              return (
                <button key={f.id} type="button" data-voice="cmd-feature" data-testid="cmd-feature" data-feature={f.id} data-verdict={f.verdict}
                  onClick={() => setDetail(f)} title={ready ? f.line[L] : `${f.label[L]}: ${L === 'en' ? 'in progress' : 'अभी तैयार नहीं'}`} aria-label={f.label[L]}
                  tabIndex={orbit.length ? -1 : 0}
                  style={{ transform: `translate(${fx}px, ${fy}px)`, width: nodeW, height: box.small ? 40 : 44, marginLeft: -nodeW / 2, marginTop: box.small ? -20 : -22 }}
                  className={`zc-dnode absolute left-1/2 top-1/2 ${ready ? '' : 'zc-dnode-wip'} ${orbit.length ? 'zc-dim' : ''}`}>
                  <Icon name={f.id === 'customer-link' ? 'link2' : f.id === 'ledger' ? 'notebook' : f.screen || f.id} size={box.small ? 18 : 16} />
                  {!box.small && <span className="zc-dlabel">{f.label[L]}</span>}
                  {box.small && <span className="sr-only">{f.label[L]}</span>}
                  {!ready && !box.small && <span className="zc-wip">{L === 'en' ? 'IN PROGRESS' : 'जारी'}</span>}
                </button>
              );
            })}
            {/* the new features (Smart Cut, Design Lock, Picture Bill, Sign Speak, Blindfold, Deaf Mode, Head Control, No-Text): glowing
                orbs right around the robot. A tap (or saying the name) opens the screen in the panel. */}
            {!busy && (
              <svg className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible" width="1" height="1" aria-hidden="true">
                {orbOrder.map((o, i) => <line key={o.id} x1={Math.sign(orbPts[i][0]) * robotNow * 0.36} y1={orbPts[i][1] * 0.5} x2={orbPts[i][0]} y2={orbPts[i][1]} className="zc-orb-link" />)}
              </svg>
            )}
            {orbOrder.map((o, i) => {
              const [ox, oy] = orbPts[i];
              return (
                <button key={o.id} type="button" data-voice="cmd-orb" data-testid="cmd-orb" data-orb={o.id} data-layout={busy ? 'busy' : 'idle'}
                  onClick={() => { navigateTo(o.screen); setDetail(o); setPanelOpen(true); setSheet(true); setView('result'); }}
                  title={`${o.label[L]}: ${o.line[L]}`} aria-label={o.label[L]}
                  style={{ transform: `translate(${ox}px, ${oy}px)`, width: busy || box.small ? orbSize : 96, marginLeft: -(busy || box.small ? orbSize : 96) / 2, marginTop: -orbSize / 2, ['--orb-size' as any]: `${orbSize}px` }}
                  className={`zc-orb absolute left-1/2 top-1/2 ${orbOn(o.id) ? 'zc-orb-on' : ''}`}>
                  <span className="zc-orb-disc" style={{ ['--orb' as any]: ORB_TONE[o.id] || '#2dd4bf' }}>
                    <Icon name={o.id} size={busy ? 15 : box.small ? 17 : 22} />
                    {!busy && !box.small && <span className="zc-orb-new">{orbOn(o.id) ? 'ON' : 'NEW'}</span>}
                  </span>
                  {!busy && !box.small && <span className="zc-orb-label">{o.label[L]}</span>}
                </button>
              );
            })}
            {orbit.map((n, i) => {
              const sw = box.small ? 120 : 176; const sh = box.small ? 40 : 52;
              const x = Math.sign(Math.cos(SLOT[i])) * (box.small ? sw / 2 + 6 : Math.min(box.w / 2 - sw / 2 - 6, robotNow / 2 + sw / 2 + 18));
              const y = Math.sign(Math.sin(SLOT[i])) * (box.small ? robotNow / 2 + sh / 2 + 22 : Math.min(box.h / 2 - sh / 2 - 6, Math.max(sh / 2 + 10, robotNow * 0.34)));
              const active = i === activeIdx && (n.status === 'active' || n.status === 'wait');
              return (
                <React.Fragment key={n.id}>
                  <svg className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible" width="1" height="1" aria-hidden="true">
                    <line x1="0" y1="0" x2={x} y2={y} className={`zc-link zc-${n.status}`} />
                    {active && <line x1="0" y1="0" x2={x} y2={y} className="zc-flow" />}
                    {shownRobot === 'done' && n.status === 'ok' && (
                      <circle r="3" cx="0" cy="0" className="zc-back" data-testid="robot-back-light"
                        style={{ ['--bx' as any]: `${Math.round(x)}px`, ['--by' as any]: `${Math.round(y)}px`, animationDelay: `${(i * 0.12).toFixed(2)}s` }} />
                    )}
                  </svg>
                  <button type="button" data-voice="cmd-orbit" data-testid="cmd-orbit" data-kind={n.kind} data-status={n.status} onClick={() => setDetail(n)}
                    style={{ transform: `translate(${x}px, ${y}px)`, width: sw, height: sh, marginLeft: -sw / 2, marginTop: -sh / 2 }}
                    className={`zc-node zc-snode zc-${n.status} absolute left-1/2 top-1/2`}>
                    <span className="zc-chip-num">{String(i + 1).padStart(2, '0')}</span>
                    <Icon name={n.icon} size={16} />
                    <span className="zc-dlabel">{n.label}</span>
                    {n.status === 'ok' && <Icon name="check" size={14} className="text-teal-300" />}
                  </button>
                  {active && !box.small && (
                    <div className="zc-annot pointer-events-none absolute left-1/2 top-1/2" style={{ transform: `translate(${x - sw / 2 + 6}px, ${y > 0 ? y + sh / 2 + 4 : y - sh / 2 - 30}px)` }} data-testid="command-annotation" data-side={y > 0 ? 'below' : 'above'}>
                      <svg width="40" height="30" viewBox="0 0 40 30" className={y > 0 ? '-scale-y-100' : ''} aria-hidden="true"><path d="M2 4 C 18 4, 30 10, 36 24" fill="none" stroke="#FF5D22" strokeWidth="1.5" /><path d="M30 22 L36 26 L37 19" fill="none" stroke="#FF5D22" strokeWidth="1.5" /></svg>
                      <span className="zc-annot-label" style={{ left: 42, top: y > 0 ? 18 : 4 }}>{n.status === 'wait' ? (L === 'en' ? 'Waiting for your yes' : 'आपकी हाँ का इंतज़ार') : n.label}</span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
            <div ref={robotRef} className="relative z-10 flex flex-col items-center">
              <Robot state={shownRobot} label={shownRobot === 'listening' ? '' : T(shownRobot)} look={look} size={robotNow} />
              {pendingProposal && <span className="mt-2 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1 font-mono text-xs uppercase tracking-[0.12em] text-amber-200" data-testid="command-say-haan">{L === 'en' ? 'Say "yes" to save' : '"हाँ" बोलिए, तब सेव होगा'}</span>}
              {note && <span className="mt-2 max-w-sm text-center text-sm text-white/60" data-testid="command-note">{note}</span>}
              {langs && earMode !== 'live' && !['hi', 'en', 'kn', 'mr'].includes(langs.reply) && (
                <span className="mt-2 max-w-sm rounded bg-amber-500/15 px-3 py-1 text-center text-sm text-amber-200" data-testid="command-no-voice">voice not available for {liveCmdLang(langs.reply)?.name || langs.reply} — replies are shown as text</span>
              )}
            </div>
            {detail && (
              <div className="absolute bottom-3 left-1/2 z-20 w-[min(92%,32rem)] -translate-x-1/2 rounded-xl border border-white/15 bg-black/85 p-4 text-base" data-testid="command-detail">
                {'kind' in detail
                  ? <p><b>{detail.label}</b> — {detail.ms ?? 0} ms{detail.found ? <><br /><span className="text-sm text-white/70">{detail.found}</span></> : null}</p>
                  : <p className="flex flex-wrap items-center gap-2"><Icon name={detail.screen || detail.id} size={16} /><b>{detail.label[L]}</b> — {detail.line[L]}{detail.reason ? <><br /><span className="text-sm text-amber-300">{detail.reason[L]}</span></> : null}</p>}
                <button type="button" data-voice="cmd-detail-close" onClick={() => setDetail(null)} className="zc-ghost mt-2" aria-label="Close"><Icon name="x" size={14} /></button>
              </div>
            )}
          </section>

          {/* "What I'm doing": one card per real step. DOM order stays chronological; CSS order shows the newest first.
              At most 6 (2 on a phone) are shown; older ones fold into "+N earlier". */}
          {nodes.length > 0 && (() => {
            const max = box.small ? 2 : 6;
            const hidden = allSteps ? 0 : Math.max(0, nodes.length - max);
            const chip = (st: NodeStatus) => st === 'ok' ? (L === 'en' ? 'done' : 'हो गया') : st === 'fail' ? (L === 'en' ? 'failed' : 'नहीं हुआ') : st === 'wait' ? (L === 'en' ? 'waiting for your yes' : '"हाँ" का इंतज़ार') : st === 'skipped' ? (L === 'en' ? 'cancelled' : 'रद्द') : (L === 'en' ? 'running' : 'चल रहा है');
            return (
              <section className="zc-steps border-t border-white/10 px-4 py-2 md:px-6" data-testid="command-steps" aria-label={L === 'en' ? "What I'm doing" : 'मैं क्या कर रही हूँ'}>
                <div className="mb-1 flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-white/70">{L === 'en' ? "What I'm doing" : 'मैं क्या कर रही हूँ'}</h2>
                  {(hidden > 0 || allSteps) && nodes.length > max && (
                    <button type="button" data-voice="cmd-steps-more" data-testid="command-steps-more" onClick={() => setAllSteps((a) => !a)} className="text-xs text-teal-200 underline">
                      {allSteps ? (L === 'en' ? 'Show fewer' : 'कम दिखाओ') : (L === 'en' ? `+${hidden} earlier` : `+${hidden} पहले के`)}
                    </button>
                  )}
                </div>
                <ol className={`zc-step-grid grid gap-2 ${box.small ? 'grid-cols-1' : 'grid-cols-2 xl:grid-cols-3'}`} data-testid="command-timeline">
                  {nodes.map((n, i) => (
                    <li key={n.id} style={{ order: nodes.length - i }} className={i < hidden ? 'hidden' : ''}>
                      <button type="button" data-voice="cmd-node" data-testid="cmd-node" data-kind={n.kind} data-status={n.status} onClick={() => setDetail(n)}
                        data-superseded={n.superseded ? '1' : undefined}
                        className={`zc-step zc-${n.status} flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left ${n.status === 'skipped' || n.superseded ? 'line-through opacity-60' : ''}`}>
                        <Icon name={n.icon} size={18} className="mt-0.5 text-white/80" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{n.label}</span>
                          {n.found && <code className="mt-0.5 block truncate font-mono text-xs text-teal-100/90" data-testid="cmd-node-found">{n.found}</code>}
                        </span>
                        <span className="flex flex-col items-end gap-0.5">
                          <span className={`zc-chip zc-chip-${n.status} rounded-full px-2 py-0.5 text-[11px]`} data-testid="cmd-node-state">{chip(n.status)}</span>
                          <span className="font-mono text-[11px] text-white/60">{n.ms != null ? `${((n.startMs != null ? n.ms - n.startMs : n.ms) / 1000).toFixed(1)} s` : '…'}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            );
          })()}

          <div className="zc-help px-4 pt-2 md:px-6"><HelpCard screen="command" language={language} startClosed /></div>

          {/* caption strip above the pill: the last two lines; the owner muted, Zubaan bright; older lines fade */}
          <div className="zc-caption px-4 pt-2 md:px-6" data-testid="command-caption" aria-live="polite">
            <p className="sr-only">
              <span data-testid="command-transcript">{transcript || ownerLast?.text || ''}</span>
              <span data-testid="command-reply">{reply || zubaanLast?.text || ''}</span>
            </p>
            {caption.length === 0 && !transcript && !reply
              ? <p className="text-base text-white/50">{T('idle')}</p>
              : (caption.length ? caption : [{ who: 'owner' as const, text: transcript, lang: '' }, { who: 'zubaan' as const, text: reply, lang: '' }].filter((l) => l.text)).map((l, i, a) => (
                <p key={i} className={`zc-cap line-clamp-2 break-words text-base md:text-lg ${l.who === 'owner' ? 'text-white/60' : 'text-white'} ${i < a.length - 1 ? 'opacity-70' : ''}`}>
                  {tag(l)}{l.text}
                </p>
              ))}
          </div>
        </div>
        {/* right panel (65/35, collapsible): App's own module screen is laid over this box; on a phone it is a bottom sheet */}
        <aside className={`zc-aside ${sheet ? 'zc-aside-open' : ''} ${panelOpen ? '' : 'zc-aside-closed'}`} data-view={view}>
          <div className="zc-view-toggle" role="tablist">
            <button type="button" role="tab" aria-selected={view === 'brain'} data-voice="cmd-view-brain" data-testid="cmd-view-brain" onClick={() => setView('brain')} className="zc-ghost zc-ghost-sm"><Icon name="cpu" size={12} />{T('viewBrain')}</button>
            <button type="button" role="tab" aria-selected={view === 'result'} data-voice="cmd-view-result" data-testid="cmd-view-result" onClick={() => setView('result')} className="zc-ghost zc-ghost-sm"><Icon name="monitor" size={12} />{T('viewResult')}</button>
          </div>
          <div className="zc-brain-wrap"><LiveBrain nodes={nodes} earMode={earMode} waiting={Boolean(pendingProposal)} language={language} stages={stages} />{visual && visual.topic !== 'memory' && <VisualCard visual={visual} language={language} onClose={() => setVisual(null)} />}<MemoryCard language={language} /></div>
          <div ref={asideRef} id={panelHostId} className="zc-slot" aria-hidden="true" />
        </aside>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-[60] flex justify-end bg-black/50" data-testid="command-drawer" onClick={() => setDrawer(false)}>
          <div className="flex h-full w-[min(100%,28rem)] flex-col border-l border-white/10 bg-[var(--z-surface,#121821)] p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{T('transcript')}</h2>
              <button type="button" data-voice="cmd-transcript-close" onClick={() => setDrawer(false)} className="z-btn z-btn-ghost z-btn-sm">✕</button>
            </div>
            <ul className="flex-1 space-y-2 overflow-y-auto text-base" data-testid="command-lines">
              {lines.length === 0 && <li className="text-white/50">…</li>}
              {lines.map((l, i) => (
                <li key={i} className={l.who === 'owner' ? 'text-white/70' : 'text-white'}>
                  <span className={`mr-2 font-mono text-xs uppercase ${l.who === 'owner' ? 'text-white/50' : 'text-teal-300'}`}>{l.who === 'owner' ? (L === 'en' ? 'you' : 'aap') : 'zubaan'}{l.lang ? ` · ${l.lang}` : ''} · {new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  {l.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

/** n points on an ellipse at equal arc length (equal angles bunch up at the ends of a flat ellipse); starts at the top. */
function ellipsePoints(n: number, rx: number, ry: number): Array<[number, number]> {
  const S = 360; const pts: Array<[number, number]> = []; const len: number[] = [0];
  for (let i = 0; i <= S; i++) { const a = (i / S) * Math.PI * 2 - Math.PI / 2; pts.push([Math.cos(a) * rx, Math.sin(a) * ry]); if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
  const total = len[S]; const out: Array<[number, number]> = []; let j = 0;
  for (let k = 0; k < n; k++) { const target = (k / n) * total; while (j < S && len[j + 1] < target) j++; out.push(pts[j]); }
  return out;
}

/** The robot: a clean geometric drawing (rounded-square head, dark visor with pill eyes, thin antenna, two dashed orbit
 *  rings, a soft glow only in the state colour). States come from real events; eyes glance toward the active step;
 *  the outer ring follows the real mic level (--zc-mic). CSS in index.css, prefers-reduced-motion respected. */
const Robot: React.FC<{ state: RobotState; label: string; look: [number, number]; size?: number }> = ({ state, label, look, size = 180 }) => (
  <div className={`zc-robot zc-robot-${state} relative z-10 flex flex-col items-center`} data-testid="command-robot" data-state={state}>
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <defs>
        <radialGradient id="zc-glow" cx="50%" cy="50%" r="50%"><stop offset="0%" className="zc-glow-in" /><stop offset="100%" stopOpacity="0" className="zc-glow-out" /></radialGradient>
      </defs>
      <circle className="zc-halo" cx="60" cy="60" r="58" fill="url(#zc-glow)" />
      <circle className="zc-ring zc-ring-outer" cx="60" cy="60" r="56" fill="none" strokeWidth="1" strokeDasharray="3 5" />
      <circle className="zc-ring zc-ring-inner" cx="60" cy="60" r="48" fill="none" strokeWidth="1" strokeDasharray="2 6" />
      {/* done: one teal ripple out of the ring (not drawn with reduced motion) */}
      <circle className="zc-ripple" cx="60" cy="60" r="48" fill="none" strokeWidth="1.5" data-testid="robot-ripple" />
      <g className="zc-orbit"><circle cx="60" cy="12" r="2.2" className="zc-orbit-dot" /></g>
      <g className="zc-shake">
        <line x1="60" y1="33" x2="60" y2="24" className="zc-line" strokeWidth="1.5" />
        <circle cx="60" cy="22" r="2.4" className="zc-antenna" />
        <rect x="34" y="33" width="52" height="48" rx="12" className="zc-head" strokeWidth="1.5" />
        <rect x="40" y="44" width="40" height="22" rx="6" className="zc-visor" />
        <g className="zc-eyes" style={{ transform: `translate(${(look[0] * 3).toFixed(1)}px, ${(look[1] * 2).toFixed(1)}px)` }}>
          <rect x="47" y="51" width="7" height="9" rx="3.5" className="zc-eye" />
          <rect x="66" y="51" width="7" height="9" rx="3.5" className="zc-eye" />
        </g>
        <rect x="52" y="72" width="16" height="1.6" rx="0.8" className="zc-mouth" />
        {/* done: happy arcs for the eyes (~1 s), then the normal eyes return; reduced motion: the arcs, held */}
        <g className="zc-happy" data-testid="robot-happy">
          <path d="M46.5 58 q4 -6.5 8 0" fill="none" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M65.5 58 q4 -6.5 8 0" fill="none" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      </g>
    </svg>
    <span className="mt-1 min-h-[1rem] font-mono text-xs uppercase tracking-[0.18em] text-white/80" data-testid="command-robot-label">{label}</span>
  </div>
);
