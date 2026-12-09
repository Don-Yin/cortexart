// cortexart page: MolArt's renderer drawing a brain mesh, with brain styles and an overlay pass for cut planes.
//
// MolArt (pinned, never edited) builds a protein surface in MolartRenderer.geometryFor(); here that one method is
// replaced on the instance by a geometry read from a mesh folder written by python/cortexart/mesh.py, and the
// renderer gets a stand-in structure (one chain per mesh group) and a view frame. Everything else (G-buffer
// shading, wax translucency peels, frost softening, ink, anti-aliasing, transparent export) is MolArt's.
import * as THREE from 'three';
import { MolartRenderer } from '@molart/renderer/renderer';
import { allStyles, getStyle, registerStyle } from '@molart/art/registry';
import { PRESETS, brainStyle, rgb, toneFromHex, type Tone, type V3 } from './styles/brain';
import { STYLES, THEMES } from './styles/index';
interface Meta { scale: number; centre_mm: V3; bbox_mm: [V3, V3]; groups: number; vertices: number; triangles: number }
interface View { dir: V3; up: V3; fitMm?: number; fov?: number; zoom?: number }
/** A cut plane at world z (mm): outline `width` mm (0: none), `sheet` fill opacity in colour `fill`, and `cut` mm:
 * a line where the plane meets the visible brain surface (0: none). */
interface Plane { z: number; color?: string; width?: number; sheet?: number; fill?: string; cut?: number }

const q = new URLSearchParams(location.search);
const dir = q.get('mesh') ?? './mesh';

// ---------- styles: frosted tones (brain-<tone>), cortexart's own styles, and three MolArt styles that keep the folds ----------
const MOLART_KEPT = ['davinci', 'schiele', 'klimt'];
const MOLART_NOTES: Record<string, string> = {   // MolArt's own descriptions speak of helices and strands
  davinci: 'MolArt\'s da Vinci, unchanged: sepia pen study, hatching that builds up in the shadows, lit folds left as paper.',
  schiele: 'MolArt\'s Schiele, unchanged: nervous dark contour and pale washes.',
  klimt: 'MolArt\'s Klimt, unchanged: hammered gold leaf.',
};
for (const [k, t] of Object.entries(PRESETS)) registerStyle(brainStyle(`brain-${k}`, t));
for (const s of STYLES) registerStyle(s);
const NAMED = [...STYLES.map((s) => s.id), ...MOLART_KEPT];

