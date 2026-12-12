// Progressive still rendering: the running program drawn into an offscreen picture of any size, one tile at a time,
// several samples a pixel (each shifted by a sub-pixel jitter, read by shaders that declare uniform vec2 iJitter),
// averaged as they come and shown on the stage while it builds. The live loop is stopped meanwhile, so the GPU only
// works on the still; how many tiles a frame gets follows the frame time, so the window stays responsive.

const TILE = 256;
const FAST_MS = 30;   // frames quicker than this get more tiles next time
const SLOW_MS = 60;   // slower ones get fewer

// A low-discrepancy sequence: sample n's jitter, spread evenly over the pixel. Sample 0 is the pixel's centre.
export function halton(index, base) {
  let f = 1;
  let r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
}

export function jitter(n) {
  return n === 0 ? [0, 0] : [halton(n, 2) - 0.5, halton(n, 3) - 0.5];
}

// The tiles covering width × height, row by row from the bottom (GL's y is up).
export function tiles(width, height, size = TILE) {
  const out = [];
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) out.push([x, y, Math.min(size, width - x), Math.min(size, height - y)]);
  }
  return out;
}

// Where a width × height picture sits inside a box, whole and centred: [x, y, w, h].
export function contain(width, height, boxW, boxH) {
  const s = Math.min(boxW / width, boxH / height);
  const w = Math.max(1, Math.round(width * s));
  const h = Math.max(1, Math.round(height * s));
  return [Math.floor((boxW - w) / 2), Math.floor((boxH - h) / 2), w, h];
}

const COPY_VERTEX = 'attribute vec2 position; varying vec2 uv; void main() { uv = position * 0.5 + 0.5; gl_Position = vec4(position, 0.0, 1.0); }';
const COPY_FRAGMENT = 'precision mediump float; varying vec2 uv; uniform sampler2D picture; void main() { gl_FragColor = vec4(texture2D(picture, uv).rgb, 1.0); }';

export class Still extends EventTarget {
  // { width, height, samples, seconds?, blur? }: seconds freezes the clock at that time (else now); blur spreads the
  // samples over that many seconds after it (motion blur in videos). Events: 'progress' ({ detail: { sample, samples, fraction } }); done = a promise of
  // the seconds it took, rejected by cancel().
  constructor(renderer, { width, height, samples, seconds, blur = 0 }) {
    super();
    this.r = renderer;
    const gl = (this.gl = renderer.gl);
    const max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    if (width > max || height > max) throw new Error('This graphics device draws at most ' + max + ' pixels a side.');
    this.width = width;
    this.height = height;
    this.samples = Math.max(1, samples);
    this.sample = 0;
    this.tileList = tiles(width, height);
    this.next = 0;
    this.perFrame = 1;
    this.blur = blur;
    // Frozen at the start: time, pointer and camera, so every sample sees the same picture.
    this.frozen = {
      seconds: seconds ?? (performance.now() - renderer.start) / 1000,
      mouse: new Float32Array(renderer.mouse),
      orbit: new Float32Array(renderer.orbit),
    };
    this.restart(this.frozen.seconds);

    this.copy = this.program(COPY_VERTEX, COPY_FRAGMENT);
    this.target = this.makeTarget(width, height, true);
    if (!this.target) throw new Error('Could not make a ' + width + ' × ' + height + ' picture on this graphics device.');
  }

  // Starts the picture again at another moment (the next frame of a video), keeping the targets.
  restart(seconds) {
    this.frozen.seconds = seconds;
    this.sample = 0;
    this.next = 0;
    this.finished = false;
    this.startedAt = performance.now();
    this.done = new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
    this.done.catch(() => {});
  }

  program(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    return p;
  }

