import { drawCard, markBackdropStale, releaseCardLayers } from "./draw";
import type { FrameSource } from "./demux";
import { RATIOS, type CardSpec } from "./model";

/**
 * Offline (not real-time) video export.
 *
 * Recording the canvas with MediaRecorder happens in real time: if the computer is busy for even a few frames (decoding a
 * backdrop video, garbage collection, another tab) those frames are simply lost and the video stutters. Here every frame is
 * drawn, handed to the hardware encoder (WebCodecs) with its exact timestamp and written into an MP4, so a slow computer only
 * makes the export take longer: the file itself is always smooth.
 */

/* ───────────── tiny MP4 writer ───────────── */
const u8 = (...n: number[]) => new Uint8Array(n);
const u16 = (n: number) => u8((n >> 8) & 255, n & 255);
const u32 = (n: number) => u8((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const str = (s: string) => u8(...[...s].map((c) => c.charCodeAt(0)));
const zeros = (n: number) => new Uint8Array(n);

function cat(parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
export const box = (type: string, ...payload: Uint8Array[]) => {
  const body = cat(payload);
  return cat([u32(8 + body.length), str(type), body]);
};
const fullBox = (type: string, version: number, flags: number, ...payload: Uint8Array[]) =>
  box(type, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...payload);

const MATRIX = cat([u32(0x00010000), u32(0), u32(0), u32(0), u32(0x00010000), u32(0), u32(0), u32(0), u32(0x40000000)]);

interface Track {
  kind: "video" | "audio";
  timescale: number;
  /** length of each sample in bytes, in decode order */
  sizes: number[];
  /** sample duration in timescale units */
  delta: number;
  /** 1-based indexes of key frames (video) */
  sync: number[];
  /** the sample entry (avc1 / mp4a) */
  entry: Uint8Array;
  width: number;
  height: number;
  /** all the samples, back to back */
  data: Uint8Array[];
}

function trakBox(t: Track, id: number, mdatOffset: number, movieMs: number): Uint8Array {
  const count = t.sizes.length;
  const durUnits = count * t.delta;
  const stbl = box(
    "stbl",
    fullBox("stsd", 0, 0, u32(1), t.entry),
    fullBox("stts", 0, 0, u32(1), u32(count), u32(t.delta)),
    ...(t.kind === "video" ? [fullBox("stss", 0, 0, u32(t.sync.length), ...t.sync.map(u32))] : []),
    fullBox("stsc", 0, 0, u32(1), u32(1), u32(count), u32(1)),
    fullBox("stsz", 0, 0, u32(0), u32(count), ...t.sizes.map(u32)),
    fullBox("stco", 0, 0, u32(1), u32(mdatOffset)),
  );
  const minf = box(
    "minf",
    t.kind === "video" ? fullBox("vmhd", 0, 1, zeros(8)) : fullBox("smhd", 0, 0, zeros(4)),
    box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1))),
    stbl,
  );
  const mdia = box(
    "mdia",
    fullBox("mdhd", 0, 0, u32(0), u32(0), u32(t.timescale), u32(durUnits), u16(0x55c4), u16(0)),
    fullBox("hdlr", 0, 0, u32(0), str(t.kind === "video" ? "vide" : "soun"), zeros(12), str(t.kind === "video" ? "VideoHandler\0" : "SoundHandler\0")),
    minf,
  );
  const tkhd = fullBox(
    "tkhd",
    0,
    3,
    u32(0),
    u32(0),
    u32(id),
    u32(0),
    u32(movieMs),
    zeros(8),
    u16(0),
    u16(0),
    u16(t.kind === "audio" ? 0x0100 : 0),
    u16(0),
    MATRIX,
    u32(t.kind === "video" ? t.width << 16 : 0),
    u32(t.kind === "video" ? t.height << 16 : 0),
  );
  return box("trak", tkhd, mdia);
}

