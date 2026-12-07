// Dec 2 (Espresso Glass dark mode; Tommy: "I still like there to be a dark mode / light mode option, maybe a button").
// A capsule with a sun or a moon in the book's sidebar foot (which is the phone menu too), the admin sidebar and the phone's
// top bar. Light by default; the choice stays on this device, per look (lib/theme.ts lookMode / setLookMode: Mise's
// `mise-theme`, the others' `look-theme:<look>`), applied before the first paint by public/theme-init.js.
// Dec 4 (Tommy: "a light and dark mode button would be good too"): every look has it, not just Mise.
import { useEffect, useState } from 'react';
import { currentBrand, lookMode, onLookChange, setLookMode } from '../lib/theme';

/** The look's mode on this device, re-rendering when it (or the look) changes. */
export function useLookMode() {
  const [mode, setMode] = useState(lookMode());
  useEffect(() => onLookChange(() => setMode(lookMode())), []);
  return mode;
}
/** Back-compat (Dec 2): the Mise name for it. */
export const useMiseMode = useLookMode;

export function ThemeToggle({ className = '', words }: { className?: string; words?: boolean }) { // words: Dec 6, the phone menu's button says what it does
  const mode = useLookMode();
  const dark = mode === 'dark';
  return (
    <button type="button" className={'theme-toggle ' + className} aria-pressed={dark}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setLookMode(dark ? 'light' : 'dark', currentBrand())}>
      {dark
        ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg>
        : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6Z" /></svg>}
      {words && <span>{dark ? 'Light Mode' : 'Dark Mode'}</span>}
    </button>
  );
}
