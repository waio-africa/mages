import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { reset } from '../styles/shared';

/** Small status pill. Tones map to token pairs that pass AA. */
@customElement('waio-badge')
export class WaioBadge extends LitElement {
  @property({ reflect: true }) tone: 'neutral' | 'primary' | 'accent' | 'success' | 'danger' | 'gold' | 'silver' | 'bronze' = 'neutral';

  static styles = [
    reset,
    css`
    :host {
      display: inline-flex; align-items: center; gap: 0.35em;
      padding: 0.2em 0.7em; border-radius: var(--radius-pill);
      font-size: var(--fs-xs); font-weight: var(--fw-semibold); line-height: 1.5;
      letter-spacing: 0.02em; white-space: nowrap;
      background: var(--c-surface-2); color: var(--c-text);
    }
    :host([tone='primary']) { background: var(--c-primary-soft); color: var(--c-primary); }
    :host([tone='accent']) { background: var(--c-accent-soft); color: var(--c-accent-text); }
    :host([tone='success']) { background: var(--c-green-soft); color: var(--c-green); }
    :host([tone='danger']) { background: var(--c-danger-soft); color: var(--c-danger); }
    :host([tone='gold']) { background: var(--c-gold); color: #232323; }
    :host([tone='silver']) { background: var(--c-silver); color: #151515; }
    :host([tone='bronze']) { background: var(--c-bronze); color: #ffffff; }
  `,
  ];

  render() {
    return html`<slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-badge': WaioBadge;
  }
}
