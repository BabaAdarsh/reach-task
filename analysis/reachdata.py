"""reachdata — load and summarise reach-task output.

Reads the trial-level or sample-level CSV exported by the browser task (or the
JSON) into pandas, and provides a couple of standard summaries: learning curves
(mean hand angle per trial bin) and per-phase asymptotes.

Example
-------
>>> from analysis.reachdata import load_trials, learning_curve
>>> df = load_trials("reach_trials.csv")
>>> lc = learning_curve(df)
"""
from __future__ import annotations

import json
import numpy as np
import pandas as pd


def load_trials(path: str) -> pd.DataFrame:
    """Load the wide (one-row-per-trial) CSV."""
    return pd.read_csv(path)


def load_samples(path: str) -> pd.DataFrame:
    """Load the long (one-row-per-sample) CSV."""
    return pd.read_csv(path)


def load_json(path: str) -> dict:
    with open(path) as fh:
        return json.load(fh)


def learning_curve(trials: pd.DataFrame, measure: str = "handAngleAtPeakVel") -> pd.DataFrame:
    """Mean +/- SEM of a measure per trial number, across participants.

    Returns a DataFrame indexed by trialNum with columns mean, sem, n.
    """
    g = trials.dropna(subset=[measure]).groupby("trialNum")[measure]
    out = g.agg(["mean", "count", "std"]).rename(columns={"count": "n"})
    out["sem"] = out["std"] / np.sqrt(out["n"].clip(lower=1))
    return out[["mean", "sem", "n"]]


def phase_asymptote(trials: pd.DataFrame, phase: str, last_k: int = 10,
                    measure: str = "handAngleAtPeakVel") -> float:
    """Mean of `measure` over the last `last_k` trials of a phase."""
    sub = trials[trials["phase"] == phase].dropna(subset=[measure])
    return float(sub.tail(last_k)[measure].mean())
