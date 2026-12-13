// Scenes in the spirit of Bryce: a sky with haze and clouds, a sun, ground and water that reach the horizon, and
// shapes with materials, drawn by ray marching. A scene is plain JSON (the Scene tab, scene-presets.js); compile()
// turns it into the GLSL that goes in the editors, so the shader can still be read and changed by hand.
//
// Everything a scene can say, with its defaults, is in DEFAULTS / SHAPES / PATTERNS below; normalize() fills in the
// defaults, clamps numbers and lists what it couldn't use. Every number that reaches the GLSL goes through num().

export const SHAPES = {
  sphere: { radius: 1 },
  box: { size: [1, 1, 1], round: 0 },
  torus: { radius: 1, thickness: 0.25 },
  cylinder: { radius: 0.5, height: 2 },
  cone: { radius: 0.6, height: 1.5 },
  pyramid: { size: 1, height: 1 },
  octahedron: { radius: 1 },
  terrain: { size: 8, height: 3, roughness: 0.5, seed: 1 },
  mesh: { size: 2 },
  mandelbulb: { size: 2.4, power: 8, iterations: 8 },
  menger: { size: 2, iterations: 4 },
  sierpinski: { size: 2, iterations: 8 },
  // Building blocks. Shapes from arch on stand on their base (y = 0 is the ground under them).
  capsule: { radius: 0.5, height: 2 },
  ellipsoid: { size: [2, 1, 1.4] },
  tube: { radius: 1, thickness: 0.15, height: 2 },
  arch: { size: [4, 4, 1], thickness: 0.6 },
  stairs: { size: [3, 2, 4], count: 8 },
  dome: { radius: 4, thickness: 0.2 },
  column: { radius: 0.4, height: 4, count: 12 },
  spire: { radius: 1, height: 8, twist: 90 },
  // Scenery, with two parts: color for the main part, color2 for the other (trunk, stem, heart, tips).
  tree: { height: 4, radius: 1.4, seed: 1 },
  pine: { height: 5, radius: 1.2 },
  rock: { size: 1.5, seed: 1 },
  crystals: { size: 1.5, count: 7, seed: 1 },
  flower: { radius: 1, count: 10, open: 0.5 },
  mushroom: { height: 1.5, radius: 0.9 },
  hooded: { height: 2.4, radius: 0.6 },
};

// Shapes whose GLSL returns vec2(distance, part): part 1 takes color2 (see SHAPES).
const PARTED = ['hooded', 'tree', 'pine', 'crystals', 'flower', 'mushroom', 'column'];

export const PATTERNS = ['solid', 'stripes', 'spiral', 'checker', 'marble', 'clouds', 'noise', 'rings', 'altitude', 'ice', 'snow', 'stone', 'vortex', 'flowers'];

// How an object joins those before it in the list: add (the usual), smooth (melts into them by blend), cut (carves itself
// out of them: windows, doors, notches; draws nothing itself), intersect (keeps only where it overlaps them).
export const OPS = ['add', 'smooth', 'cut', 'intersect'];

// Flat (2D) fractals: a scene with flat.type set draws one of these across the whole picture instead of the 3D world.
export const FLAT_TYPES = ['mandelbrot', 'julia', 'burning-ship', 'tricorn', 'newton'];
const FLAT = { type: 'none', center: [-0.5, 0], zoom: 1, iterations: 200, julia: [-0.8, 0.156], power: 2,
  inside: '#000000', color1: '#0a1a4a', color2: '#ffb040', color3: '#ffffff', bands: 1, speed: 0 };

// Terrain styles: mountains (ridged peaks), plateau (flat top, steep sides), coast (cliffs along x, land behind −z, open
// in front: put water in front), dunes (rolling ridges), hills (soft and low).
export const TERRAIN_STYLES = ['mountains', 'plateau', 'coast', 'dunes', 'hills'];

// How many meshes a scene can draw at once (each is a 3D texture, iVolume0..3; WebGL 2 only).
export const MAX_MESHES = 4;

const MATERIAL = { color: '#c0c0c0', color2: '#404040', pattern: 'solid', scale: 1, reflect: 0, shine: 32, glow: 0, bump: 0, glass: 0, ior: 1.45, iridescent: 0 };

// How the finished picture is developed: soft (gentle roll-off), filmic (modern, ACES), vivid (retro, clipped and
// saturated like 90s renderers), flat (no tone curve).
export const LOOK_STYLES = ['soft', 'filmic', 'vivid', 'flat'];

export const DEFAULTS = {
  camera: { position: [0, 1.6, 8], target: [0, 1, 0], fov: 50 },
  sky: {
    top: '#4a3d8f', horizon: '#f0a0b0', glow: '#fff0d0',
    clouds: { amount: 0.5, scale: 1, color: '#ffd8e8', shade: '#8a5a9a' },
    curve: 0.5,
    stars: { amount: 0, color: '#ffffff' },
    rainbow: { strength: 0, size: 42 },
  },
  sun: { azimuth: 30, elevation: 15, color: '#fff2d8', size: 1, strength: 1.2 },
  haze: { density: 0.02, color: '' },
  ground: { enabled: true, height: 0, material: { ...MATERIAL, color: '#806a70', pattern: 'noise', color2: '#5a4a50', scale: 0.5 } },
  water: { enabled: false, height: 0, color: '#3a3050', reflect: 0.7, waves: 0.3, speed: 1 },
  objects: [],
  quality: { steps: 120, bounces: 2, shadows: true, distance: 100 },
  look: { style: 'soft', exposure: 1, saturation: 1, contrast: 1, bloom: 0, vignette: 0, grain: 0, posterize: 0, scanlines: 0 },
};

const MAX_OBJECTS = 40;

function hexColor(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}

function number(value, fallback, min, max) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function vec3(value, fallback, limit = 1000) {
  return Array.isArray(value) && value.length === 3 ? value.map((v, i) => number(v, fallback[i], -limit, limit)) : fallback.slice();
}

function material(m, fallback, where, problems) {
  m = m && typeof m === 'object' ? m : {};
  const pattern = PATTERNS.includes(m.pattern) ? m.pattern : fallback.pattern;
  if (m.pattern !== undefined && !PATTERNS.includes(m.pattern)) problems.push(where + ': no pattern "' + m.pattern + '" (' + PATTERNS.join(', ') + ').');
  return {
    color: hexColor(m.color, fallback.color),
    color2: hexColor(m.color2, fallback.color2),
    pattern,
    scale: number(m.scale, fallback.scale, 0.01, 100),
    reflect: number(m.reflect, fallback.reflect, 0, 1),
    shine: number(m.shine, fallback.shine, 1, 256),
    glow: number(m.glow, fallback.glow, 0, 1),
    bump: number(m.bump, fallback.bump, 0, 1),
    glass: number(m.glass, fallback.glass ?? 0, 0, 1),
    ior: number(m.ior, fallback.ior ?? 1.45, 1, 2.5),
    iridescent: number(m.iridescent, fallback.iridescent ?? 0, 0, 1),
  };
}

