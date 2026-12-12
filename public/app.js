// The render surface: a canvas that always fills the window, at the screen's pixel density.
const surface = document.getElementById('surface');

function fit() {
  const dpr = window.devicePixelRatio || 1;
  surface.width = Math.round(window.innerWidth * dpr);
  surface.height = Math.round(window.innerHeight * dpr);
}

fit();
window.addEventListener('resize', fit);

// Frame-rate counter in the toolbar (its element is in the page's markup), updated once a second.
const fpsLabel = document.getElementById('fps');

let frames = 0;
let lastReport = performance.now();

// The grass field: CELLS_X by CELLS_Y cells, one blade of grass per cell. Each blade is a thin triangle: two vertices at its base and one at its tip.
// Cells near the bottom of the screen are closer, so their blades are taller.
const CELLS_X = 90;
const CELLS_Y = 48;
const FIELD_BOTTOM = -1.1;
const FIELD_TOP = 1.1;
// Each vertex has four floats: position.x, position.y, blade.x (0 at the base, 1 at the tip) and blade.y (the blade's own value from 0 to 1).
const FLOATS_PER_VERTEX = 4;

// Starting shaders: a plain full-screen gradient. The vertex shader gets 'position' (vec2, clip space from -1 to 1) and must set gl_Position.
// A program that also declares 'blade' (vec2) is drawn as blades of grass instead of a full-screen quad.
const vertexDefault = `
precision mediump float;
attribute vec3 model;
uniform mat4 transform;
varying vec3 vModel;
void main() {
vModel = model;
gl_Position = transform * vec4(model, 1.0);
}
`;

const fragmentDefault = `
precision mediump float;
varying vec3 vModel;
void main() {
vec3 col = vModel + vec3(0.5);
gl_FragColor = vec4(col, 1.0);
}
`;

// The grass program. Paste both into the editors to draw the grass field again.
const grassVertex = `
precision mediump float;
attribute vec2 position;
attribute vec2 blade;
uniform float time;
varying float vTip;
varying float vSeed;
void main() {
  float gust = sin(time * 1.3 - position.x * 1.5) * 0.6 + sin(time * 2.9 + position.x * 7.0 + blade.y * 6.28) * 0.25;
  float sway = gust * 0.05 * blade.x;
  gl_Position = vec4(position.x + sway, position.y, 0.0, 1.0);
  vTip = blade.x;
  vSeed = blade.y;
}
`;

const grassFragment = `
precision mediump float;
uniform float time;
varying float vTip;
varying float vSeed;
void main() {
  vec3 root = vec3(0.03, 0.12, 0.03);
  vec3 tip = mix(vec3(0.18, 0.5, 0.1), vec3(0.7, 0.9, 0.35), vSeed);
  vec3 col = mix(root, tip, vTip) * (0.8 + 0.4 * vSeed);
  float sheen = pow(max(sin(gl_FragCoord.x * 0.02 - time * 2.0), 0.0), 8.0);
  col += sheen * vTip * vec3(0.12, 0.14, 0.05);
  gl_FragColor = vec4(col, 1.0);
}
`;

// The object: a cube as OBJ text, in the format the Objects window saves. Its faces are quads; the drawing splits each one into triangles.
const OBJECT_OBJ = [
  'v -0.5 -0.5 -0.5',
  'v 0.5 -0.5 -0.5',
  'v 0.5 0.5 -0.5',
  'v -0.5 0.5 -0.5',
  'v -0.5 -0.5 0.5',
  'v 0.5 -0.5 0.5',
  'v 0.5 0.5 0.5',
  'v -0.5 0.5 0.5',
  'f 1 4 3 2',
  'f 5 6 7 8',
  'f 1 5 8 4',
  'f 2 3 7 6',
  'f 4 8 7 3',
  'f 1 2 6 5'
].join('\n');

// Where the object sits and how it turns. Spin is in radians per second around Y, tilt is a fixed angle around X.
const OBJECT_POSITION = [0, 0, 0];
const OBJECT_SCALE = 1;
const OBJECT_TILT = -0.35;
const OBJECT_SPIN_SPEED = 0.8;
const CAMERA_DISTANCE = 3;

// The object program. A vertex shader that declares 'model' (vec3) draws the object, with the matrix 'transform' (mat4) that the app sets.
// Paste both into the editors and press Recompile to see the cube turn in the middle of the window.
const objectVertex = `
precision mediump float;
attribute vec3 model;
uniform mat4 transform;
varying vec3 vModel;
void main() {
  vModel = model;
  gl_Position = transform * vec4(model, 1.0);
}
`;

