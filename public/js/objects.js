// The object generator: run a preset's (or your own) script, preview the result as a wireframe you can turn, save the
// script and its OBJ text to the bank. The script is your own code and runs in this window like any page script.

import { post } from './api.js';
import { $, el, status } from './dom.js';
import { modelToObj } from './obj.js';
import { PRESETS } from './object-presets.js';
import { takeHandovers } from './windows.js';

export function setupObjects() {
  const preset = $('#object-preset');
  const name = $('#object-name');
  const script = $('#object-script');
  const output = $('#object-output');
  const canvas = $('#object-preview');
  const say = status($('#object-status'));

  // The preview: the model scaled to fit a unit sphere, turning slowly unless it's being dragged.
  let model = null;
  let yaw = 0.6;
  let pitch = -0.35;
  let drag = null;

  function generate() {
    try {
      const result = new Function(script.value)();
      const obj = modelToObj(result);
      let radius = 0;
      for (const v of result.vertices) radius = Math.max(radius, Math.hypot(v[0], v[1], v[2]));
      const s = radius > 0 ? 1 / radius : 1;
      model = { vertices: result.vertices.map((v) => v.map((n) => n * s)), faces: result.faces };
      output.textContent = obj;
      say(result.vertices.length + ' vertices, ' + result.faces.length + ' faces.', 'ok');
      return obj;
    } catch (err) {
      model = null;
      output.textContent = '';
      say(err.message, 'error');
      return null;
    }
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const size = Math.round(canvas.clientWidth * dpr);
    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    if (!model) return;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cx = Math.cos(pitch);
    const sx = Math.sin(pitch);
    const points = model.vertices.map((v) => {
      const x1 = v[0] * cy + v[2] * sy;
      const z1 = -v[0] * sy + v[2] * cy;
      const y2 = v[1] * cx - z1 * sx;
      const z2 = v[1] * sx + z1 * cx;
      const p = 3 / (z2 + 4);
      return [size / 2 + x1 * p * size * 0.36, size / 2 - y2 * p * size * 0.36];
    });
    ctx.strokeStyle = '#6fa8ff';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    for (const face of model.faces) {
      for (let i = 0; i < face.length; i++) {
        const a = points[face[i] - 1];
        const b = points[face[(i + 1) % face.length] - 1];
        if (a && b) {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
      }
    }
    ctx.stroke();
  }

  function animate() {
    if (!drag) yaw += 0.008;
    draw();
    requestAnimationFrame(animate);
  }

  canvas.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag[0]) * 0.01;
    pitch = Math.max(-1.5, Math.min(1.5, pitch + (e.clientY - drag[1]) * 0.01));
    drag = [e.clientX, e.clientY];
  });
  canvas.addEventListener('pointerup', () => (drag = null));
  canvas.addEventListener('pointercancel', () => (drag = null));

  function use(record) {
    name.value = record.name;
    script.value = record.script;
    generate();
  }

  PRESETS.forEach((p, i) => preset.append(el('option', { value: String(i) }, p.name)));
  preset.addEventListener('change', () => use(PRESETS[Number(preset.value)]));
  $('#object-generate').addEventListener('click', generate);
  script.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      generate();
    }
  });

  $('#object-save').addEventListener('click', async (e) => {
    const obj = generate();
    if (!obj) return;
    const label = name.value.trim() || 'Object ' + new Date().toLocaleString();
    e.target.disabled = true;
    say('Saving ' + label + '…');
    try {
      const saved = await post('/bank/objects', { name: label, script: script.value, obj }, 'The object could not be saved.');
      say('Saved ' + saved.name + ' to the bank.', 'ok');
    } catch (err) {
      say(err.message, 'error');
    } finally {
      e.target.disabled = false;
    }
  });

  use(PRESETS[0]);
  takeHandovers('objects', (record) => {
    use(record);
    say('Loaded ' + record.name + ' from the bank.', 'ok');
  });
  requestAnimationFrame(animate);
}
