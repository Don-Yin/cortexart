// cortexart's own brain styles, theme: craft. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/** GLSL shared by the craft styles: solid noise, lines and tiles fixed to the brain, and the fold depth. */
const CRAFT = /* glsl */ `
vec3 kHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float kGrad(vec3 i, vec3 f, vec3 o){ return dot(kHash33(i + o) * 2.0 - 1.0, f - o); }
float kNoise3(vec3 p){   // gradient noise, about -0.8 .. 0.8
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(kGrad(i, f, vec3(0.0, 0.0, 0.0)), kGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(kGrad(i, f, vec3(0.0, 1.0, 0.0)), kGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(kGrad(i, f, vec3(0.0, 0.0, 1.0)), kGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(kGrad(i, f, vec3(0.0, 1.0, 1.0)), kGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
vec3 kPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed, shifted by the seed
const vec3 K_KEY = vec3(-0.5463, 0.6158, 0.5562);   // the soft key light of brainWrap (upper left), view space
// distance (mesh units, along the surface) from a level of the smooth field F that lies f below this point (f in
// units of F), and the pixel size px across the level line (as mDist in materials.ts)
float kDist(float f, float F, out float px){
  vec2 g = vec2(dFdx(F), dFdy(F));
  float gl = max(length(g), 1e-7);
  px = max(length(g.x * dFdx(brainPos()) + g.y * dFdy(brainPos())) / gl, 1e-5);
  return abs(f) / gl * px;
}
// coverage of a line of half-width w at (signed) distance d, box-filtered over one pixel of size px
float kCover(float d, float w, float px){ return clamp((min(d + 0.5 * px, w) - max(d - 0.5 * px, -w)) / px, 0.0, 1.0); }
// fold depth: 0 on gyral crowns .. 1 on sulcal floors, from mean curvature; sulcal depth deepens it inside sulci
float kDepth(Surface s){
  float c = sstep(-0.09, 0.10, s.around);
  return clamp(0.85 * c + 0.25 * sstep(0.2, 1.8, s.phys.w) * sstep(-0.03, 0.05, s.around), 0.0, 1.0);
}
// a brain-space vector t at this point, turned into view space: the screen derivatives of the normal are the same
// vectors seen in both spaces, so with the normal they fix the rotation (lighting stays with the view, as brainWrap)
vec3 kToView(Surface s, vec3 t){
  vec3 N = normalize(s.on), ox = dFdx(N), oy = dFdy(N), vx = dFdx(s.n), vy = dFdy(s.n);
  bool useX = dot(ox, ox) >= dot(oy, oy);
  vec3 o1 = useX ? ox : oy, v1 = useX ? vx : vy;
  if (dot(o1, o1) < 1e-14) return s.n * dot(t, N);
  o1 = normalize(o1); v1 = normalize(v1);
  return dot(t, o1) * v1 + dot(t, cross(N, o1)) * cross(s.n, v1) + dot(t, N) * s.n;
}
// tiles: 3D Voronoi cells of a jittered grid of size c, cut by the surface; returns the distance to the cell's border
// (mesh units) and the cell's id
float kTiles(vec3 P, float c, float jit, out vec3 id){
  vec3 ip = floor(P / c), best = vec3(0.0);
  float d1 = 1e9, edge = 1e9;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 q = ip + vec3(float(x), float(y), float(z)), o = (q + 0.5 + jit * (kHash33(q) - 0.5)) * c;
    float d = dot(P - o, P - o);
    if (d < d1) { d1 = d; best = o; id = q; }
  }
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 q = ip + vec3(float(x), float(y), float(z)), o = (q + 0.5 + jit * (kHash33(q) - 0.5)) * c;
    if (dot(o - best, o - best) < 1e-8) continue;
    edge = min(edge, -dot(P - 0.5 * (best + o), normalize(o - best)));
  }
  return edge;
}
`;

