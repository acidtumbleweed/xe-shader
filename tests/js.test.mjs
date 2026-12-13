// The browser code that doesn't need a page: node tests/js.test.mjs
import assert from 'node:assert/strict';
import { highlight, errorLines } from '../public/js/glsl.js';
import { objTriangles, modelToObj, CUBE_OBJ } from '../public/js/obj.js';
import { Resolution } from '../public/js/resolution.js';
import { findShaders } from '../public/js/chat.js';
import { EXAMPLES } from '../public/js/examples.js';
import { PRESETS } from '../public/js/object-presets.js';
import { SHAPES, compile, normalize, sceneFormat, findScene } from '../public/js/scene.js';
import { SCENE_PRESETS } from '../public/js/scene-presets.js';
import { stringify, setPath, getPath, newObject, WORLD } from '../public/js/scene-editor.js';
import { cameraRay } from '../public/js/scene.js';
import { halton, jitter, tiles, contain } from '../public/js/still.js';
import { bake } from '../public/js/mesh-sdf.js';
import { project } from '../public/js/scene-view.js';
import { mp4 } from '../public/js/mp4.js';
import { even, bitrate } from '../public/js/video.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('ok   ' + name);
}

test('highlighting escapes markup and leaves comments alone', () => {
  const out = highlight('float a = 1.0; // if <b>\n#define X 2');
  assert.ok(out.includes('<span class="hl-type">float</span>'));
  assert.ok(out.includes('<span class="hl-comment">// if &lt;b&gt;</span>'));
  assert.ok(out.includes('<span class="hl-preproc">#define X 2</span>'));
  assert.ok(!out.includes('<b>'));
});

test('error lines come from the compile log', () => {
  assert.deepEqual(errorLines("ERROR: 0:8: 'foo' : syntax error\nERROR: 0:12: x"), [8, 12]);
  assert.deepEqual(errorLines(''), []);
});

test('OBJ: quads become two triangles, bad indices are named', () => {
  assert.equal(objTriangles(CUBE_OBJ).length, 6 * 2 * 3 * 3);
  assert.throws(() => objTriangles('v 0 0 0\nf 1 2 3'), /vertex 2/);
  const obj = modelToObj({ vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[1, 2, 3]] });
  assert.equal(objTriangles(obj).length, 9);
  assert.throws(() => modelToObj({ vertices: [[0, 0]], faces: [] }), /three numbers/);
});

test('every object preset makes a valid model', () => {
  for (const p of PRESETS) modelToObj(new Function(p.script)());
});

test('resolution: a fixed share is that share of the screen', () => {
  const r = new Resolution(0.5);
  assert.equal(r.ratio(2560, 1440, 2), 1);
});

test('resolution: auto starts near 2 megapixels on a big screen, never above the screen', () => {
  const r = new Resolution('auto');
  const ratio = r.ratio(2560, 1440, 2);
  assert.ok(Math.abs(2560 * 1440 * ratio * ratio - 2_000_000) < 1000);
  assert.equal(r.ratio(400, 300, 1), 1);
});

test('resolution: late frames lower it, smooth frames bring it back up, a too-slow size waits', () => {
  const r = new Resolution('auto');
  const [w, h, dpr] = [2560, 1440, 2];
  let now = 0;
  const run = (ms, frames) => {
    for (let i = 0; i < frames; i++) {
      now += ms;
      r.frame(ms, now, w, h, dpr);
    }
  };
  run(16.7, 60);                         // learn the display
  const start = r.ratio(w, h, dpr);
  run(50, 36);                           // about one window at 20 fps
  const low = r.ratio(w, h, dpr);
  assert.ok(low < start * 0.8, 'lowered');
  run(16.7, 600);                        // 10 s smooth: comes back up, but not past the size that was too slow
  const back = r.ratio(w, h, dpr);
  assert.ok(back > low, 'raised');
  assert.ok(back <= start * 0.96, 'not past the slow size yet');
  run(16.7, 1800);                       // 30 s later the ceiling has expired
  assert.ok(r.ratio(w, h, dpr) > back);
});

test('resolution: a long pause says nothing', () => {
  const r = new Resolution('auto');
  const before = r.ratio(1920, 1080, 1);
  for (let i = 0; i < 100; i++) r.frame(5000, i * 5000, 1920, 1080, 1);
  assert.equal(r.ratio(1920, 1080, 1), before);
});

test('chat: shader blocks are found by stage, an unclosed one runs to the end', () => {
  const s = findShaders('Fixed.\n```glsl fragment\nvoid main(){}\n```\n```glsl vertex\nattribute vec2 position;');
  assert.equal(s.fragment, 'void main(){}\n');
  assert.ok(s.vertex.startsWith('attribute'));
});

