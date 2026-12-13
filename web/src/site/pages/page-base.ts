import { LightElement } from '../ui';

/**
 * Base for routed pages: light DOM (template CSS), re-renders on language change and reports its
 * title to the app shell (which sets document.title).
 */
export abstract class PageBase extends LightElement {
  /** Localised page title; null = site name only. */
  protected abstract pageTitle(): string | null;

  protected updated() {
    this.dispatchEvent(new CustomEvent('waio-title', { detail: this.pageTitle(), bubbles: true, composed: true }));
  }
}
