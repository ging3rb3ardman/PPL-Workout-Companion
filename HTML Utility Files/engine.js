/**
 * @file engine.js
 * @brief Dates, ticks and weights: which session a date has, what's been done, and how heavy. Pure logic, no DOM and no clock.
 *
 * Every function that needs the time takes a Date, so test.js can run any day of the week under Node.
 *
 * @par Map of this file
 * - **dates**: local calendar days, the Monday-to-Sunday week round a date
 * - **ticks**: the state of one day's workout, per exercise and set
 * - **weights**: what was lifted on a date, filled in from the time before
 * - **saved data**: rebuilding the log from storage without trusting it
 *
 * @par State
 * The log is `{ days: { 'YYYY-MM-DD': { exerciseId: { ticks: [bool] } } } }`. Ticks belong to a calendar
 * date, not to a weekday, so each week starts clean and older weeks are kept. A superset's ticks run part by
 * part: all of part 1's sets, then all of part 2's.
 *
 * Weights are a record of their own, so resetting a day leaves them: `{ exerciseId: { 'YYYY-MM-DD': { w: [number or null],
 * unit: 'lb' | 'kg', auto?: true } } }`, one number per part. `auto`: filled in from the time before, not typed.
 */

// ---------- dates ----------
/** 0 = Monday … 6 = Sunday (Date.getDay() starts on Sunday). */
const dayIndex = date => (date.getDay() + 6) % 7;
/** A date's key in the log: its local calendar day. Not toISOString(), which is UTC and rolls over hours early or late. */
const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** The seven dates, Monday first, of the week `date` falls in (local midnights; safe across clock changes). */
const weekDates = date => Array.from({ length: 7 }, (_, i) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - dayIndex(date) + i));
/** The plan's entry for a date. @param week the plan (#WEEK)  @param date any time on that day */
const planFor = (week, date) => week[dayIndex(date)];

// ---------- ticks ----------
/** How many boxes an exercise has: its sets, times the exercises in a superset. */
const tickCount = ex => ex.sets * (ex.parts?.length || 1);
const blankExercise = ex => ({ ticks: Array(tickCount(ex)).fill(false) });
/** An exercise's state on a day (blank if untouched; doesn't write). @param log the log  @param key a dateKey()  @param ex the exercise */
const stateOf = (log, key, ex) => log.days[key]?.[ex.id] || blankExercise(ex);
/** The same, but stored in the log, ready to be changed. */
function editable(log, key, ex) {
  const day = (log.days[key] ||= {});
  return (day[ex.id] ||= blankExercise(ex));
}
/** 'todo' | 'active' (some sets ticked) | 'done'. */
function statusOf(st) {
  const n = st.ticks.filter(Boolean).length;
  return n === 0 ? 'todo' : n < st.ticks.length ? 'active' : 'done';
}
const isDone = st => statusOf(st) === 'done';
/** The shortest rest in a text like '1.5–2 min', in seconds. */
const restSeconds = text => parseFloat(text) * 60;
/** Whether box `i`, just ticked, is followed by a rest. In a superset that's once the same set of every part is done. */
const restDue = (ex, st, i) => st.ticks.every((on, j) => on || j % ex.sets !== i % ex.sets);
/** Tick or untick one set. */
function setTick(log, key, ex, i, on) { editable(log, key, ex).ticks[i] = !!on; }
/** Tick or untick every set of an exercise. */
function setAll(log, key, ex, on) { editable(log, key, ex).ticks.fill(!!on); }
/** Forget everything ticked on a day. */
function resetDay(log, key) { delete log.days[key]; }
/** A day's totals. `sets` counts every box, so a superset of two counts both.
 *  @return `{ sets, done, complete, started }`; complete = every exercise done */
function progress(log, key, day) {
  const list = (day.exercises || []).map(ex => stateOf(log, key, ex));
  const sum = f => list.reduce((n, st) => n + f(st), 0);
  const done = sum(st => st.ticks.filter(Boolean).length);
  return { sets: sum(st => st.ticks.length), done, complete: list.length > 0 && list.every(isDone), started: done > 0 };
}
/** The next exercise with something left, looking down from `afterId` and then from the top; null when none.
 *  @param afterId an exercise id, or null to start at the top */
function nextUnfinished(log, key, day, afterId = null) {
  const list = day.exercises || [], from = list.findIndex(ex => ex.id === afterId) + 1;
  return [...list.slice(from), ...list.slice(0, from)].find(ex => !isDone(stateOf(log, key, ex)))?.id ?? null;
}

