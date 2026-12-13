import { LitElement, css, html } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { LocaleController, t } from '../lib/i18n';
import { reset } from '../styles/shared';

/** Modal built on native <dialog> (focus trap + Esc for free). */
@customElement('waio-dialog')
export class WaioDialog extends LitElement {
  @property() heading = '';
  @property({ type: Boolean, reflect: true }) open = false;
  @query('dialog') private dialog!: HTMLDialogElement;
  private i18n = new LocaleController(this);

  static styles = [
    reset,
    css`
    dialog {
      width: min(560px, calc(100vw - 32px)); padding: 0; border: 1px solid var(--c-border);
      border-top: 4px solid var(--c-accent); border-radius: var(--radius-lg);
      background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow-lg);
    }
    dialog::backdrop { background: rgb(14 19 48 / 0.55); }
    header { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-4) var(--sp-5) 0; }
    h2 { font-family: var(--font-display); font-size: var(--fs-xl); margin: 0; }
    .body { padding: var(--sp-4) var(--sp-5); }
    .actions { display: flex; justify-content: flex-end; gap: var(--sp-2); padding: 0 var(--sp-5) var(--sp-5); }
    .x {
      width: 36px; height: 36px; border: 0; border-radius: var(--radius-sm); background: none;
      color: var(--c-text-muted); cursor: pointer; font-size: 1.4rem; line-height: 1;
    }
    .x:hover { background: var(--c-surface-2); color: var(--c-text); }
  `,
  ];

  updated(changed: Map<string, unknown>) {
    if (!changed.has('open')) return;
    if (this.open && !this.dialog.open) this.dialog.showModal();
    if (!this.open && this.dialog.open) this.dialog.close();
  }

  show() { this.open = true; }
  close() { this.open = false; }

  private onClose() {
    this.open = false;
    this.dispatchEvent(new CustomEvent('close'));
  }

  render() {
    void this.i18n;
    return html`<dialog @close=${this.onClose} aria-label=${this.heading}
      @click=${(e: Event) => e.target === this.dialog && this.close()}>
      <header>
        <h2>${this.heading}</h2>
        <button class="x" type="button" aria-label=${t('common.close')} @click=${this.close}>×</button>
      </header>
      <div class="body"><slot></slot></div>
      <div class="actions"><slot name="actions"></slot></div>
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-dialog': WaioDialog;
  }
}