export function writeMp4(tracks: Track[]): Blob {
  const ftyp = box("ftyp", str("isom"), u32(512), str("isom"), str("iso2"), str("avc1"), str("mp41"));
  const mdatHeader = 8;
  const dataSize = tracks.reduce((n, t) => n + t.data.reduce((m, d) => m + d.length, 0), 0);
  const movieMs = Math.round(Math.max(...tracks.map((t) => (t.sizes.length * t.delta * 1000) / t.timescale)));
  // chunk offsets point into mdat, which comes right after ftyp
  let off = ftyp.length + mdatHeader;
  const traks: Uint8Array[] = [];
  tracks.forEach((t, i) => {
    traks.push(trakBox(t, i + 1, off, movieMs));
    off += t.data.reduce((m, d) => m + d.length, 0);
  });
  const moov = box(
    "moov",
    fullBox("mvhd", 0, 0, u32(0), u32(0), u32(1000), u32(movieMs), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
    ...traks,
  );
  const parts: BlobPart[] = [ftyp as BlobPart, u32(mdatHeader + dataSize) as BlobPart, str("mdat") as BlobPart];
  for (const t of tracks) for (const d of t.data) parts.push(d as BlobPart);
  parts.push(moov as BlobPart);
  return new Blob(parts, { type: "video/mp4" });
}

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

export function esdsBox(rate: number, channels: number): Uint8Array {
  const idx = AAC_RATES.indexOf(rate);
  if (idx < 0) throw new Error("unsupported sample rate");
  // AudioSpecificConfig: AAC-LC (2), sampling index, channel configuration
  const asc = u8((2 << 3) | (idx >> 1), ((idx & 1) << 7) | (channels << 3));
  const dec = cat([u8(0x40, 0x15), zeros(3), u32(0), u32(0), u8(0x05, asc.length), asc]);
  const es = cat([u16(0), u8(0), u8(0x04, dec.length), dec, u8(0x06, 1, 2)]);
  return fullBox("esds", 0, 0, u8(0x03, es.length), es);
}

/* ───────────── the renderer ───────────── */
export interface OfflineAudio {
  buffer: AudioBuffer;
  volume: number;
  loop: boolean;
}

export interface OfflineArgs {
  spec: CardSpec;
  width: number;
  height: number;
  fps: number;
  totalMs: number;
  animMs: number;
  /** a backdrop video: it is moved to the exact time of every frame */
  video?: HTMLVideoElement | null;
  audio?: OfflineAudio | null;
  onProgress?: (done: number) => void;
  isCancelled?: () => boolean;
  /** the backdrop video read and decoded frame by frame (much faster and steadier than playing it); the playing <video> is the fallback */
  source?: FrameSource | null;
  /** test hook: the media time the backdrop showed for each frame */
  onFrameDrawn?: (i: number, tSec: number, shown: number) => void;
}

const VIDEO_CODECS = ["avc1.64002A", "avc1.640028", "avc1.4D4028", "avc1.42E01E"];

export async function offlineSupported(width: number, height: number, fps: number): Promise<string | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  for (const codec of VIDEO_CODECS) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 12_000_000, framerate: fps, avc: { format: "avc" } });
      if (r.supported) return codec;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

/** Sound goes into the MP4 as AAC; if this browser cannot encode it the export falls back to the real-time recorder. */
export async function offlineAudioSupported(): Promise<boolean> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return false;
  try {
    return !!(await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 192_000 })).supported;
  } catch {
    return false;
  }
}

// setTimeout(0) is clamped to 4 ms after a few nested calls, which at 12 ms slices would cost a quarter of the whole export;
// a message channel hands control back to the page at once.
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function seek(v: HTMLVideoElement, t: number) {
  const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 1;
  const to = Math.min(dur - 0.001, Math.max(0, t));
  if (Math.abs(v.currentTime - to) < 0.0005 && v.readyState >= 2) return;
  const rv = v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (n: number) => void };
  await new Promise<void>((resolve) => {
    let seeked = false;
    let shown = !rv.requestVideoFrameCallback;
    let done = false;
    let id = 0;
    const fin = () => {
      if (done) return;
      done = true;
      v.removeEventListener("seeked", onSeeked);
      if (id) try { rv.cancelVideoFrameCallback?.(id); } catch { /* ignore */ }
      resolve();
    };
    // "seeked" comes before the new picture has been shown, and drawing the video right then gives the PREVIOUS frame (the
    // backdrop looks frozen). So the frame is waited for as well; a hidden tab never shows one, hence the short limit.
    const onSeeked = () => {
      seeked = true;
      if (shown) fin();
    };
    v.addEventListener("seeked", onSeeked);
    if (rv.requestVideoFrameCallback) {
      id = rv.requestVideoFrameCallback(() => {
        id = 0;
        shown = true;
        if (seeked) fin();
      });
    }
    setTimeout(fin, 2500);
    v.currentTime = to;
    setTimeout(() => seeked && fin(), 250);
  });
}

