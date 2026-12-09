// cortexart's own brain styles, theme: painting. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** GLSL shared by the painting styles: solid noise fixed to the brain, pixel sizes and gradients on the canvas. */
const PAINT = /* glsl */ `
vec3 pHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float pGrad(vec3 i, vec3 f, vec3 o){ return dot(pHash33(i + o) * 2.0 - 1.0, f - o); }
float pNoise3(vec3 p){   // gradient noise, about -0.8 .. 0.8
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(pGrad(i, f, vec3(0.0, 0.0, 0.0)), pGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(pGrad(i, f, vec3(0.0, 1.0, 0.0)), pGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(pGrad(i, f, vec3(0.0, 0.0, 1.0)), pGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(pGrad(i, f, vec3(0.0, 1.0, 1.0)), pGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
float pFbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * pNoise3(p); p = p * 2.03 + vec3(13.7, 7.1, 3.3); a *= 0.5; } return s; }
vec3 pPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed position, shifted by the seed
// mesh units per pixel on the canvas (the picture plane, fixed to the brain)
float pUpp(Surface s){ return max(0.5 * (fwidth(s.canvas.x) + fwidth(s.canvas.y)), 1e-5); }
// gradient of a field f in canvas units, from its screen derivatives: the value of f a short way off on the canvas
vec2 pGradC(Surface s, float f){
  vec2 cx = dFdx(s.canvas), cy = dFdy(s.canvas), fs = vec2(dFdx(f), dFdy(f));
  float det = cx.x * cy.y - cy.x * cx.y;
  if (abs(det) < 1e-12) return vec2(0.0);
  return vec2(cy.y * fs.x - cx.y * fs.y, cx.x * fs.y - cy.x * fs.x) / det;
}
// distance (mesh units, along the surface) to the zero set of field f, and the size px of a pixel across it
float pDist(float f, out float px){
  vec2 g = vec2(dFdx(f), dFdy(f));
  float gl = max(length(g), 1e-7);
  px = max(length(g.x * dFdx(brainPos()) + g.y * dFdy(brainPos())) / gl, 1e-5);
  return abs(f) / gl * px;
}
// coverage of a line of half-width w (mesh units) at distance d, box-filtered over one pixel
float pCover(float d, float w, float px){ return clamp((min(d + 0.5 * px, w) - max(d - 0.5 * px, -w)) / px, 0.0, 1.0); }
// how dark a painter makes this spot: 0 lit gyral crown .. 1 deep sulcus (as drawing.ts); rw weighs the deep recesses
float pTone(Surface s, float rw){
  float fold = sstep(-0.005, 0.10, s.around);
  float crown = sstep(-0.015, -0.07, s.around);
  float lam = clamp(dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0, 1.0);
  return clamp(0.62 * (1.0 - lam) + 0.55 * fold + rw * brainRecess(s) - 0.15 * crown, 0.0, 1.0);
}
mat2 pRot(float a){ float c = cos(a), sn = sin(a); return mat2(c, sn, -sn, c); }
`;

