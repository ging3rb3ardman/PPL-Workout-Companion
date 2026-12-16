/**
 * @file plan.config.js
 * @brief The weekly plan as data: which session each weekday has, and its exercises.
 *
 * Taken from "Weekly schedule" in `Notes/Research-based PPL weekly workout schedule.md` (the recommended 5-day
 * Push / Pull / Legs / Upper / Lower week). test.js reads that note and checks every exercise, set count, rep range
 * and RIR here against it, so the two can't drift apart. The core
 * work isn't in those tables: it's the user's own addition, in the note's footnote, and is checked against that. The page renders from this file: changing the plan is a
 * data-only change.
 *
 * @par A day
 * `{ id, name, focus?, muscles, exercises }`; a rest day is `{ id, name: 'Rest', rest: true, note? }`. #WEEK starts on Monday.
 *
 * @par An exercise
 * - `id`: unique in its day. Saved ticks are stored under it, so don't rename one once it's in use
 * - `name`: the card's title; `source`: the note's wording, when the title is shortened
 * - `sets`, `reps` [low, high], `rir` (reps in reserve: how many you could still do when you stop)
 * - `kind`: 'compound' or 'isolation', which sets the rest time (#REST). The note gives the rest times per kind but
 *   doesn't label each lift; the labels here are the usual ones
 * - `unit`: what the reps count, if not simply reps ('per leg')
 * - `parts`: superset: the exercises done back to back, each with its own ticks
 * - `weight`: what to count in the weight field, where it isn't obvious
 * - `cue`: a short how-to from the note
 * - `added`: true for the user's additions, which the note has in its footnote instead of its tables
 */

/** Rest between sets, by kind of exercise. */
const REST = { compound: '2–3 min', isolation: '1.5–2 min' };

