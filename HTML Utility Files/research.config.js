/**
 * @file research.config.js
 * @brief The research behind the plan, as data: what "Research of the Workout Plan" in the settings menu shows.
 *
 * A summary of `Notes/Research-based PPL weekly workout schedule.md`. Nothing here goes beyond that note, and test.js
 * checks that the links are exactly the note's.
 *
 * - `intro`, `limits`: paragraphs
 * - `findings`: what the evidence shows per topic, what the plan does about it, and its sources (ids)
 * - `changes`: what the plan changes in a standard push / pull / legs week
 * - `sources`: id -> short name (for the findings), full entry and link. `alt` is a second link to the same paper.
 */
const RESEARCH = {
  intro: [
    'The best-supported change to push / pull / legs is to train each muscle twice a week, with about 10–20 hard sets per muscle per week. Push / Pull / Legs / Upper / Lower does that in five gym days instead of six.',
    'How many hard sets you do each week matters most, then how close those sets get to failure. How often you train, the load and the rest mainly help you fit those sets in.',
  ],
  findings: [
    { topic: 'Weekly sets', shows: 'More weekly sets build more muscle, but each extra set adds less. One review of trained men suggests 12–20 sets a week.',
      plan: '10–20 sets per muscle per week is the target range. The plan starts at the low end, about 7–14, with room to add.', from: ['pelland', 'bazvalle', 'schoenfeld2017volume'] },
    { topic: 'Counting sets', shows: 'Counting a set as half for the muscles that only help predicted growth best.',
      plan: 'A bench press set counts as 1 chest set and half a triceps set.', from: ['pellandPreprint'] },
    { topic: 'Sets per session', shows: 'Growth per session levels off at around 11 sets per muscle, counted that way.',
      plan: 'At most about 8–10 hard sets per muscle in one session.', from: ['remmert'] },
    { topic: 'Days per week', shows: 'With the same weekly sets, training a muscle more often has little effect by itself. An earlier review found twice a week beat once.',
      plan: 'Each muscle is trained on 2 days, to spread its sets out.', from: ['schoenfeld2019', 'schoenfeld2016'] },
    { topic: 'Closeness to failure', shows: 'Muscles grew more as sets ended closer to failure. Stopping 1–2 reps short grew quads as well as going all the way.',
      plan: 'Stop with 0–3 reps in reserve (RIR).', from: ['robinson', 'refalo'] },
    { topic: 'Load and reps', shows: 'Light and heavy loads gave similar growth when the sets were hard.',
      plan: '6–20 reps on most sets.', from: ['schoenfeld2017load'] },
    { topic: 'Rest between sets', shows: 'Resting more than 60 seconds gave a small benefit. Past about 90 seconds there was no clear extra gain.',
      plan: '2–3 minutes after compound lifts and 1.5–2 after isolation, so later sets keep their load.', from: ['singer'] },
    { topic: 'Training in the stretch', shows: 'One analysis found more growth from training a muscle at longer lengths, and overhead triceps work beat arms-down work by a wide margin. Another review found no difference between regions of a muscle.',
      plan: 'Full range of motion, favoring exercises that load the stretch.', from: ['ulster', 'maeo', 'varovic'] },
    { topic: 'Deloads', shows: 'A week off mid-program didn’t change leg growth and slightly lowered strength.',
      plan: 'Optional: use one to manage fatigue, not to grow.', from: ['coleman'] },
    { topic: 'Protein', shows: 'Extra protein stopped adding muscle above about 1.6 g per kg of body weight a day.',
      plan: 'At least 1.6 g per kg of body weight a day.', from: ['morton'] },
  ],
  changes: [
    'Adds an Upper and a Lower day, so every muscle gets 2 sessions in 5 gym days.',
    'Splits leg work into a quad-focused day and a hip-focused day.',
    'Counts a compound set as half a set for the muscles that help.',
    'Caps each muscle at about 8–10 hard sets a session.',
    'Trains hard, but not always to failure.',
    'Rests long enough for later sets to keep their load.',
    'Favors exercises that load the stretch, such as incline curls, Romanian deadlifts and seated leg curls.',
    'Trains side and rear delts directly, since presses mainly work the front delts.',
  ],
  limits: 'Most of these studies followed young, healthy adults for 6–12 weeks, so treat the numbers as starting points. If you have an injury or a medical condition, check the exercises with a clinician or physical therapist.',
  sources: {
    pelland: { short: 'Pelland 2026', by: 'Pelland et al. (2026)', title: 'The resistance training dose response: meta-regressions on weekly volume and frequency', where: 'Sports Medicine 56(2)',
      url: 'https://doi.org/10.1007/s40279-025-02344-w', alt: 'pellandPreprint' },
    remmert: { short: 'Remmert 2025', by: 'Remmert et al. (2025)', title: 'Meta-regressions of per-session volume on hypertrophy and strength', where: 'SportRxiv preprint',
      url: 'https://sportrxiv.org/index.php/server/preprint/view/537' },
    schoenfeld2017volume: { short: 'Schoenfeld 2017', by: 'Schoenfeld, Ogborn & Krieger (2017)', title: 'Dose-response of weekly training volume and muscle mass', where: 'J Sports Sci',
      url: 'https://www.pubmed.gov/27433992/' },
    bazvalle: { short: 'Baz-Valle 2022', by: 'Baz-Valle et al. (2022)', title: 'Effects of different resistance training volumes on hypertrophy', where: 'J Hum Kinet',
      url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8884877/' },
    schoenfeld2016: { short: 'Schoenfeld 2016', by: 'Schoenfeld et al. (2016)', title: 'Training frequency and hypertrophy', where: 'Sports Med',
      url: 'https://pubmed.ncbi.nlm.nih.gov/27102172/' },
    schoenfeld2019: { short: 'Schoenfeld 2019', by: 'Schoenfeld, Grgic & Krieger (2019)', title: 'How many times per week should a muscle be trained?', where: 'J Sports Sci',
      url: 'https://www.pubmed.gov/30558493/' },
    robinson: { short: 'Robinson 2024', by: 'Robinson et al. (2024)', title: 'Proximity to failure, strength gain and hypertrophy', where: 'Sports Med',
      url: 'https://rke.abertay.ac.uk/en/publications/exploring-the-dose-response-relationship-between-estimated-resist/' },
    refalo: { short: 'Refalo 2024', by: 'Refalo et al. (2024)', title: 'Training to failure vs. with reps in reserve', where: 'J Sports Sci',
      url: 'https://pubmed.ncbi.nlm.nih.gov/38393985/' },
    schoenfeld2017load: { short: 'Schoenfeld 2017', by: 'Schoenfeld et al. (2017)', title: 'Low- vs. high-load resistance training', where: 'J Strength Cond Res',
      url: 'https://pubmed.ncbi.nlm.nih.gov/28834797/' },
    singer: { short: 'Singer 2024', by: 'Singer et al. (2024)', title: 'Inter-set rest interval duration and hypertrophy', where: 'Front Sports Act Living',
      url: 'https://www.frontiersin.org/articles/10.3389/fspor.2024.1429789/full' },
    ulster: { short: 'Ulster', by: 'Ulster University', title: 'Partial reps at long vs. short muscle length', where: 'meta-analysis',
      url: 'https://pure.ulster.ac.uk/en/publications/muscle-hypertrophy-from-partial-repetition-at-long-vs-short-muscl/' },
    maeo: { short: 'Maeo 2023', by: 'Maeo et al. (2023)', title: 'Overhead vs. neutral arm triceps training', where: 'Eur J Sport Sci',
      url: 'https://pubmed.ncbi.nlm.nih.gov/35819335/' },
    varovic: { short: 'Varovic 2024', by: 'Varovic et al. (2024)', title: 'Regional hypertrophy and muscle length', where: 'SportRxiv preprint',
      url: 'https://sportrxiv.org/index.php/server/preprint/download/464/988/924' },
    coleman: { short: 'Coleman 2024', by: 'Coleman et al. (2024)', title: 'Effects of a one-week deload', where: 'PeerJ',
      url: 'https://peerj.com/articles/16777' },
    morton: { short: 'Morton 2018', by: 'Morton et al. (2018)', title: 'Protein supplementation and resistance training gains', where: 'Br J Sports Med',
      url: 'https://pubmed.ncbi.nlm.nih.gov/28698222/' },
    pellandPreprint: { short: 'Pelland 2026, preprint', altOnly: true, url: 'https://sportrxiv.org/index.php/server/preprint/view/460' },
  },
};

if (typeof module !== 'undefined') module.exports = { RESEARCH };
