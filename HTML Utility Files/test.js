/**
 * @file test.js
 * @brief Checks for the plan and the engine. Run with `node test.js`, or open test-runner.html (written by build.ps1).
 *
 * - **plan vs note**: every exercise in plan.config.js against the tables in Notes/, and the added ones against its footnote (needs Node to read the file, and
 *   the note itself, which isn't in the repository; skipped without them). Also the research summary's links
 * - **examples**: coach.js has a drawing for every exercise and no others, each draws without a bad number, in one hue (Node only)
 * - **the TV**: the warm-up runs dot, line, picture and ends at full size (Node only)
 * - **dates**: weekday detection, week boundaries, local midnight, clock changes
 * - **ticks**: statuses, supersets, totals, what's next
 * - **rest**: how long, and after which sets
 * - **weights**: reading what's typed, filling in from the time before, units
 * - **saved data**: damaged and hostile logs
 */
const assert = require('assert');
const { WEEK, REST } = require('./plan.config.js');
const E = require('./engine.js');
let n = 0;
const eq = (a, b, m) => { n++; assert.strictEqual(a, b, m && `${m}: got ${a}, expected ${b}`); };
const day = id => WEEK.find(d => d.id === id);

// ---------- plan vs note ----------
const fs = typeof process !== 'undefined' && process.versions?.node ? require('fs') : null;
const notePath = fs && `${__dirname}/../Notes/Research-based PPL weekly workout schedule.md`;
const hasNote = !!fs && fs.existsSync(notePath);
if (hasNote) {
  const note = fs.readFileSync(notePath, 'utf8');
  // The research summary links to exactly what the note links to, and cites every source it lists.
  const { RESEARCH } = require('./research.config.js'), src = RESEARCH.sources;
  const links = [...new Set([...note.matchAll(/\]\((https?:[^)\s]+)\)/g)].map(m => m[1]))].sort();
  eq(links.length > 0, true, 'links in the note');
  eq(Object.values(src).map(s => s.url).sort().join('\n'), links.join('\n'), 'research links');
  eq([...new Set(RESEARCH.findings.flatMap(f => f.from))].sort().join(), Object.keys(src).sort().join(), 'sources cited');
  for (const s of Object.values(src)) if (!s.altOnly) eq(note.includes(`[${s.title}](${s.url})`), true, `title and link of ${s.short}`);
  const section = note.split('## Weekly schedule')[1].split('### Weekly volume')[0];
  const days = section.split(/\r?\n### /).slice(1);
  eq(days.length, 7, 'days in the note');
  days.forEach((text, i) => {
    const [title, ...lines] = text.split(/\r?\n/), [, name, focus] = /— (\w+)(?: \((.+)\))?/.exec(title);
    eq(WEEK[i].name, name, title);
    eq((WEEK[i].focus || '').toLowerCase(), focus || '', `${title} focus`);
    const rows = lines.filter(l => /^\|/.test(l)).slice(2).map(l => l.split('|').slice(1, 4).map(s => s.trim()));
    const exs = (WEEK[i].exercises || []).filter(x => !x.added);
    eq(exs.length, rows.length, `${title} exercises`);
    rows.forEach(([exName, setsReps, rir], j) => {
      const ex = exs[j];
      eq(ex.source || ex.name, exName, title);
      eq(`${ex.sets} × ${ex.reps.join('–')}${ex.unit ? ` ${ex.unit}` : ''}`, setsReps, exName);
      eq(ex.rir, rir, `${exName} RIR`);
    });
    if (WEEK[i].note) eq(lines.join('\n').includes(WEEK[i].note), true, `${title} note`);
  });
  const footnote = /^\[\^core\]: (.+)$/m.exec(note)?.[1] || '';
  const added = WEEK.flatMap((d, i) => (d.exercises || []).filter(x => x.added).map(x => `${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}: ${x.name}, ${x.sets} × ${x.reps.join('–')}, RIR ${x.rir} (`));
  for (const text of added) eq(footnote.includes(text), true, `in the footnote: ${text}`);
  eq(footnote.split(' × ').length - 1, added.length, 'every exercise of the footnote');
}
for (const d of WEEK) if (!d.rest) {
  eq(new Set(d.exercises.map(x => x.id)).size, d.exercises.length, `${d.id}: unique ids`);
  const hard = d.exercises.reduce((s, x) => s + E.tickCount(x), 0);
  eq(hard >= 14 && hard <= 18, true, `${d.id}: 14–18 hard sets, as the note says (${hard})`);
}

