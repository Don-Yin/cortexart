// cortexart's own brain styles, theme: metal. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/** Solid noise and anti-aliased marks fixed to the brain (as materials.ts), 3D cells and bump lighting. 1 unit = 2.5 mm. */
const SOLID = /* glsl */ `
vec3 mHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float mGrad(vec3 i, vec3 f, vec3 o){ return dot(mHash33(i + o) * 2.0 - 1.0, f - o); }
float mNoise3(vec3 p){   // gradient noise, about -0.8 .. 0.8
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(mGrad(i, f, vec3(0.0, 0.0, 0.0)), mGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(mGrad(i, f, vec3(0.0, 1.0, 0.0)), mGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(mGrad(i, f, vec3(0.0, 0.0, 1.0)), mGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(mGrad(i, f, vec3(0.0, 1.0, 1.0)), mGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
float mFbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * mNoise3(p); p = p * 2.03 + vec3(13.7, 7.1, 3.3); a *= 0.5; } return s; }
vec3 mPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed position, shifted by the seed
// coverage of a line of half-width w at distance d (same units), box-filtered over a pixel of size px
float mCover(float d, float w, float px){ return clamp((min(d + 0.5 * px, w) - max(d - 0.5 * px, -w)) / px, 0.0, 1.0); }
// highlight of the soft key light (upper left, as brainWrap) on view-space normal n
float mSpec(Surface s, vec3 n, float p){ return pow(max(dot(n, normalize(normalize(vec3(-0.55, 0.62, 0.56)) + s.v)), 0.0), p); }
// the view-space normal tilted by a height field hgt (mesh units) laid on the surface, from its screen derivatives
// (s.canvas is the picture plane, so its derivative is the size of a pixel)
vec3 mBump(Surface s, float hgt){
  float upp = max(0.5 * (fwidth(s.canvas.x) + fwidth(s.canvas.y)), 1e-5);
  vec3 g = vec3(dFdx(hgt), dFdy(hgt), 0.0) / upp;
  g -= s.n * dot(s.n, g);
  return normalize(s.n - g);
}
// 3D cells (one random point per unit cube): x distance to the nearest cell border, y, z two hashes of the nearest
// cell, w distance to its point; mr: from here to that point
vec4 mCells(vec3 p, out vec3 mr){
  vec3 i = floor(p), f = fract(p), mi = vec3(0.0);
  mr = vec3(0.0);
  float md = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z)), r = o + 0.1 + 0.8 * mHash33(i + o) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mi = i + o; }
  }
  float be = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z)), r = o + 0.1 + 0.8 * mHash33(i + o) - f;
    vec3 dr = r - mr;
    if (dot(dr, dr) > 1e-6) be = min(be, dot(0.5 * (mr + r), normalize(dr)));
  }
  vec3 h = mHash33(mi + 17.0);
  return vec4(be, h.x, h.y, sqrt(md));
}
`;

/** A photo studio around the brain, fixed to the camera: what a mirror sees along view-space direction r (x right,
 * y up, z to the viewer), each edge softened by b. A white cyclorama glows at the horizon under a dark ceiling, a thin
 * dark line marks the horizon above a lit floor; softboxes overhead and at the key light (upper left), a strip light
 * on the right. */
