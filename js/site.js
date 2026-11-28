// Theme toggle. Follows the OS preference until the visitor picks a side.
(() => {
  const root = document.documentElement;
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;

  const stored = (() => {
    try { return localStorage.getItem('theme'); } catch { return null; }
  })();

  const prefersDark = () =>
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;

  const isDark = () =>
    root.dataset.theme ? root.dataset.theme === 'dark' : prefersDark();

  const themeMeta = document.querySelector('meta[name="theme-color"]');

  const paint = () => {
    const next = isDark() ? 'light' : 'dark';
    btn.setAttribute('aria-label', `Switch to ${next} theme`);
    btn.title = `Switch to ${next} theme: click the lamp`
      + (btn.classList.contains('has-3d') ? '' : ' or pull the chain');

    if (themeMeta) {
      const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
      if (bg) themeMeta.setAttribute('content', bg);
    }
  };

  // The inline head script runs before the meta tag is parsed.
  paint();

  const reduceMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let yank = () => {};

  // Switching the lamp on lets the filament settle with a short, uneven ramp
  // instead of a clean fade. Only when turning on, and never under reduced
  // motion.
  let warmTimer = 0;

  const warmUp = () => {
    clearTimeout(warmTimer);
    btn.classList.remove('is-warming');
    if (reduceMotion()) return;
    void btn.offsetWidth; // restart the animation mid-flight
    btn.classList.add('is-warming');
    warmTimer = setTimeout(() => btn.classList.remove('is-warming'), 760);
  };

  const flip = () => {
    const next = isDark() ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch {}
    paint();
    if (next === 'light') warmUp();
  };

  // Set when a chain drag ends so the click that follows does not flip twice.
  let suppressClick = false;

  // Drag the chain down to switch. The chain lengthens under the pointer and
  // springs back on release, and the theme flips as it comes back.
  const chain = btn.querySelector('.lamp-chain');
  const link = btn.querySelector('.lamp-chain-link');
  const bead = btn.querySelector('.lamp-chain-bead');
  const shadow = btn.querySelector('.lamp-chain-shadow');
  const hit = btn.querySelector('.lamp-chain-hit');

  if (chain && link && bead && hit) {
    const REST = 54; // drawn length of the chain, in viewBox units
    const TIP = 146; // resting y of the bead
    const MAX = 26; // longest pull, in viewBox units (stops the bead at the base)

    const unit = () => (btn.getBoundingClientRect().width || 120) / 120;

    let drag = null;
    let frame = 0;

    // Redraw the chain at a given stretch. The length and the bead are
    // attributes rather than a transform, so the chain grows dot by dot and
    // the ring stays put on the shade instead of sliding off it.
    const draw = (dy) => {
      link.setAttribute('d', `M88 86v${(REST + dy).toFixed(2)}`);
      bead.setAttribute('cy', (TIP + dy).toFixed(2));
      if (shadow) shadow.setAttribute('cy', (TIP + dy + 2).toFixed(2));
      chain.style.transform = dy ? `rotate(${(dy * 0.12).toFixed(2)}deg)` : '';
    };

    const rest = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      draw(0);
      chain.style.animation = '';
    };

    // Let go: the chain snaps back with a short, damped wobble.
    const springBack = (from) => {
      cancelAnimationFrame(frame);
      frame = 0;

      if (reduceMotion()) {
        rest();
        return;
      }

      const start = performance.now();
      const run = (now) => {
        const t = Math.min((now - start) / 720, 1);
        const dy = from * Math.exp(-4.4 * t) * Math.cos(t * Math.PI * 3.1);
        draw(Math.max(dy, -2));
        if (t < 1) frame = requestAnimationFrame(run);
        else rest();
      };
      frame = requestAnimationFrame(run);
    };

    // A tap, or a click anywhere on the lamp, still yanks the chain before the
    // spring takes it back.
    yank = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      chain.style.animation = 'none';

      if (reduceMotion()) {
        rest();
        return;
      }

      const peak = 13;
      const start = performance.now();
      const run = (now) => {
        const t = Math.min((now - start) / 140, 1);
        draw(peak * (1 - (1 - t) * (1 - t)));
        if (t < 1) frame = requestAnimationFrame(run);
        else springBack(peak);
      };
      frame = requestAnimationFrame(run);
    };

    hit.addEventListener('pointerdown', (event) => {
      if (event.button) return;

      cancelAnimationFrame(frame);
      frame = 0;
      drag = { id: event.pointerId, y: event.clientY, offset: 0, moved: false };
      btn.classList.add('is-dragging');
      chain.style.animation = 'none';
      draw(0);

      try { hit.setPointerCapture(event.pointerId); } catch {}
    });

    hit.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;

      const px = event.clientY - drag.y;
      const dy = px / unit();
      const offset = dy < 0 ? Math.max(dy * 0.3, -8) : Math.min(dy, MAX);
      drag.offset = offset;
      // A few screen pixels of travel means a drag, not a tap, at any lamp size.
      if (Math.abs(px) > 4) drag.moved = true;

      draw(offset);
    });

    const endDrag = (event, cancelled) => {
      if (!drag || event.pointerId !== drag.id) return;

      const { offset, moved } = drag;
      drag = null;
      btn.classList.remove('is-dragging');

      try { hit.releasePointerCapture(event.pointerId); } catch {}

      if (!moved) {
        // A plain tap: let the click handler flip and yank.
        rest();
        return;
      }

      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 400);

      springBack(offset);
      if (!cancelled) flip();
    };

    hit.addEventListener('pointerup', (event) => endDrag(event, false));
    hit.addEventListener('pointercancel', (event) => endDrag(event, true));
  }

  btn.addEventListener('click', () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    flip();
    yank();
  });

  // Keep the label honest if the OS theme changes and no choice was saved.
  if (!stored && window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  }
})();