// The scene with every default filled in and every number in range. problems = what was left out, and why.
export function normalize(input) {
  const problems = [];
  const s = input && typeof input === 'object' ? input : {};
  const d = DEFAULTS;
  const cam = s.camera || {};
  const sky = s.sky || {};
  const clouds = sky.clouds || {};
  const sun = s.sun || {};
  const haze = s.haze || {};
  const ground = s.ground || {};
  const water = s.water || {};
  const q = s.quality || {};
  const stars = sky.stars || {};
  const bow = sky.rainbow || {};
  const look = s.look || {};
  if (look.style !== undefined && !LOOK_STYLES.includes(look.style)) problems.push('look: no style "' + look.style + '" (' + LOOK_STYLES.join(', ') + ').');

  const scene = {
    camera: { position: vec3(cam.position, d.camera.position), target: vec3(cam.target, d.camera.target), fov: number(cam.fov, d.camera.fov, 10, 120) },
    sky: {
      top: hexColor(sky.top, d.sky.top),
      horizon: hexColor(sky.horizon, d.sky.horizon),
      glow: hexColor(sky.glow, d.sky.glow),
      clouds: {
        amount: number(clouds.amount, d.sky.clouds.amount, 0, 1),
        scale: number(clouds.scale, d.sky.clouds.scale, 0.1, 10),
        color: hexColor(clouds.color, d.sky.clouds.color),
        shade: hexColor(clouds.shade, d.sky.clouds.shade),
      },
      curve: number(sky.curve, d.sky.curve, 0.05, 4),
      stars: { amount: number(stars.amount, 0, 0, 1), color: hexColor(stars.color, d.sky.stars.color) },
      rainbow: { strength: number(bow.strength, 0, 0, 1), size: number(bow.size, d.sky.rainbow.size, 5, 80) },
    },
    sun: {
      azimuth: number(sun.azimuth, d.sun.azimuth, -360, 360),
      elevation: number(sun.elevation, d.sun.elevation, -10, 90),
      color: hexColor(sun.color, d.sun.color),
      size: number(sun.size, d.sun.size, 0, 10),
      strength: number(sun.strength, d.sun.strength, 0, 4),
    },
    haze: { density: number(haze.density, d.haze.density, 0, 1), color: hexColor(haze.color, '') },
    ground: {
      enabled: ground.enabled === undefined ? d.ground.enabled : !!ground.enabled,
      height: number(ground.height, d.ground.height, -100, 100),
      material: material(ground.material, d.ground.material, 'ground', problems),
    },
    water: {
      enabled: !!(water.enabled ?? d.water.enabled),
      height: number(water.height, d.water.height, -100, 100),
      color: hexColor(water.color, d.water.color),
      reflect: number(water.reflect, d.water.reflect, 0, 1),
      waves: number(water.waves, d.water.waves, 0, 2),
      speed: number(water.speed, d.water.speed, 0, 10),
    },
    objects: [],
    quality: {
      steps: Math.round(number(q.steps, d.quality.steps, 16, 400)),
      bounces: Math.round(number(q.bounces, d.quality.bounces, 1, 4)),
      shadows: q.shadows === undefined ? true : !!q.shadows,
      distance: number(q.distance, d.quality.distance, 5, 1000),
    },
    look: {
      style: LOOK_STYLES.includes(look.style) ? look.style : d.look.style,
      exposure: number(look.exposure, 1, 0.1, 4),
      saturation: number(look.saturation, 1, 0, 3),
      contrast: number(look.contrast, 1, 0.3, 2.5),
      bloom: number(look.bloom, 0, 0, 2),
      vignette: number(look.vignette, 0, 0, 1),
      grain: number(look.grain, 0, 0, 1),
      posterize: Math.round(number(look.posterize, 0, 0, 64)),
      scanlines: number(look.scanlines, 0, 0, 1),
    },
  };

  const f = s.flat && typeof s.flat === 'object' ? s.flat : null;
  if (f && f.type !== undefined && f.type !== 'none' && !FLAT_TYPES.includes(f.type)) problems.push('flat: no fractal "' + f.type + '" (' + FLAT_TYPES.join(', ') + ').');
  const vec2 = (v, d) => (Array.isArray(v) && v.length === 2 ? v.map((x, i) => number(x, d[i], -10, 10)) : d.slice());
  const flatType = f && FLAT_TYPES.includes(f.type) ? f.type : 'none';
  scene.flat = {
    type: flatType,
    center: vec2(f && f.center, flatType === 'julia' ? [0, 0] : FLAT.center),
    zoom: number(f && f.zoom, FLAT.zoom, 0.1, 100000),
    iterations: Math.round(number(f && f.iterations, FLAT.iterations, 8, 2000)),
    julia: vec2(f && f.julia, FLAT.julia),
    power: Math.round(number(f && f.power, FLAT.power, 2, 8)),
    inside: hexColor(f && f.inside, FLAT.inside),
    color1: hexColor(f && f.color1, FLAT.color1),
    color2: hexColor(f && f.color2, FLAT.color2),
    color3: hexColor(f && f.color3, FLAT.color3),
    bands: number(f && f.bands, FLAT.bands, 0.1, 50),
    speed: number(f && f.speed, FLAT.speed, -10, 10),
  };

  const objects = Array.isArray(s.objects) ? s.objects : [];
  if (objects.length > MAX_OBJECTS) problems.push('Only the first ' + MAX_OBJECTS + ' objects are drawn.');
  objects.slice(0, MAX_OBJECTS).forEach((o, i) => {
    const where = 'object ' + (i + 1) + (o && o.name ? ' (' + o.name + ')' : '');
    if (!o || !SHAPES[o.shape]) {
      problems.push(where + ': no shape "' + (o && o.shape) + '" (' + Object.keys(SHAPES).join(', ') + ').');
      return;
    }
    const shape = SHAPES[o.shape];
    const params = {};
    for (const [key, def] of Object.entries(shape)) {
      const low = key === 'round' || key === 'seed' || key === 'open' ? 0 : key === 'power' ? 2 : key === 'iterations' || key === 'count' ? 1 : key === 'twist' ? -1080 : 0.001;
      const high = key === 'roughness' ? 0.9 : key === 'seed' ? 1000 : key === 'iterations' ? 12 : key === 'power' ? 16 : key === 'count' ? 32 : key === 'open' ? 1 : key === 'twist' ? 1080 : 100;
      params[key] = Array.isArray(def) ? vec3(o[key], def, 100).map((v) => Math.max(0.001, v)) : number(o[key], def, low, high);
    }
    if (o.op !== undefined && !OPS.includes(o.op)) problems.push(where + ': no op "' + o.op + '" (' + OPS.join(', ') + ').');
    if (o.shape === 'terrain' && o.style !== undefined && !TERRAIN_STYLES.includes(o.style)) problems.push(where + ': no terrain style "' + o.style + '" (' + TERRAIN_STYLES.join(', ') + ').');
    const rep = o.repeat && typeof o.repeat === 'object' ? o.repeat : null;
    const ring = o.ring && typeof o.ring === 'object' ? o.ring : {};
    scene.objects.push({
      name: typeof o.name === 'string' ? o.name.slice(0, 60) : '',
      shape: o.shape,
      params,
      style: o.shape === 'terrain' && TERRAIN_STYLES.includes(o.style) ? o.style : 'mountains',
      op: OPS.includes(o.op) ? o.op : 'add',
      blend: number(o.blend, 0.3, 0, 5),
      repeat: {
        count: vec3(rep && rep.count, [1, 1, 1], 64).map((v) => Math.max(1, Math.round(v))),
        spacing: vec3(rep && rep.spacing, [1, 1, 1], 100).map((v) => Math.max(0.01, v)),
      },
      ring: { count: Math.round(number(ring.count, 1, 1, 64)), radius: number(ring.radius, 2, 0, 100) },
      mesh: o.shape === 'mesh' && typeof o.mesh === 'string' ? o.mesh.slice(0, 120) : '',
      position: vec3(o.position, [0, 1, 0]),
      rotation: vec3(o.rotation, [0, 0, 0], 3600),
      scale: number(o.scale, 1, 0.001, 100),
      spin: number(o.spin, 0, -720, 720),
      material: material(o.material, MATERIAL, where, problems),
    });
  });
  return { scene, problems };
}

// A number as a GLSL float literal: always a decimal point, never an exponent.
export function num(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0.0';
  let s = (Math.round(v * 10000) / 10000).toFixed(4).replace(/0+$/, '');
  if (s.endsWith('.')) s += '0';
  return s === '-0.0' ? '0.0' : s;
}

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  // sRGB → linear, so lighting adds up the way light does; the shader goes back to sRGB at the end.
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2));
  return 'vec3(' + c.map(num).join(', ') + ')';
}

const v3 = (a) => 'vec3(' + a.map(num).join(', ') + ')';

// The inverse of the object's rotation (X, then Y, then Z, in degrees) as a GLSL mat3: world → object space.
function rotationRows([ax, ay, az]) {
  const [x, y, z] = [ax, ay, az].map((deg) => (deg * Math.PI) / 180);
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  const rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
  const ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
  const rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  const mul = (a, b) => a.map((row) => [0, 1, 2].map((c) => row[0] * b[0][c] + row[1] * b[1][c] + row[2] * b[2][c]));
  return mul(rz, mul(ry, rx));
}

// The inverse of a rotation is its transpose; GLSL's mat3() takes columns, so the columns of rᵀ are r's rows.
function inverseRotation(rotation) {
  return 'mat3(' + rotationRows(rotation).flat().map(num).join(', ') + ')';
}

// The uniforms that move things without building the shader again (the editor's drags, the camera, the gizmo):
// iLive = 1 switches the shader from its own numbers to these. Matrices in the order WebGL takes them.
export function liveValues(scene) {
  const { camera, objects } = scene;
  const pos = new Float32Array(Math.max(1, objects.length) * 4);
  const rot = new Float32Array(Math.max(1, objects.length) * 9);
  objects.forEach((o, i) => {
    pos.set([...o.position, o.scale], i * 4);
    rot.set(rotationRows(o.rotation).flat(), i * 9);
  });
  return { cam: new Float32Array([...camera.position, ...camera.target]), focal: 1 / Math.tan((camera.fov * Math.PI) / 360), pos, rot };
}

function local(o, i) {
  const move = '(p - oPos[' + i + '])';
  const spun = o.spin ? 'rotY(' + num((-o.spin * Math.PI) / 180) + ' * iTime) * ' + move : move;
  const turned = 'oRot[' + i + '] * (' + spun + ')';
  let q = '(' + turned + ') / oScale[' + i + ']';
  if (o.ring.count > 1) q = 'repeatRing(' + q + ', ' + num(o.ring.count) + ', ' + num(o.ring.radius) + ')';
  if (o.repeat.count.some((n) => n > 1)) q = 'repeatGrid(' + q + ', ' + v3(o.repeat.spacing) + ', ' + v3(o.repeat.count) + ')';
  return q;
}

function distance(o, i) {
  return '(' + shapeCall(o) + ') * oScale[' + i + ']';
}

