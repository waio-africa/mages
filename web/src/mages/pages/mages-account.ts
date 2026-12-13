import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { api, getSession, refreshUser } from '../session';
import { MagesPage } from './mages-page';

/** Staff account: change password (forced after an admin-issued temporary password). */
@customElement('mages-account')
export class MagesAccount extends MagesPage {
  @state() private msg: { ok: boolean; text: string } | null = null;
  @state() private busy = false;
  @state() private showPasswords = false;

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: 520px; margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      h1 { font-size: var(--fs-2xl); }
      .show-row { display: flex; align-items: center; gap: var(--sp-2); font-size: var(--fs-sm); color: var(--c-text-muted); cursor: pointer; }
      .show-row input { width: auto; }
    `,
  ];

  protected pageTitle() {
    return t('m.account.title');
  }

  private async submit(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    if (fd.get('new') !== fd.get('repeat')) {
      this.msg = { ok: false, text: t('m.account.mismatch') };
      return;
    }
    this.busy = true;
    try {
      await api('/me/password', { body: { current: fd.get('current'), new: fd.get('new') } });
      this.msg = { ok: true, text: t('m.account.saved') };
      form.reset();
      await refreshUser();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    } finally {
      this.busy = false;
    }
  }

  render() {
    const user = getSession()?.user;
    return html`<div class="wrap">
      <h1>${t('m.account.title')}</h1>
      <p class="muted">${user?.full_name} · ${user?.email}</p>
      ${user?.must_change_password ? html`<p class="msg info">${t('m.account.mustChange')}</p>` : nothing}
      <form class="panel stack-form" @submit=${this.submit} style="margin-top: var(--sp-5)">
        <input type="email" name="username" autocomplete="username" .value=${user?.email ?? ''} hidden />
        <label><span class="field-label">${t('m.account.current')}</span>
          <input type=${this.showPasswords ? 'text' : 'password'} name="current" required autocomplete="current-password" /></label>
        <label><span class="field-label">${t('m.account.new')}</span>
          <input type=${this.showPasswords ? 'text' : 'password'} name="new" required minlength="10" autocomplete="new-password" /></label>
        <label><span class="field-label">${t('m.account.repeat')}</span>
          <input type=${this.showPasswords ? 'text' : 'password'} name="repeat" required minlength="10" autocomplete="new-password" /></label>
        <label class="show-row">
          <input type="checkbox" .checked=${this.showPasswords} @change=${(e: Event) => (this.showPasswords = (e.target as HTMLInputElement).checked)} />
          <span>Show passwords</span>
        </label>
        <button class="btn accent" type="submit" ?disabled=${this.busy}>${t('m.account.save')}</button>
        ${this.msg ? html`<p class="msg ${this.msg.ok ? 'ok' : 'err'}" role="status">${this.msg.text}</p>` : nothing}
      </form>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-account': MagesAccount;
  }
}
