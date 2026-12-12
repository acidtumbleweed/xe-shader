// A generator window (/tools/<name>): only its generator, no shader running behind it.

import { $, $$ } from './dom.js';
import { TOOLS } from './windows.js';
import { setupObjects } from './objects.js';
import { setupMaterials } from './materials.js';

const tool = document.body.dataset.page;
document.title = (TOOLS[tool] || 'Tools') + ' · xe-shader';
$$('[data-tool]').forEach((section) => {
  section.hidden = section.dataset.tool !== tool;
});

if (tool === 'objects') setupObjects();
if (tool === 'materials') setupMaterials();

$('#tool-close').addEventListener('click', () => {
  const win = window.phpxe && window.phpxe.window;
  if (win) win.close();
  else window.close();
});
