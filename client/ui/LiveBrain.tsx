// client/ui/LiveBrain.tsx — the compact "Live Brain" card at the top of the Command Center's right column.
// Six boxes: You → Gemini Live → Plan check → Tool → Database → Screen. A box lights ONLY from the real step events
// CommandMode already receives (heard, understood, tool start/done, proposal, confirmed, done); nothing is timed or faked.
// Times are the real ms since the owner's words. PAUSE freezes the card (not the voice). Replay plays the LAST real run
// back with its recorded timings. Never shows model reasoning: only the tool name, its state and the model tag.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { commandText, type CommandKey } from '@zubaan/shared';
import { Icon } from './Icon.js';

/** Real stage times of the current turn, in ms since the owner's speech ended (CommandMode, from liveVoice + App). */
export interface StageMs { transcript?: number; toolCall?: number; check?: number; exec?: number; serverDone?: number; uiRendered?: number; firstAudio?: number }

export interface BrainNode { id: string; kind: 'heard' | 'understood' | 'step' | 'confirm' | 'done'; status: 'active' | 'ok' | 'wait' | 'fail' | 'skipped'; ms: number | null; tool?: string; detail?: string; label?: string; startMs?: number }
type S = 'idle' | 'active' | 'ok' | 'wait' | 'fail';
interface Box { key: 'you' | 'model' | 'check' | 'tool' | 'db' | 'screen'; icon: string; label: string; s: S; ms: number | null; sub?: string }

export const BRAIN_REPLAY_EVENT = 'zubaan:brain-replay';

const NO_DATA = /^(nav_|ui_|show_visual|end_session|set_language|read_screen|help_)/;
const SCREEN = /^(nav_|open_order|order_open|show_visual|ui_)/;

