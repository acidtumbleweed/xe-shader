// The scene editor: an outline (World + the objects) and an inspector of fields for the chosen item, over the same
// JSON the text box holds. Every change edits the JSON (kept as the person wrote it, defaults left out), writes it
// back to the text box and asks for a rebuild. On the stage: a click picks the object under the pointer, Shift+drag
// slides the chosen object over the ground (Shift+Alt+drag lifts it), a plain drag still turns the camera.

import { el } from './dom.js';
import { setupSceneView } from './scene-view.js';
import { SHAPES, PATTERNS, OPS, TERRAIN_STYLES, FLAT_TYPES, LOOK_STYLES, normalize, cameraRay } from './scene.js';

// JSON with short arrays of numbers on one line, so positions read as [0, 1, 0].
export function stringify(value, indent = '') {
  if (Array.isArray(value) && value.every((v) => typeof v === 'number')) return '[' + value.join(', ') + ']';
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    const inner = indent + '  ';
    return '[\n' + value.map((v) => inner + stringify(v, inner)).join(',\n') + '\n' + indent + ']';
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (!keys.length) return '{}';
    const inner = indent + '  ';
    return '{\n' + keys.map((k) => inner + JSON.stringify(k) + ': ' + stringify(value[k], inner)).join(',\n') + '\n' + indent + '}';
  }
  return JSON.stringify(value);
}

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) {
    if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {};
    o = o[k];
  }
  o[keys[keys.length - 1]] = value;
}

// The sections of the World item: [title, fields, optional]. A field = [label, path, kind, options]; kind: color,
// range [min, max, step], check, select, vec3. An optional section shows only while it's in the scene (on(scene)),
// is added from the "Add to the world" menu (add(raw)) and taken out with its × (remove(raw)).
const turn = (path, onValue, offValue) => ({
  on: (sc) => { const v = getPath(sc, path); return typeof offValue === 'number' ? v > offValue : v !== offValue; },
  add: (raw) => setPath(raw, path, onValue),
  remove: (raw) => setPath(raw, path, offValue),
});
export const WORLD = [
  ['Sky', [
    ['Top', 'sky.top', 'color'], ['Horizon', 'sky.horizon', 'color'], ['Glow', 'sky.glow', 'color'],
    ['Gradient curve', 'sky.curve', 'range', [0.05, 3, 0.05]],
  ]],
  ['Sun', [
    ['Direction', 'sun.azimuth', 'range', [-180, 180, 1]], ['Height', 'sun.elevation', 'range', [-10, 90, 0.5]],
    ['Colour', 'sun.color', 'color'], ['Size', 'sun.size', 'range', [0, 5, 0.05]], ['Strength', 'sun.strength', 'range', [0, 4, 0.05]],
  ]],
  ['Look', [
    ['Style', 'look.style', 'select', LOOK_STYLES], ['Exposure', 'look.exposure', 'range', [0.1, 4, 0.05]],
    ['Saturation', 'look.saturation', 'range', [0, 3, 0.05]], ['Contrast', 'look.contrast', 'range', [0.3, 2.5, 0.05]],
    ['Sun bloom', 'look.bloom', 'range', [0, 2, 0.05]], ['Vignette', 'look.vignette', 'range', [0, 1, 0.01]],
    ['Grain', 'look.grain', 'range', [0, 1, 0.01]], ['Posterize', 'look.posterize', 'range', [0, 64, 1]],
    ['Scanlines', 'look.scanlines', 'range', [0, 1, 0.01]],
  ]],
  ['Clouds', [
    ['Amount', 'sky.clouds.amount', 'range', [0.01, 1, 0.01]], ['Size', 'sky.clouds.scale', 'range', [0.1, 5, 0.05]],
    ['Colour', 'sky.clouds.color', 'color'], ['Shade', 'sky.clouds.shade', 'color'],
  ], turn('sky.clouds.amount', 0.5, 0)],
  ['Stars', [['Amount', 'sky.stars.amount', 'range', [0.01, 1, 0.01]], ['Colour', 'sky.stars.color', 'color']], turn('sky.stars.amount', 0.5, 0)],
  ['Rainbow', [['Strength', 'sky.rainbow.strength', 'range', [0.01, 1, 0.01]], ['Size', 'sky.rainbow.size', 'range', [5, 80, 1]]], turn('sky.rainbow.strength', 0.6, 0)],
  ['Haze', [['Density', 'haze.density', 'range', [0.001, 0.2, 0.001]], ['Colour', 'haze.color', 'color']], turn('haze.density', 0.02, 0)],
  ['Ground', [
    ['Height', 'ground.height', 'range', [-5, 5, 0.05]],
    ['Colour', 'ground.material.color', 'color'], ['Second colour', 'ground.material.color2', 'color'],
    ['Pattern', 'ground.material.pattern', 'select', PATTERNS], ['Pattern size', 'ground.material.scale', 'range', [0.05, 10, 0.05]],
    ['Reflection', 'ground.material.reflect', 'range', [0, 1, 0.01]],
  ], turn('ground.enabled', true, false)],
  ['Water', [
    ['Height', 'water.height', 'range', [-5, 5, 0.05]], ['Colour', 'water.color', 'color'],
    ['Reflection', 'water.reflect', 'range', [0, 1, 0.01]], ['Waves', 'water.waves', 'range', [0, 2, 0.01]], ['Speed', 'water.speed', 'range', [0, 5, 0.05]],
  ], turn('water.enabled', true, false)],
  ['2D fractal', [
    ['Fractal', 'flat.type', 'select', FLAT_TYPES], ['Zoom', 'flat.zoom', 'range', [0.1, 1000, 0.1]],
    ['Iterations', 'flat.iterations', 'range', [8, 2000, 1]], ['Power', 'flat.power', 'range', [2, 8, 1]],
    ['Inside', 'flat.inside', 'color'], ['Colour 1', 'flat.color1', 'color'], ['Colour 2', 'flat.color2', 'color'], ['Colour 3', 'flat.color3', 'color'],
    ['Bands', 'flat.bands', 'range', [0.1, 20, 0.1]], ['Colour speed', 'flat.speed', 'range', [-5, 5, 0.05]],
  ], { on: (sc) => sc.flat.type !== 'none', add: (raw) => setPath(raw, 'flat.type', 'mandelbrot'), remove: (raw) => { delete raw.flat; } }],
  ['Camera', [
    ['Position', 'camera.position', 'vec3', 0.1], ['Looks at', 'camera.target', 'vec3', 0.1], ['Field of view', 'camera.fov', 'range', [10, 120, 1]],
  ]],
  ['Quality', [
    ['Reflections', 'quality.bounces', 'range', [1, 4, 1]], ['March steps', 'quality.steps', 'range', [16, 400, 1]],
    ['Shadows', 'quality.shadows', 'check'], ['View distance', 'quality.distance', 'range', [5, 1000, 5]],
  ]],
];

