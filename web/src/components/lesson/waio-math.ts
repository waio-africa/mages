import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';

/**
 * KaTeX math, loaded on first use. KaTeX's @font-face rules only work at document
 * level, so its stylesheet is added to <head> once and adopted into each shadow root.
 */
let katexReady: Promise<{ render: (tex: string, display: boolean) => string; sheet: CSSStyleSheet | string }> | null = null;

function loadKatex() {
  katexReady ??= Promise.all([import('katex'), import('katex/dist/katex.min.css?inline')]).then(([k, cssMod]) => {
    const cssText = (cssMod as { default: string }).default;
    if (!document.getElementById('katex-css')) {
      const style = Object.assign(document.createElement('style'), { id: 'katex-css', textContent: cssText });
      document.head.append(style);
    }
    let sheet: CSSStyleSheet | string = cssText;
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(cssText);
    } catch {
      /* older browsers: fall back to a <style> tag */
    }
    return {
      render: (tex: string, display: boolean) => k.default.renderToString(tex, { displayMode: display, throwOnError: false, output: 'htmlAndMathml' }),
      sheet,
    };
  });
  return katexReady;
}

@customElement('waio-math')
export class WaioMath extends LitElement {
  @property() tex = '';
  @property({ type: Boolean, reflect: true }) display = false;
  @state() private rendered = '';
  @state() private cssText = '';

  static styles = css`
    :host { display: inline; }
    :host([display]) { display: block; margin: var(--sp-4) 0; overflow-x: auto; overflow-y: hidden; text-align: center; }
    .raw { font-family: var(--font-mono); }
  `;

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has('tex') || changed.has('display')) {
      loadKatex().then(({ render, sheet }) => {
        if (typeof sheet === 'string') this.cssText = sheet;
        else if (this.shadowRoot && !this.shadowRoot.adoptedStyleSheets.includes(sheet)) {
          this.shadowRoot.adoptedStyleSheets = [...this.shadowRoot.adoptedStyleSheets, sheet];
        }
        this.rendered = render(this.tex, this.display);
      });
    }
  }

  render() {
    if (!this.rendered) return html`<span class="raw">${this.tex}</span>`;
    return html`${this.cssText ? html`<style>${this.cssText}</style>` : ''}${unsafeHTML(this.rendered)}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-math': WaioMath;
  }
}
