// cortexart's own brain styles, theme: maps. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/** Shared GLSL of the map styles: solid noise fixed to the brain (as materials.ts), lines of constant width, fold depth. */
const MAP = /* glsl */ `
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
// distance (mesh units, along the surface) to the zero set of field f, and the size px of a pixel across it
float mDist(float f, out float px){
  vec2 g = vec2(dFdx(f), dFdy(f));
  float gl = max(length(g), 1e-7);
  px = max(length(g.x * dFdx(brainPos()) + g.y * dFdy(brainPos())) / gl, 1e-5);
  return abs(f) / gl * px;
}
// coverage of a line of half-width w at distance d, box-filtered over one pixel px
float mCover(float d, float w, float px){ return clamp((min(d + 0.5 * px, w) - max(d - 0.5 * px, -w)) / px, 0.0, 1.0); }
// the same, never thinner than about a pixel on screen: fainter instead
float mLine(float d, float w, float px){ float ww = max(w, 0.6 * px); return mCover(d, ww, px) * min(1.0, w / ww); }
// mesh units per pixel on the picture plane
float mUpp(Surface s){ return max(0.5 * (fwidth(s.canvas.x) + fwidth(s.canvas.y)), 1e-5); }
// fold depth: 0 on gyral crowns .. 1 in sulcal floors (curvature for every fold, sulcal depth only inside sulci)
float mFold(Surface s){ return clamp(0.85 * sstep(-0.10, 0.16, s.around) + 0.25 * sstep(0.0, 1.5, s.phys.w), 0.0, 1.0); }
`;

// ---------------------------------------------------------------- hachure
const hachure = makeStyle({
  id: 'hachure',
  label: 'hachure',
  technique: 'Hachured relief map after Lehmann and the Dufour map (19th century): wedge-shaped strokes in brown ink run down every slope, thick at the head uphill and thinning to a point downhill, heavier the steeper the slope and the further it turns from a light in the upper left, the level crowns left as bare white paper.',
  glsl: MAP + /* glsl */ `
// a direction on the brain as it lies on s.canvas. uFrameX and uFrameY, the axes of s.canvas in brain space, are
// MolArt's G-buffer uniforms (renderer/shaders.ts), not part of its style API
vec2 hcDir(vec3 t){ return vec2(dot(t, uFrameX), dot(t, uFrameY)); }
// outward normal of the level ground the folds stand on: a rounded box of the brain's proportions (a superellipsoid)
vec3 hcGround(vec3 P){ vec3 q = P / vec3(0.8, 1.0, 0.86); return normalize(sign(q) * q * q / vec3(0.8, 1.0, 0.86)); }
// hachures: in each jittered cell of C canvas units one wedge pointing down the slope (dir, a unit canvas vector),
// len long, with half-width w at its head uphill and thinning to a point downhill; box-filtered over a pixel of upp units
float hcWedges(vec2 p, vec2 dir, float w, float len, float C, float upp, float seed){
  vec2 gi = floor(p / C), perp = vec2(-dir.y, dir.x);
  float cov = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 id = gi + vec2(float(x), float(y));
    vec2 d = p - (id + 0.5 + (hash22(id + seed) - 0.5) * 0.7) * C;
    float L = len * (0.75 + 0.5 * hash12(id * 1.37 + seed + 5.0));
    float u = dot(d, dir) / L + 0.5, v = abs(dot(d, perp));   // u: 0 at the head .. 1 at the point
    if (u < -0.2 || u > 1.0) continue;
    float ww = w * (1.0 - u), wv = max(ww, 0.5 * upp);
    float across = clamp((min(v + 0.5 * upp, wv) - max(v - 0.5 * upp, -wv)) / upp, 0.0, 1.0) * min(1.0, ww / wv);
    cov = max(cov, across * clamp(u * L / upp + 0.5, 0.0, 1.0));
  }
  return cov;
}
vec3 shadeSurface(Surface s){
  vec3 P = brainPos(), Pn = mPos(s), n = s.on, Z = normalize(cross(uFrameX, uFrameY));
  float upp = mUpp(s);
  // level ground: the brain's envelope, tipped a little towards the viewer of the canvas so that the whole brain
  // falls away to its outline; down runs down the slope along the surface, its length the slope (a sine)
  vec3 up = normalize(hcGround(P) + 0.5 * Z);
  vec3 down = dot(up, n) * n - up;
  float slope = length(down);
  vec2 dc = hcDir(down);
  float fore = length(dc) / max(slope, 1e-4);   // how much of a stroke's length the picture shows
  // Lehmann: the steeper the slope, the heavier its strokes, level ground bare; Dufour: slopes turned from a light
  // in the upper left heavier still
  float shade = sstep(0.6, -0.4, dot(n, normalize(-0.6 * uFrameX + 0.7 * uFrameY + 0.4 * Z)));
  float w = 0.27 * sstep(0.12, 0.28, slope) * (0.55 + 0.45 * sstep(0.25, 0.8, slope)) * (0.6 + 0.4 * shade)
          * (1.0 + 0.5 * sstep(0.35, 0.7, mFold(s))) * sstep(0.04, 0.2, fore);
  w = min(w, 0.33);   // the heads of neighbouring strokes stay apart: no blots in the steepest folds
  float cov = hcWedges(s.canvas, dc / max(length(dc), 1e-5), w, 2.3 * mix(0.45, 1.0, fore), 1.0, upp, s.seed);
  // survey paper: grey-white, a little clouded
  vec3 paper = mix(${L('#f0eee8')}, ${L('#e2dfd6')}, sstep(-0.2, 0.4, mFbm3(Pn * 0.05 + 7.0))) * (1.0 + 0.04 * mNoise3(Pn * 1.7));
  return mix(paper, ${L('#5e2c14')}, cov * 0.95);
}`,
  ink: { color: rgb('#5e2c14'), color2: rgb('#5e2c14'), width: 1.2, softness: 0.5, opacity: 0.85 },
});