// ---------------------------------------------------------------- pointillist
const POINTILLIST = PAINT + /* glsl */ `
// Seurat's unmixed colours, light (0) to dark (4), sRGB: the warm ones of the light, and the cool ones of the shade
vec3 ptWarm(float k){   // lead white, lemon yellow, chrome yellow, orange, vermilion
  vec3 c = vec3(0.99, 0.97, 0.90);
  c = mix(c, vec3(0.99, 0.92, 0.52), step(0.5, k));
  c = mix(c, vec3(0.98, 0.77, 0.24), step(1.5, k));
  c = mix(c, vec3(0.97, 0.57, 0.20), step(2.5, k));
  return mix(c, vec3(0.90, 0.29, 0.17), step(3.5, k));
}
vec3 ptCool(float k){   // pale rose, rose, crimson lake, violet, ultramarine violet
  vec3 c = vec3(0.98, 0.82, 0.80);
  c = mix(c, vec3(0.95, 0.56, 0.62), step(0.5, k));
  c = mix(c, vec3(0.74, 0.18, 0.45), step(1.5, k));
  c = mix(c, vec3(0.52, 0.31, 0.70), step(2.5, k));
  return mix(c, vec3(0.31, 0.19, 0.57), step(3.5, k));
}
float ptShade(float T){ return 0.12 + 0.88 * sstep(0.25, 0.85, T); }   // how many of the dots are cool
// one layer of round dots on a jittered grid of cell g (canvas units), laid over col: each dot one unmixed colour picked
// by the tone at its centre (extrapolated from this pixel along the tone's gradient gT), the two highest-ranked kept
vec3 ptLayer(vec3 col, vec2 p, float g, float size, float T, vec2 gT, float upp, float seed){
  vec2 gi = floor(p / g);
  float r1 = -1.0, r2 = -1.0, a1 = 0.0, a2 = 0.0;
  vec3 c1 = col, c2 = col;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = gi + vec2(float(x), float(y));
    vec2 ctr = (id + 0.5 + (hash22(id + seed) - 0.5) * 0.85) * g;
    float Tc = clamp(T + clamp(dot(gT, ctr - p), -0.3, 0.3), 0.0, 1.0);
    float rad = g * size * (0.40 + 0.18 * Tc) * (0.85 + 0.3 * hash12(id * 1.7 + seed));
    float cov = 1.0 - sstep(rad - 0.7 * upp, rad + 0.7 * upp, length(p - ctr));
    if (cov <= 0.0) continue;
    float j = (hash12(id * 2.3 + seed + 9.0) - 0.5) * 2.4;
    bool cool = hash12(id * 5.7 + seed) < ptShade(Tc);
    float k = clamp(floor((cool ? Tc * 4.6 : Tc * 5.4 + 0.5) + j + 0.5), 0.0, 4.0);
    vec3 c = lin(cool ? ptCool(k) : ptWarm(k));
    float rank = hash12(id * 3.1 + seed + 5.0);
    if (rank > r1) { r2 = r1; a2 = a1; c2 = c1; r1 = rank; a1 = cov; c1 = c; }
    else if (rank > r2) { r2 = rank; a2 = cov; c2 = c; }
  }
  return mix(mix(col, c2, a2), c1, a1);
}
vec3 shadeSurface(Surface s){
  vec2 p = s.canvas;
  float upp = pUpp(s);
  float T = pTone(s, 0.45);
  vec2 gT = pGradC(s, T);
  vec3 local = mix(ptWarm(T * 5.4 + 0.5), ptCool(T * 4.6), ptShade(T));
  vec3 col = mix(lin(vec3(0.99, 0.97, 0.92)), lin(local), 0.2);   // canvas with a thin scumble of the local colour
  col = ptLayer(col, p, 0.78, 1.0, T, gT, upp, s.seed + 1.0);
  col = ptLayer(col, p + 0.29, 0.6, 0.92, T, gT, upp, s.seed + 31.0);
  return col;
}`;

