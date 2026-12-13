// The main window: the stage, the editor panel (shaders, textures, AI), the Bank and Tools sheets.

import { $, $$, el, status, store, tabs } from './dom.js';
import { Renderer } from './renderer.js';
import { MODES } from './resolution.js';
import { CodeEditor } from './editor.js';
import { EXAMPLES } from './examples.js';
import { Channels, CHANNEL_COUNT } from './channels.js';
import { setupBank } from './bank.js';
import { setupChat } from './chat.js';
import { openTool } from './windows.js';
import { compile, sceneFormat, findScene } from './scene.js';
import { SCENE_PRESETS } from './scene-presets.js';
import { setupRender } from './render-still.js';
import { setupSceneEditor, stringify } from './scene-editor.js';
import { post } from './api.js';
import { Meshes } from './meshes.js';

const LIVE_DELAY = 600;

const workspace = $('#workspace');
const renderer = new Renderer($('#surface'), { onStats: showStats });
if (!renderer.ok) {
  $('.stage').replaceChildren(el('p', { class: 'stage-note warn' }, 'WebGL is not available on this computer, so shaders cannot be drawn.'));
}

// The device, with a warning when it is software rendering (no GPU: everything will be slow).
if (renderer.ok) {
  const name = renderer.deviceName();
  const software = /llvmpipe|swiftshader|software/i.test(name);
  const device = $('#device');
  device.textContent = software ? name + ': software rendering, not the GPU' : name;
  device.title = 'Graphics device: ' + name;
  device.classList.toggle('warn', software);
}

function showStats({ fps, width, height, share }) {
  const pct = Math.round(share * 100);
  $('#stats').textContent = fps + ' fps · ' + width + '×' + height + (pct === 100 ? '' : ' (' + pct + '%)');
}

// Resolution menu.
const quality = $('#quality');
for (const [value, label] of MODES) quality.append(el('option', { value: String(value) }, label));
quality.value = store.get('xe-shader.quality', 'auto');
if (!quality.value) quality.value = 'auto';
quality.addEventListener('change', () => {
  store.set('xe-shader.quality', quality.value);
  renderer.ok && renderer.setQuality(quality.value === 'auto' ? 'auto' : Number(quality.value));
});
if (renderer.ok) renderer.setQuality(quality.value === 'auto' ? 'auto' : Number(quality.value));

// Editors. The text is kept between runs.
let liveTimer = 0;
const onChange = () => {
  store.set('xe-shader.source', JSON.stringify({ vertex: vertex.value, fragment: fragment.value }));
  if ($('#auto-run').checked) {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(run, LIVE_DELAY);
  }
};
const fragment = new CodeEditor($('#fragment-source'), { onRun: run, onChange });
const vertex = new CodeEditor($('#vertex-source'), { onRun: run, onChange });

export const editors = {
  get: () => ({ vertex: vertex.value, fragment: fragment.value }),
  // Puts shaders in the editors (a missing stage is left as it is) and runs them.
  set({ vertex: v, fragment: f }) {
    if (typeof v === 'string') vertex.value = v;
    if (typeof f === 'string') fragment.value = f;
    onChange();
    return run();
  },
  // Replaces the fragment text without building it: the scene's fast path, when only live values changed.
  swap(f) {
    fragment.value = f;
    store.set('xe-shader.source', JSON.stringify({ vertex: vertex.value, fragment: fragment.value }));
  },
};

let scenePick = null;   // { fragment, pick } of the last scene built

function run() {
  if (!renderer.ok) return false;
  clearTimeout(liveTimer);
  const result = renderer.build(vertex.value, fragment.value);
  $('#vertex-error').textContent = result.vertexError;
  $('#fragment-error').textContent = result.fragmentError;
  vertex.markErrors(result.vertexError);
  fragment.markErrors(result.fragmentError);
  $('#stage-error').hidden = result.ok;
  // Picking (the scene editor) only for the scene's own shader, as built: a hand edit turns it off.
  if (result.ok) renderer.setPick(vertex.value, scenePick && scenePick.fragment === fragment.value ? scenePick.pick : null);
  return result.ok;
}
$('#run').addEventListener('click', run);

const live = $('#auto-run');
live.checked = store.get('xe-shader.live', '0') === '1';
live.addEventListener('change', () => store.set('xe-shader.live', live.checked ? '1' : '0'));

// Examples menu.
const examples = $('#examples');
examples.append(el('option', { value: '' }, 'Examples…'));
EXAMPLES.forEach((ex, i) => examples.append(el('option', { value: String(i) }, ex.name)));
examples.addEventListener('change', () => {
  const ex = EXAMPLES[Number(examples.value)];
  examples.value = '';
  if (ex) editors.set(ex);
});

