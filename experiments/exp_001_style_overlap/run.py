"""Which of cortexart's styles look too alike? Renders every style of the built page on the demo brain from two
views and measures how different each pair of pictures is.

The distance between two styles has two parts, both in CIELAB units over the pixels the brain covers:
- layout: the mean colour difference between the two pictures after a 3 mm blur (overall colour, light and shade);
- texture: the difference in how much fine detail each picture has (RMS of L* and of chroma in three bands of
  detail size), which separates a dotted or hatched style from a smooth one of the same colour.
Styles closer than --threshold are grouped (average linkage); .results/tables/clusters.csv lists the groups with
more than one style, which a person then looks at to decide what to drop.
Writes .results/data/distances.npz, .results/tables/{pairs,nearest,clusters}.csv and .results/00-closest-pairs.png.
"""

from __future__ import annotations

import argparse
import csv
import logging
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import numpy as np

EXPERIMENT_DIR = Path(__file__).resolve().parent
RESULTS = EXPERIMENT_DIR / ".results"
MEDIA = EXPERIMENT_DIR / ".intermediates" / "media"
ROOT = EXPERIMENT_DIR.parents[1]
sys.path.insert(0, str(ROOT / "python"))   # the cortexart package, without installing it

VIEWS, SIZE, FIT_MM = ("left", "story"), 320, 100.0   # 1.6 px per mm
BLUR_PX = 3.0 * SIZE / (2 * FIT_MM)                   # a 3 mm blur
BANDS = ((1.0, 2.0), (2.0, 4.0), (4.0, 8.0))          # detail sizes, px: differences of Gaussian blurs
logger = logging.getLogger(EXPERIMENT_DIR.name)


