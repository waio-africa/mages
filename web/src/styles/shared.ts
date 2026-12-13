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

/** Form controls, native buttons and status messages (portal + forms). */
export const forms = css`
  label { display: block; }
  .field-label { display: block; font-weight: var(--fw-semibold); font-size: var(--fs-sm); margin-bottom: var(--sp-2); }
  .hint { display: block; font-size: var(--fs-xs); color: var(--c-text-muted); margin-top: var(--sp-1); }
  input[type='text'], input[type='email'], input[type='password'], input[type='number'], input[type='search'], select, textarea {
    width: 100%; min-height: 44px; padding: 0.55em 0.8em; font: inherit; color: var(--c-text);
    background: var(--c-bg); border: 1.5px solid var(--c-border); border-radius: var(--radius-sm);
  }
  textarea { min-height: 110px; resize: vertical; }
  input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 1px; border-color: var(--c-primary); }
  .code-input { font-family: var(--font-mono); letter-spacing: 0.08em; text-transform: uppercase; }
  .stack-form > * + * { margin-top: var(--sp-4); }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 0.4em; min-height: 44px;
    padding: 0.55em 1.2em; border: 1.5px solid transparent; border-radius: var(--radius-md); cursor: pointer;
    font: inherit; font-weight: var(--fw-semibold); text-decoration: none; white-space: nowrap;
    background: var(--c-primary); color: var(--c-on-primary);
  }
  .btn:hover { background: var(--c-primary-hover); color: var(--c-on-primary); }
  .btn.accent { background: var(--c-accent); color: var(--c-on-accent); }
  .btn.accent:hover { background: var(--c-accent-hover); }
  .btn.secondary { background: transparent; color: var(--c-primary); border-color: currentColor; }
  .btn.secondary:hover { background: var(--c-primary-soft); }
  .btn.ghost { background: transparent; color: var(--c-text); }
  .btn.ghost:hover { background: var(--c-surface-2); }
  .btn.danger { background: transparent; color: var(--c-danger); border-color: currentColor; }
  .btn.danger:hover { background: var(--c-danger-soft); }
  .btn.sm { min-height: 34px; padding: 0.3em 0.8em; font-size: var(--fs-sm); }
  .btn.block { width: 100%; }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn:focus-visible { outline: 3px solid var(--c-focus); outline-offset: 2px; }
  .msg { margin: var(--sp-4) 0 0; padding: var(--sp-3) var(--sp-4); border-radius: var(--radius-md); font-size: var(--fs-sm); }
  .msg.ok { background: var(--c-green-soft); color: var(--c-green); border-left: 4px solid var(--c-green); }
  .msg.err { background: var(--c-danger-soft); color: var(--c-danger); border-left: 4px solid var(--c-danger); }
  .msg.info { background: var(--c-accent-soft); color: var(--c-text); border-left: 4px solid var(--c-accent); }
  .panel { background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-lg); padding: var(--sp-5); }
`;

/**
 * Mages minimal layer (same rules as the public site): page titles 22px semibold, card titles
 * bold 16px, body 15px, flat hairline cards, no coloured edges, small outline badges,
 * compact buttons, no decorative pattern strips. Appended last by MagesPage.
 */
export const magesMinimal = css`
  h1, .hello h1, .head h1 { font-size: clamp(20px, 2vw, 22px); font-weight: 600; letter-spacing: 0; line-height: 1.3; }
  .intro h1 { font-size: clamp(24px, 2.6vw, 30px); }
  .intro .lead, .lead { font-size: 15px; }
  .bar h1 { font-size: 16px; }

  /* card titles */
  .card h3, .row h2, .info h4, .req header h3, .result h3, .continue h2, .panel h2, h2.card-title {
    font-size: 16px; font-weight: 700; line-height: 1.35; letter-spacing: 0;
  }
  /* small section labels (OPEN NOW, PHASE 0 · WEEK 0) */
  .unit h3 {
    font-size: 12px; letter-spacing: 0.08em; color: var(--c-text-muted);
  }

  /* flat cards */
  .card, .row, .lesson, .req, .panel, .result, .table-wrap, .continue {
    border: 1px solid var(--c-border); border-radius: 12px; box-shadow: none;
  }
  .lesson.completed, .lesson.in_progress, .lesson.available, .card.running { border-left: 1px solid var(--c-border); }
  .card.running { border-color: var(--c-text-muted); }

  /* lesson number: small outline square instead of a filled diamond */
  .num { width: 28px; height: 28px; transform: none; border-radius: 8px; background: transparent !important;
    border: 1px solid var(--c-border); color: var(--c-text) !important; font-size: 12px; }
  .num span { transform: none; }
  .completed .num { background: var(--c-surface-2) !important; }

  /* progress bars and ring: ink only */
  .full .bar span, .bar span { background: var(--c-text); }

  /* buttons */
  .btn { min-height: 34px; padding: 0.4em 0.95em; font-size: 14px; border-radius: 8px; border-width: 1px; }
  .btn.sm { min-height: 30px; padding: 0.25em 0.75em; font-size: 13px; }
  .tabs button { min-height: 34px; border-width: 1px; border-radius: 8px; font-size: 14px; }

  /* forms */
  input[type='text'], input[type='email'], input[type='password'], input[type='number'], input[type='search'], select, textarea {
    min-height: 40px; border-width: 1px; border-radius: 8px; font-size: 15px;
  }
  .field-label { font-size: 14px; }

  /* no decorative pattern strips in the portal */
  waio-pattern { display: none; }
`;

export const shared = [reset, typography, layout, lists];
