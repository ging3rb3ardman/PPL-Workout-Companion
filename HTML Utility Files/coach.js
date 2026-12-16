/**
 * @file coach.js
 * @brief Gus, the gym coach: an original cartoon character who shows how each exercise goes. Knows nothing about ticks or dates.
 *
 * Gus and his kit are drawn in code, on a 400 x 320 stage, so there are no image files and he's sharp at any size.
 * Every drawing uses a single color: each color theme has one hue (#HUES), and the parts differ only in how light they are.
 *
 * - **color**: the ramp from background to lightest tone, per theme
 * - **rig**: Gus from the side (faces right) and from the front or back. Joints are solved from hand and foot positions (ik)
 * - **kit**: benches, bars, dumbbells, cable stacks
 * - **stopwatch**: the rest countdown, drawn with the same tools (Gus has the time off)
 * - **EXERCISES**: id (as in plan.config.js) -> draw(p). p runs 0 (start of the rep) -> 1 (end of the lift) -> 0
 *
 * The movements are drawn from general knowledge: a reminder of the exercise, not instruction.
 */
const COACH = (() => {
const W = 400, H = 320, F = 292; /**< stage size; F: the floor */
const INK = 0, LIGHT = 1, FAR = 0.66, CLOTH = 0.4, BEARD = 0.56, KIT = 0.5, KIT_IN = 0.13;
let g, effort = 0, sway = 0; /**< canvas; how hard Gus works (0-1); how far beard and headband trail behind */

// ---------- color ----------
/** One hue per color theme, with [saturation, lightness] at the background, the middle and the lightest tone.
 *  The lightest isn't lighter, as the screen effects brighten the page: past full brightness the hue would drift to cream. */
const HUES = { phosphor: { hue: 84, tones: [[26, 5], [56, 34], [64, 64]] }, ember: { hue: 32, tones: [[28, 6], [58, 36], [68, 64]] } };
const GRAY = { hue: 0, tones: [[0, 0], [0, 50], [0, 100]] }; /**< plain brightness, for tv.js to color */
let ramp = HUES.phosphor;
/** Tone v (0 background - 1 lightest) in the theme's hue. */
const shade = v => {
  const [a, b] = v < 0.5 ? ramp.tones : ramp.tones.slice(1), k = v < 0.5 ? v * 2 : v * 2 - 1;
  return `hsl(${ramp.hue} ${mix(a[0], b[0], k)}% ${mix(a[1], b[1], k)}%)`;
};
const mix = (a, b, t) => a + (b - a) * t;
const at = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const add = (a, x, y) => [a[0] + x, a[1] + y];
const rad = d => d * Math.PI / 180;
/** Turn a point given upright (x forward, y down) by `deg`, clockwise. */
const turn = (x, y, deg) => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [x * c - y * s, x * s + y * c]; };
/** A point `len` from `a`; 0 = straight down, 90 = right, 180 = up, -90 = left. */
const swing = (a, len, deg) => [a[0] + len * Math.sin(rad(deg)), a[1] + len * Math.cos(rad(deg))];

// ---------- drawing ----------
function taper(a, b, ra, rb) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
  g.beginPath(); g.moveTo(a[0] + nx * ra, a[1] + ny * ra); g.lineTo(b[0] + nx * rb, b[1] + ny * rb);
  g.lineTo(b[0] - nx * rb, b[1] - ny * rb); g.lineTo(a[0] - nx * ra, a[1] - ny * ra); g.closePath(); g.fill();
}
const disc = (p, r) => { g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); };
/** A soft shape through points with radii, inked all round. */
function blob(pts, radii, tone, ink = 2.6) {
  for (const [grow, t] of [[ink, INK], [0, tone]]) {
    g.fillStyle = shade(t);
    pts.forEach((p, i) => { disc(p, radii[i] + grow); if (i) taper(pts[i - 1], p, radii[i - 1] + grow, radii[i] + grow); });
  }
}
function line(pts, w = 2.6, tone = INK) {
  g.strokeStyle = shade(tone); g.lineWidth = w; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.stroke();
}
function curve(a, c, b, w = 2.4, tone = INK) { g.strokeStyle = shade(tone); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...c, ...b); g.stroke(); }
function shape(path, tone, ink = 3) {
  const p = new Path2D(path);
  g.lineJoin = 'round'; g.strokeStyle = shade(INK); g.lineWidth = ink * 2; g.stroke(p); g.fillStyle = shade(tone); g.fill(p);
  return p;
}
/** Draw in a frame of its own: origin at `o`, turned by `deg`. */
function within(o, deg, f) { g.save(); g.translate(o[0], o[1]); g.rotate(rad(deg)); f(); g.restore(); }
/** The middle joint between a and b; s picks the side it bends to. A target out of reach stretches the limb a little. */
function ik(a, b, l1, l2, s) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.max(Math.hypot(dx, dy), Math.abs(l1 - l2) + 1), k = Math.max(1, d / (l1 + l2 - 0.5));
  l1 *= k; l2 *= k;
  const m = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - m * m)), ux = dx / d, uy = dy / d;
  return [a[0] + ux * m - uy * h * s, a[1] + uy * m + ux * h * s];
}

