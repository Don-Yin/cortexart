// The demo page: pick a style, optionally one colour to draw it in (a few ready ones, or any), and turn the brain
// (MolArt's trackball: drag, pinch or scroll).
// page.ts mounts it only when the page is opened without ?mesh= (by a person); headless renders never load it.
// Every style is in one list, grouped by theme: a gallery down the right side of a wide window, and on a phone one
// strip along the bottom with the themes above it as jump links.
interface Api {
  files?: Record<string, string>;   // a one-file copy's embedded files (base64)
  themes: [string, string[]][];   // style ids by theme, the tones first
  setTone(spec: string): void;
  setView(v: { dir: number[]; up: number[]; fitMm?: number }): void;
  describe(spec: string): { label: string };
}

const COLOURS: [string, string][] = [['slate', '#64748b'], ['blue', '#5076b2'], ['green', '#50b27b'], ['amber', '#f59e0b'],
  ['red', '#dc2626'], ['violet', '#7c3aed']];
const WIDE = '(min-width: 960px)', PANEL = 432;   // px: four thumbnails across, as most themes have four styles
const CSS = `
.ca { --bg: #ffffff; --fg: #111827; --muted: #6b7280; --border: #e5e7eb; --hover: #f3f4f6; --radius: 12px; --panel: 0px;
  position: fixed; inset: 0; pointer-events: none; font: 14px/20px system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--fg); }
.ca-top { position: absolute; top: 12px; left: 16px; right: calc(var(--panel) + 16px); display: grid; grid-template-columns: 1fr auto; align-items: center; }
.ca-name { margin: 0; font-weight: 600; pointer-events: auto; }
.ca-colours { grid-column: 1 / -1; display: flex; flex-wrap: wrap; margin-left: -11px; pointer-events: auto; }   /* the first dot under the name */
.ca-dot { position: relative; width: 44px; height: 44px; flex: none; display: grid; place-items: center; border: 0; background: none;
  color: var(--muted); cursor: pointer; padding: 0; }
.ca-dot span { width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--border); }
.ca-dot.ca-on span { outline: 2px solid var(--fg); outline-offset: 2px; }
.ca-dot input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ca-dot:has(input:focus-visible) { outline: 2px solid var(--fg); outline-offset: -2px; }
.ca-own span { background: linear-gradient(to top right, transparent 46%, var(--muted) 46% 54%, transparent 54%); }   /* no colour */
.ca-any:not(.ca-on) span, .ca-any.ca-on svg { display: none; }
.ca-icon { position: relative; width: 44px; height: 44px; flex: none; display: grid; place-items: center; border: 1px solid var(--border);
  border-radius: var(--radius); background: var(--bg); color: var(--fg); cursor: pointer; padding: 0; }
.ca-icon:hover { background: var(--hover); }
.ca-panel { position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; background: var(--bg);
  border-top: 1px solid var(--border); pointer-events: auto; }
.ca-tabs, .ca-list { display: flex; overflow-x: auto; scrollbar-width: none; }
.ca-tabs { gap: 4px; padding: 8px 12px 0; }
.ca-tab { flex: none; min-height: 44px; padding: 4px 12px; border: 0; border-radius: 8px; background: none; color: var(--muted);
  font: inherit; cursor: pointer; }
.ca-tab:hover, .ca-tab[aria-current="true"] { color: var(--fg); }
.ca-tab[aria-current="true"] { font-weight: 600; }
.ca-list { gap: 12px; padding: 4px 12px 8px; }
.ca-group { flex: none; display: flex; gap: 4px; }
.ca-group + .ca-group { padding-left: 12px; border-left: 1px solid var(--border); }
.ca-group h2 { display: none; margin: 0; font: inherit; font-weight: 600; }
.ca-chip { flex: none; min-width: 80px; padding: 4px 6px; display: flex; flex-direction: column; align-items: center; gap: 4px;
  border: 1px solid transparent; border-radius: var(--radius); background: none; color: var(--muted); font: inherit; cursor: pointer; }
.ca-chip:hover { background: var(--hover); color: var(--fg); }
.ca-chip[aria-pressed="true"] { border-color: var(--fg); color: var(--fg); }
.ca-chip img { width: 64px; height: 64px; object-fit: contain; }
.ca-chip span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ca-credit { margin: 0; padding: 0 16px 12px; color: var(--muted); }
.ca-credit a { color: inherit; }
.ca :focus-visible { outline: 2px solid var(--fg); outline-offset: -2px; }
@media ${WIDE} {
  body > canvas { width: calc(100vw - ${PANEL}px) !important; }
  .ca { --panel: ${PANEL}px; }
  .ca-panel { left: auto; top: 0; width: var(--panel); border-top: 0; border-left: 1px solid var(--border); }
  .ca-tabs { display: none; }
  .ca-list { flex: 1; flex-direction: column; gap: 16px; padding: 0 16px 16px; overflow: hidden auto; scrollbar-width: thin; }
  .ca-group { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  .ca-group + .ca-group { padding-left: 0; border-left: 0; }
  .ca-group h2 { display: block; grid-column: 1 / -1; position: sticky; top: 0; z-index: 1; padding: 12px 4px 4px; background: var(--bg); }
  .ca-chip { min-width: 0; padding: 4px 2px; }
  .ca-chip img { width: 72px; height: 72px; }
  .ca-credit { padding: 12px 16px; border-top: 1px solid var(--border); }
}
`;
const VIEW = { dir: [-1, 0, 0.12], up: [0, 0, 1] };   // from the left, a little above

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
};
/** a lucide icon at 18 px, stroke 1.5 */
function icon(paths: string[]) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ width: '18', height: '18', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const d of paths) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}
const link = (text: string, href: string) => Object.assign(el('a', '', text), { href });
const LICENCE = 'https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym/LICENSE';   // as mesh/LICENSE

