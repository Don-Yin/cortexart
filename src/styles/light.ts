// cortexart's own brain styles, theme: light. Helpers and the meaning of the surface signals: ./brain.ts.
//
// Four ways a brain can carry light: through coloured glass held in lead (stained glass), as gas glowing in bent
// glass tubes (neon), through paper lit from inside (lantern), and as heat (a glowing coal). The folds are drawn by
// mean curvature (s.around: the sulci carry the lead, the tubes, the ribs and the hot cracks); solid patterns (glass
// pieces, crackle, paper fibre) run on brainPos(), so they stay on the brain from every view.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/** Solid noise and cells fixed to the brain (after SOLID in ./materials.ts), and anti-aliased bands. */
const LIGHT = /* glsl */ `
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
vec3 lPos(Surface s){ return brainPos() + vec3(fract(s.seed * 0.137) * 37.0); }   // brain-fixed position, shifted by the seed
float lUpp(){ vec3 P = brainPos(); return max(0.5 * (length(dFdx(P)) + length(dFdy(P))), 1e-5); }   // mesh units per pixel
float lSpec(Surface s, vec3 n, float p){ return pow(max(dot(n, normalize(normalize(vec3(-0.55, 0.62, 0.56)) + s.v)), 0.0), p); }
// coverage of a line of half-width w at distance d (same units as px, the pixel size), box-filtered over one pixel
float lCover(float d, float w, float px){ return clamp((min(d + 0.5 * px, w) - max(d - 0.5 * px, -w)) / px, 0.0, 1.0); }
// anti-aliased step of a field at threshold t: 0 below, 1 above
float lAbove(float f, float t){ float aa = max(fwidth(f), 1e-5) * 0.75; return sstep(t - aa, t + aa, f); }
// mesh units from the zero set of field f (its screen gradient gives the scale), for lines of one width
float lZero(float f, float upp){ return abs(f) / max(length(vec2(dFdx(f), dFdy(f))), 1e-6) * upp; }
// 3D cells of size 1 (scale p first): x = distance to the nearest cell wall measured along the surface (walls the
// surface meets at a slant are not widened), y = random id of the cell, z = distance to the cell's site
vec3 lCells(vec3 p, vec3 on, float jit){
  vec3 ip = floor(p), fp = fract(p), mr = vec3(0.0), mg = vec3(0.0);
  float md = 1e9;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + 0.5 + jit * (lHash33(ip + g) - 0.5) - fp;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  float bd = 1e9;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = mg + vec3(float(x), float(y), float(z));
    vec3 r = g + 0.5 + jit * (lHash33(ip + g) - 0.5) - fp;
    vec3 dr = r - mr;
    if (dot(dr, dr) < 1e-5) continue;
    vec3 nw = normalize(dr);
    bd = min(bd, dot(0.5 * (mr + r), nw) / max(length(nw - dot(nw, on) * on), 0.3));
  }
  return vec3(bd, lHash33(ip + mg + 3.7).x, sqrt(md));
}
`;

