// cortexart's own brain styles, theme: materials. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/**
 * Solid noise fixed to the brain. `brainPos()` (./brain.ts) is the 3D position on the brain; unlike `s.canvas`, a 2D
 * projection, it lets a pattern run through the brain like veins through a block of stone. 1 unit = 2.5 mm.
 */
const SOLID = /* glsl */ `
vec3 mHash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float mGrad(vec3 i, vec3 f, vec3 o){ return dot(mHash33(i + o) * 2.0 - 1.0, f - o); }
float mNoise3(vec3 p){   // gradient noise, about -0.8 .. 0.8, with a smooth zero set
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(mGrad(i, f, vec3(0.0, 0.0, 0.0)), mGrad(i, f, vec3(1.0, 0.0, 0.0)), u.x),
                 mix(mGrad(i, f, vec3(0.0, 1.0, 0.0)), mGrad(i, f, vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(mGrad(i, f, vec3(0.0, 0.0, 1.0)), mGrad(i, f, vec3(1.0, 0.0, 1.0)), u.x),
                 mix(mGrad(i, f, vec3(0.0, 1.0, 1.0)), mGrad(i, f, vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
float mFbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * mNoise3(p); p = p * 2.03 + vec3(13.7, 7.1, 3.3); a *= 0.5; } return s; }
vec3 mPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed position, shifted by the seed
// distance (mesh units, along the surface) to the zero set of field f, and the size px of a pixel across it: the
// field is divided by its own screen gradient, so a line keeps one width where the field flattens or the surface turns
float mDist(float f, out float px){
  vec2 g = vec2(dFdx(f), dFdy(f));
  float gl = max(length(g), 1e-7);
  px = max(length(g.x * dFdx(brainPos()) + g.y * dFdy(brainPos())) / gl, 1e-5);
  return abs(f) / gl * px;
}
// coverage of a line of half-width w (mesh units) at distance d, box-filtered over one pixel
float mCover(float d, float w, float px){ return clamp((min(d + 0.5 * px, w) - max(d - 0.5 * px, -w)) / px, 0.0, 1.0); }
// highlight of the soft key light (upper left, as brainWrap) on normal n
float mSpec(Surface s, vec3 n, float p){ return pow(max(dot(n, normalize(normalize(vec3(-0.55, 0.62, 0.56)) + s.v)), 0.0), p); }
`;

const wax = makeStyle({
  id: 'wax',
  label: 'wax model',
  technique: 'Florentine anatomical wax (La Specola, late 1700s): glossy ivory wax flushed rose in the sulci, painted with red arteries that leave the lateral sulcus and branch over the hemisphere and with plum veins climbing to the crown, under a varnish highlight.',
  glsl: SOLID + /* glsl */ `
vec3 vessel(vec3 dark, vec3 light, float d, float w, float wrap){   // a round vessel: lighter along its middle
  return mix(dark, light, 1.0 - sstep(0.0, w, d)) * (0.75 + 0.4 * wrap);
}
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s), wrap = brainWrap(s), px;
  vec3 P = mPos(s);
  vec3 deep = ${L('#7a2622')}, rose = ${L('#cf8770')}, flesh = ${L('#ebcfb0')}, ivory = ${L('#f7eddb')};
  // wax lets light into the body: shade turns rose-red, not grey, and only the recesses go deep red
  float lit = clamp(wrap * (1.0 - 0.85 * rec), 0.0, 1.0);
  vec3 c = mix(deep, rose, sstep(0.02, 0.38, lit));
  c = mix(c, flesh, sstep(0.32, 0.68, lit));
  c = mix(c, ivory, sstep(0.64, 0.96, lit) * 0.9);
  c = mix(c, rose * 0.8, sstep(0.3, 0.8, rec) * 0.45);   // the sulci flush rose
  // arteries leave the lateral sulcus (bbox-centred units: from about y 10.8, z -5.9 back and up) along its length and fan
  // out above and below it from centres hidden inside the brain; branches peel off the trunks further out
  vec2 yz = brainPos().yz, S0 = vec2(10.8, -5.9), along = vec2(-0.819, 0.573), up = vec2(0.573, 0.819);
  float v = dot(yz - S0, up), out_ = abs(v);
  vec2 q = yz - (S0 + along * 12.0 - up * 18.0 * (v >= 0.0 ? 1.0 : -1.0));
  float k = atan(q.y, q.x) / 6.2831853 * 20.0
          + 0.5 * mNoise3(P * 0.08 + 4.0) + 0.2 * mNoise3(P * 0.3 + 9.0) + 0.09 * mNoise3(P * 0.9 + 2.0);
  float lean = clamp(4.0 * mNoise3(P * 0.05 + 1.0), -1.0, 1.0);
  float b2 = 1.0 - sstep(4.0, 9.0, out_), b3 = 1.0 - sstep(11.0, 16.0, out_);
  float d1 = mDist(sin(3.14159265 * k), px);
  float d2 = mDist(cos(3.14159265 * (k - 0.5 * b2 * lean)), px);
  float d3 = mDist(cos(6.2831853 * (k - 0.25 * b3 * lean)), px);
  float taper = 1.0 - 0.5 * sstep(2.0, 30.0, out_);
  float w1 = 0.28 * taper, w2 = 0.2 * taper, w3 = 0.12 * taper;
  float a1 = mCover(d1, w1, px) * sstep(0.5, 2.0, out_);
  float a2 = mCover(d2, w2, px) * sstep(2.0, 4.0, out_);
  float a3 = mCover(d3, w3, px) * sstep(8.0, 11.0, out_) * sstep(-0.1, 0.15, mNoise3(P * 0.12 + 6.0));
  // superior cerebral veins climb from the sulcus to the crown
  float dV = mDist(sin(3.14159265 * (brainPos().y / 12.0 + 0.65 * mNoise3(P * 0.06 + 2.0) + 0.12 * mNoise3(P * 0.25 + 5.0) + 0.04 * mNoise3(P * 0.8))), px);
  float vein = mCover(dV, 0.34, px) * sstep(3.0, 7.0, v) * sstep(0.3, -0.05, mNoise3(P * 0.05 + 31.0));
  float keep = 1.0 - 0.6 * rec;
  // painted arteries vary from vermilion to crimson; veins in dark wine
  vec3 art = mix(${L('#8e1216')}, ${L('#b8261d')}, sstep(-0.3, 0.3, mNoise3(P * 0.06 + 12.0)));
  c = mix(c, vessel(${L('#5c1a3a')}, ${L('#93436a')}, dV, 0.34, wrap), vein * 0.9 * keep);
  c = mix(c, vessel(art * 1.1, ${L('#d65040')}, d3, w3, wrap), a3 * 0.85 * keep);
  c = mix(c, vessel(art, ${L('#e0604a')}, d2, w2, wrap), a2 * keep);
  c = mix(c, vessel(art, ${L('#e0604a')}, d1, w1, wrap), a1 * keep);
  // varnished: a soft sheen and a crisp highlight where the crowns face the light
  return c + ${L('#fff1e2')} * (mSpec(s, s.n, 12.0) * 0.1 + mSpec(s, s.n, 120.0) * 0.45) * (1.0 - 0.85 * rec);
}`,
  ink: { color: rgb('#6b2a22'), color2: rgb('#6b2a22'), width: 0.7, opacity: 0.45, softness: 0.8 },
});

