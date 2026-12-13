import { Marked } from 'marked';
import { getLocale, type Locale } from './i18n';

/**
 * Long-form pages live in content/pages/<slug>.<locale>.md.
 * Missing translations fall back to English, then French.
 */
const files = import.meta.glob('../../content/pages/*.md', { query: '?raw', import: 'default' }) as Record<
  string,
  () => Promise<string>
>;

export interface TocEntry {
  id: string;
  text: string;
  level: number;
}
export interface RenderedPage {
  /** Text of the first "# " heading, removed from html (shown in the hero). */
  title: string;
  /** First paragraph after the title when it starts with "> " (lead), removed from html. */
  lead: string;
  html: string;
  toc: TocEntry[];
  locale: Locale;
  /** True when the page is shown in a fallback language. */
  fallback: boolean;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/** Strips tags and decodes the entities marked emits, for TOC labels and ids. */
export function plainText(htmlText: string): string {
  return htmlText.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Markdown → HTML with stable heading ids and a TOC of h2/h3. */
export function renderMarkdown(src: string): { title: string; lead: string; html: string; toc: TocEntry[] } {
  const toc: TocEntry[] = [];
  let title = '';
  let lead = '';
  const m = src.match(/^\s*# (.+)\n+(?:> (.+)\n)?/);
  if (m) {
    title = m[1].trim();
    lead = (m[2] ?? '').trim();
    src = src.slice(m[0].length);
  }
  const seen = new Map<string, number>();
  const md = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const plain = plainText(text);
        let id = slugify(plain) || `section-${toc.length + 1}`;
        const n = seen.get(id) ?? 0;
        seen.set(id, n + 1);
        if (n) id = `${id}-${n}`;
        if (depth === 2 || depth === 3) toc.push({ id, text: plain, level: depth });
        return `<h${depth} id="${id}">${text}</h${depth}>\n`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const ext = /^https?:\/\//.test(href) && !href.includes('wafricanio.org');
        const t = title ? ` title="${title}"` : '';
        return ext
          ? `<a href="${href}"${t} target="_blank" rel="noopener">${text}</a>`
          : `<a href="${href}"${t}>${text}</a>`;
      },
    },
  });
  const html = md.parse(src, { async: false }) as string;
  return { title, lead, html, toc };
}

export function hasPage(slug: string): boolean {
  return Object.keys(files).some((k) => k.endsWith(`/${slug}.en.md`));
}

export async function loadPage(slug: string, locale: Locale = getLocale()): Promise<RenderedPage | null> {
  const order: Locale[] = [locale, 'en', 'fr'];
  for (const l of order) {
    const loader = files[`../../content/pages/${slug}.${l}.md`];
    if (loader) {
      return { ...renderMarkdown(await loader()), locale: l, fallback: l !== locale };
    }
  }
  return null;
}