// The GLSL distance call for an object's shape (q = its local point).
function shapeCall(o) {
  const p = o.params;
  return {
    sphere: () => 'length(q) - ' + num(p.radius),
    box: () => 'sdBox(q, ' + v3(p.size.map((v) => v / 2)) + ', ' + num(p.round) + ')',
    torus: () => 'sdTorus(q, ' + num(p.radius) + ', ' + num(p.thickness) + ')',
    cylinder: () => 'sdCylinder(q, ' + num(p.radius) + ', ' + num(p.height / 2) + ')',
    cone: () => 'sdCone(q, ' + num(p.height / 2) + ', ' + num(p.radius) + ')',
    pyramid: () => 'sdPyramid(q / ' + num(p.size) + ', ' + num(p.height / p.size) + ') * ' + num(p.size),
    octahedron: () => 'sdOctahedron(q, ' + num(p.radius) + ')',
    terrain: () => 'sdTerrain(q, ' + [p.size, p.height, p.roughness, p.seed, TERRAIN_STYLES.indexOf(o.style)].map(num).join(', ') + ')',
    mandelbulb: () => 'sdMandelbulb(q / ' + num(p.size / 2.3) + ', ' + num(p.power) + ', ' + num(Math.round(p.iterations)) + ') * ' + num(p.size / 2.3),
    menger: () => 'sdMenger(q / ' + num(p.size / 2) + ', ' + num(Math.round(p.iterations)) + ') * ' + num(p.size / 2),
    sierpinski: () => 'sdSierpinski(q / ' + num(p.size / 2) + ', ' + num(Math.round(p.iterations)) + ') * ' + num(p.size / 2),
    capsule: () => 'sdCapsule(q, ' + num(p.radius) + ', ' + num(Math.max(0, p.height / 2 - p.radius)) + ')',
    ellipsoid: () => 'sdEllipsoid(q, ' + v3(p.size.map((v) => v / 2)) + ')',
    tube: () => 'sdTube(q, ' + [p.radius, p.thickness, p.height / 2].map(num).join(', ') + ')',
    arch: () => 'sdArch(q, ' + v3(p.size) + ', ' + num(p.thickness) + ')',
    stairs: () => 'sdStairs(q, ' + v3(p.size) + ', ' + num(Math.round(p.count)) + ')',
    dome: () => 'sdDome(q, ' + num(p.radius) + ', ' + num(p.thickness) + ')',
    column: () => 'sdColumn(q, ' + [p.radius, p.height, Math.round(p.count)].map(num).join(', ') + ').x',
    spire: () => 'sdSpire(q, ' + [p.radius, p.height, (p.twist * Math.PI) / 180].map(num).join(', ') + ')',
    tree: () => 'sdTree(q, ' + [p.height, p.radius, p.seed].map(num).join(', ') + ').x',
    pine: () => 'sdPine(q, ' + [p.height, p.radius].map(num).join(', ') + ').x',
    rock: () => 'sdRock(q, ' + [p.size, p.seed].map(num).join(', ') + ')',
    crystals: () => 'sdCrystals(q, ' + [p.size, Math.round(p.count), p.seed].map(num).join(', ') + ').x',
    flower: () => 'sdFlower(q, ' + [p.radius, Math.round(p.count), p.open].map(num).join(', ') + ').x',
    hooded: () => 'sdHooded(q, ' + [p.height, p.radius].map(num).join(', ') + ').x',
    mushroom: () => 'sdMushroom(q, ' + [p.height, p.radius].map(num).join(', ') + ').x',
    mesh: () => (o.volume >= 0 ? 'sdMesh(iVolume' + o.volume + ', q / ' + num(p.size / 2) + ') * ' + num(p.size / 2) : 'sdBox(q, ' + v3([p.size / 2, p.size / 2, p.size / 2]) + ', 0.0)'),
  }[o.shape]();
}

// How an object's distance d joins best (the objects before it): see OPS.
function join(o, i) {
  switch (o.op) {
    case 'smooth': return 'float m = smin(best.x, d, ' + num(Math.max(0.001, o.blend)) + '); if (d < best.x) best.y = ' + num(i) + '; best.x = m;';
    case 'cut': return 'best.x = max(best.x, -d);';
    case 'intersect': return 'best.x = max(best.x, d);';
    default: return 'if (d < best.x) best = vec2(d, ' + num(i) + ');';
  }
}

function pattern(m, height) {
  const s = num(m.scale);
  const c1 = rgb(m.color);
  const c2 = rgb(m.color2);
  const mix = (t) => 'mix(' + c1 + ', ' + c2 + ', ' + t + ')';
  switch (m.pattern) {
    case 'stripes': return mix('step(0.5, fract(q.y * ' + s + '))');
    case 'spiral': return mix('step(0.5, fract(q.y * ' + s + ' + atan(q.z, q.x) * 0.15915))');
    case 'checker': return mix('mod(floor(q.x * ' + s + ') + floor(q.y * ' + s + ' + 0.001) + floor(q.z * ' + s + '), 2.0)');
    case 'marble': return mix('pow(0.5 + 0.5 * sin(q.x * ' + s + ' * 3.0 + fbm(q * ' + s + ') * 6.0), 0.7)');
    case 'clouds': return mix('smoothstep(0.3, 0.7, fbm(q * ' + s + '))');
    case 'noise': return mix('noise(q * ' + s + ' * 4.0)');
    case 'altitude': return 'altitude(q.y / ' + num(height) + ', n.y, ' + c1 + ', ' + c2 + ', q * ' + s + ')';
    case 'ice': return 'iceColor(q * ' + s + ', n, ' + c1 + ', ' + c2 + ')';
    case 'snow': return 'snowColor(q * ' + s + ', n, ' + c1 + ', ' + c2 + ')';
    case 'stone': return 'stoneColor(q * ' + s + ', ' + c1 + ', ' + c2 + ')';
    case 'vortex': return 'vortexColor(q, ' + s + ', ' + c1 + ', ' + c2 + ')';
    case 'flowers': return 'flowerBed(q, ' + s + ', ' + c1 + ', ' + c2 + ')';
    case 'rings': return mix('step(0.5, fract(length(q.xz) * ' + s + ' * 4.0 + fbm(q * ' + s + ') * 0.6))');
    default: return c1;
  }
}

// For a parted shape: the GLSL for which part q is on (0 = color, 1 = color2), the same call as its distance.
function partOf(o) {
  return PARTED.includes(o.shape) ? shapeCall(o).replace(/\.x$/, '.y') : '';
}

function materialBranch(m, q, height = 2, part = '') {
  const lines = ['vec3 q = ' + q + ';', 'col = ' + pattern(m, height) + ';',
    ...(part ? ['col = mix(col, ' + rgb(m.color2) + ', ' + part + ');'] : []), 'props = vec4(' + [m.reflect, m.shine, m.glow, 1].map(num).join(', ') + ');'];
  if (m.glass > 0) lines.push('mGlass = ' + num(m.glass) + '; mIor = ' + num(m.ior) + ';');
  if (m.iridescent > 0) lines.push('mIri = ' + num(m.iridescent) + ';');
  if (m.bump > 0) lines.push('n = normalize(n + ' + num(m.bump * 0.6) + ' * bumpAt(q * ' + num(m.scale * 4) + '));');
  return lines.join('\n    ');
}

