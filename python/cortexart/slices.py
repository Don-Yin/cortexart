"""Axial slice tiles on a transparent background, to sit beside a 3D brain drawn with the same cut planes.

Grey is the volume divided by `hi`; alpha is the brain's own soft outline (voxels above 0, smoothed), so the tile has
no square background. Image right is world +x and image top is world +y.
"""
from __future__ import annotations

import numpy as np
from scipy import ndimage

from .render import LIT


def _plane(data, affine, z, centre, half, step):
    """Values of `data` on an axial grid at world z, centred on centre[:2], half = (x, y) half size in mm."""
    xs = centre[0] + np.arange(-half[0], half[0] + step / 2, step)
    ys = centre[1] + np.arange(half[1], -half[1] - step / 2, -step)
    gx, gy = np.meshgrid(xs, ys)
    world = np.stack([gx.ravel(), gy.ravel(), np.full(gx.size, float(z)), np.ones(gx.size)])
    vox = np.einsum("ij,jk->ik", np.linalg.inv(affine), world)[:3]   # einsum: no BLAS, whose matmul here warns spuriously
    return ndimage.map_coordinates(data, vox, order=1, cval=0.0).reshape(gx.shape)


def slice_half_mm(img, levels, centre, margin_mm=3.0):
    """Smallest half width and height (mm) around centre that holds the brain at every level, plus a margin.
    Give two spaces the larger of their values so their tiles share pixels per millimetre."""
    inside = (np.asarray(img.dataobj) > 0).astype(np.float32)
    w = h = 0.0
    for z in levels:
        rows, cols = np.nonzero(_plane(inside, img.affine, z, centre, (130.0, 130.0), 1.0) > 0.5)
        if cols.size:
            w, h = max(w, float(np.abs(cols - 130).max())), max(h, float(np.abs(rows - 130).max()))
    return (w + margin_mm, h + margin_mm)


def axial_slices(img, levels, centre, *, hi=1.0, lit=None, half_mm=None, step_mm=0.5, lit_colour=LIT, outline_mm=1.5):
    """RGBA uint8 tiles, one per level: transparent outside the brain, the tile at index `lit` outlined along the
    brain in lit_colour. img: NIfTI volume, 0 outside the brain (skull-stripped); centre: world mm."""
    data = np.asarray(img.dataobj, np.float32)
    soft = ndimage.gaussian_filter((data > 0).astype(np.float32), 0.7)
    half = slice_half_mm(img, levels, centre) if half_mm is None else half_mm
    colour = [int(lit_colour[k:k + 2], 16) / 255 for k in (1, 3, 5)]
    tiles = []
    for i, z in enumerate(levels):
        grey = np.clip(_plane(data, img.affine, z, centre, half, step_mm) / hi, 0, 1)
        alpha = np.clip((_plane(soft, img.affine, z, centre, half, step_mm) - 0.25) / 0.5, 0, 1)
        rgba = np.dstack([grey, grey, grey, alpha])
        if i == lit:
            body = alpha > 0.5
            ring = ndimage.binary_dilation(body, iterations=max(1, round(outline_mm / step_mm))) & ~ndimage.binary_erosion(body)
            rgba[ring] = [*colour, 1.0]
        tiles.append((rgba * 255 + 0.5).astype(np.uint8))
    return tiles
