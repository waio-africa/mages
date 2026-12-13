import { LitElement, html, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { LocaleController, t } from '../lib/i18n';
import { Router } from '../lib/router';
import { SITE_URL } from '../lib/site';
import type { NavItem } from '../lib/site';
import { BASE, getSession, href, onSessionChange, refreshUser, signOut, type Role } from './session';
import '../components/waio-header';
import '../components/waio-footer';
import './pages/mages-login';
import './pages/mages-dashboard';
import './pages/mages-lesson';
import './pages/mages-coach';
import './pages/mages-admin';
import './pages/mages-account';
import './pages/mages-problems';
import './pages/mages-problem';
import './pages/mages-contests';
import './pages/mages-contest';
import './pages/mages-rankings';
import './pages/mages-plan';
import './pages/mages-resources';

const HOME: Record<Role, string> = { student: '', coach: 'students', admin: 'admin' };

function navFor(role: Role | undefined): NavItem[] {
  const compete: NavItem[] = [
    { label: 'm.nav.practice', href: href('problems') },
    { label: 'm.nav.contests', href: href('contests') },
    { label: 'm.nav.leaderboard', href: href('leaderboard') },
  ];
  if (role === 'student') {
    return [
      { label: 'm.nav.dashboard', href: href() },
      { label: 'm.nav.plan', href: href('plan') },
      { label: 'm.nav.resources', href: href('resources') },
      ...compete,
    ];
  }
  if (role === 'coach') return [{ label: 'm.nav.students', href: href('students') }, ...compete, { label: 'm.nav.account', href: href('account') }];
  if (role === 'admin') return [{ label: 'm.nav.admin', href: href('admin') }, { label: 'm.nav.studio', href: href('students') }, ...compete, { label: 'm.nav.account', href: href('account') }];
  return [];
}

/**
 * Mages portal shell. Routes (relative to BASE):
 *   ''            student dashboard (or role home)   login when signed out
 *   lesson/:id    lesson viewer (students)
 *   problems      practice problems (all roles; only students submit)
 *   problems/:id  statement, editor, judging
 *   contests, contests/:id, contests/:id/scoreboard
 *   leaderboard   practice ranking
 *   students      coach view of their country
 *   admin         WAIO committee tools
 *   account       staff password
 */
@customElement('mages-app')
export class MagesApp extends LitElement {
  private router = new Router(this, BASE);
  private i18n = new LocaleController(this);
  private off?: () => void;

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.off = onSessionChange(() => {
      if (!getSession()) this.router.navigate(href(), true);
      this.requestUpdate();
    });
    this.addEventListener('waio-title', this.onTitle as EventListener);
    window.addEventListener('mages-navigate', this.onNavigate as EventListener);
    refreshUser();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.off?.();
    window.removeEventListener('mages-navigate', this.onNavigate as EventListener);
  }

  private onNavigate = (e: CustomEvent<string>) => this.router.navigate(e.detail);

  private onTitle = (e: CustomEvent<string | null>) => {
    document.title = e.detail ? `${e.detail} · Mages` : `Mages: ${t('mages.tagline')}`;
  };

  private route(): TemplateResult {
    const session = getSession();
    const rel = (this.router.path + '/').slice(BASE.length).replace(/\/$/, '');
    if (!session) return html`<mages-login></mages-login>`;
    const { role, must_change_password } = session.user;
    const allow = (...roles: Role[]) => roles.includes(role);

    if (must_change_password && rel !== 'account') return html`<mages-account></mages-account>`;
    if (rel === '' && role !== 'student') {
      queueMicrotask(() => this.router.navigate(href(HOME[role]), true));
      return html``;
    }
    if (rel === '') return html`<mages-dashboard></mages-dashboard>`;
    const lesson = rel.match(/^lesson\/([a-z0-9-]+)$/);
    if (lesson && allow('student')) return html`<mages-lesson .lessonId=${lesson[1]}></mages-lesson>`;
    if (rel === 'problems') return html`<mages-problems></mages-problems>`;
    if (rel === 'plan' && allow('student')) return html`<mages-plan></mages-plan>`;
    if (rel === 'resources') return html`<mages-resources></mages-resources>`;
    const problem = rel.match(/^problems\/([a-z0-9-]+)$/);
    if (problem) return html`<mages-problem .problemId=${problem[1]}></mages-problem>`;
    if (rel === 'contests') return html`<mages-contests></mages-contests>`;
    if (rel === 'leaderboard') return html`<mages-leaderboard></mages-leaderboard>`;
    const contest = rel.match(/^contests\/([a-z0-9-]+)(\/scoreboard)?$/);
    if (contest) {
      return contest[2]
        ? html`<mages-scoreboard .contestId=${contest[1]}></mages-scoreboard>`
        : html`<mages-contest .contestId=${contest[1]}></mages-contest>`;
    }
    if (rel === 'students' && allow('coach', 'admin')) return html`<mages-coach></mages-coach>`;
    if (rel === 'admin' && allow('admin')) return html`<mages-admin></mages-admin>`;
    if (rel === 'account' && allow('coach', 'admin')) return html`<mages-account></mages-account>`;
    queueMicrotask(() => this.router.navigate(href(HOME[role]), true));
    return html``;
  }

  render() {
    void this.i18n;
    const session = getSession();
    const user = session?.user;
    const page = this.route();
    return html`
      <a class="skip-link" href="#main">${t('site.skip')}</a>
      <waio-header product="mages" no-cta .nav=${navFor(user?.role)} .current=${this.router.path}
        .account=${user
          ? html`<span class="mages-account">
              <span class="mages-user" title=${user.email ?? ''}>${user.full_name ?? ''}</span>
              <button class="mages-signout" type="button" @click=${() => signOut()}>${t('m.signOut')}</button>
            </span>`
          : undefined}></waio-header>
      <!-- keyed: a lesson re-mounts when switching lessons or modes -->
      <main id="main" tabindex="-1">${keyed(this.router.path + location.search, page)}</main>
      <waio-footer .nav=${[]}></waio-footer>
      <p class="mages-credit">${t('mages.credit')} · <a href=${SITE_URL}>${t('m.nav.site')}</a></p>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-app': MagesApp;
  }
}
