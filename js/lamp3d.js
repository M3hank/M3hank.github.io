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
    uniform vec3 uCam;
    uniform vec3 uKeyDir;
    uniform vec3 uFillDir;
    uniform float uKey;
    uniform float uAmbient;
    uniform float uRim;
    uniform float uInner;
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

      vec3 col = uColor * (uAmbient + uKey * key + 0.20 * fill);
      col += vec3(spec * 0.34) + uRimColor * rim * uRim;
      col += uEmissive + uWarm * inner;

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
    varying vec2 vP;
    void main() {
      float d = length(vP);
      float a = uAlpha * pow(max(1.0 - d, 0.0), 2.2);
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

  const litStart = { from: 0, to: 0, at: 0, dur: 0, warm: false };

  let lit = 0;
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
    elbow: [0.305, 0.455, 0.02],
    shadeRimY: 0.70,
    shadeRimX: 0.085,
    shadeRimZ: 0.09,
    shadeH: 0.245,
    shadeR: 0.25,
  };

  LAMP.axis = norm([0.20, -1, 0.24]); // points down, out of the shade
  LAMP.rim = [LAMP.shadeRimX, LAMP.shadeRimY, LAMP.shadeRimZ];
  LAMP.top = sub(LAMP.rim, scale(LAMP.axis, LAMP.shadeH));
  LAMP.topR = LAMP.shadeR * 0.36;
  // Hang the chain on the front-left of the rim, clear of the arm.
  LAMP.side = norm(cross(LAMP.axis, [0, 1, 0]));
  LAMP.anchor = add(LAMP.rim, scale(LAMP.side, LAMP.shadeR * 0.92));
  LAMP.bulb = sub(LAMP.rim, scale(LAMP.axis, 0.035));

  const lerp = (a, b, t) => a + (b - a) * t;

  const flicker = (t) => {
    // The filament does not switch on evenly; see lamp-warm in the CSS.
    if (t >= 1) return 1;
    const keys = [
      [0, 0], [0.2, 0.82], [0.28, 0.4], [0.4, 0.95], [0.5, 0.62], [1, 1],
    ];
    for (let k = 1; k < keys.length; k++) {
      if (t <= keys[k][0]) {
        const [t0, v0] = keys[k - 1];
        const [t1, v1] = keys[k];
        const u = (t - t0) / (t1 - t0);
        const e = u * u * (3 - 2 * u);
        return v0 + (v1 - v0) * e;
      }
    }
    return 1;
  };

  const currentLit = (now) => {
    if (!litStart.dur) return litStart.to;
    // Clamp at both ends. The first frame after a switch is timestamped just
    // before the flip, so t can dip below zero, and the easing and flicker
    // curves both extrapolate wildly outside [0, 1].
    const t = Math.max(0, Math.min((now - litStart.at) / litStart.dur, 1));
    if (litStart.warm) return flicker(t);
    const e = t * t * (3 - 2 * t);
    return lerp(litStart.from, litStart.to, e);
  };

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
      cam: uniform(solid, 'uCam'),
      keyDir: uniform(solid, 'uKeyDir'),
      fillDir: uniform(solid, 'uFillDir'),
      key: uniform(solid, 'uKey'),
      ambient: uniform(solid, 'uAmbient'),
      rim: uniform(solid, 'uRim'),
      inner: uniform(solid, 'uInner'),
    };
    solid.a = { pos: aPosSolid, nrm: aNrm };

    soft.u = {
      model: uniform(soft, 'uModel'),
      vp: uniform(soft, 'uVP'),
      color: uniform(soft, 'uColor'),
      alpha: uniform(soft, 'uAlpha'),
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

    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };

  const drawSoft = (mesh, model, color, alpha) => {
    if (alpha <= 0.001) return;
    gl.useProgram(soft);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.enableVertexAttribArray(soft.a.pos);
    gl.vertexAttribPointer(soft.a.pos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.uniformMatrix4fv(soft.u.model, false, model);
    gl.uniform3fv(soft.u.color, color);
    gl.uniform1f(soft.u.alpha, alpha);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };

  const draw = (now) => {
    if (!gl || !vp) return;

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const dark = isDark();
    lit = currentLit(now);

    const target = [0.06, 0.455, 0.015];
    const yaw = 0.63 + leanX + pointerX * 0.09;
    const pitch = 0.185 + leanY + pointerY * 0.05;
    const dist = 2.62;
    const eye = add(target, scale([
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ], dist));

    const view = lookAt(eye, target, [0, 1, 0]);
    const mvp = mul(vp, view);

    // Gentle idle sway and a spring that settles after a pull. The chain is
    // the only part that moves with the light; everything else is still.
    const reduce = mqReduce.matches;
    const sway = reduce ? 0 : Math.sin(clock * 1.05) * 0.045 * lit;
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
    gl.uniform3fv(solid.u.warm, scale(palette.warm, 0.85));

    // The wood catches a soft pool when the lamp is on, and the base always
    // presses a small shadow into it.
    gl.useProgram(soft);
    gl.uniformMatrix4fv(soft.u.vp, false, mvp);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    const poolModel = basis([LAMP.bulb[0], 0.004, LAMP.bulb[2]], [0, 1, 0], 0.44, 1, 0.31);
    gl.blendFunc(gl.ONE, gl.ONE); // additive for the light
    drawSoft(meshes.disc, poolModel, palette.warm, 0.62 * lit);

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const shadowModel = basis([0.02, 0.003, 0.02], [0, 1, 0], 0.36, 1, 0.23);
    drawSoft(meshes.disc, shadowModel, [0, 0, 0], 0.38);

    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // Base, with a small bevel on top.
    drawSolid(meshes.cylinder, basis([0, 0, 0], [0, 1, 0], LAMP.baseR, LAMP.baseH, LAMP.baseR), {
      color: palette.metal,
    });
    drawSolid(meshes.cylinder, basis([0, LAMP.baseH, 0], [0, 1, 0], LAMP.baseR * 0.82, 0.018, LAMP.baseR * 0.82), {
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
      emissive: scale(palette.warm, 0.04 * lit),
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
    draw(clock);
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

    draw(now);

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

  const syncTheme = (animate) => {
    const dark = isDark();
    const on = !dark;

    // Sample the current brightness with the same clock currentLit expects.
    // clock counts seconds; passing it here read as a timestamp weeks in the
    // past and flicker() extrapolated the curve to a lit value of ~1000, which
    // blew the shade out to white and spun the chain (its sway is lit-scaled).
    lit = currentLit(performance.now());
    litStart.from = lit;
    litStart.to = on ? 1 : 0;
    litStart.at = performance.now();
    // The SVG only flickers when the visitor throws the switch, not on load.
    const jump = !animate || mqReduce.matches;
    litStart.dur = jump ? 0 : (on ? 760 : 420);
    litStart.warm = !jump && on;

    // Label the button the way site.js does; the 3D lamp has no draggable
    // chain, so drop the "pull the chain" half of the hint.
    if (enabled) {
      btn.title = `Switch to ${dark ? 'light' : 'dark'} theme: click the lamp`;
    }

    if (wasDark !== null && wasDark !== dark && enabled) {
      chainVel += 2.2; // a little tug as the switch is thrown
      if (mqReduce.matches) {
        litStart.dur = 0;
        litStart.to = on ? 1 : 0;
        lit = litStart.to;
        redraw();
        return;
      }
      start();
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
    lit = isDark() ? 0 : 1;
    litStart.from = lit;
    litStart.to = lit;
    litStart.dur = 0;

    resize();
    if (mqReduce.matches) {
      redraw();
    } else {
      start();
    }
    syncTheme(false);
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
    syncTheme(true);
  });
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  mqDark.addEventListener('change', () => {
    readPalette();
    syncTheme(true);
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
