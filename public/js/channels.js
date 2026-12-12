// The saved textures and the four channels (iChannel0–3). Each channel's choice is remembered by texture id; the
// renderer holds the pictures. Other parts ask channels.ids() / channels.describe() instead of reading storage.

import { get, post, remove } from './api.js';
import { store } from './dom.js';

const TEXTURE_MAX_SIDE = 2048;
export const CHANNEL_COUNT = 4;

// Channel 0 keeps the key it has always had.
const key = (channel) => (channel === 0 ? 'xe-shader.texture' : 'xe-shader.texture.' + channel);

export class Channels extends EventTarget {
  constructor(renderer) {
    super();
    this.renderer = renderer;
    this.list = [];
    this.chosen = new Array(CHANNEL_COUNT).fill(null);   // the record in each channel
    this.images = new Array(CHANNEL_COUNT).fill(null);
    this.tokens = new Array(CHANNEL_COUNT).fill(0);       // a newer choice wins over a slower load
  }

  async load() {
    this.list = await get('/textures', 'The saved textures could not be listed.');
    for (let c = 0; c < CHANNEL_COUNT; c++) {
      const record = this.list.find((r) => r.id === store.get(key(c)));
      if (record) this.choose(c, record);
    }
    this.changed();
    return this.list;
  }

  changed() {
    this.dispatchEvent(new Event('change'));
  }

  ids() {
    return this.chosen.map((r) => (r ? r.id : null));
  }

  // Which texture is in each channel, as text for the AI.
  describe() {
    return '--- texture channels ---\n' + this.chosen
      .map((r, c) => 'iChannel' + c + ': ' + (r ? r.name + ' (' + r.width + ' by ' + r.height + ' pixels)' : 'empty'))
      .join('\n');
  }

  // Puts a saved texture in a channel (null empties it). Resolves once the picture is on the GPU.
  choose(channel, record) {
    const token = ++this.tokens[channel];
    if (!record) {
      this.chosen[channel] = null;
      this.images[channel] = null;
      store.set(key(channel), null);
      this.renderer.setChannel(channel, null);
      this.changed();
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (token !== this.tokens[channel]) return resolve();
        this.chosen[channel] = record;
        this.images[channel] = img;
        store.set(key(channel), record.id);
        this.renderer.setChannel(channel, img);
        this.changed();
        resolve();
      };
      img.onerror = () => reject(new Error('The texture ' + record.name + ' could not be loaded.'));
      img.src = '/textures/' + record.id;
    });
  }

  // Puts the textures a saved shader used back in their channels (ids that are gone leave the channel empty).
  async restore(ids) {
    await Promise.all(ids.map((id, c) => this.choose(c, this.list.find((r) => r.id === id) || null).catch(() => {})));
  }

  // Saves a picked file (scaled to at most TEXTURE_MAX_SIDE) and returns its record.
  async add(file) {
    const img = await readImage(file);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const record = await post('/textures', { name: file.name, data: dataUrl(img, type) }, 'The texture could not be saved.');
    this.list.push(record);
    this.changed();
    return record;
  }

  async delete(record) {
    await remove('/textures/' + record.id, 'The texture could not be deleted.');
    this.list = this.list.filter((r) => r.id !== record.id);
    for (let c = 0; c < CHANNEL_COUNT; c++) {
      if (this.chosen[c] && this.chosen[c].id === record.id) await this.choose(c, null);
    }
    this.changed();
  }
}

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

function dataUrl(img, type) {
  const scale = Math.min(1, TEXTURE_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(type, 0.92);
}
