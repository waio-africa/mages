import { LitElement, css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

/**
 * Sorting algorithms, drawn live. Each algorithm is a generator that yields one step at a time
 * ({ kind: 'cmp' | 'swap' | 'set', at: indices }), so the same loop counts comparisons and animates.
 * Decorative + educational: aria-hidden canvas, real buttons to pick the algorithm, static under reduced motion.
 */
type Step = { kind: 'cmp' | 'swap' | 'set'; at: number[] };
type Algo = { name: string; big: string; spf: number; run: (a: number[]) => Generator<Step> };

function* bubble(a: number[]): Generator<Step> {
  for (let i = a.length; i > 1; i--)
    for (let j = 0; j < i - 1; j++) {
      yield { kind: 'cmp', at: [j, j + 1] };
      if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; yield { kind: 'swap', at: [j, j + 1] }; }
    }
}
function* insertion(a: number[]): Generator<Step> {
  for (let i = 1; i < a.length; i++)
    for (let j = i; j > 0; j--) {
      yield { kind: 'cmp', at: [j - 1, j] };
      if (a[j - 1] <= a[j]) break;
      [a[j - 1], a[j]] = [a[j], a[j - 1]]; yield { kind: 'swap', at: [j - 1, j] };
    }
}
function* selection(a: number[]): Generator<Step> {
  for (let i = 0; i < a.length - 1; i++) {
    let m = i;
    for (let j = i + 1; j < a.length; j++) { yield { kind: 'cmp', at: [m, j] }; if (a[j] < a[m]) m = j; }
    if (m !== i) { [a[i], a[m]] = [a[m], a[i]]; yield { kind: 'swap', at: [i, m] }; }
  }
}
function* quick(a: number[], lo = 0, hi = a.length - 1): Generator<Step> {
  if (lo >= hi) return;
  let p = lo;
  for (let j = lo; j < hi; j++) {
    yield { kind: 'cmp', at: [j, hi] };
    if (a[j] < a[hi]) { [a[p], a[j]] = [a[j], a[p]]; yield { kind: 'swap', at: [p, j] }; p++; }
  }
  [a[p], a[hi]] = [a[hi], a[p]]; yield { kind: 'swap', at: [p, hi] };
  yield* quick(a, lo, p - 1); yield* quick(a, p + 1, hi);
}
function* merge(a: number[]): Generator<Step> {
  const n = a.length;
  for (let w = 1; w < n; w *= 2)
    for (let lo = 0; lo < n; lo += 2 * w) {
      const mid = Math.min(lo + w, n), hi = Math.min(lo + 2 * w, n), L = a.slice(lo, mid), R = a.slice(mid, hi);
      let i = 0, j = 0, k = lo;
      while (i < L.length || j < R.length) {
        if (i < L.length && j < R.length) yield { kind: 'cmp', at: [lo + i, mid + j] };
        a[k] = j >= R.length || (i < L.length && L[i] <= R[j]) ? L[i++] : R[j++];
        yield { kind: 'set', at: [k++] };
      }
    }
}
function* heap(a: number[]): Generator<Step> {
  const down = function* (i: number, n: number): Generator<Step> {
    for (;;) {
      let m = i; const l = 2 * i + 1, r = l + 1;
      if (l < n) { yield { kind: 'cmp', at: [m, l] }; if (a[l] > a[m]) m = l; }
      if (r < n) { yield { kind: 'cmp', at: [m, r] }; if (a[r] > a[m]) m = r; }
      if (m === i) return;
      [a[i], a[m]] = [a[m], a[i]]; yield { kind: 'swap', at: [i, m] }; i = m;
    }
  };
  for (let i = (a.length >> 1) - 1; i >= 0; i--) yield* down(i, a.length);
  for (let e = a.length - 1; e > 0; e--) { [a[0], a[e]] = [a[e], a[0]]; yield { kind: 'swap', at: [0, e] }; yield* down(0, e); }
}

const ALGOS: Algo[] = [
  { name: 'bubble', big: 'O(n²)', spf: 7, run: bubble },
  { name: 'insertion', big: 'O(n²)', spf: 5, run: insertion },
  { name: 'selection', big: 'O(n²)', spf: 7, run: selection },
  { name: 'quick', big: 'O(n log n)', spf: 1, run: quick },
  { name: 'merge', big: 'O(n log n)', spf: 1, run: merge },
  { name: 'heap', big: 'O(n log n)', spf: 1, run: heap },
];

const INK = '#0e0e10', DIM = '#3b3b3b', OCHRE = '#e5e5e5', RED = '#f08a80', GREEN = '#e5e5e5';

@customElement('waio-sort-viz')
export class WaioSortViz extends LitElement {
  /** compact = no controls, short canvas, always cycles (decorative strip). */
  @property({ type: Boolean, reflect: true }) compact = false;
  /** background = fills its parent (or the viewport with `fixed`), dim bars, no chrome, pinned to `algo`. */
  @property({ type: Boolean, reflect: true }) background = false;
  @property({ type: Boolean, reflect: true }) fixed = false;
  @property() algo = '';
  @state() private ai = 0;
  @state() private cmp = 0;
  @state() private swp = 0;
  @state() private phase: 'run' | 'done' = 'run';