const COMMON = `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
                 mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
                 mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return v;
}

vec3 bumpAt(vec3 p) {
  float e = 0.05;
  float c = noise(p);
  return vec3(noise(p + vec3(e, 0.0, 0.0)) - c, noise(p + vec3(0.0, e, 0.0)) - c, noise(p + vec3(0.0, 0.0, e)) - c) / e * 0.1;
}

mat3 rotY(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}

float sdBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float sdTorus(vec3 p, float R, float r) {
  return length(vec2(length(p.xz) - R, p.y)) - r;
}

float sdCylinder(vec3 p, float r, float h) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdCone(vec3 p, float h, float r) {
  vec2 q = vec2(length(p.xz), p.y);
  vec2 k1 = vec2(0.0, h);
  vec2 k2 = vec2(-r, 2.0 * h);
  vec2 ca = vec2(q.x - min(q.x, q.y < 0.0 ? r : 0.0), abs(q.y) - h);
  vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}

float sdPyramid(vec3 p, float h) {
  float m2 = h * h + 0.25;
  p.xz = abs(p.xz);
  p.xz = (p.z > p.x) ? p.zx : p.xz;
  p.xz -= 0.5;
  vec3 q = vec3(p.z, h * p.y - 0.5 * p.x, h * p.x + 0.5 * p.y);
  float s = max(-q.x, 0.0);
  float t = clamp((q.y - 0.5 * p.z) / (m2 + 0.25), 0.0, 1.0);
  float a = m2 * (q.x + s) * (q.x + s) + q.y * q.y;
  float b = m2 * (q.x + 0.5 * t) * (q.x + 0.5 * t) + (q.y - m2 * t) * (q.y - m2 * t);
  float d2 = min(q.y, -q.x * m2 - q.y * 0.5) > 0.0 ? 0.0 : min(a, b);
  return sqrt((d2 + q.z * q.z) / m2) * sign(max(q.z, -p.y));
}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

// Fractals, each about 2 units wide at size 1: a Mandelbulb, a Menger sponge and a Sierpinski tetrahedron.
float sdMandelbulb(vec3 p, float power, float iters) {
  float bound = length(p) - 1.25;
  if (bound > 0.1) return bound;
  vec3 z = p;
  float dr = 1.0;
  float r = length(z);
  for (int i = 0; i < 12; i++) {
    if (float(i) >= iters || r > 2.0) break;
    r = max(r, 1e-6);
    float theta = acos(clamp(z.y / r, -1.0, 1.0)) * power;
    float phi = atan(z.z, z.x) * power;
    dr = pow(r, power - 1.0) * power * dr + 1.0;
    z = pow(r, power) * vec3(sin(theta) * cos(phi), cos(theta), sin(theta) * sin(phi)) + p;
    r = length(z);
  }
  return 0.5 * log(max(r, 1e-6)) * r / dr;
}

float sdMenger(vec3 p, float iters) {
  float d = sdBox(p, vec3(1.0), 0.0);
  float s = 1.0;
  for (int m = 0; m < 12; m++) {
    if (float(m) >= iters) break;
    vec3 a = mod(p * s, 2.0) - 1.0;
    s *= 3.0;
    vec3 r = abs(1.0 - 3.0 * abs(a));
    float c = (min(max(r.x, r.y), min(max(r.y, r.z), max(r.z, r.x))) - 1.0) / s;
    d = max(d, c);
  }
  return d;
}

float sdSierpinski(vec3 z, float iters) {
  float bound = length(z) - 1.8;
  if (bound > 0.1) return bound;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= iters) break;
    if (z.x + z.y < 0.0) z.xy = -z.yx;
    if (z.x + z.z < 0.0) z.xz = -z.zx;
    if (z.y + z.z < 0.0) z.zy = -z.yz;
    z = z * 2.0 - vec3(1.0);
  }
  return (length(z) - 1.5) * pow(2.0, -iters);
}

// Repeats: a grid of count copies spacing apart, centred (limited repetition), and count copies around Y at radius.
vec3 repeatGrid(vec3 q, vec3 s, vec3 n) {
  vec3 r = q + s * (n - 1.0) * 0.5;
  return r - s * clamp(floor(r / s + 0.5), vec3(0.0), n - 1.0);
}

vec3 repeatRing(vec3 q, float n, float radius) {
  float sector = 6.2831853 / n;
  float a = atan(q.z, q.x);
  a = mod(a + sector * 0.5, sector) - sector * 0.5;
  float r = length(q.xz);
  return vec3(r * cos(a) - radius, q.y, r * sin(a));
}

// Joining shapes: a smooth minimum blends two distances over k.
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// Building blocks and scenery (see SHAPES). The scenery ones return vec2(distance, part).
mat2 rot2(float a) { float c = cos(a); float s = sin(a); return mat2(c, s, -s, c); }

float sdCapsule(vec3 p, float r, float h) {
  p.y -= clamp(p.y, -h, h);
  return length(p) - r;
}

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}

float sdTube(vec3 p, float r, float t, float h) {
  vec2 d = vec2(abs(length(p.xz) - r) - t * 0.5, abs(p.y) - h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdArch(vec3 p, vec3 s, float t) {
  float outer = sdBox(p - vec3(0.0, s.y * 0.5, 0.0), s * 0.5, 0.0);
  float a = max(s.x * 0.5 - t, 0.01);
  float yc = max(s.y - t - a, 0.0);
  float hole = min(max(abs(p.x) - a, p.y - yc), length(vec2(p.x, p.y - yc)) - a);
  return max(outer, -hole);
}

float sdStairs(vec3 p, vec3 s, float n) {
  float bound = sdBox(p - vec3(0.0, s.y * 0.5, 0.0), s * 0.5, 0.0);
  if (bound > 0.2) return bound;
  float d = 1e5;
  float sh = s.y / n;
  float sd = s.z / n;
  for (int i = 0; i < 32; i++) {
    if (float(i) >= n) break;
    float len = s.z - float(i) * sd;
    d = min(d, sdBox(p - vec3(0.0, (float(i) + 0.5) * sh, -s.z * 0.5 + len * 0.5), vec3(s.x * 0.5, sh * 0.5, len * 0.5), 0.0));
  }
  return d;
}

float sdDome(vec3 p, float r, float t) {
  return max(abs(length(p) - r + t * 0.5) - t * 0.5, -p.y);
}

vec2 sdColumn(vec3 p, float r, float h, float flutes) {
  float a = atan(p.z, p.x);
  float shaft = sdCylinder(p - vec3(0.0, h * 0.5, 0.0), r * (1.0 - 0.06 * (0.5 + 0.5 * cos(a * flutes))), h * 0.5) * 0.85;
  float ends = min(sdBox(p - vec3(0.0, r * 0.25, 0.0), vec3(r * 1.35, r * 0.25, r * 1.35), r * 0.05),
                   sdBox(p - vec3(0.0, h - r * 0.25, 0.0), vec3(r * 1.35, r * 0.25, r * 1.35), r * 0.05));
  return ends < shaft ? vec2(ends, 1.0) : vec2(shaft, 0.0);
}

float sdSpire(vec3 p, float r, float h, float twist) {
  float t = clamp(p.y / h, 0.0, 1.0);
  p.xz = rot2(twist * t) * p.xz;
  float w = r * (1.0 - t * 0.97);
  vec2 q = abs(p.xz);
  float side = max(q.x, q.y) - w;
  float star = (q.x + q.y) * 0.7071 - w * 1.1;
  return max(min(side, star), abs(p.y - h * 0.5) - h * 0.5) * 0.6;
}

vec2 sdTree(vec3 p, float h, float r, float seed) {
  float bound = sdBox(p - vec3(0.0, h * 0.5, 0.0), vec3(r * 1.8, h * 0.5 + r * 0.3, r * 1.8), 0.0);
  if (bound > 0.3) return vec2(bound, 0.0);
  float tr = max(h * 0.05, 0.04);
  float trunk = sdCapsule(p - vec3(0.0, (h - r) * 0.5, 0.0), tr, (h - r) * 0.5);
  vec3 c = vec3(0.0, h - r, 0.0);
  float blob = length(p - c) - r;
  blob = smin(blob, length(p - c - vec3(r * 0.55, -r * 0.3, r * 0.2)) - r * 0.65, r * 0.3);
  blob = smin(blob, length(p - c - vec3(-r * 0.45, -r * 0.25, -r * 0.35)) - r * 0.6, r * 0.3);
  if (blob < r * 0.5) blob += (fbm(p * 2.5 / r + seed * 7.3) - 0.5) * r * 0.45;
  blob *= 0.7;
  return blob < trunk ? vec2(blob, 0.0) : vec2(trunk, 1.0);
}

vec2 sdPine(vec3 p, float h, float r) {
  float bound = sdBox(p - vec3(0.0, h * 0.5, 0.0), vec3(r * 1.1, h * 0.55, r * 1.1), 0.0);
  if (bound > 0.3) return vec2(bound, 0.0);
  float trunk = sdCylinder(p - vec3(0.0, h * 0.15, 0.0), max(r * 0.12, 0.04), h * 0.15);
  float leaves = 1e5;
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float ch = h * (0.5 - f * 0.08);
    float cy = h * 0.2 + f * h * 0.22 + ch * 0.5;
    leaves = min(leaves, sdCone(p - vec3(0.0, cy, 0.0), ch * 0.5, r * (1.0 - f * 0.25)));
  }
  return leaves < trunk ? vec2(leaves, 0.0) : vec2(trunk, 1.0);
}

float sdRock(vec3 p, float s, float seed) {
  float d = sdEllipsoid(p, s * vec3(0.55, 0.38, 0.48));
  if (d > s * 0.4) return d;
  return (d + (fbm(p * 1.8 / s + seed * 3.1) - 0.5) * s * 0.35) * 0.65;
}

vec2 sdCrystals(vec3 p, float s, float n, float seed) {
  float bound = length(p - vec3(0.0, s * 0.4, 0.0)) - s * 1.1;
  if (bound > 0.2) return vec2(bound, 0.0);
  float best = 1e5;
  float part = 0.0;
  for (int i = 0; i < 32; i++) {
    if (float(i) >= n) break;
    float f = float(i) + seed * 13.0;
    float yaw = hash(vec3(f, 1.0, 2.0)) * 6.2831;
    float tilt = i == 0 ? 0.0 : 0.25 + hash(vec3(f, 3.0, 1.0)) * 0.6;
    float len = s * (i == 0 ? 1.0 : 0.45 + hash(vec3(f, 5.0, 7.0)) * 0.5);
    float w = len * 0.16;
    vec3 q = p;
    q.xz = rot2(yaw) * q.xz;
    q.xy = rot2(tilt) * q.xy;
    q.y -= len * 0.5;
    vec3 a = abs(q);
    float prism = max(max(a.x * 0.866 + a.z * 0.5, a.z) - w, a.y - len * 0.5);
    float tip = (a.x * 0.866 + a.z * 0.5 + max(q.y - len * 0.25, 0.0) * 0.6) - w;
    float d = max(prism, tip) * 0.8;
    if (d < best) { best = d; part = step(len * 0.3, q.y); }
  }
  return vec2(best, part);
}

vec2 sdFlower(vec3 p, float r, float n, float open) {
  float bound = length(p) - r * 1.15;
  if (bound > 0.2) return vec2(bound, 0.0);
  float heart = length(p - vec3(0.0, r * 0.18, 0.0)) - r * 0.22;
  float petals = 1e5;
  for (int layer = 0; layer < 2; layer++) {
    float L = float(layer);
    float sector = 6.2831853 / n;
    float a = atan(p.z, p.x) + L * sector * 0.5;
    a = mod(a + sector * 0.5, sector) - sector * 0.5;
    float rr = length(p.xz);
    vec3 q = vec3(rr * cos(a), p.y, rr * sin(a));
    float len = r * (1.0 - L * 0.3);
    float lift = mix(1.2, 0.25, open) + L * 0.35;
    q.xy = rot2(-lift) * q.xy;
    q.x -= len * 0.5;
    petals = min(petals, sdEllipsoid(q, vec3(len * 0.5, len * 0.07, len * 0.2)) * 0.8);
  }
  return petals < heart ? vec2(petals, 0.0) : vec2(heart, 1.0);
}

// A hooded, robed figure (a monk, a statue, a ghost) facing +z, standing on its base; part 1 = the shadow in the hood.
// A flower bed across the local x/z plane: loose drifts of c1 blossoms (varied tints) over c2 grass.
vec3 flowerBed(vec3 q, float s, vec3 bloom, vec3 grass) {
  vec2 p = q.xz * s;
  float drift = smoothstep(0.38, 0.5, fbm(vec3(p * 0.12, 1.7)));
  vec3 g = grass * (0.75 + 0.5 * noise(q * s * 3.0));
  vec3 col = g * (1.0 - 0.25 * drift);
  // Two offset layers of cells, each holding one round five-petal blossom with a pale middle.
  for (int k = 0; k < 2; k++) {
    vec2 c = p * 3.0 + float(k) * vec2(0.5, 0.37);
    vec3 id = vec3(floor(c), 3.1 + float(k));
    float h = hash(id);
    vec2 f = fract(c) - 0.5 - (vec2(hash(id + 1.3), hash(id + 2.7)) - 0.5) * 0.3;
    float r = length(f);
    float petals = 0.26 + 0.07 * cos(5.0 * atan(f.y, f.x) + h * 6.28);
    float w = 0.035;
    float bl = smoothstep(petals + w, petals - w, r) * step(0.1, h) * drift;
    vec3 tint = mix(bloom, vec3(1.0), smoothstep(0.85, 1.0, h) * 0.6) * (0.7 + 0.5 * h);
    tint *= 0.75 + 0.35 * smoothstep(petals, 0.0, r);
    tint = mix(tint, vec3(1.0, 0.9, 0.6), smoothstep(0.07, 0.03, r));
    col = mix(col, tint, bl);
  }
  return col;
}

// A swirling vortex across the local xz plane (a cylinder's flat face): arms of c1 winding into a dark c2 middle.
vec3 vortexColor(vec3 q, float s, vec3 c1, vec3 c2) {
  float r = length(q.xz);
  float a = atan(q.z, q.x);
  float arms = sin(a * 3.0 + log(r + 0.05) * 4.0 - iTime * 1.5 + fbm(q * 0.35) * 1.2);
  float glow = smoothstep(0.6 / s, 6.0 / s, r) * pow(0.5 + 0.5 * arms, 2.5);
  return mix(c2, c1, clamp(glow, 0.0, 1.0)) * (0.04 + 0.7 * glow);
}

vec2 sdHooded(vec3 p, float h, float r) {
  float bound = sdBox(p - vec3(0.0, h * 0.5, 0.0), vec3(r * 1.3, h * 0.55, r * 1.3), 0.0);
  if (bound > 0.3) return vec2(bound, 0.0);
  float wob = sin(atan(p.z, p.x) * 9.0) * r * 0.03 * (1.0 - p.y / h);
  float robe = sdCone(p - vec3(0.0, h * 0.38, 0.0), h * 0.38, r * 0.8) + wob;
  float shoulders = sdEllipsoid(p - vec3(0.0, h * 0.72, -r * 0.05), vec3(r * 0.55, r * 0.28, r * 0.42));
  float body = smin(robe, shoulders, r * 0.25);
  vec3 c = p - vec3(0.0, h * 0.86, 0.0);
  float hood = sdEllipsoid(c - vec3(0.0, 0.0, -r * 0.05), vec3(r * 0.34, r * 0.5, r * 0.4));
  hood = smin(hood, sdCone(c - vec3(0.0, r * 0.35, -r * 0.2), r * 0.25, r * 0.2), r * 0.12);
  body = smin(body, hood, r * 0.15);
  float face = sdEllipsoid(c - vec3(0.0, -r * 0.05, r * 0.38), vec3(r * 0.26, r * 0.34, r * 0.3));
  body = max(body, -face) * 0.8;
  float inFace = step(length((c - vec3(0.0, -r * 0.05, r * 0.25)) / vec3(r * 0.3, r * 0.38, r * 0.4)), 1.0);
  return vec2(body, inFace);
}

vec2 sdMushroom(vec3 p, float h, float r) {
  float stem = sdCapsule(p - vec3(0.0, h * 0.4, 0.0), r * 0.18, h * 0.4);
  vec3 c = p - vec3(0.0, h * 0.8, 0.0);
  float cap = max(sdEllipsoid(c, vec3(r, r * 0.55, r)), -c.y - r * 0.05);
  return cap < stem ? vec2(cap, 0.0) : vec2(stem, 1.0);
}

// Terrain: ridged noise (mountains) or a shaped mask (the other styles) over a square of half-width size.
float ridged(vec3 q, float rough) {
  float v = 0.0;
  float a = 0.5;
  float total = 0.0;
  for (int i = 0; i < 6; i++) {
    float r = 1.0 - abs(noise(q) * 2.0 - 1.0);
    v += a * r * r;
    total += a;
    q = q * 2.03 + vec3(3.1, 1.7, 5.3);
    a *= rough;
  }
  return v / total;
}

float terrainHeight(vec2 xz, float rough, float seed, float style) {
  vec3 q = vec3(xz * 1.4 + seed * 7.13, seed * 1.7);
  float edge = 1.0 - smoothstep(0.45, 1.0, length(xz));
  if (style < 0.5) return ridged(q, rough) * edge;
  float detail = fbm(q * 2.0);
  if (style < 1.5) {   // plateau
    float m = 1.0 - smoothstep(0.35, 0.8, length(xz) + (detail - 0.5) * 0.5);
    return smoothstep(0.25, 0.45, m) * (0.85 + 0.15 * detail) + (detail - 0.5) * 0.04;
  }
  if (style < 2.5) {   // coast: cliffs along x, land behind
    float side = 1.0 - smoothstep(0.8, 1.0, abs(xz.x));
    float line = -xz.y + (fbm(vec3(xz.x * 3.0 + seed, 0.0, seed)) - 0.5) * 0.5;
    float cliff = smoothstep(-0.05, 0.08, line);
    return (cliff * (0.8 + 0.2 * ridged(q * 0.7, rough)) + (detail - 0.5) * 0.05 * cliff) * side;
  }
  if (style < 3.5) {   // dunes
    float w = xz.x * 5.0 + xz.y * 2.0 + detail * 3.0;
    float ridge = pow(0.5 + 0.5 * sin(w), 2.0);
    return (ridge * 0.7 + detail * 0.3) * edge;
  }
  return fbm(q * 0.8) * edge;   // hills
}

float sdTerrain(vec3 p, float size, float height, float rough, float seed, float style) {
  float box = sdBox(p - vec3(0.0, height * 0.5, 0.0), vec3(size, height * 0.5 + 0.02, size), 0.0);
  if (box > 0.2) return box;
  float h = height * terrainHeight(p.xz / size, rough, seed, style);
  return max(box, (p.y - h) * (style > 0.5 && style < 2.5 ? 0.15 : 0.3));
}

// Ice: a cold tint with darker cracks and glints; snow: settles on surfaces facing up; stone: blocks with mortar.
vec3 iceColor(vec3 q, vec3 n, vec3 a, vec3 b) {
  float crack = smoothstep(0.04, 0.0, abs(noise(q * 3.0) - 0.5)) * 0.7;
  vec3 c = mix(a, b, smoothstep(0.3, 0.8, fbm(q * 1.5)));
  c = mix(c, b * 0.6, crack);
  return c + step(0.997, hash(floor(q * 60.0))) * 1.5;
}

vec3 snowColor(vec3 q, vec3 n, vec3 below, vec3 snow) {
  float cover = smoothstep(0.45, 0.75, n.y + (noise(q * 4.0) - 0.5) * 0.35);
  return mix(below, snow + step(0.998, hash(floor(q * 80.0))) * 1.2, cover);
}

vec3 stoneColor(vec3 q, vec3 a, vec3 b) {
  vec3 s = q * vec3(2.0, 4.0, 2.0);
  s.x += floor(s.y) * 0.5;
  s.z += floor(s.y) * 0.5;
  vec3 f = abs(fract(s) - 0.5);
  float mortar = smoothstep(0.44, 0.48, max(f.y, min(f.x, f.z)));
  return mix(a * (0.8 + 0.4 * hash(floor(s))), b, mortar);
}

// Colour by height and slope: color2 low, color on steep or high ground, snow on high flat ground.
vec3 altitude(float h, float up, vec3 rock, vec3 low, vec3 q) {
  float n = noise(q * 3.0) * 0.15;
  vec3 c = mix(low, rock, clamp(smoothstep(0.3, 0.6, h + n) * 0.6 + smoothstep(0.8, 0.5, up) * 0.7, 0.0, 1.0));
  float snow = smoothstep(0.55, 0.65, h + n) * smoothstep(0.5, 0.75, up);
  return mix(c, vec3(1.0), clamp(snow, 0.0, 1.0));
}
`;

