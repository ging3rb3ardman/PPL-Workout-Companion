/**
 * @file tread.js
 * @brief The tank tread: one open card in a fixed centre slot, the others chained round a drum in 3D.
 *
 * Ported from Calibration Companion's app.js, where it was part of the page. Here it's a unit of its own: it
 * knows nothing about workouts. The app hands it a list of cards and an `update` callback, and it owns which
 * card is open, the 3D layout, the wheel / key / touch input, the flat list past the last card and the
 * completion sequence. CSS for all of it: "tank tread" and "slot labels" in app.css.
 *
 * @par Map of this file
 * - **open card**: flipTo() (fade out, switch, fade in), sync() (open / collapsed state per card)
 * - **layout**: layoutTread(): every card's place in 3D
 * - **input**: wheel, Page Up / Down, title keys, touch drags
 * - **flat list**: what's past the last card
 * - **celebration**: run, retract, feed, settle, lights
 * - **public interface**: what createTread() returns
 *
 * A card ("item") is `{ id, label, root, head, titles, clip, body, entry }`: the card element, its header, the
 * title block that acts as the keyboard button, the collapsible wrapper, the scrolling body, and a function
 * returning the control that should take focus when the card opens (or null).
 */
/** Make a tread.
 *  @param opts `{ stage, host, frame, labels, items, update, active, message }`: the stage, card container, slot
 *         frame and slot label elements; items() = the cards in order; update() = the app's render (it must
 *         call sync()); active() = is the tread on screen; message(on) = show / hide the completion message
 *  @return the public interface (end of this file) */
