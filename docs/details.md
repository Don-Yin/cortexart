# cortexart in detail

## Meshes

`cortexart.prepare(vertices_mm, faces, folder, groups=None, sulc=None, curv=None)` writes a mesh folder the page
reads: positions, outward normals, and what the styles shade by.

- Any closed surface in world millimetres (RAS): a pial or grey matter surface, or one made from a volume.
- `sulc` and `curv`: FreeSurfer's sulcal depth and curvature when you have them (fsaverage, a subject's surfaces).
  Otherwise cortexart estimates them from the mesh, as depth below a closed hull and smoothed umbrella curvature,
  scaled to FreeSurfer's on fsaverage ([exp_000](../experiments/exp_000_sulc_curv_from_mesh/README.md)).
- Enclosure: how much brain lies a little, further and far out along each normal, measured on a filled voxel grid,
  so sulci and clefts darken.
- `groups`: small integers per vertex, for example 0 and 1 for the two hemispheres.

The mesh is centred and scaled for display only; the input coordinates are never changed.

## Styles

- Frosted tones (MolArt's frosted glass, one tint shaded by light, sulcal depth and curvature): `quartz`, the
  default for a brain in no particular space; `common` (blue) and `subject` (green), kept for a brain in common (MNI)
  or subject space, so no other style is mainly blue or green; `tissue`, `amber`, `obsidian`, `glass`; any
  `#RRGGBB`; or `{"deep", "body", "lite", "frost"}` colours.
- cortexart's own styles, by theme in `src/styles/` (`index.ts` lists the themes). Each is a GLSL `shadeSurface`
  that reads the anatomy signals listed at the top of `src/styles/brain.ts`; its `technique` says what it imitates
  and how. `cortexart.styles()` returns every id by theme. Styles that looked too alike were dropped
  ([exp_001](../experiments/exp_001_style_overlap/README.md)); run it again after adding one.
- MolArt's `davinci`, `schiele` and `klimt`, unchanged. MolArt's other styles colour by protein chain or lose the
  folds, so cortexart does not offer them.
- Any of the above in one colour, as `vesalius@#7c3aed`: every pixel keeps its lightness and takes the colour's hue,
  full strength at the colour's own lightness and fading towards white and black (`recoloured` in `brain.ts`).

To add a style, add a `makeStyle({...})` to a theme file. To build one theme alone while working on it:
`CORTEXART_STYLES=src/styles/<theme>.ts CORTEXART_DIST=dist-theme node external/molart/node_modules/vite/bin/vite.js build --config vite.config.mjs`,
then render with `CORTEXART_DIST=dist-theme` set.

## Views and scale

`view` is a name (`left`, `right`, `top`, `front`, `left-front`, `story`: from the left, a little behind and above)
or `{"dir": [x, y, z], "up": [0, 0, 1]}` in RAS. `fit_mm` is half the picture height in mm at the brain's centre
(like PyVista's `parallel_scale`), so brains rendered with the same value share pixels per millimetre.

## Cut planes and slices

`planes=[z, ...]` draws axial planes at world heights in mm; `lit=i` draws plane `i` thicker in orange.
`plane_style`: `lines` (slate outlines, the default), `cuts` (where each plane meets the brain), `lines+cuts`, or
`sheets` (faint filled planes, which tint the brain). Planes behind the brain are hidden.

`cortexart.axial_slices(img, levels, centre, hi=..., lit=..., half_mm=...)` cuts a NIfTI volume at the same heights
into grey tiles, transparent outside the brain, with the lit tile outlined in orange. Give two brains the same
`half_mm` (the larger of their `cortexart.slice_half_mm`) so their tiles share pixels per millimetre.

## Rendering

`cortexart.run([cortexart.job(...), ...])` renders many pictures with one start of headless Chromium. On macOS it
uses the Metal GPU, about 0.3 s for a 1000 x 1000 frame; elsewhere SwiftShader (or set `CORTEXART_SWIFTSHADER=1`).
`CORTEXART_CHROMIUM` picks the browser and `CORTEXART_DIST` another built page.

## Demo page

Opened without `?mesh=`, the page is a demo: pick a style from the gallery (every style, grouped by theme: down the
right side of a wide window, a strip along the bottom of a phone), optionally one colour to draw it in, and turn
the brain (drag, pinch, scroll). `python scripts/demo_site.py` downloads the MNI152 2009c template from TemplateFlow once, writes the
web mesh (80,000 vertices, with the template's licence) and one thumbnail per style into `src/public/`, and redraws
`docs/assets/styles.jpg`. After a build, `dist/` is the whole static site; `.github/workflows/pages.yml` publishes it.
`node scripts/single-file.mjs dist demo.html` packs it into one HTML file that opens offline.

## How it builds on MolArt

MolArt (MIT, about 7,300 lines of TypeScript) splits into a renderer core that cortexart bundles unchanged and
protein code that it replaces or leaves out:

| part | lines | in cortexart |
| --- | ---: | --- |
| renderer, shaders, style system (`renderer.ts`, `shaders.ts`, `art/types.ts`, `glsl.ts`, `registry.ts`, `frosted`) | 1,973 | bundled unchanged |
| art styles `davinci`, `schiele`, `klimt` | 327 | bundled unchanged |
| PDB/mmCIF reading, structure model, ribbons, molecular surfaces | 2,660 | replaced by mesh folders |
| 17 other art styles, user interface | 2,270 | not used |

cortexart touches MolArt in one fragile place: it replaces the private `geometryFor` on the renderer instance and
sets the private `structure` and `frame` (the SAFETY comment in `src/page.ts` lists what it relies on). Some styles
also read internals of MolArt's shader for the first render pass: `brainPos()` in `src/styles/brain.ts` wraps the
varying `vObjPos`, `radiograph` reads the `PEEL` define, `impasto` and `hachure` read the uniforms `uFrameX` and
`uFrameY`, and `terracotta` reads three.js's `normalMatrix`. A public "render this mesh" hook in MolArt would
remove the first.

## Moving the MolArt pin

Change `PIN` in `scripts/sync-molart` and run it; check the SAFETY comment in `src/page.ts` and the shader
internals above against the new `renderer.ts` and `shaders.ts`; build; rerun `scripts/demo_site.py` and compare
`docs/assets/styles.jpg` with the previous one.

## Layout

- `src/page.ts`: the page. Loads a mesh folder, registers the styles, draws cut planes in an overlay pass.
- `src/styles/`: `brain.ts` (the frosted tones and the anatomy signals), `index.ts` (the themes in order), one file
  per theme.
- `src/demo.ts`: the demo controls, loaded when a person opens the page.
- `scripts/`: `render.mjs` (headless renders of job lists), `sync-molart`, `demo_site.py`, `single-file.mjs`,
  `logo.py` (the icon, banner and favicon in `docs/figures/logo/`, cut from renders).
- `python/cortexart/`: `mesh.py` (mesh folders), `render.py` (jobs), `slices.py` (2D tiles).
- `experiments/`: measurements behind the defaults.
- `external/`: the MolArt pin and its licence.
