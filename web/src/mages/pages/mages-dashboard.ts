import { css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { getTrack, lessonStates, mergeCustomLessons, type LessonStatus, type ProgressRecord } from '../../lib/curriculum';
import { pick, t, type MessageKey } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { getProgress, getSession, href, listCustomLessons, type CustomLessonSummary } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';
import '../../components/waio-pattern';

const TONE: Record<LessonStatus, string> = { completed: 'success', in_progress: 'accent', available: 'primary', locked: 'neutral' };

/** Student home: progress ring, "continue" card, lessons grouped by unit with sequential unlock. */
@customElement('mages-dashboard')
export class MagesDashboard extends MagesPage {
  @state() private progress: ProgressRecord[] | null = null;
  @state() private customLessons: CustomLessonSummary[] = [];
  @state() private error = '';

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      .top { display: grid; gap: var(--sp-5); align-items: stretch; margin-bottom: var(--sp-7); }
      @media (min-width: 900px) { .top { grid-template-columns: 1.4fr 1fr; } }
      .hello { display: flex; gap: var(--sp-5); align-items: center; }
      .hello h1 { font-size: var(--fs-2xl); margin-bottom: var(--sp-2); }
      .ring { flex: none; width: 112px; height: 112px; position: relative; }
      .ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
      .ring .pct { position: absolute; inset: 0; display: grid; place-items: center; font-family: var(--font-display); font-weight: var(--fw-bold); font-size: var(--fs-xl); }
      .continue { background: #121212; border: 1px solid var(--c-border); color: #fff; border-radius: var(--radius-lg); overflow: hidden; display: flex; flex-direction: column; }
      .continue .body { padding: var(--sp-5); flex: 1; }
      .continue .eyebrow { color: #d4d4d4; }
      .continue h2 { color: #fff; font-size: var(--fs-xl); margin: var(--sp-2) 0; }
      .continue p { color: #cccccc; font-size: var(--fs-sm); }
      .continue waio-pattern { --c-pattern: #d4d4d4; --pattern-opacity: 0.12; }
      .unit { margin-bottom: var(--sp-6); }
      .unit h3 { font-size: var(--fs-sm); text-transform: uppercase; letter-spacing: 0.1em; color: var(--c-accent-text); font-family: var(--font-body); margin-bottom: var(--sp-3); }
      ol.lessons { list-style: none; padding: 0; margin: 0; display: grid; gap: var(--sp-3); }
      .lesson {
        display: grid; gap: var(--sp-3) var(--sp-4); align-items: center; grid-template-columns: auto 1fr;
        background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: var(--sp-4);
      }
      @media (min-width: 720px) { .lesson { grid-template-columns: auto 1fr auto; } }
      .lesson.locked { opacity: 0.62; }
      .lesson.completed { border-left: 4px solid var(--c-green); }
      .lesson.in_progress, .lesson.available { border-left: 4px solid var(--c-accent); }
      .num {
        width: 40px; height: 40px; display: grid; place-items: center; transform: rotate(45deg);
        border-radius: 6px; background: var(--c-surface-2); font-weight: var(--fw-bold); font-size: var(--fs-sm);
      }
      .num span { transform: rotate(-45deg); }
      .completed .num { background: var(--c-green-soft); color: var(--c-green); }
      .in_progress .num, .available .num { background: var(--c-accent-soft); color: var(--c-accent-text); }
      .info h4 { margin: 0 0 2px; font-size: var(--fs-md); }
      .info p { margin: 0; font-size: var(--fs-sm); color: var(--c-text-muted); }
      .meta { display: flex; gap: var(--sp-2); align-items: center; margin-bottom: 4px; }
      .actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); grid-column: 1 / -1; }
      @media (min-width: 720px) { .actions { grid-column: auto; justify-content: flex-end; } }
    `,
  ];

  protected pageTitle() {
    return t('m.nav.dashboard');
  }

  connectedCallback() {
    super.connectedCallback();
    getProgress()
      .then((p) => (this.progress = p))
      .catch(() => (this.error = t('m.offline')));
    const trackId = getSession()?.user.track ?? undefined;
    listCustomLessons(trackId)
      .then((l) => (this.customLessons = l))
      .catch(() => {});
  }

  private actions(id: string, status: LessonStatus) {
    const url = href(`lesson/${id}`);
    switch (status) {
      case 'completed':
        return html`<a class="btn sm secondary" href="${url}?mode=review">${t('m.action.review')}</a>
          <a class="btn sm ghost" href="${url}?mode=retry">${t('m.action.redo')}</a>`;
      case 'in_progress':
        return html`<a class="btn sm accent" href=${url}>${t('m.action.continue')}</a>
          <a class="btn sm ghost" href="${url}?mode=retry">${t('m.action.redo')}</a>`;
      case 'available':
        return html`<a class="btn sm accent" href=${url}>${t('m.action.start')}</a>`;
      default:
        return html`<span class="hint" title=${t('m.lockedHint')}>🔒 ${t('m.status.locked')}</span>`;
    }
  }

  render() {
    const user = getSession()?.user;
    const baseTrack = user?.track ? getTrack(user.track) : undefined;
    const track = baseTrack ? mergeCustomLessons(baseTrack, this.customLessons) : undefined;
    if (!user || !track) return html`<div class="wrap"><p class="msg info">${t('m.noTrack')}</p></div>`;
    if (this.error) return html`<div class="wrap"><p class="msg err">${this.error}</p></div>`;
    if (!this.progress) return html`<div class="wrap" aria-busy="true"><p class="muted">${t('m.loading')}</p></div>`;

    const states = lessonStates(track, this.progress);
    const done = states.filter((s) => s.status === 'completed').length;
    const total = states.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const next = states.find((s) => s.status === 'in_progress' || s.status === 'available');
    const firstName = (user.full_name ?? '').split(' ')[0];
    const C = 2 * Math.PI * 44;

    const units = new Map<string, typeof states>();
    states.forEach((s) => units.set(s.lesson.unit, [...(units.get(s.lesson.unit) ?? []), s]));

    let n = 0;
    return html`<div class="wrap">
      <div class="top">
        <div class="panel hello">
          <div class="ring" role="img" aria-label=${t('m.dash.progress', { done, total })}>
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="44" fill="none" stroke="var(--c-surface-2)" stroke-width="10" />
              <circle cx="50" cy="50" r="44" fill="none" stroke="var(--c-accent)" stroke-width="10" stroke-linecap="round"
                stroke-dasharray=${C} stroke-dashoffset=${C * (1 - done / Math.max(total, 1))} />
            </svg>
            <span class="pct">${pct}%</span>
          </div>
          <div>
            <div class="eyebrow">${t(`m.dash.track.${track.id}` as MessageKey)}</div>
            <h1>${t('m.dash.hello', { name: firstName })}</h1>
            <p class="muted" style="margin:0">${t('m.dash.progress', { done, total })}</p>
          </div>
        </div>
        <div class="continue">
          <div class="body">
            ${next
              ? html`<div class="eyebrow">${done === 0 ? t('m.dash.startFirst') : t('m.dash.continue')}</div>
                  <h2>${pick(next.lesson.title)}</h2>
                  <p>${pick(next.lesson.summary)}</p>
                  <a class="btn accent" href=${href(`lesson/${next.lesson.id}`)}>
                    ${next.status === 'in_progress' ? t('m.action.continue') : t('m.action.start')} →</a>`
              : html`<h2>🏅</h2><p>${t('m.dash.allDone')}</p>`}
          </div>
          <waio-pattern variant="band"></waio-pattern>
        </div>
      </div>

      <h2 style="font-size: var(--fs-2xl)">${t('m.dash.lessons')}</h2>
      ${[...units.entries()].map(([unit, items]) => {
        const [, phase, week] = unit.match(/p(\d+)-w(\d+)/) ?? [];
        return html`<section class="unit">
          <h3>${phase !== undefined ? t('m.dash.unit', { phase, week }) : unit}</h3>
          <ol class="lessons">
            ${items.map(({ lesson, status }) => {
              n++;
              return html`<li class="lesson ${status}">
                <div class="num" aria-hidden="true"><span>${n}</span></div>
                <div class="info">
                  <div class="meta">
                    <span class="hint" style="margin:0">${t('m.dash.lessonN', { n })}</span>
                    <waio-badge tone=${TONE[status]}>${t(`m.status.${status}` as MessageKey)}</waio-badge>
                  </div>
                  <h4>${pick(lesson.title)}</h4>
                  <p>${pick(lesson.summary)}</p>
                </div>
                <div class="actions">${this.actions(lesson.id, status)}</div>
              </li>`;
            })}
          </ol>
        </section>`;
      })}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-dashboard': MagesDashboard;
  }
}
