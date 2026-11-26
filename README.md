# m3hank.github.io

Minimal personal site. Static HTML, one stylesheet, self-hosted JetBrains Mono.
No framework and no external requests. A small local script regenerates the
post lists, feed and sitemap; nothing runs at build time on the host.

## Layout

```
index.html                     about, experience, latest writing
about/                         the longer version of who I am
writing/                       post index, grouped by kind
writing/<slug>/index.html      a post
projects/                      open-source tools
ctf/                           flag scoreboard
terminal/                      interactive terminal (js/terminal.js)
css/style.css                  site styles
css/terminal.css               terminal-only styles
js/site.js                     theme toggle
js/ctf.js                      CTF scoreboard
js/terminal.js                 terminal engine
fonts/                         JetBrains Mono (woff2)
posts.json                     the only list of posts
tools/build.py                 regenerates lists, feed.xml, sitemap.xml
tools/post-template.html       starting point for a new post
blogs/blog1.md                 post source read by the terminal
projects.json                  tool list read by the terminal
```

## Adding a post

1. Copy `tools/post-template.html` to `writing/<slug>/index.html` and fill in
   the placeholders: `TITLE`, `DESCRIPTION`, `SLUG`, `DATE_TEXT`, `DATE_ISO`,
   `KIND`. Drop the `noindex` meta tag once the page is ready.
2. Add one entry to `posts.json`:

   ```json
   {
     "slug": "my-post",
     "title": "My post",
     "date": "2026-12-01",
     "kind": "technical",
     "summary": "One sentence for the feed.",
     "markdown": "blogs/my-post.md"
   }
   ```

   `kind` is `technical` or `notes`. `notes` is for the non-technical stuff:
   process, opinions, what went wrong. The writing index shows one section per
   kind and hides a section that has no posts yet.
3. Run `python3 tools/build.py`. It updates the post lists in `writing/index.html`
   and `index.html`, then writes `feed.xml` and `sitemap.xml`. It fails loudly if
   a slug has no page or a date is malformed.
4. Optional: put a markdown copy in `blogs/` and set `markdown` so the terminal's
   `read <slug>` command can print it. The terminal pulls the post list from the
   same `posts.json` at runtime.

Everything between `<!-- build:writing start -->` and
`<!-- build:writing end -->` (or `build:latest` on the home page) is generated.
Edit outside those markers, or your change will be overwritten on the next build.

## Local preview

```sh
python3 -m http.server 8080
# http://localhost:8080
```

## Deploy

Push to `main`. GitHub Pages serves the repository root. Remember to run
`tools/build.py` before pushing when posts change.