export async function renderOffline(a: OfflineArgs): Promise<Blob> {
  try {
    return await run(a);
  } finally {
    // the backdrop video was parked in the page for the export: take it out again, whatever happened
    if (a.video?.dataset.parkedByExport) {
      delete a.video.dataset.parkedByExport;
      a.video.remove();
      a.video.removeAttribute("style");
    }
  }
}

async function run(a: OfflineArgs): Promise<Blob> {
  a.onProgress?.(0);
  const { spec, width, height, fps, totalMs, animMs, video, audio } = a;
  const codec = await offlineSupported(width, height, fps);
  if (!codec) throw new Error("no encoder");

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const S = width / (RATIOS[spec.options.ratio] ?? RATIOS["4:5"]).w;

  const TS = 60_000; // video timescale: an exact whole number of units for both 30 and 60 fps
  const delta = Math.round(TS / fps);
  const frames = Math.max(1, Math.round((totalMs / 1000) * fps));

  const vChunks: Uint8Array[] = [];
  const vSizes: number[] = [];
  const vSync: number[] = [];
  let avcC: Uint8Array | null = null;
  let lastTs = -1;
  let encError: unknown = null;

  const venc = new VideoEncoder({
    output: (chunk, meta) => {
      if (chunk.timestamp <= lastTs) encError = new Error("reordered frames");
      lastTs = chunk.timestamp;
      const buf = new Uint8Array(chunk.byteLength);
      chunk.copyTo(buf);
      vChunks.push(buf);
      vSizes.push(buf.length);
      if (chunk.type === "key") vSync.push(vSizes.length);
      const d = meta?.decoderConfig?.description;
      if (d && !avcC) avcC = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
    },
    error: (e) => (encError = e),
  });
  const bitrate = Math.min(20_000_000, Math.max(8_000_000, Math.round(width * height * fps * 0.12)));
  venc.configure({ codec, width, height, bitrate, framerate: fps, bitrateMode: "variable", latencyMode: "realtime", avc: { format: "avc" } });

  // sound is encoded first (it is quick) so the picture loop can use all the time
  const aChunks: Uint8Array[] = [];
  const aSizes: number[] = [];
  let aRate = 0;
  let aCh = 0;
  if (audio) {
    try {
      const buf = audio.buffer;
      aRate = AAC_RATES.includes(buf.sampleRate) ? buf.sampleRate : 0;
      aCh = Math.min(2, buf.numberOfChannels);
      if (!aRate || typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") throw new Error("no audio encoder");
      const cfg = { codec: "mp4a.40.2", sampleRate: aRate, numberOfChannels: aCh, bitrate: 192_000 };
      if (!(await AudioEncoder.isConfigSupported(cfg)).supported) throw new Error("no aac");
      const aenc = new AudioEncoder({
        output: (c) => {
          const b = new Uint8Array(c.byteLength);
          c.copyTo(b);
          aChunks.push(b);
          aSizes.push(b.length);
        },
        error: (e) => (encError = e),
      });
      aenc.configure(cfg);
      const total = Math.round((totalMs / 1000) * aRate);
      const fadeStart = Math.max(0, total - Math.round(0.9 * aRate));
      const srcLen = buf.length;
      const chans = Array.from({ length: aCh }, (_, c) => buf.getChannelData(c));
      const STEP = 4096;
      for (let pos = 0; pos < total; pos += STEP) {
        const n = Math.min(STEP, total - pos);
        const planar = new Float32Array(n * aCh);
        for (let c = 0; c < aCh; c++) {
          for (let i = 0; i < n; i++) {
            const at = pos + i;
            const si = audio.loop ? at % srcLen : at;
            let v = si < srcLen ? chans[c][si] * audio.volume : 0;
            if (at >= fadeStart) v *= Math.max(0, 1 - (at - fadeStart) / (total - fadeStart));
            planar[c * n + i] = v;
          }
        }
        const ad = new AudioData({ format: "f32-planar", sampleRate: aRate, numberOfFrames: n, numberOfChannels: aCh, timestamp: Math.round((pos / aRate) * 1e6), data: planar });
        aenc.encode(ad);
        ad.close();
        if (aenc.encodeQueueSize > 16) await tick();
      }
      await aenc.flush();
      aenc.close();
    } catch (e) {
      console.warn("offline audio skipped", e);
      aChunks.length = 0;
      aSizes.length = 0;
      aRate = 0;
    }
  }

  // ── the picture ──
  // A backdrop video plays (muted) while the frames are made, and each frame waits until the video has shown that moment.
  // Playing is far cheaper than seeking to every frame. The video is held (paused) the moment it is ahead of the frame being
  // made and runs again when it is behind, so every frame gets the backdrop of its own time and no source frame is skipped.
  const src = a.source ?? null;
  // with a frame source the backdrop is a canvas that is given each decoded picture (the playing <video> is not used at all)
  let drawSpec: CardSpec = spec;
  let feedCtx: CanvasRenderingContext2D | null = null;
  if (src && spec.bg) {
    const feed = document.createElement("canvas");
    feed.width = src.width;
    feed.height = src.height;
    feed.dataset.liveBackdrop = "1";
    feedCtx = feed.getContext("2d", { alpha: false });
    drawSpec = { ...spec, bg: { ...spec.bg, el: feed, w: feed.width, h: feed.height } };
  }
  const usingSource = !!(src && feedCtx);
  let nPics = 0;
  const vidDur = usingSource ? src!.duration : video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  let shown = -1; // media time of the newest frame the video has presented
  let want = 0; // media time the frame being made needs
  let srcStep = 1 / 30; // spacing of the video's own frames, learnt as they arrive
  let lastShown = -1;
  let wake: (() => void) | null = null;
  let stopFrames = () => {};
  // a video that is not part of the page is never "presented", so it reports no frames: park it in the page, invisibly
  const parked = !usingSource && !!video && !video.isConnected;
  if (video && parked) {
    video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none";
    video.dataset.parkedByExport = "1";
    document.body.appendChild(video);
  }
  let seekMode = usingSource || !video || typeof video.requestVideoFrameCallback !== "function";
  let stalls = 0;
  if (!usingSource && video && vidDur) {
    video.muted = true;
    video.loop = false;
    video.playbackRate = 1;
    await seek(video, 0);
    markBackdropStale(spec);
    if (!seekMode) {
      let id = 0;
      let alive = true;
      const onFrame = (_now: number, meta: { mediaTime: number }) => {
        if (!alive) return;
        shown = meta.mediaTime;
        const d = shown - lastShown;
        if (lastShown >= 0 && d > 0.004 && d < 0.2) srcStep = srcStep * 0.8 + d * 0.2;
        lastShown = shown;
        // ahead of the frame being made: hold here, so no source frame is used up early (that would skip a picture)
        if (!video.paused && shown >= want + srcStep * 0.75) video.pause();
        wake?.();
        id = video.requestVideoFrameCallback(onFrame);
      };
      id = video.requestVideoFrameCallback(onFrame);
      stopFrames = () => {
        alive = false;
        try {
          video.cancelVideoFrameCallback(id);
        } catch {
          /* ignore */
        }
      };
      // Warm up before the first frame: the decoder starts, the first frames arrive, and the video goes back to 0. Without this the
      // first frames waited for a video that had not started yet, repeated the same picture and tripped the fallback.
      void video.play().catch(() => {});
      const t0 = performance.now();
      while (shown < 0.05 && performance.now() - t0 < 5000) await new Promise<void>((r) => {
        const t = setTimeout(r, 250);
        wake = () => {
          clearTimeout(t);
          wake = null;
          r();
        };
      });
      video.pause();
      if (shown < 0) {
        seekMode = true; // this video reports no frames: step it by seeking
        stopFrames();
      } else {
        await seek(video, 0);
        shown = 0;
        lastShown = -1;
        markBackdropStale(spec);
      }
    }
  }
  const waitFrame = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(() => {
        wake = null;
        resolve();
      }, ms);
      wake = () => {
        clearTimeout(t);
        wake = null;
        resolve();
      };
    });
  let sliceStart = performance.now();
  let drawnFinal = false;
  for (let i = 0; i < frames; i++) {
    if (a.isCancelled?.()) throw new Error("cancelled");
    if (encError) throw encError;
    const tMs = (i * 1000) / fps;
    const tSec = tMs / 1000;
    let changed = false;
    let moving = false;
    if (usingSource) {
      // every picture comes from the decoder in order; the next one is only drawn when it really is a new picture
      changed = await src!.render(Math.min(tSec, Math.max(0, vidDur - 0.001)), feedCtx!);
      if (changed) markBackdropStale(drawSpec);
      nPics += changed ? 1 : 0;
      a.onFrameDrawn?.(i, tSec, nPics);
    } else {
      moving = !!video && !!vidDur && tSec < vidDur - 0.05 && !video.ended;
    }
    if (moving && video) {
      if (!seekMode) {
        want = tSec;
        // the video runs only while it is behind this frame
        if (video.paused && shown < tSec - 0.002 && !video.ended) void video.play().catch(() => {});
        // wait for it; a long silence means this video cannot be followed by playing
        let waited = 0;
        while (shown < tSec - srcStep * 0.5 && !video.ended) {
          const before = shown;
          await waitFrame(600);
          if (shown === before) {
            waited++;
            if (video.paused && !video.ended) void video.play().catch(() => {});
            // only a long run of silence (not a single hiccup) switches this video to stepping by seeking
            if (++stalls >= 6 || waited >= 3) {
              if (stalls >= 6) {
                seekMode = true;
                stopFrames();
                video.pause();
              }
              break;
            }
          } else stalls = 0;
        }
      } else {
        // no frame callbacks in this browser: step the video by seeking instead
        await seek(video, tSec);
      }
      markBackdropStale(spec);
    }
    if (!usingSource) a.onFrameDrawn?.(i, tSec, shown);
    // once the intro is over and the backdrop does not move, every frame is the same picture: it is drawn once and only encoded again
    const animating = tMs < animMs;
    if (animating || changed || moving || !drawnFinal) {
      drawCard(ctx, drawSpec, Math.min(1, tMs / animMs), S);
      drawnFinal = !animating;
    }
    const vf = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    venc.encode(vf, { keyFrame: i % (fps * 2) === 0 });
    vf.close();
    // keep the encoder queue short (memory) and the page responsive
    while (venc.encodeQueueSize > 8) await tick();
    if (performance.now() - sliceStart > 12) {
      await tick();
      sliceStart = performance.now();
    }
    if (i % 6 === 0) a.onProgress?.((i + 1) / frames);
  }
  stopFrames();
  video?.pause();
  if (usingSource) releaseCardLayers(drawSpec);
  await venc.flush();
  venc.close();
  if (encError) throw encError;
  if (!avcC) throw new Error("no avcC");
  a.onProgress?.(1);

  const avc1 = box(
    "avc1",
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(0x00480000),
    u32(0x00480000),
    u32(0),
    u16(1),
    zeros(32),
    u16(0x0018),
    u16(0xffff),
    box("avcC", avcC),
  );
  const tracks: Track[] = [{ kind: "video", timescale: TS, sizes: vSizes, delta, sync: vSync, entry: avc1, width, height, data: vChunks }];
  if (aRate && aSizes.length) {
    const mp4a = box("mp4a", zeros(6), u16(1), zeros(8), u16(aCh), u16(16), u16(0), u16(0), u32(aRate << 16), esdsBox(aRate, aCh));
    tracks.push({ kind: "audio", timescale: aRate, sizes: aSizes, delta: 1024, sync: [], entry: mp4a, width: 0, height: 0, data: aChunks });
  }
  return writeMp4(tracks);
}
