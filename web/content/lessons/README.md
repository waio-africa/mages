# Mages lessons

Each lesson is one Markdown file per language: `content/lessons/<track>/<lesson-id>.<lang>.md`
(`track` = `informatics` or `ai`; `lang` = `en`, `fr` or `pt`). The lesson id must exist in
`content/curriculum.json`. A missing language falls back to English, then French.

When a lesson has no file here, Mages shows the original page from `static/` instead.

## Workflow: legacy page → draft → review → publish

1. **Convert**: `python3 web/scripts/port_legacy_lesson.py static/<track>/<file>.html <track> <id>`
   writes a draft to `content/lessons-drafts/<track>/`. Drafts are never shown to students.
2. **Review** on the preview page (`npm run dev`, then open `/preview/`). Check the wording, fix every
   `<!-- TODO -->`, and decide which Python examples should become runnable (` ```python run `).
3. **Publish**: move both language files into `content/lessons/<track>/`. Run `npm test`: it checks
   that every quiz has a correct answer and that the languages have the same sections and exercises.

## Format

```markdown
---
title: The Mage's Awakening
badge: ⚗️ Phase 0 · Week 0 · Day 0
lead: One or two sentences under the title.
---

## 🛠️ I. Section title | Optional subtitle

Normal Markdown: **bold**, *italic*, `code`, lists, tables, links, images, $math$.
A line ending with a backslash\
forces a line break.
```

Each `## ` heading starts a **section**. Sections unlock one after another. The *Continue*
button appears when every exercise in the section is solved.

### Exercises (they block *Continue* until solved)

````markdown
```quiz
title: 🛡️ Practical Trial 1
question: Which step checks your balance?
- [ ] A. Input
- [x] B. Process
- [ ] C. Output
ok: Shown when correct.
err: Shown when wrong (the student can try again).
```
````

Mark several options `[x]` for a multi-select question.

````markdown
```fill python
question: Complete the code.
ok: Well done!
err: Hint…
x = np.[[zeros|empty]]((2, 3))
```
````

`[[answer|alternative]]` becomes a blank. Matching ignores case and spaces.

````markdown
```sort
question: Choose the right box for each item.
buckets: 📥 INPUT | 📤 OUTPUT
- A picture given to the machine => 📥 INPUT
- The predicted word => 📤 OUTPUT
```
````

### Display blocks

| Block | Use |
|---|---|
| ` ```cpp main.cpp ` | Highlighted code (cpp, python, bash, text) with an optional title and a copy button |
| ` ```python run ` | Python that students can edit and **run in the browser** (NumPy, pandas, matplotlib work) |
| ` ```pipeline ` | Boxes and arrows: `Input \| Process \| Output` (one row per line, optional `title:`) |
| ` ```matrix ` | A grid of values, one row per line; prefix a cell with `*` to highlight it |
| ` ```judge ` | JSON `{title, statement, tests: [{input, expected, actual, ms}]}`, an animated judge |
| `> [!spell] Title` | Callout box. Types: `spell` (tip), `warn`, `olympiad`, `info` |
| `$x^2$`, `$$…$$` | Math (KaTeX) |