let saved = null;
try {
  saved = JSON.parse(store.get('xe-shader.source', 'null'));
} catch (error) {
  saved = null;
}
const start = saved && typeof saved.vertex === 'string' ? saved : EXAMPLES[0];
vertex.value = start.vertex;
fragment.value = start.fragment;
run();

// Scene tab: JSON → shaders. The text is kept between runs.
const sceneText = $('#scene-json');
const sceneProblems = $('#scene-problems');
const scenePresets = $('#scene-presets');
scenePresets.append(el('option', { value: '' }, 'Scenes…'));
SCENE_PRESETS.forEach((p, i) => scenePresets.append(el('option', { value: String(i) }, p.name)));
sceneText.value = store.get('xe-shader.scene', '') || JSON.stringify(SCENE_PRESETS[0].scene, null, 2);

const meshes = new Meshes(renderer);
let building = 0;
let sceneMeshes = [];

// Only the camera or objects' places changed: the running shader takes them as live values (no new build), and the
// shader text follows a moment later. Anything else, or a shader that isn't the scene's own, builds as usual.
let swapTimer = 0;
function moveScene() {
  let data;
  try {
    data = JSON.parse(sceneText.value);
  } catch {
    return;
  }
  if (!scenePick || scenePick.fragment !== editors.get().fragment || !renderer.ok) return rebuildSoon();
  const result = compile(data, { meshes: sceneMeshes, gl2: renderer.gl2 });
  renderer.live = result.live;
  renderer.lowRes();
  clearTimeout(swapTimer);
  swapTimer = setTimeout(() => {
    editors.swap(result.fragment);
    scenePick = { fragment: result.fragment, pick: result.pick };
  }, 300);
}

async function buildScene() {
  let data;
  try {
    data = JSON.parse(sceneText.value);
  } catch (err) {
    sceneProblems.textContent = 'The scene is not valid JSON: ' + err.message;
    return;
  }
  const mine = ++building;
  let names = [];
  try {
    names = renderer.ok ? await meshes.prepare(data) : [];
  } catch (err) {
    sceneProblems.textContent = 'A mesh could not be prepared: ' + err.message;
  }
  if (mine !== building) return;   // a newer build started meanwhile
  sceneMeshes = names;
  const result = compile(data, { meshes: names, gl2: renderer.ok && renderer.gl2 });
  scenePick = { fragment: result.fragment, pick: result.pick };
  const ok = editors.set({ vertex: result.vertex, fragment: result.fragment });
  if (ok) renderer.live = result.live;
  sceneProblems.textContent = [...result.problems, ok ? '' : 'The shader did not compile: see the Shaders tab.'].filter(Boolean).join('\n');
}

// The editor changes the JSON; builds follow at most every BUILD_GAP ms while sliders move, and once at the end.
const BUILD_GAP = 120;
let buildTimer = null;
let lastBuild = 0;
function rebuildSoon() {
  clearTimeout(buildTimer);
  clearTimeout(swapTimer);
  if (renderer.ok) renderer.lowRes(400);
  const wait = Math.max(0, lastBuild + BUILD_GAP - performance.now());
  buildTimer = setTimeout(() => {
    lastBuild = performance.now();
    buildScene();
  }, wait);
}
const sceneEditor = setupSceneEditor({ root: $('#scene-editor'), text: sceneText, renderer, rebuild: rebuildSoon, move: moveScene, meshNames: () => meshes.names() });
sceneEditor.load();
meshes.refresh().then(() => sceneEditor.load());
sceneText.addEventListener('change', () => sceneEditor.load());
$('#scene-build').addEventListener('click', buildScene);
scenePresets.addEventListener('change', () => {
  const preset = SCENE_PRESETS[Number(scenePresets.value)];
  scenePresets.value = '';
  if (!preset) return;
  sceneText.value = JSON.stringify(preset.scene, null, 2);
  store.set('xe-shader.scene', sceneText.value);
  sceneEditor.load();
  sceneEditor.select('world');
  buildScene();
});
sceneText.addEventListener('input', () => store.set('xe-shader.scene', sceneText.value));
sceneText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    sceneEditor.load();
    buildScene();
  }
});

// Scene tab, AI: xe-agent writes the scene from a description (or makes one up); Undo goes back one AI change.
const aiForm = $('#scene-ai');
const aiText = $('#scene-ai-text');
const aiNote = $('#scene-ai-note');
const aiButtons = ['#scene-ai-write', '#scene-ai-surprise'].map((s) => $(s));
const aiUndo = $('#scene-ai-undo');
let beforeAi = null;