// The vertex shader every scene uses: a quad over the canvas.
export const SCENE_VERTEX = `precision mediump float;
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// Meshes are 3D textures, which only GLSL ES 3.00 (WebGL 2) samples: the same shaders, said in that version.
const SCENE_VERTEX_3 = `#version 300 es
precision mediump float;
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;
const SD_MESH = `
// A baked mesh: distances in a 3D texture over [-1, 1]³. Outside that box, step to the box (the mesh is inside it,
// so that never overshoots); textureLod because a ray-march loop has no screen derivatives to pick a level from.
float sdMesh(highp sampler3D v, vec3 p) {
  vec3 q = clamp(p, -0.97, 0.97);
  float outside = length(p - q);
  return outside > 0.0 ? outside + 0.02 : textureLod(v, q * 0.5 + 0.5, 0.0).r;
}
`;

function toGLSL3({ fragment, pick }, volumes) {
  const declare = volumes.sort().map((i) => 'uniform highp sampler3D iVolume' + i + ';').join('\n');
  const convert = (src) => '#version 300 es\n' + src
    .replace('precision highp float;\n', 'precision highp float;\nout vec4 fragColor;\n' + declare + '\n')
    .replace('\nfloat sdOctahedron', SD_MESH + '\nfloat sdOctahedron')
    .replace(/gl_FragColor/g, 'fragColor');
  return { vertex: SCENE_VERTEX_3, fragment: convert(fragment), pick: convert(pick) };
}

// The scene as a fragment shader.
// Developing the picture: exposure, a tone curve by look.style, then saturation, contrast and the finishing effects.
function lookCode(l) {
  const curve = {
    soft: 'col = col / (1.0 + col * 0.15);',
    filmic: 'col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);',
    vivid: 'col = clamp(col * 1.1, 0.0, 1.0);',
    flat: 'col = clamp(col, 0.0, 1.0);',
  }[l.style];
  const lines = ['  vec3 col = render(ro, rd) * ' + num(l.exposure) + ';', '  ' + curve, '  col = pow(max(col, 0.0), vec3(1.0 / 2.2));'];
  if (l.style === 'vivid') lines.push('  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.25);');
  if (l.saturation !== 1) lines.push('  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, ' + num(l.saturation) + ');');
  if (l.contrast !== 1) lines.push('  col = (col - 0.5) * ' + num(l.contrast) + ' + 0.5;');
  if (l.vignette > 0) lines.push('  col *= 1.0 - ' + num(l.vignette) + ' * smoothstep(0.3, 1.2, length(uv));');
  if (l.scanlines > 0) lines.push('  col *= 1.0 - ' + num(l.scanlines * 0.5) + ' * (0.5 + 0.5 * cos(gl_FragCoord.y * 3.14159));');
  if (l.grain > 0) lines.push('  col += (hash(vec3(gl_FragCoord.xy, fract(iTime) * 100.0)) - 0.5) * ' + num(l.grain * 0.2) + ';');
  if (l.posterize > 0) lines.push('  col = floor(clamp(col, 0.0, 1.0) * ' + num(l.posterize) + ' + hash(vec3(gl_FragCoord.xy, 7.0)) * 0.999) / ' + num(l.posterize) + ';');
  lines.push('  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);', '}', '');
  return lines.join('\n');
}
const PICK = `  vec2 hit = trace(ro, rd);
  float id = hit.y < 0.0 || hit.y > 99.0 ? 0.0 : floor(hit.y + 0.5) + 1.0;
  gl_FragColor = vec4(id / 255.0, 0.0, 0.0, 1.0);
}
`;

