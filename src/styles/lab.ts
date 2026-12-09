// cortexart's own brain styles, theme: lab. Helpers and the meaning of the surface signals: ./brain.ts.
//
// The brain as the laboratory and the clinic image it: a PET scan, a scanning electron micrograph, a confocal
// fluorescence image and a subtraction angiogram. Each is drawn from what the instrument measures, not from light.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** Shared GLSL: solid noise fixed to the brain (as materials.ts) and anti-aliased marks (as stains.ts). */
const LAB = /* glsl */ `
vec3 lHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float lGrad(vec3 i, vec3 f, vec3 o){ return dot(lHash33(i + o) * 2.0 - 1.0, f - o); }
float lNoise3(vec3 p){   // gradient noise, about -0.8 .. 0.8
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(lGrad(i, f, vec3(0.0, 0.0, 0.0)), lGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(lGrad(i, f, vec3(0.0, 1.0, 0.0)), lGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(lGrad(i, f, vec3(0.0, 0.0, 1.0)), lGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(lGrad(i, f, vec3(0.0, 1.0, 1.0)), lGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
float lFbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * lNoise3(p); p = p * 2.03 + vec3(13.7, 7.1, 3.3); a *= 0.5; } return s; }
vec3 lPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed, shifted by the seed
float lFill(float d, float r, float px){ return 1.0 - sstep(r - px, r + px, d); }   // anti-aliased fill inside distance r
// a line of half-width r: never thinner than a pixel on screen, fainter instead
float lLine(float d, float r, float px){ float w = max(r, 0.5 * px); return lFill(d, w, px) * min(1.0, r / w); }
float lSeg(vec2 p, vec2 a, vec2 b, out float t){
  vec2 pa = p - a, ba = b - a;
  t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * t);
}
mat2 lRot(float a){ float c = cos(a), sn = sin(a); return mat2(c, sn, -sn, c); }
`;

// ---------------------------------------------------------------- pet
/** FDG-PET: uptake, not light. The scanner's ~5 mm resolution mixes cortex with the CSF of the sulci, so uptake dips
 * softly into every sulcus; visual and parietal cortex run hottest, temporal poles and cerebellum cooler; the image
 * is blotchy with counting noise and blurred (wax frost) before it is coloured on an inferno-like scale. */
const pet = makeStyle({
  id: 'pet', label: 'PET',
  technique: 'FDG-PET glucose uptake on a false-colour scale from dark purple through red and orange to yellow: the cortex glows hottest on the crowns and in the visual cortex, uptake dips softly into the sulci where CSF dilutes the blurred, blotchy signal.',
  ink: { color: rgb('#2a0b36'), color2: rgb('#2a0b36'), width: 1.4, softness: 2.4, opacity: 0.6 },
  wax: { density: 5, clear: 0, frost: 6, behind: 1 },
  glsl: LAB + /* glsl */ `
vec3 petScale(float t){   // sRGB: dark purple .. purple .. crimson .. orange .. yellow .. pale yellow
  vec3 c = mix(vec3(0.090, 0.035, 0.200), vec3(0.259, 0.039, 0.408), sstep(0.00, 0.14, t));
  c = mix(c, vec3(0.416, 0.090, 0.431), sstep(0.14, 0.28, t));
  c = mix(c, vec3(0.576, 0.149, 0.404), sstep(0.28, 0.40, t));
  c = mix(c, vec3(0.737, 0.216, 0.329), sstep(0.40, 0.52, t));
  c = mix(c, vec3(0.867, 0.318, 0.227), sstep(0.52, 0.63, t));
  c = mix(c, vec3(0.953, 0.471, 0.098), sstep(0.63, 0.74, t));
  c = mix(c, vec3(0.988, 0.647, 0.039), sstep(0.74, 0.84, t));
  c = mix(c, vec3(0.965, 0.843, 0.275), sstep(0.84, 0.93, t));
  return mix(c, vec3(0.988, 1.000, 0.643), sstep(0.93, 1.00, t));
}
vec3 shadeSurface(Surface s){
  vec3 P = brainPos();
  float fold = clamp(sstep(-0.12, 0.18, s.around) + 0.6 * brainRecess(s), 0.0, 1.0);
  float u = 0.66 - 0.36 * fold;
  float occ = sstep(-18.0, -30.0, P.y);
  float par = sstep(-2.0, -14.0, P.y) * sstep(4.0, 16.0, P.z);
  float tpole = sstep(6.0, 16.0, P.y) * sstep(-4.0, -12.0, P.z);
  float cereb = sstep(-8.0, -14.0, P.z) * sstep(-8.0, -14.0, P.y);
  float temp = sstep(-2.0, -8.0, P.z) * sstep(-14.0, -6.0, P.y);
  u += 0.24 * occ + 0.12 * par - 0.08 * temp - 0.10 * tpole - 0.10 * cereb;
  u += 0.22 * lFbm3(lPos(s) * 0.10) + 0.05 * lNoise3(lPos(s) * 0.4);
  return lin(petScale(clamp(u, 0.0, 1.0))) * (0.84 + 0.22 * brainWrap(s));
}`,
});