const STUDIO = /* glsl */ `
vec3 studio(vec3 r, float b){
  float h = r.y + 0.12;
  vec3 above = mix(vec3(0.92), vec3(0.05), sstep(0.06, 0.45, h));
  above = mix(above, vec3(1.5), sstep(0.72 - b, 0.8 + b, r.y));   // a large softbox overhead
  vec3 below = mix(vec3(0.012), vec3(0.75), sstep(0.035 - b, 0.07 + b, -h));
  below = mix(below, vec3(0.16), sstep(0.3, 1.0, -h));
  vec3 c = mix(below, above, sstep(-b, b, h));
  vec3 k = normalize(vec3(-0.55, 0.62, 0.56));
  vec3 kx = normalize(cross(vec3(0.0, 1.0, 0.0), k)), ky = cross(k, kx);
  float box = sstep(0.38 + b, 0.38 - b, abs(dot(r, kx))) * sstep(0.25 + b, 0.25 - b, abs(dot(r, ky))) * step(0.0, dot(r, k));
  vec3 q = normalize(vec3(0.88, 0.1, 0.46));
  vec3 qx = normalize(cross(vec3(0.0, 1.0, 0.0), q)), qy = cross(q, qx);
  float strip = sstep(0.08 + b, 0.08 - b, abs(dot(r, qx))) * sstep(0.75 + b, 0.75 - b, abs(dot(r, qy))) * step(0.0, dot(r, q));
  return mix(mix(c, vec3(3.0), box), vec3(2.0), strip);
}
`;

// ---------------------------------------------------------------- chrome
const chrome = makeStyle({
  id: 'chrome',
  label: 'chrome',
  technique: 'Polished chrome in a photo studio: no colour of its own, every gyrus mirrors the white cyclorama over a thin dark horizon and the lit floor below, the softbox and a strip light flash white on the crowns, the dark ceiling darkens their tops and the sulci mirror only their own dark walls.',
  glsl: SOLID + STUDIO + /* glsl */ `
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s);
  vec3 r = reflect(-s.v, s.n);
  float b = 0.02 + 1.2 * length(fwidth(r));   // a pixel's spread of reflected directions: no sparkle where folds are small
  vec3 env = studio(r, b);
  env = mix(env, vec3(0.02), sstep(0.1, 0.7, rec));   // deep in a sulcus the mirror sees only the dark walls
  float F = 0.6 + 0.4 * pow(1.0 - clamp(dot(s.n, s.v), 0.0, 1.0), 5.0);   // chrome reflects more at grazing angles
  return env * F;
}`,
  ink: { color: rgb('#16181b'), color2: rgb('#16181b'), width: 0.9, opacity: 0.8, softness: 0.6 },
});