function derive(nodes: BrainNode[], earMode: string | undefined, waiting: boolean, T: (k: CommandKey) => string, st?: StageMs) {
  const heard = nodes.find((n) => n.kind === 'heard');
  const und = nodes.find((n) => n.kind === 'understood');
  const steps = nodes.filter((n) => n.kind === 'step');
  const last = steps[steps.length - 1];
  const confirm = nodes.find((n) => n.kind === 'confirm');
  const done = nodes.find((n) => n.kind === 'done');
  const m = (st?: string): S => (st === 'active' ? 'active' : st === 'ok' || st === 'skipped' ? 'ok' : st === 'wait' ? 'wait' : st === 'fail' ? 'fail' : 'idle');
  const model = und?.detail || (earMode === 'live' ? 'gemini-live tools' : '');
  const modelLabel = earMode === 'live' || /gemini/i.test(model) ? T('brainModel') : /classic|rules/i.test(model) ? T('brainRules') : T('brainPlanner');
  const anyWait = waiting || steps.some((x) => x.status === 'wait') || confirm?.status === 'wait';
  const saved = confirm?.status === 'ok';
  const dataSteps = steps.filter((x) => x.tool && !NO_DATA.test(x.tool));
  const screenStep = [...steps].reverse().find((x) => x.tool && SCREEN.test(x.tool) && x.status === 'ok');
  const firstStep = steps[0];
  const boxes: Box[] = [
    { key: 'you', icon: 'user', label: T('brainYou'), s: heard ? m(heard.status) : 'idle', ms: heard ? heard.ms ?? 0 : null },
    { key: 'model', icon: 'sparkle', label: modelLabel, s: und ? m(und.status) : heard?.status === 'ok' ? 'active' : 'idle', ms: und?.ms ?? null, sub: model },
    { key: 'check', icon: 'shield', label: T('brainCheck'), s: !firstStep ? 'idle' : steps.some((x) => x.status === 'fail') ? 'fail' : anyWait ? 'wait' : steps.every((x) => x.status === 'active') ? 'active' : 'ok', ms: firstStep ? firstStep.startMs ?? firstStep.ms : null },
    { key: 'tool', icon: 'cpu', label: T('brainTool'), s: last ? (last.status === 'wait' ? 'ok' : m(last.status)) : 'idle', ms: last?.ms ?? null, sub: last?.label },
    { key: 'db', icon: 'database', label: T('brainDb'), s: saved ? 'ok' : anyWait ? 'wait' : dataSteps.length ? m(dataSteps[dataSteps.length - 1].status) : 'idle', ms: saved ? confirm?.ms ?? null : dataSteps.length ? dataSteps[dataSteps.length - 1].ms : null },
    { key: 'screen', icon: 'monitor', label: T('brainScreen'), s: screenStep || done ? 'ok' : 'idle', ms: screenStep?.ms ?? done?.ms ?? null },
  ];
  // the real per-stage times, when this turn has them: each box shows its OWN stage (never one shared time)
  if (st) {
    const set = (k: Box['key'], v: number | undefined) => { const b = boxes.find((x) => x.key === k); if (b && v != null && b.s !== 'idle') b.ms = v; };
    set('you', st.transcript); set('model', st.toolCall); set('check', st.check); set('tool', st.exec); set('db', st.serverDone); set('screen', st.uiRendered);
  }
  const chips: Array<{ n: string; label: string; s: S; k?: string }> = [
    { n: '01', label: T('chipHeard'), s: boxes[0].s },
    { n: '02', label: T('chipUnderstood'), s: boxes[1].s },
    { n: '03', label: T('chipChecked'), s: boxes[2].s },
    { n: '04', label: T('chipRan'), s: boxes[3].s },
    { n: '05', k: saved ? 'saved' : anyWait ? 'wait' : 'done', label: saved ? T('chipSaved') : anyWait ? T('chipWait') : T('chipDone'), s: saved || done ? 'ok' : anyWait ? 'wait' : 'idle' },
  ];
  const insight: CommandKey = steps.some((x) => x.status === 'fail') ? 'insightFail' : anyWait ? 'insightWait' : saved ? 'insightSaved'
    : dataSteps.some((x) => x.status === 'ok') ? 'insightRead' : screenStep ? 'insightNav' : 'insightIdle';
  // the "now" box: the furthest box that is active or waiting; else the last lit one
  let now = -1;
  boxes.forEach((b, i) => { if (b.s === 'active' || b.s === 'wait') now = i; });
  if (now < 0) boxes.forEach((b, i) => { if (b.s !== 'idle') now = i; });
  const note = last ? `${last.label || ''}` : heard ? (heard.detail || '') : '';
  // memory took part: a memory tool ran, or a name was matched through the owner's nicknames
  const memory = steps.some((x) => /^memory_/.test(String(x.tool || '')) || (x.tool === 'resolve_reference' && /alias|nickname|doosra/i.test(String(x.detail || ''))));
  // the line under the boxes names the engine in plain words (never an internal detail string)
  const engine = earMode === 'live' || /gemini/i.test(model) ? 'Gemini Live' : model ? modelLabel : '';
  return { boxes, chips, insight, now, note, model: engine, anyWait, memory };
}

interface Props { nodes: BrainNode[]; earMode?: string; waiting: boolean; language: string; stages?: StageMs }

