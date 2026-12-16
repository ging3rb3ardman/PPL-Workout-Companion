/**
 * @file app.js
 * @brief The user interface: today's workout on the tread, the day panel above it, and the Week tab.
 *
 * The other inlined scripts: plan.config.js (the plan as data), research.config.js (the research behind it), engine.js (dates and ticks, no DOM), tread.js (the
 * tank tread), coach.js (the animated examples), tv.js (the TV they play on) and screen.js (the CRT screen effects). This file renders the plan with Material Web components and keeps the screen in step with the log.
 *
 * @par How it fits together
 * - Rendering is one-directional: input -> engine call -> update() -> everything re-renders from state.
 * - The day comes from the device's clock: checkClock() runs every few seconds and whenever the page comes back into
 *   view. `shown` is the date on screen, `today` the clock's.
 * - Ticks (#STORE_KEY) and weights (#WEIGHTS_KEY) are saved in localStorage on every change, under the calendar date they
 *   belong to.
 *
 * @par Map of this file
 * - **DOM helpers**, **prefs**, **snackbar, dialogs** (settings, weight log, research, help)
 * - **log**: loading and saving the ticks and weights
 * - **clock**: which day it is, and what to do when it changes
 * - **day panel**, **phone chrome**, **tabs**, **week**
 * - **exercises**: build and render the cards, the slot labels, the rest card
 * - **update()**, **start**
 */