const objectFragment = `
precision mediump float;
varying vec3 vModel;
void main() {
  vec3 col = vModel + vec3(0.5);
  gl_FragColor = vec4(col, 1.0);
}
`;

// GLSL syntax highlighting for the editors: a coloured layer behind the transparent textarea.
const GLSL_KEYWORDS = /\b(if|else|for|while|do|return|break|continue|discard|const|uniform|attribute|varying|in|out|inout|struct|precision|highp|mediump|lowp|void|true|false)\b/g;
const GLSL_TYPES = /\b(bool|int|float|vec[234]|ivec[234]|bvec[234]|mat[234]|sampler2D|samplerCube)\b/g;
const GLSL_BUILTINS = /\b(sin|cos|tan|asin|acos|atan|pow|exp|log|exp2|log2|sqrt|inversesqrt|abs|sign|floor|ceil|fract|mod|min|max|clamp|mix|step|smoothstep|length|distance|dot|cross|normalize|reflect|refract|texture2D|gl_FragCoord|gl_FragColor|gl_Position)\b/g;

// A stable pseudo-random number from 0 to 1 for a whole number, so the field looks the same on every run.
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Reads OBJ text (v and f lines) into the corners of its triangles: three floats (x, y, z) per corner.
// A face with more than three corners is split into triangles fanned from its first corner.
function objTriangles(text) {
  const positions = [];
  const corners = [];
  text.split(/\r?\n/).forEach((line) => {
    const parts = line.trim().split(/\s+/);
    if (parts[0] === 'v') {
      positions.push(parts.slice(1, 4).map(Number));
    } else if (parts[0] === 'f') {
      // Each corner is a vertex number, optionally followed by slashes and more numbers (1/2/3). A negative number counts back from the last vertex.
      const ids = parts.slice(1).map((part) => {
        const id = parseInt(part, 10);
        return id < 0 ? positions.length + id + 1 : id;
      });
      for (let k = 1; k + 1 < ids.length; k++) {
        for (const id of [ids[0], ids[k], ids[k + 1]]) {
          const vertex = positions[id - 1];
          if (!vertex) {
            throw new Error('A face uses vertex ' + id + ', which is not in the file.');
          }
          corners.push(vertex[0], vertex[1], vertex[2]);
        }
      }
    }
  });
  return new Float32Array(corners);
}

// 4 x 4 matrices, stored in the column-major order WebGL expects.
function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += a[k * 4 + r] * b[c * 4 + k];
      }
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function mat4Translate(x, y, z) {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

function mat4Scale(s) {
  return new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]);
}

function mat4RotateX(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function mat4RotateY(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function mat4Perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0
  ]);
}

// The object's matrix for this moment: scale, tilt, spin and position, then the camera and the projection.
function objectMatrix(seconds, aspect) {
  const scale = mat4Scale(OBJECT_SCALE);
  const tilt = mat4RotateX(OBJECT_TILT);
  const spin = mat4RotateY(seconds * OBJECT_SPIN_SPEED);
  const place = mat4Translate(OBJECT_POSITION[0], OBJECT_POSITION[1], OBJECT_POSITION[2]);
  const model = mat4Multiply(place, mat4Multiply(spin, mat4Multiply(tilt, scale)));
  const view = mat4Translate(0, 0, -CAMERA_DISTANCE);
  const projection = mat4Perspective(Math.PI / 4, aspect, 0.1, 100);
  return mat4Multiply(projection, mat4Multiply(view, model));
}

