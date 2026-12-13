import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { LOCALES, LOCALE_NAMES, LocaleController, getLocale, setLocale, t } from '../lib/i18n';
import { NAV, type NavItem } from '../lib/site';
import './waio-theme-toggle';

const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/**
 * WAIO header (template design): logo, menu with dropdowns, EN/FR/PT menu, "Get involved" button.
 * Rendered in the light DOM so the global template CSS applies; below 992px a menu button opens a panel.
 * Also used by Mages (product="mages") with its own nav and a signed-in `account` block.
 */
@customElement('waio-header')
export class WaioHeader extends LitElement {
  @property({ attribute: false }) nav: NavItem[] = NAV;
  @property({ reflect: true }) product: 'waio' | 'mages' = 'waio';
  /** Current path, used to mark the active item. */
  @property() current = typeof location === 'undefined' ? '/' : location.pathname;
  /** Hide the call-to-action button (inside the portal). */
  @property({ type: Boolean, attribute: 'no-cta' }) noCta = false;
  /** Mages: signed-in user + sign-out button. */
  @property({ attribute: false }) account?: TemplateResult;

  @state() private open = false;

  private i18n = new LocaleController(this);

  createRenderRoot() {
    return this;
  }

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has('current')) this.open = false;
  }

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('keydown', this.onKey);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('keydown', this.onKey);
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.open = false;
  };

  private items(): NavItem[] {
    return this.nav.filter((n) => trim(n.href) !== '/');
  }

  private pick(l: (typeof LOCALES)[number], e: Event) {
    e.preventDefault();
    setLocale(l);
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private link(href: string, label: string) {
    return html`<a href=${href} aria-current=${this.current === trim(href) ? 'page' : nothing}>${label}</a>`;
  }

  private desktopItem(item: NavItem) {
    return html`<li>${this.link(item.href, t(item.label))}
      ${item.children
        ? html`<ul class="submenu">${item.children.map((c) => html`<li>${this.link(c.href, t(c.label))}</li>`)}</ul>`
        : nothing}</li>`;
  }

  private mobileItem(item: NavItem) {
    if (!item.children) return html`<li>${this.link(item.href, t(item.label))}</li>`;
    const active = item.children.some((c) => this.current === trim(c.href));
    return html`<li><details class="waio-m-group" ?open=${active}>
      <summary>${t(item.label)}</summary>
      <ul class="sub">${item.children.map((c) => html`<li>${this.link(c.href, t(c.label))}</li>`)}</ul>
    </details></li>`;
  }

  render() {
    void this.i18n;
    const cur = getLocale();
    const items = this.items();
    const cta = !this.noCta && this.product === 'waio';
    return html`<header class="waio-header"><div class="header-area"><div class="main-header"><div class="header-bottom header-sticky"><div class="container-fluid">
      <div class="row align-items-center">
        <div class="col-xl-3 col-lg-3 col-7"><div class="logo">
          <a class="waio-logo" href="/" aria-label="WAIO ${t('site.name')}">
            <img class="logo-light" src="/brand/waio-logo-he.png?v=2" width="499" height="154" alt="" />
            <img class="logo-dark" src="/brand/waio-logo-fo.png?v=2" width="499" height="154" alt="" />
            ${this.product === 'mages' ? html`<span class="waio-product">Mages</span>` : nothing}
          </a>
        </div></div>
        <div class="col-xl-9 col-lg-9 col-5"><div class="menu-wrapper d-flex align-items-center justify-content-end">
          <div class="main-menu d-none d-lg-block"><nav aria-label="Main"><ul id="navigation">
            ${items.map((i) => this.desktopItem(i))}
            <li class="waio-lang">
              <a href="#" aria-haspopup="true" aria-label=${t('lang.label')} @click=${(e: Event) => e.preventDefault()}>${cur.toUpperCase()}</a>
              <ul class="submenu">${LOCALES.map((l) => html`<li><a href="#" lang=${l} hreflang=${l}
                aria-current=${l === cur ? 'true' : nothing} @click=${(e: Event) => this.pick(l, e)}>${LOCALE_NAMES[l]}</a></li>`)}</ul>
            </li>
          </ul></nav></div>
          ${cta ? html`<div class="header-right-btn d-none d-lg-block ml-20"><a href="/contact" class="btn header-btn">${t('nav.getInvolved')}</a></div>` : nothing}
          <span class="waio-theme"><waio-theme-toggle></waio-theme-toggle></span>
          ${this.account ? html`<span class="waio-account">${this.account}</span>` : nothing}
          <button class="waio-burger d-lg-none" type="button" aria-expanded=${this.open} aria-controls="waio-mobile-nav"
            aria-label=${this.open ? t('nav.close') : t('nav.menu')} @click=${() => (this.open = !this.open)}>
            <span></span><span></span><span></span>
          </button>
        </div></div>
      </div>
      <div id="waio-mobile-nav" class="waio-mobile-nav d-lg-none ${this.open ? 'open' : ''}"><nav aria-label="Mobile"><ul>
        ${items.map((i) => this.mobileItem(i))}
      </ul>
      <div class="waio-m-foot">
        ${cta ? html`<a class="btn header-btn" href="/contact">${t('nav.getInvolved')}</a>` : nothing}
        <div class="langs">${LOCALES.map((l) => html`<a href="#" lang=${l} aria-current=${l === cur ? 'true' : 'false'} @click=${(e: Event) => this.pick(l, e)}>${l.toUpperCase()}</a>`)}</div>
      </div>
      </nav></div>
    </div></div></div></div></header>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-header': WaioHeader;
  }
}
