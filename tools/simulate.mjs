/**
 * simulate.mjs — headless end-to-end check + demo-data generator.
 *
 * Drives the *real* geometry / perturbation / recorder modules with a synthetic
 * learner so the whole data pipeline can be exercised without a browser. The
 * learner holds an internal "aim" that adapts trial-by-trial to cancel the
 * angular error it experiences (a single-rate state-space learner). For a
 * rotation this should yield the textbook adaptation curve and an after-effect.
 *
 * Usage:  node tools/simulate.mjs configs/visuomotor_rotation.json out.csv
 */
import fs from "node:fs";
import { targetOnRing, signedError, angleTo, RAD } from "../src/geometry.js";
import { applyPerturbation } from "../src/perturbations.js";
import { Recorder } from "../src/recorder.js";
import { buildTrials } from "../src/experiment.js";

const [, , configPath = "configs/visuomotor_rotation.json", outPath = "sim_trials.csv"] = process.argv;
const config = JSON.parse(fs.readFileSync(configPath));
const trials = buildTrials(config);

const start = { x: 0, y: 0 };
const R = 100;
const rec = new Recorder({ participant: "sim", protocol: config.name });

let aim = 0;                  // internal re-aiming, degrees
const A = 0.98, B = 0.20;    // retention, learning rate (single-rate learner)
const motorNoiseDeg = 1.5;
let rng = 12345;
const rand = () => { rng = (1103515245 * rng + 12345) & 0x7fffffff; return rng / 0x7fffffff; };
const gauss = () => (rand() + rand() + rand() + rand() - 2) * 0.7; // ~N(0,1)

for (const tr of trials) {
  rec.startTrial(tr);
  rec.mark("go", 0);
  rec.mark("moveStart", 200 + 40 * gauss());

  // Where the hand actually goes this trial: target + aim + motor noise.
  const handAngle = tr.targetAngle + aim + motorNoiseDeg * gauss();

  // Render a short straight trajectory out to the ring; sample along it.
  const N = 12;
  let cursorEnd = null, targetAngleNow = tr.targetAngle;
  for (let k = 1; k <= N; k++) {
    const r = (k / N) * R;
    const hand = { x: start.x + r * Math.cos(handAngle * RAD), y: start.y - r * Math.sin(handAngle * RAD) };
    const target = targetOnRing(start, R, tr.targetAngle);
    const cursor = applyPerturbation({ hand, start, target, targetRadius: R, pert: tr.perturbation, trialInPhase: tr.trialInPhase });
    rec.sample(200 + k * 25, hand, cursor);
    cursorEnd = cursor;
  }
  rec.mark("reachEnd", 200 + N * 25);
  rec.endTrial({ start, targetRadius: R, targetAngleDeg: targetAngleNow });

  // The learner experiences the cursor error and updates its aim to oppose it.
  // (For clamp, the cursor ignores the hand, producing implicit drift.)
  const cursorErr = signedError(angleTo(start, cursorEnd), tr.targetAngle);
  aim = A * aim - B * cursorErr;
}

fs.writeFileSync(outPath, rec.toTrialsCSV());

// Sanity assertions so this doubles as an integration test.
const recs = rec.trials;
const adaptPhase = recs.filter((t) => t.phase === "adaptation" || t.phase === "clamp" || t.phase === "mirror");
const base = recs.filter((t) => t.phase === "baseline");
const baseMean = mean(base.map((t) => t.summary.handAngleAtPeakVel));
const adaptLate = mean(adaptPhase.slice(-12).map((t) => t.summary.handAngleAtPeakVel));

console.log(`wrote ${outPath}  (${recs.length} trials)`);
console.log(`baseline hand angle:   ${baseMean.toFixed(2)} deg`);
console.log(`late-adaptation angle: ${adaptLate.toFixed(2)} deg`);
if (Math.abs(baseMean) > 5) { console.error("FAIL: baseline should be ~0"); process.exit(1); }
if (Math.abs(adaptLate) < 10) { console.error("FAIL: no adaptation detected"); process.exit(1); }
console.log("OK: pipeline produced a clean baseline and clear adaptation.");

function mean(a) { const v = a.filter((x) => x != null && !Number.isNaN(x)); return v.reduce((s, x) => s + x, 0) / (v.length || 1); }
