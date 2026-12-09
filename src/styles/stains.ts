// cortexart's own brain styles, theme: stains. Helpers and the meaning of the surface signals: ./brain.ts.
//
// The brain as a stained specimen seen in light that passes through the dye and back from the pale tissue under it:
// each dye is an optical density per colour channel (Beer-Lambert, as in colour deconvolution of histology slides),
// its amount comes from the anatomy (dye pools in the concave sulcal floors and recesses, and the light path through
// the dyed layer is longer where the surface turns away), and each stain binds its own target, drawn as a texture
// fixed to the brain.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle } from './brain';

/** Shared GLSL of the stain styles. */
const STAIN = /* glsl */ `
vec3 stainT(vec3 od){ return exp2(-3.321928 * max(od, vec3(0.0))); }   // optical density (log10) -> fraction of light let through
float stainPath(Surface s, float k){   // path through the dyed layer: longer where the surface turns away from the viewer
  return mix(1.0, 1.0 / max(clamp(dot(s.n, s.v), 0.0, 1.0), 0.3), k);
}
// where dye pools: 0 on gyral crowns .. 1 in sulcal floors (concave curvature) and deep recesses
float stainFold(Surface s){
  return clamp(0.75 * sstep(-0.02, 0.15, s.around) + 0.6 * brainRecess(s) + 0.3 * sstep(0.1, 0.7, s.phys.x), 0.0, 1.0);
}
float stainLight(Surface s){ return 0.52 + 0.55 * brainWrap(s) * (1.0 - 0.45 * brainRecess(s)); }   // key light on the tissue
float stainFill(float d, float r, float px){ return 1.0 - sstep(r - px, r + px, d); }   // anti-aliased fill inside distance r
// a line of half-width r: never thinner than a pixel on screen, fainter instead
float stainLine(float d, float r, float px){ float w = max(r, 0.5 * px); return stainFill(d, w, px) * min(1.0, r / w); }
float stainSeg(vec2 p, vec2 a, vec2 b, out float t){
  vec2 pa = p - a, ba = b - a;
  t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * t);
}
mat2 stainRot(float a){ float c = cos(a), sn = sin(a); return mat2(c, sn, -sn, c); }
// scattered specks on a jittered grid of size g: coverage
float stainSpecks(vec2 p, float g, float prob, float r0, float px, float seed){
  vec2 i = floor(p / g);
  float v = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = i + vec2(float(x), float(y));
    if (hash12(id + seed) > prob) continue;
    vec2 c = (id + 0.15 + 0.7 * hash22(id + seed * 1.9)) * g;
    v = max(v, stainLine(length(p - c), r0 * (0.5 + hash12(id * 1.3 + seed)), px));
  }
  return v;
}
`;

