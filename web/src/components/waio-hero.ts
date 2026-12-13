import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { reset, typography } from '../styles/shared';
import './waio-pattern';

/**
 * Page hero: eyebrow, title, lead, actions slot.
 * Paper background following the theme; the pattern band runs along the bottom edge.
 *   tone="plain"   flat background (inner pages)
 *   tone="primary" with a faint ochre glow (home, edition)
 */
@customElement('waio-hero')
export class WaioHero extends LitElement {
  @property() eyebrow?: string;
  @property() heading = '';
  @property({ reflect: true }) tone: 'plain' | 'primary' = 'plain';
  @property({ reflect: true }) size: 'md' | 'lg' = 'md';

  static styles = [
    reset,
    typography,
    css`
      :host { display: block; position: relative; }
      section { background: var(--c-surface-2); }
      :host([tone='primary']) section {
        background:
          radial-gradient(90% 120% at 100% 0%, color-mix(in srgb, var(--c-accent) 11%, transparent) 0%, transparent 60%),
          var(--hero-bg, var(--c-surface-2));
      }
      :host([tone='primary']) h1 { font-weight: var(--fw-bold); }
      .inner {
        max-width: var(--container); margin-inline: auto; padding: var(--sp-8) var(--gutter) var(--sp-7);
        display: grid; gap: var(--sp-6); align-items: center;
      }
      :host([size='lg']) .inner { padding-block: var(--sp-9) var(--sp-8); }
      @media (min-width: 900px) {
        .inner.has-aside { grid-template-columns: 1.4fr 1fr; }
      }
      h1 { max-width: 20ch; margin-bottom: var(--sp-4); }
      :host([size='md']) h1 { font-size: var(--fs-3xl); }
      .lead { font-size: var(--fs-lg); color: var(--c-text-muted); max-width: 60ch; }
      .eyebrow { margin-bottom: var(--sp-3); }
      .actions { display: flex; flex-wrap: wrap; gap: var(--sp-3); margin-top: var(--sp-5); }
    `,
  ];

  private hasAside = false;
  private onAside(e: Event) {
    this.hasAside = (e.target as HTMLSlotElement).assignedElements().length > 0;
    this.requestUpdate();
  }

  render() {
    return html`<section>
      <div class="inner ${this.hasAside ? 'has-aside' : ''}">
        <div>
          ${this.eyebrow ? html`<div class="eyebrow">${this.eyebrow}</div>` : null}
          <h1>${this.heading}</h1>
          <div class="lead"><slot></slot></div>
          <div class="actions"><slot name="actions"></slot></div>
        </div>
        <slot name="aside" @slotchange=${this.onAside}></slot>
      </div>
      <waio-pattern variant="band"></waio-pattern>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-hero': WaioHero;
  }
}