// ---------------------------------------------------------------- mars
const mars = makeStyle({
  id: 'mars',
  label: 'Mars',
  technique: 'Mars from orbit under a low sun: rust and butterscotch dust with dark basalt albedo patches and cratered highlands on the gyri, canyons cut dark into the sulci, a white polar cap of frost over the top that breaks up into rime on the crowns below.',
  glsl: MAP + /* glsl */ `
// craters in cells of G mesh units through the brain, laid on the surface (normal n), radius rmin..rmax cells: a
// flat floor, a steep wall up to a sharp rim, an apron sloping away, a central peak in the big ones; adds the relief
// gradient (object space) and the bright ejecta
void mrCraters(vec3 P, vec3 n, float G, float prob, float rmin, float rmax, inout vec3 grad, inout float ejecta){
  vec3 i = floor(P / G);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = i + vec3(float(x), float(y), float(z));
    vec3 h = mHash33(id + 17.0 + G);
    if (h.x > prob) continue;
    vec3 d = P - (id + 0.2 + 0.6 * mHash33(id * 1.7 + 3.0 + G)) * G;
    d -= dot(d, n) * n;
    float R = G * mix(rmin, rmax, h.y * h.y);
    float r = length(d) / R;
    if (r > 1.8) continue;
    float dH = 1.6 * sstep(0.45, 0.95, r) * (1.0 - sstep(0.95, 1.02, r))
             - 0.6 * sstep(1.0, 1.12, r) * (1.0 - sstep(1.12, 1.8, r))
             - step(1.0, R) * 10.0 * r * (1.0 - sstep(0.1, 0.16, r));
    grad += dH * d / max(length(d), 1e-5);
    ejecta = max(ejecta, sstep(1.0, 1.1, r) * (1.0 - sstep(1.1, 1.8, r)) * (0.4 + 0.6 * h.z));
  }
}
vec3 shadeSurface(Surface s){
  vec3 P = mPos(s), Q = brainPos();
  float rec = brainRecess(s), h = mFold(s);
  float high = 1.0 - sstep(0.2, 0.45, h);   // the highlands: gyri
  vec3 n = s.on, grad = vec3(0.0);
  float ejecta = 0.0;
  mrCraters(P, n, 7.0, 0.3, 0.12, 0.28, grad, ejecta);
  mrCraters(P, n, 2.2, 0.08, 0.1, 0.2, grad, ejecta);
  // rough ground: the normal tilted at random on a fine scale; matte, lit by a low sun from the upper left
  vec3 rough = vec3(mNoise3(P * 1.4), mNoise3(P * 1.4 + 5.2), mNoise3(P * 1.4 + 9.4)) + 0.5 * vec3(mNoise3(P * 3.1), mNoise3(P * 3.1 + 2.7), mNoise3(P * 3.1 + 6.1));
  vec3 nb = normalize(n - 0.4 * grad * high + 0.22 * rough * (0.4 + 0.6 * high));
  float sun = sstep(-0.15, 1.0, dot(nb, s.objKey));
  // dust: butterscotch and rust in drifts; dark basalt plains in broad patches with wind-streaked edges
  vec3 dust = mix(${L('#b0532a')}, ${L('#d99a62')}, sstep(-0.3, 0.3, mFbm3(P * 0.08 + 2.0)));
  dust *= 1.0 + 0.16 * mFbm3(P * 0.6 + 4.0);
  vec3 w = P * 0.022 + 11.0;
  w += 1.0 * vec3(mNoise3(w * 2.0), mNoise3(w * 2.0 + 7.0), mNoise3(w * 2.0 + 13.0));
  float alb = mFbm3(w) + 0.08 * mNoise3(P * vec3(0.9, 0.12, 0.9));
  dust = mix(dust, ${L('#5c3b2f')} * (0.9 + 0.3 * mNoise3(P * 0.9)), 0.72 * sstep(-0.02, 0.1, alb));
  dust = mix(dust, ${L('#efc093')}, 0.35 * ejecta * high);
  // canyons: layered walls of red-brown rock down into dark floors
  float canyon = clamp(sstep(0.3, 0.75, h) + 0.3 * rec, 0.0, 1.0);
  vec3 wall = mix(${L('#8a3e22')}, ${L('#b8673c')}, 0.5 + 0.5 * sin(h * 30.0 + 3.0 * mNoise3(P * 0.3)));
  vec3 c = mix(dust, wall, sstep(0.22, 0.45, h));
  c = mix(c, ${L('#3e1a0d')}, sstep(0.5, 0.95, canyon));
  c *= 0.16 + 0.92 * sun * (1.0 - 0.45 * rec);
  // frost: thin rime on the highest crowns, thickening over the top of the brain into a cap that the canyons cut
  float pole = sstep(10.0, 30.0, Q.z + 14.0 * mFbm3(P * 0.06 + 9.0));
  float f = sstep(0.4, 0.12, h) * (0.3 + 0.75 * pole) + 0.3 * mFbm3(P * 0.22 + 5.0) + 0.08 * mNoise3(P * 1.6);
  c = mix(c, ${L('#f6efe9')} * (0.3 + 0.75 * sun), sstep(0.5, 0.6, f) * mix(0.6, 0.93, pole));
  // grain of the dust and a thin haze on the lit limb
  c *= 1.0 + 0.1 * mNoise3(P * 3.0);
  return mix(c, ${L('#f0d5bd')}, 0.35 * pow(brainRim(s), 5.0) * sun);
}`,
  ink: { color: rgb('#3a1c10'), color2: rgb('#3a1c10'), width: 0.9, softness: 0.7, opacity: 0.6 },
});

