# PPL Workout Companion

Opens today's workout from a 5-day push / pull / legs plan, with a box to tick for every set. Made for the
gym: it knows what day it is, remembers your weights and times your rests.

It is **one self-contained HTML file** that works offline: fonts, icons and components are all embedded,
and it makes no network requests of its own.

**[Try it in your browser](https://ging3rb3ardman.github.io/PPL-Workout-Companion/)** · **[Download the HTML file](../../releases/latest/download/ppl-workout-companion.html)**

<p align="center">
  <img src="screenshots/workout.webp" width="640" alt="PPL Workout Companion showing a leg day. The first exercise is done and folded away. The second is open in a bright frame with its sets, reps, rest time and weight, and one of its sets is ticked.">
</p>

## Use it

- **Open it online:** <https://ging3rb3ardman.github.io/PPL-Workout-Companion/>
- **Or download it:** grab `ppl-workout-companion.html` from the latest [release](../../releases/latest) (or from
  this repository) and open it in any modern browser, on a computer or a phone.

What it does:

- **Today's workout, by itself:** Push, Pull, Legs, rest, Upper, Lower, rest. Missed a day? Pick it in the weekday strip.
- **Weights:** type what you used, and it's filled in for you the next time. The settings keep a log, in pounds or kilograms.
- **Rest timer:** ticking a set starts a countdown on a small tube TV.
- **Examples:** on the same TV, Gus shows how each exercise goes.
- **Looks:** two color themes, four old-monitor screen effects (or none) and a full screen mode.

<p align="center">
  <img src="screenshots/example.webp" width="280" alt="On a phone: Gus, a bearded cartoon lifter, shows an exercise on a small green tube TV.">
  &nbsp;
  <img src="screenshots/rest-timer.webp" width="280" alt="On a phone: a stopwatch on the same TV counts down the rest.">
</p>

### Where your data lives

Ticks and weights are saved in the browser's local storage, on your device only. Another browser or device starts empty,
and so does this one after you clear its site data. In some browsers, moving or renaming the downloaded file does too.

### About the plan

The sets, reps and rest times come from a review of training studies, summed up with links under
**Settings > Research of the Workout Plan**. The sit-ups and back extensions are my own addition. It's general information,
not medical advice, and no trainer has checked the animations. If you have an injury or a medical condition, ask a
professional first.

## Build from source

`ppl-workout-companion.html` is built from the sources in `HTML Utility Files/`. The workouts are plain data in
`plan.config.js`. Edit those, then run:

```powershell
powershell -ExecutionPolicy Bypass -File "HTML Utility Files\build.ps1"
```

That needs only Windows PowerShell. To run the checks, with [Node.js](https://nodejs.org/):

```
node "HTML Utility Files/test.js"
```

The Material Web bundle in `vendor/` is the one from
[Calibration Companion](https://github.com/ging3rb3ardman/Calibration-Companion), where its build setup lives.

## Credits and license

Made by GingerBeardMan, written with Claude (Anthropic) in Claude Code. The look comes from my
[Calibration Companion](https://github.com/ging3rb3ardman/Calibration-Companion), after
[cassette](https://github.com/fraawlen/cassette) by Fraawlen. The scan lines are adapted from Timothy Lottes' public
domain CRT shader. The full list of sources is at the end of the HTML file.

Released under the [MIT License](LICENSE). The embedded components keep their own licenses: Material Web and Material
Symbols (Apache 2.0), Lit (BSD 3-Clause), IBM Plex Mono and Share Tech Mono (SIL OFL 1.1). Their full texts are in
[THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).
