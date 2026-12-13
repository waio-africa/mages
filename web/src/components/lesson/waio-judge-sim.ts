import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { LocaleController, t } from '../../lib/i18n';
import { reset } from '../../styles/shared';
import { parseData } from './exercise';

interface JudgeTest {
  input: string;
  expected: string;
  actual: string;
  ms?: number;
}
interface JudgeData {
  title?: string;
  statement?: string;
  tests: JudgeTest[];
}

/** Animated simulation of an online judge running test cases (teaching aid, no real execution). */
@customElement('waio-judge-sim')
export class WaioJudgeSim extends LitElement {
  @property({ converter: (v) => parseData<JudgeData>(v, { tests: [] }) }) data!: JudgeData;
  /** Index of the test being run; -1 idle; tests.length = finished. */
  @state() private step = -1;
  private timer?: number;
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; }
      .box { border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); padding: var(--sp-5); }
      .problem { background: var(--c-surface-2); border-radius: var(--radius-sm); padding: var(--sp-3) var(--sp-4); margin-bottom: var(--sp-4); font-size: var(--fs-sm); }
      .problem strong { display: block; color: var(--c-accent-text); margin-bottom: 4px; }
      ol { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sp-2); }
      li { display: flex; gap: var(--sp-3); align-items: center; padding: var(--sp-3); border: 1px solid var(--c-border); border-radius: var(--radius-sm); font: 0.85rem var(--font-mono); }
      .st { width: 28px; height: 28px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--c-surface-2); font-weight: 700; }
      .st.pass { background: var(--c-green); color: var(--c-surface); }
      .st.fail { background: var(--c-danger); color: var(--c-surface); }
      .st.spin { border: 3px solid var(--c-surface-2); border-top-color: var(--c-accent); background: transparent; animation: spin 0.8s linear infinite; }
      .body { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .muted { color: var(--c-text-muted); }
      .exp { color: var(--c-green); }
      .act { color: var(--c-danger); }
      .ms { color: var(--c-text-muted); white-space: nowrap; }
      .row { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; margin-top: var(--sp-4); }
      button { min-height: 44px; padding: 0.5em 1.2em; border: 0; border-radius: var(--radius-md); background: var(--c-accent); color: var(--c-on-accent); font: inherit; font-weight: 600; cursor: pointer; }
      button:disabled { opacity: 0.6; }
      .sum { font-weight: 700; }
      .sum.ok { color: var(--c-green); }
      .sum.bad { color: var(--c-danger); }
      @keyframes spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .st.spin { animation: none; } }
    `,
  ];

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.timer);
  }

  private run() {
    clearTimeout(this.timer);
    this.step = 0;
    const tick = () => {
      if (this.step < this.data.tests.length) {
        this.timer = window.setTimeout(() => {
          this.step++;
          tick();
        }, 550);
      }
    };
    tick();
  }

  render() {
    void this.i18n;
    const tests = this.data.tests;
    const done = this.step >= tests.length;
    const passed = tests.filter((x) => x.expected === x.actual).length;
    return html`<div class="box">
      ${this.data.title || this.data.statement
        ? html`<div class="problem"><strong>${this.data.title}</strong>${this.data.statement ?? ''}</div>`
        : nothing}
      <ol>
        ${tests.map((x, i) => {
          const finished = this.step > i;
          const ok = x.expected === x.actual;
          const cls = finished ? (ok ? 'pass' : 'fail') : this.step === i ? 'spin' : '';
          return html`<li>
            <span class="st ${cls}" aria-hidden="true">${finished ? (ok ? '✓' : '✕') : this.step === i ? '' : i + 1}</span>
            <div class="body">
              <div class="muted">${t('l.input')}: ${x.input}</div>
              ${finished
                ? ok
                  ? html`<div class="exp">→ ${x.actual}</div>`
                  : html`<div><span class="exp">${t('l.expected')}: "${x.expected}"</span> · <span class="act">${t('l.got')}: "${x.actual}"</span></div>`
                : nothing}
            </div>
            <span class="ms">${finished && x.ms !== undefined ? `${x.ms} ms` : ''}</span>
          </li>`;
        })}
      </ol>
      <div class="row">
        <button type="button" ?disabled=${this.step >= 0 && !done} @click=${this.run}>▶ ${t('l.judgeRun')}</button>
        <span class="sum ${passed === tests.length ? 'ok' : 'bad'}" aria-live="polite">${done ? t('l.judgeSummary', { passed, total: tests.length }) : ''}</span>
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-judge-sim': WaioJudgeSim;
  }
}
