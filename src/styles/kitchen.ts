// cortexart's own brain styles, theme: kitchen. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/**
 * Solid noise fixed to the brain (as `SOLID` in ./materials.ts), relief and grains filtered to the pixel. `brainPos()` is
 * the 3D position on the brain (1 unit = 2.5 mm), so skins, crusts and bubbles run through it and never slide with the view.
 */
const SOLID = /* glsl */ `
vec3 kHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float kGrad(vec3 i, vec3 f, vec3 o){ return dot(kHash33(i + o) * 2.0 - 1.0, f - o); }
float kNoise3(vec3 p){   // gradient noise, about -0.8 .. 0.8, with a smooth zero set
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(kGrad(i, f, vec3(0.0, 0.0, 0.0)), kGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(kGrad(i, f, vec3(0.0, 1.0, 0.0)), kGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(kGrad(i, f, vec3(0.0, 0.0, 1.0)), kGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(kGrad(i, f, vec3(0.0, 1.0, 1.0)), kGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
float kFbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * kNoise3(p); p = p * 2.03 + vec3(13.7, 7.1, 3.3); a *= 0.5; } return s; }
vec3 kPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed position, shifted by the seed
float kPx(){ return max(length(fwidth(brainPos())), 1e-5); }                       // a pixel's footprint on the brain, mesh units
float kFade(float f){ return 1.0 - sstep(0.25, 0.6, kPx() * f); }   // amplitude for a detail of frequency f: 0 once below a pixel
// 0 on gyral crowns .. 1 in the folds: mean curvature marks every sulcus, enclosure and depth the deep ones
float kFold(Surface s){ return clamp(0.85 * sstep(-0.035, 0.05, s.around) + 0.7 * brainRecess(s), 0.0, 1.0); }
float kCrown(Surface s){ return sstep(-0.04, -0.11, s.around) * (1.0 - brainRecess(s)); }   // the most convex crowns
// distance (mesh units, along the surface) to the zero set of field f, and the size px of a pixel across it
float kDist(float f, out float px){
  vec2 g = vec2(dFdx(f), dFdy(f));
  float gl = max(length(g), 1e-7);
  px = max(length(g.x * dFdx(brainPos()) + g.y * dFdy(brainPos())) / gl, 1e-5);
  return abs(f) / gl * px;
}
// highlight of the soft key light (upper left, as brainWrap) on normal n
float kSpec(Surface s, vec3 n, float p){ return pow(max(dot(n, normalize(normalize(vec3(-0.55, 0.62, 0.56)) + s.v)), 0.0), p); }
float kWrap(vec3 n){ return clamp((dot(n, normalize(vec3(-0.55, 0.62, 0.56))) + 1.15) / 2.15, 0.0, 1.0); }   // brainWrap for any normal
// the view-space normal n tilted by the slope of a height field h (mesh units) fixed to the brain (Mikkelsen's surface
// gradient; the screen steps of the brain position are taken as view-plane steps, the picture being near orthographic)
vec3 kBump(vec3 n, float h){
  float nz = max(n.z, 0.2);
  vec3 tx = vec3(1.0, 0.0, -n.x / nz), ty = vec3(0.0, 1.0, -n.y / nz);
  tx *= length(dFdx(brainPos())) / length(tx);
  ty *= length(dFdy(brainPos())) / length(ty);
  vec3 r1 = cross(ty, n), r2 = cross(n, tx);
  float det = dot(tx, r1);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
// grains (flour, sugar crystals): where a noise of feature size 1/f rises above t, filtered to the pixel; grains smaller
// than a pixel fade to their mean cover
float kGrain(vec3 P, float f, float t, float px){
  float n = kNoise3(P * f);
  float w = fwidth(n) + 1e-4;
  return mix(sstep(t - w, t + w, n), 1.0 - sstep(-0.42, 0.42, t), sstep(0.3, 0.6, px * f));
}
`;

