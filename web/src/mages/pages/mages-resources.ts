import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { apiDownload, listResources, type ResourceItem } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';

@customElement('mages-resources')
export class MagesResources extends MagesPage {
  @state() private resources: ResourceItem[] | null = null;
  @state() private query = '';

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      h1 { font-size: var(--fs-2xl); }
      .toolbar { margin-bottom: var(--sp-4); }
      .toolbar input { max-width: 320px; }
      .row { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; padding: var(--sp-4); border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); margin-bottom: var(--sp-3); }
      .row .info { flex: 1 1 260px; }
      .row p { margin: 4px 0 0; font-size: var(--fs-sm); color: var(--c-text-muted); }
    `,
  ];

  protected pageTitle() {
    return t('m.res.title');
  }

  connectedCallback() {
    super.connectedCallback();
    listResources().then((r) => (this.resources = r)).catch(() => (this.resources = []));
  }

  render() {
    const q = this.query.toLowerCase();
    const list = (this.resources ?? []).filter((r) => !q || r.title.toLowerCase().includes(q) || r.description.toLowerCase().includes(q));
    return html`<div class="wrap">
      <h1>${t('m.res.title')}</h1>
      <div class="toolbar">
        <input type="search" placeholder=${t('m.coach.search')} .value=${this.query} @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)} />
      </div>
      ${!this.resources
        ? html`<p class="muted">${t('m.loading')}</p>`
        : list.length === 0
          ? html`<p class="msg info">${t('m.res.empty')}</p>`
          : list.map((r) => html`<div class="row">
              <div class="info">
                <strong>${r.title}</strong>
                ${r.description ? html`<p>${r.description}</p>` : nothing}
              </div>
              ${r.track ? html`<waio-badge>${r.track}</waio-badge>` : nothing}
              ${r.unit ? html`<waio-badge tone="accent">${r.unit}</waio-badge>` : nothing}
              ${r.kind === 'link' && r.url
                ? html`<a class="btn sm accent" href=${r.url} target="_blank" rel="noopener">${t('m.studio.openLink')} ↗</a>`
                : html`<button class="btn sm accent" type="button" @click=${() => apiDownload(`/resources/${r.id}/download`, r.filename || 'resource')}>${t('m.studio.download')}</button>`}
            </div>`)}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-resources': MagesResources;
  }
}
