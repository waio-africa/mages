import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { signIn } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-logo';
import '../../components/waio-tabs';

type Mode = 'code' | 'activate' | 'staff';

/** Minimalist Material Design 3 sign-in sheet: access code, activation, or coach/admin login. */
@customElement('mages-login')
export class MagesLogin extends MagesPage {
  @state() private mode: Mode = 'code';
  @state() private busy = false;
  @state() private error = '';
  @state() private showPassword = false;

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
    `,
  ];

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

  private form(mode: Mode) {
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
              </div></label>`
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
      ${this.error ? html`<p class="msg err" role="alert">${this.error}</p>` : nothing}
    </form>`;
  }

  render() {
    const modes: Mode[] = ['code', 'activate', 'staff'];
    const labels = { code: t('m.login.tabSignIn'), activate: t('m.login.tabActivate'), staff: t('m.login.tabStaff') };
    return html`<div class="wrap">
      <header class="brand-head">
        <waio-logo product="mages"></waio-logo>
        <h1>${t('m.login.title')}</h1>
        <p>${t('m.login.lead')}</p>
      </header>
      <section class="card">
        <waio-tabs .selected=${modes.indexOf(this.mode)}
          @waio-tab-change=${(e: CustomEvent<number>) => { this.mode = modes[e.detail]; this.error = ''; }}>
          ${modes.map((m) => html`<div label=${labels[m]}>${this.mode === m ? this.form(m) : nothing}</div>`)}
        </waio-tabs>
        <p class="hint-box">${t('m.login.noCode')}</p>
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-login': MagesLogin;
  }
}