export const LiveBrain: React.FC<Props> = ({ nodes, earMode, waiting, language, stages }) => {
  const T = (k: CommandKey) => commandText(language, k);
  const [open, setOpen] = useState(true);
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<BrainNode[] | null>(null);
  const lastRun = useRef<BrainNode[]>([]);
  const nodesNow = useRef(nodes);
  nodesNow.current = nodes;
  const [replay, setReplay] = useState<BrainNode[] | null>(null);
  // keep the last finished run for "show me how you work"
  useEffect(() => { if (nodes.some((n) => n.kind === 'done' || n.kind === 'confirm' || n.status === 'fail') && nodes.some((n) => n.kind === 'step')) lastRun.current = nodes; }, [nodes]);
  // a new live run stops a replay at once (the live steps are never hidden behind an old run)
  const replayTimers = useRef<number[]>([]);
  const nodesAtReplay = useRef<BrainNode[] | null>(null);
  useEffect(() => {
    if (replayTimers.current.length && nodesAtReplay.current && nodes !== nodesAtReplay.current) {
      replayTimers.current.forEach((t) => window.clearTimeout(t)); replayTimers.current = []; nodesAtReplay.current = null; setReplay(null);
    }
  }, [nodes]);
  // replay: the recorded nodes appear again in their real order; each one waits its recorded gap (shown at least 350 ms)
  useEffect(() => {
    const go = () => {
      const run = lastRun.current;
      if (!run.length) { setReplay([]); window.setTimeout(() => setReplay(null), 2500); return; }
      setPaused(false); setFrozen(null); setOpen(true);
      replayTimers.current.forEach((t) => window.clearTimeout(t));
      const timers: number[] = [];
      replayTimers.current = timers; nodesAtReplay.current = nodesNow.current;
      let t = 0; let prevMs = 0;
      run.forEach((n, i) => {
        const gap = Math.max(350, Math.min(1500, (n.ms ?? prevMs) - prevMs));
        prevMs = n.ms ?? prevMs; t += gap;
        timers.push(window.setTimeout(() => setReplay(run.slice(0, i + 1).map((x, j) => (j === i && x.status !== 'fail' && x.status !== 'wait' ? { ...x, status: 'active' } : x))), t));
      });
      timers.push(window.setTimeout(() => setReplay(run), t + 400));
      timers.push(window.setTimeout(() => { setReplay(null); replayTimers.current = []; nodesAtReplay.current = null; }, t + 3500));
    };
    window.addEventListener(BRAIN_REPLAY_EVENT, go);
    return () => window.removeEventListener(BRAIN_REPLAY_EVENT, go);
  }, []);
  const shown = frozen || replay || nodes;
  const liveStages = frozen || replay ? undefined : stages;
  const d = useMemo(() => derive(shown, earMode, replay ? false : waiting, T, liveStages), [shown, earMode, waiting, language, replay, liveStages]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = (ms: number | null) => (ms == null ? '' : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
  const nowChip = [...d.chips].reverse().find((c) => c.s === 'active' || c.s === 'wait') || [...d.chips].reverse().find((c) => c.s !== 'idle');

  // diagram: two rows, snake order (top: You → model → check; bottom: Screen ← DB ← Tool)
  const W = 300; const H = 126; const bw = 84; const bh = 40;
  const pos = [[50, 26], [150, 26], [250, 26], [250, 86], [150, 86], [50, 86]];
  return (
    <section className={`zc-brain ${paused ? 'zc-brain-paused' : ''}`} data-testid="live-brain" data-open={open ? '1' : '0'} data-replay={replay ? '1' : '0'} aria-label={T('brainTitle')}>
      <header className="zc-brain-head">
        <span className="zc-brain-title"><Icon name="cpu" size={14} />{T('brainTitle')}</span>
        {!open && nowChip && <span className="zc-brain-one" data-testid="live-brain-line">{nowChip.n} {nowChip.label}{d.boxes[d.now]?.ms != null ? ` · ${fmt(d.boxes[d.now].ms)}` : ''}</span>}
        {replay && <span className="zc-brain-replay">{replay.length ? T('brainReplaying') : T('brainNoRun')}</span>}
        <span className="ml-auto flex items-center gap-1">
          <button type="button" className="zc-ghost zc-ghost-sm" data-voice="brain-replay" data-testid="brain-replay" onClick={() => window.dispatchEvent(new CustomEvent(BRAIN_REPLAY_EVENT))} title={T('brainReplay')}><Icon name="play" size={12} />{T('brainReplay')}</button>
          <button type="button" className="zc-ghost zc-ghost-sm" data-voice="brain-pause" data-testid="brain-pause" aria-pressed={paused} onClick={() => { setFrozen(paused ? null : (replay || nodes)); setPaused(!paused); }} title={paused ? T('brainResume') : T('brainPause')}><Icon name={paused ? 'play' : 'pause'} size={12} />{paused ? T('brainResume') : T('brainPause')}</button>
          <button type="button" className="zc-ghost zc-ghost-sm" data-voice="brain-toggle" data-testid="brain-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={open ? T('brainCollapse') : T('brainExpand')}><Icon name={open ? 'x' : 'layers'} size={12} /><span className="sr-only">{open ? T('brainCollapse') : T('brainExpand')}</span></button>
        </span>
      </header>
      {open && (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="zc-brain-svg" role="img" aria-label={d.boxes.map((b) => `${b.label}: ${b.s}`).join(', ')}>
            {pos.slice(0, -1).map((p, i) => {
              const q = pos[i + 1];
              const lit = d.boxes[i + 1].s !== 'idle';
              const x1 = p[0] + (q[0] > p[0] ? bw / 2 : q[0] < p[0] ? -bw / 2 : 0); const x2 = q[0] + (q[0] > p[0] ? -bw / 2 : q[0] < p[0] ? bw / 2 : 0);
              const y1 = p[1] + (q[1] > p[1] ? bh / 2 : 0); const y2 = q[1] - (q[1] > p[1] ? bh / 2 : 0);
              return (
                <g key={i}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} className={`zc-bl ${lit ? 'zc-bl-on' : ''}`} />
                  {i + 1 === d.now && (d.boxes[i + 1].s === 'active' || d.boxes[i + 1].s === 'wait') && <circle r="2.5" className="zc-bdot"><animateMotion dur="1s" repeatCount="indefinite" path={`M${x1},${y1} L${x2},${y2}`} /></circle>}
                </g>
              );
            })}
            {d.boxes.map((b, i) => (
              <g key={b.key} transform={`translate(${pos[i][0] - bw / 2},${pos[i][1] - bh / 2})`} className={`zc-bbox zc-b-${b.s}`} data-testid="brain-node" data-node={b.key} data-state={b.s}>
                {b.sub ? <title>{`${b.label}: ${b.sub}`}</title> : null}
                <rect width={bw} height={bh} rx="7" />
                <text x="8" y="15" className="zc-btxt">{b.label.toUpperCase()}</text>
                <text x="8" y="30" className="zc-bms">{b.s === 'idle' ? '—' : fmt(b.ms) || '·'}</text>
              </g>
            ))}
            {d.now >= 0 && (() => {
              const [x, y] = pos[d.now]; const up = y < 50;
              return (
                <g className="zc-bann" data-testid="brain-annotation">
                  <path d={up ? `M${x + 30},${y - 21} q 10 -6 18 -8` : `M${x + 30},${y + 21} q 10 6 18 8`} fill="none" />
                  <text x={x + 50} y={up ? y - 26 : y + 34}>{(d.anyWait && d.boxes[d.now].s === 'wait' ? T('chipWait') : T('brainNow')).toUpperCase()}</text>
                </g>
              );
            })()}
          </svg>
          <ol className="zc-bchips" data-testid="brain-chips">
            {d.chips.map((c) => <li key={c.n} className={`zc-bchip zc-b-${c.s}`} data-state={c.s} data-key={c.k}><b>{c.n}</b>{c.label}</li>)}
          </ol>
          {d.note && <p className="zc-bnote" data-testid="brain-note">{d.note}</p>}
          <div className="zc-binsight" data-testid="brain-insight" data-insight={d.insight}><span>{T('brainInsight')}</span>{T(d.insight)}</div>
          {d.model && <p className="zc-bmodel" data-testid="brain-model"><Icon name="sparkle" size={11} />{d.model}{d.memory && <span className="zc-btag" data-testid="brain-memory-tag">MEMORY</span>}{liveStages?.firstAudio != null && <span className="ml-auto" data-testid="brain-first-audio">{T('brainFirstAudio')} {fmt(liveStages.firstAudio)}</span>}</p>}
        </>
      )}
    </section>
  );
};
