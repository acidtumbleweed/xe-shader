// How many pixels the shader renders. A full-window fragment shader costs about one run per pixel, so a 4K screen at
// 2× density asks for 33 million runs a frame: that is what made big windows choppy. The canvas always fills its area
// on screen; this picks the size of the image drawn into it, and the browser scales it up.
//
// Modes: 'auto' keeps the frame rate smooth by rendering fewer pixels when frames come late and more when there is room;
// a number (1, 0.75, 0.5, 0.25) renders that share of the screen's own pixels.

export const MODES = [
  ['auto', 'Auto'],
  [1, 'Full'],
  [0.75, '75%'],
  [0.5, '50%'],
  [0.25, '25%'],
];

const START_PIXELS = 2_000_000;   // auto starts around 1080p worth of pixels and works up or down from there
const MIN_PIXELS = 160_000;       // never below about 530 × 300
const MIN_RATIO = 0.2;            // nor below a fifth of a CSS pixel
const WINDOW = 24;                // frames per judgement
const SETTLE_MS = 400;            // ignore frames right after a change: the first ones after a resize are slow
const RAISE_AFTER_MS = 2500;      // smooth for this long before trying more pixels
const CEILING_MS = 20_000;        // a size that was too slow isn't tried again for this long

export class Resolution {
  constructor(mode = 'auto') {
    this.setMode(mode);
  }

  setMode(mode) {
    this.mode = mode === 'auto' ? 'auto' : Math.min(1, Math.max(0.1, Number(mode) || 1));
    this.budget = START_PIXELS;
    this.ceiling = Infinity;
    this.ceilingUntil = 0;
    this.frameMs = 1000 / 60;   // the display's own frame time, learnt from the fastest frames seen
    this.samples = [];
    this.changedAt = -Infinity;
    this.lastRatio = 0;
  }

  // Device pixels per CSS pixel to render at for an area of w × h CSS pixels on a screen of density dpr.
  ratio(w, h, dpr) {
    const max = Math.max(dpr, MIN_RATIO);
    if (this.mode !== 'auto') {
      return Math.max(MIN_RATIO, dpr * this.mode);
    }
    const area = Math.max(1, w * h);
    const r = Math.sqrt(Math.max(this.budget, MIN_PIXELS) / area);
    return Math.min(max, Math.max(MIN_RATIO, r));
  }

  // Called once a frame with the time since the last frame. Returns true when the ratio should be worked out again.
  frame(dt, now, w, h, dpr) {
    if (this.mode !== 'auto' || !(dt > 0) || dt > 1000) {
      return false;   // a pause (hidden window, a breakpoint) says nothing about the shader
    }
    if (now - this.changedAt < SETTLE_MS) {
      return false;
    }
    this.samples.push(dt);
    if (this.samples.length < WINDOW) {
      return false;
    }
    const sorted = this.samples.slice().sort((a, b) => a - b);
    this.samples = [];
    const median = sorted[sorted.length >> 1];
    this.frameMs = Math.min(Math.max(sorted[2], 1000 / 360), this.frameMs * 1.02 + 0.01);
    if (now > this.ceilingUntil) {
      this.ceiling = Infinity;
    }

    const area = Math.max(1, w * h);
    const pixels = area * this.ratio(w, h, dpr) ** 2;
    if (median > this.frameMs * 1.3) {
      // Late frames: render fewer pixels, in proportion to how late, and don't come back up to this size for a while.
      this.ceiling = pixels * 0.9;
      this.ceilingUntil = now + CEILING_MS;
      this.budget = Math.max(MIN_PIXELS, pixels * Math.max(0.45, (this.frameMs / median) * 0.9));
      return this.changed(now, w, h, dpr);
    }
    if (median < this.frameMs * 1.1 && now - this.changedAt > RAISE_AFTER_MS && pixels < area * dpr * dpr * 0.98) {
      const next = Math.min(pixels * 1.3, this.ceiling, area * dpr * dpr);
      if (next > pixels * 1.05) {
        this.budget = next;
        return this.changed(now, w, h, dpr);
      }
    }
    return false;
  }

  changed(now, w, h, dpr) {
    this.changedAt = now;
    const r = this.ratio(w, h, dpr);
    const moved = Math.abs(r - this.lastRatio) > 0.01;
    this.lastRatio = r;
    return moved;
  }
}
