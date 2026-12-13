#!/usr/bin/env python3
"""Convert a legacy Mage Academy lesson (static/*.html, FR/EN spans) into the native
Mages lesson format (content/lessons/<track>/<id>.<lang>.md).

The output is a DRAFT: review it before committing (wording, diagrams, which
Python cells should become runnable with ```python run). Unknown widgets are kept
as <!-- TODO --> comments so nothing is silently lost.

Usage:
  python3 web/scripts/port_legacy_lesson.py static/informatics/p0-w0-d2.html informatics p0-w0-d2
  (writes web/content/lessons-drafts/informatics/p0-w0-d2.{en,fr}.md; --force overwrites, --out DIR writes elsewhere)
  After review, move the files to web/content/lessons/<track>/ to publish them in Mages.
"""
from __future__ import annotations

import ast
import html
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

VOID = {"br", "img", "input", "hr", "meta", "link", "source", "wbr"}
CALLOUTS = {"spell-box": "spell", "incantation-box": "spell", "pbv-box": "info", "camera-box": "info",
            "warn-box": "warn", "warning-box": "warn", "olympiad-box": "olympiad", "score-box": "olympiad",
            "timer-box": "info"}
SKIP_CLASSES = {"lang-toggle", "dash-toggle", "toc", "next-btn", "check-btn", "feedback", "progress-wrap"}


class Node:
    def __init__(self, tag: str, attrs: dict[str, str], parent: "Node | None" = None):
        self.tag, self.attrs, self.parent, self.children = tag, attrs, parent, []

    @property
    def classes(self) -> set[str]:
        return set(self.attrs.get("class", "").split())

    def find_all(self, pred) -> list["Node"]:
        out = []
        for c in self.children:
            if isinstance(c, Node):
                if pred(c):
                    out.append(c)
                out.extend(c.find_all(pred))
        return out

    def find(self, pred) -> "Node | None":
        r = self.find_all(pred)
        return r[0] if r else None


class TreeBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root", {})
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        node = Node(tag, {k: v or "" for k, v in attrs}, self.cur)
        self.cur.children.append(node)
        if tag not in VOID:
            self.cur = node

    def handle_endtag(self, tag):
        n = self.cur
        while n is not self.root and n.tag != tag:
            n = n.parent
        if n is not self.root:
            self.cur = n.parent

    def handle_data(self, data):
        self.cur.children.append(data)


def has(cls: str):
    return lambda n: cls in n.classes