// ---------------------------------------------------------------- watercolour
const WATERCOLOUR = PAINT + /* glsl */ `
float wcPaper(vec2 p){   // cold-press tooth: rounded bumps, 0 hollow .. 1 crest, on the paper (the canvas)
  return clamp(0.55 * vnoise2(p * 2.2) + 0.3 * vnoise2(p * 4.7 + 7.0) + 0.15 * vnoise2(p * 9.5 + 3.0), 0.0, 1.0);
}
// a wash laid where f > 0: pigment 1 inside, more along its border where the drying wash pooled (width w canvas units)
float wcWash(Surface s, float f, float w, float pool, float upp){
  vec2 g = pGradC(s, f);
  float d = f / max(length(g), 1e-4);   // canvas distance to the border, inside > 0
  return sstep(-upp, upp, d) * (1.0 + pool * exp(-max(d, 0.0) / w));
}
// blooms: where water ran back into a drying wash it pushed the pigment out to a dark cauliflower edge; returns the
// factor on the wash's pigment (a few per brain, on a jittered grid of 9 canvas units)
float wcBloom(vec2 p, float upp, float seed){
  vec2 gi = floor(p / 9.0);
  float k = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = gi + vec2(float(x), float(y));
    if (hash12(id + seed) > 0.55) continue;
    vec2 q = p - (id + 0.2 + 0.6 * hash22(id + seed * 1.3)) * 9.0;
    float R = 1.6 + 2.0 * hash12(id * 1.9 + seed), r = length(q);
    vec2 cs = q / max(r, 1e-4);
    float edge = R * (1.0 + 0.22 * (vnoise2(cs * 2.2 + id * 7.0) - 0.5) + 0.1 * (vnoise2(cs * 6.0 + id * 3.0) - 0.5));
    float d = r - edge;
    k *= mix(1.0, 0.45 + 0.3 * sstep(0.0, edge, r), 1.0 - sstep(-upp, upp, d));   // pigment pushed out of the middle
    k *= 1.0 + 1.3 * exp(-abs(d) / 0.12) * sstep(-0.3, 0.0, -d + 0.3);           // and heaped at the edge
  }
  return k;
}
vec3 wcT(vec3 od){ return exp2(-3.321928 * max(od, vec3(0.0))); }
vec3 shadeSurface(Surface s){
  vec2 p = s.canvas;
  float upp = pUpp(s);
  vec3 P = pPos(s);
  float H = wcPaper(p + s.seed);
  float Lt = brainLight(s), rec = brainRecess(s);
  float n0 = pFbm3(P * 0.06), n1 = pFbm3(P * 0.08 + 5.0), n2 = pFbm3(P * 0.1 + 9.0), n3 = pFbm3(P * 0.12 + 13.0);
  float rag = vnoise2(p * 2.3 + 4.0) - 0.5;   // the fine raggedness of a wash's edge on rough paper
  // 1 a first pale wash over all but the highlights; 2 each gyrus laid as one wash, the highlights kept out, and 3 each
  // sulcus as a darker one: both pool at their drying edges, which meet along the sulcus; 4 a glaze on the side away
  // from the light; 5 dark accents in the deep clefts
  float fold = s.around - 0.012 + 0.012 * n1 + 0.004 * rag;
  float w0 = wcWash(s, 0.88 - Lt + 0.16 * n0 + 0.03 * rag, 0.4, 0.7, upp);
  float w1 = wcWash(s, min(-fold, 0.3 * (0.72 - Lt + 0.15 * n0)), 0.22, 1.6, upp);
  float wS = wcWash(s, fold, 0.15, 1.6, upp);
  float w2 = wcWash(s, 0.45 - brainWrap(s) + 0.12 * n2 + 0.03 * rag, 0.35, 0.8, upp);
  float w3 = wcWash(s, rec - 0.5 + 0.12 * n3 + 0.03 * rag, 0.25, 1.4, upp);
  float bloom = wcBloom(p, upp, s.seed + 3.0);
  w0 *= bloom;
  w1 *= bloom;
  // pigments as optical densities: raw sienna, rose madder, burnt sienna, violet, perylene maroon
  vec3 sienna = vec3(0.03, 0.20, 0.60), rose = vec3(0.03, 0.58, 0.28), burnt = vec3(0.14, 0.52, 0.85);
  vec3 violet = vec3(0.45, 0.72, 0.28), maroon = vec3(0.26, 0.92, 0.76);
  // each gyral wash mixes its own colour on the paper: golden, rose or brown, blending wet into wet
  float m0 = sstep(-0.3, 0.3, pFbm3(P * 0.05 + 2.0));
  float mA = sstep(-0.12, 0.12, pFbm3(P * 0.045 + 7.0)), mB = sstep(0.0, 0.25, pFbm3(P * 0.05 + 21.0));
  // granulation: pigment settles in the hollows of the paper, the earths and the violet most
  float gA = 1.0 + 0.6 * (0.5 - H), gB = 1.0 + 1.5 * (0.5 - H);
  vec3 od = 0.24 * w0 * gA * mix(sienna, rose, 0.6 * m0)
          + 0.24 * w1 * gA * mix(mix(sienna, rose, mA), burnt, 0.8 * mB)
          + 0.30 * wS * gB * mix(mix(rose, burnt, 0.5), violet, 0.35 + 0.3 * m0)
          + 0.34 * w2 * gB * mix(violet, burnt, 0.3)
          + 0.40 * w3 * gB * mix(maroon, violet, m0);
  vec3 paper = lin(vec3(0.99, 0.98, 0.955)) * (0.94 + 0.06 * H);
  return paper * wcT(od) * (0.93 + 0.07 * brainWrap(s));
}`;

