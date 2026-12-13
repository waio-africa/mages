import { LitElement, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { LocaleController, t } from '../lib/i18n';
import { CONTACT_EMAIL, NAV, SOCIALS, type NavItem } from '../lib/site';

/**
 * WAIO footer: brand + blurb, link columns from the nav, contact, then a bottom bar with
 * the copyright and the community links. Monospace throughout (terminal look).
 * Styles: src/theme/css/footer.css.
 */
@customElement('waio-footer')
export class WaioFooter extends LitElement {
  @property({ attribute: false }) nav: NavItem[] = NAV;
  private i18n = new LocaleController(this);

  createRenderRoot() {
    return this;
  }

  render() {
    void this.i18n;
    const groups = this.nav.filter((n) => n.children);
    return html`<footer class="waio-ft">
      <div class="container">
        <div class="waio-ft-grid">
          <div class="waio-ft-brand">
            <a href="/" aria-label="WAIO">
              <img class="ft-logo-light" src="/brand/waio-logo-he.png?v=2" width="499" height="154" alt="" />
              <img class="ft-logo-dark" src="/brand/waio-logo-fo.png?v=2" width="499" height="154" alt="" />
            </a>
            <p>${t('footer.blurb')}</p>
          </div>
          ${groups.map((g) => html`<nav class="waio-ft-col" aria-label=${t(g.label)}>
            <h4>${t(g.label)}</h4>
            <ul>${g.children!.map((c) => html`<li><a href=${c.href}>${t(c.label)}</a></li>`)}</ul>
          </nav>`)}
          <div class="waio-ft-col">
            <h4>${t('footer.contact')}</h4>
            <ul>
              <li><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></li>
            </ul>
          </div>
        </div>
        <div class="waio-ft-bar">
          <p>© ${new Date().getFullYear()} ${t('footer.rights')}</p>
          <ul class="waio-ft-social" aria-label=${t('footer.community')}>
            ${SOCIALS.map((x) => html`<li><a href=${x.href} target="_blank" rel="noopener noreferrer" title="${t(x.cta)} · ${x.label}">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d=${x.icon}></path></svg>
              <span>${x.label}</span></a></li>`)}
          </ul>
        </div>
      </div>
    </footer>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-footer': WaioFooter;
  }
}