const specimen = makeStyle({
  id: 'specimen',
  label: 'fixed specimen',
  technique: 'Formalin-fixed brain on the dissecting table: grey-beige tissue unevenly tinted by fixation, with a fine grain, sulci dark with old blood, and small wet glints on the crowns.',
  glsl: SOLID + /* glsl */ `
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s), wrap = brainWrap(s);
  vec3 P = mPos(s);
  vec3 umber = ${L('#2b1f16')}, shade = ${L('#5f5244')}, putty = ${L('#978a78')}, oat = ${L('#c6bca9')};
  float lit = clamp(wrap * (1.0 - 0.92 * rec), 0.0, 1.0);
  vec3 c = mix(umber, shade, sstep(0.0, 0.3, lit));
  c = mix(c, putty, sstep(0.22, 0.6, lit));
  c = mix(c, oat, sstep(0.55, 0.95, lit) * 0.85);
  // the sulci hold dark old blood in their vessels
  c = mix(c, ${L('#4a1d15')}, sstep(0.45, 0.85, rec) * (0.55 + 0.45 * sstep(-0.2, 0.2, mNoise3(P * 0.15 + 3.0))) * 0.7);
  // fixation tints the tissue unevenly (grey-beige and pinkish-brown patches); the pia gives it a fine grain
  c *= mix(vec3(0.92, 0.95, 0.99), vec3(1.08, 0.96, 0.88), sstep(-0.2, 0.25, mFbm3(P * 0.08)));
  c *= (1.0 + 0.1 * mNoise3(P * 0.3 + 2.0)) * (1.0 + 0.08 * mFbm3(P * 1.6));
  // wet surface: scattered small glints where the grain catches the light, and a faint sheen
  vec3 b = vec3(mNoise3(P * 1.4), mNoise3(P * 1.4 + 5.2), mNoise3(P * 1.4 + 9.4));
  float glint = sstep(0.55, 0.9, mSpec(s, normalize(s.n + 0.3 * b), 50.0)) * sstep(-0.1, 0.2, mNoise3(P * 0.5 + 7.0));
  c += vec3(0.9, 0.9, 0.86) * glint * 0.5 * (1.0 - 0.9 * rec);
  return c + vec3(0.8) * mSpec(s, s.n, 10.0) * 0.07 * (1.0 - rec);
}`,
  ink: { color: rgb('#3d2a1c'), color2: rgb('#3d2a1c'), width: 0.6, opacity: 0.35, softness: 0.8 },
});

