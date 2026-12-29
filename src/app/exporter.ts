import {
  BufferTarget,
  canEncodeVideo,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  VideoSample,
  VideoSampleSource,
  WebMOutputFormat,
  type VideoCodec,
} from 'mediabunny';
import { Engine } from '../engine/engine';
import { makeTarget } from '../engine/piece';
import type { Look } from '../engine/types';
import { tagJpeg, tagMovie, zip } from './livephoto';

export type Zone = [number, number, number];
export type Progress = (done: number, note: string) => void;
export type StillType = 'image/png' | 'image/jpeg' | 'image/webp';
export class Cancelled extends Error {
  constructor() {
    super('Cancelled');
  }
}

const check = (s: AbortSignal) => {
  if (s.aborted) throw new Cancelled();
};
/** Hand the main thread back so progress paints and Cancel works. */
const breathe = () =>
  new Promise<void>((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => r();
    c.port2.postMessage(0);
  });

/** Some browsers silently return a blank canvas above their size limit, so ask first. */
export function canHold(w: number, h: number): boolean {
  try {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d');
    if (!g) return false;
    g.fillStyle = '#fff';
    g.fillRect(w - 1, h - 1, 1, 1);
    // Browsers that guard against fingerprinting return white a shade off, so ask only for nearly white.
    const ok = g.getImageData(w - 1, h - 1, 1, 1).data[0] > 240;
    c.width = c.height = 1;
    return ok;
  } catch {
    return false;
  }
}

/** Render at any size in supersampled tiles. The result does not depend on the window or its pixel ratio. */
export async function renderStill(
  engine: Engine,
  look: Look,
  phase: number,
  w: number,
  h: number,
  zone: Zone,
  onProgress: Progress,
  signal: AbortSignal,
): Promise<OffscreenCanvas> {
  if (!canHold(w, h))
    throw new Error(`This browser cannot hold an image of ${w} × ${h}. Try a smaller size, or a desktop browser.`);
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { alpha: false })!;
  const pool = { hdr: makeTarget(4, 4), ldr: Engine.bytes(4, 4) };
  try {
    // Start with small tiles and grow while the GPU answers quickly, so slow devices never stall.
    // Pieces with a light mesh keep one tile size, so the mesh lines up from tile to tile.
    const meshed = engine.piece(look.art).def.pre !== undefined;
    let size = meshed ? 512 : 256;
    let y = 0,
      done = 0;
    while (y < h) {
      const rowH = Math.min(size, h - y);
      let slowest = 0;
      for (let x = 0; x < w; x += size) {
        check(signal);
        const tw = Math.min(size, w - x);
        const t0 = performance.now();
        const px = await engine.readRegion(
          look,
          phase,
          { w, h },
          { x, y, w: tw, h: rowH },
          2,
          zone,
          meshed ? { ...pool, nominal: size } : pool,
        );
        slowest = Math.max(slowest, performance.now() - t0);
        g.putImageData(
          new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, tw * rowH * 4), tw, rowH),
          x,
          y,
        );
        done += tw * rowH;
        onProgress(done / (w * h), 'Rendering');
        await breathe();
      }
      y += rowH;
      if (meshed) continue;
      if (slowest < 120 && size < 1024) size *= 2;
      else if (slowest > 900 && size > 128) size /= 2;
    }
  } finally {
    pool.hdr.dispose();
    pool.ldr.dispose();
  }
  return canvas;
}

export async function exportStill(
  engine: Engine,
  look: Look,
  phase: number,
  w: number,
  h: number,
  type: StillType,
  zone: Zone,
  onProgress: Progress,
  signal: AbortSignal,
): Promise<Blob> {
  const canvas = await renderStill(engine, look, phase, w, h, zone, onProgress, signal);
  onProgress(1, 'Encoding');
  await breathe();
  const blob = await canvas.convertToBlob({ type, quality: type === 'image/png' ? undefined : 0.95 });
  canvas.width = canvas.height = 1;
  check(signal);
  if (blob.type !== type) throw new Error('This browser cannot write that image format.');
  return blob;
}

export type Container = 'mp4' | 'webm';
const CODECS: Record<Container | 'mov', VideoCodec[]> = {
  mp4: ['avc', 'hevc', 'av1'],
  webm: ['vp9', 'av1', 'vp8'],
  mov: ['hevc', 'avc'],
};
const rate = (w: number, h: number, fps: number) => Math.round(Math.min(90e6, Math.max(6e6, w * h * fps * 0.16)));

export async function codecFor(
  container: Container | 'mov',
  w: number,
  h: number,
  fps: number,
): Promise<VideoCodec | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const c of CODECS[container])
    if (await canEncodeVideo(c, { width: w, height: h, bitrate: rate(w, h, fps) }).catch(() => false)) return c;
  return null;
}

