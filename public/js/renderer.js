// The render surface: one WebGL context on the stage's canvas, the running program, the frame loop and the four
// texture channels. Nothing here touches the editor: main.js wires them together.

import * as mat4 from './mat4.js';
import { CUBE_OBJ, objTriangles } from './obj.js';
import { Resolution } from './resolution.js';
import { Still } from './still.js';

const CHANNELS = 4;
const VOLUMES = 4;   // 3D textures after the channels: texture units CHANNELS..CHANNELS+3
const TEXTURE_MAX_SIDE = 2048;
const LOW_RES = 0.4;   // share of the usual drawing size while things move (lowRes)

// The grass field: one blade per cell, CELLS_X × CELLS_Y. Each blade is a triangle (two base corners, one tip);
// each vertex is position.xy + blade.xy (blade.x: 0 at the base, 1 at the tip; blade.y: the blade's own 0..1).
const CELLS_X = 90;
const CELLS_Y = 48;

// The object's placement: spin is radians per second around Y, tilt a fixed angle around X.
const OBJECT_TILT = -0.35;
const OBJECT_SPIN = 0.8;
const CAMERA_DISTANCE = 3;

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function grassVertices() {
  const data = [];
  for (let j = 0; j < CELLS_Y; j++) {
    for (let i = 0; i < CELLS_X; i++) {
      const id = j * CELLS_X + i;
      const seed = hash(id * 3 + 1);
      const u = (i + 0.5 + (hash(id * 3 + 2) - 0.5) * 0.9) / CELLS_X;
      const v = (j + 0.5 + (hash(id * 3 + 3) - 0.5) * 0.9) / CELLS_Y;
      const x = -1.1 + 2.2 * u;
      const baseY = -1.1 + 2.2 * v;
      const near = 1 - v;
      const height = (0.06 + 0.16 * near) * (0.7 + 0.6 * seed);
      const halfWidth = 0.005 + 0.004 * near;
      const lean = (hash(id * 3 + 4) - 0.5) * 0.05;
      data.push(x - halfWidth, baseY, 0, seed, x + halfWidth, baseY, 0, seed, x + lean, baseY + height, 1, seed);
    }
  }
  return new Float32Array(data);
}

export class Renderer {
  // onStats({ fps, width, height, ratio }) is called about once a second.
  constructor(canvas, { onStats } = {}) {
    this.canvas = canvas;
    this.onStats = onStats || (() => {});
    // alpha: false = an opaque canvas, cheaper to put on screen; no multisampling, which multiplies the cost of every
    // pixel and isn't needed for full-screen shaders.
    // WebGL 2 when there is one (meshes in scenes need its 3D textures); it runs GLSL ES 1.00 shaders as they are.
    const options = { alpha: false, antialias: false, depth: true, premultipliedAlpha: false, powerPreference: 'high-performance' };
    this.gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
    this.gl2 = !!this.gl && typeof WebGL2RenderingContext !== 'undefined' && this.gl instanceof WebGL2RenderingContext;
    this.volumes = new Array(VOLUMES).fill(null);   // iVolume0..3: baked meshes, WebGL 2 only
    if (!this.gl) return;
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);

    this.resolution = new Resolution();
    this.cssSize = [canvas.clientWidth || 1, canvas.clientHeight || 1];
    this.active = null;
    this.paused = false;
    this.start = performance.now();
    this.last = this.start;
    this.frameCount = 0;
    this.mouse = new Float32Array(4);
    this.orbit = new Float32Array([0, 0, 1]);
    this.selected = 0;     // iSelected: the scene editor's chosen object + 1
    this.live = null;      // a scene's live values (scene.js liveValues): iLive and the rest, set with the scene's program
    this.low = false;      // drawing at LOW_RES of the usual size while things move (lowRes())
    this.lowUntil = 0;
    this.onWheel = null;   // (event) → true when someone else used the wheel
    this.grab = null;      // { down(info), move(info), up(info) }: a drag someone else handles (down returns true to take it)
    this.onClick = null;   // (info) after a press and release without moving   // iOrbit: yaw and pitch in radians from dragging, zoom from the wheel
    this.channels = new Array(CHANNELS).fill(null);   // { texture, image, width, height }
    this.fitAspect = 0;

