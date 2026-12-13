import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { LocaleController, t } from '../../lib/i18n';
import type { ParsedLesson } from '../../lib/lessons';
import { prose, reset, typography } from '../../styles/shared';
import { EXERCISE_EVENT, type ExerciseDetail } from './exercise';
import './waio-quiz';
import './waio-fill';
import './waio-sort';
import './waio-code-block';
import './waio-diagrams';
import './waio-judge-sim';
import './waio-math';
import './waio-python-runner';
import '../waio-pattern';

export interface LessonActivity {
  /** A wrong answer was given. */
  fail: boolean;
}

/**
 * Renders a native lesson: header, progress bar, and sections revealed one by
 * one. A section's "Continue" button appears once all its exercises are solved.
 *
 * Events (bubbling, composed):
 *   lesson-activity  {fail}   on every exercise attempt
 *   lesson-complete           when the last section is finished
 */
@customElement('waio-lesson')
export class WaioLesson extends LitElement {
  @property({ attribute: false }) lesson?: ParsedLesson;
  /** Review mode: every section open, answers revealed, no events. */
  @property({ type: Boolean, reflect: true }) review = false;

  @state() private unlocked = 1;
  @state() private solved: number[] = [];
  @state() private done = false;
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    typography,
    prose,
    css`
      :host { display: block; }
      .progress { height: 5px; background: var(--c-surface-2); }
      .progress span { display: block; height: 100%; background: var(--c-accent); transition: width var(--dur) var(--ease); }
      header { text-align: center; padding: var(--sp-7) var(--gutter) var(--sp-5); max-width: 860px; margin: 0 auto; }
      .badge { display: inline-block; padding: 0.3em 1em; border-radius: var(--radius-pill); background: var(--c-primary-soft); color: var(--c-primary); font-size: var(--fs-xs); font-weight: var(--fw-semibold); letter-spacing: 0.06em; text-transform: uppercase; }
      header h1 { font-size: var(--fs-3xl); margin: var(--sp-3) 0; }
      header p { color: var(--c-text-muted); font-size: var(--fs-lg); margin: 0 auto; max-width: 60ch; }
      main { max-width: 860px; margin: 0 auto; padding: 0 var(--gutter) var(--sp-8); }
      section { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-lg); padding: var(--sp-5); margin-bottom: var(--sp-5); animation: rise 0.35s var(--ease); }
      @media (min-width: 640px) { section { padding: var(--sp-6); } }
      .sec-head { display: flex; gap: var(--sp-3); align-items: flex-start; margin-bottom: var(--sp-4); padding-bottom: var(--sp-4); border-bottom: 1px solid var(--c-border); }
      .sec-num { flex: none; width: 36px; height: 36px; display: grid; place-items: center; transform: rotate(45deg); border-radius: 6px; background: var(--c-accent-soft); color: var(--c-accent-text); font-weight: 700; }
      .sec-num span { transform: rotate(-45deg); }
      .sec-head h2 { font-size: var(--fs-xl); margin: 0; border: 0; padding: 0; }
      .sec-head .sub { font-size: var(--fs-sm); color: var(--c-text-muted); margin-top: 4px; }
      .prose { max-width: none; }
      .prose table { display: table; }
      .nav { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; justify-content: flex-end; margin-top: var(--sp-5); padding-top: var(--sp-4); border-top: 1px dashed var(--c-border); }
      .nav .hint { color: var(--c-text-muted); font-size: var(--fs-sm); margin-right: auto; }
      .next { min-height: 46px; padding: 0.55em 1.4em; border: 0; border-radius: var(--radius-md); cursor: pointer; font: inherit; font-weight: 600; background: var(--c-accent); color: var(--c-on-accent); }
      .next:hover { background: var(--c-accent-hover); }
      .next:disabled { background: var(--c-surface-2); color: var(--c-text-muted); cursor: not-allowed; }
      .next:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .complete { text-align: center; background: var(--c-green-soft); border: 1px solid var(--c-green); border-radius: var(--radius-lg); padding: var(--sp-6); }
      .complete h2 { color: var(--c-green); border: 0; margin: 0 0 var(--sp-2); padding: 0; }
      .review-note { background: var(--c-accent-soft); border-radius: var(--radius-md); padding: var(--sp-3) var(--sp-4); margin-bottom: var(--sp-5); font-size: var(--fs-sm); }
      @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
      @media (prefers-reduced-motion: reduce) { section { animation: none; } }
    `,
  ];

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has('lesson') && this.lesson) {
      this.solved = this.lesson.sections.map(() => 0);
      this.unlocked = this.review ? this.lesson.sections.length : 1;
      this.done = false;
    }
    if (changed.has('review') && this.review && this.lesson) this.unlocked = this.lesson.sections.length;
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener(EXERCISE_EVENT, this.onExercise as EventListener);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener(EXERCISE_EVENT, this.onExercise as EventListener);
  }

  private onExercise = (e: CustomEvent<ExerciseDetail>) => {
    if (this.review) return;
    const sectionEl = e.composedPath().find((n): n is HTMLElement => n instanceof HTMLElement && n.dataset.section !== undefined);
    const idx = sectionEl ? Number(sectionEl.dataset.section) : -1;
    const target = e.composedPath()[0] as HTMLElement;
    if (e.detail.correct && idx >= 0 && !target.dataset.counted) {
      target.dataset.counted = '1';
      this.solved = this.solved.map((n, i) => (i === idx ? n + 1 : n));
    }
    this.dispatchEvent(new CustomEvent<LessonActivity>('lesson-activity', { detail: { fail: !e.detail.correct }, bubbles: true, composed: true }));
  };

  private next(i: number) {
    const total = this.lesson!.sections.length;
    if (i + 1 >= total) {
      this.done = true;
      this.dispatchEvent(new CustomEvent('lesson-complete', { bubbles: true, composed: true }));
      this.updateComplete.then(() => this.renderRoot.querySelector('.complete')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    this.unlocked = Math.max(this.unlocked, i + 2);
    this.updateComplete.then(() =>
      this.renderRoot.querySelector(`[data-section="${i + 1}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  }

  render() {
    void this.i18n;
    const lesson = this.lesson;
    if (!lesson) return nothing;
    const total = lesson.sections.length;
    const progress = this.done ? 100 : Math.round(((this.unlocked - 1) / total) * 100);
    return html`
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${progress}><span style="width:${progress}%"></span></div>
      <header>
        ${lesson.meta.badge ? html`<span class="badge">${lesson.meta.badge}</span>` : nothing}
        <h1>${lesson.meta.title}</h1>
        ${lesson.meta.lead ? html`<p>${lesson.meta.lead}</p>` : nothing}
      </header>
      <main>
        ${this.review ? html`<p class="review-note">${t('l.reviewNote')}</p>` : nothing}
        ${lesson.sections.slice(0, this.unlocked).map((s, i) => {
          const ready = this.review || this.solved[i] >= s.exercises;
          const last = i + 1 === total;
          const showNav = !this.review && (i + 1 === this.unlocked) && !this.done;
          return html`<section data-section=${i} aria-label=${s.title.replace(/<[^>]+>/g, '')}>
            <div class="sec-head">
              <div class="sec-num" aria-hidden="true"><span>${i + 1}</span></div>
              <div>
                <h2>${unsafeHTML(s.title)}</h2>
                ${s.subtitle ? html`<div class="sub">${unsafeHTML(s.subtitle)}</div>` : nothing}
              </div>
            </div>
            <div class="prose" ?data-review=${this.review}>${unsafeHTML(this.review ? s.html.replaceAll('data-exercise', 'data-exercise review') : s.html)}</div>
            ${showNav
              ? html`<div class="nav">
                  <span class="hint">${ready ? t('l.section', { n: i + 1, total }) : t('l.solveFirst')}</span>
                  <button class="next" type="button" ?disabled=${!ready} @click=${() => this.next(i)}>${last ? `${t('l.finish')} ✦` : `${t('l.continue')} →`}</button>
                </div>`
              : nothing}
          </section>`;
        })}
        ${this.done
          ? html`<div class="complete" role="status"><h2>✦ ${t('l.completeTitle')}</h2><p>${t('l.completeText')}</p><slot name="complete"></slot></div>`
          : nothing}
      </main>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-lesson': WaioLesson;
  }
}
