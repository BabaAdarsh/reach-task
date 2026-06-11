# reach-task

[![Tests](https://github.com/BabaAdarsh/reach-task/actions/workflows/tests.yml/badge.svg)](https://github.com/BabaAdarsh/reach-task/actions/workflows/tests.yml)
[![No build step](https://img.shields.io/badge/build-none-brightgreen.svg)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

A dependency-free, browser-based framework for **centre-out reaching experiments** — the workhorse paradigm of human sensorimotor learning research. It runs on a laptop trackpad, a mouse, or a touchscreen/tablet, records full reach trajectories, and exports analysis-ready CSV. Because it is pure static HTML + ES modules, it deploys for **free on GitHub Pages** and scales to web- and smartphone-based data collection.

**[▶ Live demo](https://babaadarsh.github.io/reach-task/)**

<p align="center">
  <img src="figures/learning_curve.png" width="760" alt="Adaptation to a 45-degree visuomotor rotation with after-effect">
</p>

*Above: data from the framework's own pipeline, a synthetic learner adapting to a 45° rotation and showing the classic after-effect on washout.*

## Why it exists

Most online motor-control tools either require a build toolchain, lock you into one paradigm, or hide the perturbation maths. `reach-task` keeps the geometry and perturbations in small, **unit-tested pure modules** you can read in one sitting, separates them cleanly from the browser rendering layer, and drives everything from a declarative JSON protocol. It is meant to be both a usable experiment platform and a clear reference implementation.

## Paradigms included

| Paradigm | What the cursor does | What it measures |
|---|---|---|
| **Visuomotor rotation** | rotated about the start (abrupt or ramped) | trial-to-trial adaptation, after-effects |
| **Error-clamp** (task-irrelevant) | locked to a fixed angle from the target, **independent of the hand** | *implicit* recalibration in isolation (Morehead et al., 2017; Tsay et al., 2021) |
| **Target jump** | veridical; the target steps mid-reach | rapid online feedback control |
| **Mirror reversal** | reflected across an axis | de novo learning (re-aiming, not recalibration) |

## Design

```
src/
  geometry.js       pure planar maths (angles, rotation, mirror, reach error)   ← tested
  perturbations.js  cursor transforms for every paradigm                        ← tested
  experiment.js     JSON protocol -> reproducible flat trial list               ← tested
  recorder.js       trajectory capture + summary measures + CSV/JSON export      ← tested
  engine.js         canvas rendering, pointer/touch input, trial state machine   (browser)
configs/            ready-to-run protocols (visuomotor_rotation, error_clamp, ...)
analysis/           pandas loader + learning-curve helpers
tools/simulate.mjs  headless end-to-end pipeline check / demo-data generator
```

The state machine for each trial is `start-hold → go → moving → feedback → return`. Trajectories are sampled every animation frame with millisecond timestamps; summary measures include reaction time, movement time, and **hand angle at peak velocity** and **at target distance** — the field-standard readouts.

## Run it

No install, no build:

```bash
git clone https://github.com/BabaAdarsh/reach-task.git
cd reach-task
python3 -m http.server 8000      # or any static server
# open http://localhost:8000
```

Pick a protocol, reach, and hit **Download CSV**. Data never leaves the device.

## Define an experiment

Protocols are plain JSON — phases of (targets × cycles) under one perturbation:

```json
{
  "name": "Visuomotor rotation (45 deg)",
  "seed": 1,
  "phases": [
    { "name": "baseline",   "targets": [45,135,225,315], "cycles": 5,  "perturbation": {"type":"none"} },
    { "name": "adaptation", "targets": [45,135,225,315], "cycles": 20, "perturbation": {"type":"rotation","size":45,"schedule":"abrupt"} },
    { "name": "washout",    "targets": [45,135,225,315], "cycles": 8,  "perturbation": {"type":"none"}, "feedback": "none" }
  ]
}
```

Trial order is shuffled reproducibly from `seed`.

## Tests

Pure logic is fully tested with the Node built-in test runner (no dependencies):

```bash
npm test          # node --test over tests/
node tools/simulate.mjs configs/visuomotor_rotation.json out.csv   # end-to-end check
```

37 assertions cover the angle maths, every perturbation (including the hand-independence of the clamp), protocol expansion and reproducibility, and the recorder's summary measures and CSV schema.

## Analysis

```python
from analysis.reachdata import load_trials, learning_curve, phase_asymptote
df = load_trials("out.csv")
lc = learning_curve(df)                      # mean +/- SEM hand angle per trial
asy = phase_asymptote(df, "adaptation")      # late-adaptation level
```

## Background reading

- Morehead, Taylor, Parvin & Ivry (2017). Characteristics of implicit sensorimotor adaptation revealed by task-irrelevant clamped feedback. *J Cogn Neurosci*.
- Tsay, Kim, Saxena, Parvin, Verstynen & Ivry (2021). Dissociable use-dependent and error-based processes. *eLife* / related.
- Smith, Ghazizadeh & Shadmehr (2006). Interacting adaptive processes with different timescales. *PLOS Biology*.

See also the companion modelling toolbox, [motor-adaptation-models](https://github.com/BabaAdarsh/motor-adaptation-models), for fitting state-space models to the data this collects.

## License

MIT © Adarsh Kumar. See [LICENSE](LICENSE).