// ---------- weights ----------
const UNITS = ['lb', 'kg'], MAX_WEIGHT = 2000;
const partCount = ex => ex.parts?.length || 1;
/** What someone typed as a weight: a number, null for none (empty or 0), undefined if it isn't one. A decimal comma is fine. */
function parseWeight(text) {
  const s = String(text).trim().replace(',', '.');
  if (s === '') return null;
  const w = /^(\d+\.?\d*|\.\d+)$/.test(s) ? Math.round(s * 100) / 100 : NaN;
  return w >= 0 && w <= MAX_WEIGHT ? w || null : undefined;
}
/** A weight in another unit, to the nearest half. */
const convertWeight = (w, from, to) => w == null || from === to ? w : Math.round(w * (to === 'kg' ? 0.45359237 : 1 / 0.45359237) * 2) / 2;
/** The latest weight of an exercise's part before a date. @return `{ key, w }` in `unit`, or null */
function lastWeight(weights, ex, part, before, unit) {
  const days = weights[ex.id] || {}, key = Object.keys(days).filter(k => k < before && days[k].w[part] != null).sort().at(-1);
  return key ? { key, w: convertWeight(days[key].w[part], days[key].unit, unit) } : null;
}
/** What each part's field shows on a date: that day's entry, else the weight from the time before. Doesn't write. */
function weightsOn(weights, ex, key, unit) {
  const e = weights[ex.id]?.[key];
  return Array.from({ length: partCount(ex) }, (_, p) => e ? convertWeight(e.w[p], e.unit, unit) : lastWeight(weights, ex, p, key, unit)?.w ?? null);
}
/** Record a typed weight; a superset's other part keeps what its field shows. */
function setWeight(weights, ex, key, part, w, unit) {
  const all = weightsOn(weights, ex, key, unit);
  all[part] = w;
  (weights[ex.id] ||= {})[key] = { w: all, unit };
}
/** Keep the filled-in weight in step with the ticks: the first tick records it as that day's, and with no ticks left it's
 *  forgotten again. Typed weights are never touched. @param started whether the exercise has a tick that day */
function settleWeight(weights, ex, key, started, unit) {
  const e = weights[ex.id]?.[key];
  if (started && !e) {
    const w = weightsOn(weights, ex, key, unit);
    if (w.some(x => x != null)) (weights[ex.id] ||= {})[key] = { w, unit, auto: true };
  } else if (!started && e?.auto) {
    delete weights[ex.id][key];
    if (!Object.keys(weights[ex.id]).length) delete weights[ex.id];
  }
}
/** Every recorded weight of a part, newest first: `[{ key, w }]` in `unit`. */
const weightHistory = (weights, ex, part, unit) => Object.entries(weights[ex.id] || {}).filter(([, e]) => e.w[part] != null)
  .sort(([a], [b]) => (a < b ? 1 : -1)).map(([key, e]) => ({ key, w: convertWeight(e.w[part], e.unit, unit) }));

// ---------- saved data ----------
/** A date from its key, or null if there's no such day (2026-02-31 and the like). */
function keyDate(key) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(key), date = m && new Date(+m[1], m[2] - 1, +m[3]);
  return date && dateKey(date) === key ? date : null;
}
/** Rebuild the log from whatever storage held: real dates, that weekday's exercises and booleans only. Anything else
 *  (damaged data, exercises no longer in the plan, the skips of v0007 and earlier) is dropped. If a plan change gave an exercise more or fewer
 *  sets, the ticks that still fit are kept.
 *  @param raw parsed JSON, or null  @param week the plan  @return a clean log */
function cleanLog(raw, week) {
  const log = { days: {} };
  const days = raw && typeof raw === 'object' && raw.days && typeof raw.days === 'object' ? raw.days : {};
  for (const [key, saved] of Object.entries(days)) {
    const date = keyDate(key);
    if (!date || !saved || typeof saved !== 'object') continue;
    for (const ex of planFor(week, date).exercises || []) {
      const st = Object.hasOwn(saved, ex.id) ? saved[ex.id] : null;
      if (!st || !Array.isArray(st.ticks)) continue;
      const clean = { ticks: blankExercise(ex).ticks.map((_, i) => st.ticks[i] === true) };
      if (clean.ticks.some(Boolean)) (log.days[key] ||= {})[ex.id] = clean;
    }
  }
  return log;
}
/** The same for the weights: known exercises, real dates and possible weights only. */
function cleanWeights(raw, week) {
  const out = {}, from = raw && typeof raw === 'object' ? raw : {};
  for (const ex of week.flatMap(d => d.exercises || [])) {
    const days = Object.hasOwn(from, ex.id) && from[ex.id] && typeof from[ex.id] === 'object' ? from[ex.id] : {};
    for (const [key, e] of Object.entries(days)) {
      if (!keyDate(key) || !Array.isArray(e?.w) || !UNITS.includes(e.unit)) continue;
      const w = Array.from({ length: partCount(ex) }, (_, p) => typeof e.w[p] === 'number' ? parseWeight(e.w[p]) ?? null : null);
      if (e.auto === true && w.every(x => x == null)) continue;
      (out[ex.id] ||= {})[key] = { w, unit: e.unit, ...(e.auto === true && { auto: true }) };
    }
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { dayIndex, dateKey, weekDates, planFor, tickCount, stateOf, statusOf, isDone, restSeconds, restDue, setTick, setAll, resetDay, progress, nextUnfinished, cleanLog,
  UNITS, parseWeight, convertWeight, lastWeight, weightsOn, setWeight, settleWeight, weightHistory, keyDate, cleanWeights };