// The camera's ray through a point of the picture, as main() works it out: uv = (pixel - size / 2) / height.
// Returns { ro, rd } in world space. The scene editor uses it to move objects with the pointer.
export function cameraRay(scene, orbit, uv) {
  const { position, target, fov } = scene.camera;
  const off = position.map((v, i) => v - target[i]);
  const len = Math.hypot(...off);
  const dist = len * orbit[2];
  const yaw = Math.atan2(off[0], off[2]) - orbit[0];
  const pitch = Math.max(-1.45, Math.min(1.45, Math.asin(off[1] / len) + orbit[1]));
  const ro = [target[0] + dist * Math.sin(yaw) * Math.cos(pitch), target[1] + dist * Math.sin(pitch), target[2] + dist * Math.cos(yaw) * Math.cos(pitch)];
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const fw = norm(target.map((v, i) => v - ro[i]));
  const rt = norm([-fw[2], 0, fw[0]]);   // cross(fw, up)
  const up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]];
  const f = 1 / Math.tan((fov * Math.PI) / 360);
  const rd = norm([0, 1, 2].map((i) => uv[0] * rt[i] + uv[1] * up[i] + f * fw[i]));
  return { ro, rd };
}

// options.meshes: the mesh names the app has baked into volumes, in slot order (iVolume0, 1, …); options.gl2: false
// when the device has no WebGL 2 (meshes are then drawn as boxes).
// A flat fractal across the picture. Drag pans, the wheel zooms (iOrbit), colours run smoothly through color1 → color2
// → color3 by escape time (bands = how many times round, speed = how fast they cycle).
function compileFlat(f) {
  const step = {
    'mandelbrot': 'z = cpow(z) + c;',
    'julia': 'z = cpow(z) + c;',
    'burning-ship': 'z = cpow(abs(z)) + c;',
    'tricorn': 'z = cpow(vec2(z.x, -z.y)) + c;',
  }[f.type];
  const head = `precision highp float;
uniform vec3 iResolution;
uniform float iTime;
uniform vec3 iOrbit;
uniform vec2 iJitter;
`;
  const fragment = `// Made from a scene (the Scene tab): a flat ${f.type} fractal. Building the scene again replaces this text.
// Drag the picture to pan, scroll to zoom, double-click to go back.
${head}
const int ITER = ${f.iterations};

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec2 cpow(vec2 z) {
  vec2 r = z;
  for (int i = 1; i < ${f.power}; i++) r = cmul(r, z);
  return r;
}

vec3 palette(float t) {
  t = fract(t * ${num(f.bands)} * 0.05 + iTime * ${num(f.speed * 0.05)});
  vec3 a = ${rgb(f.color1)};
  vec3 b = ${rgb(f.color2)};
  vec3 c = ${rgb(f.color3)};
  return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy + iJitter - 0.5 * iResolution.xy) / iResolution.y;
  float scale = 2.5 / ${num(f.zoom)} * iOrbit.z;
  vec2 p = ${'vec2(' + f.center.map(num).join(', ') + ')'} + vec2(-iOrbit.x, iOrbit.y) * 0.4 * scale + uv * scale;
  vec3 col = ${rgb(f.inside)};
${f.type === 'newton' ? `  // Newton's method on z^3 - 1: the colour is the root reached, darker the longer it took.
  vec2 z = p;
  float n = 0.0;
  for (int i = 0; i < ITER; i++) {
    vec2 z2 = cmul(z, z);
    vec2 dz = cdiv(cmul(z2, z) - vec2(1.0, 0.0), 3.0 * z2);
    z -= dz;
    n += 1.0;
    if (dot(dz, dz) < 1e-8) break;
  }
  float root = z.x > 0.0 ? 0.0 : (z.y > 0.0 ? 1.0 : 2.0);
  vec3 tint = root < 0.5 ? ${rgb(f.color1)} : (root < 1.5 ? ${rgb(f.color2)} : ${rgb(f.color3)});
  col = tint * (1.0 - clamp(n / 40.0, 0.0, 0.85));` : `  vec2 z = ${f.type === 'julia' ? 'p' : 'vec2(0.0)'};
  vec2 c = ${f.type === 'julia' ? 'vec2(' + f.julia.map(num).join(', ') + ')' : 'p'};
  float n = -1.0;
  for (int i = 0; i < ITER; i++) {
    ${step}
    if (dot(z, z) > 256.0) { n = float(i); break; }
  }
  if (n >= 0.0) {
    float nu = n - log2(log2(dot(z, z)) * 0.5) + 4.0;
    col = palette(nu);
  }`}
  gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}
`;
  const pick = head + 'void main() {\n  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n}\n';
  return { vertex: SCENE_VERTEX, fragment, pick };
}

