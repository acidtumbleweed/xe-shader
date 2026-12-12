// Materials: the material generator in Tools and the Materials tab in the Bank. A material is a set of surface values an object can use: a base colour, shininess, glow and an optional texture (None by default). The preview draws a sphere shaded from those values. Saved materials keep the values in the bank, and Load in the bank brings them back into Tools.
(function () {
  const presetSelect = document.getElementById('material-preset');
  const nameInput = document.getElementById('material-name');
  const colorInput = document.getElementById('material-color');
  const shininessInput = document.getElementById('material-shininess');
  const glowInput = document.getElementById('material-glow');
  const textureSelect = document.getElementById('material-texture');
  const preview = document.getElementById('material-preview');
  const saveButton = document.getElementById('material-save');
  const statusLine = document.getElementById('material-status');
  const bankOpen = document.getElementById('bank-open');
  const toolsOpen = document.getElementById('tools-open');
  const bankScreen = document.getElementById('bank-screen');
  const toolsScreen = document.getElementById('tools-screen');
  const bankList = document.getElementById('bank-material-list');
  const bankStatus = document.getElementById('bank-material-status');
  if (!presetSelect || !nameInput || !colorInput || !shininessInput || !glowInput || !textureSelect || !preview || !saveButton || !bankList) {
    return;
  }

  const presets = [
    { name: 'Matte', color: '#808080', shininess: 4, glow: 0 },
    { name: 'Glossy metal', color: '#c0c8d0', shininess: 96, glow: 0 },
    { name: 'Plastic', color: '#2e6fd8', shininess: 40, glow: 0 },
    { name: 'Glow', color: '#ffb040', shininess: 8, glow: 0.9 }
  ];

  // Loaded textures, by saved id. Each entry is a promise of { width, height, pixels } or null.
  const textures = new Map();
  let drawCount = 0;

  function setStatus(text) {
    statusLine.textContent = text;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function normalize(v) {
    const length = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / length, v[1] / length, v[2] / length];
  }

  // Reads a saved texture's pixels once. The image comes from the same server as the page, so its pixels can be read.
  function loadTexture(id) {
    if (!textures.has(id)) {
      const loaded = new Promise((resolve) => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          resolve({ width: canvas.width, height: canvas.height, pixels: pixels });
        };
        image.onerror = () => resolve(null);
        image.src = '/textures/' + id;
      });
      textures.set(id, loaded);
    }
    return textures.get(id);
  }

  // Draws the sphere: a diffuse term from one light, a highlight from the shininess, and the glow added on top. A texture, when there is one, is mapped onto the sphere and multiplies the base colour.
  function paint(texture, base, shininess, glow) {
    const size = preview.width;
    const context = preview.getContext('2d');
    const image = context.createImageData(size, size);
    const data = image.data;
    const light = normalize([-0.4, 0.6, 0.7]);
    const half = normalize([light[0], light[1], light[2] + 1]);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = ((x + 0.5) / size) * 2 - 1;
        const ny = 1 - ((y + 0.5) / size) * 2;
        const radius2 = nx * nx + ny * ny;
        const i = (y * size + x) * 4;
        if (radius2 > 1) {
          data[i + 3] = 0;
          continue;
        }
        const nz = Math.sqrt(1 - radius2);
        let color = base;
        if (texture) {
          const u = 0.5 + Math.atan2(nx, nz) / (2 * Math.PI);
          const v = 0.5 - Math.asin(ny) / Math.PI;
          const tx = Math.min(texture.width - 1, Math.floor(u * texture.width));
          const ty = Math.min(texture.height - 1, Math.floor(v * texture.height));
          const p = (ty * texture.width + tx) * 4;
          color = [
            base[0] * texture.pixels[p] / 255,
            base[1] * texture.pixels[p + 1] / 255,
            base[2] * texture.pixels[p + 2] / 255
          ];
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
    context.putImageData(image, 0, 0);
  }

  // Redraws the preview from the current values. A newer draw cancels an older one still loading its texture.
  async function drawPreview() {
    const count = ++drawCount;
    const id = textureSelect.value;
    const texture = id ? await loadTexture(id) : null;
    if (count !== drawCount) {
      return;
    }
    paint(texture, hexToRgb(colorInput.value), Number(shininessInput.value), Number(glowInput.value));
  }

  // Fills the texture choice from the saved textures. None is always first and is the default.
  async function refreshTextures() {
    let saved = [];
    try {
      const response = await fetch('/textures');
      if (response.ok) {
        saved = await response.json();
      }
    } catch (error) {
      saved = [];
    }
    const chosen = textureSelect.value;
    textureSelect.textContent = '';
    const none = document.createElement('option');
    none.value = '';
    none.textContent = 'None';
    textureSelect.append(none);
    for (const texture of saved) {
      const option = document.createElement('option');
      option.value = texture.id;
      option.textContent = texture.name || texture.id;
      textureSelect.append(option);
    }
    textureSelect.value = [...textureSelect.options].some((option) => option.value === chosen) ? chosen : '';
    drawPreview();
  }

  function usePreset(index) {
    const preset = presets[index];
    nameInput.value = preset.name;
    colorInput.value = preset.color;
    shininessInput.value = String(preset.shininess);
    glowInput.value = String(preset.glow);
    textureSelect.value = '';
    setStatus('');
    drawPreview();
  }

  async function refreshBank() {
    try {
      const response = await fetch('/bank/materials');
      if (!response.ok) {
        throw new Error('The saved materials could not be read.');
      }
      renderBank(await response.json());
    } catch (error) {
      bankStatus.textContent = error.message;
    }
  }

  // Fills the list of saved materials in the Bank's Materials tab.
  function renderBank(records) {
    bankList.textContent = '';
    if (records.length === 0) {
      const none = document.createElement('li');
      none.textContent = 'No materials saved yet.';
      bankList.append(none);
      return;
    }
    for (const record of records) {
      const item = document.createElement('li');
      const swatch = document.createElement('span');
      swatch.style.display = 'inline-block';
      swatch.style.width = '12px';
      swatch.style.height = '12px';
      swatch.style.borderRadius = '50%';
      swatch.style.background = record.color;
      const label = document.createElement('span');
      label.textContent = ' ' + record.name + ' (shininess ' + record.shininess + ', glow ' + record.glow + ', ' + (record.texture ? 'textured' : 'no texture') + ')';
      const load = document.createElement('button');
      load.type = 'button';
      load.className = 'button';
      load.textContent = 'Load';
      load.addEventListener('click', () => loadRecord(record));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button';
      remove.textContent = 'Delete';
      remove.addEventListener('click', () => removeRecord(record));
      item.append(swatch, label, ' ', load, ' ', remove);
      bankList.append(item);
    }
  }

  // Brings a saved material's values into Tools and shows Tools. A texture that no longer exists falls back to None.
  async function loadRecord(record) {
    bankScreen.hidden = true;
    toolsScreen.hidden = false;
    await refreshTextures();
    nameInput.value = record.name;
    colorInput.value = record.color;
    shininessInput.value = String(record.shininess);
    glowInput.value = String(record.glow);
    const exists = record.texture && [...textureSelect.options].some((option) => option.value === record.texture);
    textureSelect.value = exists ? record.texture : '';
    drawPreview();
    setStatus('Loaded ' + record.name + '.' + (record.texture && !exists ? ' Its texture is gone, so None is used.' : ''));
  }

  async function removeRecord(record) {
    try {
      const response = await fetch('/bank/materials/' + record.id, { method: 'DELETE' });
      if (!response.ok) {
        throw new Error('The material could not be deleted.');
      }
      bankStatus.textContent = 'Deleted ' + record.name + '.';
      await refreshBank();
    } catch (error) {
      bankStatus.textContent = error.message;
    }
  }

  async function save() {
    const name = nameInput.value.trim() || 'Material ' + new Date().toLocaleString();
    saveButton.disabled = true;
    setStatus('Saving ' + name + '...');
    try {
      const response = await fetch('/bank/materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name,
          color: colorInput.value,
          shininess: Number(shininessInput.value),
          glow: Number(glowInput.value),
          texture: textureSelect.value || null
        })
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error || 'The material could not be saved.');
      }
      nameInput.value = '';
      setStatus('Saved ' + body.name + ' to the bank.');
      await refreshBank();
    } catch (error) {
      setStatus(error.message);
    } finally {
      saveButton.disabled = false;
    }
  }

  presets.forEach((preset, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = preset.name;
    presetSelect.append(option);
  });
  presetSelect.addEventListener('change', () => usePreset(Number(presetSelect.value)));
  colorInput.addEventListener('input', drawPreview);
  shininessInput.addEventListener('input', drawPreview);
  glowInput.addEventListener('input', drawPreview);
  textureSelect.addEventListener('change', drawPreview);
  saveButton.addEventListener('click', save);
  if (bankOpen) {
    bankOpen.addEventListener('click', refreshBank);
  }
  if (toolsOpen) {
    toolsOpen.addEventListener('click', refreshTextures);
  }
  usePreset(0);
  refreshTextures();
})();