function setScene(json) {
  sceneText.value = json;
  store.set('xe-shader.scene', json);
  sceneEditor.load();
  return buildScene();
}

// How many times the AI looks at its own render and corrects the scene (Check the render).
const REVIEWS = 2;
const aiCheck = $('#scene-ai-check');
aiCheck.checked = store.get('xe-shader.scene-check', '1') === '1';
aiCheck.addEventListener('change', () => store.set('xe-shader.scene-check', aiCheck.checked ? '1' : '0'));
const firstLine = (reply) => reply.replace(/```[\s\S]*?(```|$)/g, '').trim().split('\n')[0] || 'Done.';
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

async function writeScene(surprise) {
  const prompt = aiText.value.trim();
  if (!surprise && prompt === '') {
    aiNote.textContent = 'Describe the scene first, or choose Surprise me.';
    return;
  }
  aiButtons.forEach((b) => { b.disabled = true; });
  aiNote.textContent = surprise ? 'Making up a scene…' : 'Writing the scene…';
  const format = sceneFormat(SCENE_PRESETS.find((p) => p.name === 'Ice castle')?.scene);
  let said = '';
  try {
    const data = await post('/scene/write', { prompt, surprise, scene: sceneText.value, format }, 'The request failed.');
    const reply = typeof data.text === 'string' ? data.text : '';
    const scene = findScene(reply);
    if (!scene) throw new Error(data.stop === 'max_tokens' ? 'The reply was cut off before the scene ended.' : 'The reply had no scene in it.');
    beforeAi = sceneText.value;
    aiUndo.disabled = false;
    await setScene(stringify(scene));
    sceneEditor.select('world');
    said = firstLine(reply).slice(0, 300);
    aiNote.textContent = said;

    // The AI looks at what it made and fixes what doesn't match (floating parts, out of frame, washed out…).
    for (let round = 1; aiCheck.checked && round <= REVIEWS; round++) {
      await nextFrame();
      const image = renderer.snapshot();
      if (!image) break;
      aiNote.textContent = said + ' Checking the render' + (REVIEWS > 1 ? ' (' + round + ' of ' + REVIEWS + ')' : '') + '…';
      let review;
      try {
        review = await post('/scene/write', { prompt: surprise && !prompt ? '' : prompt, surprise, scene: sceneText.value, format, image }, 'The check failed.');
      } catch (err) {
        said += ' (The render could not be checked: ' + err.message + ')';
        break;
      }
      const text = typeof review.text === 'string' ? review.text : '';
      const fixed = /^\s*GOOD\b/i.test(text) ? null : findScene(text);
      if (!fixed) {
        said += round > 1 ? ' Checked again: it looks right.' : ' Checked: it looks right.';
        break;
      }
      await setScene(stringify(fixed));
      said += ' Fixed: ' + firstLine(text).slice(0, 200);
    }
    aiNote.textContent = said;
  } catch (err) {
    aiNote.textContent = said ? said + ' ' + err.message : err.message;
  } finally {
    aiButtons.forEach((b) => { b.disabled = false; });
  }
}

aiForm.addEventListener('submit', (e) => {
  e.preventDefault();
  writeScene(false);
});
aiText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    aiForm.requestSubmit();
  }
});
$('#scene-ai-surprise').addEventListener('click', () => writeScene(true));
aiUndo.addEventListener('click', () => {
  if (beforeAi === null) return;
  setScene(beforeAi);
  beforeAi = null;
  aiUndo.disabled = true;
  aiNote.textContent = 'Back to the scene before.';
});

// Panel: tabs, show/hide, width.
tabs($('#editor-tabs'), $('#editor-panel'), 'xe-shader.tab');
const toggle = $('#editor-toggle');
function setPanel(open) {
  workspace.classList.toggle('no-panel', !open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.classList.toggle('primary', open);
  store.set('xe-shader.panel', open ? '1' : '0');
}
setPanel(store.get('xe-shader.panel', '1') === '1');
toggle.addEventListener('click', () => setPanel(workspace.classList.contains('no-panel')));
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
    e.preventDefault();
    setPanel(workspace.classList.contains('no-panel'));
  }
});

