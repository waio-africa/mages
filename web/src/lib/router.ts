import type { ReactiveController, ReactiveControllerHost } from 'lit';

/**
 * Tiny history router (no URLPattern dependency, so it works on older
 * Safari/Firefox found on student devices).
 * Intercepts same-origin <a> clicks: including inside shadow roots: whose
 * path starts with `base`, and re-renders the host on navigation.
 * Paths under `exclude` belong to other apps (e.g. /mages from the public site)
 * and are left to the browser so the right page is loaded.
 */
export class Router implements ReactiveController {
  private host: ReactiveControllerHost;
  private base: string;
  private exclude: string[];
  path = '/';

  constructor(host: ReactiveControllerHost, base = '/', exclude: string[] = []) {
    this.host = host;
    this.base = base.endsWith('/') ? base : `${base}/`;
    this.exclude = exclude;
    this.path = normalize(location.pathname);
    host.addController(this);
  }

  hostConnected() {
    window.addEventListener('click', this.onClick);
    window.addEventListener('popstate', this.onPop);
  }
  hostDisconnected() {
    window.removeEventListener('click', this.onClick);
    window.removeEventListener('popstate', this.onPop);
  }

  navigate(to: string, replace = false) {
    const url = new URL(to, location.href);
    const changed = url.pathname !== location.pathname;
    history[replace ? 'replaceState' : 'pushState'](null, '', url.pathname + url.search + url.hash);
    this.path = normalize(url.pathname);
    this.host.requestUpdate();
    if (url.hash) {
      requestAnimationFrame(() => scrollToHash(url.hash));
    } else if (changed) {
      window.scrollTo({ top: 0 });
    }
    window.dispatchEvent(new CustomEvent('waio-navigate', { detail: this.path }));
  }

  private onPop = () => {
    this.path = normalize(location.pathname);
    this.host.requestUpdate();
    window.dispatchEvent(new CustomEvent('waio-navigate', { detail: this.path }));
  };

  private onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement);
    if (!a || !a.href || a.target || a.hasAttribute('download') || a.getAttribute('rel') === 'external') return;
    const url = new URL(a.href);
    if (url.origin !== location.origin || !handles(url.pathname, this.base, this.exclude)) return;
    // Same-page hash link: let the browser scroll, except inside shadow DOM.
    if (url.pathname === location.pathname && url.hash) {
      e.preventDefault();
      history.pushState(null, '', url.hash);
      scrollToHash(url.hash);
      return;
    }
    e.preventDefault();
    this.navigate(url.pathname + url.search + url.hash);
  };
}

/** True when a link to `pathname` should be routed in-app (inside `base`, not in an excluded app). */
export function handles(pathname: string, base: string, exclude: string[] = []): boolean {
  const p = `${normalize(pathname)}/`;
  if (!p.startsWith(base.endsWith('/') ? base : `${base}/`)) return false;
  return !exclude.some((x) => p.startsWith(`${normalize(x)}/`));
}

/** Programmatic navigation for code that is not a Router host (e.g. after a form was sent). */
export function goto(to: string): void {
  history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0 });
}

export function normalize(p: string): string {
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

/** Finds an element by id across open shadow roots. */
export function scrollToHash(hash: string) {
  const id = decodeURIComponent(hash.slice(1));
  const find = (root: Document | ShadowRoot): Element | null => {
    const hit = root.getElementById(id);
    if (hit) return hit;
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) {
        const inner = find(el.shadowRoot);
        if (inner) return inner;
      }
    }
    return null;
  };
  find(document)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