// ---------------------------------------------------------------- knit
const knit = makeStyle({
  id: 'knit', label: 'knit',
  technique: "Norwegian sweater knitted round the brain like a hat: red and cream wool stockinette in bands of diamonds and scattered 'lice' stitches, every row dipping into each sulcus so the bands bend with the folds, each stitch a plump shaded strand of yarn, the folds in deep shadow.",
  glsl: CRAFT + /* glsl */ `
// one stockinette stitch: a across the wale (-0.5 .. 0.5, the V's axis at 0), b down it (-0.5 .. 0.5, the V points to
// +b). Two plump legs lean in to meet at the foot of the V and interlock with the legs of the rows above and below.
// Returns (height 0..1 of the yarn, its slope along a, its slope along b, the row offset of the stitch it belongs to).
vec4 kStitch(float a, float b){
  vec2 ax = vec2(-0.3045, 0.9525);                        // leg axis: from the top outwards to the foot inwards
  vec4 best = vec4(0.0);
  for (int k = -1; k <= 1; k++) {
    vec2 d = vec2(abs(a) - 0.21, b - float(k));
    float al = dot(d, ax) / 0.62, ac = (d.x * ax.y - d.y * ax.x) / 0.19;
    float hgt = sqrt(max(1.0 - al * al - ac * ac, 0.0));
    if (hgt > best.x) {
      vec2 g = -(al / 0.62 * ax + ac / 0.19 * vec2(ax.y, -ax.x)) / max(hgt, 0.2);
      best = vec4(hgt, g.x * sign(a), g.y, float(k));
    }
  }
  return best;
}
// the colourwork chart, 1 where stitch (column i, row j) is cream, 0 on the red ground; repeats every 10 stitches and
// 24 rows: a cream row, a band of diamonds with a dot in each, a cream row, a field of lice (single cream stitches)
float kChart(float i, float j){
  float jj = mod(j, 24.0), x = mod(i, 10.0), dx = abs(x - 5.0), y = abs(jj - 6.0);
  if (jj < 0.5 || abs(jj - 12.0) < 0.5) return 1.0;
  if (jj > 1.5 && jj < 10.5) return (abs(dx + y - 4.0) < 0.5 || dx + y < 1.5) ? 1.0 : 0.0;
  float r = mod(jj, 4.0);
  return jj > 12.5 && ((x < 0.5 && abs(r - 1.0) < 0.5) || (abs(x - 5.0) < 0.5 && abs(r - 3.0) < 0.5)) ? 1.0 : 0.0;
}
vec3 shadeSurface(Surface s){
  vec3 P = kPos(s), Q = brainPos(), N = normalize(s.on);
  // worked in the round, as a hat: wales run with longitude about the brain's vertical axis and courses with latitude
  // (on a sphere squashed to the brain's proportions); every course dips into the sulci, the fabric drawn into the folds
  float lat = atan(Q.z, length(Q.xy * vec2(1.0, 0.82))), lon = atan(Q.y * 0.82, -Q.x);
  float b = -lat * 28.0 / 0.82 + 2.2 * kDepth(s);
  // 160 stitches round (whole repeats of the chart: no seam), halved in a decrease round wherever the round has shrunk
  // to half its length towards the crown; the round of each row is decided at the row's middle
  float n = 160.0 / exp2(clamp(floor(-log2(max(cos(lat + (fract(b) - 0.5) * 0.82 / 28.0), 1e-3))), 0.0, 3.0));
  float a = lon / 6.2831853 * n;
  float fa = min(fwidth(a), fwidth(atan(-Q.y * 0.82, Q.x) / 6.2831853 * n));   // the same, away from atan's cut
  vec4 st = kStitch(fract(a) - 0.5, fract(b) - 0.5);
  float small = sstep(0.25, 0.5, max(fa, fwidth(b)));    // stitches under ~3 px: plain wool of the chart's mean colour
  st.xyz = mix(st.xyz, vec3(0.55, 0.0, 0.0), small);
  float cream = mix(kChart(floor(a), floor(b) + st.w), 0.12, small);
  // the yarn: its slope tilts the normal, fuzz frays the strands' edges, a few fibres of other shades: heather
  vec3 east = vec3(sin(lon), cos(lon) / 0.82, 0.0);
  east = normalize(east - N * dot(N, east));
  float lam = clamp(dot(kToView(s, normalize(N - 0.45 * (st.y * east + st.z * cross(N, east)))), K_KEY) * 0.6 + 0.45, 0.0, 1.0);
  float hgt = clamp(st.x + 0.18 * (kNoise3(P * 6.0) * 0.5 + kNoise3(P * 13.0) * 0.25), 0.0, 1.0);
  float hz = kNoise3(P * 7.0 + 9.0);
  vec3 red = mix(${L('#9c1c27')}, ${L('#c0303a')}, sstep(-0.3, 0.35, kNoise3(P * 1.7 + 5.0)));
  red = mix(red, ${L('#e0606a')}, sstep(0.4, 0.75, hz) * 0.4);
  vec3 white = mix(${L('#efe3c8')}, ${L('#f8f1e2')}, sstep(-0.3, 0.35, kNoise3(P * 2.1 + 3.0)));
  white = mix(white, ${L('#c9b28e')}, sstep(0.4, 0.75, -hz) * 0.4);
  vec3 c = mix(red, white, cream) * mix(0.18, 0.55 + 0.6 * lam, sstep(0.0, 0.45, hgt));
  return c * (0.06 + 1.25 * brainWrap(s) * (1.0 - 0.92 * brainRecess(s))) * (1.0 - 0.6 * kDepth(s));
}`,
  ink: { color: rgb('#3a0a10'), color2: rgb('#4a1016'), width: 1.3, opacity: 0.7, softness: 1.2 },
});