// ---------------------------------------------------------------- nightlights
const nightlights = makeStyle({
  id: 'nightlights',
  label: 'night lights',
  technique: 'The Earth at night from orbit (Black Marble): moonlit slate-grey uplands and black valleys, a road of lamps and towns strung as separate points of gold and white light along every sulcus, thickening into a few glowing metropolitan regions.',
  glsl: MAP + /* glsl */ `
// one light: a sharp point of radius r at distance d (never smaller than a pixel: dimmer instead) in a soft halo,
// sodium gold to white by tint, brighter and wider-haloed the bigger it is (size 0 .. 1)
vec3 nlPoint(float d, float r, float px, float tint, float size){
  float rr = max(r, 0.7 * px);
  float core = (1.0 - sstep(rr - 0.5 * px, rr + 0.5 * px, d)) * sqrt(r / rr) * (0.7 + 0.6 * tint);
  return mix(${L('#ffd27a')}, ${L('#fffaee')}, tint) * core * 2.0 + ${L('#e8a84a')} * exp(-d * d / (r * r * 8.0)) * (0.25 + 1.2 * size) * 0.3;
}
// scattered lights in cells of G mesh units through the brain: a cell lights when its rank falls below the local
// density; a few are big (radius rmax), most small (rmin)
vec3 nlLights(vec3 P, float G, float dens, float px, float seed, float rmin, float rmax){
  vec3 i = floor(P / G), sum = vec3(0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = i + vec3(float(x), float(y), float(z));
    vec3 h = mHash33(id + seed);
    float on = sstep(h.x, h.x + 0.08, dens), size = h.y * h.y * h.y;
    if (on > 0.0) sum += on * nlPoint(length(P - (id + 0.1 + 0.8 * mHash33(id * 1.31 + seed + 4.0)) * G), mix(rmin, rmax, size), px, h.z, size);
  }
  return sum;
}
// gradient of a field along the surface (brain space, per mesh unit), from its screen derivatives
vec3 nlGrad(float f){
  vec3 px = dFdx(brainPos()), py = dFdy(brainPos());
  float fx = dFdx(f), fy = dFdy(f), a = dot(px, px), b = dot(px, py), c = dot(py, py);
  return ((c * fx - b * fy) * px + (a * fy - b * fx) * py) / max(a * c - b * b, 1e-14);
}
// the lights of a road: the road is the line on the surface (normal n) where field f, of gradient g, is zero; each
// cell of G mesh units that it passes sets one round light on it, where the road comes nearest the cell's site:
// most are lamps (radius rmin), a few towns (up to rmax)
vec3 nlRoad(vec3 P, vec3 n, float f, vec3 g, float G, float px, float seed, float rmin, float rmax){
  float gm = length(g);
  if (gm < 1e-6) return vec3(0.0);   // flat field: no road here
  float d = f / gm;   // distance to the road along the surface
  vec3 ac = g / gm, al = normalize(cross(n, ac)), i = floor(P / G), sum = vec3(0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = i + vec3(float(x), float(y), float(z));
    vec3 h = mHash33(id + seed), q = P - (id + 0.15 + 0.7 * mHash33(id * 1.31 + seed + 4.0)) * G;
    if (length(vec2(d - dot(q, ac), dot(q, n))) > 0.55 * G) continue;   // the road passes this site by
    float size = h.y * h.y;
    sum += nlPoint(length(vec2(dot(q, al), d)), mix(rmin, rmax, size), px, h.z, size);
  }
  return sum;
}
vec3 shadeSurface(Surface s){
  vec3 P = mPos(s);
  float rec = brainRecess(s), h = mFold(s), px = mUpp(s);
  // the land in moonlight: every crown catches it, the valleys lie black
  float lit = (0.3 + 0.7 * brainWrap(s)) * (1.0 - 0.9 * rec) * (1.0 - 0.8 * sstep(0.1, 0.5, h));
  vec3 c = mix(${L('#020203')}, ${L('#4b4c4f')}, pow(lit, 1.2)) * (0.85 + 0.3 * mFbm3(P * 0.08));
  // a few metropolitan regions with wide dark country between them
  float urban = sstep(0.04, 0.22, mFbm3(P * 0.07 + 3.0) + 0.08 * mNoise3(P * 0.3));
  // a road runs up every valley, along one side of its floor (where the surface has turned concave): a chain of
  // lamps and towns
  float f = s.around - 0.018;
  vec3 g = nlGrad(f);
  vec3 light = nlRoad(P, s.on, f, g, 0.9, px, 7.0, 0.15, 0.24 + 0.06 * urban) * step(0.0, dot(g, vec3(0.35, -0.45, 0.82)));
  // in the metropolitan regions the towns fill the valleys and spill onto the lower slopes, around bright cities
  float valley = clamp(sstep(0.25, 0.5, h) + 0.4 * rec, 0.0, 1.0);
  light += nlLights(P, 0.42, urban * (0.15 + 0.75 * valley), px, 11.0, 0.05, 0.11);
  light += nlLights(P + 0.7, 1.3, urban * (0.1 + 0.8 * valley), px, 23.0, 0.14, 0.36);
  c += ${L('#c87a2a')} * urban * (0.15 + 0.85 * valley) * 0.2;   // their sprawl: a soft gold haze
  return c + light;
}`,
  ink: { color: rgb('#d8b27a'), color2: rgb('#d8b27a'), width: 1.4, softness: 1.4, opacity: 0.5 },
});

