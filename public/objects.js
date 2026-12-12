// Objects: the object generators, in their own window (/tools/objects). A generator is a script (plain JavaScript) that returns { vertices, faces }; the output is a Wavefront OBJ file, shown as a preview you can turn. Saved objects keep the script and the OBJ text in the bank, and Load in the bank opens this window with the script.
(function () {
  const PENDING_KEY = 'xe-shader.loadObject';
  const isToolWindow = window.location.pathname === '/tools/objects';
  const presetSelect = document.getElementById('object-preset');
  const nameInput = document.getElementById('object-name');
  const scriptInput = document.getElementById('object-script');
  const generateButton = document.getElementById('object-generate');
  const saveButton = document.getElementById('object-save');
  const statusLine = document.getElementById('object-status');
  const output = document.getElementById('object-output');
  const previewCanvas = document.getElementById('object-preview');
  const bankOpen = document.getElementById('bank-open');
  const bankScreen = document.getElementById('bank-screen');
  const bankList = document.getElementById('bank-object-list');
  const bankStatus = document.getElementById('bank-object-status');
  if (!presetSelect || !scriptInput || !generateButton || !saveButton || !output || !bankList) {
    return;
  }

  const presets = [
    {
      name: 'Sphere',
      script: `// Sphere: rings from pole to pole, each ring a circle of points.
const radius = 0.5;
const rings = 16;
const segments = 24;
const vertices = [];
const faces = [];
for (let r = 0; r <= rings; r++) {
  const phi = Math.PI * r / rings;
  for (let s = 0; s <= segments; s++) {
    const theta = 2 * Math.PI * s / segments;
    vertices.push([
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta)
    ]);
  }
}
for (let r = 0; r < rings; r++) {
  for (let s = 0; s < segments; s++) {
    const a = r * (segments + 1) + s + 1;
    const b = a + segments + 1;
    faces.push([a, b, a + 1]);
    faces.push([a + 1, b, b + 1]);
  }
}
return { vertices, faces };`
    },
    {
      name: 'Cube',
      script: `// Cube: six square sides of equal size, centred on the origin.
const size = 1;
const h = size / 2;
const vertices = [
  [-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h],
  [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]
];
const faces = [
  [1, 3, 2], [1, 4, 3],
  [5, 6, 7], [5, 7, 8],
  [1, 5, 8], [1, 8, 4],
  [2, 3, 7], [2, 7, 6],
  [4, 8, 7], [4, 7, 3],
  [1, 2, 6], [1, 6, 5]
];
return { vertices, faces };`
    },
    {
      name: 'Box',
      script: `// Box: a block of any width, height and depth, centred on the origin.
const width = 1;
const height = 0.5;
const depth = 2;
const hx = width / 2;
const hy = height / 2;
const hz = depth / 2;
const vertices = [
  [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
  [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]
];
const faces = [
  [1, 3, 2], [1, 4, 3],
  [5, 6, 7], [5, 7, 8],
  [1, 5, 8], [1, 8, 4],
  [2, 3, 7], [2, 7, 6],
  [4, 8, 7], [4, 7, 3],
  [1, 2, 6], [1, 6, 5]
];
return { vertices, faces };`
    },
    {
      name: 'Cylinder',
      script: `// Cylinder: two circles of points joined by side faces, with a cap on each end.
const radius = 0.5;
const height = 1;
const segments = 24;
const vertices = [];
const faces = [];
for (let i = 0; i < segments; i++) {
  const a = 2 * Math.PI * i / segments;
  vertices.push([radius * Math.cos(a), -height / 2, radius * Math.sin(a)]);
}
for (let i = 0; i < segments; i++) {
  const a = 2 * Math.PI * i / segments;
  vertices.push([radius * Math.cos(a), height / 2, radius * Math.sin(a)]);
}
vertices.push([0, -height / 2, 0]);
vertices.push([0, height / 2, 0]);
const bottomCentre = 2 * segments + 1;
const topCentre = 2 * segments + 2;
for (let i = 0; i < segments; i++) {
  const j = (i + 1) % segments;
  const b0 = i + 1, b1 = j + 1;
  const t0 = segments + i + 1, t1 = segments + j + 1;
  faces.push([b0, b1, t1]);
  faces.push([b0, t1, t0]);
  faces.push([bottomCentre, b1, b0]);
  faces.push([topCentre, t0, t1]);
}
return { vertices, faces };`
    },
    {
      name: 'Cone',
      script: `// Cone: a circle of points on the bottom, one point at the top, and a cap on the bottom.
const radius = 0.5;
const height = 1;
const segments = 24;
const vertices = [];
const faces = [];
for (let i = 0; i < segments; i++) {
  const a = 2 * Math.PI * i / segments;
  vertices.push([radius * Math.cos(a), -height / 2, radius * Math.sin(a)]);
}
vertices.push([0, height / 2, 0]);
vertices.push([0, -height / 2, 0]);
const apex = segments + 1;
const baseCentre = segments + 2;
for (let i = 0; i < segments; i++) {
  const j = (i + 1) % segments;
  faces.push([i + 1, j + 1, apex]);
  faces.push([baseCentre, j + 1, i + 1]);
}
return { vertices, faces };`
    },
    {
      name: 'Torus',
      script: `// Torus: a ring of circles around the Y axis (a doughnut).
const majorRadius = 0.5;
const minorRadius = 0.2;
const segments = 24;
const rings = 12;
const vertices = [];
const faces = [];
for (let i = 0; i < segments; i++) {
  const u = 2 * Math.PI * i / segments;
  for (let j = 0; j < rings; j++) {
    const v = 2 * Math.PI * j / rings;
    const r = majorRadius + minorRadius * Math.cos(v);
    vertices.push([r * Math.cos(u), minorRadius * Math.sin(v), r * Math.sin(u)]);
  }
}
const index = (i, j) => (i % segments) * rings + (j % rings) + 1;
for (let i = 0; i < segments; i++) {
  for (let j = 0; j < rings; j++) {
    const a = index(i, j), b = index(i + 1, j), c = index(i + 1, j + 1), d = index(i, j + 1);
    faces.push([a, b, c]);
    faces.push([a, c, d]);
  }
}
return { vertices, faces };`
    },
    {
      name: 'Plane',
      script: `// Plane: a flat square on the XZ plane, split into a grid of quads.
const width = 1;
const depth = 1;
const divisions = 4;
const vertices = [];
const faces = [];
for (let i = 0; i <= divisions; i++) {
  for (let j = 0; j <= divisions; j++) {
    vertices.push([-width / 2 + width * i / divisions, 0, -depth / 2 + depth * j / divisions]);
  }
}
const index = (i, j) => i * (divisions + 1) + j + 1;
for (let i = 0; i < divisions; i++) {
  for (let j = 0; j < divisions; j++) {
    const a = index(i, j), b = index(i + 1, j), c = index(i + 1, j + 1), d = index(i, j + 1);
    faces.push([a, b, c]);
    faces.push([a, c, d]);
  }
}
return { vertices, faces };`
    }
  ];

  function setStatus(text) {
    statusLine.textContent = text;
  }

  // Runs the script and returns its OBJ text, counts and model. Throws when the script fails or what it returns is not a model.
  function generate() {
    const model = new Function(scriptInput.value)();
    if (!model || !Array.isArray(model.vertices) || !Array.isArray(model.faces)) {
      throw new Error('The script must return { vertices, faces }.');
    }
    model.vertices.forEach((vertex) => {
      if (!Array.isArray(vertex) || vertex.length !== 3 || !vertex.every(Number.isFinite)) {
        throw new Error('Each vertex needs three numbers, such as [0, 1, 0].');
      }
    });
    model.faces.forEach((face) => {
      const valid = Array.isArray(face) && face.length >= 3 && face.every((index) => Number.isInteger(index) && index >= 1 && index <= model.vertices.length);
      if (!valid) {
        throw new Error('Each face needs at least three vertex numbers from 1 to ' + model.vertices.length + '.');
      }
    });
    const lines = ['# Made in xe-shader'];
    model.vertices.forEach((vertex) => lines.push('v ' + vertex.map((n) => n.toFixed(6)).join(' ')));
    model.faces.forEach((face) => lines.push('f ' + face.join(' ')));
    return { obj: lines.join('\n') + '\n', vertices: model.vertices.length, faces: model.faces.length, model: model };
  }

  // The preview: the model scaled to fit, drawn as a wireframe. Dragging turns it; otherwise it turns slowly by itself.
  let previewModel = null;
  let yaw = 0.6;
  let pitch = -0.35;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function setPreview(model) {
    let radius = 0;
    model.vertices.forEach((v) => {
      radius = Math.max(radius, Math.hypot(v[0], v[1], v[2]));
    });
    const scale = radius > 0 ? 1 / radius : 1;
    previewModel = { vertices: model.vertices.map((v) => v.map((n) => n * scale)), faces: model.faces };
  }

  function drawPreview() {
    if (!previewCanvas) {
      return;
    }
    const ctx = previewCanvas.getContext('2d');
    const w = previewCanvas.width;
    const h = previewCanvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!previewModel) {
      return;
    }
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosX = Math.cos(pitch);
    const sinX = Math.sin(pitch);
    const points = previewModel.vertices.map((v) => {
      const x1 = v[0] * cosY + v[2] * sinY;
      const z1 = -v[0] * sinY + v[2] * cosY;
      const y2 = v[1] * cosX - z1 * sinX;
      const z2 = v[1] * sinX + z1 * cosX;
      const s = 3 / (z2 + 4);
      return [w / 2 + x1 * s * w * 0.36, h / 2 - y2 * s * w * 0.36];
    });
    ctx.strokeStyle = '#5b8def';
    ctx.lineWidth = 1;
    ctx.beginPath();
    previewModel.faces.forEach((face) => {
      for (let i = 0; i < face.length; i++) {
        const a = points[face[i] - 1];
        const b = points[face[(i + 1) % face.length] - 1];
        if (a && b) {
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
      }
    });
    ctx.stroke();
  }

  function animate() {
    if (!dragging) {
      yaw += 0.01;
    }
    drawPreview();
    requestAnimationFrame(animate);
  }

  // Generates and shows the result. Returns the generated object, or null when the script fails.
  function run() {
    try {
      const result = generate();
      output.textContent = result.obj;
      setPreview(result.model);
      setStatus(result.vertices + ' vertices, ' + result.faces + ' faces.');
      return result;
    } catch (error) {
      output.textContent = '';
      previewModel = null;
      setStatus(error.message);
      return null;
    }
  }

  function usePreset(index) {
    const preset = presets[index];
    nameInput.value = preset.name;
    scriptInput.value = preset.script;
    run();
  }

  async function refreshBank() {
    try {
      const response = await fetch('/bank/objects');
      if (!response.ok) {
        throw new Error('The saved objects could not be read.');
      }
      renderBank(await response.json());
    } catch (error) {
      bankStatus.textContent = error.message;
    }
  }

  // Fills the list of saved objects in the Bank's Objects tab.
  function renderBank(records) {
    bankList.textContent = '';
    if (records.length === 0) {
      const none = document.createElement('li');
      none.textContent = 'No objects saved yet.';
      bankList.append(none);
      return;
    }
    for (const record of records) {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = record.name;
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
      item.append(label, ' ', load, ' ', remove);
      bankList.append(item);
    }
  }

  // Puts a saved object's script into this window's fields and generates it.
  function applyRecord(record) {
    nameInput.value = record.name;
    scriptInput.value = record.script;
    run();
    setStatus('Loaded ' + record.name + '.');
  }

  // Load in the bank: the object is handed to the Objects window, which is opened or brought forward. The Objects window takes it from localStorage when it opens, or when the storage event tells it the object changed.
  function loadRecord(record) {
    bankScreen.hidden = true;
    if (isToolWindow) {
      applyRecord(record);
      return;
    }
    localStorage.setItem(PENDING_KEY, JSON.stringify(record));
    if (window.xeOpenTool) {
      window.xeOpenTool('objects');
    }
  }

  function takePending() {
    const text = localStorage.getItem(PENDING_KEY);
    if (!text) {
      return;
    }
    localStorage.removeItem(PENDING_KEY);
    try {
      applyRecord(JSON.parse(text));
    } catch (error) {
      setStatus('That object could not be loaded.');
    }
  }

  async function removeRecord(record) {
    try {
      const response = await fetch('/bank/objects/' + record.id, { method: 'DELETE' });
      if (!response.ok) {
        throw new Error('The object could not be deleted.');
      }
      bankStatus.textContent = 'Deleted ' + record.name + '.';
      await refreshBank();
    } catch (error) {
      bankStatus.textContent = error.message;
    }
  }

  async function save() {
    const result = run();
    if (!result) {
      return;
    }
    const name = nameInput.value.trim() || 'Object ' + new Date().toLocaleString();
    saveButton.disabled = true;
    setStatus('Saving ' + name + '...');
    try {
      const response = await fetch('/bank/objects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name, script: scriptInput.value, obj: result.obj })
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error || 'The object could not be saved.');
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
  generateButton.addEventListener('click', run);
  saveButton.addEventListener('click', save);
  if (bankOpen) {
    bankOpen.addEventListener('click', refreshBank);
  }
  if (previewCanvas) {
    previewCanvas.addEventListener('pointerdown', (event) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      previewCanvas.setPointerCapture(event.pointerId);
    });
    previewCanvas.addEventListener('pointermove', (event) => {
      if (!dragging) {
        return;
      }
      yaw += (event.clientX - lastX) * 0.01;
      pitch = Math.max(-1.5, Math.min(1.5, pitch + (event.clientY - lastY) * 0.01));
      lastX = event.clientX;
      lastY = event.clientY;
    });
    const stopDragging = () => {
      dragging = false;
    };
    previewCanvas.addEventListener('pointerup', stopDragging);
    previewCanvas.addEventListener('pointercancel', stopDragging);
  }
  window.addEventListener('storage', (event) => {
    if (isToolWindow && event.key === PENDING_KEY && event.newValue) {
      takePending();
    }
  });
  usePreset(0);
  if (isToolWindow) {
    takePending();
    refreshBank();
  }
  requestAnimationFrame(animate);
})();