const PARAM_RANGES = {
  radius: [0.05, 20, 0.05], thickness: [0.01, 5, 0.01], height: [0.05, 40, 0.05], size: [0.05, 40, 0.05], round: [0, 2, 0.01],
  roughness: [0.2, 0.8, 0.01], seed: [0, 100, 1], power: [2, 16, 0.1], iterations: [1, 12, 1],
  count: [1, 32, 1], open: [0, 1, 0.01], twist: [-720, 720, 1],
};

function objectFields(shape, meshNames = []) {
  const params = Object.entries(SHAPES[shape] || {}).map(([k, def]) =>
    [k[0].toUpperCase() + k.slice(1), k, Array.isArray(def) ? 'vec3' : 'range', Array.isArray(def) ? 0.05 : PARAM_RANGES[k]]);
  return [
    ['Object', [['Name', 'name', 'text'], ['Shape', 'shape', 'select', Object.keys(SHAPES)],
      ...(shape === 'mesh' ? [['Bank object', 'mesh', 'select', ['', ...meshNames]]] : []),
      ...(shape === 'terrain' ? [['Style', 'style', 'select', TERRAIN_STYLES]] : []), ...params]],
    ['Combine', [
      ['Join', 'op', 'select', OPS], ['Blend', 'blend', 'range', [0, 2, 0.01]],
      ['Copies', 'repeat.count', 'vec3', 1], ['Spacing', 'repeat.spacing', 'vec3', 0.05],
      ['Ring copies', 'ring.count', 'range', [1, 32, 1]], ['Ring radius', 'ring.radius', 'range', [0, 20, 0.05]],
    ]],
    ['Place', [
      ['Position', 'position', 'vec3', 0.05], ['Rotation', 'rotation', 'vec3', 1],
      ['Scale', 'scale', 'range', [0.05, 10, 0.01]], ['Spin', 'spin', 'range', [-180, 180, 1]],
    ]],
    ['Material', [
      ['Colour', 'material.color', 'color'], ['Second colour', 'material.color2', 'color'],
      ['Pattern', 'material.pattern', 'select', PATTERNS], ['Pattern size', 'material.scale', 'range', [0.05, 20, 0.05]],
      ['Reflection', 'material.reflect', 'range', [0, 1, 0.01]], ['Shine', 'material.shine', 'range', [1, 256, 1]],
      ['Glow', 'material.glow', 'range', [0, 1, 0.01]], ['Bump', 'material.bump', 'range', [0, 1, 0.01]],
      ['Glass', 'material.glass', 'range', [0, 1, 0.01]], ['Refraction', 'material.ior', 'range', [1, 2.5, 0.01]],
      ['Rainbow sheen', 'material.iridescent', 'range', [0, 1, 0.01]],
    ]],
  ];
}