test('examples have both stages', () => {
  for (const e of EXAMPLES) assert.ok(e.vertex.includes('main') && e.fragment.includes('main'), e.name);
});

test('scene: every preset compiles to both stages with no problems', () => {
  for (const p of SCENE_PRESETS) {
    const out = compile(p.scene);
    assert.deepEqual(out.problems, [], p.name);
    assert.ok(out.fragment.includes('void main') && out.vertex.includes('position'), p.name);
  }
});

test('scene: unknown shapes and patterns are reported, numbers clamped', () => {
  const { scene, problems } = normalize({ objects: [{ shape: 'teapot' }, { shape: 'sphere', material: { pattern: 'zebra' } }],
    quality: { steps: 99999 } });
  assert.ok(problems.some(t => t.includes('teapot')));
  assert.ok(problems.some(t => t.includes('zebra')));
  assert.ok(scene.quality.steps <= 400);
});

test('still: tiles cover the picture once; jitter stays inside the pixel; contain centres', () => {
  const t = tiles(600, 300, 256);
  assert.equal(t.length, 6);
  assert.equal(t.reduce((n, [, , w, h]) => n + w * h, 0), 600 * 300);
  assert.deepEqual(jitter(0), [0, 0]);
  for (let i = 1; i < 256; i++) for (const v of jitter(i)) assert.ok(v >= -0.5 && v < 0.5);
  assert.equal(halton(1, 2), 0.5);
  assert.deepEqual(contain(1920, 1080, 1000, 1000), [0, 218, 1000, 563]);
});

test('scene editor: JSON round-trips with vectors on one line; paths set deep values', () => {
  const scene = SCENE_PRESETS[0].scene;
  const text = stringify(scene);
  assert.deepEqual(JSON.parse(text), scene);
  assert.ok(text.includes('"position": [0, 1.8, 9]') || /\[[-\d., ]+\]/.test(text));
  const o = {};
  setPath(o, 'sky.clouds.amount', 0.4);
  assert.equal(getPath(o, 'sky.clouds.amount'), 0.4);
  const added = newObject('torus', [{ shape: 'torus' }]);
  assert.equal(added.name, 'Torus 2');
  assert.deepEqual(compile({ objects: [added] }).problems, []);
});

test('scene: every preset has a picking shader; the camera ray goes from the camera to the target', () => {
  for (const p of SCENE_PRESETS) if (!p.scene.flat) assert.ok(compile(p.scene).pick.includes('gl_FragColor = vec4(id / 255.0'), p.name);
  const scene = { camera: { position: [0, 2, 10], target: [0, 2, 0], fov: 50 } };
  const { ro, rd } = cameraRay(normalize(scene).scene, [0, 0, 1], [0, 0]);
  assert.deepEqual(ro.map((v) => Math.round(v * 1000) / 1000), [0, 2, 10]);
  assert.deepEqual(rd.map((v) => Math.round(v * 1000) / 1000), [0, 0, -1]);
});


test('mesh SDF: a baked cube is negative inside, positive outside, and closed', () => {
  const corners = objTriangles(CUBE_OBJ);
  const v = bake(corners.triangles ?? corners, 24);
  const at = (x, y, z) => v.data[x + v.n * (y + v.n * z)];
  const c = v.n >> 1;
  assert.ok(v.closed);
  assert.ok(at(c, c, c) < 0);
  assert.ok(at(0, 0, 0) > 0);
});

test('scene: terrain and meshes compile; a mesh needs WebGL 2 and a bank object', () => {
  const scene = { objects: [{ shape: 'terrain', material: { pattern: 'altitude' } }, { shape: 'mesh', mesh: 'Rock' }] };
  const gl1 = compile(scene, { meshes: ['Rock'], gl2: false });
  assert.ok(gl1.problems.some((p) => p.includes('WebGL 2')));
  const missing = compile(scene, { meshes: [''], gl2: true });
  assert.ok(missing.problems.some((p) => p.includes('Rock')));
  const ok = compile(scene, { meshes: ['Rock'], gl2: true });
  assert.deepEqual(ok.problems, []);
  assert.ok(ok.fragment.startsWith('#version 300 es') && ok.fragment.includes('sdMesh(iVolume0'));
  assert.ok(ok.fragment.includes('sdTerrain(') && !ok.fragment.includes('gl_FragColor'));
});