/** Style id for a preset name, a #RRGGBB colour or an explicit tone {deep, body, lite, frost} (registered on first use). */
function styleFor(spec: string | Tone): string {
  if (typeof spec === 'object') {
    const key = JSON.stringify(spec);
    let h = 2166136261;
    for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const id = `brain-t${(h >>> 0).toString(16)}`;
    if (!allStyles().some((s) => s.id === id)) registerStyle(brainStyle(id, spec));
    return id;
  }
  if (PRESETS[spec]) return `brain-${spec}`;
  if (NAMED.includes(spec)) return spec;
  if (!/^#[0-9a-fA-F]{6}$/.test(spec)) throw new Error(`tone must be one of ${[...Object.keys(PRESETS), ...NAMED].join(', ')} or #RRGGBB, got ${spec}`);
  const id = `brain-${spec.slice(1).toLowerCase()}`;
  if (!allStyles().some((s) => s.id === id)) registerStyle(brainStyle(id, toneFromHex(spec)));
  return id;
}

// ---------- mesh ----------
// A one-file copy carries the mesh folder and thumbnails in window.__files, for viewers that allow no requests;
// otherwise the files come from the folder `dir`.
// SAFETY: only scripts/single-file.mjs writes window.__files, as {'mesh/<name>' | 'thumbs/<id>.png': base64}.
const files = (window as unknown as { __files?: Record<string, string> }).__files;
const bytes = async (name: string): Promise<ArrayBuffer> => {
  if (files) return Uint8Array.from(atob(files[`mesh/${name}`]), (c) => c.charCodeAt(0)).buffer;
  const res = await fetch(`${dir}/${name}`);
  if (!res.ok) throw new Error(`${dir}/${name}: HTTP ${res.status}`);
  return res.arrayBuffer();
};
const load = async <T>(name: string, T: new (b: ArrayBuffer) => T) => new T(await bytes(name));
const meta: Meta = JSON.parse(new TextDecoder().decode(await bytes('meta.json')));
const [pos, nrm, phys, group, idx, sulc, curv] = await Promise.all([
  load('positions.f32', Float32Array), load('normals.f32', Float32Array), load('phys.f32', Float32Array),
  load('group.f32', Float32Array), load('indices.u32', Uint32Array), load('sulc.f32', Float32Array), load('curv.f32', Float32Array),
]);
const n = pos.length / 3;
const surf = new Float32Array(n * 4), info = new Float32Array(n * 4), tangents = new Float32Array(n * 3);
for (let i = 0; i < n; i++) {
  surf[4 * i] = group[i] * 10;   // constant per chain (the contour pass reads it), as in MolArt's buildSurface
  surf[4 * i + 1] = curv[i];      // unused by MolArt's surface styles; carries curvature
  phys[4 * i + 3] = sulc[i];      // unused by MolArt; carries sulcal depth
  info[4 * i] = group[i];         // chain index -> layer lookup in MolArt's vertex shader
  info[4 * i + 2] = 1;
  tangents[3 * i] = 1;
}
const g = new THREE.BufferGeometry();
const attr = (k: string, a: Float32Array, size: number) => g.setAttribute(k, new THREE.BufferAttribute(a, size));
attr('position', pos, 3); attr('normal', nrm, 3); attr('aSurf', surf, 4); attr('aInfo', info, 4); attr('aTangent', tangents, 3);
attr('aPhys', phys, 4); attr('aRun', new Float32Array(n * 2), 2); attr('aFacet', new Float32Array(n), 1); attr('aFace', new Float32Array(n * 4), 4);
g.setIndex(new THREE.BufferAttribute(idx, 1));
g.computeBoundingSphere();
g.computeBoundingBox();
const radius = g.boundingSphere!.radius;

// ---------- renderer ----------
const canvas = document.createElement('canvas');
canvas.style.cssText = 'width:100vw;height:100vh;display:block';
document.body.style.margin = '0';
document.body.appendChild(canvas);
const r = new MolartRenderer(canvas);
// SAFETY: MolArt keeps structure, frame, geometryFor and updateMesh private. The pinned commit
// (external/README.md) reads only id, chains[].index/id, residues and coords from `structure`, and the
// fields below from `frame`; re-check both when the pin moves.
const R = r as unknown as Record<string, unknown> & { updateMesh(): void };

const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** MolArt's view frame (anchors its painted key light and noise) for a camera direction and up vector. */
function frameFor(toCam: V3, up: V3) {
  const az = norm(toCam), d = up[0] * az[0] + up[1] * az[1] + up[2] * az[2];
  const ay = norm([up[0] - d * az[0], up[1] - d * az[1], up[2] - d * az[2]]);
  return { centre: [0, 0, 0] as V3, axes: [cross(ay, az), ay, az] as [V3, V3, V3], radius, extent: [radius, radius * 0.8, radius * 0.7] as V3 };
}
R.structure = {
  id: 'cortexart', residues: [], coords: new Float32Array(0), caOnly: false, notes: [], ssSource: 'none',
  chains: Array.from({ length: meta.groups }, (_, i) => ({ index: i, id: `G${i}` })),
};
R.geometryFor = () => g;

/** Camera looking at the mesh centre from `dir`; fitMm = half the picture height in mm at the centre (like a parallel scale). */
let viewHalfMm = 1;
function setView(v: View) {
  const fov = v.fov ?? 12, d = norm(v.dir);
  const half = v.fitMm ? v.fitMm * meta.scale : (radius * 0.9) / (v.zoom ?? 1);
  viewHalfMm = half / meta.scale;
  const dist = half / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  R.frame = frameFor(d, v.up);
  r.setCameraState({ position: [d[0] * dist, d[1] * dist, d[2] * dist], target: [0, 0, 0], up: v.up, fov });
  R.updateMesh();
}
setView({ dir: [-1, 0.55, 0.45], up: [0, 0, 1] });
r.setStyle(getStyle('brain-quartz'), { seed: 1, deform: 0 });   // grey: a generic brain

// ---------- overlay: cut planes as outlines (optionally a sheet and cut lines), hidden where the brain is in front ----------
const overlay = new THREE.Scene();
overlay.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })));
const planeGroup = new THREE.Group();
overlay.add(planeGroup);
const raw = (h: string) => new THREE.Color().setRGB(...rgb(h), THREE.LinearSRGBColorSpace);   // written to the PNG as given

