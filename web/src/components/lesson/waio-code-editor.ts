import { LitElement, css, html } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { reset } from '../../styles/shared';

/**
 * CodeMirror 6 editor (loaded on first use). Fires `input` with the new value.
 *   <waio-code-editor lang="python" .value=${code}></waio-code-editor>
 */
@customElement('waio-code-editor')
export class WaioCodeEditor extends LitElement {
  @property() lang: 'python' | 'cpp' | 'text' = 'python';
  @property() label = 'Code editor';
  @property({ type: Boolean }) readonly = false;
  @query('.host') private host!: HTMLElement;

  private initial = '';
  private view?: import('@codemirror/view').EditorView;

  static styles = [
    reset,
    css`
      :host { display: block; }
      .host { min-height: var(--editor-min, 3em); background: #18181c; display: grid; }
      .host > .cm-editor { min-height: var(--editor-min, 3em); }
      .fallback { width: 100%; min-height: 8em; border: 0; resize: vertical; padding: var(--sp-4); background: #18181c; color: #ecebe6; font: 0.9rem/1.65 var(--font-mono); }
    `,
  ];

  get value(): string {
    return this.view ? this.view.state.doc.toString() : this.initial;
  }
  set value(v: string) {
    this.initial = v;
    if (this.view && v !== this.view.state.doc.toString()) {
      this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: v } });
    }
  }

  firstUpdated() {
    this.init();
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated && !this.view) this.init();
  }

  private async init() {
    const [{ EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection }, { EditorState }, cmds, lang, langPy, langCpp, { tags }] =
      await Promise.all([
        import('@codemirror/view'),
        import('@codemirror/state'),
        import('@codemirror/commands'),
        import('@codemirror/language'),
        import('@codemirror/lang-python'),
        import('@codemirror/lang-cpp'),
        import('@lezer/highlight'),
      ]);
    if (this.view || !this.isConnected) return;
    const language = this.lang === 'cpp' ? langCpp.cpp() : this.lang === 'python' ? langPy.python() : [];
    const theme = EditorView.theme(
      {
        '&': { color: '#ecebe6', backgroundColor: '#18181c', fontSize: '0.9rem' },
        '.cm-content': { fontFamily: 'var(--font-mono)', caretColor: '#d4d4d4', padding: '12px 0' },
        '.cm-gutters': { backgroundColor: '#1c1c21', color: '#757575', border: 'none' },
        '.cm-activeLine': { backgroundColor: 'rgb(255 255 255 / 0.04)' },
        '.cm-activeLineGutter': { backgroundColor: 'rgb(255 255 255 / 0.06)' },
        '&.cm-focused': { outline: '3px solid var(--c-focus)', outlineOffset: '-3px' },
        '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: '#4b4b4b !important' },
        '.cm-cursor': { borderLeftColor: '#d4d4d4' },
      },
      { dark: true },
    );
    const highlight = lang.syntaxHighlighting(
      lang.HighlightStyle.define([
        { tag: tags.keyword, color: '#c3a6ff' },
        { tag: tags.string, color: '#e8b960' },
        { tag: tags.number, color: '#ff9e7a' },
        { tag: tags.comment, color: '#979797', fontStyle: 'italic' },
        { tag: tags.function(tags.variableName), color: '#8fd3ff' },
        { tag: [tags.typeName, tags.className], color: '#7fd6c2' },
        { tag: [tags.bool, tags.null], color: '#ff9e7a' },
      ]),
    );
    this.view = new EditorView({
      parent: this.host,
      root: this.shadowRoot!,
      state: EditorState.create({
        doc: this.initial,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          drawSelection(),
          cmds.history(),
          lang.indentOnInput(),
          lang.bracketMatching(),
          keymap.of([...cmds.defaultKeymap, ...cmds.historyKeymap, cmds.indentWithTab]),
          EditorState.tabSize.of(4),
          EditorView.contentAttributes.of({ 'aria-label': this.label }),
          EditorState.readOnly.of(this.readonly),
          language,
          highlight,
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) this.dispatchEvent(new CustomEvent('input', { detail: u.state.doc.toString() }));
          }),
        ],
      }),
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.view?.destroy();
    this.view = undefined;
  }

  render() {
    return html`<div class="host"></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-code-editor': WaioCodeEditor;
  }
}