// ---------------------------------------------------------------- golgi
const GOLGI = STAIN + /* glsl */ `
// one tapered process from a, at angle ang, length L, half-width w0 -> w1; tip returns its end
float gBranch(vec2 q, vec2 a, float ang, float L, float w0, float w1, float px, out vec2 tip){
  tip = a + L * vec2(cos(ang), sin(ang));
  float t;
  float d = stainSeg(q, a, tip, t);
  return stainLine(d, mix(w0, w1, t), px);
}
// a pyramidal neuron in its own frame (apical dendrite along +x): a drop-shaped soma, a long apical dendrite with
// oblique branches and a forked tuft, a skirt of basal dendrites forking twice, and a fine axon
float golgiPyramid(vec2 q, float h, float px){
  q += 0.4 * (vec2(vnoise2(q * 0.7 + h * 37.0), vnoise2(q * 0.7 + h * 53.0 + 9.0)) - 0.5);   // processes wander
  vec2 t1, t2, t3;
  float rs = 0.40 + 0.18 * hash11(h * 11.0 + 1.0);
  float ink = stainFill(length((q - vec2(0.14, 0.0)) * vec2(0.72, 1.0)), rs, px);
  float La = 3.4 + 1.6 * hash11(h * 17.0 + 2.0);
  ink = max(ink, gBranch(q, vec2(0.0), 0.0, La, 0.17, 0.07, px, t1));
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float side = mod(fk + floor(h * 4.0), 2.0) < 0.5 ? 1.0 : -1.0;
    float ang = side * (0.75 + 0.5 * hash11(h * 31.0 + fk));
    float L = 0.8 + 0.9 * hash11(h * 37.0 + fk);
    ink = max(ink, gBranch(q, vec2(La * (0.2 + 0.18 * fk), 0.0), ang, L, 0.075, 0.03, px, t2));
    ink = max(ink, gBranch(q, t2, ang - side * 0.5, L * 0.6, 0.03, 0.01, px, t3));
  }
  for (int k = 0; k < 2; k++) {
    float fk = float(k) * 2.0 - 1.0;
    float ang = fk * (0.3 + 0.25 * hash11(h * 23.0 + fk));
    ink = max(ink, gBranch(q, t1, ang, 1.1 + 0.9 * hash11(h * 29.0 + fk), 0.07, 0.035, px, t2));
    for (int m = 0; m < 2; m++) {
      float fm = float(m) * 2.0 - 1.0;
      ink = max(ink, gBranch(q, t2, ang + fm * 0.4 + (hash11(h * 59.0 + fk * 3.0 + fm) - 0.5) * 0.3,
                             0.6 + 0.8 * hash11(h * 61.0 + fk + fm * 5.0), 0.035, 0.01, px, t3));
    }
  }
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float ang = 3.14159 + (fk - 2.0) * 0.62 + (hash11(h * 41.0 + fk) - 0.5) * 0.35;
    ink = max(ink, gBranch(q, vec2(0.0), ang, 0.9 + 0.8 * hash11(h * 43.0 + fk), 0.13, 0.055, px, t1));
    for (int m = 0; m < 2; m++) {
      float fm = float(m) * 2.0 - 1.0;
      float a2 = ang + fm * (0.35 + 0.2 * hash11(h * 47.0 + fk + fm));
      float L2 = 0.6 + 0.7 * hash11(h * 53.0 + fk * 2.0 + fm);
      ink = max(ink, gBranch(q, t1, a2, L2, 0.055, 0.025, px, t2));
      ink = max(ink, gBranch(q, t2, a2 + fm * 0.3, L2 * 0.7, 0.025, 0.008, px, t3));
    }
  }
  return max(ink, gBranch(q, vec2(-rs * 0.7, 0.0), 3.14159 + (h - 0.5) * 0.25, 4.5, 0.03, 0.018, px, t1));
}
// the capricious impregnation: on a jittered grid of size C, some cells hold one black neuron, in patches; apical
// dendrites point outwards, to the brain's surface in the picture, as they point to the pia in a section
float golgiField(vec2 p, float C, float prob, float px, float seed){
  vec2 i = floor(p / C);
  float ink = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = i + vec2(float(x), float(y));
    if (hash12(id * 1.37 + seed) > prob * (0.4 + 1.2 * fbm2(id * 0.45 + seed))) continue;
    vec2 c = (id + 0.2 + 0.6 * hash22(id + seed * 3.1)) * C;
    vec2 d = p - c;
    if (dot(d, d) > C * C) continue;
    float ang = atan(c.y, c.x) + (hash12(id + seed * 5.7) - 0.5) * 1.4;
    ink = max(ink, golgiPyramid(stainRot(-ang) * d, hash12(id * 2.1 + seed * 7.3), px));
  }
  return ink;
}
vec3 shadeSurface(Surface s){
  float px = 0.75 * length(fwidth(s.canvas));
  vec2 p = s.canvas;
  float fold = stainFold(s);
  // dichromate-hardened tissue: honey amber, deeper and browner where it folds in, unevenly taken up
  float mott = fbm2(p * 0.11 + s.seed * 3.0);
  float path = stainPath(s, 0.6);
  float cAm = (0.55 + 1.5 * pow(fold, 1.3) + 0.7 * (mott - 0.5)) * path;
  vec3 col = stainT(vec3(0.08, 0.26, 0.95) * cAm + vec3(0.36, 0.5, 0.6) * 1.3 * pow(fold, 1.6) * path) * stainLight(s);
  // neurons deeper in the thick section, out of focus: soft brown shadows
  col = mix(col, col * lin(vec3(0.42, 0.28, 0.14)), 0.8 * golgiField(p + vec2(3.1, 5.3), 7.5, 0.5, px + 0.14, 23.0 + s.seed));
  // silver chromate: a few whole neurons turn black, and crystal specks settle on the block
  float ag = golgiField(p, 8.5, 0.62, px, 11.0 + s.seed);
  ag = max(ag, stainSpecks(p, 0.8, 0.04 + 0.12 * sstep(0.55, 0.8, mott), 0.09, px, 41.0 + s.seed));
  return mix(col, lin(vec3(0.07, 0.05, 0.035)), ag);
}`;

