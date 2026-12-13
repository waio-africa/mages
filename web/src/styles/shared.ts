import { css } from 'lit';

/** Minimal reset applied inside every shadow root. */
export const reset = css`
  :host { box-sizing: border-box; }
  *, *::before, *::after { box-sizing: inherit; }
  :host([hidden]) { display: none !important; }
  img, svg { max-width: 100%; display: block; }
  :focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
`;

/** Headings, body copy, links. */
export const typography = css`
  h1, h2, h3, h4 {
    font-family: var(--font-display);
    line-height: var(--lh-tight);
    color: var(--c-text);
    margin: 0 0 var(--sp-3);
    font-weight: var(--fw-semibold);
    letter-spacing: 0.005em;
  }
  h1 { font-size: var(--fs-4xl); font-weight: var(--fw-bold); }
  h2 { font-size: var(--fs-3xl); }
  h3 { font-size: var(--fs-xl); }
  h4 { font-size: var(--fs-lg); }
  p { margin: 0 0 var(--sp-4); }
  .muted { color: var(--c-text-muted); }
  .eyebrow {
    font-family: var(--font-type);
    font-size: var(--fs-sm);
    font-weight: 700;
    letter-spacing: 0.04em;
    color: var(--c-accent-text);
  }
  a { color: var(--c-primary); text-underline-offset: 3px; }
  a:hover { color: var(--c-primary-hover); }
  code, pre { font-family: var(--font-mono); font-size: 0.92em; }
`;

/** Page container + simple layout helpers. */
export const layout = css`
  .container {
    width: 100%;
    max-width: var(--container);
    margin-inline: auto;
    padding-inline: var(--gutter);
  }
  .stack > * + * { margin-top: var(--sp-4); }
  .cluster { display: flex; flex-wrap: wrap; gap: var(--sp-3); align-items: center; }
  .grid {
    display: grid;
    gap: var(--sp-5);
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--grid-min, 260px)), 1fr));
  }
  .visually-hidden {
    position: absolute !important; width: 1px; height: 1px; overflow: hidden;
    clip: rect(0 0 0 0); white-space: nowrap;
  }
`;

/** Diamond bullet used for lists: echoes the pattern band. */
export const lists = css`
  ul.diamonds { list-style: none; padding: 0; margin: 0; }
  ul.diamonds li { position: relative; padding-left: 1.4em; margin-bottom: var(--sp-2); }
  ul.diamonds li::before {
    content: ''; position: absolute; left: 0.2em; top: 0.62em;
    width: 0.42em; height: 0.42em; background: var(--c-accent); transform: rotate(45deg);
  }
`;

/** Long-form rendered markdown (regulations, guides). */
export const prose = css`
  .prose { max-width: 72ch; font-size: var(--fs-md); }
  .prose > :first-child { margin-top: 0; }
  .prose h2 {
    font-size: var(--fs-2xl); margin: var(--sp-7) 0 var(--sp-4); padding-top: var(--sp-5);
    border-top: 1px solid var(--c-border); scroll-margin-top: 140px;
  }
  .prose h2:first-child { border-top: 0; padding-top: 0; }
  .prose h3 { font-size: var(--fs-xl); margin: var(--sp-6) 0 var(--sp-3); scroll-margin-top: 140px; }
  .prose h4 { margin: var(--sp-5) 0 var(--sp-2); }
  .prose p, .prose li { color: var(--c-text); }
  .prose ul, .prose ol { padding-left: 1.4em; margin: 0 0 var(--sp-4); }
  .prose ul { list-style: none; padding-left: 0; }
  .prose ul > li { position: relative; padding-left: 1.4em; }
  .prose ul > li::before {
    content: ''; position: absolute; left: 0.25em; top: 0.68em;
    width: 0.4em; height: 0.4em; background: var(--c-accent); transform: rotate(45deg);
  }
  .prose li { margin-bottom: var(--sp-2); }
  .prose li > ul, .prose li > ol { margin-top: var(--sp-2); }
  .prose ol > li::marker { color: var(--c-accent-text); font-weight: var(--fw-semibold); }
  .prose strong { font-weight: var(--fw-semibold); }
  .prose blockquote {
    margin: var(--sp-5) 0; padding: var(--sp-4) var(--sp-5);
    background: var(--c-accent-soft); border-left: 4px solid var(--c-accent); border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }
  .prose blockquote p:last-child { margin: 0; }
  .prose table { width: 100%; border-collapse: collapse; margin: 0 0 var(--sp-5); font-size: var(--fs-sm); display: block; overflow-x: auto; }
  .prose th, .prose td { text-align: left; padding: var(--sp-2) var(--sp-3); border-bottom: 1px solid var(--c-border); vertical-align: top; }
  .prose th { font-weight: var(--fw-semibold); background: var(--c-surface-2); }
  .prose code { background: var(--c-surface-2); padding: 0.1em 0.35em; border-radius: 4px; }
  .prose pre { background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-md); padding: var(--sp-4); overflow-x: auto; }
  .prose pre code { background: none; padding: 0; }
  .prose hr { border: 0; border-top: 1px solid var(--c-border); margin: var(--sp-6) 0; }
`;

