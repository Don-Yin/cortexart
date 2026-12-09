// Headless renders of mesh folders with the built page (dist/), on the Apple Metal GPU when available.
// usage: node scripts/render.mjs jobs.json
//        node scripts/render.mjs --styles    prints the page's style ids by theme, as JSON
// job: {mesh, out, tone?, view: {dir, up, fitMm?, fov?, zoom?}, planes?: [{z, color?, width?, sheet?, fill?, cut?}], width?, height?, transparent?}
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PKG = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = process.env.CORTEXART_DIST ? resolve(process.env.CORTEXART_DIST) : join(PKG, 'dist');   // as vite.config.mjs
const MOLART = process.env.MOLART_DIR ? resolve(process.env.MOLART_DIR) : join(PKG, 'external', 'molart');   // as vite.config.mjs
const { chromium } = await import(pathToFileURL(join(MOLART, 'node_modules', 'playwright-core', 'index.mjs')).href);
if (!existsSync(join(DIST, 'index.html'))) throw new Error(`build first: node ${MOLART}/node_modules/vite/bin/vite.js build --config ${PKG}/vite.config.mjs`);

/** Chromium from $CORTEXART_CHROMIUM, the Playwright cache, or an installed Chrome. */
function findChromium() {
  if (process.env.CORTEXART_CHROMIUM) return process.env.CORTEXART_CHROMIUM;
  for (const cache of [join(homedir(), 'Library', 'Caches', 'ms-playwright'), join(homedir(), '.cache', 'ms-playwright')]) {
    if (!existsSync(cache)) continue;
    const dirs = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => b.split('-')[1] - a.split('-')[1]);
    for (const d of dirs) for (const sub of [
      'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
      'chrome-linux64/chrome', 'chrome-linux/chrome',
    ]) if (existsSync(join(cache, d, sub))) return join(cache, d, sub);
  }
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  return existsSync(chrome) ? chrome : undefined;
}

let meshDir = null;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const [root, rel] = p.startsWith('/m/') ? [meshDir, p.slice(3)] : [DIST, p.replace(/^\/app\//, '')];
  const path = normalize(join(root, rel));
  if (!root || !path.startsWith(root)) return res.writeHead(403).end();
  try {
    const st = statSync(path);
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream', 'content-length': st.size });
    createReadStream(path).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;

const metal = process.platform === 'darwin' && process.env.CORTEXART_SWIFTSHADER !== '1';
const browser = await chromium.launch({
  executablePath: findChromium(), headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', ...(metal ? ['--use-angle=metal'] : ['--use-angle=swiftshader'])],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push(m.text()));

const listing = process.argv[2] === '--styles';   // any mesh will do: the demo brain shipped with the page
const jobs = listing ? [{ mesh: join(DIST, 'mesh') }] : JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const j of jobs) {
  const mesh = resolve(j.mesh);
  if (mesh !== meshDir) {
    meshDir = mesh;
    await page.goto(`http://127.0.0.1:${port}/app/index.html?mesh=/m`);
    await page.waitForFunction(() => document.title === 'ready' || !!window.__failed, null, { timeout: 120000 });
    if (await page.evaluate(() => !!window.__failed)) throw new Error(`page failed on ${mesh}: ${errors.join(' | ')}`);
    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('webgl2');
      const e = c && c.getExtension('WEBGL_debug_renderer_info');
      return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    console.log(`mesh ${mesh} · ${gl}`);
  }
  if (listing) {
    console.log(JSON.stringify(await page.evaluate(() => window.cortexart.themes)));
    break;
  }
  const t0 = Date.now();
  await page.evaluate((x) => {
    window.cortexart.setTone(x.tone ?? 'common');
    window.cortexart.setView(x.view ?? { dir: [-1, 0.55, 0.45], up: [0, 0, 1] });
    window.cortexart.setPlanes(x.planes ?? []);
  }, j);
  const b64 = await page.evaluate(([w, h, t]) => window.cortexart.exportPNGBase64(w, h, t), [j.width ?? 1000, j.height ?? 1000, j.transparent ?? true]);
  mkdirSync(dirname(j.out), { recursive: true });
  writeFileSync(j.out, Buffer.from(b64, 'base64'));
  console.log(`${j.out} ${Date.now() - t0} ms`);
}
if (errors.length) console.log('page errors:', errors.slice(0, 5).join(' | ').slice(0, 1500));
await browser.close();
server.close();
if (errors.length) process.exitCode = 1;
