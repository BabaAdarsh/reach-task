/**
 * geometry.js — pure planar geometry for centre-out reaching.
 *
 * All angles are in degrees unless suffixed `Rad`. The coordinate convention is
 * screen-like: +x is right, +y is DOWN (canvas default). To keep the maths
 * intuitive for reaching (counter-clockwise positive, like the unit circle), we
 * negate y when computing angles so that "up" on screen is +90 degrees.
 *
 * These functions are deliberately free of any DOM/canvas dependency so they
 * can be unit-tested in Node and reused for offline analysis.
 *
 * @module geometry
 */

export const DEG = 180 / Math.PI;
export const RAD = Math.PI / 180;

/** Wrap an angle to the half-open interval (-180, 180]. */
export function wrapDeg(deg) {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  // Map -180 to +180 for a canonical, symmetric range.
  if (a === -180) a = 180;
  return a;
}

/** Euclidean distance between two points {x, y}. */
export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Angle of the vector from `origin` to `point`, in degrees, screen convention
 * corrected so that up = +90, right = 0, down = -90, left = 180.
 */
export function angleTo(origin, point) {
  const dx = point.x - origin.x;
  const dy = -(point.y - origin.y) || 0; // flip screen-y; coerce -0 -> 0 so left = +180
  return Math.atan2(dy, dx) * DEG;
}

/**
 * Rotate `point` about `origin` by `deg` degrees (counter-clockwise positive in
 * maths convention, i.e. the visual rotation a participant experiences).
 * Returns a new {x, y}.
 */
export function rotatePoint(point, origin, deg) {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  // Negative because screen-y is inverted relative to maths-y.
  const r = -deg * RAD;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return {
    x: origin.x + dx * cos - dy * sin,
    y: origin.y + dx * sin + dy * cos,
  };
}

/**
 * Reflect `point` about a mirror axis through `origin` at orientation
 * `axisDeg` (the axis direction in maths-degrees). Used for mirror-reversal
 * ("de novo") learning tasks. Default axis is vertical (90 deg), the most
 * common mirror task.
 */
export function mirrorPoint(point, origin, axisDeg = 90) {
  const dx = point.x - origin.x;
  const dy = -(point.y - origin.y);
  const a = axisDeg * RAD;
  const cos2 = Math.cos(2 * a);
  const sin2 = Math.sin(2 * a);
  // Householder reflection across a line through the origin at angle a.
  const rx = dx * cos2 + dy * sin2;
  const ry = dx * sin2 - dy * cos2;
  return { x: origin.x + rx, y: origin.y - ry };
}

/**
 * Signed angular reach error: how far the hand (or cursor) angle is from the
 * target angle, wrapped to (-180, 180]. Positive = counter-clockwise of target.
 *
 * @param {number} handAngleDeg  angle of the reach vector
 * @param {number} targetAngleDeg angle of the target vector
 */
export function signedError(handAngleDeg, targetAngleDeg) {
  return wrapDeg(handAngleDeg - targetAngleDeg);
}

/**
 * Place a target on a ring of radius `r` at `angleDeg` (maths convention)
 * around `origin`.
 */
export function targetOnRing(origin, r, angleDeg) {
  const a = angleDeg * RAD;
  return { x: origin.x + r * Math.cos(a), y: origin.y - r * Math.sin(a) };
}

/**
 * Index of the trajectory sample at peak tangential velocity. `samples` is an
 * array of {t, x, y} with t in milliseconds. Returns 0 for trajectories with
 * fewer than 3 samples. Hand angle at peak velocity is the field-standard
 * readout of feedforward planning, less contaminated by online correction than
 * the endpoint.
 */
export function peakVelocityIndex(samples) {
  if (samples.length < 3) return 0;
  let best = 1;
  let bestV = -Infinity;
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].t - samples[i - 1].t || 1;
    const v = Math.hypot(
      samples[i].x - samples[i - 1].x,
      samples[i].y - samples[i - 1].y
    ) / dt;
    if (v > bestV) {
      bestV = v;
      best = i;
    }
  }
  return best;
}

/**
 * Hand angle (relative to target) at the moment the reach first crosses
 * `radius` from `origin`. Returns null if the radius is never reached. This is
 * the canonical "hand angle at target distance" measure.
 */
export function angleAtRadius(samples, origin, radius, targetAngleDeg) {
  for (let i = 0; i < samples.length; i++) {
    if (distance(origin, samples[i]) >= radius) {
      return signedError(angleTo(origin, samples[i]), targetAngleDeg);
    }
  }
  return null;
}
