import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { LocaleController, t, type MessageKey } from '../../lib/i18n';
import { reset } from '../../styles/shared';
import { parseData } from './exercise';

const ICONS: Record<string, string> = { spell: '✦', warn: '!', olympiad: '★', info: 'i' };

/** Callout box: spell (tip), warn, olympiad, info. Children are the body. */
@customElement('waio-callout')
export class WaioCallout extends LitElement {
  @property({ reflect: true }) type = 'spell';
  @property() heading = '';
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; --tone: var(--c-primary); --bg: var(--c-primary-soft); }
      :host([type='warn']) { --tone: var(--c-danger); --bg: var(--c-danger-soft); }
      :host([type='olympiad']) { --tone: var(--c-accent-text); --bg: var(--c-accent-soft); }
      :host([type='info']) { --tone: var(--c-green); --bg: var(--c-green-soft); }
      aside { background: var(--bg); border-left: 4px solid var(--tone); border-radius: 0 var(--radius-md) var(--radius-md) 0; padding: var(--sp-4) var(--sp-5); }
      .head { display: flex; align-items: center; gap: var(--sp-2); font-weight: var(--fw-semibold); color: var(--tone); margin-bottom: var(--sp-2); }
      .icon { width: 22px; height: 22px; flex: none; display: grid; place-items: center; border-radius: 50%; background: var(--tone); color: var(--c-surface); font-size: 0.75rem; font-weight: 700; }
      ::slotted(:last-child) { margin-bottom: 0 !important; }
    `,
  ];

  render() {
    void this.i18n;
    const label = this.heading || t(`l.callout.${this.type in ICONS ? this.type : 'info'}` as MessageKey);
    return html`<aside>
      <div class="head"><span class="icon" aria-hidden="true">${ICONS[this.type] ?? 'i'}</span><span>${unsafeHTML(label)}</span></div>
      <slot></slot>
    </aside>`;
  }
}

/** Boxes and arrows: each row is a left-to-right flow (wraps vertically on phones). */
@customElement('waio-pipeline')
export class WaioPipeline extends LitElement {
  @property({ converter: (v) => parseData(v, { title: '', rows: [] as string[][] }) }) data!: { title: string; rows: string[][] };

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; }
      figure { margin: 0; padding: var(--sp-5); border: 1px solid var(--c-border); border-radius: var(--radius-md); background: var(--c-surface); }
      figcaption { font-weight: var(--fw-semibold); margin-bottom: var(--sp-4); text-align: center; }
      .row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--sp-2); }
      .row + .row { margin-top: var(--sp-3); }
      .node { padding: var(--sp-3) var(--sp-4); border-radius: var(--radius-md); background: var(--c-primary-soft); color: var(--c-primary); font-weight: var(--fw-semibold); text-align: center; min-width: 110px; }
      .node:nth-child(4n + 3) { background: var(--c-accent-soft); color: var(--c-accent-text); }
      .arrow { color: var(--c-accent); font-size: 1.3rem; }
      code { font-family: var(--font-mono); }
      @media (max-width: 560px) { .row { flex-direction: column; } .arrow { transform: rotate(90deg); } }
    `,
  ];

  render() {
    return html`<figure>
      ${this.data.title ? html`<figcaption>${unsafeHTML(this.data.title)}</figcaption>` : nothing}
      ${this.data.rows.map(
        (row) => html`<div class="row">${row.map((cell, i) => html`${i ? html`<span class="arrow" aria-hidden="true">→</span>` : nothing}<div class="node">${unsafeHTML(cell)}</div>`)}</div>`,
      )}
    </figure>`;
  }
}

/** Grid of values (arrays, matrices, tensors); "*" cells are highlighted. */
@customElement('waio-matrix')
export class WaioMatrix extends LitElement {
  @property({ converter: (v) => parseData(v, { title: '', caption: '', rows: [] as { v: string; hl: boolean }[][] }) })
  data!: { title: string; caption: string; rows: { v: string; hl: boolean }[][] };

  static styles = [
    reset,
    css`
      :host { display: block; margin: var(--sp-5) 0; }
      figure { margin: 0; display: flex; flex-direction: column; align-items: center; gap: var(--sp-2); }
      .title { font-weight: var(--fw-semibold); }
      .grid { display: grid; gap: 4px; padding: 6px; border-left: 2px solid var(--c-text-muted); border-right: 2px solid var(--c-text-muted); border-radius: 6px; }
      .cell { min-width: 44px; height: 40px; display: grid; place-items: center; padding: 0 6px; border-radius: 6px; background: var(--c-surface-2); font: 0.92rem var(--font-mono); }
      .cell.hl { background: var(--c-accent); color: var(--c-on-accent); font-weight: 700; }
      figcaption { font-size: var(--fs-sm); color: var(--c-text-muted); }
    `,
  ];

  render() {
    const cols = Math.max(...this.data.rows.map((r) => r.length), 1);
    return html`<figure>
      ${this.data.title ? html`<div class="title">${this.data.title}</div>` : nothing}
      <div class="grid" style="grid-template-columns: repeat(${cols}, auto)" role="table">
        ${this.data.rows.map((r) => r.map((c) => html`<div class="cell ${c.hl ? 'hl' : ''}" role="cell">${c.v}</div>`))}
      </div>
      ${this.data.caption ? html`<figcaption>${this.data.caption}</figcaption>` : nothing}
    </figure>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-callout': WaioCallout;
    'waio-pipeline': WaioPipeline;
    'waio-matrix': WaioMatrix;
  }
}
