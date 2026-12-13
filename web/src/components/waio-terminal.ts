import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { COUNTRIES, EDITION } from '../lib/site';

/**
 * Editor window that "types" the WAIO 2027 program in C++, then runs it.
 * The code is generated from the real edition data (member countries, days, tasks, hours),
 * so it stays true when content/*.json changes. Decorative: aria-hidden, static when the
 * visitor prefers reduced motion, paused when off screen.
 */
type Kind = 'kw' | 'ty' | 'st' | 'nu' | 'cm' | 'fn' | 'pl';
type Tok = [Kind, string];
type Line = Tok[];

function program(): { code: Line[]; out: string[] } {
  const f = EDITION.format;
  const members = COUNTRIES.filter((c) => c.status === 'member').map((c) => c.code);
  const list = members.map((c) => `"${c}"`).join(', ');
  const code: Line[] = [
    [['cm', '// waio_2027.cpp · first edition']],
    [['kw', '#include'], ['st', ' <bits/stdc++.h>']],
    [['kw', 'using namespace'], ['pl', ' std;']],
    [['pl', '']],
    [['ty', 'int'], ['fn', ' main'], ['pl', '() {']],
    [['pl', '  '], ['ty', 'vector'], ['pl', '<'], ['ty', 'string'], ['pl', '> region = {'], ['st', list], ['pl', '};']],
    [['pl', '  '], ['ty', 'int'], ['pl', ' days = '], ['nu', String(f.contestDays)], ['pl', ', tasks = '], ['nu', String(f.tasksPerDay)], ['pl', ', hours = '], ['nu', String(f.hoursPerDay)], ['pl', ';']],
    [['pl', '  '], ['kw', 'for'], ['pl', ' ('], ['kw', 'auto'], ['pl', ' c : region) cout << c << '], ['st', '" "'], ['pl', ';']],
    [['pl', '  '], ['kw', 'return'], ['pl', ' '], ['nu', '2027'], ['pl', ';  '], ['cm', '// see you there']],
    [['pl', '}']],
  ];
  const out = [`${members.join(' ')}`, `days=${f.contestDays} tasks=${f.tasksPerDay} hours=${f.hoursPerDay}`, 'verdict: AC ✓ — see you in 2027'];
  return { code, out };
}

@customElement('waio-terminal')
export class WaioTerminal extends LitElement {
  createRenderRoot() {
    return this;
  }

  private prog = program();
  private total = this.prog.code.reduce((n, l) => n + l.reduce((m, [, s]) => m + s.length, 0) + 1, 0);
  private typed = 0;
  private phase: 'typing' | 'running' | 'out' | 'hold' = 'typing';
  private outLines = 0;
  private timer = 0;
  private visible = true;
  private reduced = false;
  private io?: IntersectionObserver;

  connectedCallback() {
    super.connectedCallback();
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.reduced) {
      this.typed = this.total;
      this.phase = 'hold';
      this.outLines = this.prog.out.length;
    } else {
      this.io = new IntersectionObserver(([e]) => {
        this.visible = e.isIntersecting;
        if (this.visible) this.schedule(200);
      });
      this.io.observe(this);
      this.schedule(700);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.timer);
    this.io?.disconnect();
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.tick(), ms);
  }

  private tick() {
    if (!this.visible) return;
    if (document.hidden) {
      this.schedule(500);
      return;
    }
    let next = 40;
    if (this.phase === 'typing') {
      this.typed += 1;
      if (this.typed >= this.total) {
        this.phase = 'running';
        next = 500;
      } else {
        next = 22 + Math.random() * 38;
      }
    } else if (this.phase === 'running') {
      this.phase = 'out';
      this.outLines = 0;
      next = 350;
    } else if (this.phase === 'out') {
      this.outLines += 1;
      if (this.outLines >= this.prog.out.length) {
        this.phase = 'hold';
        next = 5000;
      } else next = 450;
    } else {
      this.typed = 0;
      this.outLines = 0;
      this.phase = 'typing';
      next = 600;
    }
    this.requestUpdate();
    this.schedule(next);
  }

  /** Code rows; `all` renders the finished program (used for the invisible sizing copy). */
  private renderCode(all = false): TemplateResult[] {
    let left = all ? this.total : this.typed;
    const rows: TemplateResult[] = [];
    this.prog.code.forEach((line, i) => {
      const len = line.reduce((m, [, s]) => m + s.length, 0) + 1;
      if (left <= 0) return;
      const shown = Math.min(left, len);
      let rem = shown;
      const toks = line.map(([k, s]) => {
        const part = s.slice(0, Math.max(0, rem));
        rem -= s.length;
        return part ? html`<span class="tk-${k}">${part}</span>` : nothing;
      });
      const caret = !all && this.phase === 'typing' && left <= len ? html`<span class="caret"></span>` : nothing;
      rows.push(html`<div class="ln"><i>${i + 1}</i><span>${toks}${caret}</span></div>`);
      left -= len;
    });
    return rows;
  }

  private renderOut(all = false): TemplateResult | typeof nothing {
    if (!all && this.phase === 'typing') return nothing;
    const lines = all ? this.prog.out : this.prog.out.slice(0, this.outLines);
    const prompt = all || this.phase === 'hold';
    return html`<div class="term-out"><div class="term-cmd"><span class="p">$</span> g++ -O2 waio_2027.cpp &amp;&amp; ./a.out</div>
      ${lines.map((l, i) => html`<div class=${i === this.prog.out.length - 1 ? 'ok' : ''}>${l}</div>`)}
      ${prompt ? html`<div class="term-cmd"><span class="p">$</span> <span class="caret"></span></div>` : nothing}</div>`;
  }

  render() {
    // The window always takes the height of the finished run (invisible copy underneath),
    // so typing, output and the restart never change the page layout.
    return html`<div class="waio-term" aria-hidden="true">
      <div class="term-bar"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span><b>waio_2027.cpp</b></div>
      <div class="term-stage">
        <div class="term-ghost"><pre class="term-code">${this.renderCode(true)}</pre>${this.renderOut(true)}</div>
        <div class="term-live"><pre class="term-code">${this.renderCode()}</pre>${this.renderOut()}</div>
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'waio-terminal': WaioTerminal;
  }
}
