import { LitElement, css, html, svg, type SVGTemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { reset } from '../styles/shared';

/** Five-point star polygon points centred on (cx, cy) with outer radius r. */
function star(cx: number, cy: number, r: number, fill: string): SVGTemplateResult {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.382;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return svg`<polygon points=${pts.join(' ')} fill=${fill} />`;
}

const vertical = (a: string, b: string, c: string) => svg`
  <rect width="10" height="20" fill=${a} /><rect x="10" width="10" height="20" fill=${b} />
  <rect x="20" width="10" height="20" fill=${c} />`;
const horizontal = (a: string, b: string, c: string) => svg`
  <rect width="30" height="6.67" fill=${a} /><rect y="6.67" width="30" height="6.67" fill=${b} />
  <rect y="13.33" width="30" height="6.67" fill=${c} />`;

/** Simplified 3:2 flags for member countries (inline SVG: no emoji, renders on Windows). */
const FLAGS: Record<string, SVGTemplateResult> = {
  ML: vertical('#14b53a', '#fcd116', '#ce1126'),
  SN: svg`${vertical('#00853f', '#fdef42', '#e31b23')}${star(15, 10, 3.6, '#00853f')}`,
  GM: svg`
    <rect width="30" height="20" fill="#fff" />
    <rect width="30" height="6.2" fill="#ce1126" /><rect y="7.4" width="30" height="5.2" fill="#0c1c8c" />
    <rect y="13.8" width="30" height="6.2" fill="#3a7728" />`,
  TG: svg`
    ${[0, 1, 2, 3, 4].map((i) => svg`<rect y=${i * 4} width="30" height="4" fill=${i % 2 ? '#ffe000' : '#006a4e'} />`)}
    <rect width="12" height="12" fill="#d21034" />${star(6, 6, 3.6, '#fff')}`,
  BF: svg`<rect width="30" height="10" fill="#ef2b2d" /><rect y="10" width="30" height="10" fill="#009e49" />${star(15, 10, 3.6, '#fcd116')}`,
  NE: svg`${horizontal('#e05206', '#ffffff', '#0db02b')}<circle cx="15" cy="10" r="2.3" fill="#e05206" />`,
  NG: vertical('#008751', '#ffffff', '#008751'),
  GH: svg`${horizontal('#ce1126', '#fcd116', '#006b3f')}${star(15, 10, 3.2, '#000')}`,
};

@customElement('waio-country-flag')
export class WaioCountryFlag extends LitElement {
  /** ISO 3166-1 alpha-2 code. */
  @property() code = '';
  /** Accessible name; when empty the flag is decorative. */
  @property() label = '';

  static styles = [
    reset,
    css`
    :host { display: inline-block; width: 1.8em; line-height: 0; vertical-align: middle; }
    svg { width: 100%; height: auto; border-radius: 2px; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.12); }
    .unknown { fill: var(--c-surface-2); }
  `,
  ];

  render() {
    const body = FLAGS[this.code.toUpperCase()];
    return html`<svg viewBox="0 0 30 20" role=${this.label ? 'img' : 'presentation'}
      aria-label=${this.label || ''} aria-hidden=${this.label ? 'false' : 'true'}>
      ${body ?? svg`<rect class="unknown" width="30" height="20" />`}
    </svg>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-country-flag': WaioCountryFlag;
  }
}
