import assert from "node:assert/strict";
import test from "node:test";
import { angleTo, distance, targetOnRing, signedError } from "../src/geometry.js";
import { applyPerturbation, resolveTarget, rotationMagnitude } from "../src/perturbations.js";

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const start = { x: 0, y: 0 };
const R = 100;

test("rotationMagnitude: abrupt is full size immediately", () => {
  const spec = { size: 30, schedule: "abrupt" };
  assert.equal(rotationMagnitude(spec, 0), 30);
  assert.equal(rotationMagnitude(spec, 50), 30);
});

test("rotationMagnitude: ramp grows linearly then saturates", () => {
  const spec = { size: 30, schedule: "ramp", rampTrials: 10 };
  assert.ok(near(rotationMagnitude(spec, 0), 3));
  assert.ok(near(rotationMagnitude(spec, 4), 15));
  assert.ok(near(rotationMagnitude(spec, 9), 30));
  assert.equal(rotationMagnitude(spec, 99), 30); // saturates
});

test("rotation perturbation rotates the cursor by the rotation size", () => {
  const target = targetOnRing(start, R, 90);            // straight up
  const hand = targetOnRing(start, R, 90);              // perfect reach
  const cursor = applyPerturbation({
    hand, start, target, targetRadius: R,
    pert: { type: "rotation", size: 30, schedule: "abrupt" }, trialInPhase: 0,
  });
  // Cursor should appear 30 deg CCW of the hand.
  assert.ok(near(angleTo(start, cursor), 120, 1e-6));
  assert.ok(near(distance(start, cursor), R, 1e-6));
});

test("clamp: cursor locks to target+size regardless of hand direction", () => {
  const target = targetOnRing(start, R, 90);
  const clamp = { type: "clamp", size: 15 };
  // Two very different hand directions...
  const c1 = applyPerturbation({ hand: targetOnRing(start, R, 90), start, target, targetRadius: R, pert: clamp });
  const c2 = applyPerturbation({ hand: targetOnRing(start, R, 10), start, target, targetRadius: R, pert: clamp });
  // ...produce the same cursor angle: target (90) + clamp (15) = 105.
  assert.ok(near(angleTo(start, c1), 105, 1e-6));
  assert.ok(near(angleTo(start, c2), 105, 1e-6));
  // Cursor radius tracks the hand's radial distance (both at R here).
  assert.ok(near(distance(start, c1), R, 1e-6));
});

test("mirror: cursor is the reflection of the hand across the axis", () => {
  const target = targetOnRing(start, R, 90);
  const hand = targetOnRing(start, R, 30);
  const cursor = applyPerturbation({ hand, start, target, targetRadius: R, pert: { type: "mirror", axisDeg: 90 } });
  assert.ok(near(angleTo(start, cursor), 150, 1e-6)); // 30 reflected about 90
});

test("target_jump: target relocates once the hand passes the trigger radius", () => {
  const pert = { type: "target_jump", jumpDeg: 20, jumpAtRadiusFrac: 0.4 };
  const early = resolveTarget({ hand: targetOnRing(start, R, 90), start, baseAngleDeg: 90, targetRadius: R, pert, hasJumped: false });
  // hand at full radius -> frac 1.0 >= 0.4 -> jumps
  assert.equal(early.jumped, true);
  assert.ok(near(early.angleDeg, 110));

  const before = resolveTarget({ hand: targetOnRing(start, R * 0.2, 90), start, baseAngleDeg: 90, targetRadius: R, pert, hasJumped: false });
  assert.equal(before.jumped, false);
  assert.ok(near(before.angleDeg, 90));
});

test("target_jump cursor stays veridical", () => {
  const target = targetOnRing(start, R, 90);
  const hand = targetOnRing(start, R, 88);
  const cursor = applyPerturbation({ hand, start, target, targetRadius: R, pert: { type: "target_jump", jumpDeg: 20 } });
  assert.ok(near(cursor.x, hand.x) && near(cursor.y, hand.y));
});

test("none: cursor equals hand", () => {
  const hand = { x: 3, y: -7 };
  const cursor = applyPerturbation({ hand, start, target: targetOnRing(start, R, 90), targetRadius: R, pert: { type: "none" } });
  assert.deepEqual(cursor, { x: 3, y: -7 });
});