  private a: number[] = [];
  private gen?: Generator<Step>;
  private hi: Step | null = null;
  private sweep = -1;
  private raf = 0;
  private hold = 0;
  private pinned = false;
  private visible = true;
  private io?: IntersectionObserver;
  private ro?: ResizeObserver;
  private cv!: HTMLCanvasElement;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  static styles = css`
    :host { display: block; border: 1px solid #303030; border-radius: 12px; background: #0e0e10; color: #ededed; font: 13px/1.5 'JetBrains Mono', ui-monospace, monospace; overflow: hidden; }
    .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 10px 14px; border-bottom: 1px solid #303030; color: #a3a3a3; }
    .bar .dots { display: flex; gap: 6px; } .dots i { width: 9px; height: 9px; border-radius: 50%; background: #2a2a2a; }
    .tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-left: auto; }
    button { font: inherit; color: #a3a3a3; background: transparent; border: 1px solid transparent; border-radius: 6px; padding: 3px 9px; cursor: pointer; }
    button:hover { color: #ededed; border-color: #2a2a2a; }
    button[aria-pressed='true'] { color: #0e0e10; background: #e5e5e5; }
    button:focus-visible { outline: 2px solid #e5e5e5; outline-offset: 2px; }
    canvas { display: block; width: 100%; height: 220px; }
    :host([compact]) canvas { height: 84px; }
    .stats { display: flex; flex-wrap: wrap; gap: 4px 18px; padding: 9px 14px; border-top: 1px solid #303030; color: #a3a3a3; }
    .stats b { color: #e5e5e5; font-weight: 600; } .ok { color: #e5e5e5; }
    .fn { color: #ededed; } .fn::before { content: '$ '; color: #e5e5e5; }
    :host([compact]) .bar, :host([compact]) .stats, :host([background]) .bar, :host([background]) .stats { display: none; }
    :host([background]) { position: absolute; inset: 0; border: 0; border-radius: 0; pointer-events: none; z-index: 0; }
    :host([background][fixed]) { position: fixed; z-index: -1; }
    :host([background]) canvas { height: 100%; }
  `;

  render() {
    const al = ALGOS[this.ai];
    return html`
      <div class="bar"><span class="dots"><i></i><i></i><i></i></span><span>sort_lab</span>
        <span class="tabs" role="group" aria-label="Algorithm">
          ${ALGOS.map((x, i) => html`<button type="button" aria-pressed=${i === this.ai} @click=${() => this.pick(i)}>${x.name}</button>`)}
          <button type="button" @click=${() => this.restart()} aria-label="Shuffle">shuf</button>
        </span></div>
      <canvas aria-hidden="true"></canvas>
      <div class="stats">
        <span class="fn">${al.name}_sort(a)</span><span>${al.big}</span>
        <span>cmp <b>${this.cmp}</b></span><span>swp <b>${this.swp}</b></span>
        <span class=${this.phase === 'done' ? 'ok' : ''}>${this.phase === 'done' ? '✔ sorted' : 'running…'}</span>
      </div>`;
  }

  firstUpdated() {
    this.cv = this.renderRoot.querySelector('canvas')!;
    this.ro = new ResizeObserver(() => { const k = devicePixelRatio; this.cv.width = this.cv.clientWidth * k; this.cv.height = this.cv.clientHeight * k; this.draw(); });
    this.ro.observe(this.cv);
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; });
    this.io.observe(this);
    const pin = ALGOS.findIndex((x) => x.name === this.algo);
    if (pin >= 0) { this.ai = pin; this.pinned = true; }
    this.restart();
    if (!this.reduced) this.raf = requestAnimationFrame(this.loop);
  }

  disconnectedCallback() { super.disconnectedCallback(); cancelAnimationFrame(this.raf); this.io?.disconnect(); this.ro?.disconnect(); }

  private pick(i: number) { this.ai = i; this.pinned = true; this.restart(); }

  private restart() {
    const n = this.background ? (innerWidth < 600 ? 40 : 72) : this.compact || innerWidth < 600 ? 36 : 56;
    this.a = Array.from({ length: n }, (_, i) => i + 1);
    for (let i = n - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [this.a[i], this.a[j]] = [this.a[j], this.a[i]]; }
    this.cmp = 0; this.swp = 0; this.hi = null; this.sweep = -1; this.hold = 0; this.phase = 'run';
    this.gen = ALGOS[this.ai].run(this.a);
    if (this.reduced) { for (const s of this.gen) this.count(s); this.gen = undefined; this.phase = 'done'; this.sweep = n; this.draw(); }
  }

  private count(s: Step) { if (s.kind === 'cmp') this.cmp++; else if (s.kind === 'swap') this.swp++; }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible) return;
    if (this.gen) {
      for (let i = 0; i < ALGOS[this.ai].spf; i++) {
        const r = this.gen.next();
        if (r.done) { this.gen = undefined; this.hi = null; this.sweep = 0; break; }
        this.hi = r.value; this.count(r.value);
      }
    } else if (this.sweep >= 0 && this.sweep < this.a.length) {
      this.sweep += 2;
      if (this.sweep >= this.a.length) { this.phase = 'done'; this.hold = performance.now(); }
    } else if (this.phase === 'done' && performance.now() - this.hold > 2200) {
      if (!this.pinned) this.ai = (this.ai + 1) % ALGOS.length;
      this.restart();
    }
    this.draw();
  };

  private draw() {
    const c = this.cv; if (!c) return;
    const g = c.getContext('2d')!, n = this.a.length, w = c.width, h = c.height, gap = Math.max(1, w / n * 0.18), bw = w / n;
    g.fillStyle = INK; g.fillRect(0, 0, w, h);
    const bg = this.background; g.globalAlpha = bg ? 0.5 : 1;
    for (let i = 0; i < n; i++) {
      const bh = (this.a[i] / n) * (bg ? h * 0.62 : h - 6);
      g.fillStyle = i < this.sweep ? GREEN : this.hi?.at.includes(i) ? (this.hi.kind === 'swap' ? RED : OCHRE) : DIM;
      g.fillRect(i * bw + gap / 2, h - bh, bw - gap, bh);
    }
    g.globalAlpha = 1;
  }
}

declare global { interface HTMLElementTagNameMap { 'waio-sort-viz': WaioSortViz; } }
