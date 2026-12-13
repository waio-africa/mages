import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { countryName, formatDate } from '../../lib/format';
import { pick, t, type MessageKey } from '../../lib/i18n';
import { COUNTRIES } from '../../lib/site';
import { forms } from '../../styles/shared';
import { api, type MagesUser } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-tabs';
import '../../components/waio-badge';
import '../../components/waio-country-flag';
import './mages-coach';
import './mages-admin-contests';
import './mages-coach-sync';

interface PendingGlobalItem {
  kind: 'lesson' | 'resource' | 'problem';
  id: string;
  title: Record<string, string>;
  country_code: string | null;
  track: string | null;
}

type ReqStatus = 'pending' | 'approved' | 'rejected';

interface AccRequest {
  id: string;
  type: 'member' | 'guest';
  country_code: string;
  organisation: string;
  organisation_type: string;
  website: string;
  contact_name: string;
  contact_role: string;
  email: string;
  phone: string;
  national_selection: string;
  expected_contestants: number;
  message: string;
  status: ReqStatus;
  review_note?: string;
  created_at?: string;
}

const TONE = { pending: 'accent', approved: 'success', rejected: 'danger' } as const;

/** WAIO committee tools: accreditation review, coach/admin accounts, students per country. */
@customElement('mages-admin')
export class MagesAdmin extends MagesPage {
  @state() private tab = 0;
  @state() private filter: ReqStatus | '' = 'pending';
  @state() private requests: AccRequest[] | null = null;
  @state() private staff: MagesUser[] | null = null;
  @state() private pendingGlobal: PendingGlobalItem[] | null = null;
  @state() private country = COUNTRIES[0]?.code ?? 'ML';
  @state() private error = '';
  @state() private notice = '';

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      h1 { font-size: var(--fs-2xl); }
      .filters { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; margin-bottom: var(--sp-4); }
      .filters button[aria-pressed='true'] { background: var(--c-primary); color: var(--c-on-primary); border-color: var(--c-primary); }
      .req { margin-bottom: var(--sp-4); }
      .req header { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; margin-bottom: var(--sp-3); }
      .req header h3 { margin: 0; font-size: var(--fs-lg); flex: 1 1 240px; }
      .req waio-country-flag { font-size: 1.4rem; }
      dl { display: grid; grid-template-columns: max-content 1fr; gap: var(--sp-1) var(--sp-4); margin: 0 0 var(--sp-3); font-size: var(--fs-sm); }
      dt { color: var(--c-text-muted); }
      dd { margin: 0; overflow-wrap: anywhere; }
      .decide { display: grid; gap: var(--sp-3); }
      @media (min-width: 720px) { .decide { grid-template-columns: 1fr auto; align-items: end; } }
      .decide .btns { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
      .staff-layout { display: grid; gap: var(--sp-6); align-items: start; }
      @media (min-width: 1000px) { .staff-layout { grid-template-columns: 300px minmax(0, 1fr); } }
      .table-wrap { overflow-x: auto; border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); }
      table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
      th, td { text-align: left; padding: var(--sp-3); border-bottom: 1px solid var(--c-border); }
      th { background: var(--c-surface-2); }
      .country-pick { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; margin-bottom: var(--sp-5); }
      .country-pick select { max-width: 280px; }
    `,
  ];

  protected pageTitle() {
    return t('m.admin.title');
  }

  connectedCallback() {
    super.connectedCallback();
    this.loadRequests();
    this.loadStaff();
    this.loadPendingGlobal();
  }

  private async loadPendingGlobal() {
    this.pendingGlobal = await api<PendingGlobalItem[]>('/admin/content-review').catch(() => []);
  }

  private async decideGlobal(item: PendingGlobalItem, visibility: 'global' | 'country') {
    try {
      await api(`/admin/content-review/${item.kind}/${encodeURIComponent(item.id)}`, { method: 'PATCH', body: { visibility } });
      await this.loadPendingGlobal();
    } catch (e) {
      this.fail(e);
    }
  }

  private fail(e: unknown) {
    this.error = e instanceof ApiError ? e.message : t('m.offline');
  }

  private async loadRequests() {
    this.requests = null;
    try {
      this.requests = await api<AccRequest[]>(`/admin/accreditation${this.filter ? `?status=${this.filter}` : ''}`);
    } catch (e) {
      this.fail(e);
    }
  }

  private async loadStaff() {
    try {
      this.staff = await api<MagesUser[]>('/admin/staff');
    } catch (e) {
      this.fail(e);
    }
  }

  private async review(r: AccRequest, status: ReqStatus, note: string) {
    try {
      await api(`/admin/accreditation/${r.id}`, { method: 'PATCH', body: { status, note } });
      await this.loadRequests();
    } catch (e) {
      this.fail(e);
    }
  }

  private async createStaff(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    try {
      const r = await api<MagesUser & { temporary_password: string }>('/admin/staff', {
        body: { email: fd.get('email'), full_name: fd.get('full_name'), country_code: fd.get('country_code'), role: fd.get('role') },
      });
      this.notice = t('m.admin.tempPassword', { email: r.email ?? '', password: r.temporary_password });
      form.reset();
      await this.loadStaff();
    } catch (err) {
      this.fail(err);
    }
  }

  private async setStaffStatus(u: MagesUser, status: 'active' | 'disabled') {
    try {
      await api(`/admin/staff/${u.id}`, { method: 'PATCH', body: { status } });
      await this.loadStaff();
    } catch (e) {
      this.fail(e);
    }
  }

  private renderRequest(r: AccRequest) {
    let note = r.review_note ?? '';
    return html`<article class="panel req">
      <header>
        <waio-country-flag code=${r.country_code}></waio-country-flag>
        <h3>${countryName(r.country_code)}: ${r.organisation}</h3>
        <waio-badge tone=${r.type === 'member' ? 'primary' : 'neutral'}>${t(r.type === 'member' ? 'acc.typeMember' : 'acc.typeGuest')}</waio-badge>
        <waio-badge tone=${TONE[r.status]}>${t(`m.admin.st.${r.status}` as MessageKey)}</waio-badge>
      </header>
      <dl>
        <dt>${t('acc.contactName')}</dt><dd>${r.contact_name} (${r.contact_role})</dd>
        <dt>${t('acc.email')}</dt><dd><a href="mailto:${r.email}">${r.email}</a>${r.phone ? ` · ${r.phone}` : ''}</dd>
        <dt>${t('acc.orgType')}</dt><dd>${t(`acc.orgType.${r.organisation_type}` as MessageKey)}</dd>
        ${r.website ? html`<dt>${t('acc.website')}</dt><dd><a href=${r.website} target="_blank" rel="noopener">${r.website}</a></dd>` : nothing}
        <dt>${t('acc.selection')}</dt><dd>${t(`acc.selection.${r.national_selection}` as MessageKey)}</dd>
        <dt>${t('acc.contestants')}</dt><dd>${r.expected_contestants}</dd>
        ${r.message ? html`<dt>${t('acc.message')}</dt><dd>${r.message}</dd>` : nothing}
        ${r.created_at ? html`<dt></dt><dd class="muted">${t('m.admin.submitted', { date: formatDate(r.created_at.slice(0, 10)) })}</dd>` : nothing}
      </dl>
      <div class="decide">
        <label><span class="field-label">${t('m.admin.note')}</span>
          <input type="text" maxlength="2000" .value=${note} @input=${(e: Event) => (note = (e.target as HTMLInputElement).value)} /></label>
        <div class="btns">
          ${r.status !== 'approved' ? html`<button class="btn sm" @click=${() => this.review(r, 'approved', note)}>${t('m.admin.approve')}</button>` : nothing}
          ${r.status !== 'rejected' ? html`<button class="btn sm danger" @click=${() => this.review(r, 'rejected', note)}>${t('m.admin.reject')}</button>` : nothing}
          ${r.status !== 'pending' ? html`<button class="btn sm ghost" @click=${() => this.review(r, 'pending', note)}>${t('m.admin.reopen')}</button>` : nothing}
        </div>
      </div>
    </article>`;
  }

  private renderAccreditation() {
    const filters: (ReqStatus | '')[] = ['pending', 'approved', 'rejected', ''];
    return html`
      <div class="filters" role="group" aria-label=${t('m.admin.filter')}>
        ${filters.map((f) => html`<button class="btn sm secondary" aria-pressed=${this.filter === f}
          @click=${() => { this.filter = f; this.loadRequests(); }}>${f ? t(`m.admin.st.${f}` as MessageKey) : t('m.admin.all')}</button>`)}
      </div>
      ${!this.requests
        ? html`<p class="muted">${t('m.loading')}</p>`
        : this.requests.length
          ? this.requests.map((r) => this.renderRequest(r))
          : html`<p class="msg info">${t('m.admin.noRequests')}</p>`}
    `;
  }

  private renderStaff() {
    return html`<div class="staff-layout">
      <form class="panel stack-form" @submit=${this.createStaff}>
        <h2 style="font-size: var(--fs-lg)">${t('m.admin.newStaff')}</h2>
        <label><span class="field-label">${t('acc.contactName')}</span><input type="text" name="full_name" required minlength="2" /></label>
        <label><span class="field-label">${t('m.login.email')}</span><input type="email" name="email" required /></label>
        <label><span class="field-label">${t('m.coach.country')}</span>
          <select name="country_code" required>${COUNTRIES.map((c) => html`<option value=${c.code}>${countryName(c.code)}</option>`)}</select></label>
        <label><span class="field-label">${t('m.admin.role')}</span>
          <select name="role"><option value="coach">${t('m.admin.role.coach')}</option><option value="admin">${t('m.admin.role.admin')}</option></select></label>
        <button class="btn accent block" type="submit">${t('m.admin.create')}</button>
      </form>
      <section>
        ${this.notice ? html`<p class="msg ok" role="status" style="margin-top:0">${this.notice}</p>` : nothing}
        ${!this.staff
          ? html`<p class="muted">${t('m.loading')}</p>`
          : html`<div class="table-wrap"><table>
              <thead><tr><th>${t('acc.contactName')}</th><th>${t('m.login.email')}</th><th>${t('m.coach.country')}</th>
                <th>${t('m.admin.role')}</th><th>${t('m.coach.col.status')}</th><th></th></tr></thead>
              <tbody>${this.staff.map((u) => html`<tr>
                <td>${u.full_name}</td><td>${u.email}</td>
                <td><waio-country-flag code=${u.country_code ?? ''}></waio-country-flag> ${u.country_code}</td>
                <td>${u.role}</td>
                <td><waio-badge tone=${u.status === 'active' ? 'success' : 'neutral'}>${t(`m.coach.st.${u.status}` as MessageKey)}</waio-badge></td>
                <td>${u.status === 'active'
                  ? html`<button class="btn sm danger" @click=${() => this.setStaffStatus(u, 'disabled')}>${t('m.coach.disable')}</button>`
                  : html`<button class="btn sm secondary" @click=${() => this.setStaffStatus(u, 'active')}>${t('m.coach.enable')}</button>`}</td>
              </tr>`)}</tbody>
            </table></div>`}
      </section>
    </div>`;
  }

  private renderStudents() {
    return html`
      <div class="country-pick">
        <waio-country-flag code=${this.country}></waio-country-flag>
        <label><span class="visually-hidden">${t('m.coach.country')}</span>
          <select @change=${(e: Event) => (this.country = (e.target as HTMLSelectElement).value)}>
            ${COUNTRIES.map((c) => html`<option value=${c.code} ?selected=${c.code === this.country}>${countryName(c.code)}</option>`)}
          </select></label>
      </div>
      <mages-coach embedded country=${this.country}></mages-coach>
    `;
  }

  private renderGlobalReview() {
    if (!this.pendingGlobal) return html`<p class="muted">${t('m.loading')}</p>`;
    if (this.pendingGlobal.length === 0) return html`<p class="msg info">${t('a.noPendingReview')}</p>`;
    return this.pendingGlobal.map(
      (item) => html`<article class="panel req">
        <header>
          <waio-country-flag code=${item.country_code ?? ''}></waio-country-flag>
          <h3>${pick(item.title as never)} <small class="muted">(${item.id})</small></h3>
          <waio-badge tone="accent">${item.kind}</waio-badge>
          <div style="display:flex;gap:var(--sp-2)">
            <button class="btn sm" @click=${() => this.decideGlobal(item, 'global')}>${t('a.approveGlobal')}</button>
            <button class="btn sm ghost" @click=${() => this.decideGlobal(item, 'country')}>${t('a.declineGlobal')}</button>
          </div>
        </header>
      </article>`,
    );
  }

  render() {
    const tabs = [t('m.admin.tabAcc'), t('m.admin.tabStaff'), t('m.admin.tabStudents'), t('a.tabContests'), t('a.tabReview'), t('a.tabSync')];
    return html`<div class="wrap">
      <h1>${t('m.admin.title')}</h1>
      <p class="muted">${t('m.admin.lead')}</p>
      ${this.error ? html`<p class="msg err" role="alert">${this.error}</p>` : nothing}
      <waio-tabs .selected=${this.tab} @waio-tab-change=${(e: CustomEvent<number>) => (this.tab = e.detail)}>
        <div label=${tabs[0]}>${this.tab === 0 ? this.renderAccreditation() : nothing}</div>
        <div label=${tabs[1]}>${this.tab === 1 ? this.renderStaff() : nothing}</div>
        <div label=${tabs[2]}>${this.tab === 2 ? this.renderStudents() : nothing}</div>
        <div label=${tabs[3]}>${this.tab === 3 ? html`<mages-admin-contests></mages-admin-contests>` : nothing}</div>
        <div label=${tabs[4]}>${this.tab === 4 ? this.renderGlobalReview() : nothing}</div>
        <div label=${tabs[5]}>${this.tab === 5 ? html`<mages-coach-sync></mages-coach-sync>` : nothing}</div>
      </waio-tabs>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-admin': MagesAdmin;
  }
}
