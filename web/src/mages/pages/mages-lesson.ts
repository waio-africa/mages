import { css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { findLesson, lessonStates, type ProgressRecord } from '../../lib/curriculum';
import { getLocale, pick, t } from '../../lib/i18n';
import { hasNativeLesson, loadLesson, parseLesson, type ParsedLesson } from '../../lib/lessons';
import { forms } from '../../styles/shared';
import { apiDownload, getCustomLesson, getProgress, href, listResources, recordProgress, type CustomLessonDetail, type ResourceItem } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';
import '../../components/lesson/waio-lesson';

type Mode = 'normal' | 'review' | 'retry';

interface LegacyMessage {
  source: 'olympiad-lesson-frame';
  type: 'QUIZ_SUCCESS' | 'QUIZ_FAIL' | 'LESSON_COMPLETE' | string;
}

/**
 * Shows a lesson. Legacy lessons (static/*.html) run untouched in a same-origin
 * iframe; this page bridges them to the Mages API:
 *   - listens for their postMessage telemetry (QUIZ_SUCCESS / QUIZ_FAIL / LESSON_COMPLETE)
 *     and records progress against the lesson id from curriculum.json;
 *   - disables their own direct POST to the legacy /api/progress endpoint;
 *   - turns their "back to dashboard" links (href="/") into a return to Mages
 *     and opens external links in a new tab.
 */
@customElement('mages-lesson')
export class MagesLesson extends MagesPage {
  @property() lessonId = '';
  @state() private progress: ProgressRecord[] | null = null;
  @state() private completed = false;
  @state() private saveError = false;
  @state() private native: { lesson: ParsedLesson; fallback: boolean } | null = null;
  @state() private custom: CustomLessonDetail | null = null;
  @state() private customLoaded = false;
  @state() private resources: ResourceItem[] = [];
  private nativeKey = '';
  @query('iframe') private frame?: HTMLIFrameElement;

  private mode: Mode = 'normal';
  private queue: Promise<unknown> = Promise.resolve();

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      :host { display: flex; flex-direction: column; min-height: calc(100dvh - 120px); }
      .bar {
        display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-3);
        padding: var(--sp-3) var(--gutter); background: var(--c-surface); border-bottom: 1px solid var(--c-border);
      }
      .bar h1 { font-size: var(--fs-lg); margin: 0; flex: 1 1 200px; }
      .notice { margin: 0; border-radius: 0; }
      .done {
        display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; justify-content: space-between;
        padding: var(--sp-3) var(--gutter); background: var(--c-green-soft); color: var(--c-green); font-weight: var(--fw-semibold);
      }
      iframe { flex: 1; width: 100%; min-height: 75vh; border: 0; background: #0a0a0a; }
      .center { max-width: 640px; margin: var(--sp-8) auto; padding: 0 var(--gutter); text-align: center; }
    `,
  ];

  protected pageTitle() {
    const found = findLesson(this.lessonId);
    if (found) return pick(found.lesson.title);
    if (this.custom) return pick(this.custom.title as never);
    return t('m.lesson.notFound');
  }

  connectedCallback() {
    super.connectedCallback();
    const m = new URLSearchParams(location.search).get('mode');
    this.mode = m === 'review' || m === 'retry' ? m : 'normal';
    window.addEventListener('message', this.onMessage);
    getProgress()
      .then((p) => (this.progress = p))
      .catch(() => (this.progress = []));
    listResources({ lesson_id: this.lessonId })
      .then((r) => (this.resources = r))
      .catch(() => {});
    const found = findLesson(this.lessonId);
    if (found && hasNativeLesson(found.track.id, found.lesson.id) && this.mode !== 'review') this.save('in_progress');
    if (!found) {
      getCustomLesson(this.lessonId)
        .then((c) => {
          this.custom = c;
          const loc = getLocale();
          const md = c.content[loc] ?? c.content.en ?? c.content.fr ?? Object.values(c.content)[0] ?? '';
          this.native = { lesson: parseLesson(md), fallback: !(loc in c.content) };
          if (this.mode !== 'review') recordProgress(c.id, c.track, 'in_progress').catch(() => {});
        })
        .catch(() => {})
        .finally(() => (this.customLoaded = true));
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('message', this.onMessage);
  }

  protected willUpdate() {
    const found = findLesson(this.lessonId);
    if (!found || !hasNativeLesson(found.track.id, found.lesson.id)) return;
    const key = `${found.lesson.id}:${getLocale()}`;
    if (key === this.nativeKey) return;
    this.nativeKey = key;
    loadLesson(found.track.id, found.lesson.id).then((r) => {
      if (r && this.nativeKey === key) this.native = { lesson: r.lesson, fallback: r.fallback };
    });
  }

  private onNativeComplete() {
    this.markComplete();
  }

  private markComplete() {
    this.save('completed');
    if (this.mode === 'review') return;
    this.completed = true;
    // Optimistic: mark complete locally so the badge and "next lesson" update at once.
    const others = (this.progress ?? []).filter((p) => p.lesson_id !== this.lessonId);
    const track = findLesson(this.lessonId)?.track.id ?? 'informatics';
    this.progress = [...others, { lesson_id: this.lessonId, track, status: 'completed', fail_count: 0 }];
  }

  private save(status: 'in_progress' | 'completed', fail = false) {
    const found = findLesson(this.lessonId);
    const track = found?.track.id ?? this.custom?.track;
    const lid = found?.lesson.id ?? this.custom?.id;
    if (!track || !lid || this.mode === 'review') return;
    const attempt = (n: number): Promise<unknown> =>
      recordProgress(lid, track, status, fail).then(
        () => (this.saveError = false),
        () => {
          this.saveError = true;
          return n < 3 ? new Promise((r) => setTimeout(r, 2000 * (n + 1))).then(() => attempt(n + 1)) : undefined;
        },
      );
    // Serialise writes so "completed" is never overtaken by an earlier "in_progress".
    this.queue = this.queue.then(() => attempt(0));
  }

  private onMessage = (e: MessageEvent<LegacyMessage>) => {
    if (e.origin !== location.origin || e.source !== this.frame?.contentWindow) return;
    if (e.data?.source !== 'olympiad-lesson-frame') return;
    if (e.data.type === 'QUIZ_FAIL') this.save('in_progress', true);
    else if (e.data.type === 'QUIZ_SUCCESS') this.save('in_progress');
    else if (e.data.type === 'LESSON_COMPLETE') this.markComplete();
  };

  private onFrameLoad() {
    const win = this.frame?.contentWindow as (Window & { reportActivityState?: unknown }) | null;
    const doc = this.frame?.contentDocument;
    if (!win || !doc) return;
    // The legacy page would POST to the old endpoint with a first-name id; the bridge records progress instead.
    win.reportActivityState = () => {};
    doc.addEventListener('click', (ev) => {
      const a = (ev.target as Element | null)?.closest?.('a');
      if (!a) return;
      const raw = a.getAttribute('href') ?? '';
      if (raw === '/' || raw.endsWith('index.html')) {
        ev.preventDefault();
        window.dispatchEvent(new CustomEvent('mages-navigate', { detail: href() }));
      } else if (/^https?:\/\//.test(raw) && !raw.startsWith(location.origin)) {
        a.target = '_blank';
        a.rel = 'noopener';
      }
    });
    if (this.mode !== 'review') this.save('in_progress');
  }

  render() {
    const found = findLesson(this.lessonId);
    const back = html`<a class="btn sm ghost" href=${href()}>← ${t('m.lesson.back')}</a>`;
    if (!found && !this.customLoaded) return html`<div class="center muted">${t('m.loading')}</div>`;
    if (!found && !this.custom) return html`<div class="center"><p>${t('m.lesson.notFound')}</p>${back}</div>`;
    if (!this.progress) return html`<div class="center muted">${t('m.loading')}</div>`;

    const resBar = this.resources.length
      ? html`<div class="bar" style="gap:var(--sp-2)">
          <strong>${t('m.res.title')}:</strong>
          ${this.resources.map((r) =>
            r.kind === 'link' && r.url
              ? html`<a class="btn sm secondary" href=${r.url} target="_blank" rel="noopener">${r.title} ↗</a>`
              : html`<button class="btn sm secondary" type="button" @click=${() => apiDownload(`/resources/${r.id}/download`, r.filename || 'resource')}>${r.title}</button>`,
          )}
        </div>`
      : nothing;

    if (!found && this.custom) {
      const done = this.progress.some((p) => p.lesson_id === this.custom!.id && p.status === 'completed');
      return html`
        <div class="bar">
          ${back}
          <h1>${pick(this.custom.title as never)}</h1>
          <waio-badge tone=${done ? 'success' : 'accent'}>${t(`m.status.${done ? 'completed' : 'available'}`)}</waio-badge>
        </div>
        ${resBar}
        ${this.native
          ? html`<waio-lesson .lesson=${this.native.lesson} ?review=${this.mode === 'review'}
              @lesson-activity=${(e: CustomEvent<{ fail: boolean }>) => this.save('in_progress', e.detail.fail)}
              @lesson-complete=${this.onNativeComplete}></waio-lesson>`
          : html`<div class="center muted">${t('m.loading')}</div>`}
      `;
    }

    const states = lessonStates(found!.track, this.progress);
    const state = states[found!.index];
    if (state.status === 'locked') {
      return html`<div class="center"><p class="msg info">${t('m.lesson.locked')} ${t('m.lockedHint')}</p>${back}</div>`;
    }
    const next = found!.track.lessons[found!.index + 1];
    const src = found!.lesson.legacy ? `/legacy/${found!.lesson.legacy.url}${this.mode === 'normal' ? '' : `?mode=${this.mode}`}` : '';

    return html`
      <div class="bar">
        ${back}
        <h1>${pick(found!.lesson.title)}</h1>
        <waio-badge tone=${state.status === 'completed' ? 'success' : 'accent'}>${t(`m.status.${state.status}`)}</waio-badge>
      </div>
      ${resBar}
      ${this.mode === 'review' ? html`<p class="msg info notice">${t('m.lesson.review')}</p>` : null}
      ${this.saveError ? html`<p class="msg err notice" role="alert">${t('m.lesson.saveError')}</p>` : null}
      ${this.completed
        ? html`<div class="done" role="status">
            <span>✓ ${t('m.lesson.complete')}</span>
            ${next
              ? html`<a class="btn sm accent" href=${href(`lesson/${next.id}`)}>${t('m.lesson.next')} →</a>`
              : html`<a class="btn sm secondary" href=${href()}>${t('m.lesson.back')}</a>`}
          </div>`
        : null}
      ${hasNativeLesson(found!.track.id, found!.lesson.id)
        ? this.native
          ? html`<waio-lesson .lesson=${this.native.lesson} ?review=${this.mode === 'review'}
              @lesson-activity=${(e: CustomEvent<{ fail: boolean }>) => this.save('in_progress', e.detail.fail)}
              @lesson-complete=${this.onNativeComplete}>
              ${next ? html`<a slot="complete" class="btn accent" href=${href(`lesson/${next.id}`)}>${t('m.lesson.next')} →</a>` : nothing}
            </waio-lesson>`
          : html`<div class="center muted">${t('m.loading')}</div>`
        : html`<iframe src=${src} title=${t('m.lesson.frameTitle')} @load=${this.onFrameLoad}></iframe>`}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-lesson': MagesLesson;
  }
}
