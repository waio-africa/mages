import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TRACKS } from './curriculum';
import { parseLesson } from './lessons';

const decode = (s: string) => JSON.parse(s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
const dataOf = (html: string, tag: string) => decode(html.match(new RegExp(`<${tag}[^>]*data="([^"]*)"`))![1]);

const SAMPLE = `---
title: Sample
badge: Phase 0 · Week 0 · Day 1
lead: Hello **mages**
---
## 🛠️ I. First | The subtitle
Text with $x^2$ math.

> [!spell] Steps
> 1. one
> 2. two

\`\`\`quiz
title: Trial 1
question: Pick **B**
- [ ] A. no
- [x] B. yes
ok: Right!
err: Try again
\`\`\`

## II. Second
\`\`\`cpp main.cpp
## not a heading
int main() {}
\`\`\`

\`\`\`fill python
question: Complete
ok: Good
err: No
x = np.[[zeros|empty]](3)
\`\`\`

\`\`\`quiz
question: Choose two
- [x] a
- [x] b
- [ ] c
\`\`\`

\`\`\`python run
print(1)
\`\`\`

\`\`\`pipeline
title: Flow
Input | Process | Output
\`\`\`

\`\`\`matrix
1 *2
3 4
\`\`\`

\`\`\`sort
question: Sort
buckets: In | Out
- keyboard => In
- screen => Out
\`\`\`

\`\`\`judge
{"title": "Sum", "tests": [{"input": "1 2", "expected": "3", "actual": "3", "ms": 4}]}
\`\`\`

$$
\\sum_i x_i
$$
`;

describe('parseLesson', () => {
  const lesson = parseLesson(SAMPLE);
  const [s1, s2] = lesson.sections;

  it('reads frontmatter and splits sections on level-2 headings only', () => {
    expect(lesson.meta).toEqual({ title: 'Sample', badge: 'Phase 0 · Week 0 · Day 1', lead: 'Hello **mages**' });
    expect(lesson.sections).toHaveLength(2);
    expect(s1.title).toBe('🛠️ I. First');
    expect(s1.subtitle).toBe('The subtitle');
    expect(s2.html).toContain('## not a heading');
  });

  it('builds quizzes (single and multi) and counts exercises', () => {
    const q = dataOf(s1.html, 'waio-quiz');
    expect(q.question).toBe('Pick <strong>B</strong>');
    expect(q.options.map((o: { correct: boolean }) => o.correct)).toEqual([false, true]);
    expect(s1.exercises).toBe(1);
    expect(s2.exercises).toBe(3);
  });

  it('builds fill-in blanks, code blocks, runners, diagrams, judge and math', () => {
    expect(dataOf(s2.html, 'waio-fill')).toMatchObject({ lang: 'python', code: 'x = np.[[zeros|empty]](3)' });
    expect(s2.html).toMatch(/<waio-code-block lang="cpp" title="main.cpp" code="## not a heading\nint main\(\) \{\}">/);
    expect(s2.html).toContain('<waio-python-runner code="print(1)">');
    expect(dataOf(s2.html, 'waio-pipeline').rows).toEqual([['Input', 'Process', 'Output']]);
    expect(dataOf(s2.html, 'waio-matrix').rows[0]).toEqual([{ v: '1', hl: false }, { v: '2', hl: true }]);
    expect(dataOf(s2.html, 'waio-judge-sim').tests[0].expected).toBe('3');
    expect(dataOf(s2.html, 'waio-sort')).toMatchObject({ buckets: ['In', 'Out'], items: [{ html: 'keyboard', bucket: 0 }, { html: 'screen', bucket: 1 }] });
    expect(s1.html).toContain('<waio-math tex="x^2">');
    expect(s2.html).toContain('<waio-math display tex="\\sum_i x_i">');
  });

  it('renders callouts', () => {
    expect(s1.html).toMatch(/<waio-callout type="spell" heading="Steps"><ol>/);
  });
});

describe.each(['lessons', 'lessons-drafts'])('content/%s', (dir) => {
  const root = new URL(`../../content/${dir}/`, import.meta.url);
  const ids = new Set(TRACKS.flatMap((t) => t.lessons.map((l) => `${t.id}/${l.id}`)));
  const files: string[] = [];
  for (const track of readdirSync(root)) {
    if (!statSync(new URL(track, root)).isDirectory()) continue;
    for (const f of readdirSync(new URL(`${track}/`, root))) if (f.endsWith('.md')) files.push(`${track}/${f}`);
  }

  it.each(files)('%s parses into sections with a title and belongs to the curriculum', (f) => {
    const lesson = parseLesson(readFileSync(new URL(f, root), 'utf8'));
    expect(lesson.meta.title).not.toBe('');
    expect(lesson.sections.length).toBeGreaterThan(0);
    expect(ids).toContain(f.replace(/\.(en|fr|pt)\.md$/, ''));
    for (const s of lesson.sections) {
      for (const m of s.html.matchAll(/<waio-sort[^>]*data="([^"]*)"/g)) {
        expect(decode(m[1]).items.every((i: { bucket: number }) => i.bucket >= 0), `${f}: sort item with unknown bucket`).toBe(true);
      }
      for (const m of s.html.matchAll(/<waio-quiz[^>]*data="([^"]*)"/g)) {
        expect(decode(m[1]).options.some((o: { correct: boolean }) => o.correct), `${f}: quiz without a correct answer`).toBe(true);
      }
    }
  });

  it('every ported lesson has the same number of sections and exercises in each language', () => {
    const byLesson = new Map<string, string[]>();
    for (const f of files) {
      const key = f.replace(/\.(en|fr|pt)\.md$/, '');
      byLesson.set(key, [...(byLesson.get(key) ?? []), f]);
    }
    for (const [key, fs] of byLesson) {
      const shapes = fs.map((f) => parseLesson(readFileSync(new URL(f, root), 'utf8')).sections.map((s) => s.exercises).join(','));
      expect(new Set(shapes).size, `${key}: ${shapes.join(' vs ')}`).toBe(1);
    }
  });
});