// ---------------------------------------------------------------- embroidery
const embroidery = makeStyle({
  id: 'embroidery', label: 'embroidery',
  technique: 'Silk embroidery on linen: rose satin stitch laid thread by thread down the walls of every gyrus, its sheen running along the threads, the bare linen left in the sulci and edged with a wine-red chain stitch.',
  glsl: CRAFT + /* glsl */ `
// the flow of the folds, without derivatives: A runs across the folds, down the gyral walls, T along them. On the
// walls A is where the surface tilts away from the brain's envelope (an ellipsoid of its size); on the flat of crowns
// and floors, where that tilt fades, it turns smoothly to a fixed front-back direction (orientations blended as
// double angles).
void kFlow(vec3 P, vec3 N, out vec3 A, out vec3 T){
  vec3 up = normalize(P / vec3(841.0, 1296.0, 961.0));   // envelope normal: ellipsoid with semi-axes 29, 36, 31 units
  vec3 a = N * dot(N, up) - up;                           // down the slope, in the tangent plane
  float tilt = length(a);
  vec3 Ah = tilt > 1e-6 ? a / tilt : normalize(cross(N, vec3(0.3, 0.8, 0.5)));
  vec3 Th = cross(N, Ah);
  vec3 g = vec3(0.0, 1.0, 0.0) - N * N.y;
  vec2 gd = vec2(dot(g, Ah), dot(g, Th));
  vec2 v = tilt * tilt * vec2(1.0, 0.0) + 0.012 * vec2(gd.x * gd.x - gd.y * gd.y, 2.0 * gd.x * gd.y);
  float th = 0.5 * atan(v.y, v.x);
  A = cos(th) * Ah + sin(th) * Th;
  T = cross(N, A);
}
// phasor noise (Tricard et al. 2019) in brain space: the phase of a sum of complex Gabor kernels on a jittered 3D grid
// (cell c, two kernels per cell), all with this point's frequency vector f * d: stripes of even contrast that follow d
// with no parametrisation, forking or ending where kernels cancel
float kPhasor(vec3 P, vec3 d, float f, float cell){
  vec3 ip = floor(P / cell);
  vec2 sum = vec2(0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = ip + vec3(float(x), float(y), float(z));
    for (int k = 0; k < 2; k++) {
      vec3 o = P - (id + kHash33(id + float(k) * 71.3)) * cell;
      float r2 = dot(o, o) / (cell * cell);
      if (r2 >= 1.0) continue;
      float ph = 6.2831853 * f * dot(d, o);
      sum += (1.0 - r2) * (1.0 - r2) * exp(-2.0 * r2) * vec2(cos(ph), sin(ph));
    }
  }
  return atan(sum.y, sum.x);
}
vec3 shadeSurface(Surface s){
  vec3 P = kPos(s), Q = brainPos(), N = normalize(s.on), A, T, id;
  kFlow(Q, N, A, T);
  float h = kDepth(s), rec = brainRecess(s), wrap = brainWrap(s), px, pe;
  // satin: silk threads laid side by side down the walls of each gyrus, each a rounded strand; threads finer than about
  // two pixels merge into their mean; the sheen of silk runs along the threads (an anisotropic highlight)
  float a = kPhasor(P, T, 2.4, 2.0) / 6.2831853;
  float prof = cos(3.14159265 * a);
  prof = mix(prof, 0.64, sstep(0.3, 0.6, 2.4 * length(vec2(dot(T, dFdx(Q)), dot(T, dFdy(Q))))));
  vec3 nv = normalize(s.n * (0.5 + prof) + kToView(s, T * (-sin(3.14159265 * a)) * 0.45));
  float th = dot(normalize(kToView(s, A)), normalize(K_KEY + s.v));
  float sheen = pow(sqrt(max(1.0 - th * th, 0.0)), 40.0);
  float lam = clamp(dot(nv, K_KEY) * 0.55 + 0.5, 0.0, 1.0);
  vec3 silk = mix(${L('#f4aeb0')}, ${L('#d0606f')}, sstep(0.15, 0.55, h));
  vec3 c = silk * (0.3 + 0.75 * lam) * (0.55 + 0.45 * prof);
  c += ${L('#fff4e6')} * sheen * 0.6 * (0.4 + 0.6 * prof) * (1.0 - rec);
  c *= 0.4 + 0.75 * wrap * (1.0 - 0.6 * rec);
  // the satin stops at the fold depth HC; beyond it the linen shows (its weave fades out where it would shimmer)
  const float HC = 0.56, W = 0.28;
  vec3 linen = ${L('#e8c7a2')} * (0.3 + 0.6 * wrap) * (1.0 - 0.5 * rec);
  float weave = (1.0 - sstep(0.2, 0.45, 4.0 * length(fwidth(Q.xz)))) * sin(25.1327 * Q.x) * sin(25.1327 * Q.z);
  linen *= 0.92 + 0.1 * weave;
  float dL = kDist(h - HC, h, px);
  c = mix(c, linen, sstep(-0.5, 0.5, (h - HC) / max(fwidth(h), 1e-5)));
  // chain stitch over the satin's edge: a band of half-width W cut into links by tiles; each link a loop of thread
  // round a dark eye
  float edge = kTiles(P, 0.95, 0.5, id);
  float dE = kDist(edge, edge, pe);
  float inBand = 1.0 - sstep(W - 0.5 * px, W + 0.5 * px, dL);
  float dOut = min(W - dL, dE);                           // to the link's outline
  float tt = (dOut - 0.1) / 0.08;
  float thread = inBand * kCover(dOut - 0.1, 0.08, pe);
  float eye = inBand * sstep(0.185 - 0.5 * pe, 0.185 + 0.5 * pe, dOut);
  vec3 wine = ${L('#5b1a2a')} * (0.45 + 0.7 * wrap) * (0.6 + 0.5 * sqrt(max(1.0 - tt * tt, 0.0)));
  c = mix(c, linen * 0.3, eye);
  return mix(c, wine, thread);
}`,
  ink: { color: rgb('#4a1222'), color2: rgb('#5b1a2a'), width: 1.2, opacity: 0.8, softness: 0.6 },
});

