# exp_001_style_overlap details

- Every style of the built page is rendered on the demo brain from the left and from behind left, 320 px.
- Distance between two styles, in CIELAB units over the pixels the brain covers, has two parts.
- Layout: the mean colour difference of the two pictures after a 3 mm blur (colour, light and shade).
- Texture: the difference in fine detail, as RMS of L* and chroma in three bands of detail size.
- Styles closer than 9 are grouped (average linkage); a person then looks at each group and decides.
- The measure is blind to what the marks are: numbered cells and hachure strokes on white count as close.

## dropped on 2026-12-09 (70 styles measured)

| dropped | nearest style, distance | why |
| --- | --- | --- |
| `etching` | `halftone`, 4.0 | the closest pair of all; `vesalius` and `gray` already hatch with lines |
| `cajal` | `phrenology`, 6.2 | nearly a blank white brain in a thumbnail; also 7.2 from `glass` |
| `graphite` | `phrenology`, 5.9 | grey lines on white; also 7.6 from `marble` |
| `ivory` | `davinci`, 6.9 | cream with brown sulci, as MolArt's `davinci` and `schiele` |
| `meteorite` | `curvature`, 6.4 | grey with dark sulci once its folds were made to read |

## kept although under 9 (65 styles)

| pair | distance | why both stay |
| --- | ---: | --- |
| `quartz`, `glass` | 4.0 | `glass` is the clear shell, for showing what lies inside |
| `phrenology`, `hachure` | 6.7 | numbered cells against slope strokes |
| `vesalius`, `halftone` | 7.4 | black woodcut lines against an even dot screen |
| `cameo`, `wax` | 8.6 | white gyri over red sulci against painted vessels |
| `tissue`, `watercolour` | 8.6 | an even tint against washes with pooled edges |

The most distinct styles, by distance to their nearest neighbour: `stainedglass` 31, `pet` 29, `fluorescence` 25.

## inputs

- The built page (`dist/`) and the demo brain in `src/public/mesh`.

## outputs

- `.results/00-closest-pairs.png`: the closest pairs side by side; copied to `docs/assets/exp_001-closest-pairs.png`.
- `.results/tables/pairs.csv`, `nearest.csv`, `clusters.csv`; `.results/data/distances.npz` with small pictures.
- `.intermediates/media/`: the renders.

## how to run

```bash
node external/molart/node_modules/vite/bin/vite.js build --config vite.config.mjs
micromamba run -n cortexart python experiments/exp_001_style_overlap/run.py   # --threshold 9 --pairs 24
```