// ---------- rig ----------
const UPPER = 36, FORE = 34, THIGH = 49, SHIN = 47, TORSO = 58;
function arm(s, e, h, tone = LIGHT) {
  const flex = 1.5 * effort;
  blob([s, at(s, e, 0.5), e, at(e, h, 0.3), h], [12, 10.5 + flex, 8.5, 9, 6.5], tone);
  blob([at(e, h, 0.74), at(e, h, 0.86)], [7.6, 7.2], CLOTH, 2); // wristband
  blob([h], [8.8], tone);
}
/** Knuckles, over whatever the hand holds. */
const grip = (h, deg = 0, tone = LIGHT) => { blob([h], [8.2], tone, 2); within(h, deg, () => { line([[-3, -4], [-3, 1]], 1.6); line([[1.5, -4.5], [1.5, 1]], 1.6); }); };
/** @param foot { p: ankle, a: degrees the toe points up (negative) or down } */
function leg(hip, knee, foot, tone = LIGHT, dir = 1) {
  blob([hip, knee, at(knee, foot.p, 0.35), foot.p], [17, 11.5, 11.5, 7], tone);
  blob([hip, at(hip, knee, 0.58)], [18, 14.5], tone === LIGHT ? CLOTH : CLOTH * 0.75); // shorts
  blob([at(knee, foot.p, 0.78), foot.p], [8.6, 8], tone === LIGHT ? 0.8 : 0.55, 2); // sock
  within(foot.p, foot.a || 0, () => {
    g.scale(dir, 1);
    shape('M-10 -3 Q-12 9 -8 10 L22 10 Q27 8 23 2 Q14 -2 9 -5 Z', tone === LIGHT ? CLOTH : CLOTH * 0.75, 2.4);
    line([[-8, 7], [22, 7]], 2.2, tone === LIGHT ? LIGHT : FAR);
  });
}
/** A small smile at rest; gritted teeth when the lift gets hard. */
function mouth(p, w) {
  if (effort < 0.5) { curve([p[0] - w, p[1] - 1], [p[0], p[1] + 5], [p[0] + w, p[1] - 1], 2.6); return; }
  line([[p[0] - w, p[1]], [p[0] + w, p[1]]], 8, INK); line([[p[0] - w, p[1]], [p[0] + w, p[1]]], 4, LIGHT); line([[p[0], p[1] - 2], [p[0], p[1] + 2]], 1.4);
}
function headSide(p, deg) {
  within(p, deg, () => {
    const s = sway;
    shape(`M-18 -11 Q-32 ${-9 + s} -36 ${2 + s * 2} L-29 ${6 + s * 2} Q-25 -2 -16 -5 Z`, CLOTH, 2);       // headband tail
    blob([[0, -4]], [23], LIGHT);
    shape(`M-9 1 Q-8 19 ${2 + s} 33 Q${13 + s * 1.5} 43 ${21 + s * 1.5} 33 Q29 21 23 9 Q14 5 8 7 Q2 2 -2 -3 Z`, BEARD, 2.4); // beard
    curve([1, 20], [3, 27], [8 + s, 32], 2); curve([12, 26], [15, 30], [16 + s, 34], 2);
    mouth([16, 17], 4.5);
    g.save(); g.beginPath(); g.arc(0, -4, 23, 0, 7); g.clip();
    line([[-26, -9], [26, -15]], 11, INK); line([[-26, -9], [26, -15]], 7, CLOTH); g.restore();              // headband
    blob([[-5, 1]], [5.2], LIGHT, 2);                                                                       // ear
    blob([[24, 1]], [6], LIGHT, 2.2);                                                                       // nose
    shape('M7 8 Q15 2 25 8 Q27 12 21 13 Q12 15 5 12 Z', LIGHT * 0.8, 1.8);                                  // mustache
    if (effort > 0.6) line([[9, -3], [16, -2]], 2.6); else { g.fillStyle = shade(INK); g.beginPath(); g.ellipse(13, -2, 2.2, 3.6, 0, 0, 7); g.fill(); }
    line([[7, mix(-9, -8, effort)], [19, mix(-9, -5, effort)]], 3);                                          // brow
  });
}
/** Gus from the side.
 *  @param o hip, lean (torso, degrees forward), look (head), hands / elbows / feet / knees: [near, far]; armBend / legBend: side the
 *  joint bends to; before(shoulder) / after(shoulder): kit behind the near arm / over everything */
