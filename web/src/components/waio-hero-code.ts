import { LitElement, css, html } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';

/**
 * Hero background made of code: a WebGPU fragment shader (streams of 0/1 that react to the pointer),
 * with a Canvas 2D fallback, plus a "judge" editor that types a solution and prints a verdict.
 * Decorative only: aria-hidden, paused when off-screen, static under prefers-reduced-motion.
 */
const WGSL = /* wgsl */ `
struct U { res: vec2f, mouse: vec2f, time: f32, pad: f32 };
@group(0) @binding(0) var<uniform> u: U;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1, -1), vec2f(3, -1), vec2f(-1, 3));
  return vec4f(p[i], 0, 1);
}
fn h(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let cell = 20.0;
  let id = floor(fc.xy / cell);
  let f = fract(fc.xy / cell) - 0.5;
  let speed = 0.25 + h(vec2f(id.x, 1.0)) * 0.9;
  let head = fract(u.time * speed * 0.12 + h(vec2f(id.x, 7.0)));
  let y = id.y / (u.res.y / cell);
  let tail = fract(head - y);               // 0 at the head, 1 far behind
  let trail = pow(1.0 - tail, 5.0);
  let bit = h(id + floor(u.time * 1.5 * h(id))) > 0.5;
  var d: f32;
  if (bit) { d = abs(f.x) - 0.045; d = max(d, abs(f.y) - 0.3); }               // "1"
  else { d = abs(length(f * vec2f(1.0, 0.8)) - 0.22) - 0.04; }                  // "0"
  let glyph = 1.0 - smoothstep(0.0, 0.05, d);
  let m = 1.0 - smoothstep(0.0, 260.0, distance(fc.xy, u.mouse));
  let lit = trail * 0.42 + m * 0.9 + 0.05;
  let ink = vec3f(0.055, 0.055, 0.063);
  let ochre = vec3f(0.878, 0.663, 0.251);
  let col = mix(ink, ochre, glyph * clamp(lit, 0.0, 1.0));
  let vig = 1.0 - smoothstep(0.2, 1.2, distance(fc.xy / u.res, vec2f(0.3, 0.5)));  // calm zone behind the title
  return vec4f(mix(ink, col, 0.35 + 0.65 * (1.0 - vig * 0.75)), 1);
}`;

const SNIPPETS = [
  { file: 'sum_of_digits.cpp', ms: 12, code: `// contest/sum_of_digits.cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    long long n;
    cin >> n;
    int s = 0;
    for (; n; n /= 10) s += n % 10;
    cout << s << "\n";   // WAIO 2027
}` },
  { file: 'lower_bound.py', ms: 31, code: `# contest/lower_bound.py
def lower_bound(a, x):
    lo, hi = 0, len(a)
    while lo < hi:
        mid = (lo + hi) >> 1
        if a[mid] < x:
            lo = mid + 1
        else:
            hi = mid
    return lo   # O(log n)` },
];

@customElement('waio-hero-code')
export class WaioHeroCode extends LitElement {
  /** 'hero' = full effect + code window; 'banner' = calmer background only (inner pages). */
  @property({ reflect: true }) variant: 'hero' | 'banner' | 'bg' = 'hero';
  private canvas!: HTMLCanvasElement;
  private last = 0;
  @query('pre') private pre!: HTMLElement;
  @query('.verdict') private verdict!: HTMLElement;

  private raf = 0;
  private visible = true;
  private mouse = { x: -999, y: -999 };
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private io?: IntersectionObserver;
  private typing = 0;

  static styles = css`
    :host([variant='banner']) canvas { opacity: .4; }
    :host([variant='banner']) .win { display: none !important; }
    :host { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; background: #0e0e10; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .win {
      position: absolute;
      border: 1px solid #2a2a2a; border-radius: 10px;
      background: rgba(20, 20, 23, .88); backdrop-filter: blur(6px); font: 13px/1.6 'JetBrains Mono', ui-monospace, monospace; color: #ededed;
    }
    .win { display: block; left: 16px; right: 16px; top: auto; bottom: 16px; transform: none; width: auto; font-size: 11.5px; }
    pre { min-height: 0; height: 128px; padding: 10px 12px; }
    @media (min-width: 992px) {
      .win { left: auto; right: max(24px, calc((100vw - 1160px) / 2)); top: 50%; bottom: auto; transform: translateY(-50%); width: min(420px, 36vw); font-size: 13px; }
      pre { height: auto; min-height: 236px; padding: 14px 16px; }
    }
    :host([variant='bg']) { position: fixed; z-index: -1; }
    :host([variant='bg']) canvas { opacity: .22; }
    :host([variant='bg']) .win { display: none !important; }
    .bar { display: flex; gap: 6px; padding: 10px 14px; border-bottom: 1px solid #2a2a2a; color: #a3a3a3; font-size: 12px; }
    .bar i { width: 9px; height: 9px; border-radius: 50%; background: #2a2a2a; }
    pre { margin: 0; white-space: pre; overflow: hidden; }
    pre::after { content: ''; display: inline-block; width: .55em; height: 1.05em; margin-left: 1px; vertical-align: text-bottom; background: #e5e5e5; animation: blink 1s steps(1) infinite; }
    .verdict { padding: 10px 16px; border-top: 1px solid #2a2a2a; color: #d4d4d4; opacity: 0; transition: opacity .3s; }
    .verdict.on { opacity: 1; }
    .verdict b { color: #e5e5e5; font-weight: 600; }
    .kw { color: #c792ea; } .cm { color: #6b7894; font-style: italic; }
    pre { min-height: 0; height: 128px; padding: 10px 12px; }
    @media (min-width: 992px) { pre { height: auto; min-height: 236px; padding: 14px 16px; } }
    @keyframes blink { 50% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { pre::after { animation: none; } }
  `;

