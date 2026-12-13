import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, queryAll, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { LocaleController, t } from '../../lib/i18n';
import { reset } from '../../styles/shared';
import { parseData, reportAttempt } from './exercise';

interface FillData {
  lang: string;
  question: string;
  ok: string;
  err: string;
  /** Code where [[answer|alternative]] marks a blank. */
  code: string;
}

type Part = { text: string } | { answers: string[] };

export function splitBlanks(code: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const m of code.matchAll(/\[\[([^\]]+)\]\]/g)) {
    if (m.index! > last) parts.push({ text: code.slice(last, m.index) });
    parts.push({ answers: m[1].split('|').map((a) => a.trim()) });
    last = m.index! + m[0].length;
  }
  if (last < code.length) parts.push({ text: code.slice(last) });
  return parts;
}

export const matches = (value: string, answers: string[]) =>
  answers.some((a) => a.replace(/\s+/g, '').toLowerCase() === value.replace(/\s+/g, '').toLowerCase());

/** Code with blanks to complete, checked on "Check". */
@customElement('waio-fill')
export class WaioFill extends LitElement {
  @property({ converter: (v) => parseData<FillData>(v, { lang: 'text', question: '', ok: '', err: '', code: '' }) })
  data!: FillData;
  @property({ type: Boolean, reflect: true }) review = false;

  @state() private result: boolean[] | null = null;
  @state() private solved = false;
  @queryAll('input') private inputs!: NodeListOf<HTMLInputElement>;
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; }
      .box { border: 1px solid var(--c-border); border-left: 4px solid var(--c-primary); border-radius: var(--radius-md); background: var(--c-surface); padding: var(--sp-5); }
      :host([solved]) .box { border-left-color: var(--c-green); }
      .q { margin: 0 0 var(--sp-3); }
      pre {
        margin: 0; padding: var(--sp-4); overflow-x: auto; border-radius: var(--radius-md);
        background: var(--code-bg, #18181c); color: #ecebe6; font: 0.92rem/1.9 var(--font-mono);
      }
      input {
        font: inherit; color: inherit; width: var(--w); min-width: 3ch; padding: 0 0.3em; margin: 0 1px;
        background: rgb(255 255 255 / 0.08); border: 0; border-bottom: 2px solid #d4d4d4; border-radius: 3px 3px 0 0;
      }
      input:focus-visible { outline: 2px solid #d4d4d4; outline-offset: 1px; }
      input.ok { border-bottom-color: #e5e5e5; background: rgb(92 192 143 / 0.18); }
      input.bad { border-bottom-color: #f08a80; background: rgb(240 138 128 / 0.18); }
      button {
        margin-top: var(--sp-3); min-height: 44px; padding: 0.5em 1.2em; border: 0; border-radius: var(--radius-md);
        background: var(--c-primary); color: var(--c-on-primary); font: inherit; font-weight: var(--fw-semibold); cursor: pointer;
      }
      button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .fb { margin: var(--sp-3) 0 0; padding: var(--sp-3) var(--sp-4); border-radius: var(--radius-md); font-size: var(--fs-sm); }
      .fb.ok { background: var(--c-green-soft); color: var(--c-green); }
      .fb.err { background: var(--c-danger-soft); color: var(--c-danger); }
    `,
  ];

  private check() {
    const blanks = splitBlanks(this.data.code).filter((p): p is { answers: string[] } => 'answers' in p);
    const res = [...this.inputs].map((inp, i) => matches(inp.value, blanks[i].answers));
    this.result = res;
    const ok = res.every(Boolean);
    if (ok) {
      this.solved = true;
      this.setAttribute('solved', '');
    }
    if (!this.review) reportAttempt(this, ok);
  }

  render() {
    void this.i18n;
    let b = -1;
    const parts = splitBlanks(this.data.code);
    const reveal = this.review;
    return html`<div class="box">
      ${this.data.question ? html`<p class="q">${unsafeHTML(this.data.question)}</p>` : nothing}
      <pre><code>${parts.map((p) => {
        if ('text' in p) return p.text;
        b++;
        const state = this.result?.[b];
        const w = Math.max(...p.answers.map((a) => a.length), 3) + 2;
        return html`<input aria-label="blank ${b + 1}" style="--w:${w}ch" autocomplete="off" autocapitalize="off" spellcheck="false"
          class=${state === undefined ? '' : state ? 'ok' : 'bad'} .value=${reveal ? p.answers[0] : ''}
          ?readonly=${this.solved || reveal} @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && this.check()} />`;
      })}</code></pre>
      ${this.solved || reveal ? nothing : html`<button type="button" @click=${this.check}>${t('l.check')} ✓</button>`}
      <div aria-live="polite">
        ${this.result
          ? this.solved
            ? html`<p class="fb ok">${unsafeHTML(this.data.ok || t('l.correct'))}</p>`
            : html`<p class="fb err">${unsafeHTML(this.data.err || t('l.tryAgain'))}</p>`
          : nothing}
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-fill': WaioFill;
  }
}