test('scene AI: the format names every shape and pattern; the scene is found in a reply', () => {
  const f = sceneFormat();
  for (const s of ['terrain', 'mesh', 'octahedron', 'altitude', 'marble']) assert.ok(f.includes(s), s);
  assert.deepEqual(findScene('A lake.\n```json\n{"water": {"enabled": true}}\n```'), { water: { enabled: true } });
  assert.deepEqual(findScene('Here: {"sun": {"elevation": 5}} enjoy'), { sun: { elevation: 5 } });
  assert.equal(findScene('```json\n{oops\n```'), null);
  assert.equal(findScene('no scene'), null);
});

test('scene parts: ops, copies, rings and terrain styles reach the GLSL; bad names are reported', () => {
  const r = compile({ objects: [
    { shape: 'box', size: [4, 3, 4] },
    { shape: 'box', op: 'cut', repeat: { count: [5, 1, 1], spacing: [0.8, 1, 1] } },
    { shape: 'cylinder', ring: { count: 4, radius: 3 }, op: 'smooth', blend: 0.4 },
    { shape: 'terrain', style: 'coast', material: { pattern: 'snow' } },
    { shape: 'sphere', op: 'melt', material: { pattern: 'stone' } },
    { shape: 'terrain', style: 'moon' },
  ] });
  assert.ok(r.fragment.includes('max(best.x, -d)') && r.fragment.includes('repeatGrid(') && r.fragment.includes('repeatRing('));
  assert.ok(r.fragment.includes('smin(best.x, d, 0.4)') && r.fragment.includes('snowColor(') && r.fragment.includes('stoneColor('));
  assert.ok(r.fragment.includes(', 2.0)'));   // coast = style 2
  assert.equal(r.problems.length, 2);
  assert.ok(r.problems[0].includes('melt') && r.problems[1].includes('moon'));
  const plain = compile({ objects: [{ shape: 'sphere' }] });
  assert.ok(!plain.fragment.includes('repeatGrid(q') && !plain.fragment.includes('repeatRing(q'));
  assert.ok(sceneFormat({ objects: [] }).includes('example'));
  const f = compile({ objects: [{ shape: 'mandelbulb', iterations: 40, power: 1 }, { shape: 'menger' }, { shape: 'sierpinski' }] });
  assert.deepEqual(f.problems, []);
  assert.ok(f.fragment.includes('sdMandelbulb(q / ') && f.fragment.includes(', 2.0, 12.0)') && f.fragment.includes('sdMenger(') && f.fragment.includes('sdSierpinski('));
  assert.ok(sceneFormat().includes('mandelbulb'));
});

test('2D fractals: flat.type swaps the 3D world for a full-picture fractal', () => {
  for (const type of ['mandelbrot', 'julia', 'burning-ship', 'tricorn', 'newton']) {
    const r = compile({ flat: { type, zoom: 3 } });
    assert.deepEqual(r.problems, [], type);
    assert.ok(r.fragment.includes('flat ' + type) && !r.fragment.includes('vec2 map(') && r.pick.includes('gl_FragColor'), type);
  }
  const mixed = compile({ flat: { type: 'julia' }, objects: [{ shape: 'sphere' }] });
  assert.ok(mixed.problems[0].includes('2D fractal'));
  assert.ok(compile({ flat: { type: 'none' } }).fragment.includes('vec2 map('));
  assert.ok(compile({ flat: { type: 'spiral' } }).problems[0].includes('spiral'));
});

test('video: an MP4 is ftyp, mdat, moov with every frame listed', () => {
  if (even(101) !== 100 || even(1) !== 2) throw new Error('even');
  if (bitrate(1920, 1080, 30) < 2e6) throw new Error('bitrate');
  const frames = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])].map((data, i) => ({ data, key: i === 0 }));
  const bytes = mp4(frames, { width: 64, height: 32, fps: 24, avcC: new Uint8Array([1, 0x64, 0, 0x1f]) });
  const dv = new DataView(bytes.buffer, bytes.byteOffset);
  const type = (at) => String.fromCharCode(...bytes.slice(at + 4, at + 8));
  const sizes = []; let at = 0;
  while (at < bytes.length) { sizes.push(type(at)); at += dv.getUint32(at); }
  if (sizes.join() !== 'ftyp,mdat,moov') throw new Error(sizes.join());
  const text = String.fromCharCode(...bytes);
  const stsz = text.indexOf('stsz');
  if (dv.getUint32(stsz + 12) !== 2) throw new Error('stsz count');
  const stco = text.indexOf('stco');
  if (dv.getUint32(stco + 12) !== dv.getUint32(0) + 8) throw new Error('stco offset');
});

test('video: a VP9 MP4 carries vp09 + vpcC instead of avc1', () => {
  const bytes = mp4([{ data: new Uint8Array([9]), key: true }], { width: 64, height: 32, fps: 30, vp9: 'vp09.00.40.08' });
  const text = String.fromCharCode(...bytes);
  assert.ok(text.includes('vp09') && text.includes('vpcC') && !text.includes('avcC'));
});

