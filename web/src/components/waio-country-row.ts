import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { LocaleController, pick, t } from '../lib/i18n';
import { COUNTRIES, type Country } from '../lib/site';
import './waio-country-flag';
import './waio-badge';
import { reset } from '../styles/shared';

/** Grid of participating countries (IOI "events" style rows with flags). */
@customElement('waio-country-list')
export class WaioCountryList extends LitElement {
  @property({ attribute: false }) countries: Country[] = COUNTRIES;
  /** Show the "Join WAIO" tile linking to the call for new members. */
  @property({ attribute: 'join-href' }) joinHref?: string;

  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
    :host { display: block; }
    ul {
      list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sp-3);
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
    }
    li, .join {
      display: flex; align-items: center; gap: var(--sp-3);
      padding: var(--sp-3) var(--sp-4); min-height: 56px;
      background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-md);
    }
    waio-country-flag { font-size: 1.15rem; }
    .name { flex: 1; font-weight: var(--fw-medium); }
    .join {
      text-decoration: none; color: var(--c-primary); font-weight: var(--fw-semibold);
      border-style: dashed; justify-content: center;
      transition: background var(--dur) var(--ease);
    }
    .join:hover { background: var(--c-primary-soft); }
  `,
  ];

  render() {
    void this.i18n;
    return html`<ul>
      ${this.countries.map(
        (c) => html`<li>
          <waio-country-flag code=${c.code}></waio-country-flag>
          <span class="name">${pick(c.name)}</span>
          ${c.status === 'onboarding'
            ? html`<waio-badge tone="accent">${t('countries.onboarding')}</waio-badge>`
            : c.status === 'guest'
              ? html`<waio-badge tone="primary">${t('countries.guest')}</waio-badge>`
              : null}
        </li>`,
      )}
      ${this.joinHref ? html`<li style="padding:0;border:0;background:none">
        <a class="join" style="flex:1" href=${this.joinHref}>+ ${t('countries.join')}</a></li>` : null}
    </ul>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-country-list': WaioCountryList;
  }
}
