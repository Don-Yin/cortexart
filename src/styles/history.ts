// cortexart's own brain styles, theme: history. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/** Solid noise and lines of constant width fixed to the brain (after SOLID in materials.ts). 1 unit = 2.5 mm. */
const SOLID = /* glsl */ `
vec3 hHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float hGrad(vec3 i, vec3 f, vec3 o){ return dot(hHash33(i + o) * 2.0 - 1.0, f - o); }
float hNoise3(vec3 p){   // gradient noise, about -0.8 .. 0.8
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hGrad(i, f, vec3(0.0, 0.0, 0.0)), hGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(hGrad(i, f, vec3(0.0, 1.0, 0.0)), hGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(hGrad(i, f, vec3(0.0, 0.0, 1.0)), hGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(hGrad(i, f, vec3(0.0, 1.0, 1.0)), hGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
vec3 hPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }
// distance along the surface (mesh units) to the zero set of f, and the size px of a pixel across it
float hDist(float f, out float px){
  vec2 g = vec2(dFdx(f), dFdy(f));
  float gl = max(length(g), 1e-7);
  px = max(length(g.x * dFdx(brainPos()) + g.y * dFdy(brainPos())) / gl, 1e-5);
  return abs(f) / gl * px;
}
// coverage of a line of half-width w at distance d, box-filtered over one pixel
float hCover(float d, float w, float px){ return clamp((min(d + 0.5 * px, w) - max(d - 0.5 * px, -w)) / px, 0.0, 1.0); }
// highlight of the soft key light (upper left, as brainWrap)
float hSpec(Surface s, vec3 n, float p){ return pow(max(dot(n, normalize(normalize(vec3(-0.55, 0.62, 0.56)) + s.v)), 0.0), p); }
`;

// ---------------------------------------------------------------- phrenology
type Pt = [number, number];
/** Painted numerals in a 4 x 6 box (y up): strokes as polylines, bowls as ellipses (centre, radii); 9 is 6 turned. */
const DIGITS: { lines: Pt[][]; rings?: [number, number, number, number][] }[] = [
  { lines: [], rings: [[2, 3, 1.6, 2.85]] },
  { lines: [[[1.0, 4.9], [2.2, 6.0], [2.2, 0.0]], [[1.1, 0.0], [3.3, 0.0]]] },
  { lines: [[[0.45, 4.7], [0.75, 5.5], [1.35, 5.95], [2.15, 6.05], [2.95, 5.8], [3.45, 5.2], [3.5, 4.4], [3.15, 3.6], [2.4, 2.8], [0.35, 0.0], [3.75, 0.0]]] },
  { lines: [[[0.5, 5.45], [1.25, 5.95], [2.15, 6.05], [2.95, 5.75], [3.35, 5.1], [3.25, 4.25], [2.6, 3.55], [1.5, 3.35]],
    [[2.6, 3.45], [3.35, 2.95], [3.7, 2.1], [3.6, 1.0], [3.0, 0.25], [2.05, -0.02], [1.1, 0.12], [0.35, 0.7]]] },
  { lines: [[[2.9, 0.0], [2.9, 6.0], [0.2, 1.8], [3.8, 1.8]]] },
  { lines: [[[3.4, 6.0], [0.95, 6.0], [0.65, 3.35], [1.45, 3.8], [2.35, 3.85], [3.15, 3.45], [3.65, 2.6], [3.7, 1.4], [3.2, 0.45], [2.3, 0.0], [1.3, 0.05], [0.4, 0.6]]] },
  { lines: [[[0.42, 1.9], [0.45, 3.4], [0.8, 4.8], [1.4, 5.7], [2.2, 6.05], [2.9, 5.9], [3.35, 5.45]]], rings: [[2.0, 1.75, 1.58, 1.75]] },
  { lines: [[[0.3, 6.0], [3.7, 6.0], [1.5, 0.0]]] },
  { lines: [], rings: [[2.0, 4.6, 1.35, 1.4], [2.0, 1.6, 1.65, 1.6]] },
];
const g2 = (p: Pt | number[]) => `vec2(${p[0].toFixed(2)}, ${p[1].toFixed(2)})`;
const DIGIT_GLSL = DIGITS.map((g, k) => `  if (d == ${k}) {\n` + [
  ...g.lines.flatMap((ln) => ln.slice(1).map((b, i) => `    r = min(r, phSeg(p, ${g2(ln[i])}, ${g2(b)}));`)),
  ...(g.rings ?? []).map(([cx, cy, rx, ry]) => `    r = min(r, phEll(p, ${g2([cx, cy])}, ${g2([rx, ry])}));`),
].join('\n') + '\n  }').join('\n');