/** Form controls, native buttons and status messages (Material Design 3 outlined fields). */
export const forms = css`
  label { display: block; min-width: 0; }
  .field-label {
    display: block; font-weight: var(--fw-semibold); font-size: var(--fs-sm);
    color: var(--c-text); margin-bottom: 6px; letter-spacing: -0.005em;
  }
  .hint { display: block; font-size: var(--fs-xs); color: var(--c-text-muted); margin-top: 5px; line-height: 1.45; }
  input[type='text'],
  input[type='email'],
  input[type='tel'],
  input[type='password'],
  input[type='number'],
  input[type='search'],
  input[type='url'],
  input[type='datetime-local'],
  input[type='date'],
  select,
  textarea {
    display: block; width: 100%; max-width: 100%; min-width: 0; min-height: 42px;
    padding: 9px 12px; font: inherit; font-size: 14px; line-height: 1.4; color: var(--c-text);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    transition: border-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease), background-color var(--dur-fast) var(--ease);
  }
  input[type='file'] {
    display: block; width: 100%; max-width: 100%; min-width: 0;
    padding: 8px 10px; font: inherit; font-size: 13px; color: var(--c-text-muted);
    background: var(--c-surface-2); border: 1px dashed var(--c-border); border-radius: var(--radius-sm); cursor: pointer;
  }
  input[type='file']::file-selector-button {
    margin-right: 12px; padding: 6px 12px; border: 1px solid var(--c-border); border-radius: 6px;
    background: var(--c-surface); color: var(--c-text); font: inherit; font-weight: 600; font-size: 13px; cursor: pointer;
  }
  input[type='file']::file-selector-button:hover { background: var(--c-primary-soft); color: var(--c-primary); border-color: var(--c-primary); }
  textarea { min-height: 96px; resize: vertical; }
  input:hover:not(:disabled), select:hover:not(:disabled), textarea:hover:not(:disabled) { border-color: var(--c-text-muted); }
  input:focus-visible, select:focus-visible, textarea:focus-visible {
    outline: none; border-color: var(--c-primary); box-shadow: 0 0 0 3px var(--c-primary-soft);
  }
  .code-input { font-family: var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; }
  .stack-form { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
  .stack-form > * { margin-top: 0; min-width: 0; }
  .field-row, .two {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
    gap: var(--sp-3); align-items: start; min-width: 0;
  }
  .segmented {
    display: inline-flex; padding: 3px; gap: 2px; background: var(--c-surface-2);
    border: 1px solid var(--c-border); border-radius: var(--radius-md); width: fit-content; max-width: 100%; flex-wrap: wrap;
  }
  .segmented button {
    border: 0; background: transparent; color: var(--c-text-muted); font: inherit; font-size: 13px; font-weight: 600;
    padding: 6px 14px; border-radius: 9px; cursor: pointer;
    transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease);
  }
  .segmented button[aria-pressed='true'] {
    background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow-sm);
  }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px;
    padding: 0 16px; border: 1px solid transparent; border-radius: var(--radius-sm); cursor: pointer;
    font: inherit; font-size: 14px; font-weight: var(--fw-semibold); text-decoration: none; white-space: nowrap;
    background: var(--c-primary); color: var(--c-on-primary);
    transition: background-color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease), transform var(--dur-fast) var(--ease);
  }
  .btn:hover { background: var(--c-primary-hover); color: var(--c-on-primary); }
  .btn:active:not(:disabled) { transform: translateY(1px); }
  .btn.accent { background: var(--c-primary); color: var(--c-on-primary); }
  .btn.accent:hover { background: var(--c-primary-hover); }
  .btn.secondary { background: var(--c-surface); color: var(--c-text); border-color: var(--c-border); }
  .btn.secondary:hover { background: var(--c-surface-2); border-color: var(--c-text-muted); color: var(--c-text); }
  .btn.ghost { background: transparent; color: var(--c-text-muted); }
  .btn.ghost:hover { background: var(--c-surface-2); color: var(--c-text); }
  .btn.danger { background: transparent; color: var(--c-danger); border-color: var(--c-danger-soft); }
  .btn.danger:hover { background: var(--c-danger-soft); border-color: var(--c-danger); }
  .btn.sm { min-height: 32px; padding: 0 12px; font-size: 13px; border-radius: 7px; }
  .btn.block { width: 100%; }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn:focus-visible { outline: 2px solid var(--c-focus); outline-offset: 2px; }
  .msg { margin: 0; padding: 12px 14px; border-radius: var(--radius-sm); font-size: 13.5px; line-height: 1.45; }
  .msg.ok { background: var(--c-green-soft); color: var(--c-green); border: 1px solid color-mix(in srgb, var(--c-green) 25%, transparent); }
  .msg.err { background: var(--c-danger-soft); color: var(--c-danger); border: 1px solid color-mix(in srgb, var(--c-danger) 25%, transparent); }
  .msg.info { background: var(--c-primary-soft); color: var(--c-text); border: 1px solid color-mix(in srgb, var(--c-primary) 20%, transparent); }
  .panel {
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-lg);
    padding: var(--sp-5); box-shadow: var(--shadow-sm); min-width: 0;
  }
`;

