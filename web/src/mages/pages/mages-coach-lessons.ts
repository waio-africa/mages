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
title: New Lesson
badge: Custom Unit
lead: Short introduction to this lesson.
---

## I. Introduction | Getting started

Write your lesson in Markdown. Use \`$O(n \\log n)$\` for math and fenced blocks for interactive exercises.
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
