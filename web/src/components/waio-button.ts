import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { reset } from '../styles/shared';

/**
 * Button or link styled as a button.
 *   variant: primary (indigo) | accent (ochre CTA) | secondary (outline) | ghost
 * Renders <a> when href is set, otherwise <button>.
 */
@customElement('waio-button')
export class WaioButton extends LitElement {
  @property({ reflect: true }) variant: 'primary' | 'accent' | 'secondary' | 'ghost' = 'primary';
  @property({ reflect: true }) size: 'sm' | 'md' | 'lg' = 'md';
  @property() href?: string;
  @property() target?: string;
  @property() type: 'button' | 'submit' = 'button';
  @property({ type: Boolean, reflect: true }) disabled = false;
  @property({ type: Boolean, reflect: true }) block = false;

  static styles = [
    reset,
    css`
    :host { display: inline-block; }
    :host([block]) { display: block; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 0.5em;
      width: 100%; min-height: 44px; padding: 0.6em 1.25em;
      font: inherit; font-weight: var(--fw-semibold); font-size: var(--fs-md); line-height: 1.2;
      text-decoration: none; cursor: pointer; white-space: nowrap;
      border: 1.5px solid transparent; border-radius: var(--radius-md);
      transition: background var(--dur) var(--ease), border-color var(--dur) var(--ease),
        color var(--dur) var(--ease), transform var(--dur-fast) var(--ease);
    }
    .btn:active { transform: translateY(1px); }
    .btn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
    :host([size='sm']) .btn { min-height: 36px; padding: 0.4em 0.9em; font-size: var(--fs-sm); }
    :host([size='lg']) .btn { min-height: 52px; padding: 0.75em 1.6em; font-size: var(--fs-lg); }

    :host([variant='primary']) .btn { background: var(--c-primary); color: var(--c-on-primary); }
    :host([variant='primary']) .btn:hover { background: var(--c-primary-hover); }
    :host([variant='accent']) .btn { background: var(--c-accent); color: var(--c-on-accent); }
    :host([variant='accent']) .btn:hover { background: var(--c-accent-hover); }
    :host([variant='secondary']) .btn { background: transparent; color: var(--c-primary); border-color: currentColor; }
    :host([variant='secondary']) .btn:hover { background: var(--c-primary-soft); }
    :host([variant='ghost']) .btn { background: transparent; color: var(--c-text); }
    :host([variant='ghost']) .btn:hover { background: var(--c-surface-2); }

    :host([disabled]) .btn { opacity: 0.5; pointer-events: none; }
  `,
  ];

  render() {
    return this.href
      ? html`<a class="btn" part="button" href=${this.href} target=${ifDefined(this.target)}
          rel=${ifDefined(this.target === '_blank' ? 'noopener' : undefined)}
          aria-disabled=${this.disabled ? 'true' : 'false'}><slot></slot></a>`
      : html`<button class="btn" part="button" type=${this.type} ?disabled=${this.disabled}
          @click=${this.onClick}><slot></slot></button>`;
  }

  private onClick() {
    if (this.type === 'submit') this.closest('form')?.requestSubmit();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-button': WaioButton;
  }
}
