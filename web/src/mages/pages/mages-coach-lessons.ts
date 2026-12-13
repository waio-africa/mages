import { LitElement, css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import type { TrackId } from '../../lib/curriculum';
import { LocaleController, pick, t, type MessageKey } from '../../lib/i18n';
import { parseLesson, type ParsedLesson } from '../../lib/lessons';
import { forms, magesMinimal, shared } from '../../styles/shared';
import { api, getCustomLesson, listCustomLessons, type CustomLessonSummary, type Visibility } from '../session';
import '../../components/waio-badge';
import '../../components/lesson/waio-lesson';

const SNIPPETS: Record<string, string> = {
  quiz: `\n\`\`\`quiz\ntitle: Quick Check\nquestion: What is 2 + 2?\nok: Correct!\nerr: Try again.\n- [x] 4\n- [ ] 5\n\`\`\`\n`,
  fill: `\n\`\`\`fill python\nquestion: Complete the print call\nok: Nice!\nerr: Check the function name.\n[[print]]("Hello Mages")\n\`\`\`\n`,
  python: `\n\`\`\`python run\nprint("Hello from Pyodide!")\n\`\`\`\n`,
  callout: `\n> [!spell] Tip\n> Remember to check edge cases.\n`,
};

const STARTER_MD = `---
title: Binary Search Fundamentals
badge: Phase 1 · Week 2
lead: Learn how to cut a sorted search space in half at every step in O(log n) time.
---

## I. Core Idea | Divide and Conquer

When an array is sorted, you never need to check every element. Compare the middle element against your target and discard half of the remaining range on each step — reducing $O(n)$ scans to $O(\\log n)$.

> [!spell] Authoring Tip
> Replace this text with your own explanation. Use \`$...$\` for inline math, \`python run\` blocks for live Pyodide code, and \`quiz\` blocks for instant checks.

## II. Interactive Python Sandbox

Students can edit and run this block directly in their browser:

\`\`\`python run
def binary_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1

print("Found 23 at index:", binary_search([4, 9, 15, 23, 42, 88], 23))
\`\`\`

## III. Quick Check

\`\`\`quiz
title: Complexity Check
question: How many comparisons does binary search need in the worst case on 1,024 sorted elements?
ok: Exact! Because 2^10 = 1,024, binary search finishes in at most 10–11 steps.
err: Remember each step cuts the search range in half (log2 of 1024).
- [ ] 512
- [x] 10
- [ ] 1,024
\`\`\`
`;

const STARTER_AI_MD = `---
title: Evaluating Classification Models
badge: AI Track · Week 2
lead: Understand train/validation splits, confusion matrices, and Macro F1 for imbalanced Olympiad datasets.
---

## I. Why Accuracy Alone Can Mislead

In real-world AI Olympiad tasks (such as crop disease detection or medical triage), rare classes matter most. Macro F1 averages the $F_1$ score across every class equally:

$$F_1 = \\frac{2 \\cdot \\text{Precision} \\cdot \\text{Recall}}{\\text{Precision} + \\text{Recall}}$$

> [!spell] Cloud GPU Tip
> For large PyTorch models, link a **Google Colab** or **Kaggle** starter notebook in the **Problems** tab so students train on free GPUs and upload \`submission.csv\`.

## II. Compute Macro F1 in the Browser

\`\`\`python run
y_true = [0, 0, 0, 1, 1, 2, 2]
y_pred = [0, 0, 1, 1, 1, 2, 0]

classes = sorted(set(y_true))
f1s = []
for c in classes:
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == c and p == c)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t != c and p == c)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == c and p != c)
    f1 = (2 * tp) / (2 * tp + fp + fn) if (2 * tp + fp + fn) else 0.0
    f1s.append(f1)
print(f"Macro F1 = {sum(f1s) / len(f1s):.3f}")
\`\`\`

## III. Concept Check

\`\`\`quiz
title: Metric Selection
question: Which metric treats minority classes equally to majority classes in a 3-class problem?
ok: Correct! Macro F1 computes F1 per class and takes the unweighted mean.
err: Standard accuracy is dominated by the majority class.
- [ ] Overall accuracy
- [x] Macro F1 (f1_macro)
- [ ] Training loss
\`\`\`
`;

@customElement('mages-coach-lessons')
export class MagesCoachLessons extends LitElement {
  @state() private lessons: CustomLessonSummary[] = [];
  @state() private editingId: string | null = null;
  @state() private track: TrackId = 'informatics';
  @state() private unit = 'p0-w2';
  @state() private order = 100;
  @state() private titleEn = '';
  @state() private titleFr = '';
  @state() private summaryEn = '';
  @state() private status: 'draft' | 'published' = 'draft';
  @state() private visibility: Visibility = 'country';
  @state() private langTab: 'en' | 'fr' = 'en';
  @state() private mdEn = STARTER_MD;
  @state() private mdFr = '';
  @state() private showPreview = false;
  @state() private msg: { ok: boolean; text: string } | null = null;
  private i18n = new LocaleController(this);

  static styles = [
    ...shared,
    forms,
    css`
      .layout { display: grid; gap: var(--sp-5); align-items: start; }
      @media (min-width: 1020px) { .layout { grid-template-columns: minmax(0, 320px) minmax(0, 1fr); } }
      .item { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; padding: var(--sp-3) var(--sp-4); margin-bottom: var(--sp-2); }
      .item strong { flex: 1 1 160px; font-size: 14px; }
      .toolbar { display: flex; flex-wrap: wrap; gap: var(--sp-2); align-items: center; justify-content: space-between; margin-bottom: var(--sp-3); }
      .snippets { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      textarea.md { font-family: var(--font-mono); font-size: 13.5px; line-height: 1.55; min-height: 280px; }
      .preview-box { border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: var(--sp-5); background: var(--c-surface); margin-top: var(--sp-4); }
    `,
    magesMinimal,
  ];

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  private async load() {
    this.lessons = await listCustomLessons().catch(() => []);
  }

  private resetForm() {
    this.editingId = null;
    this.track = 'informatics';
    this.unit = 'p0-w2';
    this.order = 100;
    this.titleEn = '';
    this.titleFr = '';
    this.summaryEn = '';
    this.status = 'draft';
    this.visibility = 'country';
    this.mdEn = STARTER_MD;
    this.mdFr = '';
    this.msg = null;
  }

  private loadStarter(kind: 'informatics' | 'ai') {
    this.editingId = null;
    this.track = kind;
    this.unit = kind === 'ai' ? 'p1-w2' : 'p0-w2';
    this.order = 100;
    this.titleEn = kind === 'ai' ? 'Evaluating Classification Models' : 'Binary Search Fundamentals';
    this.titleFr = kind === 'ai' ? 'Évaluer les modèles de classification' : 'Bases de la recherche binaire';
    this.summaryEn =
      kind === 'ai'
        ? 'Hands-on guide to Macro F1, imbalanced datasets, and Colab/Kaggle workflows.'
        : 'Divide-and-conquer search in O(log n) with interactive Python and quiz.';
    this.status = 'draft';
    this.visibility = 'country';
    this.langTab = 'en';
    this.mdEn = kind === 'ai' ? STARTER_AI_MD : STARTER_MD;
    this.mdFr = '';
    this.showPreview = true;
    this.msg = { ok: true, text: `Loaded ${kind === 'ai' ? 'AI' : 'Informatics'} starter guide — customize and save when ready.` };
  }

  private async edit(id: string) {
    try {
      const d = await getCustomLesson(id);
      this.editingId = d.id;
      this.track = d.track;
      this.unit = d.unit;
      this.order = d.order;
      this.titleEn = d.title.en ?? '';
      this.titleFr = d.title.fr ?? '';
      this.summaryEn = d.summary.en ?? '';
      this.status = d.status;
      this.visibility = d.visibility;
      this.mdEn = d.content.en ?? '';
      this.mdFr = d.content.fr ?? '';
      this.msg = null;
    } catch (e) {
      this.msg = { ok: false, text: e instanceof ApiError ? e.message : t('m.offline') };
    }
  }

  private insertSnippet(key: string) {
    const s = SNIPPETS[key] ?? '';
    if (this.langTab === 'en') this.mdEn += s;
    else this.mdFr += s;
  }

  private async save(e: SubmitEvent) {
    e.preventDefault();
    const content: Record<string, string> = {};
    if (this.mdEn.trim()) content.en = this.mdEn;
    if (this.mdFr.trim()) content.fr = this.mdFr;
    const body = {
      track: this.track,
      unit: this.unit,
      order: this.order,
      title: { en: this.titleEn.trim(), fr: (this.titleFr || this.titleEn).trim() },
      summary: { en: this.summaryEn.trim(), fr: this.summaryEn.trim() },
      content,
      status: this.status,
      visibility: this.visibility,
    };
    try {
      if (this.editingId) {
        await api(`/coach/lessons/${encodeURIComponent(this.editingId)}`, { method: 'PUT', body });
      } else {
        const created = await api<{ id: string }>('/coach/lessons', { body });
        this.editingId = created.id;
      }
      this.msg = { ok: true, text: `✓ ${body.title.en}` };
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  private async deleteItem(id: string) {
    if (!confirm(`${t('m.coach.delete')} ${id}?`)) return;
    try {
      await api(`/coach/lessons/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (this.editingId === id) this.resetForm();
      await this.load();
    } catch (err) {
      this.msg = { ok: false, text: err instanceof ApiError ? err.message : t('m.offline') };
    }
  }

  private parsedPreview(): ParsedLesson | null {
    const src = this.langTab === 'en' ? this.mdEn : this.mdFr || this.mdEn;
    try {
      return src.trim() ? parseLesson(src) : null;
    } catch {
      return null;
    }
  }

  render() {
    void this.i18n;
    const preview = this.showPreview ? this.parsedPreview() : null;
    return html`<div class="layout">
      <section>
        <div class="toolbar">
          <button class="btn sm accent" type="button" @click=${this.resetForm}>+ ${t('m.studio.newLesson')}</button>
          <button class="btn sm ghost" type="button" @click=${() => this.loadStarter('informatics')}>Guide: Informatics</button>
          <button class="btn sm ghost" type="button" @click=${() => this.loadStarter('ai')}>Guide: AI</button>
        </div>
        ${this.lessons.length === 0
          ? html`<p class="msg info">${t('m.studio.newLesson')}</p>`
          : this.lessons.map((l) => html`<div class="item">
              <strong>${pick(l.title as never)}</strong>
              <waio-badge tone=${l.status === 'published' ? 'success' : 'neutral'}>${t(`m.studio.${l.status}` as MessageKey)}</waio-badge>
              <waio-badge tone=${l.visibility === 'global' ? 'primary' : 'accent'}>${t(`m.studio.vis.${l.visibility}` as MessageKey)}</waio-badge>
              <button class="btn sm ghost" type="button" @click=${() => this.edit(l.id)}>${t('m.coach.edit')}</button>
              <button class="btn sm danger" type="button" @click=${() => this.deleteItem(l.id)}>${t('m.coach.delete')}</button>
            </div>`)}
      </section>

      <section>
        <form class="panel stack-form" @submit=${this.save}>
          <div class="two">
            <label><span class="field-label">${t('m.coach.track')}</span>
              <select .value=${this.track} @change=${(e: Event) => (this.track = (e.target as HTMLSelectElement).value as TrackId)}>
                <option value="informatics">${t('m.dash.track.informatics')}</option>
                <option value="ai">${t('m.dash.track.ai')}</option>
              </select></label>
            <label><span class="field-label">Unit</span>
              <input type="text" required .value=${this.unit} @input=${(e: Event) => (this.unit = (e.target as HTMLInputElement).value)} /></label>
          </div>
          <div class="two">
            <label><span class="field-label">${t('a.titleEn')}</span>
              <input type="text" required .value=${this.titleEn} @input=${(e: Event) => (this.titleEn = (e.target as HTMLInputElement).value)} /></label>
            <label><span class="field-label">${t('a.titleFr')}</span>
              <input type="text" .value=${this.titleFr} @input=${(e: Event) => (this.titleFr = (e.target as HTMLInputElement).value)} /></label>
          </div>
          <label><span class="field-label">Summary</span>
            <input type="text" .value=${this.summaryEn} @input=${(e: Event) => (this.summaryEn = (e.target as HTMLInputElement).value)} /></label>
          <div class="two">
            <label><span class="field-label">${t('m.coach.col.status')}</span>
              <select .value=${this.status} @change=${(e: Event) => (this.status = (e.target as HTMLSelectElement).value as 'draft' | 'published')}>
                <option value="draft">${t('m.studio.draft')}</option>
                <option value="published">${t('m.studio.published')}</option>
              </select></label>
            <label><span class="field-label">${t('m.studio.shareGlobal')}</span>
              <select .value=${this.visibility} @change=${(e: Event) => (this.visibility = (e.target as HTMLSelectElement).value as Visibility)}>
                <option value="country">${t('m.studio.vis.country')}</option>
                <option value="pending_global">${t('m.studio.shareGlobal')}</option>
              </select></label>
          </div>
          <div>
            <div class="toolbar">
              <div class="segmented" role="group" aria-label="Language">
                <button type="button" aria-pressed=${this.langTab === 'en'} @click=${() => (this.langTab = 'en')}>English</button>
                <button type="button" aria-pressed=${this.langTab === 'fr'} @click=${() => (this.langTab = 'fr')}>Français</button>
              </div>
              <div class="snippets">
                <button class="btn sm secondary" type="button" @click=${() => this.insertSnippet('quiz')}>+ Quiz</button>
                <button class="btn sm secondary" type="button" @click=${() => this.insertSnippet('fill')}>+ Fill</button>
                <button class="btn sm secondary" type="button" @click=${() => this.insertSnippet('python')}>+ Python</button>
                <button class="btn sm secondary" type="button" @click=${() => this.insertSnippet('callout')}>+ Callout</button>
                <button class="btn sm ghost" type="button" @click=${() => (this.showPreview = !this.showPreview)}>${t('m.studio.preview')}</button>
              </div>
            </div>
            <textarea class="md" .value=${this.langTab === 'en' ? this.mdEn : this.mdFr}
              @input=${(e: Event) => {
                const v = (e.target as HTMLTextAreaElement).value;
                if (this.langTab === 'en') this.mdEn = v;
                else this.mdFr = v;
              }}></textarea>
          </div>
          <button class="btn accent block" type="submit">${t('m.coach.save')}</button>
          ${this.msg ? html`<p class="msg ${this.msg.ok ? 'ok' : 'err'}" role="status">${this.msg.text}</p>` : nothing}
        </form>
        ${preview ? html`<div class="preview-box"><waio-lesson .lesson=${preview} review></waio-lesson></div>` : nothing}
      </section>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-coach-lessons': MagesCoachLessons;
  }
}
