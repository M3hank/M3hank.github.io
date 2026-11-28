// A live 3D desk lamp for the theme toggle.
//
// The flat SVG lamp is a good drawing, but on a wide screen the corner has
// room for a real object: a dark metal base, an articulated arm and a shade
// that catches a little light. This draws that object with hand-written
// WebGL (no libraries), keeps the same button element and the same theme
// state, and falls back to the SVG on small screens, without WebGL, or with
// reduced motion when nothing needs to animate.
(() => {
  'use strict';

  const btn = document.getElementById('theme-toggle');
  const art = btn && btn.querySelector('.lamp-art');
  if (!btn || !art) return;
  if (document.body.classList.contains('term-mode')) return;

  const root = document.documentElement;
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mqDark = window.matchMedia('(prefers-color-scheme: dark)');
  const mqWide = window.matchMedia('(min-width: 1100px)');

  const isDark = () => (root.dataset.theme
    ? root.dataset.theme === 'dark'
    : mqDark.matches);

  // ── small vector / matrix helpers ──────────────────────────────────────

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4]
          + a[4 + r] * b[c * 4 + 1]
          + a[8 + r] * b[c * 4 + 2]
          + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  };

  const perspective = (fovy, aspect, near, far) => {
    const f = 1 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  };

  const lookAt = (eye, center, up) => {
    const z = norm(sub(eye, center));
    const x = norm(cross(up, z));
    const y = cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
    ]);
  };

  // Inverse-transpose of the model's 3x3, so non-uniform scale on the
  // cylinders does not distort the normals.
  const normalMatrix = (m) => {
    const m00 = m[0], m01 = m[4], m02 = m[8];
    const m10 = m[1], m11 = m[5], m12 = m[9];
    const m20 = m[2], m21 = m[6], m22 = m[10];

    const c00 = m11 * m22 - m12 * m21;
    const c01 = -(m10 * m22 - m12 * m20);
    const c02 = m10 * m21 - m11 * m20;
    const c10 = -(m01 * m22 - m02 * m21);
    const c11 = m00 * m22 - m02 * m20;
    const c12 = -(m00 * m21 - m01 * m20);
    const c20 = m01 * m12 - m02 * m11;
    const c21 = -(m00 * m12 - m02 * m10);
    const c22 = m00 * m11 - m01 * m10;

    const det = m00 * c00 + m01 * c01 + m02 * c02 || 1;
    const s = 1 / det;

    // Rows of the cofactor matrix become the columns of the normal matrix.
    return new Float32Array([
      c00 * s, c10 * s, c20 * s,
      c01 * s, c11 * s, c21 * s,
      c02 * s, c12 * s, c22 * s,
    ]);
  };

  // A model matrix whose local +Y runs from `origin` along `dir`.
  const basis = (origin, dir, sx, sy, sz) => {
    const y = norm(dir);
    const hint = Math.abs(y[1]) > 0.94 ? [1, 0, 0] : [0, 1, 0];
    const x = norm(cross(hint, y));
    const z = cross(x, y);
    return new Float32Array([
      x[0] * sx, x[1] * sx, x[2] * sx, 0,
      y[0] * sy, y[1] * sy, y[2] * sy, 0,
      z[0] * sz, z[1] * sz, z[2] * sz, 0,
      origin[0], origin[1], origin[2], 1,
    ]);
  };

  // ── geometry (all unit-sized, scaled by the model matrix) ─────────────

  const buildCylinder = (seg) => {
    const p = [];
    const n = [];
    const i = [];

    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      p.push(c, 0, s, c, 1, s);
      n.push(c, 0, s, c, 0, s);
    }
    for (let k = 0; k < seg; k++) {
      const a = k * 2;
      i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }

    let base = p.length / 3;
    p.push(0, 1, 0);
    n.push(0, 1, 0);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      p.push(Math.cos(a), 1, Math.sin(a));
      n.push(0, 1, 0);
    }
    for (let k = 0; k < seg; k++) {
      i.push(base, base + 1 + ((k + 1) % seg), base + 1 + k);
    }

    base = p.length / 3;
    p.push(0, 0, 0);
    n.push(0, -1, 0);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      p.push(Math.cos(a), 0, Math.sin(a));
      n.push(0, -1, 0);
    }
    for (let k = 0; k < seg; k++) {
      i.push(base, base + 1 + k, base + 1 + ((k + 1) % seg));
    }

    return { p: new Float32Array(p), n: new Float32Array(n), i: new Uint16Array(i) };
  };

  const buildSphere = (seg, rings) => {
    const p = [];
    const n = [];
    const i = [];

    for (let ry = 0; ry <= rings; ry++) {
      const phi = (ry / rings) * Math.PI;
      for (let sx = 0; sx <= seg; sx++) {
        const theta = (sx / seg) * Math.PI * 2;
        const x = Math.sin(phi) * Math.cos(theta);
        const y = Math.cos(phi);
        const z = Math.sin(phi) * Math.sin(theta);
        p.push(x, y, z);
        n.push(x, y, z);
      }
    }
    for (let ry = 0; ry < rings; ry++) {
      for (let sx = 0; sx < seg; sx++) {
        const a = ry * (seg + 1) + sx;
        const b = a + seg + 1;
        i.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }

    return { p: new Float32Array(p), n: new Float32Array(n), i: new Uint16Array(i) };
  };

  // An open truncated cone: radius 1 at y=0 (the rim) tapering to 0.36 at
  // y=1 (the top). Drawn double-sided; the fragment shader paints the side
  // that faces away from the camera as the lit inside of the shade.
  const buildShade = (seg) => {
    const top = 0.36;
    const slope = 1 - top;
    const p = [];
    const n = [];
    const i = [];

    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      p.push(c, 0, s, c * top, 1, s * top);
      const nl = Math.hypot(c, slope, s);
      n.push(c / nl, slope / nl, s / nl, c / nl, slope / nl, s / nl);
    }
    for (let k = 0; k < seg; k++) {
      const a = k * 2;
      i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }

    return { p: new Float32Array(p), n: new Float32Array(n), i: new Uint16Array(i) };
  };

  // Unit disc in the XZ plane, used for the soft light pool and the contact
  // shadow. The coordinate is kept as a varying so the shader can fade it
  // out towards the rim.
  const buildDisc = (seg) => {
    const p = [0, 0, 0];
    const i = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      p.push(Math.cos(a), 0, Math.sin(a));
    }
    for (let k = 1; k <= seg; k++) {
      i.push(0, k, k + 1);
    }
    return { p: new Float32Array(p), i: new Uint16Array(i) };
  };

  // ── shaders ───────────────────────────────────────────────────────────

  const SOLID_VS = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    uniform mat4 uModel;
    uniform mat4 uVP;
    uniform mat3 uNormalMat;
    varying vec3 vN;
    varying vec3 vW;
    void main() {
      vec4 w = uModel * vec4(aPos, 1.0);
      vW = w.xyz;
      vN = uNormalMat * aNormal;
      gl_Position = uVP * w;
    }
  `;

  const SOLID_FS = `
    precision mediump float;
    uniform vec3 uColor;
    uniform vec3 uWarm;
    uniform vec3 uEmissive;
    uniform vec3 uRimColor;
    uniform vec3 uBounce;
    uniform vec3 uCam;
    uniform vec3 uKeyDir;
    uniform vec3 uFillDir;
    uniform float uKey;
    uniform float uAmbient;
    uniform float uRim;
    uniform float uInner;
    uniform float uGlow;
    uniform vec3 uBulb;
    uniform float uBulbPow;
    varying vec3 vN;
    varying vec3 vW;

    void main() {
      vec3 n = normalize(vN);
      vec3 v = normalize(uCam - vW);
      float facing = dot(n, v);
      // Every surface is drawn double-sided, so light the side the viewer
      // actually sees.
      if (facing < 0.0) n = -n;

      float key = max(dot(n, uKeyDir), 0.0);
      float fill = max(dot(n, uFillDir), 0.0);
      vec3 h = normalize(uKeyDir + v);
      float spec = pow(max(dot(n, h), 0.0), 46.0) * uKey;
      float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      float inner = uInner * smoothstep(0.0, 0.55, -facing);

      // The last few centimetres of the base sit in their own shadow, but only
      // a little: taken too far it turns the foot of the lamp into the same
      // black as the shadow, and then the base vanishes into the desk and the
      // shade above it looks like it hangs in the air.
      float floorAO = mix(0.52, 1.0, smoothstep(0.0, 0.07, vW.y));

      vec3 col = uColor * (uAmbient + uKey * key + 0.20 * fill);
      // The rim light is a catch on the *top* of a form. Left on at the bottom
      // it draws a bright outline exactly where the contact shadow belongs, and
      // the base is short enough that a gentle cut-off still lights its whole
      // wall: the ramp has to start above the lid to leave the foot alone.
      col += vec3(spec * 0.34) + uRimColor * rim * uRim * smoothstep(0.09, 0.2, vW.y);
      col += uEmissive + uWarm * inner;
      // Light grazing out of the mouth of a lit shade. From above the mouth
      // itself is hidden, so the only place it can show on the shade's own
      // surface is its lower silhouette, where the bulb's light skims along
      // the metal. The height ramp keeps the warmth on the rim and off the
      // cap, which sees none of the bulb.
      float glow = uGlow * pow(1.0 - max(dot(n, v), 0.0), 2.0)
                   * smoothstep(0.92, 0.80, vW.y);
      col += uWarm * glow * 0.8;
      // The bulb's own light on the lamp's own hardware. From above the bulb
      // is hidden under the shade, but its light still falls on the base lid
      // and the arm below it, and that warm patch on dark metal is what says
      // the lamp is switched on rather than a prop standing in a bright room.
      vec3 toBulb = uBulb - vW;
      float bulbD = length(toBulb);
      float bulb = max(dot(n, toBulb / max(bulbD, 0.0001)), 0.0)
                   * uBulbPow / (1.0 + 6.0 * bulbD * bulbD);
      col += uWarm * bulb;
      // Light bounced off the pool on the wood climbs the sides of the base,
      // never its top face, or the base gets a warm lid it should not have.
      float side = 1.0 - smoothstep(0.25, 0.8, abs(n.y));
      col += uBounce * (1.0 - smoothstep(0.0, 0.28, vW.y)) * side;
      col *= floorAO;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const SOFT_VS = `
    attribute vec3 aPos;
    uniform mat4 uModel;
    uniform mat4 uVP;
    varying vec2 vP;
    void main() {
      vP = aPos.xz;
      gl_Position = uVP * uModel * vec4(aPos, 1.0);
    }
  `;

  const SOFT_FS = `
    precision mediump float;
    uniform vec3 uColor;
    uniform float uAlpha;
    uniform float uFalloff;
    varying vec2 vP;
    void main() {
      float d = length(vP);
      float a = uAlpha * pow(max(1.0 - d, 0.0), uFalloff);
      gl_FragColor = vec4(uColor * a, a);
    }
  `;

  const compile = (gl, type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const link = (gl, vsSource, fsSource) => {
    const vs = compile(gl, gl.VERTEX_SHADER, vsSource);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      gl.deleteProgram(p);
      return null;
    }
    return p;
  };

  // ── state ─────────────────────────────────────────────────────────────

  let canvas = null;
  let aura = null;
  let gl = null;
  let solid = null;
  let soft = null;
  let vp = null;
  let enabled = false;
  let raf = 0;
  let observer = null;
  let resizeObserver = null;
  let lastFrame = 0;
  let clock = 0;

  // The lamp is on in the light theme and off in the dark one, so the bulb,
  // the glow on the wood and the warm bounce on the shade all key off this.
  let chainAngle = 0;
  let chainVel = 0;

  let pointerX = 0;
  let pointerY = 0;
  let leanX = 0;
  let leanY = 0;

  const meshes = {};

  const palette = {
    metal: [0.09, 0.11, 0.1],
    metalTop: [0.13, 0.16, 0.14],
    brass: [0.63, 0.47, 0.27],
    bulb: [1.0, 0.9, 0.62],
    warm: [1.0, 0.78, 0.44],
    cool: [0.72, 0.82, 0.8],
  };

  const hexToRgb = (value) => {
    const hex = (value || '').trim().replace('#', '');
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16) / 255,
        parseInt(hex[1] + hex[1], 16) / 255,
        parseInt(hex[2] + hex[2], 16) / 255,
      ];
    }
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16) / 255,
        parseInt(hex.slice(2, 4), 16) / 255,
        parseInt(hex.slice(4, 6), 16) / 255,
      ];
    }
    return null;
  };

  const readPalette = () => {
    const metal = hexToRgb(getComputedStyle(root).getPropertyValue('--lamp-metal'));
    if (metal) {
      palette.metal = metal;
      palette.metalTop = metal.map((c) => Math.min(1, c * 1.55 + 0.02));
    }
  };

  // ── lamp placement in world space ─────────────────────────────────────

  const LAMP = {
    baseR: 0.245,
    baseH: 0.055,
    hubA: [0.005, 0.055, 0],
    hubB: [0.005, 0.17, 0],
    elbow: [0.38, 0.56, 0.02],
    shadeRimY: 0.8,
    shadeRimX: -0.01,
    shadeRimZ: 0.08,
    shadeH: 0.215,
    shadeR: 0.185,
  };

  // Hangs close to plumb, tipped a touch toward the camera so the top ellipse
  // is not a perfect circle and the shade still faces the room. The old tilt
  // was much stronger because it existed to show the lit mouth of the shade,
  // which a steep view from above cannot see at all.
  LAMP.axis = norm([0.16, -1, 0.2]); // points down, out of the shade
  LAMP.rim = [LAMP.shadeRimX, LAMP.shadeRimY, LAMP.shadeRimZ];
  LAMP.top = sub(LAMP.rim, scale(LAMP.axis, LAMP.shadeH));
  LAMP.topR = LAMP.shadeR * 0.36;
  // Hang the chain on the front-left of the rim, clear of the arm.
  LAMP.side = norm(cross(LAMP.axis, [0, 1, 0]));
  LAMP.anchor = add(LAMP.rim, scale(LAMP.side, LAMP.shadeR * 0.92));
  LAMP.bulb = sub(LAMP.rim, scale(LAMP.axis, 0.035));

  // ── WebGL setup ───────────────────────────────────────────────────────

  const create = () => {
    canvas = document.createElement('canvas');
    canvas.className = 'lamp-3d';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = 224;
    canvas.height = 344;

    aura = document.createElement('span');
    aura.className = 'lamp-aura';
    aura.setAttribute('aria-hidden', 'true');

    btn.prepend(aura);
    btn.append(canvas);

    gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      powerPreference: 'low-power',
    }) || canvas.getContext('experimental-webgl');

    if (!gl) return false;

    solid = link(gl, SOLID_VS, SOLID_FS);
    soft = link(gl, SOFT_VS, SOFT_FS);
    if (!solid || !soft) return false;

    const upload = (data) => {
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data.p, gl.STATIC_DRAW);

      let nbo = null;
      if (data.n) {
        nbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
        gl.bufferData(gl.ARRAY_BUFFER, data.n, gl.STATIC_DRAW);
      }

      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.i, gl.STATIC_DRAW);

      return { vbo, nbo, ibo, count: data.i.length };
    };

    meshes.cylinder = upload(buildCylinder(24));
    meshes.sphere = upload(buildSphere(20, 12));
    meshes.shade = upload(buildShade(32));
    meshes.disc = upload(buildDisc(40));

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);

    const aPosSolid = gl.getAttribLocation(solid, 'aPos');
    const aNrm = gl.getAttribLocation(solid, 'aNormal');
    const aPosSoft = gl.getAttribLocation(soft, 'aPos');

    const uniform = (program, name) => gl.getUniformLocation(program, name);

    solid.u = {
      model: uniform(solid, 'uModel'),
      vp: uniform(solid, 'uVP'),
      nrm: uniform(solid, 'uNormalMat'),
      color: uniform(solid, 'uColor'),
      warm: uniform(solid, 'uWarm'),
      emissive: uniform(solid, 'uEmissive'),
      rimColor: uniform(solid, 'uRimColor'),
      bounce: uniform(solid, 'uBounce'),
      cam: uniform(solid, 'uCam'),
      keyDir: uniform(solid, 'uKeyDir'),
      fillDir: uniform(solid, 'uFillDir'),
      key: uniform(solid, 'uKey'),
      ambient: uniform(solid, 'uAmbient'),
      rim: uniform(solid, 'uRim'),
      inner: uniform(solid, 'uInner'),
      glow: uniform(solid, 'uGlow'),
      bulb: uniform(solid, 'uBulb'),
      bulbPow: uniform(solid, 'uBulbPow'),
    };
    solid.a = { pos: aPosSolid, nrm: aNrm };

    soft.u = {
      model: uniform(soft, 'uModel'),
      vp: uniform(soft, 'uVP'),
      color: uniform(soft, 'uColor'),
      alpha: uniform(soft, 'uAlpha'),
      falloff: uniform(soft, 'uFalloff'),
    };
    soft.a = { pos: aPosSoft };

    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      disable();
    }, false);

    return true;
  };

  const resize = () => {
    if (!gl) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round((rect.width || 112) * dpr));
    const height = Math.max(1, Math.round(width * (184 / 120)));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    vp = perspective((30 * Math.PI) / 180, width / height, 0.1, 20);
    redraw();
  };

  // ── drawing ───────────────────────────────────────────────────────────

  const drawSolid = (mesh, model, options) => {
    gl.useProgram(solid);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.enableVertexAttribArray(solid.a.pos);
    gl.vertexAttribPointer(solid.a.pos, 3, gl.FLOAT, false, 0, 0);

    if (mesh.nbo) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.nbo);
      gl.enableVertexAttribArray(solid.a.nrm);
      gl.vertexAttribPointer(solid.a.nrm, 3, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);

    gl.uniformMatrix4fv(solid.u.model, false, model);
    gl.uniformMatrix3fv(solid.u.nrm, false, normalMatrix(model));
    gl.uniform3fv(solid.u.color, options.color);
    gl.uniform3fv(solid.u.emissive, options.emissive || [0, 0, 0]);
    gl.uniform1f(solid.u.inner, options.inner || 0);
    gl.uniform1f(solid.u.glow, options.glow || 0);

    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };

  const drawSoft = (mesh, model, color, alpha, falloff = 2.2) => {
    if (alpha <= 0.001) return;
    gl.useProgram(soft);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.enableVertexAttribArray(soft.a.pos);
    gl.vertexAttribPointer(soft.a.pos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.uniformMatrix4fv(soft.u.model, false, model);
    gl.uniform3fv(soft.u.color, color);
    gl.uniform1f(soft.u.alpha, alpha);
    gl.uniform1f(soft.u.falloff, falloff);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };

  const draw = () => {
    if (!gl || !vp) return;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const dark = isDark();
    // Light theme: the lamp is the light source. Dark theme: the room is lit
    // some other way and the lamp is switched off, so nothing warm comes out
    // of it.
    const lit = dark ? 0 : 1;

    // The rest of the page is a flat lay: a sheet on a desk, a Pi photographed
    // from directly above. So the lamp is shot from above too, at 55 degrees,
    // the steepest angle that still reads as a 3/4 view. The top of the shade
    // is a wide ellipse, the arm is foreshortened, and the whole top face of
    // the base is visible. Anything shallower put the lamp side-on in a
    // top-down scene, at 0.225 nearly edge-on, which is what made it look
    // pasted into the corner instead of standing on the wood.
    const target = [0.03, 0.43, 0];
    const yaw = 0.63 + leanX + pointerX * 0.09;
    const pitch = 0.95 + leanY + pointerY * 0.05;
    const dist = 2.0;
    const eye = add(target, scale([
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ], dist));

    const view = lookAt(eye, target, [0, 1, 0]);
    const mvp = mul(vp, view);

    // Gentle idle sway and a spring that settles after a pull. The chain is
    // physically a hanging thing, so it swings whether the lamp is on or off.
    const reduce = mqReduce.matches;
    const sway = reduce ? 0 : Math.sin(clock * 1.05) * 0.045;
    const angle = chainAngle + sway;

    gl.useProgram(solid);
    gl.uniformMatrix4fv(solid.u.vp, false, mvp);
    gl.uniform3fv(solid.u.cam, eye);
    gl.uniform3fv(solid.u.keyDir, norm([-0.42, 0.82, 0.5]));
    gl.uniform3fv(solid.u.fillDir, norm([0.7, 0.18, 0.62]));
    gl.uniform3fv(solid.u.rimColor, palette.cool);
    gl.uniform1f(solid.u.key, dark ? 0.7 : 1.0);
    gl.uniform1f(solid.u.ambient, dark ? 0.24 : 0.34);
    gl.uniform1f(solid.u.rim, dark ? 0.8 : 0.55);
    // Brass-lined shade: the bulb warms the inside of the cone, not a flat
    // cream surface. The bounce is the light that comes back up off the pool
    // on the wood, which is what seats the base on the desktop.
    gl.uniform3fv(solid.u.warm, scale(palette.brass, 1.45));
    gl.uniform3fv(solid.u.bounce, scale(palette.warm, 0.21 * lit));
    // The bulb as a real light in the scene, with distance falloff, so the
    // hardware nearest it warms the most and the base lid picks up less. Off,
    // it goes to zero and every surface reads as plain dark metal again.
    gl.uniform3fv(solid.u.bulb, LAMP.bulb);
    gl.uniform1f(solid.u.bulbPow, 1.1 * lit);

    // The wood catches the pool the shade throws, and the base sits in it: a
    // tight contact shadow keeps it from floating, and a softer shape is the
    // shadow the arm and shade cast out to one side.
    gl.useProgram(soft);
    gl.uniformMatrix4fv(soft.u.vp, false, mvp);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    // The wide warm pool is CSS (body::before, centred on the lamp), because
    // light has to spill past the canvas edge and anything painted here is cut
    // off at that edge, which shows up as a bright rectangle pasted on the
    // wood. What stays here is only the glow that hugs the shade and dies out
    // well inside the frame.
    // Light spills out around the shade's silhouette and lands on the wood
    // right next to it, so the glow belongs to the shade, not the base. Seen
    // from above, that ring of wood is the only place the lamp's own light is
    // visible at all: the mouth it used to shine out of now faces the desk.
    const poolModel = basis([LAMP.rim[0], 0.004, LAMP.rim[2]], [0, 1, 0], 0.62, 1, 0.56);
    gl.blendFunc(gl.ONE, gl.ONE); // additive for the light
    drawSoft(meshes.disc, poolModel, palette.warm, 0.6 * lit, 2.0);

    // Light escaping the mouth of the shade. The shade and the base hide the
    // middle of this disc, so what is left is a warm ring on the wood at the
    // shade's silhouette: from above that ring is the clearest sign that the
    // lamp is on, because the mouth it shines out of faces the desk.
    const mouthModel = basis(LAMP.rim, [0, 1, 0], LAMP.shadeR * 1.3, 1, LAMP.shadeR * 1.3);
    drawSoft(meshes.disc, mouthModel, palette.warm, 0.5 * lit, 2.4);

    // A crown of light at the cap. From straight above, the bulb and the lit
    // inside of the shade are hidden by the shade itself, so the glow leaking
    // out of the top is what tells you the lamp is switched on. It is drawn
    // before the metal, so the cap occludes the middle and what shows is the
    // rim of light around the crown and on the wood right beside it.
    const crownModel = basis(
      add(LAMP.top, scale(LAMP.axis, -0.045)),
      [0, 1, 0],
      LAMP.topR * 1.75,
      1,
      LAMP.topR * 1.75
    );
    drawSoft(meshes.disc, crownModel, palette.warm, 0.38 * lit, 1.5);

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // Contact shadow, tinted like the wood's own shadow rather than black: a
    // neutral black at this size reads as a drop shadow under a sticker. It
    // has to stay tight now that the whole disc is in view; a wide soft one
    // rings the base like a crater. It sits a little of the way along the
    // key light's shadow direction (opposite (x, z) of uKeyDir) and stops
    // short of the canvas edge, because the light gets no room to fall here:
    // the shade's shadow would land off the right of the frame.
    const contactModel = basis([0.035, 0.0025, -0.045], [0, 1, 0], 0.3, 1, 0.27);
    drawSoft(meshes.disc, contactModel, [0.07, 0.042, 0.022], 0.36, 2.4);

    // The dense band right at the rim. A disc whose alpha peaks in the middle
    // and falls off from there has almost nothing left at the silhouette, so
    // the wood meets the base at nearly full brightness and the base looks
    // laid on top. This small disc is wider than the base and falls off
    // slowly at first, so what shows past the silhouette is a hard dark line
    // that fades within a couple of millimetres.
    const rimModel = basis([0.008, 0.0024, 0.004], [0, 1, 0], 0.268, 1, 0.255);
    drawSoft(meshes.disc, rimModel, [0.06, 0.036, 0.018], 0.8, 0.5);

    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // Base, with a small bevel on top.
    drawSolid(meshes.cylinder, basis([0, 0, 0], [0, 1, 0], LAMP.baseR, LAMP.baseH, LAMP.baseR), {
      color: palette.metal,
    });
    // The lid is domed rather than flat. A perfectly flat top has one normal
    // for the whole face, so it renders as one solid colour however bright the
    // light is, and that is exactly what a pasted-on shape looks like. A shallow
    // dome turns with the surface, so it shades across, catches the key light
    // on one side and keeps a dark lip of the wall below it.
    drawSolid(meshes.sphere, basis([0, LAMP.baseH, 0], [0, 1, 0], LAMP.baseR * 0.84, 0.034, LAMP.baseR * 0.84), {
      color: palette.metalTop,
    });

    // Hub and articulated arm.
    const hubModel = basis(LAMP.hubA, [0, 1, 0], 0.055, LAMP.hubB[1] - LAMP.hubA[1], 0.055);
    drawSolid(meshes.cylinder, hubModel, { color: palette.metal });

    const arm1 = sub(LAMP.elbow, LAMP.hubB);
    drawSolid(meshes.cylinder, basis(LAMP.hubB, arm1, 0.024, len(arm1), 0.024), {
      color: palette.metalTop,
    });
    drawSolid(meshes.sphere, basis(LAMP.elbow, [0, 1, 0], 0.052, 0.052, 0.052), {
      color: palette.metalTop,
    });

    const armB = sub(LAMP.top, LAMP.elbow);
    drawSolid(meshes.cylinder, basis(LAMP.elbow, armB, 0.023, len(armB), 0.023), {
      color: palette.metalTop,
    });
    drawSolid(meshes.sphere, basis(LAMP.top, [0, 1, 0], 0.042, 0.042, 0.042), {
      color: palette.metalTop,
    });

    // Cap on the shade, then the shade itself. Its far side picks up the
    // warm light of the bulb when the lamp is on.
    const capModel = basis(LAMP.top, scale(LAMP.axis, -1), LAMP.topR, 0.028, LAMP.topR);
    drawSolid(meshes.cylinder, capModel, { color: palette.metal });

    const shadeModel = basis(LAMP.rim, scale(LAMP.axis, -1), LAMP.shadeR, LAMP.shadeH, LAMP.shadeR);
    drawSolid(meshes.shade, shadeModel, {
      color: palette.metal,
      // Only the lit underside glows; off, it is dark metal, like the SVG.
      inner: lit,
      // The light pours out of the mouth and bounces straight back up off the
      // wood, so the shade's lower silhouette carries a warm rim. Along with
      // the pool and the mouth ring this is what says the lamp is on; the lit
      // interior itself is facing the desk and cannot be seen from up here.
      glow: lit,
      emissive: scale(palette.warm, 0.075 * lit),
    });

    // The bulb sits just inside the opening, mostly hidden from this angle.
    drawSolid(meshes.sphere, basis(LAMP.bulb, [0, 1, 0], 0.038, 0.038, 0.038), {
      color: [0, 0, 0],
      emissive: scale(palette.bulb, 1.5 * lit),
    });

    // Pull chain: brass beads hanging from the rim, swinging while lit.
    const swing = [Math.sin(angle), -Math.cos(angle), 0];
    const chainLen = 0.33;
    const dots = 11;
    for (let k = 1; k <= dots; k++) {
      const d = (k / dots) * chainLen;
      const p = add(LAMP.anchor, scale(swing, d));
      const r = 0.008 + 0.002 * (k / dots);
      drawSolid(meshes.sphere, basis(p, [0, 1, 0], r, r, r), {
        color: palette.metalTop,
      });
    }
    const bead = add(LAMP.anchor, scale(swing, chainLen + 0.022));
    drawSolid(meshes.sphere, basis(bead, [0, 1, 0], 0.024, 0.024, 0.024), {
      color: palette.brass,
    });
  };

  const redraw = () => {
    if (!enabled) return;
    draw();
  };

  // ── animation ─────────────────────────────────────────────────────────

  const step = (now) => {
    raf = 0;
    if (!enabled) return;

    const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    clock += dt;

    // Chain spring: a small kick when the theme flips, then damped back to rest.
    chainVel += (-26 * chainAngle - 6.4 * chainVel) * dt;
    chainAngle += chainVel * dt;

    // Ease the pointer lean towards its target.
    leanX += (pointerX * 0 - leanX) * Math.min(1, dt * 4);
    leanY += (pointerY * 0 - leanY) * Math.min(1, dt * 4);

    draw();

    if (mqReduce.matches) return; // static: render on demand only
    raf = requestAnimationFrame(step);
  };

  const start = () => {
    if (!enabled || raf) return;
    lastFrame = 0;
    raf = requestAnimationFrame(step);
  };

  // ── theme sync ────────────────────────────────────────────────────────

  let wasDark = null;

  // Flipping the theme changes the room, not the lamp. The shade keeps its
  // warmth and the chain keeps its swing, so nothing flashes as it redraws.
  const syncTheme = () => {
    const dark = isDark();

    // Label the button the way site.js does; the 3D lamp has no draggable
    // chain, so drop the "pull the chain" half of the hint.
    if (enabled) {
      btn.title = `Switch to ${dark ? 'light' : 'dark'} theme: click the lamp`;
    }

    if (wasDark !== null && wasDark !== dark && enabled) {
      if (mqReduce.matches) redraw();
      else start();
    }
    wasDark = dark;
  };

  // ── enable / disable ──────────────────────────────────────────────────

  const webglOK = (() => {
    let cached = null;
    return () => {
      if (cached !== null) return cached;
      try {
        const probe = document.createElement('canvas');
        cached = !!(window.WebGLRenderingContext
          && (probe.getContext('webgl') || probe.getContext('experimental-webgl')));
      } catch {
        cached = false;
      }
      return cached;
    };
  })();

  const enable = () => {
    if (enabled) return;
    if (!mqWide.matches || !webglOK()) return;

    if (!canvas && !create()) return;

    enabled = true;
    btn.classList.add('has-3d');
    readPalette();
    wasDark = isDark();

    resize();
    if (mqReduce.matches) {
      redraw();
    } else {
      start();
    }
    syncTheme();
  };

  function disable() {
    if (!enabled) return;
    enabled = false;
    btn.classList.remove('has-3d');
    cancelAnimationFrame(raf);
    raf = 0;
    // site.js owns the shared label; put the SVG-era wording back.
    const next = isDark() ? 'light' : 'dark';
    btn.title = `Switch to ${next} theme: click the lamp or pull the chain`;
  };

  const evaluate = () => {
    if (mqWide.matches && webglOK()) enable();
    else disable();
  };

  // Observe the theme attribute that site.js writes, plus the OS preference
  // when the visitor has not chosen a side.
  observer = new MutationObserver(() => {
    readPalette();
    syncTheme();
  });
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  mqDark.addEventListener('change', () => {
    readPalette();
    syncTheme();
  });

  mqReduce.addEventListener('change', () => {
    if (!enabled) return;
    if (mqReduce.matches) {
      cancelAnimationFrame(raf);
      raf = 0;
      chainAngle = 0;
      chainVel = 0;
      redraw();
    } else {
      start();
    }
  });

  mqWide.addEventListener('change', evaluate);

  // A little parallax: the object leans towards the pointer, which makes the
  // depth read without any text explaining it. Pointer devices only.
  if (window.matchMedia('(hover: hover)').matches) {
    btn.addEventListener('pointermove', (event) => {
      if (!enabled) return;
      const rect = btn.getBoundingClientRect();
      pointerX = Math.max(-1, Math.min(1, (event.clientX - rect.left) / rect.width - 0.5));
      pointerY = Math.max(-1, Math.min(1, (event.clientY - rect.top) / rect.height - 0.5));
    }, { passive: true });

    btn.addEventListener('pointerleave', () => {
      pointerX = 0;
      pointerY = 0;
    }, { passive: true });
  }

  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(() => { if (enabled) resize(); });
    resizeObserver.observe(btn);
  } else {
    window.addEventListener('resize', () => { if (enabled) resize(); });
  }

  evaluate();
})();
