// Bank: the shaders the person saves. The Bank opens full screen from the top bar. Each entry keeps the vertex and fragment source and the saved texture in each channel. Load puts the source back into the editors, recompiles, and shows each saved texture again through textures.js (showTexture).
(function () {
  const openButton = document.getElementById('bank-open');
  const screen = document.getElementById('bank-screen');
  const closeButton = document.getElementById('bank-close');
  const nameInput = document.getElementById('bank-name');
  const saveButton = document.getElementById('bank-save');
  const list = document.getElementById('bank-list');
  const statusLine = document.getElementById('bank-status');
  const fragmentEditor = document.querySelector('#fragment-source .code-editor');
  const vertexEditor = document.querySelector('#vertex-source .code-editor');
  const recompileButton = document.getElementById('editor-recompile');
  if (!openButton || !screen || !list || !saveButton || !fragmentEditor || !vertexEditor) {
    return;
  }

  // Channel 0 keeps the key it always had; the others have their own (the same keys textures.js uses).
  function channelKey(channel) {
    return channel === 0 ? 'xe-shader.texture' : 'xe-shader.texture.' + channel;
  }

  function setStatus(text) {
    statusLine.textContent = text;
  }

  // Sets an editor's text and tells its highlighting to refresh.
  function setText(editor, text) {
    editor.value = text;
    editor.dispatchEvent(new Event('input'));
  }

  // The saved texture id of each channel, or null.
  function channelsNow() {
    const ids = [];
    for (let channel = 0; channel < 4; channel++) {
      ids.push(localStorage.getItem(channelKey(channel)) || null);
    }
    return ids;
  }

  // Shows one of the Bank's tabs (Shaders, Textures, Objects) and hides the others.
  function showSection(name) {
    document.querySelectorAll('[data-bank-section]').forEach((section) => {
      section.hidden = section.dataset.bankSection !== name;
    });
    document.querySelectorAll('[data-bank-tab]').forEach((tab) => {
      tab.setAttribute('aria-pressed', String(tab.dataset.bankTab === name));
    });
  }

  function openBank() {
    screen.hidden = false;
    refresh();
  }

  function closeBank() {
    screen.hidden = true;
  }

  async function listBank() {
    const response = await fetch('/bank');
    if (!response.ok) {
      throw new Error('The bank could not be read.');
    }
    return response.json();
  }

  // Fills the list of saved shaders.
  function render(records) {
    list.textContent = '';
    for (const record of records) {
      const item = document.createElement('li');
      const label = document.createElement('span');
      const textures = record.channels.filter((id) => id !== null).length;
      label.textContent = record.name + ' (' + textures + (textures === 1 ? ' texture)' : ' textures)');
      const load = document.createElement('button');
      load.type = 'button';
      load.className = 'button';
      load.textContent = 'Load';
      load.addEventListener('click', () => loadShader(record));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button';
      remove.textContent = 'Delete';
      remove.addEventListener('click', () => removeShader(record));
      item.append(label, ' ', load, ' ', remove);
      list.append(item);
    }
    if (records.length === 0) {
      const none = document.createElement('li');
      none.textContent = 'No shaders saved yet.';
      list.append(none);
    }
  }

  async function refresh() {
    try {
      render(await listBank());
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function save() {
    const name = nameInput.value.trim() || 'Shader ' + new Date().toLocaleString();
    saveButton.disabled = true;
    setStatus('Saving ' + name + '...');
    try {
      const response = await fetch('/bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name, vertex: vertexEditor.value, fragment: fragmentEditor.value, channels: channelsNow() })
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error || 'The shader could not be saved.');
      }
      nameInput.value = '';
      setStatus('Saved ' + body.name + '.');
      await refresh();
    } catch (error) {
      setStatus(error.message);
    } finally {
      saveButton.disabled = false;
    }
  }

  // Puts a saved shader back: its sources into the editors and recompiled, its textures into their channels. Empty channels are left as they are.
  async function loadShader(record) {
    setText(vertexEditor, record.vertex);
    setText(fragmentEditor, record.fragment);
    if (recompileButton) {
      recompileButton.click();
    }
    let textures = [];
    try {
      const response = await fetch('/textures');
      if (response.ok) {
        textures = await response.json();
      }
    } catch (error) {
      textures = [];
    }
    record.channels.forEach((id, channel) => {
      const saved = textures.find((item) => item.id === id);
      if (saved && typeof showTexture === 'function') {
        showTexture(channel, saved);
      }
    });
    setStatus('Loaded ' + record.name + '.');
  }

  async function removeShader(record) {
    try {
      const response = await fetch('/bank/' + record.id, { method: 'DELETE' });
      if (!response.ok) {
        throw new Error('The shader could not be deleted.');
      }
      setStatus('Deleted ' + record.name + '.');
      await refresh();
    } catch (error) {
      setStatus(error.message);
    }
  }

  openButton.addEventListener('click', openBank);
  closeButton.addEventListener('click', closeBank);
  saveButton.addEventListener('click', save);
  document.querySelectorAll('[data-bank-tab]').forEach((tab) => {
    tab.addEventListener('click', () => showSection(tab.dataset.bankTab));
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !screen.hidden) {
      closeBank();
    }
  });
})();
