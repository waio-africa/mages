import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { countryName, formatDate } from '../../lib/format';
import { pick, t, type MessageKey } from '../../lib/i18n';
import { COUNTRIES } from '../../lib/site';
import { forms } from '../../styles/shared';
import { api, getSession, type MagesUser } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-tabs';
import '../../components/waio-badge';
import '../../components/waio-dialog';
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
  @state() private editingStaff: MagesUser | null = null;
  @state() private editAvatarPreview = '';
  @state() private deletingStaff: MagesUser | null = null;
  @state() private resettingStaff: MagesUser | null = null;
  @state() private resetMode: 'link' | 'set' = 'link';
  @state() private showResetPw = false;
  @state() private busy = false;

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
      @media (min-width: 1040px) { .staff-layout { grid-template-columns: minmax(0, 320px) minmax(0, 1fr); } }
      .table-wrap { overflow-x: auto; border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); }
      table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
      th, td { text-align: left; padding: var(--sp-3); border-bottom: 1px solid var(--c-border); vertical-align: middle; }
      th { background: var(--c-surface-2); white-space: nowrap; }
      tr:last-child td { border-bottom: 0; }
      .staff-cell { display: flex; align-items: center; gap: 10px; min-width: 170px; }
      .avatar {
        width: 36px; height: 36px; border-radius: 50%; flex: 0 0 36px; object-fit: cover;
        border: 1px solid var(--c-border); background: var(--c-surface-2);
        display: inline-flex; align-items: center; justify-content: center;
        font-size: 13px; font-weight: 700; color: var(--c-text-muted); overflow: hidden;
      }
      .avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .avatar-lg { width: 52px; height: 52px; flex: 0 0 52px; font-size: 16px; }
      .staff-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .staff-name { font-weight: 600; color: var(--c-text); }
      .staff-sub { font-size: 12px; color: var(--c-text-muted); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .staff-sub a { color: var(--c-primary); text-decoration: none; font-weight: 500; }
      .staff-sub a:hover { text-decoration: underline; }
      .row-actions { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; white-space: nowrap; }
      .avatar-preview-row { display: flex; align-items: center; gap: 12px; }
      .dialog-actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); justify-content: flex-end; margin-top: var(--sp-2); }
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
    this.error = '';
    this.busy = true;
    try {
      const r = await api<MagesUser & { temporary_password: string }>('/admin/staff', {
        body: {
          email: fd.get('email'),
          full_name: fd.get('full_name'),
          country_code: fd.get('country_code'),
          role: fd.get('role'),
          avatar_url: String(fd.get('avatar_url') ?? '').trim() || null,
          phone: String(fd.get('phone') ?? '').trim() || null,
          discord_url: String(fd.get('discord_url') ?? '').trim() || null,
        },
      });
      this.notice = t('m.admin.tempPassword', { email: r.email ?? '', password: r.temporary_password });
      form.reset();
      await this.loadStaff();
    } catch (err) {
      this.fail(err);
    } finally {
      this.busy = false;
    }
  }

  private openEditStaff(u: MagesUser) {
    this.error = '';
    this.editingStaff = u;
    this.editAvatarPreview = u.avatar_url ?? '';
  }

  private async saveStaffEdit(e: SubmitEvent) {
    e.preventDefault();
    if (!this.editingStaff) return;
    const form = e.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const isSelf = this.editingStaff.id === getSession()?.user.id;
    const body: Record<string, unknown> = {
      full_name: String(fd.get('full_name') ?? '').trim(),
      email: String(fd.get('email') ?? '').trim(),
      country_code: String(fd.get('country_code') ?? '').trim(),
      avatar_url: String(fd.get('avatar_url') ?? '').trim() || null,
      phone: String(fd.get('phone') ?? '').trim() || null,
      discord_url: String(fd.get('discord_url') ?? '').trim() || null,
    };
    if (!isSelf) {
      body.role = fd.get('role');
      body.status = fd.get('status');
    }
    this.error = '';
    this.busy = true;
    try {
      await api(`/admin/staff/${this.editingStaff.id}`, { method: 'PATCH', body });
      this.notice = `Updated ${body.full_name}.`;
      this.editingStaff = null;
      await this.loadStaff();
    } catch (err) {
      this.fail(err);
    } finally {
      this.busy = false;
    }
  }

  private async confirmDeleteStaff() {
    if (!this.deletingStaff) return;
    const target = this.deletingStaff;
    this.error = '';
    this.busy = true;
    try {
      await api(`/admin/staff/${target.id}`, { method: 'DELETE' });
      this.notice = `Deleted ${target.full_name ?? target.email}.`;
      this.deletingStaff = null;
      await this.loadStaff();
    } catch (err) {
      this.fail(err);
    } finally {
      this.busy = false;
    }
  }

  private openResetPassword(u: MagesUser) {
    this.error = '';
    this.resettingStaff = u;
    this.resetMode = 'link';
    this.showResetPw = false;
  }

  private async submitStaffReset(e: SubmitEvent) {
    e.preventDefault();
    if (!this.resettingStaff) return;
    const form = e.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const pw = String(fd.get('new_password') ?? '').trim();
    const target = this.resettingStaff;
    this.error = '';
    this.busy = true;
    try {
      const r = await api<{ mode: string; email?: string; email_sent?: boolean; temporary_password?: string; reset_url?: string }>(
        `/admin/staff/${target.id}/reset-password`,
        { body: this.resetMode === 'link' ? { mode: 'link' } : { mode: 'set', ...(pw ? { new_password: pw } : {}) } },
      );
      if (r.mode === 'link') {
        this.notice = r.email_sent
          ? `Password reset link emailed to ${r.email} (valid 30 min).`
          : `Reset link created for ${r.email}: ${r.reset_url}`;
      } else {
        this.notice = `New temporary password for ${r.email ?? target.full_name}: ${r.temporary_password}${r.email_sent ? ' (emailed to user)' : ''}`;
      }
      this.resettingStaff = null;
    } catch (err) {
      this.fail(err);
    } finally {
      this.busy = false;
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

  private initials(name: string | null) {
    return (name ?? '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('') || '?';
  }

  private renderDiscord(val?: string | null) {
    if (!val) return nothing;
    if (/^https?:\/\//i.test(val)) {
      return html`<a href=${val} target="_blank" rel="noopener">Discord ↗</a>`;
    }
    return html`<span>Discord: ${val}</span>`;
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
    const meId = getSession()?.user.id;
    return html`<div class="staff-layout">
      <form class="panel stack-form" @submit=${this.createStaff}>
        <h2 style="font-size: var(--fs-lg)">${t('m.admin.newStaff')}</h2>
        <label><span class="field-label">${t('acc.contactName')}</span><input type="text" name="full_name" required minlength="2" /></label>
        <label><span class="field-label">${t('m.login.email')}</span><input type="email" name="email" required /></label>
        <div class="two">
          <label><span class="field-label">${t('m.coach.country')}</span>
            <select name="country_code" required>${COUNTRIES.map((c) => html`<option value=${c.code}>${countryName(c.code)}</option>`)}</select></label>
          <label><span class="field-label">${t('m.admin.role')}</span>
            <select name="role"><option value="coach">${t('m.admin.role.coach')}</option><option value="admin">${t('m.admin.role.admin')}</option></select></label>
        </div>
        <label><span class="field-label">Thumbnail URL <span class="muted">(optional)</span></span>
          <input type="url" name="avatar_url" placeholder="https://example.com/photo.jpg" /></label>
        <label><span class="field-label">Phone number <span class="muted">(optional)</span></span>
          <input type="tel" name="phone" maxlength="40" placeholder="+223 70 00 00 00" /></label>
        <label><span class="field-label">Discord link <span class="muted">(optional)</span></span>
          <input type="text" name="discord_url" maxlength="300" placeholder="https://discord.com/users/... or @handle" /></label>
        <button class="btn accent block" type="submit" ?disabled=${this.busy}>${t('m.admin.create')}</button>
      </form>
      <section>
        ${this.notice ? html`<p class="msg ok" role="status" style="margin-top:0">${this.notice}</p>` : nothing}
        ${!this.staff
          ? html`<p class="muted">${t('m.loading')}</p>`
          : html`<div class="table-wrap"><table>
              <thead><tr><th>${t('acc.contactName')}</th><th>Contact</th><th>${t('m.coach.country')}</th>
                <th>${t('m.admin.role')}</th><th>${t('m.coach.col.status')}</th><th></th></tr></thead>
              <tbody>${this.staff.map((u) => {
                const isSelf = u.id === meId;
                return html`<tr>
                  <td>
                    <div class="staff-cell">
                      <span class="avatar">
                        ${u.avatar_url ? html`<img src=${u.avatar_url} alt="" loading="lazy" />` : this.initials(u.full_name)}
                      </span>
                      <div class="staff-meta">
                        <span class="staff-name">${u.full_name}</span>
                        ${u.discord_url ? html`<span class="staff-sub">${this.renderDiscord(u.discord_url)}</span>` : nothing}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="staff-meta">
                      <span>${u.email}</span>
                      ${u.phone ? html`<span class="staff-sub">${u.phone}</span>` : nothing}
                    </div>
                  </td>
                  <td style="white-space:nowrap"><waio-country-flag code=${u.country_code ?? ''}></waio-country-flag> ${u.country_code}</td>
                  <td>${u.role}</td>
                  <td><waio-badge tone=${u.status === 'active' ? 'success' : 'neutral'}>${t(`m.coach.st.${u.status}` as MessageKey)}</waio-badge></td>
                  <td>
                    <div class="row-actions">
                      <button class="btn sm ghost" type="button" @click=${() => this.openEditStaff(u)}>Edit</button>
                      <button class="btn sm ghost" type="button" @click=${() => this.openResetPassword(u)}>Password</button>
                      ${!isSelf
                        ? html`
                            ${u.status === 'active'
                              ? html`<button class="btn sm secondary" type="button" @click=${() => this.setStaffStatus(u, 'disabled')}>${t('m.coach.disable')}</button>`
                              : html`<button class="btn sm secondary" type="button" @click=${() => this.setStaffStatus(u, 'active')}>${t('m.coach.enable')}</button>`}
                            <button class="btn sm danger" type="button" @click=${() => (this.deletingStaff = u)}>Delete</button>
                          `
                        : nothing}
                    </div>
                  </td>
                </tr>`;
              })}</tbody>
            </table></div>`}
      </section>
      ${this.renderStaffDialogs()}
    </div>`;
  }

  private renderStaffDialogs() {
    const u = this.editingStaff;
    const isSelf = u ? u.id === getSession()?.user.id : false;
    const del = this.deletingStaff;
    return html`
      <waio-dialog ?open=${Boolean(u)} label="Edit staff account" @waio-close=${() => (this.editingStaff = null)}>
        ${u
          ? html`<form class="stack-form" @submit=${this.saveStaffEdit}>
              <div class="avatar-preview-row">
                <span class="avatar avatar-lg">
                  ${this.editAvatarPreview ? html`<img src=${this.editAvatarPreview} alt="" />` : this.initials(u.full_name)}
                </span>
                <label style="flex:1"><span class="field-label">Thumbnail URL <span class="muted">(optional)</span></span>
                  <input type="url" name="avatar_url" .value=${u.avatar_url ?? ''} placeholder="https://example.com/photo.jpg"
                    @input=${(e: Event) => (this.editAvatarPreview = (e.target as HTMLInputElement).value.trim())} /></label>
              </div>
              <label><span class="field-label">${t('acc.contactName')}</span>
                <input type="text" name="full_name" required minlength="2" .value=${u.full_name ?? ''} /></label>
              <label><span class="field-label">${t('m.login.email')}</span>
                <input type="email" name="email" required .value=${u.email ?? ''} /></label>
              <div class="two">
                <label><span class="field-label">${t('m.coach.country')}</span>
                  <select name="country_code" required>
                    ${COUNTRIES.map((c) => html`<option value=${c.code} ?selected=${c.code === u.country_code}>${countryName(c.code)}</option>`)}
                  </select></label>
                <label><span class="field-label">${t('m.admin.role')}</span>
                  <select name="role" ?disabled=${isSelf}>
                    <option value="coach" ?selected=${u.role === 'coach'}>${t('m.admin.role.coach')}</option>
                    <option value="admin" ?selected=${u.role === 'admin'}>${t('m.admin.role.admin')}</option>
                  </select></label>
              </div>
              ${!isSelf
                ? html`<label><span class="field-label">${t('m.coach.col.status')}</span>
                    <select name="status">
                      <option value="active" ?selected=${u.status === 'active'}>${t('m.coach.st.active')}</option>
                      <option value="disabled" ?selected=${u.status === 'disabled'}>${t('m.coach.st.disabled')}</option>
                    </select></label>`
                : nothing}
              <label><span class="field-label">Phone number <span class="muted">(optional)</span></span>
                <input type="tel" name="phone" maxlength="40" .value=${u.phone ?? ''} placeholder="+223 70 00 00 00" /></label>
              <label><span class="field-label">Discord link <span class="muted">(optional)</span></span>
                <input type="text" name="discord_url" maxlength="300" .value=${u.discord_url ?? ''} placeholder="https://discord.com/users/... or @handle" /></label>
              <div class="dialog-actions">
                <button class="btn ghost" type="button" @click=${() => (this.editingStaff = null)}>Cancel</button>
                <button class="btn accent" type="submit" ?disabled=${this.busy}>Save changes</button>
              </div>
            </form>`
          : nothing}
      </waio-dialog>
      <waio-dialog ?open=${Boolean(del)} label="Delete user permanently?" @waio-close=${() => (this.deletingStaff = null)}>
        ${del
          ? html`<p>Are you sure you want to permanently delete <strong>${del.full_name}</strong> (${del.email})? This cannot be undone.</p>
              <div class="dialog-actions">
                <button class="btn ghost" type="button" @click=${() => (this.deletingStaff = null)}>Cancel</button>
                <button class="btn danger" type="button" ?disabled=${this.busy} @click=${this.confirmDeleteStaff}>Delete permanently</button>
              </div>`
          : nothing}
      </waio-dialog>
      <waio-dialog ?open=${Boolean(this.resettingStaff)} label="Reset user password" @waio-close=${() => (this.resettingStaff = null)}>
        ${this.resettingStaff
          ? html`<form class="stack-form" @submit=${this.submitStaffReset}>
              <p class="muted" style="margin:0;font-size:14px">
                Account: <strong>${this.resettingStaff.full_name}</strong> (${this.resettingStaff.email})
              </p>
              <div class="segmented" role="group" aria-label="Reset method">
                <button type="button" aria-pressed=${this.resetMode === 'link'} @click=${() => (this.resetMode = 'link')}>Email reset link</button>
                <button type="button" aria-pressed=${this.resetMode === 'set'} @click=${() => (this.resetMode = 'set')}>Set password directly</button>
              </div>
              ${this.resetMode === 'link'
                ? html`<p class="muted" style="margin:0;font-size:13.5px">
                    Sends a 30-minute single-use password reset link directly to <strong>${this.resettingStaff.email}</strong>.
                  </p>`
                : html`<label><span class="field-label">New password <span class="muted">(leave blank to auto-generate)</span></span>
                    <div style="position:relative;display:flex;align-items:center">
                      <input type=${this.showResetPw ? 'text' : 'password'} name="new_password" minlength="8" maxlength="200"
                        placeholder="Min 8 characters or leave empty" style="padding-right:4.5rem" />
                      <button type="button" class="btn sm ghost" style="position:absolute;right:4px;min-height:28px;padding:0 10px"
                        @click=${() => (this.showResetPw = !this.showResetPw)}>${this.showResetPw ? 'Hide' : 'Show'}</button>
                    </div>
                    <span class="hint">The user will also receive an email with the new password and be prompted to change it on next sign-in.</span></label>`}
              <div class="dialog-actions">
                <button class="btn ghost" type="button" @click=${() => (this.resettingStaff = null)}>Cancel</button>
                <button class="btn accent" type="submit" ?disabled=${this.busy}>
                  ${this.resetMode === 'link' ? 'Send reset link' : 'Reset password'}
                </button>
              </div>
            </form>`
          : nothing}
      </waio-dialog>
    `;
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
