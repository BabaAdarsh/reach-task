/**
 * engine.js — the browser-side reaching-task engine.
 *
 * Renders a centre-out reaching task on a canvas, reads pointer/touch/stylus
 * input (so it runs on a laptop trackpad, a mouse, or a tablet), runs a
 * per-trial state machine, applies the configured perturbation to the displayed
 * cursor, and records full trajectories via a Recorder.
 *
 * State machine per trial:
 *   START_HOLD -> GO -> MOVING -> FEEDBACK -> RETURN -> (next trial)
 *
 * Distances are in pixels; the caller may pass a px-per-cm to store physical
 * units in the data. This module is browser-only (uses canvas + DOM events) and
 * imports the pure modules for all maths.
 *
 * @module engine
 */

import { distance, angleTo, targetOnRing } from "./geometry.js";
import { applyPerturbation, resolveTarget } from "./perturbations.js";
import { Recorder } from "./recorder.js";

const STATE = {
  START_HOLD: "start_hold",
  GO: "go",
  MOVING: "moving",
  FEEDBACK: "feedback",
  RETURN: "return",
  DONE: "done",
};

const DEFAULTS = {
  targetRadiusPx: 220,
  startRadiusPx: 12,
  targetSizePx: 14,
  cursorSizePx: 7,
  holdMs: 400,            // dwell at centre before go cue
  holdTolerancePx: 16,
  mtLowMs: 150,          // movement-time window for "good" feedback
  mtHighMs: 600,
  interTrialMs: 500,
  showCursorOnReturn: true,
};

export class ReachTask {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object[]} trials   from buildTrials()
   * @param {object} opts       overrides of DEFAULTS plus { meta, onTrialEnd, onComplete }
   */
  constructor(canvas, trials, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.trials = trials;
    this.opts = { ...DEFAULTS, ...opts };
    this.recorder = new Recorder(opts.meta ?? {});
    this.onTrialEnd = opts.onTrialEnd ?? (() => {});
    this.onComplete = opts.onComplete ?? (() => {});

    this.i = -1;
    this.state = STATE.DONE;
    this.hand = { x: 0, y: 0 };
    this._holdStart = null;
    this._hasJumped = false;
    this._feedbackUntil = 0;
    this._raf = null;

    this._resize();
    this._bindInput();
  }

  get center() {
    return { x: this.canvas.width / 2, y: this.canvas.height / 2 };
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Keep an unscaled logical size for geometry.
    this._w = rect.width;
    this._h = rect.height;
  }

  _logicalCenter() {
    return { x: this._w / 2, y: this._h / 2 };
  }

  _bindInput() {
    const toLocal = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const pt = e.touches ? e.touches[0] : e;
      return { x: pt.clientX - rect.left, y: pt.clientY - rect.top };
    };
    const move = (e) => {
      this.hand = toLocal(e);
      if (e.cancelable) e.preventDefault();
    };
    this.canvas.addEventListener("pointermove", move, { passive: false });
    this.canvas.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("resize", () => this._resize());
  }

  start() {
    this.i = -1;
    this._next();
    this._loop(performance.now());
  }

  _next() {
    this.i += 1;
    if (this.i >= this.trials.length) {
      this.state = STATE.DONE;
      this.onComplete(this.recorder);
      return;
    }
    const tr = this.trials[this.i];
    const c = this._logicalCenter();
    this._target = targetOnRing(c, this.opts.targetRadiusPx, tr.targetAngle);
    this._targetAngleNow = tr.targetAngle;
    this._hasJumped = false;
    this._holdStart = null;
    this.state = STATE.START_HOLD;
    this.recorder.startTrial(tr);
  }

  _loop(now) {
    this._raf = requestAnimationFrame((t) => this._loop(t));
    const tr = this.trials[this.i];
    if (!tr) return;
    const c = this._logicalCenter();
    const atCenter = distance(this.hand, c) <= this.opts.holdTolerancePx;

    switch (this.state) {
      case STATE.START_HOLD:
        if (atCenter) {
          if (this._holdStart === null) this._holdStart = now;
          if (now - this._holdStart >= this.opts.holdMs) {
            this.state = STATE.GO;
            this.recorder.mark("go", now);
          }
        } else {
          this._holdStart = null;
        }
        break;

      case STATE.GO:
        // Wait for the hand to leave the start circle.
        if (distance(this.hand, c) > this.opts.startRadiusPx * 1.5) {
          this.state = STATE.MOVING;
          this.recorder.mark("moveStart", now);
        }
        break;

      case STATE.MOVING: {
        const rt = resolveTarget({
          hand: this.hand, start: c, baseAngleDeg: tr.targetAngle,
          targetRadius: this.opts.targetRadiusPx, pert: tr.perturbation, hasJumped: this._hasJumped,
        });
        this._target = rt.target;
        this._targetAngleNow = rt.angleDeg;
        this._hasJumped = this._hasJumped || rt.jumped;

        const cursor = applyPerturbation({
          hand: this.hand, start: c, target: this._target,
          targetRadius: this.opts.targetRadiusPx, pert: tr.perturbation, trialInPhase: tr.trialInPhase,
        });
        this.recorder.sample(now, this.hand, cursor);

        if (distance(this.hand, c) >= this.opts.targetRadiusPx) {
          this.recorder.mark("reachEnd", now);
          this.recorder.endTrial({ start: c, targetRadius: this.opts.targetRadiusPx, targetAngleDeg: this._targetAngleNow });
          this.onTrialEnd(this.recorder.trials[this.recorder.trials.length - 1]);
          this._feedbackUntil = now + this.opts.interTrialMs;
          this.state = STATE.FEEDBACK;
        }
        break;
      }

      case STATE.FEEDBACK:
        if (now >= this._feedbackUntil) this.state = STATE.RETURN;
        break;

      case STATE.RETURN:
        if (atCenter) this._next();
        break;

      default:
        cancelAnimationFrame(this._raf);
        return;
    }
    this._draw(tr, c, now);
  }

  _draw(tr, c, now) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this._w, this._h);

    // Start circle.
    ctx.beginPath();
    ctx.arc(c.x, c.y, this.opts.startRadiusPx, 0, Math.PI * 2);
    ctx.strokeStyle = this.state === STATE.START_HOLD ? "#0e6e6b" : "#9bb0b5";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Target (only after go cue).
    if (this.state === STATE.GO || this.state === STATE.MOVING || this.state === STATE.FEEDBACK) {
      ctx.beginPath();
      ctx.arc(this._target.x, this._target.y, this.opts.targetSizePx, 0, Math.PI * 2);
      ctx.fillStyle = "#d08b1f";
      ctx.fill();
    }

    // Cursor: shown depending on feedback mode and state.
    const fb = tr.feedback ?? "online";
    const showCursor =
      this.state === STATE.START_HOLD || this.state === STATE.GO ||
      (this.state === STATE.MOVING && fb !== "none") ||
      (this.state === STATE.RETURN && this.opts.showCursorOnReturn);

    if (showCursor) {
      const cursor = applyPerturbation({
        hand: this.hand, start: c, target: this._target,
        targetRadius: this.opts.targetRadiusPx, pert: tr.perturbation, trialInPhase: tr.trialInPhase,
      });
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, this.opts.cursorSizePx, 0, Math.PI * 2);
      ctx.fillStyle = "#0e6e6b";
      ctx.fill();
    }
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this.state = STATE.DONE;
  }
}

export { STATE };