/**
 * Mages Material 3 minimal layer: crisp typographic hierarchy, consistent surface elevation,
 * aligned forms and tables, zero decorative clutter. Appended last by MagesPage & Coach panels.
 */
export const magesMinimal = css`
  h1, .hello h1, .head h1 { font-size: clamp(22px, 2vw, 26px); font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; }
  .intro h1 { font-size: clamp(26px, 2.8vw, 34px); letter-spacing: -0.025em; }
  .intro .lead, .lead { font-size: 15px; color: var(--c-text-muted); }
  .bar h1 { font-size: 17px; font-weight: 600; }

  /* Card & panel headings */
  .card h3, .row h2, .info h4, .req header h3, .result h3, .continue h2, .panel h2, h2.card-title {
    font-size: 16px; font-weight: 700; line-height: 1.35; letter-spacing: -0.01em; margin: 0;
  }
  .unit h3 {
    font-size: 13px; font-weight: 600; letter-spacing: 0.02em; color: var(--c-text-muted);
    text-transform: none; margin: 0 0 var(--sp-3);
  }

  /* Material 3 elevated hairline cards */
  .card, .row, .lesson, .req, .panel, .result, .table-wrap, .continue {
    border: 1px solid var(--c-border); border-radius: var(--radius-md); box-shadow: var(--shadow-sm);
    background: var(--c-surface);
  }
  .lesson.completed { border-left: 3px solid var(--c-green); }
  .lesson.in_progress, .lesson.available { border-left: 3px solid var(--c-primary); }
  .card.running { border-color: var(--c-primary); }

  /* Lesson step number: clean rounded square */
  .num {
    width: 32px; height: 32px; transform: none; border-radius: 8px; background: var(--c-surface-2) !important;
    border: 1px solid var(--c-border); color: var(--c-text) !important; font-size: 13px; font-weight: 600;
  }
  .num span { transform: none; }
  .completed .num { background: var(--c-green-soft) !important; color: var(--c-green) !important; border-color: transparent; }

  /* Progress bars */
  .full .bar span, .bar span { background: var(--c-primary); }

  /* No decorative pattern strips in workspace */
  waio-pattern { display: none; }
`;

export const shared = [reset, typography, layout, lists];
