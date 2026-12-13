// The scene editor's hands on the stage: a free camera and a gizmo on the chosen object. Both change the scene's
// JSON (camera.position/target, an object's position/rotation/scale) through change(), which the editor sends down
// its fast path (live values, no new shader), so they move at full speed, drawn at low resolution until they stop.
//
// Camera: drag = orbit round what it looks at; right-drag = look around, and W A S D (Q E down/up, Shift faster)
// fly while it's held; middle-drag or Ctrl+drag = pan; wheel = closer/farther; double-click an object or press F =
// look at it. Gizmo (G move, R rotate, S scale; Esc lets go of the object): drag an arrow, ring or handle.

import { el } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const COLORS = ['#ff4a5a', '#5adc6a', '#4a8aff'];
const GIZMO_PX = 80;   // how long the gizmo's arms are on screen

const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const round = (n) => Math.round(n * 1000) / 1000;

// The camera's frame as main() builds it (scene.js): forward, right, up and the focal length.
export function cameraBasis(camera) {
  const fw = norm(sub(camera.target, camera.position));
  const rt = norm(cross(fw, [0, 1, 0]));
  const up = cross(rt, fw);
  return { fw, rt, up, f: 1 / Math.tan((camera.fov * Math.PI) / 360) };
}

// A world point on screen: [x, y] in CSS pixels of a w × h stage, or null behind the camera.
export function project(camera, p, w, h) {
  const { fw, rt, up, f } = cameraBasis(camera);
  const v = sub(p, camera.position);
  const z = dot(v, fw);
  if (z < 0.05) return null;
  return [w / 2 + (dot(v, rt) * f / z) * h, h / 2 - (dot(v, up) * f / z) * h];
}

