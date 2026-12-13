import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { getThemePref, type ThemePref } from '../lib/theme';
import { reset } from '../styles/shared';

/**
 * WAIO logo (assets/logo_main_*): black wordmark for the light theme,
 * white wordmark for the dark theme. Images live in public/brand/.
 * product="mages" adds the portal name beside it.
 */
@customElement('waio-logo')
export class WaioLogo extends LitElement {
  /** "waio" (public site) or "mages" (learning portal). */
  @property({ reflect: true }) product: 'waio' | 'mages' = 'waio';
  @property({ type: Boolean, reflect: true }) compact = false;
  @state() private theme: ThemePref = getThemePref();

  static styles = [
    reset,
    css`
    :host { display: inline-flex; align-items: center; gap: 0.7em; font-size: 1rem; color: var(--c-text); }
    img { height: 3.4em; width: auto; flex: none; }
    :host([compact]) img { height: 2.5em; }
    .mages {
      display: flex; align-items: center; gap: 0.7em;
      font-family: var(--font-display); font-weight: 700; font-size: 1.6em; line-height: 1; letter-spacing: 0.01em;
    }
    .mages::before { content: ''; width: 1px; height: 1.3em; background: var(--c-border); }
  `,
  ];

  private onTheme = (e: Event) => {
    this.theme = (e as CustomEvent<ThemePref>).detail;
  };

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('waio-theme-change', this.onTheme);
  }

  disconnectedCallback() {
    window.removeEventListener('waio-theme-change', this.onTheme);
    super.disconnectedCallback();
  }

  render() {
    const src = this.theme === 'dark' ? '/brand/waio-logo-fo.png' : '/brand/waio-logo-he.png';
    return html`
      <img src=${src} width="421" height="203" alt="WAIO West African Informatics Olympiad" />
      ${this.product === 'mages' ? html`<span class="mages">Mages</span>` : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-logo': WaioLogo;
  }
}
