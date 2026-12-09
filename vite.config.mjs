// Bundle src/ with MolArt's renderer source (read only, pinned) and MolArt's own three.js copy.
// MolArt lives in external/molart (scripts/sync-molart), or MOLART_DIR.
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MOLART = process.env.MOLART_DIR ? resolve(process.env.MOLART_DIR) : `${HERE}external/molart`;
// Style work in parallel: CORTEXART_DIST builds elsewhere; CORTEXART_STYLES=src/styles/<theme>.ts builds with that
// theme alone, so one theme's unfinished file cannot break another's build.
const OUT = process.env.CORTEXART_DIST ? resolve(process.env.CORTEXART_DIST) : `${HERE}dist`;
const THEME = process.env.CORTEXART_STYLES && resolve(process.env.CORTEXART_STYLES);
const oneTheme = {
  name: 'cortexart-one-theme',
  enforce: 'pre',   // before vite's own resolver, which would find src/styles/index.ts first
  resolveId: (id) => (THEME && id === './styles/index' ? '\0one-theme' : null),
  load: (id) => (id === '\0one-theme'
    ? `import { STYLES } from ${JSON.stringify(THEME)};\nexport { STYLES };\nexport const THEMES = [[${JSON.stringify(basename(THEME, '.ts'))}, STYLES]];`
    : null),
};

export default {
  root: `${HERE}src`,
  base: './',
  cacheDir: process.env.CORTEXART_DIST ? `${OUT}.vite-cache` : `${HERE}.vite-cache`,
  plugins: [oneTheme],
  resolve: {
    alias: [
      { find: /^three$/, replacement: `${MOLART}/node_modules/three/build/three.module.js` },
      { find: /^three\/(.*)$/, replacement: `${MOLART}/node_modules/three/$1` },
      { find: /^@molart\/(.*)$/, replacement: `${MOLART}/src/$1` },
    ],
  },
  // one script file (the demo controls included), so scripts/single-file.mjs can inline the page
  build: { outDir: OUT, emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 4000,
    rollupOptions: { output: { codeSplitting: false } } },
};
