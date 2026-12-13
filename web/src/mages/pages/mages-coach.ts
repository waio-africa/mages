import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { getTrack, lessonStates, type ProgressRecord, type TrackId } from '../../lib/curriculum';
import { countryName, formatDate } from '../../lib/format';
import { pick, t, type MessageKey } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { api, apiDownload, apiUpload, BASE, getSession } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';
import '../../components/waio-dialog';
import '../../components/waio-country-flag';
import '../../components/waio-tabs';
import './mages-coach-lessons';
import './mages-coach-resources';
import './mages-coach-problems';
import './mages-coach-contests';
import './mages-coach-planning';
import './mages-coach-sync';

interface StudentRow {
  id: string;
  full_name: string | null;
  email?: string | null;
  track: TrackId | null;
  cohort?: string | null;
  status: 'active' | 'pending' | 'disabled';
  code_hint: string | null;
  activated_at: string | null;
  progress: { completed: number; in_progress: number; fails: number; last_activity: string | null; practice_score?: number; contests_taken?: number };
}

interface StudentOverview {
  lessons: ProgressRecord[];
  problem_scores: { problem_id: string; score: number; max_score: number }[];
  contests: { contest_id: string; title: Record<string, string>; total: number }[];
}

interface NewCode {
  id: string;
  full_name: string | null;
  email?: string | null;
  track: TrackId;
  cohort?: string | null;
  code: string;
  email_sent?: boolean;
}

const STATUS_TONE = { active: 'success', pending: 'accent', disabled: 'neutral' } as const;

/**
 * Coach workspace: tabbed Students, Lessons, Resources, Problems, Contests, Planning, GitHub Sync.
 * When embedded inside Admin, shows only the Students panel for the selected country.
 */
@customElement('mages-coach')
export class MagesCoach extends MagesPage {
  @property() country = '';
  @property({ type: Boolean }) embedded = false;

