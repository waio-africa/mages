import { LitElement, css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { countryName } from '../../lib/format';
import { LocaleController, pick, t } from '../../lib/i18n';
import { COUNTRIES } from '../../lib/site';
import { forms, shared } from '../../styles/shared';
import { api, href, listContests, listProblems, type Contest, type ProblemSummary } from '../session';
import { fmtDateTime } from './mages-contests';
import '../../components/waio-badge';

/** <input type="datetime-local"> value for a Date, in local time. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** Admin: create and delete mock contests. */
@customElement('mages-admin-contests')
export class MagesAdminContests extends LitElement {
  @state() private contests: Contest[] | null = null;
  @state() private problems: ProblemSummary[] = [];
  @state() private picked: string[] = [];
  @state() private msg: { ok: boolean; text: string } | null = null;
  @query('form') private form!: HTMLFormElement;
  private i18n = new LocaleController(this);

  static styles = [
    ...shared,
    forms,
    css`
      .layout { display: grid; gap: var(--sp-6); align-items: start; }
      @media (min-width: 1000px) { .layout { grid-template-columns: 380px minmax(0, 1fr); } }
      h2 { font-size: var(--fs-lg); }
      .two { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sp-3); }
      .checks { display: grid; gap: 4px; font-size: var(--fs-sm); max-height: 220px; overflow: auto; border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: var(--sp-2) var(--sp-3); }
      .checks label { display: flex; gap: var(--sp-2); align-items: center; }
      .order { font-size: var(--fs-xs); color: var(--c-accent-text); font-weight: 700; min-width: 1.5em; }
      .row { display: flex; flex-wrap: wrap; gap: var(--sp-2) var(--sp-3); align-items: center; padding: var(--sp-3); border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); margin-bottom: var(--sp-2); }
      .row strong { flex: 1 1 200px; }
      .meta { font-size: var(--fs-sm); color: var(--c-text-muted); }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    this.load();
    listProblems().then((p) => (this.problems = p));
  }

  private async load() {
    this.contests = await listContests().catch(() => []);
  }

  private toggle(id: string, on: boolean) {
    this.picked = on ? [...this.picked, id] : this.picked.filter((p) => p !== id);
  }

  private presetPaio() {
    this.picked = this.problems.slice(0, 4).map((p) => p.id);
    (this.form.elements.namedItem('duration') as HTMLInputElement).value = '300';
  }

  private async create(e: SubmitEvent) {
    e.preventDefault();
    if (!this.form.reportValidity()) return;
    const fd = new FormData(this.form);
    const body = {
      title: { en: String(fd.get('title_en')), fr: String(fd.get('title_fr') || fd.get('title_en')) },
      problems: this.picked,
      start_at: new Date(String(fd.get('start'))).toISOString(),
      end_at: new Date(String(fd.get('end'))).toISOString(),
      duration_min: Number(fd.get('duration')),
      countries: fd.getAll('countries').map(String),
      scoreboard: fd.get('scoreboard'),
      format: this.picked.length === 4 && Number(fd.get('duration')) === 300 ? 'paio-day' : 'mock',
    };
    try {
      await api('/admin/contests', { body });
      this.msg = { ok: true, text: `✓ ${body.title.en}` };
      this.form.reset();
      this.picked = [];
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  private async deleteContest(c: Contest) {
    if (!confirm(`${t('a.delete')}: ${pick(c.title)}?`)) return;
    try {
      await api(`/admin/contests/${c.id}`, { method: 'DELETE' });
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  render() {
    void this.i18n;
    const now = new Date();
    return html`<div class="layout">
      <form class="panel stack-form" @submit=${this.create}>
        <h2>${t('a.newContest')}</h2>
        <label><span class="field-label">${t('a.titleEn')}</span><input type="text" name="title_en" required maxlength="120" /></label>
        <label><span class="field-label">${t('a.titleFr')}</span><input type="text" name="title_fr" maxlength="120" /></label>
        <div>
          <span class="field-label">${t('a.problems')}</span>
          <div class="checks">
            ${this.problems.map((p) => html`<label>
              <input type="checkbox" .checked=${this.picked.includes(p.id)} @change=${(e: Event) => this.toggle(p.id, (e.target as HTMLInputElement).checked)} />
              <span class="order">${this.picked.includes(p.id) ? String.fromCharCode(65 + this.picked.indexOf(p.id)) : ''}</span>
              ${pick(p.title)}</label>`)}
          </div>
          <button class="btn ghost sm" type="button" @click=${this.presetPaio} style="margin-top: var(--sp-2)">${t('a.paioPreset')}</button>
        </div>
        <div class="two">
          <label><span class="field-label">${t('a.start')}</span><input type="datetime-local" name="start" required .value=${localInput(now)} /></label>
          <label><span class="field-label">${t('a.end')}</span><input type="datetime-local" name="end" required .value=${localInput(new Date(now.getTime() + 7 * 86400000))} /></label>
        </div>
        <label><span class="field-label">${t('a.duration')}</span><input type="number" name="duration" min="5" max="600" value="120" required /></label>
        <div>
          <span class="field-label">${t('a.countries')}</span>
          <div class="checks">${COUNTRIES.map((c) => html`<label><input type="checkbox" name="countries" value=${c.code} /> ${countryName(c.code)}</label>`)}</div>
        </div>
        <label><span class="field-label">${t('a.scoreboardMode')}</span>
          <select name="scoreboard"><option value="live">${t('a.live')}</option><option value="after">${t('a.after')}</option></select></label>
        <button class="btn accent block" type="submit" ?disabled=${this.picked.length === 0}>${t('a.create')}</button>
        ${this.msg ? html`<p class="msg ${this.msg.ok ? 'ok' : 'err'}" role="status">${this.msg.text}</p>` : nothing}
      </form>
      <section>
        ${!this.contests
          ? html`<p class="muted">${t('m.loading')}</p>`
          : this.contests.length === 0
            ? html`<p class="msg info">${t('c.none')}</p>`
            : this.contests.map((c) => html`<div class="row">
                <strong>${pick(c.title)}</strong>
                <waio-badge tone=${c.phase === 'running' ? 'accent' : c.phase === 'upcoming' ? 'primary' : 'neutral'}>${t(`c.${c.phase}` as never)}</waio-badge>
                <span class="meta">${t('c.duration', { min: c.duration_min, n: c.problem_count })} · ${fmtDateTime(c.start_at)} → ${fmtDateTime(c.end_at)}</span>
                <a class="btn ghost sm" href=${href(`contests/${c.id}/scoreboard`)}>${t('c.scoreboard')}</a>
                <button class="btn danger sm" type="button" @click=${() => this.deleteContest(c)}>${t('a.delete')}</button>
              </div>`)}
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-admin-contests': MagesAdminContests;
  }
}
