import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { pick, t } from '../../lib/i18n';
import { forms } from '../../styles/shared';
import { getPlanProgress, href, listPlans, setPlanProgress, type TrainingPlan } from '../session';
import { MagesPage } from './mages-page';
import '../../components/waio-badge';

@customElement('mages-plan')
export class MagesPlan extends MagesPage {
  @state() private plans: TrainingPlan[] | null = null;
  @state() private done: Record<string, Set<string>> = {};

  static styles = [
    ...MagesPage.styles,
    forms,
    css`
      .wrap { max-width: var(--container); margin: 0 auto; padding: var(--sp-7) var(--gutter); }
      h1 { font-size: var(--fs-2xl); }
      .plan { margin-bottom: var(--sp-7); }
      .item { display: grid; gap: var(--sp-3); grid-template-columns: auto 1fr; padding: var(--sp-4); border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); margin-bottom: var(--sp-3); }
      .item.done { border-left: 4px solid var(--c-green); opacity: 0.85; }
      .cols { display: grid; gap: var(--sp-3); margin-top: var(--sp-2); }
      @media (min-width: 800px) { .cols { grid-template-columns: 1fr 1fr; } }
      .cols h4 { margin: 0 0 4px; font-size: var(--fs-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--c-text-muted); }
      .cols p { margin: 0; font-size: var(--fs-sm); }
      .links { display: flex; flex-wrap: wrap; gap: var(--sp-2); margin-top: var(--sp-2); }
    `,
  ];

  protected pageTitle() {
    return t('m.plan.title');
  }

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  private async load() {
    const plans = await listPlans().catch(() => []);
    this.plans = plans;
    const map: Record<string, Set<string>> = {};
    for (const p of plans) {
      const r = await getPlanProgress(p.id).catch(() => ({ completed_ids: [] }));
      map[p.id] = new Set(r.completed_ids);
    }
    this.done = map;
  }

  private async toggle(planId: string, itemId: string, checked: boolean) {
    const next = new Set(this.done[planId] ?? []);
    if (checked) next.add(itemId);
    else next.delete(itemId);
    this.done = { ...this.done, [planId]: next };
    await setPlanProgress(planId, itemId, checked).catch(() => {});
  }

  render() {
    return html`<div class="wrap">
      <h1>${t('m.plan.title')}</h1>
      ${!this.plans
        ? html`<p class="muted">${t('m.loading')}</p>`
        : this.plans.length === 0
          ? html`<p class="msg info">${t('m.plan.empty')}</p>`
          : this.plans.map((p) => html`<section class="plan">
              <h2>${pick(p.title as never)}</h2>
              ${p.items.map((it) => {
                const isDone = this.done[p.id]?.has(it.id) ?? false;
                return html`<div class="item ${isDone ? 'done' : ''}">
                  <input type="checkbox" .checked=${isDone} @change=${(e: Event) => this.toggle(p.id, it.id, (e.target as HTMLInputElement).checked)} />
                  <div>
                    <div style="display:flex;gap:var(--sp-2);flex-wrap:wrap;align-items:center">
                      <waio-badge>${it.phase} · ${it.week} · ${it.day}</waio-badge>
                      <strong>${it.focus_area}</strong>
                      ${it.target_date ? html`<span class="hint" style="margin:0">${it.target_date}</span>` : nothing}
                    </div>
                    <div class="cols">
                      ${it.practical ? html`<div><h4>${t('m.plan.practical')}</h4><p>${it.practical}</p></div>` : nothing}
                      ${it.theory ? html`<div><h4>${t('m.plan.theory')}</h4><p>${it.theory}</p></div>` : nothing}
                    </div>
                    ${it.lesson_ids.length || it.problem_ids.length
                      ? html`<div class="links">
                          ${it.lesson_ids.map((lid) => html`<a class="btn sm secondary" href=${href(`lesson/${lid}`)}>Lesson: ${lid}</a>`)}
                          ${it.problem_ids.map((pid) => html`<a class="btn sm accent" href=${href(`problems/${pid}`)}>Problem: ${pid}</a>`)}
                        </div>`
                      : nothing}
                  </div>
                </div>`;
              })}
            </section>`)}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'mages-plan': MagesPlan;
  }
}