// ---------------------------------------------------------------- nissl
const NISSL = STAIN + /* glsl */ `
// outline of a cell body seen in a section: a lumpy round, drawn out to a point (the apical dendrite) along +y
float somaR(vec2 q, float r, float h, float apex){
  float a = atan(q.y, q.x), up = max(q.y, 0.0) / max(length(q), 1e-4);
  return r * (1.0 + 0.08 * sin(3.0 * a + h * 6.28) + 0.05 * sin(5.0 * a + h * 17.0)) * (1.0 + apex * pow(up, 6.0));
}
vec3 shadeSurface(Surface s){
  float px = 0.75 * length(fwidth(s.canvas));
  vec2 p = s.canvas;
  float fold = stainFold(s), path = stainPath(s, 0.55);
  // the neuropil takes a little of the cresyl violet, much more where it folds in
  float c = (0.24 + 0.95 * fold) * path;
  // neurons: lumpy cell bodies drawn out to an apex, granular with Nissl substance, a pale nucleus, a dark nucleolus
  vec2 i = floor(p);
  float dye = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = i + vec2(float(x), float(y));
    if (hash12(id + 5.3) > 0.45 + 0.45 * fold) continue;
    float h = hash12(id + 6.6);
    vec2 q = stainRot(-6.2831853 * hash12(id + 4.4)) * (p - id - 0.25 - 0.5 * hash22(id + 8.1));
    float r = 0.15 + 0.07 * h;
    float soma = stainFill(length(q), somaR(q, r, h, 1.1), px);
    vec2 qn = q - vec2(0.0, -0.1 * r);
    float v = soma * 1.7 * (0.75 + 0.5 * vnoise2(q * 20.0 + id));
    v = mix(v, 0.3, stainFill(length(qn), 0.45 * r, px) * soma);
    dye = max(dye, max(v, 2.6 * stainFill(length(qn), 0.12 * r + 0.015, px)));
  }
  // glia: small dark nuclei, everywhere between
  i = floor(p / 0.42);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = i + vec2(float(x), float(y));
    if (hash12(id + 15.3) > 0.2 + 0.5 * fold) continue;
    float h = hash12(id + 16.6);
    vec2 q = (p - (id + 0.15 + 0.7 * hash22(id + 18.1)) * 0.42) * vec2(1.0, 0.75 + 0.3 * h);
    dye = max(dye, 2.0 * stainFill(length(q), somaR(q, 0.035 + 0.035 * h, h, 0.0), px));
  }
  c += dye * (0.85 + 0.5 * fold) * mix(1.0, path, 0.5);
  return stainT(vec3(0.42, 0.85, 0.28) * c) * stainLight(s);
}`;

