"""Assets for the demo page (src/public/, copied into dist/ by the build): a public whole brain reduced for the web,
and one thumbnail per style; and the README's gallery of every style, docs/assets/styles.jpg. Needs the built page (it
renders with it); build again afterwards (README), and dist/ is the whole site.
    python scripts/demo_site.py [--vertices 80000]
The brain is the MNI152 2009c template (TemplateFlow tpl-MNI152NLin2009cAsym, res-01, skull removed; licence
LicenseRef-HPND-MNI: copy, modify and distribute with its copyright notice, which is copied next to the mesh). Its
surface: volume windowed to its 1-99.5th percentile inside the brain mask, Gaussian sigma 1 voxel, contour at 0.35,
largest piece, Taubin smoothing; then quadric decimation for the web.
"""
import argparse
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

import nibabel as nib
import numpy as np
import pyvista as pv
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python"))
import cortexart  # noqa: E402

TF = "https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym/"
FILES = ("LICENSE", "tpl-MNI152NLin2009cAsym_res-01_desc-brain_T1w.nii.gz", "tpl-MNI152NLin2009cAsym_res-01_desc-brain_mask.nii.gz")
PUBLIC = ROOT / "src" / "public"


def fetch(cache: Path) -> list[Path]:
    """The template's licence, T1 and brain mask, downloaded once into `cache`."""
    cache.mkdir(parents=True, exist_ok=True)
    for f in FILES:
        url = TF + f
        if (cache / f).is_file() or not url.startswith("https://"):
            continue
        try:
            with urllib.request.urlopen(url, timeout=120) as r, open(cache / f, "wb") as fh:  # noqa: S310 (https only)
                shutil.copyfileobj(r, fh)
        except OSError as err:
            (cache / f).unlink(missing_ok=True)
            raise SystemExit(f"could not download {url}: {err}") from err
    return [cache / f for f in FILES]


def surface(t1: Path, mask: Path, vertices: int) -> pv.PolyData:
    img = nib.as_closest_canonical(nib.load(t1))
    m = np.asarray(nib.as_closest_canonical(nib.load(mask)).dataobj) > 0.5
    a = np.asarray(img.dataobj, np.float32)
    lo, hi = np.percentile(a[m], [1, 99.5])
    v = gaussian_filter(np.where(m, np.clip((a - lo) / (hi - lo), 0, 1), 0).astype(np.float32), 1.0)
    g = pv.ImageData(dimensions=v.shape, spacing=np.abs(np.diag(img.affine)[:3]), origin=img.affine[:3, 3])
    g.point_data["v"] = v.ravel(order="F")
    s = g.contour([0.35], scalars="v").connectivity("largest").smooth_taubin(n_iter=40).triangulate()
    if s.n_points > vertices:
        s = s.decimate(1 - vertices / s.n_points).smooth_taubin(n_iter=10)
    return s


def gallery(rows: list[list[str]], mesh: Path, out: Path, cell: int = 250) -> None:
    """Every style from the left, labelled with its id, in the given rows."""
    with tempfile.TemporaryDirectory() as tmp:
        png = {s: Path(tmp) / f"{s.lstrip('#')}.png" for row in rows for s in row}
        cortexart.run([cortexart.job(mesh, p, tone=s, view="left", fit_mm=100, size=(600, 600)) for s, p in png.items()])
        try:
            font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 28)
        except OSError:
            font = ImageFont.load_default()
        sheet = Image.new("RGB", (max(map(len, rows)) * cell, len(rows) * (cell + 44)), "white")
        draw = ImageDraw.Draw(sheet)
        for r, row in enumerate(rows):
            for c, s in enumerate(row):
                im = Image.open(png[s]).convert("RGBA")
                ys, xs = np.nonzero(np.asarray(im)[..., 3] > 0)
                im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
                im.thumbnail((cell - 24, cell - 24), Image.Resampling.LANCZOS)
                x, y = c * cell + (sheet.width - len(row) * cell) // 2, r * (cell + 44)   # a short row is centred
                sheet.paste(im, (x + (cell - im.width) // 2, y + 12 + (cell - 24 - im.height) // 2), im)
                draw.text((x + cell / 2, y + cell + 2), s, fill="black", font=font, anchor="ma")
    out.parent.mkdir(exist_ok=True)
    sheet.save(out, quality=88)


ap = argparse.ArgumentParser()
ap.add_argument("--vertices", type=int, default=80000)
ap.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "cortexart" / "templateflow")
args = ap.parse_args()
lic, t1, mask = fetch(args.cache)
s = surface(t1, mask, args.vertices)
mesh = cortexart.prepare(np.asarray(s.points), np.asarray(s.faces).reshape(-1, 4)[:, 1:], PUBLIC / "mesh")
try:
    shutil.copy(lic, mesh / "LICENSE")   # the MNI notice must travel with the mesh
except OSError as err:
    raise SystemExit(f"could not copy the template licence: {err}") from err
thumbs = PUBLIC / "thumbs"
thumbs.mkdir(exist_ok=True)
groups = [g for g in cortexart.styles().values() if g]   # the frosted tones, each theme, MolArt's
ids = [i for g in groups for i in g]
for old in thumbs.glob("*.png"):
    if old.stem not in ids:
        old.unlink()   # a style that no longer exists
cortexart.run([cortexart.job(mesh, thumbs / f"{i}.png", tone=i, view="left", fit_mm=95, size=(192, 192)) for i in ids])
size = sum(p.stat().st_size for p in mesh.iterdir()) / 1e6
print(f"mesh {s.n_points} vertices, {size:.1f} MB; {len(ids)} thumbnails in {thumbs}")
# rows of 8: the tones and one custom colour, then every other style in the page's order
rest = [i for g in groups[1:] for i in g]
rows = [groups[0] + ["#7c3aed"], *(rest[k:k + 8] for k in range(0, len(rest), 8))]
gallery(rows, mesh, ROOT / "docs" / "assets" / "styles.jpg")
print(ROOT / "docs" / "assets" / "styles.jpg")