function side(o) {
  const sh = add(o.hip, ...turn(0, -TORSO, o.lean)), off = [5, -3];
  const hands = typeof o.hands === 'function' ? o.hands(sh) : o.hands, hn = hands[0], hf = hands[1] || add(hn, ...off);
  const el = typeof o.elbows === 'function' ? o.elbows(sh) : o.elbows;
  const en = el ? el[0] : ik(sh, hn, UPPER, FORE, o.armBend || 1), ef = el ? el[1] || add(en, ...off) : ik(add(sh, ...off), hf, UPPER, FORE, o.armBend || 1);
  const fn = o.feet[0], ff = o.feet[1] || { p: add(fn.p, 7, -3), a: fn.a }, hipF = add(o.hip, 4, -2);
  const kn = o.knees ? o.knees[0] : ik(o.hip, fn.p, THIGH, SHIN, o.legBend || -1), kf = o.knees ? o.knees[1] || add(kn, 7, -3) : ik(hipF, ff.p, THIGH, SHIN, o.legBend || -1);
  arm(add(sh, ...off), ef, hf, FAR);
  leg(hipF, kf, ff, FAR);
  if (o.behind) o.behind(sh, hn, hf);
  within(o.hip, o.lean, () => {
    blob([[1, -TORSO + 2], [5, -TORSO - 16]], [11, 10], LIGHT);                                             // neck
    const body = shape('M-17 4 Q-21 -24 -22 -44 Q-20 -66 -4 -69 Q12 -69 21 -52 Q28 -34 24 -14 Q22 4 17 8 Q0 14 -17 4 Z', CLOTH);
    g.save(); g.clip(body);
    for (let y = -62; y < 10; y += 13) curve([-26, y], [4, y + 6], [32, y - 1], 4.6, LIGHT * 0.86);
    g.restore();
    line([[-19, -3], [21, -1]], 4.5, INK);                                                                  // belt
  });
  leg(o.hip, kn, fn);
  headSide(add(sh, ...turn(6, -31, o.look ?? o.lean)), o.look ?? o.lean);
  if (o.before) o.before(sh, hn, hf);
  arm(sh, en, hn);
  if (o.after) o.after(sh, hn, hf, kn);
  return { sh, hn, hf, kn, en };
}
function headFront(p, back) {
  within(p, 0, () => {
    for (const k of [-1, 1]) blob([[k * 23, 0]], [5], LIGHT, 2.2);
    blob([[0, -4]], [23], LIGHT);
    if (!back) {
      shape(`M-23 0 Q-25 24 -11 ${34 + sway} Q0 ${44 + sway * 1.6} 11 ${34 + sway} Q25 24 23 0 Q16 8 0 7 Q-16 8 -23 0 Z`, BEARD, 2.4);
      for (const x of [-11, 11]) curve([x, 25], [x * 0.95, 29], [x * 0.7, 33 + sway], 2);
      curve([0, 31], [1, 34], [0, 38 + sway], 2);
      mouth([0, 18], 6);
    }
    g.save(); g.beginPath(); g.arc(0, -4, 23, 0, 7); g.clip();
    curve([-26, -12], [0, back ? -8 : -17], [26, -12], 11, INK); curve([-26, -12], [0, back ? -8 : -17], [26, -12], 7, CLOTH); g.restore();
    if (back) {
      shape(`M0 -10 L-9 ${8 + sway} L-2 ${11 + sway} L2 -8 Z`, CLOTH, 2); shape(`M0 -10 L10 ${5 + sway} L4 ${10 + sway} L-1 -8 Z`, CLOTH, 2); blob([[0, -10]], [4], CLOTH, 2);
      curve([-9, 15], [0, 18], [9, 15], 2);
      return;
    }
    for (const k of [-1, 1]) {
      if (effort > 0.6) line([[k * 5, -1], [k * 12, -2]], 2.6); else { g.fillStyle = shade(INK); g.beginPath(); g.ellipse(k * 8.5, -1, 2.2, 3.4, 0, 0, 7); g.fill(); }
      line([[k * 5, mix(-9, -4, effort)], [k * 14, mix(-8, -8, effort)]], 2.8);
      shape(`M0 8 Q${k * 10} 5 ${k * 17} 13 Q${k * 9} 17 0 12 Z`, LIGHT * 0.8, 1.6);
    }
    blob([[0, 4]], [5.6], LIGHT, 2);
  });
}
/** Gus from the front, or from the back. Arms and legs are [left, right] on screen.
 *  @param o c: middle of the hips; hands(sh, k) and elbows(sh, k), with k = -1 left, 1 right; feet / knees [x, y] from c for the right side;
 *  armsBehind: the arms reach away from the viewer */
function front(o) {
  const sh = k => add(o.c, k * 31, -52), both = f => [-1, 1].forEach(f), hand = {}, elbow = {};
  both(k => { hand[k] = o.hands(sh(k), k); elbow[k] = o.elbows ? o.elbows(sh(k), k) : ik(sh(k), hand[k], UPPER, FORE, k * (o.armBend || 1)); });
  const arms = () => both(k => arm(sh(k), elbow[k], hand[k], o.armsBehind ? mix(FAR, LIGHT, o.open ?? 0) : LIGHT));
  if (o.behind) o.behind(hand, elbow);
  if (o.armsBehind) { arms(); if (o.held) o.held(hand); }
  const legs = () => both(k => {
    const f = (o.feet || [15, 94]), kn = o.knees ? add(o.c, k * o.knees[0], o.knees[1]) : add(o.c, k * 15, 48);
    const hip = add(o.c, k * 12, 2), ank = add(o.c, k * f[0], f[1]);
    blob([hip, kn, at(kn, ank, 0.35), ank], [o.knees ? 11 : 16, 11.5, 11.5, 7], LIGHT);
    blob([hip, at(hip, kn, 0.58)], o.knees ? [12, 12] : [17, 14.5], CLOTH);
    blob([at(kn, ank, 0.78), ank], [8.6, 8], 0.8, 2);
    within(ank, 0, () => { g.scale(k, 1); if (o.tiptoe) shape('M-7 -3 Q-9 14 0 17 Q9 14 7 -3 Z', CLOTH, 2.4); else { shape('M-8 -3 Q-10 10 -6 10 L14 10 Q18 7 13 2 Q8 -2 7 -5 Z', CLOTH, 2.4); line([[-6, 7], [13, 7]], 2.2, LIGHT); } });
  });
  if (!o.knees) legs();
  within(o.c, 0, () => {
    blob([[0, -56], [0, -70]], [12, 11], LIGHT);
    const body = shape('M-18 8 Q-22 -14 -31 -34 Q-37 -58 -22 -64 Q0 -70 22 -64 Q37 -58 31 -34 Q22 -14 18 8 Q0 14 -18 8 Z', CLOTH);
    g.save(); g.clip(body);
    for (let y = -62; y < 10; y += 13) curve([-38, y], [0, y + (o.back ? -3 : 6)], [38, y], 4.6, LIGHT * 0.86);
    g.restore();
    if (!o.back) shape('M-13 -67 Q-11 -46 0 -45 Q11 -46 13 -67 Q0 -71 -13 -67 Z', LIGHT, 2);
    else { const q = 3 * (o.open ?? effort); line([[-11 + q, -48], [-6 + q, -28]], 2.6); line([[11 - q, -48], [6 - q, -28]], 2.6); }
    line([[-19, 0], [19, 0]], 4.5, INK);
  });
  if (o.knees) legs();
  if (o.mid) o.mid(hand, elbow);
  headFront(add(o.c, 0, -88), o.back);
  if (!o.armsBehind) { arms(); if (o.held) o.held(hand); }
  return { hand, elbow };
}

