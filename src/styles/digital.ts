// cortexart's own brain styles, theme: digital. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/**
 * GLSL shared by the digital styles. A digital picture is made of cells (pixels, facets, screen dots) that each take
 * one value. A fragment shader sees only its own point, so every fragment of a cell estimates the surface's smooth
 * signals (normal, curvature, enclosure) at the cell's centre, extrapolating them along their screen gradients; all
 * fragments of the cell then agree, and the cell is drawn flat.
 */
const DIGITAL = /* glsl */ `
const vec3 DG_KEY = vec3(-0.5497, 0.6197, 0.5597);   // brainWrap's key light, view space
// mesh units per pixel: s.canvas is the brain's position on the picture plane, so this is the same everywhere
float dgUpp(Surface s){ return max(0.5 * (fwidth(s.canvas.x) + fwidth(s.canvas.y)), 1e-5); }
// 0 where this pixel's neighbours lie on another surface (an occluding fold): there, extrapolation would jump
float dgTrust(Surface s){
  vec3 P = brainPos();
  return step(max(length(dFdx(P)), length(dFdy(P))), 6.0 * dgUpp(s));
}
// screen offset (pixels) from this fragment to canvas point c
vec2 dgToCanvas(vec2 p, vec2 c){
  vec2 dx = dFdx(p), dy = dFdy(p), d = c - p;
  float det = dx.x * dy.y - dx.y * dy.x;
  det = abs(det) < 1e-12 ? 1e-12 : det;
  return vec2(dy.y * d.x - dy.x * d.y, dx.x * d.y - dx.y * d.x) / det;
}
// screen offset (pixels) that moves this fragment by d on the brain (mesh units, least squares in the tangent plane)
vec2 dgToBrain(vec3 d){
  vec3 px = dFdx(brainPos()), py = dFdy(brainPos());
  float a = dot(px, px), b = dot(px, py), c = dot(py, py);
  float det = max(a * c - b * b, 1e-14);
  float r1 = dot(px, d), r2 = dot(py, d);
  return vec2(c * r1 - b * r2, a * r2 - b * r1) / det;
}
// the smooth signals, extrapolated by screen offset o: view and brain-fixed normal, mean curvature, near / far enclosure
struct DgSig { vec3 n; vec3 on; float curv; vec2 enc; };
DgSig dgSig(Surface s, vec2 o){
  DgSig g;
  g.n = normalize(s.n + o.x * dFdx(s.n) + o.y * dFdy(s.n));
  g.on = normalize(s.on + o.x * dFdx(s.on) + o.y * dFdy(s.on));
  g.curv = s.around + o.x * dFdx(s.around) + o.y * dFdy(s.around);
  g.enc = clamp(s.phys.xy + o.x * dFdx(s.phys.xy) + o.y * dFdy(s.phys.xy), 0.0, 2.0);
  return g;
}
// folds without the blocky sulcal depth: 0 on crowns .. 1 in fundi and deep clefts
float dgFold(DgSig g){
  return clamp(0.8 * sstep(-0.01, 0.11, g.curv) + 0.6 * sstep(0.10, 0.75, g.enc.y) + 0.3 * sstep(0.15, 0.70, g.enc.x), 0.0, 1.0);
}
`;

/** Square pixels on the picture plane, fixed to the brain, one colour each from a six-colour ramp, Bayer-dithered. */
const PIXEL = DIGITAL + /* glsl */ `
float pxBayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float pxBayer4(vec2 a){ return pxBayer2(0.5 * a) * 0.25 + pxBayer2(a) + 0.03125; }   // the 4x4 Bayer matrix, 1/32 .. 31/32
vec3 pxPal(float i){
  vec3 c = ${L('#2b1327')};
  c = mix(c, ${L('#7a2a45')}, step(0.5, i));
  c = mix(c, ${L('#c8503f')}, step(1.5, i));
  c = mix(c, ${L('#f2923a')}, step(2.5, i));
  c = mix(c, ${L('#ffd877')}, step(3.5, i));
  return mix(c, ${L('#fff6dc')}, step(4.5, i));
}
vec3 shadeSurface(Surface s){
  const float CELL = 0.9;   // mesh units: about 70 pixels across the brain
  vec2 cell = floor(s.canvas / CELL);
  DgSig g = dgSig(s, dgToCanvas(s.canvas, (cell + 0.5) * CELL) * dgTrust(s));
  float q = clamp(0.40 + 0.55 * dot(g.n, DG_KEY) - 0.6 * dgFold(g) + 0.1 * sstep(-0.02, -0.09, g.curv), 0.0, 1.0);
  // flat bands of each colour, ordered dither only where one colour hands over to the next
  vec3 c = pxPal(clamp(floor(q * 5.0 + 0.5 + 0.45 * (pxBayer4(cell) - 0.5)), 0.0, 5.0));
  // pixels smaller than three screen pixels would alias: the ramp's mean colour instead
  float x = q * 5.0;
  return mix(mix(pxPal(floor(x)), pxPal(floor(x) + 1.0), fract(x)), c, sstep(2.0, 3.0, CELL / dgUpp(s)));
}`;