// ---------------------------------------------------------------- rust
const rust = makeStyle({
  id: 'rust',
  label: 'rust',
  technique: 'Iron left out in the rain: brown and orange rust blistered into plates of thick crazed scale and streaked down the brain by the weather, driest and brightest on the crowns, every sulcus eaten to a black-brown seam of wet corrosion, with scattered small pits.',
  glsl: SOLID + /* glsl */ `
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s);
  vec3 P = mPos(s);
  // the folds, from mean curvature: water stands along every sulcal floor (seam 0 .. 1), the crowns dry first
  float seam = max(sstep(0.0, 0.045, s.around), sstep(0.3, 0.75, rec));
  float crown = sstep(-0.01, -0.09, s.around), slope = sstep(-0.03, 0.045, s.around);
  // how far the iron has rusted: the folds first, then warped blotches, rain streaks running down the brain (z is
  // up) and grit
  vec3 w = vec3(mNoise3(P * 0.06 + 1.0), mNoise3(P * 0.06 + 7.0), mNoise3(P * 0.06 + 13.0));
  float m = mFbm3(P * 0.15 + 3.0 * w);
  float streak = mFbm3(P * vec3(0.3, 0.3, 0.035) + 7.0) + 0.5 * mNoise3(P * vec3(1.1, 1.1, 0.07) + 3.0);
  float grit = mFbm3(P * 1.3 + 3.0);
  float t = clamp(0.45 + 0.2 * crown - 0.5 * slope + 0.8 * m + 0.55 * streak + 0.3 * grit, 0.0, 1.0);
  vec3 c = mix(${L('#150d09')}, ${L('#3a1c0e')}, sstep(0.0, 0.2, t));
  c = mix(c, ${L('#642a10')}, sstep(0.15, 0.4, t));
  c = mix(c, ${L('#8f3f15')}, sstep(0.35, 0.6, t));
  c = mix(c, ${L('#b9591c')}, sstep(0.55, 0.8, t));
  c = mix(c, ${L('#d6893a')}, sstep(0.8, 1.0, t) * 0.8);
  // blistered scale: plates of thick, brighter rust stand up where a second noise is high, lit along one edge
  float plate = sstep(-0.02, 0.06, mFbm3(P * 0.33 + 21.0) + 0.12 * grit) * (1.0 - seam);
  vec3 nb = mBump(s, 0.3 * plate);
  c = mix(c, c * vec3(1.18, 1.08, 0.98) + 0.015, plate * 0.6);
  // the thick scale crazes into flakes about 2 mm across, each its own shade, split by dark cracks
  vec3 to;
  vec4 fl = mCells((P + 0.3 * vec3(mNoise3(P * 0.9), mNoise3(P * 0.9 + 5.0), mNoise3(P * 0.9 + 9.0))) / 0.8, to);
  float edge = fl.x * 0.8;
  c *= mix(1.0, 0.82 + 0.36 * fl.y, plate);
  c = mix(c, ${L('#1c100a')}, mCover(edge, 0.035, fwidth(edge) + 1e-5) * plate * 0.6);
  // small round pits, more of them on the slopes
  vec4 pc = mCells(P / 1.2, to);
  float pr = (0.1 + 0.16 * pc.z) * step(pc.y, 0.1 + 0.3 * slope), fw = fwidth(pc.w) + 1e-5;
  c = mix(c, ${L('#1f120b')}, (1.0 - sstep(pr - fw, pr + fw, pc.w)) * 0.8);
  // the seam of wet black-brown corrosion along every sulcus
  c = mix(c, ${L('#120a07')}, seam * 0.93);
  float lam = clamp((dot(nb, normalize(vec3(-0.55, 0.62, 0.56))) + 0.9) / 1.9, 0.0, 1.0);
  return c * (0.2 + 0.95 * clamp(lam * (1.0 - 0.88 * rec), 0.0, 1.0));
}`,
  ink: { color: rgb('#1f120b'), color2: rgb('#1f120b'), width: 0.9, opacity: 0.8, softness: 0.6 },
});

