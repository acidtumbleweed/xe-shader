// Video export: the running program rendered frame by frame at a fixed time step (so a slow scene still plays at full
// speed in the file), each frame a Still (samples smooth the edges and, spread over half a frame, blur motion),
// encoded as H.264 (else VP9, which Linux's WebKitGTK usually has when H.264 isn't installed) by WebCodecs and written into an MP4 by mp4.js. The frames show on the stage as they are made.

import { mp4 } from './mp4.js';

// H.264 profiles and levels to try, best first: High 5.2 (4K at 60), 5.1, 4.0, Main 4.0, Baseline 3.1.
// Then VP9 profile 0, 8 bits: levels 5.1, 4.1, 4.0, 3.1.
const CODECS = ['avc1.640034', 'avc1.640033', 'avc1.640028', 'avc1.4d0028', 'avc1.42e01f',
  'vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.40.08', 'vp09.00.31.08'];

export const canEncode = () => typeof window.VideoEncoder === 'function' && typeof window.VideoFrame === 'function';

// Bits a second for a size and frame rate: about 0.12 bits a pixel a frame, at least 2 Mbit/s.
export function bitrate(width, height, fps) {
  return Math.max(2e6, Math.round(width * height * fps * 0.12));
}

// H.264 needs even sizes.
export const even = (n) => Math.max(2, n - (n % 2));

async function configFor(width, height, fps) {
  for (const codec of CODECS) {
    // With the bit rate first; some encoders only take their own.
    const base = { codec, width, height, framerate: fps };
    if (codec.startsWith('avc1')) base.avc = { format: 'avc' };
    for (const config of [{ ...base, bitrate: bitrate(width, height, fps) }, base]) {
      try {
        const r = await VideoEncoder.isConfigSupported(config);
        if (r.supported) return { ...config, ...r.config, codec };
      } catch {
        // try the next
      }
    }
  }
  throw new Error('This device cannot encode H.264 or VP9 video at ' + width + ' × ' + height + '. On Linux, install '
    + 'GStreamer\'s encoders: sudo apt install gstreamer1.0-plugins-ugly gstreamer1.0-plugins-good gstreamer1.0-libav');
}

/**
 * Renders and encodes the video. { width, height, fps, seconds, samples, onProgress(frame, frames) }. Returns
 * { video: { cancel() }, done: a promise of the MP4 as a Blob } (rejected by cancel()).
 */
export function recordVideo(renderer, { width, height, fps, seconds, samples, onProgress = () => {} }) {
  if (!canEncode()) throw new Error('Video needs WebCodecs, which this window lacks.');
  width = even(width);
  height = even(height);
  const frames = Math.max(1, Math.round(fps * seconds));
  const still = renderer.renderStill({ width, height, samples, seconds: 0, blur: samples > 1 ? 0.5 / fps : 0 });
  let cancelled = false;

  const done = (async () => {
    const config = await configFor(width, height, fps);
    const chunks = [];
    let avcC = null;
    let failure = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta && meta.decoderConfig && meta.decoderConfig.description) avcC = meta.decoderConfig.description;
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({ data, key: chunk.type === 'key' });
      },
      error: (e) => { failure = e; },
    });
    encoder.configure(config);
    try {
      for (let i = 0; i < frames; i++) {
        if (i > 0) still.restart(i / fps);
        await still.done;
        if (cancelled) throw new Error('cancelled');
        if (failure) throw failure;
        const frame = new VideoFrame(still.canvas(), { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        frame.close();
        while (encoder.encodeQueueSize > 2) await new Promise((r) => setTimeout(r, 5));
        onProgress(i + 1, frames);
      }
      await encoder.flush();
      if (failure) throw failure;
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
    const vp9 = config.codec.startsWith('vp09') ? config.codec : null;
    if (!vp9 && !avcC) throw new Error('The encoder gave no H.264 header.');
    return new Blob([mp4(chunks, { width, height, fps, avcC, vp9 })], { type: 'video/mp4' });
  })();
  done.catch(() => {});

  return {
    width,
    height,
    frames,
    done,
    // The current frame as it builds, for progress within a frame.
    get still() { return still; },
    cancel() {
      cancelled = true;
      still.cancel();
    },
  };
}