export function compile(input, options = {}) {
  const { scene, problems } = normalize(input);
  if (scene.flat.type !== 'none') {
    if (scene.objects.length) problems.push('A 2D fractal fills the picture: the objects, sky and ground are not drawn (set flat.type to none for 3D).');
    return { ...compileFlat(scene.flat), problems, scene };
  }
  const { camera, sky, sun, haze, ground, water, objects, quality } = scene;
  const meshes = options.gl2 === false ? [] : options.meshes || [];
  for (const o of objects) {
    if (o.shape !== 'mesh') continue;
    o.volume = meshes.indexOf(o.mesh);
    if (o.volume >= MAX_MESHES) o.volume = -1;
    if (o.volume < 0) {
      problems.push((o.name || 'A mesh') + ': ' + (options.gl2 === false ? 'meshes need WebGL 2, which this device lacks' : o.mesh ? 'no object "' + o.mesh + '" in the bank' : 'choose an object from the bank') + ' (drawn as a box).');
    }
  }
  const volumes = [...new Set(objects.filter((o) => o.volume >= 0).map((o) => o.volume))];
  const az = (sun.azimuth * Math.PI) / 180;
  const el = (sun.elevation * Math.PI) / 180;
  const sunDir = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  const hazeColor = haze.color ? rgb(haze.color) : 'mix(' + rgb(sky.horizon) + ', ' + rgb(sky.glow) + ', 0.5)';

  const map = objects.length
    ? objects.map((o, i) => '  { vec3 q = ' + local(o, i) + ';\n    float d = ' + distance(o, i) + ';\n    ' + join(o, i) + ' }').join('\n')
    : '';
  // Clear glass lets the sun through: the shadow pass leaves glass objects out (a dome doesn't darken what it covers).
  const clear = (o) => o.op !== 'cut' && o.op !== 'intersect' && o.material.glass >= 0.5;
  const shadowMap = objects.some(clear)
    ? objects.map((o, i) => clear(o) ? '' : '  { vec3 q = ' + local(o, i) + ';\n    float d = ' + distance(o, i) + ';\n    ' + join(o, i) + ' }').filter(Boolean).join('\n')
    : null;
  const materials = objects.map((o, i) => '  ' + (i ? 'else ' : '') + 'if (id == ' + i + ') {\n    ' + materialBranch(o.material, local(o, i), o.shape === 'terrain' ? o.params.height : 2, partOf(o)) + '\n  }').join('\n');

  const fragment = `// Made from a scene (the Scene tab). Building the scene again replaces this text.
// Drag the picture to look around, scroll to move closer, double-click to put the camera back.
precision highp float;
uniform vec3 iResolution;
uniform float iTime;
uniform vec3 iOrbit;
uniform vec2 iJitter;   // a sub-pixel offset per sample when a still is rendered (0 while live)
uniform float iSelected; // the scene editor's chosen object + 1 (0 = none): drawn with a warm rim
// While the editor moves things: iLive = 1 and the camera (position, target), its focal length and each object's
// position + scale and rotation come from these instead of the numbers below (so a drag needs no new shader).
uniform float iLive;
uniform vec3 iCam[2];
uniform float iFocal;
uniform vec4 iObjPos[${Math.max(1, objects.length)}];
uniform mat3 iObjRot[${Math.max(1, objects.length)}];
vec3 oPos[${Math.max(1, objects.length)}];
mat3 oRot[${Math.max(1, objects.length)}];
float oScale[${Math.max(1, objects.length)}];

void placeObjects() {
  if (iLive > 0.5) {
${objects.map((o, i) => `    oPos[${i}] = iObjPos[${i}].xyz; oScale[${i}] = iObjPos[${i}].w; oRot[${i}] = iObjRot[${i}];`).join('\n')}
  } else {
${objects.map((o, i) => `    oPos[${i}] = ${v3(o.position)}; oScale[${i}] = ${num(o.scale)}; oRot[${i}] = ${inverseRotation(o.rotation)};`).join('\n')}
  }
}

const int STEPS = ${quality.steps};
const int BOUNCES = ${objects.some((o) => o.material.glass > 0) ? Math.max(quality.bounces + 2, 4) : quality.bounces};
const float FAR = ${num(quality.distance)};
const vec3 SUN = ${v3(sunDir.map((v) => v / Math.hypot(...sunDir)))};
const vec3 SUN_COLOR = ${rgb(sun.color)} * ${num(sun.strength)};
const float GROUND_Y = ${num(ground.height)};
const float WATER_Y = ${num(water.height)};
const float HAZE = ${num(haze.density)};
${COMMON}
// Sky: from the horizon colour up to the top, a bright band of haze at the horizon, the sun and clouds.
vec3 skyColor(vec3 rd, bool withSun) {
  float h = max(rd.y, 0.0);
  vec3 col = mix(${rgb(sky.horizon)}, ${rgb(sky.top)}, pow(h, ${num(sky.curve)}));
  col = mix(col, ${rgb(sky.glow)}, exp(-abs(rd.y) * 14.0) * 0.9);${sky.stars.amount > 0 ? `
  // Stars: a cell per direction, a few lit; they twinkle and fade into the horizon.
  vec3 sc = rd * 220.0;
  vec3 cell = floor(sc);
  float star = step(1.0 - ${num(sky.stars.amount * 0.08)}, hash(cell));
  float sd = length(fract(sc) - 0.5);
  col += ${rgb(sky.stars.color)} * star * smoothstep(0.35, 0.0, sd) * (0.6 + 0.4 * sin(iTime * 3.0 + hash(cell + 3.0) * 30.0)) * smoothstep(0.0, 0.2, rd.y) * 2.0;` : ''}${sky.rainbow.strength > 0 ? `
  // A rainbow: the bow round the point opposite the sun, red outside.
  float bowAngle = degrees(acos(clamp(dot(rd, -SUN), -1.0, 1.0)));
  float bt = (bowAngle - ${num(sky.rainbow.size - 2)}) / 4.0;
  if (bt > 0.0 && bt < 1.0 && rd.y > -0.02) col += clamp(vec3(abs(bt * 6.0 - 3.0) - 1.0, 2.0 - abs(bt * 6.0 - 2.0), 2.0 - abs(bt * 6.0 - 4.0)), 0.0, 1.0).bgr * sin(bt * 3.14159) * ${num(sky.rainbow.strength * 0.7)};` : ''}
  float amount = ${num(sky.clouds.amount)};
  if (amount > 0.0 && rd.y > 0.0) {
    vec2 uv = rd.xz / (rd.y + 0.08) * ${num(0.6 / sky.clouds.scale)} + vec2(iTime * 0.01, 0.0);
    float c = fbm(vec3(uv * vec2(1.0, 2.2), 0.0));
    float cover = smoothstep(1.0 - amount, 1.0 - amount + 0.35, c);
    vec3 cloud = mix(${rgb(sky.clouds.shade)}, ${rgb(sky.clouds.color)}, smoothstep(0.35, 0.85, c));
    col = mix(col, cloud, cover * smoothstep(0.0, 0.12, rd.y));
  }
  float s = max(dot(rd, SUN), 0.0);
  col += SUN_COLOR * pow(s, 8.0) * 0.25;${scene.look.bloom > 0 ? `
  col += SUN_COLOR * (pow(s, 64.0) * 0.8 + pow(s, 600.0) * 2.0) * ${num(scene.look.bloom)};` : ''}
  if (withSun) col += SUN_COLOR * smoothstep(${num(1 - 0.0004 * sun.size * sun.size)}, 1.0, s) * 4.0;
  return col;
}

// The shapes: x = distance to the nearest one, y = which one.
vec2 map(vec3 p) {
  vec2 best = vec2(FAR, -1.0);
${map}
  return best;
}

${shadowMap !== null ? `// map() without clear glass, for shadows.
vec2 mapShadow(vec3 p) {
  vec2 best = vec2(FAR, -1.0);
${shadowMap}
  return best;
}

` : ''}vec3 normalAt(vec3 p) {
  // Wide enough for baked meshes: GPUs blend 3D texture texels in coarse steps, so a tiny step reads noise.
  vec2 e = vec2(${objects.some((o) => o.shape === 'mesh') ? '0.03, -0.03' : '0.0005, -0.0005'});
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}

// What the ray hits: x = how far, y = what (0.. shapes, 100 ground, 101 water, -1 nothing).
vec2 trace(vec3 ro, vec3 rd) {
  vec2 hit = vec2(FAR, -1.0);
  ${ground.enabled ? 'if (rd.y < 0.0 && ro.y > GROUND_Y) { float t = (GROUND_Y - ro.y) / rd.y; if (t < hit.x) hit = vec2(t, 100.0); }' : ''}
  ${water.enabled ? 'if (rd.y < 0.0 && ro.y > WATER_Y) { float t = (WATER_Y - ro.y) / rd.y; if (t < hit.x) hit = vec2(t, 101.0); }' : ''}
  ${objects.length ? `float t = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec2 d = map(ro + rd * t);
    if (d.x < 0.0005 * t + 0.0005) { if (t < hit.x) hit = vec2(t, d.y); break; }
    t += d.x;
    if (t > hit.x) break;
  }` : ''}
  return hit;
}

float shadow(vec3 ro, vec3 rd) {
  ${objects.length && quality.shadows ? `float res = 1.0;
  float t = 0.02;
  for (int i = 0; i < 48; i++) {
    float h = ${shadowMap !== null ? 'mapShadow' : 'map'}(ro + rd * t).x;
    res = min(res, 10.0 * h / t);
    t += clamp(h, 0.02, 0.5);
    if (res < 0.01 || t > 30.0) break;
  }
  return clamp(res, 0.0, 1.0);` : 'return 1.0;'}
}

// Set by material(): how much light passes through (glass), its index of refraction, and the rainbow sheen.
float mGlass;
float mIor;
float mIri;

// The surface at p: its colour and props = (reflect, shine, glow, specular). May bend n for bumps.
void material(int id, vec3 p, inout vec3 n, out vec3 col, out vec4 props) {
  col = vec3(0.5);
  mGlass = 0.0;
  mIor = 1.45;
  mIri = 0.0;
  props = vec4(0.0, 16.0, 0.0, 1.0);
${materials}
  ${materials ? 'else ' : ''}if (id == 100) {
    ${materialBranch(ground.material, 'p')}
  }
}

vec3 waterNormal(vec3 p) {
  float w = ${num(water.waves)};
  float t = iTime * ${num(water.speed * 0.4)};
  vec2 e = vec2(0.02, 0.0);
  vec3 q = vec3(p.x * 1.6, t, p.z * 1.6);
  float h = fbm(q);
  float hx = fbm(q + e.xyy);
  float hz = fbm(q + e.yyx);
  return normalize(vec3(-(hx - h) * w * 30.0, 1.0, -(hz - h) * w * 30.0));
}

// From inside a glass shape at p going along rd: where the ray leaves it (marching the distance inside).
vec3 exitGlass(vec3 p, vec3 rd) {
  float t = 0.01;
  for (int i = 0; i < 96; i++) {
    float d = map(p + rd * t).x;
    if (d > 0.0) break;
    t += max(-d, 0.02 + t * 0.002);
  }
  return p + rd * t;
}

vec3 render(vec3 ro, vec3 rd) {
  vec3 col = vec3(0.0);
  vec3 through = vec3(1.0);
  for (int b = 0; b < BOUNCES; b++) {
    vec2 hit = trace(ro, rd);
    if (hit.y < 0.0) {
      col += through * skyColor(rd, true);
      break;
    }
    vec3 p = ro + rd * hit.x;
    int id = int(hit.y + 0.5);
    vec3 n;
    vec3 base;
    vec4 props;
    mGlass = 0.0;
    mIri = 0.0;
    if (id == 101) {
      n = waterNormal(p);
      base = ${rgb(water.color)};
      props = vec4(${num(water.reflect)}, 128.0, 0.0, 1.0);
    } else {
      n = id == 100 ? vec3(0.0, 1.0, 0.0) : normalAt(p);
      material(id, p, n, base, props);
    }
    float cosV = max(dot(n, -rd), 0.0);
    if (mIri > 0.0) {
      // Thin-film sheen (soap, CDs): the colour turns with the viewing angle.
      vec3 film = 0.5 + 0.5 * cos(6.28318 * (cosV * 1.8 + vec3(0.0, 0.33, 0.67)));
      base = mix(base, film, mIri);
    }
    float diffuse = max(dot(n, SUN), 0.0);
    float lit = diffuse > 0.0 ? shadow(p + n * 0.01, SUN) : 0.0;
    vec3 ambient = mix(${rgb(sky.horizon)}, ${rgb(sky.top)}, 0.5 + 0.5 * n.y) * 0.35;
    vec3 h = normalize(SUN - rd);
    float spec = pow(max(dot(n, h), 0.0), props.y) * props.w * (props.y / 32.0 + 0.5);
    vec3 surface = base * (ambient + SUN_COLOR * diffuse * lit) * (1.0 - props.z) + base * props.z * 1.5 + SUN_COLOR * spec * lit;
    // Glancing angles reflect more (Fresnel), which is what makes water and floors shine towards the horizon.
    float fresnel = pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
    float refl = clamp(props.x + (id == 101 ? fresnel * (1.0 - props.x) : fresnel * props.x), 0.0, 1.0);
    float fog = 1.0 - exp(-HAZE * hit.x);
    vec3 hazeCol = ${hazeColor};
    col += through * mix(surface * (1.0 - refl), hazeCol, fog);
    if (b == 0 && iSelected > 0.5 && abs(float(id) + 1.0 - iSelected) < 0.5) col += vec3(1.0, 0.7, 0.2) * (0.1 + 0.6 * pow(1.0 - max(dot(n, -rd), 0.0), 2.0));
    if (mGlass > 0.0 && id < 100) {
      // Glass: the reflection off the front as a sky look-up, the rest goes through, bent in and bent out.
      float f0 = pow((mIor - 1.0) / (mIor + 1.0), 2.0);
      float F = f0 + (1.0 - f0) * pow(1.0 - cosV, 5.0);
      col += through * (1.0 - fog) * mGlass * F * skyColor(reflect(rd, n), true);
      col -= through * (1.0 - fog) * mGlass * surface * (1.0 - refl);
      col += through * (1.0 - fog) * SUN_COLOR * spec * lit * mGlass;
      through *= (1.0 - fog) * mGlass * (1.0 - F) * mix(vec3(1.0), base, 0.6);
      vec3 inside = refract(rd, n, 1.0 / mIor);
      // trace() stops up to 0.0005 * t short of a surface: step in past that, or far glass is "entered" from outside.
      vec3 exitP = exitGlass(p - n * (0.003 + 0.0012 * hit.x), inside);
      vec3 n2 = normalAt(exitP);
      vec3 leave = refract(inside, -n2, mIor);
      rd = dot(leave, leave) < 0.01 ? reflect(inside, -n2) : leave;
      ro = exitP + rd * 0.01;
      continue;
    }
    through *= refl * (1.0 - fog) * mix(vec3(1.0), base, id == 101 ? 0.3 : 0.5 * props.x);
    if (max(through.r, max(through.g, through.b)) < 0.02) break;
    ro = p + n * 0.003;
    rd = reflect(rd, n);
  }
  return col;
}

MAIN_HERE`;
  // The picking shader: the same scene, but each pixel says which object it shows (id + 1 in red, 0 = none).
  const head = `void main() {
  vec2 uv = (gl_FragCoord.xy + iJitter - 0.5 * iResolution.xy) / iResolution.y;
  placeObjects();
  vec3 target = iLive > 0.5 ? iCam[1] : ${v3(camera.target)};
  vec3 offset = (iLive > 0.5 ? iCam[0] : ${v3(camera.position)}) - target;
  float dist = length(offset) * iOrbit.z;
  float yaw = atan(offset.x, offset.z) - iOrbit.x;
  float pitch = clamp(asin(offset.y / length(offset)) + iOrbit.y, -1.45, 1.45);
  vec3 ro = target + dist * vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch));
  vec3 fw = normalize(target - ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(uv.x * rt + uv.y * up + (iLive > 0.5 ? iFocal : ${num(1 / Math.tan((camera.fov * Math.PI) / 360))}) * fw);
`;
  let out = {
    vertex: SCENE_VERTEX,
    fragment: fragment.replace('MAIN_HERE', head + lookCode(scene.look)),
    pick: fragment.replace('MAIN_HERE', head + PICK),
  };
  if (volumes.length) out = toGLSL3(out, volumes);
  return { ...out, problems, scene, live: liveValues(scene) };

}