// ---------------------------------------------------------------- mosaic
const mosaic = makeStyle({
  id: 'mosaic', label: 'mosaic',
  technique: 'Roman floor mosaic (opus vermiculatum): cream marble tesserae on the gyral crowns, rows of ochre, terracotta and dark red stone laid along every sulcus and black in its depth, each tile set at its own slight tilt in grey grout.',
  glsl: CRAFT + /* glsl */ `
vec3 tessera(float b, float r){   // stone by row: 0 crown .. 4 sulcal floor; r: this tile's random value
  vec3 c = mix(mix(${L('#f1e7d2')}, ${L('#e5d6b8')}, sstep(0.2, 0.8, r)), ${L('#d9c09a')}, step(0.86, r));
  c = mix(c, mix(${L('#dca54a')}, ${L('#c78f37')}, r), step(0.5, b));
  c = mix(c, mix(${L('#bb5832')}, ${L('#a2482a')}, r), step(1.5, b));
  c = mix(c, mix(${L('#742c20')}, ${L('#5e2419')}, r), step(2.5, b));
  return mix(c, mix(${L('#262120')}, ${L('#3a312c')}, r), step(3.5, b));
}
vec3 shadeSurface(Surface s){
  vec3 P = kPos(s), id;
  float px, px2;
  // the stone follows the folds: cream on the most convex crowns, rows of ochre, terracotta and dark red down each
  // shoulder, black in the sulcus; each tessera shifts its row border a little, so the rows interlock tile by tile
  float H = 4.0 * clamp((s.around + 0.068) / 0.095, 0.0, 1.0) + 1.5 * sstep(0.3, 0.9, brainRecess(s));
  float edge = kTiles(P, 1.05, 0.6, id);
  float Ht = H + 0.55 * (kHash33(id * 1.31).z - 0.5);
  float band = clamp(floor(Ht), 0.0, 4.0);
  float dRow = kDist(fract(Ht + 0.5) - 0.5, H, px);       // to the row border cut through this tessera
  float grout = max(kCover(dRow, 0.07, px) * step(0.5, Ht) * step(Ht, 4.5), kCover(kDist(edge, edge, px2), 0.07, px2));
  // each tessera a little tilted, so it catches the light on its own
  vec3 r = kHash33(id * 1.31 + band * 17.0);
  vec3 nv = normalize(s.n + kToView(s, (r - 0.5) * 0.35));
  float lam = clamp(dot(nv, K_KEY) * 0.55 + 0.55, 0.0, 1.2);
  float rec = brainRecess(s);
  vec3 c = tessera(band, r.x) * (0.92 + 0.16 * r.y) * (0.4 + 0.75 * lam * (1.0 - 0.55 * rec));
  c += vec3(0.35) * pow(max(dot(nv, normalize(K_KEY + s.v)), 0.0), 60.0) * (1.0 - rec);
  vec3 mortar = ${L('#ada392')} * (0.3 + 0.6 * brainWrap(s) * (1.0 - 0.7 * rec));
  return mix(c, mortar, grout);
}`,
  ink: { color: rgb('#2a2220'), color2: rgb('#3a2e28'), width: 1.6, opacity: 0.85, softness: 0.5 },
});