const PHRENOLOGY = SOLID + /* glsl */ `
const int PM = 38;                        // organs on each side
const float PH = 0.088;                   // height of a numeral, as seen from the centre (radians)
const vec3 PC = vec3(0.0, 0.0, -3.0);     // centre of the head (mesh units)
float phSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float phEll(vec2 p, vec2 c, vec2 r){ return abs(length((p - c) / r) - 1.0) * min(r.x, r.y); }
float phDigit(vec2 p, int d){   // distance to the strokes of numeral d (box 4 x 6)
  float r = 1e3;
  if (d == 9) { p = vec2(4.0, 6.0) - p; d = 6; }
${DIGIT_GLSL}
  return r;
}
// organ i of the left side: a Fibonacci spiral round the axis through the ears (organ 0 at the midline, the last
// one over the ear), jittered so the map looks drawn, not computed
vec3 phSeed(int i){
  float fi = float(i), x = -(fi + 0.5) / float(PM), r = sqrt(max(1.0 - x * x, 0.0)), a = fi * 2.39996323;
  vec3 d = vec3(x, r * cos(a), r * sin(a)) + 0.13 * (hHash33(vec3(fi * 7.31, 3.7, 1.3)) - 0.5);
  d.x = min(d.x, -0.03);
  return normalize(d);
}
int phGroup(int i){ return i < 6 ? 0 : (i < 14 ? 1 : (i < 23 ? 2 : (i < 31 ? 3 : 4))); }   // rings round the ear
// crazing of the old glaze: distance to the edges of a 3D cell net (cells of about 'cell' mesh units)
float phCraze(vec3 p, float cell){
  vec3 g = p / cell, gi = floor(g), a = vec3(0.0);
  float best = 1e9;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 c = gi + vec3(float(x), float(y), float(z)) + hHash33(gi + vec3(float(x), float(y), float(z)));
    float d = dot(g - c, g - c);
    if (d < best) { best = d; a = c; }
  }
  float e = 1e9;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 c = gi + vec3(float(x), float(y), float(z)) + hHash33(gi + vec3(float(x), float(y), float(z)));
    vec3 ab = c - a;
    if (dot(ab, ab) < 1e-6) continue;
    e = min(e, dot(g - 0.5 * (a + c), -normalize(ab)));
  }
  return e * cell;
}
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s), wrap = brainWrap(s), rim = brainRim(s);
  vec3 q = brainPos() - PC;
  float side = q.x <= 0.0 ? 1.0 : -1.0;
  vec3 m = vec3(-abs(q.x), q.y, q.z);     // the right side mirrors the left
  vec3 u = normalize(m);
  // the organ this point belongs to (nearest seed direction), and the plane to its nearest neighbour
  float best = -2.0;
  int bi = 0;
  for (int i = 0; i < PM; i++) { float d = dot(u, phSeed(i)); if (d > best) { best = d; bi = i; } }
  vec3 sb = phSeed(bi);
  float e1 = 1e3, f1 = q.x, e2 = 1e3, f2 = q.x;   // nearest edge / nearest edge of the group: distance, signed plane value
  for (int i = 0; i < PM; i++) {
    if (i == bi) continue;
    vec3 nn = normalize(sb - phSeed(i));
    float dd = dot(m, nn), sg = i < bi ? -dd : dd;   // signed the same way from both sides of the edge
    if (dd < e1) { e1 = dd; f1 = sg; }
    if (phGroup(i) != phGroup(bi) && dd < e2) { e2 = dd; f2 = sg; }
  }
  if (abs(q.x) < e1) f1 = q.x;
  if (abs(q.x) < e2) f2 = q.x;
  float px, px2;   // along the surface an edge is never nearer than in space: that keeps lines off the cells' middles
  float d1 = max(hDist(f1, px), e1), d2 = max(hDist(f2, px2), e2);
  vec3 P = hPos(s);
  float wob = 1.0 + 0.35 * hNoise3(P * 0.35);     // the brush presses unevenly
  float line = max(hCover(d1, 0.13 * wob, px), hCover(d2, 0.24 * wob, px2));
  // the organ's number, painted at its centre
  vec3 up = abs(sb.z) < 0.85 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 ey = normalize(up - sb * dot(up, sb)), ex = cross(ey, sb);
  vec2 g = vec2(dot(u, ex) * side, dot(u, ey)) / max(dot(u, sb), 0.2) / PH * 6.0 + vec2(0.0, 3.0);
  float aa = 0.7 * length(fwidth(g)) + 1e-4;
  if (abs(g.x) < 5.5 && g.y > -1.0 && g.y < 7.0) {
    int num = PM - bi;
    int tens = num / 10, ones = num - 10 * tens;
    float dg = tens > 0 ? min(phDigit(g + vec2(4.4, 0.0), tens), phDigit(g - vec2(0.4, 0.0), ones)) : phDigit(g + vec2(2.0, 0.0), ones);
    line = max(line, 1.0 - sstep(0.36 - aa, 0.36 + aa, dg));
  }
  // glazed white earthenware: warm white, soft grey shade, the glaze pooled a little darker in the sulci
  float fold = sstep(-0.01, 0.1, s.around);
  float lit = clamp(wrap * (1.0 - 0.8 * rec) - 0.3 * fold, 0.0, 1.0);
  vec3 c = mix(${L('#5f5750')}, ${L('#a59d93')}, sstep(0.0, 0.32, lit));
  c = mix(c, ${L('#ddd6cb')}, sstep(0.28, 0.62, lit));
  c = mix(c, ${L('#fbf9f4')}, sstep(0.58, 0.92, lit));
  // fine crazing in the glaze, browned with age; only where it can be seen
  float pxs = length(fwidth(brainPos()));
  float crz = hCover(abs(phCraze(P, 1.4)), 0.022, max(pxs, 1e-4)) * (1.0 - sstep(0.06, 0.16, pxs));
  c = mix(c, c * ${L('#a08a70')}, crz * 0.3);
  c = mix(c, c * ${L('#a39580')}, clamp(fold + rec, 0.0, 1.0) * 0.55);   // the glaze pools darker in the grooves
  c = mix(c, ${L('#16130f')}, line * 0.96);
  // the glaze: a window mirrored on the crowns, a crisp highlight, the studio reflected at grazing angles
  vec3 r = reflect(-s.v, s.n);
  float box = sstep(0.55, 0.8, dot(r, normalize(vec3(-0.5, 0.65, 0.55))));
  float fres = 0.03 + 0.45 * pow(rim, 4.0);
  c = mix(c, ${L('#bdb8b0')}, fres * (1.0 - rec));
  c += vec3(1.0) * (0.9 * hSpec(s, s.n, 260.0) + 0.1 * hSpec(s, s.n, 24.0) + 0.25 * box * box) * (1.0 - 0.85 * rec);
  return c;
}`;

