// cortexart's own brain styles, theme: sculpture. Helpers and the meaning of the surface signals: ./brain.ts.
//
// The brain as a sculpture in four materials. Each material is a solid texture that runs through the block
// (brainPos(), so the carving cuts through grog, growth layers, tree rings or crystals as a real one would), lit by
// one studio light from the upper left, as the other styles; the folds darken with mean curvature and recess.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/** Shared GLSL: solid noise fixed to the brain, the pixel size, the studio light and the folds. 1 unit = 2.5 mm. */
const SCULPT = /* glsl */ `
vec3 scHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float scGrad(vec3 i, vec3 f, vec3 o){ return dot(scHash33(i + o) * 2.0 - 1.0, f - o); }
float scNoise(vec3 p){   // gradient noise, about -0.8 .. 0.8
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(scGrad(i, f, vec3(0.0, 0.0, 0.0)), scGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(scGrad(i, f, vec3(0.0, 1.0, 0.0)), scGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(scGrad(i, f, vec3(0.0, 0.0, 1.0)), scGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(scGrad(i, f, vec3(0.0, 1.0, 1.0)), scGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
float scFbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * scNoise(p); p = p * 2.03 + vec3(13.7, 7.1, 3.3); a *= 0.5; } return s; }
vec3 scPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed position, shifted by the seed
// mesh units per pixel of the picture being drawn (larger where the surface turns away): detail finer than a few
// pixels fades out instead of flickering
float scUpp(){ vec3 P = brainPos(); return max(max(length(dFdx(P)), length(dFdy(P))), 1e-6); }
vec3 scKey(){ return normalize(vec3(-0.55, 0.62, 0.56)); }   // the studio light, upper left (as brainWrap)
float scWrap(vec3 n, float w){ return clamp((dot(n, scKey()) + w) / (1.0 + w), 0.0, 1.0); }
float scSpec(Surface s, vec3 n, float p){ return pow(max(dot(n, normalize(scKey() + s.v)), 0.0), p); }
// 0 on the gyral crowns .. 1 deep in a sulcus: curvature marks every sulcal floor, recess the deep clefts
float scFold(Surface s){ return clamp(0.6 * sstep(-0.02, 0.11, s.around) + 0.75 * brainRecess(s), 0.0, 1.0); }
`;

