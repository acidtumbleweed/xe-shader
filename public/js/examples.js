// Shaders to start from, chosen in the editor's Examples menu. The vertex shader's attributes decide what is drawn:
//   position (vec2)          a quad covering the canvas
//   position + blade (vec2)  a field of grass blades
//   model (vec3)             the 3D object, with uniform mat4 transform
// Every program can use time, resolution, and the Shadertoy names iTime, iTimeDelta, iFrame, iResolution, iMouse and
// iChannel0–3.

const QUAD_VERTEX = `precision mediump float;
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

export const EXAMPLES = [
  {
    name: 'Spinning cube',
    vertex: `precision mediump float;
attribute vec3 model;
uniform mat4 transform;
varying vec3 vModel;
void main() {
  vModel = model;
  gl_Position = transform * vec4(model, 1.0);
}
`,
    fragment: `precision mediump float;
varying vec3 vModel;
void main() {
  vec3 col = vModel + vec3(0.5);
  gl_FragColor = vec4(col, 1.0);
}
`,
  },
  {
    name: 'Plasma (Shadertoy style)',
    vertex: QUAD_VERTEX,
    fragment: `precision mediump float;
uniform vec3 iResolution;
uniform float iTime;
uniform vec4 iMouse;

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
  vec2 m = iMouse.z > 0.0 ? (iMouse.xy / iResolution.xy - 0.5) * 4.0 : vec2(0.0);
  float t = iTime * 0.6;
  float v = sin(uv.x * 6.0 + t + m.x) + sin(uv.y * 5.0 - t + m.y)
          + sin((uv.x + uv.y) * 4.0 + t * 1.3) + sin(length(uv) * 9.0 - t * 2.0);
  vec3 col = 0.5 + 0.5 * cos(v * 1.2 + vec3(0.0, 2.1, 4.2));
  fragColor = vec4(col, 1.0);
}

void main() {
  mainImage(gl_FragColor, gl_FragCoord.xy);
}
`,
  },
  {
    name: 'Ray-marched spheres',
    vertex: QUAD_VERTEX,
    fragment: `precision highp float;
uniform vec3 iResolution;
uniform float iTime;

float scene(vec3 p) {
  vec3 q = mod(p + 2.0, 4.0) - 2.0;
  return length(q) - 0.8 - 0.15 * sin(iTime + p.z * 0.5);
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.001, 0.0);
  return normalize(vec3(scene(p + e.xyy) - scene(p - e.xyy),
                        scene(p + e.yxy) - scene(p - e.yxy),
                        scene(p + e.yyx) - scene(p - e.yyx)));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * iResolution.xy) / iResolution.y;
  vec3 ro = vec3(0.0, 0.0, iTime * 2.0);
  vec3 rd = normalize(vec3(uv, 1.2));
  float t = 0.0;
  for (int i = 0; i < 96; i++) {
    float d = scene(ro + rd * t);
    if (d < 0.001 || t > 60.0) break;
    t += d;
  }
  vec3 col = vec3(0.02, 0.03, 0.06);
  if (t < 60.0) {
    vec3 n = normalAt(ro + rd * t);
    float light = max(dot(n, normalize(vec3(0.6, 0.8, -0.4))), 0.0);
    col = mix(vec3(0.1, 0.3, 0.6), vec3(1.0, 0.8, 0.5), light) * exp(-0.04 * t);
  }
  gl_FragColor = vec4(pow(col, vec3(0.4545)), 1.0);
}
`,
  },
  {
    name: 'Grass field',
    vertex: `precision mediump float;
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
`,
    fragment: `precision mediump float;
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
`,
  },
  {
    name: 'Texture in iChannel0',
    vertex: QUAD_VERTEX,
    fragment: `precision mediump float;
uniform vec2 resolution;
uniform float time;
uniform sampler2D iChannel0;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  uv += 0.01 * vec2(sin(uv.y * 20.0 + time), cos(uv.x * 20.0 + time));
  gl_FragColor = texture2D(iChannel0, uv);
}
`,
  },
];
