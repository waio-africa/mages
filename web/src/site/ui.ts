import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { LocaleController, pick, t } from '../lib/i18n';
import { normalize } from '../lib/router';
import { NAV, type Country } from '../lib/site';
import { countryName } from '../lib/format';

/** Base for pages and shell parts: rendered in the light DOM so the template CSS applies. */
export abstract class LightElement extends LitElement {
  protected i18n = new LocaleController(this);
  createRenderRoot() {
    return this;
  }
}

export interface Crumb {
  label: string;
  href?: string;
}

/** Home › Section › Page, the section being the nav group that contains the current path. */
export function crumbsFor(title: string): Crumb[] {
  const path = normalize(location.pathname);
  const group = NAV.find((g) => g.children?.some((c) => normalize(c.href) === path));
  return [{ label: t('nav.home'), href: '/' }, ...(group ? [{ label: t(group.label) }] : []), { label: title }];
}

/**
 * Inner-page header, Material Design 3 style: a compact tonal surface card (no photo, no
 * animation) with the breadcrumb above a headline. Quiet on purpose: the page content leads.
 */
export function banner(title: string, crumbs: Crumb[] = crumbsFor(title)): TemplateResult {
  return html`<header class="md-page-header"><div class="container"><div class="md-ph-card">
    <nav aria-label="breadcrumb"><ol class="md-ph-crumbs">
      ${crumbs.map((c, i) =>
        i === crumbs.length - 1
          ? html`<li aria-current="page">${c.label}</li>`
          : html`<li>${c.href ? html`<a href=${c.href}>${c.label}</a>` : c.label}</li>`,
      )}
    </ol></nav>
    <h1>${title}</h1>
  </div></div></header>`;
}

/** Centred section heading used across the template. */
export function sectionTitle(eyebrow: string | null, heading: string, lead?: string, extra?: TemplateResult): TemplateResult {
  return html`<div class="row justify-content-center"><div class="col-lg-8"><div class="section-tittle text-center mb-80">
    ${eyebrow ? html`<span>${eyebrow}</span>` : nothing}
    <h2>${heading}</h2>
    ${lead ? html`<p>${lead}</p>` : nothing}
    ${extra ?? nothing}
  </div></div></div>`;
}

export const arrow = html`<span aria-hidden="true">→</span>`;

/** Card with icon, title, text and link (pathway / “need more info” blocks). */
export function pathCard(icon: string, title: string, text: string, href: string, link: string, cols = 'col-lg-6 col-md-6'): TemplateResult {
  return html`<div class="${cols} mb-4"><article class="card waio-path-card h-100"><div class="card-body">
    <span class="waio-path-icon"><i class="fas ${icon}" aria-hidden="true"></i></span>
    <h3 class="card-title">${title}</h3>
    <p class="card-text">${text}</p>
    <a class="waio-path-link" href=${href}>${link} ${arrow}</a>
  </div></article></div>`;
}

export function factCard(icon: string, title: string, text: string, cols = 'col-lg-4 col-md-6'): TemplateResult {
  return html`<div class="${cols} mb-4"><article class="waio-fact"><span class="waio-fact-icon"><i class="fas ${icon}" aria-hidden="true"></i></span>
    <div class="waio-fact-text"><h3>${title}</h3><p>${text}</p></div></article></div>`;
}

const FLAG_FILES: Record<string, string> = {
  BJ: 'Benin-flag.webp', BF: 'Burkina-Faso-flag.webp', CV: 'Capo-verdo-flag.webp', CI: 'Ivory-coast-flag.png',
  GM: 'Gambia-flag.webp', GH: 'Ghana-flag.webp', GN: 'Guinea-conakry-flag.webp', GW: 'Guinea-Bissau-flag.svg.webp',
  LR: 'Liberia-flag.png', ML: 'Mali-flag.webp', MR: 'Mauritania-flag.svg.webp', NE: 'Niger-flag.webp',
  NG: 'Nigeria-flag.webp', SN: 'Senegal-flag.png', SL: 'Sierra-Leone-flag.svg.webp', TG: 'Togo-flag.webp',
};

/** Grid of flag cards. `status` shows the Joining / Guest label under the name. */
export function countryGrid(countries: Country[]): TemplateResult {
  return html`<div class="row flag-grid">
    ${countries.map((c) => {
      const name = pick(c.name);
      const file = FLAG_FILES[c.code];
      const label = c.status === 'onboarding' ? t('countries.onboarding') : c.status === 'guest' ? t('countries.guest') : '';
      return html`<div class="col-lg-3 col-md-4 col-sm-6"><article class="single-cases mb-40">
        <div class="cases-img">${file
          ? html`<img src="/images/${file}" alt="" loading="lazy" />`
          : html`<div class="waio-flag-fallback" aria-hidden="true">${c.code}</div>`}</div>
        <div class="cases-caption"><h3>${name}</h3>${label ? html`<span class="waio-status">${label}</span>` : nothing}</div>
      </article></div>`;
    })}
  </div>`;
}

/** Compact row of flag pills (home, edition): quick proof of who is in, without a card per country. */
export function countryStrip(countries: Country[]): TemplateResult {
  return html`<ul class="waio-flags">${countries.map((c) => {
    const file = FLAG_FILES[c.code];
    return html`<li>${file
      ? html`<img src="/images/${file}" alt="" width="30" height="20" loading="lazy" />`
      : html`<span class="waio-flag-fallback" aria-hidden="true">${c.code}</span>`}<span>${pick(c.name)}</span></li>`;
  })}</ul>`;
}

/** Cards for bare ISO codes (countries we hope to welcome); names follow the current language. */
export function codeGrid(codes: string[]): TemplateResult {
  return countryGrid(codes.map((code): Country => ({ code, status: 'member', name: { en: countryName(code) } })));
}
