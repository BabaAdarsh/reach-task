/**
 * recorder.js — trajectory recording and data export.
 *
 * Stores full per-trial cursor/hand trajectories plus derived summary measures,
 * and exports them as long-format CSV (one row per sample) or tidy JSON. The
 * CSV schema is chosen to load directly into pandas/R for analysis.
 *
 * @module recorder
 */

import { peakVelocityIndex, angleAtRadius, angleTo, signedError } from "./geometry.js";

export class Recorder {
  constructor(meta = {}) {
    this.meta = meta;          // participant id, session, screen px/cm, etc.
    this.trials = [];          // array of trial records
    this._current = null;
  }

  startTrial(trialInfo) {
    this._current = {
      ...trialInfo,            // trialNum, phase, targetAngle, perturbation, ...
      samples: [],            // {t, handX, handY, curX, curY}
      events: {},             // named timestamps (go, moveStart, reachEnd, ...)
    };
  }

  mark(name, t) {
    if (this._current) this._current.events[name] = t;
  }

  sample(t, hand, cursor) {
    if (!this._current) return;
    this._current.samples.push({ t, handX: hand.x, handY: hand.y, curX: cursor.x, curY: cursor.y });
  }

  /**
   * Finalise the current trial, computing the standard summary measures.
   * @param {object} ctx { start:{x,y}, targetRadius, targetAngleDeg }
   */
  endTrial(ctx) {
    const tr = this._current;
    if (!tr) return null;
    const handSamples = tr.samples.map((s) => ({ t: s.t, x: s.handX, y: s.handY }));
    const pvi = peakVelocityIndex(handSamples);
    const pv = handSamples[pvi];

    tr.summary = {
      reactionTimeMs: (tr.events.moveStart ?? NaN) - (tr.events.go ?? NaN),
      movementTimeMs: (tr.events.reachEnd ?? NaN) - (tr.events.moveStart ?? NaN),
      handAngleAtPeakVel: pv ? signedError(angleTo(ctx.start, pv), ctx.targetAngleDeg) : null,
      handAngleAtRadius: angleAtRadius(handSamples, ctx.start, ctx.targetRadius, ctx.targetAngleDeg),
      nSamples: tr.samples.length,
    };
    this.trials.push(tr);
    const done = tr;
    this._current = null;
    return done;
  }

  /** Long-format CSV: one row per recorded sample. */
  toSamplesCSV() {
    const head = [
      "participant", "trialNum", "phase", "targetAngle", "pertType", "pertSize",
      "t", "handX", "handY", "curX", "curY",
    ];
    const pid = this.meta.participant ?? "anon";
    const rows = [head.join(",")];
    for (const tr of this.trials) {
      const pt = tr.perturbation?.type ?? "none";
      const ps = tr.perturbation?.size ?? "";
      for (const s of tr.samples) {
        rows.push([
          pid, tr.trialNum, tr.phase, tr.targetAngle, pt, ps,
          s.t.toFixed(1), s.handX.toFixed(2), s.handY.toFixed(2),
          s.curX.toFixed(2), s.curY.toFixed(2),
        ].join(","));
      }
    }
    return rows.join("\n");
  }

  /** Wide-format CSV: one row per trial with summary measures. */
  toTrialsCSV() {
    const head = [
      "participant", "trialNum", "phase", "targetAngle", "pertType", "pertSize",
      "reactionTimeMs", "movementTimeMs", "handAngleAtPeakVel", "handAngleAtRadius",
    ];
    const pid = this.meta.participant ?? "anon";
    const rows = [head.join(",")];
    for (const tr of this.trials) {
      const s = tr.summary ?? {};
      rows.push([
        pid, tr.trialNum, tr.phase, tr.targetAngle,
        tr.perturbation?.type ?? "none", tr.perturbation?.size ?? "",
        fmt(s.reactionTimeMs), fmt(s.movementTimeMs),
        fmt(s.handAngleAtPeakVel), fmt(s.handAngleAtRadius),
      ].join(","));
    }
    return rows.join("\n");
  }

  toJSON() {
    return JSON.stringify({ meta: this.meta, trials: this.trials }, null, 2);
  }
}

function fmt(v) {
  return v === null || v === undefined || Number.isNaN(v) ? "" : (+v).toFixed(3);
}
