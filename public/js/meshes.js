// Meshes for scenes: the bank's objects baked into distance volumes (mesh-sdf.js) and handed to the renderer's
// volume slots. Bakes are kept by object name and OBJ text, so rebuilding a scene only bakes what changed.

import { get } from './api.js';
import { objTriangles } from './obj.js';
import { bake } from './mesh-sdf.js';
import { MAX_MESHES } from './scene.js';

const SIZE = 48;   // cells a side: 48³ half floats = 216 KB a mesh

export class Meshes {
  constructor(renderer) {
    this.renderer = renderer;
    this.objects = null;    // the bank's objects, [{ name, obj }]
    this.baked = new Map(); // name → { obj, volume }
    this.slots = new Array(MAX_MESHES).fill(null);   // what each volume slot holds: { name, obj }
  }

  // The bank's object names (for the editor's menu); the list is fetched once, then on refresh().
  names() {
    return (this.objects || []).map((o) => o.name);
  }

  async refresh() {
    try {
      const list = await get('/bank/objects');
      this.objects = Array.isArray(list) ? list.filter((o) => o && typeof o.name === 'string' && typeof o.obj === 'string') : [];
    } catch {
      this.objects = this.objects || [];
    }
    return this.names();
  }

  // The meshes a scene (its raw JSON) uses, baked and in slots. Returns the names in slot order ('' = a slot whose
  // mesh isn't in the bank), for compile()'s options.meshes.
  async prepare(raw) {
    const wanted = [...new Set((Array.isArray(raw && raw.objects) ? raw.objects : [])
      .filter((o) => o && o.shape === 'mesh' && typeof o.mesh === 'string' && o.mesh)
      .map((o) => o.mesh))].slice(0, MAX_MESHES);
    if (!wanted.length || !this.renderer.gl2) return [];
    if (!this.objects || wanted.some((n) => !this.objects.some((o) => o.name === n))) await this.refresh();
    return wanted.map((name, slot) => {
      const source = this.objects.find((o) => o.name === name);
      if (!source) return '';
      let done = this.baked.get(name);
      if (!done || done.obj !== source.obj) {
        done = { obj: source.obj, volume: bake(objTriangles(source.obj), SIZE) };
        this.baked.set(name, done);
      }
      const held = this.slots[slot];
      if (!held || held.name !== name || held.obj !== source.obj) {
        this.renderer.setVolume(slot, done.volume);
        this.slots[slot] = { name, obj: source.obj };
      }
      return name;
    });
  }
}