// ---------------------------------------------------------------- walnut
const walnut = makeStyle({
  id: 'walnut',
  label: 'walnut',
  technique: 'Walnut kernel: the papery skin pale tan where it thins over the crowns and deep brown down in the folds, finely crinkled and streaked with darker veins running front to back, with an oily sheen.',
  glsl: SOLID + /* glsl */ `
vec3 shadeSurface(Surface s){
  float crown = kCrown(s), px;
  vec3 P = kPos(s);
  // the skin lies thick and dark down the walls of each fold and thin over the crowns, where the kernel shines through
  float down = clamp(0.9 * sstep(-0.08, 0.06, s.around) + 0.7 * brainRecess(s), 0.0, 1.0);
  vec3 c = mix(${L('#c89560')}, ${L('#9a5c2a')}, sstep(0.05, 0.5, down));
  c = mix(c, ${L('#55290e')}, sstep(0.4, 0.8, down));
  c = mix(c, ${L('#260f04')}, sstep(0.78, 1.0, down));
  c = mix(c, ${L('#dcb480')}, crown * 0.6);
  // uneven skin: reddish amber and pale patches, broad and small
  c *= mix(vec3(0.78, 0.66, 0.6), vec3(1.06, 1.04, 1.0), sstep(-0.3, 0.3, kFbm3(P * 0.08 + 2.0) + 0.5 * kNoise3(P * 0.5 + 8.0)));
  // paper-thin and finely crinkled: the crinkles tilt the light
  vec3 n = kBump(s.n, 0.05 * kFade(2.4) * kNoise3(P * 2.4 + 5.0) + 0.02 * kFade(6.0) * kNoise3(P * 6.0 + 1.0));
  c *= 0.38 + 0.75 * kWrap(n);
  // veins seen through the skin: long, nearly parallel soft brown streaks drawn out front to back (around the zero set of
  // a stretched, gently warped solid noise), swelling and tapering out
  vec3 Q = P + 0.3 * vec3(kNoise3(P * 0.2), kNoise3(P * 0.2 + 7.0), kNoise3(P * 0.2 + 13.0));
  float dv = kDist(kNoise3(Q * vec3(0.45, 0.08, 0.45) + 11.0), px);
  float m = sstep(-0.2, 0.35, kNoise3(P * 0.15 + 23.0));
  float vein = 0.5 * m * exp(-dv / (0.3 + 0.4 * m));
  c = mix(c, c * ${L('#6a3c1e')}, clamp(vein, 0.0, 1.0) * (1.0 - 0.7 * down));
  // an oily sheen, broken by the crinkles
  return c + ${L('#ffe2bc')} * (kSpec(s, n, 10.0) * 0.14 + kSpec(s, n, 50.0) * 0.3) * (1.0 - 0.85 * down);
}`,
  ink: { color: rgb('#2a1608'), color2: rgb('#2a1608'), width: 0.9, opacity: 0.7, softness: 0.7 },
});

// ---------------------------------------------------------------- chocolate
const chocolate = makeStyle({
  id: 'chocolate',
  label: 'milk chocolate',
  technique: 'Moulded milk chocolate: a smooth brown body, glossy with studio highlights on the gyri and dark in the folds, and sugar bloom, a dry grey-white crystal dust, gathered in the sulci of some regions.',
  glsl: SOLID + /* glsl */ `
vec3 shadeSurface(Surface s){
  float fold = kFold(s), wrap = brainWrap(s), px = kPx();
  vec3 P = kPos(s);
  float lit = clamp(wrap * (1.0 - 0.85 * fold), 0.0, 1.0);
  vec3 c = mix(${L('#140702')}, ${L('#3e1f0c')}, sstep(0.0, 0.3, lit));
  c = mix(c, ${L('#6a3a1b')}, sstep(0.25, 0.65, lit));
  c = mix(c, ${L('#8c5830')}, sstep(0.6, 1.0, lit) * 0.8);
  // tempered and moulded: glossy, a soft sheen with a crisp core, the studio's soft box mirrored on the crowns, and the
  // room seen at grazing angles
  vec3 r = reflect(-s.v, s.n);
  float box = sstep(0.55, 0.8, dot(r, normalize(vec3(-0.5, 0.65, 0.55))));
  float fres = pow(1.0 - clamp(dot(s.n, s.v), 0.0, 1.0), 4.0);
  vec3 sheen = ${L('#fff1e0')} * (0.05 * kSpec(s, s.n, 5.0) + 0.45 * kSpec(s, s.n, 60.0) + 0.3 * box * box + 0.12 * fres * sstep(-0.2, 0.6, r.y));
  c += sheen * (1.0 - 0.9 * fold);
  // sugar bloom: where moisture once settled (some regions, not all), sugar crystals gather in the folds as a dry matte
  // haze that creeps a little onto the walls, with fine sparkling crystals at its edge
  float veil = sstep(-0.1, 0.3, kFbm3(P * 0.07 + 5.0));
  float bf = (fold + 0.3 * kNoise3(P * 0.5 + 3.0)) * veil - 0.3;
  float haze = sstep(-0.15, 0.3, bf + 0.1 * kNoise3(P * 1.4 + 2.0)) * (0.8 + 0.2 * kNoise3(P * 1.1 + 4.0));
  c = mix(c, ${L('#cdc2b8')} * (0.62 + 0.45 * wrap), haze * 0.78);
  return mix(c, ${L('#f7f2ec')} * (0.7 + 0.35 * wrap), kGrain(P, 7.0, 0.3, px) * sstep(-0.3, 0.1, bf) * 0.8);
}`,
  ink: { color: rgb('#1a0b04'), color2: rgb('#1a0b04'), width: 0.9, opacity: 0.8, softness: 0.6 },
});

