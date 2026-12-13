import { LitElement, css, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { LocaleController, t } from '../lib/i18n';
import { shared } from '../styles/shared';
import '../components/waio-header';
import '../components/waio-footer';
import '../components/waio-hero';
import '../components/waio-section';
import '../components/waio-card';
import '../components/waio-button';
import '../components/waio-badge';
import '../components/waio-pattern';
import '../components/waio-logo';
import '../components/waio-tabs';
import '../components/waio-dialog';
import '../components/waio-country-row';

const SWATCHES: [token: string, label: string][] = [
  ['--c-primary', 'Indigo: primary'],
  ['--c-accent', 'Ochre: accent'],
  ['--c-green', 'Forest: secondary'],
  ['--c-bg', 'Sand: background'],
  ['--c-surface', 'Surface'],
  ['--c-surface-2', 'Surface 2'],
  ['--c-text', 'Text'],
  ['--c-text-muted', 'Muted text'],
  ['--c-border', 'Border'],
  ['--c-danger', 'Danger'],
  ['--c-gold', 'Gold medal'],
  ['--c-silver', 'Silver medal'],
  ['--c-bronze', 'Bronze medal'],
];

/** Design-system review page: tokens and every base component, in both themes. */
@customElement('waio-styleguide')
export class WaioStyleguide extends LitElement {
  @state() private dialogOpen = false;
  @state() private tick = 0;
  private i18n = new LocaleController(this);

  static styles = [
    ...shared,
    css`
      :host { display: block; }
      .swatches { display: grid; gap: var(--sp-3); grid-template-columns: repeat(auto-fill, minmax(min(100%, 170px), 1fr)); }
      .swatch { border: 1px solid var(--c-border); border-radius: var(--radius-md); overflow: hidden; background: var(--c-surface); }
      .chip { height: 64px; border-bottom: 1px solid var(--c-border); }
      .swatch div:last-child { padding: var(--sp-2) var(--sp-3); font-size: var(--fs-xs); }
      .swatch code { color: var(--c-text-muted); }
      .type > * { margin-bottom: var(--sp-3); }
      .row { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; margin-bottom: var(--sp-4); }
      .panel { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-lg); padding: var(--sp-5); }
      .logos { display: flex; flex-wrap: wrap; gap: var(--sp-7); align-items: center; font-size: 1.2rem; }
      .pattern-demo { display: grid; gap: var(--sp-4); }
      .pattern-demo waio-pattern[variant='band'] { border: 1px dashed var(--c-border); }
      pre {
        background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-md);
        padding: var(--sp-4); overflow-x: auto; margin: 0;
      }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('waio-theme-change', this.refresh);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', this.refresh);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('waio-theme-change', this.refresh);
  }
  private refresh = () => requestAnimationFrame(() => this.tick++);

  private value(token: string) {
    return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  }

  render() {
    void this.i18n;
    void this.tick;
    return html`
      <waio-header></waio-header>

      <waio-hero tone="primary" size="lg" eyebrow="Styleguide · v0.1: for review" heading="WAIO design system">
        Institutional and IOI-like, with light West African accents: an indigo and ochre palette, and one
        bogolan-inspired pattern band used sparingly.
        <waio-button slot="actions" variant="accent" size="lg">${t('hero.prepare')}</waio-button>
        <waio-button slot="actions" variant="secondary" size="lg">${t('hero.edition')}</waio-button>
      </waio-hero>

      <waio-section eyebrow="Brand" heading="Logo (placeholder)">
        <div class="panel logos">
          <waio-logo></waio-logo>
          <waio-logo product="mages"></waio-logo>
          <waio-logo compact></waio-logo>
        </div>
      </waio-section>

      <waio-section tone="alt" eyebrow="Tokens" heading="Colour">
        <p slot="intro">Every text/background pair is checked for WCAG AA in <code>contrast.test.ts</code>. Toggle the theme in the header to compare.</p>
        <div class="swatches">
          ${SWATCHES.map(
            ([tok, label]) => html`<div class="swatch">
              <div class="chip" style="background: var(${tok})"></div>
              <div><strong>${label}</strong><br /><code>${tok}</code><br /><code>${this.value(tok)}</code></div>
            </div>`,
          )}
        </div>
      </waio-section>

      <waio-section eyebrow="Tokens" heading="Typography">
        <p slot="intro">Outfit for headings, Lexend for body text (chosen for young readers), JetBrains Mono for code.</p>
        <div class="panel type">
          <h1>Code. Compete. Connect.</h1>
          <h2>WAIO 2027 Edition</h2>
          <h3>International Scientific Committee</h3>
          <h4>Contest day 1: 4 tasks, 5 hours</h4>
          <p>Body copy: the West African Informatics Olympiad brings together young programmers from member
            countries to solve algorithmic problems. <a href="#">An inline link</a>.</p>
          <p class="muted">Muted text for secondary information and metadata.</p>
          <div class="eyebrow">Eyebrow label</div>
          <ul class="diamonds"><li>Diamond bullets echo the pattern band</li><li>Used for regulation lists</li></ul>
          <pre><code>#include &lt;bits/stdc++.h&gt;
int main() { std::ios::sync_with_stdio(false); }</code></pre>
        </div>
      </waio-section>

      <waio-section tone="alt" eyebrow="Motif" heading="Pattern band">
        <p slot="intro">This is the only cultural motif. It sits under the header, on the hero edge, on section dividers and in the footer, at 6–10% opacity.</p>
        <div class="pattern-demo">
          <waio-pattern variant="band"></waio-pattern>
          <waio-pattern variant="band" strength="0.35"></waio-pattern>
          <waio-pattern variant="divider"></waio-pattern>
        </div>
      </waio-section>

      <waio-section eyebrow="Components" heading="Buttons & badges">
        <div class="row">
          <waio-button>Primary</waio-button>
          <waio-button variant="accent">Accent CTA</waio-button>
          <waio-button variant="secondary">Secondary</waio-button>
          <waio-button variant="ghost">Ghost</waio-button>
          <waio-button disabled>Disabled</waio-button>
        </div>
        <div class="row">
          <waio-button size="sm">Small</waio-button>
          <waio-button size="lg" variant="accent">Large</waio-button>
        </div>
        <div class="row">
          <waio-badge>Neutral</waio-badge>
          <waio-badge tone="primary">Informatics</waio-badge>
          <waio-badge tone="accent">${t('countries.onboarding')}</waio-badge>
          <waio-badge tone="success">Accepted</waio-badge>
          <waio-badge tone="danger">Wrong answer</waio-badge>
          <waio-badge tone="gold">Gold</waio-badge>
          <waio-badge tone="silver">Silver</waio-badge>
          <waio-badge tone="bronze">Bronze</waio-badge>
        </div>
      </waio-section>

      <waio-section tone="alt" eyebrow="Components" heading="News & info cards" more-href="#" more-label="All news">
        <div class="grid">
          <waio-card href="#" eyebrow="12 Nov 2026" heading="WAIO 2027: Call for Tasks is open">
            The International Scientific Committee invites task proposals for the 2027 edition.
          </waio-card>
          <waio-card href="#" eyebrow="Regulations" heading="Delegations and eligibility">
            Each country sends one Team Leader and up to six contestants.
          </waio-card>
          <waio-card accent eyebrow="Mages" heading="Start preparing">
            Lessons in informatics and AI, practice tasks and mock contests.
            <waio-button slot="footer" size="sm" variant="secondary">${t('hero.prepare')}</waio-button>
          </waio-card>
        </div>
      </waio-section>

      <waio-section eyebrow="Components" heading="Participating countries">
        <waio-country-list join-href="#"></waio-country-list>
      </waio-section>

      <waio-section tone="alt" eyebrow="Components" heading="Tabs & dialog">
        <waio-tabs>
          <div label="Informatics"><p>C++ and Python: algorithms, data structures, olympiad tasks.</p></div>
          <div label="Artificial Intelligence"><p>Python, data and first models, prepared for the AI track.</p></div>
          <div label="Mock contests"><p>Timed contests in the official format: 4 tasks, 5 hours.</p></div>
        </waio-tabs>
        <div class="row" style="margin-top: var(--sp-5)">
          <waio-button variant="secondary" @click=${() => (this.dialogOpen = true)}>Open dialog</waio-button>
        </div>
        <waio-dialog heading="Submit solution?" ?open=${this.dialogOpen} @close=${() => (this.dialogOpen = false)}>
          <p>Your code will be compiled and run on all test cases. Subtask scores update when judging ends.</p>
          <waio-button slot="actions" variant="ghost" @click=${() => (this.dialogOpen = false)}>Cancel</waio-button>
          <waio-button slot="actions" @click=${() => (this.dialogOpen = false)}>Submit</waio-button>
        </waio-dialog>
      </waio-section>

      <waio-footer></waio-footer>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-styleguide': WaioStyleguide;
  }
}