const phrenology = makeStyle({
  id: 'phrenology',
  label: 'phrenology',
  technique: "Victorian phrenology bust after L. N. Fowler's: crazed white glazed earthenware mapped into numbered faculties by thin black painted lines, heavier ones round each group of organs, the glaze pooled grey in the sulci and a glossy window highlight on top.",
  glsl: PHRENOLOGY,
  ink: { color: rgb('#3a3632'), color2: rgb('#3a3632'), width: 1.0, opacity: 0.85, softness: 0.6 },
});

// ---------------------------------------------------------------- albumen
const ALBUMEN = /* glsl */ `
vec3 alTone(float D){   // albumen print colour at density D: yellowed highlights .. sepia .. gold-toned purple-brown
  vec3 c = mix(${L('#f2e4c4')}, ${L('#dbb98e')}, sstep(0.0, 0.28, D));
  c = mix(c, ${L('#ad7656')}, sstep(0.22, 0.55, D));
  c = mix(c, ${L('#58302c')}, sstep(0.5, 0.8, D));
  return mix(c, ${L('#28141a')}, sstep(0.78, 1.0, D));
}
vec3 shadeSurface(Surface s){
  vec2 p = s.canvas;
  vec3 key = normalize(vec3(-0.55, 0.62, 0.56));
  float r = length(p / vec2(38.0, 33.0));   // 0 in the middle of the plate .. about 1 at the brain's edge
  // the fixed specimen under a skylight, through a Petzval lens: sharp in the middle of the plate and softer towards
  // its edges, where only the broad folds remain; wet glints spread into a soft halo
  float fold = sstep(-0.03, 0.14, s.around) * (1.0 - 0.6 * sstep(0.35, 1.0, r));
  float hole = clamp(0.7 * sstep(0.08, 0.8, s.phys.y) + 0.5 * sstep(0.1, 0.75, s.phys.x) + 0.3 * sstep(-0.2, 1.0, s.phys.w), 0.0, 1.0);
  float lam = clamp(dot(s.n, key), 0.0, 1.0);
  float Lm = (0.08 + 0.55 * lam + 0.4 * brainWrap(s)) * (1.0 - 0.8 * hole) * (1.0 - 0.65 * fold);
  Lm *= 0.88 + 0.24 * fbm2(p * 0.09 + s.seed);                  // fixation leaves the tissue uneven
  float h = max(dot(s.n, normalize(key + s.v)), 0.0);
  Lm += (0.5 * pow(h, 30.0) + 0.12 * pow(h, 6.0)) * (1.0 - hole);
  // the print: density from the paper (0) to the deepest purple-brown (1)
  float D = clamp(1.15 - 1.05 * Lm, 0.0, 1.0) * (0.92 + 0.16 * fbm2(p * 0.03 + 5.0));
  // it has faded unevenly from its edges inwards, paler and yellower
  float fade = sstep(0.5, 1.05, r + 0.3 * (fbm2(p * 0.05 + 3.0) - 0.5)) + 0.25 * sstep(0.6, 0.97, brainRim(s));
  fade = clamp(fade, 0.0, 1.0);
  D *= 1.0 - 0.8 * fade;
  vec3 c = alTone(D);
  c = mix(c, c * ${L('#fff0c8')}, fade);
  // foxing: a few small rust-brown spots, seen on the lighter tones; the fibre of the paper
  float px = 0.75 * length(fwidth(p));
  vec2 cell = floor(p / 3.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = cell + vec2(float(x), float(y));
    if (hash12(id + 7.7) > 0.1) continue;
    vec2 ctr = (id + 0.2 + 0.6 * hash22(id + 3.3)) * 3.0;
    float rs = 0.12 + 0.25 * hash12(id + 1.9);
    float sp = 1.0 - sstep(rs - px, rs + 2.0 * px + 0.1, length(p - ctr));
    c = mix(c, c * ${L('#c98a55')}, sp * 0.75 * (1.0 - 0.7 * D));
  }
  c *= 1.0 + 0.04 * (vnoise2(p * 8.0 + s.seed) - 0.5);
  return c;
}`;