// Copy buttons on code blocks.
(() => {
  const blocks = document.querySelectorAll('pre');
  if (!blocks.length) return;

  const status = document.createElement('p');
  status.className = 'sr-only';
  status.setAttribute('aria-live', 'polite');
  document.body.append(status);

  const write = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }

    // Fallback for browsers without the async clipboard API.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.append(area);
    area.select();

    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    area.remove();
    return ok;
  };

  for (const pre of blocks) {
    const code = pre.querySelector('code');
    if (!code) continue;

    const wrap = document.createElement('div');
    wrap.className = 'code-wrap';
    pre.before(wrap);
    wrap.append(pre);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-btn';
    btn.textContent = 'copy';
    btn.setAttribute('aria-label', 'Copy code to clipboard');

    btn.addEventListener('click', async () => {
      const ok = await write(code.textContent);
      status.textContent = ok ? 'Code copied to clipboard.' : 'Could not copy code.';
      if (!ok) return;

      btn.textContent = 'copied';
      btn.dataset.copied = '';
      setTimeout(() => {
        btn.textContent = 'copy';
        delete btn.dataset.copied;
      }, 1600);
    });

    wrap.append(btn);
  }
})();

// A real Raspberry Pi Zero lies in the corner of the desk on wide screens,
// running a tiny console on its status display: the boot log scrolls past,
// then a clock, a prompt and the occasional command take over. It is a second
// way into the terminal, so it is a real link: modified clicks and middle
// clicks behave normally, and only a plain click puts the display to sleep
// before the shell takes over.
(() => {
  if (document.body.classList.contains('term-mode')) return;

  const SVGNS = 'http://www.w3.org/2000/svg';

  // The glass of the display inside the photograph. These numbers are image
  // pixels, and the SVG viewBox is the image's natural size, so the live
  // canvas lands on the screen without measuring anything at runtime. The
  // matrix is the affine map from the canvas rectangle onto the glass, which
  // sits a degree or so off square in the shot.
  const BED_W = 142;
  const BED_H = 78;
  const BED_MATRIX = 'matrix(0.99988 -0.0176 0.0129 0.99992 40.5 9.5)';

  const reduce = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const link = document.createElement('a');
  link.className = 'desk-pi';
  link.href = '/terminal/';
  link.setAttribute('aria-label', 'Open the terminal');
  link.title = 'Open the terminal';

  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'desk-pi-art');
  svg.setAttribute('viewBox', '0 0 277 181');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const art = document.createElementNS(SVGNS, 'image');
  art.setAttribute('href', '/img/desk-pi.webp');
  art.setAttribute('width', '277');
  art.setAttribute('height', '181');

  const fo = document.createElementNS(SVGNS, 'foreignObject');
  fo.setAttribute('x', '0');
  fo.setAttribute('y', '0');
  fo.setAttribute('width', String(BED_W));
  fo.setAttribute('height', String(BED_H));
  fo.setAttribute('transform', BED_MATRIX);

  const screen = document.createElement('canvas');
  screen.className = 'desk-pi-screen';
  screen.width = BED_W * 3;
  screen.height = BED_H * 3;

  fo.append(screen);
  svg.append(art, fo);
  link.append(svg);

  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    try { sessionStorage.setItem('term-boot', '1'); } catch {}
    if (reduce()) return;

    event.preventDefault();
    link.classList.add('is-booting');
    setTimeout(() => { window.location.href = link.href; }, 230);
  });

  document.body.append(link);

  const ctx = screen.getContext('2d');
  if (!ctx) return;

  // ── the display ─────────────────────────────────────────────────────────
  // One canvas pixel is a third of an image pixel, which is more than the
  // browser ever shows, but it keeps the text from crawling as it is scaled.
  ctx.scale(3, 3);

  const FAMILY = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  const TEXT = 'rgba(230, 242, 246, 0.95)';
  const DIM = 'rgba(148, 180, 188, 0.75)';
  const GLOW = 'rgba(118, 198, 214, 0.55)';
  const RULE = 'rgba(148, 180, 188, 0.26)';
  const PAD = 4;
  const PROMPT = 'm3hank@desk:~$ ';
  const TOP = 21;
  const ROW = 8.4;
  const ROWS = 7;
  const COLS = 38;

  // These panels run a 6x8 pixel font forty-odd columns wide, so the type is
  // small and widely spaced. The size is set from the advance width rather
  // than picked by eye, which keeps every column the same width and puts the
  // right-hand cut of a long line on a character boundary instead of through
  // the middle of a glyph.
  ctx.font = `10px ${FAMILY}`;
  const ADV = (ctx.measureText('0').width || 6) / 10;
  const SZ = (BED_W - PAD * 2) / (COLS * ADV);
  ctx.font = `${SZ.toFixed(2)}px ${FAMILY}`;

  const say = (str, x, y, color) => {
    ctx.fillStyle = color;
    ctx.fillText(str.slice(0, COLS), x, y);
  };

  const wide = (str) => str.length * SZ * ADV;

  const bootLines = [
    '[ 0.000000] Booting Linux on CPU 0',
    '[ 0.000000] Linux version 6.1.21+',
    '[ 0.234512] Memory: 436044K available',
    '[ 0.410228] mmc0: SDHCI on fe340000',
    '[ 0.812340] usb 1-1: new high-speed',
    '[ 1.120003] brcmfmac: BCM43430/1 wl0',
    '[ 1.334420] wlan0: link becomes ready',
    '[ 1.900771] console attached on tty1'
  ];

  // Small, real things a box like this reports when asked. The temperature
  // wanders between calls, which is half of what makes the screen read as
  // running rather than drawn.
  const commands = [
    () => ['uptime', 'up 4 days,  2:11,  1 user'],
    () => ['vcgencmd measure_temp', 'temp=' + (41 + Math.random() * 1.7).toFixed(1) + "'C"],
    () => ['cat /proc/loadavg', '0.12 0.08 0.05 1/122 812'],
    () => ['tail -1 /var/log/desk.log', '[ok] https served on :443'],
    () => ['git -C ~/site status', 'nothing to commit, clean']
  ];

  let log = [];
  let typing = null;
  let bootAt = 0;
  let nextCommand = 0;
  let commandStep = 0;
  let painted = '';
  let started = 0;

  const push = (line) => {
    log.push(line);
    if (log.length > ROWS) log.splice(0, log.length - ROWS);
  };

  const paint = (now, staticFrame) => {
    const cursorOn = staticFrame || (now % 1060) < 590;
    const stamp = new Date().toLocaleTimeString('en-GB', { hour12: false });
    const key = log.join('\n') + '|' + cursorOn + '|' + stamp;
    if (key === painted) return;
    painted = key;

    ctx.clearRect(0, 0, BED_W, BED_H);
    ctx.shadowColor = GLOW;
    ctx.shadowBlur = 5;

    say('desk.local', PAD, 9, DIM);
    say(stamp, BED_W - PAD - wide(stamp), 9, DIM);

    ctx.shadowBlur = 0;
    ctx.fillStyle = RULE;
    ctx.fillRect(PAD, 12, BED_W - PAD * 2, 0.6);
    ctx.shadowBlur = 5;

    for (let i = 0; i < log.length; i += 1) {
      say(log[i], PAD, TOP + i * ROW, TEXT);
    }

    if (cursorOn && log.length) {
      const last = log[log.length - 1];
      const x = PAD + wide(last.slice(0, COLS)) + 0.6;
      const y = TOP + (log.length - 1) * ROW;
      ctx.fillRect(x, y - SZ * 0.86, SZ * ADV * 0.95, SZ * 1.12);
    }

    ctx.shadowBlur = 0;
  };

  const tick = () => {
    const now = performance.now();

    if (started === 0) started = now;
    const t = now - started;

    // The boot log types itself out one line at a time, then hands over to a
    // prompt and settles into a slow, quiet loop.
    while (bootAt < bootLines.length && t > 340 + bootAt * 250) {
      push(bootLines[bootAt]);
      bootAt += 1;
    }

    if (bootAt >= bootLines.length && !typing && !nextCommand
        && t > 340 + bootLines.length * 250 + 420) {
      push(PROMPT);
      nextCommand = now + 3600;
    }

    if (nextCommand && !typing && now >= nextCommand) {
      const [text, out] = commands[commandStep % commands.length]();
      commandStep += 1;
      log[log.length - 1] = PROMPT;
      typing = { text, out, at: 0, next: now };
      nextCommand = 0;
    }

    if (typing) {
      while (typing.at < typing.text.length && now >= typing.next) {
        typing.at += 1;
        log[log.length - 1] = PROMPT + typing.text.slice(0, typing.at);
        typing.next += 48;
      }
      if (typing.at >= typing.text.length && now >= typing.next + 360) {
        push('  ' + typing.out);
        push(PROMPT);
        typing = null;
        nextCommand = now + 5200;
      }
    }

    paint(now, false);
    requestAnimationFrame(tick);
  };

  if (reduce()) {
    log = bootLines.slice(-5).concat([PROMPT]);
    paint(0, true);
    return;
  }

  requestAnimationFrame(tick);
})();
