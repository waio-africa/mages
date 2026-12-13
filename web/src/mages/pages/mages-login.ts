import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { api, signIn } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-logo';
import '../../components/waio-tabs';

type Mode = 'code' | 'activate' | 'staff';

/** Minimalist Material Design 3 sign-in sheet: access code, activation, coach/admin login, and password reset. */
@customElement('mages-login')
export class MagesLogin extends MagesPage {
  @state() private mode: Mode = 'code';
  @state() private busy = false;
  @state() private error = '';
  @state() private notice = '';
  @state() private showPassword = false;
  @state() private forgotOpen = false;
  @state() private resetToken = '';

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap {
        max-width: 480px; margin: 0 auto; padding: clamp(32px, 6vh, 64px) var(--gutter);
        display: flex; flex-direction: column; gap: var(--sp-5);
      }
      .brand-head { display: flex; flex-direction: column; gap: var(--sp-2); }
      .brand-head waio-logo { font-size: 0.95rem; margin-bottom: var(--sp-1); }
      .brand-head h1 { margin: 0; font-size: clamp(24px, 3vw, 28px); font-weight: 700; letter-spacing: -0.025em; }
      .brand-head p { margin: 0; font-size: 15px; color: var(--c-text-muted); line-height: 1.5; }
      .card {
        background: var(--c-surface); border: 1px solid var(--c-border);
        border-radius: var(--radius-lg); box-shadow: var(--shadow-md); padding: var(--sp-5);
      }
      @media (min-width: 560px) { .card { padding: var(--sp-6); } }
      .hint-box {
        font-size: 13.5px; color: var(--c-text-muted); margin: var(--sp-5) 0 0;
        padding-top: var(--sp-4); border-top: 1px solid var(--c-border); line-height: 1.5;
      }
      .pw-wrap { position: relative; display: flex; align-items: center; }
      .pw-wrap input { padding-right: 4.5rem; width: 100%; }
      .pw-toggle {
        position: absolute; right: 6px; border: 0; background: transparent; color: var(--c-text-muted);
        font: inherit; font-size: 12.5px; font-weight: 600; padding: 6px 10px; border-radius: 6px; cursor: pointer;
        transition: color var(--dur-fast) var(--ease), background-color var(--dur-fast) var(--ease);
      }
      .pw-toggle:hover { color: var(--c-text); background: var(--c-surface-2); }
      .link-btn {
        border: 0; background: transparent; padding: 0; color: var(--c-primary);
        font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; align-self: flex-start;
      }
      .link-btn:hover { text-decoration: underline; }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    const tok = new URLSearchParams(location.search).get('reset')?.trim() ?? '';
    if (tok) {
      this.resetToken = tok;
      this.mode = 'staff';
    }
  }

  protected pageTitle() {
    return t('m.login.tabSignIn');
  }

  private async submit(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const v = (k: string) => String(fd.get(k) ?? '').trim();
    this.busy = true;
    this.error = '';
    this.notice = '';
    try {
      if (this.mode === 'code') await signIn('/auth/code-login', { code: v('code') });
      else if (this.mode === 'activate') await signIn('/auth/activate', { code: v('code'), full_name: v('full_name') });
      else await signIn('/auth/staff-login', { email: v('email'), password: String(fd.get('password') ?? '') });
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    } finally {
      this.busy = false;
    }
  }

  private async submitForgot(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const email = String(new FormData(form).get('email') ?? '').trim();
    this.busy = true;
    this.error = '';
    this.notice = '';
    try {
      const r = await api<{ message: string }>('/auth/forgot-password', { body: { email } });
      this.notice = r.message;
      form.reset();
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    } finally {
      this.busy = false;
    }
  }

  private async submitReset(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const pw = String(fd.get('new_password') ?? '');
    const confirm = String(fd.get('confirm_password') ?? '');
    if (pw !== confirm) {
      this.error = 'Passwords do not match.';
      return;
    }
    this.busy = true;
    this.error = '';
    this.notice = '';
    try {
      await api('/auth/reset-password', { body: { token: this.resetToken, new_password: pw } });
      this.resetToken = '';
      this.forgotOpen = false;
      this.mode = 'staff';
      this.notice = 'Password updated. You can now sign in with your new password.';
      const url = new URL(location.href);
      url.searchParams.delete('reset');
      history.replaceState(null, '', url.pathname + url.search);
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    } finally {
      this.busy = false;
    }
  }

  private form(mode: Mode) {
    if (mode === 'staff' && this.forgotOpen) {
      return html`<form class="stack-form" @submit=${this.submitForgot}>
        <p class="muted" style="margin:0;font-size:14px">Enter your coach or admin email to receive a 30-minute password reset link.</p>
        <label><span class="field-label">${t('m.login.email')}</span>
          <input type="email" name="email" required autocomplete="username" placeholder="coach@wafricanio.org" /></label>
        <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : 'Send reset link'}</button>
        <button class="link-btn" type="button" @click=${() => { this.forgotOpen = false; this.error = ''; this.notice = ''; }}>← Back to sign in</button>
        ${this.notice ? html`<p class="msg ok" role="status">${this.notice}</p>` : nothing}
        ${this.error ? html`<p class="msg err" role="alert">${this.error}</p>` : nothing}
      </form>`;
    }
    const submit = mode === 'activate' ? t('m.login.activate') : t('m.login.submit');
    return html`<form class="stack-form" @submit=${this.submit}>
      ${mode === 'staff'
        ? html`
            <p class="muted" style="margin:0;font-size:14px">${t('m.login.staffHint')}</p>
            <label><span class="field-label">${t('m.login.email')}</span>
              <input type="email" name="email" required autocomplete="username" placeholder="coach@wafricanio.org" /></label>
            <label><span class="field-label">${t('m.login.password')}</span>
              <div class="pw-wrap">
                <input type=${this.showPassword ? 'text' : 'password'} name="password" required autocomplete="current-password" />
                <button class="pw-toggle" type="button" aria-pressed=${this.showPassword}
                  @click=${() => (this.showPassword = !this.showPassword)}>${this.showPassword ? 'Hide' : 'Show'}</button>
              </div></label>
            <button class="link-btn" type="button" @click=${() => { this.forgotOpen = true; this.error = ''; this.notice = ''; }}>Forgot password?</button>`
        : html`
            ${mode === 'activate' ? html`<p class="muted" style="margin:0;font-size:14px">${t('m.login.activateHint')}</p>` : nothing}
            <label><span class="field-label">${t('m.login.code')}</span>
              <input class="code-input" type="text" name="code" required minlength="4" maxlength="64"
                autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ML-XXXX-XXXX" />
              <span class="hint">${t('m.login.codeHint')}</span></label>
            ${mode === 'activate'
              ? html`<label><span class="field-label">${t('m.login.fullName')}</span>
                  <input type="text" name="full_name" required minlength="2" maxlength="120" autocomplete="name" /></label>`
              : nothing}`}
      <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : submit}</button>
      ${this.notice ? html`<p class="msg ok" role="status">${this.notice}</p>` : nothing}
      ${this.error ? html`<p class="msg err" role="alert">${this.error}</p>` : nothing}
    </form>`;
  }

  render() {
    const modes: Mode[] = ['code', 'activate', 'staff'];
    const labels = { code: t('m.login.tabSignIn'), activate: t('m.login.tabActivate'), staff: t('m.login.tabStaff') };
    return html`<div class="wrap">
      <header class="brand-head">
        <waio-logo product="mages"></waio-logo>
        <h1>${this.resetToken ? 'Choose a new password' : t('m.login.title')}</h1>
        <p>${this.resetToken ? 'Enter a new password for your WAIO Mages staff account (at least 8 characters).' : t('m.login.lead')}</p>
      </header>
      <section class="card">
        ${this.resetToken
          ? html`<form class="stack-form" @submit=${this.submitReset}>
              <label><span class="field-label">New password</span>
                <div class="pw-wrap">
                  <input type=${this.showPassword ? 'text' : 'password'} name="new_password" required minlength="8" maxlength="200" autocomplete="new-password" />
                  <button class="pw-toggle" type="button" aria-pressed=${this.showPassword}
                    @click=${() => (this.showPassword = !this.showPassword)}>${this.showPassword ? 'Hide' : 'Show'}</button>
                </div></label>
              <label><span class="field-label">Confirm new password</span>
                <input type=${this.showPassword ? 'text' : 'password'} name="confirm_password" required minlength="8" maxlength="200" autocomplete="new-password" /></label>
              <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : 'Save new password'}</button>
              <button class="link-btn" type="button" @click=${() => { this.resetToken = ''; this.error = ''; }}>← Back to sign in</button>
              ${this.error ? html`<p class="msg err" role="alert">${this.error}</p>` : nothing}
            </form>`
          : html`
              <waio-tabs .selected=${modes.indexOf(this.mode)}
                @waio-tab-change=${(e: CustomEvent<number>) => { this.mode = modes[e.detail]; this.forgotOpen = false; this.error = ''; this.notice = ''; }}>
                ${modes.map((m) => html`<div label=${labels[m]}>${this.mode === m ? this.form(m) : nothing}</div>`)}
              </waio-tabs>
              <p class="hint-box">${t('m.login.noCode')}</p>
            `}
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-login': MagesLogin;
  }
}