(() => {
  const STORE_KEY = 'ppl-workout-companion:v1';
  const WEIGHTS_KEY = 'ppl-workout-companion:weights';
  const PREFS_KEY = 'ppl-workout-companion:prefs';
  const CLOCK_MS = 5000;         /**< how often the clock is checked for a new day */
  const LATE_MS = 2 * 60 * 60 * 1000; /**< a workout with a tick this recent stays on screen past midnight */
  const ADVANCE_DONE_MS = 900;   /**< let the card turn "Done" before the tread moves on */
  const STATUS = { todo: 'To do', active: 'In progress', done: 'Done' };
  const byId = id => document.getElementById(id);
  const pad2 = n => String(n).padStart(2, '0');

  // ---------- DOM helpers ----------
  const SVG = 'http://www.w3.org/2000/svg';
  /** Make an element. @param tag name  @param attrs `class`, `on<event>` listeners, else attributes (true = bare, null /
   *  false = omitted)  @param kids nodes, strings or nested arrays; empty ones are dropped */
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.flat(Infinity).filter(x => x != null && x !== false && x !== ''));
    return n;
  };
  /** An `<md-icon>` with an inline SVG from `ICONS` (made by build.ps1), so no icon font is needed. */
  const icon = (name, slotName) => {
    const entry = ICONS[name] || '', [d, vb] = Array.isArray(entry) ? entry : [entry, '0 -960 960 960'];
    const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
    s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p);
    return el('md-icon', { slot: slotName }, s);
  };
  const BUTTON_TAG = { tonal: 'md-filled-tonal-button', text: 'md-text-button' };
  const button = (kind, iconName, label, onclick, attrs = {}) =>
    el(BUTTON_TAG[kind], { onclick, 'has-icon': !!iconName, ...attrs }, iconName && icon(iconName, 'icon'), label);
  const iconButton = (iconName, label, onclick) =>
    el('md-icon-button', { 'aria-label': label, title: label, onclick }, icon(iconName));
  const cellFx = () => [el('md-focus-ring'), el('md-ripple')]; /**< focus ring and press feedback for the custom cells */
  /** Add a stylesheet to a Material component's shadow root, after its first render (Lit sets adoptedStyleSheets then). */
  function adoptSheet(host, css) {
    customElements.whenDefined(host.localName).then(() => host.updateComplete).then(() => {
      try { const s = new CSSStyleSheet(); s.replaceSync(css); host.shadowRoot.adoptedStyleSheets = [...host.shadowRoot.adoptedStyleSheets, s]; }
      catch { /* no constructable stylesheets: Material's own look */ }
    });
    return host;
  }
  /** Square buffer dots for the gauge (Material's are circles). */
  const DOTS = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 5 2' preserveAspectRatio='xMinYMin slice'%3E%3Crect width='2' height='2'/%3E%3C/svg%3E";
  const squareDots = p => adoptSheet(p, `.dots { -webkit-mask-image: url("${DOTS}"); mask-image: url("${DOTS}"); }`);
  /** Corner cut for popups, whose surface is inside the shadow root. 24px past the other edges keeps the shadow. */
  const cutPoly = cut => `polygon(-24px -24px, calc(100% + 24px) -24px, calc(100% + 24px) calc(100% - ${cut + 24}px), calc(100% - ${cut + 24}px) calc(100% + 24px), -24px calc(100% + 24px))`;
  const cutCorner = host => adoptSheet(host, host.localName === 'md-dialog' ? `dialog { clip-path: ${cutPoly(16)}; }` : `.menu { clip-path: ${cutPoly(12)}; }`);
  /** The widths a 2px border and a panel's border (--panel) are really drawn at (whole device pixels), as --b2 and --b-panel, so
   *  corner-cut lines match their borders. */
  function syncBorderWidth() {
    const probe = el('div', { style: 'position: absolute; visibility: hidden; border-top: 2px solid; border-bottom: var(--panel) solid' });
    document.body.append(probe);
    document.documentElement.style.setProperty('--b2', getComputedStyle(probe).borderTopWidth);
    document.documentElement.style.setProperty('--b-panel', getComputedStyle(probe).borderBottomWidth);
    probe.remove();
  }
  const dateText = (d, o) => d.toLocaleDateString(undefined, o);
  const DAY = { weekday: 'long' }, DAY3 = { weekday: 'short' }, DATE = { day: 'numeric', month: 'short' };

  // ---------- prefs ----------
  const PALETTES = [{ id: 'ember', label: 'Ember', theme: '#17110d' }, { id: 'phosphor', label: 'Phosphor', theme: '#0f120b' }];
  /** The colour scheme, the screen effect and the unit of weight, saved only once one is picked. Prefs with `introSeen` (v0001) are ignored: that version saved its
   *  default, Ember, along with them, so their palette may never have been picked. */
  const prefs = (() => {
    const d = { palette: 'phosphor', screen: SCREEN_DEFAULT, unit: 'lb' };
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
      if (!UNITS.includes(saved.unit)) delete saved.unit;
      return 'introSeen' in saved ? d : { ...d, ...saved };
    } catch { return d; }
  })();
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* blocked */ } };
  function applyPalette(id) {
    const p = PALETTES.find(x => x.id === id) || PALETTES[0];
    document.documentElement.dataset.palette = p.id;
    document.querySelector('meta[name="theme-color"]').setAttribute('content', p.theme);
    return p.id;
  }

  // ---------- snackbar, dialogs ----------
  const snackText = el('span');
  const snackbar = el('div', { class: 'snackbar md-typescale-body-medium', role: 'status', 'aria-live': 'polite' }, el('md-elevation'), snackText);
  let snackTimer;
  function toast(text) {
    snackText.textContent = text; snackbar.classList.add('show');
    clearTimeout(snackTimer); snackTimer = setTimeout(() => snackbar.classList.remove('show'), 5000);
  }
  /** Show a dialog; it's removed once closed. `closed` waits for an animation that can stall, hence the fallback. */
  function openDialog(dialog, onClose) {
    dialog.addEventListener('close', () => {
      onClose(dialog.returnValue);
      dialog.addEventListener('closed', () => dialog.remove(), { once: true });
      setTimeout(() => dialog.remove(), 1000);
    }, { once: true });
    document.body.append(cutCorner(dialog));
    dialog.show();
  }
  /** A yes / no question. @return a Promise of true (confirmed) or false (Cancel, Escape, a click outside) */
  const confirmDialog = ({ iconName, title, body, confirmLabel }) => new Promise(resolve => openDialog(
    el('md-dialog', { type: 'alert' }, icon(iconName, 'icon'), el('div', { slot: 'headline' }, title),
      el('form', { slot: 'content', id: 'dlg-form', method: 'dialog' }, body),
      el('div', { slot: 'actions' },
        el('md-text-button', { form: 'dlg-form', value: 'cancel', autofocus: true }, 'Cancel'),
        el('md-text-button', { form: 'dlg-form', value: 'confirm' }, confirmLabel))),
    rv => resolve(rv === 'confirm')));
  const closeButton = label => el('md-text-button', { onclick: e => e.target.closest('md-dialog').close() }, label);
  /** Close the dialog a control sits in and open another in its place. */
  const switchTo = show => e => { e.target.closest('md-dialog').close(); show(); };
  /** Open the settings or one of their pages. The header's gear spins a turn when the settings open and back once they're
   *  left altogether, not on the way from one page to the next (CSS: "settings gear"). */
  const settingsPages = new Set(); /**< the ones open now */
  function openSettingsPage(dialog) {
    settingsPages.add(dialog);
    if (dialog.matches('.settings-dialog')) turnGear(true);
    openDialog(dialog, () => { settingsPages.delete(dialog); setTimeout(() => { if (!settingsPages.size) turnGear(false); }); }); // later: the next page opens right after this one closes
  }
  const turnGear = on => document.querySelector('.settings-btn').classList.toggle('turned', on);
  // ---------- full screen ----------
  // The whole page without the browser round it. A browser only does this on a click, and ends it on a reload, so it isn't saved.
  const canFill = () => !!(document.fullscreenEnabled && document.documentElement.requestFullscreen); /**< not on an iPhone, for instance */
  const setFull = on => (on ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }) : document.fullscreenElement ? document.exitFullscreen() : Promise.resolve());
  /** Mark the settings' current cell. Also when it's ended from outside the page: Escape, or going back on a phone. */
  const syncFull = () => document.querySelectorAll('[data-full]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.full === 'on') === !!document.fullscreenElement)));
  document.addEventListener('fullscreenchange', syncFull);
  /** Settings: opened by the gear in the header. The unit of weight, the colour theme, the screen effect and full screen, with
   *  rows that open the weight log, the research and the help. */
  function showSettings() {
    const cells = PALETTES.map(p => el('button', { type: 'button', class: 'cell tall pt-btn', 'data-palette-id': p.id,
      onclick: () => { prefs.palette = applyPalette(p.id); savePrefs(); sync(); } }, ...cellFx(), el('span', { class: 'pt-swatch', 'aria-hidden': 'true' }), p.label));
    const sync = () => cells.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.paletteId === prefs.palette)));
    sync();
    const about = el('p', { class: 'quiet', 'aria-live': 'polite' });
    const looks = SCREEN_LOOKS.map(l => el('button', { type: 'button', class: 'cell tall', 'data-look': l.id,
      onclick: () => { prefs.screen = screenFx.show(l.id); savePrefs(); syncLooks(); } }, ...cellFx(), l.label));
    const syncLooks = () => {
      looks.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === prefs.screen)));
      about.textContent = screenFx.works() ? SCREEN_LOOKS.find(l => l.id === prefs.screen).about : 'This browser can’t show the effects right now, so the page stays plain.';
    };
    syncLooks();
    const units = UNITS.map(u => el('button', { type: 'button', class: 'cell tall', 'data-unit': u, 'aria-label': u === 'lb' ? 'Pounds' : 'Kilograms',
      onclick: () => { prefs.unit = u; savePrefs(); syncUnits(); update(); } }, ...cellFx(), u));
    const syncUnits = () => units.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.unit === prefs.unit)));
    syncUnits();
    const fullAbout = el('p', { class: 'quiet', 'aria-live': 'polite' }, !canFill() ? 'This browser doesn’t let a page fill the screen.'
      : `Hides everything around the page. ${matchMedia('(pointer: coarse)').matches ? 'Going back' : 'Escape'} or reloading ends it.`);
    const row = (iconName, label, show) => el('button', { type: 'button', class: 'settings-row', onclick: switchTo(show) }, ...cellFx(), icon(iconName), el('span', {}, label), icon('arrow_forward'));
    openSettingsPage(el('md-dialog', { class: 'settings-dialog' }, icon('settings', 'icon'), el('div', { slot: 'headline' }, 'Settings'),
      el('div', { slot: 'content', class: 'dialog-content md-typescale-body-medium' },
        el('h3', { class: 'dialog-title md-typescale-title-small', id: 'weight-title' }, 'Weights'),
        el('div', { class: 'weight-row' }, row('dumbbell', 'Weight log', showWeightLog), el('div', { class: 'palette-toggle', role: 'group', 'aria-label': 'Unit of weight' }, units)),
        el('h3', { class: 'dialog-title md-typescale-title-small', id: 'theme-title' }, 'Color theme'),
        el('div', { class: 'palette-toggle', role: 'group', 'aria-labelledby': 'theme-title' }, cells),
        el('h3', { class: 'dialog-title md-typescale-title-small', id: 'screen-title' }, 'Screen effect'),
        el('div', { class: 'look-toggle', role: 'group', 'aria-labelledby': 'screen-title' }, looks), about,
        el('h3', { class: 'dialog-title md-typescale-title-small', id: 'full-title' }, 'Full screen'),
        canFill() && el('div', { class: 'palette-toggle', role: 'group', 'aria-labelledby': 'full-title' }, ['Off', 'On'].map(label =>
          el('button', { type: 'button', class: 'cell tall', 'data-full': label.toLowerCase(), onclick: () => setFull(label === 'On').catch(() => { fullAbout.textContent = 'This browser didn’t allow it just now.'; }) }, ...cellFx(), label))),
        fullAbout,
        el('h3', { class: 'dialog-title md-typescale-title-small' }, 'About'),
        row('summarize', 'Research of the Workout Plan', showResearch),
        row('help', 'How this works', showHelp)),
      el('div', { slot: 'actions' }, closeButton('Close'))));
    syncFull();
  }
  const weightText = w => `${w} ${prefs.unit}`;
  /** A date in the past; with its year, if that isn't this one. */
  const pastText = key => { const d = keyDate(key); return dateText(d, d.getFullYear() === today.getFullYear() ? DATE : { ...DATE, year: 'numeric' }); };
  /** The weight log: every exercise with a recorded weight, under its training day. Newest first; past LOG_SHOWN they fold away. */
  const LOG_SHOWN = 6;
  function showWeightLog() {
    const cells = list => el('ul', { class: 'weight-cells' }, list.map(({ key, w }) => el('li', {}, el('span', {}, pastText(key)), el('b', {}, weightText(w)))));
    const days = WEEK.map((d, i) => ({ d, i, rows: (d.exercises || []).flatMap(ex => (ex.parts || [ex.name]).map((name, p) => ({ name, hint: ex.weight, list: weightHistory(weights, ex, p, prefs.unit) }))).filter(r => r.list.length) }))
      .filter(x => x.rows.length);
    openSettingsPage(el('md-dialog', { class: 'research-dialog weight-dialog' }, icon('dumbbell', 'icon'), el('div', { slot: 'headline' }, 'Weight log'),
      el('div', { slot: 'content', class: 'dialog-content md-typescale-body-medium' },
        days.length ? el('p', { class: 'quiet' }, 'Newest first. Each weight is under the day you did the exercise.')
          : el('p', {}, 'Nothing here yet. Type a weight on an exercise’s card and it shows up here, week by week.'),
        days.map(({ d, i, rows }) => [el('h3', { class: 'dialog-title md-typescale-title-small' }, `${dateText(weekDates(today)[i], DAY)} · ${d.name}`),
          rows.map(r => el('section', { class: 'finding' }, el('h4', {}, r.name), r.hint && el('p', { class: 'quiet' }, `Weight ${r.hint}`), cells(r.list.slice(0, LOG_SHOWN)),
            r.list.length > LOG_SHOWN && el('details', {}, el('summary', {}, `${r.list.length - LOG_SHOWN} earlier`), cells(r.list.slice(LOG_SHOWN)))))])),
      el('div', { slot: 'actions' }, el('md-text-button', { onclick: switchTo(showSettings) }, 'Back'), closeButton('Close'))));
  }
  /** The research behind the plan (research.config.js). Its links are the only thing here that needs the internet, and
   *  only when one is clicked: they open in a new tab. */
  function showResearch() {
    const R = RESEARCH, title = t => el('h3', { class: 'dialog-title md-typescale-title-small' }, t);
    const link = (id, text) => el('a', { href: R.sources[id].url, target: '_blank', rel: 'noopener noreferrer' }, text);
    openSettingsPage(el('md-dialog', { class: 'research-dialog' }, icon('summarize', 'icon'), el('div', { slot: 'headline' }, 'Research of the Workout Plan'),
      el('div', { slot: 'content', class: 'dialog-content md-typescale-body-medium' },
        R.intro.map(t => el('p', {}, t)),
        title('What the research says'),
        R.findings.map(f => el('section', { class: 'finding' }, el('h4', {}, f.topic), el('p', {}, f.shows),
          el('p', { class: 'in-plan' }, el('b', {}, 'In this plan: '), f.plan),
          el('p', { class: 'refs' }, f.from.map(id => link(id, R.sources[id].short))))),
        title('What it changes in a standard PPL week'),
        el('ul', { class: 'help-list' }, R.changes.map(t => el('li', {}, t))),
        title('Keep in mind'), el('p', {}, R.limits),
        title('Sources'), el('p', { class: 'quiet' }, 'Links open in a new tab and need the internet.'),
        el('ol', { class: 'help-list sources' }, Object.entries(R.sources).filter(([, s]) => !s.altOnly).map(([id, s]) =>
          el('li', {}, `${s.by}. `, link(id, s.title), `. ${s.where}.`, s.alt && [' ', link(s.alt, 'Preprint'), '.'])))),
      el('div', { slot: 'actions' }, el('md-text-button', { onclick: switchTo(showSettings) }, 'Back'), closeButton('Close'))));
  }
  /** Help: opened from the settings or by the ? key. */
  function showHelp() {
    const b = t => el('strong', {}, t), k = t => el('kbd', {}, t);
    openSettingsPage(el('md-dialog', { class: 'help-dialog' }, icon('help', 'icon'), el('div', { slot: 'headline' }, 'How this works'),
      el('div', { slot: 'content', class: 'dialog-content md-typescale-body-medium' },
        el('ul', { class: 'help-list' },
          el('li', {}, 'The page opens on today’s workout, going by this device’s clock.'),
          el('li', {}, 'Tick each set as you finish it. When an exercise is done, the next one opens. The box in an exercise’s header ticks all its sets at once.'),
          el('li', {}, 'Ticking a set starts a rest countdown on the TV, from the shortest rest for that exercise. In a superset it starts once you’ve done the set of both. Close it any time to carry on.'),
          el('li', {}, 'Any order is fine. If you can’t do an exercise today, just leave it unticked and move on.'),
          el('li', {}, b('RIR'), ' means reps in reserve: how many more you could have done when you stop the set.'),
          el('li', {}, 'Type the weight you use on an exercise’s card. Next time it’s filled in for you, and ticking a set saves it for that day. Earlier weeks are in the settings, under Weight log.'),
          el('li', {}, 'Missed a day? Pick it in the weekday strip and do it now. Its ticks stay with that day, and every week starts clean.'),
          el('li', {}, 'Move between exercises with the mouse wheel, a swipe up or down, or a click. Go past the last one to see them all as a list.'),
          narrow.matches && el('li', {}, 'On a phone, tap the bar at the top to open the weekdays, the Week tab and the settings.'),
          el('li', {}, 'Nothing leaves this device. Ticks and weights are saved in this browser, so clearing its site data clears them too.')),
        el('h3', { class: 'dialog-title md-typescale-title-small' }, 'Keyboard'),
        el('dl', { class: 'help-keys' },
          el('dt', {}, k('Space')), el('dd', {}, 'tick the focused set'),
          el('dt', {}, k('Page Up'), ' ', k('Page Down')), el('dd', {}, 'previous / next exercise'),
          el('dt', {}, k('↑'), ' ', k('↓')), el('dd', {}, 'the same, from an exercise’s title (Home / End: first / last)'),
          el('dt', {}, k('?')), el('dd', {}, 'this help'))),
      el('div', { slot: 'actions' }, el('md-text-button', { onclick: switchTo(showSettings) }, 'Back'), closeButton('Got it'))));
  }

  // ---------- log ----------
  let storageOk = true;
  const readLog = () => {
    try { return cleanLog(JSON.parse(localStorage.getItem(STORE_KEY)), WEEK); } catch { return cleanLog(null, WEEK); }
  };
  const readWeights = () => {
    try { return cleanWeights(JSON.parse(localStorage.getItem(WEIGHTS_KEY)), WEEK); } catch { return cleanWeights(null, WEEK); }
  };
  let log = readLog(), weights = readWeights();
  let savedText = JSON.stringify(log), savedWeights = JSON.stringify(weights);
  /** Save when something changed. If the browser blocks storage, the page still works and the day panel says so. */
  function persist() {
    const text = JSON.stringify(log), weightsText = JSON.stringify(weights);
    if (text === savedText && weightsText === savedWeights && storageOk) return;
    try {
      localStorage.setItem(STORE_KEY, text); savedText = text;
      localStorage.setItem(WEIGHTS_KEY, weightsText); savedWeights = weightsText;
      storageOk = true;
    } catch { storageOk = false; }
  }

  // ---------- clock ----------
  let today = new Date(), shown = today;
  let lastTick = 0;              /**< when an exercise was last changed (ms) */
  let overrun = false;           /**< the day changed, but a workout under way was left on screen */
  const isToday = () => dateKey(shown) === dateKey(today);
  const key = () => dateKey(shown);
  const plan = () => planFor(WEEK, shown);
  /** Look at the clock. On a new day the page moves to that day's workout. The one exception is a late session: a
   *  workout with a tick in the last LATE_MS stays on screen, with a notice, and gives way once it's been left alone
   *  that long. */
  function checkClock() {
    const now = new Date(), newDay = dateKey(now) !== dateKey(today);
    if (newDay) { today = now; overrun = true; }
    if (!overrun) return;
    if (progress(log, key(), plan()).started && now - lastTick < LATE_MS) {
      if (newDay) { update(); toast(`It’s ${dateText(now, DAY)} now. You can finish up here; today’s plan is in the weekday strip.`); }
      return;
    }
    showDay(now);
  }
  /** Put a day on screen, opening its first unfinished exercise. @param date any time on that day */
  function showDay(date) {
    shown = date; overrun = false;
    buildExercises();
    tread.reset(nextUnfinished(log, key(), plan()));
  }

  // ---------- day panel ----------
  const narrow = matchMedia('(max-width: 600px)');
  const panel = {};
  /** The frame above the tread: session name, date, gauge, weekday strip (top-right) and muscles (bottom-right). */
  function buildDayPanel() {
    const v = panel;
    v.name = el('span'); v.focus = el('span', { class: 'meta' });
    v.date = el('span', { class: 'meta day-date' });
    v.today = button('text', null, 'Today', () => showDay(today));
    v.reset = el('md-menu-item', { onclick: onResetDay }, icon('restart_alt', 'start'), el('div', { slot: 'headline' }, 'Reset this day…'));
    const menu = cutCorner(el('md-menu', { positioning: 'popover', 'anchor-corner': 'end-end', 'menu-corner': 'start-end' }, v.reset));
    v.menuBtn = iconButton('more_vert', 'Day actions', () => { menu.open = !menu.open; });
    menu.anchorElement = v.menuBtn;
    v.fold = iconButton('expand_less', 'Fold this panel', () => { setChrome(false); chrome.btn.focus(); });
    v.bar = squareDots(el('md-linear-progress', { 'aria-label': 'Sets done' }));
    v.count = el('span', { class: 'gauge-text' });
    v.gauge = el('div', { class: 'gauge' }, v.bar, v.count);
    v.storage = el('div', { class: 'storage-msg', hidden: true }, icon('warning'), 'This browser is blocking storage, so ticks and weights will be lost when you close the page.');
    v.strip = el('div', { class: 'hang tr day-strip', role: 'group', 'aria-label': 'Day of the week' });
    v.muscles = el('div', { class: 'hang br day-muscles' });
    byId('day-panel').append(v.strip,
      el('div', { class: 'day-row' }, el('h2', { class: 'day-name' }, v.name, v.focus), v.date, el('div', { class: 'day-icons' }, v.today, el('span', { class: 'menu-anchor' }, v.menuBtn, menu), v.fold)),
      v.gauge, v.storage, v.muscles, celeMsg.host);
    v.cells = WEEK.map((_, i) => el('button', { type: 'button', class: 'cell day-cell', onclick: () => showDay(weekDates(today)[i]) },
      ...cellFx(), el('span')));
    v.strip.append(...v.cells);
  }
  /** One line for a day: "Tuesday 15 Dec, Pull, 3 of 14 sets done, today". */
  function dayLabel(date) {
    const d = planFor(WEEK, date), p = progress(log, dateKey(date), d);
    return [`${dateText(date, DAY)} ${dateText(date, DATE)}`, d.rest ? 'Rest day' : d.name, !d.rest && `${p.done} of ${p.sets} sets done`,
      dateKey(date) === dateKey(today) && 'today'].filter(Boolean).join(', ');
  }
  function renderDayPanel() {
    const v = panel, d = plan(), p = progress(log, key(), d);
    v.name.textContent = d.name; v.focus.textContent = d.focus || ''; v.focus.hidden = !d.focus;
    v.date.classList.toggle('today', isToday());
    v.date.replaceChildren(...(isToday() ? [el('span', { class: 'led' })] : []), `${dateText(shown, DAY3)} ${dateText(shown, DATE)}`);
    v.date.title = dayLabel(shown);
    v.today.hidden = isToday();
    v.reset.disabled = !p.started; v.menuBtn.hidden = !!d.rest;
    v.gauge.hidden = !!d.rest;
    if (!d.rest) {
      v.bar.value = p.done / p.sets;
      v.bar.buffer = Math.max(1e-4, p.done / p.sets); // at 0 Material hides the dots
      v.count.replaceChildren(el('b', {}, `${p.done}/${p.sets}`), ' sets');
    }
    v.storage.hidden = storageOk;
    v.muscles.replaceChildren(...(d.muscles || []).map(m => el('span', { class: 'cell' }, m)));
    weekDates(today).forEach((date, i) => {
      const c = v.cells[i], k = dateKey(date);
      c.querySelector('span').textContent = dateText(date, DAY3);
      c.setAttribute('aria-pressed', String(k === key()));
      c.classList.toggle('today', k === dateKey(today));
      c.classList.toggle('done', progress(log, k, WEEK[i]).complete);
      c.setAttribute('aria-label', dayLabel(date)); c.title = dayLabel(date);
    });
    chrome.name.textContent = `${dateText(shown, DAY3)} · ${d.name}`;
    chrome.count.textContent = d.rest ? '' : `${p.done}/${p.sets}`;
    chrome.bar.style.setProperty('--done', p.sets ? p.done / p.sets : 0);
    chrome.btn.setAttribute('aria-label', `${dayLabel(shown)}. Open the day panel`);
  }
  async function onResetDay() {
    const ok = await confirmDialog({ iconName: 'restart_alt', title: `Reset ${plan().name}?`, confirmLabel: 'Reset',
      body: `Every tick for ${dateText(shown, DAY)} ${dateText(shown, DATE)} is cleared. Weights you typed are kept.` });
    if (!ok) return;
    resetDay(log, key());
    (plan().exercises || []).forEach(ex => settleWeight(weights, ex, key(), false, prefs.unit));
    showDay(shown);
  }
  /** "✓ Workout complete" slides down from behind the day panel's bottom-left edge (from the folded bar on a phone). If the
   *  muscle cells would overlap it, they slide up out of its way meanwhile. */
  const celeMsg = { done: el('span', { class: 'cell on' }, icon('check_circle'), el('span', { class: 'cele-long' }, 'Workout complete'), el('span', { class: 'cele-short' }, 'Complete')) };
  celeMsg.host = el('div', { id: 'cele-msg', class: 'hang bl', role: 'status', 'aria-live': 'polite' }, el('div', { class: 'cele-cells' }, celeMsg.done));
  function celeMessage(on) {
    const frame = byId('day-panel'), host = document.documentElement.dataset.chrome === 'min' ? chrome.bar : frame;
    clearTimeout(celeMsg.timer);
    if (on && celeMsg.host.parentNode !== host) { host.append(celeMsg.host); void celeMsg.host.offsetWidth; }
    if (on && host === frame) {
      const crowded = panel.muscles.getBoundingClientRect().left < celeMsg.host.getBoundingClientRect().left + celeMsg.done.offsetWidth + 8;
      frame.classList.toggle('cele-clip', crowded); frame.classList.toggle('cele-crowded', crowded);
    } else {
      frame.classList.remove('cele-crowded');
      celeMsg.timer = setTimeout(() => frame.classList.remove('cele-clip'), 650);
    }
    celeMsg.host.classList.toggle('show', on);
  }

  // ---------- phone chrome ----------
  /** On phones the header and day panel fold into one bar (`#mini-bar`) so the sets get the screen. Tapping it opens them;
   *  the fold button, or any touch on the exercises, folds them again. Not saved. State: `data-chrome` on `<html>`. */
  const chrome = { open: false };
  function buildMiniBar() {
    chrome.bar = byId('mini-bar');
    chrome.name = el('span', { class: 'mini-name' }); chrome.count = el('span', { class: 'mini-count' });
    chrome.btn = el('button', { type: 'button', class: 'mini-open', 'aria-expanded': 'false', 'aria-controls': 'day-panel', onclick: () => { setChrome(true); panel.fold.focus(); } },
      ...cellFx(), el('span', { class: 'logo', 'aria-hidden': 'true' }, icon('dumbbell')), chrome.name, chrome.count, icon('expand_more'));
    chrome.bar.append(chrome.btn);
    narrow.addEventListener('change', () => setChrome(chrome.open));
    byId('tread-stage').addEventListener('pointerdown', () => { if (chrome.open) setChrome(false); }, true);
    setChrome(false);
  }
  function setChrome(open) {
    const phone = narrow.matches, root = document.documentElement;
    chrome.open = phone && open;
    if (phone) root.dataset.chrome = chrome.open ? 'open' : 'min'; else delete root.dataset.chrome;
    chrome.bar.hidden = !phone || chrome.open;
    chrome.btn.setAttribute('aria-expanded', String(chrome.open));
    panel.fold.hidden = !phone;
  }

  // ---------- tabs ----------
  const tabs = {};
  function buildTabs() {
    tabs.list = [['workout', 'Workout'], ['week', 'Week']].map(([id, label]) =>
      el('button', { type: 'button', role: 'tab', id: `tab-${id}`, class: 'cell tall tab', 'aria-controls': `panel-${id}` }, ...cellFx(), label));
    tabs.list.forEach((b, i) => {
      b.addEventListener('click', () => showTab(i));
      b.addEventListener('keydown', e => {
        const j = { ArrowRight: 1 - i, ArrowLeft: 1 - i, Home: 0, End: 1 }[e.key];
        if (j == null) return;
        e.preventDefault(); showTab(j); tabs.list[j].focus();
      });
    });
    byId('tabs').append(...tabs.list);
  }
  const workoutShowing = () => !byId('panel-workout').hidden;
  function showTab(i) {
    tabs.list.forEach((b, j) => { b.setAttribute('aria-selected', String(i === j)); b.tabIndex = i === j ? 0 : -1; });
    byId('panel-workout').hidden = i !== 0; byId('panel-week').hidden = i !== 1;
    if (i) tread.cancel();
    update();
  }

  // ---------- week ----------
  /** The Week tab: the seven days with how far each got (a click opens the day), then the plan's training rules. */
  const week = {};
  function buildWeek() {
    week.title = el('h2', { class: 'md-typescale-title-large' });
    week.rows = WEEK.map((d, i) => {
      const r = { when: el('span', { class: 'when' }), count: el('span', { class: 'count meta' }) };
      r.btn = el('button', { type: 'button', class: 'week-day', onclick: () => { setChrome(false); showTab(0); showDay(weekDates(today)[i]); } }, ...cellFx(),
        r.when, el('span', { class: 'what' }, d.name), el('span', { class: 'muscles' }, (d.muscles || []).join(' · ') || d.note || ''), r.count);
      return r;
    });
    byId('week').append(week.title, el('ul', { class: 'week-list' }, week.rows.map(r => el('li', {}, r.btn))),
      el('h2', { class: 'md-typescale-title-large' }, 'Training rules'),
      el('dl', { class: 'rules' }, RULES.flatMap(([k, t]) => [el('dt', {}, k), el('dd', {}, t)])));
  }
  function renderWeek() {
    const dates = weekDates(today);
    week.title.textContent = `This week · ${new Intl.DateTimeFormat(undefined, DATE).formatRange(dates[0], dates[6])}`;
    week.rows.forEach((r, i) => {
      const p = progress(log, dateKey(dates[i]), WEEK[i]);
      r.when.textContent = `${dateText(dates[i], DAY3)} ${dates[i].getDate()}`;
      r.btn.classList.toggle('today', dateKey(dates[i]) === dateKey(today));
      r.btn.dataset.state = p.complete ? 'done' : p.started ? 'part' : '';
      r.count.textContent = WEEK[i].rest ? '' : p.complete ? `Done · ${p.done}/${p.sets}` : `${p.done}/${p.sets} sets`;
      r.btn.setAttribute('aria-label', dayLabel(dates[i]));
    });
  }

  // ---------- exercises ----------
  let views = []; /**< the cards of the day on screen, in order (tread.js calls them items) */
  const repsText = ex => `${ex.reps[0]}–${ex.reps[1]}`;
  /** Every change to an exercise goes through here: make it, re-render, then move the tread on if that finished the
   *  exercise, or celebrate if it finished the workout. @param ex the exercise  @param change does the engine call */
  function act(ex, change) {
    const exDone = () => isDone(stateOf(log, key(), ex)), isComplete = () => progress(log, key(), plan()).complete;
    const wasDone = exDone(), wasComplete = isComplete();
    change();
    settleWeight(weights, ex, key(), statusOf(stateOf(log, key(), ex)) !== 'todo', prefs.unit);
    lastTick = Date.now();
    if (!exDone()) tread.cancel(); // a set was unticked: don't move on, stop celebrating
    update();
    if (wasDone || !exDone()) return;
    if (isComplete() && !wasComplete) tread.celebrate(ADVANCE_DONE_MS + 50);
    else if (tread.focusId === ex.id) tread.advance(() => nextUnfinished(log, key(), plan(), ex.id), ADVANCE_DONE_MS);
  }
  function buildExercises() {
    const d = plan();
    views = (d.exercises || []).map((ex, i) => buildExercise(ex, i, d.exercises.length));
    byId('steps').replaceChildren(...views.map(v => v.root));
    const card = byId('rest-card');
    card.hidden = !d.rest;
    if (!d.rest) return;
    const next = new Date(shown.getFullYear(), shown.getMonth(), shown.getDate() + 1); // a training day follows every rest day
    card.replaceChildren(...[el('h2', {}, 'Rest day'), el('p', {}, d.note || 'Nothing to lift today.'),
      el('p', {}, `Next: ${dateText(next, DAY)}, ${planFor(WEEK, next).name}.`),
      dayIndex(shown) < 6 && button('tonal', 'arrow_forward', `See ${dateText(next, DAY)}`, () => showDay(next))].filter(Boolean));
  }
  /** The TV's screen, made on first use and kept: a browser allows only a few WebGL canvases. */
  const tvScreen = { canvas: null, tube: null };
  /** A symbol on one of the TV's keys. Power is drawn as a line, the others filled. */
  const KEY_ICONS = { pause: 'M6 4h4.5v16H6zM13.5 4H18v16h-4.5z', play: 'M7 3.5v17L20.5 12z', power: 'M12 3v8M6.6 6.4a8 8 0 1 0 10.8 0' };
  function keyIcon(name) {
    const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', name); p.setAttribute('d', KEY_ICONS[name]); s.append(p);
    return s;
  }
  const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** A window with a small tube TV (tv.js). It warms up when the window opens, and its power key shuts it down before the
   *  window closes. With reduced motion the picture is simply there. Used by showExample() and startRest().
   *  @param o label: what the window is; picture: what the screen shows (for screen readers); playing: starts running, not
   *  paused; paint(ctx, palette): draw the picture, COACH.W x COACH.H; run(ms): time passed while running; toggled(playing):
   *  the pause key was pressed; closed(): the window is going; text: what goes under the TV
   *  @return `switchOff()` */
  function openTv(o) {
    const calm = calmMotion();
    if (!tvScreen.canvas) { tvScreen.canvas = el('canvas'); tvScreen.tube = TV.createTube(tvScreen.canvas); }
    const { canvas, tube } = tvScreen, works = () => tube && !tube.lost();
    const picture = el('canvas'), ctx = picture.getContext('2d'); // the picture, before the TV shows it; shown as it is if it can't
    let playing = o.playing, warm = calm ? 1 : 0, off = 0, mode = calm ? 'on' : 'cold', last = 0, stale = true; // cold -> warming -> on -> closing -> closed
    const glass = el('div', { class: 'tv-glass', role: 'img', 'aria-label': o.picture }, works() ? canvas : picture);
    const draw = () => {
      const k = picture.width / COACH.W;
      if (!works() && !picture.isConnected) glass.replaceChildren(picture);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      o.paint(ctx, works() ? 'gray' : prefs.palette);
      if (works()) tube.draw(picture, COACH.HUES[prefs.palette], warm, off);
    };
    const step = now => {
      if (mode === 'closed') return;
      requestAnimationFrame(step);
      screenFx.spare(works() ? glass : null); // the TV has a glow of its own; two would add up to a hard rim
      const moving = mode === 'warming' || mode === 'closing', gone = last ? Math.min(now - last, 100) : 0;
      if (last && gone < 30 && !moving && !stale) return; // once it's warm, about 30 pictures a second is smooth enough
      last = now;
      if (mode === 'warming') { warm = Math.min(1, warm + gone / TV.WARM_MS); if (warm === 1) mode = 'on'; }
      if (mode === 'closing') { off = Math.min(1, off + gone / TV.OFF_MS); if (off === 1) { dialog.close(); return; } }
      if (playing && mode !== 'closing') o.run(mode === 'cold' ? 0 : gone);
      if (moving || playing || stale) { stale = false; draw(); }
    };
    const pause = el('button', { type: 'button', class: 'tv-key', autofocus: true, onclick: () => { playing = !playing; stale = true; label(); o.toggled?.(playing); } });
    const label = () => {
      const name = playing ? 'Pause' : 'Play';
      pause.setAttribute('aria-label', name); pause.title = name; pause.classList.toggle('in', !playing); pause.replaceChildren(keyIcon(playing ? 'pause' : 'play'));
    };
    label();
    const lamp = el('span', { class: 'tv-lamp' });
    /** Switch off, then close. At once with reduced motion, without the TV, or when asked a second time. */
    const switchOff = () => { if (calm || !works() || mode === 'closing') dialog.close(); else { mode = 'closing'; lamp.classList.add('off'); } };
    const power = el('button', { type: 'button', class: 'tv-key power-key', 'aria-label': 'Close', title: 'Close', onclick: switchOff }, keyIcon('power'));
    // as many pixels as the screen shows, so the lines stay sharp
    const size = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width * devicePixelRatio), h = Math.round(w * COACH.H / COACH.W);
      if (w && (w !== picture.width || w !== canvas.width)) { picture.width = canvas.width = w; picture.height = canvas.height = h; draw(); }
    });
    size.observe(glass);
    // the speaker's slots, all equally wide: whole screen pixels, or rounding would make some a pixel thicker than others
    const speaker = el('canvas', { class: 'tv-speaker', 'aria-hidden': 'true' });
    const slots = new ResizeObserver(([e]) => {
      const box = e.devicePixelContentBoxSize?.[0], s = speaker.getContext('2d');
      speaker.width = box ? box.inlineSize : Math.round(e.contentRect.width * devicePixelRatio); speaker.height = box ? box.blockSize : Math.round(e.contentRect.height * devicePixelRatio);
      const slot = Math.max(1, Math.floor(4 * devicePixelRatio + 0.01)), every = Math.round(10 * devicePixelRatio), count = Math.floor((speaker.width - slot) / every) + 1;
      s.fillStyle = getComputedStyle(speaker).color;
      for (let i = 0; i < count; i++) s.fillRect(i * every, 0, slot, speaker.height);
    });
    slots.observe(speaker);
    const dialog = el('md-dialog', { class: 'example-dialog', 'aria-label': o.label },
      el('div', { slot: 'content', class: 'md-typescale-body-medium' },
        el('div', { class: 'tv' }, el('div', { class: 'tv-bezel' }, glass),
          el('div', { class: 'tv-panel' }, speaker, lamp, el('div', { class: 'tv-keys' }, pause, power))),
        o.text));
    dialog.addEventListener('cancel', e => { if (e.target === dialog && mode !== 'closing' && !calm && works()) { e.preventDefault(); switchOff(); } }); // Escape, or a click outside
    const switchOn = () => { if (mode === 'cold') mode = 'warming'; };
    dialog.addEventListener('opened', switchOn); setTimeout(switchOn, 800); // once the window has faded in; `opened` can stall
    openDialog(dialog, () => { mode = 'closed'; size.disconnect(); slots.disconnect(); screenFx.spare(null); o.closed?.(); });
    requestAnimationFrame(step);
    return switchOff;
  }
  /** The example icon on the open card: Gus (coach.js) doing the exercise on the TV. With reduced motion he holds still at the
   *  end of the lift until Play is pressed. */
  function showExample(ex) {
    const calm = calmMotion(), part = ex.parts && el('b');
    let n = calm ? COACH.TOP : 0;
    openTv({
      label: `Example: ${ex.name}`, picture: `Animated example: ${COACH.SHOWN[ex.id] || ex.name}`, playing: !calm,
      run: ms => { n = (n + ms / COACH.FRAME_MS) % COACH.frameCount(ex.id); },
      paint: (ctx, palette) => {
        COACH.draw(ctx, ex.id, n, palette);
        if (part) { const name = ex.parts[COACH.partAt(ex.id, n)]; if (part.textContent !== name) part.textContent = name; }
      },
      text: [el('h2', {}, ex.name),
        el('p', {}, `${ex.sets} × ${repsText(ex)}${ex.unit ? ` ${ex.unit}` : ''}. `, COACH.SHOWN[ex.id] && `Shown: ${COACH.SHOWN[ex.id]}. `, ex.cue, part && [' ', part])],
    });
  }
  /** A set was ticked: the rest before the next one, counted down on the TV from the shortest time the plan gives (REST). It
   *  goes by the clock, so it's still right after the screen slept. At the end it says GO, buzzes where a device can, and
   *  switches itself off. @param ex the exercise  @param i the box ticked */
  const GO_MS = 4000; /**< how long GO stays */
  function startRest(ex, i) {
    const st = stateOf(log, key(), ex);
    if (!restDue(ex, st, i) || progress(log, key(), plan()).complete) return;
    const total = restSeconds(REST[ex.kind]) * 1000, calm = calmMotion();
    let end = Date.now() + total, held = null, over = 0; // held: ms left while paused; over: when the rest ended
    const left = () => Math.max(0, held ?? end - Date.now());
    const rounds = Array.from({ length: ex.sets }, (_, s) => restDue(ex, st, s)), toGo = rounds.filter(done => !done).length;
    const next = !toGo && (plan().exercises || []).find(x => x.id === nextUnfinished(log, key(), plan(), ex.id));
    const title = el('h2', { 'aria-live': 'polite' }, `Rest ${REST[ex.kind]}`);
    // Keep the screen on meanwhile, where the browser lets a page do that. The lock is lost whenever the page is hidden.
    let lock = null, gone = false;
    const stayOn = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then(l => { if (gone) l.release(); else lock = l; }, () => {}); };
    stayOn(); document.addEventListener('visibilitychange', stayOn);
    const switchOff = openTv({
      label: 'Rest timer', picture: 'Stopwatch counting down the rest', playing: true,
      toggled: playing => { if (over) return; if (playing) { end = Date.now() + held; held = null; } else held = left(); },
      run: () => {
        if (!over && left() === 0) { over = Date.now(); title.textContent = 'Rest over'; navigator.vibrate?.([250, 120, 250]); }
        if (over && over !== Infinity && Date.now() - over > GO_MS) { over = Infinity; switchOff(); }
      },
      paint: (ctx, palette) => COACH.drawClock(ctx, calm ? Math.ceil(left() / 1000) * 1000 : left(), total, palette, { paused: held != null, over: !!over, lit: calm || (Date.now() - over) % 1000 < 600 }),
      closed: () => { gone = true; document.removeEventListener('visibilitychange', stayOn); lock?.release(); },
      text: [title, el('p', {}, `${ex.name}: set ${i % ex.sets + 1} done. `, toGo ? `${toGo} to go.` : next && `Next: ${next.name}.`)],
    });
  }
  /** One exercise card: header (number, title, count, status, example, all-sets box) and body (target, cue, the weight, a box per set).
   *  @return the view: its parts, in the shape tread.js expects of an item */
  function buildExercise(ex, i, total) {
    const v = { id: ex.id, ex, num: i + 1, total, label: `exercise ${i + 1}: ${ex.name}` };
    v.check = el('md-checkbox', { 'touch-target': 'wrapper', 'aria-label': `All sets of ${ex.name}`, onchange: () => act(ex, () => setAll(log, key(), ex, v.check.checked)) });
    v.fill = el('i'); v.chip = el('span'); v.result = el('span', { class: 'head-result' });
    v.image = iconButton('image', `Show how: ${ex.name}`, () => showExample(ex));
    v.image.classList.add('example-btn');
    v.titles = el('div', { class: 'step-titles', onkeydown: e => tread.onTitleKey(e, ex.id) },
      el('span', { class: 'overline md-typescale-label-medium' }, `${ex.sets} × ${repsText(ex)}${ex.unit ? ` ${ex.unit}` : ''} · ${ex.parts ? 'superset' : ex.kind}`),
      el('h2', { id: `t-${ex.id}`, class: 'md-typescale-title-medium' }, ex.name));
    v.head = el('div', { class: 'step-head', onclick: e => { if (!e.target.closest('md-checkbox') && tread.focusId !== ex.id) tread.flipTo(ex.id); } },
      el('span', { class: 'avatar-wrap' }, el('span', { class: 'avatar', 'aria-hidden': 'true' }, pad2(i + 1), el('span', { class: 'avatar-prog' }, v.fill))),
      v.titles, el('span', { class: 'head-leader', 'aria-hidden': 'true' }), v.result,
      el('span', { class: 'chip status-chip md-typescale-label-medium' }, v.chip), v.image, v.check);
    const fact = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
    v.boxes = [];
    const setBoxes = part => el('div', { class: 'sets' }, Array.from({ length: ex.sets }, (_, s) => {
      const n = part * ex.sets + s;
      const box = el('md-checkbox', { 'touch-target': 'wrapper', 'aria-label': `${ex.parts ? `${ex.parts[part]}, set` : 'Set'} ${s + 1}, ${repsText(ex)} reps${ex.unit === 'per leg' ? ' per leg' : ''}`,
        onchange: () => { act(ex, () => setTick(log, key(), ex, n, box.checked)); if (box.checked) startRest(ex, n); } });
      const row = el('label', { class: 'set' }, box, el('span', {}, el('span', { class: 'k' }, `Set ${s + 1}`), el('span', { class: 'v' }, `${repsText(ex)} reps`)));
      v.boxes[n] = { box, row };
      return row;
    }));
    // The weight: one field per part. Typing saves at once; an impossible entry is put back on leaving the field.
    v.weights = [];
    const weightField = p => {
      const name = ex.parts ? ex.parts[p] : ex.name;
      const input = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', maxlength: 7, placeholder: '–', 'aria-label': `Weight for ${name}${ex.weight ? `, ${ex.weight}` : ''}`,
        onfocus: () => input.select(), onblur: () => renderExercise(v), onkeydown: e => { if (e.key === 'Enter') input.blur(); },
        oninput: () => { const w = parseWeight(input.value); if (w !== undefined) { setWeight(weights, ex, key(), p, w, prefs.unit); lastTick = Date.now(); update(); } } });
      const unit = el('span', { class: 'unit' }), past = el('span', { class: 'past' });
      v.weights[p] = { input, unit, past };
      return el('label', { class: 'weight' }, el('span', { class: 'weight-text' }, el('span', { class: 'k' }, 'Weight', ex.weight && el('span', {}, ` · ${ex.weight}`)), past), el('span', { class: 'weight-box' }, input, unit));
    };
    v.body = el('div', { class: 'body' },
      el('dl', { class: 'target' }, fact(`Sets × reps${ex.unit ? ` ${ex.unit}` : ''}`, `${ex.sets} × ${repsText(ex)}`), fact('RIR', ex.rir), fact('Rest', REST[ex.kind])),
      ex.cue && el('p', { class: 'cue' }, ex.cue),
      (ex.parts || [null]).map((name, p) => [name && el('h3', { class: 'part-name' }, name), weightField(p), setBoxes(p)]).flat());
    v.clip = el('div', { class: 'body-clip' }, v.body);
    v.root = el('md-elevated-card', { class: 'step', role: 'region', 'aria-labelledby': `t-${ex.id}` }, v.head, v.clip);
    v.entry = () => v.boxes.find(b => !b.box.checked)?.box ?? null; // the next set to tick takes focus
    return v;
  }
  function renderExercise(v) {
    const st = stateOf(log, key(), v.ex), status = statusOf(st), done = st.ticks.filter(Boolean).length;
    v.root.dataset.status = status;
    v.chip.textContent = STATUS[status];
    v.result.textContent = `${done}/${st.ticks.length}`;
    v.result.hidden = v.id === tread.focusId; // the open card's slot label shows it
    v.fill.style.width = `${(100 * done) / st.ticks.length}%`;
    v.check.checked = status === 'done'; v.check.indeterminate = done > 0 && done < st.ticks.length;
    v.boxes.forEach(({ box, row }, i) => { box.checked = st.ticks[i]; row.classList.toggle('on', st.ticks[i]); });
    const now = weightsOn(weights, v.ex, key(), prefs.unit), entered = !!weights[v.ex.id]?.[key()];
    v.weights.forEach(({ input, unit, past }, p) => {
      const before = lastWeight(weights, v.ex, p, key(), prefs.unit);
      if (document.activeElement !== input) input.value = now[p] ?? ''; // never under someone's fingers
      input.classList.toggle('carried', !entered && now[p] != null);
      unit.textContent = prefs.unit;
      past.textContent = before ? `Last: ${weightText(before.w)}, ${pastText(before.key)}` : '';
    });
  }
  /** Cells on the slot's frame: [EXERCISE 02 / 05][COMPOUND] on top, [2/3 SETS] hanging below. Hidden from screen readers:
   *  the card says the same. */
  const slot = { num: el('span', { class: 'cell on slot-num' }), kind: el('span', { class: 'cell slot-title' }), value: el('span', { class: 'cell on slot-value' }) };
  function renderSlot() {
    const v = views.find(x => x.id === tread.focusId);
    if (!v) return;
    const st = stateOf(log, key(), v.ex);
    slot.num.textContent = `Exercise ${pad2(v.num)} / ${pad2(v.total)}`;
    slot.kind.textContent = v.ex.parts ? 'Superset' : v.ex.kind;
    slot.value.textContent = `${st.ticks.filter(Boolean).length}/${st.ticks.length} sets`;
  }

  // ---------- update() ----------
  /** The render pipeline. Every change ends here. */
  function update() {
    views.forEach(renderExercise);
    renderSlot();
    tread.sync();
    persist();
    renderDayPanel();
    renderWeek();
  }

  // ---------- start ----------
  prefs.palette = applyPalette(prefs.palette);
  document.body.append(snackbar);
  const screenFx = createScreen();
  prefs.screen = screenFx.show(prefs.screen);
  syncBorderWidth();
  byId('logo').append(icon('dumbbell'));
  byId('app-actions').append(el('button', { type: 'button', class: 'cell settings-btn', 'aria-label': 'Settings', title: 'Settings', 'aria-haspopup': 'dialog', onclick: showSettings }, ...cellFx(), icon('settings')));
  byId('slot-labels').append(el('div', { class: 'hang tl' }, slot.num, slot.kind), el('div', { class: 'hang br' }, slot.value));
  const tread = createTread({ stage: byId('tread-stage'), host: byId('steps'), frame: byId('focus-frame'), labels: byId('slot-labels'),
    items: () => views, update, active: workoutShowing, message: celeMessage });
  buildTabs();
  buildDayPanel();
  buildMiniBar();
  buildWeek();
  showTab(0);
  showDay(today);
  setInterval(checkClock, CLOCK_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkClock(); }); // timers sleep with the device
  addEventListener('pageshow', checkClock);
  addEventListener('focus', checkClock);
  addEventListener('resize', () => { syncBorderWidth(); tread.layout(); });
  // Another tab saved: take its log and weights, so the two never overwrite each other.
  addEventListener('storage', e => { if ([STORE_KEY, WEIGHTS_KEY, null].includes(e.key)) { log = readLog(); weights = readWeights(); savedText = JSON.stringify(log); savedWeights = JSON.stringify(weights); update(); } });
  document.addEventListener('keydown', e => {
    if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.localName !== 'input' && !document.querySelector('md-dialog[open]')) { e.preventDefault(); showHelp(); }
  });
})();
