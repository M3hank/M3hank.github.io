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

// A small single-board computer lies in the corner of the desk on wide
// screens, its status display still scrolling a boot log. It is a second way
// into the terminal, so it is a real link: modified clicks and middle clicks
// behave normally, and only a plain click puts the display to sleep before
// the shell takes over.
(() => {
  if (document.body.classList.contains('term-mode')) return;

  const link = document.createElement('a');
  link.className = 'desk-pi';
  link.href = '/terminal/';
  link.setAttribute('aria-label', 'Open the terminal');
  link.title = 'Open the terminal';
  link.innerHTML = `
    <svg viewBox="0 0 180 144" fill="none" aria-hidden="true">
      <defs>
        <filter id="pi-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.5"/>
        </filter>
        <filter id="pi-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="8"/>
        </filter>
        <linearGradient id="pi-metal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#e2e5df"/>
          <stop offset="0.45" stop-color="#aab0aa"/>
          <stop offset="1" stop-color="#7d837e"/>
        </linearGradient>
        <pattern id="pi-pinholes" x="31" y="9" width="5.1" height="14"
                 patternUnits="userSpaceOnUse">
          <circle class="pi-pin" cx="2.55" cy="4.2" r="0.72"/>
          <circle class="pi-pin" cx="2.55" cy="9.8" r="0.72"/>
        </pattern>
        <clipPath id="pi-screen-clip">
          <rect x="42" y="34" width="80" height="44" rx="1.5"/>
        </clipPath>
      </defs>

      <!-- shadow and display light on the desk -->
      <rect class="pi-shadow" x="10" y="14" width="152" height="108" rx="8"
            filter="url(#pi-soft)"/>
      <rect class="pi-shadow" x="158" y="56" width="20" height="30" rx="3"
            filter="url(#pi-soft)"/>
      <ellipse class="pi-halo" cx="82" cy="56" rx="58" ry="34"
               filter="url(#pi-glow)"/>

      <!-- board -->
      <rect class="pi-board-thickness" x="7.5" y="10" width="152" height="108" rx="6"/>
      <rect class="pi-board" x="6" y="8" width="152" height="108" rx="6"/>
      <rect class="pi-board-edge" x="7" y="9" width="150" height="106" rx="5.2"/>

      <!-- forty-pin header along the top edge -->
      <rect class="pi-header" x="26" y="9" width="112" height="14" rx="1"/>
      <rect x="31" y="9" width="102" height="14" fill="url(#pi-pinholes)"/>

      <!-- chips and passives -->
      <rect class="pi-chip" x="130" y="30" width="20" height="16" rx="0.8"/>
      <rect class="pi-chip" x="126" y="84" width="20" height="14" rx="0.8"/>
      <rect class="pi-chip" x="12" y="82" width="20" height="16" rx="0.8"/>
      <rect class="pi-chip" x="12" y="30" width="12" height="10" rx="0.6"/>
      <g class="pi-cap">
        <circle cx="36" cy="106" r="1.1"/>
        <circle cx="50" cy="107" r="1.1"/>
        <circle cx="112" cy="106" r="1.1"/>
        <circle cx="134" cy="54" r="1"/>
        <circle cx="150" cy="60" r="1"/>
        <circle cx="22" cy="46" r="0.9"/>
        <circle cx="24" cy="72" r="0.9"/>
      </g>

      <!-- silkscreen -->
      <g class="pi-silk" font-family="JetBrains Mono, monospace" font-size="2.4">
        <text x="10" y="76">RASPBERRY PI</text>
        <text x="63" y="110">HDMI</text>
        <text x="95" y="110">PWR</text>
      </g>

      <!-- mounting holes -->
      <g>
        <circle class="pi-hole" cx="16" cy="20" r="4.4"/>
        <circle class="pi-hole-inner" cx="16" cy="20" r="2.1"/>
        <circle class="pi-hole" cx="148" cy="20" r="4.4"/>
        <circle class="pi-hole-inner" cx="148" cy="20" r="2.1"/>
        <circle class="pi-hole" cx="16" cy="104" r="4.4"/>
        <circle class="pi-hole-inner" cx="16" cy="104" r="2.1"/>
        <circle class="pi-hole" cx="148" cy="104" r="4.4"/>
        <circle class="pi-hole-inner" cx="148" cy="104" r="2.1"/>
      </g>

      <!-- microSD, micro-USB, mini-HDMI -->
      <rect class="pi-port" x="30" y="110.5" width="26" height="5.6" rx="0.8"/>
      <rect class="pi-port-hole" x="33" y="112.4" width="19" height="1.4" rx="0.4"/>
      <rect class="pi-port" x="0.5" y="52" width="8" height="14" rx="1.2"/>
      <rect class="pi-port-hole" x="1.8" y="54.5" width="4" height="9" rx="0.6"/>
      <rect class="pi-port" x="62" y="112" width="26" height="9" rx="1"/>
      <rect class="pi-port-hole" x="66" y="116.4" width="18" height="3.4" rx="0.5"/>
      <rect class="pi-port" x="94" y="112" width="17" height="9" rx="1"/>

      <!-- USB adapter in the right edge -->
      <rect class="pi-adapter-body" x="156" y="50" width="13" height="38" rx="2"/>
      <rect class="pi-usb-shell" x="160" y="55" width="17" height="28" rx="1.5"/>
      <rect class="pi-usb-slot" x="169.5" y="61" width="7" height="16" rx="0.8"/>

      <!-- status display -->
      <g class="pi-screen-group">
        <rect class="pi-module" x="36" y="28" width="92" height="56" rx="2.5"/>
        <rect class="pi-screen" x="42" y="34" width="80" height="44" rx="1.5"/>
        <g clip-path="url(#pi-screen-clip)">
          <path class="pi-sheen" d="M42 76L122 38v12L42 88z"/>
          <text class="pi-bootlog">
            <tspan x="44" y="41">b.3311513] g_ether gadget: high speed</tspan>
            <tspan x="44" y="44.05">b.3311520] usb0: MAC 0a:48:0a:ab</tspan>
            <tspan x="44" y="47.1">b.3311424] g_ether gadget: ttyGS0</tspan>
            <tspan x="44" y="50.15">1..d0a3d7</tspan>
            <tspan x="44" y="53.2">b.3311786] g_ether gadget: Ethernet</tspan>
            <tspan x="44" y="56.25">adapter: version: RNDIS/Ethernet</tspan>
            <tspan x="44" y="59.3">b.3311803] g_ether gadget: g_ether r</tspan>
            <tspan x="44" y="62.35">eady</tspan>
            <tspan x="44" y="65.4">0.7705701] dwc2 20980000.usb: new de</tspan>
            <tspan x="44" y="68.45">vice, high-speed</tspan>
            <tspan x="44" y="71.5">Started systemd-networkd.service</tspan>
            <tspan x="44" y="74.55">Network configuration.</tspan>
          </text>
          <rect class="pi-cursor" x="84" y="72.4" width="2.2" height="2.5"/>
        </g>
      </g>

      <!-- the cable trailing off the front edge -->
      <rect class="pi-cable-conn" x="95" y="114" width="15" height="10" rx="1.5"/>
      <rect class="pi-cable-boot" x="93" y="122" width="19" height="13" rx="3"/>
      <path class="pi-cable-shadow" d="M102.5 133v2c0 4 2 6 6 7l13 2"/>
      <path class="pi-cable" d="M102.5 132v2c0 4 2 6 6 7l13 2"/>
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