/** Flat facets: the surface inside each cell of a tetrahedral grid, lit as at the cell's centre, in seven light steps. */
const LOWPOLY = DIGITAL + /* glsl */ `
vec3 lpHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec3 lpRot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 shadeSurface(Surface s){
  const float H = 5.0;          // edge of the cubes that are cut into tetrahedra (mesh units): a few hundred facets in view
  vec4 q0 = normalize(vec4(0.31, -0.52, 0.18, 0.77));   // the grid is turned against the brain's axes
  vec3 P = brainPos(), sh = vec3(fract(s.seed * 0.137) * 37.0);
  vec3 x = lpRot(q0, P + sh) / H;
  vec3 cell = floor(x), fl = step(0.5, lpHash33(cell * 3.1 + 17.0)), f = mix(x - cell, 1.0 - x + cell, fl);
  // six tetrahedra around one diagonal of the cube (Kuhn), the diagonal picked at random per cube; which tetrahedron
  // is decided by the order of the three coordinates
  float gxy = step(f.y, f.x), gyz = step(f.z, f.y), gxz = step(f.z, f.x);
  vec3 c = 0.25 + 0.25 * vec3(gxy + gxz, 1.0 - gxy + gyz, 2.0 - gxz - gyz);
  vec3 C = lpRot(vec4(-q0.xyz, q0.w), (cell + mix(c, 1.0 - c, fl)) * H) - sh;
  // the facet is the surface inside one tetrahedron: lit as the surface is at the tetrahedron's centre, its light
  // rounded to one of seven steps (offset at random per facet, so the steps dither from facet to facet), so it is flat
  DgSig g = dgSig(s, dgToBrain(C - s.on * dot(C - P, s.on) - P) * dgTrust(s));
  vec3 h = lpHash33(cell * 1.7 + (gxy + 2.0 * gyz + 4.0 * gxz) * 11.3 + 5.0);
  float t = clamp(0.45 + 0.5 * dot(g.on, normalize(s.objKey)) - 0.42 * step(0.05, g.curv), 0.0, 1.0);
  t = (floor(t * 7.0 + h.y) + 0.5 * h.z - 0.25) / 7.0;
  // deep violet facets in the folds and the shade, mauve, rose, peach where the light falls
  vec3 col = mix(${L('#2b1440')}, ${L('#5e3a8a')}, sstep(0.0, 0.3, t));
  col = mix(col, ${L('#a9649e')}, sstep(0.25, 0.55, t));
  col = mix(col, ${L('#ec9bb4')}, sstep(0.5, 0.8, t));
  return mix(col, ${L('#ffe0cf')}, sstep(0.75, 1.0, t));
}`;

