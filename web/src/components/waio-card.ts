import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { reset, typography } from '../styles/shared';

/**
 * Generic surface card. Slots: media, (default) body, footer.
 * With href the whole card is a link (IOI-style news/info cards).
 */
@customElement('waio-card')
export class WaioCard extends LitElement {
  @property() href?: string;
  @property() heading?: string;
  @property() eyebrow?: string;
  /** Adds the ochre top rule used for highlighted cards. */
  @property({ type: Boolean, reflect: true }) accent = false;

  static styles = [
    reset,
    typography,
    css`
      :host { display: block; }
      .card {
        display: flex; flex-direction: column; height: 100%;
        background: var(--c-surface); color: var(--c-text);
        border: 1px solid var(--c-border); border-radius: var(--radius-lg);
        box-shadow: var(--shadow-sm); overflow: hidden; text-decoration: none;
        transition: box-shadow var(--dur) var(--ease), transform var(--dur) var(--ease), border-color var(--dur) var(--ease);
      }
      :host([accent]) .card { border-top: 4px solid var(--c-accent); }
      a.card:hover { box-shadow: var(--shadow-md); transform: translateY(-2px); border-color: var(--c-primary-soft); }
      a.card:hover h3 { color: var(--c-primary); }
      .body { padding: var(--sp-5); flex: 1; }
      .footer:not(:empty) { padding: 0 var(--sp-5) var(--sp-5); }
      ::slotted([slot='media']) { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
      h3 { font-size: var(--fs-lg); margin-bottom: var(--sp-2); transition: color var(--dur) var(--ease); }
      .eyebrow { margin-bottom: var(--sp-2); }
      .content { color: var(--c-text-muted); font-size: var(--fs-sm); }
    `,
  ];

  render() {
    const inner = html`
      <slot name="media"></slot>
      <div class="body">
        ${this.eyebrow ? html`<div class="eyebrow">${this.eyebrow}</div>` : null}
        ${this.heading ? html`<h3>${this.heading}</h3>` : null}
        <div class="content"><slot></slot></div>
      </div>
      <div class="footer"><slot name="footer"></slot></div>
    `;
    return this.href
      ? html`<a class="card" part="card" href=${this.href}>${inner}</a>`
      : html`<div class="card" part="card">${inner}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-card': WaioCard;
  }
}