// ---------------------------------------------------------------- impasto
const IMPASTO = PAINT + /* glsl */ `
vec3 imPaint(float t, float fam){   // ochre (fam 0) or madder (fam 1) paint at value t: 0 light .. 1 dark, sRGB
  vec3 o = mix(vec3(0.97, 0.88, 0.64), vec3(0.88, 0.64, 0.26), sstep(0.0, 0.35, t));   // Naples yellow, yellow ochre
  o = mix(o, vec3(0.70, 0.43, 0.17), sstep(0.35, 0.65, t));                          // raw sienna
  o = mix(o, vec3(0.36, 0.20, 0.11), sstep(0.65, 1.0, t));                           // burnt umber
  vec3 m = mix(vec3(0.94, 0.72, 0.62), vec3(0.82, 0.42, 0.38), sstep(0.0, 0.35, t));   // pale madder, rose madder
  m = mix(m, vec3(0.62, 0.17, 0.20), sstep(0.35, 0.65, t));                          // madder lake
  m = mix(m, vec3(0.32, 0.09, 0.10), sstep(0.65, 1.0, t));                           // madder brown
  return mix(vec3(0.97, 0.95, 0.88), mix(o, m, fam), sstep(-0.16, 0.02, t));         // lead white in the top lights
}
// direction of the gyri on the canvas. Across a gyrus its flanks tilt the normal away from the brain's overall curve (an
// ellipsoid here), so a stroke laid along the gyrus runs perpendicular to that tilt; where nothing tilts (crowns, floors)
// the painter's diagonal takes over. uFrameX / uFrameY: MolArt's canvas axes (renderer/shaders.ts), like brainPos().
vec2 imDir(Surface s){
  vec3 E = normalize(brainPos() / vec3(841.0, 1296.0, 961.0));
  vec3 al = cross(s.on, s.on - E * dot(s.on, E));
  vec2 d = vec2(dot(al, uFrameX), dot(al, uFrameY)), d0 = vec2(0.8, 0.6);
  float w = 0.01;
  float th = 0.5 * atan(2.0 * (d.x * d.y + w * d0.x * d0.y), d.x * d.x - d.y * d.y + w * (d0.x * d0.x - d0.y * d0.y));
  return vec2(cos(th), sin(th));
}
vec3 shadeSurface(Surface s){
  vec2 p = s.canvas;
  float upp = pUpp(s), rec = brainRecess(s);
  float T = pTone(s, 0.4);
  vec2 gT = pGradC(s, T), dir = imDir(s);
  float G = 1.8;
  vec2 gi = floor(p / G);
  float r1 = -1.0, r2 = -1.0, a1 = 0.0, a2 = 0.0, gloss = 0.0;
  vec3 c1 = vec3(0.0), c2 = vec3(0.0);
  vec2 gh = vec2(0.0);   // slope of the top stroke's paint: height gained per canvas unit
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 id = gi + vec2(float(x), float(y));
    vec2 q = p - (id + 0.5 + (hash22(id + s.seed) - 0.5) * 0.8) * G;
    float h = hash12(id * 2.3 + 9.0), Tc = clamp(T - clamp(dot(gT, q), -0.3, 0.3), 0.0, 1.0);
    // the lights go on last, and thickest, except the dark strokes that draw the sulci into the wet paint at the end
    float rank = hash12(id * 3.1 + 5.0) + 1.2 * (1.0 - Tc) + 2.5 * sstep(0.75, 0.92, Tc);
    if (rank < r2) continue;
    // a few strokes laid with the palette knife, in the lights: broad, short and flat
    float knife = step(hash12(id * 4.1 + 2.0), 0.35 * (1.0 - sstep(0.2, 0.45, Tc)));
    vec2 a = pRot((hash12(id * 2.7 + 1.0) - 0.5) * 0.35) * dir, b = vec2(-a.y, a.x);
    float Lh = mix(2.4 + 1.3 * hash12(id + 7.1), 1.3 + 0.5 * hash12(id + 7.1), knife);
    float Wh = mix(0.72 + 0.26 * hash12(id + 2.2), 0.9 + 0.3 * hash12(id + 2.2), knife);
    float u = dot(q, a) / Lh, v = dot(q, b) / Wh;
    float tail = mix(1.0 - 0.45 * sstep(-0.3, 1.0, u), 1.0, knife);   // a brush is loaded at the start (u = -1), dragged thin at the end
    float vt = v / tail;
    float e = mix(pow(abs(u), 3.0) + vt * vt, pow(abs(u), 6.0) + pow(abs(v), 6.0), knife);
    float edge = (1.0 - sqrt(e)) * Wh * tail + 0.05 * (vnoise1(u * 9.0 + h * 40.0) - 0.5) * (1.0 - knife);
    float cov = sstep(-0.7 * upp, 0.7 * upp, edge);
    if (cov <= 0.0) continue;
    // the paint: ochre in the light, madder in the shade, the two meeting stroke by stroke on the flanks
    float fam = step(hash12(id * 6.1 + 4.0), 0.25 + 0.75 * sstep(0.28, 0.6, Tc));
    vec3 c = imPaint(clamp(Tc + 0.26 * (h - 0.5) - 0.05, -0.2, 1.0), fam);
    float streak = sstep(0.55, 0.8, vnoise2(vec2(v * 3.0, u * 0.6) + id * 3.7)) * (1.0 - knife);   // the other paint, unmixed
    c = mix(c, imPaint(clamp(Tc - 0.12, 0.0, 1.0), 1.0 - fam), 0.4 * streak);
    // relief: a brush stroke is heaped at its loaded start and along its edges and combed into ridges by the bristles
    // (coarse ones and fine ones, each fading out where it gets finer than a pixel); a knife stroke is a smooth tilted
    // plane with a ridge where the paint was pushed off its edge; every stroke ends in a lip where its paint drops
    float vv = v * Wh + 0.12 * vnoise1(u * 2.5 + h * 30.0);
    float comb = 0.9 * cos(6.2831853 * vv / 0.42) * (1.0 - sstep(0.12, 0.2, upp))
               + 0.5 * cos(6.2831853 * vv / 0.22 + 2.0 * vnoise1(u * 4.0 + h * 11.0)) * (1.0 - sstep(0.05, 0.09, upp));
    comb *= 0.55 + 0.45 * vnoise1(vv * 5.0 + h * 7.0);
    vec2 brush = (1.2 * v * v * v + comb * (1.0 - 0.5 * sstep(0.0, 1.0, u))) * b - 0.5 * (1.0 - sstep(-1.0, -0.4, u)) * a;
    float kr = exp(-pow((v - 0.82) / 0.1, 2.0));
    vec2 flat_ = 0.35 * normalize(a * (h - 0.5) + 0.5 * b) - 30.0 * (v - 0.82) * kr / Wh * b;
    vec2 out_ = normalize(3.0 * u * abs(u) / Lh * a + 2.0 * vt / (Wh * tail) * b + 1e-5);
    vec2 sl = mix(brush, flat_, knife) - 1.8 * (1.0 - sstep(0.0, 0.12, edge)) * out_;
    if (rank > r1) { r2 = r1; a2 = a1; c2 = c1; r1 = rank; a1 = cov; c1 = c; gh = sl; gloss = mix(0.3, 0.6, knife); }
    else { r2 = rank; a2 = cov; c2 = c; }
  }
  vec3 under = mix(vec3(0.36, 0.18, 0.10), vec3(0.80, 0.58, 0.34), 1.0 - T);   // the toned ground between strokes
  vec3 col = lin(mix(mix(under, c2, a2), c1, a1));
  vec3 n = normalize(s.n - 0.5 * vec3(gh, 0.0) * a1);
  vec3 key = normalize(vec3(-0.55, 0.62, 0.56));
  float wrap = clamp((dot(n, key) + 0.9) / 1.9, 0.0, 1.0);
  col *= 0.45 + 0.7 * wrap * (1.0 - 0.45 * rec);
  float spec = pow(max(dot(n, normalize(key + s.v)), 0.0), 70.0);
  return col + vec3(1.0, 0.96, 0.88) * spec * gloss * a1 * (1.0 - 0.7 * rec);
}`;

