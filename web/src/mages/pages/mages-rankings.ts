import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { ApiError } from '../../lib/api';
import { countryName } from '../../lib/format';
import { pick, t } from '../../lib/i18n';
import { COUNTRIES } from '../../lib/site';
import { forms } from '../../styles/shared';
import { getLeaderboard, getScoreboard, href, type LeaderRow, type Scoreboard } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';
import '../../components/waio-country-flag';

const MEMBERS = new Set(COUNTRIES.filter((c) => c.status === 'member').map((c) => c.code));

const rankingStyles = css`
  .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
  h1 { font-size: var(--fs-2xl); }
  .toolbar { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; justify-content: space-between; margin: var(--sp-4) 0; }
  .toolbar select { width: auto; }
  .table-wrap { overflow-x: auto; border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
  th, td { padding: var(--sp-3); border-bottom: 1px solid var(--c-border); text-align: left; white-space: nowrap; }
  th { background: var(--c-surface-2); font-weight: 600; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.me td { background: var(--c-accent-soft); font-weight: 600; }
  tr.gold td:first-child { box-shadow: inset 4px 0 var(--c-gold); }
  tr.silver td:first-child { box-shadow: inset 4px 0 var(--c-silver); }
  tr.bronze td:first-child { box-shadow: inset 4px 0 var(--c-bronze); }
  .who { display: flex; gap: var(--sp-2); align-items: center; }
  .full { color: var(--c-green); font-weight: 700; }
  .zero { color: var(--c-text-muted); }
`;

function countryFilter(value: string, onChange: (v: string) => void) {
  return html`<label><span class="visually-hidden">${t('m.coach.country')}</span>
    <select @change=${(e: Event) => onChange((e.target as HTMLSelectElement).value)}>
      <option value="" ?selected=${!value}>${t('c.allCountries')}</option>
      ${COUNTRIES.map((c) => html`<option value=${c.code} ?selected=${c.code === value}>${countryName(c.code)}</option>`)}
    </select></label>`;
}

/** Contest scoreboard with ranks, per-task scores and medals (cut-offs from §9). */
@customElement('mages-scoreboard')
export class MagesScoreboard extends MagesPage {
  @property() contestId = '';
  @state() private board: Scoreboard | null = null;
  @state() private error = '';
  @state() private country = '';
  private timer?: number;

  static styles = [...MagesPage.styles, forms, rankingStyles];

  protected pageTitle() {
    return t('c.scoreboard');
  }

  connectedCallback() {
    super.connectedCallback();
    this.load();
    this.timer = window.setInterval(() => this.board?.contest.phase === 'running' && this.load(), 30_000);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearInterval(this.timer);
  }

  private async load() {
    try {
      this.board = await getScoreboard(this.contestId);
    } catch (e) {
      this.error = e instanceof ApiError && e.status === 403 ? t('c.afterOnly') : t('m.offline');
    }
  }

  render() {
    const b = this.board;
    if (!b) return html`<div class="wrap"><a href=${href('contests')}>← ${t('c.back')}</a>${this.error ? html`<p class="msg info">${this.error}</p>` : html`<p class="muted">${t('m.loading')}</p>`}</div>`;
    const rows = b.rows.filter((r) => !this.country || r.country_code === this.country);
    const cut = b.cutoffs;
    return html`<div class="wrap">
      <a href=${href('contests')}>← ${t('c.back')}</a>
      <h1>${t('c.scoreboard')}: ${pick(b.contest.title)}</h1>
      ${cut.gold !== null ? html`<p class="muted">${t('c.cutoffs', { g: cut.gold ?? '–', s: cut.silver ?? '–', b: cut.bronze ?? '–' })}</p>` : nothing}
      <div class="toolbar">${countryFilter(this.country, (v) => (this.country = v))}</div>
      ${rows.length === 0
        ? html`<p class="msg info">${t('c.noRows')}</p>`
        : html`<div class="table-wrap"><table>
            <thead><tr>
              <th class="num">${t('c.rank')}</th><th>${t('c.contestant')}</th>
              ${b.problems.map((p) => html`<th class="num">${p.letter}</th>`)}
              <th class="num">${t('c.total')}</th><th>${t('c.medal')}</th>
            </tr></thead>
            <tbody>${rows.map(
              (r) => html`<tr class="${r.me ? 'me' : ''} ${r.medal ?? ''}">
                <td class="num">${r.rank}</td>
                <td><span class="who"><waio-country-flag code=${r.country_code ?? ''} label=${r.country_code ? countryName(r.country_code) : ''}></waio-country-flag>${r.name}${r.me ? ` (${t('lb.you')})` : ''}
                  ${r.country_code && !MEMBERS.has(r.country_code) ? html`<waio-badge title=${countryName(r.country_code)}>${t('countries.guest')} · ${r.country_code}</waio-badge>` : nothing}</span></td>
                ${r.scores.map((s, i) => html`<td class="num ${s === b.problems[i].max_score ? 'full' : s ? '' : 'zero'}">${s ?? '–'}</td>`)}
                <td class="num"><strong>${r.total}</strong></td>
                <td>${r.medal ? html`<waio-badge tone=${r.medal}>${t(`c.${r.medal}`)}</waio-badge>` : nothing}</td>
              </tr>`,
            )}</tbody>
          </table></div>`}
    </div>`;
  }
}

/** Practice leaderboard (sum of best scores), overall or per country. */
@customElement('mages-leaderboard')
export class MagesLeaderboard extends MagesPage {
  @state() private rows: LeaderRow[] | null = null;
  @state() private max = 0;
  @state() private country = '';
  @state() private error = '';

  static styles = [...MagesPage.styles, forms, rankingStyles];

  protected pageTitle() {
    return t('lb.title');
  }

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  private async load() {
    try {
      const r = await getLeaderboard(this.country || undefined);
      this.rows = r.rows;
      this.max = r.max_total;
    } catch {
      this.error = t('m.offline');
    }
  }

  render() {
    return html`<div class="wrap">
      <h1>${t('lb.title')}</h1>
      <p class="muted">${t('lb.lead')}</p>
      <div class="toolbar">${countryFilter(this.country, (v) => { this.country = v; this.load(); })}</div>
      ${this.error ? html`<p class="msg err">${this.error}</p>` : nothing}
      ${!this.rows
        ? html`<p class="muted">${t('m.loading')}</p>`
        : this.rows.length === 0
          ? html`<p class="msg info">${t('c.noRows')}</p>`
          : html`<div class="table-wrap"><table>
              <thead><tr><th class="num">${t('c.rank')}</th><th>${t('c.contestant')}</th><th class="num">${t('lb.solved')}</th><th class="num">${t('c.total')} / ${this.max}</th></tr></thead>
              <tbody>${this.rows.map(
                (r) => html`<tr class=${r.me ? 'me' : ''}>
                  <td class="num">${r.rank}</td>
                  <td><span class="who"><waio-country-flag code=${r.country_code ?? ''} label=${r.country_code ? countryName(r.country_code) : ''}></waio-country-flag>${r.name}${r.me ? ` (${t('lb.you')})` : ''}</span></td>
                  <td class="num">${r.solved}</td>
                  <td class="num"><strong>${r.total}</strong></td>
                </tr>`,
              )}</tbody>
            </table></div>`}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-scoreboard': MagesScoreboard;
    'mages-leaderboard': MagesLeaderboard;
  }
}