// Sets up one editor (a code-editor component with the given id). Returns its textarea, or null.
function setupEditor(id, initial) {
  const wrap = document.getElementById(id);
  const textarea = wrap ? wrap.querySelector('.code-editor') : null;
  const highlight = wrap ? wrap.querySelector('.code-highlight code') : null;
  if (!textarea || !highlight) {
    return null;
  }
  const layer = highlight.parentElement;

  function refreshHighlight() {
    // A trailing newline keeps the layer the same height as the textarea when the last line is empty.
    highlight.innerHTML = highlightGlsl(textarea.value) + '\n';
  }

  function syncScroll() {
    layer.scrollTop = textarea.scrollTop;
    layer.scrollLeft = textarea.scrollLeft;
  }

  textarea.value = initial.replace(/^\n/, '');
  textarea.addEventListener('input', refreshHighlight);
  textarea.addEventListener('scroll', syncScroll);
  refreshHighlight();
  return textarea;
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightGlsl(source) {
  // Comments and preprocessor lines are matched first so keywords inside them are not coloured.
  const pattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(^[ \t]*#[^\n]*)|(\b\d+(\.\d*)?([eE][+-]?\d+)?\b)/gm;
  let out = '';
  let last = 0;
  let m;
  while ((m = pattern.exec(source)) !== null) {
    out += highlightWords(source.slice(last, m.index));
    const cls = m[1] ? 'hl-comment' : m[2] ? 'hl-preproc' : 'hl-number';
    out += '<span class="' + cls + '">' + escapeHtml(m[0]) + '</span>';
    last = m.index + m[0].length;
  }
  out += highlightWords(source.slice(last));
  return out;
}

function highlightWords(text) {
  return escapeHtml(text)
    .replace(GLSL_KEYWORDS, '<span class="hl-keyword">$1</span>')
    .replace(GLSL_TYPES, '<span class="hl-type">$1</span>')
    .replace(GLSL_BUILTINS, '<span class="hl-builtin">$1</span>');
}

const fragmentEditor = setupEditor('fragment-source', fragmentDefault);
const vertexEditor = setupEditor('vertex-source', vertexDefault);

// Shows each stage's error under its own editor (an empty string clears it).
function showErrors(result) {
  const vertexLine = document.getElementById('vertex-error');
  const fragmentLine = document.getElementById('fragment-error');
  if (vertexLine) {
    vertexLine.textContent = result.vertexError || '';
  }
  if (fragmentLine) {
    fragmentLine.textContent = result.fragmentError || '';
  }
}

// WebGL: one context for the surface.
const gl = surface.getContext('webgl');

if (!gl) {
  document.body.textContent = 'WebGL is not available on this computer.';
} else {
  // Depth testing: triangles closer to the viewer hide the ones behind them. The depth buffer is cleared every frame.
  gl.enable(gl.DEPTH_TEST);

  // The vertices of every grass blade, built once from the cells. Each cell's jitter, height and lean come from hash(), so the field is the same on every run.
  const data = [];
  for (let j = 0; j < CELLS_Y; j++) {
    for (let i = 0; i < CELLS_X; i++) {
      const id = j * CELLS_X + i;
      const seed = hash(id * 3 + 1);
      const u = (i + 0.5 + (hash(id * 3 + 2) - 0.5) * 0.9) / CELLS_X;
      const v = (j + 0.5 + (hash(id * 3 + 3) - 0.5) * 0.9) / CELLS_Y;
      const x = -1.1 + 2.2 * u;
      const baseY = FIELD_BOTTOM + (FIELD_TOP - FIELD_BOTTOM) * v;
      const near = 1 - v;
      const height = (0.06 + 0.16 * near) * (0.7 + 0.6 * seed);
      const halfWidth = 0.005 + 0.004 * near;
      const lean = (hash(id * 3 + 4) - 0.5) * 0.05;
      data.push(x - halfWidth, baseY, 0, seed);
      data.push(x + halfWidth, baseY, 0, seed);
      data.push(x + lean, baseY + height, 1, seed);
    }
  }
  const vertexCount = data.length / FLOATS_PER_VERTEX;

  const bladeBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bladeBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);

  // The triangles of the object, built once from its OBJ text. Each corner is three floats: x, y, z. No index buffer is needed, so the size of the model is not limited by index width.
  const objectCorners = objTriangles(OBJECT_OBJ);
  const objectCount = objectCorners.length / 3;
  const objectBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, objectBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, objectCorners, gl.STATIC_DRAW);

  // A full-screen quad (two triangles in clip space), drawn for programs that don't declare 'blade' or 'model'.
  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      return { error: log };
    }
    return { shader: shader };
  }

  // Builds a program from both sources. Both are compiled, so both editors can report errors at once.
  // The running program is only replaced when everything compiles and links. A link error is shown under the fragment editor.
  function build(vertexSource, fragmentSource) {
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    if (vertex.error || fragment.error) {
      if (vertex.shader) gl.deleteShader(vertex.shader);
      if (fragment.shader) gl.deleteShader(fragment.shader);
      return { vertexError: vertex.error || '', fragmentError: fragment.error || '' };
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
      return { fragmentError: log };
    }
    if (gl.getAttribLocation(program, 'position') < 0 && gl.getAttribLocation(program, 'model') < 0) {
      gl.deleteProgram(program);
      return { vertexError: 'The vertex shader needs an attribute named position (vec2), or model (vec3) to draw the object.' };
    }
    return { program: program };
  }

  // The running program, its uniform locations and what it draws.
  let active = null;

  function use(program) {
    gl.useProgram(program);
    // A program that declares 'model' draws the object. One that declares 'blade' draws the grass blades. Any other program draws the full-screen quad.
    const model = gl.getAttribLocation(program, 'model');
    const blade = gl.getAttribLocation(program, 'blade');
    const position = gl.getAttribLocation(program, 'position');
    let buffer;
    let stride;
    let count;
    if (model >= 0) {
      buffer = objectBuffer;
      stride = 12;
      count = objectCount;
    } else if (blade >= 0) {
      buffer = bladeBuffer;
      stride = FLOATS_PER_VERTEX * 4;
      count = vertexCount;
    } else {
      buffer = quadBuffer;
      stride = 8;
      count = 6;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (model >= 0) {
      gl.enableVertexAttribArray(model);
      gl.vertexAttribPointer(model, 3, gl.FLOAT, false, stride, 0);
    } else {
      if (position >= 0) {
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, stride, 0);
      }
      if (blade >= 0) {
        gl.enableVertexAttribArray(blade);
        gl.vertexAttribPointer(blade, 2, gl.FLOAT, false, stride, 8);
      }
    }
    active = {
      program: program,
      count: count,
      time: gl.getUniformLocation(program, 'time'),
      resolution: gl.getUniformLocation(program, 'resolution'),
      transform: gl.getUniformLocation(program, 'transform'),
      // iChannel0 to iChannel3 are null when the shader doesn't declare them, so only the declared ones are bound.
      channels: [0, 1, 2, 3].map((i) => gl.getUniformLocation(program, 'iChannel' + i))
    };
  }

  const start = performance.now();

  const first = build(vertexDefault, fragmentDefault);
  if (first.program) {
    use(first.program);
  }
  showErrors(first);

  function frame() {
    if (active) {
      const seconds = (performance.now() - start) / 1000;
      gl.viewport(0, 0, surface.width, surface.height);
      gl.clearColor(0.05, 0.1, 0.18, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(active.resolution, surface.width, surface.height);
      gl.uniform1f(active.time, seconds);
      // A program that declares 'transform' gets the object's matrix: projection, camera, position, tilt and spin.
      if (active.transform) {
        gl.uniformMatrix4fv(active.transform, false, objectMatrix(seconds, surface.width / Math.max(surface.height, 1)));
      }
      // The chosen textures (set by textures.js) go on texture units 0 to 3 as iChannel0 to iChannel3, for each channel the shader declares.
      for (let i = 0; i < 4; i++) {
        const slot = window.xeChannels ? window.xeChannels[i] : null;
        if (active.channels[i] && slot) {
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, slot.texture);
          gl.uniform1i(active.channels[i], i);
        }
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.drawArrays(gl.TRIANGLES, 0, active.count);
    }

    frames++;
    const now = performance.now();
    if (now - lastReport >= 1000) {
      fpsLabel.textContent = Math.round((frames * 1000) / (now - lastReport)) + ' fps';
      frames = 0;
      lastReport = now;
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Recompile: builds both shaders from the editors' text. A failed build keeps the running shaders.
  function recompile() {
    if (!fragmentEditor || !vertexEditor) {
      return;
    }
    const result = build(vertexEditor.value, fragmentEditor.value);
    showErrors(result);
    if (result.program) {
      const old = active ? active.program : null;
      use(result.program);
      if (old) {
        gl.deleteProgram(old);
      }
    }
  }

  // Recompile button: applies the editors' text to the running shaders.
  const recompileButton = document.getElementById('editor-recompile');
  if (recompileButton) {
    recompileButton.addEventListener('click', recompile);
  }
}

// Show or hide the editor panel with a sliding transition (the CSS animates the transform).
const panel = document.getElementById('editor-panel');
const toggle = document.getElementById('editor-toggle');

if (panel && toggle) {
  toggle.addEventListener('click', () => {
    const hidden = panel.classList.toggle('hidden');
    toggle.textContent = hidden ? 'Show editor' : 'Hide editor';
    toggle.setAttribute('aria-expanded', hidden ? 'false' : 'true');
  });
}
