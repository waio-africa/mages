import { css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { signIn } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-logo';
import '../../components/waio-tabs';
import '../../components/waio-pattern';

type Mode = 'code' | 'activate' | 'staff';

/** Sign-in: access code, first-time activation, or coach/admin email + password. */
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
        max-width: var(--container); margin: 0 auto; padding: var(--sp-8) var(--gutter);
        display: grid; gap: var(--sp-7); align-items: center;
      }
      @media (min-width: 960px) { .wrap { grid-template-columns: 1.1fr 1fr; } }
      .intro waio-logo { font-size: 1.1rem; margin-bottom: var(--sp-5); max-width: 100%; }
      @media (max-width: 575px) { .intro waio-logo { font-size: 0.8rem; } }
      .intro h1 { font-size: var(--fs-3xl); }
      .intro .lead { font-size: var(--fs-lg); color: var(--c-text-muted); max-width: 52ch; }
      .points { list-style: none; padding: 0; margin: var(--sp-5) 0; display: grid; gap: var(--sp-3); }
      .points li { display: flex; gap: var(--sp-3); align-items: center; }
      .points .n {
        flex: none; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%;
        background: var(--c-accent-soft); color: var(--c-accent-text); font-weight: var(--fw-bold);
      }
      .credit { font-size: var(--fs-sm); font-style: italic; color: var(--c-text-muted); }
      .card { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-lg); box-shadow: var(--shadow-md); overflow: hidden; }
      .card-body { padding: var(--sp-5); }
      @media (min-width: 640px) { .card-body { padding: var(--sp-6); } }
      .hint-box { font-size: var(--fs-sm); color: var(--c-text-muted); margin-top: var(--sp-5); }
      .pw-wrap { position: relative; display: flex; align-items: center; }
      .pw-wrap input { padding-right: 4.5rem; width: 100%; }
      .pw-toggle {
        position: absolute; right: 6px; border: 0; background: transparent; color: var(--c-text-muted);
        font: inherit; font-size: var(--fs-xs); font-weight: 600; padding: 6px 10px; border-radius: 6px; cursor: pointer;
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
            <p class="muted">${t('m.login.staffHint')}</p>
            <label><span class="field-label">${t('m.login.email')}</span>
              <input type="email" name="email" required autocomplete="username" /></label>
            <label><span class="field-label">${t('m.login.password')}</span>
              <div class="pw-wrap">
                <input type=${this.showPassword ? 'text' : 'password'} name="password" required autocomplete="current-password" />
                <button class="pw-toggle" type="button" aria-pressed=${this.showPassword}
                  @click=${() => (this.showPassword = !this.showPassword)}>${this.showPassword ? 'Hide' : 'Show'}</button>
              </div></label>`
        : html`
            ${mode === 'activate' ? html`<p class="muted">${t('m.login.activateHint')}</p>` : null}
            <label><span class="field-label">${t('m.login.code')}</span>
              <input class="code-input" type="text" name="code" required minlength="4" maxlength="64"
                autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ML-XXXX-XXXX" />
              <span class="hint">${t('m.login.codeHint')}</span></label>
            ${mode === 'activate'
              ? html`<label><span class="field-label">${t('m.login.fullName')}</span>
                  <input type="text" name="full_name" required minlength="2" maxlength="120" autocomplete="name" /></label>`
              : null}`}
      <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : submit}</button>
      <div role="alert">${this.error ? html`<p class="msg err">${this.error}</p>` : null}</div>
    </form>`;
  }

  render() {
    const modes: Mode[] = ['code', 'activate', 'staff'];
    const labels = { code: t('m.login.tabSignIn'), activate: t('m.login.tabActivate'), staff: t('m.login.tabStaff') };
    return html`<div class="wrap">
      <section class="intro">
        <waio-logo product="mages"></waio-logo>
        <h1>${t('m.login.title')}</h1>
        <p class="lead">${t('m.login.lead')}</p>
        <ul class="points">
          ${(['m.login.point1', 'm.login.point2', 'm.login.point3'] as const).map(
            (k, i) => html`<li><span class="n">${i + 1}</span>${t(k)}</li>`,
          )}
        </ul>
        <p class="credit">${t('mages.credit')}</p>
      </section>
      <section class="card">
        <waio-pattern variant="band"></waio-pattern>
        <div class="card-body">
          <waio-tabs .selected=${modes.indexOf(this.mode)}
            @waio-tab-change=${(e: CustomEvent<number>) => { this.mode = modes[e.detail]; this.error = ''; }}>
            ${modes.map((m) => html`<div label=${labels[m]}>${this.mode === m ? this.form(m) : null}</div>`)}
          </waio-tabs>
          <p class="hint-box">${t('m.login.noCode')}</p>
        </div>
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-login': MagesLogin;
  }
}
