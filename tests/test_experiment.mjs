import assert from "node:assert/strict";
import test from "node:test";
import { buildTrials, validateConfig, mulberry32 } from "../src/experiment.js";
import { Recorder } from "../src/recorder.js";

test("buildTrials expands phases x cycles x targets", () => {
  const cfg = {
    seed: 7,
    phases: [
      { name: "baseline", targets: [0, 90], cycles: 2, perturbation: { type: "none" } },
      { name: "adapt", targets: [0, 90, 180], cycles: 3, perturbation: { type: "rotation", size: 30 } },
    ],
  };
  const trials = buildTrials(cfg);
  assert.equal(trials.length, 2 * 2 + 3 * 3);
  assert.equal(trials[0].trialNum, 0);
  assert.equal(trials[trials.length - 1].trialNum, trials.length - 1);
  assert.equal(trials[4].phase, "adapt");
  assert.equal(trials[4].perturbation.type, "rotation");
});

test("buildTrials is reproducible given a seed", () => {
  const cfg = { seed: 42, phases: [{ name: "p", targets: [0, 45, 90, 135], cycles: 4, order: "random" }] };
  const a = buildTrials(cfg).map((t) => t.targetAngle);
  const b = buildTrials(cfg).map((t) => t.targetAngle);
  assert.deepEqual(a, b);
});

test("fixed order preserves target sequence", () => {
  const cfg = { phases: [{ name: "p", targets: [10, 20, 30], cycles: 2, order: "fixed" }] };
  const seq = buildTrials(cfg).map((t) => t.targetAngle);
  assert.deepEqual(seq, [10, 20, 30, 10, 20, 30]);
});

test("trialInPhase counts within phase and resets per phase", () => {
  const cfg = { phases: [
    { name: "a", targets: [0], cycles: 3 },
    { name: "b", targets: [0], cycles: 2 },
  ] };
  const t = buildTrials(cfg);
  assert.deepEqual(t.filter((x) => x.phase === "a").map((x) => x.trialInPhase), [0, 1, 2]);
  assert.deepEqual(t.filter((x) => x.phase === "b").map((x) => x.trialInPhase), [0, 1]);
});

test("validateConfig flags ramp without rampTrials", () => {
  const probs = validateConfig({ phases: [{ name: "x", perturbation: { type: "rotation", schedule: "ramp" } }] });
  assert.ok(probs.some((p) => /rampTrials/.test(p)));
});

test("mulberry32 is deterministic and in [0,1)", () => {
  const r = mulberry32(123);
  const v = [r(), r(), r()];
  assert.ok(v.every((x) => x >= 0 && x < 1));
  const r2 = mulberry32(123);
  assert.deepEqual([r2(), r2(), r2()], v);
});

test("Recorder computes RT, MT and hand angle, and exports CSV", () => {
  const rec = new Recorder({ participant: "p01" });
  const start = { x: 0, y: 0 };
  rec.startTrial({ trialNum: 0, phase: "adapt", targetAngle: 90, perturbation: { type: "rotation", size: 30 } });
  rec.mark("go", 0);
  rec.mark("moveStart", 250);
  // Straight-up reach to radius 100, veering slightly CW at the end.
  rec.sample(250, { x: 0, y: 0 }, { x: 0, y: 0 });
  rec.sample(300, { x: 1, y: -60 }, { x: 1, y: -60 });
  rec.sample(350, { x: 6, y: -100 }, { x: 6, y: -100 });
  rec.mark("reachEnd", 350);
  const done = rec.endTrial({ start, targetRadius: 100, targetAngleDeg: 90 });

  assert.equal(done.summary.reactionTimeMs, 250);
  assert.equal(done.summary.movementTimeMs, 100);
  assert.ok(done.summary.handAngleAtRadius < 0, "veering right of up => CW (negative) error");

  const csv = rec.toTrialsCSV();
  assert.match(csv.split("\n")[0], /participant,trialNum/);
  assert.equal(csv.trim().split("\n").length, 2); // header + 1 trial
  const scsv = rec.toSamplesCSV();
  assert.equal(scsv.trim().split("\n").length, 1 + 3); // header + 3 samples
});
