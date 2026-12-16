/**
 * @file screen.js
 * @brief The screen effects: looks that make the page resemble an old CRT. Knows nothing about workouts.
 *
 * An emulator's shader redraws the picture it's given. A page can't do that to its own buttons and text (WebGL isn't allowed
 * to read them), so each look is a stack of full-screen layers that the browser blends over the page. They take no clicks.
 *
 * - **glow**: the page behind it, blurred and brightened, laid over itself (bloom / halation)
 * - **tone**: brightness, contrast and color of the page; makes up for the light the mask takes away
 * - **ambient**: a faint light added everywhere, so the raster shows on black areas too, as on a real tube
 * - **mask**: WebGL. Multiplies the page by scanlines, phosphor mask, vignette, corners and tint
 * - **sweep**: a slow, faint band crawling up (one look only; off under reduced motion). Nothing flashes.
 *
 * Each layer is a popover of its own, which keeps them above dialogs and menus and lets them blend with the page.
 *
 * @par References
 * - crt-lottes, Timothy Lottes, public domain: the Gaussian scanline, Warp() and the phosphor masks in the shader below.
 * - webgl-crt-shader ("Serenity"), gingerbeardman, MIT: the look of the curved tube (gentle scanlines, curve). No code used.
 * - zfast_crt (Greg Hogan), crt-geom (cgwg, Themaister, DOLLS) and cool-retro-term (Filippo Scognamiglio), all GPL: ideas
 *   only. No code of theirs is here.
 * - VT100 and VT52 manuals (vt100.net): the terminal's 240 lines, 10 to a row of text.
 */

/** The looks, in the order the settings show them. Lengths are in mask pixels (one device pixel, two on a dense screen, and so on).
 *  - pitch: scanline spacing, or lines: how many fill the screen
 *  - beam: how tight the beam is (Lottes' hardScan; more negative = darker gaps). gap: the darkest a gap gets
 *  - mask: 0 none, 1 slot mask. dark: how much the mask lets through of the other two colors
 *  - glow: blur in px, brightness, opacity. ambient: strength. even: the same all over, not stronger in the middle
 *  - mono: one phosphor color. sweep: the crawling band */
const SCREEN_LOOKS = [
  { id: 'off', label: 'Off', about: 'The plain page.' },
  { id: 'fine', label: 'Fine Scanlines', about: 'Thin, even lines with a soft glow.',
    pitch: 3, beam: -4, gap: 0.6, mask: 0, dark: 1, warp: [0, 0], vignette: 0, corner: 0,
    tone: 'brightness(1.22) saturate(1.08)', glow: [6, 2, 0.187], ambient: 0.06 },
  { id: 'arcade', label: 'Arcade Monitor', about: 'Heavy lines, a pattern of color dots and a strong glow.',
    pitch: 4, beam: -4.4, gap: 0.5, mask: 1, dark: 0.8, warp: [0, 0], vignette: 0.2, corner: 0.012,
    tone: 'brightness(1.42) contrast(1.06) saturate(1.2)', glow: [7, 2, 0.17], ambient: 0.07 },
  { id: 'curved', label: 'Beefy Scanlines', about: 'Beefy lines with beefy bloom.',
    pitch: 5, beam: -2.6, gap: 0.62, mask: 0, dark: 1, warp: [0.031, 0.041], vignette: 0, corner: 0,
    tone: 'brightness(1.24) saturate(1.1)', glow: [5, 1.7, 0.2], ambient: 0.06, even: 1 },
  { id: 'mono', label: 'Mono Terminal', about: 'All green, or amber with Ember, with a faint band crawling up.',
    lines: 240, beam: -3.4, gap: 0.52, mask: 0, dark: 1, warp: [0.012, 0.016], vignette: 0, corner: 0, mono: 1,
    tone: 'grayscale(1) brightness(1.5) contrast(1.06)', glow: [5, 1.9, 0.18], ambient: 0.07, even: 1, sweep: 1 },
];
const SCREEN_DEFAULT = 'fine';

