// cortexart's own brain styles, theme: imaging. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle } from './brain';

/** MRI T1: tissue grey levels, not light: cortex mid grey, white matter showing under the crowns, CSF black in the
 * sulci and (as a soft dark outline) around the brain; Rician noise (the magnitude of two noisy channels, so the black
 * CSF stays grainy) and a slight frosted blur for the scanner's resolution. */
const t1 = makeStyle({
  id: 't1', label: 'T1 MRI',
  technique: 'T1-weighted MRI grey levels: grey-matter cortex mid grey with white matter showing under the crowns, CSF black in the sulci and around the brain, soft partial-volume edges and Rician scanner noise.',
  ink: { color: [0.02, 0.02, 0.02], color2: [0.05, 0.05, 0.05], width: 3.0, softness: 2.6, opacity: 0.92 },
  wax: { density: 4, clear: 0, frost: 0.6, behind: 1 },
  glsl: /* glsl */ `
vec3 shadeSurface(Surface s){
  float curv = s.around, sulc = s.phys.w;
  float csf = clamp(sstep(-0.010, 0.050, curv) + 0.5 * sstep(-0.1, 0.8, sulc) + 0.6 * sstep(0.1, 0.7, s.phys.y), 0.0, 1.0);
  float wm = 1.0 - sstep(-0.13, 0.0, curv);
  float I = mix(mix(0.38, 0.64, wm), 0.02, csf);
  I *= 0.70 + 0.50 * brainWrap(s);
  vec2 q = s.canvas * 3.2 + s.on.xy * 2.1 + s.seed;
  float n1 = 0.075 * ((vnoise2(q) - 0.5) + 0.6 * (vnoise2(q * 2.3 + 7.3) - 0.5));
  float n2 = 0.075 * ((vnoise2(q + 31.7) - 0.5) + 0.6 * (vnoise2(q * 2.3 + 19.1) - 0.5));
  I = sqrt((I + n1) * (I + n1) + n2 * n2);
  I *= 1.0 + 0.08 * (fbm2(s.canvas * 0.035 + s.seed * 2.0) - 0.5);
  return lin(vec3(clamp(I, 0.0, 1.0)));
}`,
});

/** FreeSurfer's binary curvature map as freeview shows it: the sign of mean curvature in two flat greys, lit by a
 * headlight (the light sits at the camera) with a plastic highlight, no outline. */
const curvature = makeStyle({
  id: 'curvature', label: 'curvature map',
  technique: "FreeSurfer's binary curvature map: two flat greys split where mean curvature changes sign (sulci dark, gyri light), lit by a camera headlight with a plastic highlight, as in freeview.",
  ink: { width: 0, opacity: 0 },
  glsl: /* glsl */ `
vec3 shadeSurface(Surface s){
  float aa = fwidth(s.around) * 0.75 + 1e-5;
  vec3 base = mix(vec3(0.80), vec3(0.38), sstep(-aa, aa, s.around));
  vec3 L = normalize(vec3(-0.25, 0.35, 1.0));
  float spec = pow(max(dot(s.n, normalize(L + s.v)), 0.0), 36.0);
  return lin(clamp(base * (0.40 + 0.70 * max(dot(s.n, L), 0.0)) + vec3(0.12) * spec, 0.0, 1.0));
}`,
});

/** Topographic map. Fold depth h (0 on the gyral crests .. 1 deep in a sulcus) from mean curvature, with sulcal depth
 * inside the sulci (sulcal depth alone is blocky on brains made from volumes); isolines every 1/7 of h, drawn in
 * screen pixels scaled to the brain (s.canvas lies in the view plane, so its screen derivative is the picture's scale)
 * and thinned where they crowd; uplands share one tint, each band below the sulcal rim is a step darker. */