// ---------------------------------------------------------------- terracotta
const TERRACOTTA = SCULPT + /* glsl */ `
// gradient noise with its gradient (after Inigo Quilez): (value, d/dx, d/dy, d/dz), for relief
vec4 tcNoiseD(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec3 ga = scHash33(i) * 2.0 - 1.0, gb = scHash33(i + vec3(1.0, 0.0, 0.0)) * 2.0 - 1.0;
  vec3 gc = scHash33(i + vec3(0.0, 1.0, 0.0)) * 2.0 - 1.0, gd = scHash33(i + vec3(1.0, 1.0, 0.0)) * 2.0 - 1.0;
  vec3 ge = scHash33(i + vec3(0.0, 0.0, 1.0)) * 2.0 - 1.0, gf = scHash33(i + vec3(1.0, 0.0, 1.0)) * 2.0 - 1.0;
  vec3 gg = scHash33(i + vec3(0.0, 1.0, 1.0)) * 2.0 - 1.0, gh = scHash33(i + vec3(1.0, 1.0, 1.0)) * 2.0 - 1.0;
  float va = dot(ga, f), vb = dot(gb, f - vec3(1.0, 0.0, 0.0)), vc = dot(gc, f - vec3(0.0, 1.0, 0.0));
  float vd = dot(gd, f - vec3(1.0, 1.0, 0.0)), ve = dot(ge, f - vec3(0.0, 0.0, 1.0)), vf = dot(gf, f - vec3(1.0, 0.0, 1.0));
  float vg = dot(gg, f - vec3(0.0, 1.0, 1.0)), vh = dot(gh, f - vec3(1.0, 1.0, 1.0));
  float v = va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * (va - vb - vc + vd)
          + u.y * u.z * (va - vc - ve + vg) + u.z * u.x * (va - vb - ve + vf) + u.x * u.y * u.z * (-va + vb + vc - vd + ve - vf - vg + vh);
  vec3 d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd)
         + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
         + du * (vec3(vb - va, vc - va, ve - va) + u.yzx * vec3(va - vb - vc + vd, va - vc - ve + vg, va - vb - ve + vf)
                 + u.zxy * vec3(va - vb - ve + vf, va - vb - vc + vd, va - vc - ve + vg) + u.yzx * u.zxy * (-va + vb + vc - vd + ve - vf - vg + vh));
  return vec4(v, d);
}
uniform mat3 normalMatrix;   // three.js: object -> view directions (MolArt's G-buffer vertex stage declares it too)
// the view normal tilted by a relief whose height has object-space gradient g (height per mesh unit)
vec3 tcTilt(Surface s, vec3 g){
  vec3 t = normalMatrix * (g - s.on * dot(g, s.on));
  return normalize(s.n - t / max(length(normalMatrix * s.on), 1e-6));
}
// the modeller's toothed rib: strokes in patches (cells of a 3D grid) that cut through one another, each leaving
// rounded grooves across its direction a, spaced by its own tool; grooves closer than a few pixels fade out.
// Returns the gradient of the groove height (object space).
vec3 tcRake(vec3 P, vec3 n, float upp){
  const float C = 3.5;
  vec3 ci = floor(P / C), g = vec3(0.0);
  float best = -1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = ci + vec3(float(x), float(y), float(z));
    vec3 h = scHash33(id + 0.37);
    vec3 q = P - (id + 0.2 + 0.6 * h) * C;
    vec3 a = normalize(scHash33(id * 1.31 + 7.7) - 0.5);
    float u = dot(q, a);
    vec3 side = q - a * u;
    float e = u * u / 2.6 + dot(side, side) / 18.0;   // a stroke about 3 units wide and 8 long
    if (e < 1.0 && h.z > best) {
      best = h.z;
      float sp = 0.55 + 0.4 * h.x;
      float tooth = hash11(floor(u / sp + 0.5) * 7.13 + dot(id, vec3(1.0, 57.0, 113.0)));
      float depth = 0.06 * sp * (0.5 + tooth) * sstep(1.0, 0.6, e) * sstep(0.25, 0.6, length(a - n * dot(a, n)))
                  * (1.0 - sstep(0.06, 0.1, upp / sp));
      g = -depth * 6.2831853 / sp * sin(6.2831853 * u / sp) * a;
    }
  }
  return g;
}
vec3 shadeSurface(Surface s){
  vec3 P = scPos(s);
  float rec = brainRecess(s), fold = scFold(s), upp = scUpp();
  // relief: the hand's uneven modelling, and the rib's grooves
  vec3 g = 0.24 * 0.32 * tcNoiseD(P * 0.32).yzw + 0.05 * 1.1 * tcNoiseD(P * 1.1 + 4.0).yzw;
  g += tcRake(P, s.on, upp) * (1.0 - 0.6 * rec);
  vec3 n = tcTilt(s, g);
  // matte clay: one soft light, deep red-brown shade in the folds
  float lit = clamp(scWrap(n, 0.7) * (1.0 - 0.85 * fold), 0.0, 1.0);
  vec3 c = mix(${L('#330f07')}, ${L('#742a13')}, sstep(0.0, 0.22, lit));
  c = mix(c, ${L('#a94d28')}, sstep(0.15, 0.48, lit));
  c = mix(c, ${L('#c96d3e')}, sstep(0.44, 0.78, lit));
  c = mix(c, ${L('#dc9366')}, sstep(0.76, 1.0, lit) * 0.7);
  // the firing: soft smoky blushes where the kiln starved the clay of air, a warmer flush where it burned clean
  float smoke = scFbm(P * 0.035 + 3.0);
  c = mix(c, c * mix(${L('#9a8076')}, ${L('#6a5148')}, sstep(0.25, 0.55, smoke)), sstep(0.1, 0.5, smoke) * 0.55);
  c *= mix(vec3(1.0), vec3(1.1, 1.03, 0.92), sstep(0.1, 0.5, scFbm(P * 0.06 + 11.0)));
  // the clay body: fine grain and specks of grog, dark and pale
  c *= 1.0 + 0.10 * scNoise(P * 2.6);
  vec3 cell = floor(P / 0.5), hh = scHash33(cell + 19.0);
  float dg = length(P - (cell + 0.25 + 0.5 * scHash33(cell * 1.7 + 3.0)) * 0.5);
  float speck = (1.0 - sstep(0.05, 0.1, dg)) * sstep(0.04, 0.025, upp);
  c = mix(c, hh.y > 0.5 ? c * 0.45 : min(c * 1.6, vec3(1.0)), speck * step(hh.x, 0.4));
  // dry and dusty: the clay turns paler, not brighter, where it turns away
  return mix(c, c * 0.6 + ${L('#e0b293')} * 0.35, brainRim(s) * brainRim(s) * 0.35 * (1.0 - rec));
}`;

