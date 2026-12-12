// The material generator: a base colour, shininess, glow and an optional texture, previewed on a lit sphere.

import { get, post } from './api.js';
import { $, el, status } from './dom.js';
import { takeHandovers } from './windows.js';

const PRESETS = [
  { name: 'Matte', color: '#808080', shininess: 4, glow: 0 },
  { name: 'Glossy metal', color: '#c0c8d0', shininess: 96, glow: 0 },
  { name: 'Plastic', color: '#2e6fd8', shininess: 40, glow: 0 },
  { name: 'Glow', color: '#ffb040', shininess: 8, glow: 0.9 },
];

const normalize = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

// Each saved texture's pixels, read once (a promise of { width, height, pixels } or null).
const pixelCache = new Map();
function texturePixels(id) {
  if (!pixelCache.has(id)) {
    pixelCache.set(id, new Promise((resolve) => {
      const image = new Image();
      image.onload = () => {
        const c = document.createElement('canvas');
        c.width = image.naturalWidth;
        c.height = image.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(image, 0, 0);
        resolve({ width: c.width, height: c.height, pixels: ctx.getImageData(0, 0, c.width, c.height).data });
      };
      image.onerror = () => resolve(null);
      image.src = '/textures/' + id;
    }));
  }
  return pixelCache.get(id);
}

// Diffuse light from one direction, a highlight from the shininess, the glow on top; a texture multiplies the colour.
function paint(canvas, texture, base, shininess, glow) {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const data = image.data;
  const light = normalize([-0.4, 0.6, 0.7]);
  const half = normalize([light[0], light[1], light[2] + 1]);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = 1 - ((y + 0.5) / size) * 2;
      const r2 = nx * nx + ny * ny;
      const i = (y * size + x) * 4;
      if (r2 > 1) continue;
      const nz = Math.sqrt(1 - r2);
      let color = base;
      if (texture) {
        const u = 0.5 + Math.atan2(nx, nz) / (2 * Math.PI);
        const v = 0.5 - Math.asin(ny) / Math.PI;
        const tx = Math.min(texture.width - 1, Math.floor(u * texture.width));
        const ty = Math.min(texture.height - 1, Math.floor(v * texture.height));
        const p = (ty * texture.width + tx) * 4;
        color = [base[0] * texture.pixels[p] / 255, base[1] * texture.pixels[p + 1] / 255, base[2] * texture.pixels[p + 2] / 255];
      }
      const diffuse = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
      const highlight = Math.pow(Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]), shininess) * 0.8;
      for (let c = 0; c < 3; c++) {
        const lit = color[c] * (0.15 + (1 - glow) * 0.85 * diffuse) + color[c] * glow;
        data[i + c] = Math.min(255, lit + 255 * highlight * (1 - glow * 0.5));
      }
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

export function setupMaterials() {
  const preset = $('#material-preset');
  const name = $('#material-name');
  const color = $('#material-color');
  const shininess = $('#material-shininess');
  const glow = $('#material-glow');
  const texture = $('#material-texture');
  const canvas = $('#material-preview');
  const say = status($('#material-status'));
  canvas.width = canvas.height = Math.round(240 * Math.min(window.devicePixelRatio || 1, 2));

  // A redraw at most once a frame while a slider moves; a newer draw wins over one still loading its texture.
  let queued = 0;
  let drawn = 0;
  function redraw() {
    if (queued) return;
    queued = requestAnimationFrame(async () => {
      queued = 0;
      const n = ++drawn;
      const pixels = texture.value ? await texturePixels(texture.value) : null;
      if (n === drawn) paint(canvas, pixels, hexToRgb(color.value), Number(shininess.value), Number(glow.value));
    });
  }

  function use(m) {
    name.value = m.name;
    color.value = m.color;
    shininess.value = String(m.shininess);
    glow.value = String(m.glow);
    texture.value = m.texture && [...texture.options].some((o) => o.value === m.texture) ? m.texture : '';
    redraw();
  }

  PRESETS.forEach((p, i) => preset.append(el('option', { value: String(i) }, p.name)));
  preset.addEventListener('change', () => use(PRESETS[Number(preset.value)]));
  for (const input of [color, shininess, glow, texture]) input.addEventListener('input', redraw);

  $('#material-save').addEventListener('click', async (e) => {
    const label = name.value.trim() || 'Material ' + new Date().toLocaleString();
    e.target.disabled = true;
    say('Saving ' + label + '…');
    try {
      const saved = await post('/bank/materials', {
        name: label,
        color: color.value,
        shininess: Number(shininess.value),
        glow: Number(glow.value),
        texture: texture.value || null,
      }, 'The material could not be saved.');
      say('Saved ' + saved.name + ' to the bank.', 'ok');
    } catch (err) {
      say(err.message, 'error');
    } finally {
      e.target.disabled = false;
    }
  });

  (async () => {
    texture.append(el('option', { value: '' }, 'None'));
    try {
      for (const t of await get('/textures')) texture.append(el('option', { value: t.id }, t.name || t.id));
    } catch (err) {
      say('The saved textures could not be listed.', 'error');
    }
    use(PRESETS[0]);
    takeHandovers('materials', (record) => {
      use(record);
      say('Loaded ' + record.name + ' from the bank.', 'ok');
    });
  })();
}