  render() {
    return html`<canvas aria-hidden="true"></canvas>
      <div class="win" aria-hidden="true">
        <div class="bar"><i></i><i></i><i></i><span class="file">sum_of_digits.cpp</span></div>
        <pre></pre>
        <div class="verdict">✔ AC &nbsp;·&nbsp; <span class="ms">12</span> ms &nbsp;·&nbsp; <b>100 / 100</b></div>
      </div>`;
  }

  firstUpdated() {
    this.canvas = this.renderRoot.querySelector('canvas')!;
    addEventListener('pointermove', this.onMove, { passive: true });
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; });
    this.io.observe(this);
    this.type();
    this.start();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    removeEventListener('pointermove', this.onMove);
    cancelAnimationFrame(this.raf);
    clearTimeout(this.typing);
    this.io?.disconnect();
  }

  private onMove = (e: PointerEvent) => {
    const r = this.getBoundingClientRect();
    const k = devicePixelRatio;
    this.mouse = { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  };

  private paint(text: string) {
    const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    this.pre.innerHTML = esc
      .replace(/(\/\/.*|^#(?!include).*)/gm, '<span class="cm">$1</span>')
      .replace(/\b(int|long|for|using|namespace|return|def|while|if|else|in|len)\b/g, '<span class="kw">$1</span>');
    this.pre.scrollTop = this.pre.scrollHeight; // small screens: keep the caret line visible
  }

  private snippet = 0;

  private type() {
    const sn = SNIPPETS[this.snippet % SNIPPETS.length];
    (this.renderRoot.querySelector('.file') as HTMLElement).textContent = sn.file;
    (this.renderRoot.querySelector('.ms') as HTMLElement).textContent = String(sn.ms);
    const code = sn.code;
    if (this.reduced) { this.paint(code); this.verdict.classList.add('on'); return; }
    let i = 0;
    const step = () => {
      this.paint(code.slice(0, ++i));
      if (i < code.length) { this.typing = window.setTimeout(step, 28 + Math.random() * 50); }
      else {
        this.verdict.classList.add('on');
        this.typing = window.setTimeout(() => { this.verdict.classList.remove('on'); this.snippet++; this.type(); }, 6000);
      }
    };
    step();
  }

  private size() {
    const k = devicePixelRatio;
    this.canvas.width = Math.max(1, Math.floor(this.clientWidth * k));
    this.canvas.height = Math.max(1, Math.floor(this.clientHeight * k));
  }

  private async start() {
    this.size();
    new ResizeObserver(() => this.size()).observe(this);
    try {
      const gpu = (navigator as any).gpu;
      if (!gpu) throw new Error('no webgpu');
      const adapter = await gpu.requestAdapter();
      const device = await adapter.requestDevice();
      device.lost.then(() => { cancelAnimationFrame(this.raf); this.fallback2d(); });
      device.addEventListener('uncapturederror', () => { cancelAnimationFrame(this.raf); this.fallback2d(); }, { once: true });
      const ctx = this.canvas.getContext('webgpu') as any;
      const format = gpu.getPreferredCanvasFormat();
      ctx.configure({ device, format, alphaMode: 'opaque' });
      const module = device.createShaderModule({ code: WGSL });
      const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      });
      const buf = device.createBuffer({ size: 32, usage: 0x40 | 0x8 /* UNIFORM | COPY_DST */ });
      const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }] });
      const t0 = performance.now();
      const frame = () => {
        const now = performance.now();
        if (this.visible && now - this.last > 32) {
          this.last = now;
          const t = this.reduced ? 3 : (performance.now() - t0) / 1000;
          device.queue.writeBuffer(buf, 0, new Float32Array([this.canvas.width, this.canvas.height, this.mouse.x, this.mouse.y, t, 0]));
          const enc = device.createCommandEncoder();
          const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
          pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
          device.queue.submit([enc.finish()]);
        }
        if (!this.reduced) this.raf = requestAnimationFrame(frame);
      };
      frame();
    } catch {
      this.fallback2d();
    }
  }

  /** Canvas 2D fallback: classic falling 0/1 streams. */
  private fallback2d() {
    const fresh = this.canvas.cloneNode() as HTMLCanvasElement; // a canvas that tried webgpu cannot give a 2d context
    this.canvas.replaceWith(fresh);
    (this as any).canvas = fresh;
    this.size();
    const g = fresh.getContext('2d')!;
    const cell = 20 * devicePixelRatio;
    let drops: number[] = [];
    const draw = () => {
      const now = performance.now();
      if (this.visible && now - this.last > 40) {
        this.last = now;
        const cols = Math.ceil(fresh.width / cell);
        if (drops.length !== cols) drops = Array.from({ length: cols }, () => Math.random() * -40);
        g.fillStyle = 'rgba(14,14,16,.12)'; g.fillRect(0, 0, fresh.width, fresh.height);
        g.font = `${cell * 0.8}px 'JetBrains Mono', monospace`;
        drops.forEach((y, x) => {
          const near = Math.hypot(x * cell - this.mouse.x, y * cell - this.mouse.y) < 220;
          g.fillStyle = near ? '#ffffff' : '#e5e5e5';
          g.globalAlpha = near ? 0.95 : 0.4;
          g.fillText(Math.random() > 0.5 ? '1' : '0', x * cell, y * cell);
          drops[x] = y * cell > fresh.height && Math.random() > 0.97 ? 0 : y + 1;
        });
        g.globalAlpha = 1;
      }
      if (!this.reduced) this.raf = requestAnimationFrame(draw);
    };
    draw();
  }
}

declare global {
  interface HTMLElementTagNameMap { 'waio-hero-code': WaioHeroCode; }
}
