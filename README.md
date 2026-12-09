<p align="center"><img src="docs/figures/logo/banner.png" alt="" width="100%"></p>

# cortexart

Brains drawn the way anatomists, printmakers, painters and scanners have drawn them: 65 styles for real brain
meshes. **[Try it in your browser](https://don-yin.github.io/cortexart/)**

![Every style on the MNI152 2009c template brain](docs/assets/styles.jpg)

## Install

```bash
git clone https://github.com/Don-Yin/cortexart && cd cortexart
scripts/sync-molart          # MolArt at the reviewed commit, with vite, three.js and playwright-core
node external/molart/node_modules/vite/bin/vite.js build --config vite.config.mjs
node external/molart/node_modules/playwright-core/cli.js install chromium   # the headless browser
pip install -e .
```

## Use

```python
import cortexart

folder = cortexart.prepare(vertices_mm, faces, "cache/brain")   # any closed brain surface, world mm
rgba = cortexart.render(folder, "brain.png", tone="vesalius", view="left", size=(1000, 1000))
```

| argument | values |
| --- | --- |
| `tone` | `quartz` (default), any style above (`cortexart.styles()`), `#RRGGBB`, a style in one colour (`vesalius@#7c3aed`) |
| `view` | `left`, `right`, `top`, `front`, `left-front`, `story`, or `{"dir": [x, y, z], "up": [0, 0, 1]}` |
| `fit_mm` | half the picture height in mm, so pictures share one scale |
| `planes`, `lit` | axial cut planes (world z, mm), one of them lit in orange |

| Read more | |
| --- | --- |
| [How it works](docs/details.md) | Meshes, styles, views, cut planes and slices, the demo page, what it takes from MolArt |
| [Experiments](experiments/README.md) | The measurements behind the defaults and the choice of styles |
| [Credits](docs/credits.md) | MolArt, three.js and the MNI152 template brain, with their licences |

[MIT](LICENSE)
