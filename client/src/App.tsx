import { Icon } from '../ui/Icon';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { transcriptLine, lastOwnerLine } from '../voice/transcript';
import { setGeminiVoice } from '../voice/accessState';
import { linkCardText, linkBaseKind, linkBaseNote, isGoHome, parseScrollWords, orderSavedWaLine, asksDeafOn, type ScrollDir } from '@zubaan/shared';
/** The WhatsApp link on the card after an order is saved: the server's code-made message (the customer's saved language,
 *  else the app language; amounts by code); if that cannot be fetched, a short line in the app language. */
async function cardWaLink(token: string | null | undefined, guestUrl: string, appLang: string): Promise<string> {
  if (token) {
    try {
      const r = await fetch(`/api/whatsapp/by-token/${encodeURIComponent(token)}`);
      if (r.ok) { const d = await r.json(); if (d?.wa_url && d?.link) return String(d.wa_url); }
    } catch { /* the short line below */ }
  }
  return `https://wa.me/?text=${encodeURIComponent(orderSavedWaLine(appLang, guestUrl))}`;
}
const reducedMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
/** Scroll whatever is in front: the Command Center's right panel when it is open, else the page. down/up ≈ 80% of
 *  the visible height; top/bottom jump to the ends. */
function scrollFront(dir: ScrollDir) {
  const panel = document.querySelector('[data-testid="command-panel"]') as HTMLElement | null;
  const el: HTMLElement = panel && panel.getClientRects().length > 0 && panel.scrollHeight > panel.clientHeight ? panel : (document.scrollingElement as HTMLElement) || document.documentElement;
  const behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth';
  const h = el === panel ? el.clientHeight : window.innerHeight;
  if (dir === 'top') el.scrollTo({ top: 0, behavior });
  else if (dir === 'bottom') el.scrollTo({ top: el.scrollHeight, behavior });
  else el.scrollBy({ top: (dir === 'up' ? -1 : 1) * Math.round(h * 0.8), behavior });
}
import { TranscriptStrip } from '../ui/TranscriptStrip';
import type { SessionState, Language, RouterResult, PartialDraftResult } from '@zubaan/shared';
import {
  MODULE_REGISTRY, route, splitCompoundClauses, normalize, parsePartial,
  actionRegistry, getAllGlobalActions, SCREEN_ACTIONS, t, tKey, voiceAck, brainUi, readOutText, isPressableAction,
  HELP_SCREENS, HELP_COMMANDS, helpSpoken, detectLanguageSwitch, APP_LANGUAGES, LANG_STORAGE_KEY, canonicalCommand,
  detectShopQuestion, nameCore, detectSaakhCommand, detectShopWindowCommand, detectGallaCommand, detectDealCommand, detectPanchCommand, shopText, saakhText, SAAKH_DEFAULT_MONTHS, SAAKH_SHARE_DAYS,
} from '@zubaan/shared';
import type { HelpScreen } from '@zubaan/shared';
import { HybridEar, type EarMode } from '../voice/hybridEar.js';
import { LiveVoicePill } from '../ui/LiveVoicePill.js';
import { MiniRobot } from '../ui/MiniRobot.js';
import { ghostTo, ghostFire, ghostRelease, rowFor, screenRoot } from '../ui/ghostCursor.js';
import { pillStateOf } from '@zubaan/shared';
import { Speaker } from '../voice/speaker.js';
import { setupHotkeys } from '../voice/hotkey.js';
import { voiceBus } from '../voice/bus.js';
import { TopNav } from '../ui/TopNav.js';
import { useTopbarHidden, setTopbarHidden } from '../ui/topBar.js';
import { EditorialActionCard } from '../ui/EditorialActionCard.js';
import { LiveDraftCard } from '../ui/LiveDraftCard.js';
import { FeatureRows } from '../ui/FeatureRows.js';
import { ArchitectureGrid } from '../ui/ArchitectureGrid.js';
import { VoiceTestPage } from '../voice/VoiceTestPage.js';
import { PromiseLedger } from '../modules/PromiseLedger.js';
import { FutureSight } from '../modules/FutureSight.js';
import { ChainMind } from '../modules/ChainMind.js';
import { ServiceDNA } from '../modules/ServiceDNA.js';
import { DisputeTwin } from '../modules/DisputeTwin.js';
import { VisualPromise } from '../modules/VisualPromise.js';
import { DailyHisaab } from '../modules/DailyHisaab.js';
import { Saakh, type SaakhAction, type SaakhShareInfo } from '../modules/Saakh.js';
import { PRESENT_PROPOSAL_EVENT } from '../ui/MemoryCard.js';
import { ShopWindow, shopController, type ShopReply } from '../modules/ShopWindow.js';
import { CallCard, callController } from '../ui/CallCard.js';
import { PanchOverlay, panchController } from '../ui/PanchOverlay.js';
import { CommandMode, commandController, emitCommandEvent } from '../modules/CommandMode.js';
import { recordLatency } from '../voice/latencyStats.js';
import { parseContactVoice, contactReadback, isExactConfirmPhrase, classifyReplyOffline, type ContactVoice } from '@zubaan/shared';
import { decideLiveOwnerReply, COMMAND_FEATURES, type LiveOwnerDecision } from '@zubaan/shared';
import { COMMAND_OPEN, commandText, isCommandClientTool, liveCmdLang, parseLanguageSwitch, langSwitchLine, appLangSwitchLine, type CommandToolResult, type LangSwitch, detectLineLang, formatLangTag, appLangTag, sayExample, HOME_FEATURES } from '@zubaan/shared';
import type { CommandModeHooks } from '../voice/liveVoice.js';
import { ownerClipRing, pcm16ToWav, bytesToBase64 } from '../voice/ownerClip.js';
import { Galla, gallaController } from '../modules/Galla.js';
import { BaatPakki, dealController, DEAL_TRACE_EVENT } from '../modules/BaatPakki.js';
import { EkSauda, interpreterController } from '../modules/EkSauda.js';
import { AwaazOrder } from '../modules/AwaazOrder.js';
import { BillCheck } from '../modules/BillCheck.js';
import { WorkerWages } from '../modules/WorkerWages.js';
import { Records } from '../modules/Records.js';
import { SmartCut, smartCutInbox, SMART_CUT_EVENT } from '../modules/SmartCut.js';
import { DesignLock, designLockInbox, DESIGN_LOCK_EVENT } from '../modules/DesignLock.js';
import { PictureBill, pictureBillInbox, PICTURE_BILL_EVENT } from '../modules/PictureBill.js';
import { AccessHub } from '../modules/AccessHub.js';
import { Blindfold, blindfoldInbox, BLINDFOLD_EVENT } from '../modules/Blindfold.js';
import { DeafMode } from '../modules/DeafMode.js';
import { SignSpeak, SIGN_SPEAK_EVENT } from '../modules/SignSpeak.js';
import { AccessLayers } from '../ui/AccessLayers.js';
import { setAccess } from '../voice/accessState.js';
import { UpdatesPanel, type UpdatesView } from '../ui/UpdatesPanel.js';
import { QrConfirmCard } from '../ui/QrConfirmCard.js';
import { useDataChanged } from '../voice/dataChanged.js';
import { saakhSummary, type SaakhReportData } from '../modules/SaakhReport.js';
import { Settings } from '../modules/Settings.js';
import { ChecklistPage } from '../modules/ChecklistPage.js';
import { CommitmentDetail } from '../modules/CommitmentDetail.js';
import { Baatcheet } from '../modules/Baatcheet.js';
import { ErrorBoundary } from '../ui/ErrorBoundary.js';
import { VoiceTracePanel, type VoiceTraceEntry } from '../ui/VoiceTracePanel.js';
import { normalizeScreen, screenLabel, actionLabel, findControl, pressControl, pressByDataVoice } from '../voice/voiceControl.js';
import { emitDataChanged } from '../voice/dataChanged.js';
import { HelpCard, toggleHelpCard } from '../ui/HelpCard.js';
import { AnswerCard, type AskAnswerView } from '../ui/AnswerCard.js';
import { Anuvaad, ANUVAAD_EVENT, ANUVAAD_HEARD_EVENT } from '../modules/Anuvaad.js';
import { tx, setUiLang, isUpdatesQuestion, isShowQrCommand, newFeatureCommand, parseAccessCommand, type AccessMode } from '@zubaan/shared';
import { parseInterpreterCommand, customerReply, interpreterPillLabel, APP_UNDERSTOOD_LANGS } from '@zubaan/shared';

// ── Initialize action registry with all actions ──
/** One waiting write and its read-back text (the yes window belongs to exactly this). */
const proposalKey = (p: any): string => (p ? `${p.id}|${p.readback_text || ''}` : '');

function initRegistry() {
  if (actionRegistry.getAll().length > 0) return;
  actionRegistry.registerMany(getAllGlobalActions());
  actionRegistry.registerMany(SCREEN_ACTIONS);
}
initRegistry();

// ── Scroll commands (checked before router) ──
const SCROLL_PATTERNS: Array<{ pattern: RegExp; action: () => void; caption: string; ack: 'scrollDown' | 'scrollUp' | 'scrollTop' }> = [
  { pattern: /\b(top par jao|sabse upar|scroll to top|top pe jao)\b/i, action: () => window.scrollTo({ top: 0, behavior: 'smooth' }), caption: '⤒ Top', ack: 'scrollTop' },
  { pattern: /\b(neeche|scroll down|नीचे|niche)\b/i, action: () => window.scrollBy({ top: 400, behavior: 'smooth' }), caption: '↓ Neeche', ack: 'scrollDown' },
  { pattern: /\b(upar|scroll up|ऊपर)\b/i, action: () => window.scrollBy({ top: -400, behavior: 'smooth' }), caption: '↑ Upar', ack: 'scrollUp' },
];

// ── Suggestion defaults per screen ──
const SCREEN_SUGGESTIONS: Record<string, string[]> = {
  'home': ['Promise Ledger kholo', 'ChainMind kholo', 'Aaj ka hisaab'],
  'promise-ledger': ['Naya order banao', 'History dikhao', 'Peeche jao'],
  'chainmind': ['Delay report karo', 'Filter blocked', 'Peeche jao'],
  'futuresight': ['At-risk dikhao', 'Briefing sunao', 'Peeche jao'],
  'visual-promise': ['Naya spec', 'Spec bhejo', 'Peeche jao'],
  'dispute-twin': ['Dispute dikhao', 'Resolution propose karo', 'Peeche jao'],
  'service-dna': ['Service history', 'Record jodo', 'Peeche jao'],
  'daily-hisaab': ['Hisaab dikhao', 'Promise Ledger kholo', 'Peeche jao'],
  'baatchet': ['Baatcheet kholo', 'Slip search karo', 'Peeche jao'],
  'settings': ['Demo reset karo', 'Peeche jao', 'Home'],
};

// ── Visual feedback: flash/invert matched voice control ──
function flashVoiceControl(dataVoiceId?: string) {
  if (!dataVoiceId) return;
  const el = document.querySelector(`[data-voice="${dataVoiceId}"]`) as HTMLElement | null;
  if (!el) return;
  try {
    el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
  } catch { }
  const prevFilter = el.style.filter;
  el.style.filter = 'invert(1)';
  el.style.transition = 'filter 150ms ease';
  setTimeout(() => {
    el.style.filter = prevFilter;
  }, 600);
}

