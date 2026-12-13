import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { countryName } from '../../lib/format';
import { getLocale, pick, t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { getSession, href, listContests, type Contest } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString(getLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Contest list: open now, upcoming, finished. */
@customElement('mages-contests')
export class MagesContests extends MagesPage {
  @state() private contests: Contest[] | null = null;
  @state() private error = '';

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      h1 { font-size: var(--fs-2xl); }
      h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--c-text-muted); font-family: var(--font-body); margin: var(--sp-6) 0 var(--sp-3); }
      .card { display: grid; gap: var(--sp-3) var(--sp-4); align-items: center; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: var(--sp-4); margin-bottom: var(--sp-3); }
      @media (min-width: 760px) { .card { grid-template-columns: 1fr auto; } }
      .card.running { border-left: 4px solid var(--c-accent); }
      .card h3 { margin: 0 0 4px; font-size: var(--fs-lg); }
      .meta { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; font-size: var(--fs-sm); color: var(--c-text-muted); }
      .actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
    `,
  ];

  protected pageTitle() {
    return t('c.title');
  }

  connectedCallback() {
    super.connectedCallback();
    listContests()
      .then((c) => (this.contests = c))
      .catch(() => (this.error = t('m.offline')));
  }

  private card(c: Contest) {
    const student = getSession()?.user.role === 'student';
    const part = c.participation;
    return html`<article class="card ${c.phase}">
      <div>
        <h3>${pick(c.title)}</h3>
        <div class="meta">
          <span>${t('c.duration', { min: c.duration_min, n: c.problem_count })}</span>
          <span>· ${t('c.window', { start: fmtDateTime(c.start_at), end: fmtDateTime(c.end_at) })}</span>
          ${c.countries.length ? html`<span>· ${c.countries.map(countryName).join(', ')}</span>` : nothing}
          ${part ? html`<waio-badge tone="success">${t('c.done')}</waio-badge>` : c.phase === 'ended' && student ? html`<waio-badge>${t('c.missed')}</waio-badge>` : nothing}
        </div>
      </div>
      <div class="actions">
        ${c.phase === 'running' && student
          ? html`<a class="btn accent sm" href=${href(`contests/${c.id}`)}>${part ? t('c.enter') : t('c.start')} →</a>`
          : c.phase === 'upcoming'
            ? html`<span class="hint" style="margin:0">${t('c.opensIn', { when: fmtDateTime(c.start_at) })}</span>`
            : html`<a class="btn secondary sm" href=${href(`contests/${c.id}`)}>${t('c.enter')}</a>`}
        ${c.phase !== 'upcoming' ? html`<a class="btn ghost sm" href=${href(`contests/${c.id}/scoreboard`)}>${t('c.scoreboard')}</a>` : nothing}
      </div>
    </article>`;
  }

  render() {
    const groups: [Contest['phase'], string][] = [['running', t('c.running')], ['upcoming', t('c.upcoming')], ['ended', t('c.ended')]];
    return html`<div class="wrap">
      <h1>${t('c.title')}</h1>
      <p class="muted">${t('c.lead')}</p>
      ${this.error ? html`<p class="msg err">${this.error}</p>` : nothing}
      ${!this.contests && !this.error ? html`<p class="muted">${t('m.loading')}</p>` : nothing}
      ${this.contests && this.contests.length === 0 ? html`<p class="msg info">${t('c.none')}</p>` : nothing}
      ${groups.map(([phase, label]) => {
        const list = (this.contests ?? []).filter((c) => c.phase === phase);
        return list.length ? html`<h2>${label}</h2>${list.map((c) => this.card(c))}` : nothing;
      })}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-contests': MagesContests;
  }
}