  // A framebuffer with a colour texture (half float when the device can draw into one: averaging many samples in
  // 8 bits bands the gradients) and a depth buffer for programs that draw objects.
  makeTarget(width, height, precise) {
    const gl = this.gl;
    const gl2 = this.r.gl2;
    // WebGL 2: RGBA16F when EXT_color_buffer_float allows drawing into it. WebGL 1: the half-float extensions.
    const half = precise && (gl2 ? gl.getExtension('EXT_color_buffer_float') : gl.getExtension('OES_texture_half_float') && gl.getExtension('EXT_color_buffer_half_float'));
    const halfType = half ? (gl2 ? gl.HALF_FLOAT : gl.getExtension('OES_texture_half_float').HALF_FLOAT_OES) : 0;
    const types = half ? [halfType, gl.UNSIGNED_BYTE] : [gl.UNSIGNED_BYTE];
    const linear = !half || gl2 || !!gl.getExtension('OES_texture_half_float_linear');
    for (const type of types) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const internal = gl2 && type !== gl.UNSIGNED_BYTE ? gl.RGBA16F : gl.RGBA;
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, gl.RGBA, type, null);
      const filter = type === gl.UNSIGNED_BYTE || linear ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (ok) return { texture, depth, fb, half: type !== gl.UNSIGNED_BYTE };
      gl.deleteFramebuffer(fb);
      gl.deleteRenderbuffer(depth);
      gl.deleteTexture(texture);
    }
    return null;
  }

  // One animation frame: some tiles of the current sample, then the picture so far on the stage.
  step(now, dt) {
    const gl = this.gl;
    if (!this.finished && this.r.active) {
      if (dt < FAST_MS) this.perFrame = Math.min(this.tileList.length, this.perFrame * 2);
      else if (dt > SLOW_MS) this.perFrame = Math.max(1, Math.floor(this.perFrame / 2));
      gl.useProgram(this.r.active.program);
      this.r.bindGeometry(this.r.active);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.target.fb);
      gl.viewport(0, 0, this.width, this.height);
      gl.enable(gl.SCISSOR_TEST);
      if (this.sample === 0) {
        gl.disable(gl.BLEND);
      } else {
        // Running average: new = old + (sample - old) / (n + 1).
        gl.enable(gl.BLEND);
        gl.blendColor(0, 0, 0, 1 / (this.sample + 1));
        gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      }
      const f = { ...this.frozen, width: this.width, height: this.height, dt: 0, frame: this.sample, jitter: jitter(this.sample) };
      if (this.blur && this.samples > 1) f.seconds += (this.sample / this.samples) * this.blur;
      for (let i = 0; i < this.perFrame && !this.finished; i++) {
        const [x, y, w, h] = this.tileList[this.next];
        gl.scissor(x, y, w, h);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        this.r.drawProgram(f);
        if (++this.next === this.tileList.length) {
          this.next = 0;
          this.sample++;
          if (this.sample === this.samples) this.finish();
          else break;   // a new sample starts with new blending next frame
        }
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      const total = this.samples * this.tileList.length;
      const fraction = this.finished ? 1 : (this.sample * this.tileList.length + this.next) / total;
      this.dispatchEvent(new CustomEvent('progress', { detail: { sample: this.sample, samples: this.samples, fraction } }));
    }
    this.present();
  }

  finish() {
    this.finished = true;
    this.resolve((performance.now() - this.startedAt) / 1000);
  }

  // The picture so far, whole and centred on the stage.
  present() {
    const gl = this.gl;
    const canvas = this.r.canvas;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.03, 0.03, 0.05, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (this.sample === 0 && !this.finished) return;   // the first sample is still partly empty
    gl.viewport(...contain(this.width, this.height, canvas.width, canvas.height));
    this.drawCopy(this.target.texture);
  }

  drawCopy(texture) {
    const gl = this.gl;
    gl.useProgram(this.copy);
    for (let i = 0; i < gl.getParameter(gl.MAX_VERTEX_ATTRIBS); i++) gl.disableVertexAttribArray(i);
    const pos = gl.getAttribLocation(this.copy, 'position');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.r.buffers.quad);
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 8, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(gl.getUniformLocation(this.copy, 'picture'), 0);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.enable(gl.DEPTH_TEST);
  }

  // The finished (or current) picture as top-down, opaque RGBA bytes at its full size.
  pixels() {
    const gl = this.gl;
    const { width, height } = this;
    let target = this.target;
    let extra = null;
    if (target.half) {
      // Half floats can't be read back as bytes everywhere: copy into an 8-bit picture first.
      extra = target = this.makeTarget(width, height, false);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
      gl.viewport(0, 0, width, height);
      this.drawCopy(this.target.texture);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    const pixels = new Uint8ClampedArray(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (extra) this.free(extra);
    // GL's rows go bottom-up; a picture's top-down. Alpha is opaque.
    const flipped = new Uint8ClampedArray(pixels.length);
    const row = width * 4;
    for (let y = 0; y < height; y++) flipped.set(pixels.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    for (let i = 3; i < flipped.length; i += 4) flipped[i] = 255;
    return flipped;
  }

  // The picture as a canvas (for PNGs and video frames).
  canvas() {
    const { width, height } = this;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(this.pixels(), width, height), 0, 0);
    return canvas;
  }

  // The finished (or current) picture as a PNG blob, at its full size.
  png() {
    const canvas = this.canvas();
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the PNG.'))), 'image/png'));
  }

  cancel() {
    if (!this.finished) this.reject(new Error('cancelled'));
    this.finished = true;
  }

  free(t) {
    const gl = this.gl;
    gl.deleteFramebuffer(t.fb);
    gl.deleteRenderbuffer(t.depth);
    gl.deleteTexture(t.texture);
  }

  dispose() {
    this.cancel();
    if (this.target) this.free(this.target);
    this.gl.deleteProgram(this.copy);
    this.target = null;
  }
}
