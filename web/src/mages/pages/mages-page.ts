import { LitElement, type CSSResultGroup } from 'lit';
import { LocaleController } from '../../lib/i18n';
import { magesMinimal, shared } from '../../styles/shared';

/** Base for portal pages: re-render on language change, report title to the shell. */
export abstract class MagesPage extends LitElement {
  static styles = [...shared];

  /** Every page gets the minimal layer last, so it wins over the page's own sizes. */
  protected static override finalizeStyles(styles?: CSSResultGroup) {
    return super.finalizeStyles([styles ?? [], magesMinimal]);
  }
  protected i18n = new LocaleController(this);

  protected abstract pageTitle(): string | null;

  protected updated() {
    this.dispatchEvent(new CustomEvent('waio-title', { detail: this.pageTitle(), bubbles: true, composed: true }));
  }
}