// A fresh object of a shape, in front of the camera's target, with a colour of its own.
export function newObject(shape, existing, meshName = '') {
  const hues = ['#ff5a7a', '#5ac8ff', '#ffd25a', '#7aff9a', '#c08aff', '#ff9a4a'];
  const n = existing.filter((o) => o && o.shape === shape).length + 1;
  const o = { name: shape[0].toUpperCase() + shape.slice(1) + ' ' + n, shape, position: [0, 1, 0], material: { color: hues[existing.length % hues.length] } };
  if (shape === 'terrain') {
    o.position = [0, 0, -8];
    o.seed = n;
    o.material = { pattern: 'altitude', color: '#7a6a5a', color2: '#4a7a3a', scale: 1 };
  }
  if (shape === 'mesh') o.mesh = meshName;
  return o;
}

export function setupSceneEditor({ root, text, renderer, rebuild, move = rebuild, meshNames = () => [] }) {
  let raw = null;     // the parsed JSON, edited in place
  let chosen = 'world';   // 'world' or an object index
  const outline = el('div', { class: 'scene-outline', role: 'listbox', 'aria-label': 'Scene items' });
  const inspector = el('div', { class: 'scene-inspector' });
  const addShape = el('select', { class: 'select small', 'aria-label': 'Shape to add' }, Object.keys(SHAPES).map((s) => el('option', { value: s }, s)));
  const tools = el('div', { class: 'row' },
    addShape,
    el('button', { type: 'button', class: 'button small', onclick: add }, 'Add'),
    el('button', { type: 'button', class: 'button small', onclick: duplicate, title: 'Copy the chosen object' }, 'Duplicate'),
    el('button', { type: 'button', class: 'button small', onclick: removeChosen, title: 'Remove the chosen object (Delete)' }, 'Remove'));
  root.append(el('div', { class: 'scene-editor' }, el('div', { class: 'scene-left' }, outline, tools), inspector));

  function objects() {
    if (!Array.isArray(raw.objects)) raw.objects = [];
    return raw.objects;
  }

  // Reads the text box; returns false (and leaves the editor as it was) when it isn't valid JSON.
  function load() {
    try {
      const data = JSON.parse(text.value);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
      raw = data;
    } catch {
      return false;
    }
    if (chosen !== 'world' && !objects()[chosen]) chosen = 'world';
    draw();
    return true;
  }

  // The stage's camera and gizmo (scene-view.js): their changes take the fast path, and the fields follow when they stop.
  const view = setupSceneView({
    renderer,
    scene: () => normalize(raw).scene,
    raw: () => raw,
    chosen: () => chosen,
    select: (i) => select(i),
    active: () => !!raw && !root.closest('[hidden]'),
    change: (end) => (end === false ? draw() : commitFast()),
  });
  let fieldsTimer = 0;
  function commitFast() {
    text.value = stringify(raw) + '\n';
    text.dispatchEvent(new Event('input'));
    move();
    view.update();
    clearTimeout(fieldsTimer);
    fieldsTimer = setTimeout(() => { if (!view.holding) drawInspector(); }, 250);
  }

  // After every change: the text box, the highlight, a rebuild.
  function commit(redraw = false) {
    text.value = stringify(raw) + '\n';
    text.dispatchEvent(new Event('input'));
    if (redraw) draw();
    rebuild();
  }

  function select(which) {
    chosen = which;
    renderer.selected = which === 'world' ? 0 : which + 1;
    draw();
  }

  function draw() {
    outline.replaceChildren(
      item('world', 'World', 'sky, sun, ground, water, camera'),
      ...objects().map((o, i) => item(i, (o && o.name) || 'Object ' + (i + 1), o && o.shape)));
    renderer.selected = chosen === 'world' ? 0 : chosen + 1;
    view.update();
    const on = outline.querySelector('[aria-selected="true"]');
    if (on) on.scrollIntoView({ block: 'nearest' });
    drawInspector();
  }

  function item(which, name, detail) {
    return el('button', {
      type: 'button', role: 'option', class: 'scene-item', 'aria-selected': String(which === chosen),
      onclick: () => select(which),
    }, el('span', {}, name), el('span', { class: 'muted' }, detail || ''));
  }

  function drawInspector() {
    const isWorld = chosen === 'world';
    const target = isWorld ? raw : objects()[chosen];
    const shown = isWorld ? normalize(raw).scene : normalize({ objects: [target] }).scene.objects[0];
    if (!target || !shown) {
      inspector.replaceChildren(el('p', { class: 'hint' }, 'This object has no shape the editor knows: fix it in the JSON.'));
      return;
    }
    // Displayed values: what the scene will use (defaults filled in); params live in shown.params.
    const value = (path) => {
      if (!isWorld && SHAPES[target.shape] && path in SHAPES[target.shape]) return shown.params[path];
      return getPath(shown, path);
    };
    const groups = isWorld ? WORLD.filter(([, , opt]) => !opt || opt.on(shown)) : objectFields(target.shape, meshNames());
    const absent = isWorld ? WORLD.filter(([, , opt]) => opt && !opt.on(shown)) : [];
    const adder = absent.length ? el('select', {
      class: 'select small', 'aria-label': 'Add to the world',
      onchange: (e) => {
        const section = absent.find(([title]) => title === e.target.value);
        if (section) { section[2].add(raw); commit(true); }
      },
    }, el('option', { value: '' }, 'Add to the world…'), ...absent.map(([title]) => el('option', { value: title }, title))) : null;
    inspector.replaceChildren(...(adder ? [el('div', { class: 'row' }, adder)] : []), ...groups.map(([title, fields, opt]) =>
      el('fieldset', { class: 'scene-group' }, el('legend', { class: 'label' }, title,
        ...(opt ? [el('button', { type: 'button', class: 'button small scene-remove', title: 'Take ' + title.toLowerCase() + ' out of the scene', 'aria-label': 'Remove ' + title, onclick: () => { opt.remove(raw); commit(true); } }, '×')] : [])),
        ...fields.map((f) => field(target, value, f)))));
  }

  // Fields that only move things: the fast path (live values, no new shader).
  const MOVES = ['position', 'rotation', 'scale', 'camera.position', 'camera.target', 'camera.fov'];
  function field(target, value, [label, path, kind, opts]) {
    const set = (v, redraw) => {
      if (path === 'shape') {
        for (const k of Object.keys(SHAPES[target.shape] || {})) delete target[k];
      }
      setPath(target, path, v);
      if (MOVES.includes(path) && !redraw) {
        text.value = stringify(raw) + '\n';
        text.dispatchEvent(new Event('input'));
        move();
        view.update();
        return;
      }
      commit(redraw);
    };
    const current = value(path);
    let input;
    if (kind === 'color') {
      input = el('input', { type: 'color', value: current || '#808080', oninput: (e) => set(e.target.value) });
    } else if (kind === 'check') {
      input = el('input', { type: 'checkbox', checked: !!current, onchange: (e) => set(e.target.checked) });
    } else if (kind === 'select') {
      input = el('select', { class: 'select small', onchange: (e) => set(e.target.value, true) }, opts.map((o) => el('option', { value: o, selected: o === current }, o || 'Choose…')));
    } else if (kind === 'text') {
      input = el('input', { class: 'input small', value: current || '', maxlength: 60, onchange: (e) => set(e.target.value.trim(), true) });
    } else if (kind === 'vec3') {
      const v = (current || [0, 0, 0]).slice();
      input = el('span', { class: 'scene-vec' }, v.map((n, i) => el('input', {
        type: 'number', class: 'input small', step: opts, value: round(n), 'aria-label': label + ' ' + 'xyz'[i],
        oninput: (e) => {
          const x = Number(e.target.value);
          if (!Number.isFinite(x)) return;
          v[i] = x;
          set(v.slice());
        },
      })));
    } else {
      const [min, max, step] = opts;
      const readout = el('input', { type: 'number', class: 'input small scene-num', min, max, step, value: round(current) });
      const slider = el('input', { type: 'range', min, max, step, value: current });
      slider.addEventListener('input', () => {
        readout.value = slider.value;
        set(Number(slider.value));
      });
      readout.addEventListener('change', () => {
        const x = Number(readout.value);
        if (!Number.isFinite(x)) return;
        slider.value = x;
        set(x);
      });
      input = el('span', { class: 'scene-range' }, slider, readout);
    }
    return el('label', { class: 'scene-field' }, el('span', {}, label), input);
  }

  function add() {
    const list = objects();
    list.push(newObject(addShape.value, list, meshNames()[0] || ''));
    chosen = list.length - 1;
    commit(true);
  }

  function duplicate() {
    if (chosen === 'world') return;
    const list = objects();
    const copy = JSON.parse(JSON.stringify(list[chosen]));
    copy.name = (copy.name || 'Object') + ' copy';
    if (Array.isArray(copy.position)) copy.position = [copy.position[0] + 1, copy.position[1], copy.position[2]];
    list.splice(chosen + 1, 0, copy);
    chosen++;
    commit(true);
  }

  function removeChosen() {
    if (chosen === 'world') return;
    objects().splice(chosen, 1);
    chosen = 'world';
    commit(true);
  }

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Delete' && e.target.classList && e.target.classList.contains('scene-item')) removeChosen();
  });

  // The stage: click to pick, Shift+drag to move the chosen object.
  renderer.onClick = ({ bx, by }) => {
    if (!raw || root.closest('[hidden]')) return;
    const id = renderer.pick(bx, by);
    if (id < 0) return;
    select(id === 0 ? 'world' : id - 1);
  };
  let drag = null;
  let camera = false;   // the press went to the camera (scene-view.js)
  renderer.grab = {
    down(info) {
      camera = false;
      if (!info.event.shiftKey || info.event.button !== 0) {
        camera = view.camGrab.down(info);
        return camera;
      }
      return shiftDown(info);
    },
    move(info) {
      if (camera) view.camGrab.move(info);
      else shiftMove(info);
    },
    up(info) {
      if (camera) {
        view.camGrab.up(info);
        draw();
      } else shiftUp();
      camera = false;
    },
  };
  const shiftGrab = {
    down({ bx, by, uv, event }) {
      if (!event.shiftKey || !raw || root.closest('[hidden]')) return false;
      const id = renderer.pick(bx, by);
      if (id > 0) select(id - 1);
      if (chosen === 'world') return false;
      const o = objects()[chosen];
      const pos = normalize({ objects: [o] }).scene.objects[0]?.position;
      if (!pos) return false;
      drag = { pos: pos.slice(), lift: event.altKey, start: hitPlane(uv, pos), uv };
      return true;
    },
    move({ uv }) {
      if (!drag) return;
      const o = objects()[chosen];
      if (drag.lift) {
        // Up and down by the pointer's height change, scaled by how far the object is.
        const { ro } = cameraRay(normalize(raw).scene, renderer.orbit, uv);
        const far = Math.hypot(...drag.pos.map((v, i) => v - ro[i]));
        o.position = [drag.pos[0], round(drag.pos[1] + (uv[1] - drag.uv[1]) * far * 1.2), drag.pos[2]];
      } else {
        const now = hitPlane(uv, drag.pos);
        if (!now || !drag.start) return;
        o.position = [round(drag.pos[0] + now[0] - drag.start[0]), drag.pos[1], round(drag.pos[2] + now[2] - drag.start[2])];
      }
      commitFast();
    },
    up() {
      if (drag) draw();
      drag = null;
    },
  };
  const shiftDown = (i) => shiftGrab.down(i);
  const shiftMove = (i) => shiftGrab.move(i);
  const shiftUp = () => shiftGrab.up();

  // Where the pointer's ray meets the level plane through pos (null when it looks away from it).
  function hitPlane(uv, pos) {
    const { ro, rd } = cameraRay(normalize(raw).scene, renderer.orbit, uv);
    if (Math.abs(rd[1]) < 1e-4) return null;
    const t = (pos[1] - ro[1]) / rd[1];
    if (t <= 0 || t > 500) return null;
    return ro.map((v, i) => v + rd[i] * t);
  }

  return { load, select: (i) => select(i), get chosen() { return chosen; } };
}

const round = (n) => Math.round(Number(n) * 1000) / 1000;
