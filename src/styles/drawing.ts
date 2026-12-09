// cortexart's own brain styles, theme: prints (the two after anatomy atlases; ./prints.ts has the rest). Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle } from './brain';

/** GLSL shared by the drawing styles: a shade for drawing, and anti-aliased lines, dots and strokes fixed to the brain. */
const MARKS = /* glsl */ `
// how dark a draughtsman makes this spot: 0 lit gyral crown .. 1 deep sulcus. Curvature carries the folds
// (every sulcal floor), the key light the roundness of each gyrus, enclosure the deep clefts.
float dwShade(Surface s){
  float fold = sstep(-0.005, 0.10, s.around);
  float crown = sstep(-0.015, -0.07, s.around);
  float lam = clamp(dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))), 0.0, 1.0);   // the key light, unwrapped
  return clamp(0.72 * (1.0 - lam) + 0.6 * fold + 0.6 * brainRecess(s) - 0.15 * crown, 0.0, 1.0);
}
// mesh units per pixel: s.canvas is the brain's position on the picture plane, so this is the same everywhere
float dwUpp(Surface s){ return max(0.5 * (fwidth(s.canvas.x) + fwidth(s.canvas.y)), 1e-5); }
// ink cover of parallel lines at the integers of f, half-width w (in periods): box-filtered over the pixel, and
// faded to the mean cover where the lines lie closer than pmin mesh units (no moire in small pictures)
float dwLines(float f, float w, float upp, float pmin){
  float fw = max(fwidth(f), 1e-5);
  float d = abs(fract(f + 0.5) - 0.5);
  float cov = clamp((min(d + 0.5 * fw, w) - max(d - 0.5 * fw, -w)) / fw, 0.0, 1.0);
  float fade = max(sstep(0.25, 0.5, fw), 1.0 - sstep(pmin, 1.5 * pmin, upp / fw));
  return mix(cov, clamp(2.0 * w, 0.0, 1.0), fade);
}
// stipple: one dot per jittered cell of 'cell' mesh units; a cell inks its dot when its random rank is below the
// density; radius in cells
float dwDots(vec2 p, float cell, float density, float radius, float seed){
  vec2 g = p / cell, gi = floor(g);
  float aa = max(fwidth(g.x), 1e-4) * 0.7;
  float cov = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 id = gi + vec2(float(x), float(y));
    if (hash12(id * 1.37 + seed + 3.1) > density) continue;
    vec2 ctr = id + 0.5 + (hash22(id + seed * 7.13) - 0.5) * 0.8;
    float r = radius * (0.75 + 0.5 * hash12(id + 9.7));
    cov = max(cov, 1.0 - sstep(r - aa, r + aa, length(g - ctr)));
  }
  return cov;
}
// one layer of pencil hatching: strokes along angle 'ang', 'gap' mesh units apart, 'len' units long, laid in blocks
// of about seven whose ends roughly line up; each stroke lands and lifts (tapered) and arcs a little with the hand;
// press 0..1 sets their weight; returns graphite cover 0..1
float dwPencil(vec2 p, float ang, float gap, float len, float press, float seed, float upp){
  vec2 a = vec2(cos(ang), sin(ang));
  float u = dot(p, a), v = dot(p, vec2(-a.y, a.x)) / gap;
  float k = floor(v + 0.5);
  float uu = u / len + hash11(floor(k / 7.0) * 3.1 + seed) + 0.22 * (hash11(k * 1.618 + seed) - 0.5);
  float t = fract(uu);
  float h = hash12(vec2(k, floor(uu)) + seed);
  float taper = sstep(0.0, 0.12, t) * (1.0 - sstep(0.78, 1.0, t));
  float w = (0.12 + 0.22 * press) * (0.35 + 0.65 * taper);
  float arc = 0.12 * sin(6.2831853 * t + h * 2.0) * (0.5 + h);
  return dwLines(v + arc, w, upp, 0.45) * (0.8 + 0.2 * h) * (0.45 + 0.55 * taper) * sstep(0.0, 0.12, press);
}
`;

/** Woodcut after the Fabrica (1543): binary black lines cut in a plank, swelling with the shade. */
const vesalius = makeStyle({
  id: 'vesalius',
  label: 'Vesalius',
  technique: 'Woodcut after the Fabrica (1543): black parallel cuts that swell with the shade and bend over each gyrus, solid black in the sulci, lit crowns left as bare ivory paper, heavy knife-cut outline.',
  glsl: MARKS + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 paper = lin(vec3(0.953, 0.918, 0.835));
  vec3 ink = lin(vec3(0.090, 0.071, 0.059));
  float T = dwShade(s);
  // parallel cuts at about 35 degrees that arch over each gyrus (curvature) and turn with the surface (normal)
  vec2 c = s.canvas;
  float f = (dot(c, vec2(0.574, 0.819)) - 2.0 * s.around + 1.0 * dot(s.on, normalize(vec3(0.0, 0.55, 0.83)))) / 1.2;
  float along = dot(c, vec2(0.819, -0.574));
  float w = 0.5 * sstep(0.12, 0.92, T);
  w *= 0.8 + 0.4 * vnoise1(along * 0.7 + floor(f + 0.5) * 3.7 + s.seed);
  float cov = dwLines(f, w, dwUpp(s), 0.38);
  cov = max(cov, sstep(0.88, 0.97, T));
  return mix(paper, ink, cov);
}`,
  ink: { color: [0.09, 0.07, 0.06], color2: [0.09, 0.07, 0.06], width: 2.4, softness: 0.35 },
});

/** Tinted lithograph, as the plates of a 19th-century anatomy (Gray's Anatomy, 1858). */
const gray = makeStyle({
  id: 'gray',
  label: "Gray's Anatomy",
  technique: "Tinted lithograph plate after Gray's Anatomy (1858): grained black crayon builds from a buff tint stone into the sulci, highlights scraped back to white paper, every gyrus edged with a fine line.",
  glsl: MARKS + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 white = lin(vec3(0.992, 0.984, 0.965));
  vec3 tint = lin(vec3(0.900, 0.825, 0.650));
  vec3 crayon = lin(vec3(0.165, 0.130, 0.105));
  float T = dwShade(s);
  vec2 p = s.canvas;
  // highlights scraped out of the tint stone: crisp, slightly ragged edges
  vec3 c = mix(white, tint, sstep(0.08, 0.16, T + 0.06 * (vnoise2(p * 1.7 + s.seed) - 0.5)));
  // crayon on grained stone: a light grain over the tint, growing and merging into the shade
  float grain = 0.55 * vnoise2(p * 6.5 + s.seed) + 0.45 * vnoise2(p * 13.0 + 7.0);
  float cov = sstep(grain - 0.12, grain + 0.12, 0.12 + 0.88 * sstep(0.16, 1.0, T)) * sstep(0.10, 0.22, T);
  c = mix(c, crayon, cov * 0.92);
  gCreaseId = step(0.05, s.around);                           // fine line where a gyrus turns into a sulcus
  return c;
}`,
  ink: { color: [0.20, 0.15, 0.11], color2: [0.20, 0.15, 0.11], width: 1.3, crease: 1.0, creaseAll: true, softness: 0.35 },
});

export const STYLES: ArtStyle[] = [vesalius, gray];
