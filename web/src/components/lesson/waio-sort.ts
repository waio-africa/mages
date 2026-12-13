import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { LocaleController, t } from '../../lib/i18n';
import { reset } from '../../styles/shared';
import { parseData, reportAttempt } from './exercise';

interface SortData {
  title: string;
  question: string;
  ok: string;
  err: string;
  buckets: string[];
  items: { html: string; bucket: number }[];
}

/**
 * Sorting exercise: put each item in the right box. Replaces the legacy
 * drag-and-drop game with tap-to-choose buttons (works on phones and with a keyboard).
 */
@customElement('waio-sort')
export class WaioSort extends LitElement {
  @property({ converter: (v) => parseData<SortData>(v, { title: '', question: '', ok: '', err: '', buckets: [], items: [] }) })
  data!: SortData;
  @property({ type: Boolean, reflect: true }) review = false;

  @state() private choice: (number | undefined)[] = [];
  @state() private checked = false;
  @state() private solved = false;
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; }
      .box { border: 1px solid var(--c-border); border-left: 4px solid var(--c-primary); border-radius: var(--radius-md); background: var(--c-surface); padding: var(--sp-5); }
      :host([solved]) .box { border-left-color: var(--c-green); }
      h4 { margin: 0 0 var(--sp-2); font-family: var(--font-display); font-size: var(--fs-md); color: var(--c-primary); }
      .q { margin: 0 0 var(--sp-4); }
      ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sp-2); }
      li { display: flex; flex-wrap: wrap; gap: var(--sp-2) var(--sp-3); align-items: center; justify-content: space-between; padding: var(--sp-3); border: 1.5px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-bg); }
      li.ok { border-color: var(--c-green); background: var(--c-green-soft); }
      li.bad { border-color: var(--c-danger); background: var(--c-danger-soft); }
      .choices { display: inline-flex; gap: 4px; flex-wrap: wrap; }
      .choices button { min-height: 40px; padding: 0.3em 0.9em; border: 1.5px solid var(--c-border); border-radius: var(--radius-pill); background: var(--c-surface); color: var(--c-text); font: inherit; font-size: var(--fs-sm); cursor: pointer; }
      .choices button[aria-pressed='true'] { background: var(--c-primary); border-color: var(--c-primary); color: var(--c-on-primary); }
      .choices button:focus-visible, .check:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
      .check { margin-top: var(--sp-4); min-height: 44px; padding: 0.5em 1.2em; border: 0; border-radius: var(--radius-md); background: var(--c-primary); color: var(--c-on-primary); font: inherit; font-weight: 600; cursor: pointer; }
      .check:disabled { opacity: 0.5; cursor: not-allowed; }
      .fb { margin: var(--sp-3) 0 0; padding: var(--sp-3) var(--sp-4); border-radius: var(--radius-md); font-size: var(--fs-sm); }
      .fb.ok { background: var(--c-green-soft); color: var(--c-green); }
      .fb.err { background: var(--c-danger-soft); color: var(--c-danger); }
    `,
  ];

  private pick(i: number, b: number) {
    if (this.solved || this.review) return;
    const next = [...this.choice];
    next[i] = b;
    this.choice = next;
    this.checked = false;
  }

  private check() {
    this.checked = true;
    const ok = this.data.items.every((it, i) => this.choice[i] === it.bucket);
    if (ok) {
      this.solved = true;
      this.setAttribute('solved', '');
    }
    if (!this.review) reportAttempt(this, ok);
  }

  render() {
    void this.i18n;
    const d = this.data;
    const reveal = this.review || this.solved;
    const complete = d.items.every((_, i) => this.choice[i] !== undefined);
    return html`<div class="box">
      ${d.title ? html`<h4>${unsafeHTML(d.title)}</h4>` : nothing}
      ${d.question ? html`<p class="q">${unsafeHTML(d.question)}</p>` : nothing}
      <ul>
        ${d.items.map((it, i) => {
          const chosen = reveal ? it.bucket : this.choice[i];
          const cls = reveal ? 'ok' : this.checked && chosen !== undefined ? (chosen === it.bucket ? 'ok' : 'bad') : '';
          return html`<li class=${cls}>
            <span>${unsafeHTML(it.html)}</span>
            <span class="choices" role="group">
              ${d.buckets.map((b, bi) => html`<button type="button" aria-pressed=${String(chosen === bi)} ?disabled=${reveal}
                @click=${() => this.pick(i, bi)}>${unsafeHTML(b)}</button>`)}
            </span>
          </li>`;
        })}
      </ul>
      ${reveal ? nothing : html`<button class="check" type="button" ?disabled=${!complete} @click=${this.check}>${t('l.check')} ✓</button>`}
      <div aria-live="polite">
        ${this.solved ? html`<p class="fb ok">${unsafeHTML(d.ok || t('l.correct'))}</p>` : nothing}
        ${this.checked && !this.solved ? html`<p class="fb err">${unsafeHTML(d.err || t('l.tryAgain'))}</p>` : nothing}
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-sort': WaioSort;
  }
}
