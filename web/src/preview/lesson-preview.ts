import { LitElement, css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { TRACKS } from '../lib/curriculum';
import { pick } from '../lib/i18n';
import { listLessonFiles, parseLesson, type LessonFile, type ParsedLesson } from '../lib/lessons';
import { forms, shared } from '../styles/shared';
import '../components/lesson/waio-lesson';
import '../components/waio-badge';
import '../components/waio-theme-toggle';

/**
 * Review page for lesson authors (/preview/, not linked anywhere).
 * Lists published lessons and converter drafts; renders the selected one exactly
 * as students see it. Publish a draft by moving it from content/lessons-drafts/
 * to content/lessons/.
 */
@customElement('lesson-preview')
export class LessonPreview extends LitElement {
  @state() private selected: LessonFile | null = null;
  @state() private lesson: ParsedLesson | null = null;
  @state() private review = false;
  @state() private events: string[] = [];
  private files = listLessonFiles();

  static styles = [
    ...shared,
    forms,
    css`
      :host { display: grid; grid-template-columns: minmax(0, 1fr); min-height: 100vh; }
      @media (min-width: 1000px) { :host { grid-template-columns: 320px minmax(0, 1fr); } }
      aside { background: var(--c-surface); border-right: 1px solid var(--c-border); padding: var(--sp-5); overflow: auto; }
      @media (min-width: 1000px) { aside { position: sticky; top: 0; height: 100vh; } }
      h1 { font-size: var(--fs-xl); }
      h2 { font-size: var(--fs-sm); text-transform: uppercase; letter-spacing: 0.1em; color: var(--c-accent-text); margin: var(--sp-5) 0 var(--sp-2); font-family: var(--font-body); }
      ul { list-style: none; padding: 0; margin: 0; }
      li { display: flex; align-items: center; gap: var(--sp-2); padding: 4px 0; font-size: var(--fs-sm); }
      li .name { flex: 1; }
      li button { border: 1px solid var(--c-border); background: var(--c-bg); border-radius: 6px; padding: 2px 8px; cursor: pointer; font: inherit; font-size: var(--fs-xs); }
      li button[aria-pressed='true'] { background: var(--c-primary); color: var(--c-on-primary); border-color: var(--c-primary); }
      .tools { display: flex; gap: var(--sp-3); align-items: center; flex-wrap: wrap; padding: var(--sp-3) var(--gutter); border-bottom: 1px solid var(--c-border); background: var(--c-surface); }
      .log { font: var(--fs-xs) var(--font-mono); color: var(--c-text-muted); }
      .empty { padding: var(--sp-8); text-align: center; color: var(--c-text-muted); }
    `,
  ];

  private async open(f: LessonFile) {
    this.selected = f;
    this.events = [];
    this.lesson = parseLesson(await f.load());
  }

  render() {
    return html`
      <aside>
        <h1>Lesson review</h1>
        <p class="muted" style="font-size: var(--fs-sm)">Drafts come from <code>web/scripts/port_legacy_lesson.py</code>. Publish one by moving its files to <code>content/lessons/</code>.</p>
        ${TRACKS.map(
          (track) => html`<h2>${track.id}</h2><ul>
            ${track.lessons.map((l) => {
              const versions = this.files.filter((f) => f.track === track.id && f.id === l.id);
              const published = versions.some((v) => !v.draft);
              return html`<li>
                <span class="name">${pick(l.title)}</span>
                ${published ? html`<waio-badge tone="success">live</waio-badge>` : versions.length ? html`<waio-badge tone="accent">draft</waio-badge>` : html`<waio-badge>legacy</waio-badge>`}
                ${versions.filter((v) => v.draft === !published).map((v) => html`<button aria-pressed=${String(this.selected === v)} @click=${() => this.open(v)}>${v.locale}</button>`)}
              </li>`;
            })}
          </ul>`,
        )}
      </aside>
      <div>
        ${this.lesson
          ? html`<div class="tools">
                <strong>${this.selected?.track}/${this.selected?.id}.${this.selected?.locale}</strong>
                ${this.selected?.draft ? html`<waio-badge tone="accent">draft</waio-badge>` : nothing}
                <label><input type="checkbox" .checked=${this.review} @change=${(e: Event) => (this.review = (e.target as HTMLInputElement).checked)} /> review mode</label>
                <waio-theme-toggle></waio-theme-toggle>
                <span class="log">${this.events.slice(-4).join(' · ')}</span>
              </div>
              <waio-lesson .lesson=${this.lesson} ?review=${this.review}
                @lesson-activity=${(e: CustomEvent<{ fail: boolean }>) => (this.events = [...this.events, e.detail.fail ? 'attempt ✗' : 'attempt ✓'])}
                @lesson-complete=${() => (this.events = [...this.events, 'COMPLETE'])}></waio-lesson>`
          : html`<p class="empty">Pick a lesson on the left.</p>`}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lesson-preview': LessonPreview;
  }
}
