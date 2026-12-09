// cortexart's own brain styles, theme: prints. Helpers and the meaning of the surface signals: ./brain.ts.
import type { ArtStyle } from '@molart/art/types';
import { makeStyle, rgb } from './brain';

/** A #RRGGBB colour as a linear-rgb GLSL expression. */
const L = (h: string) => `lin(vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')}))`;

/**
 * GLSL shared by the print styles. s.canvas is the brain's position on the picture plane of the view it was framed for
 * (mesh units, fixed to the brain), so marks laid on it sit on the plate like a printmaker's.
 */
const PRINT = /* glsl */ `
float prKey(Surface s){ return dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))); }   // the soft key light, -1 .. 1
mat2 prRot(float a){ float c = cos(a), sn = sin(a); return mat2(c, sn, -sn, c); }
// how dark the shade is: 0 lit gyral crown .. 1 deep sulcus (curvature for the folds, key light for the roundness)
float prShade(Surface s){
  float fold = sstep(-0.01, 0.06, s.around);
  float crown = sstep(-0.015, -0.07, s.around);
  return clamp(0.72 * (1.0 - max(prKey(s), 0.0)) + 0.6 * fold + 0.6 * brainRecess(s) - 0.15 * crown, 0.0, 1.0);
}
// ink cover of parallel lines at the integers of f, half-width w (in periods): box-filtered over the pixel, faded to
// the mean cover where the lines lie less than four pixels apart (no moire in small pictures)
float prLines(float f, float w){
  float fw = max(length(vec2(dFdx(f), dFdy(f))), 1e-5);
  float d = abs(fract(f + 0.5) - 0.5);
  float cov = clamp((min(d + 0.5 * fw, w) - max(d - 0.5 * fw, -w)) / fw, 0.0, 1.0);
  return mix(cov, clamp(2.0 * w, 0.0, 1.0), sstep(0.25, 0.5, fw));
}
// a fine grain, spread to an even 0 .. 1 so that thresholding it at a tone inks about that fraction of the surface
float prGrain(vec2 c, float scale, float k){
  float g = 0.55 * vnoise2(c * scale + k) + 0.45 * vnoise2(c * scale * 2.17 - k + 7.0);
  return clamp(0.5 + (g - 0.5) * 2.4, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------- mezzotint
const MEZZOTINT = PRINT + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 paper = ${L('#f1e8d4')}, ink = ${L('#140e0b')};
  float rec = brainRecess(s), rim = brainRim(s), key = prKey(s);
  float fold = sstep(-0.01, 0.07, s.around), crown = sstep(0.0, -0.08, s.around);
  // what the burnisher brings up from the black ground: a broad light from the upper left, strongest on the crowns,
  // the sulci left black, and the form turning into the dark at its edge
  float B = sstep(0.05, 0.95, key) * (1.0 - 0.95 * fold) * (1.0 - 0.85 * rec);
  B = max(B * (0.7 + 0.4 * crown), 0.3 * crown * (1.0 - rec) * (1.0 - fold));
  B = clamp(B, 0.0, 1.0) * (1.0 - sstep(0.35, 0.8, rim));
  // the rocked ground: a fine grain of pits that hold the ink, scraped down where the plate is burnished; the grain
  // shows most in the half-tones, the black stays velvety and the burnished lights smooth. B is a lightness, so
  // half-burnished reads as a mid tone
  float g = prGrain(s.canvas, 7.5, s.seed) - 0.5;
  B = clamp(B + (0.05 + 0.9 * B * (1.0 - B)) * g, 0.0, 1.0);
  return mix(ink, paper, pow(B, 2.2));
}`;

