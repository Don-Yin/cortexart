// Shared pieces of cortexart's brain styles: the frosted tones, and the anatomy signals for the other styles.
import { frostedStyle } from '@molart/art/frosted';
import { baseInk, type ArtStyle, type InkParams } from '@molart/art/types';

export type V3 = [number, number, number];
export const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255) as V3;
const hex = (c: V3) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
const glslVec = (h: string) => `vec3(${rgb(h).map((x) => x.toFixed(4)).join(', ')})`;
export interface Tone { deep: string; body: string; lite: string; frost: string; rim?: number; grain?: number; density?: number; behind?: number }

export const PRESETS: Record<string, Tone> = {
  quartz: { deep: '#5a6372', body: '#b9c0cb', lite: '#e8ebf0', frost: '#ffffff' },
  // blue #5076B2 and green #50B27B (common and subject space) at OKLab lightness: shadow 0.15, surface 0.70 / 0.80,
  // lit side 85% to white; chosen to keep the sulci-gyri contrast-to-noise and widen the lightness gap between them
  common: { deep: '#000923', body: '#779fde', lite: '#e8f1ff', frost: '#f3f7ff' },
  subject: { deep: '#000f05', body: '#75d69c', lite: '#ddffe9', frost: '#f0fef5' },
  tissue: { deep: '#8c4f45', body: '#e2a99a', lite: '#f5d6cc', frost: '#fff6f2' },
  amber: { deep: '#a8521f', body: '#ef9f5e', lite: '#f9cfa5', frost: '#fff1e4' },
  obsidian: { deep: '#0f1622', body: '#3b4656', lite: '#8a97aa', frost: '#dfe6ee' },
  glass: { deep: '#6b7686', body: '#c3cad4', lite: '#eef1f5', frost: '#ffffff', density: 0.07, behind: 0.75, rim: 0.9 },
};

/** A tone from one colour: darker recesses, the colour lifted towards white on the body, lit side and rim. */
export function toneFromHex(h: string): Tone {
  const c = rgb(h), mix = (k: number) => hex(c.map((x) => x + (1 - x) * k) as V3);
  return { deep: hex(c.map((x) => x * 0.52) as V3), body: mix(0.3), lite: mix(0.72), frost: mix(0.95) };
}

/** The frosted tones: MolArt's frosted body, one even tint shaded by light, sulcal depth, curvature and enclosure. */
export function brainStyle(id: string, t: Tone): ArtStyle {
  return {
    ...frostedStyle, id, label: id,
    technique: 'cortexart: frosted brain, one even tint shaded by light, sulcal depth, fundus curvature and enclosure.',
    wax: { ...frostedStyle.wax!, density: t.density ?? 0.5, behind: t.behind ?? 0.3 },
    ink: { ...frostedStyle.ink, color: rgb(t.deep), color2: rgb(t.deep), opacity: 0.08 },
    surfaceGLSL: /* glsl */ `
vec3 shadeSurface(Surface s){
  // s.phys = (near, far, wide enclosure probes, sulcal depth > 0 in sulci); s.around = mean curvature (> 0 in fundi)
  float near = s.phys.x, far = s.phys.y, sulc = s.phys.w, curv = s.around;
  vec3 deep = lin(${glslVec(t.deep)}), body = lin(${glslVec(t.body)}), lite = lin(${glslVec(t.lite)}), frostW = lin(${glslVec(t.frost)});
  vec3 key = normalize(vec3(-0.55, 0.62, 0.56));
  float wrap = clamp((dot(s.n, key) + 1.15) / 2.15, 0.0, 1.0);
  float recess = clamp(0.5 * sstep(-0.15, 0.9, sulc) + 0.4 * sstep(0.03, 0.25, curv)
                     + 0.6 * sstep(0.10, 0.75, far) + 0.3 * sstep(0.15, 0.70, near), 0.0, 1.0);
  float lit = clamp(wrap * (1.0 - 0.82 * recess), 0.0, 1.0);
  vec3 c = mix(deep, body, sstep(0.0, 0.55, lit));
  c = mix(c, lite, sstep(0.45, 0.92, lit) * 0.85);
  float e = 1.0 - clamp(dot(s.n, s.v), 0.0, 1.0);
  c = mix(c, mix(lite, frostW, 0.6), sstep(0.30, 0.80, e) * (1.0 - 0.8 * recess) * ${(t.rim ?? 0.7).toFixed(3)});
  c *= 1.0 + (vnoise2(s.canvas * 7.0 + s.on.xy * 2.0 + s.seed) - 0.5) * ${(t.grain ?? 0.08).toFixed(3)};
  return c;
}`,
  };
}

