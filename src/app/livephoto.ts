/**
 * Builds the pair of files Apple Photos recognises as a Live Photo.
 *
 * A Live Photo is a still and a QuickTime movie that carry the same identifier:
 *   - the JPEG holds it in an Apple maker note (tag 17),
 *   - the movie holds it under `com.apple.quicktime.content.identifier`,
 *   - the movie also has a timed-metadata track marking which moment is the still.
 *
 * iOS additionally requires undocumented camera records (`live-photo-info`) before it will animate
 * a Live Photo on the Lock Screen. Those are the camera's own data, so they are not forged here, and the
 * interface says plainly that Lock Screen motion is not promised.
 */

const enc = new TextEncoder();
const cat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const u8 = (...v: number[]) => new Uint8Array(v);
const u16 = (v: number) => u8((v >> 8) & 255, v & 255);
const u32 = (v: number) => u8((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const zeros = (n: number) => new Uint8Array(n);
const box = (type: string, ...body: Uint8Array[]) => {
  const b = cat(...body);
  return cat(u32(b.length + 8), enc.encode(type), b);
};
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Insert an Exif segment holding only the pairing identifier. No camera make or model is claimed. */
export function tagJpeg(jpeg: Uint8Array, id: string): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('Not a JPEG');
  const value = cat(enc.encode(id), u8(0));
  // Maker note: header, byte order, one entry; offsets count from the start of the note.
  const noteHead = cat(enc.encode('Apple iOS'), u8(0, 0, 1), enc.encode('MM'));
  const noteIfd = cat(u16(1), u16(0x11), u16(2), u32(value.length), u32(noteHead.length + 2 + 12 + 4), u32(0));
  const note = cat(noteHead, noteIfd, value);
  const ifd0At = 8,
    exifAt = ifd0At + 2 + 12 + 4;
  const ifd0 = cat(u16(1), u16(0x8769), u16(4), u32(1), u32(exifAt), u32(0));
  const exif = cat(u16(1), u16(0x927c), u16(7), u32(note.length), u32(exifAt + 2 + 12 + 4), u32(0));
  const tiff = cat(enc.encode('MM'), u16(42), u32(8), ifd0, exif, note);
  const payload = cat(enc.encode('Exif'), u8(0, 0), tiff);
  return cat(jpeg.subarray(0, 2), u8(0xff, 0xe1), u16(payload.length + 2), payload, jpeg.subarray(2));
}

interface Atom {
  type: string;
  start: number;
  size: number;
}
const atoms = (b: Uint8Array, from = 0, to = b.length): Atom[] => {
  const d = view(b),
    out: Atom[] = [];
  for (let o = from; o + 8 <= to;) {
    let size = d.getUint32(o);
    if (size === 1) size = Number(d.getBigUint64(o + 8));
    if (size === 0) size = to - o;
    if (size < 8 || o + size > to) throw new Error('Damaged movie atom');
    out.push({ type: String.fromCharCode(...b.subarray(o + 4, o + 8)), start: o, size });
    o += size;
  }
  return out;
};

/**
 * Add the identifier and the still-time track to a finished .mov whose `moov` comes last.
 * New sample data is appended after it, so no existing chunk offset moves.
 */
export function tagMovie(movie: Uint8Array, id: string, stillSeconds: number): Uint8Array {
  const top = atoms(movie);
  const moov = top.find((a) => a.type === 'moov');
  if (!moov || top[top.length - 1] !== moov) throw new Error('Expected moov at the end of the movie');
  const inner = atoms(movie, moov.start + 8, moov.start + moov.size);
  const mvhd = movie.slice(inner[0].start, inner[0].start + inner[0].size);
  const md = view(mvhd);
  const v1 = mvhd[8] === 1;
  const timescale = md.getUint32(v1 ? 28 : 20);
  const duration = v1 ? Number(md.getBigUint64(32)) : md.getUint32(24);
  const nextAt = mvhd.length - 4;
  const trackId = md.getUint32(nextAt);
  md.setUint32(nextAt, trackId + 1);

  const videoTrak = inner.find((a) => a.type === 'trak')!;
  const tkhdV = atoms(movie, videoTrak.start + 8, videoTrak.start + videoTrak.size).find((a) => a.type === 'tkhd')!;
  const videoId = view(movie).getUint32(tkhdV.start + (movie[tkhdV.start + 8] === 1 ? 28 : 20));

  const matrix = cat(u32(0x10000), zeros(12), u32(0x10000), zeros(12), u32(0x40000000));
  const SCALE = 600,
    LEN = 1;
  const at = Math.max(1, Math.round(stillSeconds * timescale));
  const seg = Math.max(1, Math.round((LEN * timescale) / SCALE));
  const still = 'com.apple.quicktime.still-image-time';
  const keyEntry = box(
    String.fromCharCode(0, 0, 0, 1),
    box('keyd', enc.encode('mdta'), enc.encode(still)),
    box('dtyp', u32(0), u32(65)),
  );
  const stsd = box('stsd', u32(0), u32(1), box('mebx', zeros(6), u16(1), box('keys', keyEntry)));
  const sample = cat(u32(9), u32(1), u8(0xff));

  const build = (chunk: number) => {
    const stbl = box(
      'stbl',
      stsd,
      box('stts', u32(0), u32(1), u32(1), u32(LEN)),
      box('stsc', u32(0), u32(1), u32(1), u32(1), u32(1)),
      box('stsz', u32(0), u32(sample.length), u32(1)),
      box('co64', u32(0), u32(1), u32(Math.floor(chunk / 2 ** 32)), u32(chunk >>> 0)),
    );
    const gmhd = box('gmhd', box('gmin', u32(0), u16(0x40), u16(0x8000), u16(0x8000), u16(0x8000), u16(0), u16(0)));
    const dinf = box('dinf', box('dref', u32(0), u32(1), box('url ', u32(1))));
    const minf = box('minf', gmhd, dinf, stbl);
    const mdia = box(
      'mdia',
      box('mdhd', u32(0), u32(0), u32(0), u32(SCALE), u32(LEN), u16(0x55c4), u16(0)),
      box('hdlr', u32(0), enc.encode('mhlr'), enc.encode('meta'), zeros(12), u8(13), enc.encode('Core Media Me')),
      minf,
    );
    // An empty edit pushes the single sample to the moment of the still.
    const edts = box(
      'edts',
      box('elst', u32(0), u32(2), u32(at), u32(0xffffffff), u32(0x10000), u32(seg), u32(0), u32(0x10000)),
    );
    const tkhd = box(
      'tkhd',
      u32(0xf),
      u32(0),
      u32(0),
      u32(trackId),
      u32(0),
      u32(Math.min(duration, at + seg)),
      zeros(8),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      matrix,
      u32(0),
      u32(0),
    );
    const trak = box('trak', tkhd, edts, box('tref', box('cdsc', u32(videoId))), mdia);
    const name = 'com.apple.quicktime.content.identifier';
    const meta = box(
      'meta',
      box('hdlr', u32(0), u32(0), enc.encode('mdta'), zeros(12), u8(0)),
      box('keys', u32(0), u32(1), box('mdta', enc.encode(name))),
      box('ilst', box(String.fromCharCode(0, 0, 0, 1), box('data', u32(1), u32(0), enc.encode(id)))),
    );
    const kept = inner
      .slice(1)
      .filter((a) => a.type !== 'meta')
      .map((a) => movie.subarray(a.start, a.start + a.size));
    return box('moov', mvhd, ...kept, trak, meta);
  };
  const size = build(0).length;
  const chunk = moov.start + size + 8;
  return cat(movie.subarray(0, moov.start), build(chunk), box('mdat', sample));
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** Uncompressed zip; both files are already compressed. */
export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const le = (n: number, bytes: number) => Uint8Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255);
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts: Uint8Array[] = [],
    dir: Uint8Array[] = [];
  let at = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const common = cat(
      le(20, 2),
      le(0x800, 2),
      le(0, 2),
      le(time, 2),
      le(date, 2),
      le(crc32(f.data), 4),
      le(f.data.length, 4),
      le(f.data.length, 4),
      le(name.length, 2),
      le(0, 2),
    );
    const local = cat(le(0x04034b50, 4), common, name);
    dir.push(cat(le(0x02014b50, 4), le(20, 2), common, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4), name));
    parts.push(local, f.data);
    at += local.length + f.data.length;
  }
  const central = cat(...dir);
  const end = cat(
    le(0x06054b50, 4),
    le(0, 4),
    le(files.length, 2),
    le(files.length, 2),
    le(central.length, 4),
    le(at, 4),
    le(0, 2),
  );
  return new Blob([...parts, central, end] as BlobPart[], { type: 'application/zip' });
}