const albumen = makeStyle({
  id: 'albumen',
  label: 'albumen print',
  technique: 'Albumen print of the 1850s: the specimen under a skylight through a Petzval lens, sharp in the middle and soft towards the edges, printed in warm sepia with gold-toned purple-brown shadows, faded unevenly to yellow cream from its edges, with a few foxing spots.',
  glsl: ALBUMEN,
  wax: { density: 4, clear: 0, frost: 2.5, behind: 1 },
  ink: { color: rgb('#9a7a58'), color2: rgb('#9a7a58'), width: 1.2, opacity: 0.22, softness: 1.5 },
});

// ---------------------------------------------------------------- handcoloured
const HANDCOLOURED = /* glsl */ `
float hcUpp(Surface s){ return max(0.5 * (fwidth(s.canvas.x) + fwidth(s.canvas.y)), 1e-5); }
// cover of engraved lines at the integers of f, half-width w (in periods), box-filtered; faded to their mean cover
// where they crowd closer than pmin mesh units or a few pixels (no moire)
float hcLines(float f, float w, float upp, float pmin){
  float fw = max(fwidth(f), 1e-5);
  float d = abs(fract(f + 0.5) - 0.5);
  float cov = clamp((min(d + 0.5 * fw, w) - max(d - 0.5 * fw, -w)) / fw, 0.0, 1.0);
  float fade = max(sstep(0.25, 0.5, fw), 1.0 - sstep(pmin, 1.5 * pmin, upp / fw));
  return mix(cov, clamp(2.0 * w, 0.0, 1.0), fade);
}
float hcShade(Surface s){   // how dark the engraver cuts: 0 lit crown .. 1 deep sulcus
  float fold = sstep(-0.005, 0.10, s.around);
  float crown = sstep(-0.015, -0.07, s.around);
  float lam = clamp(dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0, 1.0);
  return clamp(0.72 * (1.0 - lam) + 0.6 * fold + 0.6 * brainRecess(s) - 0.15 * crown, 0.0, 1.0);
}
vec3 shadeSurface(Surface s){
  vec3 paper = ${L('#f7efdd')}, ink = ${L('#2b1d17')};
  float T = hcShade(s), upp = hcUpp(s);
  vec2 c = s.canvas;
  // burin lines that arch over each gyrus, swelling as the shade deepens; crossed at an angle where it is deepest
  float fa = (dot(c, vec2(0.26, 0.966)) - 0.64 * s.around + 0.8 * dot(s.on, normalize(vec3(0.0, -0.35, 0.94)))) / 0.72;
  float cov = hcLines(fa, 0.32 * sstep(0.12, 1.0, T), upp, 0.3);
  float fb = (dot(c, vec2(-0.34, 0.94)) + 0.56 * dot(s.on, normalize(vec3(0.0, 0.7, 0.7)))) / 0.684;
  cov = max(cov, hcLines(fb, 0.24 * sstep(0.42, 1.0, T), upp, 0.3));
  cov = max(cov, 0.85 * sstep(0.09, 0.13, s.around));   // the floor of each sulcus, cut as one line
  gCreaseId = step(0.035, s.around);              // and a fine line where each gyrus turns into its sulcus
  vec3 col = mix(paper, ink, clamp(cov, 0.0, 1.0));
  // the colourist's washes over the print: madder rose over the whole brain, unevenly and deeper in the shade;
  // yellow ochre laid loosely into the depths, its pigment gathered at the drying edge
  float n2 = fbm2(c * 0.09 + 31.0 + s.seed), n3 = fbm2(c * 0.07 + 17.0 + s.seed);
  float ra = 0.5 + 0.6 * sstep(0.15, 0.75, T) + 0.35 * (n3 - 0.5);
  float ov = T + 0.35 * (n2 - 0.5);
  float ochre = sstep(0.38, 0.42, ov), ochreEdge = ochre * (1.0 - sstep(0.42, 0.52, ov));
  float oa = ochre * (0.8 + 0.4 * (n3 - 0.5)) + 0.5 * ochreEdge;
  return col * pow(${L('#f3c1c1')}, vec3(ra)) * pow(${L('#ebd08c')}, vec3(oa));
}`;

