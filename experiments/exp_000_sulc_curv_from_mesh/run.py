"""How well do cortexart's mesh estimates of sulcal depth and curvature match FreeSurfer's, on fsaverage?

Fits the linear maps cortexart.mesh uses (SULC_FROM_DEPTH, CURV_FROM_LAPLACE) and writes them with their
correlations to .results/tables/fits.json, and the per-vertex values to .results/data/proxies.npz.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import numpy as np

EXPERIMENT_DIR = Path(__file__).resolve().parent
RESULTS = EXPERIMENT_DIR / ".results"
sys.path.insert(0, str(EXPERIMENT_DIR.parents[1] / "python"))   # the cortexart package, without installing it

logger = logging.getLogger(EXPERIMENT_DIR.name)


def parse_args() -> argparse.Namespace:
    """parse command line arguments for this experiment."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-profile", action="store_true", help="skip the default pyinstrument html report")
    parser.add_argument("--resources", action="store_true", help="log wall, cpu, and peak rss for this run")
    return parser.parse_args()


def estimates() -> dict[str, np.ndarray]:
    """FreeSurfer's sulc and curv and cortexart's mesh estimates, both fsaverage pial hemispheres."""
    from cortexart import mesh
    from nilearn import datasets, surface

    fs = datasets.fetch_surf_fsaverage("fsaverage")
    out: dict[str, list[np.ndarray]] = {"depth": [], "umbrella": [], "sulc": [], "curv": []}
    for side in ("left", "right"):
        pial = surface.load_surf_mesh(fs[f"pial_{side}"])
        v, f = np.asarray(pial.coordinates, np.float64), np.asarray(pial.faces, np.int64)
        logger.info("fsaverage %s pial: %d vertices", side, len(v))
        centre = (v.min(0) + v.max(0)) / 2
        vu = (v - centre) * mesh.SCALE
        f = mesh._outward(vu, f)
        lo = vu.min(0) - 8.0
        shape = np.ceil((vu.max(0) + 8.0 - lo) / mesh.GRID).astype(int) + 1
        inside = mesh._filled(vu, f, lo, shape, mesh.GRID)
        out["depth"].append(mesh.hull_depth_mm(v - centre, inside, lo, mesh.GRID))
        out["umbrella"].append(mesh.umbrella_curvature(v, f, mesh._normals(vu, f)))
        out["sulc"].append(np.asarray(surface.load_surf_data(fs[f"sulc_{side}"])))
        out["curv"].append(np.asarray(surface.load_surf_data(fs[f"curv_{side}"])))
    return {k: np.concatenate(x) for k, x in out.items()}


def main(args: argparse.Namespace) -> None:
    """fit both maps and write every output under RESULTS."""
    del args
    e = estimates()
    e["umbrella"] = np.clip(e["umbrella"], *np.quantile(e["umbrella"], [0.01, 0.99]))   # long tails on tiny triangles
    fits = {}
    for name, x, y in (("SULC_FROM_DEPTH", e["depth"], e["sulc"]), ("CURV_FROM_LAPLACE", e["umbrella"], e["curv"])):
        slope, intercept = np.polyfit(x, y, 1)
        r = float(np.corrcoef(x, y)[0, 1])
        fits[name] = {"slope": round(float(slope), 3), "intercept": round(float(intercept), 3), "r": round(r, 3), "n": len(x)}
        logger.info("%s = (%.3f, %.3f), r = %.3f over %d vertices", name, slope, intercept, r, len(x))
    for sub in ("tables", "data"):
        (RESULTS / sub).mkdir(parents=True, exist_ok=True)
    (RESULTS / "tables" / "fits.json").write_text(json.dumps(fits, indent=2) + "\n")
    np.savez_compressed(RESULTS / "data" / "proxies.npz", depth=e["depth"], umbrella=e["umbrella"], sulc=e["sulc"], curv=e["curv"])
    logger.info("wrote %s and %s", RESULTS / "tables" / "fits.json", RESULTS / "data" / "proxies.npz")


@contextmanager
def run_resources(*, enabled: bool = True) -> Iterator[None]:
    """log wall time, cpu time and peak rss of the run when enabled (stdlib only)."""
    if not enabled:
        yield
        return
    import resource
    import time

    t0, c0 = time.perf_counter(), time.process_time()
    try:
        yield
    finally:
        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        logger.info("wall %.1f s, cpu %.1f s, peak rss %s", time.perf_counter() - t0, time.process_time() - c0, peak)


@contextmanager
def profiled(out: Path | None) -> Iterator[None]:
    """profile the enclosed work with pyinstrument into `out` (html); no profiling when out is None."""
    if out is None:
        yield
        return
    from pyinstrument import Profiler

    profiler = Profiler()
    profiler.start()
    try:
        yield
    finally:
        profiler.stop()
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(profiler.output_html())


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    args = parse_args()

    with (
        run_resources(enabled=args.resources),
        profiled(None if args.no_profile else RESULTS / "profile" / "run.html"),
    ):
        main(args)
