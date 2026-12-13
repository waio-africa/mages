import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { readPref, writePref } from './storage';
import en from '../locales/en';
import fr from '../locales/fr';
import pt from '../locales/pt';

export const LOCALES = ['en', 'fr', 'pt'] as const;
export type Locale = (typeof LOCALES)[number];
export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;

export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', fr: 'Français', pt: 'Português' };

const DICTS: Record<Locale, Partial<Messages>> = { en, fr, pt };
const KEY = 'waio-lang';
const EVENT = 'waio-lang-change';

function detect(): Locale {
  const saved = readPref(KEY);
  if (saved && (LOCALES as readonly string[]).includes(saved)) return saved as Locale;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = tag.slice(0, 2).toLowerCase();
    if ((LOCALES as readonly string[]).includes(base)) return base as Locale;
  }
  return 'en';
}

let current: Locale = typeof navigator === 'undefined' ? 'en' : detect();

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  if (locale === current) return;
  current = locale;
  writePref(KEY, locale);
  document.documentElement.lang = locale;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: locale }));
}

/** Look up a UI string; falls back to English, then the key itself. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Pick a field from content shaped like { en: '...', fr: '...', pt?: '...' }. */
export type Localized = Partial<Record<Locale, string>> & { en: string };
export function pick(value: Localized): string {
  return value[current] ?? value.en ?? value.fr ?? '';
}

/** Re-renders the host whenever the language changes. */
export class LocaleController implements ReactiveController {
  private host: ReactiveControllerHost;
  private onChange = () => this.host.requestUpdate();
  constructor(host: ReactiveControllerHost) {
    this.host = host;
    host.addController(this);
  }
  hostConnected() {
    window.addEventListener(EVENT, this.onChange);
  }
  hostDisconnected() {
    window.removeEventListener(EVENT, this.onChange);
  }
}

if (typeof document !== 'undefined') document.documentElement.lang = current;