// ---------------------------------------------------------------- hande
const HANDE = STAIN + /* glsl */ `
vec3 shadeSurface(Surface s){
  float px = 0.75 * length(fwidth(s.canvas));
  vec2 p = s.canvas;
  float fold = stainFold(s), path = stainPath(s, 0.5);
  // eosin: the pink neuropil, finely fibrillar; haematoxylin gathers in the cell-dense depths of the sulci
  float fib = fbm2(stainRot(0.7) * p * vec2(3.2, 0.8) + s.seed);
  float cE = (0.34 + 0.25 * fold) * path * (0.6 + 0.8 * fib);
  float cH = (0.03 + 1.1 * pow(fold, 1.4)) * path;
  // nuclei: small dark glial nuclei; neurons with pink-purple cytoplasm, a paler nucleus, a nucleolus, a clear crescent
  float g = 0.95;
  vec2 i = floor(p / g);
  float addH = 0.0, addE = 0.0, clear = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = i + vec2(float(x), float(y));
    float kind = hash12(id * 1.7 + 3.0);
    if (kind > 0.6) continue;
    vec2 d = p - (id + 0.2 + 0.6 * hash22(id + 2.7)) * g;
    if (kind < 0.51) {
      float r = 0.085 + 0.045 * hash12(id + 1.1);
      float n = stainFill(length(d * vec2(1.0, 0.75 + 0.3 * hash12(id))), r, px);
      addH = max(addH, n * (1.7 + 0.8 * vnoise2(d * 40.0 + id)));
    } else {
      vec2 q = stainRot(-6.2831853 * hash12(id + 4.1)) * d;
      float r = 0.28 + 0.08 * hash12(id + 5.2);
      float e = length(q * vec2(1.0, 0.8)) - 0.3 * max(q.y, 0.0);   // drawn out to an apex along +y
      float body = stainFill(e, r, px);
      float nuc = stainFill(length(q - vec2(0.0, -0.06)), 0.12, px);
      addE = max(addE, body * (0.45 - 0.25 * nuc));
      addH = max(addH, body * (0.32 - 0.12 * nuc) + stainFill(length(q - vec2(0.0, -0.06)), 0.035, px) * 1.8);
      // shrinkage leaves a clear crescent beside the cell
      float side = sstep(0.1, 0.7, dot(normalize(q + 1e-4), vec2(cos(6.28 * hash12(id + 7.7)), sin(6.28 * hash12(id + 7.7)))));
      clear = max(clear, stainFill(e, r + 0.08, px) * (1.0 - body) * side * 0.8);
    }
  }
  cE = mix(cE + addE * path, 0.04, clear * 0.85);
  cH = mix(cH + addH * mix(1.0, path, 0.5), 0.0, clear * 0.85);
  return stainT(vec3(0.55, 0.75, 0.25) * cH + vec3(0.05, 0.85, 0.42) * cE) * stainLight(s);
}`;

