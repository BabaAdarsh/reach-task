import assert from "node:assert/strict";
import test from "node:test";
import {
  wrapDeg, distance, angleTo, rotatePoint, mirrorPoint, signedError,
  targetOnRing, peakVelocityIndex, angleAtRadius,
} from "../src/geometry.js";

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const start = { x: 0, y: 0 };

test("wrapDeg maps to (-180, 180]", () => {
  assert.equal(wrapDeg(0), 0);
  assert.equal(wrapDeg(190), -170);
  assert.equal(wrapDeg(-190), 170);
  assert.equal(wrapDeg(540), 180);
});

test("angleTo uses up=+90 screen convention", () => {
  assert.ok(near(angleTo(start, { x: 1, y: 0 }), 0));    // right
  assert.ok(near(angleTo(start, { x: 0, y: -1 }), 90));  // up (screen-y negative)
  assert.ok(near(angleTo(start, { x: -1, y: 0 }), 180)); // left
  assert.ok(near(angleTo(start, { x: 0, y: 1 }), -90));  // down
});

test("rotatePoint rotates counter-clockwise (visual) by given degrees", () => {
  // A point to the right (0 deg), rotated +90, should point up => angle 90.
  const p = rotatePoint({ x: 10, y: 0 }, start, 90);
  assert.ok(near(angleTo(start, p), 90, 1e-9));
  // Radius preserved.
  assert.ok(near(distance(start, p), 10, 1e-9));
});

test("mirrorPoint about vertical axis flips left-right angle", () => {
  // 30 deg reach mirrored across the vertical (90 deg) axis -> 150 deg.
  const p0 = targetOnRing(start, 10, 30);
  const m = mirrorPoint(p0, start, 90);
  assert.ok(near(angleTo(start, m), 150, 1e-6));
  assert.ok(near(distance(start, m), 10, 1e-6));
});

test("signedError is counter-clockwise positive and wrapped", () => {
  assert.ok(near(signedError(100, 90), 10));
  assert.ok(near(signedError(80, 90), -10));
  assert.ok(near(signedError(-170, 170), 20)); // wrap-around
});

test("peakVelocityIndex finds the fastest segment", () => {
  const s = [
    { t: 0, x: 0, y: 0 },
    { t: 16, x: 1, y: 0 },    // slow
    { t: 32, x: 11, y: 0 },   // fast jump
    { t: 48, x: 12, y: 0 },   // slow
  ];
  assert.equal(peakVelocityIndex(s), 2);
});

test("angleAtRadius reports error at the moment the ring is crossed", () => {
  const target = 90;
  const s = [
    { t: 0, x: 0, y: 0 },
    { t: 16, x: 0, y: -5 },   // halfway up
    { t: 32, x: 2, y: -10 },  // crosses r=10, slightly CW of straight up
  ];
  const err = angleAtRadius(s, start, 10, target);
  assert.ok(err !== null);
  assert.ok(err < 0, "veering right of an upward target is negative (CW) error");
});