// ---------------------------------------------------------------- sem
/** Scanning electron micrograph (secondary electrons). The yield rises as the beam strikes the surface at a glancing
 * angle (about 1/cos), so the outline and the walls glow; the lips of the sulci glow more (edge effect); the
 * Everhart-Thornley detector sits to one side, so faces turned away from it and the sulcal floors, whose electrons
 * cannot reach it, fall dark. */
const sem = makeStyle({
  id: 'sem', label: 'SEM',
  technique: 'Scanning electron micrograph: a grey secondary-electron signal that rises where the beam grazes the surface, so the outline and the lips of every sulcus glow, faces turned from the side detector fall into shadow, the sulcal floors stay black, and a fine grain fixed to the brain stands in for the scan noise.',
  ink: { color: rgb('#161616'), color2: rgb('#161616'), width: 1.0, softness: 0.5, opacity: 0.7 },
  glsl: LAB + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 P = lPos(s);
  float c = s.around;
  float nv = clamp(dot(s.n, s.v), 0.0, 1.0);
  float yield = 0.16 + 0.14 / max(nv, 0.13);
  // edge effect: brightest on the wall just above the sulcal floor, rising from the crown and falling into the crevice
  float lip = sstep(-0.045, 0.015, c) * (1.0 - sstep(0.015, 0.06, c));
  yield += 0.36 * lip * lip;
  float toward = clamp(dot(s.n, normalize(vec3(0.6, 0.65, 0.45))) * 0.5 + 0.5, 0.0, 1.0);
  float I = yield * (0.25 + 1.2 * toward);
  I *= 1.0 - 0.92 * clamp(sstep(0.03, 0.10, c) + 0.8 * brainRecess(s), 0.0, 1.0);
  I *= 1.0 + 0.25 * (0.6 * lNoise3(P * 6.0) + 0.4 * lNoise3(P * 14.0));
  return lin(vec3(clamp(I, 0.0, 1.0)));
}`,
});

// ---------------------------------------------------------------- fluorescence
/** Confocal immunofluorescence: two labelled cell populations glowing on dark tissue, each with a sharp core and
 * an out-of-focus halo; the detector saturates where they are bright or overlap. */
const fluorescence = makeStyle({
  id: 'fluorescence', label: 'fluorescence',
  technique: 'Confocal immunofluorescence: magenta-labelled neurons with glowing dendrites and yellow star-shaped glia on near-black tissue, overlaps saturating to white, a dim autofluorescent haze on the gyri and darkness in the sulci.',
  ink: { color: rgb('#050307'), color2: rgb('#050307'), width: 0.8, softness: 0.5, opacity: 0.8 },
  glsl: LAB + /* glsl */ `
// a neuron in its own frame (apical dendrite along +y): x = core coverage, y = distance to the cell (for the halo)
vec2 flNeuron(vec2 q, float h, float px){
  float rs = 0.28 + 0.10 * hash11(h * 7.0 + 1.0);
  float ds = length(q * vec2(1.0, 0.8)) - rs;
  float core = lFill(ds, 0.0, px), dmin = ds, t;
  // the apical dendrite, bending once, with a forked tuft
  vec2 mid = vec2(0.6 * (hash11(h * 3.0) - 0.5), 1.2 + 0.6 * hash11(h * 5.0));
  vec2 tip = mid + vec2(0.8 * (hash11(h * 4.0) - 0.5), 1.2 + 0.8 * hash11(h * 6.0));
  float d = lSeg(q, vec2(0.0), mid, t), w = mix(0.10, 0.07, t);
  core = max(core, lLine(d, w, px)); dmin = min(dmin, d - w);
  d = lSeg(q, mid, tip, t); w = mix(0.07, 0.035, t);
  core = max(core, lLine(d, w, px)); dmin = min(dmin, d - w);
  for (int k = 0; k < 2; k++) {
    float sd = float(k) * 2.0 - 1.0;
    d = lSeg(q, tip, tip + vec2(sd * (0.4 + 0.4 * hash11(h * 9.0 + sd)), 0.6 + 0.5 * hash11(h * 8.0 + sd)), t);
    w = mix(0.035, 0.012, t);
    core = max(core, lLine(d, w, px)); dmin = min(dmin, d - w);
  }
  // basal dendrites
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float ang = 3.14159 + (fk - 2.0) * 0.6 + (hash11(h * 11.0 + fk) - 0.5) * 0.5;
    float L = 0.8 + 0.9 * hash11(h * 13.0 + fk);
    vec2 b = L * vec2(sin(ang), cos(ang));
    d = lSeg(q, vec2(0.0), b, t); w = mix(0.07, 0.02, t);
    core = max(core, lLine(d, w, px)); dmin = min(dmin, d - w);
  }
  return vec2(core, dmin);
}
// an astrocyte: a small body and many thin processes radiating
vec2 flGlia(vec2 q, float h, float px){
  q *= 0.6;   // astrocytes drawn at 1/0.6 the size of the unit cell
  float rs = 0.09 + 0.05 * hash11(h * 3.0 + 2.0);
  float ds = length(q) - rs;
  float core = lFill(ds, 0.0, px), dmin = ds, t;
  for (int k = 0; k < 6; k++) {   // each process kinks once and thins out
    float fk = float(k);
    float ang = fk * 1.0472 + h * 6.28 + (hash11(h * 17.0 + fk) - 0.5) * 0.9;
    float L = 0.25 + 0.6 * hash11(h * 19.0 + fk);
    vec2 m = L * vec2(cos(ang), sin(ang));
    float ang2 = ang + (hash11(h * 23.0 + fk) - 0.5) * 1.4;
    float d = lSeg(q, vec2(0.0), m, t), w = mix(0.04, 0.02, t);
    core = max(core, lLine(d, w, px)); dmin = min(dmin, d - w);
    d = lSeg(q, m, m + 0.6 * L * vec2(cos(ang2), sin(ang2)), t); w = mix(0.02, 0.008, t);
    core = max(core, lLine(d, w, px)); dmin = min(dmin, d - w);
  }
  return vec2(core, dmin);
}
// cells on a jittered grid of size C: x = core, y = halo
vec2 flField(vec2 p, float C, float prob, float px, float seed, float kind){
  vec2 i = floor(p / C), r = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = i + vec2(float(x), float(y));
    if (hash12(id * 1.37 + seed) > prob) continue;
    vec2 q = p - (id + 0.2 + 0.6 * hash22(id + seed * 3.1)) * C;
    if (dot(q, q) > 4.0 * C * C) continue;
    float h = hash12(id * 2.1 + seed * 7.3);
    q = lRot(-6.2831853 * hash12(id + seed * 5.7)) * q;
    vec2 c = kind < 0.5 ? flNeuron(q, h, px) : flGlia(q, h, px);
    r.x = max(r.x, c.x * (0.65 + 0.35 * h));
    r.y = max(r.y, exp(-max(c.y, 0.0) / 0.22) * (0.65 + 0.35 * h));
  }
  return r;
}
vec3 shadeSurface(Surface s){
  float px = 0.75 * length(fwidth(s.canvas));
  vec2 p = s.canvas;
  float fold = clamp(sstep(-0.03, 0.07, s.around) + brainRecess(s), 0.0, 1.0), crown = 1.0 - fold;
  float on = sstep(0.1, 0.8, crown);
  vec3 MAG = vec3(1.0, 0.06, 0.78), YEL = vec3(1.0, 0.70, 0.04);
  // dim autofluorescence and out-of-focus labelled neuropil on the gyri; the sulci stay black
  float haze = pow(crown, 1.5) * (0.55 + 0.45 * brainWrap(s)) * (0.75 + 0.5 * fbm2(p * 0.3 + s.seed));
  vec3 light = vec3(0.004, 0.002, 0.005) + MAG * 0.035 * haze;
  vec2 nb = flField(p + vec2(1.7, 2.9), 4.6, 0.35, px + 0.3, 13.0 + s.seed, 0.0);   // deeper, out of focus
  vec2 n = flField(p, 4.4, 0.42, px, 7.0 + s.seed, 0.0);
  vec2 g = flField(p + vec2(0.6, 0.3), 3.0, 0.30, px * 0.6, 29.0 + s.seed, 1.0);
  light += MAG * (0.30 * nb.x + 0.08 * nb.y) * on;
  light += MAG * (2.0 * n.x + 0.40 * n.y) * on;
  light += YEL * (2.0 * g.x + 0.35 * g.y) * on;
  return 1.0 - exp(-1.2 * light);
}`,
});

// ---------------------------------------------------------------- angiogram
/** Digital subtraction angiogram, arterial phase, carotid injection. In brain units (bbox-centred RAS, as in wax):
 * the middle cerebral artery runs in the Sylvian fissure (from about y 10.8, z -5.9 back and up), its branches cross
 * the hemisphere above and below it as two fans whose centres are hidden inside the brain; each fan has trunks at
 * the integers of its coordinate and four generations of branches that peel off a parent and run out on their own
 * lines in between; anterior and posterior cerebral fans cross them. Absorbance follows the chord through each round
 * vessel, so wide vessels are darker, and adds where vessels cross. The anatomy itself is subtracted away, except for
 * the faint relief a slightly misregistered mask leaves (an emboss of the view-space normal). */
const angiogram = makeStyle({
  id: 'angiogram', label: 'angiogram',
  technique: 'Digital subtraction angiogram: the middle cerebral artery runs dark in the Sylvian fissure and branches over the hemisphere in a tree of tapering vessels, darker the wider they are and crossed by anterior and posterior cerebral branches, on subtraction grey where a slightly misregistered mask leaves the folds as a faint relief.',
  ink: { color: rgb('#4a4a4a'), color2: rgb('#4a4a4a'), width: 0.9, softness: 0.6, opacity: 0.55 },
  glsl: LAB + /* glsl */ `