// ---------------------------------------------------------------- carmine
const CARMINE = STAIN + /* glsl */ `
// wandering fibres: the level line of a smooth noise at 0.5, as a line of half-width w (canvas units)
float carmFibre(vec2 p, float w, float px){
  float n = fbm2(p);
  float g = max(fwidth(n) / max(length(fwidth(p)), 1e-6), 1e-4);   // |gradient| of the noise per canvas unit
  return stainLine(abs(n - 0.5) / g, w, px);
}
// multipolar cells: a body and five processes that fork and taper into the net (jittered grid of size C)
float carmCells(vec2 p, float C, float px, float seed){
  vec2 i = floor(p / C);
  float v = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = i + vec2(float(x), float(y));
    if (hash12(id + seed) > 0.55) continue;
    vec2 d = p - (id + 0.25 + 0.5 * hash22(id + seed * 2.3)) * C;
    if (dot(d, d) > C * C) continue;
    float h = hash12(id * 1.9 + seed);
    d += 0.5 * (vec2(vnoise2(d * 1.2 + h * 17.0), vnoise2(d * 1.2 + h * 29.0)) - 0.5);   // processes curve
    v = max(v, stainFill(length(d), 0.26 + 0.12 * h, px) * 1.4);
    for (int k = 0; k < 5; k++) {
      float fk = float(k), a = fk * 1.2566 + h * 6.28 + (hash11(h * 13.0 + fk) - 0.5) * 0.8, t;
      float L = 1.0 + 1.2 * hash11(h * 7.0 + fk);
      vec2 tip = L * vec2(cos(a), sin(a));
      v = max(v, stainLine(stainSeg(d, vec2(0.0), tip, t), mix(0.11, 0.03, t), px));
      for (int m = 0; m < 2; m++) {
        float a2 = a + (float(m) - 0.5) * 0.9;
        v = max(v, stainLine(stainSeg(d, tip, tip + 0.7 * L * vec2(cos(a2), sin(a2)), t), mix(0.03, 0.012, t), px));
      }
    }
  }
  return v;
}
vec3 shadeSurface(Surface s){
  float px = 0.75 * length(fwidth(s.canvas));
  float fold = stainFold(s), path = stainPath(s, 0.6);
  vec2 p = s.canvas;
  // the fine nerve fibre net of the grey matter: two felts of wandering fibres crossing
  float felt = max(carmFibre(p * 0.9 + 13.0 + s.seed, 0.035, px), carmFibre(stainRot(1.1) * p * 0.65 + 41.0 + s.seed, 0.045, px));
  float cells = carmCells(p, 4.2, px, 31.0 + s.seed);
  float mott = fbm2(p * 0.15 + s.seed * 5.0);
  float c = (0.72 + 1.6 * fold + 0.35 * (mott - 0.5)) * path;
  c += (0.6 * felt + 1.3 * cells) * mix(1.0, path, 0.5);
  return stainT(vec3(0.07, 0.95, 0.74) * c + vec3(0.25, 0.3, 0.2) * pow(fold, 1.5) * path) * stainLight(s);
}`;

export const STYLES: ArtStyle[] = [
  makeStyle({
    id: 'golgi', label: 'Golgi',
    technique: "Golgi's black reaction (1873): silver chromate blackens a capricious few whole neurons, crisp in focus or soft deeper in the section, every dendrite drawn and the apical one pointing outwards, on dichromate-amber tissue that browns into the sulci.",
    glsl: GOLGI,
    ink: { color: [0.16, 0.10, 0.05], color2: [0.22, 0.13, 0.05], width: 0.9, opacity: 0.75, softness: 0.5 },
  }),
  makeStyle({
    id: 'nissl', label: 'Nissl',
    technique: "Nissl's cresyl violet (1890s): every cell body takes the dye, a dense field of violet neurons with pale nuclei and dark glia on lilac neuropil, the dye pooling deep violet in the sulci.",
    glsl: NISSL,
    ink: { color: [0.24, 0.08, 0.32], color2: [0.30, 0.10, 0.38], width: 0.8, opacity: 0.6, softness: 0.5 },
  }),
  makeStyle({
    id: 'hande', label: 'H&E',
    technique: "Haematoxylin and eosin, the pathologist's stain: pink fibrillar eosin neuropil dotted with purple haematoxylin nuclei and pink-purple neurons, the haematoxylin gathering purple in the depths of the sulci.",
    glsl: HANDE,
    ink: { color: [0.30, 0.12, 0.35], color2: [0.36, 0.14, 0.40], width: 0.8, opacity: 0.55, softness: 0.5 },
  }),
  makeStyle({
    id: 'carmine', label: 'carmine',
    technique: "Gerlach's carmine (1858): crimson-stained multipolar cells whose processes merge into his continuous nerve net, a felt of fine wandering fibres, rose-red on the gyri and deep crimson in the sulci.",
    glsl: CARMINE,
    ink: { color: [0.35, 0.04, 0.08], color2: [0.42, 0.06, 0.10], width: 0.9, opacity: 0.65, softness: 0.5 },
  }),
];
