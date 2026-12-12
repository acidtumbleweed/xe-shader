// The Bank sheet: saved shaders (with the texture in each channel), and the objects and materials made in Tools.

import { get, post, remove } from './api.js';
import { $, el, status } from './dom.js';
import { openTool } from './windows.js';

function listInto(list, records, emptyText, row) {
  list.replaceChildren();
  if (records.length === 0) list.append(el('li', { class: 'empty' }, emptyText));
  for (const record of records) list.append(row(record));
}

function savedOn(record) {
  if (!record.saved) return '';
  const d = new Date(record.saved);
  return isNaN(d) ? '' : d.toLocaleDateString();
}

export function setupBank({ editors, channels, close }) {
  const shaderStatus = status($('#bank-status'));
  const objectStatus = status($('#bank-object-status'));
  const materialStatus = status($('#bank-material-status'));

  function row(record, meta, onLoad, onDelete) {
    return el('li', {},
      el('span', { class: 'name', title: record.name }, record.name),
      el('span', { class: 'meta' }, meta),
      el('button', { type: 'button', class: 'button small', onclick: onLoad }, 'Load'),
      el('button', { type: 'button', class: 'button small danger', onclick: onDelete }, 'Delete'));
  }

  async function del(kind, path, record, say) {
    if (!confirm('Delete ' + record.name + ' from the bank?')) return;
    try {
      await remove(path + record.id, 'The ' + kind + ' could not be deleted.');
      say('Deleted ' + record.name + '.');
      await refresh();
    } catch (err) {
      say(err.message, 'error');
    }
  }

  async function refresh() {
    const [shaders, objects, materials] = await Promise.allSettled([get('/bank'), get('/bank/objects'), get('/bank/materials')]);

    if (shaders.status === 'fulfilled') {
      listInto($('#bank-list'), shaders.value.slice().reverse(), 'No shaders saved yet.', (r) => {
        const n = r.channels.filter((id) => id !== null).length;
        return row(r, [n ? n + (n === 1 ? ' texture' : ' textures') : '', savedOn(r)].filter(Boolean).join(' · '), async () => {
          await channels.restore(r.channels);
          const ok = editors.set({ vertex: r.vertex, fragment: r.fragment });
          close();
          if (!ok) shaderStatus('Loaded ' + r.name + ', but it has errors: see the editor.', 'error');
        }, () => del('shader', '/bank/', r, shaderStatus));
      });
    } else {
      shaderStatus('The bank could not be read.', 'error');
    }

    if (objects.status === 'fulfilled') {
      listInto($('#bank-object-list'), objects.value.slice().reverse(), 'No objects saved yet.', (r) =>
        row(r, savedOn(r), () => openTool('objects', r), () => del('object', '/bank/objects/', r, objectStatus)));
    } else {
      objectStatus('The saved objects could not be read.', 'error');
    }

    if (materials.status === 'fulfilled') {
      listInto($('#bank-material-list'), materials.value.slice().reverse(), 'No materials saved yet.', (r) =>
        row(r, r.color, () => openTool('materials', r), () => del('material', '/bank/materials/', r, materialStatus)));
    } else {
      materialStatus('The saved materials could not be read.', 'error');
    }
  }

  $('#bank-save-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#bank-name');
    const button = $('#bank-save');
    const name = input.value.trim() || 'Shader ' + new Date().toLocaleString();
    button.disabled = true;
    shaderStatus('Saving ' + name + '…');
    try {
      const saved = await post('/bank', { name, ...editors.get(), channels: channels.ids() }, 'The shader could not be saved.');
      input.value = '';
      shaderStatus('Saved ' + saved.name + '.', 'ok');
      await refresh();
    } catch (err) {
      shaderStatus(err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  return { refresh };
}