// ---------------------------------------------------------------- oak
const OAK = SCULPT + /* glsl */ `
// cover of lines at the integers of f, half-width w (in periods), box-filtered over the pixel and faded to their
// mean cover where they lie closer than about 10 pixels of the (supersampled) picture: no moire in small pictures
float okLines(float f, float w){
  float fw = max(fwidth(f), 1e-5);
  float d = abs(fract(f + 0.5) - 0.5);
  float cov = clamp((min(d + 0.5 * fw, w) - max(d - 0.5 * fw, -w)) / fw, 0.0, 1.0);
  return mix(cov, 2.0 * w, sstep(0.09, 0.14, fw));
}
vec3 shadeSurface(Surface s){
  vec3 B = brainPos(), P = scPos(s);
  float fold = scFold(s), fine = 1.0 - sstep(0.04, 0.07, scUpp());
  // the log stands upright (leaning a little forward) and its pith lies in front of the block, as when a carver
  // works from half a log: the growth rings cross the block as curved sheets, upright stripes on the sides that
  // open into ovals where a bulge of the carving cuts through them
  vec3 T = normalize(vec3(0.0, 0.2, 1.0)), E1 = normalize(cross(T, vec3(0.0, 1.0, 0.0))), E2 = cross(T, E1);
  vec3 Q = B - vec3(6.0, 40.0, 0.0);
  float along = dot(Q, T);
  vec3 W = vec3(dot(Q, E1), dot(Q, E2), along * 0.3);   // grain coordinates, stretched along the axis
  float rr = length(Q - T * along) + 3.5 * scFbm(W * 0.035 + 2.0) + 0.5 * scNoise(W * 0.2 + 7.0);
  rr += 1.0 * scNoise(vec3(rr * 0.25, 1.3, 2.7));   // the years differ in width
  float ring = rr / 3.0, t = fract(ring), yr = hash11(floor(ring) * 3.7 + 1.0);
  // each year: earlywood, a band of large pores that starts sharply at the ring and fades into the latewood,
  // which darkens a little towards the next ring; each year has its own tone
  float early = max(okLines(ring - 0.05, 0.05), (1.0 - sstep(0.05, 0.3, t)) * okLines(ring - 0.22, 0.22));
  vec3 wood = mix(${L('#dba868')}, ${L('#c3904f')}, sstep(0.3, 1.0, t)) * (0.92 + 0.16 * yr);
  wood *= 1.0 + 0.14 * scNoise(vec3(W.x * 0.2, rr * 0.4, W.z * 0.1) + 3.0);              // broad streaks along the grain
  wood *= 1.0 - 0.12 * fine * scNoise(vec3(W.x * 2.5, rr * 2.5, along * 0.15) + 5.0);  // and the fibres
  float pores = sstep(0.05, 0.3, scNoise(vec3(W.x * 4.0, rr * 4.0, along * 0.5)));
  wood = mix(wood, mix(${L('#93602f')}, ${L('#52321a')}, mix(0.35, pores, fine)), early * (0.45 + 0.35 * yr));
  // light: waxed wood, the folds dark with old wax and dust, the crowns rubbed to a satin sheen
  float lit = clamp(scWrap(s.n, 0.6) * (1.0 - 0.9 * fold), 0.0, 1.0);
  vec3 c = wood * (0.14 + 1.08 * lit);
  c = mix(c, ${L('#22120a')}, sstep(0.35, 0.9, fold) * 0.8);
  return c + ${L('#fff0d6')} * (0.05 * scSpec(s, s.n, 10.0) + 0.14 * scSpec(s, s.n, 40.0)) * (1.0 - fold);
}`;