// ---------- kit ----------
/** A bar or slab: outlined in the kit tone, dark inside. */
function beam(pts, w = 10) { line(pts, w + 3, INK); line(pts, w, KIT); if (w > 5) line(pts, w - 4.4, KIT_IN); }
const floor = () => line([[24, F + 1], [W - 24, F + 1]], 2.4, 0.34);
const pad = (a, b, w = 15) => { beam([a, b], w); const d = at(a, b, 0.12), e = at(a, b, 0.88); line([d, e], 2, 0.34); };
function plate(p, r = 27) {
  for (const [q, t] of [[r + 2, INK], [r, KIT], [r - 2.6, KIT_IN], [r * 0.62, 0.3], [r * 0.62 - 2, KIT_IN], [6, KIT]]) { g.fillStyle = shade(t); disc(p, q); }
}
const knob = p => { blob([p], [4.6], KIT, 2); };
function dumbbell(p, deg = 0) {
  within(p, deg, () => {
    line([[-15, 0], [15, 0]], 8, INK); line([[-15, 0], [15, 0]], 4.5, KIT);
    for (const k of [-1, 1]) { g.fillStyle = shade(INK); g.fillRect(k * 18 - 8, -13, 16, 26); g.fillStyle = shade(KIT); g.fillRect(k * 18 - 6, -11, 12, 22); g.fillStyle = shade(KIT_IN); g.fillRect(k * 18 - 3.6, -8.6, 7.2, 17.2); }
  });
}
const rope = (a, b) => line([a, b], 2.2, 0.62);
const wheel = p => { blob([p], [8], KIT, 2); g.fillStyle = shade(KIT_IN); disc(p, 4.6); };
/** A weight stack in its frame, `x` its middle; p lifts the top plates. */
function stack(x, p, top = 60) {
  beam([[x - 24, F - 3], [x - 24, top], [x + 24, top], [x + 24, F - 3]], 7);
  const lift = p * 34;
  line([[x, top + 4], [x, F - 90 - lift]], 2, KIT);
  for (let i = 0; i < 8; i++) { const y = F - 12 - i * 11 - (i > 2 ? lift : 0); line([[x - 15, y], [x + 15, y]], 8, i > 2 ? KIT : 0.3); }
}
const flat = (x, y = F - 10) => ({ p: [x, y], a: 0 });

// ---------- exercises ----------
const seatFeet = [flat(262)];
const row = (p, bar) => {
  stack(342, p, 110);
  pad([118, 232], [192, 232], 13); beam([[130, 240], [130, F - 3]], 8); beam([[184, 240], [300, 262]], 7);
  beam([[290, 212], [274, 264]], 9);
  const s = side({ hip: [160, 207], lean: mix(16, -6, p), look: mix(6, -2, p), hands: sh => [at(add(sh, 68, 20), add([160, 207], 34, -24), p)], feet: [{ p: [266, 226], a: -72 }],
    before: (sh, h) => { rope([318, 182], add(h, 12, 0)); wheel([318, 182]); if (bar) beam([add(h, 5, -13), add(h, 5, 13)], 6); else beam([add(h, 14, 0), add(h, 2, -7), add(h, 2, 7), add(h, 14, 0)], 4); } });
  grip(s.hn, 90);
};
const overheadTriceps = (p, low) => {
  stack(58, p, 46);
  const pulley = low ? [92, F - 26] : [92, 92];
  side({ hip: [214, 194], lean: 16, look: 8, feet: [flat(248), { p: [176, F - 14], a: 20 }],
    elbows: sh => [add(sh, 17, -32)], hands: sh => [swing(add(sh, 17, -32), FORE, mix(-100, -212, p))],
    behind: (sh, h) => { rope(pulley, h); wheel(pulley); }, after: (sh, h) => { grip(h); beam([add(h, -3, -9), add(h, 3, 9)], 4); grip(h); } });
};
const cableCurlAway = p => {
  stack(58, p, 46);
  side({ hip: [206, 190], lean: 5, look: 2, feet: [flat(234), { p: [172, F - 13], a: 16 }],
    elbows: sh => [add(sh, -13, 34)], hands: sh => [swing(add(sh, -13, 34), FORE, mix(-14, 128, p))],
    behind: (sh, h) => { wheel([92, F - 26]); }, before: (sh, h) => rope([92, F - 26], h), after: (sh, h) => { knob(h); grip(h); } });
};
const pulldownTop = 34;