  @state() private tab = 0;
  @state() private students: StudentRow[] | null = null;
  @state() private error = '';
  @state() private busy = false;
  @state() private codes: NewCode[] = [];
  @state() private copied = false;
  @state() private query = '';
  @state() private trackFilter = '';
  @state() private cohortFilter = '';
  @state() private open: string | null = null;
  @state() private overviews: Record<string, StudentOverview> = {};
  @state() private editing: StudentRow | null = null;

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      :host([embedded]) .wrap { padding: 0; }
      .head { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; margin-bottom: var(--sp-2); }
      .head h1 { font-size: var(--fs-2xl); margin: 0; }
      .head waio-country-flag { font-size: 1.6rem; }
      .layout { display: grid; gap: var(--sp-5); align-items: start; margin-top: var(--sp-2); }
      @media (min-width: 1040px) { .layout { grid-template-columns: minmax(0, 320px) minmax(0, 1fr); } }
      .panel h2 { font-size: 16px; }
      .toolbar { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; justify-content: space-between; margin-bottom: var(--sp-3); }
      .toolbar input, .toolbar select { width: auto; min-width: 150px; min-height: 36px; padding: 6px 10px; font-size: 13.5px; }
      .filters { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; }
      .table-wrap { overflow-x: auto; border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); }
      table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
      th, td { text-align: left; padding: var(--sp-3); border-bottom: 1px solid var(--c-border); vertical-align: middle; }
      th { background: var(--c-surface-2); font-weight: var(--fw-semibold); white-space: nowrap; }
      tr:last-child td { border-bottom: 0; }
      .name { font-weight: var(--fw-semibold); }
      .bar { width: 100px; height: 8px; border-radius: 99px; background: var(--c-surface-2); overflow: hidden; }
      .bar span { display: block; height: 100%; background: var(--c-green); }
      .row-actions { display: flex; flex-wrap: wrap; gap: var(--sp-1); justify-content: flex-end; }
      .lessons { display: flex; flex-wrap: wrap; gap: var(--sp-2); padding: var(--sp-2) 0; }
      code.code { font-family: var(--font-mono); font-size: var(--fs-sm); letter-spacing: 0.04em; font-weight: 600; white-space: nowrap; }
      td code { white-space: nowrap; }
      .codes td { padding: var(--sp-2) var(--sp-3); }
      .dialog-actions { display: flex; gap: var(--sp-2); }
    `,
  ];

  protected pageTitle() {
    return this.embedded ? null : t('m.coach.title');
  }

  private get countryCode(): string {
    return (this.country || getSession()?.user.country_code || '').toUpperCase();
  }

  private get isAdmin() {
    return getSession()?.user.role === 'admin';
  }

  private qs() {
    return this.isAdmin ? `?country=${encodeURIComponent(this.countryCode)}` : '';
  }

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has('country') || !this.hasUpdated) this.load();
  }

  private async load() {
    if (this.isAdmin && !this.countryCode) return;
    this.students = null;
    this.error = '';
    try {
      this.students = await api<StudentRow[]>(`/coach/students${this.qs()}`);
    } catch (e) {
      this.error = e instanceof ApiError ? e.message : t('m.offline');
    }
  }

  private async createCodes(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const fd = new FormData(form);
    const rawLines = String(fd.get('names') ?? '').split('\n').map((n) => n.trim()).filter(Boolean);
    const names: string[] = [];
    const emails: string[] = [];
    for (const line of rawLines) {
      const [namePart, emailPart] = line.split(',').map((s) => s.trim());
      names.push(namePart);
      emails.push(emailPart ?? '');
    }
    const cohort = String(fd.get('cohort') ?? '').trim() || undefined;
    this.busy = true;
    try {
      this.codes = await api<NewCode[]>('/coach/codes', {
        body: { track: fd.get('track'), count: Number(fd.get('count') || 1), names, emails, cohort, country_code: this.countryCode },
      });
      this.copied = false;
      form.reset();
      await this.load();
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    } finally {
      this.busy = false;
    }
  }

  private async importCsv(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    if (this.countryCode) fd.append('country_code', this.countryCode);
    this.busy = true;
    this.error = '';
    try {
      this.codes = await apiUpload<NewCode[]>('/coach/students/import-csv', fd);
      this.copied = false;
      await this.load();
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    } finally {
      input.value = '';
      this.busy = false;
    }
  }

  private async saveEdit(e: SubmitEvent) {
    e.preventDefault();
    if (!this.editing) return;
    const fd = new FormData(e.target as HTMLFormElement);
    try {
      await api(`/coach/students/${this.editing.id}`, {
        method: 'PATCH',
        body: {
          full_name: String(fd.get('full_name') ?? '').trim() || undefined,
          email: String(fd.get('email') ?? '').trim() || null,
          track: String(fd.get('track') ?? ''),
          cohort: String(fd.get('cohort') ?? '').trim() || null,
        },
      });
      this.editing = null;
      await this.load();
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    }
  }

  private async deleteStudent(s: StudentRow) {
    if (!confirm(t('m.coach.deleteConfirm', { name: s.full_name ?? s.code_hint ?? '' }))) return;
    try {
      await api(`/coach/students/${s.id}`, { method: 'DELETE' });
      await this.load();
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    }
  }

  private async resetCode(s: StudentRow) {
    if (!confirm(t('m.coach.resetConfirm', { name: s.full_name ?? s.code_hint ?? '' }))) return;
    try {
      const r = await api<{ id: string; code: string }>(`/coach/students/${s.id}/reset-code`, { method: 'POST' });
      this.codes = [{ id: r.id, full_name: s.full_name, track: s.track ?? 'informatics', code: r.code }];
      this.copied = false;
      await this.load();
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    }
  }

  private async setStatus(s: StudentRow, status: 'active' | 'disabled') {
    try {
      await api(`/coach/students/${s.id}`, { method: 'PATCH', body: { status } });
      await this.load();
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    }
  }

  private async toggleDetails(s: StudentRow) {
    this.open = this.open === s.id ? null : s.id;
    if (this.open && !this.overviews[s.id]) {
      try {
        const ov = await api<StudentOverview>(`/coach/students/${s.id}/overview`);
        this.overviews = { ...this.overviews, [s.id]: ov };
      } catch {
        this.overviews = { ...this.overviews, [s.id]: { lessons: [], problem_scores: [], contests: [] } };
      }
    }
  }

  private codesText() {
    const url = `${location.origin}${BASE}`;
    return [`Mages: ${url}`, ...this.codes.map((c) => `${c.full_name ?? '-'}\t${c.track}\t${c.cohort ?? ''}\t${c.code}`)].join('\n');
  }

  private async copyCodes() {
    try {
      await navigator.clipboard.writeText(this.codesText());
      this.copied = true;
    } catch {
      /* clipboard blocked */
    }
  }

  private printCodes() {
    const w = window.open('', '_blank', 'width=720,height=900');
    if (!w) return;
    const url = `${location.origin}${BASE}`;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Mages codes</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px}.c{border:1px dashed #999;border-radius:8px;padding:14px 18px;margin:0 0 12px;break-inside:avoid}
      .k{font:600 20px ui-monospace,monospace;letter-spacing:.06em}small{color:#555}</style>
      ${this.codes.map((c) => `<div class="c"><strong>${esc(c.full_name ?? '')}</strong> <small>${c.track}${c.cohort ? ` · ${esc(c.cohort)}` : ''}</small><br>
        <span class="k">${esc(c.code)}</span><br><small>${esc(url)}: ${esc(t('m.login.activateHint'))}</small></div>`).join('')}`);
    w.document.close();
    w.focus();
    w.print();
  }

  private renderRow(s: StudentRow) {
    const track = s.track ? getTrack(s.track) : undefined;
    const total = track?.lessons.length ?? 0;
    const pct = total ? Math.round((s.progress.completed / total) * 100) : 0;
    const open = this.open === s.id;
    const ov = this.overviews[s.id];
    return html`
      <tr>
        <td>
          <div class="name">${s.full_name ?? html`<span class="muted">${t('m.coach.notActivated')}</span>`}</div>
          <div class="hint" style="margin:0">
            ${s.track ? t(`m.dash.track.${s.track}` as MessageKey) : ''}
            ${s.cohort ? html` · <waio-badge>${s.cohort}</waio-badge>` : nothing}
          </div>
        </td>
        <td><waio-badge tone=${STATUS_TONE[s.status]}>${t(`m.coach.st.${s.status}` as MessageKey)}</waio-badge></td>
        <td>
          <div class="bar" title="${s.progress.completed}/${total}"><span style="width:${pct}%"></span></div>
          <span class="hint" style="margin:0">${s.progress.completed}/${total} · ${t('m.coach.practiceScore')}: ${s.progress.practice_score ?? 0}</span>
        </td>
        <td>${s.progress.last_activity ? formatDate(s.progress.last_activity.slice(0, 10)) : t('m.coach.never')}</td>
        <td><code>…${s.code_hint ?? ''}</code></td>
        <td>
          <div class="row-actions">
            <button class="btn sm ghost" aria-expanded=${open} @click=${() => this.toggleDetails(s)}>${t('m.coach.details')}</button>
            <button class="btn sm ghost" @click=${() => (this.editing = s)}>${t('m.coach.edit')}</button>
            <button class="btn sm secondary" @click=${() => this.resetCode(s)}>${t('m.coach.resetCode')}</button>
            ${s.status === 'pending'
              ? html`<button class="btn sm danger" @click=${() => this.deleteStudent(s)}>${t('m.coach.delete')}</button>`
              : s.status === 'disabled'
                ? html`<button class="btn sm secondary" @click=${() => this.setStatus(s, 'active')}>${t('m.coach.enable')}</button>`
                : html`<button class="btn sm danger" @click=${() => this.setStatus(s, 'disabled')}>${t('m.coach.disable')}</button>`}
          </div>
        </td>
      </tr>
      ${open
        ? html`<tr><td colspan="6">
            ${!ov
              ? t('m.loading')
              : html`
                  ${track
                    ? html`<div class="lessons">
                        ${lessonStates(track, ov.lessons).map(
                          (l, i) => html`<waio-badge title=${pick(l.lesson.title)}
                            tone=${l.status === 'completed' ? 'success' : l.status === 'in_progress' ? 'accent' : 'neutral'}>
                            ${i + 1}. ${pick(l.lesson.title)}${l.fails ? ` · ✗${l.fails}` : ''}</waio-badge>`,
                        )}
                      </div>`
                    : nothing}
                  ${ov.problem_scores.length
                    ? html`<div class="lessons"><strong>${t('m.coach.practiceScore')}:</strong>
                        ${ov.problem_scores.map((p) => html`<waio-badge tone=${p.score >= p.max_score ? 'success' : 'accent'}>${p.problem_id}: ${p.score}/${p.max_score}</waio-badge>`)}
                      </div>`
                    : nothing}
                  ${ov.contests.length
                    ? html`<div class="lessons"><strong>${t('m.coach.contestsTaken')}:</strong>
                        ${ov.contests.map((c) => html`<waio-badge tone="primary">${pick(c.title as never)}: ${c.total} pts</waio-badge>`)}
                      </div>`
                    : nothing}
                `}
          </td></tr>`
        : nothing}
    `;
  }

  private renderStudentsPanel() {
    const q = this.query.toLowerCase();
    const cohorts = [...new Set((this.students ?? []).map((s) => s.cohort).filter(Boolean) as string[])].sort();
    const rows = (this.students ?? []).filter(
      (s) =>
        (!q || (s.full_name ?? '').toLowerCase().includes(q)) &&
        (!this.trackFilter || s.track === this.trackFilter) &&
        (!this.cohortFilter || s.cohort === this.cohortFilter),
    );
    const active = (this.students ?? []).filter((s) => s.status === 'active').length;

    return html`<div class="layout">
      <div class="stack-form">
        <form class="panel stack-form" @submit=${this.createCodes}>
          <h2>${t('m.coach.newCodes')}</h2>
          <label><span class="field-label">${t('m.coach.track')}</span>
            <select name="track" required>
              <option value="informatics">${t('m.dash.track.informatics')}</option>
              <option value="ai">${t('m.dash.track.ai')}</option>
            </select></label>
          <label><span class="field-label">${t('m.coach.cohort')}</span>
            <input type="text" name="cohort" placeholder="2027-team (optional)" /></label>
          <label><span class="field-label">${t('m.coach.names')} (optional: Name, email@domain.org)</span>
            <textarea name="names" rows="4" placeholder="Awa Keita, awa@example.org&#10;Moussa Traoré"></textarea></label>
          <label><span class="field-label">${t('m.coach.count')}</span>
            <input type="number" name="count" min="1" max="50" value="1" /></label>
          <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : t('m.coach.create')}</button>
        </form>
        <div class="panel stack-form">
          <label class="btn secondary block" style="text-align:center;cursor:pointer">
            ${t('m.coach.importCsv')} (full_name,track,cohort)
            <input type="file" accept=".csv,text/csv" style="display:none" @change=${this.importCsv} />
          </label>
          <button class="btn ghost block" type="button" @click=${() => apiDownload(`/coach/students/export-csv${this.qs()}`, 'students.csv')}>
            ${t('m.coach.exportCsv')}
          </button>
        </div>
      </div>

      <section>
        <div class="toolbar">
          <span class="muted">${this.students ? t('m.coach.total', { n: this.students.length, active }) : ''}</span>
          <div class="filters">
            <select aria-label=${t('m.coach.track')} .value=${this.trackFilter} @change=${(e: Event) => (this.trackFilter = (e.target as HTMLSelectElement).value)}>
              <option value="">${t('m.coach.allTracks')}</option>
              <option value="informatics">${t('m.dash.track.informatics')}</option>
              <option value="ai">${t('m.dash.track.ai')}</option>
            </select>
            ${cohorts.length
              ? html`<select aria-label=${t('m.coach.cohort')} .value=${this.cohortFilter} @change=${(e: Event) => (this.cohortFilter = (e.target as HTMLSelectElement).value)}>
                  <option value="">${t('m.coach.allCohorts')}</option>
                  ${cohorts.map((c) => html`<option value=${c}>${c}</option>`)}
                </select>`
              : nothing}
            <input type="search" placeholder=${t('m.coach.search')} aria-label=${t('m.coach.search')}
              .value=${this.query} @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)} />
          </div>
        </div>
        ${!this.students
          ? html`<p class="muted">${t('m.loading')}</p>`
          : this.students.length === 0
            ? html`<p class="msg info">${t('m.coach.empty')}</p>`
            : html`<div class="table-wrap"><table>
                <thead><tr>
                  <th>${t('m.coach.col.name')}</th><th>${t('m.coach.col.status')}</th><th>${t('m.coach.col.progress')}</th>
                  <th>${t('m.coach.col.last')}</th><th>${t('m.coach.col.code')}</th><th></th>
                </tr></thead>
                <tbody>${rows.map((s) => this.renderRow(s))}</tbody>
              </table></div>`}
      </section>
    </div>`;
  }

  render() {
    const cc = this.countryCode;
    return html`<div class="wrap">
      ${this.embedded
        ? nothing
        : html`<div class="head">
            <waio-country-flag code=${cc}></waio-country-flag>
            <h1>${t('m.coach.title')}: ${countryName(cc)}</h1>
          </div>
          <p class="muted">${t('m.coach.lead')}</p>`}
      ${this.error ? html`<p class="msg err" role="alert">${this.error}</p>` : nothing}

      ${this.embedded
        ? this.renderStudentsPanel()
        : html`<waio-tabs .selected=${this.tab} @waio-tab-change=${(e: CustomEvent<number>) => (this.tab = e.detail)}>
            <div label=${t('m.coach.tab.students')}>${this.tab === 0 ? this.renderStudentsPanel() : nothing}</div>
            <div label=${t('m.coach.tab.lessons')}>${this.tab === 1 ? html`<mages-coach-lessons></mages-coach-lessons>` : nothing}</div>
            <div label=${t('m.coach.tab.resources')}>${this.tab === 2 ? html`<mages-coach-resources></mages-coach-resources>` : nothing}</div>
            <div label=${t('m.coach.tab.problems')}>${this.tab === 3 ? html`<mages-coach-problems></mages-coach-problems>` : nothing}</div>
            <div label=${t('m.coach.tab.contests')}>${this.tab === 4 ? html`<mages-coach-contests></mages-coach-contests>` : nothing}</div>
            <div label=${t('m.coach.tab.planning')}>${this.tab === 5 ? html`<mages-coach-planning></mages-coach-planning>` : nothing}</div>
            <div label=${t('m.coach.tab.sync')}>${this.tab === 6 ? html`<mages-coach-sync></mages-coach-sync>` : nothing}</div>
          </waio-tabs>`}

      <waio-dialog heading=${t('m.coach.codesTitle')} ?open=${this.codes.length > 0} @close=${() => (this.codes = [])}>
        <p class="msg info" style="margin-top:0">${t('m.coach.codesNote')}</p>
        <table class="codes">
          ${this.codes.map((c) => html`<tr><td>${c.full_name ?? '-'}</td><td>${t(`m.dash.track.${c.track}` as MessageKey)}</td>
            <td><code class="code">${c.code}</code>${c.email_sent ? html` <waio-badge tone="success">✉</waio-badge>` : nothing}</td></tr>`)}
        </table>
        <div slot="actions" class="dialog-actions">
          <button class="btn secondary" @click=${this.printCodes}>${t('m.coach.print')}</button>
          <button class="btn" @click=${this.copyCodes}>${this.copied ? `✓ ${t('m.coach.copied')}` : t('m.coach.copy')}</button>
        </div>
      </waio-dialog>

      <waio-dialog heading=${t('m.coach.edit')} ?open=${!!this.editing} @close=${() => (this.editing = null)}>
        ${this.editing
          ? html`<form class="stack-form" @submit=${this.saveEdit}>
              <label><span class="field-label">${t('m.coach.col.name')}</span>
                <input type="text" name="full_name" .value=${this.editing.full_name ?? ''} minlength="2" /></label>
              <label><span class="field-label">Email</span>
                <input type="email" name="email" .value=${this.editing.email ?? ''} /></label>
              <label><span class="field-label">${t('m.coach.track')}</span>
                <select name="track" .value=${this.editing.track ?? 'informatics'}>
                  <option value="informatics" ?selected=${this.editing.track === 'informatics'}>${t('m.dash.track.informatics')}</option>
                  <option value="ai" ?selected=${this.editing.track === 'ai'}>${t('m.dash.track.ai')}</option>
                </select></label>
              <label><span class="field-label">${t('m.coach.cohort')}</span>
                <input type="text" name="cohort" .value=${this.editing.cohort ?? ''} /></label>
              <button class="btn accent block" type="submit">${t('m.coach.save')}</button>
            </form>`
          : nothing}
      </waio-dialog>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-coach': MagesCoach;
  }
}