const splitter = $('#splitter');
function setWidth(px) {
  const w = Math.round(Math.min(Math.max(px, 300), window.innerWidth - 240));
  document.documentElement.style.setProperty('--panel-width', w + 'px');
  return w;
}
const savedWidth = Number(store.get('xe-shader.panel-width', '0'));
if (savedWidth) setWidth(savedWidth);
splitter.addEventListener('pointerdown', (e) => {
  splitter.setPointerCapture(e.pointerId);
  splitter.classList.add('dragging');
  const move = (ev) => store.set('xe-shader.panel-width', setWidth(window.innerWidth - ev.clientX));
  const up = () => {
    splitter.classList.remove('dragging');
    splitter.removeEventListener('pointermove', move);
    splitter.removeEventListener('pointerup', up);
  };
  splitter.addEventListener('pointermove', move);
  splitter.addEventListener('pointerup', up);
});
splitter.addEventListener('keydown', (e) => {
  const now = $('#editor-panel').getBoundingClientRect().width;
  if (e.key === 'ArrowLeft') store.set('xe-shader.panel-width', setWidth(now + 24));
  if (e.key === 'ArrowRight') store.set('xe-shader.panel-width', setWidth(now - 24));
});

// Textures tab.
const channels = new Channels(renderer);
const setTextureStatus = status($('#texture-status'));

function renderChannels() {
  const list = $('#channels');
  list.replaceChildren();
  for (let c = 0; c < CHANNEL_COUNT; c++) {
    const record = channels.chosen[c];
    const select = el('select', { class: 'select small', 'aria-label': 'Texture in iChannel' + c },
      el('option', { value: '' }, 'Empty'),
      channels.list.map((r) => el('option', { value: r.id, selected: !!(record && record.id === r.id) }, r.name)));
    select.addEventListener('change', () => {
      channels.choose(c, channels.list.find((r) => r.id === select.value) || null).catch((err) => setTextureStatus(err.message, 'error'));
    });
    list.append(el('li', {},
      record ? el('img', { src: '/textures/' + record.id, alt: '' }) : el('span', { class: 'empty-thumb' }),
      el('div', { class: 'col' }, el('strong', { class: 'mono' }, 'iChannel' + c), select)));
  }

  const library = $('#texture-library');
  library.replaceChildren();
  if (channels.list.length === 0) library.append(el('li', { class: 'empty' }, 'No textures saved yet.'));
  for (const record of channels.list) {
    library.append(el('li', {},
      el('img', { src: '/textures/' + record.id, alt: '', loading: 'lazy' }),
      el('span', { class: 'name', title: record.name }, record.name),
      el('span', { class: 'meta' }, record.width + '×' + record.height),
      el('button', {
        type: 'button', class: 'button small danger',
        onclick: async () => {
          if (!confirm('Delete the texture ' + record.name + '? Shaders that used it keep running without it.')) return;
          try {
            await channels.delete(record);
            setTextureStatus('Deleted ' + record.name + '.');
          } catch (err) {
            setTextureStatus(err.message, 'error');
          }
        },
      }, 'Delete')));
  }
}
channels.addEventListener('change', renderChannels);

$('#texture-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  setTextureStatus('Saving ' + file.name + '…');
  try {
    const record = await channels.add(file);
    // The new texture goes in the first empty channel (or iChannel0).
    const free = channels.chosen.findIndex((r) => r === null);
    await channels.choose(free < 0 ? 0 : free, record);
    setTextureStatus('Saved ' + record.name + ' in iChannel' + (free < 0 ? 0 : free) + '.', 'ok');
  } catch (err) {
    setTextureStatus(err.message, 'error');
  }
});

if (renderer.ok) {
  channels.load().catch((err) => setTextureStatus(err.message, 'error'));
}

// Sheets: the Bank and Tools cover the window, so the shader stops drawing while one is open.
function sheet(node, opener, onOpen) {
  const open = () => {
    node.hidden = false;
    renderer.ok && renderer.setPaused(true);
    if (onOpen) onOpen();
    const first = node.querySelector('[data-close]');
    if (first) first.focus();
  };
  const close = () => {
    node.hidden = true;
    renderer.ok && renderer.setPaused(false);
    opener.focus();
  };
  opener.addEventListener('click', open);
  $$('[data-close]', node).forEach((b) => b.addEventListener('click', close));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !node.hidden) close();
  });
  return { open, close };
}

const bank = setupBank({ editors, channels, close: () => bankSheet.close() });
const bankSheet = sheet($('#bank-screen'), $('#bank-open'), bank.refresh);
tabs($('#bank-tabs'), $('#bank-screen'), 'xe-shader.bank-tab');
sheet($('#tools-screen'), $('#tools-open'));
$$('[data-open-tool]').forEach((link) => link.addEventListener('click', (e) => {
  e.preventDefault();
  openTool(link.dataset.openTool);
}));

setupChat({ editors, channels });
setupRender({ renderer, name: () => 'xe-shader render' });

// Nothing to draw while the window is hidden; requestAnimationFrame already stops, this keeps the clock honest.
document.addEventListener('visibilitychange', () => renderer.ok && renderer.setPaused(document.hidden || !$('#bank-screen').hidden || !$('#tools-screen').hidden));
