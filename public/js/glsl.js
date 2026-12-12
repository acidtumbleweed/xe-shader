// GLSL syntax highlighting: markup for the coloured layer behind an editor's transparent textarea.

const KEYWORDS = /\b(if|else|for|while|do|return|break|continue|discard|const|uniform|attribute|varying|in|out|inout|struct|precision|highp|mediump|lowp|void|true|false)\b/g;
const TYPES = /\b(bool|int|float|vec[234]|ivec[234]|bvec[234]|mat[234]|sampler2D|samplerCube)\b/g;
const BUILTINS = /\b(sin|cos|tan|asin|acos|atan|radians|degrees|pow|exp|log|exp2|log2|sqrt|inversesqrt|abs|sign|floor|ceil|fract|mod|min|max|clamp|mix|step|smoothstep|length|distance|dot|cross|normalize|faceforward|reflect|refract|texture2D|textureCube|dFdx|dFdy|fwidth|gl_FragCoord|gl_FragColor|gl_Position|gl_PointSize)\b/g;
// Comments and preprocessor lines first, so words inside them are not coloured; then numbers.
const TOKENS = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(^[ \t]*#[^\n]*)|(\b\d+(?:\.\d*)?(?:[eE][+-]?\d+)?\b|\.\d+\b)/gm;

export function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function words(text) {
  return escapeHtml(text)
    .replace(KEYWORDS, '<span class="hl-keyword">$1</span>')
    .replace(TYPES, '<span class="hl-type">$1</span>')
    .replace(BUILTINS, '<span class="hl-builtin">$1</span>');
}

export function highlight(source) {
  let out = '';
  let last = 0;
  TOKENS.lastIndex = 0;
  let m;
  while ((m = TOKENS.exec(source)) !== null) {
    out += words(source.slice(last, m.index));
    const cls = m[1] ? 'hl-comment' : m[2] ? 'hl-preproc' : 'hl-number';
    out += '<span class="' + cls + '">' + escapeHtml(m[0]) + '</span>';
    last = m.index + m[0].length;
  }
  return out + words(source.slice(last));
}

// "ERROR: 0:12: 'foo' : undeclared identifier" → the line numbers WebGL names (1-based).
export function errorLines(log) {
  const lines = new Set();
  for (const m of String(log || '').matchAll(/ERROR:\s*\d+:(\d+):/g)) {
    lines.add(Number(m[1]));
  }
  return [...lines];
}
