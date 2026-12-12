// shared/actionRegistry.ts — Voice Action Registry for real-time voice control
// Every interactive element registers here so the voice engine can match and execute.

import { normalize } from './normalize.js';
import { resolveModule } from './resolver.js';

export type ActionCategory = 'global' | 'screen' | 'data' | 'scroll' | 'field' | 'settings';

export interface VoiceAction {
  id: string;
  labels: { en: string; hi: string; kn?: string; mr?: string };
  aliases: string[];
  category: ActionCategory;
  screen?: string;
  consequential: boolean;
  parameters?: string[];
  dataVoiceId?: string;
}

export interface MatchContext {
  selectedCustomer?: string | null;
  selectedOrder?: string | null;
  selectedRowIndex?: number | null;
  previousScreen?: string | null;
  currentScreen?: string;
}

export interface MatchResult {
  action: VoiceAction | null;
  confidence: number;
  parameters: Record<string, unknown>;
  source: 'global' | 'screen' | 'data' | 'fuzzy' | 'ordinal' | 'none';
}

// Ordinal map for Hindi/English
const ORDINALS: Record<string, number> = {
  'pehla': 0, 'pahla': 0, 'first': 0, 'पहला': 0, '1': 0,
  'doosra': 1, 'dusra': 1, 'second': 1, 'दूसरा': 1, '2': 1,
  'teesra': 2, 'tisra': 2, 'third': 2, 'तीसरा': 2, '3': 2,
  'chautha': 3, 'fourth': 3, 'चौथा': 3, '4': 3,
  'paanchwa': 4, 'fifth': 4, 'पांचवा': 4, '5': 4,
  'last wala': -1, 'last': -1, 'aakhri': -1, 'आखरी': -1,
};

// Pronoun references
const PRONOUN_REFS = new Set([
  'isko', 'isko kholo', 'yeh wala', 'is wala', 'ye', 'yeh',
  'इसको', 'यह वाला', 'इस वाला',
  'usko', 'uska', 'uski', 'us wala', 'woh wala',
  'उसको', 'उसका', 'उसकी', 'उस वाला', 'वो वाला',
]);

function levenshtein(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      matrix[i][j] = b.charAt(i - 1) === a.charAt(j - 1)
        ? matrix[i - 1][j - 1]
        : Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
    }
  }
  return matrix[b.length][a.length];
}

function normalizeForMatch(text: string): string {
  try {
    return normalize(text).toLowerCase().trim();
  } catch {
    return text.toLowerCase().trim();
  }
}

function extractOrdinal(text: string): number | null {
  const norm = normalizeForMatch(text);
  for (const [key, val] of Object.entries(ORDINALS)) {
    if (norm.includes(key)) return val;
  }
  return null;
}

function hasPronounRef(text: string): boolean {
  const norm = normalizeForMatch(text);
  for (const ref of PRONOUN_REFS) {
    if (norm.includes(ref)) return true;
  }
  return false;
}

export class ActionRegistryStore {
  private actions = new Map<string, VoiceAction>();

  register(action: VoiceAction): void {
    this.actions.set(action.id, action);
  }

  registerMany(actions: VoiceAction[]): void {
    for (const a of actions) this.actions.set(a.id, a);
  }

  unregister(id: string): void {
    this.actions.delete(id);
  }

  getForScreen(screen: string): VoiceAction[] {
    const result: VoiceAction[] = [];
    for (const a of this.actions.values()) {
      if (!a.screen || a.screen === screen || a.category === 'global') {
        result.push(a);
      }
    }
    return result;
  }