/** Monday to Sunday. */
const WEEK = [
  { id: 'push', name: 'Push', muscles: ['Chest', 'Front + side delts', 'Triceps'], exercises: [
    { id: 'bench', name: 'Barbell bench press', sets: 3, reps: [6, 10], rir: '1–2', kind: 'compound', weight: 'with the bar' },
    { id: 'incline-press', name: 'Incline dumbbell press', sets: 3, reps: [8, 12], rir: '1–2', kind: 'compound', weight: 'per dumbbell' },
    { id: 'fly', name: 'Cable fly or pec deck', sets: 2, reps: [10, 15], rir: '0–1', kind: 'isolation' },
    { id: 'lateral-raise', name: 'Cable lateral raise', sets: 4, reps: [12, 20], rir: '0–1', kind: 'isolation' },
    { id: 'overhead-triceps', name: 'Overhead cable triceps extension', sets: 3, reps: [10, 15], rir: '0–1', kind: 'isolation' },
  ] },
  { id: 'pull', name: 'Pull', muscles: ['Lats', 'Upper back', 'Rear delts', 'Biceps', 'Abs'], exercises: [
    { id: 'pull-up', name: 'Pull-up or lat pulldown', sets: 3, reps: [6, 10], rir: '1–2', kind: 'compound', weight: 'added / stack' },
    { id: 'chest-row', name: 'Chest-supported row', sets: 3, reps: [8, 12], rir: '1–2', kind: 'compound' },
    { id: 'cable-row', name: 'Seated cable row', sets: 2, reps: [10, 12], rir: '1', kind: 'compound' },
    { id: 'rear-delt', name: 'Reverse pec deck', source: 'Reverse pec deck (rear delts)', cue: 'Works the rear delts.', sets: 3, reps: [12, 20], rir: '0–1', kind: 'isolation' },
    { id: 'incline-curl', name: 'Incline dumbbell curl', sets: 3, reps: [8, 12], rir: '0–1', kind: 'isolation', weight: 'per dumbbell' },
    { id: 'sit-up', name: 'Sit-up', added: true, cue: 'Optional: hold a weight plate on your chest to make it harder.', sets: 3, reps: [10, 20], rir: '1–2', kind: 'isolation', weight: 'added, if any' },
  ] },
  { id: 'legs', name: 'Legs', focus: 'Quad focus', muscles: ['Quads', 'Hamstrings', 'Calves'], exercises: [
    { id: 'squat', name: 'Back squat or hack squat', sets: 3, reps: [6, 10], rir: '1–3', kind: 'compound' },
    { id: 'rdl', name: 'Romanian deadlift', sets: 3, reps: [6, 10], rir: '2', kind: 'compound', weight: 'with the bar' },
    { id: 'leg-extension', name: 'Leg extension', sets: 3, reps: [10, 15], rir: '0–1', kind: 'isolation' },
    { id: 'leg-curl', name: 'Seated leg curl', sets: 3, reps: [10, 15], rir: '0–1', kind: 'isolation' },
    { id: 'standing-calf', name: 'Standing calf raise', source: 'Standing calf raise, pause at the bottom', cue: 'Pause at the bottom of each rep.', sets: 4, reps: [8, 15], rir: '0–1', kind: 'isolation' },
  ] },
  { id: 'rest-thu', name: 'Rest', rest: true, note: 'Walking or light cardio is fine.' },
  { id: 'upper', name: 'Upper', muscles: ['Shoulders', 'Back', 'Chest', 'Arms'], exercises: [
    { id: 'shoulder-press', name: 'Seated dumbbell shoulder press', sets: 3, reps: [6, 10], rir: '1–2', kind: 'compound', weight: 'per dumbbell' },
    { id: 'chest-press', name: 'Machine chest press', sets: 2, reps: [8, 12], rir: '1', kind: 'compound' },
    { id: 'pulldown', name: 'Neutral-grip lat pulldown', sets: 3, reps: [8, 12], rir: '1', kind: 'compound' },
    { id: 'row', name: 'Cable row', sets: 2, reps: [8, 12], rir: '1', kind: 'compound' },
    { id: 'db-lateral', name: 'Dumbbell lateral raise', sets: 4, reps: [12, 20], rir: '0–1', kind: 'isolation', weight: 'per dumbbell' },
    { id: 'arms-superset', name: 'Triceps + curl superset', source: 'Superset: overhead triceps extension + cable curl facing away', parts: ['Overhead triceps extension', 'Cable curl facing away'],
      cue: 'Do one set of each back to back, then rest.', unit: 'each', sets: 2, reps: [10, 15], rir: '0–1', kind: 'isolation' },
  ] },
  { id: 'lower', name: 'Lower', focus: 'Hip focus', muscles: ['Glutes', 'Hamstrings', 'Quads', 'Calves', 'Lower back'], exercises: [
    { id: 'split-squat', name: 'Bulgarian split squat', unit: 'per leg', sets: 3, reps: [8, 12], rir: '1–2', kind: 'compound', weight: 'per dumbbell' },
    { id: 'hip-thrust', name: 'Hip thrust', sets: 3, reps: [8, 12], rir: '1–2', kind: 'compound', weight: 'with the bar' },
    { id: 'lower-leg-curl', name: 'Lying or seated leg curl', sets: 3, reps: [8, 12], rir: '0–1', kind: 'isolation' },
    { id: 'leg-press', name: 'Leg press', source: 'Leg press, deep range', cue: 'Use a deep range of motion.', sets: 2, reps: [10, 15], rir: '1', kind: 'compound' },
    { id: 'seated-calf', name: 'Seated calf raise', sets: 4, reps: [10, 20], rir: '0–1', kind: 'isolation' },
    { id: 'back-extension', name: 'Roman chair back extension', added: true, cue: 'Come up until your body is straight, not past it. Optional: hold a weight plate on your chest to make it harder.', sets: 3, reps: [10, 15], rir: '2', kind: 'isolation', weight: 'added, if any' },
  ] },
  { id: 'rest-sun', name: 'Rest', rest: true },
];

/** The note's training rules in one line each, shown on the Week tab. */
const RULES = [
  ['Effort', 'Stop compound lifts 1–3 reps short of failure. Take isolation work to 0–1 reps short.'],
  ['Rest', 'Rest 2–3 minutes after compound sets and 1.5–2 minutes after isolation sets.'],
  ['Add weight', 'When every set reaches the top of its rep range at the target RIR, add about 2.5–5% and start again at the bottom of the range.'],
  ['Cut back', 'Ease off if reps drop at the same weight two sessions in a row, joints ache, or soreness lasts into that muscle’s next session.'],
  ['Deload', 'Every 6–10 weeks, or when those signs stack up, do one week at half the sets, the same weights and 3+ RIR.'],
  ['Protein', 'Eat at least 1.6 g per kg of body weight per day.'],
];

if (typeof module !== 'undefined') module.exports = { REST, WEEK, RULES };
