// Opening the generator windows (/tools/<name>), in phpxe-desktop's own windows when there, else browser windows.
// A saved thing to load is handed over in localStorage: the tool takes it when it opens, or on the storage event.

import { store } from './dom.js';

export const TOOLS = { textures: 'Textures', objects: 'Objects', materials: 'Materials' };
export const pendingKey = (tool) => 'xe-shader.load.' + tool;

export async function openTool(name, record = null) {
  if (record) store.set(pendingKey(name), JSON.stringify(record));
  const url = '/tools/' + name;
  const win = window.phpxe && window.phpxe.window;
  if (!win) {
    window.open(url, 'tool-' + name);
    return;
  }
  try {
    await win.open(url, { label: 'tool-' + name, title: TOOLS[name], width: 980, height: 760 });
  } catch (error) {
    await win.focus('tool-' + name);
  }
}

// In a tool window: calls apply(record) with what the main window handed over, now and whenever it hands over more.
export function takeHandovers(tool, apply) {
  const take = () => {
    const text = store.get(pendingKey(tool));
    if (!text) return;
    store.set(pendingKey(tool), null);
    try {
      apply(JSON.parse(text));
    } catch (error) {
      // a broken handover is dropped
    }
  };
  window.addEventListener('storage', (e) => {
    if (e.key === pendingKey(tool) && e.newValue) take();
  });
  take();
}