  match(text: string, currentScreen: string, context?: MatchContext): MatchResult {
    const norm = normalizeForMatch(text);
    if (!norm) return { action: null, confidence: 0, parameters: {}, source: 'none' };

    // 1. Check ordinal references
    const ordinal = extractOrdinal(norm);
    if (ordinal !== null) {
      // Find the "open-row" action for current screen
      const openRow = this.findScreenAction(currentScreen, 'open-row');
      if (openRow) {
        return {
          action: openRow,
          confidence: 0.9,
          parameters: { rowIndex: ordinal },
          source: 'ordinal',
        };
      }
    }

    // 2. Check pronoun references
    if (hasPronounRef(norm) && context) {
      const openRow = this.findScreenAction(currentScreen, 'open-row');
      if (openRow && context.selectedRowIndex !== null && context.selectedRowIndex !== undefined) {
        return {
          action: openRow,
          confidence: 0.85,
          parameters: { rowIndex: context.selectedRowIndex },
          source: 'data',
        };
      }
    }

    // 3. Exact alias match — global actions first, then screen-specific
    const screenActions = this.getForScreen(currentScreen);
    
    // Sort: globals first, then screen-specific
    const globals = screenActions.filter(a => a.category === 'global' || !a.screen);
    const screenSpecific = screenActions.filter(a => a.screen === currentScreen);

    // An exact alias wins anywhere; otherwise the longest alias inside the words (so "hide the top bar" is the
    // top bar, not "top" → scroll to top). Ties keep the old order: globals first, then this screen's controls.
    let partial: { action: VoiceAction; conf: number; len: number } | null = null;
    for (const pool of [globals, screenSpecific]) {
      for (const action of pool) {
        for (const alias of action.aliases) {
          const normAlias = alias.toLowerCase().trim();
          if (!normAlias) continue;
          if (norm === normAlias) {
            return { action, confidence: 0.98, parameters: {}, source: action.category === 'global' ? 'global' : 'screen' };
          }
          if (norm.includes(normAlias) || normAlias.includes(norm)) {
            const len = Math.min(norm.length, normAlias.length);
            if (!partial || len > partial.len) partial = { action, conf: normAlias.includes(norm) ? 0.85 : 0.80, len };
          }
        }
      }
    }
    if (partial) {
      return { action: partial.action, confidence: partial.conf, parameters: {}, source: partial.action.category === 'global' ? 'global' : 'screen' };
    }

    // 4. Fuzzy match
    let bestMatch: VoiceAction | null = null;
    let bestScore = Infinity;
    let bestConf = 0;

    for (const action of screenActions) {
      for (const alias of action.aliases) {
        const normAlias = alias.toLowerCase().trim();
        const dist = levenshtein(norm, normAlias);
        const maxLen = Math.max(norm.length, normAlias.length);
        const similarity = 1 - dist / maxLen;
        
        if (similarity > 0.6 && dist < bestScore) {
          bestScore = dist;
          bestMatch = action;
          bestConf = similarity;
        }
      }
    }

    if (bestMatch && bestConf > 0.6) {
      return {
        action: bestMatch,
        confidence: bestConf,
        parameters: {},
        source: 'fuzzy',
      };
    }

    return { action: null, confidence: 0, parameters: {}, source: 'none' };
  }

  getClosest(text: string, currentScreen: string, n = 3): VoiceAction[] {
    const norm = normalizeForMatch(text);
    const screenActions = this.getForScreen(currentScreen);
    
    const scored = screenActions.map(action => {
      let bestSim = 0;
      for (const alias of action.aliases) {
        const normAlias = alias.toLowerCase().trim();
        const dist = levenshtein(norm, normAlias);
        const maxLen = Math.max(norm.length, normAlias.length) || 1;
        const sim = 1 - dist / maxLen;
        if (sim > bestSim) bestSim = sim;
      }
      return { action, similarity: bestSim };
    });

    scored.sort((a, b) => b.similarity - a.similarity);
    return scored.slice(0, n).map(s => s.action);
  }

  getAll(): VoiceAction[] {
    return [...this.actions.values()];
  }

  getById(id: string): VoiceAction | undefined {
    return this.actions.get(id);
  }

  private findScreenAction(screen: string, suffix: string): VoiceAction | null {
    const id = `${screen}.${suffix}`;
    return this.actions.get(id) || null;
  }
}

// Singleton registry instance
export const actionRegistry = new ActionRegistryStore();
