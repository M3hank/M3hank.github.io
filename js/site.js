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

// A Raspberry Pi Zero with its display HAT lies in the corner of the desk on
// wide screens, running a tiny console on the glass: the boot log scrolls
// past, then a clock, a prompt and the occasional command take over. It is a
// second way into the terminal, so it is a real link: modified clicks and
// middle clicks behave normally, and only a plain click puts the display to
// sleep before the shell takes over.
(() => {
  if (document.body.classList.contains('term-mode')) return;

  const ROWS = 4;
  const COLS = 20;
  const PROMPT = 'pi@desk:~$ ';

  const reduce = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const span = (cls) => {
    const el = document.createElement('span');
    el.className = cls;
    return el;
  };

  const link = document.createElement('a');
  link.className = 'desk-pi';
  link.href = '/terminal/';
  link.setAttribute('aria-label', 'Open the terminal');
  link.title = 'Open the terminal';

  const board = span('pi-board');

  const img = document.createElement('img');
  img.className = 'pi-base';
  img.src = '/img/pi-board.webp';
  img.width = 960;
  img.height = 419;
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;

  const glow = span('pi-glow');

  // The glass is a real element, so the text on it is real text: the header,
  // the console lines and the cursor stay crisp at any display density, and
  // the whole screen is sized from the board's width in CSS.
  const screen = span('pi-screen');
  screen.setAttribute('aria-hidden', 'true');

  const head = span('pi-head');

  const title = span('pi-title');
  const tilde = span('');
  tilde.textContent = '~/';
  title.append(tilde, 'desk');

  const clock = span('pi-clock');
  clock.textContent = '--:--:--';
  head.append(title, clock);

  const logEl = span('pi-log');
  const cursor = span('pi-cursor');
  const rows = [];

  for (let i = 0; i < ROWS; i += 1) {
    const line = span('pi-line');
    const text = span('pi-text');
    line.append(text);
    logEl.append(line);
    rows.push({ line, text });
  }

  screen.append(head, logEl);

  const act = span('pi-act');

  board.append(img, glow, screen, act);
  link.append(board);

  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    try { sessionStorage.setItem('term-boot', '1'); } catch {}
    if (reduce()) return;

    event.preventDefault();
    link.classList.add('is-booting');
    setTimeout(() => { window.location.href = link.href; }, 230);
  });

  document.body.append(link);

  // ── the display ─────────────────────────────────────────────────────────
  const bootLines = [
    '[0.000000] Booting',
    '[0.000000] Linux 6.1',
    '[0.234512] Mem 436M',
    '[0.410228] mmc0 on',
    '[0.812340] usb 1-1',
    '[1.120003] brcmfmac',
    '[1.334420] wlan0 up',
    '[1.900771] tty1'
  ];

  // Small, real things a box like this reports when asked. The temperature
  // wanders between calls, which is half of what makes the screen read as
  // running rather than drawn.
  const commands = [
    () => ['uptime', 'up 4 days, 2:11'],
    () => ['temp', 'temp=' + (41 + Math.random() * 1.7).toFixed(1) + "'C"],
    () => ['loadavg', '0.12 0.08 0.05'],
    () => ['free -m', 'mem 186M free'],
    () => ['git log', 'clean, up to date'],
    () => ['tail log', '[ok] https :443']
  ];

  // An empty line with the cursor on it, until the first boot message lands.
  let log = [''];
  let drawn = null;
  let bootAt = 0;
  let typing = null;
  let nextCommand = 0;
  let commandStep = 0;
  let started = 0;

  const push = (line) => {
    if (log.length === 1 && log[0] === '') log[0] = line;
    else log.push(line);
    if (log.length > ROWS) log.splice(0, log.length - ROWS);
  };

  // Only touch the DOM when a line actually changes. The cursor blink is
  // CSS, so a quiet screen costs nothing.
  const render = () => {
    const key = log.join('\n');
    if (key === drawn) return;
    drawn = key;

    for (let i = 0; i < ROWS; i += 1) {
      const slot = rows[i];
      const value = i < log.length ? log[i].slice(0, COLS) : null;

      slot.text.textContent = value == null ? '' : value;
      slot.line.style.display = value == null ? 'none' : '';

      if (value != null && i === log.length - 1) slot.line.append(cursor);
    }
  };

  const stamp = () =>
    new Date().toLocaleTimeString('en-GB', { hour12: false });

  const setClock = () => {
    const next = stamp();
    if (clock.textContent !== next) clock.textContent = next;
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

    render();
  };

  setClock();

  if (reduce()) {
    // One still frame of the console, with the real time on the header.
    log = bootLines.slice(-(ROWS - 1)).concat([PROMPT]);
    render();
    return;
  }

  render();
  setInterval(setClock, 1000);
  setInterval(() => {
    if (!document.hidden) tick();
  }, 50);
})();
