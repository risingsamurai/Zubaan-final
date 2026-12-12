// client/ui/HelpCard.tsx — "Yahan kya ho raha hai" card at the top of every screen.
// Open the first time a screen is seen, then a small "?" chip. Toggled by tap or by
// saying "help" / "madad" / "yeh kya hai" (App dispatches HELP_TOGGLE_EVENT and speaks it).
import React, { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { helpContent, helpLabel, type HelpScreen } from '@zubaan/shared';

export const HELP_TOGGLE_EVENT = 'zubaan:help-toggle';
const SEEN_KEY = (screen: string) => `zubaan.help.seen.${screen}`;

export function toggleHelpCard(open?: boolean) {
  window.dispatchEvent(new CustomEvent(HELP_TOGGLE_EVENT, { detail: { open } }));
}

function wasSeen(screen: string): boolean {
  try { return localStorage.getItem(SEEN_KEY(screen)) === '1'; } catch { return false; }
}

export const HelpCard: React.FC<{ screen: HelpScreen; language?: string; className?: string; startClosed?: boolean; popover?: boolean }> = ({ screen, language, className = '', startClosed = false, popover = false }) => {
  // startClosed: the screen has no room for it (Command Center); the "?" chip and "help" still open it
  const [open, setOpen] = useState<boolean>(() => !startClosed && !wasSeen(screen));

  // New screen: open it only if it was never seen before; remember it as seen.
  useEffect(() => {
    setOpen(!startClosed && !wasSeen(screen));
    try { localStorage.setItem(SEEN_KEY(screen), '1'); } catch { /* private mode */ }
  }, [screen]);

  useEffect(() => {
    const onToggle = (e: Event) => {
      const want = (e as CustomEvent).detail?.open;
      setOpen((cur) => (typeof want === 'boolean' ? want : !cur));
    };
    window.addEventListener(HELP_TOGGLE_EVENT, onToggle);
    return () => window.removeEventListener(HELP_TOGGLE_EVENT, onToggle);
  }, []);

  const c = helpContent(language, screen);

  // feature pages: the "?" chip stays in the page's top row; the card floats under it (never pushes the page down)
  if (popover) {
    return (
      <div className={`flex justify-end ${className}`} data-testid="help-card" data-screen={screen} data-open={open ? 'true' : 'false'}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          data-voice="global-help"
          aria-expanded={open}
          aria-label={helpLabel(language, open ? 'close' : 'chip')}
          className={`h-7 min-w-7 px-2.5 rounded-full border text-xs transition ${open ? 'border-teal-400/50 bg-teal-500/10 text-teal-100' : 'border-[#2F2F2F] bg-[#141414] text-zinc-400 hover:text-white hover:border-zinc-500'}`}
        >
          ? {helpLabel(language, 'chip')}
        </button>
        {open && (
          <section className="zb-help-pop rounded-lg border border-[#2F2F2F] bg-[#141414] px-4 py-3 text-xs leading-relaxed text-zinc-300" role="dialog" aria-label={helpLabel(language, 'chip')}>
            <div className="text-xs uppercase tracking-wider text-zinc-400 mb-0.5">{helpLabel(language, 'whatTitle')}</div>
            <ul className="space-y-0.5 mb-2">{c.what.map((w) => <li key={w}>• {w}</li>)}</ul>
            <div className="text-xs uppercase tracking-wider text-zinc-400 mb-1">{helpLabel(language, 'sayTitle')}</div>
            <div className="flex flex-wrap gap-1">
              {c.say.map((s) => <span key={s} className="rounded border border-[#2F2F2F] bg-[#1A1A1A] px-1.5 py-0.5 font-mono text-xs text-zinc-200">“{s}”</span>)}
            </div>
            {c.link && <p className="mt-1.5 flex items-center gap-1 text-xs text-zinc-400"><Icon name="link" size={12} />{c.link}</p>}
          </section>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <div className={`flex justify-end ${className}`} data-testid="help-card" data-screen={screen} data-open="false">
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-voice="global-help"
          aria-label={helpLabel(language, 'chip')}
          className="h-6 min-w-6 px-2 rounded-full border border-[#2F2F2F] bg-[#141414] text-xs text-zinc-400 hover:text-white hover:border-zinc-500 transition"
        >
          ? {helpLabel(language, 'chip')}
        </button>
      </div>
    );
  }

  return (
    <section
      className={`relative rounded-lg border border-[#262626] bg-[#141414] px-4 py-3 text-xs leading-relaxed text-zinc-300 ${className}`}
      data-testid="help-card"
      data-screen={screen}
      data-open="true"
    >
      <button
        type="button"
        onClick={() => setOpen(false)}
        data-voice="global-help"
        aria-label={helpLabel(language, 'close')}
        className="absolute right-2 top-2 h-6 w-6 rounded-full text-zinc-500 hover:text-white"
      >
        ×
      </button>
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 pr-6">
        <div>
          <div className="text-xs uppercase tracking-wider text-zinc-400 mb-0.5">{helpLabel(language, 'whatTitle')}</div>
          <ul className="space-y-0.5">
            {c.what.map((w) => <li key={w}>• {w}</li>)}
          </ul>
        </div>
        <div>
          <div className="text-xs uppercase tracking-wider text-zinc-400 mb-0.5">{helpLabel(language, 'sayTitle')}</div>
          <div className="flex flex-wrap gap-1">
            {c.say.map((s) => (
              <span key={s} className="rounded border border-[#2F2F2F] bg-[#1A1A1A] px-1.5 py-0.5 font-mono text-xs text-zinc-200">“{s}”</span>
            ))}
          </div>
        </div>
      </div>
      {c.link && <p className="mt-1.5 flex items-center gap-1 text-xs text-zinc-400"><Icon name="link" size={12} />{c.link}</p>}
    </section>
  );
};
