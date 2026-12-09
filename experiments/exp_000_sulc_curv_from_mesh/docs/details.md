# exp_000_sulc_curv_from_mesh details

- Brains made from volumes have no FreeSurfer maps, so `cortexart.mesh` estimates sulcal depth and curvature.
- Sulcal depth: how deep each vertex lies below a closed hull of the brain (a closing by a 10 mm ball).
- Curvature: the umbrella Laplacian, clipped to its 1st and 99th percentiles (long tails on tiny triangles).
- Fitting both to FreeSurfer's maps keeps the shader's thresholds the same with or without FreeSurfer.

## inputs

- fsaverage pial surfaces with `sulc` and `curv`, both hemispheres, from nilearn's `fetch_surf_fsaverage`.

## outputs

- `.results/tables/fits.json`: slope, intercept, r and n per map, used as `SULC_FROM_DEPTH` and `CURV_FROM_LAPLACE`.
- `.results/data/proxies.npz`: the four values per vertex, as fitted.
- `.results/profile/run.html`: the pyinstrument profile.

| map | slope | intercept | r |
| --- | ---: | ---: | ---: |
| sulc from depth below the hull (mm) | 0.083 | −0.514 | 0.81 |
| curv from umbrella curvature (1/mm) | 0.570 | −0.020 | 0.66 |

## how to run

```bash
micromamba env create -f environment.yml && micromamba run -n cortexart pip install -e .
micromamba run -n cortexart python experiments/exp_000_sulc_curv_from_mesh/run.py   # --no-profile to skip it
```

The figure `docs/assets/exp_000-fit.png` is `build_figure()` in `docs/figures/exp_000.py`, saved 16 cm wide.
