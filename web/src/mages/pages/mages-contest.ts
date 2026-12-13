import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { ApiError } from '../../lib/api';
import { pick, t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { getContest, getScoreboard, getSession, href, startContest, type Contest, type Scoreboard } from '../session';
import { fmtDateTime } from './mages-contests';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';
import '../../components/waio-dialog';
import './mages-problem';

/** Contest arena: start dialog, sticky countdown, task tabs (A, B, …) with the judge editor. */
@customElement('mages-contest')
export class MagesContest extends MagesPage {
  @property() contestId = '';
  @state() private contest: Contest | null = null;
  @state() private task = 0;
  @state() private left = 0;
  @state() private confirming = false;
  @state() private error = '';
  @state() private myScores: (number | null)[] = [];
  private timer?: number;

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: 1320px; margin: 0 auto; padding: var(--sp-6) var(--gutter) 0; }
      .head { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; justify-content: space-between; }
      h1 { font-size: var(--fs-2xl); margin: var(--sp-2) 0; }
      .clock {
        position: sticky; top: 104px; z-index: 5; display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center;
        padding: var(--sp-3) var(--sp-4); margin: var(--sp-3) 0; border-radius: var(--radius-md);
        background: #1b1b1f; border: 1px solid var(--c-border); color: #fff; box-shadow: var(--shadow-md);
      }
      .clock .time { font: 700 1.5rem var(--font-mono); letter-spacing: 0.04em; }
      .clock.low { background: var(--c-danger); }
      .clock .spacer { flex: 1; }
      .clock .total { font-weight: 600; }
      .tabs { display: flex; gap: var(--sp-2); flex-wrap: wrap; margin-top: var(--sp-2); }
      .tabs button { min-height: 44px; padding: 0.4em 1em; border-radius: var(--radius-md); border: 1.5px solid var(--c-border); background: var(--c-surface); color: var(--c-text); cursor: pointer; font: inherit; font-weight: 600; display: inline-flex; gap: 0.5em; align-items: center; }
      .tabs button[aria-selected='true'] { border-color: var(--c-primary); background: var(--c-primary-soft); color: var(--c-primary); }
      .tabs .pts { font-size: var(--fs-xs); font-weight: 500; color: var(--c-text-muted); }
      .intro { max-width: 680px; margin: var(--sp-6) auto; text-align: center; }
      .intro .facts { display: flex; justify-content: center; gap: var(--sp-3); flex-wrap: wrap; margin: var(--sp-4) 0; }
    `,
  ];

  protected pageTitle() {
    return this.contest ? pick(this.contest.title) : t('c.title');
  }

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearInterval(this.timer);
  }

  private async load() {
    try {
      this.contest = await getContest(this.contestId);
      this.tick();
      clearInterval(this.timer);
      this.timer = window.setInterval(() => this.tick(), 1000);
      this.refreshScores();
    } catch (e) {
      this.error = e instanceof ApiError && e.status === 404 ? t('page.404title') : t('m.offline');
    }
  }

  private tick() {
    const end = this.contest?.participation?.ends_at;
    this.left = end ? Math.max(0, Math.round((new Date(end).getTime() - Date.now()) / 1000)) : 0;
  }

  private async refreshScores() {
    if (!this.contest?.participation) return;
    try {
      const sb: Scoreboard = await getScoreboard(this.contestId);
      this.myScores = sb.rows.find((r) => r.me)?.scores ?? [];
    } catch {
      /* scoreboard hidden until the end: per-task scores stay unknown */
    }
  }

  private async start() {
    this.confirming = false;
    try {
      this.contest = await startContest(this.contestId);
      await this.load();
    } catch (e) {
      this.error = e instanceof ApiError ? e.message : t('m.offline');
    }
  }

  private clock(c: Contest) {
    const h = Math.floor(this.left / 3600);
    const m = Math.floor((this.left % 3600) / 60);
    const s = this.left % 60;
    const total = this.myScores.reduce<number>((a, b) => a + (b ?? 0), 0);
    return html`<div class="clock ${this.left < 300 ? 'low' : ''}" role="timer" aria-live="off">
      <span>${t('c.timeLeft')}</span>
      <span class="time">${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}</span>
      <span class="spacer"></span>
      ${this.myScores.length ? html`<span class="total">${t('c.total')}: ${total} / ${(c.problems ?? []).reduce((a, p) => a + p.max_score, 0)}</span>` : nothing}
      <a class="btn sm secondary" style="--c-primary:#fff;color:#fff;border-color:#fff" href=${href(`contests/${c.id}/scoreboard`)}>${t('c.scoreboard')}</a>
    </div>`;
  }

  render() {
    if (this.error && !this.contest) return html`<div class="wrap"><p class="msg err">${this.error}</p></div>`;
    const c = this.contest;
    if (!c) return html`<div class="wrap"><p class="muted">${t('m.loading')}</p></div>`;
    const student = getSession()?.user.role === 'student';
    const part = c.participation;
    const back = html`<a href=${href('contests')}>← ${t('c.back')}</a>`;

    if (student && !part) {
      return html`<div class="wrap"><div class="intro">
        ${back}
        <h1>${pick(c.title)}</h1>
        <div class="facts">
          <waio-badge tone="primary">${t('c.duration', { min: c.duration_min, n: c.problem_count })}</waio-badge>
          <waio-badge>${t('c.window', { start: fmtDateTime(c.start_at), end: fmtDateTime(c.end_at) })}</waio-badge>
        </div>
        ${c.phase === 'running'
          ? html`<button class="btn accent" @click=${() => (this.confirming = true)}>${t('c.start')} →</button>`
          : c.phase === 'upcoming'
            ? html`<p class="msg info">${t('c.opensIn', { when: fmtDateTime(c.start_at) })}</p>`
            : html`<p class="msg info">${t('c.missed')}</p>`}
        ${this.error ? html`<p class="msg err">${this.error}</p>` : nothing}
        <waio-dialog heading=${t('c.start')} ?open=${this.confirming} @close=${() => (this.confirming = false)}>
          <p>${t('c.startConfirm', { min: c.duration_min })}</p>
          <button slot="actions" class="btn ghost" @click=${() => (this.confirming = false)}>${t('common.close')}</button>
          <button slot="actions" class="btn accent" @click=${this.start}>${t('c.start')}</button>
        </waio-dialog>
      </div></div>`;
    }

    const problems = c.problems ?? [];
    const locked = !student || !part?.active || this.left === 0;
    const current = problems[this.task];
    return html`
      <div class="wrap">
        <div class="head">${back}</div>
        <h1>${pick(c.title)}</h1>
        ${student && part ? (locked ? html`<p class="msg info">${t('c.over')}</p>` : this.clock(c)) : nothing}
        <div class="tabs" role="tablist">
          ${problems.map(
            (p, i) => html`<button role="tab" aria-selected=${i === this.task} @click=${() => (this.task = i)}>
              ${p.letter}. ${pick(p.title)}
              ${this.myScores[i] !== undefined && this.myScores[i] !== null ? html`<span class="pts">${this.myScores[i]}/${p.max_score}</span>` : nothing}
            </button>`,
          )}
        </div>
      </div>
      ${current
        ? keyed(current.id, html`<mages-problem embedded .problemId=${current.id} .contestId=${c.id} ?locked=${locked}
            @submission-done=${() => this.refreshScores()}></mages-problem>`)
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-contest': MagesContest;
  }
}