class Converter:
    def __init__(self, lang: str):
        self.lang = lang
        self.other = "fr" if lang == "en" else "en"

    def visible(self, n: Node) -> bool:
        return self.other not in n.classes

    # ── inline ──
    def inline(self, n) -> str:
        if isinstance(n, str):
            t = re.sub(r"\s+", " ", n)
            return t.replace("\\", "\\\\").replace("*", "\\*").replace("`", "\\`").replace("<", "&lt;")
        if not self.visible(n) or n.tag in ("script", "style", "button") and "opt-btn" not in n.classes:
            return ""
        inner = "".join(self.inline(c) for c in n.children)
        t = n.tag
        if t in ("strong", "b"):
            s = inner.strip()
            return f"**{s}**" if s else ""
        if t in ("em", "i"):
            s = inner.strip()
            return f"*{s}*" if s else ""
        if t == "code":
            return f"`{self.text(n)}`"
        if t == "br":
            return "  \n"
        if t == "sup":
            return f"<sup>{inner}</sup>"
        if t == "a":
            href = n.attrs.get("href", "")
            return inner if href in ("", "/") or href.startswith("#") else f"[{inner.strip()}]({href})"
        if t == "input" and "blank-input" in n.classes:
            return "{{BLANK}}"
        return inner

    def text(self, n) -> str:
        if isinstance(n, str):
            return n
        if not self.visible(n):
            return ""
        return "".join(self.text(c) for c in n.children)

    def clean(self, s: str) -> str:
        s = re.sub(r"[ \t]+", " ", s).replace(" \n", "\n")
        return re.sub(r"\n[ \t]+", "\n", s).strip()

    # ── blocks ──
    def blocks(self, n: Node) -> list[str]:
        out: list[str] = []
        for c in n.children:
            if isinstance(c, str):
                if c.strip():
                    out.append(self.clean(self.inline(c)))
                continue
            out.extend(self.block(c))
        return [b for b in out if b and b.strip()]

    def block(self, n: Node) -> list[str]:
        if not self.visible(n) or n.tag in ("script", "style", "canvas", "button") or n.classes & SKIP_CLASSES:
            return []
        cls = n.classes
        if "quiz-block" in cls:
            return [self.quiz(n)]
        if "code-block" in cls:
            return [self.code(n)]
        if cls & CALLOUTS.keys():
            return [self.callout(n, CALLOUTS[next(iter(cls & CALLOUTS.keys()))])]
        if "pipeline" in cls:
            nodes = [self.clean(self.inline(x)) for x in n.find_all(has("pipe-node"))]
            return ["```pipeline\n" + " | ".join(nodes) + "\n```"]
        if "matrix-grid" in cls:
            return [self.matrix(n)]
        if "diagram-title" in cls:
            return [f"**{self.clean(self.inline(n))}**"]
        if "task-list" in cls:
            items = [x for x in n.children if isinstance(x, Node) and x.tag == "li"]
            lines = []
            for i, li in enumerate(items, 1):
                body = "".join(self.inline(c) for c in li.children if not (isinstance(c, Node) and "task-num" in c.classes))
                lines.append(f"{i}. {self.clean(body)}")
            return ["\n".join(lines)]
        if n.tag == "p":
            s = self.clean(self.inline(n))
            return [s] if s else []
        if n.tag in ("h2", "h3", "h4"):
            return [f"### {self.clean(self.inline(n))}"]
        if n.tag in ("ul", "ol"):
            return [self.list(n)]
        if n.tag == "table":
            return [self.table(n)]
        if n.tag == "pre":
            body = html.unescape(self.text(n)).strip("\n")
            return ["```text\n" + body + "\n```"] if body.strip() else []
        if n.tag in ("br", "hr"):
            return []
        if n.tag == "img":
            return [f"![{n.attrs.get('alt', '')}]({n.attrs.get('src', '')})"]
        if n.tag in ("span", "strong", "em", "b", "i", "code", "a"):
            s = self.clean(self.inline(n))
            return [s] if s else []
        if n.tag in ("div", "section", "main", "article", "figure", "header", "li"):
            return self.blocks(n)
        return [f"<!-- TODO: unsupported <{n.tag} class='{' '.join(cls)}'> -->"]

    def list(self, n: Node, depth: int = 0) -> str:
        lines = []
        for i, li in enumerate([x for x in n.children if isinstance(x, Node) and x.tag == "li"], 1):
            bullet = f"{i}." if n.tag == "ol" else "-"
            text = "".join(self.inline(c) for c in li.children if not (isinstance(c, Node) and c.tag in ("ul", "ol")))
            lines.append("  " * depth + f"{bullet} {self.clean(text)}")
            for sub in [x for x in li.children if isinstance(x, Node) and x.tag in ("ul", "ol")]:
                lines.append(self.list(sub, depth + 1))
        return "\n".join(lines)

    def table(self, n: Node) -> str:
        rows = n.find_all(lambda x: x.tag == "tr")
        grid = [[self.clean(self.inline(c)).replace("|", "\\|").replace("\n", " ") for c in r.children if isinstance(c, Node) and c.tag in ("td", "th")] for r in rows]
        if not grid:
            return ""
        width = max(len(r) for r in grid)
        grid = [r + [""] * (width - len(r)) for r in grid]
        lines = ["| " + " | ".join(grid[0]) + " |", "|" + "---|" * width]
        lines += ["| " + " | ".join(r) + " |" for r in grid[1:]]
        return "\n".join(lines)

    def callout(self, n: Node, kind: str) -> str:
        parts = self.blocks(n)
        heading = ""
        if parts and re.fullmatch(r"\*\*[^*]+\*\*:?", parts[0].strip()):
            heading = parts.pop(0).strip().strip("*").rstrip(":").strip()
        elif parts:
            m = re.match(r"^\*\*([^*]+)\*\*\s*(.*)$", parts[0], re.S)
            if m and len(m.group(1)) < 80:
                heading, rest = m.group(1).rstrip(":").strip(), m.group(2).strip()
                parts[0] = rest
                if not rest:
                    parts.pop(0)
        body = "\n\n".join(parts)
        quoted = "\n".join("> " + l if l else ">" for l in body.split("\n"))
        return f"> [!{kind}] {heading}\n{quoted}".rstrip()

    def matrix(self, n: Node) -> str:
        m = re.search(r"repeat\((\d+)", n.attrs.get("style", ""))
        cols = int(m.group(1)) if m else 0
        cells = [("*" if "hl" in c.classes or "hl2" in c.classes else "") + self.clean(self.text(c)).replace(" ", "")
                 for c in n.find_all(has("matrix-cell"))]
        cols = cols or len(cells)
        rows = [" ".join(cells[i:i + cols]) for i in range(0, len(cells), cols)]
        return "```matrix\n" + "\n".join(rows) + "\n```"

    def code(self, n: Node) -> str:
        header = n.find(lambda x: x.classes & {"code-header", "code-title"})
        title = self.clean(self.text(header)).replace("\xa0", " ").strip() if header else ""
        pre = n.find(lambda x: x.tag == "pre")
        if pre:
            code = html.unescape(self.text(pre)).strip("\n")
        else:
            # Older lessons: lines separated by <br> directly inside the block, no <pre>.
            code = self.code_lines(n, skip=header).strip("\n")
        low = (title + " " + code[:200]).lower()
        lang = "python" if re.search(r"\.py\b|python|ipython|import |print\(", low) else \
               "cpp" if re.search(r"\.cpp\b|#include|c\+\+|int main", low) else \
               "bash" if re.search(r"bash|terminal|\$ |shell|ubuntu", low) else "text"
        title = re.sub(r"\s+", " ", title)
        if not code.strip():
            return f"<!-- TODO: empty code block '{title}' (was filled by JavaScript) -->"
        return f"```{lang}{' ' + title if title else ''}\n{code}\n```"

    def code_lines(self, n, skip=None) -> str:
        if isinstance(n, str):
            return re.sub(r"\s*\n\s*", "", n)  # source line breaks are not significant here
        if n is skip or not self.visible(n):
            return ""
        if n.tag == "br":
            return "\n"
        return "".join(self.code_lines(c, skip) for c in n.children)

    def quiz(self, n: Node) -> str:
        qid = n.attrs.get("id", "")
        h = n.find(lambda x: x.tag in ("h3", "h4"))
        title = self.clean(self.inline(h)) if h else ""
        paras = [p for p in n.children if isinstance(p, Node) and p.tag == "p"]
        fb_ok = n.find(lambda x: x.attrs.get("id", "").endswith("-ok"))
        fb_err = n.find(lambda x: x.attrs.get("id", "").endswith("-err"))
        ok = self.clean(self.inline(fb_ok)) if fb_ok else ""
        err = self.clean(self.inline(fb_err)) if fb_err else ""
        chips = n.find_all(has("drag-chip"))
        if chips:
            zones = n.find_all(has("drop-zone"))
            names = {z.attrs.get("id", "").removeprefix("zone-"): self.clean(self.inline(z.find(has("drop-zone-label")) or z)) for z in zones}
            question = " ".join(self.clean(self.inline(p)) for p in paras)
            lines = ["```sort"] + ([f"title: {title}"] if title else []) + [f"question: {question}", "buckets: " + " | ".join(names.values())]
            lines += [f"- {self.clean(self.inline(c))} => {names.get(c.attrs.get('data-answer', ''), '?')}" for c in chips]
            ok = self.clean(self.inline(n.find(lambda x: x.attrs.get("id", "").endswith("-ok")) or Node("x", {})))
            err = self.clean(self.inline(n.find(lambda x: x.attrs.get("id", "").endswith("-err")) or Node("x", {})))
            return "\n".join(lines + [f"ok: {ok}", f"err: {err}", "```"])
        inputs = n.find_all(has("blank-input"))
        if inputs:
            check = n.find(lambda x: "checkBlanks" in x.attrs.get("onclick", ""))
            answers = []
            if check:
                m = re.search(r"checkBlanks\(\s*'[^']*'\s*,\s*(\[.*\])\s*\)", check.attrs["onclick"])
                answers = ast.literal_eval(m.group(1)) if m else []
            question = self.clean(self.inline(paras[0])) if paras else ""
            blank_para = next((p for p in paras if p.find(has("blank-input"))), None)
            line = self.clean(self.inline(blank_para)) if blank_para else ""
            for a in answers:
                line = line.replace("{{BLANK}}", "[[" + "|".join(a) + "]]", 1)
            return f"```fill text\nquestion: {question}\nok: {ok}\nerr: {err}\n{line}\n```"
        question = " ".join(self.clean(self.inline(p)) for p in paras if not p.find(has("check-btn")))
        lines = ["```quiz"]
        if title:
            lines.append(f"title: {title}")
        lines.append(f"question: {question}")
        for b in n.find_all(has("opt-btn")):
            if not self.visible(b):
                continue
            correct = b.attrs.get("data-correct") == "true" or ",true)" in b.attrs.get("onclick", "").replace(" ", "")
            lines.append(f"- [{'x' if correct else ' '}] {self.clean(self.inline(b))}")
        lines += [f"ok: {ok}", f"err: {err}", "```"]
        return "\n".join(lines)

    # ── lesson ──
    def convert(self, root: Node) -> str:
        badge = root.find(has("phase-badge"))
        h1 = root.find(lambda x: x.tag == "h1")
        lead = root.find(has("subtitle"))
        out = ["---",
               f"title: {self.clean(self.inline(h1)) if h1 else ''}",
               f"badge: {self.clean(self.inline(badge)) if badge else ''}",
               f"lead: {self.clean(self.inline(lead)) if lead else ''}",
               "---", ""]
        for sec in root.find_all(has("lesson-section")):
            icon = sec.find(has("section-icon"))
            title = sec.find(has("section-title"))
            sub = sec.find(has("section-subtitle"))
            head = " ".join(x for x in [self.clean(self.text(icon)) if icon else "", self.clean(self.inline(title)) if title else ""] if x)
            out.append(f"## {head}" + (f" | {self.clean(self.inline(sub))}" if sub else ""))
            out.append("")
            header = sec.find(has("section-header"))
            body = [c for c in sec.children if c is not header]
            tmp = Node("div", {}, None)
            tmp.children = body
            out.append("\n\n".join(self.blocks(tmp)))
            out.append("")
        return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip() + "\n"


def main(argv: list[str]) -> None:
    out_override = None
    if "--out" in argv:
        i = argv.index("--out")
        out_override = Path(argv[i + 1])
        argv = argv[:i] + argv[i + 2:]
    args = [a for a in argv if not a.startswith("--")]
    if len(args) != 3:
        sys.exit(__doc__)
    src, track, lesson_id = args
    builder = TreeBuilder()
    builder.feed(Path(src).read_text(encoding="utf-8"))
    # Drafts are not served by Mages; move a file into content/lessons/<track>/ once reviewed.
    out_dir = out_override or Path(__file__).resolve().parents[1] / "content" / "lessons-drafts" / track
    out_dir.mkdir(parents=True, exist_ok=True)
    for lang in ("en", "fr"):
        target = out_dir / f"{lesson_id}.{lang}.md"
        if target.exists() and "--force" not in argv:
            print(f"skip {target} (exists; use --force)")
            continue
        target.write_text(Converter(lang).convert(builder.root), encoding="utf-8")
        print(f"wrote {target}")


if __name__ == "__main__":
    main(sys.argv[1:])
