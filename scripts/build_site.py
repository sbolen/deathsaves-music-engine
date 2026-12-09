#!/usr/bin/env python3
"""Assemble the static site into dist/ by inlining shared partials.

The pages in site/ stay plain HTML. Each page declares its header and footer
with an include comment; this script renders them, adds the current-section
state, and writes the final files to dist/. That keeps the header defined in
one place instead of four.

In a page:

    <!-- @include header section="toolkit" page="compendium" -->
    <!-- @include footer section="toolkit" -->

`section` is one of home, sound, campaign, blog, toolkit, about. `page`
selects the current item in that section's second-row nav (compendium,
encounter, ...). The sound sections use scroll-spy at runtime, so sound.html
does not pass `page`. Blog routes are rendered by Astro from the same partials
and never reach this script.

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
BLOG_DIST = ROOT / "blog" / "dist"

# Primary nav + the second-row nav for each hub. Add a row here when a new
# tool ships; the header partial and the build script do the rest.
#
# "home" is the landing page. It owns the wordmark but has no primary nav item
# of its own, so its page list stays empty and the section nav renders nothing.
# The sound hub moved off index.html when the landing took over the root; the
# audio player lives at sound.html and keeps its Scenes/Stems/Stingers row.
SECTIONS = {
    "home": {
        "label": "Home",
        "href": "/",
        "pages": [],
    },
    "sound": {
        "label": "Sound",
        "href": "/sound.html",
        "pages": [
            {"id": "scenes", "label": "Scenes", "href": "#scenes"},
            {"id": "stems", "label": "Stems", "href": "#stems"},
            {"id": "stingers", "label": "Stingers", "href": "#stingers"},
        ],
    },
    "campaign": {
        "label": "Campaign",
        "href": "/campaign.html",
        "pages": [],
    },
    "blog": {
        "label": "Blog",
        "href": "/blog/",
        # The Astro blog renders its own section row; keep this empty so the
        # Python inliner never emits a second one.
        "pages": [],
    },
    "toolkit": {
        "label": "Toolkit",
        "href": "/toolkit.html",
        "pages": [
            {"id": "compendium", "label": "Compendium", "href": "/toolkit.html"},
            {"id": "encounter", "label": "Encounter Builder", "href": "/encounter.html"},
            {"id": "runner", "label": "Table Runner", "href": "/runner.html"},
            {"id": "loot", "label": "Loot Table", "href": "/loot.html"},
        ],
    },
    "about": {
        "label": "About",
        "href": "/about.html",
        "pages": [
            {"id": "overview", "label": "Overview", "href": "/about.html"},
            {"id": "colophon", "label": "Colophon", "href": "/colophon.html"},
            {"id": "privacy", "label": "Privacy", "href": "/bot/privacy.html"},
            {"id": "terms", "label": "Terms", "href": "/bot/terms.html"},
        ],
    },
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
        spy = f' data-nav-section="{item["id"]}"' if section == "sound" else ""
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
    # The partial uses root-absolute links so the same markup works at /blog/.
    # Only the home page keeps its wordmark jump same-document; its secondary
    # rows stay same-document via the anchors in SECTIONS.
    home = "#top" if section == "home" else "/"
    text = text.replace("{{home_href}}", home)
    for key in SECTIONS:
        text = text.replace("{{current:" + key + "}}", current_marker(section, key))
    return text.replace(SECTION_TOKEN, render_section_nav(section, page))


def render_footer(section: str) -> str:
    text = read_partial("footer.html")
    # The listen links are anchors on the sound hub; on that page they are
    # same-document, everywhere else they carry the page path. All paths are
    # root-absolute so nested routes can reuse this partial.
    home = "#top" if section == "home" else "/"
    sound = "" if section == "sound" else "/sound.html"
    landing = "" if section == "home" else "/"
    campaign = "" if section == "campaign" else "/campaign.html"
    return (
        text.replace("{{home_link}}", home)
        .replace("{{sound_prefix}}", sound)
        .replace("{{landing}}", landing)
        .replace("{{campaign_prefix}}", campaign)
    )


def inline_includes(html: str, name: str) -> str:
    def replace(match: re.Match[str]) -> str:
        partial = match.group(1)
        attrs = dict(ATTR_RE.findall(match.group(2)))
        section = attrs.get("section", "")
        page = attrs.get("page") or None
        if partial == "footer":
            if section not in SECTIONS:
                raise SystemExit(f"{name}: unknown section {section!r}")
            return render_footer(section)
        if partial == "header":
            if section not in SECTIONS:
                raise SystemExit(f"{name}: unknown section {section!r}")
            return render_header(section, page)
        # A bare include inlines a generated partial, such as the loot-table
        # rows that scripts/build_loot.py writes. It carries no chrome state.
        if attrs:
            raise SystemExit(f"{name}: unexpected attributes on partial {partial!r}")
        raw = Path(DEFAULT_SRC) / "_partials" / f"{partial}.html"
        if not raw.is_file():
            raise SystemExit(f"{name}: unknown partial {partial!r}")
        return raw.read_text(encoding="utf-8")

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

    # rglob keeps nested routes (for example site/bot/privacy.html) in the
    # same partial inliner as the root pages.
    pages = sorted(out.rglob("*.html"))
    if not pages:
        raise SystemExit(f"{out}: no HTML pages found")

    for path in pages:
        name = path.relative_to(out).as_posix()
        rendered = inline_includes(path.read_text(encoding="utf-8"), name)
        if "@include" in rendered:
            raise SystemExit(f"{name}: unresolved @include")
        if "{{" in rendered:
            raise SystemExit(f"{name}: unresolved template token")
        path.write_text(rendered, encoding="utf-8")
        print(f"  {name}")

    print(f"Built {len(pages)} pages into {out}")

    # The Astro blog builds to blog/dist (base "/blog") and is merged in after
    # the site pages are rendered, so its HTML is never run through the
    # partial inliner. Missing is not fatal yet: `make dist` does not depend on
    # the blog build during phase 0.
    if BLOG_DIST.is_dir():
        target = out / "blog"
        shutil.copytree(BLOG_DIST, target, dirs_exist_ok=True)
        print(f"Copied blog into {target}")
    else:
        print("No blog build found (run `make blog`); skipping /blog/")

    return 0


if __name__ == "__main__":
    sys.exit(main())
