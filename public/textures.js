// Textures: the images the person saves for the shaders. Each one is kept by Textures.php and listed in the editor's Textures tab. There are four channels (iChannel0 to iChannel3); each holds one chosen texture, remembered in localStorage and loaded into WebGL on the surface's context. Other scripts read window.xeChannels (four entries, each {texture, width, height} or null). A 'xe-texture' event on window (detail: {channel, texture, width, height}) tells them when a channel changes.
const TEXTURE_MAX_SIDE = 2048;
const CHANNELS = 4;

const textureSurface = document.getElementById('surface');
const textureGl = textureSurface ? textureSurface.getContext('webgl') : null;
const picker = document.getElementById('texture-file');
const channelPicker = document.getElementById('texture-channel');
const preview = document.getElementById('texture-preview');
const library = document.getElementById('texture-library');
const slotList = document.getElementById('texture-slots');
const statusLine = document.getElementById('texture-status');

window.xeChannels = [null, null, null, null];
const glTextures = [null, null, null, null];
const chosenImages = [null, null, null, null];  // kept so each can be fitted again when the window size changes
const chosenRecords = [null, null, null, null];
const loadTokens = [0, 0, 0, 0];                 // a newer choice wins over a slower load that finishes later
let refitTimer = null;

// Channel 0 keeps the key it always had; the others have their own.
function channelKey(channel) {
  return channel === 0 ? 'xe-shader.texture' : 'xe-shader.texture.' + channel;
}

function selectedChannel() {
  return Number(channelPicker.value);
}

function setStatus(text) {
  statusLine.textContent = text;
}

// Loads the image into WebGL for one channel, cover-fitted to the canvas so that one texel lines up with one pixel.
function uploadToGl(channel, img) {
  if (!textureGl || textureSurface.width === 0 || textureSurface.height === 0) {
    return;
  }
  const gl = textureGl;
  const canvas = document.createElement('canvas');
  canvas.width = textureSurface.width;
  canvas.height = textureSurface.height;
  const ctx2d = canvas.getContext('2d');
  const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx2d.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);

  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (glTextures[channel]) {
    gl.deleteTexture(glTextures[channel]);
  }
  glTextures[channel] = texture;
  const entry = { texture: texture, width: canvas.width, height: canvas.height };
  window.xeChannels[channel] = entry;
  window.dispatchEvent(new CustomEvent('xe-texture', { detail: Object.assign({ channel: channel }, entry) }));
}

// Fits every chosen image to the canvas again after the window changes size.
function refit() {
  for (let channel = 0; channel < CHANNELS; channel++) {
    if (chosenImages[channel]) {
      uploadToGl(channel, chosenImages[channel]);
    }
  }
}

window.addEventListener('resize', () => {
  clearTimeout(refitTimer);
  refitTimer = setTimeout(refit, 150);
});

// Reads a picked file into an image the browser can draw.
function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file is not an image this computer can read.'));
    };
    img.src = url;
  });
}

// The image as a data URL, scaled down so its longest side is at most TEXTURE_MAX_SIDE.
function imageDataUrl(img, type) {
  const scale = Math.min(1, TEXTURE_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(type, 0.92);
}

async function saveTexture(file) {
  const img = await readImage(file);
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const response = await fetch('/textures', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: file.name, data: imageDataUrl(img, type) })
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.error || 'The texture could not be saved.');
  }
  return body;
}

// Fills the library list from the saved textures. Returns the list.
async function refreshLibrary() {
  const response = await fetch('/textures');
  const list = await response.json();
  library.textContent = '';
  for (const record of list) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.textContent = record.name + ' (' + record.width + ' x ' + record.height + ')';
    button.dataset.id = record.id;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => showTexture(selectedChannel(), record));
    item.append(button);
    library.append(item);
  }
  if (list.length === 0) {
    const none = document.createElement('li');
    none.textContent = 'No textures saved yet.';
    library.append(none);
  }
  return list;
}

// Marks the library entry that the selected channel uses.
function markChosen() {
  const current = chosenRecords[selectedChannel()];
  for (const button of library.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', current && button.dataset.id === current.id ? 'true' : 'false');
  }
}

// Lists each channel and the texture it uses.
function renderSlots() {
  slotList.textContent = '';
  for (let channel = 0; channel < CHANNELS; channel++) {
    const item = document.createElement('li');
    const record = chosenRecords[channel];
    item.textContent = 'iChannel' + channel + ': ' + (record ? record.name : 'none');
    slotList.append(item);
  }
}

// Shows the image of the selected channel in the preview.
function showChannelPreview() {
  const img = chosenImages[selectedChannel()];
  if (img) {
    preview.src = img.src;
    preview.hidden = false;
  } else {
    preview.removeAttribute('src');
    preview.hidden = true;
  }
}

function refreshChannelView() {
  markChosen();
  renderSlots();
  showChannelPreview();
}

// Makes a saved texture the current one of a channel: its WebGL texture, the preview and the choice remembered.
function showTexture(channel, record) {
  const token = ++loadTokens[channel];
  const img = new Image();
  img.onload = () => {
    if (token !== loadTokens[channel]) {
      return;
    }
    chosenImages[channel] = img;
    chosenRecords[channel] = record;
    uploadToGl(channel, img);
    localStorage.setItem(channelKey(channel), record.id);
    refreshChannelView();
    setStatus('Using ' + record.name + ' as iChannel' + channel + '.');
  };
  img.onerror = () => {
    if (token === loadTokens[channel]) {
      setStatus('The texture could not be loaded.');
    }
  };
  img.src = '/textures/' + record.id;
}

picker.addEventListener('change', async () => {
  const file = picker.files[0];
  picker.value = '';
  if (!file) {
    return;
  }
  setStatus('Saving ' + file.name + '...');
  try {
    const record = await saveTexture(file);
    await refreshLibrary();
    showTexture(selectedChannel(), record);
  } catch (error) {
    setStatus(error.message);
  }
});

channelPicker.addEventListener('change', refreshChannelView);

// Tabs in the editor panel: Shaders and Textures.
for (const tab of document.querySelectorAll('[data-tab]')) {
  tab.addEventListener('click', () => {
    for (const other of document.querySelectorAll('[data-tab]')) {
      other.setAttribute('aria-pressed', other === tab ? 'true' : 'false');
    }
    for (const section of document.querySelectorAll('[data-section]')) {
      section.hidden = section.dataset.section !== tab.dataset.tab;
    }
  });
}

// At start: list the saved textures and show the ones each channel chose last time.
(async () => {
  if (!textureGl) {
    setStatus('WebGL is not available on this computer.');
    return;
  }
  try {
    const list = await refreshLibrary();
    for (let channel = 0; channel < CHANNELS; channel++) {
      const savedId = localStorage.getItem(channelKey(channel));
      const saved = list.find((record) => record.id === savedId);
      if (saved) {
        showTexture(channel, saved);
      }
    }
    refreshChannelView();
  } catch (error) {
    setStatus('The saved textures could not be listed.');
  }
})();
