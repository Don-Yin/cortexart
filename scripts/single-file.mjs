// One self-contained HTML of the built demo page: its script, the mesh folder and the thumbnails inlined, for viewers
// that allow no requests (a phone preview, an e-mail attachment). The notices and the template's licence travel as
// comments.
//   node scripts/single-file.mjs dist cortexart-demo.html
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dist, out] = process.argv.slice(2);
if (!dist || !out) throw new Error('usage: node scripts/single-file.mjs DIST OUT.html');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const tag = html.match(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/);
if (!tag) throw new Error(`${dist}/index.html has no module script; build the page first`);
const files = {};
for (const sub of ['mesh', 'thumbs']) {
  for (const f of readdirSync(join(dist, sub))) if (f !== 'LICENSE') files[`${sub}/${f}`] = readFileSync(join(dist, sub, f)).toString('base64');
}
const js = readFileSync(join(dist, tag[1]), 'utf8').replaceAll('</script', '<\\/script');
const text = (f) => readFileSync(join(dist, f), 'utf8').replaceAll('--', '- -');   // safe inside a comment
const icon = `data:image/png;base64,${readFileSync(join(dist, 'favicon.png')).toString('base64')}`;
const page = html
  .replace('href="./favicon.png"', () => `href="${icon}"`)
  .replace(tag[0], () => `<script>window.__files = ${JSON.stringify(files)};</script>\n<script type="module">${js}</script>`)
  .replace('</body>', () => `<!--\n${text('THIRD-PARTY-NOTICES.txt')}\n-->\n<!-- mesh/LICENSE:\n${text('mesh/LICENSE')}\n-->\n</body>`);
writeFileSync(out, page);
console.log(`${out}: ${(page.length / 1e6).toFixed(1)} MB, ${Object.keys(files).length} files inlined`);
