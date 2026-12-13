import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { LocaleController, t } from '../../lib/i18n';
import { runPython, stopPython, type PyEvent } from '../../lib/python';
import { reset } from '../../styles/shared';
import './waio-code-editor';
import type { WaioCodeEditor } from './waio-code-editor';

type Out = { kind: 'out' | 'err'; text: string } | { kind: 'img'; data: string };

/** Editable Python cell that runs in the browser (Pyodide, shared per page). */
@customElement('waio-python-runner')
export class WaioPythonRunner extends LitElement {
  @property() code = '';
  /** Seconds before a running program is stopped. */
  @property({ type: Number }) timeout = 30;

  @state() private running = false;
  @state() private phase = '';
  @state() private output: Out[] = [];
  @state() private ran = false;
  @query('waio-code-editor') private editor!: WaioCodeEditor;
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; }
      .frame { border-radius: var(--radius-md); overflow: hidden; border: 1px solid #2b2b2b; background: #18181c; }
      .bar { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; padding: 0.45rem 0.6rem 0.45rem 1rem; background: #202026; color: #bababa; font: 0.78rem var(--font-mono); }
      .bar .name { flex: 1; }
      button { min-height: 34px; padding: 0.25em 0.9em; border-radius: 6px; font: inherit; font-weight: 600; cursor: pointer; border: 1px solid #3f3f3f; background: transparent; color: #d5d5d5; }
      button.run { background: #d4d4d4; color: #0a0a0a; border-color: #d4d4d4; }
      button.run:hover { background: #ffffff; }
      button:hover { background: #2f2f2f; }
      button:disabled { opacity: 0.6; cursor: progress; }
      button:focus-visible { outline: 2px solid #d4d4d4; outline-offset: 1px; }
      .out { border-top: 1px solid #2b2b2b; background: #111114; color: #ecebe6; padding: var(--sp-3) var(--sp-4); font: 0.86rem/1.55 var(--font-mono); max-height: 420px; overflow: auto; }
      .label { color: #979797; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 4px; }
      pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
      .err { color: #f08a80; }
      .status { color: #d4d4d4; }
      img { max-width: 100%; background: #fff; border-radius: 6px; margin: 6px 0; }
    `,
  ];

  private async run() {
    if (this.running) return;
    this.running = true;
    this.ran = true;
    this.output = [];
    this.phase = '';
    const push = (o: Out) => (this.output = [...this.output, o]);
    const result = await runPython(
      this.editor.value,
      (e: PyEvent) => {
        if (e.type === 'status') this.phase = e.phase === 'loading' ? t('l.loadingPython') : e.phase === 'packages' ? t('l.loadingPackages', { pkgs: e.pkgs ?? '' }) : '';
        else if (e.type === 'stdout') push({ kind: 'out', text: e.text });
        else if (e.type === 'stderr') push({ kind: 'err', text: e.text });
        else if (e.type === 'image') push({ kind: 'img', data: e.data });
      },
      this.timeout * 1000,
    );
    if (!result.ok) {
      if (result.timedOut) push({ kind: 'err', text: t('l.timeout', { s: this.timeout }) });
      else if (result.error === 'worker-error') push({ kind: 'err', text: t('l.pythonError') });
      else if (result.error) push({ kind: 'err', text: cleanTraceback(result.error) });
    }
    this.phase = '';
    this.running = false;
  }

  private resetCode() {
    this.editor.value = this.code;
    this.output = [];
    this.ran = false;
  }

  render() {
    void this.i18n;
    return html`<div class="frame">
      <div class="bar">
        <span class="name">python</span>
        <button type="button" @click=${this.resetCode} ?disabled=${this.running}>${t('l.reset')}</button>
        ${this.running ? html`<button type="button" @click=${() => stopPython()}>■ ${t('l.stop')}</button>` : nothing}
        <button class="run" type="button" @click=${this.run} ?disabled=${this.running}>▶ ${this.running ? t('l.running') : t('l.run')}</button>
      </div>
      <waio-code-editor lang="python" label=${t('l.editorLabel')} .value=${this.code}></waio-code-editor>
      ${this.ran
        ? html`<div class="out" role="log" aria-live="polite">
            <div class="label">${t('l.output')}</div>
            ${this.phase ? html`<pre class="status">${this.phase}</pre>` : nothing}
            ${this.output.map((o) => (o.kind === 'img' ? html`<img alt="" src="data:image/png;base64,${o.data}" />` : html`<pre class=${o.kind === 'err' ? 'err' : ''}>${o.text}</pre>`))}
            ${!this.running && this.output.length === 0 ? html`<pre class="status">${t('l.noOutput')}</pre>` : nothing}
          </div>`
        : nothing}
    </div>`;
  }
}

/** Drops Pyodide's internal frames so students see only their own code's error. */
export function cleanTraceback(msg: string): string {
  const lines = msg.split('\n');
  const start = lines.findIndex((l) => l.includes('File "<exec>"'));
  if (start < 0) return msg.trim();
  return ['Traceback (most recent call last):', ...lines.slice(start).map((l) => l.replace('"<exec>"', '"main.py"'))].join('\n').trim();
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-python-runner': WaioPythonRunner;
  }
}
