import { Marked, type Token, type Tokens, type TokensList } from 'marked';
import { getLocale, type Locale } from './i18n';

/**
 * Native lesson format: content/lessons/<track>/<id>.<locale>.md
 *
 *   ---
 *   title: The Mage's Awakening
 *   badge: Phase 0 · Week 0 · Day 1
 *   lead: Welcome, future mages! …
 *   ---
 *   ## 🛠️ I. System practice | Subtitle shown under the heading
 *   Markdown text, tables, images…
 *
 * Each "## " heading starts a section; sections unlock one after another.
 * A section's "Continue" button appears once every exercise in it is solved.
 *
 * Interactive blocks (fenced code with a special language):
 *   ```quiz            title:/question:/ok:/err: lines + "- [x]" / "- [ ]" options (several [x] = multi-select)
 *   ```fill <lang>     question:/ok:/err: lines, then code where [[answer|alt]] becomes a blank
 *   ```sort            title:/question:/ok:/err:, "buckets: A | B", then "- item => A" lines (tap-to-sort exercise)
 *   ```judge           JSON {title, statement, tests:[{input, expected, actual, ms}]}
 *   ```pipeline        optional "title:" line, then steps separated by " | " (one row per line)
 *   ```matrix          optional "title:" line, then rows of cells; prefix a cell with * to highlight
 *   ```python run      editable code that runs in the browser (Pyodide)
 *   ```<lang> [title]  syntax-highlighted code, optional title after the language
 * Callouts:  > [!spell] Title   (types: spell, warn, olympiad, info)
 * Math:      $inline$ and $$display$$ (KaTeX)
 */

export interface LessonMeta {
  title: string;
  badge?: string;
  lead?: string;
}
export interface LessonSection {
  title: string;
  subtitle: string;
  html: string;
  /** Number of exercises (quiz/fill) the student must solve to continue. */
  exercises: number;
}
export interface ParsedLesson {
  meta: LessonMeta;
  sections: LessonSection[];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const attr = (v: unknown) => esc(JSON.stringify(v));

function frontmatter(src: string): { meta: Record<string, string>; body: string } {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: src };
  const meta: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: src.slice(m[0].length) };
}

/** Splits "key: value" header lines from the rest of a fenced block. */
function fields(body: string, keys: string[]): { f: Record<string, string>; rest: string[] } {
  const f: Record<string, string> = {};
  const rest: string[] = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^(\w+):\s?(.*)$/);
    if (m && keys.includes(m[1]) && !(m[1] in f)) f[m[1]] = m[2];
    else rest.push(line);
  }
  return { f, rest };
}

export function createLessonMarked(): Marked {
  const md: Marked = new Marked({ gfm: true });
  const inline = (s: string) => md.parseInline(s, { async: false }) as string;

  md.use({
    extensions: [
      {
        name: 'mathBlock',
        level: 'block',
        start: (src: string) => src.indexOf('$$'),
        tokenizer(src: string) {
          const m = src.match(/^\$\$([\s\S]+?)\$\$\s*(?:\n|$)/);
          if (m) return { type: 'mathBlock', raw: m[0], text: m[1].trim() };
          return undefined;
        },
        renderer: (t) => `<waio-math display tex="${esc((t as unknown as { text: string }).text)}"></waio-math>\n`,
      },
      {
        name: 'mathInline',
        level: 'inline',
        start: (src: string) => src.indexOf('$'),
        tokenizer(src: string) {
          const m = src.match(/^\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/);
          if (m) return { type: 'mathInline', raw: m[0], text: m[1] };
          return undefined;
        },
        renderer: (t) => `<waio-math tex="${esc((t as unknown as { text: string }).text)}"></waio-math>`,
      },
    ],
    renderer: {
      code({ text, lang }: Tokens.Code) {
        const [kind = '', ...rest] = (lang ?? '').trim().split(/\s+/);
        const extra = rest.join(' ');
        switch (kind) {
          case 'quiz': {
            const { f, rest: lines } = fields(text, ['title', 'question', 'ok', 'err']);
            const options = lines
              .map((l) => l.match(/^\s*-\s*\[( |x|X)\]\s*(.+)$/))
              .filter((m): m is RegExpMatchArray => !!m)
              .map((m) => ({ html: inline(m[2]), correct: m[1].toLowerCase() === 'x' }));
            const data = { title: f.title ? inline(f.title) : '', question: inline(f.question ?? ''), ok: inline(f.ok ?? ''), err: inline(f.err ?? ''), options };
            return `<waio-quiz data-exercise data="${attr(data)}"></waio-quiz>\n`;
          }
          case 'fill': {
            const { f, rest: lines } = fields(text, ['question', 'ok', 'err']);
            const data = { lang: extra || 'text', question: inline(f.question ?? ''), ok: inline(f.ok ?? ''), err: inline(f.err ?? ''), code: lines.join('\n').trim() };
            return `<waio-fill data-exercise data="${attr(data)}"></waio-fill>\n`;
          }
          case 'sort': {
            const { f, rest: lines } = fields(text, ['title', 'question', 'ok', 'err', 'buckets']);
            const buckets = (f.buckets ?? '').split('|').map((b) => b.trim()).filter(Boolean);
            const items = lines
              .map((l) => l.match(/^\s*-\s*(.+?)\s*=>\s*(.+?)\s*$/))
              .filter((m): m is RegExpMatchArray => !!m)
              .map((m) => ({ html: inline(m[1]), bucket: buckets.indexOf(m[2]) }));
            const data = { title: f.title ? inline(f.title) : '', question: inline(f.question ?? ''), ok: inline(f.ok ?? ''), err: inline(f.err ?? ''), buckets: buckets.map(inline), items };
            return `<waio-sort data-exercise data="${attr(data)}"></waio-sort>\n`;
          }
          case 'judge':
            return `<waio-judge-sim data="${attr(JSON.parse(text))}"></waio-judge-sim>\n`;
          case 'pipeline': {
            const { f, rest: lines } = fields(text, ['title']);
            const rows = lines.filter((l) => l.trim()).map((l) => l.split('|').map((s) => inline(s.trim())));
            return `<waio-pipeline data="${attr({ title: f.title ? inline(f.title) : '', rows })}"></waio-pipeline>\n`;
          }
          case 'matrix': {
            const { f, rest: lines } = fields(text, ['title', 'caption']);
            const rows = lines.filter((l) => l.trim()).map((l) => l.trim().split(/\s+/).map((c) => (c.startsWith('*') ? { v: c.slice(1), hl: true } : { v: c, hl: false })));
            return `<waio-matrix data="${attr({ title: f.title ?? '', caption: f.caption ?? '', rows })}"></waio-matrix>\n`;
          }
          default: {
            if (extra === 'run' && kind === 'python') {
              return `<waio-python-runner code="${esc(text)}"></waio-python-runner>\n`;
            }
            const title = extra ? ` title="${esc(extra)}"` : '';
            return `<waio-code-block lang="${esc(kind || 'text')}"${title} code="${esc(text)}"></waio-code-block>\n`;
          }
        }
      },
      blockquote({ text }: Tokens.Blockquote) {
        const m = text.match(/^\[!(\w+)\][ \t]*(.*)\n?([\s\S]*)$/);
        if (!m) return false; // default rendering
        const body = md.parse(m[3], { async: false }) as string;
        return `<waio-callout type="${esc(m[1].toLowerCase())}" heading="${esc(inline(m[2]))}">${body}</waio-callout>\n`;
      },
      link({ href, title, tokens }: Tokens.Link) {
        const text = this.parser.parseInline(tokens);
        const t = title ? ` title="${esc(title)}"` : '';
        return /^https?:\/\//.test(href)
          ? `<a href="${esc(href)}"${t} target="_blank" rel="noopener">${text}</a>`
          : `<a href="${esc(href)}"${t}>${text}</a>`;
      },
    },
  });
  return md;
}

