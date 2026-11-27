#!/usr/bin/env python3
"""Regenerate the post lists, feed.xml and sitemap.xml from posts.json.

    python3 tools/build.py

The site itself stays static; this only rewrites the parts marked
<!-- build:... start --> ... <!-- build:... end --> in the HTML, plus the
two generated files. Run it after adding or editing a post.
"""

import html
import json
import re
import sys
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://m3hank.github.io"
KINDS = [("technical", "technical"), ("notes", "notes")]


def fail(msg: str) -> None:
    print(f"build: {msg}", file=sys.stderr)
    sys.exit(1)


def load_posts() -> list[dict]:
    try:
        posts = json.loads((ROOT / "posts.json").read_text())
    except FileNotFoundError:
        fail("posts.json not found")
    except json.JSONDecodeError as exc:
        fail(f"posts.json is not valid JSON: {exc}")

    seen = set()
    for post in posts:
        for key in ("slug", "title", "date", "kind", "summary"):
            if not post.get(key):
                fail(f"post {post.get('slug', '?')} is missing '{key}'")
        if post["kind"] not in (k for k, _ in KINDS):
            fail(f"post {post['slug']} has unknown kind '{post['kind']}'")
        if post["slug"] in seen:
            fail(f"duplicate slug '{post['slug']}'")
        seen.add(post["slug"])
        try:
            post["_date"] = datetime.strptime(post["date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        except ValueError:
            fail(f"post {post['slug']} has a bad date '{post['date']}' (want YYYY-MM-DD)")
        page = ROOT / "writing" / post["slug"] / "index.html"
        if not page.exists():
            fail(f"post {post['slug']} has no {page.relative_to(ROOT)}")
        md = post.get("markdown")
        if md and not (ROOT / md).exists():
            fail(f"post {post['slug']} points at missing markdown '{md}'")

    return sorted(posts, key=lambda p: p["_date"], reverse=True)


def nice_date(post: dict) -> str:
    return post["_date"].strftime("%d %b %Y")


def post_item(post: dict) -> str:
    return (
        "    <li>\n"
        f'      <a href="/writing/{post["slug"]}/">{html.escape(post["title"])}</a>\n'
        f'      <time datetime="{post["date"]}">{nice_date(post)}</time>\n'
        "    </li>\n"
    )


def post_list(posts: list[dict]) -> str:
    return '  <ul class="posts">\n' + "".join(post_item(p) for p in posts) + "  </ul>\n"


def post_nav(older: dict | None, newer: dict | None) -> str:
    links = []
    if older:
        links.append(
            f'    <a class="prev" href="/writing/{older["slug"]}/">'
            '<span class="dir">← older</span> '
            f'<span class="title">{html.escape(older["title"])}</span></a>'
        )
    if newer:
        links.append(
            f'    <a class="next" href="/writing/{newer["slug"]}/">'
            '<span class="dir">newer →</span> '
            f'<span class="title">{html.escape(newer["title"])}</span></a>'
        )
    if not links:
        return ""
    return '  <nav class="post-nav" aria-label="More posts">\n' + "\n".join(links) + "\n  </nav>\n"


def inject(path: Path, name: str, body: str, required: bool = True) -> None:
    display = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
    text = path.read_text()
    # Consume everything up to the indentation of the end marker, so a second
    # run replaces the same span and does not add a blank line each time.
    pattern = re.compile(
        rf"(<!-- build:{name} start -->\n).*?( *<!-- build:{name} end -->)",
        re.DOTALL,
    )
    if not pattern.search(text):
        if not required:
            print(f"build: {display} has no build:{name} markers, skipped", file=sys.stderr)
            return
        fail(f"{display} is missing the build:{name} markers")
    text = pattern.sub(lambda m: m.group(1) + body.rstrip("\n") + "\n" + m.group(2), text, count=1)
    path.write_text(text)


def write_feed(posts: list[dict]) -> None:
    newest = posts[0]["_date"] if posts else datetime.now(timezone.utc)
    items = []
    for post in posts:
        url = f'{BASE}/writing/{post["slug"]}/'
        items.append(
            "    <item>\n"
            f"      <title>{xml_escape(post['title'])}</title>\n"
            f"      <link>{url}</link>\n"
            f'      <guid isPermaLink="true">{url}</guid>\n'
            f"      <pubDate>{format_datetime(post['_date'])}</pubDate>\n"
            f"      <description>{xml_escape(post['summary'])}</description>\n"
            "    </item>"
        )
    feed = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n'
        "  <channel>\n"
        "    <title>m3hank</title>\n"
        f"    <link>{BASE}/writing/</link>\n"
        "    <description>Notes on web security, bug bounty and recon tooling.</description>\n"
        "    <language>en</language>\n"
        f"    <lastBuildDate>{format_datetime(newest)}</lastBuildDate>\n"
        f'    <atom:link href="{BASE}/feed.xml" rel="self" type="application/rss+xml"/>\n'
        + "\n".join(items)
        + ("\n" if items else "")
        + "  </channel>\n"
        "</rss>\n"
    )
    (ROOT / "feed.xml").write_text(feed)


def write_sitemap(posts: list[dict]) -> None:
    pages = ["/", "/about/", "/writing/", "/projects/", "/ctf/"]
    urls = [f"  <url><loc>{BASE}{page}</loc></url>" for page in pages]
    for post in posts:
        urls.append(
            "  <url>\n"
            f'    <loc>{BASE}/writing/{post["slug"]}/</loc>\n'
            f"    <lastmod>{post['date']}</lastmod>\n"
            "  </url>"
        )
    sitemap = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls)
        + "\n</urlset>\n"
    )
    (ROOT / "sitemap.xml").write_text(sitemap)


def main() -> None:
    posts = load_posts()

    groups = []
    for kind, label in KINDS:
        group = [p for p in posts if p["kind"] == kind]
        if group:
            groups.append(f"  <h2>{label}</h2>\n" + post_list(group))
    writing_body = "\n".join(groups) if groups else "  <p>Nothing published yet.</p>\n"

    inject(ROOT / "writing/index.html", "writing", writing_body)
    inject(ROOT / "index.html", "latest", post_list(posts[:3]))

    for i, post in enumerate(posts):
        older = posts[i + 1] if i + 1 < len(posts) else None
        newer = posts[i - 1] if i > 0 else None
        inject(
            ROOT / "writing" / post["slug"] / "index.html",
            "postnav",
            post_nav(older, newer),
            required=False,
        )

    write_feed(posts)
    write_sitemap(posts)

    print(f"build: {len(posts)} post(s); wrote lists, post navigation, feed.xml, sitemap.xml")


if __name__ == "__main__":
    main()
