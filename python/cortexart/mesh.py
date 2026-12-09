"""Mesh folders for the cortexart page: positions, outward normals, groups and the anatomy the shader reads.

Per vertex the brain styles read:
- near, far, wide: how much brain lies a little, further and far out along the normal (MolArt's enclosure probes,
  measured on a filled voxel grid of the mesh), so sulci and clefts darken;
- sulc: sulcal depth, > 0 in sulci (FreeSurfer's when given, else depth below a closed hull of the brain);
- curv: mean curvature, > 0 in fundi (FreeSurfer's when given, else from the mesh).
Coordinates are centred on the mesh's bounding box and scaled by `scale` (mm -> MolArt units, so a brain is about as
wide as the proteins MolArt's probe distances and noise are tuned for). Display only; the input is never modified.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
from scipy import ndimage, sparse

SCALE = 0.4  # mm -> MolArt units
GRID = 0.25  # voxel size of the enclosure grid, MolArt units
VERSION = 2  # bump when the buffers change, so cached mesh folders are rebuilt
# Linear maps from the mesh proxies to FreeSurfer's fsaverage sulc and curv (fitted on the fsaverage pial surface by
# experiments/exp_000_sulc_curv_from_mesh), so the shader's thresholds mean the same with or without FreeSurfer maps.
SULC_FROM_DEPTH = (0.083, -0.514)  # sulc ~ a * hull depth (mm) + b; r = 0.81 on fsaverage pial
CURV_FROM_LAPLACE = (0.570, -0.020)  # curv ~ a * umbrella curvature (1/mm) + b; r = 0.66


def _face_normals(v, f):
    return np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])   # length = 2 x triangle area


def _normals(v, f):
    fn = _face_normals(v, f)
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


def _outward(v, f):
    """Wind triangles counter-clockwise seen from outside (MolArt flips normals on back faces)."""
    out = np.einsum("ij,ij->i", _face_normals(v, f), v[f].mean(1) - v[np.unique(f)].mean(0))
    return f[:, [0, 2, 1]] if (out > 0).mean() < 0.5 else f


def _filled(v, f, lo, shape, h):
    """Voxels inside the closed surface (VTK scanline voxelisation)."""
    import pyvista as pv

    ref = pv.ImageData(dimensions=tuple(int(x) for x in shape), spacing=(h, h, h), origin=tuple(lo))
    surf = pv.PolyData(v, np.hstack([np.full((len(f), 1), 3), f]).ravel())
    mask = surf.voxelize_binary_mask(reference_volume=ref)
    return np.asarray(mask.point_data[mask.point_data.keys()[0]]).reshape(shape, order="F") > 0


def hull_depth_mm(v_mm, inside, lo, h_units, radius_mm=10.0):
    """Depth (mm) of each vertex below the brain's closed hull: a morphological closing by a ball of `radius_mm`,
    done with two distance transforms on a coarse copy of the filled grid. About 0 on gyral crowns."""
    step = max(1, int(round(1.0 / h_units)))            # coarse grid of ~1 unit (2.5 mm at SCALE 0.4)
    coarse = inside[::step, ::step, ::step]
    vox_mm = h_units * step / SCALE
    r = radius_mm / vox_mm
    pad = int(np.ceil(r)) + 2
    c = np.pad(coarse, pad)
    dilated = ndimage.distance_transform_edt(~c) <= r
    hull = ndimage.distance_transform_edt(dilated) > r
    depth = ndimage.distance_transform_edt(hull) * vox_mm
    idx = (v_mm * SCALE - lo) / (h_units * step) + pad
    return ndimage.map_coordinates(depth, idx.T, order=1, mode="nearest")


def _adjacency(f, count):
    rows = np.concatenate([f[:, 0], f[:, 1], f[:, 2], f[:, 1], f[:, 2], f[:, 0]])
    cols = np.concatenate([f[:, 1], f[:, 2], f[:, 0], f[:, 0], f[:, 1], f[:, 2]])
    a = sparse.coo_matrix((np.ones(len(rows)), (rows, cols)), shape=(count, count)).tocsr()
    a.data[:] = 1.0
    return a, np.asarray(a.sum(1)).ravel()


def smooth_on_mesh(values, f, iterations=6):
    """Average each vertex half with its neighbours, `iterations` times (removes single-vertex speckle)."""
    a, deg = _adjacency(f, len(values))
    x = np.asarray(values, np.float64)
    for _ in range(iterations):
        x = 0.5 * x + 0.5 * (a @ x) / deg
    return x


def umbrella_curvature(v, f, n):
    """Mean curvature (1/mm, > 0 in fundi) from the umbrella Laplacian: how far a vertex sits below its neighbours."""
    a, deg = _adjacency(f, len(v))
    mean_nb = (a @ v) / deg[:, None]
    lap = mean_nb - v
    sq = (v ** 2).sum(1)
    e2 = (a @ sq) / deg - 2 * (mean_nb * v).sum(1) + sq   # mean squared edge length at each vertex
    return 2.0 * np.einsum("ij,ij->i", lap, n) / np.maximum(e2, 1e-9)


def prepare(vertices_mm, faces, out_dir, *, groups=None, sulc=None, curv=None, scale=SCALE, grid=GRID):
    """Write a mesh folder for the page. vertices_mm (N, 3) world mm, faces (M, 3); groups (N,) small ints
    (e.g. 0 = left, 1 = right hemisphere); sulc / curv (N,) FreeSurfer maps when available. Returns the folder."""
    v_mm = np.asarray(vertices_mm, np.float64)
    f = np.asarray(faces, np.int64)
    grp = np.zeros(len(v_mm), np.int64) if groups is None else np.asarray(groups, np.int64)
    key = hashlib.sha256(b"".join(np.ascontiguousarray(a).tobytes() for a in (v_mm, f, grp))
                         + repr((None if sulc is None else np.asarray(sulc).sum(), None if curv is None else np.asarray(curv).sum(), scale, grid, VERSION)).encode()).hexdigest()[:16]
    out = Path(out_dir)
    try:
        if json.loads((out / "meta.json").read_text()).get("key") == key:
            return out   # same mesh and maps as last time
    except (OSError, ValueError):
        pass         # no folder yet, or an unreadable one: rebuild it
    out.mkdir(parents=True, exist_ok=True)
    sulc_source = "given" if sulc is not None else "hull depth"
    curv_source = "given" if curv is not None else "umbrella Laplacian, smoothed"

    lo_mm, hi_mm = v_mm.min(0), v_mm.max(0)
    centre = (lo_mm + hi_mm) / 2
    v = (v_mm - centre) * scale
    # orient each group's triangles outward, then area-weighted vertex normals
    tri_grp = grp[f[:, 0]]
    f = np.vstack([_outward(v, f[tri_grp == g]) for g in np.unique(tri_grp)])
    n = _normals(v, f)

    pad = 8.0
    lo = v.min(0) - pad
    shape = np.ceil((v.max(0) + pad - lo) / grid).astype(int) + 1
    inside = np.zeros(shape, bool)
    for g in np.unique(grp):
        sel = np.flatnonzero(grp == g)
        remap = np.full(len(v), -1)
        remap[sel] = np.arange(len(sel))
        fg = remap[f[grp[f[:, 0]] == g]]
        inside |= _filled(v[sel], fg, lo, shape, grid)
    occ = ndimage.gaussian_filter(inside.astype(np.float32), 1.0)
    coarse = ndimage.gaussian_filter(inside.astype(np.float32), 2.0 / grid)

    def sample(a, p):
        return ndimage.map_coordinates(a, ((p - lo) / grid).T, order=1, mode="constant", cval=0.0)

    up = np.where(np.abs(n[:, 2:3]) > 0.9, np.array([[0.0, 1.0, 0.0]]), np.array([[0.0, 0.0, 1.0]]))
    u = np.cross(n, up)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    w = np.cross(n, u)

    def cone(d, tilt, k, rot):  # MolArt's soft probe: occupancy averaged over a cone around the normal
        acc = np.minimum(1.0, sample(occ, v + n * d) / 0.5)
        for j in range(k):
            a = rot + j * 2 * np.pi / k
            acc += np.minimum(1.0, sample(occ, v + (n * np.cos(tilt) + (u * np.cos(a) + w * np.sin(a)) * np.sin(tilt)) * d) / 0.5)
        return acc / (k + 1)

    near = 0.5 * (cone(1.2, 0.5, 5, 0.0) + cone(1.8, 0.7, 5, 0.6))
    far = (cone(2.6, 0.45, 5, 0.3) + cone(3.6, 0.6, 6, 0.9) + cone(4.8, 0.5, 6, 0.1)) / 3
    wide = np.minimum(1.0, sample(coarse, v + n * 5.0) / max(1e-6, float(coarse.max())))

    if sulc is None:
        a, b = SULC_FROM_DEPTH
        sulc = a * hull_depth_mm(v_mm - centre, inside, lo, grid) + b
    if curv is None:
        a, b = CURV_FROM_LAPLACE
        curv = a * smooth_on_mesh(umbrella_curvature(v_mm, f, n), f) + b

    for name, arr, dtype in (("positions.f32", v, "<f4"), ("normals.f32", n, "<f4"),
                             ("phys.f32", np.stack([np.minimum(2, near), np.minimum(2, far), wide, np.zeros(len(v))], 1), "<f4"),
                             ("group.f32", grp, "<f4"), ("sulc.f32", np.asarray(sulc), "<f4"),
                             ("curv.f32", np.asarray(curv), "<f4"), ("indices.u32", f, "<u4")):
        np.ascontiguousarray(arr, dtype=dtype).tofile(out / name)
    meta = {"key": key, "scale": scale, "centre_mm": centre.tolist(), "bbox_mm": [lo_mm.tolist(), hi_mm.tolist()],
            "groups": int(grp.max()) + 1, "vertices": int(len(v)), "triangles": int(len(f)),
            "sulc_source": sulc_source, "curv_source": curv_source,
            "near_far_wide_mean": [float(near.mean()), float(far.mean()), float(wide.mean())]}
    (out / "meta.json").write_text(json.dumps(meta, indent=1))
    return out
