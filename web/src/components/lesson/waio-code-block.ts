import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import cpp from 'highlight.js/lib/languages/cpp';
import python from 'highlight.js/lib/languages/python';
import plaintext from 'highlight.js/lib/languages/plaintext';
import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { LocaleController, t } from '../../lib/i18n';
import { reset } from '../../styles/shared';

hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('python', python);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('plaintext', plaintext);
const ALIAS: Record<string, string> = { 'c++': 'cpp', c: 'cpp', py: 'python', sh: 'bash', shell: 'bash', console: 'bash', text: 'plaintext', txt: 'plaintext' };

/** Dark "spellbook" palette shared by every code surface (works in both themes). */
export const codeTheme = css`
  .hl { color: #ecebe6; }
  .hljs-keyword, .hljs-selector-tag, .hljs-built_in { color: #c3a6ff; }
  .hljs-type, .hljs-class .hljs-title { color: #7fd6c2; }
  .hljs-string, .hljs-meta .hljs-string { color: #e8b960; }
  .hljs-number, .hljs-literal { color: #ff9e7a; }
  .hljs-comment { color: #979797; font-style: italic; }
  .hljs-meta, .hljs-meta .hljs-keyword { color: #7fb4ff; }
  .hljs-title.function_, .hljs-function .hljs-title { color: #8fd3ff; }
  .hljs-variable, .hljs-params { color: #ecebe6; }
`;

/** Read-only, syntax-highlighted code with optional title and copy button. */
@customElement('waio-code-block')
export class WaioCodeBlock extends LitElement {
  @property() lang = 'text';
  @property() code = '';
  @property() title = '';
  @state() private copied = false;
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    codeTheme,
    css`
      :host { display: block; margin: var(--sp-4) 0; }
      .frame { border-radius: var(--radius-md); overflow: hidden; background: #18181c; border: 1px solid #2b2b2b; }
      .head { display: flex; align-items: center; gap: var(--sp-3); padding: 0.4rem 0.6rem 0.4rem 1rem; background: #202026; color: #bababa; font: 0.78rem var(--font-mono); }
      .head .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dots { display: flex; gap: 6px; }
      .dots i { width: 10px; height: 10px; border-radius: 50%; background: #3f3f3f; }
      .dots i:nth-child(1) { background: #ff5f57; } .dots i:nth-child(2) { background: #febc2e; } .dots i:nth-child(3) { background: #28c840; }
      button { border: 1px solid #3f3f3f; background: transparent; color: #d5d5d5; border-radius: 6px; padding: 0.2em 0.7em; font: inherit; cursor: pointer; }
      button:hover { background: #2f2f2f; }
      button:focus-visible { outline: 2px solid #d4d4d4; outline-offset: 1px; }
      pre { margin: 0; padding: var(--sp-4); overflow-x: auto; font: 0.9rem/1.65 var(--font-mono); tab-size: 4; }
    `,
  ];

  private async copy() {
    try {
      await navigator.clipboard.writeText(this.code);
      this.copied = true;
      setTimeout(() => (this.copied = false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  }

  render() {
    void this.i18n;
    const lang = ALIAS[this.lang] ?? this.lang;
    const highlighted = hljs.getLanguage(lang) ? hljs.highlight(this.code, { language: lang }).value : hljs.highlight(this.code, { language: 'plaintext' }).value;
    const label = this.title || (lang === 'plaintext' ? '' : lang);
    return html`<div class="frame">
      <div class="head">
        <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="name">${label}</span>
        <button type="button" @click=${this.copy}>${this.copied ? `✓ ${t('l.copied')}` : t('l.copy')}</button>
      </div>
      <pre><code class="hl">${unsafeHTML(highlighted)}</code></pre>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-code-block': WaioCodeBlock;
  }
}