// ---------------------------------------------------------------- fresco
const FRESCO = PAINT + /* glsl */ `
// distance to the nearest wall between cells of a jittered 3D grid (the cracks)
float frCells(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 mr = vec3(0.0), mo = vec3(0.0);
  float md = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + 0.1 + 0.8 * pHash33(i + o) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mo = o; }
  }
  float wall = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = mo + vec3(float(x), float(y), float(z));
    vec3 r = o + 0.1 + 0.8 * pHash33(i + o) - f;
    vec3 dr = r - mr;
    if (dot(dr, dr) > 1e-5) wall = min(wall, dot(0.5 * (mr + r), normalize(dr)));
  }
  return wall;
}
vec3 frPaint(float T){   // Cennini's steps of each earth colour, light to dark, sRGB
  vec3 c = vec3(0.93, 0.84, 0.66);                                 // lime white with ochre
  c = mix(c, vec3(0.86, 0.65, 0.38), sstep(0.10, 0.22, T));        // yellow ochre
  c = mix(c, vec3(0.76, 0.41, 0.27), sstep(0.32, 0.44, T));        // red ochre
  c = mix(c, vec3(0.58, 0.22, 0.16), sstep(0.56, 0.68, T));        // sinopia
  return mix(c, vec3(0.34, 0.14, 0.12), sstep(0.80, 0.94, T));     // caput mortuum
}
vec3 shadeSurface(Surface s){
  vec3 P = pPos(s);
  float rec = brainRecess(s), wrap = brainWrap(s), px;
  // the painter's modelling, laid in broad strokes of the brush: light, and the whole of each sulcus (walls and floor,
  // so the folds read as lines, not as spots where only the floor is open)
  float lam = clamp(dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0, 1.0);
  float T = 0.55 * (1.0 - lam) + 0.42 * sstep(0.0, 0.03, s.around) + 0.2 * rec - 0.12 * sstep(-0.015, -0.07, s.around)
          + 0.09 * pFbm3(P * 0.3) + 0.04 * pNoise3(vec3(P.x * 0.6, P.y * 2.0, P.z * 0.6));
  vec3 col = mix(lin(frPaint(T)), lin(vec3(0.94, 0.89, 0.78)), 0.08);   // pigment bound in lime: chalky
  // lime plaster: sand grain and uneven absorption of the colour
  col *= (1.0 + 0.07 * pFbm3(P * 2.4)) * (1.0 - 0.07 * sstep(-0.2, 0.4, pFbm3(P * 0.12 + 4.0)));
  // worn crowns: the most exposed paint rubbed thin, the lime showing through on the grain
  float wear = sstep(-0.03, -0.14, s.around) * sstep(0.0, 0.35, pFbm3(P * 0.2 + 17.0) + 0.15) * sstep(0.45, 0.7, 0.5 + pFbm3(P * 1.8 + 3.0));
  vec3 lime = lin(vec3(0.93, 0.90, 0.84)) * (1.0 + 0.08 * pFbm3(P * 3.0));
  col = mix(col, lime, 0.7 * wear);
  // giornate: the plaster was laid a day's patch at a time, and the seams between the patches show as faint lines
  float gd = pDist(pFbm3(P * 0.035 + 50.0), px);
  col *= 1.0 - 0.2 * pCover(gd, 0.05, px);
  // salts: damp drew lime to the surface as a white bloom that veils the colour in patches, with a darker tide line
  float saltF = pFbm3(P * 0.07 + 31.0) + 0.25 * pFbm3(P * 0.5 + 2.0) - 0.12;
  float sd0 = pDist(saltF, px);
  col = mix(col, lime, 0.55 * sstep(0.0, 0.25, saltF));
  col *= 1.0 - 0.12 * pCover(sd0, 0.1, px) * step(saltF, 0.0);
  // craquelure: a coarse net of cracks over most of the wall, and a fine one in places
  float w1 = frCells(P * 0.22 + 0.3 * vec3(pNoise3(P * 0.4), pNoise3(P * 0.4 + 7.0), pNoise3(P * 0.4 + 3.0)));
  float crack = pCover(pDist(w1 / 0.22, px), 0.055, px) * sstep(-0.3, 0.0, pNoise3(P * 0.15 + 1.0));
  float w2 = frCells(P * 0.6);
  crack = max(crack, 0.8 * pCover(pDist(w2 / 0.6, px), 0.03, px) * sstep(0.05, 0.3, pNoise3(P * 0.1 + 21.0)));
  col = mix(col, lin(vec3(0.30, 0.21, 0.17)), crack * 0.85);
  col *= 1.0 - 0.15 * sstep(0.4, 0.9, rec);   // soot of centuries settled in the deepest folds
  // losses: the painted intonaco has fallen away in patches, baring the coarse arriccio beneath it with the painter's
  // red sinopia underdrawing of the sulci; the broken edge of the intonaco is a rim of white lime, its shadow inside
  float lossF = pFbm3(P * 0.16 + 11.0) + 0.7 * pNoise3(P * 0.04 + 3.0) + 0.12 * pNoise3(P * 1.2) - 0.2;
  float ld = pDist(lossF, px);
  float loss = sstep(-0.5 * px, 0.5 * px, lossF > 0.0 ? ld : -ld);
  vec3 arriccio = lin(vec3(0.86, 0.83, 0.77)) * (0.93 + 0.14 * pFbm3(P * 4.0)) * (1.0 - 0.08 * sstep(0.2, 0.6, pNoise3(P * 9.0)));
  float sd = pDist(s.around - 0.015 + 0.01 * pNoise3(P * 0.8), px);
  float sinopia = pCover(sd, 0.16 + 0.06 * pNoise3(P * 1.3 + 4.0), px) * (0.6 + 0.4 * sstep(-0.3, 0.3, pNoise3(P * 0.9 + 8.0)));
  arriccio = mix(arriccio, lin(vec3(0.66, 0.30, 0.22)), 0.85 * sinopia);
  arriccio *= 1.0 - 0.3 * pCover(ld, 0.12, px);
  col = mix(col, arriccio, loss);
  col = mix(col, lime * 1.05, pCover(ld, 0.06, px) * (1.0 - loss));
  return col * (0.62 + 0.45 * wrap * (1.0 - 0.4 * rec));
}`;