// ---------------------------------------------------------------- granite
const GRANITE = SCULPT + /* glsl */ `
// crystals: the cells of a 3D Voronoi diagram; returns the nearest cell, the second nearest in id2, and the gap
// f2 - f1 between their distances (0 on the boundary)
vec3 grCells(vec3 p, out vec3 id2, out float gap){
  vec3 i = floor(p), f = fract(p), id1 = i;
  float d1 = 9.0, d2 = 9.0;
  id2 = i;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 d = o + 0.1 + 0.8 * scHash33(i + o) - f;
    float dd = dot(d, d);
    if (dd < d1) { d2 = d1; id2 = id1; d1 = dd; id1 = i + o; }
    else if (dd < d2) { d2 = dd; id2 = i + o; }
  }
  gap = sqrt(d2) - sqrt(d1);
  return id1;
}
// one grain of the stone: mostly pink feldspar, then smoky glassy quartz, milky plagioclase and a little black biotite
vec3 grGrain(vec3 id, vec3 P){
  vec3 h = scHash33(id * 1.9 + 41.0);
  vec3 c = h.x < 0.56 ? mix(${L('#bf8576')}, ${L('#d7a391')}, h.z)
         : h.x < 0.83 ? ${L('#858080')} * (0.7 + 0.45 * sstep(-0.3, 0.3, scNoise(P * 1.6 + h * 7.0)))
         : h.x < 0.95 ? ${L('#dfd8ce')} : ${L('#2b2624')};
  return c * (0.92 + 0.16 * h.y);
}
// a big feldspar crystal in some cells of a grid of 3.2 units: a twinned block, zoned paler at its rim; returns its
// cover (0 outside) and its colour
float grPheno(vec3 P, out vec3 col){
  const float C = 3.2;
  vec3 id = floor(P / C), h = scHash33(id + 61.0);
  vec3 d = P - (id + 0.4 + 0.2 * h) * C;
  vec3 e1 = normalize(scHash33(id * 1.3 + 2.0) - 0.5), e2 = normalize(cross(e1, scHash33(id * 2.7 + 5.0) - 0.5)), e3 = cross(e1, e2);
  vec3 b = abs(vec3(dot(d, e1), dot(d, e2), dot(d, e3))) / vec3(1.3, 0.85, 0.7);
  float k = max(b.x, max(b.y, b.z)), fw = min(fwidth(k), 0.3);
  col = mix(${L('#c27f6c')}, ${L('#d6998a')}, h.y) * (1.0 + 0.06 * sign(dot(d, e2))) * mix(1.0, 1.1, sstep(0.75, 0.95, k));
  col *= 1.0 + 0.08 * scNoise(P * 1.2 + h * 9.0);
  return (1.0 - sstep(1.0 - fw, 1.0 + fw, k)) * step(h.z, 0.5);
}
// a rectangular soft box seen in direction r: centre c, half-size hs (tangent of the half angles), soft edge
float grBox(vec3 r, vec3 c, vec3 up, vec2 hs, float soft){
  float k = dot(r, c);
  vec3 x = normalize(cross(up, c)), y = cross(c, x);
  vec2 e = abs(vec2(dot(r, x), dot(r, y)) / max(k, 1e-3)) - hs;
  return step(0.0, k) * (1.0 - sstep(-soft, soft, e.x)) * (1.0 - sstep(-soft, soft, e.y));
}
vec3 shadeSurface(Surface s){
  vec3 P = scPos(s);
  float fold = scFold(s), upp = scUpp();
  // the grains (cells of 1.0 units, made irregular by a warp, anti-aliased at their borders), and big feldspar
  // crystals set among them
  vec3 Pw = P + 0.4 * vec3(scNoise(P * 0.8), scNoise(P * 0.8 + 5.0), scNoise(P * 0.8 + 9.0));
  vec3 g2; float gg;
  vec3 g1 = grCells(Pw, g2, gg);
  vec3 stone = mix(grGrain(g2, P), grGrain(g1, P), 0.5 + 0.5 * sstep(0.0, 1.0, gg / max(fwidth(gg), 1e-5)));
  vec3 pc;
  float pheno = grPheno(P, pc);
  stone = mix(stone, pc, pheno);
  // flakes of black mica, gathered in clusters
  vec3 cell = floor(P / 0.6), hh = scHash33(cell + 23.0);
  float fl = length((P - (cell + 0.3 + 0.4 * scHash33(cell * 1.3 + 5.0)) * 0.6) * vec3(1.0, 1.0, 1.6));
  float mica = (1.0 - sstep(0.11, 0.16, fl)) * step(hh.x, 0.2 * sstep(-0.3, 0.3, scNoise(P * 0.3))) * (1.0 - pheno);
  stone = mix(stone, ${L('#141110')}, mica * sstep(0.05, 0.03, upp) * 0.85);
  stone = mix(stone, ${L('#b0938a')}, 0.25);   // seen from a step back, the grains blend
  // polished: the colours deepen, the light falls off fast into the folds
  float lit = clamp(scWrap(s.n, 0.5) * (1.0 - 0.92 * fold), 0.0, 1.0);
  vec3 c = stone * (0.05 + 1.0 * lit);
  // a mirror polish (a dielectric, so weak face-on, strong at grazing): the studio's soft box upper left, a strip
  // light behind on the right, a dim ceiling; nothing reflects deep in the folds
  vec3 r = reflect(-s.v, s.n);
  float env = 6.0 * grBox(r, scKey(), vec3(0.0, 1.0, 0.0), vec2(0.38, 0.5), 0.05)
            + 2.5 * grBox(r, normalize(vec3(0.9, 0.25, -0.35)), vec3(0.0, 1.0, 0.0), vec2(0.07, 0.9), 0.03)
            + 0.18 * sstep(-0.2, 0.9, r.y) + 0.04;
  float F = 0.045 + 0.955 * pow(1.0 - clamp(dot(s.n, s.v), 0.0, 1.0), 5.0);
  return c + vec3(env * F) * pow(1.0 - fold, 2.0);
}`;

