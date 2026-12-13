import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderMarkdown, slugify } from './content';

const dir = new URL('../../content/pages/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.md'));
const slugs = [...new Set(files.map((f) => f.split('.')[0]))];

describe('slugify', () => {
  it('strips accents and punctuation', () => {
    expect(slugify('5. Éligibilité des candidats')).toBe('5-eligibilite-des-candidats');
    expect(slugify('<code>x</code> & y')).toBe('x-y');
  });
});

describe('renderMarkdown', () => {
  it('extracts title and lead, builds TOC, dedupes ids', () => {
    const r = renderMarkdown('# Title\n> Lead text\n\n## A\ntext\n### B\n## A\n');
    expect(r.title).toBe('Title');
    expect(r.lead).toBe('Lead text');
    expect(r.toc.map((e) => e.id)).toEqual(['a', 'b', 'a-1']);
    expect(r.html).not.toContain('<h1');
    expect(r.html).toContain('<h2 id="a-1">');
  });

  it('decodes entities in TOC labels and ids', () => {
    const r = renderMarkdown("## 1.2 Champ d'application\n");
    expect(r.toc[0]).toEqual({ id: '1-2-champ-d-application', text: "1.2 Champ d'application", level: 2 });
  });

  it('opens external links in a new tab, keeps internal links in-app', () => {
    const r = renderMarkdown('[x](https://example.org) [y](/regulations)');
    expect(r.html).toContain('href="https://example.org" target="_blank" rel="noopener"');
    expect(r.html).toContain('<a href="/regulations">y</a>');
  });
});

describe('content pages', () => {
  it.each(slugs)('%s exists in en, fr and pt with a title and lead', (slug) => {
    for (const lang of ['en', 'fr', 'pt']) {
      const src = readFileSync(new URL(`${slug}.${lang}.md`, dir), 'utf8');
      const r = renderMarkdown(src);
      expect(r.title, `${slug}.${lang}`).not.toBe('');
      expect(r.lead, `${slug}.${lang}`).not.toBe('');
    }
  });

  it('regulations have the same section structure in every language', () => {
    const ids = (lang: string) =>
      renderMarkdown(readFileSync(new URL(`regulations.${lang}.md`, dir), 'utf8')).toc.map((e) => e.text.match(/^\d+(\.\d+)?/)?.[0]).filter(Boolean);
    expect(ids('fr')).toEqual(ids('en'));
    expect(ids('pt')).toEqual(ids('en'));
  });

  it('internal links point to existing routes', () => {
    const routes = ['/', '/2027', '/organization', '/organization/assembly', '/organization/committees', '/organization/members',
      '/accreditation', '/regulations', '/code-of-conduct', '/calls', '/contestants', '/contestants/syllabus',
      '/contestants/practice', '/contestants/resources', '/contact'];
    for (const f of files) {
      for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/\]\((\/[^)#\s]*)/g)) {
        expect(routes, `${f} → ${m[1]}`).toContain(m[1]);
      }
    }
  });
});
