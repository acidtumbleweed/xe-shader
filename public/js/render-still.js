// The Render button: a still picture of the running shader at a chosen size and quality, built up on the stage and
// saved as a PNG (through the save dialog in the desktop app, as a download in a browser).

import { $, store } from './dom.js';

export const SIZES = [
  ['stage', 'The stage'],
  ['1280x720', '1280 × 720'],
  ['1920x1080', '1920 × 1080'],
  ['2560x1440', '2560 × 1440'],
  ['3840x2160', '3840 × 2160 (4K)'],
  ['2048x2048', '2048 × 2048'],
];
export const SAMPLES = [[1, 'Draft (1)'], [16, 'Good (16)'], [64, 'Fine (64)'], [256, 'Best (256)']];

const fill = (select, list, key, fallback) => {
  for (const [value, label] of list) select.append(new Option(label, value));
  select.value = store.get(key, fallback);
  select.addEventListener('change', () => store.set(key, select.value));
};

// The size to render, in pixels: the stage's own pixels or a fixed size.
export function sizeOf(value, canvas, dpr) {
  if (value !== 'stage') return value.split('x').map(Number);
  return [Math.round(canvas.clientWidth * dpr), Math.round(canvas.clientHeight * dpr)];
}

export function setupRender({ renderer, name }) {
  const box = $('#render-box');
  const size = $('#render-size');
  const samples = $('#render-samples');
  const setup = $('#render-setup');
  const runRow = $('#render-run');
  const progress = $('#render-progress');
  const label = $('#render-label');
  const cancel = $('#render-cancel');
  const save = $('#render-save');
  const back = $('#render-back');
  fill(size, SIZES, 'xe-shader.render-size', '1920x1080');
  fill(samples, SAMPLES, 'xe-shader.render-samples', '64');
  let still = null;

  const showSetup = () => {
    setup.hidden = false;
    runRow.hidden = true;
  };
  const close = () => {
    renderer.closeStill();
    still = null;
    box.hidden = true;
    showSetup();
  };
  $('#render-open').addEventListener('click', () => {
    if (!renderer.ok) return;
    box.hidden = !box.hidden;
    if (box.hidden) close();
  });
  $('#render-close').addEventListener('click', close);
  back.addEventListener('click', close);
  cancel.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !box.hidden) close();
  });

  $('#render-start').addEventListener('click', () => {
    const [width, height] = sizeOf(size.value, renderer.canvas, window.devicePixelRatio || 1);
    try {
      still = renderer.renderStill({ width, height, samples: Number(samples.value) });
    } catch (err) {
      label.textContent = err.message;
      setup.hidden = runRow.hidden = false;
      return;
    }
    setup.hidden = true;
    runRow.hidden = false;
    save.hidden = back.hidden = true;
    cancel.hidden = false;
    progress.value = 0;
    label.textContent = width + '×' + height + ' · starting';
    const started = performance.now();
    still.addEventListener('progress', ({ detail }) => {
      progress.value = detail.fraction;
      const secs = (performance.now() - started) / 1000;
      const left = detail.fraction > 0.02 ? Math.round(secs / detail.fraction - secs) : null;
      label.textContent = width + '×' + height + ' · sample ' + Math.min(detail.sample + 1, detail.samples) + ' of ' + detail.samples + (left !== null ? ' · ' + left + ' s left' : '');
    });
    const mine = still;
    still.done.then((seconds) => {
      if (still !== mine) return;
      progress.value = 1;
      label.textContent = width + '×' + height + ' · done in ' + seconds.toFixed(1) + ' s';
      cancel.hidden = true;
      save.hidden = back.hidden = false;
      save.focus();
    }, () => {});
  });

  save.addEventListener('click', async () => {
    if (!still) return;
    const file = (name() || 'render').replace(/[^\w .-]+/g, '').trim() + '.png';
    save.disabled = true;
    try {
      let to = null;
      if (window.phpxe) {
        to = await window.phpxe.dialog.save({ title: 'Save the picture', name: file, filters: [{ name: 'PNG', extensions: ['png'] }] });
        if (!to) return;
        if (!/\.png$/i.test(to)) to += '.png';
      }
      const blob = await still.png();
      if (to) {
        const r = await fetch('/renders?' + new URLSearchParams({ to }), { method: 'POST', body: blob, headers: { 'Content-Type': 'image/png' } });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'The picture was not saved.');
        label.textContent = 'Saved ' + data.to.split(/[\\/]/).pop();
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
    } catch (err) {
      label.textContent = err.message;
    } finally {
      save.disabled = false;
    }
  });
}