test('looks, skies and glass: clamped, and only drawn when asked for', () => {
  const { scene, problems } = normalize({ look: { style: 'neon', posterize: 99 }, sky: { stars: { amount: 2 } }, objects: [{ shape: 'sphere', material: { glass: 3, ior: 9 } }] });
  assert.equal(scene.look.style, 'soft');
  assert.equal(scene.look.posterize, 64);
  assert.equal(scene.sky.stars.amount, 1);
  assert.deepEqual([scene.objects[0].material.glass, scene.objects[0].material.ior], [1, 2.5]);
  assert.ok(problems.some((p) => p.includes('neon')));
  const plain = compile({}).fragment;
  assert.ok(!plain.includes('exitP') || plain.includes('mGlass'));
  assert.ok(!plain.includes('Stars:') && !plain.includes('A rainbow'));
  const fancy = compile({ sky: { stars: { amount: 0.5 }, rainbow: { strength: 0.5 } }, look: { style: 'vivid', scanlines: 0.5, posterize: 8 } }).fragment;
  assert.ok(fancy.includes('Stars:') && fancy.includes('A rainbow') && fancy.includes('cos(gl_FragCoord.y') && fancy.includes('floor(clamp(col'));
  assert.ok(compile({ objects: [{ shape: 'sphere', material: { glass: 1 } }] }).fragment.includes('mGlass = 1.0'));
});

test('editor: optional world sections show only while they are in the scene', () => {
  const on = (title, raw) => WORLD.find(([t]) => t === title)[2].on(normalize(raw).scene);
  assert.equal(on('2D fractal', {}), false);
  assert.equal(on('Water', {}), false);
  assert.equal(on('Rainbow', { sky: { rainbow: { strength: 0.4 } } }), true);
  const raw = { flat: { type: 'julia' } };
  WORLD.find(([t]) => t === '2D fractal')[2].remove(raw);
  assert.equal(normalize(raw).scene.flat.type, 'none');
  WORLD.find(([t]) => t === 'Stars')[2].add(raw);
  assert.ok(normalize(raw).scene.sky.stars.amount > 0);
});

test('live values: the camera and objects move without a new shader', () => {
  const a = compile({ objects: [{ shape: 'sphere', position: [0, 1, 0] }] });
  const b = compile({ camera: { position: [3, 2, 9] }, objects: [{ shape: 'sphere', position: [2, 1, 0], rotation: [0, 90, 0], scale: 2 }] });
  assert.ok(b.fragment.includes('uniform float iLive;') && b.fragment.includes('placeObjects();'));
  const strip = (f) => f.replace(/[-\d.]+/g, '#');
  assert.equal(strip(a.fragment), strip(b.fragment), 'only numbers differ, so live values can stand in');
  assert.deepEqual([...b.live.pos], [2, 1, 0, 2]);
  assert.deepEqual([...b.live.cam.slice(0, 3)], [3, 2, 9]);
  assert.equal(b.live.rot.length, 9);
});

test('scene view: a point projects where the camera ray through it points', () => {
  const camera = { position: [1, 2, 8], target: [0, 1, 0], fov: 50 };
  const scene = normalize({ camera }).scene;
  const [x, y] = project(camera, [0.5, 1.5, -2], 800, 600);
  const uv = [(x - 400) / 600, (300 - y) / 600];
  const { ro, rd } = cameraRay(scene, [0, 0, 1], uv);
  const to = [0.5 - ro[0], 1.5 - ro[1], -2 - ro[2]];
  const l = Math.hypot(...to);
  assert.ok(Math.abs(to[0] / l - rd[0]) + Math.abs(to[1] / l - rd[1]) + Math.abs(to[2] / l - rd[2]) < 1e-6);
  assert.equal(project(camera, [1, 2, 20], 800, 600), null);
});

test('every shape normalizes cleanly and parted shapes colour their second part', () => {
  for (const shape of Object.keys(SHAPES)) {
    const { problems } = normalize({ objects: [{ shape }] });
    assert.deepEqual(problems, [], shape);
    assert.ok(compile({ objects: [{ shape }] }).fragment.includes('vec2 map('), shape);
  }
  const f = compile({ objects: [{ shape: 'tree', material: { color: '#00ff00', color2: '#804020' } }] }).fragment;
  assert.ok(f.includes('sdTree(') && /col = mix\(col, vec3\([^)]*\), sdTree\([^;]*\)\.y\);/.test(f));
});

console.log('\n' + passed + ' passed');
