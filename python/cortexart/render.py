"""Render mesh folders (cortexart.mesh.prepare) through the built page in headless Chromium.

    from cortexart import prepare, render
    folder = prepare(vertices_mm, faces, "cache/brain")
    rgba = render(folder, tone="common", view="story", fit_mm=110, planes=[-34, -20, -6, 8, 22, 36, 50], lit=0)
"""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

PKG = Path(__file__).resolve().parents[2]
LIT = "#E69F00"        # a highlighted plane (Okabe-Ito orange)
PLANE = "#3d4450"      # other planes (slate)
# (other planes, lit plane): outline colour and width (mm), fill sheet opacity, cut line on the brain (mm).
# Only "sheets" tints the brain away from its lines.
PLANE_STYLES = {
    "lines": ({"color": PLANE, "width": 0.5, "sheet": 0}, {"color": LIT, "width": 1.4, "sheet": 0}),
    "cuts": ({"color": PLANE, "width": 0, "sheet": 0, "cut": 0.8}, {"color": LIT, "width": 0, "sheet": 0, "cut": 1.6}),
    "lines+cuts": ({"color": PLANE, "width": 0.5, "sheet": 0, "cut": 0.8}, {"color": LIT, "width": 1.4, "sheet": 0, "cut": 1.6}),
    "sheets": ({"color": "#8a8577", "width": 0.5, "sheet": 0.15}, {"color": LIT, "width": 1.4, "sheet": 0.45}),
}


def view_dir(azimuth_deg: float, elevation_deg: float):
    """Camera direction in RAS for an azimuth about the vertical axis and an elevation:
    azimuth 0 looks from the front, -90 from the left, -60 from the left and a little behind."""
    az, el = np.radians(azimuth_deg), np.radians(elevation_deg)
    side = np.array([np.sin(az), -np.cos(az), 0.0])
    return (np.cos(el) * side + np.sin(el) * np.array([0.0, 0.0, 1.0])).tolist()


VIEWS = {
    "story": {"dir": view_dir(-60, 14), "up": [0, 0, 1]},          # left, a little behind and above
    "left-front": {"dir": [-1, 0.55, 0.45], "up": [0, 0, 1]},
    "left": {"dir": [-1, 0, 0], "up": [0, 0, 1]},
    "right": {"dir": [1, 0, 0], "up": [0, 0, 1]},
    "top": {"dir": [0, 0, 1], "up": [0, 1, 0]},
    "front": {"dir": [0, 1, 0], "up": [0, 0, 1]},
}


def job(folder, out, *, tone="quartz", view="story", fit_mm=None, fov=12, zoom=1.0, planes=(), lit=None,
        plane_style="lines", size=(1000, 1000), transparent=True):
    """One render request. tone: a frosted tone (quartz, common, subject, tissue, amber, obsidian, glass), any other
    style id (cortexart.styles()), "#RRGGBB", {"deep", "body", "lite", "frost"} hex colours, or a style in one colour as
    "vesalius@#7c3aed". Grey quartz for a generic
    brain; blue common and green subject only to mark a brain in common (MNI) or subject space. planes: world z (mm),
    drawn in PLANE_STYLES[plane_style], the one at index `lit` highlighted."""
    v = dict(VIEWS[view]) if isinstance(view, str) else dict(view)
    v.update(fov=fov, zoom=zoom, **({"fitMm": fit_mm} if fit_mm else {}))
    other, highlight = PLANE_STYLES[plane_style]
    return {"mesh": str(Path(folder).resolve()), "out": str(Path(out).resolve()), "tone": tone, "view": v,
            "planes": [dict(highlight if i == lit else other, z=float(z)) for i, z in enumerate(planes)],
            "width": int(size[0]), "height": int(size[1]), "transparent": bool(transparent)}


def _page(arg: str) -> str:
    """Run scripts/render.mjs on the built page with one argument; its output. $CORTEXART_DIST: another built page."""
    dist = Path(os.environ.get("CORTEXART_DIST", PKG / "dist"))
    if not (dist / "index.html").is_file():
        raise FileNotFoundError(f"{dist} has no built page: build it first (README.md)")
    done = subprocess.run(["node", str(PKG / "scripts" / "render.mjs"), arg], capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f"render failed:\n{done.stdout}\n{done.stderr}")
    return done.stdout


def run(jobs):
    """Render a list of jobs (one browser start); returns the output paths."""
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as fh:
        json.dump(jobs, fh)
    try:
        _page(fh.name)
    finally:
        Path(fh.name).unlink(missing_ok=True)
    return [Path(j["out"]) for j in jobs]


def styles() -> dict[str, list[str]]:
    """Every style id the built page offers, by theme: the frosted tones first, MolArt's styles last."""
    return dict(json.loads(_page("--styles").strip().splitlines()[-1]))


def render(folder, out=None, **kw) -> np.ndarray:
    """Render one picture; returns uint8 RGBA (straight alpha). Keyword arguments as `job`."""
    path = Path(out) if out else Path(tempfile.mkdtemp()) / "brain.png"
    run([job(folder, path, **kw)])
    return np.asarray(Image.open(path).convert("RGBA"))