// The scene format in words, for the AI: built from DEFAULTS / SHAPES / PATTERNS so it never drifts from the code.
export function sceneFormat(example = null) {
  const shapes = Object.entries(SHAPES).map(([name, p]) => name + ' (' + Object.entries(p).map(([k, v]) => k + ' ' + JSON.stringify(v)).join(', ') + ')');
  return [
    'A scene is one JSON object. Y is up, units are metres, the ground is at y = 0. Every key is optional; these are the defaults:',
    JSON.stringify({ ...DEFAULTS, objects: undefined }),
    'Colours are "#rrggbb". sun.azimuth is degrees around (0 = in front of the default camera, 90 = to its right), sun.elevation degrees above the horizon (low = sunset light, long shadows). haze.density 0 to 1 (0.002 to 0.05 looks natural; haze.color "" = the horizon colour). sky.clouds.amount 0 to 1. water covers everything below water.height. quality.steps 16 to 400 (raise to 200+ for terrain or far objects), quality.distance = how far rays go.',
    'objects is a list (at most 24) of {name, shape, position [x,y,z], rotation [x,y,z] degrees, scale, spin (degrees a second about y), material, and the shape\'s own keys}. Shapes with their keys and defaults: ' + shapes.join('; ') + '.',
    'Building blocks: capsule, ellipsoid (size = full widths), tube (a hollow pipe), and, standing on their base (position y = the ground): arch (a doorway or bridge: size [width, height, depth], thickness = its sides), stairs (size [width, height, depth], count steps, climbing towards -z), dome (a hemisphere shell, open below: glass domes, observatories, igloos), column (fluted, count flutes, with base and capital), spire (a tapering twisted tower, twist degrees). Scenery, also standing on their base: tree (leafy, radius = crown), pine, rock (lumpy boulder, centred; sink it a little), crystals (a cluster, count shards), hooded (a robed figure with a hood facing +z: monks, statues, ghosts; color2 = the shadow in the hood), flower (a lotus or water lily: count petals, open 0 bud to 1 flat), mushroom. tree, pine, crystals, flower, mushroom and column have two parts: color is the main part (leaves, petals, cap, shaft, shards), color2 the other (trunk, heart, stem, base and capital, tips), with any pattern. Use repeat/ring to make forests, gardens, colonnades and rock fields from one object.',
    'terrain is mountains: size = half its width, centred on position, height = the peaks; place it behind other things (e.g. position [0,0,-15], size 14) or around them. mesh draws a bank object by its name in "mesh" (only names from the bank list), size = its largest width.',
    'material: ' + JSON.stringify(MATERIAL) + '. pattern is one of ' + PATTERNS.join(', ') + ' (flowers = a flower bed on flat ground or the ground material: loose drifts of color blossoms over color2 grass, scale ≈ 0.3 to 1; vortex = an animated swirl across the object\'s local x/z (a cylinder\'s flat face), for portals: put it on a thin cylinder rotated [90,0,0], color = the arms, color2 = the dark middle, glow 0.5+; color and color2 are its two colours; altitude = grass color, rock color2, snow on high flat parts; use it for terrain). scale = pattern size, reflect 0 to 1 (mirror), shine 1 to 256, glow 0 to 1 (light of its own), bump 0 to 1 (rough surface).',
    'material.glass 0 to 1 makes it see-through (glass, crystal balls, bubbles; ior 1 to 2.5 bends the view: 1.05 bubble, 1.5 glass, 2.4 diamond); material.iridescent 0 to 1 = a rainbow sheen that turns with the angle (CDs, soap bubbles, oil, beetles).',
    'sky.curve shapes the gradient (low = the top colour comes down near the horizon: deep saturated skies; high = a wide pale band). sky.stars.amount 0 to 1 (night, space). sky.rainbow.strength 0 to 1 draws a bow opposite the sun (put the sun behind the camera, elevation under 40, to see it), size = its radius in degrees (42 is real).',
    'look develops the picture: style ' + LOOK_STYLES.join(' | ') + ' (vivid = punchy clipped 90s 3D like Bryce or Poser: pair it with deep blue skies, checker floors, chrome, glass and pure red/yellow/blue; filmic = modern photographic: pair with soft studio skies, restrained colours, vignette, bloom, a little grain), exposure, saturation 0 to 3, contrast, bloom 0 to 2 (glow round the sun), vignette 0 to 1, grain 0 to 1, posterize (0 = off, else colour levels: 4 to 16 for an 8-bit or demo-scene look), scanlines 0 to 1 (CRT). Choose a look on purpose: retro or modern, never in between.',
    'ground.material is a material too. The camera looks from camera.position at camera.target with camera.fov degrees.',
    'Building things from parts: every object also takes op (' + OPS.join(', ') + '; default add). smooth melts the object into the objects before it in the list over blend metres (organic forms, snowdrifts, rocks). cut carves the object out of everything before it and draws nothing itself: windows, doors, arches, crenellation notches, hollows (put cuts right after what they cut, and keep them small so they do not cut the terrain). intersect keeps only the overlap with what came before. repeat {count [nx,ny,nz], spacing [sx,sy,sz]} draws a grid of copies centred on the object (fences, rows of windows, battlements, columns, stairs); ring {count, radius} draws count copies in a circle around the object\'s own Y axis (towers around a keep, standing stones, petals); rotation turns the whole ring. A copy costs nothing extra, so use them instead of many objects.',
    '2D (flat) fractals: set flat {type, center [x,y], zoom, iterations, julia [x,y] (the constant, julia only), power (2 to 8: z^power), inside (colour of points that never escape), color1, color2, color3 (the escape-time gradient), bands (how many times the gradient repeats), speed (colour cycling, 0 = still)}; defaults ' + JSON.stringify(FLAT) + '. type is one of ' + FLAT_TYPES.join(', ') + ' (or none for a 3D scene). A flat fractal fills the whole picture and replaces the 3D world, so use it when someone asks for a 2D or flat fractal, the Mandelbrot set or a Julia set; good Julia constants: [-0.8, 0.156], [-0.4, 0.6], [0.285, 0.01], [-0.70176, -0.3842]. Interesting Mandelbrot places: the whole set center [-0.5, 0] zoom 1, seahorse valley center [-0.7436, 0.1318] zoom 120, center [-0.16, 1.04] zoom 30, center [-1.25, 0.02] zoom 20. Deep zooms beyond about 50000 get blocky (single precision). For a 3D scene leave flat out.',
    'Fractals are shapes too: mandelbulb (power 2 to 16: 8 is the classic; iterations up to 12), menger (a sponge of cubes; iterations 1 to 5) and sierpinski (a tetrahedron of tetrahedra). size = their width. For a fractal scene make the fractal the subject: large in frame, often floating (position y about size/2 + a little), slow spin, a dark or simple sky, a glossy or glowing material (marble, rings or noise patterns, reflect and shine), quality.steps 250+, and repeat/ring or cut for more structure. Never answer with an empty scene.',
    'terrain also takes style: ' + TERRAIN_STYLES.join(', ') + '. coast = cliffs running along x through the terrain\'s position, land on the −z side at the given height, open in front (+z) for water: put buildings on top at y ≈ height and z a few metres behind position. plateau = a flat-topped mesa, dunes = sand ridges, hills = soft and low.',
    'Patterns ice (color tint, color2 cracks; add reflect 0.3, shine 160, a little glow), snow (color = the surface underneath, color2 = snow; snow settles on surfaces facing up: rocks, roofs, ledges) and stone (color blocks, color2 mortar; walls, towers) are made for buildings and winter scenes.',
    'Look carefully at sizes: buildings are made of several parts (walls, towers, roofs, cuts) in metres, with the camera far enough away to see the whole subject and some of its setting (about 2 to 3 times the subject\'s size away).',
    ...(example ? ['A well-built example scene (an ice castle on a sea cliff) to learn the scale and the parts from:', JSON.stringify(example)] : []),
  ].join('\n');
}

// The scene in a reply: the first ```json block (or the first {...} spanning the text) that parses.
export function findScene(text) {
  const blocks = [...text.matchAll(/```(?:json)?[^\n]*\n([\s\S]*?)(?:```|$)/gi)].map((m) => m[1]);
  const start = text.indexOf('{');
  if (start >= 0) blocks.push(text.slice(start, text.lastIndexOf('}') + 1));
  for (const b of blocks) {
    try {
      const data = JSON.parse(b);
      if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    } catch {
      // not this one
    }
  }
  return null;
}
