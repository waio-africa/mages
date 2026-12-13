/**
 * Small geek touches shared by the site and Mages. Everything is decorative, non-blocking and
 * skipped under prefers-reduced-motion.
 *   1. Section titles "type in" once when they scroll into view (CSS clip; never rewrites Lit-owned text).
 *   2. Konami code (↑ ↑ ↓ ↓ ← → ← → B A) makes the page rain 0s and 1s for a few seconds.
 */
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function typeInTitles() {
  if (reduced || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('fx-ready');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('fx-in'); io.unobserve(e.target); }
  }, { threshold: 0.4 });
  const scan = (root: ParentNode) => root.querySelectorAll('.section-tittle:not([data-fx])').forEach((el) => { el.setAttribute('data-fx', ''); io.observe(el); });
  scan(document);
  new MutationObserver(() => scan(document)).observe(document.body, { childList: true, subtree: true });
}

function rain() {
  const c = document.createElement('canvas');
  Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '9999', pointerEvents: 'none' });
  c.width = innerWidth; c.height = innerHeight;
  document.body.append(c);
  const g = c.getContext('2d')!;
  const size = 18, drops = Array.from({ length: Math.ceil(c.width / size) }, () => Math.random() * -30);
  const t0 = performance.now();
  const tick = () => {
    const age = performance.now() - t0;
    g.fillStyle = 'rgba(14,14,16,.14)'; g.fillRect(0, 0, c.width, c.height);
    g.font = `${size}px 'JetBrains Mono', monospace`; g.fillStyle = '#e5e5e5';
    drops.forEach((y, x) => { g.fillText(Math.random() > 0.5 ? '1' : '0', x * size, y * size); drops[x] = y * size > c.height ? 0 : y + 1; });
    c.style.opacity = String(Math.min(1, (4500 - age) / 800));
    if (age < 4500) requestAnimationFrame(tick); else c.remove();
  };
  tick();
}

function konami() {
  const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let i = 0;
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    i = e.key.toLowerCase() === seq[i].toLowerCase() ? i + 1 : e.key === seq[0] ? 1 : 0;
    if (i === seq.length) { i = 0; if (!reduced) rain(); console.log('%c> access granted', 'color:#e5e5e5;font:700 14px monospace'); }
  });
}

typeInTitles();
konami();
