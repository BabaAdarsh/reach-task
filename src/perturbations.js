/**
 * perturbations.js — the visuomotor perturbations used in modern sensorimotor
 * adaptation research. Each perturbation is a pure function mapping the true
 * hand position to the *displayed* cursor position, given the trial context.
 *
 * Implemented:
 *  - none          : veridical cursor
 *  - rotation      : visuomotor rotation about the start (abrupt or ramped)
 *  - clamp         : task-irrelevant clamped feedback — cursor locked to a fixed
 *                    angle from the target REGARDLESS of hand direction. Isolates
 *                    implicit adaptation (Morehead, Taylor, Parvin, Ivry 2017;
 *                    Tsay et al.). The participant is told to ignore it.
 *  - target_jump   : the target steps to a new angle mid-reach (online control;
 *                    cursor stays veridical).
 *  - mirror        : mirror-reversal of the cursor across an axis (de novo
 *                    learning).
 *
 * @module perturbations
 */

import { rotatePoint, mirrorPoint, targetOnRing, distance, angleTo, RAD } from "./geometry.js";

/**
 * Compute the effective rotation magnitude for a trial under a schedule.
 *
 * @param {object} spec  { size, schedule: "abrupt"|"ramp", rampTrials }
 * @param {number} trialInPhase  0-based index within the perturbation phase
 */
export function rotationMagnitude(spec, trialInPhase) {
  const size = spec.size ?? 0;
  if ((spec.schedule ?? "abrupt") === "ramp") {
    const ramp = Math.max(1, spec.rampTrials ?? 1);
    const frac = Math.min(1, (trialInPhase + 1) / ramp);
    return size * frac;
  }
  return size;
}

/**
 * Map true hand position to displayed cursor position.
 *
 * @param {object} args
 * @param {{x,y}} args.hand     current hand position (screen px)
 * @param {{x,y}} args.start    start/centre position
 * @param {{x,y}} args.target   target position
 * @param {number} args.targetRadius  ring radius (px)
 * @param {object} args.pert    { type, ... } perturbation spec for this trial
 * @param {number} args.trialInPhase  index within the perturbation phase
 * @returns {{x,y}} displayed cursor position
 */
export function applyPerturbation({ hand, start, target, targetRadius, pert, trialInPhase = 0 }) {
  if (!pert || pert.type === "none") return { x: hand.x, y: hand.y };

  switch (pert.type) {
    case "rotation": {
      const mag = rotationMagnitude(pert, trialInPhase);
      return rotatePoint(hand, start, mag);
    }

    case "mirror": {
      return mirrorPoint(hand, start, pert.axisDeg ?? 90);
    }

    case "clamp": {
      // Cursor is locked to (target angle + clamp size), at the hand's current
      // radial distance. Hand direction is ignored entirely — the hallmark of
      // task-irrelevant clamped feedback.
      const targetAngle = angleTo(start, target);
      const clampAngle = (targetAngle + (pert.size ?? 0)) * RAD;
      const r = distance(start, hand);
      return { x: start.x + r * Math.cos(clampAngle), y: start.y - r * Math.sin(clampAngle) };
    }

    case "target_jump": {
      // Cursor is veridical; the jump is handled by resolveTarget below.
      return { x: hand.x, y: hand.y };
    }

    default:
      return { x: hand.x, y: hand.y };
  }
}

/**
 * Resolve the (possibly jumped) target for the current frame. For target-jump
 * trials, once the hand passes `jumpAtRadiusFrac` of the way to the target the
 * target relocates by `jumpDeg`. Returns the target position to display and a
 * boolean `jumped`.
 *
 * @returns {{ target:{x,y}, angleDeg:number, jumped:boolean }}
 */
export function resolveTarget({ hand, start, baseAngleDeg, targetRadius, pert, hasJumped }) {
  if (!pert || pert.type !== "target_jump") {
    return { target: targetOnRing(start, targetRadius, baseAngleDeg), angleDeg: baseAngleDeg, jumped: false };
  }
  const frac = distance(start, hand) / targetRadius;
  const trigger = pert.jumpAtRadiusFrac ?? 0.4;
  if (hasJumped || frac >= trigger) {
    const newAngle = baseAngleDeg + (pert.jumpDeg ?? 0);
    return { target: targetOnRing(start, targetRadius, newAngle), angleDeg: newAngle, jumped: true };
  }
  return { target: targetOnRing(start, targetRadius, baseAngleDeg), angleDeg: baseAngleDeg, jumped: false };
}