const EXERCISES = {
  'bench': p => {
    for (const x of [132, 160]) beam([[x, F - 3], [x, 168], [x - 8, 160]], 7);
    pad([112, 230], [246, 230], 15); beam([[128, 240], [128, F - 3]], 8); beam([[232, 240], [232, F - 3]], 8);
    side({ hip: [222, 204], lean: -90, look: -90, feet: [flat(284)], hands: sh => [at(add(sh, 22, -32), add(sh, 2, -69), p)], behind: (sh, h) => plate(h, 33), after: (sh, h) => { grip(h); knob(h); } });
  },
  'incline-press': p => {
    pad([206, 240], [248, 236], 14); pad([196, 232], [132, 146], 15); beam([[222, 246], [222, F - 3]], 9); beam([[160, 192], [186, F - 3]], 8); beam([[170, F - 4], [250, F - 4]], 7);
    side({ hip: [219, 212], lean: -40, look: -34, feet: [flat(282)], hands: sh => [at(add(sh, 24, -18), add(sh, 10, -69), p)], behind: (sh, h, f) => plate(f, 13), after: (sh, h) => { plate(h, 15); grip(h); } });
  },
  'fly': p => {
    stack(42, p, 40); stack(358, p, 40);
    front({ c: [200, 190], hands: (s, k) => at(add(s, k * 62, -14), [200 + k * 9, 176], p), elbows: (s, k) => at(add(s, k * 33, 6), add(s, k * 13, 34), p),
      behind: h => [-1, 1].forEach(k => wheel([200 + k * 128, 78])), held: h => [-1, 1].forEach(k => { rope([200 + k * 128, 78], h[k]); grip(h[k], 0); }) });
  },
  'lateral-raise': p => {
    stack(70, p, 60);
    const low = [106, F - 20];
    front({ c: [206, 190], elbows: (s, k) => k > 0 ? swing(s, UPPER, mix(10, 84, p)) : add(s, -24, 26), hands: (s, k) => k > 0 ? swing(swing(s, UPPER, mix(10, 84, p)), FORE, mix(-12, 92, p)) : add(s, 6, 46),
      mid: h => { rope(low, h[1]); wheel(low); }, held: h => grip(h[1]) });
  },
  'overhead-triceps': p => overheadTriceps(p, false),
  'pull-up': p => {
    beam([[84, F - 3], [84, 46], [316, 46], [316, F - 3]], 9);
    const y = mix(171, 126, p);
    front({ c: [200, y], feet: [9, mix(84, 78, p)], tiptoe: 1, hands: (s, k) => [200 + k * 50, 47], armBend: 1, held: h => [-1, 1].forEach(k => grip(h[k])) });
  },
  'chest-row': p => {
    beam([[214, 226], [224, F - 3]], 9); beam([[150, F - 4], [262, F - 4]], 7); beam([[178, 250], [176, F - 3]], 8);
    side({ hip: [152, 204], lean: 48, look: 30, feet: [{ p: [112, F - 14], a: 22 }, { p: [124, F - 16], a: 22 }], hands: sh => [at(add(sh, 6, 68), add(sh, -14, 34), p)],
      behind: (sh, h, f) => { plate(f, 13); pad([181, 228], [229, 180], 14); }, after: (sh, h) => { plate(h, 15); grip(h); } });
  },
  'cable-row': p => row(p, false),
  'rear-delt': p => {
    beam([[200, F - 3], [200, 54]], 13); pad([200, 96], [200, 168], 34);
    front({ c: [200, 206], back: 1, armsBehind: 1, open: p, knees: [34, 15], feet: [36, 74], elbows: (s, k) => at(add(s, k * 12, 2), add(s, k * 35, 2), p), hands: (s, k) => at(add(s, -k * 14, -4), add(s, k * 67, -4), p),
      behind: h => [-1, 1].forEach(k => { beam([[200, 58], [h[k][0], 70], [h[k][0], h[k][1] + 16]], 7); }), held: h => [-1, 1].forEach(k => p > 0.3 && grip(h[k], 0, mix(FAR, LIGHT, p))) });
    pad([176, 220], [224, 220], 15); beam([[200, 230], [200, F - 3]], 10);
  },
  'incline-curl': p => {
    pad([206, 240], [248, 236], 14); pad([196, 232], [126, 150], 15); beam([[222, 246], [222, F - 3]], 9); beam([[156, 194], [184, F - 3]], 8); beam([[170, F - 4], [250, F - 4]], 7);
    side({ hip: [219, 212], lean: -44, look: -26, feet: [flat(282)], elbows: sh => [add(sh, 2, 36)], hands: sh => [swing(add(sh, 2, 36), FORE, mix(4, 138, p))],
      behind: (sh, h, f) => plate(f, 13), after: (sh, h) => { plate(h, 15); grip(h); } });
  },
  'squat': p => {
    beam([[118, F - 3], [118, 62]], 9); beam([[290, F - 3], [290, 62]], 9); beam([[118, 64], [290, 64]], 7);
    side({ hip: [mix(166, 203, p), mix(F - 52, F - 103, p)], lean: mix(36, 5, p), look: mix(8, 0, p), feet: [flat(202)], elbows: sh => [add(sh, mix(-20, -14, p), 29)], hands: sh => [add(sh, mix(-5, -7, p), -8)],
      behind: sh => plate(add(sh, -12, -8), 34), after: sh => knob(add(sh, -12, -8)) });
  },
  'rdl': p => {
    side({ hip: [mix(164, 200, p), mix(F - 97, F - 103, p)], lean: mix(72, 3, p), look: mix(44, 0, p), feet: [flat(202)], hands: sh => [[mix(224, 216, p), sh[1] + 68]], behind: (sh, h) => plate(h, 33), after: (sh, h) => { grip(h); knob(h); } });
  },
  'leg-extension': p => {
    const hip = [170, 204], k = [219, 202], a = mix(-12, 82, p), ank = swing(k, SHIN, a);
    stack(74, p, 120); pad([146, 226], [214, 224], 15); pad([138, 216], [122, 132], 15); beam([[180, 234], [180, F - 3]], 10); beam([[150, F - 4], [236, F - 4]], 7);
    side({ hip, lean: -10, look: -2, knees: [k], feet: [{ p: ank, a: -a }], hands: [[168, 222]], behind: () => beam([k, swing(k, 40, a)], 6), after: () => { const r = add(swing(k, 36, a), ...turn(14, 0, -a)); blob([r], [8.5], KIT); g.fillStyle = shade(KIT_IN); disc(r, 5.5); } });
  },
  'leg-curl': p => {
    const hip = [170, 204], k = [219, 202], a = mix(80, -28, p), ank = swing(k, SHIN, a);
    stack(74, p, 120); pad([146, 226], [210, 224], 15); pad([138, 216], [122, 132], 15); beam([[180, 234], [180, F - 3]], 10); beam([[150, F - 4], [236, F - 4]], 7);
    side({ hip, lean: -10, look: -2, knees: [k], feet: [{ p: ank, a: -a }], hands: [[208, 172]], behind: () => beam([k, swing(k, 40, a)], 6),
      before: () => { const r = add(swing(k, 37, a), ...turn(-15, 0, -a)); blob([r], [8.5], KIT); g.fillStyle = shade(KIT_IN); disc(r, 5.5); beam([[206, 170], [206, 182]], 6); pad([194, 182], [220, 182], 12); }, after: (sh, h) => grip(h) });
  },
  'standing-calf': p => {
    const toe = [214, F - 24], a = mix(-20, 36, p), ank = add(toe, ...turn(-20, -10, a)), foot = { p: ank, a };
    beam([[300, F - 3], [300, 48]], 10); pad([204, F - 11], [248, F - 11], 21);
    const hip = add(ank, 0, -95);
    side({ hip, lean: 2, look: 0, feet: [foot], hands: sh => [add(sh, 30, -6)],
      behind: sh => { beam([[300, sh[1] + 10], add(sh, 24, -17), add(sh, -10, -17)], 8); }, after: (sh, h) => { pad(add(sh, -14, -16), add(sh, 12, -16), 12); grip(h); } });
  },
  'shoulder-press': p => {
    pad([200, 140], [200, 210], 46);
    const r = front({ c: [200, 212], knees: [36, 14], feet: [40, 70], hands: (s, k) => at(add(s, k * 24, -20), add(s, -k * 4, -69), p), armBend: 1,
      behind: () => { pad([172, 228], [228, 228], 15); beam([[200, 236], [200, F - 3]], 10); }, held: h => [-1, 1].forEach(k => { dumbbell(h[k]); grip(h[k]); }) });
  },
  'chest-press': p => {
    stack(74, p, 90); pad([142, 238], [206, 236], 15); pad([138, 226], [126, 134], 15); beam([[172, 246], [172, F - 3]], 10); beam([[150, F - 4], [214, F - 4]], 7);
    side({ hip: [166, 214], lean: -8, look: -2, feet: seatFeet, hands: sh => [at(add(sh, 30, 16), add(sh, 69, 10), p)],
      behind: (sh, h) => { beam([[mix(176, 186, p), 60], add(h, 4, -34), add(h, 4, 12)], 7); beam([[110, 60], [mix(176, 186, p), 60]], 7); knob([mix(176, 186, p), 60]); }, after: (sh, h) => { beam([add(h, 2, -11), add(h, 2, 11)], 5); grip(h, 90); } });
  },
  'pulldown': p => {
    stack(336, p, pulldownTop); beam([[336, pulldownTop], [196, pulldownTop]], 8);
    pad([136, 238], [190, 238], 15); beam([[162, 246], [162, F - 3]], 10); beam([[150, F - 4], [330, F - 4]], 7);
    side({ hip: [160, 216], lean: mix(-4, -14, p), look: mix(-14, -8, p), feet: [flat(224)], hands: sh => [at(add([160, 216], 22, -121), add([160, 216], 24, -56), p)],
      before: (sh, h) => { const top = add(h, 10, -18); rope([204, pulldownTop + 6], top); beam([add(h, -4, 0), top, add(h, 14, 0)], 4); wheel([204, pulldownTop + 6]); },
      after: (sh, h) => { grip(h, 90); beam([[256, F - 6], [256, 196], [214, 196]], 6); pad([196, 194], [222, 194], 12); } });
  },
  'row': p => { g.save(); g.translate(W, 0); g.scale(-1, 1); row(p, true); g.restore(); },
  'db-lateral': p => {
    front({ c: [200, 190], elbows: (s, k) => swing(s, UPPER, k * mix(10, 84, p)), hands: (s, k) => swing(swing(s, UPPER, k * mix(10, 84, p)), FORE, k * mix(4, 96, p)), held: h => [-1, 1].forEach(k => { dumbbell(h[k], k * mix(0, 8, p)); grip(h[k]); }) });
  },
  'arms-superset': (p, part) => part ? cableCurlAway(p) : overheadTriceps(p, true),
  'split-squat': p => {
    pad([78, F - 46], [134, F - 46], 15); beam([[90, F - 38], [86, F - 3]], 8); beam([[124, F - 38], [128, F - 3]], 8);
    side({ hip: [mix(186, 194, p), mix(F - 54, F - 99, p)], lean: mix(18, 8, p), look: 4, feet: [flat(224), { p: [118, F - 62], a: 168 }], hands: sh => [add(sh, 2, 69)],
      behind: (sh, h, f) => plate(f, 12), after: (sh, h) => { plate(h, 15); grip(h); } });
  },
  'hip-thrust': p => {
    const sh = [142, F - 78], a = mix(34, 0, p), hip = [sh[0] + TORSO * Math.cos(rad(a)), sh[1] + TORSO * Math.sin(rad(a))], bar = add(hip, 5, -26);
    pad([96, F - 48], [150, F - 48], 18); beam([[106, F - 38], [104, F - 3]], 8); beam([[140, F - 38], [142, F - 3]], 8);
    side({ hip, lean: a - 90, look: mix(-34, -72, p), feet: [flat(256)], hands: [add(bar, -12, 0)], armBend: 1, behind: () => plate(bar, 34), after: (s, h) => { grip(h); knob(bar); } });
  },
  'lower-leg-curl': p => {
    const hip = [196, 206], k = [148, 208], a = mix(-86, -206, p), ank = swing(k, SHIN, a);
    stack(340, p, 120); pad([138, 230], [292, 230], 15); beam([[166, 240], [166, F - 3]], 9); beam([[276, 240], [276, F - 3]], 9); beam([[150, F - 4], [316, F - 4]], 7);
    side({ hip, lean: 90, look: 62, knees: [k, add(k, 5, -3)], feet: [{ p: ank, a: -a }, { p: add(ank, 5, -3), a: -a }], hands: [[268, 246]], armBend: -1, behind: () => beam([k, swing(k, 42, a)], 6),
      after: (sh, h) => { const r = add(swing(k, 35, a), ...turn(-15, 0, -a)); blob([r], [8.5], KIT); g.fillStyle = shade(KIT_IN); disc(r, 5.5); grip(h); } });
  },
  'leg-press': p => {
    const hip = [146, 236], d = 34, dir = [Math.cos(rad(d)), -Math.sin(rad(d))], reach = mix(50, 91, p), on = (r, n) => [hip[0] + dir[0] * r - dir[1] * n, hip[1] + dir[1] * r + dir[0] * n];
    const ank = on(reach, -14);
    beam([on(30, 44), on(236, 44)], 8); beam([on(226, 44), [on(226, 44)[0], F - 3]], 8); beam([on(44, 44), [on(44, 44)[0], F - 3]], 8);
    pad([130, 258], [172, 260], 15); pad([126, 250], [66, 172], 16); beam([[94, 216], [104, F - 3]], 8); beam([[88, F - 4], [330, F - 4]], 7);
    beam([on(reach + 18, -48), on(reach + 18, 34)], 10); beam([on(reach + 18, 22), on(reach + 58, 22)], 8); plate(on(reach + 48, 6), 30);
    side({ hip, lean: -42, look: -18, feet: [{ p: ank, a: -90 - d + 0 }], hands: [[164, 250]], legBend: -1, after: (sh, h) => { beam([add(h, 0, 2), add(h, 0, 16)], 5); grip(h); } });
  },
  'seated-calf': p => {
    const toe = [232, F - 24], a = mix(-20, 34, p), ank = add(toe, ...turn(-20, -10, a)), hip = [164, 206], k = ik(hip, ank, THIGH, SHIN, -1), top = add(k, -6, -20);
    pad([136, 230], [188, 230], 15); beam([[162, 240], [162, F - 3]], 10); beam([[140, F - 4], [318, F - 4]], 7); pad([222, F - 11], [262, F - 11], 21);
    side({ hip, lean: 2, look: 4, feet: [{ p: ank, a }], hands: [add(top, 10, -20)],
      behind: () => { beam([[302, F - 6], [302, 214]], 8); beam([[302, 214], top], 7); plate([274, mix(214, top[1], 0.45)], 25); }, after: (sh, h) => { pad(add(top, -14, 0), add(top, 14, 0), 13); beam([add(top, 10, -6), h], 5); grip(h); } });
  },
  'sit-up': p => {
    const lean = mix(-88, 8, p);
    pad([104, F - 3], [296, F - 3], 8);
    side({ hip: [206, F - 30], lean, look: mix(-76, 14, p), feet: [flat(272, F - 17)], hands: sh => [add(sh, ...turn(22, 20, lean)), add(sh, ...turn(27, 12, lean))], after: (sh, h) => grip(h) });
  },
  'back-extension': p => {
    const ank = [132, 244], hip = [199, 177], lean = mix(128, 45, p), leg = (along, out) => add(hip, ...turn(out, along, 45)); // the legs stay at 45 degrees
    beam([[104, F - 4], [262, F - 4]], 7); beam([leg(34, 30), [leg(34, 30)[0], F - 3]], 9); beam([add(ank, ...turn(4, 18, 45)), [leg(34, 30)[0], F - 24]], 7);
    beam([add(ank, ...turn(-18, -8, 45)), add(ank, ...turn(-18, 15, 45)), add(ank, ...turn(30, 15, 45))], 8);
    side({ hip, lean, look: mix(112, 40, p), feet: [{ p: ank, a: 45 }], hands: sh => [add(sh, ...turn(22, 20, lean)), add(sh, ...turn(27, 12, lean))],
      before: () => { pad(leg(14, 24), leg(50, 24), 15); const r = add(ank, ...turn(-16, -8, 45)); blob([r], [8.5], KIT); g.fillStyle = shade(KIT_IN); disc(r, 5.5); }, after: (sh, h) => grip(h) });
  },
};

