import { LitElement, css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { LocaleController, t } from '../lib/i18n';
import { getThemePref, resolvedTheme, setThemePref, type ThemePref } from '../lib/theme';
import { reset } from '../styles/shared';

/** Switches between light (default) and dark. Icon shows the current theme. */
@customElement('waio-theme-toggle')
export class WaioThemeToggle extends LitElement {
  @state() private pref: ThemePref = getThemePref();
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
    button {
      display: inline-grid; place-items: center; width: 40px; height: 40px;
      border: 1px solid var(--c-border); border-radius: var(--radius-md);
      background: var(--c-surface); color: var(--c-text); cursor: pointer;
    }
    button:hover { background: var(--c-surface-2); }
    button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
    svg { width: 20px; height: 20px; }
    .sys { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `,
  ];

  private next() {
    this.pref = this.pref === 'dark' ? 'light' : 'dark';
    setThemePref(this.pref);
  }

  render() {
    void this.i18n;
    const dark = resolvedTheme(this.pref) === 'dark';
    const label = `${t('theme.label')}: ${t(`theme.${this.pref}`)}`;
    return html`<button type="button" @click=${this.next} aria-label=${label} title=${label}>
      ${dark
        ? html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`
        : html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`}
    </button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-theme-toggle': WaioThemeToggle;
  }
}
