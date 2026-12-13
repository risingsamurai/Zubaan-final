// shared/liveToolPaths.ts — which Gemini Live tool reaches each Action Registry control (every data-voice element).
// Used by the voice-coverage test: a control with no tool path fails it. Pure; no browser or server imports.
import type { VoiceAction } from './actionRegistry.js';
import { isPressableAction } from './uiPress.js';

/** Writes reached through their propose-only tool (saved only after the owner's yes). */
const WRITE_PATHS: Array<[RegExp, string]> = [
  [/^promise-ledger\.new-order$/, 'order_create'],
  [/^promise-ledger\.payment$/, 'order_record_payment'],
  [/^promise-ledger\.date-change$/, 'order_change_date'],
  [/^(promise-ledger\.(link-part|input-part)|chainmind\.(link-dep|input-name|input-date))$/, 'dependency_add'],
  [/^chainmind\.(report-delay|update)$/, 'dependency_report_delay'],
  [/^visual-promise\.(create-spec|revise)$/, 'spec_create'],
  [/^service-dna\.add$/, 'service_add_record'],
  // Customer link: she opens the order (send_to_customer then points at WhatsApp for the owner's one tap)
  [/^(promise-ledger\.(send-link|regenerate-link)|chainmind\.send-whatsapp|futuresight\.notify|visual-promise\.share)$/, 'order_open'],
  [/^dispute-twin\.close$/, 'dispute_close'],         // proposes; closes after the owner's yes
  [/^dispute-twin\.propose$/, 'panch_start'],         // "Call the Panch": both sides speak; Panch only suggests
  [/^settings\.contact-(add|remove)$/, 'nav_open'],   // Settings → contacts: opened by voice, filled by the owner
];

/** Controls with a tool of their own. */
const OWN_PATHS: Array<[RegExp, string]> = [
  [/^(confirm\.(yes|no)|global\.voice-pill-confirm|global\.heard-(yes|no)|global\.undo)$/, 'report_owner_reply'],
  [/^global\.scroll-(down|up|top)$/, 'ui_scroll'],
  [/^global\.(stop|mic)$/, 'stop'],
  [/^global\.lang-/, 'set_language'],
  [/^global\.hisaab$/, 'read_daily_hisaab'],
  [/^(global\.typed-input|shop-public\.input|global\.clarification-option|app\.pick-suggestion)$/, 'owner_speech'], // the owner's own words are the input
  [/^home\.feature-/, 'nav_open'],
  [/^ek-sauda\.start$/, 'interpreter_start'],
  [/^awaaz-order\.(pick|file|cm-file|drop)$/, 'voice_note_check'],      // the picker opens only on the owner's tap; the cursor points at it
  [/^awaaz-order\.(answer|answer-input)$/, 'voice_note_answer'],
  [/^awaaz-order\.propose$/, 'voice_note_propose'],
  [/^bill-check\.(camera|upload|file|capture|use|retake)$/, 'bill_check'],   // camera/file open only on the owner's tap; the cursor points
  [/^bill-check\.save$/, 'bill_save'],

  [/^records\.(period-|tab-|status|sort|search)/, 'records_open'],
  [/^records\.card-/, 'records_ask'],
  [/^updates\.show$/, 'get_updates'],
  [/^qr\.show$/, 'show_qr'],
  [/^smart-cut\.(garment-|measure-|width-|rate$|words$|apply$)/, 'smart_cut'],          // spoken measurements → the plan
  [/^design-lock\.send$/, 'design_lock_send'],                                            // proposes; sent after the yes
  [/^design-lock\.(words|draw|customer|fresh|field-|flag-)/, 'design_lock'],
  [/^picture-bill\.(pick|lang-)/, 'picture_bill'],
  [/^access\.(mode-|open-)|^(blindfold|deaf|sign-speak|head-control|no-text)\.(mode|stop)$/, 'access_mode'],
  [/^blindfold\.(camera|scan|auto)$/, 'note_check'],                                       // the camera opens on the owner's tap or voice
  [/^blindfold\.change-/, 'change_calc'],
  [/^records\.export/, 'records_export'],  [/^worker-wages\.add$/, 'worker_add'],
  [/^worker-wages\.settle$/, 'worker_settle'],
  [/^worker-wages\.link$/, 'worker_send_link'],
  [/^worker-wages\.open$/, 'worker_owed'],
  [/^bill-check\.message$/, 'bill_message_supplier'],
  [/^bill-check\.risk$/, 'bill_mark_risk'],     // the counter interpreter: its own Live tool (Gemini pauses once it runs)
];

/**
 * Left out on purpose (never by voice), with the reason. Keep this list short: anything here is a control Gemini
 * cannot reach.
 */
export const LIVE_TOOL_EXCLUDED: Array<[RegExp, string]> = [
  [/^guest\./, 'Customer link page: the customer taps it, not the owner\'s voice session.'],
  [/^design-link\./, 'Design link page: the customer approves the sketch on their own phone, not the owner\'s voice session.'],
  [/^worker-link\./, 'Worker link page: the worker taps it on their own phone, not the owner\'s voice session.'],
  [/^(debug|trace)\.|^global\.trace-export-golden$/, 'Developer tools (debug panel, trace export).'],
  [/^(settings\.(demo-reset|clear-demo|confirm-clear|seed-demo)|checklist\.demo-reset-yes)$/, 'Wipes or reseeds data: tap only.'],
  [/^(settings\.(brain-mode|change-provider|input-url|set-base-url)|global\.brain-(ai|classic|auto))$/, 'Server configuration: set in server/.env or by tap.'],
];

/** 'owner_speech' means the control is the owner's own words (typed box, suggestion chips): Live hears them directly. */
export function liveToolPath(a: Pick<VoiceAction, 'id' | 'consequential' | 'dataVoiceId'>): string | null {
  for (const [re, tool] of OWN_PATHS) if (re.test(a.id)) return tool;
  for (const [re, tool] of WRITE_PATHS) if (re.test(a.id)) return tool;
  if (isPressableAction(a as VoiceAction)) return 'ui_press';
  return null;
}

export function liveToolExclusion(id: string): string | null {
  for (const [re, why] of LIVE_TOOL_EXCLUDED) if (re.test(id)) return why;
  return null;
}
