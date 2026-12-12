// client/voice/accessState.ts — which access modes are on (Blindfold, Deaf, Sign Speak, Head Control, No-Text) on this
// device. Kept in localStorage so a mode stays on after a reload; changed by voice (access_mode tool), the Access page
// or each screen's own switch. Pure UI state: nothing is written to the shop's records.
import { useEffect, useState } from 'react';
import { ACCESS_MODES, getUiLang, type AccessMode } from '@zubaan/shared';

const KEY = 'zubaan.access.v1';
export const ACCESS_EVENT = 'zubaan:access';
export type AccessState = Record<AccessMode, boolean>;
const OFF: AccessState = { blindfold: false, deaf: false, signspeak: false, headcontrol: false, notext: false };

function read(): AccessState {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...OFF };
    for (const m of ACCESS_MODES) s[m] = j?.[m] === true;
    return s;
  } catch { return { ...OFF }; }
}
let state: AccessState = typeof window !== 'undefined' ? read() : { ...OFF };

export function getAccess(): AccessState { return state; }
export function setAccess(mode: AccessMode, on: boolean) {
  if (state[mode] === on) { window.dispatchEvent(new CustomEvent(ACCESS_EVENT, { detail: { mode, on, state } })); return; }
  state = { ...state, [mode]: on };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: the mode still works this session */ }
  document.documentElement.dataset.access = ACCESS_MODES.filter((m) => state[m]).join(' ');
  window.dispatchEvent(new CustomEvent(ACCESS_EVENT, { detail: { mode, on, state } }));
}
if (typeof document !== 'undefined') document.documentElement.dataset.access = ACCESS_MODES.filter((m) => state[m]).join(' ');

export function useAccess(): AccessState {
  const [s, setS] = useState<AccessState>(state);
  useEffect(() => {
    const on = () => setS(state);
    window.addEventListener(ACCESS_EVENT, on);
    return () => window.removeEventListener(ACCESS_EVENT, on);
  }, []);
  return s;
}

/** English for every UI language except Hindi (the new screens are written in English and Roman Hindi). */
export const pick = (en: string, hi: string) => (getUiLang() === 'hi' ? hi : en);
export const appLang2 = (): 'en' | 'hi' => (getUiLang() === 'hi' ? 'hi' : 'en');

/** The device voice (speechSynthesis) in a given language: short lines for Blindfold, Sign Speak and the customer. */
export function deviceSay(text: string, bcp47: string, opts: { rate?: number; interrupt?: boolean } = {}): Promise<void> {
  return new Promise((resolve) => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (!synth || !text) { resolve(); return; }
    if (opts.interrupt !== false) synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = bcp47;
    u.rate = opts.rate ?? 1;
    const voices = synth.getVoices();
    const base = bcp47.slice(0, 2).toLowerCase();
    const v = voices.find((x) => x.lang?.toLowerCase() === bcp47.toLowerCase()) || voices.find((x) => x.lang?.toLowerCase().startsWith(base));
    if (v) u.voice = v;
    let done = false;
    const end = () => { if (!done) { done = true; resolve(); } };
    u.onend = end; u.onerror = end;
    // a long line: give up waiting after its expected length (some browsers never fire onend)
    setTimeout(end, Math.min(20000, 1500 + text.length * 90));
    window.dispatchEvent(new CustomEvent('zubaan:caption', { detail: { who: 'device', text } }));
    synth.speak(u);
  });
}
export const BCP: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', mr: 'mr-IN', ta: 'ta-IN', te: 'te-IN', bn: 'bn-IN', gu: 'gu-IN' };
