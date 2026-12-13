import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { findLesson } from '../../lib/curriculum';
import { pick, t, type MessageKey } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { href, listProblems, type ProblemSummary } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';

/** Practice problem list with each student's best score. */
@customElement('mages-problems')
export class MagesProblems extends MagesPage {
  @state() private problems: ProblemSummary[] | null = null;
  @state() private error = '';

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      h1 { font-size: var(--fs-2xl); }
      .list { display: grid; gap: var(--sp-3); margin-top: var(--sp-5); }
      .row {
        display: grid; gap: var(--sp-3) var(--sp-4); align-items: center; grid-template-columns: 1fr;
        background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: var(--sp-4);
      }
      @media (min-width: 760px) { .row { grid-template-columns: 1fr auto auto; } }
      .row h2 { font-size: var(--fs-lg); margin: 0 0 4px; }
      .meta { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; font-size: var(--fs-sm); color: var(--c-text-muted); }
      .score { min-width: 130px; }
      .bar { height: 8px; border-radius: 99px; background: var(--c-surface-2); overflow: hidden; margin-top: 4px; }
      .bar span { display: block; height: 100%; background: var(--c-green); }
      .full .bar span { background: var(--c-gold); }
    `,
  ];

  protected pageTitle() {
    return t('p.title');
  }

  connectedCallback() {
    super.connectedCallback();
    listProblems()
      .then((p) => (this.problems = p.sort((a, b) => a.difficulty - b.difficulty)))
      .catch(() => (this.error = t('m.offline')));
  }

  render() {
    return html`<div class="wrap">
      <h1>${t('p.title')}</h1>
      <p class="muted">${t('p.lead')}</p>
      ${this.error ? html`<p class="msg err">${this.error}</p>` : nothing}
      ${!this.problems && !this.error ? html`<p class="muted">${t('m.loading')}</p>` : nothing}
      <div class="list">
        ${(this.problems ?? []).map((p) => {
          const lesson = p.lesson ? findLesson(p.lesson) : undefined;
          const best = p.best_score;
          return html`<article class="row ${best === p.max_score ? 'full' : ''}">
            <div>
              <h2>${pick(p.title)}</h2>
              <div class="meta">
                <waio-badge tone=${p.difficulty === 1 ? 'success' : p.difficulty === 2 ? 'accent' : 'danger'}>${t(`p.diff.${p.difficulty}` as MessageKey)}</waio-badge>
                ${p.tags.map((tag) => html`<waio-badge>${tag}</waio-badge>`)}
                ${lesson ? html`<span>· ${t('p.relatedLesson', { title: pick(lesson.lesson.title) })}</span>` : nothing}
              </div>
            </div>
            <div class="score">
              ${best === null || best === undefined
                ? html`<span class="hint" style="margin:0">${t('p.notTried')}</span>`
                : html`<span class="hint" style="margin:0">${t('p.best', { score: best, max: p.max_score })}</span>
                    <div class="bar"><span style="width:${(best / p.max_score) * 100}%"></span></div>`}
            </div>
            <a class="btn accent sm" href=${href(`problems/${p.id}`)}>${t('p.open')} →</a>
          </article>`;
        })}
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-problems': MagesProblems;
  }
}
