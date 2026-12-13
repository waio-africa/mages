import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

function block(selectorStart: string): Record<string, string> {
  const i = css.indexOf(selectorStart);
  if (i < 0) throw new Error(`selector not found: ${selectorStart}`);
  const open = css.indexOf('{', i);
  const close = css.indexOf('}', open);
  const vars: Record<string, string> = {};
  for (const m of css.slice(open + 1, close).matchAll(/(--c-[\w-]+):\s*(#[0-9a-f]{6})/gi)) {
    vars[m[1]] = m[2];
  }
  return vars;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const PAIRS: [fg: string, bg: string][] = [
  ['--c-text', '--c-bg'],
  ['--c-text', '--c-surface'],
  ['--c-text', '--c-surface-2'],
  ['--c-text-muted', '--c-bg'],
  ['--c-text-muted', '--c-surface'],
  ['--c-text-muted', '--c-surface-2'],
  ['--c-primary', '--c-bg'],
  ['--c-primary', '--c-surface'],
  ['--c-primary', '--c-primary-soft'],
  ['--c-on-primary', '--c-primary'],
  ['--c-on-primary', '--c-primary-hover'],
  ['--c-on-accent', '--c-accent'],
  ['--c-on-accent', '--c-accent-hover'],
  ['--c-accent-text', '--c-bg'],
  ['--c-accent-text', '--c-surface'],
  ['--c-accent-text', '--c-accent-soft'],
  ['--c-green', '--c-surface'],
  ['--c-green', '--c-green-soft'],
  ['--c-danger', '--c-surface'],
  ['--c-danger', '--c-danger-soft'],
];

const light = block(':root {');
const dark = { ...light, ...block(":root[data-theme='dark']") };

describe.each([
  ['light', light],
  ['dark', dark],
])('%s theme meets WCAG AA (4.5:1)', (_name, vars) => {
  it.each(PAIRS)('%s on %s', (fg, bg) => {
    expect(vars[fg], fg).toBeDefined();
    expect(vars[bg], bg).toBeDefined();
    expect(contrast(vars[fg], vars[bg])).toBeGreaterThanOrEqual(4.5);
  });
});