// Cut lines: the brain drawn again at its own depth, coloured only within a few pixels of each plane's z
// (distance in pixels = |z - plane| / screen gradient of z), so a line keeps one width on screen.
const MAX_CUTS = 8;
const cutMat = new THREE.ShaderMaterial({
  uniforms: { uZ: { value: new Float32Array(MAX_CUTS) }, uHalf: { value: new Float32Array(MAX_CUTS) },
    uCol: { value: Array.from({ length: MAX_CUTS }, () => new THREE.Vector3()) }, uN: { value: 0 } },
  vertexShader: 'varying float vZ; void main() { vZ = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uZ[${MAX_CUTS}]; uniform float uHalf[${MAX_CUTS}]; uniform vec3 uCol[${MAX_CUTS}]; uniform int uN;
varying float vZ;
void main() {
  float px = max(length(vec2(dFdx(vZ), dFdy(vZ))), 1e-6), best = 0.0;
  vec3 col = vec3(0.0);
  for (int i = 0; i < ${MAX_CUTS}; i++) {
    if (i >= uN) break;
    float cov = clamp(uHalf[i] + 0.5 - abs(vZ - uZ[i]) / px, 0.0, 1.0);
    if (cov > best) { best = cov; col = uCol[i]; }
  }
  if (best <= 0.0) discard;
  gl_FragColor = vec4(col, best);
}`,
  transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,   // wins ties with the depth pass's own triangles
});
const cutMesh = new THREE.Mesh(g, cutMat);
cutMesh.visible = false;
cutMesh.renderOrder = 3;
overlay.add(cutMesh);
let cutMm: number[] = [];

function setPlanes(planes: Plane[]) {
  for (const c of [...planeGroup.children]) { planeGroup.remove(c); (c as THREE.Mesh).geometry.dispose(); }
  const box = g.boundingBox!, sx = (box.max.x - box.min.x) * 1.02, sy = (box.max.y - box.min.y) * 1.02;
  const cx = (box.max.x + box.min.x) / 2, cy = (box.max.y + box.min.y) / 2;
  const cuts = planes.filter((p) => (p.cut ?? 0) > 0).slice(0, MAX_CUTS);
  cuts.forEach((p, i) => {
    cutMat.uniforms.uZ.value[i] = (p.z - meta.centre_mm[2]) * meta.scale;
    cutMat.uniforms.uCol.value[i].set(...rgb(p.color ?? '#8a8577'));
  });
  cutMm = cuts.map((p) => p.cut ?? 0);
  cutMat.uniforms.uN.value = cuts.length;
  cutMesh.visible = cuts.length > 0;
  for (const p of planes) {
    const z = (p.z - meta.centre_mm[2]) * meta.scale, w = (p.width ?? 0.5) * meta.scale;
    if ((p.sheet ?? 0) > 0) {
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), new THREE.MeshBasicMaterial({
        color: raw(p.fill ?? '#e9e4d8'), transparent: true, opacity: p.sheet, depthWrite: false, side: THREE.DoubleSide }));
      sheet.position.set(cx, cy, z);
      planeGroup.add(sheet);
    }
    if ((p.width ?? 0.5) <= 0) continue;
    const mat = new THREE.MeshBasicMaterial({ color: raw(p.color ?? '#8a8577') });
    for (const [ex, ey, lx, ly] of [[cx, cy - sy / 2, sx + w, w], [cx, cy + sy / 2, sx + w, w], [cx - sx / 2, cy, w, sy + w], [cx + sx / 2, cy, w, sy + w]]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, w), mat);
      edge.position.set(ex, ey, z);
      edge.renderOrder = 2;
      planeGroup.add(edge);
    }
  }
}

/** Overlay pixels at the export's size and projection: premultiplied RGBA, top row first; null when empty. */
function overlayPixels(w: number, h: number): Uint8ClampedArray | null {
  if (!planeGroup.children.length && !cutMesh.visible) return null;
  const ss = 2, W = w * ss, H = h * ss, cam = r.camera, ren = r.renderer;
  const pxPerMm = (Math.min(w, h) * ss) / (2 * viewHalfMm);
  cutMm.forEach((mm, i) => { cutMat.uniforms.uHalf.value[i] = (mm / 2) * pxPerMm; });
  const fov = cam.fov, aspect = cam.aspect;
  cam.aspect = w / h;
  if (cam.aspect < 1) cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) / cam.aspect));
  cam.updateProjectionMatrix();
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, depthBuffer: true });
  ren.setRenderTarget(rt);
  ren.setClearColor(0x000000, 0);
  ren.clear(true, true, true);
  ren.render(overlay, cam);
  const buf = new Uint8Array(W * H * 4);
  ren.readRenderTargetPixels(rt, 0, 0, W, H, buf);
  ren.setRenderTarget(null);
  rt.dispose();
  cam.fov = fov; cam.aspect = aspect; cam.updateProjectionMatrix();
  r.invalidate();
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((h - 1 - y) * w + x) * 4;   // GL rows run bottom up
    for (let k = 0; k < 4; k++) {
      let s = 0;
      for (let dy = 0; dy < ss; dy++) for (let dx = 0; dx < ss; dx++) s += buf[((y * ss + dy) * W + x * ss + dx) * 4 + k];
      out[o + k] = s / (ss * ss);
    }
  }
  return out;
}

async function exportPNGBase64(w: number, h: number, transparent = true): Promise<string> {
  const px = r.renderPixels(w, h, transparent);   // straight alpha, top row first
  const ov = overlayPixels(w, h);
  if (ov) for (let i = 0; i < px.length; i += 4) {
    const a = ov[i + 3] / 255;
    if (a <= 0) continue;
    const ba = px[i + 3] / 255, oa = a + ba * (1 - a);
    for (let k = 0; k < 3; k++) px[i + k] = (ov[i + k] + px[i + k] * ba * (1 - a)) / Math.max(oa, 1e-6);
    px[i + 3] = oa * 255;
  }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  // SAFETY: renderPixels allocates a fresh Uint8ClampedArray on an ArrayBuffer (never shared memory).
  c.getContext('2d')!.putImageData(new ImageData(px as unknown as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  const blob: Blob = await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('PNG encoding failed'))), 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const api = {
  files,
  presets: Object.keys(PRESETS),
  styles: NAMED,
  /** Every style id by theme, as the demo page groups them: the tones, cortexart's themes, then MolArt's. */
  themes: [['tones', Object.keys(PRESETS)], ...THEMES.map(([t, s]): [string, string[]] => [t, s.map((x) => x.id)]),
    ['molart', MOLART_KEPT]] as [string, string[]][],
  describe: (spec: string) => {
    const st = getStyle(styleFor(spec));
    return { label: PRESETS[spec] ? spec : MOLART_NOTES[spec] ? `MolArt ${st.label}` : st.label, technique: MOLART_NOTES[spec] ?? st.technique };
  },
  info: () => ({ ...meta, radiusUnits: radius }),
  setTone: (spec: string | Tone) => r.setStyle(getStyle(styleFor(spec))),
  setView,
  setPlanes,
  getCamera: () => r.getCameraState(),
  exportPNGBase64,
};
// SAFETY: one global automation handle for scripts/render.mjs; nothing else writes window.cortexart.
(window as unknown as { cortexart: unknown }).cortexart = api;
document.getElementById('status')?.remove();
document.title = 'ready';
if (!q.has('mesh')) (await import('./demo')).mount(api);   // opened by a person: the demo controls