export function setupSceneView({ renderer, scene, raw, chosen, select, change, active }) {
  const stage = renderer.canvas.parentElement;
  const svg = document.createElementNS(SVG, 'svg');
  svg.classList.add('scene-gizmo');
  stage.append(svg);
  let mode = 'move';
  let holding = false;   // a gizmo handle is being dragged
  const modes = el('div', { class: 'scene-modes', role: 'toolbar', 'aria-label': 'Gizmo' },
    ...[['move', 'Move (G)'], ['rotate', 'Rotate (R)'], ['scale', 'Scale (S)']].map(([m, title]) =>
      el('button', { type: 'button', class: 'button small', 'data-mode': m, title, onclick: () => setMode(m) }, title.split(' ')[0])),
    el('span', { class: 'scene-modes-help', title: 'Drag: orbit · Right-drag: look, with W A S D Q E to fly · Middle or Ctrl+drag: pan · Wheel: closer · Double-click or F: look at the object' }, 'Camera ⓘ'));
  stage.append(modes);

  function setMode(m) {
    mode = m;
    update();
  }

  // Writes the camera back after a change of position/target.
  function setCamera(position, target) {
    const r = raw();
    r.camera = { ...(r.camera || {}), position: position.map(round), target: target.map(round) };
    change();
  }

  // A drag the renderer left over from before (iOrbit) is folded into the JSON camera, so nothing jumps.
  function bakeOrbit() {
    const o = renderer.orbit;
    if (o[0] === 0 && o[1] === 0 && o[2] === 1) return;
    const { position, target } = scene().camera;
    const off = sub(position, target);
    const d = len(off) * o[2];
    const yaw = Math.atan2(off[0], off[2]) - o[0];
    const pitch = Math.max(-1.45, Math.min(1.45, Math.asin(off[1] / len(off)) + o[1]));
    renderer.orbit.set([0, 0, 1]);
    setCamera(add(target, mul([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], d)), target);
  }

  function orbit(dx, dy) {
    const { position, target } = scene().camera;
    const off = sub(position, target);
    const d = len(off);
    const yaw = Math.atan2(off[0], off[2]) - dx * Math.PI * 1.5;
    const pitch = Math.max(-1.45, Math.min(1.45, Math.asin(off[1] / d) + dy * Math.PI));
    setCamera(add(target, mul([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], d)), target);
  }

  function look(dx, dy) {
    const { position, target } = scene().camera;
    const off = sub(target, position);
    const d = len(off);
    const yaw = Math.atan2(off[0], off[2]) - dx * Math.PI;
    const pitch = Math.max(-1.45, Math.min(1.45, Math.asin(off[1] / d) - dy * Math.PI * 0.7));
    setCamera(position, add(position, mul([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], d)));
  }

  function pan(dx, dy) {
    const cam = scene().camera;
    const { rt, up } = cameraBasis(cam);
    const d = len(sub(cam.target, cam.position));
    const move = add(mul(rt, -dx * d * 1.2), mul(up, dy * d * 1.2));
    setCamera(add(cam.position, move), add(cam.target, move));
  }

  function dolly(k) {
    const { position, target } = scene().camera;
    const off = sub(position, target);
    const d = Math.max(0.2, Math.min(2000, len(off) * k));
    setCamera(add(target, mul(norm(off), d)), target);
  }

  function lookAt(p) {
    const { position, target } = scene().camera;
    const move = sub(p, target);
    setCamera(add(position, move), p);
  }

  // Flying: W A S D Q E while the right button is held.
  const keys = new Set();
  let flying = false;
  let lastFly = 0;
  function fly(now) {
    if (!flying) return;
    const dt = Math.min(0.1, (now - (lastFly || now)) / 1000);
    lastFly = now;
    const cam = scene().camera;
    const { fw, rt } = cameraBasis(cam);
    let v = [0, 0, 0];
    if (keys.has('w')) v = add(v, fw);
    if (keys.has('s')) v = sub(v, fw);
    if (keys.has('d')) v = add(v, rt);
    if (keys.has('a')) v = sub(v, rt);
    if (keys.has('e')) v = add(v, [0, 1, 0]);
    if (keys.has('q')) v = sub(v, [0, 1, 0]);
    if (len(v) > 0) {
      const speed = Math.max(1, len(sub(cam.target, cam.position))) * 0.9 * (keys.has('shift') ? 3 : 1);
      const move = mul(norm(v), speed * dt);
      setCamera(add(cam.position, move), add(cam.target, move));
    }
    requestAnimationFrame(fly);
  }

  // Drags on the stage that aren't on the gizmo: the camera.
  let drag = null;
  const camGrab = {
    down({ event }) {
      if (!active()) return false;
      const button = event.button;
      const kind = button === 2 ? 'look' : button === 1 || (button === 0 && (event.ctrlKey || event.metaKey)) ? 'pan' : button === 0 && !event.shiftKey ? 'orbit' : null;
      if (!kind) return false;
      bakeOrbit();
      drag = { kind, x: event.clientX, y: event.clientY };
      if (kind === 'look') {
        flying = true;
        lastFly = 0;
        requestAnimationFrame(fly);
      }
      return true;
    },
    move({ event, size }) {
      if (!drag) return;
      const dx = (event.clientX - drag.x) / size[0];
      const dy = (event.clientY - drag.y) / size[1];
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (drag.kind === 'orbit') orbit(dx, dy);
      else if (drag.kind === 'look') look(dx, dy);
      else pan(dx, dy);
    },
    up() {
      drag = null;
      flying = false;
      keys.clear();
    },
  };

  renderer.onWheel = (e) => {
    if (!active()) return false;
    bakeOrbit();
    dolly(Math.exp(e.deltaY * 0.0012));
    return true;
  };
  renderer.canvas.addEventListener('dblclick', (e) => {
    if (!active()) return;
    const i = chosen();
    if (i !== 'world') lookAt(scene().objects[i].position);
    e.stopPropagation();
  });
  window.addEventListener('keydown', (e) => {
    if (!active() || e.target.closest('input, textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (flying && 'wasdqe'.includes(k)) {
      keys.add(k);
      e.preventDefault();
      return;
    }
    if (k === 'shift') keys.add('shift');
    if (!stage.matches(':hover')) return;
    if (k === 'g') setMode('move');
    else if (k === 'r') setMode('rotate');
    else if (k === 's') setMode('scale');
    else if (k === 'f' && chosen() !== 'world') lookAt(scene().objects[chosen()].position);
    else if (k === 'escape') select('world');
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  // The gizmo, drawn over the stage from the chosen object's place.
  function update() {
    for (const b of modes.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    const on = active();
    modes.hidden = !on;
    svg.replaceChildren();
    const i = chosen();
    if (!on || i === 'world') return;
    const sc = scene();
    const o = sc.objects[i];
    if (!o) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const cam = sc.camera;
    const c = project(cam, o.position, w, h);
    if (!c) return;
    const { fw, f } = cameraBasis(cam);
    const depth = dot(sub(o.position, cam.position), fw);
    const L = (GIZMO_PX * depth) / (f * h);   // world units that show as GIZMO_PX
    const ends = AXES.map((a) => project(cam, add(o.position, mul(a, L)), w, h));
    const node = (tag, attrs) => {
      const n = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      svg.append(n);
      return n;
    };
    if (mode === 'rotate') {
      AXES.forEach((a, k) => {
        const u = AXES[(k + 1) % 3];
        const v = AXES[(k + 2) % 3];
        const pts = [];
        for (let t = 0; t <= 48; t++) {
          const ang = (t / 48) * Math.PI * 2;
          const p = project(cam, add(o.position, add(mul(u, Math.cos(ang) * L), mul(v, Math.sin(ang) * L))), w, h);
          if (p) pts.push(p.map((n) => n.toFixed(1)).join(','));
        }
        const ring = node('polyline', { points: pts.join(' '), stroke: COLORS[k], class: 'gizmo-line' });
        const hit = node('polyline', { points: pts.join(' '), class: 'gizmo-hit' });
        grabHandle(hit, ring, (start, now) => {
          const a0 = Math.atan2(start[1] - c[1], start[0] - c[0]);
          const a1 = Math.atan2(now[1] - c[1], now[0] - c[0]);
          const sign = dot(a, fw) > 0 ? 1 : -1;
          const rot = (start.rotation || o.rotation).slice();
          rot[k] = round(rot[k] + sign * ((a1 - a0) * 180) / Math.PI);
          return { rotation: rot };
        }, { rotation: o.rotation.slice() });
      });
    } else {
      ends.forEach((e, k) => {
        if (!e) return;
        const line = node('line', { x1: c[0], y1: c[1], x2: e[0], y2: e[1], stroke: COLORS[k], class: 'gizmo-line' });
        const tip = mode === 'move'
          ? node('circle', { cx: e[0], cy: e[1], r: 6, fill: COLORS[k], class: 'gizmo-tip' })
          : node('rect', { x: e[0] - 5, y: e[1] - 5, width: 10, height: 10, fill: COLORS[k], class: 'gizmo-tip' });
        const hit = node('line', { x1: c[0], y1: c[1], x2: e[0], y2: e[1], class: 'gizmo-hit' });
        const axis = sub(e, c);
        const pxPerUnit = len(axis) / L;
        const along = (start, now) => ((now[0] - start[0]) * axis[0] + (now[1] - start[1]) * axis[1]) / (len(axis) || 1);
        for (const h of [hit, tip]) {
          if (mode === 'move') {
            grabHandle(h, line, (start, now) => {
              const pos = o.position.slice();
              pos[k] = round(pos[k] + along(start, now) / pxPerUnit);
              return { position: pos };
            });
          } else {
            grabHandle(h, line, (start, now) => ({ scale: round(Math.max(0.05, o.scale * Math.exp(along(start, now) / 100))) }));
          }
        }
      });
      if (mode === 'scale') {
        const box = node('rect', { x: c[0] - 7, y: c[1] - 7, width: 14, height: 14, class: 'gizmo-center' });
        grabHandle(box, box, (start, now) => ({ scale: round(Math.max(0.05, o.scale * Math.exp((now[0] - start[0] - (now[1] - start[1])) / 120))) }));
      } else {
        // The centre: slide over the level ground through the object (Alt: up and down).
        const dotC = node('circle', { cx: c[0], cy: c[1], r: 7, class: 'gizmo-center' });
        grabHandle(dotC, dotC, (start, now, e) => {
          if (e.altKey) {
            const pos = o.position.slice();
            pos[1] = round(pos[1] - (now[1] - start[1]) / pxPerUnit(1));
            return { position: pos };
          }
          const p = groundAt(now, o.position, cam, w, h);
          const p0 = groundAt(start, o.position, cam, w, h);
          if (!p || !p0) return null;
          return { position: [round(o.position[0] + p[0] - p0[0]), o.position[1], round(o.position[2] + p[2] - p0[2])] };
        });
        function pxPerUnit() {
          const up = ends[1];
          return up ? Math.max(1, len(sub(up, c)) / L) : 50;
        }
      }
    }

    // A handle: pressing it holds the object; moving works out the new values from where the press began.
    function grabHandle(target, glow, compute, extra = {}) {
      target.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const r = svg.getBoundingClientRect();
        const start = Object.assign([e.clientX - r.left, e.clientY - r.top], extra);
        const obj = raw().objects[i];
        const before = JSON.parse(JSON.stringify({ position: obj.position, rotation: obj.rotation, scale: obj.scale }));
        glow.classList.add('is-active');
        holding = true;
        const move = (ev) => {
          const now = [ev.clientX - r.left, ev.clientY - r.top];
          const next = compute(start, now, ev);
          if (!next) return;
          Object.assign(obj, before, next);
          for (const k of Object.keys(before)) if (before[k] === undefined && !(k in next)) delete obj[k];
          change(true);
        };
        // On the window: the gizmo is drawn again as the object moves, so the pressed element doesn't last.
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          holding = false;
          change(false);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      });
    }
  }

  // Where a stage point's ray meets the level plane through p.
  function groundAt([x, y], p, cam, w, h) {
    const { fw, rt, up, f } = cameraBasis(cam);
    const uv = [(x - w / 2) / h, (h / 2 - y) / h];
    const rd = norm(add(add(mul(rt, uv[0]), mul(up, uv[1])), mul(fw, f)));
    if (Math.abs(rd[1]) < 1e-4) return null;
    const t = (p[1] - cam.position[1]) / rd[1];
    if (t <= 0 || t > 1000) return null;
    return add(cam.position, mul(rd, t));
  }

  new ResizeObserver(() => update()).observe(stage);
  return { update, camGrab, get holding() { return holding; } };
}