function createTread({ stage, host, frame, labels, items, update, active, message }) {
  const FLIP_GAP_MS = 20;        /**< focus moves this long after the fade-out, once the card is in the slot */
  const LENS_OUT_MS = 216;       /**< matches --x-lens-out (CSS) */
  const TREAD_ANGLES = [12, 28, 46, 64, 78]; /**< degrees of bend per link, by distance from the open card */
  const TREAD_GAP = 3;           /**< px between linked cards (along the tread) */
  const FOCUS_GAP = 34;          /**< px between the open card and its neighbours: room for the slot's frame (7px) and label cells */
  const FLAT_GAP = 8;            /**< px between cards when nothing is open (plain list) */
  const SLOT_RADIUS = 0;         /**< px, = --md-sys-shape-corner-medium: square (Cassette) */
  const WHEEL_STEP_PX = 50;      /**< accumulated wheel distance per flip (one mouse notch is about 100px) */
  const WHEEL_COOLDOWN_MS = 240; /**< min time between wheel flips (tames trackpad momentum) */
  const TOUCH_STEP_PX = 72;      /**< finger travel per card while dragging the tread */
  const TOUCH_FOLLOW = 0.35;     /**< how far the stack follows the finger between cards (drag feedback) */
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let focusId = null;            /**< the open card's id, or null (flat list). UI only, never saved */
  let pendingFlip = null;        /**< { id, opts } waiting for the fade-out to finish */
  let slotCard = null;           /**< the card currently positioned in the slot */
  let advanceTimer = 0, celebrateTimer = 0;
  let wheelAcc = 0, lastWheelFlip = 0;
  let flatScroll = 0, flatMax = 0, flatDrag = false, flatFrom = null;
  /** Last pointer was a finger: flips then leave focus alone. A key press or a mouse press clears it. */
  let touchInput = false;
  const touch = { id: null, startY: 0, y: 0, anchor: 0, mode: null, target: null, flat0: 0 };
  /** The running completion sequence, or null. phase: run | unroll | retract | feed | settle | lights. align = run
   *  progress (slot centre -> bottom); baseY = where the bottom card sits; u / shift / stops = retract and feed
   *  progress; quiet = the past-the-last-card variant (no lights or message); timers / raf = what
   *  stopCelebration cancels. */
  let cele = null;
  const view = id => items().find(c => c.id === id);

  // ---------- open card ----------
  /** Flip to a card (or to none: id = null). The panel in the slot first fades out (.lens-out), then the tread
   *  switches and the new panel fades in (.lens-in). Requests that arrive during a fade-out just retarget (last
   *  one wins), so fast wheel or drag input gives one clean switch.
   *  @param id card id, or null to close the open one
   *  @param opts `{ focus }`: 'entry' (default), 'title' or false (leave focus where it is; also after touch) */
  function flipTo(id, opts = {}) {
    const focusTo = opts.focus ?? (touchInput ? false : 'entry');
    if (id && focusTo) focusLater(id, focusTo);
    stopCelebration(); // any flip ends the celebration; the update() that follows lays the tread out normally
    clearTimeout(advanceTimer);
    flatScroll = 0;
    const leaving = focusId ? view(focusId)?.root : null;
    // Pre-lay out the incoming card's content (invisible) while the current panel fades out, so the switch reuses it.
    const prelayout = target => {
      items().forEach(c => c.root.classList.remove('prelayout'));
      const v = target && target !== focusId && view(target);
      if (v) { v.clip.inert = false; v.root.classList.add('prelayout'); }
    };
    if (pendingFlip) { pendingFlip = { id }; prelayout(id); return; } // already fading out: retarget
    if (leaving && id !== focusId && leaving.classList.contains('open') && !reducedMotion.matches) {
      pendingFlip = { id };
      leaving.classList.remove('lens-in'); void leaving.offsetWidth; leaving.classList.add('lens-out');
      slotLabelsFade('lens-out');
      requestAnimationFrame(() => { if (pendingFlip) prelayout(pendingFlip.id); }); // a frame after the fade-out has started
      setTimeout(() => {
        const p = pendingFlip; pendingFlip = null;
        if (!p) return; // the cards were replaced meanwhile (reset)
        leaving.classList.remove('lens-out');
        prelayout(null);
        if (p.id === focusId) { leaving.classList.remove('lens-in'); void leaving.offsetWidth; leaving.classList.add('lens-in'); slotLabelsFade('lens-in'); return; } // changed mind
        switchTo(p.id);
      }, LENS_OUT_MS);
      return;
    }
    switchTo(id);
  }
  /** The actual switch (tread + slot); flipTo() decides when it runs. */
  function switchTo(id) {
    if (id && id !== focusId) view(id).body.scrollTop = 0; // a newly opened card starts at its top
    focusId = id;
    update(); // re-lays the tread; the CSS transform transition turns the move into the flip
  }
  /** Focus follows a flip, once the card is in the slot. Skipped while a dialog is open.
   *  @param id card id  @param where 'entry' (the card's entry() control, else its title) or 'title' */
  function focusLater(id, where = 'title') {
    setTimeout(() => {
      if (focusId !== id || document.querySelector('md-dialog[open]')) return;
      const v = view(id), control = where === 'entry' ? v.entry?.() : null;
      (control || v.titles).focus({ preventScroll: true });
      if (!control) return;
      const r = control.getBoundingClientRect(), b = v.body.getBoundingClientRect(); // a tall body scrolls inside the card
      if (r.bottom > b.bottom) v.body.scrollTop += r.bottom - b.bottom + 12;
      else if (r.top < b.top) v.body.scrollTop -= b.top - r.top + 12;
    }, reducedMotion.matches ? 0 : LENS_OUT_MS + FLIP_GAP_MS);
  }
  /** Open / collapsed state of every card, then the layout. The app calls this at the end of its update(). */
  function sync() {
    const list = items();
    if (focusId && !view(focusId)) focusId = null;
    list.forEach(v => {
      const open = v.id === focusId && cele?.phase !== 'run'; // the celebration's run passes over collapsed ("parked") cards
      v.root.classList.toggle('open', open);
      v.root.classList.toggle('parked', v.id === focusId && !open);
      v.clip.inert = !open; // collapsed bodies are out of the tab order and the accessibility tree
      v.head.classList.toggle('flippable', !open);
      v.titles.tabIndex = open ? -1 : 0;
      if (open) { v.titles.removeAttribute('role'); v.titles.removeAttribute('aria-label'); }
      else { v.titles.setAttribute('role', 'button'); v.titles.setAttribute('aria-label', `Open ${v.label}`); }
      v.titles.setAttribute('aria-expanded', String(open));
    });
    layoutTread();
  }

  // ---------- layout ----------
  /** Lay out the tread. Cards are absolutely positioned at the top of #steps; each gets
   *  translate3d(0, y, z) rotateX(a) with transform-origin at its top edge. Positions are built
   *  outward from the open card, so each link starts exactly where the previous one ends. */
  function layoutTread() {
    if (!host.offsetParent) return; // another tab is showing: nothing to measure
    const stageH = stage.clientHeight, mid = stageH / 2;
    stage.style.setProperty('--stage-h', `${Math.max(120, stageH - FOCUS_GAP * 2 - 8)}px`); // open card cap (its body scrolls)
    const list = items();
    const fi = list.findIndex(c => c.id === focusId);

    // 1. Every card stays in #steps. (Moving the open card's DOM into #focus-frame forced a full style
    //    recalc of all the Material components inside it: that was the ~30ms hitch at each switch.)
    //    The open card is positioned over the fixed centre slot; #focus-frame only draws the frame,
    //    shadow and background, sized to match.
    const frameTop = parseFloat(frame.style.top) || mid, frameH = parseFloat(frame.style.height) || 0;
    const rolling = cele?.phase === 'unroll' || cele?.phase === 'retract' || cele?.phase === 'feed';
    frame.hidden = fi < 0 && !rolling; // celebration / past the end: the frame fades out (CSS) around the last card
    labels.hidden = fi < 0;
    const open = fi >= 0 ? list[fi].root : null;
    const opened = open && open !== slotCard ? open : null;               // newly opened in this layout
    if (slotCard && slotCard !== open) slotCard.style.clipPath = '';        // the card leaving the slot rolls out from where it is
    slotCard = open;

    // 2. Slot size: the open card's natural height (capped by --stage-h), centred in the stage.
    const slotH = open ? open.offsetHeight : 0;
    // whole pixels: the slot labels must line up with the frame rings. Celebration run: the slot slides to the bottom.
    const slotTop = Math.round(cele?.phase === 'run' ? celeSlotTop(mid, slotH, stageH) : mid - slotH / 2);
    if (!(fi < 0 && rolling)) { // unroll / feed: the fading frame stays where the run left it
      frame.style.top = labels.style.top = `${slotTop.toFixed(1)}px`;
      frame.style.height = labels.style.height = `${slotH.toFixed(1)}px`;
    }
    if (open) {
      open.style.zIndex = '30';
      open.style.filter = 'none';
      if (opened) {
        // Start exactly where the slot is now (no travel) and show only the slot's current height, then
        // follow the slot as it resizes: transform + clip-path transition with the frame's top + height.
        open.style.transition = 'none';
        if (frameH) {
          open.style.transform = `translate3d(0, ${frameTop.toFixed(1)}px, 0) rotateX(0deg)`;
          open.style.clipPath = `inset(0 0 ${Math.max(0, slotH - frameH).toFixed(1)}px 0 round ${SLOT_RADIUS}px)`;
        } else { // slot was empty: appear in place (the frame appears with it), no travel from the tread
          open.style.transform = `translate3d(0, ${slotTop.toFixed(1)}px, 0) rotateX(0deg)`;
          open.style.clipPath = `inset(0 0 0 0 round ${SLOT_RADIUS}px)`;
        }
        open.classList.remove('lens-in');
        void open.offsetWidth; // commit the start state (layout is already fresh from the measure above)
        open.style.transition = '';
        open.classList.add('lens-in'); // focus-in on the content
        clearTimeout(open._lensTimer); open._lensTimer = setTimeout(() => open.classList.remove('lens-in'), 700); // after the 584ms fade-in (--x-lens)
        slotLabelsFade('lens-in');
      }
      open.style.transform = `translate3d(0, ${slotTop.toFixed(1)}px, 0) rotateX(0deg)`;
      open.style.clipPath = `inset(0 0 0 0 round ${SLOT_RADIUS}px)`;
    }

    // 3. Tread: chain the other visible cards off the slot's (target) top and bottom edges. Each link
    //    hangs from the edge of its neighbour nearer the slot and bends further away (TREAD_ANGLES).
    const rad = d => (d * Math.PI) / 180;
    const angle = k => (reducedMotion.matches ? 0 : TREAD_ANGLES[Math.min(k, TREAD_ANGLES.length - 1)]);
    const cards = list.map(c => c.root);
    const h = cards.map(r => r.offsetHeight);
    const pos = [];
    if (fi < 0) {
      // Nothing open: a plain list, centred (or from the top if it's taller than the stage).
      // Taller than the stage: it scrolls (flatScroll; wheel / Page keys / drag), from the top (8px).
      const total = h.reduce((a, b) => a + b, 0) + FLAT_GAP * (h.length - 1);
      flatMax = Math.max(0, total + 16 - stageH);
      flatScroll = Math.min(Math.max(0, flatScroll), flatMax);
      let y = total + 16 > stageH ? 8 - flatScroll : mid - total / 2;
      cards.forEach((_, i) => { pos[i] = { y, z: 0, a: 0, depth: 0 }; y += h[i] + FLAT_GAP; });
      // Bottom-out sequence (celebration / past the last card): these replace the flat positions frame by frame.
      if (cele?.phase === 'unroll') rollPos(pos, h, cele);           // hand-over frame: still the curved tread
      else if (cele?.phase === 'retract') retractPos(pos, h, cele);  // the tread reeled into the bottom card
      else if (cele?.phase === 'feed') feedPos(pos, h, cele);        // the flat list feeding up out of it
    } else {
      let hy = slotTop + slotH + FOCUS_GAP, hz = 0;
      for (let i = fi + 1, k = 0; i < cards.length; i++, k++) { // below: hinge at the top edge, bottom recedes
        const a = angle(k);
        pos[i] = { y: hy, z: hz, a: -a, depth: k + 1 };
        const len = h[i] + TREAD_GAP;
        hy += len * Math.cos(rad(a)); hz -= len * Math.sin(rad(a));
      }
      hy = slotTop - FOCUS_GAP; hz = 0;
      for (let i = fi - 1, k = 0; i >= 0; i--, k++) { // above: hinge at the bottom edge, top recedes
        const a = angle(k);
        const ty = hy - h[i] * Math.cos(rad(a)), tz = hz - h[i] * Math.sin(rad(a));
        pos[i] = { y: ty, z: tz, a, depth: k + 1 };
        hy = ty - TREAD_GAP * Math.cos(rad(a)); hz = tz - TREAD_GAP * Math.sin(rad(a));
      }
    }
    cards.forEach((r, i) => {
      if (i === fi) return;
      const p = pos[i];
      // Tab stop only while the header is actually on screen (≥ 40px of the card inside the stage, from
      // its target position): the stage clips the far links, and focus must never land on something
      // hidden. Page Up / Page Down reach the rest (onTreadKey).
      const t = list[i].titles;
      if (t.getAttribute('role') === 'button') {
        const bottom = p.y + h[i] * Math.cos(rad(p.a)); // p.y = projected top edge (above and below the slot)
        t.tabIndex = Math.min(bottom, stageH) - Math.max(p.y, 0) >= 40 ? 0 : -1;
      }
      r.style.transition = rolling || flatDrag ? 'none' : ''; // the unroll / feed is driven frame by frame; a drag follows the finger
      r.style.opacity = p.op != null ? p.op.toFixed(3) : '';
      r.style.clipPath = p.clip != null ? `inset(0 0 ${p.clip.toFixed(1)}px 0)` : '';
      r.style.transform = `translate3d(0, ${p.y.toFixed(1)}px, ${p.z.toFixed(1)}px) rotateX(${+p.a.toFixed(2)}deg)`;
      r.style.zIndex = String(20 - p.depth);
      // Depth shading set directly (not via an inherited custom property: changing one of those on every
      // switch forced a style recalc of every Material component inside each card).
      r.style.filter = p.depth ? `brightness(${(1 - p.depth * 0.11).toFixed(2)})` : 'none';
    });
    // Single-point perspective: the vanishing point is the slot's centre, which never moves.
    host.style.perspectiveOrigin = `50% ${mid.toFixed(1)}px`;
  }
  function slotLabelsFade(cls) {
    const h = labels;
    h.classList.remove('lens-in', 'lens-out'); void h.offsetWidth; h.classList.add(cls);
    if (cls === 'lens-in') { clearTimeout(h._lensTimer); h._lensTimer = setTimeout(() => h.classList.remove('lens-in'), 700); }
  }
  /** Re-lay when any card or the stage changes size. */
  let treadRaf = 0;
  const queueTread = () => { cancelAnimationFrame(treadRaf); treadRaf = requestAnimationFrame(layoutTread); };
  const treadObserver = new ResizeObserver(queueTread);

  // ---------- input ----------
  /** Next card in a direction; null at the ends. @param dir +1 (later) or -1 (earlier) */
  function neighbour(dir) {
    const list = items(), i = list.findIndex(c => c.id === (pendingFlip ? pendingFlip.id : focusId)) + dir;
    return i >= 0 && i < list.length ? list[i].id : null;
  }
  /** Can this scroll container still move in `dir`? */
  const canScroll = (el, dir) => dir > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
  /** What a scroll in `dir` starting at `target` should do: 'native' (scroll the open card's own body), 'flip' (turn
   *  the tread), 'bump' (its end), 'unroll' (down past the last card), 'flat' (nothing open: the flat list) or
   *  'none' (no cards, or an animation is running). Wheel, keys and touch all ask this one function.
   *  @param dir +1 or -1  @param target the element the gesture started on */
  function treadAction(dir, target) {
    if (!items().length) return 'none';
    if (!focusId) return cele ? 'none' : 'flat';
    const body = view(focusId).body;
    if (target && body.contains(target) && canScroll(body, dir)) return 'native';
    if (neighbour(dir)) return 'flip';
    return dir > 0 && !pendingFlip && !cele ? 'unroll' : 'bump';
  }
  /** End of the tread: a short CSS nudge in the direction you pushed. */
  function bump(dir) {
    const cls = dir > 0 ? 'bump-next' : 'bump-prev';
    host.classList.remove('bump-next', 'bump-prev'); void host.offsetWidth; host.classList.add(cls);
    setTimeout(() => host.classList.remove(cls), 180);
  }
  /** Listens on the whole document: the wheel turns the tread wherever the pointer is (header, day
   *  panel, page margins), since the page itself never scrolls. Left alone: Ctrl+wheel (zoom), sideways
   *  scrolling, open dialogs, open dropdown menus, and the other tab (its panel scrolls normally). */
  function onWheel(e) {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
    if (!active()) return;
    if (document.querySelector('md-dialog[open]')) return;
    if (e.target.closest?.('md-menu')?.open) return; // an open menu scrolls itself
    // deltaMode: 0 = pixels (Chrome/Edge: ~100 per notch), 1 = lines (Firefox: 3 per notch), 2 = pages.
    const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1);
    const dir = Math.sign(dy);
    let action = treadAction(dir, e.target);
    if (action === 'native') { wheelAcc = 0; return; }
    e.preventDefault();
    if (action === 'none') return;
    if (action === 'flat') {
      // Scroll the list; once it can't go further, a full notch up rolls back into the tread. (The
      // cooldown also keeps a scroll's momentum from rolling straight back.)
      if (flatCanScroll(dir)) { wheelAcc = 0; lastWheelFlip = performance.now(); flatScrollBy(dy); return; }
      action = dir < 0 ? 'return' : 'bump';
    }
    if (Math.sign(wheelAcc) !== dir) wheelAcc = 0;
    wheelAcc += dy;
    if (Math.abs(wheelAcc) < WHEEL_STEP_PX || performance.now() - lastWheelFlip < WHEEL_COOLDOWN_MS) return;
    wheelAcc = 0; lastWheelFlip = performance.now();
    if (action === 'bump') bump(dir);
    else if (action === 'unroll') startUnroll();
    else if (action === 'return') flatReturn();
    else flipTo(neighbour(dir));
  }
  /** Keyboard: Page Up / Page Down turn the tread one step (like a wheel notch), from anywhere on the
   *  workout tab. Collapsed cards far round the tread are clipped out of view, so they aren't Tab stops
   *  (see layoutTread); these keys reach them. Focus moves into the newly opened card (flipTo), so keyboard
   *  and screen-reader users land on it. Left alone: modifiers, open dialogs/dropdowns, multi-line text,
   *  and a tall open card whose body can still scroll that way (the key scrolls it natively). */
  function onTreadKey(e) {
    if (e.key !== 'PageDown' && e.key !== 'PageUp') return;
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (!active() || document.querySelector('md-dialog[open]')) return;
    const path = e.composedPath();
    if (path.some(n => n.tagName === 'MD-MENU' && n.open)) return;
    const dir = e.key === 'PageDown' ? 1 : -1;
    const action = treadAction(dir, e.target);
    if (action === 'native' || action === 'none') return;
    e.preventDefault();
    if (action === 'bump') { bump(dir); return; }
    if (action === 'unroll') { startUnroll(); return; }
    if (action === 'flat') {
      if (flatCanScroll(dir)) flatScrollBy(dir * stage.clientHeight * 0.8);
      else if (dir < 0) flatReturn(); else bump(dir);
      return;
    }
    flipTo(neighbour(dir));
  }
  /** Keys on a card's title: Enter / Space opens it; up / down, Home / End move along the tread, focus following.
   *  @param e the keydown event  @param id the card's id */
  function onTitleKey(e, id) {
    if ((e.key === 'Enter' || e.key === ' ') && focusId !== id) { e.preventDefault(); flipTo(id); return; }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const list = items(), i = list.findIndex(c => c.id === id);
    const j = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: list.length - 1 }[e.key];
    if (j == null) return;
    e.preventDefault();
    if (j >= list.length && focusId === id && !pendingFlip && !cele) { startUnroll(); return; }
    if (j < 0 || j >= list.length || j === i) { if (j !== i) bump(j < 0 ? -1 : 1); return; }
    flipTo(list[j].id, { focus: 'title' });
  }

  function onTouchStart(e) {
    if (e.touches.length !== 1) { touch.id = null; return; }
    const t = e.touches[0];
    Object.assign(touch, { id: t.identifier, startY: t.clientY, y: t.clientY, anchor: t.clientY, mode: null, target: e.target, flat0: flatScroll });
  }
  function onTouchMove(e) {
    const t = [...e.changedTouches].find(x => x.identifier === touch.id);
    if (!t) return;
    const dy = t.clientY - touch.startY;
    if (!touch.mode) {
      if (Math.abs(dy) < 8) return;
      const action = treadAction(dy < 0 ? 1 : -1, touch.target);
      touch.mode = action === 'native' ? 'native' : action === 'flat' ? 'flat' : 'tread';
    }
    if (touch.mode === 'flat') { // the flat list follows the finger (beyond its ends: the rubber band)
      e.preventDefault();
      touch.y = t.clientY;
      flatDrag = true;
      const want = touch.flat0 - dy;
      flatScrollBy(want - flatScroll);
      const over = want < 0 ? -want : want > flatMax ? flatMax - want : 0; // >0 = pulled down past the top
      host.style.translate = `0 ${(over * TOUCH_FOLLOW).toFixed(1)}px`;
      return;
    }
    if (touch.mode === 'done') { e.preventDefault(); return; } // unrolled: the rest of this drag does nothing
    if (touch.mode !== 'tread') return;
    e.preventDefault(); // we own this gesture
    touch.y = t.clientY;
    // One step per TOUCH_STEP_PX crossed since the last one, in the finger's direction.
    while (Math.abs(touch.y - touch.anchor) >= TOUCH_STEP_PX) {
      const dir = touch.y < touch.anchor ? 1 : -1;
      touch.anchor -= dir * TOUCH_STEP_PX;
      const action = treadAction(dir); // no target: the drag is ours, so never 'native'
      if (action === 'flip') flipTo(neighbour(dir), { focus: false });
      else if (action === 'unroll') { startUnroll(); touch.mode = 'done'; host.style.translate = ''; return; }
      else { if (action === 'bump') bump(dir); touch.anchor = touch.y; break; } // end of the tread / busy: don't bank the travel
    }
    host.style.translate = `0 ${((touch.y - touch.anchor) * TOUCH_FOLLOW).toFixed(1)}px`;
  }
  function onTouchEnd(e) {
    if (![...e.changedTouches].some(x => x.identifier === touch.id)) return;
    const mode = touch.mode; touch.id = null; touch.mode = null;
    if (mode !== 'flat' && mode !== 'tread') return;
    host.classList.add('tread-release'); host.style.translate = '';
    setTimeout(() => host.classList.remove('tread-release'), 180);
    if (mode === 'flat') {
      flatDrag = false;
      if (touch.flat0 <= 0.5 && touch.flat0 - (touch.y - touch.startY) < -60) flatReturn(); // at the top already, then pulled 60px past it
    }
  }

  // ---------- flat list ----------
  /** Scrolling down past the last card turns the tread into a flat list, ending at its bottom (where you were). There
   *  the wheel / Page keys / a drag scroll it when it's taller than the stage; going up past its top rolls back into
   *  the tread at the card you left (flatFrom). Opening a card works as before. */
  const flatCanScroll = dir => (dir > 0 ? flatScroll < flatMax - 0.5 : flatScroll > 0.5);
  function flatScrollBy(dy) { flatScroll = Math.min(Math.max(0, flatScroll + dy), flatMax); layoutTread(); }
  function flatReturn() { const id = view(flatFrom) ? flatFrom : items().at(-1)?.id; if (id) flipTo(id); }

  // ---------- celebration ----------
  /** An easter egg that plays once when the last card is finished. Its middle part (retract + feed) is
   *  shared with scrolling past the last card, which runs the same machinery quietly (cele.quiet).
   *  When the last card is finished (every card done):
   *  - **run**: the focus frame hops quickly down the remaining cards to the last one (each card "parked":
   *    collapsed in the frame), while the slot slides from the stage's centre to its bottom. The tread
   *    above it is then wound up at the bottom of the screen.
   *  - **unroll**: the frame fades; the tread retracts into that last card and the flat list feeds up out of
   *    it, one panel per beat (windAndFeed(), retractPos(), feedPos()).
   *  - **settle**: the sheet slides to the normal flat list, then a small damped bounce: it locks in place.
   *  - **lights**: the card headers act as marquee bulbs (the collapsed header's hover overlay, `.lit`): a
   *    chase running upward, then all blinking together. Meanwhile a "✓ Workout complete" cell slides
   *    down from behind the day panel's bottom-left edge (#celeMsg).
   *
   *  Any flip, tab or day switch, or unticking a set ends it at once. Reduced motion: no movement;
   *  every header lights once, briefly, with the message. */
  const CELE = {
    runStepMs: 260,     // per hop down the cards; the .cele-run transitions take 240ms
    holdMs: 260,        // the wound tread rests at the bottom before unrolling
    bottomGap: 16,      // px from the slot's bottom to the stage's bottom at the end of the run (frame rings 7px + air)
    // The tread retracts into the bottom card, then the flat list feeds up, both with a beat per panel:
    // duration = cadenceMs + panels × cadencePerPanelMs; the speed dips to (1 − cadence) of the mean as each
    // panel crosses the edge, and never stops.
    cadenceMs: 220, cadencePerPanelMs: 95, cadence: 0.6,
    settleMs: 480,      // = the .cele-settle transition (CSS): bottom-anchored sheet -> final list
    lockMs: 400,        // = tread-lock keyframes (CSS): the damped bounce
    chaseStepMs: 170, chaseMs: 2900, // chase: every 3rd bulb lit, moving up one card per card
    blinkHalfMs: 320, blinkCycles: 4, // blink: all on / all off (~1.6 Hz, far under the 3 flashes/s limit)
  };
  const celeLater = (ms, fn) => { const c = cele; c.timers.push(setTimeout(() => { if (cele === c) fn(); }, ms)); };
  /** Start the full sequence (see #CELE). The app decides when: the last card was just finished. */
  function startCelebration() {
    if (!active() || !items().length) return;
    stopCelebration();
    clearTimeout(advanceTimer);
    cele = { phase: 'run', align: 0, m: 0, base: 0, baseY: 0, timers: [], raf: 0 };
    flatScroll = 0; // the celebration's list settles from the top
    if (reducedMotion.matches) {
      cele.phase = 'lights'; focusId = null;
      update(); litAll(true); message(true);
      celeLater(1600, stopCelebration);
      return;
    }
    runDown();
  }
  /** Past the last card: the same sequence, quietly (no lights or message), ending as the flat list scrolled to its
   *  bottom, so the card you left is where it was. */
  function startUnroll() {
    if (cele || !focusId) return;
    clearTimeout(advanceTimer);
    flatFrom = focusId; flatScroll = Infinity; // clamped to the bottom by layoutTread
    if (reducedMotion.matches) { focusId = null; update(); return; }
    cele = { phase: 'run', align: 0, m: 0, base: 0, baseY: 0, timers: [], raf: 0, quiet: true };
    runDown();
  }
  /** The run: the focus frame hops down to the last visible card, one hop per runStepMs, while the slot slides
   *  to the stage's bottom; then a short hold and the unroll. */
  function runDown() {
    // Hop from the card in focus (else the last card) to the last visible card.
    const list = items();
    let from = list.findIndex(c => c.id === focusId);
    if (from < 0) from = list.length - 1;
    const ids = list.slice(from).map(c => c.id);
    const hops = Math.max(1, ids.length - 1); // with nothing below, one hop just moves the slot to the bottom
    stage.classList.add('cele', 'cele-run');
    let k = 0;
    const hop = () => {
      focusId = ids[Math.min(k, ids.length - 1)];
      cele.align = k / hops; // 0 = slot centred, 1 = slot at the bottom
      update();
      if (k < hops) { k++; celeLater(CELE.runStepMs, hop); }
      else celeLater(CELE.runStepMs + CELE.holdMs, unroll);
    };
    hop();
  }
  /** During the run the slot slides from the centre (align 0) to the bottom of the stage (align 1). */
  const celeSlotTop = (mid, slotH, stageH) => {
    const centred = mid - slotH / 2, bottom = stageH - slotH - CELE.bottomGap;
    return centred + (Math.max(centred, bottom) - centred) * cele.align;
  };
  /** The tread's curve as a function of chain position, shared by the bottom-out phases.
   *  rollPos: the last card lies flat where the slot left it (baseY); the cards above hang off each other's
   *  edges and bend back by the tread's curve (TREAD_ANGLES, interpolated), with the tread's gaps. m = how many
   *  links above the last card are unwound. The sequence only uses m = 0, which is exactly the tread the run
   *  ended on: it is the hand-over frame between the run (CSS-driven) and the retract (frame-driven). */
  const ROLL_CURVE = [0, ...TREAD_ANGLES]; /**< degrees by wound distance 0, 1, 2, …; beyond the end: the last */
  const rollAngle = w => {
    if (w <= 0) return 0;
    const i = Math.floor(w), f = w - i, last = ROLL_CURVE.length - 1;
    if (i >= last) return ROLL_CURVE[last];
    return ROLL_CURVE[i] + (ROLL_CURVE[i + 1] - ROLL_CURVE[i]) * f;
  };
  function rollPos(pos, h, c) {
    const rad = d => (d * Math.PI) / 180, n = pos.length, b = n - 1;
    c.base = b;
    pos[b] = { y: c.baseY, z: 0, a: 0, depth: 0 };
    let hy = c.baseY, hz = 0, prevA = 0;
    for (let i = b - 1, j = 1; i >= 0; i--, j++) {
      const wound = Math.max(0, j - c.m), a = rollAngle(wound);
      const gap = FLAT_GAP + ((j === 1 ? FOCUS_GAP : TREAD_GAP) - FLAT_GAP) * Math.min(1, wound); // tread gaps -> flat gaps
      hy -= gap * Math.cos(rad(prevA)); hz -= gap * Math.sin(rad(prevA)); // the gap runs along the link below (as in the tread)
      const ty = hy - h[i] * Math.cos(rad(a)), tz = hz - h[i] * Math.sin(rad(a));
      pos[i] = { y: ty, z: tz, a, depth: Math.min(6, Math.ceil(wound)) };
      hy = ty; hz = tz; prevA = a;
    }
  }
  /** Retract: the curved tread above the bottom card is reeled into it, like a tank
   *  tread running down into its roller. c.u = how far the chain has run in (px along the chain). A link's
   *  bottom edge sits s = (its distance along the chain at u = 0) - u above the bottom card's top edge E; its
   *  bend follows its place on the chain (rollAngle of its link index, less the links that have run in), so it
   *  straightens as it nears E. At u = 0 this is exactly rollPos at m = 0, the tread the run ended on. A link
   *  reaching E is upright and slides down behind the bottom card, clipped at E (exact, since it's upright). */
  function retractPos(pos, h, c) {
    const rad = d => (d * Math.PI) / 180, b = pos.length - 1, E = c.baseY;
    pos[b] = { y: E, z: 0, a: 0, depth: 0 };
    const avg = h.slice(0, b).reduce((x, y) => x + y, 0) / Math.max(1, b) + TREAD_GAP;
    let hy = E, hz = 0, prevA = 0, prevIn = true, d = 0;
    c.stops = [0]; // beat points for the cadence: u when each link has just gone in
    for (let i = b - 1, j = 1; i >= 0; i--, j++) {
      const gap = j === 1 ? FOCUS_GAP : TREAD_GAP;
      d += gap; const sAt = d - c.u; d += h[i];          // sAt: this link's bottom edge, along the chain from E
      c.stops.push(d);
      if (sAt + h[i] <= 0) { pos[i] = { y: E, z: 0, a: 0, depth: 1, clip: h[i] }; prevIn = true; continue; } // all in
      if (sAt < 0) {                                     // going in: upright, the part below E hidden
        const y = E - h[i] - sAt;
        pos[i] = { y, z: 0, a: 0, depth: 1, clip: -sAt };
        hy = y; hz = 0; prevA = 0; prevIn = false; continue;
      }
      const a = rollAngle(j - c.u / avg);
      if (prevIn) { hy = E - sAt; hz = 0; }              // the links below are all in: rise straight from E
      else { hy -= gap * Math.cos(rad(prevA)); hz -= gap * Math.sin(rad(prevA)); }
      const ty = hy - h[i] * Math.cos(rad(a)), tz = hz - h[i] * Math.sin(rad(a));
      pos[i] = { y: ty, z: tz, a, depth: Math.min(6, Math.ceil(Math.max(0, j - c.u / avg))) || 1 };
      hy = ty; hz = tz; prevA = a; prevIn = false;
    }
  }
  /** Feed: the bottom card stays where the run left it (baseY) and the flat list
   *  comes up out from behind it like paper from a printer: a flat sheet (FLAT_GAP spacing, no tilt) whose
   *  top card leads, pushed straight up. c.shift = px still to go (sheet below the bottom card's top edge,
   *  hidden) -> 0 (in place). Each card is clipped at that edge, so it appears to slide out from behind the bottom card. */
  function feedPos(pos, h, c) {
    const b = pos.length - 1, E = c.baseY;
    pos[b] = { y: E, z: 0, a: 0, depth: 0 };
    if (b < 1) return;
    const fy = [];
    for (let i = b - 1, y = E - FLAT_GAP; i >= 0; i--) { y -= h[i]; fy[i] = y; y -= FLAT_GAP; }
    // shift: px the sheet is still below its place; starts with the top card's top edge on the line. Beat
    // points: each card just out (its bottom edge on the line), the last one = in place.
    const total = E - fy[0];
    if (c.shift == null) c.shift = total;
    c.stops = [total, ...fy.slice(0, b - 1).map((y, i) => E - y - h[i]), 0];
    const shift = c.shift;
    for (let i = 0; i < b; i++) {
      const y = fy[i] + shift;
      pos[i] = { y, z: 0, a: 0, depth: 0, clip: Math.min(h[i], Math.max(0, y + h[i] - E)) };
    }
  }
  /** Hand-over from the run to the frame-driven part: fade the frame, lay out the same tread by rollPos, go. */
  function unroll() {
    const st = stage;
    cele.baseY = parseFloat(frame.style.top) || 0; // where the last card sits
    st.classList.remove('cele-run'); st.classList.add('cele-unroll'); // the frame fades out around the last card
    cele.phase = 'unroll';
    focusId = null;
    update(); // m = 0: the same tread, now laid out by rollPos (= the retract's starting point)
    windAndFeed();
  }
  /** Retract + feed, the heart of the bottom-out motion:
   *  - **retract**: the tread runs down into the bottom card like a tank tread into its roller (retractPos());
   *  - **feed**: the flat list comes up out from behind the bottom card, top card first, like paper from a
   *    printer (feedPos());
   *  - then settle and lock. */
  function windAndFeed() {
    const c = cele;
    // Cadence: the feel of a heavy but well-oiled machine taking in one panel at a time. The chain never
    // stops or reverses: the whole run eases in and out
    // (heavy momentum), and within it the speed dips as each panel crosses the edge and surges between, a
    // smooth beat per panel. x = panels moved (eased); f' = f − A·sin(2πf)/2π keeps the speed ≥ 1 − A of the mean.
    const ratchet = (key, then) => {
      const stops = c.stops, n = stops.length - 1, A = CELE.cadence, t0 = performance.now();
      const T = CELE.cadenceMs + n * CELE.cadencePerPanelMs;
      const ease = t => (1 - Math.cos(Math.PI * t)) / 2; // in-out sine: gets the mass moving, brings it to rest
      const frame = now => {
        if (cele !== c) return;
        const t = Math.min(1, (now - t0) / T), x = n * ease(t), i = Math.min(n - 1, Math.floor(x)), f = x - i;
        const g = f - (A * Math.sin(2 * Math.PI * f)) / (2 * Math.PI);
        c[key] = stops[i] + (stops[i + 1] - stops[i]) * g;
        layoutTread();
        if (t < 1) c.raf = requestAnimationFrame(frame); else then();
      };
      c.raf = requestAnimationFrame(frame);
    };
    c.phase = 'retract'; c.u = 0; layoutTread(); // measures the chain (c.stops)
    ratchet('u', () => {
      c.phase = 'feed'; c.shift = null; layoutTread(); // the sheet below the line (c.stops)
      ratchet('shift', settle);
    });
  }
  /** Settle: CSS transitions carry the sheet to the normal flat list, then a damped bounce locks it in place. */
  function settle() {
    cele.phase = 'settle';
    stage.classList.remove('cele-unroll');
    stage.classList.add('cele-settle');
    layoutTread(); // the normal flat list: the sheet slides from the bottom to its place
    celeLater(CELE.settleMs, () => {
      stage.classList.remove('cele-settle');
      host.classList.remove('cele-lock'); void host.offsetWidth; host.classList.add('cele-lock'); // damped bounce: locks in place
      celeLater(CELE.lockMs, () => { host.classList.remove('cele-lock'); if (cele.quiet) stopCelebration(); else lights(); });
    });
  }
  const litAll = on => items().forEach(c => c.head.classList.toggle('lit', on));
  /** Lights: the card headers become marquee bulbs. A chase climbs the list (every third bulb lit), then all of
   *  them blink together; the completion cell is down for the whole show. */
  function lights() {
    cele.phase = 'lights';
    message(true); // stays up until the lights end (stopCelebration)
    const heads = items().map(c => c.head); // top to bottom
    const n = heads.length, chaseSteps = Math.round(CELE.chaseMs / CELE.chaseStepMs);
    let tick = 0;
    const step = () => {
      if (tick < chaseSteps) { // chase: k counts cards from the bottom, so the lit ones climb as tick grows
        heads.forEach((h, i) => h.classList.toggle('lit', ((n - 1 - i - tick) % 3 + 3) % 3 === 0));
        tick++; celeLater(CELE.chaseStepMs, step);
      } else if (tick < chaseSteps + CELE.blinkCycles * 2) { // blink: all on, all off
        litAll((tick - chaseSteps) % 2 === 0);
        tick++; celeLater(CELE.blinkHalfMs, step);
      } else stopCelebration();
    };
    step();
  }
  /** End the celebration where it is. Doesn't lay out: the caller's update() (or the next layout) does. */
  function stopCelebration() {
    if (!cele) return;
    const showing = cele.phase === 'lights';
    cele.timers.forEach(clearTimeout); cancelAnimationFrame(cele.raf);
    cele = null;
    stage.classList.remove('cele', 'cele-run', 'cele-unroll', 'cele-settle');
    host.classList.remove('cele-lock');
    items().forEach(c => c.head.classList.remove('lit'));
    if (showing) message(false); // slides back up behind the day panel's bottom line
  }

  // ---------- public interface ----------
  // Non-passive where we may preventDefault. The wheel works wherever the pointer is, since the page never scrolls.
  document.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('keydown', onTreadKey);
  document.addEventListener('pointerdown', e => { touchInput = e.pointerType === 'touch'; }, true);
  document.addEventListener('keydown', () => { touchInput = false; }, true);
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchmove', onTouchMove, { passive: false });
  stage.addEventListener('touchend', onTouchEnd);
  stage.addEventListener('touchcancel', onTouchEnd);

  return {
    get focusId() { return focusId; },
    flipTo, sync, onTitleKey, layout: queueTread,
    /** The cards were replaced: open `id` (or none) without any motion. Calls update(). */
    reset(id) {
      stopCelebration(); clearTimeout(advanceTimer); clearTimeout(celebrateTimer);
      pendingFlip = null; slotCard = null; flatFrom = null; flatScroll = 0; wheelAcc = 0;
      focusId = id;
      stage.classList.remove('tread-ready');
      frame.style.top = frame.style.height = '';
      treadObserver.disconnect();
      treadObserver.observe(stage);
      items().forEach(c => treadObserver.observe(c.root));
      update();
      // Transitions switch on only after the first layout, so cards don't fly in.
      requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.add('tread-ready')));
    },
    /** Flip onward after `ms`, unless the open card changes first. @param next returns the id to open, or null */
    advance(next, ms) {
      const from = focusId;
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => { if (focusId === from && !pendingFlip) flipTo(next()); }, ms);
    },
    /** Start the celebration after `ms`. */
    celebrate(ms) { clearTimeout(advanceTimer); clearTimeout(celebrateTimer); celebrateTimer = setTimeout(startCelebration, ms); },
    /** Call off anything scheduled or playing (a set was unticked, the tab changed). The next sync() lays out. */
    cancel() { clearTimeout(advanceTimer); clearTimeout(celebrateTimer); if (!cele?.quiet) stopCelebration(); },
  };
}