def parse_args() -> argparse.Namespace:
    """parse command line arguments for this experiment."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-profile", action="store_true", help="skip the default pyinstrument html report")
    parser.add_argument("--resources", action="store_true", help="log wall, cpu, and peak rss for this run")
    parser.add_argument("--pairs", type=int, default=24, help="closest pairs shown in the contact sheet")
    parser.add_argument("--threshold", type=float, default=9.0, help="styles closer than this are grouped as alike")
    return parser.parse_args()


def lab(rgb: np.ndarray) -> np.ndarray:
    """sRGB in 0..1 (..., 3) to CIELAB (D65)."""
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    xyz = lin @ np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]).T
    f = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(f > 0.008856, np.cbrt(f), 7.787 * f + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def render_all(ids: list[str]) -> np.ndarray:
    """every style from every view on white: (style, view, y, x, 4) floats, alpha last."""
    import cortexart
    from PIL import Image

    MEDIA.mkdir(parents=True, exist_ok=True)
    mesh = ROOT / "src" / "public" / "mesh"
    jobs = [cortexart.job(mesh, MEDIA / f"{i}-{v}.png", tone=i, view=v, fit_mm=FIT_MM, size=(SIZE, SIZE)) for i in ids for v in VIEWS]
    cortexart.run(jobs)
    out = np.empty((len(ids), len(VIEWS), SIZE, SIZE, 4), np.float32)
    for a, i in enumerate(ids):
        for b, v in enumerate(VIEWS):
            px = np.asarray(Image.open(MEDIA / f"{i}-{v}.png").convert("RGBA"), np.float32) / 255
            out[a, b, ..., :3] = px[..., :3] * px[..., 3:] + 1 - px[..., 3:]
            out[a, b, ..., 3] = px[..., 3]
    return out


def features(pictures: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """per style: blurred CIELAB inside the brain (style, pixels, 3), texture energies (style, bands), the mask."""
    from scipy.ndimage import gaussian_filter

    mask = np.asarray(np.all(pictures[..., 3] > 0.5, axis=0))   # (view, y, x): pixels every style covers
    weight = np.maximum(gaussian_filter(mask.astype(np.float32), (0, BLUR_PX, BLUR_PX)), 1e-6)
    low, tex = [], []
    for style in pictures:
        c = lab(style[..., :3].astype(np.float64))
        blur = lambda x, s: gaussian_filter(x, (0, s, s, 0))   # noqa: E731
        low.append((blur(np.where(mask[..., None], c, 0), BLUR_PX) / weight[..., None])[mask])
        chroma = np.concatenate([c[..., :1], np.hypot(c[..., 1], c[..., 2])[..., None]], -1)
        tex.append(np.concatenate([np.sqrt(((blur(chroma, a) - blur(chroma, b)) ** 2)[mask].mean(0)) for a, b in BANDS]))
    return np.stack(low), np.stack(tex), mask


def contact_sheet(ids: list[str], pictures: np.ndarray, pairs: list[tuple[float, int, int]], path: Path) -> None:
    """the closest pairs side by side (left view), closest first, each labelled with its two ids and distance."""
    from PIL import Image, ImageDraw, ImageFont

    try:
        font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 20)
    except OSError:
        font = ImageFont.load_default()
    cols, cell, label = 4, 200, 34
    sheet = Image.new("RGB", (cols * 2 * cell, -(-len(pairs) // cols) * (cell + label)), "white")
    draw = ImageDraw.Draw(sheet)
    for k, (d, a, b) in enumerate(pairs):
        x, y = (k % cols) * 2 * cell, (k // cols) * (cell + label)
        for j, s in enumerate((a, b)):
            tile = Image.fromarray((pictures[s, 0, ..., :3] * 255).astype(np.uint8)).resize((cell, cell), Image.Resampling.LANCZOS)
            sheet.paste(tile, (x + j * cell, y))
        draw.text((x + cell, y + cell + 4), f"{ids[a]} / {ids[b]}  {d:.1f}", fill="black", font=font, anchor="ma")
    sheet.save(path)


def main(args: argparse.Namespace) -> None:
    """render, measure every pair, and write every output under RESULTS."""
    import cortexart

    groups = cortexart.styles()
    ids = [i for g in groups.values() for i in g]
    theme = {i: t for t, g in groups.items() for i in g}
    logger.info("%d styles in %d themes", len(ids), len(groups))
    pictures = render_all(ids)
    low, tex, mask = features(pictures)
    logger.info("%d common brain pixels over %d views", int(mask.sum()), len(VIEWS))
    layout = np.stack([np.linalg.norm(low - x, axis=-1).mean(-1) for x in low])
    texture = np.linalg.norm(tex[:, None] - tex[None], axis=-1)
    dist = np.hypot(layout, texture)
    for sub in ("tables", "data"):
        (RESULTS / sub).mkdir(parents=True, exist_ok=True)
    np.savez_compressed(RESULTS / "data" / "distances.npz", ids=np.array(ids), themes=np.array([theme[i] for i in ids]),
                        distance=dist, layout=layout, texture=texture, thumbs=(pictures[:, 0, ::2, ::2, :3] * 255).astype(np.uint8))
    upper = sorted((float(dist[a, b]), a, b) for a in range(len(ids)) for b in range(a + 1, len(ids)))
    with open(RESULTS / "tables" / "pairs.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["style_a", "theme_a", "style_b", "theme_b", "distance", "layout", "texture"])
        w.writerows([ids[a], theme[ids[a]], ids[b], theme[ids[b]], f"{d:.2f}", f"{layout[a, b]:.2f}", f"{texture[a, b]:.2f}"] for d, a, b in upper)
    near = np.where(np.eye(len(ids), dtype=bool), np.inf, dist)
    with open(RESULTS / "tables" / "nearest.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["style", "theme", "nearest", "distance"])
        w.writerows([ids[a], theme[ids[a]], ids[int(near[a].argmin())], f"{near[a].min():.2f}"] for a in np.argsort(near.min(1)))
    from scipy.cluster.hierarchy import fcluster, linkage
    from scipy.spatial.distance import squareform

    label = fcluster(linkage(squareform(dist, checks=False), "average"), args.threshold, "distance")
    groups_alike = [[ids[k] for k in np.flatnonzero(label == c)] for c in np.unique(label)]
    groups_alike = sorted((g for g in groups_alike if len(g) > 1), key=len, reverse=True)
    with open(RESULTS / "tables" / "clusters.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["size", "styles"])
        w.writerows([len(g), " ".join(g)] for g in groups_alike)
    logger.info("%d groups of styles closer than %.1f: %s", len(groups_alike), args.threshold, "; ".join(" ".join(g) for g in groups_alike))
    contact_sheet(ids, pictures, upper[: args.pairs], RESULTS / "00-closest-pairs.png")
    logger.info("closest pair %s / %s at %.1f; median nearest-neighbour distance %.1f", ids[upper[0][1]], ids[upper[0][2]],
                upper[0][0], float(np.median(near.min(1))))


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