const marble = makeStyle({
  id: 'marble',
  label: 'marble',
  technique: 'White statuary marble, as a carved bust under a gallery light: clouded white stone in deep warm shade, long feathered grey veins and fine threads running through the block, a satin polish.',
  glsl: SOLID + /* glsl */ `
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s), rim = brainRim(s), px;
  vec3 P = mPos(s);
  float wrap = clamp((dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))) + 0.7) / 1.7, 0.0, 1.0);
  float lit = clamp(wrap * (1.0 - 0.95 * rec), 0.0, 1.0);
  vec3 deep = ${L('#4b443c')}, grey = ${L('#8e867a')}, light = ${L('#d3cdc2')}, white = ${L('#faf8f3')};
  vec3 c = mix(deep, grey, sstep(0.02, 0.36, lit));
  c = mix(c, light, sstep(0.28, 0.66, lit));
  c = mix(c, white, sstep(0.6, 0.94, lit));
  // the stone is never one white: soft grey clouds
  c *= 1.0 - 0.1 * sstep(-0.05, 0.35, mFbm3(P * 0.1 + 40.0));
  // long wandering veins that swell, thin out and vanish, each with a feathered grey fringe
  float t = mFbm3(P * 0.045 + 3.0), tt = mFbm3(P * 0.22 + 11.0);
  float dv = mDist(sin(3.14159265 * (dot(brainPos(), normalize(vec3(0.45, 0.30, 0.84))) * 0.09 + 2.0 * t + 0.25 * tt)), px);
  float sw = sstep(-0.2, 0.3, mNoise3(P * 0.035 + 8.0));
  float core = exp(-pow(dv / (0.15 + 0.4 * sw), 2.0)) * (0.35 + 0.65 * sw);
  float feather = exp(-dv / (1.0 + 2.0 * sw)) * sw * (0.85 + 0.3 * mNoise3(P * 0.6));
  // finer threads crossing at an angle
  float d2 = mDist(sin(3.14159265 * (dot(brainPos(), normalize(vec3(-0.6, 0.7, -0.2))) * 0.11 + 1.6 * mFbm3(P * 0.06 + 17.0) + 0.3 * tt)), px);
  float thread = exp(-pow(d2 / 0.07, 2.0)) * sstep(0.05, 0.35, mNoise3(P * 0.05 + 23.0));
  c = mix(c, c * ${L('#b3aca2')}, clamp(feather, 0.0, 1.0) * 0.85);
  c = mix(c, ${L('#55504a')} * (0.75 + 0.35 * lit), core * 0.75);
  c = mix(c, ${L('#7a746e')} * (0.8 + 0.3 * lit), thread * 0.6);
  // light scattered inside the stone warms its shade; satin polish; it darkens a little where it turns away
  c *= mix(vec3(1.0), vec3(1.05, 1.0, 0.92), 1.0 - lit);
  c += vec3(0.4) * mSpec(s, s.n, 24.0) * 0.12 * (1.0 - rec);
  return c * (1.0 - 0.10 * sstep(0.6, 1.0, rim));
}`,
  ink: { color: rgb('#6f6a63'), color2: rgb('#6f6a63'), width: 0.8, opacity: 0.5, softness: 0.8 },
});

const bronze = makeStyle({
  id: 'bronze',
  label: 'bronze',
  technique: 'Cast bronze with a dark brown patina, as on a much-touched statue: the most convex gyral crowns rubbed back to bright metal that mirrors the studio, the patina left black-brown in the sulci.',
  glsl: SOLID + /* glsl */ `
vec3 shadeSurface(Surface s){
  float rec = brainRecess(s), wrap = brainWrap(s);
  vec3 P = mPos(s);
  vec3 n = s.n, r = reflect(-s.v, n);
  // the studio seen in polished metal: a bright soft box upper left, a pale sky, a dark floor
  float box = sstep(0.35, 0.85, dot(r, normalize(vec3(-0.5, 0.65, 0.55))));
  float env = 0.05 + 0.35 * sstep(-0.2, 0.9, r.y) + 1.3 * box * box;
  // where hands rub: the most convex crowns, unevenly
  float crown = sstep(0.5, 0.92, 1.0 - rec) * sstep(0.03, -0.10, s.around);
  float rub = sstep(0.42, 0.62, crown + 0.2 * mFbm3(P * 0.2) + 0.04 * mNoise3(P * 1.5));
  vec3 polished = mix(${L('#8f5a2c')} * env * 1.4, ${L('#f2cc8d')}, sstep(0.7, 1.3, env)) + ${L('#fff0d8')} * mSpec(s, n, 140.0) * 0.45;
  // patina: black-brown, warmer in places; waxed, so it gives a dull reflection of the soft box
  vec3 patina = mix(${L('#120a05')}, ${L('#3f2312')}, sstep(-0.35, 0.35, mFbm3(P * 0.15 + 5.0)));
  patina *= 1.0 + 0.25 * mNoise3(P * 2.2);   // the grain of the cast skin
  patina *= 0.5 + 0.8 * wrap * (1.0 - 0.6 * rec);
  patina += ${L('#6a4428')} * (0.04 + 0.3 * box) * (1.0 - 0.7 * rec);
  return mix(patina, polished, rub);
}`,
  ink: { color: rgb('#1a0f08'), color2: rgb('#1a0f08'), width: 0.9, opacity: 0.85, softness: 0.6 },
});

export const STYLES: ArtStyle[] = [wax, specimen, marble, bronze];