    this.buffers = {
      quad: this.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1])),
      grass: this.buffer(grassVertices()),
      object: null,
    };
    this.counts = { quad: 6, grass: CELLS_X * CELLS_Y * 3, object: 0 };
    this.setObject(CUBE_OBJ);

    new ResizeObserver(() => this.measure()).observe(canvas);
    this.watchMouse();
    this.measure();
    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }

  get ok() {
    return !!this.gl;
  }

  // The graphics device, as the browser names it.
  deviceName() {
    const gl = this.gl;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    // WebKit (Safari, and WebKitGTK on Linux) names every GPU "Apple GPU" for privacy.
    return name === 'Apple GPU' ? 'GPU (name hidden by WebKit)' : name;
  }

  buffer(data) {
    const gl = this.gl;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }

  // The object drawn by programs with a 'model' attribute, from OBJ text. No index buffer, so no size limit.
  setObject(objText) {
    const corners = objTriangles(objText);
    if (this.buffers.object) this.gl.deleteBuffer(this.buffers.object);
    this.buffers.object = this.buffer(corners);
    this.counts.object = corners.length / 3;
    if (this.active) this.bindGeometry(this.active);
  }

  // Draws at LOW_RES of the size for a moment (ms) after each call: while the camera or an object moves, the picture
  // keeps up at a lower resolution and sharpens once things stop.
  lowRes(ms = 250) {
    this.lowUntil = performance.now() + ms;
    if (!this.low) {
      this.low = true;
      this.measure();
    }
  }

  setQuality(mode) {
    this.resolution.setMode(mode);
    this.measure();
  }

  // Stops drawing while something covers the whole canvas (the Bank, Tools), without losing the program.
  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) {
      this.last = performance.now();
      requestAnimationFrame(this.tick);
    }
  }

  // Works out the drawing buffer's size from the canvas's size on screen and the resolution chosen.
  measure() {
    const canvas = this.canvas;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    this.cssSize = [w, h];
    const ratio = this.resolution.ratio(w, h, window.devicePixelRatio || 1) * (this.low ? LOW_RES : 1);
    const bw = Math.max(1, Math.round(w * ratio));
    const bh = Math.max(1, Math.round(h * ratio));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    this.ratio = ratio;
    // Textures are cover-fitted to the canvas's shape: refit when the shape changes, not on every size change.
    const aspect = w / h;
    if (Math.abs(aspect - this.fitAspect) / aspect > 0.01) {
      clearTimeout(this.refitTimer);
      this.refitTimer = setTimeout(() => this.refitChannels(aspect), this.fitAspect ? 200 : 0);
    }
  }

  watchMouse() {
    // iMouse as Shadertoy has it: xy = where the pointer is while pressed, zw = where it was pressed (negative once
    // released), in drawing-buffer pixels with y up.
    const toBuffer = (e) => {
      const r = this.canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * (this.canvas.width / r.width), (r.bottom - e.clientY) * (this.canvas.height / r.height)];
    };
    // Where the pointer is: drawing-buffer pixels (y up) and uv as scenes use it ((pixel - size / 2) / height).
    const info = (e) => {
      const [bx, by] = toBuffer(e);
      const w = this.canvas.width;
      const h = this.canvas.height;
      const r = this.canvas.getBoundingClientRect();
      return { bx, by, uv: [(bx - w / 2) / h, (by - h / 2) / h], px: [e.clientX - r.left, e.clientY - r.top], size: [r.width, r.height], event: e };
    };
    let down = null;
    let grabbed = false;
    this.canvas.addEventListener('pointerdown', (e) => {
      const [x, y] = toBuffer(e);
      down = [e.clientX, e.clientY];
      grabbed = !!(this.grab && this.grab.down(info(e)));
      if (!grabbed) this.mouse.set([x, y, x, y]);
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (grabbed) {
        this.grab.move(info(e));
        return;
      }
      if (this.mouse[2] > 0) {
        // iOrbit: a drag turns the camera of shaders that use it (scenes do); a double-click puts it back.
        const r = this.canvas.getBoundingClientRect();
        this.orbit[0] += (e.movementX / r.width) * Math.PI * 1.5;
        this.orbit[1] = Math.max(-1.4, Math.min(1.4, this.orbit[1] + (e.movementY / r.height) * Math.PI));
        this.lowRes();
        const [x, y] = toBuffer(e);
        this.mouse[0] = x;
        this.mouse[1] = y;
      }
    });
    const release = (e) => {
      this.mouse[2] = -Math.abs(this.mouse[2]);
      this.mouse[3] = -Math.abs(this.mouse[3]);
      if (grabbed) this.grab.up(info(e));
      if (down && e.type === 'pointerup' && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4 && this.onClick) this.onClick(info(e));
      grabbed = false;
      down = null;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.onWheel && this.onWheel(e)) return;
      this.orbit[2] = Math.max(0.1, Math.min(10, this.orbit[2] * Math.exp(e.deltaY * 0.001)));
      this.lowRes();
    }, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('dblclick', () => this.orbit.set([0, 0, 1]));
    this.canvas.addEventListener('pointercancel', release);
  }

  compile(type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      return { error: log || 'The shader did not compile.' };
    }
    return { shader };
  }

  // Builds both stages (so both report errors at once) and switches to the result only when it compiles and links.
  // Returns { ok, vertexError, fragmentError }.
  build(vertexSource, fragmentSource) {
    const gl = this.gl;
    this.live = null;
    const vertex = this.compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = this.compile(gl.FRAGMENT_SHADER, fragmentSource);
    if (vertex.error || fragment.error) {
      if (vertex.shader) gl.deleteShader(vertex.shader);
      if (fragment.shader) gl.deleteShader(fragment.shader);
      return { ok: false, vertexError: vertex.error || '', fragmentError: fragment.error || '' };
    }
    const program = gl.createProgram();
    gl.attachShader(program, vertex.shader);
    gl.attachShader(program, fragment.shader);
    gl.linkProgram(program);
    gl.deleteShader(vertex.shader);
    gl.deleteShader(fragment.shader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      return { ok: false, vertexError: '', fragmentError: log || 'The shaders did not link.' };
    }
    if (gl.getAttribLocation(program, 'position') < 0 && gl.getAttribLocation(program, 'model') < 0) {
      gl.deleteProgram(program);
      return { ok: false, vertexError: 'The vertex shader needs attribute vec2 position (a quad or grass) or attribute vec3 model (the object).', fragmentError: '' };
    }
    const old = this.active;
    this.use(program);
    if (old) gl.deleteProgram(old.program);
    return { ok: true, vertexError: '', fragmentError: '' };
  }

  // The attribute and uniform locations of a program.
  describe(program) {
    const gl = this.gl;
    const u = (name) => gl.getUniformLocation(program, name);
    const attr = (name) => gl.getAttribLocation(program, name);
    const a = {
      program,
      model: attr('model'),
      position: attr('position'),
      blade: attr('blade'),
      time: [u('time'), u('iTime')],
      resolution: u('resolution'),
      iResolution: u('iResolution'),
      timeDelta: u('iTimeDelta'),
      frame: u('iFrame'),
      mouse: u('iMouse'),
      orbit: u('iOrbit'),
      jitter: u('iJitter'),
      selected: u('iSelected'),
      live: u('iLive'),
      cam: u('iCam'),
      focal: u('iFocal'),
      objPos: u('iObjPos'),
      objRot: u('iObjRot'),
      transform: u('transform'),
      channels: Array.from({ length: CHANNELS }, (_, i) => u('iChannel' + i)),
      volumes: Array.from({ length: VOLUMES }, (_, i) => u('iVolume' + i)),
    };
    a.kind = a.model >= 0 ? 'object' : a.blade >= 0 ? 'grass' : 'quad';
    gl.useProgram(program);
    for (let i = 0; i < CHANNELS; i++) {
      if (a.channels[i]) gl.uniform1i(a.channels[i], i);
    }
    for (let i = 0; i < VOLUMES; i++) {
      if (a.volumes[i]) gl.uniform1i(a.volumes[i], CHANNELS + i);
    }
    return a;
  }

  use(program) {
    this.active = this.describe(program);
    this.gl.useProgram(program);
    this.bindGeometry(this.active);
    this.start = performance.now();
    this.frameCount = 0;
  }

  // The program that answers "what is under this pixel" (scenes give one; null = none). It shares the vertex shader.
  setPick(vertexSource, fragmentSource) {
    const gl = this.gl;
    if (this.picker) gl.deleteProgram(this.picker.program);
    this.picker = null;
    if (fragmentSource) {
      const v = this.compile(gl.VERTEX_SHADER, vertexSource);
      const f = this.compile(gl.FRAGMENT_SHADER, fragmentSource);
      if (v.shader && f.shader) {
        const program = gl.createProgram();
        gl.attachShader(program, v.shader);
        gl.attachShader(program, f.shader);
        gl.linkProgram(program);
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) this.picker = this.describe(program);
        else gl.deleteProgram(program);
      }
      if (v.shader) gl.deleteShader(v.shader);
      if (f.shader) gl.deleteShader(f.shader);
    }
    if (this.active) {
      gl.useProgram(this.active.program);
      this.bindGeometry(this.active);
    }
  }

  // What the picking program shows at a drawing-buffer pixel: its red channel × 255 (0 = nothing), or -1 without one.
  // One pixel drawn into a 1×1 target: iJitter moves that pixel to the one asked about.
  pick(bx, by) {
    const gl = this.gl;
    if (!this.picker || !this.active) return -1;
    if (!this.pickTarget) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      this.pickTarget = fb;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickTarget);
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(this.picker.program);
    this.bindGeometry(this.picker);
    this.drawProgram({
      width: this.canvas.width, height: this.canvas.height, seconds: (performance.now() - this.start) / 1000, dt: 0,
      frame: this.frameCount, mouse: this.mouse, orbit: this.orbit, jitter: [bx - 0.5, by - 0.5],
    }, this.picker);
    const out = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.active.program);
    this.bindGeometry(this.active);
    return out[0];
  }

  bindGeometry(active) {
    const gl = this.gl;
    for (let i = 0; i < gl.getParameter(gl.MAX_VERTEX_ATTRIBS); i++) gl.disableVertexAttribArray(i);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[active.kind]);
    if (active.kind === 'object') {
      gl.enableVertexAttribArray(active.model);
      gl.vertexAttribPointer(active.model, 3, gl.FLOAT, false, 12, 0);
    } else {
      const stride = active.kind === 'grass' ? 16 : 8;
      gl.enableVertexAttribArray(active.position);
      gl.vertexAttribPointer(active.position, 2, gl.FLOAT, false, stride, 0);
      if (active.kind === 'grass') {
        gl.enableVertexAttribArray(active.blade);
        gl.vertexAttribPointer(active.blade, 2, gl.FLOAT, false, stride, 8);
      }
    }
    active.count = this.counts[active.kind];
  }

  objectMatrix(seconds, aspect) {
    const model = mat4.multiply(mat4.rotateY(seconds * OBJECT_SPIN), mat4.rotateX(OBJECT_TILT));
    const view = mat4.translate(0, 0, -CAMERA_DISTANCE);
    return mat4.multiply(mat4.perspective(Math.PI / 4, aspect, 0.1, 100), mat4.multiply(view, model));
  }

  tick(now) {
    if (this.paused) return;
    requestAnimationFrame(this.tick);
    const dt = now - this.last;
    this.last = now;
    if (this.still) {
      this.still.step(now, dt);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    if (this.low && now > this.lowUntil) {
      this.low = false;
      this.measure();
    }
    if (this.resolution.frame(dt, now, this.cssSize[0], this.cssSize[1], dpr) || dpr !== this.lastDpr) {
      this.lastDpr = dpr;
      this.measure();
    }
    this.draw(now, dt);
    this.countFrame(now);
  }

  draw(now, dt) {
    const a = this.active;
    if (!a) return;
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.05, 0.1, 0.18, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawProgram({ width: w, height: h, seconds: (now - this.start) / 1000, dt: dt / 1000, frame: this.frameCount, mouse: this.mouse, orbit: this.orbit, jitter: [0, 0], selected: this.selected });
    this.frameCount++;
  }

  // A JPEG data URL of one fresh frame from the scene's own camera (the orbit set aside), at most maxWidth wide: what
  // the AI looks at when it checks a scene it wrote. Read in the same task as the draw, so no preserved buffer is needed.
  snapshot(maxWidth = 768) {
    if (!this.active) return null;
    const orbit = this.orbit.slice();
    const selected = this.selected;
    this.orbit.set([0, 0, 1]);
    this.selected = 0;
    this.draw(performance.now(), 16);
    this.orbit.set(orbit);
    this.selected = selected;
    const k = Math.min(1, maxWidth / this.canvas.width);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(this.canvas.width * k));
    c.height = Math.max(1, Math.round(this.canvas.height * k));
    c.getContext('2d').drawImage(this.canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }

  // One draw of the running program into whatever is bound, with these uniforms (the still renderer passes its own:
  // a bigger size, a frozen time, a sub-pixel jitter).
  drawProgram(f, a = this.active) {
    const gl = this.gl;
    for (const t of a.time) if (t) gl.uniform1f(t, f.seconds);
    if (a.resolution) gl.uniform2f(a.resolution, f.width, f.height);
    if (a.iResolution) gl.uniform3f(a.iResolution, f.width, f.height, 1);
    if (a.timeDelta) gl.uniform1f(a.timeDelta, f.dt);
    if (a.frame) gl.uniform1i(a.frame, f.frame);
    if (a.mouse) gl.uniform4fv(a.mouse, f.mouse);
    if (a.orbit) gl.uniform3fv(a.orbit, f.orbit);
    if (a.jitter) gl.uniform2f(a.jitter, f.jitter[0], f.jitter[1]);
    if (a.selected) gl.uniform1f(a.selected, f.selected || 0);
    if (a.live) {
      const l = this.live;
      gl.uniform1f(a.live, l ? 1 : 0);
      if (l) {
        if (a.cam) gl.uniform3fv(a.cam, l.cam);
        if (a.focal) gl.uniform1f(a.focal, l.focal);
        if (a.objPos) gl.uniform4fv(a.objPos, l.pos);
        if (a.objRot) gl.uniformMatrix3fv(a.objRot, false, l.rot);
      }
    }
    if (a.transform) gl.uniformMatrix4fv(a.transform, false, this.objectMatrix(f.seconds, f.width / Math.max(f.height, 1)));
    for (let i = 0; i < CHANNELS; i++) {
      if (a.channels[i]) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, this.channels[i] ? this.channels[i].texture : null);
      }
    }
    for (let i = 0; i < VOLUMES; i++) {
      if (a.volumes[i]) {
        gl.activeTexture(gl.TEXTURE0 + CHANNELS + i);
        gl.bindTexture(gl.TEXTURE_3D, this.volumes[i]);
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, a.count);
  }

  // Renders the running program as a still picture: width × height, samples averaged per pixel, shown as it builds.
  // Returns the Still (progress events, done promise, cancel()); the live loop stops until closeStill().
  renderStill(options) {
    if (this.still) this.still.dispose();
    this.still = new Still(this, options);
    return this.still;
  }

  closeStill() {
    if (!this.still) return;
    this.still.dispose();
    this.still = null;
    this.gl.useProgram(this.active ? this.active.program : null);
    if (this.active) this.bindGeometry(this.active);
    this.last = performance.now();
  }

  countFrame(now) {
    this.statFrames = (this.statFrames || 0) + 1;
    this.statSince = this.statSince || now;
    if (now - this.statSince >= 1000) {
      this.onStats({
        fps: Math.round((this.statFrames * 1000) / (now - this.statSince)),
        width: this.canvas.width,
        height: this.canvas.height,
        share: this.ratio / (window.devicePixelRatio || 1),
      });
      this.statFrames = 0;
      this.statSince = now;
    }
  }

  // Puts a baked mesh ({ n, data: Float32Array n³ }, mesh-sdf.js) in volume slot i; null empties it. WebGL 2 only.
  setVolume(i, volume) {
    const gl = this.gl;
    if (!this.gl2) return false;
    if (this.volumes[i]) gl.deleteTexture(this.volumes[i]);
    this.volumes[i] = null;
    if (!volume) return true;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + CHANNELS + i);
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, volume.n, volume.n, volume.n, 0, gl.RED, gl.FLOAT, volume.data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE);
    this.volumes[i] = t;
    return true;
  }

  // Puts an image in a channel (null empties it). It is cover-fitted to the canvas's shape, so sampling it with
  // gl_FragCoord.xy / resolution shows it filling the canvas without stretching.
  setChannel(i, image) {
    const old = this.channels[i];
    if (old) this.gl.deleteTexture(old.texture);
    this.channels[i] = image ? this.upload(image, this.cssSize[0] / this.cssSize[1]) : null;
  }

  refitChannels(aspect) {
    this.fitAspect = aspect;
    for (let i = 0; i < CHANNELS; i++) {
      const c = this.channels[i];
      if (c) this.setChannel(i, c.image);
    }
  }

  upload(image, aspect) {
    const gl = this.gl;
    // The fitted copy is at most TEXTURE_MAX_SIDE on its long side, and never bigger than the image needs.
    const iw = image.naturalWidth;
    const ih = image.naturalHeight;
    let w = aspect >= 1 ? Math.min(TEXTURE_MAX_SIDE, Math.max(iw, ih * aspect)) : Math.min(TEXTURE_MAX_SIDE, Math.max(ih, iw / aspect)) * aspect;
    let h = w / aspect;
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const s = Math.max(w / iw, h / ih);
    canvas.getContext('2d').drawImage(image, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);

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
    return { texture, image, width: w, height: h };
  }
}