const handcoloured = makeStyle({
  id: 'handcoloured',
  label: 'hand-coloured plate',
  technique: 'Hand-coloured engraved plate of an anatomical atlas around 1800: fine burin lines edge every gyrus, arch over it in the shade and cross in lozenges where it is deepest; the colourist then laid loose watercolour washes of madder rose and yellow ochre, a little off the engraved outline.',
  glsl: HANDCOLOURED,
  ink: { color: rgb('#2b1d17'), color2: rgb('#2b1d17'), width: 1.2, opacity: 0.95, softness: 0.4, crease: 0.8, creaseAll: true, misregister: [1.6, -1.1] },
});

// ---------------------------------------------------------------- cameo
const CAMEO = SOLID + /* glsl */ `
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s), wrap = brainWrap(s);
  vec3 P = hPos(s);
  // the white layer of the shell is left standing on the crowns; the carver cuts it down the walls to the ground,
  // so it thins towards the foot of each gyrus and lets the orange through
  float layer = 1.0 - clamp(sstep(-0.05, 0.03, s.around) + sstep(0.3, 0.7, rec), 0.0, 1.0);
  layer *= 1.0 - 0.9 * sstep(0.5, 0.97, brainRim(s));   // the figure's edges slope down to the ground
  // the ground: the shell's polished orange-red, lit evenly like a flat field, deeper in the depths, in faint bands
  float band = sin(dot(brainPos(), normalize(vec3(0.3, 0.8, 0.5))) * 0.9 + 2.5 * hNoise3(P * 0.07));
  vec3 g = mix(${L('#b9541f')}, ${L('#7a2c0f')}, clamp(0.8 * sstep(0.3, 1.0, rec) + 0.15 * band, 0.0, 1.0));
  g *= 0.8 + 0.3 * wrap;
  // the relief: translucent white, modelled by the light; in shade and where thin it lets the orange through
  float lam = clamp(dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0, 1.0) * (1.0 - 0.5 * rec);
  vec3 w = mix(${L('#dcae96')}, ${L('#f6e8dc')}, sstep(0.0, 0.3, lam));
  w = mix(w, ${L('#fffcf7')}, sstep(0.3, 0.8, lam));
  vec3 c = mix(g, mix(g, ${L('#f2bf9c')}, 0.75), sstep(0.0, 0.4, layer));
  c = mix(c, w, sstep(0.35, 0.85, layer));
  // polished shell
  return c + vec3(1.0, 0.95, 0.9) * (0.35 * hSpec(s, s.n, 90.0) + 0.06 * hSpec(s, s.n, 12.0)) * (1.0 - 0.6 * rec);
}`;

const cameo = makeStyle({
  id: 'cameo',
  label: 'cameo',
  technique: 'Shell cameo of Torre del Greco (19th century): the gyri left standing in relief in the pale top layer of a cornelian helmet shell, peach where carved thin and sloping down at the edges, on its polished orange-red ground cut down into the sulci.',
  glsl: CAMEO,
  ink: { color: rgb('#6e2c10'), color2: rgb('#6e2c10'), width: 1.3, opacity: 0.9, softness: 0.5 },
});

export const STYLES: ArtStyle[] = [phrenology, albumen, handcoloured, cameo];
