#!/usr/bin/env python3
"""Assemble the static site into dist/ by inlining shared partials.

The pages in site/ stay plain HTML. Each page declares its header and footer
with an include comment; this script renders them, adds the current-section
state, and writes the final files to dist/. That keeps the header defined in
one place instead of four.

In a page:

    <!-- @include header section="toolkit" page="compendium" -->
    <!-- @include footer section="toolkit" -->

`section` is one of audio, toolkit, about. `page` selects the current item in
that section's second-row nav (compendium, encounter, ...). The audio sections
use scroll-spy at runtime, so index.html does not pass `page`.

Run from the engine root:

    python3 scripts/build_site.py
    # or
    make html

The audio and SRD data still build into site/; this script copies the tree,
including those generated folders, to dist/.
"""

from __future__ import annotations

import argparse
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SRC = ROOT / "site"
DEFAULT_DIST = ROOT / "dist"

# Primary nav + the second-row nav for each hub. Add a row here when a new
# tool ships; the header partial and the build script do the rest.
SECTIONS = {
    "audio": {
        "label": "Audio",
        "href": "index.html",
        "pages": [
            {"id": "scenes", "label": "Scenes", "href": "#scenes"},
            {"id": "stems", "label": "Stems", "href": "#stems"},
            {"id": "stingers", "label": "Stingers", "href": "#stingers"},
        ],
    },
    "toolkit": {
        "label": "Toolkit",
        "href": "toolkit.html",
        "pages": [
            {"id": "compendium", "label": "Compendium", "href": "toolkit.html"},
            {"id": "encounter", "label": "Encounter Builder", "href": "encounter.html"},
            {"id": "runner", "label": "Table Runner", "href": None, "soon": True},
        ],
    },
    "about": {"label": "About", "href": "about.html", "pages": []},
}

INCLUDE_RE = re.compile(r"<!--\s*@include\s+([a-zA-Z0-9_-]+)(.*?)-->", re.DOTALL)
ATTR_RE = re.compile(r'([a-zA-Z0-9_-]+)\s*=\s*"([^"]*)"')
SECTION_TOKEN = "{{SECTION_NAV}}"

IGNORE = shutil.ignore_patterns(
    "_partials",
    "__pycache__",
    ".DS_Store",
    "README.md",
    "*.pyc",
)


def read_partial(name: str) -> str:
    return (Path(DEFAULT_SRC) / "_partials" / name).read_text(encoding="utf-8")


def current_marker(section: str, key: str) -> str:
    return ' aria-current="page"' if section == key else ""


def render_section_nav(section: str, page: str | None) -> str:
    spec = SECTIONS.get(section)
    if not spec or not spec["pages"]:
        return ""

    items = []
    for item in spec["pages"]:
        label = item["label"]
        if item.get("soon") or not item.get("href"):
            items.append(
                f'    <span class="section-nav-soon">{label}'
                f'<span class="soon">soon</span></span>'
            )
            continue
        current = ' aria-current="page"' if item["id"] == page else ""
        spy = f' data-nav-section="{item["id"]}"' if section == "audio" else ""
        items.append(
            f'    <a class="section-nav-link" href="{item["href"]}"{spy}{current}>'
            f"{label}</a>"
        )

    return (
        f'  <nav class="section-nav" aria-label="{spec["label"]} sections" '
        f'data-section="{section}">\n'
        + "\n".join(items)
        + "\n  </nav>"
    )


def render_header(section: str, page: str | None) -> str:
    text = read_partial("header.html")
    # On the audio page, the wordmark and Audio link are same-page anchors so
    # clicking them never reloads the full player. Elsewhere they point home.
    home = "#top" if section == "audio" else "index.html"
    text = text.replace("{{home_href}}", home)
    for key in SECTIONS:
        text = text.replace("{{current:" + key + "}}", current_marker(section, key))
    return text.replace(SECTION_TOKEN, render_section_nav(section, page))


def render_footer(section: str) -> str:
    text = read_partial("footer.html")
    # Keep footer jumps on the audio page same-document so the full player is
    # not interrupted; on the tool pages the same anchors need the home path.
    home = "#top" if section == "audio" else "index.html"
    prefix = "" if section == "audio" else "index.html"
    return text.replace("{{home_link}}", home).replace("{{home_prefix}}", prefix)


def inline_includes(html: str, name: str) -> str:
    def replace(match: re.Match[str]) -> str:
        partial = match.group(1)
        attrs = dict(ATTR_RE.findall(match.group(2)))
        section = attrs.get("section", "")
        page = attrs.get("page") or None
        if section not in SECTIONS:
            raise SystemExit(f"{name}: unknown section {section!r}")
        if partial == "footer":
            return render_footer(section)
        if partial != "header":
            raise SystemExit(f"{name}: unknown partial {partial!r}")
        return render_header(section, page)

    return INCLUDE_RE.sub(replace, html)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DEFAULT_DIST)
    args = parser.parse_args()

    src = DEFAULT_SRC.resolve()
    out = args.out.resolve()

    if not (src / "_partials" / "header.html").is_file():
        raise SystemExit(f"{src}: missing _partials/header.html")
    if out == src:
        raise SystemExit("Refusing to build into the source directory")

    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(src, out, ignore=IGNORE)

    pages = sorted(out.glob("*.html"))
    if not pages:
        raise SystemExit(f"{out}: no HTML pages found")

    for path in pages:
        rendered = inline_includes(path.read_text(encoding="utf-8"), path.name)
        if "@include" in rendered:
            raise SystemExit(f"{path.name}: unresolved @include")
        if "{{" in rendered:
            raise SystemExit(f"{path.name}: unresolved template token")
        path.write_text(rendered, encoding="utf-8")
        print(f"  {path.name}")

    print(f"Built {len(pages)} pages into {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
