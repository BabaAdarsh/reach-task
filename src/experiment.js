/**
 * experiment.js — turn a declarative protocol config into a flat trial list.
 *
 * A protocol is a list of phases; each phase repeats a set of target angles for
 * a number of cycles under one perturbation spec. This expansion is pure and
 * deterministic given a seed, so a protocol fully and reproducibly specifies an
 * experiment. See configs/*.json for examples.
 *
 * @module experiment
 */

/** Mulberry32 — a tiny seeded PRNG so trial orders are reproducible. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Expand a protocol config into a flat list of trial objects.
 *
 * @param {object} config
 * @param {object[]} config.phases  each: { name, targets:number[], cycles,
 *        perturbation, order:"random"|"fixed", feedback }
 * @param {number} [config.seed]
 * @returns {object[]} trials with absolute trialNum, phase, targetAngle,
 *          perturbation (with per-phase trial index in `trialInPhase`), feedback.
 */
export function buildTrials(config) {
  const rng = mulberry32(config.seed ?? 1);
  const trials = [];
  let trialNum = 0;

  for (const phase of config.phases) {
    const targets = phase.targets ?? [0, 45, 90, 135, 180, 225, 270, 315];
    const cycles = phase.cycles ?? 1;
    let inPhase = 0;
    for (let c = 0; c < cycles; c++) {
      const order = (phase.order ?? "random") === "random" ? shuffle(targets, rng) : targets.slice();
      for (const angle of order) {
        trials.push({
          trialNum: trialNum++,
          phase: phase.name,
          targetAngle: angle,
          perturbation: { ...(phase.perturbation ?? { type: "none" }) },
          trialInPhase: inPhase++,
          feedback: phase.feedback ?? "online",
        });
      }
    }
  }
  return trials;
}

/** Basic structural validation of a protocol; returns an array of problems. */
export function validateConfig(config) {
  const problems = [];
  if (!Array.isArray(config.phases) || config.phases.length === 0) {
    problems.push("config.phases must be a non-empty array");
    return problems;
  }
  config.phases.forEach((p, i) => {
    if (!p.name) problems.push(`phase[${i}] missing name`);
    if (p.perturbation && p.perturbation.type === "rotation" &&
        p.perturbation.schedule === "ramp" && !(p.perturbation.rampTrials > 0)) {
      problems.push(`phase[${i}] ramp rotation needs rampTrials > 0`);
    }
  });
  return problems;
}