export function parseLesson(src: string): ParsedLesson {
  const { meta, body } = frontmatter(src.replace(/\r\n/g, '\n'));
  const md = createLessonMarked();
  // Split on level-2 headings using the lexer, so "## " inside code blocks is never a section break.
  const tokens = md.lexer(body);
  const groups: { heading: Tokens.Heading; tokens: Token[] }[] = [];
  for (const tok of tokens) {
    if (tok.type === 'heading' && (tok as Tokens.Heading).depth === 2) groups.push({ heading: tok as Tokens.Heading, tokens: [] });
    else groups.at(-1)?.tokens.push(tok);
  }
  const sections: LessonSection[] = groups.map(({ heading, tokens: toks }) => {
    const [title, subtitle = ''] = heading.text.split(' | ');
    const list = Object.assign(toks, { links: tokens.links }) as TokensList;
    const html = md.parser(list);
    return {
      title: md.parseInline(title.trim(), { async: false }) as string,
      subtitle: md.parseInline(subtitle.trim(), { async: false }) as string,
      html,
      exercises: (html.match(/data-exercise/g) ?? []).length,
    };
  });
  return { meta: { title: meta.title ?? '', badge: meta.badge, lead: meta.lead }, sections };
}

// ─── Loading ───
const files = import.meta.glob('../../content/lessons/**/*.md', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

/** Drafts (not served to students): used only by the review page. */
const drafts = import.meta.glob('../../content/lessons-drafts/**/*.md', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;

export interface LessonFile {
  track: string;
  id: string;
  locale: string;
  draft: boolean;
  load: () => Promise<string>;
}

export function listLessonFiles(): LessonFile[] {
  const out: LessonFile[] = [];
  for (const [map, draft] of [[files, false], [drafts, true]] as const) {
    for (const [path, load] of Object.entries(map)) {
      const m = path.match(/\/(informatics|ai)\/([^/]+)\.(en|fr|pt)\.md$/);
      if (m) out.push({ track: m[1], id: m[2], locale: m[3], draft, load });
    }
  }
  return out;
}

export function hasNativeLesson(track: string, id: string): boolean {
  return `../../content/lessons/${track}/${id}.en.md` in files || `../../content/lessons/${track}/${id}.fr.md` in files;
}

export async function loadLesson(track: string, id: string, locale: Locale = getLocale()) {
  for (const l of [locale, 'en', 'fr'] as Locale[]) {
    const loader = files[`../../content/lessons/${track}/${id}.${l}.md`];
    if (loader) return { lesson: parseLesson(await loader()), locale: l, fallback: l !== locale };
  }
  return null;
}