export const App: React.FC = () => {
  const [sessionState, setSessionState] = useState<SessionState>('IDLE');
  // The owner's language: saved across reloads, switched by voice from any of the four languages.
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved && (APP_LANGUAGES as readonly string[]).includes(saved)) return saved as Language;
    } catch { /* private mode */ }
    return 'en-IN'; // ONE app language, English by default (the server's saved choice is applied when /api/config arrives)
  });
  const languageRef = useRef<Language>(language);
  const handleLanguageChangeRef = useRef<(l: Language, o?: { fromVoice?: boolean; fromServer?: boolean }) => void>(() => {});
  // Anuvaad: while active, finished utterances go to the translator, not the command pipeline.
  const anuvaadActiveRef = useRef(false);
  const anuvaadLangRef = useRef<string | null>(null);
  /** The language the recognizer should hear now: the Anuvaad speaker's while active, else the owner's. */
  const listenLang = () => (anuvaadActiveRef.current && anuvaadLangRef.current ? anuvaadLangRef.current : languageRef.current);
  // Every tx() string on screen follows the owner's language (set before children render).
  setUiLang(language);
  const [currentScreen, setCurrentScreen] = useState<string>(() => {
    if (window.location.pathname === '/saakh') return 'saakh';
    return window.location.pathname === '/checklist' ? 'checklist' : 'home';
  });
  const [previousScreen, setPreviousScreen] = useState<string | null>(null);
  const [highlightedRowId, setHighlightedRowId] = useState<string | null>(null);
  const [updatesView, setUpdatesView] = useState<UpdatesView | null>(null);
  const [qrBig, setQrBig] = useState(false);
  const [pillCaption, setPillCaption] = useState<string>('');
  const [pillError, setPillError] = useState<string | null>(null);
  const [sessionEndReason, setSessionEndReason] = useState<string | null>(null);
  const [pendingProposal, setPendingProposal] = useState<any | null>(null);
  const pendingProposalRef = useRef<any | null>(null);
  useEffect(() => { pendingProposalRef.current = pendingProposal; pendingProposalRefEarly.current = pendingProposal; }, [pendingProposal]);
  const [liveDraft, setLiveDraft] = useState<PartialDraftResult | null>(null);
  const [lastCreatedSendLink, setLastCreatedSendLink] = useState<{ link: string; waLink: string } | null>(null);
  const [linkStatusSent, setLinkStatusSent] = useState(false);
  const [selectedCommitmentId, setSelectedCommitmentId] = useState<number | null>(null);
  const [slipFocusId, setSlipFocusId] = useState<number | null>(null);
  const [ledgerRefreshTrigger, setLedgerRefreshTrigger] = useState<number>(0);
  const [typedCommand, setTypedCommand] = useState<string>('');
  const topbarHidden = useTopbarHidden();
  const [replayAudio, setReplayAudio] = useState<{ customer_name: string; audio_url?: string; audio_sha256?: string; transcript?: string } | null>(null);
  const [activeProvider, setActiveProvider] = useState<string>('browser');
  const [audioStream, setAudioStream] = useState<MediaStream | null>(null);
  const [publicBaseUrl, setPublicBaseUrl] = useState<string>('');
  const [brainMode, setBrainMode] = useState<string>('classic');
  const [serverConfig, setServerConfig] = useState<any>({});
  const [lastFallbackReason, setLastFallbackReason] = useState<string | null>(null);
  const [lastRealProvider, setLastRealProvider] = useState<string | null>(null);
  const [showHow, setShowHow] = useState(true);
  const [showVoiceTrace, setShowVoiceTrace] = useState<boolean>(false);
  const [voiceTraces, setVoiceTraces] = useState<VoiceTraceEntry[]>([]);
  const [clarificationState, setClarificationState] = useState<{ question: string; options: string[] } | null>(null);
  // Visible notice when the AI brain falls back to Classic (code + plain message + next step)
  const [brainNotice, setBrainNoticeState] = useState<{ code: string; message: string; next_step: string } | null>(null);
  // Gemini text brain paused (quota / repeated failures): until this time Classic answers at once
  const [geminiPausedUntil, setGeminiPausedUntil] = useState(0);
  // ZUBAAN_VOICE_MODE from the server (GET /api/config); the browser cannot change it.
  const [voiceMode, setVoiceMode] = useState<'gemini_only' | 'hybrid' | null>(null);
  const geminiOnlyRef = useRef(false);
  // "go home": the code path (fast) and Gemini's nav_home both use goHomeRef; leaveAskAtRef: "Leave the unsaved order?" is waiting
  const goHomeRef = useRef<() => Promise<CommandToolResult>>(async () => ({ ok: false, say: '' }));
  const leaveReplyRef = useRef<(said: string) => Promise<CommandToolResult>>(async () => ({ ok: false, say: '' }));
  const leaveAskAtRef = useRef(0);
  const ownerFinalAtRef = useRef(0); // when the owner's last turn ended (Live), for the latency panel; -1: this turn already counted
  // The voice pill never covers a control: every page keeps --pill-space free at the bottom, measured from the real dock
  // (pill + caption + its gap to the edge + a margin), so Haan / Nahi and any last row stay clickable above it.
  const pillDockObs = useRef<ResizeObserver | null>(null);
  const pillDockRef = useCallback((el: HTMLDivElement | null) => {
    pillDockObs.current?.disconnect(); pillDockObs.current = null;
    const root = document.documentElement;
    if (!el) { root.style.removeProperty('--pill-space'); return; }
    const fit = () => { const r = el.getBoundingClientRect(); root.style.setProperty('--pill-space', `${Math.max(72, Math.ceil(window.innerHeight - r.top + 12))}px`); };
    fit();
    if (typeof ResizeObserver !== 'undefined') { pillDockObs.current = new ResizeObserver(fit); pillDockObs.current.observe(el); }
  }, []);
  const [geminiDown, setGeminiDown] = useState(false);
  const [liveVoiceName, setLiveVoiceName] = useState('Aoede');
  // Gemini-only confirmation gate: when the read-back of the pending write finished being spoken
  const readbackSpokenAtRef = useRef<number | null>(null);
  // a typed/forwarded line that must take the older code path (e.g. a correction already parsed), not the Live branch
  const bypassLiveBranchRef = useRef(false);
  const readbackKeyRef = useRef('');
  // WhatsApp by voice: the prepared message waiting for the owner's yes (opened only after it; never sent by the app)
  type WaOffer = { name: string; message: string; wa_url: string; app_url: string; phone: string | null; link_problem: string | null; at: number; opened?: 'ready' | 'tapped' | null };
  const waOfferRef = useRef<WaOffer | null>(null);
  const [waOffer, setWaOfferState] = useState<WaOffer | null>(null);
  const setWaOffer = (o: WaOffer | null) => { waOfferRef.current = o && !o.opened ? o : null; setWaOfferState(o); };
  /** After the owner's yes: the Open WhatsApp button (a real link, opened by the owner's own tap, so Chrome never
   *  blocks it) is shown ready and highlighted. Nothing opens or sends by itself; the owner presses send. */
  const openWhatsAppNow = (o: WaOffer): 'ready' => {
    (window as any).__zubaanWaOpen = [...((window as any).__zubaanWaOpen || []), 'ready'];
    setWaOffer({ ...o, opened: 'ready' });
    return 'ready';
  };
  const waLine = (key: 'open' | 'no' | 'ask', name: string): string => {
    const en = String(languageRef.current).startsWith('en');
    if (key === 'open') return en ? 'Tap Open WhatsApp, then press send.' : 'Open WhatsApp dabaiye, phir send dabaiye.';
    if (key === 'no') return en ? 'Okay, WhatsApp not opened.' : 'Theek hai, WhatsApp nahi khola.';
    return en ? `Shall I open WhatsApp for ${name}? Say yes or no.` : `${name} ke liye WhatsApp kholoon? Haan ya nahi boliye.`;
  };
  const applyOwnerDecisionRef = useRef<(d: LiveOwnerDecision) => Promise<CommandToolResult>>(async () => ({ ok: false, say: '' }));
  useEffect(() => {
    if (!geminiPausedUntil) return;
    const ms = geminiPausedUntil - Date.now();
    if (ms <= 0) { setGeminiPausedUntil(0); return; }
    const id = setTimeout(() => setGeminiPausedUntil(0), ms);
    return () => clearTimeout(id);
  }, [geminiPausedUntil]);
  const brainNoticeRef = useRef<{ code: string; message: string; next_step: string } | null>(null);
  const setBrainNotice = useCallback((n: { code: string; message: string; next_step: string } | null) => {
    brainNoticeRef.current = n;
    setBrainNoticeState(n);
  }, []);
  const [stats, setStats] = useState({ openPromises: 0, itemsAtRisk: 0, toCollect: 0, dueThisWeek: 0 });

  // Voice context tracking
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<string | null>(null);
  const [lastFilter, setLastFilter] = useState<string | null>(null);

  // Suggestions overlay
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  // Ask your shop: the last answer card (and, when a name was ambiguous, the options to pick from)
  const [askAnswer, setAskAnswerState] = useState<AskAnswerView | null>(null);
  const askRef = useRef<AskAnswerView | null>(null);
  const setAskAnswer = useCallback((a: AskAnswerView | null) => { askRef.current = a; setAskAnswerState(a); }, []);
  // Saakh (loan record): App owns it so voice and taps share one handler
  const [saakhReport, setSaakhReport] = useState<SaakhReportData | null>(null);
  const [saakhError, setSaakhError] = useState<string | null>(null);
  const [saakhShare, setSaakhShare] = useState<SaakhShareInfo | null>(null);
  const [saakhPending, setSaakhPendingState] = useState(false);
  const [saakhMonths, setSaakhMonthsState] = useState<number>(SAAKH_DEFAULT_MONTHS);
  const [saakhLang, setSaakhLangState] = useState<string | null>(null);
  const saakhRef = useRef({ months: SAAKH_DEFAULT_MONTHS, lang: null as string | null, pending: false });
  // Bolo Aur Becho: visitor requests waiting for the owner (badge), from the server over SSE refreshes
  const [shopPending, setShopPending] = useState(0);
  const refreshShopPending = useCallback(() => {
    fetch('/api/requests').then((r) => r.json()).then((j) => setShopPending((j.requests || []).filter((x: any) => x.status === 'pending').length)).catch(() => {});
  }, []);
  useEffect(() => { refreshShopPending(); }, [refreshShopPending]);
  useDataChanged(refreshShopPending);
  const [noVoiceBanner, setNoVoiceBanner] = useState<{ text: string; lang: string; note?: string } | null>(null);

  // Gemini Live (hi/en) with the browser recognizer as fallback; same interface as RobustRecognizer.
  const recognizerRef = useRef<HybridEar | null>(null);
  const [earMode, setEarMode] = useState<EarMode>('off');
  const [earDetail, setEarDetail] = useState<string>('');
  const [micMuted, setMicMuted] = useState(false);
  const [pillEnded, setPillEnded] = useState(false);
  const handleVoiceCommandRef = useRef<(text: string, startTs?: number) => Promise<void> | void>(() => {});
  const speakerRef = useRef<Speaker | null>(null);
  const sessionActiveRef = useRef(false);  // tracks if session should persist

  // ── Fetch stats & SSE ──
  const fetchStats = useCallback(() => {
    fetch('/api/stats').then(r => r.json()).then(d => setStats(d)).catch(() => { });
  }, []);

  useEffect(() => {
    fetchStats();
    fetch('/api/config').then(r => r.json()).then(c => {
      setServerConfig(c);
      setActiveProvider(c.speech_provider || 'browser');
      setVoiceMode(c.voice_mode === 'hybrid' ? 'hybrid' : 'gemini_only');
      // the app language: gemini_only → the owner's saved choice on the server (default English); hybrid (emergency
      // switch) keeps the older browser-only choice, Hindi when never chosen
      {
        let saved: string | null = null; try { saved = localStorage.getItem(LANG_STORAGE_KEY); } catch { /* private mode */ }
        const want = c.voice_mode === 'hybrid' ? (saved || 'hi-IN') : (c.app_language || 'en-IN');
        if ((APP_LANGUAGES as readonly string[]).includes(want) && want !== languageRef.current) handleLanguageChangeRef.current(want as Language, { fromServer: true });
        if (c.voice_mode !== 'hybrid') { const code = String(want).slice(0, 2); const one = { input: code, reply: code, screen: code }; cmdLangsRef.current = one; setCmdLangs(one); }
      }
      if (c.live_voice) setLiveVoiceName(String(c.live_voice));
      if (c.public_base_url) setPublicBaseUrl(c.public_base_url);
      if (c.brain_mode) setBrainMode(c.brain_mode);
    }).catch(() => { });

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/stream');
      es.addEventListener('data.changed', () => { fetchStats(); emitDataChanged(); });
    } catch { }
    const poll = setInterval(fetchStats, 5000);
    return () => { es?.close(); clearInterval(poll); };
  }, [fetchStats]);

  // A multi-step voice plan is running: don't reopen the mic between its steps.
  const sequenceRunningRef = useRef(false);
  // Bumped on every new command; a running sequence stops when its token is stale.
  const commandTokenRef = useRef(0);

  // ── Resume listening after every action ──
  const resumeListening = useCallback(() => {
    if (!sessionActiveRef.current) return;
    if (sequenceRunningRef.current) return;
    setSessionState('LISTENING');
    setPillCaption(''); // the pill itself says LISTENING: no second 'Listening...' line
    setShowSuggestions(false);
    // Small delay to let TTS finish and avoid echo
    setTimeout(() => {
      if (sessionActiveRef.current) {
        recognizerRef.current?.start(listenLang());
      }
    }, 300);
  }, []);

  // ── Navigation with real history (back follows where you came from) ──
  type HistoryEntry = { screen: string; commitmentId: number | null };
  const historyRef = useRef<HistoryEntry[]>([]);
  const currentScreenRef = useRef<string>(currentScreen);
  const selectedCommitmentRef = useRef<number | null>(null);
  useEffect(() => { currentScreenRef.current = currentScreen; document.documentElement.dataset.screen = currentScreen; }, [currentScreen]);
  useEffect(() => { selectedCommitmentRef.current = selectedCommitmentId; }, [selectedCommitmentId]);
  // ── Zubaan Command (route /command): a full-screen section on top of the same pipeline ──
  const pendingProposalRefEarly = useRef<any | null>(null);
  const [commandOpen, setCommandOpen] = useState<boolean>(() => typeof window !== 'undefined' && window.location.pathname === '/command');
  const commandOpenRef = useRef<boolean>(commandOpen);
  useEffect(() => { commandOpenRef.current = commandOpen; }, [commandOpen]);
  const commandReturnRef = useRef<{ screen: string; commitmentId: number | null; path: string } | null>(null);
  const commandHistoryRef = useRef<Array<{ user: string; assistant: string }>>([]);
  // Command Center languages: input (what the owner speaks), reply (what Zubaan speaks), screen (text).
  const [cmdLangs, setCmdLangs] = useState<{ input: string; reply: string; screen: string }>(() => {
    const c = liveCmdLang(String(language).slice(0, 2))?.code || 'hi';
    return { input: c, reply: c, screen: c };
  });
  const cmdLangsRef = useRef(cmdLangs);
  // the last line Gemini Live itself heard (its final); anything else typed in /command is sent to Live
  const liveHeardRef = useRef('');
  // a contact waiting for the owner's "haan" (Settings → Phone contacts by voice)
  const pendingContactRef = useRef<ContactVoice | null>(null);
  useEffect(() => { cmdLangsRef.current = cmdLangs; }, [cmdLangs]);
  const runCommandToolRef = useRef<(call: { id: string; name: string; args: Record<string, unknown> }, heard: string) => Promise<CommandToolResult>>(async () => ({ ok: false, say: '', error: 'NOT_READY' }));
  const applyCommandLanguageRef = useRef<(sw: LangSwitch) => CommandToolResult>(() => ({ ok: false, say: '' }));
  // One stable hooks object for the Live engine; every method reads the latest app state through refs.
  // The owner's spoken order (memory only): uploaded as the order's statement clip after the yes saved it; dropped on a no
  const ownerClipRef = useRef<{ pcm: Int16Array; ms: number; transcript: string } | null>(null);
  // Baatcheet: a clip to play when the slip opens (voice "play Meena's reply")
  const [playClipId, setPlayClipId] = useState<number | null>(null);
  // Panch page: the case to show (voice "show Sharma's dispute")
  const [disputeFocusId, setDisputeFocusId] = useState<number | null>(null);
  const commandHooksRef = useRef<CommandModeHooks>({
    isHolding: () => Boolean(pendingProposalRefEarly.current),
    // Panch and the counter interpreter hear both sides: Gemini's own replies and tools pause until they close (their lines are still spoken)
    isPaused: () => panchController.active() || interpreterController.active(),
    onToolCall: async (call, heard) => {
      // go home from anywhere (out of /command too); while "Leave the unsaved order?" waits, her yes/no answers THAT
      // question (never the order's own haan gate)
      if (call.name === 'nav_home') return goHomeRef.current();
      if (call.name === 'report_owner_reply' && leaveAskAtRef.current) return leaveReplyRef.current(String(call.args?.reply || heard || liveHeardRef.current || ''));
      const r = await runCommandToolRef.current(call, heard);
      // latency panel: one "action" sample per owner turn, from the end of the owner's words to the first tool done
      if (r?.ok && ownerFinalAtRef.current > 0 && Date.now() - ownerFinalAtRef.current < 30000) { voiceBus.emit('voice.action_done', { intent: `live.${call.name}`, latencyMs: Date.now() - ownerFinalAtRef.current }); ownerFinalAtRef.current = -1; /* this turn is counted */ }
      return r;
    },
    onOwnerLine: (text, final) => { if (!final && ownerFinalAtRef.current === -1) ownerFinalAtRef.current = 0; /* a new turn */ if (final) { liveHeardRef.current = text; if (ownerFinalAtRef.current !== -1 && (!ownerFinalAtRef.current || Date.now() - ownerFinalAtRef.current > 30000)) ownerFinalAtRef.current = Date.now(); } transcriptLine('owner', text, final, detectLineLang(text, cmdLangsRef.current.input)); emitCommandEvent({ type: 'owner-line', text, final, lang: detectLineLang(text, cmdLangsRef.current.input) }); },
    onModelLine: (text, final) => { transcriptLine('zubaan', text, final, detectLineLang(text, cmdLangsRef.current.reply)); emitCommandEvent({ type: 'model-line', text, final, lang: detectLineLang(text, cmdLangsRef.current.reply) }); },
    onNumberMismatch: (lines, _spoken, extra) => {
      // Logged without audio or text: only which numbers were added. The code-made lines are said again.
      fetch('/api/command/guard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ extra, lines: lines.length }) }).catch(() => {});
      emitCommandEvent({ type: 'number-guard', extra });
      // the right line on screen at once; Gemini-only: she is sent the exact line again (never the browser voice)
      if (lines.length) setPillCaption(lines.join(' '));
      if (lines.length) void speakerRef.current?.speak(lines.join(' '), { deviceOnly: true });
    },
    onWrongLanguage: (lines) => {
      // Gemini opened in English though the reply language is not English: its audio was cut; the app's own
      // code-made line (already in the reply language) is said instead. Only the fact is logged, no text.
      fetch('/api/command/guard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'language', lines: lines.length }) }).catch(() => {});
      emitCommandEvent({ type: 'language-guard', lines: lines.length });
      if (lines.length) setPillCaption(lines.join(' '));
      if (lines.length) void speakerRef.current?.speak(lines.join(' '), { deviceOnly: true });
    },
    onStopHeard: (ms) => { speakerRef.current?.stop(); emitCommandEvent({ type: 'stopped', ms }); },
    onTurnDone: (t) => {
      // the read-back of a waiting write was spoken in full (not cut by a guard): the 30 s yes window starts now
      if (pendingProposalRefEarly.current && !t.flagged && (t.spoken.trim() || (t.played || 0) > 0) && readbackSpokenAtRef.current == null) { readbackSpokenAtRef.current = Date.now(); readbackKeyRef.current = proposalKey(pendingProposalRefEarly.current); }
    },
    onStage: (stage, at) => emitCommandEvent({ type: 'stage', stage, at }),
    onWrongScript: (heard) => {
      emitCommandEvent({ type: 'unclear', text: heard });
      void speakerRef.current?.speak(commandText(languageRef.current, 'unclearNoContext'), { deviceOnly: true });
    },
  });
  const openCommand = useCallback(() => {
    if (commandOpenRef.current) return;
    commandReturnRef.current = { screen: currentScreenRef.current, commitmentId: selectedCommitmentRef.current, path: window.location.pathname === '/command' ? '/' : window.location.pathname };
    try { window.history.pushState({ zubaanCommand: true }, '', '/command'); } catch { /* */ }
    commandOpenRef.current = true;
    setCommandOpen(true);
  }, []);
  const exitCommand = useCallback(() => {
    if (!commandOpenRef.current) return;
    const back = commandReturnRef.current || { screen: 'home', commitmentId: null, path: '/' };
    commandOpenRef.current = false;
    setCommandOpen(false);
    try { window.history.pushState({}, '', back.path || '/'); } catch { /* */ }
    selectedCommitmentRef.current = back.commitmentId;
    setSelectedCommitmentId(back.commitmentId);
    currentScreenRef.current = back.screen;
    setCurrentScreen(back.screen);
  }, []);

  const pushHistory = useCallback(() => {
    historyRef.current.push({ screen: currentScreenRef.current, commitmentId: selectedCommitmentRef.current });
    if (historyRef.current.length > 30) historyRef.current.shift();
    setPreviousScreen(currentScreenRef.current);
  }, []);

  const navigateTo = useCallback((screen: string) => {
    if (screen === currentScreenRef.current && screen !== 'commitment-detail') return;
    pushHistory();
    currentScreenRef.current = screen;
    setCurrentScreen(screen);
    setLastAction(`nav:${screen}`);
  }, [pushHistory]);

  const openOrder = useCallback((commitmentId: number) => {
    if (currentScreenRef.current === 'commitment-detail' && selectedCommitmentRef.current === commitmentId) return;
    pushHistory();
    selectedCommitmentRef.current = commitmentId;
    currentScreenRef.current = 'commitment-detail';
    setSelectedCommitmentId(commitmentId);
    setCurrentScreen('commitment-detail');
    setLastAction(`order:${commitmentId}`);
  }, [pushHistory]);

  /** "Kholo" / tap on an answer card: open the module (or the order) the answer came from. */
  const openAskAnswer = useCallback((a: AskAnswerView) => {
    setAskAnswer(null);
    if (a.screen === 'commitment-detail') {
      if (a.commitment_id) openOrder(a.commitment_id); else navigateTo('promise-ledger');
      return;
    }
    navigateTo(a.screen);
  }, [navigateTo, openOrder, setAskAnswer]);

  /** Go to the previous screen in history. Returns false when there is nowhere to go. */
  const goBack = useCallback((): boolean => {
    const prev = historyRef.current.pop();
    if (!prev) {
      if (currentScreenRef.current === 'home') return false;
      currentScreenRef.current = 'home';
      setCurrentScreen('home');
      setPreviousScreen(null);
      return true;
    }
    if (prev.commitmentId != null) {
      selectedCommitmentRef.current = prev.commitmentId;
      setSelectedCommitmentId(prev.commitmentId);
    }
    currentScreenRef.current = prev.screen;
    setCurrentScreen(prev.screen);
    setPreviousScreen(historyRef.current[historyRef.current.length - 1]?.screen ?? null);
    setLastAction(`back:${prev.screen}`);
    return true;
  }, []);

  // ── Language change handler ──
  // One switch for everything: screen text, recognizer (STT), voice (TTS), Gemini's ui_language
  // (sent from this state) and the saved choice.
  const handleLanguageChange = useCallback((newLang: Language, opts: { fromVoice?: boolean; fromServer?: boolean } = {}) => {
    // Gemini-only: the dropdown changes screen AND her voice together (the same session, resumed in the new language)
    if (geminiOnlyRef.current && !opts.fromVoice && !opts.fromServer) {
      const code = String(newLang).slice(0, 2);
      if (cmdLangsRef.current.reply !== code) { applyCommandLanguageRef.current({ reply: code }); return; }
    }
    if (!opts.fromServer) fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_language: newLang }) }).catch(() => {});
    languageRef.current = newLang;
    setUiLang(newLang);
    setLanguage(newLang);
    try { localStorage.setItem(LANG_STORAGE_KEY, newLang); } catch { /* private mode */ }
    speakerRef.current?.setLang(newLang);
    recognizerRef.current?.setLanguage(newLang);
  }, []);
  handleLanguageChangeRef.current = handleLanguageChange;

  useEffect(() => {
    const onAnuvaad = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      anuvaadActiveRef.current = Boolean(d.active);
      anuvaadLangRef.current = d.active ? d.listenLang || null : null;
      // The recognizer listens in the current speaker's language; back to the owner's when done.
      recognizerRef.current?.setLanguage(d.active && d.listenLang ? d.listenLang : languageRef.current);
      if (d.active && !sessionActiveRef.current) toggleSessionRef.current();
    };
    window.addEventListener(ANUVAAD_EVENT, onAnuvaad);
    return () => window.removeEventListener(ANUVAAD_EVENT, onAnuvaad);
  }, []);

  // ── Initialize voice engine ──
  useEffect(() => {
    const spk = new Speaker(languageRef.current);
    spk.setCallbacks(
      () => setSessionState('SPEAKING'),
      () => {
        if (geminiOnlyRef.current && pendingProposalRefEarly.current && readbackSpokenAtRef.current == null) { readbackSpokenAtRef.current = Date.now(); readbackKeyRef.current = proposalKey(pendingProposalRefEarly.current); }
        resumeListening();
      },
      (lang, text) => {
        setNoVoiceBanner({ text, lang });
        setPillCaption(text);
        setTimeout(() => setNoVoiceBanner(null), 5000);
      }
    );
    speakerRef.current = spk;

    const rec = new HybridEar({
      onDown: (down) => setGeminiDown(down),
      onMode: (mode, detail) => {
        setEarMode(mode);
        setEarDetail(detail || '');
        if (mode === 'browser' && detail) voiceBus.emit('voice.engine', { engine: 'browser', reason: detail, timestamp: Date.now() });
        if (mode === 'live') voiceBus.emit('voice.engine', { engine: 'gemini-live', detail, timestamp: Date.now() });
      },
      onUnclear: (heard, code) => {
        // Not run as a command: say the fixed "didn't get that" line and keep listening.
        voiceBus.emit('voice.unclear', { heard, code, timestamp: Date.now() });
        const line = voiceAck(languageRef.current, 'notUnderstood');
        setPillCaption(line);
        void speakerRef.current?.speak(line);
      },
      onInterim: (text) => {
        // The owner talking over a reply stops it (its own echo does not).
        if (speakerRef.current?.isBargeIn(text)) speakerRef.current.stop();
        setPillCaption(text.slice(-60));
        voiceBus.emit('voice.interim', { text, timestamp: Date.now() });
        const partial = parsePartial(text);
        if (partial && partial.intentGuess === 'order.new') {
          setLiveDraft(partial);
        }
      },
      onFinal: (text) => {
        const startTs = Date.now();
        setLiveDraft(null);
        setPillCaption(text);
        transcriptLine('owner', text, true, detectLineLang(text, cmdLangsRef.current.input));
        voiceBus.emit('voice.final', { text, timestamp: startTs });
        // Always call the latest handler: this recognizer outlives renders, and a stale
        // closure would see old state (e.g. no pending proposal when "haan" is spoken).
        handleVoiceCommandRef.current(text, startTs);
      },
      onError: (code, message, nextStep) => {
        setPillError(`${message} ${nextStep}`);
        // Don't close session on recoverable errors
        if (code === 'MIC_DENIED') {
          sessionActiveRef.current = false;
          setSessionState('IDLE');
        }
      },
      onStateChange: (state) => {
        if (state === 'listening') {
          setSessionState('LISTENING');
          setSessionEndReason(null);
        }
      },
      onSessionEnded: (reason) => {
        sessionActiveRef.current = false;
        setSessionEndReason(reason);
        setSessionState('IDLE');
        setPillCaption('');
      },
    });
    recognizerRef.current = rec;
    rec.setLanguage(languageRef.current); // the saved language, before any session starts
    spk.setLive(rec.live); // replies go to the Gemini voice while its session is up

    const cleanupHotkeys = setupHotkeys(
      () => toggleSession(),
      () => setShowVoiceTrace((prev) => !prev)
    );

    return () => {
      cleanupHotkeys();
      rec.stop();
      speakerRef.current?.stop();
    };
    // Created once: a language switch must not tear down a live session (handleLanguageChange
    // retargets the recognizer and speaker instead).
  }, []);

  // ZUBAAN_VOICE_MODE: gemini_only → the Live tool session runs on every page; no browser voice, recognizer or
  // automatic Classic takeover. hybrid → the older behaviour (code kept, unused in gemini_only).
  useEffect(() => {
    if (!voiceMode) return;
    const on = voiceMode === 'gemini_only';
    geminiOnlyRef.current = on;
    (window as any).__zubaanVoiceMode = voiceMode;
    // one voice: every feature's short lines (Deaf, Blindfold, Sign Speak, Picture Bill …) go to the Gemini voice
    setGeminiVoice(on, on ? (text) => speakerRef.current?.speak(text) ?? Promise.resolve() : null);
    recognizerRef.current?.setGeminiOnly(on, on ? { input: cmdLangsRef.current.input, reply: cmdLangsRef.current.reply, hooks: commandHooksRef.current } : null);
    speakerRef.current?.setGeminiOnly(on, (text, reason) => {
      // Gemini could not say the line right (twice) or is not connected: the line stays on screen, never the browser voice
      setNoVoiceBanner({ text, lang: '', note: reason === 'NUMBER_MISMATCH' ? commandText(languageRef.current, 'readOnScreen') : commandText(languageRef.current, 'notConnected') });
      setPillCaption(text);
      setTimeout(() => setNoVoiceBanner(null), 8000);
    });
  }, [voiceMode]);

  // Gemini-only pre-warm: the first click or key press anywhere starts the Live session (browser audio rules need a gesture).
  useEffect(() => {
    if (voiceMode !== 'gemini_only') return;
    const warm = (e: Event) => {
      const el = e.target as HTMLElement | null;
      // the mic / pill buttons start the session themselves; typing in a box is not a reason to open the mic
      if (el?.closest?.('[data-voice="global.mic"],[data-voice^="voice-pill"],[data-voice="mic-toggle"],input,textarea,select')) return;
      if (!sessionActiveRef.current && !(window as any).__zubaanNoPrewarm) void toggleSessionRef.current();
      window.removeEventListener('pointerdown', warm, true);
      window.removeEventListener('keydown', warm, true);
    };
    window.addEventListener('pointerdown', warm, true);
    window.addEventListener('keydown', warm, true);
    return () => { window.removeEventListener('pointerdown', warm, true); window.removeEventListener('keydown', warm, true); };
  }, [voiceMode]);

  // A new (or changed) waiting write: its read-back has not been spoken yet
  // the mark belongs to one proposal and its read-back text: only a different proposal or a changed read-back clears it
  useEffect(() => { if (proposalKey(pendingProposal) !== readbackKeyRef.current) { readbackSpokenAtRef.current = null; readbackKeyRef.current = ''; } }, [pendingProposal?.id, pendingProposal?.readback_text]);

  // Bottom pill: show "ended" for a moment after a session closes (any way it closes).
  const wasSessionActiveRef = useRef(false);
  useEffect(() => {
    if (sessionState !== 'IDLE') {
      wasSessionActiveRef.current = true;
      setPillEnded(false);
      return;
    }
    if (!wasSessionActiveRef.current) return;
    wasSessionActiveRef.current = false;
    setPillEnded(true);
    const timer = setTimeout(() => setPillEnded(false), 2500);
    return () => clearTimeout(timer);
  }, [sessionState]);

  const toggleMicMute = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      recognizerRef.current?.setMuted(next);
      return next;
    });
  }, []);

  // ── Toggle session ──
  const toggleSessionRef = useRef<() => void>(() => {});
  const toggleSession = async () => {
    setPillError(null);
    setShowSuggestions(false);

    if (!sessionActiveRef.current) {
      // START session — stays open until band karo / pill x2 / 10min
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        setAudioStream(stream);
      } catch {
        // Audio stream is optional (used for visualizer); recognition runs independently
      }
      sessionActiveRef.current = true;
      setMicMuted(false);
      recognizerRef.current?.setMuted(false);
      void recognizerRef.current?.startSession(listenLang()); // Gemini Live for hi/en, else browser
      setSessionState('LISTENING');
      setPillCaption(''); // the pill itself says LISTENING: no second 'Listening...' line
    } else {
      // STOP session
      sessionActiveRef.current = false;
      recognizerRef.current?.stop('Session manually stopped');
      speakerRef.current?.stop();
      setSessionState('IDLE');
      setPillCaption('');
      if (audioStream) {
        audioStream.getTracks().forEach(t => t.stop());
        setAudioStream(null);
      }
    }
  };
  toggleSessionRef.current = toggleSession;

  // p50/p90 on /voice-test: every finished voice action records its time from the end of speech
  useEffect(() => voiceBus.on('voice.action_done', (d) => { if (typeof d?.latencyMs === 'number') recordLatency('action', d.latencyMs); }), []);

  // Command Center, offline, reply language with no voice here (not hi/en/kn/mr): text only, never Hindi in its place.
  useEffect(() => {
    const noVoice = commandOpen && earMode !== 'live' && !['hi', 'en', 'kn', 'mr'].includes(cmdLangs.reply);
    speakerRef.current?.setTextOnly(noVoice ? (liveCmdLang(cmdLangs.reply)?.name || cmdLangs.reply) : null);
  }, [commandOpen, earMode, cmdLangs.reply]);

  // Command Center open: the one Live session switches to tool mode (Gemini operates the app). Pre-warm: the
  // token and socket are made as soon as it opens, not when the owner first speaks. Closed: back to normal.
  useEffect(() => {
    const ear = recognizerRef.current;
    if (!ear) return;
    if (commandOpen) {
      ear.setCommand({ input: cmdLangsRef.current.input, reply: cmdLangsRef.current.reply, hooks: commandHooksRef.current });
      if (!sessionActiveRef.current) void toggleSessionRef.current();
    } else if (ear.getCommand()) {
      ear.setCommand(null);
    }
  }, [commandOpen]);

  // ── Speak and resume ──
  const speakAndResume = useCallback(async (text: string) => {
    if (commandOpenRef.current) {
      emitCommandEvent({ type: 'say', text });
      const h = commandHistoryRef.current; if (h.length) h[h.length - 1].assistant = text;
    }
    setSessionState('SPEAKING');
    // Temporarily pause recognizer while speaking to prevent echo
    recognizerRef.current?.abort(true);
    await speakerRef.current?.speak(text);
    resumeListening();
  }, [resumeListening]);

  /**
   * Say a short acknowledgment, and run the action while it is being said
   * (the ack starts first, so the owner hears what is about to happen).
   * A newer command cancels the speech: Speaker.speak() cancels any current utterance.
   */
  const ackThen = useCallback(async (ack: string, action?: () => unknown | Promise<unknown>) => {
    setPillCaption(ack);
    setSessionState('SPEAKING');
    recognizerRef.current?.abort(true);
    const speech = speakerRef.current?.speak(ack) ?? Promise.resolve();
    try {
      if (action) await action();
    } finally {
      await speech;
    }
  }, []);
  const ackThenSpoken = ackThen;

  // ── Execute a single route result ──
  const executeRouteResult = useCallback(async (routeResult: RouterResult, data: any, startTs: number) => {
    if (commandOpenRef.current) emitCommandEvent({ type: 'route', intent: routeResult.intent, args: { target: routeResult.module || (routeResult.entities as any)?.target } });
    const captionTs = Date.now();
    voiceBus.emit('voice.dispatch', { intent: routeResult.intent, latencyMs: captionTs - startTs });

    // ── Session stop ──
    if (routeResult.intent === 'session.stop') {
      setPillCaption(t(language).sessionStopped);
      sessionActiveRef.current = false;
      recognizerRef.current?.stop('Voice: "band karo"');
      setSessionState('IDLE');
      speakerRef.current?.speak(t(language).sessionStopped);
      return;
    }

    // ── Ambiguous nav ──
    if (routeResult.intent === 'nav.ambiguous') {
      const prompt = (routeResult.entities?.prompt as string) || 'Kaunsa module kholna hai?';
      setPillCaption(prompt);
      await speakAndResume(prompt);
      return;
    }

    // ── Navigation (ack first, then open) ──
    if (routeResult.intent === 'nav.open' && routeResult.module) {
      const targetMod = routeResult.module;
      setHighlightedRowId(targetMod);
      flashVoiceControl(`nav-${targetMod}`);
      await ackThen(voiceAck(language, 'open', { name: screenLabel(targetMod, language) }), async () => {
        await new Promise((r) => setTimeout(r, 350)); // let the row highlight show
        setHighlightedRowId(null);
        navigateTo(targetMod);
        voiceBus.emit('voice.action_done', { intent: 'nav.open', module: targetMod, latencyMs: Date.now() - startTs });
      });
      resumeListening();
      return;
    }

    // ── Back (real history) ──
    if (routeResult.intent === 'nav.back') {
      flashVoiceControl('global-back');
      await ackThen(voiceAck(language, historyRef.current.length || currentScreenRef.current !== 'home' ? 'back' : 'noHistory'), () => goBack());
      resumeListening();
      return;
    }

    // ── Language switch ──
    if (routeResult.intent === 'lang.switch' && routeResult.entities?.language) {
      const newLang = routeResult.entities.language as Language;
      handleLanguageChange(newLang);
      const line = voiceAck(newLang, 'langSwitched');
      setPillCaption(line);
      await speakAndResume(line);
      return;
    }

    // ── Debug ──
    if (routeResult.intent === 'debug.show') {
      navigateTo('voice-test');
      setPillCaption('Voice diagnostics');
      resumeListening();
      return;
    }

    // ── Help ──
    if (routeResult.intent === 'help') {
      setPillCaption(t(language).help);
      const helpScreen = (HELP_SCREENS as string[]).includes(currentScreenRef.current) ? (currentScreenRef.current as HelpScreen) : 'home';
      toggleHelpCard(true);
      await speakAndResume(helpSpoken(language, helpScreen));
      return;
    }

    // ── Hisaab ──
    if (routeResult.intent === 'hisaab') {
      await ackThen(voiceAck(language, 'open', { name: screenLabel('daily-hisaab', language) }), () => navigateTo('daily-hisaab'));
      resumeListening();
      return;
    }

    // ── Replay ──
    if (data.replay) {
      const { hash_badge, customer_name, transcript } = data.replay;
      setPillCaption(`[${hash_badge}] ${customer_name}: "${transcript}"`);
      if (customer_name) setSelectedCustomer(customer_name);
      setReplayAudio(data.replay);
      await speakAndResume(`${customer_name} — ${t(language).replay}`);
      return;
    }

    // ── Pending proposal (consequential action) ──
    if (data.pending_proposal) {
      setPendingProposal(data.pending_proposal);
      const readback = data.pending_proposal.readback_text || t(language).confirmPrompt;
      setPillCaption(readback.slice(0, 60));
      setSessionState('SPEAKING');
      recognizerRef.current?.abort(true);
      await speakerRef.current?.speak(readback);
      // Resume listening to wait for "haan" / "nahi"
      resumeListening();
      return;
    }

    // ── Executed proposal (confirmed) ──
    if (data.executed_proposal) {
      setPendingProposal(null);
      setPillCaption(t(language).confirmed);
      fetchStats();
      if (data.executed_proposal.token) {
        // the address a phone can open, asked now (npm run share may have started since): share tunnel, else Wi-Fi IP
        const baseUrl = (await fetch('/api/config').then((r) => r.json()).then((c) => c?.link_base as string | undefined).catch(() => undefined)) || publicBaseUrl || window.location.origin;
        const guestUrl = `${baseUrl}/c/${data.executed_proposal.token}`;
        const waUrl = await cardWaLink(data.executed_proposal.token, guestUrl, languageRef.current);
        setLastCreatedSendLink({ link: guestUrl, waLink: waUrl }); setQrBig(false);
        try { navigator.clipboard?.writeText(guestUrl); } catch { }
      }
      await speakAndResume(t(language).confirmed);
      return;
    }

    // ── Cancelled proposal ──
    if (data.cancelled_proposal) {
      setPendingProposal(null);
      if (commandOpenRef.current) emitCommandEvent({ type: 'rejected' });
      setPillCaption(t(language).cancelled);
      await speakAndResume(t(language).cancelled);
      return;
    }

    // ── Risk query → navigate to FutureSight ──
    if (routeResult.intent === 'risk.query') {
      await ackThen(voiceAck(language, 'open', { name: screenLabel('futuresight', language) }), () => navigateTo('futuresight'));
      resumeListening();
      return;
    }

    // ── Order verify ──
    if (routeResult.intent === 'order.verify') {
      setPillCaption(t(language).verify);
      if (routeResult.entities?.customer_name) setSelectedCustomer(routeResult.entities.customer_name as string);
      // On an open order, press the real Verify button (read-only chain check)
      if (findControl('pl-verify')) {
        await ackThen(t(language).verify, () => { void pressByDataVoice('pl-verify'); });
        return;
      }
      await speakAndResume(t(language).verify);
      return;
    }

    // ── Order history ──
    if (routeResult.intent === 'order.history') {
      setPillCaption(t(language).history);
      if (routeResult.entities?.customer_name) setSelectedCustomer(routeResult.entities.customer_name as string);
      await speakAndResume(t(language).history);
      return;
    }

    // ── Confirm yes & send ──
    if (routeResult.intent === 'confirm.yes_and_send') {
      if (pendingProposal) {
        await confirmProposal();
        setPillCaption(t(language).sendPrompt);
        await speakAndResume(t(language).sendPrompt);
      } else {
        resumeListening();
      }
      return;
    }

    // ── Confirm yes ──
    if (routeResult.intent === 'confirm.yes') {
      flashVoiceControl('confirm-yes');
      if (pendingProposal) {
        await confirmProposal();
      } else {
        resumeListening();
      }
      return;
    }

    // ── Confirm no ──
    if (routeResult.intent === 'confirm.no') {
      flashVoiceControl('confirm-no');
      if (pendingProposal) {
        await rejectProposal();
      } else {
        resumeListening();
      }
      return;
    }

    // ── Default: resume listening ──
    resumeListening();
  }, [language, previousScreen, navigateTo, goBack, ackThen, speakAndResume, resumeListening, fetchStats, publicBaseUrl, pendingProposal]);

  // ── "Read this out": spoken from templates, numbers from the API ──
  const readCurrentScreen = useCallback(async (): Promise<string> => {
    const screen = currentScreenRef.current;
    try {
      if (screen === 'commitment-detail' && selectedCommitmentRef.current != null) {
        const c = await (await fetch(`/api/commitments/${selectedCommitmentRef.current}`)).json();
        return readOutText(language, 'order', {
          name: c.customer_name || '',
          total: Number(c.total_amount || 0),
          advance: Number(c.advance_paid || 0),
          balance: Number(c.balance || 0),
        });
      }
      if (screen === 'home' || screen === 'daily-hisaab' || screen === 'futuresight') {
        const s = await (await fetch('/api/stats')).json();
        return readOutText(language, 'home', {
          open: Number(s.openPromises || 0),
          collect: Number(s.toCollect || 0),
          risk: Number(s.itemsAtRisk || 0),
        });
      }
    } catch { /* fall through to the screen name */ }
    return readOutText(language, 'screen', { name: screenLabel(screen, language) });
  }, [language]);

  // ── Run the steps of an AI brain plan, in order, each with a spoken ack first ──
  const runBrainSteps = useCallback(async (brainData: any, text: string, ts: number, opts: { quiet?: boolean; lines?: string[] } = {}) => {
    // quiet: a Command Center tool call. The UI work is the same, but the lines are collected and handed back
    // to Gemini as the tool result's say line instead of being spoken here (one voice at a time).
    const quiet = Boolean(opts.quiet);
    const collected = opts.lines || [];
    const ackThen = async (line: string, action?: () => unknown | Promise<unknown>) => {
      if (!quiet) return ackThenSpoken(line, action);
      if (line) collected.push(line);
      if (action) await action();
    };
    const sayLine = async (line: string) => { if (quiet) { if (line) collected.push(line); return; } await speakerRef.current?.speak(line); };
    // quiet (a Live tool call): the cursor is visual only; the real action runs at once and never waits for the glide
    const ghost = async (target: Element | string | null | undefined, label = ''): Promise<boolean> => (quiet ? ghostFire(target, label) : ghostTo(target, label));
    const ghostAfter = async (ms: number, target: () => Element | string | null | undefined, label = '', screen = '') => {
      if (quiet) {
        // next frames, once the element is drawn; skipped if another step already changed the page (never late, never blocking)
        let n = 0;
        const tick = () => {
          const on = !screen || document.documentElement.dataset.screen === screen;
          const el = on ? target() : null;
          if (el) { ghostFire(el, label); return; }
          if (++n < 12) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        return;
      }
      await new Promise((r) => setTimeout(r, ms));
      await ghostTo(target(), label);
    };
    const token = commandTokenRef.current;
    const results: any[] = brainData.execution?.results || [];
    const stale = () => token !== commandTokenRef.current;
    let proposalShown = false;
    let skipped = 0;
    let lastSpoken = '';

    const ackOpen = (screen: string) => voiceAck(language, 'open', { name: screenLabel(screen, language) });
    const pressAlias: Record<string, string> = {
      ui_copy_link: 'pl-copy-link',
      ui_open_whatsapp: 'pl-whatsapp',
      ui_verify_record: 'pl-verify',
      ui_play_voice: 'pl-play-voice',
    };

    sequenceRunningRef.current = true;
    try {
      for (const r of results) {
        if (stale()) return;
        if (commandOpenRef.current && !quiet) emitCommandEvent({ type: 'step', index: results.indexOf(r), result: { skipped: r.skipped, success: r.success, proposal: Boolean(r.proposal) } });
        const tool = String(r.step?.tool || '');
        const args = r.step?.args || {};
        const data = r.result_data || {};

        if (r.skipped) { skipped++; continue; }

        // Write → proposal card + readback (numbers from code). Never saved without "haan".
        if (r.proposal) {
          setPendingProposal(r.proposal);
          proposalShown = true;
          if (r.proposal.kind === 'order.new') {
            const c = quiet ? ownerClipRing.last() : null;
            ownerClipRef.current = c ? { ...c, transcript: text } : null;
            (window as any).__zubaanClipLog?.push({ step: 'snapshot', quiet, ms: c?.ms ?? 0, ring: ownerClipRing.debug() });
          }
          const readback = r.spoken_reply || t(language).confirmPrompt;
          setPillCaption(`${voiceAck(language, 'draftReady')} — ${readback}`.slice(0, 120));
          if (!quiet) recognizerRef.current?.abort(true);
          await sayLine(readback);
          continue;
        }

        if (!r.success) {
          if (data.client_action === 'not_found') {
            await ackThen(voiceAck(language, 'notFound', { name: data.name || '' }));
          }
          continue;
        }

        switch (data.client_action || tool) {
          case 'show_visual':
          case 'memory_list': {
            // a chart/card built by the server from the database; drawn in the Command Center (numbers from code)
            if (data.visual) emitCommandEvent({ type: 'visual', visual: data.visual });
            await ackThen(r.spoken_reply || '');
            break;
          }
          case 'nav_open':
          case 'nav_screen':
          case 'nav_home': {
            const screen = tool === 'nav_home' ? 'home' : normalizeScreen(args.target || args.screen);
            if (!screen) {
              await ackThen(voiceAck(language, 'notFound', { name: String(args.target || args.screen || '') }));
              break;
            }
            // ghost cursor: to the screen's control when it is drawn (Home), then the page opens; else spotlight the new page
            const viaControl = await ghost(`nav-${screen}`, screen);
            flashVoiceControl(`nav-${screen}`);
            await ackThen(screen === 'home' ? voiceAck(language, 'home') : ackOpen(screen), () => navigateTo(screen));
            if (!viaControl) await ghostAfter(120, () => screenRoot(screen), screen, screen);
            ghostRelease();
            break;
          }
          case 'nav_back':
            await ackThen(voiceAck(language, historyRef.current.length || currentScreenRef.current !== 'home' ? 'back' : 'noHistory'), () => goBack());
            break;
          case 'open_order':
            // ghost cursor: to the customer's row when the list is on screen, then the order opens
            await ghost(rowFor(String(data.customer_name || '')), String(data.customer_name || ''));
            await ackThen(voiceAck(language, 'openOrder', { name: data.customer_name }), () => openOrder(Number(data.commitment_id)));
            ghostRelease();
            if (data.then_press) await pressByDataVoice(String(data.then_press), 2500);
            if (data.then_point) {
              // WhatsApp: the ghost cursor points at the button and it pulses; the owner taps it once (never pressed by code)
              let el: Element | null = null;
              for (let i = 0; i < 25 && !el; i++) { el = document.querySelector(`[data-voice="${String(data.then_point)}"]`); if (!el) await new Promise((r) => setTimeout(r, 100)); }
              if (el) {
                (el as HTMLElement).scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
                el.setAttribute('data-tap-here', '1');
                window.setTimeout(() => el?.removeAttribute('data-tap-here'), 12000);
                await ghost(el, voiceAck(language, 'waTapOnce'));
                ghostRelease(4000);
              }
              if (r.spoken_reply) await sayLine(r.spoken_reply);
            }
            break;
          case 'wa_offer': {
            // the prepared message: a preview card; WhatsApp opens only after the owner's yes (report_owner_reply)
            setWaOffer({ name: String(data.customer_name || ''), message: String(data.message || ''), wa_url: String(data.wa_url || ''), app_url: String(data.app_url || ''), phone: data.phone || null, link_problem: data.link_problem || null, at: Date.now(), opened: null });
            if (r.spoken_reply) await sayLine(r.spoken_reply);
            break;
          }
          case 'navigate': {
            const screen = normalizeScreen(data.screen);
            if (screen) {
              flashVoiceControl(`nav-${screen}`);
              if (r.spoken_reply) {
                navigateTo(screen);
                await ackThen(r.spoken_reply);
                lastSpoken = r.spoken_reply;
              } else {
                await ackThen(ackOpen(screen), () => navigateTo(screen));
              }
            }
            break;
          }
          case 'dispute_focus': {
            setDisputeFocusId(Number(data.dispute_id));
            navigateTo('dispute-twin');
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'panch_open': {
            // Panch speaks its own lines and listens to both sides; started after this step returns
            navigateTo('dispute-twin');
            if (data.dispute_id) setDisputeFocusId(Number(data.dispute_id));
            window.setTimeout(() => window.dispatchEvent(new CustomEvent('zubaan:panch-open', { detail: { name: String(data.customer_name || '') } })), 0);
            break;
          }
          case 'interpreter_open': {
            // the counter interpreter speaks its own lines (consent first) and has the floor; started after this step returns
            navigateTo('ek-sauda');
            window.setTimeout(() => window.dispatchEvent(new CustomEvent('zubaan:interpreter-open', { detail: { lang: data.customer_language || null } })), 0);
            break;
          }
          case 'voice_note_pick': {
            // a browser opens the file dialog only on a real tap: show the page, prefill the hint, point at the button
            navigateTo('awaaz-order');
            window.setTimeout(() => {
              window.dispatchEvent(new CustomEvent('zubaan:voice-note-pick', { detail: { hint: String(data.hint || '') } }));
              void ghostTo('[data-voice="vn-pick"]', tx('Voice note chuniye'));
            }, 150);
            break;
          }
          case 'records_open': {
            // Records: open the page, then apply the filters / highlight the voice asked for (read-only)
            if (currentScreenRef.current !== 'records') navigateTo('records');
            const detail = { tab: data.tab || null, status: data.status || null, period: data.period || null, q: data.q || null, sort: data.sort || null, highlight: data.highlight || null };
            window.setTimeout(() => {
              window.dispatchEvent(new CustomEvent('zubaan:records-filter', { detail }));
              const target = data.highlight ? `[data-testid="rc-card-${data.highlight}"]` : data.tab ? `[data-testid="rc-tab-${data.tab}"]` : '[data-testid="rc-cards"]';
              void ghostTo(target, tx('Records'));
            }, 200);
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'qr_show': {
            // QR: show the scan-to-confirm code of the latest customer link (read-only; the link already exists)
            if (data.link) {
              setLastCreatedSendLink({ link: data.link, waLink: await cardWaLink(data.token, data.link, languageRef.current) });
              setQrBig(true);
            }
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'updates_show': {
            // Updates: shown only because the owner asked; the panel lists the same items the voice says
            setUpdatesView({ items: data.items || [], all_clear: !!data.all_clear, checked_at: data.checked_at || new Date().toISOString() });
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'records_export': {
            if (currentScreenRef.current !== 'records') navigateTo('records');
            window.setTimeout(() => window.dispatchEvent(new CustomEvent('zubaan:records-export', { detail: { format: data.format || 'csv' } })), 400);
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'worker_open': {
            // Worker Wages: show the page; with a worker id, open that worker's week sheet
            if (currentScreenRef.current !== 'worker-wages') navigateTo('worker-wages');
            if (data.worker_id) window.setTimeout(() => window.dispatchEvent(new CustomEvent('zubaan:worker-open', { detail: { worker_id: data.worker_id } })), 150);
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'smart_cut_open': {
            // Smart Cut: the page shows the same plan the voice line used (pattern, layout, cloth to buy)
            smartCutInbox.input = data.input || null;
            if (currentScreenRef.current !== 'smart-cut') navigateTo('smart-cut');
            window.setTimeout(() => { window.dispatchEvent(new CustomEvent(SMART_CUT_EVENT)); void ghostTo('[data-testid="cut-buy"]', 'Smart Cut'); }, 120);
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'design_lock_open': {
            // Design Lock: the sketch the owner described (a draft; sending only proposes)
            if (data.spec) designLockInbox.draft = { spec: data.spec, changed: data.changed || [], customer: data.customer || null, commitment_id: data.commitment_id ?? null };
            if (currentScreenRef.current !== 'design-lock') navigateTo('design-lock');
            window.setTimeout(() => { window.dispatchEvent(new CustomEvent(DESIGN_LOCK_EVENT)); void ghostTo('[data-testid="dl-sketches"]', 'Design Lock'); }, 120);
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'picture_bill_show': {
            pictureBillInbox.pick = { commitment_id: data.commitment_id ?? null, customer_lang: data.customer_lang ?? null };
            if (currentScreenRef.current !== 'picture-bill') navigateTo('picture-bill');
            window.setTimeout(() => { window.dispatchEvent(new CustomEvent(PICTURE_BILL_EVENT)); void ghostTo('[data-voice="pb-listen"]', 'Picture Bill'); }, 120);
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'access_mode': {
            // access modes change only this device's screen and voice; the screens that need a camera or mic open too
            const mode = String(data.mode || '');
            if (mode === 'menu') { navigateTo('access'); if (r.spoken_reply) await ackThen(r.spoken_reply); break; }
            const on = data.on !== false;
            // the big caption overlay is Deaf Mode only: a model call turns it on only when the owner's words asked for it by name
            if (on && mode === 'deaf' && !asksDeafOn(text) && !asksDeafOn(lastOwnerLine())) break;
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            setAccess(mode as AccessMode, on);
            if (on && mode === 'blindfold' && currentScreenRef.current !== 'blindfold') navigateTo('blindfold');
            if (on && mode === 'deaf' && currentScreenRef.current !== 'deaf-mode') navigateTo('deaf-mode');
            if (on && mode === 'signspeak') { if (currentScreenRef.current !== 'sign-speak') navigateTo('sign-speak'); window.setTimeout(() => window.dispatchEvent(new CustomEvent(SIGN_SPEAK_EVENT)), 250); }
            break;
          }
          case 'note_scan': {
            // Blindfold: the camera opens and reads the note in front of it (a browser asks once for the camera)
            blindfoldInbox.action = 'scan';
            if (currentScreenRef.current !== 'blindfold') navigateTo('blindfold');
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            window.setTimeout(() => window.dispatchEvent(new CustomEvent(BLINDFOLD_EVENT)), 150);
            break;
          }
          case 'change_show': {
            blindfoldInbox.action = 'change';
            blindfoldInbox.change = { price: Number(data.price), paid: Number(data.paid) };
            if (currentScreenRef.current !== 'blindfold') navigateTo('blindfold');
            window.setTimeout(() => window.dispatchEvent(new CustomEvent(BLINDFOLD_EVENT)), 150);
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'bill_camera': {
            // Bill Check: the page opens and the camera starts (a browser permission prompt is the owner's own tap)
            navigateTo('bill-check');
            window.setTimeout(() => {
              window.dispatchEvent(new CustomEvent('zubaan:bill-camera'));
              void ghostTo('[data-voice="bc-camera"]', tx('Camera kholo'));
            }, 150);
            break;
          }
          case 'voice_note_updated': {
            if (currentScreenRef.current !== 'awaaz-order') navigateTo('awaaz-order');
            break;
          }
          case 'play_clip': {
            // "play Meena's reply": the slip opens and the clip code picked plays there (the line names its time)
            setSlipFocusId(Number(data.commitment_id));
            setPlayClipId(Number(data.recording_id));
            navigateTo('baatchet');
            if (r.spoken_reply) await ackThen(r.spoken_reply);
            break;
          }
          case 'replay': {
            // Same server path as Classic: DB lookup + hash badge + audio URL
            const name = String(data.customer_name || '');
            const res = await fetch('/api/route', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: name ? `${name} ne kya bola tha` : text, language }),
            });
            const rd = await res.json();
            if (rd.replay && rd.replay.audio_url) {
              setPillCaption(`[${rd.replay.hash_badge}] ${rd.replay.customer_name}: "${rd.replay.transcript}"`);
              if (rd.replay.customer_name) setSelectedCustomer(rd.replay.customer_name);
              setReplayAudio(rd.replay);
              await ackThen(`${rd.replay.customer_name} — ${t(language).replay}`);
            } else {
              await ackThen(voiceAck(language, 'notFound', { name }));
            }
            break;
          }
          case 'ui_press': {
            const action = actionRegistry.getById(String(args.control));
            if (!action) break;
            // A screen's nav control is only drawn on Home: from any other screen, open that screen directly
            if (/^nav\./.test(action.id) && action.dataVoiceId && !findControl(action.dataVoiceId)) {
              const target = action.id.slice(4);
              await ackThen(voiceAck(language, 'press', { name: actionLabel(action, language) }), () => navigateTo(target));
              await ghostAfter(120, () => screenRoot(target), actionLabel(action, 'en'), target);
              ghostRelease();
              break;
            }
            // Open the control's own screen first if it is not on this one
            if (action.dataVoiceId && !findControl(action.dataVoiceId) && action.screen && action.screen !== currentScreenRef.current) {
              navigateTo(action.screen);
            }
            await ackThen(voiceAck(language, 'press', { name: actionLabel(action, language) }), async () => {
              const ok = await pressControl(action.id, 2000);
              if (!ok) await sayLine(voiceAck(language, 'notFound', { name: actionLabel(action, language) }));
            });
            break;
          }
          case 'ui_copy_link':
          case 'ui_open_whatsapp':
          case 'ui_verify_record':
          case 'ui_play_voice': {
            const id = pressAlias[data.client_action || tool];
            const action = actionRegistry.getAll().find((a) => a.dataVoiceId === id);
            const label = action ? actionLabel(action, language) : id;
            await ackThen(voiceAck(language, 'press', { name: label }), async () => {
              const ok = await pressByDataVoice(id, 2000);
              if (!ok) await sayLine(voiceAck(language, 'notFound', { name: label }));
            });
            break;
          }
          case 'ui_scroll': {
            const dir = String(args.direction || 'down');
            const key = dir === 'top' ? 'scrollTop' : dir === 'up' ? 'scrollUp' : 'scrollDown';
            await ghost(document.querySelector('[data-testid="command-panel"] > *') || document.querySelector('[data-voice$="-screen"]'), 'scroll');
            ghostRelease(900);
            await ackThen(voiceAck(language, key), () => {
              scrollFront(dir === 'top' || dir === 'bottom' || dir === 'up' ? dir : 'down'); // the panel or page in front
            });
            break;
          }
          case 'settings_change_language': {
            const raw = String(args.language || '').toLowerCase();
            const map: Record<string, Language> = { hi: 'hi-IN', 'hi-in': 'hi-IN', en: 'en-IN', 'en-in': 'en-IN', kn: 'kn-IN', 'kn-in': 'kn-IN', mr: 'mr-IN', 'mr-in': 'mr-IN', hindi: 'hi-IN', english: 'en-IN', kannada: 'kn-IN', marathi: 'mr-IN' };
            const nl = map[raw];
            if (nl) {
              handleLanguageChange(nl);
              await ackThen(t(nl).confirmed);
            }
            break;
          }
          case 'settings_change_brain_mode': {
            const mode = String(args.mode || '');
            if (['ai', 'classic', 'auto', 'gemini'].includes(mode)) {
              setBrainMode(mode);
              fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brain_mode: mode }) }).catch(() => {});
              await ackThen(mode === 'classic' ? t(language).classicModeOn : mode === 'auto' ? t(language).autoModeOn : mode === 'gemini' ? brainUi(language, 'geminiModeOn') : t(language).aiModeOn);
            }
            break;
          }
          case 'session_help':
            await ackThen(t(language).helpPrompt);
            break;
          case 'session_undo':
            if (pendingProposal) await rejectProposal();
            else await ackThen(voiceAck(language, 'back'), () => goBack());
            break;
          case 'session_stop':
            sessionActiveRef.current = false;
            recognizerRef.current?.stop('Voice: stop');
            void sayLine(t(language).sessionStopped);
            setSessionState('IDLE');
            return;
          default: {
            // Reads (balance, slips): open the slip screen if asked, speak the DB-backed answer
            if (data.open_slip) {
              setSlipFocusId(data.open_slip.commitment_id);
              navigateTo('baatchet');
            } else if (data.commitment_id != null && data.navigate_to === 'baatchet') {
              setSlipFocusId(data.commitment_id);
              navigateTo('baatchet');
            }
            if (r.spoken_reply) {
              await ackThen(r.spoken_reply);
              lastSpoken = r.spoken_reply;
            }
          }
        }
      }

      if (stale()) return;
      if (proposalShown && skipped > 0) {
        await ackThen(voiceAck(language, 'stepsSkipped'));
      }
      if (!proposalShown && !lastSpoken && results.length === 0 && brainData.execution?.overall_reply) {
        await ackThen(brainData.execution.overall_reply);
      }
      voiceBus.emit('voice.action_done', { intent: 'brain.plan', latencyMs: Date.now() - ts });
      if (commandOpenRef.current && !quiet) emitCommandEvent({ type: 'steps-done' });
    } finally {
      if (!stale()) {
        sequenceRunningRef.current = false;
        if (!quiet) resumeListening();
      }
    }
  }, [language, navigateTo, openOrder, goBack, ackThen, resumeListening, handleLanguageChange, pendingProposal]);

  // ── Command Center: Gemini Live tool calls. Each one runs on the server (validatePlan + executePlan; a write only
  //    becomes a proposal), then the SAME UI steps run here, and only then is the result handed back to Gemini. ──
  applyCommandLanguageRef.current = (sw: LangSwitch) => {
    const prev = cmdLangsRef.current;
    const next = { ...prev };
    // Gemini-only: ONE app language for the screen and her voice; any of input/reply/screen asked sets all three
    const appSwitchAt = performance.now();
    if (geminiOnlyRef.current) {
      const want = [sw.reply, sw.screen, sw.input].map((c) => (c ? liveCmdLang(c) : null)).find(Boolean);
      if (want) sw = { input: want.code, reply: want.code, screen: want.code };
    }
    if (sw.input && liveCmdLang(sw.input)) next.input = liveCmdLang(sw.input)!.code;
    if (sw.reply && liveCmdLang(sw.reply)) next.reply = liveCmdLang(sw.reply)!.code;
    if (sw.screen && liveCmdLang(sw.screen)) next.screen = liveCmdLang(sw.screen)!.code;
    cmdLangsRef.current = next;
    setCmdLangs(next);
    emitCommandEvent({ type: 'languages', ...next });
    if (next.screen !== prev.screen && ['hi', 'en', 'kn', 'mr'].includes(next.screen)) handleLanguageChange(`${next.screen}-IN` as Language, { fromVoice: true });
    if (next.input !== prev.input || next.reply !== prev.reply) {
      // The Live setup (and its languages) is locked per token: reconnect once Gemini has finished its line,
      // resuming the session so the conversation carries over.
      const t0 = performance.now();
      const tick = () => {
        const ear = recognizerRef.current;
        if (!ear || (!commandOpenRef.current && !geminiOnlyRef.current)) return;
        if (ear.live.isPlaying() && performance.now() - t0 < 4000) { setTimeout(tick, 100); return; }
        ear.setCommand({ input: next.input, reply: next.reply, hooks: commandHooksRef.current }, { resume: true });
        // switch time: from the request to the new session being live (resumed)
        const until = () => { if (recognizerRef.current?.live.isReady()) { const ms = Math.round(performance.now() - appSwitchAt); (window as any).__zubaanLangSwitchMs = ms; emitCommandEvent({ type: 'language-switched', ms, lang: next.reply }); } else if (performance.now() - appSwitchAt < 15000) setTimeout(until, 50); };
        setTimeout(until, 50);
      };
      setTimeout(tick, 300);
    }
    return { ok: true, say: geminiOnlyRef.current ? appLangSwitchLine(next.reply) : langSwitchLine(languageRef.current, next) };
  };

  runCommandToolRef.current = async (call, heard) => {
    emitCommandEvent({ type: 'tool-start', name: call.name, args: call.args, heard });
    const L = languageRef.current;
    let result: CommandToolResult;
    try {
      if (isCommandClientTool(call.name)) {
        if (call.name === 'open_command_center') { openCommand(); result = { ok: true, say: commandText(L, 'welcome') }; }
        else if (call.name === 'exit_command_center') { exitCommand(); result = { ok: true, say: commandText(L, 'bye') }; }
        else if (call.name === 'stop') { speakerRef.current?.stop(); result = { ok: true, say: '' }; }
        else if (call.name === 'end_session') {
          result = { ok: true, say: commandText(L, 'sessionEnd') };
          // close once her short line has played
          const t0 = performance.now();
          const tick = () => {
            const ear = recognizerRef.current;
            if (ear?.live.isPlaying() && performance.now() - t0 < 4000) { setTimeout(tick, 150); return; }
            if (sessionActiveRef.current) void toggleSessionRef.current();
          };
          setTimeout(tick, 600);
        }
        else if (call.name === 'report_owner_reply') {
          const ear = recognizerRef.current;
          const latest = ear?.live.currentHeard() || liveHeardRef.current || '';
          const wa = !pendingProposalRefEarly.current ? waOfferRef.current : null;
          if (wa) {
            // the WhatsApp question: the same code gate as a write (the owner's own yes words, within 30 s of asking)
            const d = decideLiveOwnerReply({ intent: String(call.args?.intent || 'unclear'), pending: true, readbackSpokenAt: wa.at, reply: String(call.args?.reply || latest), latestTranscript: latest });
            emitCommandEvent({ type: 'owner-decision', action: d.action, reason: (d as any).reason });
            if (d.action === 'confirm') { const how = openWhatsAppNow(wa); result = { ok: true, say: waLine('open', wa.name), data: { whatsapp: how, sent: false } }; }
            else if (d.action === 'reject') { setWaOffer(null); result = { ok: true, say: waLine('no', wa.name), data: { whatsapp: 'cancelled' } }; }
            else if (d.action === 'ignore') result = { ok: true, say: '', data: { whatsapp: 'waiting' } };
            else { setWaOffer({ ...wa, at: Date.now() }); result = { ok: true, say: waLine('ask', wa.name), data: { whatsapp: 'asked_again' } }; }
          } else {
            const d = decideLiveOwnerReply({ intent: String(call.args?.intent || 'unclear'), pending: Boolean(pendingProposalRefEarly.current), readbackSpokenAt: readbackSpokenAtRef.current, reply: String(call.args?.reply || latest), latestTranscript: latest });
            result = await applyOwnerDecisionRef.current(d);
          }
        }
        else if (call.name === 'read_screen') {
          const readHost = () => {
            const root = (document.querySelector('[data-screen-host]') as HTMLElement | null) || document.body;
            return (root.innerText || '').replace(/\s+\n/g, '\n').replace(/\n{2,}/g, '\n').trim().slice(0, 1500);
          };
          // a screen just opened may still be loading its rows: read once the text holds still (max 1.5 s)
          let text = readHost();
          for (let i = 0; i < 15; i++) {
            await new Promise((r) => setTimeout(r, 100));
            const again = readHost();
            if (again === text && again && !/loading|load ho rah|लोड हो रह/i.test(again)) break;
            text = again;
          }
          result = { ok: true, say: '', data: { screen: currentScreenRef.current, screen_text: text } };
        }
        else result = applyCommandLanguageRef.current(call.args as LangSwitch);
      } else {
        const sentAt = performance.now();
        const res = await fetch('/api/command/tool', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: call.name, args: call.args, text: heard, context: { language: L, reply: cmdLangsRef.current.reply, current_screen: currentScreenRef.current, selected_commitment_id: selectedCommitmentRef.current } }),
        });
        const j = await res.json().catch(() => ({}));
        // real server stages: plan checked and tool/database done (server clock offsets from the request), response here
        if (j.timing) { emitCommandEvent({ type: 'stage', stage: 'check', at: sentAt + Number(j.timing.check_ms || 0) }); emitCommandEvent({ type: 'stage', stage: 'exec', at: sentAt + Number(j.timing.exec_ms || 0) }); }
        emitCommandEvent({ type: 'stage', stage: 'server-done', at: performance.now() });
        if (j.execution) {
          const lines: string[] = [];
          await runBrainSteps(j, heard, Date.now(), { quiet: true, lines });
          const panchOpen = (j.execution?.results || []).some((x: any) => x?.result_data?.client_action === 'panch_open' || x?.result_data?.client_action === 'interpreter_open');
          result = { ...j.tool_result, say: panchOpen ? '' : lines.filter(Boolean).join(' ') || j.tool_result?.say || '' };
        } else {
          result = j.tool_result || { ok: false, say: '', error: `HTTP_${res.status}` };
        }
        if (call.name === 'nav_open') {
          const f = COMMAND_FEATURES.find((x) => x.screen === String(call.args?.target || '') && x.id !== 'customer-link');
          if (f && f.verdict !== 'working') {
            const cl = String(L).startsWith('en') ? 'en' : 'hi';
            result = { ...result, ok: true, say: commandText(L, 'notReady', { label: f.label[cl], reason: f.reason?.[cl] || '' }).trim(), data: { ...(result.data || {}), ready: false } };
          }
        }
      }
    } catch (e: any) {
      result = { ok: false, say: commandText(L, 'error'), error: `COMMAND_TOOL_NETWORK: ${String(e?.message || e).slice(0, 60)}` };
    }
    // the UI work is applied: stamp when the browser has painted it (two frames), without holding the response back
    requestAnimationFrame(() => requestAnimationFrame(() => emitCommandEvent({ type: 'stage', stage: 'ui-rendered', at: performance.now() })));
    emitCommandEvent({ type: 'tool-done', name: call.name, ok: result.ok, proposal: Boolean((result as any).proposal), error: result.error, say: result.say });
    return result;
  };

  // ── Handle voice command ──
  // ── Bolo Aur Becho: speak the screen's reply; an order proposal goes to the existing "haan" flow ──
  const presentShopReply = useCallback(async (r: ShopReply) => {
    if (r.say) await ackThen(r.say);
    if (r.proposal) {
      // same steps as the pending-proposal branch of executeRouteResult: read back, wait for "haan"/"nahi"
      setPendingProposal(r.proposal);
      const readback = r.proposal.readback_text || t(language).confirmPrompt;
      setPillCaption(readback.slice(0, 60));
      setSessionState('SPEAKING');
      recognizerRef.current?.abort(true);
      await speakerRef.current?.speak(readback);
    }
    resumeListening();
  }, [ackThen, resumeListening, language]);
  // "Call the Panch" (voice tool or the page's button): the Panch overlay opens on that case and speaks for itself
  useEffect(() => {
    const onOpen = async (e: Event) => {
      const name = String((e as CustomEvent).detail?.name || '').trim();
      for (let i = 0; i < 30 && !panchController.handle; i++) await new Promise((r) => setTimeout(r, 50));
      const reply = await panchController.handle?.(name ? `${name} ke liye panch bulao` : 'panch bulao', Boolean(pendingProposalRef.current));
      if (reply && !reply.silent) await presentShopReply(reply);
    };
    window.addEventListener('zubaan:panch-open', onOpen);
    return () => window.removeEventListener('zubaan:panch-open', onOpen);
  }, [presentShopReply]);
  // "Start interpreter" (Live tool interpreter_start): the Ek Sauda page opens and its controller starts (consent first)
  useEffect(() => {
    const onOpen = async (e: Event) => {
      const lang = (e as CustomEvent).detail?.lang ?? null;
      if (currentScreenRef.current !== 'ek-sauda') navigateTo('ek-sauda');
      for (let i = 0; i < 30 && !interpreterController.handle; i++) await new Promise((r) => setTimeout(r, 50));
      if (!interpreterController.active()) interpreterController.open(lang);
    };
    window.addEventListener('zubaan:interpreter-open', onOpen);
    return () => window.removeEventListener('zubaan:interpreter-open', onOpen);
  }, [navigateTo]);
  // the counter interpreter's state (the pill's label and the customer's language for Live transcription)
  const [interp, setInterp] = useState<{ active: boolean; owner: string; customer: string | null }>({ active: false, owner: 'en', customer: null });
  const interpRef = useRef<{ active: boolean; owner: string; customer: string | null }>({ active: false, owner: 'en', customer: null });
  const onInterpState = useCallback((s: { active: boolean; owner: string; customer: string | null }) => {
    interpRef.current = s;
    setInterp((p) => (p.active === s.active && p.owner === s.owner && p.customer === s.customer ? p : s));
    // a customer language Live does not transcribe already (hi, en, kn, mr, ta): ask for it with `also`
    const extra = s.active && s.customer && !(APP_UNDERSTOOD_LANGS as readonly string[]).includes(s.customer) ? [s.customer] : [];
    recognizerRef.current?.setAlso(extra);
  }, []);
  const speakLine = useCallback(async (line: string) => { await speakerRef.current?.speak(line); }, []);
  const presentInterpProposal = useCallback(async (p: any) => { await presentShopReply({ say: '', proposal: p }); }, [presentShopReply]);
  const sendDealToCustomer = useCallback(async (name: string) => {
    const r = await runCommandToolRef.current({ id: 'local-' + Date.now(), name: 'send_to_customer', args: { customer_name: name } }, '');
    if (r.say) await speakerRef.current?.speak(r.say);
    resumeListening();
  }, [resumeListening]);
  const waitVoiceQuiet = useCallback(async () => {
    // App's own line (e.g. "order added" after the yes) finishes before the interpreter speaks again (max 8 s)
    for (let i = 0; i < 40; i++) {
      const live = recognizerRef.current?.live;
      if (!live || (!live.isSpeaking() && !live.isPlaying())) break;
      await new Promise((r) => setTimeout(r, 200));
    }
  }, []);
  // Memory card "Forget": the server made a memory.forget proposal; show it like any other read-back and wait for
  // the owner's "haan" / "nahi" (the Haan/Nahi card). Nothing is removed before that.
  useEffect(() => {
    const onPresent = (e: Event) => {
      const p = (e as CustomEvent).detail;
      if (!p || !p.id) return;
      setPendingProposal(p);
      setPillCaption(String(p.readback_text || t(language).confirmPrompt).slice(0, 120));
    };
    window.addEventListener(PRESENT_PROPOSAL_EVENT, onPresent);
    return () => window.removeEventListener(PRESENT_PROPOSAL_EVENT, onPresent);
  }, [language]);
  useEffect(() => {
    const onTrace = (e: Event) => {
      const d = (e as CustomEvent).detail as { steps: VoiceTraceEntry['dealSteps']; source: string; spans: Array<{ speaker: string; text: string }> };
      const entry: VoiceTraceEntry = {
        id: `deal-${Date.now()}`, timestamp: new Date().toISOString(), interimStream: [],
        finalTranscript: d.spans.map((s) => `${s.speaker}: ${s.text}`).join(' | ').slice(0, 400), normalizedText: '',
        routerJson: null, executedAction: `baat_pakki (${d.source})`, latencies: { tCaptionMs: null, tNavMs: null, tProposedMs: null },
        mode: 'deal', dealSteps: d.steps,
      };
      setVoiceTraces((prev) => [...prev.slice(-9), entry]);
    };
    window.addEventListener(DEAL_TRACE_EVENT, onTrace);
    return () => window.removeEventListener(DEAL_TRACE_EVENT, onTrace);
  }, []);
  useEffect(() => {
    const onCmd = (e: Event) => { void handleVoiceCommandRef.current(String((e as CustomEvent).detail?.text || ''), Date.now()); };
    window.addEventListener('zubaan:command-say', onCmd);
    return () => window.removeEventListener('zubaan:command-say', onCmd);
  }, []);
  useEffect(() => {
    const onSay = (e: Event) => { void presentShopReply((e as CustomEvent).detail as ShopReply); };
    window.addEventListener('zubaan:shop-say', onSay);
    return () => window.removeEventListener('zubaan:shop-say', onSay);
  }, [presentShopReply]);

  // ── Saakh: one handler for voice and taps. Returns the line to speak (templates; numbers from the server). ──
  const saakhLangNow = () => saakhRef.current.lang || String(languageRef.current || 'hi').slice(0, 2);
  const loadSaakh = useCallback(async (months: number): Promise<SaakhReportData | null> => {
    try {
      const r = await fetch(`/api/saakh?months=${months}`);
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      setSaakhReport(j);
      setSaakhError(null);
      return j;
    } catch {
      setSaakhError('SAAKH_LOAD_FAILED — the server did not answer. Check that it is running, then say "saakh report" again.');
      return null;
    }
  }, []);
  const setSaakhPending = (v: boolean) => { saakhRef.current.pending = v; setSaakhPendingState(v); };
  const runSaakh = useCallback(async (a: SaakhAction | { kind: 'open'; months?: number }): Promise<string> => {
    const L = saakhLangNow();
    if (a.kind === 'open' || a.kind === 'months') {
      const m = a.months || (a.kind === 'open' ? saakhRef.current.months : SAAKH_DEFAULT_MONTHS);
      saakhRef.current.months = m;
      setSaakhMonthsState(m);
      if (a.kind === 'open' && currentScreenRef.current !== 'saakh') navigateTo('saakh');
      const r = await loadSaakh(m);
      if (!r) return saakhText(L, 'notFound');
      return a.kind === 'months' ? `${saakhText(L, 'monthsSet', { months: m })} ${saakhSummary(r, L)}` : saakhSummary(r, L);
    }
    if (a.kind === 'lang') {
      saakhRef.current.lang = a.lang;
      setSaakhLangState(a.lang);
      return saakhText(a.lang, 'langSet');
    }
    if (a.kind === 'read') {
      const r = saakhReport || (await loadSaakh(saakhRef.current.months));
      return r ? saakhSummary(r, L) : saakhText(L, 'notFound');
    }
    if (a.kind === 'print') {
      setTimeout(() => window.print(), 400);
      return saakhText(L, 'printing');
    }
    if (a.kind === 'share') {
      setSaakhPending(true);
      return saakhText(L, 'askShare', { days: SAAKH_SHARE_DAYS });
    }
    // revoke
    try {
      const j = await (await fetch('/api/saakh/revoke', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
      setSaakhShare(null);
      return saakhText(L, j.revoked > 0 ? 'revoked' : 'noneToRevoke');
    } catch {
      return 'SAAKH_REVOKE_FAILED — the server did not answer. Try "link band karo" again.';
    }
  }, [navigateTo, loadSaakh, saakhReport]);
  /** After the owner's "haan" (or "nahi") to the share question. Nothing is created before "haan". */
  const confirmSaakhShare = useCallback(async (yes: boolean): Promise<string> => {
    const L = saakhLangNow();
    setSaakhPending(false);
    if (!yes) return saakhText(L, 'cancelled');
    try {
      const r = await fetch('/api/saakh/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ months: saakhRef.current.months }) });
      const j = await r.json();
      if (!r.ok) throw new Error();
      setSaakhShare({ url: j.url, expires_at: j.expires_at, warning: j.warning });
      const warn = j.warning ? ` ${saakhText(L, j.warning === 'local' ? 'localWarn' : 'tunnelWarn')}` : '';
      return `${saakhText(L, 'shared', { days: SAAKH_SHARE_DAYS })}${warn}`;
    } catch {
      return 'SAAKH_SHARE_FAILED — the link was not made. Check the server and say "share karo" again.';
    }
  }, []);

  // Opening the Saakh screen any way (voice, tap, /saakh) loads the report
  useEffect(() => {
    if (currentScreen === 'saakh' && !saakhReport) void loadSaakh(saakhRef.current.months);
  }, [currentScreen, saakhReport, loadSaakh]);

  const handleVoiceCommand = useCallback(async (text: string, startTs?: number) => {
    const ts = startTs || Date.now();
    // Phone contacts by voice (both voice modes): the form is filled, read back with the number from code, saved only after an
    // exact "haan"; "nahi" cancels; anything else drops it. Returns true when the turn was a contact turn.
    const contactVoiceTurn = async (text: string): Promise<boolean> => {
    if (pendingContactRef.current) {
      const c = pendingContactRef.current;
      const lbl = classifyReplyOffline(text);
      if (isExactConfirmPhrase(text) && lbl.intent === 'yes') {
        pendingContactRef.current = null;
        const ok = await new Promise<boolean>((done) => {
          window.dispatchEvent(new CustomEvent('zubaan:contact-voice', { detail: { action: 'confirm', contact: c, done } }));
          setTimeout(() => done(false), 4000);
        });
        const en = String(language).startsWith('en');
        await speakAndResume(ok ? (en ? 'Done.' : 'Ho gaya.') : (en ? `Could not ${c.kind === 'add' ? 'save' : 'find'} ${c.name}.` : `${c.name} ${c.kind === 'add' ? 'save nahi hua' : 'nahi mila'}.`));
        return true;
      }
      if (isExactConfirmPhrase(text) && lbl.intent === 'no') {
        pendingContactRef.current = null;
        await speakAndResume(String(language).startsWith('en') ? 'Cancelled.' : 'Radd kar diya.');
        return true;
      }
      pendingContactRef.current = null; // anything else: the contact is dropped and the command runs normally
    }
    {
      const cv = !commandOpenRef.current ? parseContactVoice(text) : null;
      if (cv) {
        if (currentScreenRef.current !== 'settings') navigateTo('settings');
        setTimeout(() => window.dispatchEvent(new CustomEvent('zubaan:contact-voice', { detail: { action: 'fill', contact: cv } })), 400);
        pendingContactRef.current = cv;
        await speakAndResume(contactReadback(cv, String(language).startsWith('en') ? 'en' : 'hi'));
        return true;
      }
    }
      return false;
    };
    // ── Gemini-only (ZUBAAN_VOICE_MODE): Gemini Live hears every word and operates the app through tools on every page.
    //    Nothing here falls back to the text brain, Classic or the browser voice. ──
    if (geminiOnlyRef.current && !bypassLiveBranchRef.current) {
      const said = text.trim();
      const fromLive = liveHeardRef.current === text || liveHeardRef.current.trim() === said;
      liveHeardRef.current = '';
      const ear = recognizerRef.current;
      if (!said) return;
      if (!fromLive) ownerFinalAtRef.current = Date.now(); // a typed line ends now (latency panel)
      // "go home" (fast path, by code): the home page from any screen; the unsaved-order question's answer
      if (leaveAskAtRef.current && isExactConfirmPhrase(said)) { const r = await leaveReplyRef.current(said); if (r.say) await speakAndResume(r.say); else resumeListening(); return; }
      // scroll by voice (fast path): the panel or page in front, at once, even while she speaks
      { const sd = parseScrollWords(said); if (sd) { scrollFront(sd); voiceBus.emit('voice.action_done', { intent: `scroll:${sd}`, latencyMs: Date.now() - ts }); resumeListening(); return; } }
      if (isGoHome(said)) { speakerRef.current?.stop?.(); const r = await goHomeRef.current(); if (r.say) await speakAndResume(r.say); else resumeListening(); return; }
      if (fromLive && /^(bas[,\s]*)?(band karo|session band karo|stop listening|mic band karo|बंद करो|बस बंद करो)[.!।\s]*$/i.test(said)) {
        if (sessionActiveRef.current) void toggleSessionRef.current();
        return;
      }
      const pcLive = detectPanchCommand(said);
      const pcGlobalLive = Boolean(pcLive && ['open', 'policy_show', 'policy_pct', 'policy_amount', 'policy_defer'].includes(pcLive.kind));
      if ((panchController.active() || pcGlobalLive) && panchController.handle) {
        // Panch has the floor (Gemini is paused): each side's words, "bas", the choice and both "haan" go to Panch.
        // Its own commands ("panch bulao", its rules) too, when Gemini did not act on the turn or the words were typed.
        const reply = await panchController.handle(said, Boolean(pendingProposalRef.current));
        if (reply && !reply.silent) await presentShopReply(reply); else resumeListening();
        return;
      }
      // Counter interpreter (Do Zubaan, Ek Sauda): while on, it has the floor (Gemini paused) and gets every turn,
      // except the owner's own yes/no to a waiting write, which goes to the EXISTING gate below. A short yes/no in
      // the customer's language that is not the owner's exact confirm phrase is the customer's, so it stays here.
      const interpOn = interpreterController.active();
      // isExactConfirmPhrase knows yes/no words of every language: the owner's own are Hindi/English ones ("haan" too in English mode)
      const ownerExact = isExactConfirmPhrase(said) && customerReply(said, 'hi') !== 'unclear';
      const custLang = interpRef.current.customer;
      const customerSide = interpOn && Boolean(custLang) && customerReply(said, custLang || '') !== 'unclear' && !ownerExact;
      const ownerGateReply = Boolean(pendingProposalRef.current) && (interpOn ? ownerExact && !customerSide : isExactConfirmPhrase(said));
      if (interpOn && !pendingProposalRef.current && waOfferRef.current && ownerExact) {
        // the WhatsApp question after a saved deal: Gemini is paused, so the owner's yes/no takes the same code path
        // as her report_owner_reply tool (the owner's own words, within 30 s of asking; the owner presses send)
        const r = await runCommandToolRef.current({ id: `local-${Date.now()}`, name: 'report_owner_reply', args: { intent: classifyReplyOffline(said).intent, reply: said } }, said);
        if (r.say) await speakAndResume(r.say); else resumeListening();
        return;
      }
      if ((interpOn && !ownerGateReply) || (!interpOn && parseInterpreterCommand(said, false)?.kind === 'start')) {
        if (currentScreenRef.current !== 'ek-sauda') {
          navigateTo('ek-sauda');
          for (let i = 0; i < 30 && !interpreterController.handle; i++) await new Promise((r) => setTimeout(r, 50));
        }
        const reply = await interpreterController.handle?.(said, Boolean(pendingProposalRef.current));
        if (reply && !reply.silent) await presentShopReply(reply); else resumeListening();
        return;
      }
      // phone contacts: code fills the Settings form and reads it back; only an exact "haan" saves (Gemini has no contact tool)
      if (!interpOn && (pendingContactRef.current || (!pendingProposalRef.current && parseContactVoice(said)))) {
        if (await contactVoiceTurn(said)) return;
      }
      if (pendingProposalRef.current && (fromLive || (interpOn && ownerGateReply))) {
        // Gemini heard a reply to the waiting write but did not report it: the same code gate decides, exact phrases only
        const lbl = classifyReplyOffline(said);
        const d = decideLiveOwnerReply({ intent: isExactConfirmPhrase(said) ? lbl.intent : 'unclear', pending: true, readbackSpokenAt: readbackSpokenAtRef.current, reply: said, latestTranscript: said });
        const r = await applyOwnerDecisionRef.current(d);
        if (r.say) await speakAndResume(r.say); else resumeListening();
        return;
      }
      if (fromLive) { resumeListening(); return; } // Gemini already answered this turn herself
      // typed "what are the updates" / "QR dikhao": answered by code at once (the same tools Gemini calls), even with no key
      if (isUpdatesQuestion(said) || isShowQrCommand(said) || newFeatureCommand(said) || parseAccessCommand(said)) {
        try {
          const j = await (await fetch('/api/brain/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: said, owner_id: 1, context: { language: languageRef.current, selected_commitment_id: selectedCommitmentRef.current } }) })).json();
          if (j?.execution) { await runBrainSteps(j, said, Date.now()); return; }
        } catch { /* fall through to Gemini */ }
      }
      // typed text or a suggestion chip: Gemini handles it as the owner's turn
      if (ear?.live.isReady() && ear.live.sendOwnerText(said)) { resumeListening(); return; }
      // not connected yet (typed before the first click, or reconnecting): open the session and send it once live
      if (!sessionActiveRef.current && !(window as any).__zubaanNoPrewarm) void toggleSessionRef.current();
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const e2 = recognizerRef.current;
        if (e2?.live.isReady() && e2.live.sendOwnerText(said)) { resumeListening(); return; }
      }
      setNoVoiceBanner({ text: commandText(languageRef.current, 'geminiDown'), lang: '', note: commandText(languageRef.current, 'notConnected') });
      setTimeout(() => setNoVoiceBanner(null), 6000);
      return;
    }
    // "go home" in the other voice modes too (the same code path)
    if (leaveAskAtRef.current && isExactConfirmPhrase(text)) { const r = await leaveReplyRef.current(text); if (r.say) await speakAndResume(r.say); else resumeListening(); return; }
    { const sd = parseScrollWords(text); if (sd) { scrollFront(sd); resumeListening(); return; } }
    if (isGoHome(text)) { const r = await goHomeRef.current(); if (r.say) await speakAndResume(r.say); else resumeListening(); return; }
    // ── Zubaan Command: "command kholo" from anywhere; inside it, natural replies to a pending write are labelled by
    //    the restricted classifier and then the plain "haan"/"nahi"/correction continues down the EXISTING flow. ──
    if (!commandOpenRef.current && COMMAND_OPEN.test(text.trim().replace(/[.!?]/g, ''))) {
      openCommand();
      await speakAndResume(commandText(language, 'welcome'));
      return;
    }
    if (commandOpenRef.current && commandController.handle && !panchController.active() && dealController.stage() !== 'listening') {
      // "ab Tamil mein bolo", "reply in English", "screen Hindi mein karo": local, no model call.
      const sw = !pendingProposalRef.current ? parseLanguageSwitch(text) : null;
      if (sw) {
        emitCommandEvent({ type: 'owner-line', text, final: true, lang: detectLineLang(text, cmdLangsRef.current.input) });
        const r = applyCommandLanguageRef.current(sw);
        await speakAndResume(r.say);
        return;
      }
      const cr = await commandController.handle(text, Boolean(pendingProposalRef.current));
      if (cr.handled) {
        voiceBus.emit('voice.action_done', { intent: 'command.local', latencyMs: Date.now() - ts });
        if (cr.say) await speakAndResume(cr.say); else resumeListening();
        return;
      }
      if (cr.forward) text = cr.forward;
      else {
        commandHistoryRef.current = [...commandHistoryRef.current, { user: text, assistant: '' }].slice(-3);
        // Gemini Live in tool mode already heard this turn and chose not to act (it answered by voice):
        // the old pipeline must not run it a second time.
        const ear = recognizerRef.current;
        if (ear?.getCommand() && ear.getMode() === 'live') {
          // typed text or a suggestion chip: Gemini Live handles it as the owner's turn (the text brain is not used here)
          if (liveHeardRef.current !== text) (ear as any).live?.sendOwnerText?.(text);
          liveHeardRef.current = '';
          resumeListening();
          return;
        }
      }
    }
    // ── The new features and access modes by code in every brain mode (Classic too): the same plan fast path Gemini's
    //    tools use, so "head control band karo" turns Head Control off and never reaches the old router's "band karo" ──
    if (!pendingProposalRef.current && !pendingContactRef.current && (newFeatureCommand(text) || parseAccessCommand(text))) {
      try {
        const j = await (await fetch('/api/brain/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, owner_id: 1, context: { language: languageRef.current, selected_commitment_id: selectedCommitmentRef.current } }) })).json();
        if (j?.execution) { await runBrainSteps(j, text, ts); return; }
      } catch { /* fall through to the usual flow */ }
    }
    // ── Phone contacts by voice: the form is filled, read back with the number from code, saved only after "haan" ──
    if (await contactVoiceTurn(text)) return;
    // Core phrases in en/hi/kn/mr ("ಹೌದು", "मागे", "ಕೆಳಗೆ" …) become the one canonical command the
    // flows below already handle. Whole utterances only; the flows themselves are unchanged.
    // Anuvaad is listening: hand the words to the translator (only "anuvaad band karo" / back stop it).
    if (anuvaadActiveRef.current && currentScreenRef.current === 'anuvaad'
      && !/^(anuvaad band karo|anuvaad band|translation band karo|stop translation|stop anuvaad|peeche jao|back|अनुवाद बंद करो|ಅನುವಾದ ನಿಲ್ಲಿಸಿ|भाषांतर थांबवा)$/i.test(text.trim())) {
      window.dispatchEvent(new CustomEvent(ANUVAAD_HEARD_EVENT, { detail: { text } }));
      voiceBus.emit('voice.action_done', { intent: 'anuvaad.heard', latencyMs: Date.now() - ts });
      resumeListening();
      return;
    }
    // ── Baat Pakki: "sauda suno" from anywhere. While it listens, every word is the haggle (raw text, before any
    //    canonical mapping) and nothing is spoken; while it asks, the answer goes to its one question; on the card,
    //    corrections ("advance 300") go to it and "haan"/"nahi" fall through to the existing proposal flow. ──
    {
      const dealStage = dealController.stage();
      const dealCmd = detectDealCommand(text);
      if (dealCmd?.kind === 'start' || dealStage === 'listening' || dealStage === 'asking' || (dealStage === 'card' && currentScreenRef.current === 'baat-pakki')) {
        if (currentScreenRef.current !== 'baat-pakki') {
          navigateTo('baat-pakki');
          for (let i = 0; i < 30 && !dealController.handle; i++) await new Promise((r) => setTimeout(r, 50));
        }
        const reply = await dealController.handle?.(text, Boolean(pendingProposal));
        if (reply) {
          voiceBus.emit('voice.action_done', { intent: `deal:${dealCmd?.kind || dealStage}`, latencyMs: Date.now() - ts });
          if (reply.silent) { resumeListening(); return; }
          await presentShopReply(reply);
          return;
        }
      }
    }
    // ── Panch: "panch bulao" (and its rules) from anywhere; while a mediation is open, every word goes to it
    //    (each side's statement, "bas", the choice, both "haan"). Raw text: no canonical mapping. ──
    {
      const pc = detectPanchCommand(text);
      const pcGlobal = pc && ['open', 'policy_show', 'policy_pct', 'policy_amount', 'policy_defer'].includes(pc.kind);
      if (pcGlobal || panchController.active()) {
        const reply = await panchController.handle?.(text, Boolean(pendingProposal));
        if (reply) {
          voiceBus.emit('voice.action_done', { intent: `panch:${pc?.kind || 'heard'}`, latencyMs: Date.now() - ts });
          if (reply.silent) { resumeListening(); return; }
          await presentShopReply(reply);
          return;
        }
      }
    }
    const canonical = canonicalCommand(text);
    if (canonical) text = canonical;

    // On the Anuvaad screen its own controls win ("anuvaad shuru karo" presses Start rather than
    // re-opening the screen it is already on).
    if (currentScreenRef.current === 'anuvaad') {
      const said = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
      const own = actionRegistry.getForScreen('anuvaad').find((x) => x.screen === 'anuvaad' && x.aliases.some((al) => al.toLowerCase() === said));
      const m = { action: own ?? null };
      if (m.action) {
        flashVoiceControl(m.action.dataVoiceId || '');
        let pressed = false;
        await ackThen(voiceAck(language, 'press', { name: actionLabel(m.action, language) }), async () => {
          pressed = await pressControl(m.action!.id, 1500);
        });
        if (pressed) {
          voiceBus.emit('voice.action_done', { intent: `press:${m.action.id}`, latencyMs: Date.now() - ts });
          resumeListening();
          return;
        }
      }
    }
    // A new command cancels any multi-step plan still running (its speech is cancelled by the next speak())
    commandTokenRef.current++;
    sequenceRunningRef.current = false;
    setShowSuggestions(false);
    const here = currentScreenRef.current;

    // ── Bolo Aur Becho: its commands work from any screen; on its screen it also takes the description,
    //    the answers to "daam kitna?" and its own "haan"/"nahi" (only when no order proposal is pending) ──
    const shopCmd = detectShopWindowCommand(text);
    const shopBusy = here === 'shop' && shopController.busy() && !pendingProposal;
    if (shopCmd || shopBusy) {
      if (currentScreenRef.current !== 'shop') {
        navigateTo('shop');
        for (let i = 0; i < 30 && !shopController.handle; i++) await new Promise((r) => setTimeout(r, 50));
      }
      const reply = await shopController.handle?.(text);
      if (reply) {
        voiceBus.emit('voice.action_done', { intent: `shop:${shopCmd?.kind || 'step'}`, latencyMs: Date.now() - ts });
        await presentShopReply(reply);
        return;
      }
    }

    // ── Galla Milan (offline cash count): "galla gino" and expense / withdrawal / morning-float phrases work from
    //    any screen; while counting, everything said on its screen goes to the count (no AI). ──
    const gallaCmd = detectGallaCommand(text);
    const gallaAnywhere = gallaCmd && ['start', 'expense', 'withdrawal', 'opening'].includes(gallaCmd.kind);
    const gallaBusy = here === 'galla' && gallaController.busy() && !pendingProposal;
    if (gallaAnywhere || gallaBusy || (gallaCmd && here === 'galla')) {
      if (currentScreenRef.current !== 'galla') {
        navigateTo('galla');
        for (let i = 0; i < 30 && !gallaController.handle; i++) await new Promise((r) => setTimeout(r, 50));
      }
      const reply = await gallaController.handle?.(text);
      if (reply) {
        voiceBus.emit('voice.action_done', { intent: `galla:${gallaCmd?.kind || 'count'}`, latencyMs: Date.now() - ts });
        await presentShopReply(reply);
        return;
      }
    }

    // ── Phone Karega: "X ko phone karke pucho/batao …", the call's "haan"/"nahi" (only when no proposal is
    //    pending), and "call band karo". The server checks contact + allowlist; nothing is dialled before "haan". ──
    const callReply = await callController.handle?.(text, Boolean(pendingProposal));
    if (callReply) {
      voiceBus.emit('voice.action_done', { intent: 'call', latencyMs: Date.now() - ts });
      await presentShopReply(callReply);
      return;
    }

    // ── Ask your shop (read-only): the answer comes from code over the database, spoken from templates ──
    const askSaid = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
    const runAsk = async (body: Record<string, unknown>) => {
      try {
        const r = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, language }) });
        const a = await r.json();
        if (!r.ok) { await ackThen(`${a.message} ${a.next_step || ''}`.trim()); resumeListening(); return; }
        setAskAnswer(a);
        voiceBus.emit('voice.action_done', { intent: `ask:${a.tool}:${a.kind}`, latencyMs: Date.now() - ts });
        await ackThen(a.spoken);
      } catch {
        await ackThen(voiceAck(language, 'notFound', { name: 'Ask' }));
      }
      resumeListening();
    };
    const shown = askRef.current;
    if (shown) {
      if (/^(kholo|kholiye|khol do|open|open it|खोलो|खोलिए|ತೆರೆಯಿರಿ|ತೆರೆ|उघडा|उघड)$/.test(askSaid) && shown.kind !== 'ambiguous') {
        await ackThen(voiceAck(language, 'press', { name: shown.title || shown.screen }), () => openAskAnswer(shown));
        resumeListening();
        return;
      }
      if (shown.kind === 'ambiguous' && shown.options?.length) {
        const FILL = /^(wala|wale|wali|vala|vale|vali|waala|वाला|वाले|वाली|the|one)$/;
        const words = nameCore(askSaid).split(' ').filter((w) => w && !FILL.test(w));
        const picks = shown.options.filter((o) => {
          const ow = nameCore(o).split(' ');
          return words.length > 0 && words.every((w) => ow.includes(w));
        });
        if (picks.length === 1) { await runAsk({ tool: shown.tool, name: picks[0] }); return; }
      }
    }
    const shopQ = detectShopQuestion(text);
    if (shopQ) { await runAsk({ text }); return; }

    // ── Saakh: the share question waits for "haan"/"nahi" (only when no order proposal is pending) ──
    if (saakhRef.current.pending && !pendingProposal && (text === 'haan' || text === 'nahi')) {
      const line = await confirmSaakhShare(text === 'haan');
      voiceBus.emit('voice.action_done', { intent: `saakh:share:${text}`, latencyMs: Date.now() - ts });
      await ackThen(line);
      resumeListening();
      return;
    }
    // Checked before the whole-app language switch, so "English mein dikhao" on Saakh changes only the report
    const saakhCmd = detectSaakhCommand(text, here === 'saakh');
    if (saakhCmd) {
      if (saakhRef.current.pending && saakhCmd.kind !== 'share') setSaakhPending(false);
      const line = await runSaakh(saakhCmd);
      voiceBus.emit('voice.action_done', { intent: `saakh:${saakhCmd.kind}`, latencyMs: Date.now() - ts });
      await ackThen(line);
      resumeListening();
      return;
    }

    // Check action registry for control highlight
    // The order detail screen's controls are registered under the Promise Ledger module
    const regMatch = actionRegistry.match(text, here === 'commitment-detail' ? 'promise-ledger' : here);
    if (regMatch.action?.dataVoiceId) {
      flashVoiceControl(regMatch.action.dataVoiceId);
    }

    // Check for scroll commands first (pure UI, no API call)
    const normText = text.toLowerCase().trim();
    for (const sc of SCROLL_PATTERNS) {
      if (sc.pattern.test(normText)) {
        voiceBus.emit('voice.scroll', { direction: sc.caption, latencyMs: Date.now() - ts });
        await ackThen(voiceAck(language, sc.ack), () => sc.action());
        resumeListening();
        return;
      }
    }

    // Check for undo
    if (/\b(undo|wapas karo|अंडू|वापस करो)\b/i.test(normText)) {
      if (pendingProposal) {
        await rejectProposal();
        return;
      }
      await ackThen(voiceAck(language, historyRef.current.length ? 'back' : 'noHistory'), () => goBack());
      resumeListening();
      return;
    }

    // Home
    if (/^(home|home pe jao|home par jao|home kholo|go home|ghar|होम)$/i.test(normText)) {
      await ackThen(voiceAck(language, 'home'), () => navigateTo('home'));
      resumeListening();
      return;
    }

    // Next / previous order (order detail), otherwise scroll
    const isNext = /^(next|agla|agla order|next order|aage|अगला)$/i.test(normText);
    const isPrev = /^(previous|pichla|pichhla|pichla order|previous order|पिछला)$/i.test(normText);
    if (isNext || isPrev) {
      if (here === 'commitment-detail' && selectedCommitmentRef.current != null) {
        try {
          const comms = await (await fetch('/api/commitments')).json();
          const idx = Array.isArray(comms) ? comms.findIndex((c: any) => c.id === selectedCommitmentRef.current) : -1;
          const target = idx >= 0 ? comms[idx + (isNext ? 1 : -1)] : null;
          if (target) {
            await ackThen(voiceAck(language, 'openOrder', { name: target.customer_name }), () => openOrder(target.id));
          } else {
            await ackThen(voiceAck(language, 'notFound', { name: isNext ? 'Next' : 'Previous' }));
          }
        } catch { /* fall through to resume */ }
      } else {
        await ackThen(voiceAck(language, isNext ? 'scrollDown' : 'scrollUp'), () =>
          window.scrollBy({ top: isNext ? 400 : -400, behavior: 'smooth' })
        );
      }
      resumeListening();
      return;
    }

    // Language switch, from a phrase in any of the four languages: local, no network.
    const switchTo = detectLanguageSwitch(normText);
    if (switchTo) {
      handleLanguageChange(switchTo);
      const line = voiceAck(switchTo, 'langSwitched');
      setPillCaption(line);
      voiceBus.emit('voice.action_done', { intent: `lang:${switchTo}`, latencyMs: Date.now() - ts });
      await ackThen(line);
      resumeListening();
      return;
    }

    // "help" / "madad" / "yeh kya hai": open this screen's help card and read it aloud.
    // "help band karo" closes it. Any new speech cancels the reading (Speaker.speak cancels).
    if (/^(help|madad|madad karo|ye(h)? kya hai|what is this|मदद|यह क्या है|ಸಹಾಯ|ಇದು ಏನು|मदत|हे काय आहे)$/i.test(normText.trim())) {
      const screen = (HELP_SCREENS as string[]).includes(currentScreenRef.current) ? (currentScreenRef.current as HelpScreen) : 'home';
      toggleHelpCard(true);
      await ackThen(helpSpoken(language, screen));
      resumeListening();
      return;
    }
    if (/^(help|madad) (band karo|band|chupao|close)$|^close help$/i.test(normText.trim())) {
      toggleHelpCard(false);
      resumeListening();
      return;
    }

    // "Read this out" — numbers come from the database, words from templates
    if (/\b(read this out|read it out|read out|padh ke sunao|padhkar sunao|sunao ye|yeh sunao|पढ़ के सुनाओ)\b/i.test(normText)) {
      const spoken = await readCurrentScreen();
      await ackThen(spoken);
      resumeListening();
      return;
    }

    // Check for switching brain mode
    if (/\b(gemini mode karo|gemini mode on karo|gemini mode|gemini chalu karo)\b/i.test(normText)) {
      setBrainMode('gemini');
      setBrainNotice(null);
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brain_mode: 'gemini' }),
      }).catch(() => {});
      setPillCaption(brainUi(language, 'geminiModeOn'));
      await speakAndResume(brainUi(language, 'geminiModeOn'));
      return;
    }
    if (/\b(classic mode karo|classic mode on karo|classic mode)\b/i.test(normText)) {
      setBrainMode('classic');
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brain_mode: 'classic' }),
      }).catch(() => {});
      setPillCaption(t(language).classicModeOn);
      await speakAndResume(t(language).classicModeOn);
      return;
    }
    if (/\b(ai mode karo|ai mode on karo|ai mode)\b/i.test(normText)) {
      setBrainMode('ai');
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brain_mode: 'ai' }),
      }).catch(() => {});
      setPillCaption(t(language).aiModeOn);
      await speakAndResume(t(language).aiModeOn);
      return;
    }
    if (/\b(auto mode karo|auto mode on karo|auto mode)\b/i.test(normText)) {
      setBrainMode('auto');
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brain_mode: 'auto' }),
      }).catch(() => {});
      setPillCaption(t(language).autoModeOn);
      await speakAndResume(t(language).autoModeOn);
      return;
    }

    // Back follows real history ("peeche jao", "go back", "wapas jao")
    if (/\b(peeche jao|peeche|go back|back|wapas jao|wapas|पीछे जाओ|पीछे)\b/i.test(normText)) {
      flashVoiceControl('global-back');
      await ackThen(voiceAck(language, historyRef.current.length || here !== 'home' ? 'back' : 'noHistory'), () => goBack());
      resumeListening();
      return;
    }

    // Open an order: "Amit ji ka order kholo", "open Ravi's order", "pehla order kholo", "isko kholo"
    const orderName =
      normText.match(/^(?:open|show)\s+(.+?)(?:'s|s)?\s+order$/i)?.[1] ||
      normText.match(/^(.+?)\s+(?:ka|ki|wala|wali)\s+order(?:\s+(?:kholo|dikhao|kholiye|dikhaiye))?$/i)?.[1] ||
      normText.match(/^(.+?)\s+wala\s+kholo$/i)?.[1] ||
      null;
    const ordinalOpen = /^(?:(pehla|pahla|first|last|aakhri|doosra|second)\s+order(?:\s+kholo)?|open (?:the )?(first|last|second) order)$/i.exec(normText);
    const pronounOpen = /^(?:isko|ise|yeh wala|ye wala|is wala|ye|yeh)\s+kholo$/i.test(normText);
    if (orderName || ordinalOpen || pronounOpen) {
      try {
        const comms: any[] = await (await fetch('/api/commitments')).json();
        let chosen: any = null;
        let candidates: any[] = [];
        if (pronounOpen) {
          chosen = comms.find((c) => c.id === selectedCommitmentRef.current) || null;
        } else if (ordinalOpen) {
          const o = (ordinalOpen[1] || ordinalOpen[2] || '').toLowerCase();
          chosen = /last|aakhri/.test(o) ? comms[comms.length - 1] : /doosra|second/.test(o) ? comms[1] : comms[0];
        } else if (orderName && !/^(pehla|pahla|first|naya|new)$/i.test(orderName.trim())) {
          const key = orderName.toLowerCase().replace(/\b(ji|sir|madam|bhai|didi|saab|sahab)\b/g, '').trim();
          candidates = key ? comms.filter((c) => String(c.customer_name || '').toLowerCase().includes(key)) : [];
          const names = Array.from(new Set(candidates.map((c) => String(c.customer_name).trim())));
          if (names.length === 1) chosen = candidates[0];
          else if (names.length > 1) {
            const q = voiceAck(language, 'whichOne', { name: orderName });
            setClarificationState({ question: q, options: names.slice(0, 4) });
            await ackThen(q);
            resumeListening();
            return;
          }
        }
        if (chosen) {
          await ackThen(voiceAck(language, 'openOrder', { name: chosen.customer_name }), () => openOrder(chosen.id));
        } else {
          // Never open a different customer's order by guess
          await ackThen(voiceAck(language, 'notFound', { name: orderName || '' }));
        }
        resumeListening();
        return;
      } catch (err) {
        console.error('Failed to open order by voice:', err);
      }
    }

    // Check for link voice commands:
    if (normText.includes('link dikhao')) {
      setPillCaption(t(language).sendPrompt);
      await speakAndResume(t(language).sendPrompt);
      return;
    }

    if (normText.includes('link copy karo') || normText.includes('copy link')) {
      const targetLink = lastCreatedSendLink?.link;
      if (targetLink) {
        try {
          await navigator.clipboard.writeText(targetLink);
          setLinkStatusSent(true);
          setPillCaption(t(language).linkCopied);
          await speakAndResume(t(language).linkCopied);
        } catch {
          setPillCaption(t(language).sendPrompt);
          await speakAndResume(t(language).sendPrompt);
        }
        return;
      }
    }

    if (normText.includes('whatsapp kholo') || normText.includes('bhejo')) {
      const targetWa = lastCreatedSendLink?.waLink;
      if (targetWa) {
        try {
          // no window.open from a spoken line (Chrome blocks it): the card's Open WhatsApp link is pressed by the owner
          setPillCaption(t(language).sendPrompt);
          await speakAndResume(t(language).sendPrompt);
        } catch {
          setPillCaption(t(language).sendPrompt);
          await speakAndResume(t(language).sendPrompt);
        }
        return;
      }
    }

    // Answer to "Kaun sa X?" — say the option's name, a number, or pehla/doosra
    if (clarificationState && clarificationState.options.length > 0) {
      const opts = clarificationState.options;
      const ord = /^(1|pehla|pahla|first|पहला)$/i.test(normText) ? 0
        : /^(2|doosra|dusra|second|दूसरा)$/i.test(normText) ? 1
        : /^(3|teesra|third|तीसरा)$/i.test(normText) ? 2
        : /^(4|chautha|fourth)$/i.test(normText) ? 3 : -1;
      const byName = opts.find((o) => normText.includes(o.toLowerCase()) || o.toLowerCase().includes(normText));
      const picked = ord >= 0 ? opts[ord] : byName;
      if (picked) {
        setClarificationState(null);
        // Clarifications only arise from ambiguous customer names: open that customer's order
        await handleVoiceCommand(`${picked} ka order kholo`, ts);
        return;
      }
    }

    // Check for number-based suggestion selection (1, 2, 3)
    if (showSuggestions && /^[123]$/.test(normText.trim())) {
      const idx = parseInt(normText.trim()) - 1;
      if (suggestions[idx]) {
        setShowSuggestions(false);
        await handleVoiceCommand(suggestions[idx], ts);
        return;
      }
    }
    if (showSuggestions && /\b(pehla|first|pahla|पहला)\b/i.test(normText)) {
      setShowSuggestions(false);
      if (suggestions[0]) { await handleVoiceCommand(suggestions[0], ts); return; }
    }
    if (showSuggestions && /\b(doosra|second|दूसरा)\b/i.test(normText)) {
      setShowSuggestions(false);
      if (suggestions[1]) { await handleVoiceCommand(suggestions[1], ts); return; }
    }
    if (showSuggestions && /\b(teesra|third|तीसरा)\b/i.test(normText)) {
      setShowSuggestions(false);
      if (suggestions[2]) { await handleVoiceCommand(suggestions[2], ts); return; }
    }

    // Send to router / AI Brain controller
    setSessionState('THINKING');

    const effectiveBrainMode = commandOpenRef.current ? 'auto' : brainMode;
    const isAiMode = effectiveBrainMode === 'ai' || effectiveBrainMode === 'auto' || effectiveBrainMode === 'gemini';
    if (isAiMode) {
      setPillCaption(`● ● ● ${t(language).thinking}...`);
      try {
        const brainRes = await fetch('/api/brain/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            mode: effectiveBrainMode,
            context: {
              current_screen: currentScreen,
              language,
              selected_commitment_id: selectedCommitmentId,
              ...(commandOpenRef.current ? { history: commandHistoryRef.current.slice(0, -1) } : {}),
            },
          }),
        });
        const brainData = await brainRes.json();
        if (commandOpenRef.current) emitCommandEvent({ type: 'plan', data: brainData, text });

        // Gemini answered but picked no valid tool: say so (template), suggest, never guess
        if (brainData.mode === 'not_understood') {
          setLastFallbackReason(null);
          setBrainNotice(null);
          // In Command: one short natural question instead of "not understood"
          const msg = commandOpenRef.current
            ? (selectedCustomer ? commandText(language, 'unclearWithOrder', { name: selectedCustomer }) : commandText(language, 'unclearNoContext'))
            : `${brainData.reply}. ${brainData.hint}`;
          setPillCaption(msg);
          setSuggestions(SCREEN_SUGGESTIONS[currentScreen] || SCREEN_SUGGESTIONS['home']);
          setShowSuggestions(true);
          await speakAndResume(msg);
          return;
        }

        // Check if fast-path or AI execution succeeded
        if (brainData.mode === 'ai' || brainData.mode === 'fast_path') {
          setLastFallbackReason(null);
          if (brainData.mode === 'ai') setBrainNotice(null);
          if (
            brainData.mode === 'ai' &&
            brainData.telemetry?.provider &&
            brainData.telemetry.provider !== 'fake' &&
            brainData.telemetry.provider !== 'fast_path'
          ) {
            setLastRealProvider(brainData.telemetry.provider);
          } else {
            setLastRealProvider(null);
          }
          const tCaptionMs = Date.now() - ts;

          // Record trace
          const traceEntry: VoiceTraceEntry = {
            id: `trace-${Date.now()}`,
            timestamp: new Date().toISOString(),
            interimStream: [],
            finalTranscript: text,
            normalizedText: text.toLowerCase().trim(),
            routerJson: brainData.plan,
            executedAction: brainData.plan?.steps?.map((s: any) => s.tool).join(', ') || 'AI_PLAN',
            latencies: {
              tCaptionMs,
              tNavMs: Date.now() - ts,
              tProposedMs: brainData.execution?.proposals_created ? Date.now() - ts : null,
            },
            mode: brainData.mode,
            fastPath: brainData.mode === 'fast_path',
            llmTelemetry: brainData.telemetry,
            planJson: brainData.plan,
            validationStatus: 'PASS',
          };
          setVoiceTraces((prev) => [...prev.slice(-9), traceEntry]);

          // Fast-path local controls: yes/no/stop/scroll execute instantly
          if (brainData.mode === 'fast_path' && brainData.fast_path?.actionId) {
            const fpAction = brainData.fast_path.actionId;
            const fpType = brainData.fast_path.type;
            if (fpAction === 'confirm.yes' || fpAction === 'confirm.yes_and_send') {
              flashVoiceControl('confirm-yes');
              if (pendingProposal) {
                await confirmProposal();
                return;
              }
            } else if (fpAction === 'confirm.no') {
              flashVoiceControl('confirm-no');
              if (pendingProposal) {
                await rejectProposal();
                return;
              }
            } else if (fpType === 'scroll') {
              const dir = brainData.fast_path.scrollDirection;
              if (dir === 'down') window.scrollBy({ top: 400, behavior: 'smooth' });
              else if (dir === 'up') window.scrollBy({ top: -400, behavior: 'smooth' });
              else window.scrollTo({ top: 0, behavior: 'smooth' });
              setPillCaption(brainData.fast_path.replyText || '');
              resumeListening();
              return;
            } else if (fpType === 'stop') {
              speakerRef.current?.stop();
              recognizerRef.current?.stop();
              setSessionState('IDLE');
              resumeListening();
              return;
            } else if (fpType === 'undo' && pendingProposal) {
              await rejectProposal();
              return;
            }
            resumeListening();
            return;
          }

          // Run the plan's steps in order (spoken ack first, then the action).
          // Reads/navigation run now; the first write shows its proposal and waits for "haan".
          await runBrainSteps(brainData, text, ts);
          if (brainData.execution?.has_clarification && brainData.execution.clarification) {
            setClarificationState(brainData.execution.clarification);
            setPillCaption(brainData.execution.clarification.question);
            await speakAndResume(brainData.execution.clarification.question);
          }
          return;
        }

        // If fallback was triggered: show it, and say it once per outage (never silent)
        if (brainData.fallback) {
          setLastFallbackReason(brainData.reason || 'AI unavailable');
          setLastRealProvider(null);
          setPillCaption(`[Classic] ${t(language).thinking}...`);
          if (brainData.paused?.until) setGeminiPausedUntil(Number(brainData.paused.until));
          if (String(brainData.error?.code || '').startsWith('GEMINI_') && brainData.error?.code !== 'GEMINI_NO_KEY') {
            // Gemini text brain busy (429, timeout, breaker): a small calm chip, no long message, no spoken line each time.
            // No key is a setup problem: it keeps the notice with its code (below).
            if (!brainData.paused?.until) setGeminiPausedUntil((u) => (u > Date.now() ? u : Date.now() + 15_000));
          } else if (brainData.error?.code) {
            const firstOfOutage = !brainNoticeRef.current;
            const notice = { code: brainData.error.code, message: brainData.error.message, next_step: brainData.error.next_step };
            brainNoticeRef.current = notice;
            setBrainNotice(notice);
            if (firstOfOutage) await speakerRef.current?.speak(voiceAck(language, 'brainFallback'));
          }
        }
      } catch (err: any) {
        setLastFallbackReason(err.message);
        setLastRealProvider(null);
        setPillCaption(`[Classic] ${t(language).thinking}...`);
        const notice = { code: 'BRAIN_UNREACHABLE', message: 'The server did not answer the brain request.', next_step: 'Classic mode handled this command. Check that the server is running.' };
        if (!brainNoticeRef.current) await speakerRef.current?.speak(voiceAck(language, 'brainFallback'));
        brainNoticeRef.current = notice;
        setBrainNotice(notice);
      }
    } else {
      setPillCaption(`${t(language).thinking}...`);
    }

    try {
      const res = await fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          language,
          // the order open on screen, so "Screen Glass part jodo" links to it
          selected_commitment_id: currentScreenRef.current === 'commitment-detail' ? selectedCommitmentRef.current : null,
        }),
      });
      const data = await res.json();
      const routeResult: RouterResult = data.route;

      // Handle compound clauses
      if (routeResult.clauses && routeResult.clauses.length > 1) {
        for (const clause of routeResult.clauses) {
          await executeRouteResult(clause, data, ts);
          // Small pause between clauses
          await new Promise(resolve => setTimeout(resolve, 400));
        }
        return;
      }

      // ── Unknown to the router, but it names a safe on-screen control → press it ──
      // (Only non-consequential controls; writes always need a proposal and "haan".)
      if (routeResult.intent === 'unknown' && regMatch.action && regMatch.confidence >= 0.8 && isPressableAction(regMatch.action)) {
        const action = regMatch.action;
        if (action.dataVoiceId && !findControl(action.dataVoiceId) && action.screen && action.screen !== currentScreenRef.current) {
          navigateTo(action.screen);
        }
        let pressed = false;
        await ackThen(voiceAck(language, 'press', { name: actionLabel(action, language) }), async () => {
          pressed = await pressControl(action.id, 2000);
        });
        if (pressed) {
          voiceBus.emit('voice.action_done', { intent: `press:${action.id}`, latencyMs: Date.now() - ts });
          resumeListening();
          return;
        }
      }

      // ── Unknown intent → "Samjha nahi" with suggestions ──
      if (routeResult.intent === 'unknown') {
        const screenSugs = SCREEN_SUGGESTIONS[currentScreen] || SCREEN_SUGGESTIONS['home'];
        setSuggestions(screenSugs);
        setShowSuggestions(true);
        // Never fail silently: say so, then two commands that work on this screen (template + list).
        const helpScreen = (HELP_SCREENS as string[]).includes(currentScreenRef.current) ? (currentScreenRef.current as HelpScreen) : 'home';
        const two = HELP_COMMANDS[helpScreen].slice(0, 2).map((x) => sayExample(x, language)); // English examples in English mode
        const line = `${t(language).notUnderstood}. ${voiceAck(language, 'trySay', { name: two.join(` ${voiceAck(language, 'orWord')} `) })}`;
        setPillCaption(line);
        await speakAndResume(line);
        voiceBus.emit('voice.unknown', { text, currentScreen });
        return;
      }

      await executeRouteResult(routeResult, data, ts);
    } catch (e) {
      setPillCaption(t(language).errorOccurred);
      voiceBus.emit('voice.error', { error: String(e) });
      resumeListening();
    }
  }, [currentScreen, previousScreen, pendingProposal, showSuggestions, suggestions, clarificationState, brainMode,
    selectedCommitmentId, navigateTo, openOrder, goBack, ackThen, runBrainSteps, readCurrentScreen,
    speakAndResume, resumeListening, executeRouteResult, language, openAskAnswer, setAskAnswer, runSaakh, confirmSaakhShare, presentShopReply]);

  useEffect(() => {
    handleVoiceCommandRef.current = handleVoiceCommand;
  }, [handleVoiceCommand]);

  // ── Confirm / Reject proposals ──
  /** The existing gate (POST /api/proposals/:id/confirm), without speaking. Returns the line to say. */
  const confirmPendingQuiet = async (): Promise<string> => {
      const res = await fetch(`/api/proposals/${pendingProposal.id}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner_id: 1 }),
      });
      const data = await res.json();
      // the owner's statement of a saved new order: uploaded now (it was only in memory until the yes)
      const clip = ownerClipRef.current;
      ownerClipRef.current = null;
      (window as any).__zubaanClipLog?.push({ step: 'confirm', kind: pendingProposal.kind, clip: clip?.ms ?? 0, ok: res.ok, id: data.result?.commitment_id ?? null });
      if (clip && pendingProposal.kind === 'order.new' && res.ok && data.result?.commitment_id) {
        void fetch(`/api/orders/${data.result.commitment_id}/owner-clip`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ owner_id: 1, audio_base64: bytesToBase64(pcm16ToWav(clip.pcm)), transcript: clip.transcript, duration_ms: clip.ms }),
        }).catch(() => {});
      }
      // the line after the yes names what was saved: "New order added" only for a new order
      const doneLine = pendingProposal.kind === 'order.new' ? t(language).orderAdded : voiceAck(language, 'savedDone');
      setPendingProposal(null);
      if (commandOpenRef.current) emitCommandEvent({ type: 'confirmed', result: data.result });
      // the counter interpreter stays on its page after the yes (it offers WhatsApp to the customer next); so do the
      // screens whose yes saves their own record (a supplier bill, a worker's week, a sealed design): the owner sees it there
      const staysOnScreen = /^(bill|worker|design)\./.test(String(pendingProposal.kind || ''));
      if (!staysOnScreen && !(interpreterController.active() && currentScreenRef.current === 'ek-sauda')) navigateTo('promise-ledger');
      setPillCaption(doneLine);
      fetchStats();
      setLedgerRefreshTrigger(prev => prev + 1);
      window.dispatchEvent(new CustomEvent('data.changed', { detail: { action: 'order.created' } }));
      setLinkStatusSent(false);

      if (data.result?.token) {
        // the address a phone can open, asked now (npm run share may have started since): share tunnel, else Wi-Fi IP
        const baseUrl = (await fetch('/api/config').then((r) => r.json()).then((c) => c?.link_base as string | undefined).catch(() => undefined)) || publicBaseUrl || window.location.origin;
        const guestUrl = `${baseUrl}/c/${data.result.token}`;
        const waUrl = await cardWaLink(data.result.token, guestUrl, languageRef.current);
        setLastCreatedSendLink({ link: guestUrl, waLink: waUrl }); setQrBig(false);
        try {
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(guestUrl).catch(() => {});
          }
        } catch {}
      }
      return doneLine;
  };
  const confirmProposal = async () => {
    if (!pendingProposal) return;
    try {
      const line = await confirmPendingQuiet();
      await speakAndResume(line);
    } catch {
      resumeListening();
    }
  };

  const rejectPendingQuiet = async (): Promise<string> => {
      ownerClipRef.current = null; // a no: the spoken order is dropped, never stored
      await fetch(`/api/proposals/${pendingProposal.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner_id: 1 }),
      });
      setPendingProposal(null);
      setPillCaption(t(language).cancelled);
      return t(language).cancelled;
  };
  /** Gemini-only: the code's decision on the owner's reply to a waiting write → the line to say (nothing spoken here). */
  const applyOwnerDecision = async (d: LiveOwnerDecision): Promise<CommandToolResult> => {
    const L = languageRef.current;
    emitCommandEvent({ type: 'owner-decision', action: d.action, reason: (d as any).reason });
    if (d.action === 'ignore') return { ok: true, say: '', data: { saved: false, reason: d.reason } };
    if (!pendingProposal) return { ok: false, say: '', error: 'NO_PENDING' };
    if (d.action === 'confirm') {
      flashVoiceControl('confirm-yes');
      const phoneSaved = pendingProposal.kind === 'customer.phone';
      const line = await confirmPendingQuiet();
      // a saved number: the old offer had no number, so it is dropped; asking again builds it with the number
      if (phoneSaved) { setWaOffer(null); return { ok: true, say: `${line} ${String(L).startsWith('en') ? 'Say "send it on WhatsApp" to open it with the number.' : '"WhatsApp pe bhejo" boliye, number ke saath khol doongi.'}`, data: { saved: true } }; }
      return { ok: true, say: line, data: { saved: true } };
    }
    if (d.action === 'reject') { flashVoiceControl('confirm-no'); return { ok: true, say: await rejectPendingQuiet(), data: { saved: false } }; }
    if (d.action === 'change') {
      const r = await fetch('/api/proposals/pending/amend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner_id: 1, text: d.text, language: L }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.proposal) return { ok: false, say: commandText(L, 'changeAsk'), error: j.error || `HTTP_${r.status}` };
      setPendingProposal(j.proposal);
      readbackSpokenAtRef.current = null; readbackKeyRef.current = ''; // the new read-back must be spoken before a yes counts
      emitCommandEvent({ type: 'proposal-updated', proposal: j.proposal, correction: j.correction });
      return { ok: true, say: j.proposal.readback_text, data: { updated: true, field: j.correction?.field } };
    }
    // ask again: the read-back is said again, so the 30 s window restarts once it has been spoken
    if (d.reason === 'too_late') readbackSpokenAtRef.current = null;
    // not a clear yes/no ("next phone"): show what was heard with big Haan / Nahi; it is asked once more, never taken as yes
    if (d.reason !== 'too_late') { const heard = lastOwnerLine(); if (heard) setUnclearHeard(heard); }
    const again = commandText(L, `askAgain_${d.reason}` as any);
    return { ok: true, say: d.reason === 'too_late' ? `${pendingProposal.readback_text || ''} ${again}`.trim() : again, data: { saved: false, reason: d.reason, readback_spoken: readbackSpokenAtRef.current != null } };
  };
  applyOwnerDecisionRef.current = applyOwnerDecision;
  // ── "go home": always the home page (/), out of the Command Center too; the voice session stays connected ──
  const goHomeNow = () => {
    if (commandOpenRef.current) exitCommand();
    navigateTo('home');
    try { if (window.location.pathname !== '/') window.history.pushState({}, '', '/'); } catch { /* */ }
  };
  goHomeRef.current = async () => {
    const en = String(languageRef.current).startsWith('en');
    if (pendingProposalRef.current) {
      // never saved or dropped silently: ask first
      leaveAskAtRef.current = Date.now();
      const line = en ? 'You have an unsaved order. Leave it?' : 'Order abhi save nahi hua. Chhod dein?';
      setPillCaption(line);
      return { ok: true, say: line, data: { asked: 'leave_unsaved' } };
    }
    goHomeNow();
    return { ok: true, say: '', data: { home: true } };
  };
  leaveReplyRef.current = async (said: string) => {
    const en = String(languageRef.current).startsWith('en');
    const intent = isExactConfirmPhrase(said) ? classifyReplyOffline(said).intent : 'unclear';
    if (Date.now() - leaveAskAtRef.current > 30000) { leaveAskAtRef.current = 0; return { ok: true, say: '' }; }
    if (intent === 'yes') { leaveAskAtRef.current = 0; const line = pendingProposalRef.current ? await rejectPendingQuiet() : ''; goHomeNow(); return { ok: true, say: line || (en ? 'Not saved.' : 'Save nahi kiya.'), data: { home: true, saved: false } }; }
    if (intent === 'no') { leaveAskAtRef.current = 0; return { ok: true, say: en ? 'Okay, staying here.' : 'Theek hai, yahin hain.', data: { home: false } }; }
    return { ok: true, say: en ? 'You have an unsaved order. Leave it? Say yes or no.' : 'Order save nahi hua. Chhod dein? Haan ya nahi.', data: { asked: 'leave_unsaved' } };
  };
  const rejectProposal = async () => {
    if (!pendingProposal) return;
    try {
      const line = await rejectPendingQuiet();
      await speakAndResume(line);
    } catch {
      resumeListening();
    }
  };

  const [unclearHeard, setUnclearHeard] = useState<string | null>(null);
  useEffect(() => { if (!pendingProposal) setUnclearHeard(null); }, [pendingProposal]);
  const handleConfirm = () => {
    setUnclearHeard(null);
    if (pendingProposal) {
      confirmProposal();
    } else {
      // Green checkmark with no proposal: ignore or toggle session
    }
  };

  const handleCancel = () => {
    if (pendingProposal) {
      rejectProposal();
    } else {
      // ✕ with nothing waiting: the pill's double-press closes the session (pillCancel)
    }
  };

  // The pill's ✕ keeps the old bar's behaviour: rejects a waiting write; pressed twice within 1.5 s it closes the session.
  const lastPillCancelRef = useRef(0);
  const pillCancel = () => {
    const now = Date.now();
    if (now - lastPillCancelRef.current < 1500 && !pendingProposal) {
      const reason = 'Pill closed (x pressed twice)';
      sessionActiveRef.current = false;
      recognizerRef.current?.stop(reason);
      setSessionState('IDLE');
      setSessionEndReason(reason);
      setPillCaption(reason);
      if (audioStream) { audioStream.getTracks().forEach((t) => t.stop()); setAudioStream(null); }
      return;
    }
    lastPillCancelRef.current = now;
    handleCancel();
  };

  // Esc / Enter (were the old bar's keys): only while a write waits, and never while typing in a field
  useEffect(() => {
    if (!pendingProposal) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.key === 'Escape') { e.preventDefault(); rejectProposal(); }
      else if (e.key === 'Enter') { e.preventDefault(); confirmProposal(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });


  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#FAFAFA] font-sans antialiased selection:bg-white selection:text-black">
      {shopPending > 0 && currentScreen !== 'shop' && (
        <button type="button" data-voice="shop-badge" data-testid="shop-badge" onClick={() => navigateTo('shop')}
          className="fixed right-3 top-24 z-50 rounded-full border border-emerald-500/60 bg-[#08180f] px-2 py-0.5 text-xs text-emerald-300 print:hidden">
          {shopText(language, 'badge', { n: shopPending })}
        </button>
      )}
      <CallCard language={language} />
      <PanchOverlay language={language} />
      {commandOpen && (
        <CommandMode
          language={language}
          sessionState={sessionState}
          pendingProposal={pendingProposal}
          selectedName={selectedCustomer}
          onExit={exitCommand}
          stopSpeech={() => { speakerRef.current?.stop(); }}
          navigateTo={navigateTo}
          runBrainData={(data, txt) => runBrainSteps(data, txt, Date.now())}
          panelHostId="zc-panel-slot"
          langs={cmdLangs}
          earMode={earMode}
          micSource={recognizerRef.current}
          onLangs={(sw: LangSwitch) => { const r = applyCommandLanguageRef.current(sw); void speakAndResume(r.say); }}
        />
      )}
      {serverConfig?.demo_db && (
        <div data-testid="demo-badge" className="fixed bottom-3 left-3 z-50 print:hidden"><span className="rounded-full border border-amber-500/60 bg-[#1b1608] px-2 py-0.5 text-xs text-amber-300">{tx('Demo data')}</span></div>
      )}
      {topbarHidden && (
        <div className="sticky top-0 z-40 flex h-7 items-center justify-between border-b border-[#1F1F1F] bg-[#0A0A0A] px-3 md:px-6" data-testid="topbar-strip">
          <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-white/70">
            <span className="h-2 w-2 rounded-full bg-teal-400" data-testid="topbar-dot" aria-hidden="true" />
            <span className="sr-only">Zubaan</span>
            <span data-testid="topbar-lang">{String(language).slice(0, 2).toUpperCase()}</span>
          </span>
          <button type="button" onClick={() => setTopbarHidden(false)} data-voice="topbar-show" data-testid="topbar-show" aria-label={tx('Upar ki patti dikhao')} title={`${tx('Upar ki patti dikhao')} (Ctrl+Shift+H)`}
            className="inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] text-white/70 hover:bg-white/10 hover:text-white">
            <Icon name="chevronDown" size={14} /><span className="hidden sm:inline">{tx('Upar ki patti dikhao')}</span>
          </button>
        </div>
      )}
      <div style={{ display: topbarHidden ? 'none' : 'contents' }} data-testid="topbar-region" data-hidden={topbarHidden ? 'true' : 'false'}>
      <TopNav
        onHideBar={() => setTopbarHidden(true)}
        language={language}
        onLanguageChange={handleLanguageChange}
        activeProvider={voiceMode === 'gemini_only'
          ? `Gemini · ${earMode === 'live' ? (String(earDetail || '').split(' · ')[1] || liveVoiceName) : liveVoiceName}${earMode === 'reconnecting' ? ' · reconnecting' : earMode === 'connecting' ? ' · connecting' : ''}`
          : earMode === 'live' ? `Gemini · ${String(earDetail || '').split(' · ')[1] || 'Live'}` : earMode === 'connecting' ? 'connecting…' : activeProvider}
        isSessionActive={sessionState !== 'IDLE'}
        onOpenVoiceTest={() => navigateTo('voice-test')}
        onOpenChecklist={() => navigateTo('checklist')}
        onToggleVoiceTrace={() => setShowVoiceTrace((prev) => !prev)}
        brainMode={brainMode as any}
        lastRealProvider={lastRealProvider}
        fallbackReason={lastFallbackReason}
        onOpenSettings={() => navigateTo('settings')}
        onOpenCommand={openCommand}
        onOpenRecords={() => navigateTo('records')}
        onOpenUpdates={() => { void fetch(`/api/updates?lang=${language}`).then((r) => r.json()).then((u) => setUpdatesView({ items: u.items || [], all_clear: !!u.all_clear, checked_at: u.checked_at })).catch(() => undefined); }}
        commandLangTag={commandOpen && voiceMode !== 'gemini_only' ? formatLangTag(cmdLangs) : undefined}
        engine={voiceMode === 'gemini_only' ? { label: 'Gemini', state: earMode === 'live' ? 'live' : earMode === 'connecting' || earMode === 'reconnecting' ? 'connecting' : 'off' } : undefined}
        onCommandLanguage={commandOpen ? (code: string) => { applyCommandLanguageRef.current({ input: code, reply: code, screen: code } as LangSwitch); } : undefined}
      />

      {/* Typed Command Box for voice fallback and test automation */}
      <div className="bg-[#0f0f0f] border-b border-[#1f1f1f] px-6 md:px-12 py-2 flex items-center gap-3">
        <span className="text-xs text-gray-400 font-mono hidden sm:inline">{tx("Awaaz ya Command:")}</span>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typedCommand.trim()) {
              const cmd = typedCommand.trim();
              setTypedCommand('');
              handleVoiceCommand(cmd, Date.now());
            }
          }}
          className="flex-1 flex gap-2"
        >
          <input
            type="text"
            value={typedCommand}
            onChange={(e) => setTypedCommand(e.target.value)}
            data-voice="typed-command-input"
            placeholder={tx("Boliye ya type karein (e.g. \"Amit ji, teen hazaar ka, ek hazaar advance\", \"haan\", \"Amit ji ka order kholo\")...")}
            className="flex-1 bg-[#141414] border border-[#262626] rounded px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-gray-400 font-mono transition"
          />
          <button
            type="submit"
            data-voice="debug-send"
            className="px-3.5 py-1.5 bg-[#FAFAFA] text-[#0A0A0A] hover:bg-white text-xs font-medium rounded transition"
          >
            {tx("Bhejo")}
          </button>
        </form>
      </div>
      </div>

      {/* Session Termination Notice */}
      {sessionEndReason && sessionState === 'IDLE' && (
        <div className="bg-[#161616] border-b border-[#2A2A2A] text-xs font-mono text-amber-400 py-1.5 px-6 md:px-12 flex justify-between items-center animate-fadeIn">
          <span>{sessionEndReason}</span>
          <button onClick={() => setSessionEndReason(null)} data-voice="global-dismiss" className="text-gray-400 hover:text-white text-xs px-2">✕</button>
        </div>
      )}

      {/* Error Boundary wrapping screens to prevent any white screen */}
      <div className={commandOpen ? 'zc-panel' : undefined} data-testid={commandOpen ? 'command-panel' : undefined} data-screen-host="">
      <ErrorBoundary screen={currentScreen}>
        {askAnswer && (
          <div className="max-w-7xl mx-auto px-6 md:px-12 pt-4">
            <AnswerCard
              answer={askAnswer}
              onOpen={() => openAskAnswer(askAnswer)}
              onClose={() => setAskAnswer(null)}
              onPick={(o) => { void handleVoiceCommandRef.current(o); }}
              onOpenOrder={(id) => { setAskAnswer(null); openOrder(id); }}
            />
          </div>
        )}
        {/* Main Home Screen */}
        {currentScreen === 'home' && commandOpen && (
          <div className="flex h-full min-h-[12rem] items-center justify-center gap-2 p-8 text-center font-mono text-xs uppercase tracking-[0.12em] text-white/45" data-testid="command-panel-empty">
            <Icon name="monitor" size={16} />{commandText(language, 'panelEmpty')}
          </div>
        )}
        {currentScreen === 'home' && !commandOpen && (
          <main className="max-w-7xl mx-auto" style={{ paddingBottom: 'var(--pill-space, 96px)' }}>
            <div className="px-6 md:px-12 pt-6">
              <HelpCard screen="home" language={language} />
            </div>
            <section className="px-6 md:px-12 pt-8 pb-6" data-testid="home-hero">
              <h1 className="text-[32px] font-semibold tracking-tight text-[var(--z-text,#F1F5F9)]">Zubaan</h1>
              <p className="mt-2 max-w-xl text-base text-[var(--z-muted,#94A3B8)]">{tx("Order, risk, bhugtaan aur customer ka jawab, sab awaaz se.")}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" data-voice="home-open-command" onClick={openCommand} className="z-btn z-btn-primary">{tx("Open Zubaan Command")}</button>
                <button type="button" data-voice="home-start-talking" onClick={() => { void toggleSessionRef.current(); }} className="z-btn z-btn-secondary">{tx("Start talking (Ctrl+Space)")}</button>
              </div>
            </section>

            <FeatureRows stats={stats as any} language={language} highlightedRowId={highlightedRowId}
              onOpen={(f) => {
                if (f.screen === 'command') openCommand();
                else if (f.screen === 'updates') void fetch(`/api/updates?lang=${language}`).then((r) => r.json()).then((u) => setUpdatesView({ items: u.items || [], all_clear: !!u.all_clear, checked_at: u.checked_at })).catch(() => undefined);
                else if (f.screen === 'qr') void fetch('/api/brain/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: String(language).startsWith('en') ? 'show the QR' : 'QR dikhao', owner_id: 1 }) }).then((r) => r.json()).then((j) => j?.execution && runBrainSteps(j, 'QR', Date.now())).catch(() => undefined);
                else if (f.screen && f.screen !== 'home') navigateTo(f.screen as any);
              }} />
            <section className="border-t border-[#1F1F1F] px-6 pt-8 md:px-12" data-testid="home-architecture">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">{tx("Kaise kaam karta hai")}</h2>
                <button type="button" data-voice="home-how-toggle" onClick={() => setShowHow((v) => !v)} className="zc-ghost" aria-expanded={showHow}><Icon name={showHow ? 'x' : 'layers'} size={14} />{showHow ? tx("Chhupao") : tx("Dikhao")}</button>
              </div>
            </section>
            {showHow && <ArchitectureGrid />}

            <footer className="px-6 md:px-12 py-12 border-t border-[#1F1F1F] flex flex-col sm:flex-row justify-between items-center text-xs text-[#8A8A8A]">
              <span className="font-light tracking-tight text-white text-sm">Zubaan</span>
              <span className="mt-2 sm:mt-0 font-mono">{tx("Samay ke thappe wala record, jo daave ka saath deta hai")}</span>
            </footer>
          </main>
        )}

        {/* Detail Module Screens */}
        {currentScreen !== 'home' && (
          <div className="zb-shell max-w-7xl mx-auto px-4 md:px-8 pt-2 pb-8" data-testid="screen-shell">
            {/* one 32 px row: back on the left, the "?" help on the right (voice hints live there, not on the page) */}
            <div className="zb-chrome">
              {/* the order page has its own "back to ledger" */}
              {currentScreen !== 'commitment-detail' ? (
                <button
                  onClick={() => { goBack(); }}
                  className="zb-back"
                  data-voice="global-back"
                >
                  {tx("← Wapas (Peeche Jao)")}
                </button>
              ) : <span />}
              {(HELP_SCREENS as string[]).includes(currentScreen) && (
                <HelpCard screen={currentScreen as HelpScreen} language={language} popover />
              )}
            </div>

            {currentScreen === 'voice-test' && <VoiceTestPage />}
            {currentScreen === 'promise-ledger' && (
              <PromiseLedger
                onSelectCommitment={(id) => openOrder(id)}
                refreshTrigger={ledgerRefreshTrigger}
              />
            )}
            {currentScreen === 'commitment-detail' && selectedCommitmentId && (
              <CommitmentDetail
                commitmentId={selectedCommitmentId}
                onBack={() => { goBack(); }}
                publicBaseUrl={publicBaseUrl}
                onOpenSettings={() => navigateTo('settings')}
                onNavigate={(screen) => navigateTo(screen as any)}
              />
            )}
            {currentScreen === 'futuresight' && <FutureSight language={language} onOpenOrder={openOrder} onOpenChainMind={() => navigateTo('chainmind')} />}
            {currentScreen === 'chainmind' && <ChainMind language={language} onOpenOrder={openOrder} onOpenFutureSight={() => navigateTo('futuresight')} />}
            {currentScreen === 'service-dna' && <ServiceDNA language={language} onOpenOrder={openOrder} />}
            {currentScreen === 'dispute-twin' && <DisputeTwin language={language} onOpenOrder={openOrder} focusDisputeId={disputeFocusId} />}
            {currentScreen === 'visual-promise' && <VisualPromise language={language} onOpenOrder={openOrder} />}
            {currentScreen === 'daily-hisaab' && <DailyHisaab onOpenOrder={openOrder} onOpenGalla={() => navigateTo('galla')} onOpenSaakh={() => { void runSaakh({ kind: 'open' }).then((l) => ackThen(l)); }} />}
            {currentScreen === 'shop' && <ShopWindow language={language} />}
            {currentScreen === 'galla' && <Galla language={language} />}
            {currentScreen === 'baat-pakki' && <BaatPakki language={language} />}
            {currentScreen === 'ek-sauda' && (
              <EkSauda
                language={language}
                speak={speakLine}
                presentProposal={presentInterpProposal}
                sendToCustomer={sendDealToCustomer}
                waitQuiet={waitVoiceQuiet}
                pendingProposalId={pendingProposal?.id ?? null}
                onState={onInterpState}
              />
            )}
            {currentScreen === 'awaaz-order' && (
              <AwaazOrder language={language} speak={speakLine} presentProposal={presentInterpProposal} sendToCustomer={sendDealToCustomer} openOrder={openOrder} />
            )}
            {currentScreen === 'records' && <Records openOrder={openOrder} navigate={(sc) => navigateTo(sc as any)} speak={speakLine} />}
            {currentScreen === 'smart-cut' && <SmartCut speak={speakLine} />}
            {currentScreen === 'design-lock' && <DesignLock speak={speakLine} presentProposal={presentInterpProposal} />}
            {currentScreen === 'picture-bill' && <PictureBill />}
            {currentScreen === 'access' && <AccessHub navigate={(sc) => navigateTo(sc)} />}
            {currentScreen === 'blindfold' && <Blindfold speak={speakLine} />}
            {currentScreen === 'deaf-mode' && <DeafMode />}
            {currentScreen === 'sign-speak' && <SignSpeak />}
            {currentScreen === 'worker-wages' && (
              <WorkerWages speak={speakLine} presentProposal={presentInterpProposal}
                offerWhatsApp={(o) => setWaOffer({ name: o.name, message: o.message, wa_url: o.wa_url, app_url: o.app_url, phone: o.phone, link_problem: null, at: Date.now(), opened: null })} />
            )}
            {currentScreen === 'bill-check' && (
              <BillCheck language={language} speak={speakLine} presentProposal={presentInterpProposal}
                offerWhatsApp={(o) => setWaOffer({ name: o.name, message: o.message, wa_url: o.wa_url, app_url: '', phone: null, link_problem: null, at: Date.now(), opened: null })} />
            )}
            {currentScreen === 'saakh' && (
              <Saakh
                report={saakhReport}
                error={saakhError}
                reportLang={saakhLang || String(language || 'hi').slice(0, 2)}
                months={saakhMonths}
                share={saakhShare}
                pendingShare={saakhPending}
                onAction={(a) => { void runSaakh(a).then((l) => ackThen(l)); }}
                onConfirmShare={(yes) => { void confirmSaakhShare(yes).then((l) => ackThen(l)); }}
              />
            )}
            {currentScreen === 'baatchet' && (
              <Baatcheet
                language={language}
                focusCommitmentId={slipFocusId}
                onFocusHandled={() => setSlipFocusId(null)}
                playRecordingId={playClipId}
                onPlayHandled={() => setPlayClipId(null)}
              />
            )}
            {currentScreen === 'settings' && <Settings language={language} />}
            {currentScreen === 'anuvaad' && <Anuvaad language={language} />}
            {currentScreen === 'checklist' && <ChecklistPage />}
          </div>
        )}
      </ErrorBoundary>
      </div>

      <UpdatesPanel view={updatesView} onClose={() => setUpdatesView(null)} onOpen={(it) => {
        setUpdatesView(null);
        navigateTo(it.module);
        if (it.filter) window.setTimeout(() => window.dispatchEvent(new CustomEvent('zubaan:records-filter', { detail: { tab: it.filter?.tab || null, status: it.filter?.status || null, period: 'all', q: null, sort: null, highlight: null } })), 250);
      }} />

      {/* Live streaming draft card during utterance */}
      <LiveDraftCard draft={liveDraft} />

      {/* Audio Replay Card */}
      {replayAudio && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-[#16213e] text-white p-4 rounded-xl shadow-2xl max-w-md w-full border border-blue-500/40">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-mono uppercase bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded">
              {tx("Awaaz Record • SHA-256:")}{' '}{replayAudio.audio_sha256?.slice(0, 16)}...
            </span>
            <button
              onClick={() => setReplayAudio(null)}
              data-voice="global-dismiss"
              className="text-gray-400 hover:text-white text-xs px-2 py-1"
            >
              ✕
            </button>
          </div>
          <p className="text-sm text-gray-200 mb-2 font-medium">
            {replayAudio.customer_name}: "{replayAudio.transcript}"
          </p>
          <audio
            controls
            autoPlay
            src={replayAudio.audio_url || (replayAudio.audio_sha256 ? `/api/audio/${replayAudio.audio_sha256}` : undefined)}
            data-voice="replay-audio"
            className="w-full h-10 mt-1"
          />
        </div>
      )}

      {/* Proposed Action Card */}
      <EditorialActionCard
        proposal={pendingProposal}
        onConfirm={handleConfirm}
        onReject={handleCancel}
        language={language}
      />

      {/* Missing Local Voice Text Banner (Part 2) */}
      {noVoiceBanner && (
        <div className="fixed top-[var(--z-top,4rem)] left-1/2 -translate-x-1/2 z-50 bg-[#161616] border border-amber-500/80 px-6 py-4 rounded-xl shadow-2xl max-w-lg text-center animate-fadeIn">
          <div className="text-base font-medium text-white mb-1.5">{noVoiceBanner.text}</div>
          <div className="text-xs text-amber-400 font-mono">
            {noVoiceBanner.note || tKey(language, 'noVoiceNotice', { lang: noVoiceBanner.lang })}
          </div>
        </div>
      )}

      {geminiPausedUntil > 0 && (
        <div role="status" data-testid="gemini-paused-chip" className="fixed top-[4.5rem] left-6 z-50 rounded-full border border-white/15 bg-[var(--z-surface,#121821)] px-3 py-1 text-xs text-white/70" title="Gemini is tried again after the pause">
          Classic mode · Gemini paused
        </div>
      )}

      {/* AI brain fallback notice: never fail silently */}
      {brainNotice && (
        <div
          role="status"
          data-testid="brain-fallback-notice"
          className="fixed top-[4.5rem] left-6 z-50 bg-[#161616] border border-amber-500/70 px-4 py-3 rounded-xl shadow-2xl max-w-sm text-xs animate-fadeIn"
        >
          <div className="flex justify-between items-start gap-3">
            <div>
              <div className="text-amber-400 font-medium">{brainUi(language, 'fallbackTitle')} · <span className="font-mono">{brainNotice.code}</span></div>
              <div className="text-gray-300 mt-1">{brainNotice.message}</div>
              <div className="text-gray-500 mt-1">{brainNotice.next_step}</div>
            </div>
            <button
              onClick={() => setBrainNotice(null)}
              data-voice="global-dismiss"
              className="text-gray-500 hover:text-white"
              aria-label={t(language).close}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* WhatsApp / Guest Link Result Card (Step 5) */}
      {lastCreatedSendLink && (
        <div className="fixed top-28 right-6 z-50 bg-[#161616] text-white p-4 rounded-xl shadow-2xl max-w-sm border border-[#333333] animate-fadeIn">
          <div className="flex justify-between items-center mb-1.5">
            <span className="text-xs font-mono uppercase text-gray-400 tracking-wider">
              {linkCardText('ready', language)}
            </span>
            <button
              onClick={() => { setLastCreatedSendLink(null); setQrBig(false); }}
              data-voice="global-dismiss"
              className="text-gray-400 hover:text-white text-xs px-1"
            >
              ✕
            </button>
          </div>

          <div className="mb-2">
            <span className={`text-xs font-mono px-2 py-0.5 rounded ${linkStatusSent ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-amber-950 text-amber-400 border border-amber-800'}`}>
              {linkStatusSent ? `✓ ${linkCardText('sent', language)}` : linkCardText('notSent', language)}
            </span>
          </div>

          <QrConfirmCard link={lastCreatedSendLink.link} big={qrBig} onBig={() => setQrBig(true)} />

          <p className="text-xs font-mono break-all text-gray-200 bg-[#0d0d0d] p-2 rounded border border-[#262626] mb-2 select-all">
            {lastCreatedSendLink.link}
          </p>

          {/* where a phone can open it: the share tunnel (any phone), the Wi-Fi IP (same Wi-Fi/hotspot) or localhost (run npm run share) */}
          <p className={`text-xs font-medium mb-3 ${linkBaseKind(lastCreatedSendLink.link) === 'share' ? 'text-emerald-300' : 'text-amber-400'}`} data-testid="link-base-note" data-kind={linkBaseKind(lastCreatedSendLink.link)}>
            {linkBaseNote(lastCreatedSendLink.link, language)}
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(lastCreatedSendLink.link);
                  setLinkStatusSent(true);
                  setPillCaption(linkCardText('copied', language));
                } catch {
                  setPillCaption('Pulsing button dabayein');
                }
              }}
              data-voice="pl-copy-link"
              className="px-3 py-1.5 bg-[#262626] hover:bg-[#333] text-white text-xs font-mono rounded"
            >
              {linkCardText('copy', language)}
            </button>

            <a
              href={lastCreatedSendLink.waLink}
              target="_blank"
              rel="noreferrer"
              onClick={() => setLinkStatusSent(true)}
              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium rounded flex items-center gap-1"
              data-voice="pl-whatsapp"
            >
              {linkCardText('whatsapp', language)}
            </a>
          </div>
        </div>
      )}

      {/* WhatsApp by voice: preview of the code-made message; opens after the owner's yes, never sends by itself */}
      {waOffer && (
        <div className="fixed top-28 right-6 z-50 w-[min(92vw,24rem)] rounded-xl border border-emerald-800/60 bg-[#101814] p-4 text-white shadow-2xl" data-testid="wa-preview" data-opened={waOffer.opened || ''}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-300">{String(language).startsWith('en') ? `WhatsApp message for ${waOffer.name}` : `${waOffer.name} के लिए WhatsApp संदेश`}</span>
            <button type="button" data-voice="wa-cancel" onClick={() => setWaOffer(null)} className="px-1 text-xs text-gray-400 hover:text-white" aria-label="Close">✕</button>
          </div>
          <p className="whitespace-pre-wrap rounded border border-white/10 bg-black/40 p-2 text-sm text-gray-100" data-testid="wa-message">{waOffer.message}</p>
          {!waOffer.phone && <p className="mt-2 text-xs text-amber-300">{String(language).startsWith('en') ? 'No number on file: choose the customer inside WhatsApp, or say the number to save it.' : 'नंबर सेव नहीं है: WhatsApp में ग्राहक चुनें, या नंबर बोलकर सेव करें।'}</p>}
          {waOffer.link_problem && <p className="mt-1 text-xs text-amber-300">{String(language).startsWith('en') ? 'Link not added: this server has no public address (set PUBLIC_BASE_URL).' : 'लिंक नहीं जुड़ा: इस सर्वर का कोई सार्वजनिक पता नहीं है (PUBLIC_BASE_URL)।'}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a href={waOffer.wa_url} target="_blank" rel="noreferrer" data-voice="wa-open" data-tap-here={waOffer.opened === 'ready' ? '1' : undefined}
              onClick={() => { (window as any).__zubaanWaOpen = [...((window as any).__zubaanWaOpen || []), 'tapped']; setWaOffer({ ...waOffer, opened: 'tapped' }); }}
              className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500">{String(language).startsWith('en') ? 'Open WhatsApp' : 'WhatsApp खोलें'}</a>
            <a href={waOffer.app_url} data-voice="wa-app" className="rounded border border-white/15 px-3 py-1.5 text-sm text-gray-200 hover:bg-white/5">{String(language).startsWith('en') ? 'WhatsApp app' : 'WhatsApp ऐप'}</a>
            {waOffer.opened && <span className="text-xs text-emerald-200" data-testid="wa-status">{String(language).startsWith('en') ? (waOffer.opened === 'ready' ? 'Tap Open WhatsApp, then press send.' : 'Opened. Press send in WhatsApp.') : (waOffer.opened === 'ready' ? 'WhatsApp खोलें दबाइए, फिर भेजें।' : 'खुल गया। WhatsApp में भेजें दबाएँ।')}</span>}
          </div>
        </div>
      )}

      {/* "Samjha nahi" Suggestions Overlay */}
      {showSuggestions && (
        <div className="fixed z-50 bottom-20 left-1/2 -translate-x-1/2 bg-[#1A1A1A] border border-[#333] rounded-lg p-3 shadow-2xl max-w-xs w-72 animate-fadeIn">
          <p className="text-xs text-gray-400 mb-2 text-center">{t(language).suggestionsPrompt}</p>
          {suggestions.map((s, i) => (
            <button
              key={i}
              onClick={() => {
                setShowSuggestions(false);
                handleVoiceCommand(s, Date.now());
              }}
              className="block w-full text-left px-3 py-2 text-sm text-white hover:bg-[#333] rounded transition"
              data-voice="app-pick-suggestion"
            >
              {i + 1}. {s}
            </button>
          ))}
        </div>
      )}

      {/* Clarification Options Modal/Chips (Section 8 Ambiguity) */}
      {clarificationState && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-[#141416] border border-blue-600/80 p-3 rounded-lg shadow-2xl flex flex-col gap-2 max-w-md w-full font-mono text-xs">
          <div className="text-blue-300 font-semibold">{clarificationState.question}</div>
          <div className="flex flex-wrap gap-2">
            {clarificationState.options.map((opt, i) => (
              <button
                key={i}
                data-voice="clarification-option"
                onClick={() => {
                  setClarificationState(null);
                  handleVoiceCommand(opt, Date.now());
                }}
                className="px-3 py-1.5 bg-zinc-800 hover:bg-blue-600 text-white rounded border border-zinc-700 transition cursor-pointer"
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Gemini-only: Gemini has been gone for 30 s. No automatic switch to the browser voice; the page stays usable by tap. */}
      {voiceMode === 'gemini_only' && geminiDown && (
        <div role="alert" data-testid="gemini-down-banner" className="fixed top-[var(--z-top,4rem)] inset-x-0 z-50 mx-auto w-fit max-w-[90vw] rounded-b-lg border border-red-500/70 bg-[#2A1014] px-4 py-2 text-sm font-medium text-red-200 shadow-lg">
          {commandText(language, 'geminiDown')}
        </div>
      )}
      {/* Gemini-only: a small robot on every page (the Command Center shows the big one) */}
      {voiceMode === 'gemini_only' && !commandOpen && (
        <MiniRobot state={earMode === 'reconnecting' ? 'reconnecting' : geminiDown ? 'down' : pendingProposal ? 'waiting' : sessionState === 'SPEAKING' ? 'speaking' : sessionState === 'THINKING' ? 'thinking' : earMode === 'live' ? 'listening' : 'idle'}
          label={earMode === 'reconnecting' ? commandText(language, 'reconnecting', { n: (earDetail.match(/try (\d+)/) || [])[1] || 1 }) : undefined} />
      )}

      {/* ONE voice control: the bottom pill (state · language · level · ✕/✓ · mic · END). It owns the jobs of the
          old recorder bar (caption, cancel, confirm, level meter, Esc/Enter). Pages keep --pill-space free under it. */}
      {(() => {
        const ps = pillStateOf({ sessionState, awaitingHaan: Boolean(pendingProposal), ended: pillEnded }) || (commandOpen || voiceMode === 'gemini_only' ? 'off' : null);
        if (!ps) return null;
        return (
          <div
            className="fixed z-50 left-1/2 -translate-x-1/2 pointer-events-auto flex flex-col items-center"
            style={{ bottom: 'max(16px, env(safe-area-inset-bottom))' }}
            data-testid="voice-pill-dock"
            ref={pillDockRef}
          >
            <TranscriptStrip unclearHeard={pendingProposal ? unclearHeard : null} onYes={handleConfirm} onNo={() => { setUnclearHeard(null); handleCancel(); }} />
            {(pillCaption || pillError) && ps !== 'off' && (
              <div aria-live="polite" className="mb-1 max-w-[320px] truncate text-center text-xs text-[var(--z-muted,#9AA7B4)]">
                {pillError ? <span className="text-[var(--z-error,#F87171)]">{pillError}</span> : pillCaption}
              </div>
            )}
            <LiveVoicePill
              state={ps}
              onCancel={pillCancel}
              onConfirm={handleConfirm}
              micMuted={micMuted}
              engine={earMode}
              langTag={voiceMode === 'gemini_only' ? appLangTag(language) : commandOpen ? formatLangTag(cmdLangs) : undefined}
              engineLabel={voiceMode === 'gemini_only'
                ? (earMode === 'reconnecting' ? commandText(language, 'reconnecting', { n: (earDetail.match(/try (\d+)/) || [])[1] || 1 }) : earMode === 'connecting' ? (earDetail === 'switching' ? 'switching…' : 'connecting…') : `Gemini · ${liveVoiceName}`)
                : commandOpen ? (earMode === 'browser' ? 'OFFLINE · browser voice' : earMode === 'connecting' ? (earDetail === 'switching' ? 'switching…' : 'connecting…') : undefined) : undefined}
              micLevelSource={recognizerRef.current}
              labelOverride={interp.active ? interpreterPillLabel(interp.owner, interp.customer || '?') : undefined}
              onToggleMic={ps === 'off' ? () => { void toggleSessionRef.current(); } : toggleMicMute}
              onEnd={() => { if (sessionActiveRef.current) void toggleSessionRef.current(); }}
            />
          </div>
        );
      })()}

      {/* Access modes on every screen (Command included): big captions, Blindfold read-aloud, Head Control, No-Text */}
      <AccessLayers currentScreen={currentScreen} commandOpen={commandOpen} navigate={(sc) => { if (commandOpenRef.current && sc === 'home') exitCommand(); navigateTo(sc); }} openCommand={openCommand} />

      {/* Voice Trace Diagnostics Panel (Ctrl+Shift+D or TopNav Trace button) */}
      <VoiceTracePanel
        isOpen={showVoiceTrace}
        traces={voiceTraces}
        onClose={() => setShowVoiceTrace(false)}
        onClear={() => setVoiceTraces([])}
        onSendTypedCommand={(cmd) => handleVoiceCommand(cmd, Date.now())}
      />
    </div>
  );
};
