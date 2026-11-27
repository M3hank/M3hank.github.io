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

// A phone lies face up in the corner of the desk on wide screens, screen still
// awake. It is a second way into the terminal, so it is a real link: modified
// clicks and middle clicks behave normally, and only a plain click puts the
// screen to sleep before the shell takes over.
(() => {
  if (document.body.classList.contains('term-mode')) return;

  const link = document.createElement('a');
  link.className = 'desk-phone';
  link.href = '/terminal/';
  link.setAttribute('aria-label', 'Open the terminal');
  link.title = 'Open the terminal';
  link.innerHTML = `
    <svg viewBox="0 0 120 200" fill="none" stroke="currentColor" stroke-width="1.8"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <defs>
        <filter id="phone-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3"/>
        </filter>
        <filter id="phone-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="7"/>
        </filter>
        <clipPath id="phone-glass">
          <rect x="30" y="22" width="62" height="140" rx="11"/>
        </clipPath>
      </defs>

      <!-- shadow and screen light on the desk -->
      <rect class="phone-shadow" x="28" y="21" width="74" height="152" rx="18"
            filter="url(#phone-soft)"/>
      <rect class="phone-halo" x="23" y="14" width="74" height="152" rx="18"
            filter="url(#phone-glow)"/>

      <!-- body, glass, side buttons -->
      <rect class="phone-body" x="23" y="14" width="74" height="152" rx="18"/>
      <rect class="phone-glass-edge" x="27" y="18" width="66" height="144" rx="15"/>
      <path class="phone-button" d="M21 52v12M21 70v20M99 58v24"/>

      <!-- display -->
      <g class="phone-screen-group">
        <rect class="phone-screen" x="30" y="22" width="62" height="140" rx="11"
              stroke="none"/>
        <g clip-path="url(#phone-glass)">
          <path class="phone-reflection" d="M30 44L92 14v22L30 66z" stroke="none"/>
          <path class="phone-ui" d="M38 31h7M80 31h6"/>
          <path class="phone-prompt" d="M48 90l8 7-8 7M61 104h12"/>
          <path class="phone-ui" d="M42 118h38M42 124h28M42 130h34"/>
          <path class="phone-ui" d="M52 153h18"/>
        </g>
      </g>

      <!-- punch-hole camera and charging cable -->
      <circle class="phone-camera" cx="61" cy="27.5" r="1.8"/>
      <path class="phone-ui" d="M54 163h12"/>
      <path class="phone-cable" d="M60 166v7c0 9 5 14 13 16 9 2 17 4 25 8"/>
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
