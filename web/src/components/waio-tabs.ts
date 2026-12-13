import { LitElement, css, html } from 'lit';
import { customElement, property, queryAssignedElements, state } from 'lit/decorators.js';
import { reset } from '../styles/shared';

/**
 * Accessible tabs. Children are panels with a `label` attribute:
 *   <waio-tabs><div label="Informatics">…</div><div label="AI">…</div></waio-tabs>
 * Arrow keys move between tabs (WAI-ARIA tabs pattern).
 */
@customElement('waio-tabs')
export class WaioTabs extends LitElement {
  @property({ type: Number, reflect: true }) selected = 0;
  @state() private labels: string[] = [];
  @queryAssignedElements() private panels!: HTMLElement[];
  private uid = Math.random().toString(36).slice(2, 8);

  static styles = [
    reset,
    css`
    :host { display: block; }
    [role='tablist'] {
      display: flex; gap: var(--sp-1); overflow-x: auto; border-bottom: 1px solid var(--c-border);
      scrollbar-width: thin;
    }
    button {
      position: relative; padding: 0.7em 1.1em; border: 0; background: none; cursor: pointer; white-space: nowrap;
      font: inherit; font-weight: var(--fw-medium); color: var(--c-text-muted);
    }
    button:hover { color: var(--c-text); }
    button[aria-selected='true'] { color: var(--c-primary); font-weight: var(--fw-semibold); }
    button[aria-selected='true']::after {
      content: ''; position: absolute; left: 0.6em; right: 0.6em; bottom: -1px; height: 3px;
      background: var(--c-accent); border-radius: 2px 2px 0 0;
    }
    button:focus-visible { outline: 3px solid var(--c-focus); outline-offset: -3px; }
    .panels { padding-top: var(--sp-5); }
  `,
  ];

  private sync() {
    this.labels = this.panels.map((p, i) => p.getAttribute('label') ?? `Tab ${i + 1}`);
    this.panels.forEach((p, i) => {
      p.id ||= `tab-${this.uid}-p${i}`;
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', `tab-${this.uid}-${i}`);
      p.hidden = i !== this.selected;
    });
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has('selected')) this.sync();
  }

  private select(i: number, focus = false) {
    this.selected = (i + this.labels.length) % this.labels.length;
    this.dispatchEvent(new CustomEvent('waio-tab-change', { detail: this.selected }));
    if (focus) this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`#tab-${this.uid}-${this.selected}`)?.focus());
  }

  private onKey(e: KeyboardEvent) {
    const map: Record<string, number> = { ArrowRight: this.selected + 1, ArrowLeft: this.selected - 1, Home: 0, End: this.labels.length - 1 };
    if (e.key in map) {
      e.preventDefault();
      this.select(map[e.key], true);
    }
  }

  render() {
    return html`
      <div role="tablist" @keydown=${this.onKey}>
        ${this.labels.map(
          (l, i) => html`<button role="tab" id="tab-${this.uid}-${i}" aria-selected=${i === this.selected}
            tabindex=${i === this.selected ? 0 : -1} @click=${() => this.select(i)}>${l}</button>`,
        )}
      </div>
      <div class="panels"><slot @slotchange=${this.sync}></slot></div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-tabs': WaioTabs;
  }
}
