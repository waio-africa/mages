import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { LocaleController, t } from '../../lib/i18n';
import { reset } from '../../styles/shared';
import { parseData, reportAttempt } from './exercise';

interface QuizData {
  title: string;
  question: string;
  ok: string;
  err: string;
  options: { html: string; correct: boolean }[];
}

/**
 * Multiple-choice question. One correct option → answer on click.
 * Several correct options → select, then "Validate".
 * Content comes from first-party lesson files (HTML pre-rendered by the parser).
 */
@customElement('waio-quiz')
export class WaioQuiz extends LitElement {
  @property({ converter: (v) => parseData<QuizData>(v, { title: '', question: '', ok: '', err: '', options: [] }) })
  data!: QuizData;
  /** Review mode: show the correct answers, no events. */
  @property({ type: Boolean, reflect: true }) review = false;

  @state() private solved = false;
  @state() private wrong: Set<number> = new Set();
  @state() private picked: Set<number> = new Set();
  @state() private showErr = false;
  private i18n = new LocaleController(this);
  private timer?: number;

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; }
      .box { border: 1px solid var(--c-border); border-left: 4px solid var(--c-primary); border-radius: var(--radius-md); background: var(--c-surface); padding: var(--sp-5); }
      :host([solved]) .box { border-left-color: var(--c-green); }
      h4 { margin: 0 0 var(--sp-2); font-family: var(--font-display); font-size: var(--fs-md); color: var(--c-primary); display: flex; gap: var(--sp-2); align-items: center; }
      h4::before { content: ''; width: 0.55em; height: 0.55em; background: var(--c-accent); transform: rotate(45deg); flex: none; }
      .q { margin: 0 0 var(--sp-4); }
      .hint { font-size: var(--fs-sm); color: var(--c-text-muted); margin: -0.5rem 0 var(--sp-3); }
      .options { display: grid; gap: var(--sp-2); }
      button.opt {
        text-align: left; width: 100%; padding: 0.7em 1em; min-height: 48px; cursor: pointer;
        font: inherit; color: var(--c-text); background: var(--c-bg);
        border: 1.5px solid var(--c-border); border-radius: var(--radius-md);
        transition: border-color var(--dur) var(--ease), background var(--dur) var(--ease);
      }
      button.opt:hover:not(:disabled) { border-color: var(--c-primary); background: var(--c-primary-soft); }
      button.opt[aria-pressed='true'] { border-color: var(--c-primary); background: var(--c-primary-soft); }
      button.opt.correct { border-color: var(--c-green); background: var(--c-green-soft); }
      button.opt.wrong { border-color: var(--c-danger); background: var(--c-danger-soft); animation: shake 0.3s; }
      button.opt:disabled { cursor: default; }
      button.opt:focus-visible, .validate:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .validate {
        margin-top: var(--sp-3); min-height: 44px; padding: 0.5em 1.2em; border: 0; border-radius: var(--radius-md);
        background: var(--c-primary); color: var(--c-on-primary); font: inherit; font-weight: var(--fw-semibold); cursor: pointer;
      }
      .fb { margin: var(--sp-3) 0 0; padding: var(--sp-3) var(--sp-4); border-radius: var(--radius-md); font-size: var(--fs-sm); }
      .fb.ok { background: var(--c-green-soft); color: var(--c-green); }
      .fb.err { background: var(--c-danger-soft); color: var(--c-danger); }
      code { font-family: var(--font-mono); background: var(--c-surface-2); padding: 0.1em 0.35em; border-radius: 4px; font-size: 0.92em; }
      @keyframes shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
      @media (prefers-reduced-motion: reduce) { button.opt.wrong { animation: none; } }
    `,
  ];

  private get multi() {
    return this.data.options.filter((o) => o.correct).length > 1;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.timer);
  }

  private finish(correct: boolean) {
    if (correct) {
      this.solved = true;
      this.showErr = false;
      this.setAttribute('solved', '');
    } else {
      this.showErr = true;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        this.wrong = new Set();
        this.showErr = false;
      }, 1800);
    }
    if (!this.review) reportAttempt(this, correct);
  }

  private choose(i: number) {
    if (this.solved || this.review) return;
    if (this.multi) {
      const next = new Set(this.picked);
      next.has(i) ? next.delete(i) : next.add(i);
      this.picked = next;
      return;
    }
    if (this.data.options[i].correct) this.finish(true);
    else {
      this.wrong = new Set([i]);
      this.finish(false);
    }
  }

  private validate() {
    const correct = this.data.options.every((o, i) => o.correct === this.picked.has(i));
    if (!correct) this.wrong = new Set([...this.picked].filter((i) => !this.data.options[i].correct));
    this.finish(correct);
  }

  render() {
    void this.i18n;
    const d = this.data;
    const reveal = this.solved || this.review;
    return html`<div class="box" role="group" aria-label=${d.title.replace(/<[^>]+>/g, '') || 'Quiz'}>
      ${d.title ? html`<h4>${unsafeHTML(d.title)}</h4>` : nothing}
      <p class="q">${unsafeHTML(d.question)}</p>
      ${this.multi ? html`<p class="hint">${t('l.multiHint')}</p>` : nothing}
      <div class="options">
        ${d.options.map((o, i) => {
          const cls = reveal && o.correct ? 'correct' : this.wrong.has(i) ? 'wrong' : '';
          return html`<button class="opt ${cls}" type="button" ?disabled=${reveal}
            aria-pressed=${this.multi ? String(this.picked.has(i)) : nothing} @click=${() => this.choose(i)}>${unsafeHTML(o.html)}</button>`;
        })}
      </div>
      ${this.multi && !reveal
        ? html`<button class="validate" type="button" ?disabled=${this.picked.size === 0} @click=${this.validate}>${t('l.validate')} ✓</button>`
        : nothing}
      <div aria-live="polite">
        ${this.solved ? html`<p class="fb ok">${unsafeHTML(d.ok || t('l.correct'))}</p>` : nothing}
        ${this.showErr ? html`<p class="fb err">${unsafeHTML(d.err || t('l.tryAgain'))}</p>` : nothing}
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-quiz': WaioQuiz;
  }
}