// ---------------------------------------------------------------- stained glass
const stainedglass = makeStyle({
  id: 'stainedglass',
  label: 'stained glass',
  technique: 'Gothic stained glass, as at Chartres: pot-metal panes of ruby, amber, violet and gold glowing with light from behind, streaked in the melt, matted with brown grisaille towards their leads; a lead came fills every sulcus and thinner leads cut the gyri into pieces.',
  glsl: LIGHT + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 P = lPos(s);
  float upp = lUpp(), rec = brainRecess(s), wrap = brainWrap(s);
  // pieces of about 30 mm, cut further by the sulci: a lead came fills every sulcus (where the surface turns concave)
  // and thinner leads join the pieces
  const float C = 12.0;
  vec3 cell = lCells(P / C, s.on, 0.8);
  float dW = cell.x * C;
  float inS = max(lAbove(s.around, -0.01), sstep(0.45, 0.7, rec));
  float dS = lZero(s.around + 0.01, upp) * (1.0 - step(-0.01, s.around));   // mesh units from a gyrus to its sulcal lead
  float lead = max(lCover(dW, 0.16, upp), inS);
  // pot-metal glass in four colours, each piece its own melt, streaked along one direction
  float h = cell.y, v = fract(h * 7.31);
  vec3 glass = h < 0.25 ? mix(${L('#8a0c22')}, ${L('#ec2440')}, v)
             : h < 0.50 ? mix(${L('#c85c08')}, ${L('#fbad2c')}, v)
             : h < 0.75 ? mix(${L('#4c1a8a')}, ${L('#a464e4')}, v)
             :            mix(${L('#b88208')}, ${L('#fad95c')}, v);
  vec3 sd = normalize(lHash33(vec3(h * 91.0, 3.0, 7.0)) - 0.5);
  glass *= 1.0 + 0.3 * lNoise3(vec3(dot(P, sd) * 1.4, h * 17.0, 0.1 * dot(P, cross(sd, vec3(0.0, 0.0, 1.0))))) + 0.15 * lFbm3(P * 0.8);
  // light from behind: full in the middle of a piece and where the glass faces the viewer, less towards its leads,
  // on the turned-away side and a little on the shaded side; where it is brightest it shines through pale
  float dE = min(dW, dS), crown = sstep(0.0, -0.12, s.around), face = clamp(dot(s.n, s.v), 0.0, 1.0);
  float I = mix(0.55, 1.0, sstep(0.0, 1.2, dE)) * (0.75 + 0.25 * crown) * (0.35 + 0.75 * sqrt(face)) * (0.8 + 0.3 * wrap);
  vec3 c = glass * I;
  c = mix(c, mix(glass, vec3(1.0, 0.97, 0.9), 0.35), sstep(0.75, 1.1, I) * 0.6);
  // grisaille: brown paint scumbled along the leads
  c = mix(c, ${L('#2a1408')}, clamp((1.0 - sstep(0.0, 1.2, dE)) * (0.7 + 0.6 * lFbm3(P * 1.7)) * 0.6, 0.0, 0.8));
  // lead came: dark grey metal with a dull sheen
  vec3 leadC = mix(${L('#0e0e10')}, ${L('#34343a')}, wrap) + vec3(0.35) * lSpec(s, s.n, 30.0) * (1.0 - rec);
  c = mix(c, leadC, lead);
  // the glass surface reflects the window: a crisp highlight and a faint sheen on the crowns
  return c + vec3(0.95, 0.93, 0.9) * (lSpec(s, s.n, 160.0) * 0.6 + lSpec(s, s.n, 14.0) * 0.05) * (1.0 - lead) * (1.0 - rec);
}`,
  ink: { color: rgb('#121214'), color2: rgb('#121214'), width: 1.6, opacity: 1.0, softness: 0.5 },
});

// ---------------------------------------------------------------- neon
const neon = makeStyle({
  id: 'neon',
  label: 'neon',
  technique: 'Neon sign at night: glass tubes of one width bent around every sulcus along its lips glow hot pink and orange around white-hot cores, blacked out where one tube ends and the next begins, their light spilling onto a dark lacquered body and into the folds.',
  glsl: LIGHT + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 P = lPos(s);
  float upp = lUpp(), rec = brainRecess(s), wrap = brainWrap(s);
  // which gas: mostly pink, orange in long runs; blacked out where one tube ends and the next begins
  float gas = lNoise3(P * 0.045 + 5.0) + 0.12;
  float pink = step(0.0, gas);
  float on = sstep(0.5, 0.8, lZero(gas, upp));
  vec3 hue = pink > 0.5 ? ${L('#ff1f8a')} : ${L('#ff6a10')};
  vec3 core = pink > 0.5 ? ${L('#ffe3f1')} : ${L('#fff1cc')};
  // the tube runs along the lips of each sulcus, where the surface turns from convex to concave: one width
  const float W = 0.2;
  float d = lZero(s.around, upp);
  float tube = lCover(d, W, upp) * on;
  vec3 tubeC = mix(hue, core, sstep(0.75, 0.25, d / W));
  // dark lacquered body, a soft sheen on the crowns; the tubes light the body close to them and the fold between them
  vec3 body = mix(${L('#050407')}, ${L('#1a1720')}, sstep(0.25, 1.0, wrap) * (1.0 - rec));
  body += vec3(0.8, 0.78, 0.85) * lSpec(s, s.n, 50.0) * 0.1 * (1.0 - rec);
  vec3 c = body + hue * (0.45 * exp(-d / 0.4) + 0.12 * lAbove(s.around, 0.0)) * on;
  return mix(c, tubeC, tube);
}`,
  ink: { color: rgb('#050407'), color2: rgb('#050407'), width: 1.1, opacity: 1.0, softness: 0.5 },
});

