"""exp_000 figure: cortexart's mesh estimates against FreeSurfer's sulcal depth and curvature on fsaverage.

Reads experiments/exp_000_sulc_curv_from_mesh/.results (run the experiment first); build_figure() returns the figure,
saved as docs/assets/exp_000-fit.png (16 cm wide, 420 dpi).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

try:
    from python_plotting_convention import publication_subplots, tag_artist  # pyright: ignore[reportMissingImports]
except ImportError:   # plain Matplotlib at the same size when the house style package is not installed
    import matplotlib.pyplot as plt

    def publication_subplots(rows: int, cols: int, *, target_width_cm: float, height_cm: float) -> tuple[Any, Any]:
        """a figure of the given size in centimetres."""
        return plt.subplots(rows, cols, figsize=(target_width_cm / 2.54, height_cm / 2.54))

    def tag_artist(*_args, **_kwargs):
        """no semantic tags without the house style."""


RESULTS = Path(__file__).resolve().parents[2] / "experiments" / "exp_000_sulc_curv_from_mesh" / ".results"
ORANGE = "#E69F00"
PANELS = (  # fit, x, y, panel title, x label, y label
    ("SULC_FROM_DEPTH", "depth", "sulc", "A  sulcal depth", "depth below the hull (mm)", "FreeSurfer sulc"),
    ("CURV_FROM_LAPLACE", "umbrella", "curv", "B  curvature", "umbrella curvature (1/mm)", "FreeSurfer curv"),
)


def load_results() -> tuple[Any, dict]:
    """the experiment's per-vertex values and its fits."""
    try:
        return np.load(RESULTS / "data" / "proxies.npz"), json.loads((RESULTS / "tables" / "fits.json").read_text())
    except (OSError, ValueError) as err:
        raise SystemExit(f"no results in {RESULTS}: run experiments/exp_000_sulc_curv_from_mesh/run.py first ({err})") from err


def build_figure(*, target_width_cm: float = 16.0):
    """two density panels, estimate against FreeSurfer's value per vertex, with the least-squares line."""
    data, fits = load_results()
    fig, grid = publication_subplots(1, 2, target_width_cm=target_width_cm, height_cm=8.8)
    axes = list(np.ravel(grid))
    line = None
    for ax, (key, xk, yk, title, xlabel, ylabel) in zip(axes, PANELS, strict=True):
        x, y = data[xk], data[yk]
        (x0, x1), (y0, y1) = np.quantile(x, [0.005, 0.995]), np.quantile(y, [0.005, 0.995])
        keep = (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1)
        ax.hexbin(x[keep], y[keep], gridsize=55, extent=(x0, x1, y0, y1), bins="log", mincnt=1, cmap="Greys", linewidths=0)
        fit = fits[key]
        ends = np.array([x0, x1])
        (line,) = ax.plot(ends, fit["slope"] * ends + fit["intercept"], color=ORANGE, lw=1.6)
        ax.set(xlim=(x0, x1), ylim=(y0, y1), xlabel=xlabel, ylabel=ylabel)
        ax.set_title(title, loc="left", fontweight="bold")
        ax.set_box_aspect(1)
        r = ax.text(0.96, 0.05, f"r = {fit['r']:.2f}", transform=ax.transAxes, ha="right", va="bottom")
        tag_artist(r, semantic_role="direct_label", allow_plain_text_over_data=True)   # a few sparse bins
    tag_artist(axes[0], semantic_role="body")
    fig.legend(handles=[line], labels=["least-squares fit"], loc="upper center", bbox_to_anchor=(0.5, 0.99), frameon=False)
    fig.subplots_adjust(left=0.12, right=0.98, top=0.82, bottom=0.14, wspace=0.38)
    return fig, {"scientific_job": "calibration", "n_vertices": int(len(data["depth"]))}