/** AM halftone: a 45-degree screen of black dots sized by the shade at each dot's centre, on yellowed newsprint. */
const HALFTONE = DIGITAL + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 paper = ${L('#ece0c3')}, ink = ${L('#1d1a17')};
  const float P = 1.2;                                  // screen period (mesh units), at 45 degrees
  mat2 R = mat2(0.7071068, 0.7071068, -0.7071068, 0.7071068);
  vec2 uv = R * s.canvas / P, k = floor(uv + 0.5);
  DgSig g = dgSig(s, dgToCanvas(s.canvas, transpose(R) * k * P) * dgTrust(s));
  float lam = clamp(dot(g.n, DG_KEY), 0.0, 1.0);
  float T = clamp(1.12 * (0.7 * (1.0 - lam) + 0.65 * dgFold(g) - 0.12 * sstep(-0.015, -0.07, g.curv)) - 0.04, 0.0, 1.0);
  vec2 f = uv - k;
  float spot = 0.5 + 0.25 * (cos(6.2831853 * f.x) + cos(6.2831853 * f.y));   // round dots that join into a chequer
  spot += 0.07 * (vnoise2(uv * 5.0 + s.seed) - 0.5);                          // ink spreads unevenly in the newsprint
  float th = 1.0 - T, aa = 0.7 * fwidth(spot) + 1e-4, upp = dgUpp(s);
  float cov = sstep(th - aa, th + aa, spot);
  cov = mix(T, cov, sstep(2.5, 4.0, P / upp));                               // too fine to print: the mean tone
  // newsprint: yellowed unevenly, with a faint fibre
  float fib = (vnoise2(s.canvas * vec2(5.0, 1.2) + s.seed) - 0.5) * (1.0 - sstep(0.12, 0.25, upp));
  vec3 pap = paper * (1.0 + 0.06 * (fbm2(s.canvas * 0.08 + s.seed) - 0.5)) * (1.0 + 0.05 * fib);
  return mix(pap, ink, cov * 0.95);
}`;

/** Anime cel shading: three flat tones by a hard light threshold, the sulci in the shadow tone, a rim light. */
const CEL = DIGITAL + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 shade = ${L('#d4566a')}, base = ${L('#ff8f73')}, hi = ${L('#ffe0cc')};
  float lam = dot(s.n, DG_KEY);
  float q = 0.55 + 0.55 * lam - 0.5 * sstep(0.1, 0.7, s.phys.y);
  float aa = 0.7 * fwidth(q) + 1e-4, ca = 0.7 * fwidth(s.around) + 1e-4;
  vec3 c = mix(shade, base, sstep(0.47 - aa, 0.47 + aa, q));
  c = mix(c, hi, sstep(0.88 - aa, 0.88 + aa, q));
  float sul = sstep(-ca, ca, s.around);
  c = mix(c, shade, sul);                          // the sulci in shadow
  gCreaseId = step(0.5, sul);                      // and a fine line where each gyrus turns into a sulcus
  // rim light: the shaded side catches a thin band of the base tone along the outline
  float rim = brainRim(s), ra = 0.7 * fwidth(rim) + 1e-4;
  return mix(c, base, sstep(0.72 - ra, 0.72 + ra, rim) * sstep(0.05, -0.05, lam) * sstep(0.0, -0.03, s.around));
}`;

export const STYLES: ArtStyle[] = [
  makeStyle({
    id: 'pixel', label: 'pixel art',
    technique: 'Pixel art of 8- and 16-bit games: square pixels fixed to the brain, each one flat colour from a six-colour warm ramp (plum, wine, brick, orange, yellow, cream), ordered-dithered with a 4x4 Bayer matrix where one colour hands over to the next, the folds in the darkest colours.',
    glsl: PIXEL,
    ink: { color: rgb('#2b1327'), color2: rgb('#2b1327'), width: 2.2, softness: 0.25 },
  }),
  makeStyle({
    id: 'lowpoly', label: 'low poly',
    technique: 'Low-poly 3D model: the surface cut into a few hundred flat facets by a tetrahedral grid, each lit as the surface is at its centre and rounded to one of seven light steps, deep violet in the folds through mauve and rose to peach in the light.',
    glsl: LOWPOLY,
    ink: { color: rgb('#2b1440'), color2: rgb('#2b1440'), width: 1.0, softness: 0.4 },
  }),
  makeStyle({
    id: 'halftone', label: 'halftone',
    technique: 'Newspaper halftone: a 45-degree screen of black dots that grow with the shade, small and round on the lit crowns, joining into a chequer and solid black in the sulci, printed on yellowed newsprint.',
    glsl: HALFTONE,
    ink: { color: rgb('#1d1a17'), color2: rgb('#1d1a17'), width: 1.4, softness: 0.4 },
  }),
  makeStyle({
    id: 'cel', label: 'cel shading',
    technique: 'Cel-shaded anime: three flat coral tones with hard edges (rose shadow, coral, peach highlight), the sulci in shadow edged with a fine maroon line, a rim of light on the shaded side and a bold maroon outline.',
    glsl: CEL,
    ink: { color: rgb('#5c1a2e'), color2: rgb('#5c1a2e'), width: 3.2, softness: 0.35, crease: 1.4, creaseAll: true },
  }),
];
