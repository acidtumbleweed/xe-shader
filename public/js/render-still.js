// The Render button: a still picture of the running shader at a chosen size and quality, built up on the stage and
// saved as a PNG, or a video of it (video.js) saved as an MP4 (through the save dialog in the desktop app, as a
// download in a browser).

import { $, $$, store } from './dom.js';
import { recordVideo, canEncode } from './video.js';

export const SIZES = [
  ['stage', 'The stage'],
  ['1280x720', '1280 × 720'],
  ['1920x1080', '1920 × 1080'],
  ['2560x1440', '2560 × 1440'],
  ['3840x2160', '3840 × 2160 (4K)'],
  ['2048x2048', '2048 × 2048'],
];
export const SAMPLES = [[1, 'Draft (1)'], [16, 'Good (16)'], [64, 'Fine (64)'], [256, 'Best (256)']];
export const VIDEO_SAMPLES = [[1, 'Draft (1)'], [4, 'Good (4)'], [16, 'Fine (16)'], [64, 'Best (64)']];
export const LENGTHS = [[3, '3 s'], [5, '5 s'], [10, '10 s'], [20, '20 s'], [30, '30 s'], [60, '1 min']];
export const RATES = [[24, '24 fps'], [30, '30 fps'], [60, '60 fps']];

const fill = (select, list, key, fallback) => {
  select.replaceChildren(...list.map(([value, label]) => new Option(label, value)));
  select.value = store.get(key, fallback);
  if (select.selectedIndex < 0) select.value = fallback;
  select.onchange = () => store.set(key, select.value);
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
  const kind = $('#render-kind');
  fill(size, SIZES, 'xe-shader.render-size', '1920x1080');
  fill($('#render-length'), LENGTHS, 'xe-shader.render-length', '5');
  fill($('#render-fps'), RATES, 'xe-shader.render-fps', '30');
  kind.value = store.get('xe-shader.render-kind', 'picture');
  // Picture and video keep their own quality: a video renders every sample of every frame.
  const showKind = () => {
    const video = kind.value === 'video';
    store.set('xe-shader.render-kind', kind.value);
    $$('[data-video]').forEach((e) => { e.hidden = !video; });
    if (video) fill(samples, VIDEO_SAMPLES, 'xe-shader.render-video-samples', '4');
    else fill(samples, SAMPLES, 'xe-shader.render-samples', '64');
  };
  kind.addEventListener('change', showKind);
  showKind();
  let still = null;
  let video = null;   // a video being made: { cancel(), done, … }
  let made = null;    // what Save saves: { kind: 'png', still } or { kind: 'mp4', blob }

  const showSetup = () => {
    setup.hidden = false;
    runRow.hidden = true;
  };
  const close = () => {
    if (video) video.cancel();
    video = null;
    made = null;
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
    if (kind.value === 'video') return startVideo(width, height);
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
      made = { kind: 'png', still: mine };
      label.textContent = width + '×' + height + ' · done in ' + seconds.toFixed(1) + ' s';
      cancel.hidden = true;
      save.hidden = back.hidden = false;
      save.focus();
    }, () => {});
  });

  function startVideo(width, height) {
    if (!canEncode()) {
      label.textContent = 'Video needs WebCodecs, which this window lacks.';
      runRow.hidden = false;
      return;
    }
    const fps = Number($('#render-fps').value);
    const seconds = Number($('#render-length').value);
    try {
      video = recordVideo(renderer, { width, height, fps, seconds, samples: Number(samples.value), onProgress: (n, of) => {
        progress.value = n / of;
        const secs = (performance.now() - started) / 1000;
        const left = Math.round((secs / n) * (of - n));
        label.textContent = video.width + '×' + video.height + ' · frame ' + n + ' of ' + of + ' · ' + left + ' s left';
      } });
    } catch (err) {
      label.textContent = err.message;
      runRow.hidden = false;
      return;
    }
    const started = performance.now();
    setup.hidden = true;
    runRow.hidden = false;
    save.hidden = back.hidden = true;
    cancel.hidden = false;
    progress.value = 0;
    label.textContent = video.width + '×' + video.height + ' · ' + video.frames + ' frames · starting';
    const mine = video;
    mine.done.then((blob) => {
      if (video !== mine) return;
      made = { kind: 'mp4', blob };
      progress.value = 1;
      label.textContent = mine.width + '×' + mine.height + ' · ' + mine.frames + ' frames · ' + (blob.size / 1e6).toFixed(1) + ' MB · done in ' + ((performance.now() - started) / 1000).toFixed(0) + ' s';
      cancel.hidden = true;
      save.hidden = back.hidden = false;
      save.focus();
    }, (err) => {
      if (video !== mine || err.message === 'cancelled') return;
      label.textContent = err.message;
      cancel.hidden = true;
      back.hidden = false;
    });
  }

  save.addEventListener('click', async () => {
    if (!made) return;
    const ext = made.kind;
    const type = ext === 'mp4' ? 'video/mp4' : 'image/png';
    const file = (name() || 'render').replace(/[^\w .-]+/g, '').trim() + '.' + ext;
    save.disabled = true;
    try {
      let to = null;
      if (window.phpxe) {
        to = await window.phpxe.dialog.save({ title: ext === 'mp4' ? 'Save the video' : 'Save the picture', name: file, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
        if (!to) return;
        if (!new RegExp('\\.' + ext + '$', 'i').test(to)) to += '.' + ext;
      }
      const blob = made.kind === 'mp4' ? made.blob : await made.still.png();
      if (to) {
        const r = await fetch('/renders?' + new URLSearchParams({ to }), { method: 'POST', body: blob, headers: { 'Content-Type': type } });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'It was not saved.');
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
