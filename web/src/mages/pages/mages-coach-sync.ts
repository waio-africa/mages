import { LitElement, css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { LocaleController, t } from '../../lib/i18n';
import { forms, magesMinimal, shared } from '../../styles/shared';
import { api, getSession, type SyncSource } from '../session';
import '../../components/waio-badge';

@customElement('mages-coach-sync')
export class MagesCoachSync extends LitElement {
  @state() private sources: SyncSource[] = [];
  @state() private busyId: string | null = null;
  @state() private msg: { ok: boolean; text: string } | null = null;
  private i18n = new LocaleController(this);

  static styles = [
    ...shared,
    forms,
    css`
      .layout { display: grid; gap: var(--sp-5); align-items: start; }
      @media (min-width: 1020px) { .layout { grid-template-columns: minmax(0, 380px) minmax(0, 1fr); } }
      .row { display: flex; flex-wrap: wrap; gap: var(--sp-2) var(--sp-3); align-items: center; padding: var(--sp-3) var(--sp-4); margin-bottom: var(--sp-2); }
      .row .info { flex: 1 1 220px; min-width: 0; }
      .row small { color: var(--c-text-muted); display: block; margin-top: 2px; }
      pre { background: var(--c-surface-2); padding: 12px 14px; border-radius: var(--radius-sm); font: 13px/1.45 var(--font-mono); overflow-x: auto; margin: 10px 0; }
    `,
    magesMinimal,
  ];

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  private async load() {
    this.sources = await api<SyncSource[]>('/coach/sync-sources').catch(() => []);
  }

  private async addSource(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const fd = new FormData(form);
    this.msg = null;
    try {
      await api('/coach/sync-sources', {
        body: {
          name: String(fd.get('name') ?? ''),
          repo: String(fd.get('repo') ?? ''),
          branch: String(fd.get('branch') ?? 'main'),
          scope: String(fd.get('scope') ?? 'country'),
        },
      });
      this.msg = { ok: true, text: `✓ ${String(fd.get('repo') ?? '')}` };
      form.reset();
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  private async runSync(s: SyncSource) {
    this.busyId = s.id;
    this.msg = null;
    try {
      const r = await api<{ summary: { lessons: number; problems: number; resources: number; plans: number } }>(`/coach/sync-sources/${s.id}/run`, { method: 'POST' });
      this.msg = { ok: true, text: `✓ Synced ${s.repo}: ${r.summary.lessons} lessons, ${r.summary.problems} problems, ${r.summary.resources} resources, ${r.summary.plans} plans` };
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    } finally {
      this.busyId = null;
    }
  }

  private async deleteItem(s: SyncSource) {
    if (!confirm(`${t('m.coach.delete')} ${s.repo}?`)) return;
    try {
      await api(`/coach/sync-sources/${s.id}`, { method: 'DELETE' });
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  render() {
    void this.i18n;
    const isAdmin = getSession()?.user.role === 'admin';
    return html`<div class="layout">
      <form class="panel stack-form" @submit=${this.addSource}>
        <h2 style="font-size: var(--fs-lg)">${t('m.studio.connectRepo')}</h2>
        <label><span class="field-label">Name</span><input type="text" name="name" required placeholder="Mali Training Repo" /></label>
        <label><span class="field-label">GitHub Repo (owner/repo)</span><input type="text" name="repo" required placeholder="WAIOl-OGR/ml-content" /></label>
        <label><span class="field-label">Branch</span><input type="text" name="branch" value="main" required /></label>
        ${isAdmin
          ? html`<label><span class="field-label">Scope</span>
              <select name="scope"><option value="country">Country</option><option value="global">Global</option></select></label>`
          : nothing}
        <button class="btn accent block" type="submit">${t('m.coach.save')}</button>
        ${this.msg ? html`<p class="msg ${this.msg.ok ? 'ok' : 'err'}" role="status">${this.msg.text}</p>` : nothing}
      </form>

      <section>
        ${this.sources.map((s) => html`<div class="row">
          <div class="info">
            <strong>${s.name} · <code>${s.repo}@${s.branch}</code></strong>
            <small>
              ${s.last_commit ? `commit ${s.last_commit}` : 'Never synced'}
              ${s.last_summary && !s.last_summary.error
                ? ` · ${s.last_summary.lessons ?? 0} lessons, ${s.last_summary.problems ?? 0} problems, ${s.last_summary.resources ?? 0} resources, ${s.last_summary.plans ?? 0} plans`
                : ''}
            </small>
          </div>
          ${s.last_status ? html`<waio-badge tone=${s.last_status === 'ok' ? 'success' : 'danger'}>${s.last_status}</waio-badge>` : nothing}
          <button class="btn sm accent" type="button" ?disabled=${this.busyId === s.id} @click=${() => this.runSync(s)}>
            ${this.busyId === s.id ? t('m.loading') : t('m.studio.syncNow')}
          </button>
          <button class="btn sm danger" type="button" @click=${() => this.deleteItem(s)}>${t('m.coach.delete')}</button>
        </div>`)}
        <div class="panel" style="margin-top: var(--sp-4)">
          <h3 style="font-size: var(--fs-md); margin-top: 0">Auto-sync Webhook URL</h3>
          <pre>${location.origin}/api/sync/github</pre>
          <p class="hint" style="margin:0">Configure a GitHub push webhook or copy <code>deploy/github/sync-mages.yml</code> into your content repository.</p>
        </div>
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-coach-sync': MagesCoachSync;
  }
}
