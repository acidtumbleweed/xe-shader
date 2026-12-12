// Shows the graphics device the render surface uses, in the toolbar. Runs after the page is parsed, so the canvas and the toolbar exist.
// Wrapped in a function so its names stay local: classic scripts share one global scope with app.js.
(function () {
  const surface = document.getElementById('surface');
  const label = document.getElementById('renderer');

  // getContext returns the context app.js already created for this canvas, so this reads the same device.
  const gl = surface && label ? surface.getContext('webgl') : null;

  if (gl) {
    // The unmasked renderer names the actual GPU (for example NVIDIA GeForce ...). Without the extension, WebGL only gives a generic name.
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const software = /llvmpipe|swiftshader|software/i.test(name);
    label.textContent = name + (software ? ' (software: not the GPU)' : '');
    label.title = 'Graphics device: ' + name;
  }
})();