/** GLSL put before every other style's shader: what the brain's surface attributes mean, and a few helpers. */
export const ANATOMY = /* glsl */ `
// cortexart anatomy signals (src/styles/brain.ts), for a Surface s:
//   s.phys.w   sulcal depth, FreeSurfer sign: > 0 in sulci, < 0 on gyral crowns (about -1.5 .. 1.5)
//   s.around   mean curvature: > 0 in sulcal floors (fundi), < 0 on crowns (about -0.3 .. 0.3)
//   s.phys.x / s.phys.y   near / far enclosure: brain found a little / further out along the normal (0 .. 2)
//   s.phys.z   wide enclosure (0 .. 1)
//   s.canvas   2D coordinate fixed to the brain (mesh units, 1 unit = 2.5 mm): textures stay on the brain
//   s.on, s.objKey   normal and key light fixed to the brain; s.n, s.v   view-space normal and view vector
//   s.seed     the style seed; other Surface fields are protein ribbon data with no meaning here
//   brainPos() 3D position fixed to the brain (mesh units): solid textures that run through the brain
vec3 brainPos(){ return vObjPos; }   // MolArt's G-buffer varying (renderer/shaders.ts), not part of its style API
float brainRecess(Surface s){   // 0 on gyral crowns .. 1 deep in sulci (as the frosted tones)
  return clamp(0.5 * sstep(-0.15, 0.9, s.phys.w) + 0.4 * sstep(0.03, 0.25, s.around)
             + 0.6 * sstep(0.10, 0.75, s.phys.y) + 0.3 * sstep(0.15, 0.70, s.phys.x), 0.0, 1.0);
}
float brainWrap(Surface s){     // soft key light from the upper left, 0 .. 1
  return clamp((dot(s.n, normalize(vec3(-0.55, 0.62, 0.56))) + 1.15) / 2.15, 0.0, 1.0);
}
float brainLight(Surface s){ return clamp(brainWrap(s) * (1.0 - 0.82 * brainRecess(s)), 0.0, 1.0); }
float brainRim(Surface s){ return 1.0 - clamp(dot(s.n, s.v), 0.0, 1.0); }   // 0 facing the viewer .. 1 at the outline
`;

/** A style drawn in one colour: every pixel keeps its lightness and takes the hue of `hex`, with the colour's full
 * strength at its own lightness, fading towards white and black (computed in OKLab). */
export function recoloured(style: ArtStyle, hex: string): ArtStyle {
  return { ...style, id: `${style.id}@${hex}`, surfaceGLSL: /* glsl */ `
#define shadeSurface caOwnColours
${style.surfaceGLSL}
#undef shadeSurface
vec3 caOklab(vec3 c){
  vec3 lms = pow(max(mat3(0.4122, 0.2119, 0.0883, 0.5363, 0.6807, 0.2817, 0.0514, 0.1074, 0.6300) * c, 0.0), vec3(1.0 / 3.0));
  return mat3(0.2105, 1.9780, 0.0259, 0.7936, -2.4286, 0.7828, -0.0041, 0.4506, -0.8087) * lms;
}
vec3 shadeSurface(Surface s){
  float L = clamp(caOklab(caOwnColours(s)).x, 0.0, 1.0);
  vec3 t = caOklab(lin(${glslVec(hex)}));
  float m = L < t.x ? L / max(t.x, 1e-3) : (1.0 - L) / max(1.0 - t.x, 1e-3);
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963, -0.1056, -0.0895, 0.2158, -0.0639, -1.2915) * vec3(L, t.yz * pow(m, 0.8));
  return max(mat3(4.0767, -1.2684, -0.0042, -3.3077, 2.6098, -0.7034, 0.2310, -0.3413, 1.7076) * (lms * lms * lms), 0.0);
}` };
}

/** One of cortexart's own styles: opaque unless `wax` is given; `glsl` defines vec3 shadeSurface(Surface s) (linear rgb). */
export function makeStyle(o: { id: string; label: string; technique: string; glsl: string; ink?: Partial<InkParams>;
  wax?: ArtStyle['wax']; translucency?: number }): ArtStyle {
  return { ...frostedStyle, id: o.id, label: o.label, technique: o.technique, wax: o.wax, translucency: o.translucency,
    ink: { ...baseInk, ...o.ink }, surfaceGLSL: ANATOMY + o.glsl };
}