// ---------------------------------------------------------------- woodblock
const WOODBLOCK = PRINT + /* glsl */ `
// a long kozo fibre: where the slow noise n crosses one half, about 0.1 mesh units wide, never thinner than a pixel
float wbFibre(float n, float upp){
  float dpx = abs(n - 0.5) / max(length(vec2(dFdx(n), dFdy(n))), 1e-6);
  float w = 0.05 / upp, wd = max(w, 0.5);
  return (1.0 - sstep(wd - 0.5, wd + 0.5, dpx)) * min(1.0, w / 0.5);
}
vec3 shadeSurface(Surface s){
  vec3 paper = ${L('#f2e7cf')}, ochre = ${L('#e3b04e')}, ochre2 = ${L('#bb7430')}, verm = ${L('#d44a2c')},
       verm2 = ${L('#982620')}, sumi = ${L('#1f1917')};
  vec2 c = s.canvas;
  // the shadow block, cut by hand: vermilion where the form turns from the light; ochre elsewhere, wiped to bare
  // paper towards the light (bokashi)
  float diag = clamp(dot(c, vec2(0.64, -0.77)) / 36.0, -1.0, 1.0);
  float Z = 0.5 * (1.0 - prKey(s)) + 0.6 * brainRecess(s) + 0.4 * diag + 0.12 * (fbm2(c * 0.12 + s.seed) - 0.5);
  float aa = 0.7 * fwidth(Z) + 1e-4, vz = sstep(0.55 - aa, 0.55 + aa, Z);
  vec3 col = mix(mix(paper, ochre, sstep(-0.9, -0.25, diag)), verm, vz);
  // a second block for the sulcal banks, a darker ochre or crimson, so that every gyrus stands as a shape
  float cut = 0.012 * (fbm2(c * 0.5 + s.seed * 3.0) - 0.5);
  float ba = 0.7 * fwidth(s.around) + 1e-4;
  col = mix(col, mix(ochre2, verm2, vz), sstep(-0.004 - ba, -0.004 + ba, s.around + cut));
  // printed from cherry wood with a baren: the block's grain and a mottled transfer
  float grain = fbm2(vec2(c.x * 0.05, c.y * 0.9) + 0.8 * vec2(fbm2(c * 0.08 + 5.0), 0.0) + s.seed);
  col *= 0.92 + 0.12 * grain + 0.06 * (vnoise2(c * 1.5 + s.seed * 5.0) - 0.5);
  // keyblock: sumi lines along the sulcal floors
  float ka = 0.7 * fwidth(s.around) + 1e-4;
  col = mix(col, sumi, sstep(0.042 - ka, 0.042 + ka, s.around));
  // kozo paper: long fibres take less ink and show pale through it
  float upp = max(0.5 * (fwidth(c.x) + fwidth(c.y)), 1e-5);
  float fib = max(wbFibre(fbm2(prRot(1.1) * c * vec2(0.5, 0.06) + 31.0), upp),
                  wbFibre(fbm2(prRot(-0.4) * c * vec2(0.4, 0.05) + 57.0), upp));
  return mix(col, paper * 0.96, 0.16 * fib);
}`;

// ---------------------------------------------------------------- risograph
const RISOGRAPH = PRINT + /* glsl */ `
vec3 shadeSurface(Surface s){
  vec3 paper = ${L('#fbf8f1')}, pink = ${L('#ff48b0')}, yellow = ${L('#ffe800')};
  vec2 c = s.canvas;
  float key = prKey(s), crown = sstep(-0.02, -0.08, s.around);
  float fold = max(sstep(0.015, 0.045, s.around), sstep(0.3, 0.8, brainRecess(s)));
  // yellow drum on the side turned to the light (knocked out to paper on its brightest crowns), pink drum on the side
  // turned away; both inks in the sulci, overprinting to red-orange
  float side = sstep(0.05, 0.5, key + 0.2 * crown);
  float ty = max(side * (1.0 - 0.8 * sstep(0.72, 0.95, key) * crown), fold);
  float tp = max(0.82 * (1.0 - side), fold);
  float cy = sstep(-0.1, 0.1, ty - prGrain(c, 6.0, 0.0));
  float cp = sstep(-0.1, 0.1, tp - prGrain(c, 6.0, 5.0));
  // the drums lay ink unevenly
  cy *= 0.86 + 0.14 * fbm2(c * 0.08 + 3.0);
  cp *= 0.84 + 0.16 * fbm2(c * 0.08 + 11.0);
  return paper * mix(vec3(1.0), yellow, cy) * mix(vec3(1.0), pink, cp);
}`;

export const STYLES: ArtStyle[] = [
  makeStyle({
    id: 'mezzotint', label: 'mezzotint',
    technique: 'Mezzotint: a plate rocked to a velvety black ground, the lights burnished out of it: the lit gyral crowns brought up to cream through a fine grain, the sulci and the edges of the form left black; no lines.',
    glsl: MEZZOTINT,
    ink: { color: rgb('#140e0b'), color2: rgb('#140e0b'), width: 0.6, softness: 0.5, opacity: 0.6 },
  }),
  makeStyle({
    id: 'woodblock', label: 'woodblock',
    technique: 'Ukiyo-e colour woodblock: a black keyblock outline and sumi lines in the sulci, flat ochre and vermilion blocks with hand-cut edges and a darker second block on the sulcal banks, the ochre wiped to bare paper towards the light as a bokashi, wood grain and baren mottling on fibrous kozo paper, slightly off register.',
    glsl: WOODBLOCK,
    ink: { color: rgb('#1f1917'), color2: rgb('#1f1917'), width: 2.8, softness: 0.35, misregister: [1.6, -1.2] },
  }),
  makeStyle({
    id: 'risograph', label: 'risograph',
    technique: 'Risograph in two fluorescent inks: a yellow drum for the lit side, a pink drum for the shade and the outline, both in the sulci where they overprint to red-orange, grainy, unevenly inked and slightly off register.',
    glsl: RISOGRAPH,
    ink: { color: rgb('#ff48b0'), color2: rgb('#ff48b0'), width: 2.0, softness: 0.5, opacity: 0.95, misregister: [4.0, -3.0] },
  }),
];
