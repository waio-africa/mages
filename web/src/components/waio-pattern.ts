import { LitElement, css, html, svg } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { reset } from '../styles/shared';

let uid = 0;

/**
 * The single WAIO cultural motif: a thin geometric band inspired by
 * bogolan (mud-cloth) line work: rails, diamonds and paired dots.
 * Rendered in --c-pattern at --pattern-opacity so it stays an accent.
 *
 *   variant="band"     repeating strip (under header, hero edge, footer)
 *   variant="divider"  short centred ornament between sections
 */
@customElement('waio-pattern')
export class WaioPattern extends LitElement {
  @property({ reflect: true }) variant: 'band' | 'divider' = 'band';
  /** Overrides --pattern-opacity, e.g. "0.3" on the styleguide. */
  @property() strength?: string;

  private patId = `waio-pat-${++uid}`;

  static styles = [
    reset,
    css`
    :host { display: block; color: var(--c-pattern); line-height: 0; }
    :host([variant='band']) { height: 14px; }
    :host([variant='divider']) { display: flex; justify-content: center; margin-block: var(--sp-6); }
    svg { width: 100%; height: 100%; }
    .divider { width: 180px; height: 14px; }
  `,
  ];

  render() {
    const opacity = this.strength ?? 'var(--pattern-opacity)';
    if (this.variant === 'divider') {
      return html`<svg class="divider" viewBox="0 0 180 14" aria-hidden="true"
        style="opacity:${this.strength ?? 0.55}">
        <line x1="0" y1="7" x2="66" y2="7" stroke="currentColor" stroke-width="1.2" />
        <circle cx="72" cy="7" r="1.6" fill="currentColor" />
        <path d="M90 1 L96 7 L90 13 L84 7 Z" fill="none" stroke="currentColor" stroke-width="1.4" />
        <path d="M90 4.5 L92.5 7 L90 9.5 L87.5 7 Z" fill="var(--c-accent)" />
        <circle cx="108" cy="7" r="1.6" fill="currentColor" />
        <line x1="114" y1="7" x2="180" y2="7" stroke="currentColor" stroke-width="1.2" />
      </svg>`;
    }
    return html`<svg aria-hidden="true" preserveAspectRatio="none" style="opacity:${opacity}">
      <defs>
        <pattern id=${this.patId} width="32" height="14" patternUnits="userSpaceOnUse">
          ${svg`
            <line x1="0" y1="0.75" x2="32" y2="0.75" stroke="currentColor" stroke-width="1.5" />
            <line x1="0" y1="13.25" x2="32" y2="13.25" stroke="currentColor" stroke-width="1.5" />
            <path d="M8 3 L12 7 L8 11 L4 7 Z" fill="currentColor" />
            <circle cx="20" cy="5" r="1.3" fill="currentColor" />
            <circle cx="20" cy="9" r="1.3" fill="currentColor" />
            <line x1="26" y1="3" x2="26" y2="11" stroke="currentColor" stroke-width="1.2" />
            <line x1="29" y1="3" x2="29" y2="11" stroke="currentColor" stroke-width="1.2" />
          `}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#${this.patId})" />
    </svg>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-pattern': WaioPattern;
  }
}