// ---------- examples ----------
if (fs) {
  const { COACH } = require('./coach.js');
  eq([...COACH.ids].sort().join(), WEEK.flatMap(d => (d.exercises || []).map(x => x.id)).sort().join(), 'an example per exercise');
  global.Path2D = class { constructor(d) { if (/NaN|undefined|Infinity/.test(d)) throw new Error(`bad path ${d}`); } };
  for (const palette of Object.keys(COACH.HUES)) for (const id of COACH.ids) {
    const bad = [], hues = new Set();
    const ctx = new Proxy({}, { get: (_, k) => (...a) => { if (a.some(x => typeof x === 'number' && !Number.isFinite(x))) bad.push(k); },
      set: (_, k, v) => { if (/Style$/.test(k)) hues.add(/^hsl\((\d+) [\d.e-]+% [\d.]+%\)$/.exec(v)?.[1]); return true; } });
    for (let i = 0; i < COACH.frameCount(id); i++) COACH.draw(ctx, id, i, palette);
    eq(bad.join(), '', `${id}: numbers`);
    eq([...hues].join(), String(COACH.HUES[palette].hue), `${id}: one hue in ${palette}`);
  }
  const said = [], watch = new Proxy({}, { get: (_, k) => (...a) => { if (k === 'fillText') said.push(a[0]); if (a.some(x => typeof x === 'number' && !Number.isFinite(x))) throw new Error(`stopwatch: ${k}`); }, set: () => true });
  for (const ms of [120000, 119001, 90000, 61000, 59999, 1, 0]) COACH.drawClock(watch, ms, 120000, 'ember');
  COACH.drawClock(watch, 0, 120000, 'ember', { over: true });
  eq(said.filter(s => s !== 'REST').join(), '2:00,2:00,1:30,1:01,1:00,0:01,0:00,GO', 'the stopwatch counts whole seconds');
}

// ---------- the TV ----------
if (fs) {
  const { TV } = require('./tv.js'), read = (set, k, t) => TV.curveAt(set[k], t);
  for (const k of Object.keys(TV.WARM)) for (let t = 0; t <= 1; t += 0.01) if (!(read(TV.WARM, k, t) >= 0 && read(TV.WARM, k, t) <= 1.25)) throw new Error(`${k} at ${t}`);
  eq([read(TV.WARM, 'width', 1), read(TV.WARM, 'height', 1), read(TV.WARM, 'spot', 1), read(TV.WARM, 'bright', 1)].join(), '1,1,0,1', 'warmed up: full size, sharp');
  eq(read(TV.WARM, 'width', 0.25) > 0.8 && read(TV.WARM, 'height', 0.25) < 0.02, true, 'a line before a picture');
  eq(read(TV.WARM, 'height', 0.67) > 1.15, true, 'overshoots');
  eq(read(TV.OFF, 'bright', 1), 0, 'ends dark');
}

