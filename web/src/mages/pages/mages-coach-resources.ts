import { LitElement, css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { LocaleController, t, type MessageKey } from '../../lib/i18n';
import { forms, shared } from '../../styles/shared';
import { api, apiDownload, apiUpload, listResources, type ResourceItem } from '../session';
import '../../components/waio-badge';

@customElement('mages-coach-resources')
export class MagesCoachResources extends LitElement {
  @state() private resources: ResourceItem[] = [];
  @state() private mode: 'file' | 'link' = 'file';
  @state() private busy = false;
  @state() private msg: { ok: boolean; text: string } | null = null;
  private i18n = new LocaleController(this);

  static styles = [
    ...shared,
    forms,
    css`
      .layout { display: grid; gap: var(--sp-6); align-items: start; }
      @media (min-width: 1000px) { .layout { grid-template-columns: 360px minmax(0, 1fr); } }
      .mode { display: flex; gap: var(--sp-2); margin-bottom: var(--sp-3); }
      .row { display: flex; flex-wrap: wrap; gap: var(--sp-2) var(--sp-3); align-items: center; padding: var(--sp-3); border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); margin-bottom: var(--sp-2); }
      .row .info { flex: 1 1 220px; }
      .row small { color: var(--c-text-muted); display: block; }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  private async load() {
    this.resources = await listResources().catch(() => []);
  }

  private async onSubmit(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const fd = new FormData(form);
    this.busy = true;
    this.msg = null;
    try {
      if (this.mode === 'link') {
        await api('/coach/resources/link', {
          body: {
            title: String(fd.get('title') ?? ''),
            description: String(fd.get('description') ?? ''),
            url: String(fd.get('url') ?? ''),
            track: String(fd.get('track') ?? '') || null,
            unit: String(fd.get('unit') ?? '') || null,
            visibility: String(fd.get('visibility') ?? 'country'),
          },
        });
      } else {
        await apiUpload('/coach/resources/file', fd);
      }
      this.msg = { ok: true, text: `✓ ${String(fd.get('title') ?? '')}` };
      form.reset();
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    } finally {
      this.busy = false;
    }
  }

  private async deleteItem(r: ResourceItem) {
    if (!confirm(`${t('m.coach.delete')} ${r.title}?`)) return;
    try {
      await api(`/coach/resources/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  render() {
    void this.i18n;
    return html`<div class="layout">
      <form class="panel stack-form" @submit=${this.onSubmit}>
        <div class="mode">
          <button class="btn sm ${this.mode === 'file' ? '' : 'ghost'}" type="button" @click=${() => (this.mode = 'file')}>${t('m.studio.uploadFile')}</button>
          <button class="btn sm ${this.mode === 'link' ? '' : 'ghost'}" type="button" @click=${() => (this.mode = 'link')}>${t('m.studio.addLink')}</button>
        </div>
        <label><span class="field-label">Title</span><input type="text" name="title" required maxlength="200" /></label>
        <label><span class="field-label">Description</span><input type="text" name="description" maxlength="500" /></label>
        ${this.mode === 'file'
          ? html`<label><span class="field-label">File (PDF, PPTX, IPYNB, MD, CSV, ZIP — max 4 MB)</span>
              <input type="file" name="file" required /></label>`
          : html`<label><span class="field-label">URL</span><input type="url" name="url" required placeholder="https://huggingface.co/..." /></label>`}
        <label><span class="field-label">${t('m.coach.track')}</span>
          <select name="track">
            <option value="">${t('m.coach.allTracks')}</option>
            <option value="informatics">${t('m.dash.track.informatics')}</option>
            <option value="ai">${t('m.dash.track.ai')}</option>
          </select></label>
        <label><span class="field-label">Unit (optional)</span><input type="text" name="unit" placeholder="p1-w1" /></label>
        <label><span class="field-label">${t('m.studio.shareGlobal')}</span>
          <select name="visibility">
            <option value="country">${t('m.studio.vis.country')}</option>
            <option value="pending_global">${t('m.studio.shareGlobal')}</option>
          </select></label>
        <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : t('m.coach.save')}</button>
        ${this.msg ? html`<p class="msg ${this.msg.ok ? 'ok' : 'err'}" role="status">${this.msg.text}</p>` : nothing}
      </form>

      <section>
        ${this.resources.length === 0
          ? html`<p class="msg info">${t('m.res.empty')}</p>`
          : this.resources.map((r) => html`<div class="row">
              <div class="info">
                <strong>${r.title}</strong>
                <small>${r.description} ${r.filename ? `· ${r.filename}` : ''}</small>
              </div>
              ${r.track ? html`<waio-badge>${r.track}</waio-badge>` : nothing}
              <waio-badge tone=${r.visibility === 'global' ? 'primary' : 'accent'}>${t(`m.studio.vis.${r.visibility}` as MessageKey)}</waio-badge>
              ${r.kind === 'link' && r.url
                ? html`<a class="btn sm secondary" href=${r.url} target="_blank" rel="noopener">${t('m.studio.openLink')} ↗</a>`
                : html`<button class="btn sm secondary" type="button" @click=${() => apiDownload(`/resources/${r.id}/download`, r.filename || 'resource')}>${t('m.studio.download')}</button>`}
              <button class="btn sm danger" type="button" @click=${() => this.deleteItem(r)}>${t('m.coach.delete')}</button>
            </div>`)}
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-coach-resources': MagesCoachResources;
  }
}