/** Encode frames by index. Time never comes from a clock, so the same settings give the same film. */
async function film(
  engine: Engine,
  look: Look,
  phaseAt: (i: number) => number,
  frames: number,
  fps: number,
  w: number,
  h: number,
  container: Container | 'mov',
  zone: Zone,
  onProgress: Progress,
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array; codec: VideoCodec }> {
  const codec = await codecFor(container, w, h, fps);
  if (!codec) throw new Error(`This browser cannot make ${container === 'mp4' ? 'an MP4' : 'a WebM'} at ${w} × ${h}.`);
  const target = new BufferTarget();
  const output = new Output({
    target,
    format:
      container === 'webm'
        ? new WebMOutputFormat()
        : container === 'mov'
          ? new MovOutputFormat({ fastStart: false })
          : new Mp4OutputFormat({ fastStart: 'in-memory' }),
  });
  const source = new VideoSampleSource({ codec, bitrate: rate(w, h, fps), keyFrameInterval: 1 });
  output.addVideoTrack(source, { frameRate: fps });
  const pool = { hdr: makeTarget(4, 4), ldr: Engine.bytes(4, 4) };
  try {
    await output.start();
    const ss = 2;
    for (let i = 0; i < frames; i++) {
      check(signal);
      const px = await engine.readRegion(look, phaseAt(i), { w, h }, { x: 0, y: 0, w, h }, ss, zone, pool);
      const sample = new VideoSample(px as Uint8Array<ArrayBuffer>, {
        format: 'RGBX',
        codedWidth: w,
        codedHeight: h,
        timestamp: i / fps,
        duration: 1 / fps,
      });
      await source.add(sample);
      sample.close();
      onProgress((i + 1) / frames, `Frame ${i + 1} of ${frames}`);
      await breathe();
    }
    onProgress(1, 'Finishing');
    await output.finalize();
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw e;
  } finally {
    pool.hdr.dispose();
    pool.ldr.dispose();
  }
  return { bytes: new Uint8Array(target.buffer!), codec };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** A loop is closed because the last frame is one step before the first, on the same circle. */
export async function exportLoop(
  engine: Engine,
  look: Look,
  start: number,
  seconds: number,
  natural: number,
  fps: number,
  w: number,
  h: number,
  container: Container,
  zone: Zone,
  onProgress: Progress,
  signal: AbortSignal,
): Promise<Blob> {
  const frames = Math.round(seconds * fps);
  const turns = Math.max(1, Math.round(seconds / natural));
  const { bytes } = await film(
    engine,
    look,
    (i) => start + (turns * i) / frames,
    frames,
    fps,
    even(w),
    even(h),
    container,
    zone,
    onProgress,
    signal,
  );
  return new Blob([bytes as BlobPart], { type: container === 'webm' ? 'video/webm' : 'video/mp4' });
}

/**
 * Motion that comes to rest on the captured frame: that is what a Live Photo shows when it ends,
 * and iOS prefers clips that settle.
 */
export async function exportLivePhoto(
  engine: Engine,
  look: Look,
  phase: number,
  natural: number,
  w: number,
  h: number,
  zone: Zone,
  onProgress: Progress,
  signal: AbortSignal,
): Promise<{ zip: Blob; codec: VideoCodec }> {
  const fps = 30,
    frames = 90,
    k = Math.min(1, 1920 / Math.max(w, h));
  const vw = even(w * k),
    vh = even(h * k);
  const span = Math.min(0.3, 2.6 / natural);
  const at = (i: number) => {
    const t = i / (frames - 1);
    return phase - span * (1 - t) ** 2;
  };
  const id = crypto.randomUUID().toUpperCase();
  const clip = await film(engine, look, at, frames, fps, vw, vh, 'mov', zone, (d, n) => onProgress(d * 0.8, n), signal);
  const still = await exportStill(
    engine,
    look,
    phase,
    w,
    h,
    'image/jpeg',
    zone,
    (d) => onProgress(0.8 + d * 0.2, 'Rendering the still'),
    signal,
  );
  const name = `Shaderframe-${look.art}-${String(look.seed).padStart(3, '0')}`;
  return {
    codec: clip.codec,
    zip: zip([
      { name: `${name}.JPG`, data: tagJpeg(new Uint8Array(await still.arrayBuffer()), id) },
      { name: `${name}.MOV`, data: tagMovie(clip.bytes, id, (frames - 1) / fps) },
    ]),
  };
}

type Host = { use(name: 'downloads'): Promise<{ save(f: { filename: string; data: Blob }): Promise<unknown> } | null> };

/** Hand a file to the person. False means they turned it down. */
export async function save(blob: Blob, name: string): Promise<boolean> {
  // Inside a sandboxed preview, links cannot download; the host offers its own way.
  const host = (window as unknown as { claude?: Host }).claude;
  const downloads = host?.use ? await host.use('downloads').catch(() => null) : null;
  if (downloads) {
    try {
      await downloads.save({ filename: name, data: blob });
      return true;
    } catch (e) {
      if ((e as { code?: string })?.code === 'declined') return false;
      throw new Error('This browser view could not save the file. Open Shaderframe on a computer to save it.', {
        cause: e,
      });
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return true;
}