/**
 * Add the layers to the page.
 * @return `show(id)`: switch to a look; returns the id shown (the default for an unknown one).
 *         `spare(el)`: keep the glow off this element, which has its own (null: none). Call again when it may have moved.
 *         `works()`: false where the browser can't draw the looks. The page then stays plain, whichever is picked.
 */
function createScreen() {
  const TINT = { ember: [1, 0.69, 0.24], phosphor: [0.5, 1, 0.36] }; /**< phosphor color of the mono look, per palette */
  const FRAGMENT = `
    precision highp float;
    uniform vec2 size; uniform float px, pitch, beam, gap, maskType, dark, vignette, corner;
    uniform vec2 warp; uniform vec3 tint;

    // crt-lottes (Timothy Lottes, public domain): 1D Gaussian, screen warp, phosphor masks.
    float gaus(float pos, float scale) { return exp2(scale * pos * pos); }
    vec2 bend(vec2 p) { p = p * 2.0 - 1.0; p *= vec2(1.0 + p.y * p.y * warp.x, 1.0 + p.x * p.x * warp.y); return p * 0.5 + 0.5; }
    vec3 phosphor(vec2 p) {
      if (maskType < 0.5) return vec3(1.0);
      // slot mask: neighboring triads are offset by half a slot
      float odd = fract(p.x / 6.0) < 0.5 ? 1.0 : 0.0;
      float line = fract((p.y + odd * 2.0) / 4.0) < 0.25 ? mix(dark, 1.0, 0.4) : 1.0;
      vec3 m = vec3(dark);
      float x = fract(p.x / 3.0);
      if (x < 0.333) m.r = 1.0; else if (x < 0.666) m.g = 1.0; else m.b = 1.0;
      return m * line;
    }

    void main() {
      vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y), b = bend(at / size);
      // the beam is brightest mid-line and fades towards the gaps
      float off = fract(b.y * size.y / (px * pitch)) - 0.5;
      float scan = mix(gap, 1.0, gaus(off * 2.0, beam * 0.5));
      vec3 c = vec3(scan) * phosphor(floor(at / px));
      // glass: darker towards the edges, black past the rounded corners
      vec2 e = b * 2.0 - 1.0;
      c *= 1.0 - vignette * dot(e * e, e * e) * 0.5;
      if (corner > 0.0) {
        float r = corner * min(size.x, size.y);
        vec2 q = abs(b - 0.5) * size - size * 0.5 + r;
        c *= 1.0 - smoothstep(-1.5 * px, 0.5 * px, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r);
      }
      gl_FragColor = vec4(c * tint, 1.0);
    }`;
  const root = document.documentElement;
  let look = SCREEN_LOOKS[0];

  // ---------- layers ----------
  const layer = (name, tag = 'div') => {
    const n = document.createElement(tag);
    n.className = `crt-layer crt-${name}`; n.setAttribute('popover', 'manual'); n.setAttribute('aria-hidden', 'true');
    document.body.append(n);
    return n;
  };
  const glow = layer('glow'), tone = layer('tone'), ambient = layer('ambient'), mask = layer('mask', 'canvas'), sweep = layer('sweep');

  // ---------- mask ----------
  const gl = mask.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  let u = null; /**< the shader's inputs; null while it can't draw */
  function setup() {
    u = null;
    if (!gl || gl.isContextLost() || !mask.showPopover) return;
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s);
    }
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle over the screen
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    u = {};
    for (const n of ['size', 'px', 'pitch', 'beam', 'gap', 'maskType', 'dark', 'vignette', 'corner', 'warp', 'tint']) u[n] = gl.getUniformLocation(program, n);
  }
  /** Draw the mask. Only on a change of look, size or palette: it's a still picture, so it costs nothing in between. */
  function draw() {
    if (!u || look.id === 'off' || !mask.width) return;
    gl.viewport(0, 0, mask.width, mask.height);
    gl.uniform2f(u.size, mask.width, mask.height);
    const px = Math.max(1, Math.round(devicePixelRatio));
    gl.uniform1f(u.px, px);
    // whole pixels, so every line is equally thick; under 3 there's no room for a line and its gap
    gl.uniform1f(u.pitch, look.pitch || Math.max(3, Math.round(mask.height / look.lines / px)));
    for (const n of ['beam', 'gap', 'dark', 'vignette', 'corner']) gl.uniform1f(u[n], look[n]);
    gl.uniform1f(u.maskType, look.mask);
    gl.uniform2fv(u.warp, look.warp);
    const tint = TINT[root.dataset.palette];
    gl.uniform3fv(u.tint, look.mono ? tint : [1, 1, 1]);
    sweep.style.setProperty('--tint', `rgb(${tint.map(x => x * 255).join(' ')})`);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---------- showing a look ----------
  /** Put the layers a look uses on top of everything, in order. Also after a dialog or menu opens: those would cover them. */
  function stack() {
    const on = new Set(u && look.id !== 'off' ? [glow, tone, ambient, mask, look.sweep && sweep] : []);
    for (const n of mask.showPopover ? [glow, tone, ambient, mask, sweep] : []) {
      if (n.matches(':popover-open')) n.hidePopover();
      if (on.has(n)) n.showPopover();
    }
    // the band keeps its place: it runs from the page's own start, not from this moment
    if (on.has(sweep)) sweep.getAnimations?.({ subtree: true }).forEach(a => { a.startTime = 0; });
    root.toggleAttribute('data-crt', on.size > 0);
  }
  function show(id) {
    look = SCREEN_LOOKS.find(l => l.id === id) || SCREEN_LOOKS.find(l => l.id === SCREEN_DEFAULT);
    if (look.id !== 'off') {
      tone.style.backdropFilter = tone.style.webkitBackdropFilter = look.tone;
      glow.style.backdropFilter = glow.style.webkitBackdropFilter = `blur(${look.glow[0]}px) brightness(${look.glow[1]})`;
      glow.style.opacity = look.glow[2];
      ambient.style.setProperty('--light', `${look.ambient * 100}%`);
      ambient.classList.toggle('even', !!look.even);
    }
    stack(); draw();
    return look.id;
  }

  let hole = '';
  function spare(el) {
    const r = el?.getBoundingClientRect(), c = el && parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, f = x => x.toFixed(1);
    const next = !r ? '' : `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${f(r.left + c)} ${f(r.top)}H${f(r.right - c)}a${c} ${c} 0 0 1 ${c} ${c}V${f(r.bottom - c)}a${c} ${c} 0 0 1 ${-c} ${c}H${f(r.left + c)}a${c} ${c} 0 0 1 ${-c} ${-c}V${f(r.top + c)}a${c} ${c} 0 0 1 ${c} ${-c}Z")`;
    if (next !== hole) glow.style.clipPath = hole = next;
  }

  setup();
  // The browser can take the graphics context away (a driver reset, a long sleep): plain page until it's back.
  mask.addEventListener('webglcontextlost', e => { e.preventDefault(); u = null; stack(); });
  mask.addEventListener('webglcontextrestored', () => { setup(); stack(); draw(); });
  // The canvas must match the screen's own pixels exactly, or the fine pattern turns into moiré.
  new ResizeObserver(([entry]) => {
    const box = entry.devicePixelContentBoxSize?.[0];
    const w = box ? box.inlineSize : Math.round(entry.contentRect.width * devicePixelRatio), h = box ? box.blockSize : Math.round(entry.contentRect.height * devicePixelRatio);
    if (w && h && (mask.width !== w || mask.height !== h)) { mask.width = w; mask.height = h; }
    draw();
  }).observe(mask);
  new MutationObserver(draw).observe(root, { attributeFilter: ['data-palette'] });
  new MutationObserver(list => { if (list.some(m => /^MD-(DIALOG|MENU)$/.test(m.target.nodeName))) requestAnimationFrame(() => requestAnimationFrame(stack)); })
    .observe(document.body, { subtree: true, attributeFilter: ['open'] });
  addEventListener('opened', stack, true);
  document.addEventListener('fullscreenchange', () => requestAnimationFrame(stack)); // the page itself goes on top then
  return { show, spare, works: () => !!u };
}