// ---------------------------------------------------------------- jelly
const jelly = makeStyle({
  id: 'jelly',
  label: 'raspberry jelly',
  technique: 'Raspberry jelly turned out of a brain mould: clear and luminous where it faces you, deep wine where it turns away and in the sulci, glowing orange-red where light comes through, air bubbles caught inside, wet highlights along every gyrus.',
  glsl: SOLID + /* glsl */ `
// air bubbles caught in the jelly: balls on a jittered 3D grid (cell g mesh units, kept with probability prob, radius up
// to rmax); where the surface cuts one it shows as a disc. Returns x: cover, filtered to the pixel; y: 0 at the disc
// centre .. 1 at its rim; zw: the direction on screen from the disc centre
vec4 jBubbles(vec3 P, vec3 N, float g, float prob, float rmax, float seed){
  vec3 ax = dFdx(P), ay = dFdy(P);
  float a11 = dot(ax, ax), a12 = dot(ax, ay), a22 = dot(ay, ay);
  vec3 i = floor(P / g);
  float best = 1e9;
  vec4 res = vec4(0.0, 0.0, 1.0, 0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = i + vec3(float(x), float(y), float(z));
    vec3 h = kHash33(id + seed);
    if (h.x > prob) continue;
    vec3 C = (id + 0.15 + 0.7 * kHash33(id * 1.73 + seed + 5.1)) * g;
    float R = rmax * (0.4 + 0.6 * h.y * h.y);
    vec3 d = P - C;
    float e = length(d) - R;
    if (e >= best) continue;
    best = e;
    float dn = dot(d, N);
    vec3 dt = d - dn * N;                                   // offset in the surface from the disc centre
    float rho = sqrt(max(R * R - dn * dn, 1e-6));
    vec2 rr = vec2(dot(ax, dt), dot(ay, dt));
    vec2 u = vec2(a22 * rr.x - a12 * rr.y, a11 * rr.y - a12 * rr.x);   // screen offset (least squares, up to scale)
    vec3 du = d / max(length(d), 1e-6);
    float fw = abs(dot(du, ax)) + abs(dot(du, ay)) + 1e-5;
    res = vec4(clamp(0.5 - e / fw, 0.0, 1.0), clamp(length(dt) / rho, 0.0, 1.0), u / max(length(u), 1e-7));
  }
  return res;
}
vec3 shadeSurface(Surface s){
  float fold = kFold(s), facing = clamp(dot(s.n, s.v), 0.0, 1.0);
  vec3 P = kPos(s);
  vec3 Lk = normalize(vec3(-0.55, 0.62, 0.56));
  float d = dot(s.n, Lk);
  vec3 wine = ${L('#300109')}, deep = ${L('#5e0215')}, rasp = ${L('#9c0a26')}, glow = ${L('#dc2440')}, pink = ${L('#ffa8b0')};
  // clear jelly against the light: luminous where it faces the viewer, darkening to wine where the surface turns away
  // and refracts the dark room, and in the folds, where light is trapped; light focused through the body comes out
  // orange-red on the side away from the lamp
  vec3 c = mix(wine, deep, sstep(0.0, 0.35, facing));
  c = mix(c, rasp, sstep(0.3, 0.7, facing));
  c = mix(c, glow, sstep(0.65, 1.0, facing) * (0.5 + 0.5 * sstep(-0.4, 0.6, d)));
  c = mix(c, wine, fold * 0.85);
  c = mix(c, ${L('#ff4a30')}, sstep(-0.1, -0.6, d) * sstep(0.15, 0.85, facing) * (1.0 - fold) * 0.45);
  // bubbles: clearer than the jelly round them, a dark refracting rim, a sharp highlight towards the light and a soft
  // bright crescent opposite, where light is focused through the bubble
  vec4 b = jBubbles(P, s.on, 3.6, 0.3, 1.4, 7.0);
  vec3 nb = vec3(b.zw * b.y, sqrt(max(1.0 - b.y * b.y, 0.0)));
  float hl = pow(max(dot(nb, normalize(Lk + vec3(0.0, 0.0, 1.0))), 0.0), 60.0);
  float crescent = sstep(0.55, 0.9, b.y) * sstep(0.2, 0.8, dot(b.zw, -normalize(Lk.xy)));
  vec3 bc = mix(mix(c, pink, 0.3), wine, sstep(0.7, 1.0, b.y));
  bc = mix(bc, pink, crescent * 0.6) + vec3(1.0) * hl * 1.2;
  c = mix(c, bc, b.x * (1.0 - 0.7 * fold));
  // wet: a crisp highlight, the studio's soft box mirrored on the crowns, a bright film at grazing angles
  vec3 r = reflect(-s.v, s.n);
  float box = sstep(0.62, 0.72, dot(r, normalize(vec3(-0.5, 0.65, 0.55))));
  float fres = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  return c + vec3(1.0) * (0.9 * kSpec(s, s.n, 200.0) + 0.5 * box * (0.3 + 0.7 * fres) + 0.15 * fres) * (1.0 - 0.8 * fold);
}`,
  wax: { density: 0.1, clear: 0.1, layers: 0.2, frost: 0.0, behind: 0.7, soft: 3.0 },
  ink: { color: rgb('#5a0418'), color2: rgb('#5a0418'), width: 0.8, opacity: 0.5, softness: 0.7 },
});