// ---------------------------------------------------------------- amethyst
const amethyst = makeStyle({
  id: 'amethyst',
  label: 'amethyst',
  technique: 'A cut amethyst geode: polished milky chalcedony on the crowns, agate rings of lavender, milk and smoky violet following each gyrus down to the sulci, which open as cavities lined with white quartz and glittering violet crystal points.',
  glsl: SOLID + /* glsl */ `
vec3 agate(float b){   // agate ring b, counted from the crown's milky matrix (b < 0) in towards the cavity
  vec3 c = ${L('#ebe5f0')};
  c = b > -0.5 ? ${L('#c4afd6')} : c;
  c = b > 0.5 ? ${L('#f5f1f7')} : c;
  c = b > 1.5 ? ${L('#7e6598')} : c;
  c = b > 2.5 ? ${L('#efe9f2')} : c;
  return c;
}
// amethyst points: one crystal per 3D cell of 'size' mesh units, its tip at the cell's point and six faces sloping
// away from it, each lit flat in brain space by the key light. Returns (light on this face 0..1, distance to a ridge
// between faces (mesh units), distance from the tip (cells), a hash of the face); border: distance to the next crystal
vec4 aCrystal(Surface s, vec3 P, float size, out float border){
  vec3 mr, n = s.on;
  vec4 cell = mCells(P / size, mr);
  border = cell.x * size;
  vec3 t1 = normalize(cross(n, abs(n.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(n, t1);
  vec2 q = vec2(dot(-mr, t1), dot(-mr, t2));
  float a = atan(q.y, q.x) / 1.0471976 + 6.0 * cell.y, face = floor(a + 0.5), ca = (face - 6.0 * cell.y) * 1.0471976;
  vec3 fn = normalize(n + 1.1 * (cos(ca) * t1 + sin(ca) * t2));
  float r = length(q);
  return vec4(clamp(dot(fn, s.objKey) * 0.5 + 0.5, 0.0, 1.0), abs(fract(a + 0.5) - 0.5) * 1.0471976 * r * size, r,
              hash12(vec2(face, cell.z * 97.0)));
}
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s), wrap = brainWrap(s);
  vec3 P = mPos(s);
  // fold depth: 0 on a gyral crown .. 1 at the sulcal floor (curvature, with sulcal depth inside the sulci)
  float h = clamp(0.85 * sstep(-0.14, 0.18, s.around) + 0.25 * sstep(-0.2, 1.5, s.phys.w), 0.0, 1.0);
  float depth = max(h, rec) + 0.04 * mNoise3(P * 0.7);
  // agate: rings parallel to the cavity's edge (levels of fold depth), wavy and uneven, box-filtered over a pixel,
  // around a milky matrix on the crowns; a faint fine banding runs through all of it
  float g = (depth - 0.2) * 23.0 + 0.3 * mNoise3(P * 0.45 + 2.0);
  float fw = fwidth(g) + 1e-5, g0 = g - 0.5 * fw, g1 = g + 0.5 * fw;
  vec3 band = floor(g0) == floor(g1) ? agate(floor(g)) : mix(agate(floor(g0)), agate(floor(g1)), fract(g1) / fw);
  band = mix(band, ${L('#c9bad6')}, sstep(0.5, 1.5, fw));   // rings finer than a pixel: their mean
  band *= mix(vec3(1.0), ${L('#e2d3ee')}, sstep(-0.15, 0.3, mFbm3(P * 0.07 + 9.0)) * (1.0 - sstep(-0.5, 0.0, g)));   // lilac clouds in the matrix
  band *= 1.0 - 0.08 * sin(18.85 * g) * (1.0 - sstep(0.1, 0.2, fw));
  float lit = clamp(wrap * (1.0 - 0.5 * rec), 0.0, 1.0);
  vec3 c = band * (0.45 + 0.65 * lit);
  c += vec3(0.7) * (mSpec(s, s.n, 40.0) * 0.1 + mSpec(s, s.n, 300.0) * 0.6);   // polish
  // the cavity, down the slopes and in the sulci: violet crystal points, deep violet at the tips and paler at their
  // bases, darker further in, some faces glittering; white quartz at its edge
  float border;
  vec4 cr = aCrystal(s, P, 1.0, border);
  vec3 vio = mix(${L('#c3a2e8')}, ${L('#5e1d9c')}, 1.0 - sstep(0.2, 0.7, cr.z)) * (1.0 - 0.5 * sstep(0.4, 0.9, depth));
  vec3 crys = vio * (0.15 + 1.1 * cr.x) * (1.0 - 0.4 * rec);
  crys = mix(crys, crys * 1.35, mCover(cr.y, 0.02, fwidth(cr.y) + 1e-5) * 0.6);   // ridges between the faces
  crys = mix(crys, ${L('#2a0c40')}, mCover(border, 0.03, fwidth(border) + 1e-5) * 0.8);   // shadow between crystals
  crys += ${L('#fde8ff')} * step(0.86, cr.w) * sstep(0.6, 0.85, cr.x) * 1.4;   // a few faces flash
  float cav = sstep(0.36, 0.39, depth), rim = sstep(0.32, 0.34, depth) * (1.0 - cav);
  c = mix(c, ${L('#f7f3f8')} * (0.6 + 0.45 * lit), rim);
  return mix(c, crys, cav);
}`,
  ink: { color: rgb('#2c1a36'), color2: rgb('#2c1a36'), width: 0.9, opacity: 0.75, softness: 0.6 },
});

export const STYLES: ArtStyle[] = [chrome, rust, amethyst];
