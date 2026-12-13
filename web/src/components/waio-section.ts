import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { reset, typography } from '../styles/shared';

/** Page section with optional eyebrow, heading, intro and a "see all" link. */
@customElement('waio-section')
export class WaioSection extends LitElement {
  @property() eyebrow?: string;
  @property() heading?: string;
  @property({ attribute: 'more-href' }) moreHref?: string;
  @property({ attribute: 'more-label' }) moreLabel?: string;
  @property({ reflect: true }) tone: 'default' | 'alt' = 'default';

  static styles = [
    reset,
    typography,
    css`
      :host { display: block; }
      :host([tone='alt']) { background: var(--c-surface); border-block: 1px solid var(--c-border); }
      .inner { max-width: var(--container); margin-inline: auto; padding: var(--sp-8) var(--gutter); }
      .head { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: var(--sp-3); margin-bottom: var(--sp-5); }
      h2 { font-size: var(--fs-2xl); margin: 0; }
      .eyebrow { margin-bottom: var(--sp-2); }
      .intro { color: var(--c-text-muted); max-width: 70ch; margin-top: var(--sp-2); }
      .more { font-weight: var(--fw-semibold); text-decoration: none; white-space: nowrap; }
      .more:hover { text-decoration: underline; }
    `,
  ];

  render() {
    return html`<section><div class="inner">
      ${this.heading || this.eyebrow
        ? html`<div class="head">
            <div>
              ${this.eyebrow ? html`<div class="eyebrow">${this.eyebrow}</div>` : null}
              ${this.heading ? html`<h2>${this.heading}</h2>` : null}
              <div class="intro"><slot name="intro"></slot></div>
            </div>
            ${this.moreHref ? html`<a class="more" href=${this.moreHref}>${this.moreLabel ?? '→'} →</a>` : null}
          </div>`
        : null}
      <slot></slot>
    </div></section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-section': WaioSection;
  }
}