// ---------------------------------------------------------------- geology
const geology = makeStyle({
  id: 'geology',
  label: 'geological map',
  technique: 'Geological map: folded beds cut by the folds of the cortex into outcrop bands of flat red, ochre, violet and pink with fine black boundaries, dotted sandstones and strike-and-dip symbols, pale yellow alluvium along the sulci and two heavy faults, over a faint hillshade.',
  glsl: MAP + /* glsl */ `
vec3 geBed(float i){   // map colours of the beds, i = 0..8
  vec3 c = ${L('#eaa99c')};
  c = mix(c, ${L('#c95a4c')}, step(0.5, i));
  c = mix(c, ${L('#e2b862')}, step(1.5, i));
  c = mix(c, ${L('#a887c2')}, step(2.5, i));
  c = mix(c, ${L('#f0d4a4')}, step(3.5, i));
  c = mix(c, ${L('#d98ca2')}, step(4.5, i));
  c = mix(c, ${L('#bb7553')}, step(5.5, i));
  c = mix(c, ${L('#d0b3de')}, step(6.5, i));
  return mix(c, ${L('#e89c6e')}, step(7.5, i));
}
float geS(vec3 P){   // the bedding: shells round the brain (so the folds cut down through them), tilted and folded
  return 0.8 * 30.0 * length(P / vec3(28.7, 36.1, 31.0)) + 0.25 * P.z + 0.1 * P.y + 2.5 * sin(P.y * 0.09 + 0.5) * cos(P.x * 0.05);
}
// strike and dip symbols: in some cells of 4 mesh units, a bar along the strike of the beds with a short tick on the
// side they dip to, laid on the surface (normal n) where it passes the cell's centre; lines of half-width w
float geStrike(vec3 P, vec3 n, float w, float px){
  vec3 id = floor(P / 4.0);
  if (mHash33(id + 31.0).x > 0.4) return 0.0;
  vec3 c = (id + 0.25 + 0.5 * mHash33(id + 41.0)) * 4.0, d = P - c;
  if (abs(dot(d, n)) > 0.6) return 0.0;
  d -= dot(d, n) * n;
  vec2 e = vec2(0.5, 0.0);
  vec3 g = vec3(geS(c + e.xyy) - geS(c - e.xyy), geS(c + e.yxy) - geS(c - e.yxy), geS(c + e.yyx) - geS(c - e.yyx));
  g -= dot(g, n) * n;
  vec3 dip = g / max(length(g), 1e-5), strike = cross(n, dip);
  float a = abs(dot(d, strike)), b = dot(d, dip), ww = max(w, 0.6 * px);
  float bar = (1.0 - sstep(ww - 0.5 * px, ww + 0.5 * px, abs(b))) * (1.0 - sstep(0.7 - 0.5 * px, 0.7 + 0.5 * px, a));
  float tick = (1.0 - sstep(ww - 0.5 * px, ww + 0.5 * px, a)) * (1.0 - sstep(0.18 - 0.5 * px, 0.18 + 0.5 * px, abs(b - 0.18)));
  return max(bar, tick) * (w / ww);
}
// ornament dots (sandstone) in cells of G mesh units through the brain
float geDots(vec3 P, float G, float r, float px){
  vec3 i = floor(P / G);
  float v = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = i + vec3(float(x), float(y), float(z));
    float d = length(P - (id + 0.15 + 0.7 * mHash33(id + 5.0)) * G);
    float rr = max(r, 0.6 * px);
    v = max(v, (1.0 - sstep(rr - 0.5 * px, rr + 0.5 * px, d)) * (r / rr));
  }
  return v;
}
vec3 shadeSurface(Surface s){
  vec3 P = brainPos(), Ps = mPos(s);
  float S = geS(P) + 1.2 * mFbm3(Ps * 0.035);
  // two faults throw the beds down on one side; each wanders a little and dies out at its ends
  vec3 Pf = P + 2.5 * vec3(mNoise3(Ps * 0.04), mNoise3(Ps * 0.04 + 5.0), mNoise3(Ps * 0.04 + 9.0));
  float f1 = dot(Pf, normalize(vec3(0.15, 0.85, -0.5))) - 3.0, f2 = dot(Pf, normalize(vec3(-0.1, 0.55, 0.83))) + 12.0;
  float t1 = sstep(26.0, 12.0, abs(dot(P, vec3(0.0, -0.507, -0.862)) - 4.0));
  float t2 = sstep(22.0, 10.0, abs(P.x + 0.5 * P.y));
  S += 1.6 * step(0.0, f1) * t1 - 1.2 * step(0.0, f2) * t2;
  const float T = 2.0;
  float Sw = S + 0.4 * sin(S * 0.9);   // uneven thickness
  float k = mod(floor(Sw / T), 9.0), px = mUpp(s);
  vec3 c = geBed(k);
  // ornament: dotted sandstones
  float orn = geDots(Ps, 0.55, 0.075, px) * (step(3.5, k) * step(k, 4.5) + step(-0.5, k) * step(k, 0.5));
  c = mix(c, c * 0.45, orn);
  float pB, pA, p1, p2;
  float dB = mDist(sin(3.14159265 * Sw / T), pB);
  // alluvium along the sulcal channels
  float rec = brainRecess(s), h = mFold(s), a = h - 0.47 + 0.04 * mNoise3(Ps * 0.5);
  float alluv = sstep(-0.01, 0.01, a), dA = mDist(a, pA), d1 = mDist(f1, p1), d2 = mDist(f2, p2);
  // printed over a shaded relief: the slopes down into each sulcus darken; the flat valley floors stay pale
  c *= (0.6 + 0.5 * brainWrap(s)) * (1.0 - 0.3 * rec) * (1.0 - 0.3 * sstep(0.1, 0.45, h));
  c = mix(c, ${L('#f2e4a0')} * (0.8 + 0.2 * brainWrap(s)), alluv);
  float line = max(mLine(dB, 0.04, pB) * (1.0 - alluv), mLine(dA, 0.03, pA));
  line = max(line, mLine(d1, 0.15, p1) * sstep(0.0, 0.3, t1));
  line = max(line, mLine(d2, 0.15, p2) * sstep(0.0, 0.3, t2));
  line = max(line, geStrike(P, s.on, 0.06, px) * (1.0 - alluv));
  return mix(c, ${L('#1d1611')}, line);
}`,
  ink: { color: rgb('#1d1611'), color2: rgb('#1d1611'), width: 1.0, softness: 0.5, opacity: 0.9 },
});

export const STYLES: ArtStyle[] = [hachure, mars, nightlights, geology];