// ---------------------------------------------------------------- papercut
const papercut = makeStyle({
  id: 'papercut', label: 'papercut',
  technique: 'Layered cut paper: flat sheets from pale yellow through orange and red to magenta stacked on every gyrus, each cut a little wider down its shoulders, so the deepest sheet lines the sulci; every cut edge casts a soft shadow away from the light.',
  glsl: CRAFT + /* glsl */ `
vec3 sheet(float k){   // paper colour of layer k: 0 the top (gyral crowns) .. 5 the bottom (sulcal floors)
  vec3 c = ${L('#fff1c9')};
  c = mix(c, ${L('#ffd27a')}, step(0.5, k));
  c = mix(c, ${L('#ffa552')}, step(1.5, k));
  c = mix(c, ${L('#f6693f')}, step(2.5, k));
  c = mix(c, ${L('#d43a50')}, step(3.5, k));
  return mix(c, ${L('#8e2150')}, step(4.5, k));
}
vec3 shadeSurface(Surface s){
  vec3 P = kPos(s);
  // layers stacked on each gyrus: the most convex crowns on top, each sheet cut a little wider down the shoulders
  float H = 5.0 * clamp((s.around + 0.08) / 0.115, 0.0, 1.0) + 1.5 * sstep(0.3, 0.9, brainRecess(s));
  H = clamp(H + 0.12 * kNoise3(P * 0.5), 0.0, 5.0);
  float fw = max(fwidth(H), 1e-5);
  float b = floor(H + 0.5), k = floor(H);
  vec3 c = mix(sheet(b - 1.0), sheet(b), sstep(-0.5, 0.5, (H - b) / fw));
  // drop shadow of the sheet above, cast away from the light (upper left), with a short contact shadow all round
  float px;
  float d = kDist(H - k, H, px);
  vec2 g = vec2(dFdx(H), dFdy(H));
  float toward = dot(-g / max(length(g), 1e-6), normalize(K_KEY.xy));
  float shadow = (1.0 - sstep(0.0, 0.15 + 1.1 * max(toward, 0.0), d)) * step(0.5, k);
  c *= 1.0 - 0.62 * shadow;
  // the cut edge of this sheet catches the light where it faces it
  float d2 = kDist(k + 1.0 - H, H, px);
  c = mix(c, c * 1.35 + 0.04, (1.0 - sstep(0.0, 1.5 * px, d2)) * max(-toward, 0.0) * step(H, 4.9));
  // paper is flat: the brain's light only faintly, and a slight fibre
  return c * (0.8 + 0.28 * brainWrap(s)) * (1.0 + 0.05 * kNoise3(P * 4.0));
}`,
  ink: { color: rgb('#5a1a2e'), color2: rgb('#5a1a2e'), width: 0.8, opacity: 0.6, softness: 0.4 },
});

export const STYLES: ArtStyle[] = [knit, embroidery, mosaic, papercut];