// ---------- stopwatch ----------
/** A stopwatch counting down: its ring of 60 marks runs out clockwise as the rest does.
 *  @param left, total ms  @param o paused; over: the rest is done; lit: false in the dark half of the blink */
function drawClock(ctx, left, total, palette, { paused, over, lit = true } = {}) {
  g = ctx; ramp = palette === 'gray' ? GRAY : HUES[palette] || HUES.phosphor;
  const c = [200, 173], R = 116, out = (r, turns) => swing(c, r, 180 - 360 * turns), part = over ? 0 : left / total;
  g.fillStyle = shade(INK); g.fillRect(0, 0, W, H);
  line([[200, 37], [200, 53]], 16, KIT); line([[186, 29], [214, 29]], 14, LIGHT * 0.8);                     // crown; with it, the watch is as far from the top as from the bottom
  for (const k of [-1, 1]) line([out(R + 8, k * 0.115), out(R + 16, k * 0.115)], 13, KIT);                  // pushers
  for (const [r, t] of [[R + 9, KIT], [R + 4, INK], [R, KIT_IN * 0.6]]) { g.fillStyle = shade(t); disc(c, r); }
  for (let i = 0; i < 60; i++) line([out(R - 8, i / 60), out(R - (i % 5 ? 16 : 22), i / 60)], i % 5 ? 3 : 5, i / 60 < part ? (i % 5 ? 0.7 : LIGHT) : 0.2);
  if (!over) line([out(R - 30, part), out(R - 4, part)], 5, LIGHT);
  const text = (s, size, y, tone) => {
    g.font = `400 ${size}px 'Share Tech Mono', ui-monospace, Consolas, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = g.strokeStyle = shade(tone); g.lineJoin = 'round'; g.lineWidth = size * 0.035; g.strokeText(s, c[0], y); g.fillText(s, c[0], y);
  };
  if (over) { text('GO', 96, c[1] + 4, lit ? LIGHT : 0.45); return; }
  const s = Math.ceil(left / 1000);
  text(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 72, c[1] - 11, paused ? 0.6 : LIGHT);
  text(paused ? 'PAUSED' : 'REST', 22, c[1] + 39, 0.62);
}

// ---------- timing ----------
const FRAMES = 44, FRAME_MS = 50; /**< one rep; TOP below is the frame at the end of the lift */
const ease = x => x * x * (3 - 2 * x);
/** Where the rep is at t (0-1): lift, short hold, slower way back, pause at the start. `pause`: longer pause at the start. */
function rep(t, pause) {
  const [up, hold, down] = pause ? [0.26, 0.08, 0.36] : [0.34, 0.1, 0.42];
  return t < up ? ease(t / up) : t < up + hold ? 1 : t < up + hold + down ? 1 - ease((t - up - hold) / down) : 0;
}
const PAUSED = new Set(['standing-calf']);
const frameCount = id => id === 'arms-superset' ? FRAMES * 4 : FRAMES;
/** Which of a superset's two exercises frame n shows: it does two reps of each. */
const partAt = (id, n) => id === 'arms-superset' && n >= FRAMES * 2 ? 1 : 0;
/** Draw frame n (fractions too) of an exercise in the colors of `palette` (or 'gray'), filling a stage of W x H. */
function draw(ctx, id, n, palette) {
  g = ctx; ramp = palette === 'gray' ? GRAY : HUES[palette] || HUES.phosphor;
  const t = (n % FRAMES) / FRAMES, p = rep(t, PAUSED.has(id)), before = rep((t - 0.03 + 1) % 1, PAUSED.has(id));
  effort = Math.min(1, p * 1.1); sway = (p - before) * 26;
  g.fillStyle = shade(INK); g.fillRect(0, 0, W, H);
  floor();
  EXERCISES[id](p, partAt(id, n));
}
/** Which one is drawn, where the plan gives a choice. */
const SHOWN = { 'fly': 'cable fly', 'pull-up': 'pull-up', 'squat': 'back squat', 'lower-leg-curl': 'lying leg curl', 'sit-up': 'without added weight', 'back-extension': 'without added weight' };
return { W, H, FRAME_MS, TOP: 17, HUES, SHOWN, ids: Object.keys(EXERCISES), frameCount, partAt, draw, drawClock };
})();

if (typeof module !== 'undefined') module.exports = { COACH };
