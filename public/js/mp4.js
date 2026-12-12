// A small MP4 writer: one H.264 or VP9 video track, every frame the same length, the frames in one chunk after the header.
// The encoded frames come from WebCodecs (VideoEncoder with avc format 'avc': length-prefixed NAL units, and the
// avcC record as the decoder config's description), so nothing here touches the video data itself.

const enc = new TextEncoder();
const TIMESCALE_PER_FRAME = 1000;

function concat(parts) {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const u8 = (...v) => new Uint8Array(v);
const u16 = (...v) => {
  const b = new Uint8Array(v.length * 2);
  v.forEach((n, i) => new DataView(b.buffer).setUint16(i * 2, n));
  return b;
};
const u32 = (...v) => {
  const b = new Uint8Array(v.length * 4);
  v.forEach((n, i) => new DataView(b.buffer).setUint32(i * 4, n >>> 0));
  return b;
};
const zeros = (n) => new Uint8Array(n);

export function box(type, ...parts) {
  const body = concat(parts);
  const head = new Uint8Array(8);
  new DataView(head.buffer).setUint32(0, body.length + 8);
  head.set(enc.encode(type), 4);
  return concat([head, body]);
}

const full = (type, version, flags, ...parts) => box(type, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

// The VP9 codec configuration (vpcC, from the VP-codec ISO-BMFF binding): profile, level, 8 bits 4:2:0, BT.709.
function vpcC(codec) {
  const [, profile = '00', level = '40', depth = '08'] = codec.split('.');
  return full('vpcC', 1, 0, u8(Number(profile), Number(level), (Number(depth) << 4) | (1 << 1), 1, 1, 1), u16(0));
}

// frames: [{ data: Uint8Array, key: boolean }] in order; avcC: the H.264 decoder config description, or vp9: the VP9
// codec string (its frames need no description). Returns the file's bytes.
export function mp4(frames, { width, height, fps, avcC, vp9 }) {
  const timescale = fps * TIMESCALE_PER_FRAME;
  const duration = frames.length * TIMESCALE_PER_FRAME;
  const ftyp = box('ftyp', enc.encode('isom'), u32(512), enc.encode(vp9 ? 'isomiso2mp41' : 'isomiso2avc1mp41'));
  const mdat = box('mdat', ...frames.map((f) => f.data));
  const firstSample = ftyp.length + 8;

  const entry = box(vp9 ? 'vp09' : 'avc1',
    zeros(6), u16(1),                // reserved, data reference index
    u16(0, 0), u32(0, 0, 0),         // pre-defined and reserved
    u16(width, height),
    u32(0x00480000, 0x00480000),     // 72 dpi
    u32(0), u16(1),                  // reserved, one frame per sample
    zeros(32),                       // compressor name
    u16(0x18, 0xffff),               // depth, pre-defined -1
    vp9 ? vpcC(vp9) : box('avcC', new Uint8Array(avcC)));

  const keys = [];
  frames.forEach((f, i) => f.key && keys.push(i + 1));
  const stbl = box('stbl',
    full('stsd', 0, 0, u32(1), entry),
    full('stts', 0, 0, u32(1, frames.length, TIMESCALE_PER_FRAME)),
    full('stss', 0, 0, u32(keys.length, ...keys)),
    full('stsc', 0, 0, u32(1, 1, frames.length, 1)),
    full('stsz', 0, 0, u32(0, frames.length, ...frames.map((f) => f.data.length))),
    full('stco', 0, 0, u32(1, firstSample)));

  const minf = box('minf',
    full('vmhd', 0, 1, u16(0, 0, 0, 0)),
    box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
    stbl);
  const mdia = box('mdia',
    full('mdhd', 0, 0, u32(0, 0, timescale, duration), u16(0x55c4, 0)),
    full('hdlr', 0, 0, u32(0), enc.encode('vide'), u32(0, 0, 0), enc.encode('VideoHandler\0')),
    minf);
  const trak = box('trak',
    full('tkhd', 0, 3, u32(0, 0, 1, 0, duration, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(width * 65536, height * 65536)),
    mdia);
  const moov = box('moov',
    full('mvhd', 0, 0, u32(0, 0, timescale, duration, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0), u32(2)),
    trak);
  return concat([ftyp, mdat, moov]);
}