export const STYLES: ArtStyle[] = [
  makeStyle({
    id: 'pointillist', label: 'Seurat',
    technique: "Seurat's pointillism (1880s): separate round dots of unmixed colour side by side on the canvas, white, lemon, chrome yellow and orange in the light, cool rose, crimson and violet dots taking over towards the shade and filling the sulci, mixed only by the eye.",
    glsl: POINTILLIST,
    ink: { color: rgb('#4a2a6a'), color2: rgb('#4a2a6a'), width: 0.9, opacity: 0.45, softness: 0.7 },
  }),
  makeStyle({
    id: 'watercolour', label: 'watercolour',
    technique: 'Transparent watercolour: glazes of raw sienna, rose madder and violet laid one over another, each gyrus and each sulcus its own wash pooling darker at its drying edge, blooms where water ran back, pigment granulating in the hollows of cold-press paper, the lit crowns left as bare paper.',
    glsl: WATERCOLOUR,
    ink: { color: rgb('#8a7a70'), color2: rgb('#8a7a70'), width: 0.6, opacity: 0.3, softness: 0.6, pooling: 0.2, dissolveWidth: 5 },
  }),
  makeStyle({
    id: 'impasto', label: 'impasto',
    technique: 'Impasto oil painting: thick strokes laid along the gyri, darks first and lights on top, lead white and ochre in the light and madder in the shade, each streaked with the other paint, heaped at its edges and combed into ridges by the bristles that catch the light, flat palette-knife strokes on the lit crowns.',
    glsl: IMPASTO,
    ink: { color: rgb('#2a140c'), color2: rgb('#2a140c'), width: 1.1, opacity: 0.6, softness: 0.6 },
  }),
  makeStyle({
    id: 'fresco', label: 'fresco',
    technique: "Buon fresco: earth pigments laid into wet lime plaster in Cennini's steps of each colour, ochre crowns through red ochre to sinopia and caput mortuum in the sulci, worn, bloomed with salts and crazed by cracks, with losses down to the rough plaster that bare the red sinopia underdrawing.",
    glsl: FRESCO,
    ink: { color: rgb('#4a2a20'), color2: rgb('#4a2a20'), width: 1.2, opacity: 0.7, softness: 0.6 },
  }),
];
