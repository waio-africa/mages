import { LitElement, css, html } from 'lit';
import { customElement } from 'lit/decorators.js';
import { LOCALES, LOCALE_NAMES, LocaleController, getLocale, setLocale, t, type Locale } from '../lib/i18n';
import { reset } from '../styles/shared';

/** EN / FR / PT segmented switch. */
@customElement('waio-lang-switch')
export class WaioLangSwitch extends LitElement {
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
    :host { display: inline-flex; }
    .group {
      display: inline-flex; padding: 3px; gap: 2px;
      border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface);
    }
    button {
      min-width: 38px; height: 32px; padding: 0 0.5em; border: 0; border-radius: 7px;
      background: transparent; color: var(--c-text-muted); cursor: pointer;
      font: inherit; font-size: var(--fs-xs); font-weight: var(--fw-semibold); letter-spacing: 0.06em;
    }
    button:hover { color: var(--c-text); background: var(--c-surface-2); }
    button[aria-pressed='true'] { background: var(--c-primary); color: var(--c-on-primary); }
    button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; }
  `,
  ];

  render() {
    void this.i18n;
    const cur = getLocale();
    return html`<div class="group" role="group" aria-label=${t('lang.label')}>
      ${LOCALES.map(
        (l: Locale) => html`<button type="button" lang=${l} aria-pressed=${l === cur ? 'true' : 'false'}
          title=${LOCALE_NAMES[l]} @click=${() => setLocale(l)}>${l.toUpperCase()}</button>`,
      )}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-lang-switch': WaioLangSwitch;
  }
}
