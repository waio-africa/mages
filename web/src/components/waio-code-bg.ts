import { LitElement, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';

/**
 * Animated "source code" backdrop, drawn on a <canvas>: columns of code glyphs fall like a
 * terminal rain, and glyphs close to the pointer light up. Purely decorative (aria-hidden).
 * Pauses when scrolled out of view or when the tab is hidden; a single still frame is
 * drawn when the visitor prefers reduced motion.
 *
 *   density : "hero" (rich) or "banner" (sparser, for inner pages)
 */
const GLYPHS = [
  '0', '1', '0', '1', '0', '1', '{', '}', '(', ')', '[', ']', ';', '<', '>', '/', '=', '+', '*', '&', '|', '#', '%', '!', '~', ':',
  'int', 'for', 'if', 'O(n)', 'dp', 'bfs', 'dfs', 'ac', 'wa', 'tle', '→',
];

interface Column {
  x: number;
  y: number;
  speed: number;
  len: number;
  chars: string[];
}

@customElement('waio-code-bg')
export class WaioCodeBg extends LitElement {
  @property({ reflect: true }) density: 'hero' | 'banner' = 'hero';

  createRenderRoot() {
    return this;
  }

  private canvas?: HTMLCanvasElement;
  private ctx?: CanvasRenderingContext2D | null;
  private cols: Column[] = [];
  private w = 0;
  private h = 0;
  private cell = 20;
  private raf = 0;
  private visible = true;
  private last = 0;
  private mouse = { x: -9999, y: -9999 };
  /** Glyph colour (RGB); the hero and banners are always dark. */
  private ink = '255,255,255';
  private io?: IntersectionObserver;
  private ro?: ResizeObserver;
  private reduced = false;

  render() {
    return html`<canvas aria-hidden="true"></canvas>`;
  }

  firstUpdated() {
    this.canvas = this.querySelector('canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d');
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this);
    this.io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this.kick();
    });
    this.io.observe(this);
    this.parentElement?.addEventListener('pointermove', this.onMove);
    this.parentElement?.addEventListener('pointerleave', this.onLeave);
    document.addEventListener('visibilitychange', this.kick);
    this.resize();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.ro?.disconnect();
    this.io?.disconnect();
    this.parentElement?.removeEventListener('pointermove', this.onMove);
    this.parentElement?.removeEventListener('pointerleave', this.onLeave);
    document.removeEventListener('visibilitychange', this.kick);
  }

  private onMove = (e: Event) => {
    const r = this.getBoundingClientRect();
    const p = e as PointerEvent;
    this.mouse = { x: p.clientX - r.left, y: p.clientY - r.top };
  };
  private onLeave = () => {
    this.mouse = { x: -9999, y: -9999 };
  };

  private kick = () => {
    if (!this.raf && this.visible && !document.hidden && !this.reduced) this.raf = requestAnimationFrame(this.frame);
  };

  private pick() {
    return GLYPHS[(Math.random() * GLYPHS.length) | 0];
  }

  private resize() {
    if (!this.canvas || !this.ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = this.clientWidth;
    this.h = this.clientHeight;
    this.canvas.width = Math.max(1, Math.floor(this.w * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cell = this.w < 600 ? 18 : 22;
    const n = Math.ceil(this.w / this.cell);
    const step = this.density === 'banner' ? 5 : 3; // sparse: a faint texture, not a feature
    this.cols = [];
    for (let i = 0; i < n; i += step) {
      const len = 6 + ((Math.random() * 14) | 0);
      this.cols.push({
        x: i * this.cell,
        y: Math.random() * this.h,
        speed: 10 + Math.random() * 22,
        len,
        chars: Array.from({ length: len }, () => this.pick()),
      });
    }
    this.draw(0);
    this.kick();
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (!this.visible || document.hidden) return;
    const dt = Math.min((now - (this.last || now)) / 1000, 0.05);
    this.last = now;
    this.draw(dt);
    this.raf = requestAnimationFrame(this.frame);
  };

  private draw(dt: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const { w, h, cell } = this;
    ctx.clearRect(0, 0, w, h);
    ctx.font = `500 ${cell - 7}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textBaseline = 'top';
    for (const c of this.cols) {
      c.y += c.speed * dt;
      if (c.y - c.len * cell > h) {
        c.y = -cell;
        c.speed = 10 + Math.random() * 22;
      }
      for (let k = 0; k < c.len; k++) {
        const y = c.y - k * cell;
        if (y < -cell || y > h) continue;
        if (dt > 0 && Math.random() < 0.012) c.chars[k] = this.pick();
        const fade = 1 - k / c.len;
        const dx = c.x - this.mouse.x;
        const dy = y - this.mouse.y;
        const near = Math.max(0, 1 - Math.hypot(dx, dy) / 150);
        // Very faint: barely-there glyphs, a slightly brighter head, a soft glow near the pointer.
        const alpha = k === 0 ? 0.045 + near * 0.06 : 0.008 + fade * 0.018 + near * 0.04;
        ctx.fillStyle = `rgba(${this.ink},${alpha})`;
        ctx.fillText(c.chars[k], c.x, y);
      }
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-code-bg': WaioCodeBg;
  }
}
