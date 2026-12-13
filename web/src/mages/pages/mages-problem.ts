import { css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { ApiError } from '../../lib/api';
import { getLocale, pick, t, type MessageKey } from '../../lib/i18n';
import { createLessonMarked } from '../../lib/lessons';
import { readPref, writePref } from '../../lib/storage';
import { forms, prose } from '../../styles/shared';
import { getProblem, getSession, getSubmission, href, mySubmissions, submitPrediction, submitSolution, type ProblemDetail, type Submission, type Verdict } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';
import '../../components/lesson/waio-code-editor';
import '../../components/lesson/waio-diagrams';
import '../../components/lesson/waio-math';
import type { WaioCodeEditor } from '../../components/lesson/waio-code-editor';

type Lang = 'cpp' | 'python';

const TEMPLATES: Record<Lang, string> = {
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // Read the input, solve, print the answer.

    return 0;
}
`,
  python: `import sys

def main():
    data = sys.stdin.read().split()
    # Read the input, solve, print the answer.

main()
`,
};

const TONE: Record<Verdict, string> = { AC: 'success', WA: 'danger', TLE: 'accent', RE: 'danger', CE: 'danger', IE: 'neutral', PENDING: 'neutral' };

/** Problem statement + editor + live judging. Drafts are kept per problem/language in localStorage. */
@customElement('mages-problem')
export class MagesProblem extends MagesPage {
  @property() problemId = '';
  /** Set inside a contest: submissions count for that contest. */
  @property() contestId = '';
  /** Contest time is over: reading only. */
  @property({ type: Boolean }) locked = false;
  /** Hide the "back to problems" link and title chrome (contest arena shows its own). */
  @property({ type: Boolean }) embedded = false;
  @state() private problem: ProblemDetail | null = null;
  @state() private codeLang: Lang = (readPref('mages-lang') as Lang) || 'cpp';
  @state() private current: Submission | null = null;
  @state() private history: Submission[] = [];
  @state() private busy = false;
  @state() private error = '';
  @state() private copiedStarter = false;
  @query('waio-code-editor') private editor?: WaioCodeEditor;
  private timer?: number;

  static styles = [
    ...MagesPage.styles,
    forms,
    prose,
    css`
      .wrap { max-width: 1320px; margin: 0 auto; padding: var(--sp-6) var(--gutter); display: grid; gap: var(--sp-6); }
      @media (min-width: 1100px) { .wrap { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; } .work { position: sticky; top: 120px; } }
      .back { font-size: var(--fs-sm); }
      h1 { font-size: var(--fs-2xl); margin: var(--sp-2) 0; }
      .meta { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; font-size: var(--fs-sm); color: var(--c-text-muted); margin-bottom: var(--sp-4); }
      .prose h3 { font-size: var(--fs-lg); margin: var(--sp-5) 0 var(--sp-2); }
      .samples { display: grid; gap: var(--sp-3); }
      .sample { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sp-2); }
      .sample pre { margin: 0; background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: var(--sp-3); font: 0.88rem/1.5 var(--font-mono); overflow-x: auto; white-space: pre-wrap; }
      .sample .label { font-size: var(--fs-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--c-text-muted); margin-bottom: 4px; }
      table.st { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
      table.st td, table.st th { border-bottom: 1px solid var(--c-border); padding: var(--sp-2) var(--sp-3); text-align: left; }
      .work { display: grid; gap: var(--sp-4); }
      .editor { border: 1px solid #2b2b2b; border-radius: var(--radius-md); overflow: hidden; }
      .bar { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; padding: var(--sp-2) var(--sp-3); background: #202026; color: #d5d5d5; }
      .bar select { width: auto; min-height: 36px; background: #18181c; color: #ecebe6; border-color: #3f3f3f; }
      .bar .spacer { flex: 1; }
      waio-code-editor { --editor-min: 380px; }
      .result { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: var(--sp-4); }
      .result h3 { margin: 0 0 var(--sp-3); font-size: var(--fs-lg); display: flex; gap: var(--sp-3); align-items: center; flex-wrap: wrap; }
      .subtask { margin-bottom: var(--sp-3); }
      .subtask-head { display: flex; justify-content: space-between; gap: var(--sp-3); font-weight: 600; font-size: var(--fs-sm); margin-bottom: 6px; }
      .dots { display: flex; flex-wrap: wrap; gap: 6px; }
      .dot { min-width: 34px; height: 30px; padding: 0 6px; border-radius: 6px; display: grid; place-items: center; font: 600 0.72rem var(--font-mono); }
      .dot.AC { background: var(--c-green-soft); color: var(--c-green); }
      .dot.WA, .dot.RE, .dot.CE { background: var(--c-danger-soft); color: var(--c-danger); }
      .dot.TLE { background: var(--c-accent-soft); color: var(--c-accent-text); }
      .dot.PENDING, .dot.IE { background: var(--c-surface-2); color: var(--c-text-muted); }
      pre.co { background: #111114; color: #f08a80; padding: var(--sp-3); border-radius: var(--radius-sm); overflow-x: auto; font: 0.82rem/1.5 var(--font-mono); max-height: 260px; }
      .history table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
      .history td { padding: var(--sp-2); border-bottom: 1px solid var(--c-border); }
      .sample-out { margin-top: var(--sp-2); font-size: var(--fs-sm); }
      .sample-out pre { background: var(--c-surface-2); padding: var(--sp-2) var(--sp-3); border-radius: var(--radius-sm); font: 0.85rem var(--font-mono); white-space: pre-wrap; margin: 4px 0 0; }
      .ai-launch {
        display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center;
        padding: var(--sp-3) var(--sp-4); margin: 0 0 var(--sp-4);
        background: var(--c-primary-soft); border: 1px solid color-mix(in srgb, var(--c-primary) 22%, var(--c-border));
        border-radius: var(--radius-md);
      }
    `,
  ];

  protected pageTitle() {
    return this.problem ? pick(this.problem.title) : t('p.title');
  }

  connectedCallback() {
    super.connectedCallback();
    getProblem(this.problemId)
      .then((p) => (this.problem = p))
      .catch((e) => (this.error = e instanceof ApiError && e.status === 404 ? t('page.404title') : t('m.offline')));
    if (getSession()?.user.role === 'student') this.loadHistory();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.timer);
  }

  private draftKey(lang: Lang = this.codeLang) {
    return `mages-draft:${this.contestId ? `${this.contestId}:` : ''}${this.problemId}:${lang}`;
  }

  private initialCode(lang: Lang) {
    return readPref(this.draftKey(lang)) || TEMPLATES[lang];
  }

  private async loadHistory() {
    try {
      this.history = await mySubmissions(this.problemId, this.contestId || undefined);
    } catch {
      /* non-blocking */
    }
  }

  private setLang(lang: Lang) {
    if (this.editor) writePref(this.draftKey(), this.editor.value);
    this.codeLang = lang;
    writePref('mages-lang', lang);
    if (this.editor) this.editor.value = this.initialCode(lang);
  }

  private async submit() {
    if (!this.editor || this.busy) return;
    const code = this.editor.value;
    writePref(this.draftKey(), code);
    this.busy = true;
    this.error = '';
    this.current = null; // never show the previous verdict while the new one is judged
    try {
      const { id } = await submitSolution(this.problemId, this.codeLang, code, this.contestId || undefined);
      this.poll(id, 0);
    } catch (e) {
      this.error = e instanceof ApiError ? e.message : t('m.offline');
      this.busy = false;
    }
  }

  private async poll(id: string, n: number) {
    try {
      this.current = await getSubmission(id);
    } catch {
      /* transient: keep polling */
    }
    if (this.current?.status === 'judging' && n < 120) {
      this.timer = window.setTimeout(() => this.poll(id, n + 1), n < 10 ? 1000 : 2500);
    } else {
      this.busy = false;
      this.loadHistory();
      this.dispatchEvent(new CustomEvent('submission-done', { bubbles: true, composed: true }));
    }
  }

  private async submitPred(e: SubmitEvent) {
    e.preventDefault();
    if (this.busy) return;
    const form = e.target as HTMLFormElement;
    const input = form.querySelector('input[type="file"]') as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    this.busy = true;
    this.error = '';
    this.current = null;
    try {
      this.current = await submitPrediction(this.problemId, file, this.contestId || undefined);
      form.reset();
      await this.loadHistory();
      this.dispatchEvent(new CustomEvent('submission-done', { bubbles: true, composed: true }));
    } catch (err) {
      this.error = err instanceof ApiError ? err.message : t('m.offline');
    } finally {
      this.busy = false;
    }
  }

  private colabHref(p: ProblemDetail): string {
    const raw = (p.colab_url || '').trim();
    if (raw) {
      const gh = raw.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/(.+\.ipynb)$/);
      return gh ? `https://colab.research.google.com/github/${gh[1]}/blob/${gh[2]}` : raw;
    }
    return 'https://colab.research.google.com/#create=true';
  }

  private async copyAiStarter(p: ProblemDetail) {
    const idCol = p.id_column ?? 'id';
    const targetCol = p.target_column ?? 'prediction';
    const dsLine = p.dataset_url ? `# Dataset: ${p.dataset_url}\n` : '';
    const snippet = `${dsLine}import pandas as pd\n\n# 1. Load your dataset and train your model\n# 2. Build predictions matching (${idCol}, ${targetCol})\nsub = pd.DataFrame({\n    "${idCol}": [1, 2],\n    "${targetCol}": [0, 1],\n})\nsub.to_csv("submission.csv", index=False)\nprint("Saved submission.csv — upload it to Mages!")\n`;
    try {
      await navigator.clipboard.writeText(snippet);
      this.copiedStarter = true;
      setTimeout(() => (this.copiedStarter = false), 2500);
    } catch {
      /* clipboard blocked */
    }
  }

  private async show(id: string) {
    this.current = await getSubmission(id);
  }

  private renderResult(s: Submission) {
    const done = s.tests.filter((x) => x.verdict !== 'PENDING').length;
    const v = s.verdict ?? 'PENDING';
    return html`<section class="result" aria-live="polite">
      <h3>
        ${t('p.result')}
        ${s.status === 'judging'
          ? html`<waio-badge>${t('p.judging', { done, total: s.tests.length })}</waio-badge>`
          : s.status === 'error'
            ? html`<waio-badge tone="danger">${t('p.v.IE')}</waio-badge>`
            : html`<waio-badge tone=${TONE[v]}>${t(`p.v.${v}` as MessageKey)}</waio-badge>
                <waio-badge tone=${s.score === s.max_score ? 'gold' : 'primary'}>${t('p.score', { score: s.score ?? 0, max: s.max_score })}</waio-badge>`}
      </h3>
      ${s.status === 'error' ? html`<p class="msg err">${t('p.judgeError')}</p>` : nothing}
      ${s.kind === 'prediction' && s.message ? html`<p class="msg ${s.verdict === 'AC' ? 'ok' : 'info'}">${s.message}${s.rows_evaluated ? ` · ${s.rows_evaluated} rows` : ''}</p>` : nothing}
      ${s.compile_output ? html`<p><strong>${t('p.compileError')}</strong></p><pre class="co">${s.compile_output}</pre>` : nothing}
      ${(this.problem?.subtasks ?? []).map((st, si) => {
        const tests = s.tests.filter((x) => x.subtask === si);
        const res = s.subtasks?.[si];
        return html`<div class="subtask">
          <div class="subtask-head">
            <span>${st.samples ? t('p.examples') : `${t('p.subtask')} ${si} · ${pick(st.description as never) ?? ''}`}</span>
            <span>${st.samples ? '' : res ? `${res.earned}/${st.points}` : `–/${st.points}`}</span>
          </div>
          <div class="dots">
            ${tests.map((x, i) => html`<span class="dot ${x.verdict}" title="${t(`p.v.${x.verdict}` as MessageKey)}${x.time_ms !== undefined && x.time_ms !== null ? ` · ${x.time_ms} ms` : ''}">${x.verdict === 'PENDING' ? i + 1 : x.verdict}</span>`)}
          </div>
          ${st.samples
            ? tests.filter((x) => x.stdout !== undefined && x.stdout !== null && x.verdict !== 'AC').map(
                (x) => html`<div class="sample-out"><span class="hint">${t('p.yourOutput')} (${t('p.sample')} ${x.name}):</span><pre>${x.stdout || '∅'}</pre></div>`,
              )
            : nothing}
        </div>`;
      })}
    </section>`;
  }

  render() {
    if (this.error && !this.problem) return html`<div class="wrap"><p class="msg err">${this.error}</p><a href=${href('problems')}>← ${t('p.title')}</a></div>`;
    const p = this.problem;
    if (!p) return html`<div class="wrap"><p class="muted">${t('m.loading')}</p></div>`;
    const statement = p.statements[getLocale()] ?? p.statements.en;
    const isStudent = getSession()?.user.role === 'student';
    return html`<div class="wrap">
      <article>
        ${this.embedded ? nothing : html`<a class="back" href=${href('problems')}>← ${t('p.title')}</a>`}
        <h1>${pick(p.title)}</h1>
        <div class="meta">
          <waio-badge tone=${p.difficulty === 1 ? 'success' : 'accent'}>${t(`p.diff.${p.difficulty}` as MessageKey)}</waio-badge>
          ${p.kind === 'prediction'
            ? html`<waio-badge tone="primary">AI · ${p.metric ?? 'accuracy'}</waio-badge>`
            : html`<span>${t('p.limits', { time: p.time_limit_ms / 1000, mem: p.memory_mb })} · ${t('p.pyNote')}</span>`}
        </div>
        ${p.kind === 'prediction'
          ? html`<div class="ai-launch">
              ${p.dataset_url ? html`<a class="btn accent sm" href=${p.dataset_url} target="_blank" rel="noopener">${t('p.openDataset')} ↗</a>` : nothing}
              <a class="btn secondary sm" href=${this.colabHref(p)} target="_blank" rel="noopener">Open in Google Colab ↗</a>
              <a class="btn secondary sm" href=${p.kaggle_url || 'https://www.kaggle.com/code'} target="_blank" rel="noopener">Open in Kaggle ↗</a>
              <button class="btn ghost sm" type="button" @click=${() => this.copyAiStarter(p)}>
                ${this.copiedStarter ? '✓ Copied starter snippet' : 'Copy Colab starter'}
              </button>
            </div>`
          : nothing}
        <div class="prose">${unsafeHTML(createLessonMarked().parse(statement, { async: false }) as string)}</div>
        ${p.kind === 'prediction'
          ? html`${p.sample_submission
              ? html`<div class="prose"><h3>${t('p.sampleFormat')}</h3></div><pre class="co" style="background:var(--c-surface-2);color:var(--c-text)">${p.sample_submission}</pre>`
              : nothing}`
          : html`
              <div class="prose"><h3>${t('p.examples')}</h3></div>
              <div class="samples">
                ${p.samples.map(
                  (s) => html`<div class="sample">
                    <div><div class="label">${t('p.input')}</div><pre>${s.input}</pre></div>
                    <div><div class="label">${t('p.output')}</div><pre>${s.output}</pre></div>
                  </div>`,
                )}
              </div>
              <div class="prose"><h3>${t('p.subtasks')}</h3></div>
              <table class="st">
                ${p.subtasks.filter((s) => !s.samples).map(
                  (s, i) => html`<tr><td>${i + 1}</td><td>${pick(s.description as never)}</td><td>${t('p.points', { n: s.points })}</td></tr>`,
                )}
              </table>
            `}
      </article>

      <div class="work">
        ${p.kind === 'prediction'
          ? html`<form class="panel stack-form" @submit=${this.submitPred}>
              <h3 style="margin:0;font-size:var(--fs-lg)">${t('p.submitPred')}</h3>
              <p class="hint" style="margin:0">${t('m.studio.metric')}: <strong>${p.metric ?? 'accuracy'}</strong> · columns: <code>${p.id_column ?? 'id'}</code>, <code>${p.target_column ?? 'prediction'}</code></p>
              ${isStudent && !this.locked
                ? html`<input type="file" name="file" accept=".csv,.json,text/csv,application/json" required />
                    <button class="btn accent block" type="submit" ?disabled=${this.busy}>${this.busy ? t('m.loading') : `${t('p.submit')} ▶`}</button>`
                : nothing}
            </form>`
          : html`<div class="editor">
              <div class="bar">
                <label>${t('p.language')}
                  <select @change=${(e: Event) => this.setLang((e.target as HTMLSelectElement).value as Lang)}>
                    <option value="cpp" ?selected=${this.codeLang === 'cpp'}>C++17</option>
                    <option value="python" ?selected=${this.codeLang === 'python'}>Python 3</option>
                  </select></label>
                <span class="spacer"></span>
                ${isStudent && !this.locked ? html`<button class="btn accent sm" type="button" ?disabled=${this.busy} @click=${this.submit}>${this.busy ? t('m.loading') : `${t('p.submit')} ▶`}</button>` : nothing}
              </div>
              <div @input=${(e: CustomEvent<string>) => typeof e.detail === 'string' && writePref(this.draftKey(), e.detail)}>
                ${keyedEditor(this.codeLang, this.initialCode(this.codeLang))}
              </div>
            </div>`}
        ${this.error ? html`<p class="msg err" role="alert">${this.error}</p>` : nothing}
        ${this.current ? this.renderResult(this.current) : nothing}
        ${isStudent
          ? html`<section class="history">
              <h3 style="font-size: var(--fs-lg)">${t('p.history')}</h3>
              ${this.history.length === 0
                ? html`<p class="muted">${t('p.noHistory')}</p>`
                : html`<table>${this.history.map(
                    (s) => html`<tr>
                      <td>${new Date(s.created_at).toLocaleString(getLocale())}</td>
                      <td>${s.kind === 'prediction' ? 'CSV/JSON' : s.language === 'cpp' ? 'C++' : 'Python'}</td>
                      <td><waio-badge tone=${TONE[s.verdict ?? 'PENDING']}>${t(`p.v.${s.verdict ?? 'PENDING'}` as MessageKey)}</waio-badge></td>
                      <td>${s.score ?? '–'}/${s.max_score}</td>
                      <td><button class="btn ghost sm" type="button" @click=${() => this.show(s.id)}>${t('p.result')}</button>
                        ${s.kind !== 'prediction'
                          ? html`<button class="btn ghost sm" type="button" @click=${async () => {
                              const full = await getSubmission(s.id);
                              if (full.code && this.editor && full.language) {
                                this.codeLang = full.language;
                                await this.updateComplete;
                                this.editor.value = full.code;
                              }
                            }}>${t('p.loadCode')}</button>`
                          : nothing}</td>
                    </tr>`,
                  )}</table>`}
            </section>`
          : nothing}
      </div>
    </div>`;
  }
}

/** Re-creates the editor when switching language (different syntax mode). */
function keyedEditor(lang: Lang, code: string) {
  return keyed(lang, html`<waio-code-editor lang=${lang} label="Solution" .value=${code}></waio-code-editor>`);
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-problem': MagesProblem;
  }
}