// ---------------------------------------------------------------- lantern
const lantern = makeStyle({
  id: 'lantern',
  label: 'paper lantern',
  technique: "Paper lantern lit from within, as Noguchi's Akari: washi glowing warm white where it faces you and deepening to orange where it turns away, cloudy with short kozo fibres, the bamboo hoops and the ribs in the sulci showing through as soft dark lines.",
  glsl: LIGHT + /* glsl */ `
// kozo fibres: short threads lying in the paper, one in some cells of a 3D grid, each its own way; returns cover
float fibres(vec3 P, vec3 on, float upp){
  const float G = 2.4;
  vec3 ig = floor(P / G);
  float cov = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 id = ig + vec3(float(x), float(y), float(z)), h = lHash33(id + 11.0);
    if (h.x > 0.55) continue;
    vec3 q = P - (id + 0.5 + 0.6 * (lHash33(id + 5.0) - 0.5)) * G;
    q -= dot(q, on) * on;
    vec3 dir = lHash33(id + 23.0) - 0.5;
    dir = normalize(dir - dot(dir, on) * on + 1e-4);
    float len = G * (0.6 + 0.8 * h.y), t = clamp(dot(q, dir), -len, len);
    cov = max(cov, lCover(length(q - dir * t), 0.04 + 0.03 * h.z, upp) * (1.0 - sstep(0.6, 1.0, abs(t) / len)));
  }
  return cov;
}
vec3 shadeSurface(Surface s){
  vec3 P = lPos(s);
  float upp = lUpp(), rec = brainRecess(s);
  float face = clamp(dot(s.n, s.v), 0.0, 1.0);
  // the bulb inside: brightest behind the middle of the lantern
  float bulb = exp(-dot(s.canvas, s.canvas) / (2.0 * 24.0 * 24.0));
  // paper stretched between the ribs: it glows across each gyrus and dims into the sulci
  float bay = 1.0 - sstep(-0.10, 0.02, s.around);
  // bamboo hoops about 9 mm apart (the spiral of a real lantern); the paper bulges a little between them
  float hz = brainPos().z / 3.6, dh = lZero(sin(3.14159265 * hz), upp);
  float I = (0.25 + 0.75 * pow(face, 0.6)) * (0.5 + 0.5 * bulb) * (0.62 + 0.38 * bay) * (1.0 - 0.55 * rec);
  I *= (1.0 + 0.2 * lFbm3(P * 0.3)) * (0.93 + 0.07 * abs(sin(3.14159265 * hz)));
  vec3 c = mix(${L('#7a1e04')}, ${L('#dc6218')}, sstep(0.05, 0.4, I));
  c = mix(c, ${L('#fab650')}, sstep(0.33, 0.7, I));
  c = mix(c, ${L('#fff2d2')}, sstep(0.62, 0.98, I));
  // kozo fibres: thin, a little darker against the light
  c *= 1.0 - 0.18 * fibres(P, s.on, upp);
  // the frame seen through the paper: hoops as thin soft lines, the ribs on the sulcal floors with their shadow beside them
  c *= 1.0 - 0.4 * sstep(-0.06, 0.0, s.around);
  c = mix(c, ${L('#3a1a08')}, max(lCover(dh, 0.05, upp) * 0.75, 0.3 * (1.0 - sstep(0.0, 0.4, dh))));
  return mix(c, ${L('#2e1406')}, sstep(0.0, 0.08, s.around) * 0.85);
}`,
  ink: { color: rgb('#5a2a0c'), color2: rgb('#5a2a0c'), width: 1.0, opacity: 0.7, softness: 0.8 },
});

