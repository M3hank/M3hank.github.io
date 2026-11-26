# m3hank.github.io

Minimal personal site. Static HTML, one stylesheet, self-hosted JetBrains Mono.
No build step, no framework, no external requests.

## Layout

```
index.html                     about, experience, latest writing
writing/                       post index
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
blogs/blog1.md                 post source read by the terminal
projects.json                  tool list read by the terminal
```

## Adding a post

1. Copy `writing/cache-poisoning-dos/` to `writing/<slug>/` and edit the HTML.
2. Add the entry to `writing/index.html` and the `writing` list in `index.html`.
3. To make it readable via the terminal's `read` command, add the post to
   `window.M3HANK.blogPosts` in `terminal/index.html` and drop a markdown copy
   in `blogs/`.

## Local preview

```sh
python3 -m http.server 8080
# http://localhost:8080
```

## Deploy

Push to `main`. GitHub Pages serves the repository root.
