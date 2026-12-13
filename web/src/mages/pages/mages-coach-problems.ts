import { LitElement, css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { LocaleController, pick, t, type MessageKey } from '../../lib/i18n';
import { forms, magesMinimal, shared } from '../../styles/shared';
import { api, apiUpload, type ProblemSummary } from '../session';
import '../../components/waio-badge';

@customElement('mages-coach-problems')
export class MagesCoachProblems extends LitElement {
  @state() private problems: ProblemSummary[] = [];
  @state() private kind: 'code' | 'prediction' = 'prediction';
  @state() private groundTruthCsv = '';
  @state() private sampleSubCsv = '';
  @state() private msg: { ok: boolean; text: string } | null = null;
  @state() private busy = false;
  private i18n = new LocaleController(this);

  static styles = [
    ...shared,
    forms,
    css`
      .layout { display: grid; gap: var(--sp-5); align-items: start; }
      @media (min-width: 1040px) { .layout { grid-template-columns: minmax(0, 460px) minmax(0, 1fr); } }
      .row { display: flex; flex-wrap: wrap; gap: var(--sp-2) var(--sp-3); align-items: center; padding: var(--sp-3) var(--sp-4); margin-bottom: var(--sp-2); }
      .row strong { flex: 1 1 200px; min-width: 0; }
      textarea { font-family: var(--font-mono); font-size: 13.5px; }
      .head-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
      .file-pill { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--c-primary); font-weight: 600; cursor: pointer; }
      .file-pill input { display: none; }
      details.guide { border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: 12px 14px; background: var(--c-surface-2); font-size: 13px; }
      details.guide summary { cursor: pointer; font-weight: 600; color: var(--c-text); }
      details.guide pre {
        margin: 8px 0 0; padding: 10px 12px; border-radius: 8px; background: var(--c-surface);
        border: 1px solid var(--c-border); font-size: 12px; line-height: 1.45; overflow-x: auto;
      }
      details.guide p { margin: 8px 0 4px; color: var(--c-text-muted); line-height: 1.45; }
    `,
    magesMinimal,
  ];

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  private async load() {
    this.problems = await api<ProblemSummary[]>('/coach/problems').catch(() => []);
  }

  private async createForm(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const fd = new FormData(form);
    this.busy = true;
    this.msg = null;
    try {
      const base: Record<string, unknown> = {
        id: String(fd.get('id') ?? '').trim().toLowerCase(),
        title: { en: String(fd.get('title_en') ?? ''), fr: String(fd.get('title_fr') || fd.get('title_en') || '') },
        difficulty: Number(fd.get('difficulty') || 1),
        statements: { en: String(fd.get('statement_en') ?? '') },
        kind: this.kind,
        visibility: String(fd.get('visibility') ?? 'country'),
      };
      if (this.kind === 'prediction') {
        Object.assign(base, {
          dataset_url: String(fd.get('dataset_url') ?? '').trim() || null,
          colab_url: String(fd.get('colab_url') ?? '').trim() || null,
          kaggle_url: String(fd.get('kaggle_url') ?? '').trim() || null,
          metric: String(fd.get('metric') ?? 'accuracy'),
          sample_submission: String(fd.get('sample_submission') ?? ''),
          ground_truth_csv: String(fd.get('ground_truth_csv') ?? ''),
        });
      } else {
        base.subtasks = [
          {
            points: 0,
            group: 'samples',
            samples: true,
            description: { en: 'Sample' },
            tests: [{ name: '01', input: String(fd.get('sample_in') ?? ''), output: String(fd.get('sample_out') ?? '') }],
          },
          {
            points: 100,
            group: 'main',
            samples: false,
            description: { en: 'Main tests' },
            tests: [{ name: '01', input: String(fd.get('test_in') ?? ''), output: String(fd.get('test_out') ?? '') }],
          },
        ];
      }
      await api('/coach/problems', { body: base });
      this.msg = { ok: true, text: `✓ ${base.id}` };
      form.reset();
      this.groundTruthCsv = '';
      this.sampleSubCsv = '';
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    } finally {
      this.busy = false;
    }
  }

  private async uploadZip(e: SubmitEvent) {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    this.busy = true;
    this.msg = null;
    try {
      const p = await apiUpload<ProblemSummary>('/coach/problems/upload-zip', new FormData(form));
      this.msg = { ok: true, text: `✓ ${p.id}` };
      form.reset();
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    } finally {
      this.busy = false;
    }
  }

  private async loadCsvFile(e: Event, target: 'truth' | 'sample') {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (target === 'truth') this.groundTruthCsv = text;
    else this.sampleSubCsv = text;
    input.value = '';
    this.msg = { ok: true, text: `Loaded ${file.name} (${text.trim().split(/\r?\n/).length} lines)` };
  }

  private prefillExample(kind: 'prediction' | 'code') {
    this.kind = kind;
    this.updateComplete.then(() => {
      const form = this.renderRoot.querySelector<HTMLFormElement>('form.create-problem');
      if (!form) return;
      const set = (name: string, val: string) => {
        const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
        if (el) el.value = val;
      };
      if (kind === 'prediction') {
        set('id', 'ai-crop-health');
        set('title_en', 'Sahel Crop Health Classification');
        set('title_fr', 'Classification de la santé des cultures');
        set('statement_en', 'Predict whether each satellite field plot is `healthy`, `stressed`, or `diseased`.\n\n1. Open the starter notebook in **Google Colab** or **Kaggle**.\n2. Train your model and export `submission.csv` with columns `id,prediction`.\n3. Upload `submission.csv` below for instant Macro F1 scoring.');
        set('dataset_url', 'https://huggingface.co/datasets/waio/sahel-crop-demo');
        set('colab_url', 'https://colab.research.google.com/');
        set('kaggle_url', 'https://www.kaggle.com/code');
        set('metric', 'f1_macro');
        this.sampleSubCsv = 'id,prediction\n1,healthy\n2,stressed\n3,diseased\n';
        this.groundTruthCsv = 'id,prediction\n1,healthy\n2,stressed\n3,diseased\n4,healthy\n';
      } else {
        set('id', 'algo-harvest-sum');
        set('title_en', 'Harvest Total');
        set('title_fr', 'Total de la récolte');
        set('statement_en', 'Given $N$ integers representing grain sacks harvested per village, output their total sum.\n\n**Input**: First line $N$, second line $N$ space-separated integers.\n**Output**: Single integer sum.');
        set('sample_in', '3\n10 20 15\n');
        set('sample_out', '45\n');
        set('test_in', '5\n100 200 300 400 500\n');
        set('test_out', '1500\n');
      }
      this.msg = { ok: true, text: `Loaded ${kind === 'prediction' ? 'AI prediction' : 'Informatics code'} starter example.` };
    });
  }

  private async deleteItem(p: ProblemSummary) {
    if (!confirm(`${t('m.coach.delete')} ${p.id}?`)) return;
    try {
      await api(`/coach/problems/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  render() {
    void this.i18n;
    return html`<div class="layout">
      <div class="stack-form">
        <form class="panel stack-form create-problem" @submit=${this.createForm}>
          <div class="head-row">
            <h2 style="font-size: var(--fs-lg); margin: 0">${t('m.studio.newProblem')}</h2>
            <div style="display:flex;gap:6px">
              <button class="btn sm ghost" type="button" @click=${() => this.prefillExample('prediction')}>Example: AI</button>
              <button class="btn sm ghost" type="button" @click=${() => this.prefillExample('code')}>Example: Code</button>
            </div>
          </div>
          <div class="two">
            <label><span class="field-label">ID (slug)</span><input type="text" name="id" required pattern="[a-z0-9][a-z0-9-]+" placeholder="ml-crop-cls" /></label>
            <label><span class="field-label">Kind</span>
              <select .value=${this.kind} @change=${(e: Event) => (this.kind = (e.target as HTMLSelectElement).value as 'code' | 'prediction')}>
                <option value="prediction">${t('m.studio.kindPrediction')}</option>
                <option value="code">${t('m.studio.kindCode')}</option>
              </select></label>
          </div>
          <div class="two">
            <label><span class="field-label">${t('a.titleEn')}</span><input type="text" name="title_en" required /></label>
            <label><span class="field-label">${t('a.titleFr')}</span><input type="text" name="title_fr" /></label>
          </div>
          <label><span class="field-label">Statement (Markdown, EN)</span><textarea name="statement_en" rows="4" required></textarea></label>
          ${this.kind === 'prediction'
            ? html`
                <label><span class="field-label">${t('m.studio.datasetUrl')}</span><input type="url" name="dataset_url" placeholder="https://huggingface.co/datasets/..." /></label>
                <div class="two">
                  <label><span class="field-label">Google Colab starter (optional)</span><input type="url" name="colab_url" placeholder="https://colab.research.google.com/..." /></label>
                  <label><span class="field-label">Kaggle notebook (optional)</span><input type="url" name="kaggle_url" placeholder="https://www.kaggle.com/code/..." /></label>
                </div>
                <label><span class="field-label">${t('m.studio.metric')}</span>
                  <select name="metric">
                    <option value="accuracy">accuracy</option>
                    <option value="f1_macro">f1_macro</option>
                    <option value="f1_binary">f1_binary</option>
                    <option value="rmse">rmse</option>
                    <option value="mae">mae</option>
                    <option value="exact_match">exact_match</option>
                  </select></label>
                <label>
                  <div class="head-row">
                    <span class="field-label">${t('m.studio.sampleSub')}</span>
                    <label class="file-pill">Load .csv <input type="file" accept=".csv,text/csv" @change=${(e: Event) => this.loadCsvFile(e, 'sample')} /></label>
                  </div>
                  <textarea name="sample_submission" rows="2" .value=${this.sampleSubCsv}
                    @input=${(e: Event) => (this.sampleSubCsv = (e.target as HTMLTextAreaElement).value)}
                    placeholder="id,prediction&#10;1,cat"></textarea></label>
                <label>
                  <div class="head-row">
                    <span class="field-label">${t('m.studio.groundTruth')}</span>
                    <label class="file-pill">Load ground_truth.csv <input type="file" accept=".csv,text/csv" @change=${(e: Event) => this.loadCsvFile(e, 'truth')} /></label>
                  </div>
                  <textarea name="ground_truth_csv" rows="4" required .value=${this.groundTruthCsv}
                    @input=${(e: Event) => (this.groundTruthCsv = (e.target as HTMLTextAreaElement).value)}
                    placeholder="id,prediction&#10;1,cat&#10;2,dog"></textarea></label>
              `
            : html`
                <div class="two">
                  <label><span class="field-label">Sample Input</span><textarea name="sample_in" rows="2" required></textarea></label>
                  <label><span class="field-label">Sample Output</span><textarea name="sample_out" rows="2" required></textarea></label>
                </div>
                <div class="two">
                  <label><span class="field-label">Hidden Test Input</span><textarea name="test_in" rows="2" required></textarea></label>
                  <label><span class="field-label">Hidden Test Output</span><textarea name="test_out" rows="2" required></textarea></label>
                </div>
              `}
          <label><span class="field-label">${t('m.studio.shareGlobal')}</span>
            <select name="visibility">
              <option value="country">${t('m.studio.vis.country')}</option>
              <option value="pending_global">${t('m.studio.shareGlobal')}</option>
            </select></label>
          <button class="btn accent block" type="submit" ?disabled=${this.busy}>${t('m.coach.save')}</button>
        </form>

        <form class="panel stack-form" @submit=${this.uploadZip}>
          <h3 style="font-size: var(--fs-md); margin: 0">${t('m.studio.uploadZip')}</h3>
          <details class="guide">
            <summary>Guide: How to package a Judge Test-Cases ZIP or AI Ground-Truth ZIP</summary>
            <p><strong>Informatics (Code Judge) ZIP layout:</strong></p>
            <pre>my-problem.zip
├── problem.json          # id, title, kind:"code", time_limit_ms, subtasks
├── statement.en.md       # Markdown statement (+ optional statement.fr.md)
└── tests/
    ├── samples/01.in, 01.out
    └── main/01.in, 01.out, 02.in, 02.out</pre>
            <p><strong>AI Prediction (Ground-Truth) ZIP layout:</strong></p>
            <pre>my-ai-task.zip
├── problem.json          # kind:"prediction", metric:"f1_macro", dataset_url, colab_url
├── statement.en.md
├── sample_submission.csv # optional template shown to students
└── ground_truth.csv      # private answer key (columns: id,prediction)</pre>
            <p><strong>Minimal <code>problem.json</code> (Informatics):</strong></p>
            <pre>{
  "id": "harvest-sum",
  "kind": "code",
  "title": { "en": "Harvest Sum" },
  "time_limit_ms": 1000,
  "subtasks": [
    { "points": 0, "tests": "samples", "samples": true },
    { "points": 100, "tests": "main" }
  ]
}</pre>
          </details>
          <input type="file" name="file" accept=".zip" required />
          <button class="btn secondary block" type="submit" ?disabled=${this.busy}>${t('m.studio.uploadZip')}</button>
        </form>
        ${this.msg ? html`<p class="msg ${this.msg.ok ? 'ok' : 'err'}" role="status">${this.msg.text}</p>` : nothing}
      </div>

      <section>
        ${this.problems.length === 0
          ? html`<p class="msg info">${t('m.studio.newProblem')}</p>`
          : this.problems.map((p) => html`<div class="row">
              <strong>${pick(p.title)} <small class="muted">(${p.id})</small></strong>
              <waio-badge>${p.kind === 'prediction' ? `AI · ${p.metric ?? 'accuracy'}` : 'Code'}</waio-badge>
              ${p.visibility ? html`<waio-badge tone=${p.visibility === 'global' ? 'primary' : 'accent'}>${t(`m.studio.vis.${p.visibility}` as MessageKey)}</waio-badge>` : nothing}
              <button class="btn sm danger" type="button" @click=${() => this.deleteItem(p)}>${t('m.coach.delete')}</button>
            </div>`)}
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-coach-problems': MagesCoachProblems;
  }
}