// ---------------------------------------------------------------- ember
const ember = makeStyle({
  id: 'ember',
  label: 'ember',
  technique: 'Glowing coal in a dying fire: a black charred crust checked into blocks and dusted with grey ash, every sulcus a crack glowing from dull red through orange to yellow-white where it is deepest.',
  glsl: LIGHT + /* glsl */ `
vec3 heat(float t){   // black body: dull red .. orange .. yellow-white
  vec3 c = mix(${L('#1a0200')}, ${L('#8c0e00')}, sstep(0.0, 0.3, t));
  c = mix(c, ${L('#ff4a00')}, sstep(0.25, 0.6, t));
  c = mix(c, ${L('#ffb02e')}, sstep(0.55, 0.85, t));
  return mix(c, ${L('#fff2c4')}, sstep(0.82, 1.0, t));
}
vec3 shadeSurface(Surface s){
  vec3 P = lPos(s);
  float upp = lUpp(), rec = brainRecess(s), wrap = brainWrap(s);
  // the crust checks into blocks of about 15 mm; some checks have opened onto the fire, others are cold grooves
  const float C = 6.0;
  vec3 cell = lCells(P / C, s.on, 0.9);
  float dC = cell.x * C;
  float open = sstep(-0.05, 0.25, lNoise3(P * 0.12 + 3.0));
  float check = lCover(dC, 0.06 + 0.04 * lNoise3(P * 0.5), upp);
  // temperature: the sulci hot, hottest where deepest; open checks warm
  float T = clamp(0.35 + 0.65 * sstep(0.0, 0.12, s.around) + 0.3 * rec, 0.0, 1.0) * lAbove(s.around, 0.01);
  T = max(T, check * open * (0.42 + 0.15 * lNoise3(P * 0.3)));
  // crust: charcoal black, rough, a faint silvery sheen; a powdery grey ash on the crowns, away from the heat
  float crown = sstep(-0.03, -0.12, s.around);
  float ash = sstep(0.0, 0.2, lFbm3(P * 0.45) + 0.12 * crown - 0.04) * sstep(-0.01, -0.06, s.around);
  vec3 crust = mix(${L('#080706')}, ${L('#1f1c1a')}, wrap * 0.8) * (1.0 + 0.45 * lNoise3(P * 2.7));
  crust = mix(crust, ${L('#aaa298')} * (0.5 + 0.6 * wrap) * (0.8 + 0.4 * lNoise3(P * 5.0)), ash * 0.75);
  crust += vec3(0.55, 0.55, 0.6) * lSpec(s, s.n, 24.0) * 0.08 * (1.0 - ash);
  // heat bleeds a dull red into the crust beside the cracks
  float bleed = max(sstep(-0.04, 0.01, s.around) * 0.7, (1.0 - sstep(0.0, 0.35, dC)) * open * 0.45);
  crust = mix(crust, heat(0.2), bleed);
  return mix(crust, heat(T), sstep(0.12, 0.3, T));
}`,
  ink: { color: rgb('#080605'), color2: rgb('#080605'), width: 1.2, opacity: 1.0, softness: 0.5 },
});

export const STYLES: ArtStyle[] = [stainedglass, neon, lantern, ember];
