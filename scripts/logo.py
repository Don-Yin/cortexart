"""The project's icon, README banner, social preview and page favicon, cut from its own renders: the demo brain
from the left, in slanted bands of different styles. Needs the built page.
    python scripts/logo.py
Writes docs/figures/logo/{icon,banner,social}.png and src/public/favicon.png.
"""
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python"))
import cortexart  # noqa: E402

BANDS = ["t1", "vesalius", "woodblock", "stainedglass", "nissl", "neon"]   # left to right: from the scan onwards
SIZE, LEAN, GAP = 1024, 0.22, 0.012   # px; band slant (x per y); gap between bands, as a fraction of the width
OUT = ROOT / "docs" / "figures" / "logo"

with tempfile.TemporaryDirectory() as tmp:
    paths = [Path(tmp) / f"{s}.png" for s in BANDS]
    cortexart.run([cortexart.job(ROOT / "src" / "public" / "mesh", p, tone=s, view="left", fit_mm=96, size=(SIZE, SIZE))
                   for s, p in zip(BANDS, paths, strict=True)])
    layers = [np.asarray(Image.open(p).convert("RGBA"), np.float32) / 255 for p in paths]
alpha = np.min([layer[..., 3] for layer in layers], axis=0)   # the outline every style shares
ys, xs = np.nonzero(alpha > 0.5)
y, x = np.mgrid[0:SIZE, 0:SIZE]
u = (x + LEAN * (y - SIZE / 2) - xs.min()) / (xs.max() - xs.min()) * len(BANDS)   # band coordinate, slanted
band = np.clip(np.floor(u), 0, len(BANDS) - 1).astype(int)
edge = np.abs(u - np.round(u))   # distance to the nearest boundary between bands, in bands
gap = np.clip((edge - GAP * len(BANDS) / 2) / (1.5 * len(BANDS) / (xs.max() - xs.min())), 0, 1)   # soft edge, 1.5 px
gap = np.where((np.round(u) <= 0) | (np.round(u) >= len(BANDS)), 1, gap)   # no gap outside the first and last band
rgb = np.choose(band[..., None], [layer[..., :3] for layer in layers])
icon = np.dstack([rgb, alpha * gap])
icon = Image.fromarray((icon * 255).round().astype(np.uint8)).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
side = max(icon.size)
square = Image.new("RGBA", (side, side), (255, 255, 255, 0))
square.paste(icon, ((square.width - icon.width) // 2, (square.height - icon.height) // 2))
OUT.mkdir(parents=True, exist_ok=True)
square.save(OUT / "icon.png")
square.resize((128, 128), Image.Resampling.LANCZOS).save(ROOT / "src" / "public" / "favicon.png")
for name, (w, h), px in (("banner", (2400, 400), 376), ("social", (1280, 640), 420)):   # white, the icon centred
    sheet = Image.new("RGB", (w, h), "white")
    small = square.resize((px, px), Image.Resampling.LANCZOS)
    sheet.paste(small, ((w - px) // 2, (h - px) // 2), small)
    sheet.save(OUT / f"{name}.png")
print(OUT)
