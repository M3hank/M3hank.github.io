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
    btn.title = `Switch to ${next} theme: click the lamp or pull the chain`;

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

// A small CRT sits on the desk on wide screens. It is a second way into the
// terminal, so it is a real link: modified clicks and middle clicks behave
// normally, and only a plain click plays the switch-off animation.
(() => {
  if (document.body.classList.contains('term-mode')) return;

  const link = document.createElement('a');
  link.className = 'desk-monitor';
  link.href = '/terminal/';
  link.setAttribute('aria-label', 'Open the terminal');
  link.title = 'Open the terminal';
  link.innerHTML = `
    <svg viewBox="0 0 104 92" fill="none" stroke="currentColor" stroke-width="1.8"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="6" y="4" width="92" height="62" rx="7"/>
      <g class="monitor-screen-group">
        <rect class="monitor-screen" x="13" y="11" width="78" height="48" rx="3" stroke="none"/>
        <path class="monitor-prompt" d="M23 27l7 6-7 6M36 39h10"/>
      </g>
      <path d="M42 66v10h20V66"/>
      <ellipse cx="52" cy="84" rx="26" ry="4"/>
    </svg>`;

  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    try { sessionStorage.setItem('term-boot', '1'); } catch {}

    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;

    event.preventDefault();
    link.classList.add('is-booting');
    setTimeout(() => { window.location.href = link.href; }, 230);
  });

  document.body.append(link);
})();