const contour = makeStyle({
  id: 'contour', label: 'contour map',
  technique: 'Topographic map of fold depth: brown isolines with a heavier index line at each sulcal rim, stepped sepia layer tints darkening into the sulci and hill shading; gyri as uplands, sulci as valleys.',
  ink: { color: [0.40, 0.23, 0.11], color2: [0.40, 0.23, 0.11], width: 1.1, softness: 0.7, opacity: 0.9 },
  glsl: /* glsl */ `
vec3 tint(float t){   // layer tints from the uplands (0) to the deepest band (1)
  vec3 c = mix(vec3(0.985, 0.960, 0.900), vec3(0.935, 0.850, 0.680), sstep(0.0, 0.25, t));
  c = mix(c, vec3(0.870, 0.720, 0.510), sstep(0.25, 0.5, t));
  c = mix(c, vec3(0.780, 0.590, 0.390), sstep(0.5, 0.75, t));
  return mix(c, vec3(0.640, 0.450, 0.290), sstep(0.75, 1.0, t));
}
vec3 shadeSurface(Surface s){
  const float N = 7.0, RIM = 3.0;
  float h = clamp(0.85 * sstep(-0.14, 0.18, s.around) + 0.25 * sstep(-0.2, 1.5, s.phys.w), 0.0, 1.0);
  float H = h * N, lev = floor(H + 0.5);
  vec3 c = tint(max(floor(H) - RIM + 1.0, 0.0) / (N - RIM)) * (0.80 + 0.28 * brainWrap(s));
  float fw = max(fwidth(H), 1e-5);
  float d = abs(fract(H + 0.5) - 0.5) / fw;                       // pixels to the nearest isoline
  float idx = 1.0 - step(0.5, abs(lev - RIM));                     // index line: the sulcal rim
  float upland = step(lev, RIM - 0.5);
  float px = 1.0 / max(length(vec2(dFdx(s.canvas.x), dFdy(s.canvas.x))), 1e-5);   // pixels per brain unit
  float w = mix(mix(0.075, 0.06, upland), 0.16, idx) * px;
  float line = (1.0 - sstep(w - 0.7, w + 0.7, d)) * mix(sstep(2.0, 5.0, 1.0 / fw), 1.0, idx);
  line *= step(0.5, lev) * (1.0 - step(N - 0.5, lev)) * mix(mix(0.85, 0.55, upland), 0.95, idx);
  return lin(mix(c, mix(vec3(0.58, 0.34, 0.16), vec3(0.40, 0.20, 0.08), idx), line));
}`,
});

/** X-ray film (negative). Thickness: the chord of a brain-sized sphere along the line of sight, a function of
 * s.canvas (the view plane; round, so it fits every view), darkened at the outline where the beam only grazes the
 * brain; sulci are dark with air (curvature above 0.01). translucency 1: MolArt multiplies the front surface by the
 * next surface behind it (one depth peel, which MolArt compiles with PEEL defined), so the sulci of the far side show
 * faintly through the near ones, as in a radiograph. */
const radiograph = makeStyle({
  id: 'radiograph', label: 'radiograph',
  technique: 'X-ray film: the brain glows where the beam crosses the most tissue and fades to dark film at its edges; air-filled sulci show as dark lines, those of the far side faintly through the near ones, as in a pneumoencephalogram; no light direction, film grain.',
  ink: { width: 0, opacity: 0 },
  translucency: 1,
  glsl: /* glsl */ `
vec3 shadeSurface(Surface s){
#ifdef PEEL
  float farAir = clamp(sstep(-0.02, 0.10, s.around) + 0.4 * brainRecess(s), 0.0, 1.0);
  return vec3((1.0 - 0.28 * farAir) / 1.15);
#else
  float air = clamp(sstep(0.01, 0.07, s.around) + 0.5 * brainRecess(s), 0.0, 1.0);
  vec2 e = s.canvas / vec2(39.0, 37.0);
  float chord = sqrt(max(0.0, 1.0 - dot(e, e)));
  float graze = mix(1.0, sstep(0.0, 0.6, dot(s.n, s.v)), 0.8);
  float I = mix(0.02, 0.90, pow(chord, 3.4) * graze * (1.0 - 0.55 * air));
  I *= 1.0 + (vnoise2(s.canvas * 11.0 + s.seed) - 0.5) * 0.12;
  return lin(vec3(clamp(I, 0.0, 1.0)));
#endif
}`,
});

export const STYLES: ArtStyle[] = [t1, curvature, contour, radiograph];