export function mount(api: Api) {
  document.title = 'cortexart · brain styles';
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const ui = el('div', 'ca');
  const top = el('div', 'ca-top'), name = el('p', 'ca-name'), colours = el('div', 'ca-colours');
  const reset = el('button', 'ca-icon');
  reset.append(icon(['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5']));   // rotate-ccw
  reset.setAttribute('aria-label', 'reset view');
  // the colour the style is drawn in: its own, a ready one, or any
  const dots = [['own colours', ''], ...COLOURS].map(([label, value]) => {
    const d = el('button', value ? 'ca-dot' : 'ca-dot ca-own'), s = el('span');
    s.style.background = value;
    d.append(s);
    d.setAttribute('aria-label', label);
    d.onclick = () => { tint = value; show(); };
    return [d, value] as const;
  });
  const any = el('label', 'ca-dot ca-any'), anySwatch = el('span');
  const input = Object.assign(document.createElement('input'), { type: 'color', value: '#0ea5e9' });
  input.setAttribute('aria-label', 'any colour');
  any.append(icon(['M5 12h14', 'M12 5v14']), anySwatch, input);   // plus
  colours.append(...dots.map(([d]) => d), any);
  top.append(name, reset, colours);

  // every style, grouped by theme; on a phone the themes above the strip jump to their group and follow its scrolling
  const panel = el('div', 'ca-panel'), tabs = el('nav', 'ca-tabs'), list = el('div', 'ca-list');
  tabs.setAttribute('aria-label', 'themes');
  const chips: HTMLButtonElement[] = [], groups: [HTMLElement, HTMLElement][] = [];
  let jumped: [HTMLElement, HTMLElement] | undefined;   // a tapped theme stays current until the strip is touched
  let style = api.themes[0][1][0], tint = '';   // the style, and the one colour it is drawn in ('': its own)
  const show = () => {
    api.setTone(tint ? `${style}@${tint}` : style);
    name.textContent = api.describe(style).label;
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.spec === style));
    for (const [d, value] of dots) {
      d.classList.toggle('ca-on', value === tint);
      d.setAttribute('aria-pressed', String(value === tint));
    }
    any.classList.toggle('ca-on', !dots.some(([, value]) => value === tint));
    anySwatch.style.background = tint;
  };
  const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  for (const [theme, ids] of api.themes) {
    if (!ids.length) continue;
    const title = theme === 'molart' ? 'MolArt' : theme;
    const group = el('section', 'ca-group'), tab = el('button', 'ca-tab', title);
    group.append(el('h2', '', title));
    for (const spec of ids) {
      const c = el('button', 'ca-chip');
      c.dataset.spec = spec;
      const file = `thumbs/${spec}.png`;
      const img = Object.assign(document.createElement('img'), { src: api.files ? `data:image/png;base64,${api.files[file]}` : file, alt: '', loading: 'lazy' });
      img.onerror = () => img.remove();
      c.append(img, el('span', '', spec));   // the id, as code passes it (tone=...)
      c.title = api.describe(spec).label;
      c.onclick = () => { style = spec; show(); };
      chips.push(c);
      group.append(c);
    }
    const first = chips[chips.length - ids.length];
    tab.onclick = () => {   // the group's first style to the strip's left margin
      jumped = [group, tab];
      list.scrollTo({ left: first.offsetLeft - list.offsetLeft - 12, behavior: smooth });
      spy();
    };
    groups.push([group, tab]);
    list.append(group);
    tabs.append(tab);
  }
  const spy = () => {   // the theme at the strip's left edge
    const at = jumped ?? groups.filter(([g]) => g.offsetLeft - list.offsetLeft <= list.scrollLeft + 40).at(-1) ?? groups[0];
    for (const [, t] of groups) t.setAttribute('aria-current', String(t === at[1]));
    tabs.scrollTo({ left: at[1].offsetLeft - tabs.offsetLeft - 12, behavior: smooth });
  };
  list.addEventListener('scroll', spy, { passive: true });
  list.addEventListener('pointerdown', () => { jumped = undefined; });
  list.addEventListener('wheel', (e) => {   // a mouse wheel scrolls the strip sideways
    jumped = undefined;
    if (list.scrollWidth <= list.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    list.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });
  const credit = el('p', 'ca-credit', 'brain: MNI152 2009c template, © McConnell Brain Imaging Centre (');
  credit.append(link('licence', api.files ? LICENCE : 'mesh/LICENSE'), ') · drawn with ', link('MolArt', 'https://github.com/martin-steinegger/molart'));
  panel.append(tabs, list, credit);
  ui.append(top, panel);
  document.body.append(ui);
  spy();

  input.oninput = () => { tint = input.value; show(); };
  // Fit the brain (seen from the left about 180 mm wide and 160 mm tall) in the room the controls leave. The camera
  // aims at the canvas centre (the canvas ends where a side panel begins), so the room above and below that centre
  // is what the brain may use.
  const wide = matchMedia(WIDE);
  const fit = () => {
    const above = innerHeight / 2 - top.getBoundingClientRect().bottom - 24;
    const below = (wide.matches ? innerHeight : panel.getBoundingClientRect().top) - innerHeight / 2 - 24;
    const width = innerWidth - (wide.matches ? PANEL : 0);
    const pxPerMm = Math.max(0.5, Math.min(2 * Math.min(above, below) / 160, 0.88 * width / 180));
    api.setView({ ...VIEW, fitMm: innerHeight / 2 / pxPerMm });
  };
  reset.onclick = fit;
  addEventListener('resize', fit);
  fit();
  show();
}