// coverage of a line of half-width w at distance d, box-filtered over a pixel of width fw (same units), weighted by
// the chord through a round vessel where it is wide enough to show it
float agVessel(float d, float w, float fw){
  float cov = clamp((min(d + 0.5 * fw, w) - max(d - 0.5 * fw, -w)) / fw, 0.0, 1.0);
  float prof = sqrt(max(1.0 - d * d / max(w * w, 1e-8), 0.0));
  return cov * mix(1.0, 0.45 + 0.55 * prof, sstep(1.0, 3.0, w / fw));
}
// a fan: a = fan coordinate (trunks at its integers 0..N), r = distance travelled out along the vessels (units),
// k = a-units per brain unit across the vessels, Q = brain-fixed position; returns the absorbance of the widest vessel
float agFan(float a, float r, float k, float N, float seed, vec3 Q, float fine){
  float ga = max(length(vec2(dFdx(a), dFdy(a))), 1e-6) + 0.05 * k;   // a pixel, and the slight blur of the image
  float A = 0.0;
  float n0 = floor(a + 0.5);
  if (n0 >= 0.0 && n0 <= N) {
    float re = 24.0 + 14.0 * hash11(n0 * 3.17 + seed);
    float w = 0.24 * (1.0 - 0.45 * sstep(0.0, re, r));
    float on = sstep(-0.5, 0.5, r) * (1.0 - sstep(re - 3.0, re, r));
    A = agVessel(abs(a - n0), w * k, ga) * on * w;
  }
  for (int gi = 1; gi <= 4; gi++) {
    float g = float(gi), sc = exp2(g);
    float u = a * sc, m0 = floor(0.5 * u);
    for (int j = -1; j <= 1; j++) {
      float n = 2.0 * (m0 + float(j)) + 1.0;
      if (n < 0.0 || n > N * sc) continue;
      vec2 id = vec2(n, g * 17.0 + seed);
      if (hash12(id) > 0.9) continue;
      float side = hash12(id + 3.7) < 0.5 ? -1.0 : 1.0;
      float rb = 0.5 + 4.0 * g + 4.0 * hash12(id + 5.1);
      float re = rb + 14.0 - 2.0 * g + (16.0 - 2.5 * g) * hash12(id + 8.3);   // the finest are short twigs
      float f = sstep(rb, rb + 2.2 / (sc * k), r);   // leaves its parent at about 24 degrees
      // once it has left its parent, each branch wanders on its own
      float own = 1.1 * pow(0.62, g) * lNoise3(Q * (0.14 * pow(1.5, g)) + vec3(n * 1.37, g * 5.3, seed));
      float L = n + side * (1.0 - f) + f * own * k * sc;
      float w = 0.24 * pow(0.72, g) * (1.0 - 0.45 * sstep(rb, re, r));
      float on = sstep(rb - 0.3, rb + 0.3, r) * (1.0 - sstep(re - 2.5, re, r));
      A = max(A, agVessel(abs(u - L), w * k * sc, ga * sc) * on * w * (gi >= 3 ? fine : 1.0));
    }
  }
  return A;
}
// fan coordinate of a point q (relative to the fan centre) around direction dir, spanning 'span' radians with N trunks
float agCoord(vec2 q, vec2 dir, float span, float N){
  return (atan(dir.x * q.y - dir.y * q.x, dot(dir, q)) / span + 0.5) * N;
}
vec3 shadeSurface(Surface s){
  vec3 P = brainPos(), Q = lPos(s);
  vec2 yz = P.yz, S0 = vec2(10.8, -5.9), along = vec2(-0.819, 0.573), up = vec2(0.573, 0.819);
  // the vessels wander: a smooth displacement (brain units) across them
  float wander = 2.4 * lNoise3(Q * 0.05) + 1.4 * lNoise3(Q * 0.13 + 3.0) + 0.5 * lNoise3(Q * 0.35 + 7.0);
  float wander2 = 2.0 * lNoise3(Q * 0.06 + 31.0) + 1.2 * lNoise3(Q * 0.15 + 37.0) + 0.4 * lNoise3(Q * 0.4 + 41.0);
  float v = dot(yz - S0, up) + 0.8 * lNoise3(Q * 0.08 + 11.0);   // above (+) / below (-) the fissure
  // MCA trunk in the fissure
  float tA = dot(yz - S0, along);
  float gv = max(length(vec2(dFdx(v), dFdy(v))), 1e-6) + 0.05;
  float wT = 0.30 * (1.0 - 0.3 * sstep(0.0, 22.0, tA));
  float trunk = agVessel(abs(v), wT, gv) * wT * sstep(-3.0, 0.0, tA) * (1.0 - sstep(20.0, 24.0, tA));
  // branches above the fissure (frontal, parietal, occipital) and below it (temporal)
  vec2 cU = S0 + along * 10.0 - up * 16.0, cL = S0 + along * 10.0 + up * 16.0;
  vec2 qU = yz - cU, qL = yz - cL;
  float rU = length(qU), rL = length(qL);
  const float NU = 10.0, SU = 3.4, NL = 5.0, SL = 1.7;
  float aU = agCoord(qU, normalize(vec2(-0.12, 1.0)), SU, NU), kU = NU / (SU * max(rU, 1.0));
  float aL = agCoord(qL, normalize(vec2(-0.45, -1.0)), SL, NL), kL = NL / (SL * max(rL, 1.0));
  // the fans lie in the side view (y, z): on faces turned up, front or back their fine branches would crowd, so they fade
  // (and the cerebellum, which a carotid injection does not fill, keeps only the larger vessels passing it)
  float fine = sstep(0.2, 0.5, abs(s.on.x)) * (1.0 - sstep(-8.0, -14.0, P.z) * sstep(-8.0, -14.0, P.y));
  float AU = agFan(aU + wander * kU, v, kU, NU, 3.0 + s.seed, Q, fine) * sstep(-0.5, 0.5, v);
  float AL = agFan(aL + wander * kL, -v, kL, NL, 9.0 + s.seed, Q, fine) * sstep(0.5, -0.5, v);
  // anterior cerebral artery: from the front of the corpus callosum up over the crown (seen where it spills over the
  // top); posterior cerebral artery: back to the occipital lobe. They cross the middle cerebral branches.
  vec2 qA = yz - vec2(16.0, -2.0), qP = yz - vec2(-6.0, -12.0);
  float rA = length(qA), rP = length(qP);
  const float NA = 5.0, SA = 1.6, NP = 5.0, SP = 1.9;
  float aA = agCoord(qA, normalize(vec2(-0.3, 1.0)), SA, NA), kA = NA / (SA * max(rA, 1.0));
  float aP = agCoord(qP, normalize(vec2(-1.0, 0.25)), SP, NP), kP = NP / (SP * max(rP, 1.0));
  float AA = agFan(aA + wander2 * kA, rA - 12.0, kA, NA, 21.0 + s.seed, Q, fine) * sstep(6.0, 12.0, P.z);
  float AP = agFan(aP + wander2 * kP, rP - 10.0, kP, NP, 27.0 + s.seed, Q, fine) * sstep(-10.0, -18.0, P.y);
  // subtraction grey; the mask moved a little between the two exposures, so the brain shows as a faint relief
  float bg = 0.64 + 0.22 * dot(s.n.xy, normalize(vec2(-0.6, 0.8))) - 0.08 * sstep(0.03, 0.12, s.around);
  bg += 0.02 * lNoise3(Q * 4.0) + 0.012 * lNoise3(Q * 11.0);
  float T = exp(-7.0 * (max(AU, AL) + trunk + AA + AP));
  return lin(vec3(clamp(bg * T, 0.0, 1.0)));
}`,
});

export const STYLES: ArtStyle[] = [pet, sem, fluorescence, angiogram];