// ---------- dates ----------
// 2026-12-14 is a Monday.
['push', 'pull', 'legs', 'rest-thu', 'upper', 'lower', 'rest-sun'].forEach((id, i) => {
  eq(E.planFor(WEEK, new Date(2026, 11, 14 + i, 12)).id, id, `weekday ${i}`);
  eq(E.planFor(WEEK, new Date(2026, 11, 14 + i, 0, 0, 0)).id, id, `weekday ${i} at 00:00`);
  eq(E.planFor(WEEK, new Date(2026, 11, 14 + i, 23, 59, 59)).id, id, `weekday ${i} at 23:59`);
  eq(E.dateKey(E.weekDates(new Date(2026, 11, 14 + i, 12))[0]), '2026-12-14', `week start from weekday ${i}`);
});
eq(E.dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05', 'local day, zero-padded');
eq(E.weekDates(new Date(2027, 0, 1)).map(E.dateKey).join(), '2026-12-28,2026-12-29,2026-12-30,2026-12-31,2027-01-01,2027-01-02,2027-01-03', 'week across New Year');
eq(E.weekDates(new Date(2026, 2, 8, 12)).map(E.dateKey).join(), '2026-03-02,2026-03-03,2026-03-04,2026-03-05,2026-03-06,2026-03-07,2026-03-08', 'week of a US clock change');
eq(E.weekDates(new Date(2028, 1, 29)).map(E.dateKey)[1], '2028-02-29', 'leap day');

// ---------- ticks ----------
const log = { days: {} }, K = '2026-12-14', push = day('push'), bench = push.exercises[0];
eq(E.statusOf(E.stateOf(log, K, bench)), 'todo', 'untouched');
eq(Object.keys(log.days).length, 0, 'reading writes nothing');
E.setTick(log, K, bench, 1, true);
eq(E.statusOf(E.stateOf(log, K, bench)), 'active', 'one set');
eq(E.progress(log, K, push).done, 1, 'one set counted');
eq(E.progress(log, K, push).sets, 15, 'push sets');
eq(E.progress(log, '2026-12-21', push).done, 0, 'next Monday starts clean');
E.setTick(log, K, bench, 0, true); E.setTick(log, K, bench, 2, true);
eq(E.statusOf(E.stateOf(log, K, bench)), 'done', 'all sets');
eq(E.nextUnfinished(log, K, push, 'bench'), 'incline-press', 'next one down');
E.setTick(log, K, bench, 0, false);
eq(E.statusOf(E.stateOf(log, K, bench)), 'active', 'unticked');
eq(E.nextUnfinished(log, K, push, 'overhead-triceps'), 'bench', 'wraps to the one left open above');
push.exercises.slice(1).forEach(x => E.setAll(log, K, x, true));
eq(E.progress(log, K, push).complete, false, 'one set left: not finished');
E.setTick(log, K, bench, 0, true);
eq(E.progress(log, K, push).complete, true, 'every set done: finished');
eq(E.nextUnfinished(log, K, push, 'fly'), null, 'nothing left');
E.resetDay(log, K);
eq(E.progress(log, K, push).started, false, 'reset');
const sup = day('upper').exercises.find(x => x.parts);
eq(E.tickCount(sup), 4, 'superset: 2 sets of 2 exercises');
eq(E.progress(log, K, day('rest-thu')).complete, false, 'a rest day has nothing to finish');
eq(E.nextUnfinished(log, K, day('rest-thu')), null, 'a rest day has nothing next');

// ---------- rest ----------
eq([E.restSeconds(REST.compound), E.restSeconds(REST.isolation)].join(), '120,90', 'the shortest rest of each kind, in seconds');
eq(WEEK.flatMap(d => d.exercises || []).every(x => E.restSeconds(REST[x.kind]) > 0), true, 'every exercise has a rest');
eq(E.restDue(bench, { ticks: [false, true, false] }, 1), true, 'a rest after any set');
eq([[[true, false, false, false], 0], [[true, false, true, false], 2], [[true, true, true, false], 1], [[true, true, true, true], 3]].map(([ticks, i]) => E.restDue(sup, { ticks }, i)).join(), 'false,true,false,true', 'superset: a rest once both are done');

// ---------- weights ----------
for (const [text, w] of [['135', 135], [' 62,5 ', 62.5], ['.5', 0.5], ['12.', 12], ['', null], ['0', null], ['abc', undefined], ['-5', undefined], ['1e3', undefined], ['2001', undefined], ['1.2.3', undefined]]) eq(E.parseWeight(text), w, `typed "${text}"`);
eq([E.convertWeight(100, 'kg', 'lb'), E.convertWeight(135, 'lb', 'kg'), E.convertWeight(135, 'lb', 'lb')].join(), '220.5,61,135', 'units');
const W = {}, w1 = '2026-12-07', w2 = K, w3 = '2026-12-21', shows = (k, x = bench, u = 'lb') => E.weightsOn(W, x, k, u).join();
eq(shows(w1), '', 'no weight yet');
E.settleWeight(W, bench, w1, true, 'lb');
eq(JSON.stringify(W), '{}', 'a tick without a weight records none');
E.setWeight(W, bench, w1, 0, 135, 'lb');
eq([shows(w1), shows(w2), shows(w3), shows('2026-11-30')].join('|'), '135|135|135|', 'filled in later, not earlier');
eq(E.weightHistory(W, bench, 0, 'lb').length, 1, 'filling in records nothing');
E.settleWeight(W, bench, w2, true, 'lb');
eq(E.weightHistory(W, bench, 0, 'lb').map(x => x.key + x.w).join(), `${w2}135,${w1}135`, 'a tick records it, newest first');
E.settleWeight(W, bench, w2, false, 'lb');
eq(E.weightHistory(W, bench, 0, 'lb').length, 1, 'unticked: forgotten');
E.setWeight(W, bench, w2, 0, 140, 'lb'); E.settleWeight(W, bench, w2, false, 'lb');
eq([shows(w1), shows(w2), shows(w3)].join('|'), '135|140|140', 'a typed weight stays, and is the next to fill in');
E.setWeight(W, bench, w3, 0, null, 'lb');
eq([shows(w3), shows('2026-12-28')].join('|'), '|140', 'emptied: none that day, the last real one after');
eq(shows(w2, bench, 'kg'), '63.5', 'shown in kg');
E.setWeight(W, sup, '2026-12-11', 0, 40, 'lb'); E.setWeight(W, sup, '2026-12-11', 1, 25, 'lb'); E.setWeight(W, sup, '2026-12-18', 1, 30, 'lb');
eq(shows('2026-12-25', sup), '40,30', 'superset: a weight per part');
eq(JSON.stringify(E.cleanWeights(JSON.parse(JSON.stringify(W)), WEEK)), JSON.stringify(E.cleanWeights(W, WEEK)), 'weights round trip');
eq(E.weightHistory(E.cleanWeights(W, WEEK), bench, 0, 'lb').length, 2, 'nothing lost');
for (const bad of [null, 7, 'x', [], { bench: null }, { bench: { [K]: 5 } }, { bench: { [K]: { w: 5, unit: 'lb' } } }, { bench: { [K]: { w: [5], unit: 'stone' } } }, { bench: { '2026-02-31': { w: [5], unit: 'lb' } } }, { nope: { [K]: { w: [5], unit: 'lb' } } }])
  eq(JSON.stringify(E.cleanWeights(bad, WEEK)), '{}', `damaged weights: ${JSON.stringify(bad)}`);
eq(JSON.stringify(E.cleanWeights({ bench: { [K]: { w: ['<b>'], unit: 'lb', evil: 1 } } }, WEEK)), `{"bench":{"${K}":{"w":[null],"unit":"lb"}}}`, 'only numbers');

// ---------- saved data ----------
const clean = raw => E.cleanLog(raw, WEEK);
for (const bad of [null, 5, 'x', [], {}, { days: null }, { days: [] }, { days: { [K]: null } }, { days: { [K]: { bench: 7 } } }, { days: { [K]: { bench: { ticks: 'yes' } } } }])
  eq(JSON.stringify(clean(bad)), '{"days":{}}', `damaged: ${JSON.stringify(bad)}`);
eq(JSON.stringify(clean(JSON.parse('{"days":{"__proto__":{"bench":{"ticks":[true]}},"2026-02-31":{"bench":{"ticks":[true]}},"nope":{}}}'))), '{"days":{}}', 'not dates');
const messy = clean({ days: { [K]: { bench: { ticks: [true, 1, 'true', true], skipped: 'no', evil: 1 }, squat: { ticks: [true] } } } });
eq(JSON.stringify(messy), `{"days":{"${K}":{"bench":{"ticks":[true,false,false]}}}}`, 'only true ticks, only Monday’s exercises');
eq(JSON.stringify(clean({ days: { [K]: { bench: { ticks: [true, false, false], skipped: true }, fly: { ticks: [false, false], skipped: true } } } })), `{"days":{"${K}":{"bench":{"ticks":[true,false,false]}}}}`, 'old skips are dropped, their ticks kept');
E.setTick(log, K, bench, 2, true);
eq(JSON.stringify(clean(JSON.parse(JSON.stringify(log)))), JSON.stringify(log), 'round trip');

console.log(`PASS ${n} checks${hasNote ? '' : ' (plan vs note skipped: no note here)'}`);
