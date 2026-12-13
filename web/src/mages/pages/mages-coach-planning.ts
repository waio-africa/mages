import { LitElement, css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { LocaleController, pick, t } from '../../lib/i18n';
import { forms, shared } from '../../styles/shared';
import { api, apiDownload, apiUpload, listPlans, type TrainingPlan } from '../session';
import '../../components/waio-badge';

@customElement('mages-coach-planning')
export class MagesCoachPlanning extends LitElement {
  @state() private plans: TrainingPlan[] = [];
  @state() private expanded: string | null = null;
  @state() private busy = false;
  @state() private msg: { ok: boolean; text: string } | null = null;
  private i18n = new LocaleController(this);

  static styles = [
    ...shared,
    forms,
    css`
      .layout { display: grid; gap: var(--sp-6); align-items: start; }
      @media (min-width: 1000px) { .layout { grid-template-columns: 360px minmax(0, 1fr); } }
      .card { border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); padding: var(--sp-4); margin-bottom: var(--sp-3); }
      .head { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; }
      .head strong { flex: 1 1 180px; }
      table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); margin-top: var(--sp-3); }
      th, td { text-align: left; padding: var(--sp-2); border-bottom: 1px solid var(--c-border); vertical-align: top; }
      th { background: var(--c-surface-2); }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  private async load() {
    this.plans = await listPlans().catch(() => []);
  }

  private async importCsv(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    this.busy = true;
    this.msg = null;
    try {
      const p = await apiUpload<TrainingPlan>('/coach/plans/import-csv', new FormData(form));
      this.msg = { ok: true, text: `✓ ${pick(p.title as never)} (${p.items.length} days)` };
      form.reset();
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    } finally {
      this.busy = false;
    }
  }

  private async deleteItem(p: TrainingPlan) {
    if (!confirm(`${t('m.coach.delete')} ${pick(p.title as never)}?`)) return;
    try {
      await api(`/coach/plans/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  render() {
    void this.i18n;
    return html`<div class="layout">
      <form class="panel stack-form" @submit=${this.importCsv}>
        <h2 style="font-size: var(--fs-lg)">${t('m.studio.importPlanCsv')}</h2>
        <p class="hint" style="margin:0">CSV columns: Phase, Week, Day, Practical & Engineering, Theory & Mathematics, Key Focus Area</p>
        <label><span class="field-label">${t('a.titleEn')}</span><input type="text" name="title_en" required placeholder="IOAI 5-Week Intensive" /></label>
        <label><span class="field-label">${t('a.titleFr')}</span><input type="text" name="title_fr" /></label>
        <label><span class="field-label">${t('m.coach.track')}</span>
          <select name="track">
            <option value="ai">${t('m.dash.track.ai')}</option>
            <option value="informatics">${t('m.dash.track.informatics')}</option>
          </select></label>
        <label><span class="field-label">${t('m.coach.cohort')}</span><input type="text" name="cohort" placeholder="2027-team (optional)" /></label>
        <label><span class="field-label">CSV File</span><input type="file" name="file" accept=".csv,text/csv" required /></label>
        <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : t('m.coach.importCsv')}</button>
        ${this.msg ? html`<p class="msg ${this.msg.ok ? 'ok' : 'err'}" role="status">${this.msg.text}</p>` : nothing}
      </form>

      <section>
        ${this.plans.length === 0
          ? html`<p class="msg info">${t('m.plan.empty')}</p>`
          : this.plans.map((p) => html`<div class="card">
              <div class="head">
                <strong>${pick(p.title as never)}</strong>
                <waio-badge>${p.track}</waio-badge>
                ${p.cohort ? html`<waio-badge tone="accent">${p.cohort}</waio-badge>` : nothing}
                <span class="hint" style="margin:0">${p.items.length} days</span>
                <button class="btn sm ghost" type="button" @click=${() => (this.expanded = this.expanded === p.id ? null : p.id)}>${t('m.coach.details')}</button>
                <button class="btn sm secondary" type="button" @click=${() => apiDownload(`/coach/plans/${p.id}/export-csv`, `plan-${p.id.slice(0, 8)}.csv`)}>${t('m.coach.exportCsv')}</button>
                <button class="btn sm danger" type="button" @click=${() => this.deleteItem(p)}>${t('m.coach.delete')}</button>
              </div>
              ${this.expanded === p.id
                ? html`<table>
                    <thead><tr><th>Phase / Week / Day</th><th>Focus</th><th>${t('m.plan.practical')}</th><th>${t('m.plan.theory')}</th></tr></thead>
                    <tbody>${p.items.map((it) => html`<tr>
                      <td><strong>${it.phase}</strong><br><small>${it.week} · ${it.day}</small></td>
                      <td>${it.focus_area}</td>
                      <td>${it.practical}</td>
                      <td>${it.theory}</td>
                    </tr>`)}</tbody>
                  </table>`
                : nothing}
            </div>`)}
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-coach-planning': MagesCoachPlanning;
  }
}