export const STYLES: ArtStyle[] = [
  makeStyle({
    id: 'terracotta', label: 'terracotta',
    technique: "Fired terracotta, as a sculptor's clay sketch: matte orange-red clay modelled by hand and raked with a toothed rib in crossing strokes, grog in the body, smoky blushes from the kiln, shading deep red-brown into the sulci.",
    glsl: TERRACOTTA,
    ink: { color: rgb('#4a1a0e'), color2: rgb('#4a1a0e'), width: 1.0, opacity: 0.6, softness: 0.7 },
  }),
  makeStyle({
    id: 'oak', label: 'oak',
    technique: 'Carved oak, as a Gothic choir-stall figure: honey wood from half a log, its growth rings running through the block as upright stripes that open into ovals over the bulges, dark porous earlywood, old wax darkening the sulci.',
    glsl: OAK,
    ink: { color: rgb('#2e1a0b'), color2: rgb('#2e1a0b'), width: 0.9, opacity: 0.6, softness: 0.7 },
  }),
  makeStyle({
    id: 'granite', label: 'granite',
    technique: 'Polished pink granite, as an Egyptian statue of Aswan stone: salmon feldspar crystals, smoky quartz, milky plagioclase and black mica cut through by the surface, under a mirror polish that reflects the studio.',
    glsl: GRANITE,
    ink: { color: rgb('#231c1a'), color2: rgb('#231c1a'), width: 0.8, opacity: 0.6, softness: 0.6 },
  }),
];