// ---------------------------------------------------------------- bread
const bread = makeStyle({
  id: 'bread',
  label: 'bread',
  technique: 'A loaf proved in a floured basket: the crust browned deepest on the gyral crowns and golden on the flanks, blistered, with white flour left in the sulci.',
  glsl: SOLID + /* glsl */ `
// cell noise: x = distance to the nearest cell point, y = a random number of it
vec2 bCells(vec3 p){
  vec3 i = floor(p), f = fract(p);
  float d1 = 9.0, id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 h = kHash33(i + o);
    vec3 r = o + h - f;
    float d = dot(r, r);
    if (d < d1) { d1 = d; id = h.z; }
  }
  return vec2(sqrt(d1), id);
}
vec3 shadeSurface(Surface s){
  float fold = kFold(s), crown = kCrown(s), wrap = brainWrap(s), px = kPx();
  vec3 P = kPos(s);
  // the oven browns what stands out: the crowns deep brown, the flanks golden, the folds pale; the top bakes darker
  float bake = 0.45 + 0.45 * crown - 0.6 * fold + 0.3 * kFbm3(P * 0.1 + 3.0) + 0.12 * kNoise3(P * 0.8 + 1.0)
             + 0.12 * sstep(-15.0, 25.0, brainPos().z);
  vec3 c = mix(${L('#efd8a6')}, ${L('#d6a25e')}, sstep(0.0, 0.3, bake));
  c = mix(c, ${L('#ad6e34')}, sstep(0.3, 0.6, bake));
  c = mix(c, ${L('#7e451c')}, sstep(0.6, 0.9, bake));
  c = mix(c, ${L('#50260e')}, sstep(0.9, 1.2, bake));
  // blistered crust: scattered small domes that brown darker; the crust is rough, so its bumps break up the light
  vec2 cl = bCells(P * 1.1 + 2.0);
  float blister = (1.0 - sstep(0.1, 0.3, cl.x)) * step(cl.y, 0.18);
  c = mix(c, c * ${L('#a07450')}, blister * sstep(0.35, 0.6, bake) * 0.5);
  vec3 n = kBump(s.n, 0.06 * blister + 0.06 * kNoise3(P * 0.9 + 6.0) + 0.015 * kFade(3.5) * kNoise3(P * 3.5));
  c *= 0.45 + 0.7 * kWrap(n);
  // flour left in the folds: a soft matte powder, thinning at its edge into a dusting over the crust, and a few grains
  float ff = fold + 0.35 * kFbm3(P * 0.2 + 9.0) - 0.62;
  float dust = kGrain(P, 3.2, 0.0, px);
  vec3 fl = mix(${L('#e2d8c6')}, ${L('#faf6ee')}, 0.45 + 0.3 * kNoise3(P * 1.5 + 2.0) + 0.25 * kGrain(P, 2.4, 0.15, px)) * (0.75 + 0.3 * wrap);
  c = mix(c, fl, sstep(-0.1, 0.08, ff + 0.3 * (dust - 0.5)) * 0.95);
  return mix(c, ${L('#f6f1e6')}, kGrain(P, 4.0, 0.3, px) * sstep(-0.45, -0.15, ff) * 0.6);
}`,
  ink: { color: rgb('#4a250c'), color2: rgb('#4a250c'), width: 0.9, opacity: 0.6, softness: 0.7 },
});

export const STYLES: ArtStyle[] = [walnut, chocolate, jelly, bread];
