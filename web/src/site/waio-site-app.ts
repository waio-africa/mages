import { LitElement, html, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { LocaleController, t, type MessageKey } from '../lib/i18n';
import { Router } from '../lib/router';
import '../components/waio-header';
import '../components/waio-footer';
import '../components/waio-doc';
import './pages/waio-home';
import './pages/waio-edition';
import './pages/waio-members';
import './pages/waio-calls';
import './pages/waio-accreditation';
import './pages/waio-misc-pages';

const doc = (slug: string, eyebrow: MessageKey) => () =>
  html`<waio-doc slug=${slug} eyebrow=${t(eyebrow)}></waio-doc>`;

/** Path → page. Markdown pages render from content/pages/<slug>.<lang>.md. */
const ROUTES: Record<string, () => TemplateResult> = {
  '/': () => html`<waio-home></waio-home>`,
  '/2027': () => html`<waio-edition></waio-edition>`,
  '/organization': doc('about', 'nav.organization'),
  '/organization/assembly': doc('assembly', 'nav.organization'),
  '/organization/committees': doc('committees', 'nav.organization'),
  '/organization/members': () => html`<waio-members></waio-members>`,
  '/accreditation': () => html`<waio-accreditation></waio-accreditation>`,
  '/regulations': doc('regulations', 'nav.organization'),
  '/code-of-conduct': doc('code-of-conduct', 'nav.organization'),
  '/calls': () => html`<waio-calls></waio-calls>`,
  '/contestants': doc('guide', 'nav.contestants'),
  '/contestants/syllabus': doc('syllabus', 'nav.contestants'),
  '/contestants/practice': () => html`<waio-practice></waio-practice>`,
  '/contestants/resources': doc('resources', 'nav.contestants'),
  '/contact': () => html`<waio-contact></waio-contact>`,
  '/thanks': () => html`<waio-thanks></waio-thanks>`,
};

/** Public site shell (wafricanio.org): header, routed page, footer. */
@customElement('waio-site-app')
export class WaioSiteApp extends LitElement {
  // /mages, /legacy, … are separate apps: let the browser load them.
  private router = new Router(this, '/', ['/mages', '/legacy', '/preview', '/styleguide', '/api']);
  private i18n = new LocaleController(this);

  // Light DOM: lets the router find anchors and keeps page DOM shallow.
  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('waio-title', this.onTitle as EventListener);
  }

  private onTitle = (e: CustomEvent<string | null>) => {
    const site = `WAIO ${t('site.name')}`;
    document.title = e.detail ? `${e.detail} · WAIO` : site;
  };

  render() {
    void this.i18n;
    const page = ROUTES[this.router.path] ?? (() => html`<waio-not-found></waio-not-found>`);
    return html`
      <a class="skip-link" href="#main">${t('site.skip')}</a>
      <waio-header .current=${this.router.path}></waio-header>
      <main id="main" tabindex="-1">${page()}</main>
      <waio-footer></waio-footer>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-site-app': WaioSiteApp;
  }
}
