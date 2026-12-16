/**
 * @file tv.js
 * @brief A small tube TV: shows a canvas as a one-color picture, warms up like a valve set and shuts down to a dot.
 *        Knows nothing about what's on.
 *
 * The warm-up follows a repair technician's account, as curves over time (#WARM):
 * - **width**: the line output stage comes up first: a dot runs out to a line, a little too wide
 * - **height**: the frame oscillator follows, slowly at first, then fast; the whole picture overshoots to about 1.2x
 * - **spot**: the beam starts far out of focus and sharpens as the high voltage (EHT) rises
 * - **bright / halo**: dim with a strong halation glow, then brighter and cleaner as the picture shrinks to size
 * - **glow**: light spreads from the bright parts and fades to nothing without an edge: four blurs of growing width, added up,
 *   then a grain finer than one shade, or the last shades of the fade would show as contour lines
 * The picture has no scan lines of its own: those belong to the screen effect over the whole page (screen.js).
 */
const TV = (() => {
const WARM_MS = 1800, OFF_MS = 850;
const WARM = { // [time 0-1, value]
  width:  [[0, .004], [.09, .006], [.30, 1.10], [.42, 1.03], [.66, 1.19], [.90, 1], [1, 1]],
  height: [[0, .004], [.24, .005], [.38, .06], [.50, .42], [.67, 1.21], [.91, 1], [1, 1]],
  spot:   [[0, .050], [.28, .034], [.50, .022], [.70, .009], [.86, .002], [1, 0]],
  bright: [[0, 0], [.10, .75], [.30, .70], [.55, .62], [.72, .80], [.88, 1.10], [1, 1]],
  halo:   [[0, 1], [.50, .85], [.70, .45], [.88, .24], [1, .2]],
};
/** Switching off: the height goes first, then the width, and the last of the charge glows as a dot. These multiply the state above. */
const OFF = {
  width:  [[0, 1], [.30, 1.02], [.62, .006], [1, .004]],
  height: [[0, 1], [.34, .008], [1, .005]],
  spot:   [[0, 0], [.34, .006], [.62, .016], [1, .010]],
  bright: [[0, 1], [.34, 1.1], [.64, 1], [1, 0]],
};
/** Read a curve at t: smooth, and never past its own points (monotone cubic). */
function curveAt(k, t) {
  if (t <= k[0][0]) return k[0][1];
  const n = k.length - 1; if (t >= k[n][0]) return k[n][1];
  const i = k.findIndex((p, j) => t < k[j + 1][0]), slope = j => (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0]);
  const tan = j => { if (j === 0 || j === n) return 0; const a = slope(j - 1), b = slope(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const h = k[i + 1][0] - k[i][0], x = (t - k[i][0]) / h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * k[i][1] + (x3 - 2 * x2 + x) * h * tan(i) + (3 * x2 - 2 * x3) * k[i + 1][1] + (x3 - x2) * h * tan(i + 1);
}
const hslRgb = (h, s, l) => [0, 8, 4].map(n => { const k = (n + h / 30) % 12, a = s / 100 * Math.min(l / 100, 1 - l / 100); return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });

/** @param canvas the screen. @return { draw(source, tube, warm, off), lost() } or null without WebGL 2 (show the plain picture then) */
function createTube(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return null;
  const FRAG = `#version 300 es
  precision highp float;
  uniform sampler2D pic; uniform vec2 res, size; uniform float spot, bright, halo; uniform vec3 lo, mid, hi, hot;
  out vec4 color;
  float edge(float x) { return tanh(1.2 * x); }                         // close to the error function: a blurred edge
  float band(float p, float s, float b) { return 0.5 * (edge((p + s) / b) - edge((p - s) / b)); }
  float soft(vec2 t, float lod, vec2 least) {                           // 3 x 3 tent on a smaller copy of the picture
    vec2 o = max(exp2(lod) * min(lod, 1.0) / vec2(textureSize(pic, 0)), least); float v = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
      v += textureLod(pic, t + vec2(x, y) * o, lod).r * float((2 - abs(x)) * (2 - abs(y)));
    return v / 16.0;
  }
  vec4 spline(float x) { float y = 1.0 - x, a = y * y * y, b = x * x * x; return vec4(a, 4.0 - 6.0 * x * x + 3.0 * b, 4.0 - 6.0 * y * y + 3.0 * a, b) / 6.0; }
  float smoothed(vec2 t, float lod) {                                   // a small copy enlarged with cubic B-splines: no corners or edges
    vec2 n = vec2(textureSize(pic, int(lod))), q = t * n - 0.5, i = floor(q), f = q - i;
    vec4 x = spline(f.x), y = spline(f.y); vec2 gx = vec2(x.x + x.y, x.z + x.w), gy = vec2(y.x + y.y, y.z + y.w);
    vec2 px = (i.x + vec2(x.y / gx.x - 0.5, x.w / gx.y + 1.5)) / n.x, py = (i.y + vec2(y.y / gy.x - 0.5, y.w / gy.y + 1.5)) / n.y;
    return gy.x * (gx.x * textureLod(pic, vec2(px.x, py.x), lod).r + gx.y * textureLod(pic, vec2(px.y, py.x), lod).r)
         + gy.y * (gx.x * textureLod(pic, vec2(px.x, py.y), lod).r + gx.y * textureLod(pic, vec2(px.y, py.y), lod).r);
  }
  float glow(vec2 t) {                                                  // equally wide for its picture at any size
    float l = max(1.0, floor(log2(float(textureSize(pic, 0).x) / 60.0) + 0.5));
    return 0.4 * smoothed(t, l) + 0.3 * smoothed(t, l + 1.0) + 0.2 * smoothed(t, l + 2.0) + 0.1 * smoothed(t, l + 3.0);
  }
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    vec2 uv = gl_FragCoord.xy / res, box = vec2(1.25, 1.0), p = (uv - 0.5) * box, s = 0.5 * box * size;
    float b = max(spot, 0.6 / res.y);
    // the raster as a blurred rectangle; squeezed into a dot or a line, the beam's light piles up there
    float peak = band(0.0, s.x, b) * band(0.0, s.y, b), lit = band(p.x, s.x, b) * band(p.y, s.y, b) / peak;
    vec2 t = p / (2.0 * s) + 0.5, blur = spot / (2.0 * s) * vec2(textureSize(pic, 0));
    float lod = clamp(log2(max(blur.x, blur.y) + 0.001), 0.0, 7.0);
    float v = soft(t, lod, vec2(0.9 / float(textureSize(pic, 0).x), 0.0));  // always a touch of sideways blur
    float crowd = min(1.0, 0.05 / size.y) * 0.95;
    v = (v + halo * glow(t) * max(1.0 - v, 0.0)) * bright * (1.0 - crowd) + crowd * bright * 1.35 + 0.025 * bright;
    v *= lit;
    vec3 c = v < 0.5 ? mix(lo, mid, v * 2.0) : v < 1.0 ? mix(mid, hi, v * 2.0 - 1.0) : mix(hi, hot, min((v - 1.0) * 2.2, 1.0));
    color = vec4(mix(lo * 0.55, c, clamp(lit, 0.0, 1.0)), 1.0);
    color.rgb += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 61.7) - 1.0) / 255.0; // the grain; it holds still
  }`;
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s);
  }
  gl.bindAttribLocation(program, 0, 'p'); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  let lost = false;
  canvas.addEventListener('webglcontextlost', () => { lost = true; });
  const at = {}, u = n => at[n] ??= gl.getUniformLocation(program, n);
  return {
    /** The browser took the graphics away, for good as far as this screen goes. */
    lost: () => lost,
    /** @param source gray picture  @param tube { hue, tones }  @param warm 0-1  @param off 0-1 */
    draw(source, tube, warm, off) {
      const S = {}; for (const k in WARM) S[k] = curveAt(WARM[k], warm);
      if (off > 0) { S.width *= curveAt(OFF.width, off); S.height *= curveAt(OFF.height, off); S.spot += curveAt(OFF.spot, off); S.bright *= curveAt(OFF.bright, off); }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform2f(u('res'), canvas.width, canvas.height); gl.uniform2f(u('size'), S.width, S.height);
      for (const k of ['spot', 'bright', 'halo']) gl.uniform1f(u(k), S[k]);
      const [a, b, c] = tube.tones;
      gl.uniform3fv(u('lo'), hslRgb(tube.hue, ...a)); gl.uniform3fv(u('mid'), hslRgb(tube.hue, ...b)); gl.uniform3fv(u('hi'), hslRgb(tube.hue, ...c)); gl.uniform3fv(u('hot'), hslRgb(tube.hue, 68, 68));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return S;
    },
  };
}
return { WARM_MS, OFF_MS, WARM, OFF, curveAt, createTube };
})();

if (typeof module !== 'undefined') module.exports = { TV };
