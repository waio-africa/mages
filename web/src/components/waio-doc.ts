import { LitElement, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { loadPage, type RenderedPage } from '../lib/content';
import { LocaleController, getLocale, t } from '../lib/i18n';
import { scrollToHash } from '../lib/router';
import { banner } from '../site/ui';

/**
 * Renders content/pages/<slug>.<locale>.md in the template design: banner (title from "# title"),
 * lead paragraph, optional table of contents and the document body.
 * Content is first-party markdown from the repo, so unsafeHTML is acceptable.
 */
@customElement('waio-doc')
export class WaioDoc extends LitElement {
  @property() slug = '';
  @property() eyebrow = '';
  /** Show the table of contents (default on). */
  @property({ type: Boolean, attribute: 'no-toc' }) noToc = false;

  @state() private page: RenderedPage | null = null;
  @state() private missing = false;
  private loadedKey = '';
  private i18n = new LocaleController(this);

  createRenderRoot() {
    return this;
  }

  protected willUpdate() {
    const key = `${this.slug}:${getLocale()}`;
    if (key !== this.loadedKey) {
      this.loadedKey = key;
      this.missing = false;
      loadPage(this.slug).then((p) => {
        if (`${this.slug}:${getLocale()}` !== key) return;
        this.page = p;
        this.missing = !p;
        if (p?.title) this.dispatchEvent(new CustomEvent('waio-title', { detail: p.title, bubbles: true, composed: true }));
        if (location.hash) this.updateComplete.then(() => scrollToHash(location.hash));
      });
    }
  }

  render() {
    void this.i18n;
    if (this.missing) return html`${banner(t('page.404title'))}<div class="waio-doc-loading">${t('page.notFound')}</div>`;
    if (!this.page) return html`<div class="waio-doc-loading" aria-busy="true">…</div>`;
    const p = this.page;
    const showToc = !this.noToc && p.toc.length > 2;
    return html`
      ${banner(p.title)}
      <section class="section-padding30"><div class="container">
        <div class="waio-doc-wrap ${showToc ? 'with-toc' : ''}">
          ${showToc
            ? html`<nav class="waio-toc" aria-label=${t('page.toc')}>
                <div class="toc-title">${t('page.toc')}</div>
                <ol>${p.toc.map((e) => html`<li class="l${e.level}"><a href="#${e.id}">${e.text}</a></li>`)}</ol>
              </nav>`
            : null}
          <article class="waio-doc">
            ${p.lead ? html`<p class="waio-lead">${p.lead}</p>` : null}
            ${p.fallback ? html`<blockquote><p>${t('page.fallback')}</p></blockquote>` : null}
            ${unsafeHTML(p.html)}
          </article>
        </div>
      </div></section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-doc': WaioDoc;
  }
}
