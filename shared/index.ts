// shared/index.ts — Public API
export { normalize, convertDigits, replaceAliases, DEVANAGARI_ALIASES, FILLERS } from './normalize.js';
export { parseNumbers, extractNumber, numberToHindiWords, numberToWords, parseDigitToken } from './numbers.js';
export type { ParsedNumber } from './numbers.js';
export { parseDates, extractDate, formatDate, addDays, getToday } from './dates.js';
export type { ParsedDate } from './dates.js';
export { route, extractCustomerName, extractLanguageTarget, extractNavTarget, parsePartial, splitCompoundClauses } from './router.js';
export type { PartialField, PartialParseResult, PartialDraftResult } from './router.js';
export { askText, allAskTemplates, ASK_UNREVIEWED } from './i18n.js';
export type { AskKey } from './i18n.js';
export { t, tKey, strings, guestT, voiceAck, voiceAckLang, allVoiceAckTemplates, VOICE_ACK_UNREVIEWED, brainUi, readOutText, linkUi, memoryUi, allMemoryUi, orderStatusUi, allOrderStatusUi, helpContent, helpLabel, helpSpoken, HELP_SCREENS, HELP_COMMANDS, HELP_UNREVIEWED } from './i18n.js';
export type { I18nStrings, GuestStrings, VoiceAckKey, VoiceAckLang, BrainUiKey, ReadOutKind, HelpScreen, HelpContent, LinkUiKey, MemoryUiKey, OrderStatusKey } from './i18n.js';
export * from './errands.js';
export * from './modules.js';
export * from './types.js';
export { ActionRegistryStore, actionRegistry } from './actionRegistry.js';
export type { VoiceAction, ActionCategory, MatchContext, MatchResult } from './actionRegistry.js';
export { GLOBAL_ACTIONS, generateNavActions, getAllGlobalActions } from './globalActions.js';
export { SCREEN_ACTIONS } from './screenActions.js';
export * from './languages.js';
export * from './tools.js';
export * from './plan.js';
export * from './fastPath.js';
export * from './uiPress.js';
export * from './geminiTools.js';
export { UI_TEXT, UI_TEXT_UNREVIEWED, tx, setUiLang, getUiLang, uiLangOf } from './uiText.js';
export { detectLanguageSwitch, LANGUAGE_NAMES, APP_LANGUAGES, LANG_STORAGE_KEY } from './langSwitch.js';
export type { AppLanguage } from './langSwitch.js';
export { CORE_PHRASES, canonicalCommand, OPEN_VERBS } from './voicePhrases.js';
export type { CoreCommand } from './voicePhrases.js';
export { ANUVAAD_LANGS, ANUVAAD_LOCALE, checkTranslation, numbersIn, toAsciiDigits, isAnuvaadLang } from './anuvaad.js';
export type { AnuvaadLang, AnuvaadCheck } from './anuvaad.js';
export { detectShopQuestion, istRange, istDate, nameCore, SHOP_TOOL_SCREEN } from './shopAsk.js';
export type { ShopTool, ShopRange, ShopQuestion } from './shopAsk.js';
export {
  detectSaakhCommand, parseSaakhMonths, saakhMonthKeys, istMonthStartUtc, istMonthOf, saakhText, allSaakhTemplates,
  SAAKH_DEFAULT_MONTHS, SAAKH_MAX_MONTHS, SAAKH_SHARE_DAYS, SAAKH_UNREVIEWED,
} from './saakh.js';
export type { SaakhCommand, SaakhTextKey } from './saakh.js';
export {
  parsePriceQty, parseAnswerNumber, spokenNumbers, coloursIn, normaliseColour, COLOURS, parseCustomerOrder, parsePhone,
  parseCustomerName, detectShopWindowCommand,
} from './productSpeech.js';
export type { PriceQty, CustomerOrderWords, ShopWindowCommand } from './productSpeech.js';
export { shopText, allShopTemplates, shopLang, colourName, COLOUR_NAMES, SHOP_TEXT_UNREVIEWED } from './shopWindowText.js';
export type { ShopTextKey } from './shopWindowText.js';
export { agentStep, isAgentTool, AGENT_TOOLS } from './shopAgent.js';
export type { AgentProduct, AgentState, AgentAction, AgentTool } from './shopAgent.js';
export { detectCallCommand, normalisePhone, parseAllowlist, maskPhone, parseCallAnswerDate, callText, callLang, callDateText, allCallTemplates, isCallTool, CALL_TOOLS, CALL_MAX_SECONDS, CALL_LANGUAGE, CALL_TEXT_UNREVIEWED } from './phoneCall.js';
export type { CallCommand, CallIntent, CallLang, CallTextKey, CallTool } from './phoneCall.js';
export { parseCashCount, applyCountOps, countsTotal, emptyCounts, detectGallaCommand, isNote, NOTES, MAX_NOTES_PER_MENTION, MAX_CHILLAR } from './denominations.js';
export type { CashCounts, CountOp, CountError, CountParse, GallaCommand, Note } from './denominations.js';
export { expectedCash, explainGap, SPEAK_MAX, SHOW_MAX, PAIR_LIMIT } from './reconcile.js';
export type { Receipt, CashEntry, OpenBalance, ExpectedBreakdown, Explanation, ExplanationCode, Fix, PayMode } from './reconcile.js';
export { gallaText, gallaLang, rupeesText, allGallaTemplates, explanationLine, GALLA_TEXT_UNREVIEWED } from './gallaText.js';
export type { GallaKey, GallaLang } from './gallaText.js';
export { resolveDeal, analyseSpan, nextQuestion, applyAnswer, parseDealCorrection, dealToOrderPayload, dealReady, dealReadback, dealTraceRecord, detectDealCommand, matchCustomer, computeTotals, dealText, questionText, DealSpanSchema, DealSpansSchema, DEAL_SPEAKERS, DEAL_MAX_SECONDS, DEAL_MAX_PRICE, DEAL_MAX_QTY } from './deal.js';
export type { Deal, DealSpan, DealSpeaker, DealQuestion, DealFieldName, DealTextKey, DealCommand, DealContext, TraceStep, KnownCustomer, CustomerPick, Field as DealField, Unit as DealUnit } from './deal.js';
export { canMove as panchCanMove, PANCH_STATES, PANCH_SIDE_SECONDS, PANCH_HAAN_SECONDS, PANCH_SESSION_MINUTES, DEFAULT_PANCH_POLICY, PanchPolicySchema, concessionLimit, PANCH_TOPICS, PanchClaimSchema, PanchClaimsSchema, claimsFromStatements, topicOf, parseClaims, assess as panchAssess, buildOptions as panchOptions, detectPanchCommand, panchText, panchLang, findingLine, optionLine, optionsSpeech, allPanchTemplates, PANCH_BANNED, PANCH_UNREVIEWED, inrText } from './panch.js';
export type { PanchState, PanchPolicy, PanchTopic, PanchSide, PanchClaim, ParsedClaim, PanchRecord, IntegrityCode, Finding, Assessment, OptionKind, PanchOption, PanchCommand, PanchLang, PanchKey } from './panch.js';
export { readbackFor, readbackScript, readbackMoney, readbackDate, specDetails, serviceDetails } from './readback.js';
export * from './liveVoice.js';
export { CONFIRM_MIN_CONFIDENCE, CONFIRM_WINDOW_MS, ConfirmLabelSchema, classifyReplyOffline, decideConfirm, isExactConfirmPhrase, normaliseReply, containsYesPhrase, decideLiveOwnerReply, type LiveOwnerReplyInput, type LiveOwnerDecision, type ConfirmLabel, type ConfirmDecision } from './confirmIntent.js';
export { COMMAND_FEATURES, commandText, commandTextTable, commandLang, stepLabel, humanStepLabel, commandSuggestions, COMMAND_OPEN, COMMAND_EXIT, COMMAND_STOP, COMMAND_CAPABILITIES, COMMAND_WHAT_IS, COMMAND_HOW_WORK, type CommandFeature, type CommandKey, type CommandLang } from './commandText.js';
export * from './commandLive.js';
export * from './liveToolPaths.js';
export * from './proposalCorrection.js';
export * from './contactVoice.js';
export * from './brandNames.js';
export * from './langTag.js';
export { HOME_FEATURES, HOME_ROW_ORDER, HOME_ROW_STAT, homeRows, type HomeFeature } from './homeFeatures.js';
export * from './sayExamples.js';
export { transliterateDevanagari, levenshteinDistance } from './resolver.js';
export * from './interpreter.js';
export * from './voiceNote.js';
export * from './billCheck.js';
export * from './workerWages.js';
export * from './records.js';
export * from './updates.js';
