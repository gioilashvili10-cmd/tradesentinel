/**
 * Frame-by-frame reading of a backdrop video for the offline export.
 *
 * Playing a <video> to get its pictures is slow and uneven: the browser shows frames on its own clock (tied to the screen
 * refresh and to everything else the page is painting), so frames are repeated or skipped and the export waits on the screen.
 * Here the MP4 is read directly and decoded with WebCodecs (hardware decoder): every picture is handed over as soon as it is
 * decoded, in order, exactly once, and nothing depends on what the page is showing. Only H.264 in MP4/MOV is read this way;
 * anything else returns null and the export uses the playing-video path instead.
 */

interface Sample {
  off: number;
  size: number;
  /** presentation time in media units, origin removed */
  cts: number;
  key: boolean;
}

interface Track {
  timescale: number;
  codec: string;
  description: Uint8Array;
  width: number;
  height: number;
  /** 0 | 90 | 180 | 270, clockwise: how the picture must be turned to be upright */
  rotation: number;
  samples: Sample[];
  duration: number; // seconds
}

const u32 = (v: DataView, o: number) => v.getUint32(o);
const tag = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

interface Box {
  type: string;
  /** start of the payload */
  start: number;
  end: number;
}

function* boxes(v: DataView, from: number, to: number): Generator<Box> {
  let p = from;
  while (p + 8 <= to) {
    let size = u32(v, p);
    const type = tag(v, p + 4);
    let head = 8;
    if (size === 1) {
      size = Number(v.getBigUint64(p + 8));
      head = 16;
    } else if (size === 0) size = to - p;
    if (size < head || p + size > to) return;
    yield { type, start: p + head, end: p + size };
    p += size;
  }
}

const find = (v: DataView, parent: { start: number; end: number }, type: string): Box | null => {
  for (const b of boxes(v, parent.start, parent.end)) if (b.type === type) return b;
  return null;
};

function parseTrack(v: DataView, trak: Box): Track | null {
  const mdia = find(v, trak, "mdia");
  const hdlr = mdia && find(v, mdia, "hdlr");
  if (!mdia || !hdlr || tag(v, hdlr.start + 8) !== "vide") return null;
  const mdhd = find(v, mdia, "mdhd");
  const minf = find(v, mdia, "minf");
  const stbl = minf && find(v, minf, "stbl");
  const stsd = stbl && find(v, stbl, "stsd");
  if (!mdhd || !stbl || !stsd) return null;
  const timescale = u32(v, mdhd.start + (v.getUint8(mdhd.start) === 1 ? 20 : 12));
  if (!timescale) return null;

  // sample entry: only avc1/avc3 with an avcC
  const entry = [...boxes(v, stsd.start + 8, stsd.end)][0];
  if (!entry || (entry.type !== "avc1" && entry.type !== "avc3")) return null;
  const width = v.getUint16(entry.start + 24);
  const height = v.getUint16(entry.start + 26);
  const avcC = find(v, { start: entry.start + 78, end: entry.end }, "avcC");
  if (!avcC || avcC.end - avcC.start < 4) return null;
  const description = new Uint8Array(v.buffer, v.byteOffset + avcC.start, avcC.end - avcC.start).slice();
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  const codec = `avc1.${hex(description[1])}${hex(description[2])}${hex(description[3])}`;

  // how the picture is turned (phones record landscape frames and mark them as rotated)
  let rotation = 0;
  const tkhd = find(v, trak, "tkhd");
  if (tkhd) {
    const m = tkhd.start + (v.getUint8(tkhd.start) === 1 ? 52 : 40);
    const a = v.getInt32(m) / 65536;
    const b = v.getInt32(m + 4) / 65536;
    if (Math.abs(a) < 0.5 && b > 0.5) rotation = 90;
    else if (a < -0.5) rotation = 180;
    else if (Math.abs(a) < 0.5 && b < -0.5) rotation = 270;
  }

  // sample tables
  const stsz = find(v, stbl, "stsz");
  const stsc = find(v, stbl, "stsc");
  const stts = find(v, stbl, "stts");
  const stco = find(v, stbl, "stco");
  const co64 = find(v, stbl, "co64");
  if (!stsz || !stsc || !stts || (!stco && !co64)) return null;
  const fixed = u32(v, stsz.start + 4);
  const count = u32(v, stsz.start + 8);
  if (!count || count > 5_000_000) return null;
  const sizes = new Array<number>(count);
  for (let i = 0; i < count; i++) sizes[i] = fixed || u32(v, stsz.start + 12 + i * 4);

  const chunkBox = (stco ?? co64)!;
  const nChunks = u32(v, chunkBox.start + 4);
  const chunkOff = (c: number) => (stco ? u32(v, chunkBox.start + 8 + c * 4) : Number(v.getBigUint64(chunkBox.start + 8 + c * 8)));
  const nsc = u32(v, stsc.start + 4);
  const offs = new Array<number>(count);
  let s = 0;
  for (let e = 0; e < nsc && s < count; e++) {
    const first = u32(v, stsc.start + 8 + e * 12) - 1;
    const per = u32(v, stsc.start + 12 + e * 12);
    const last = e + 1 < nsc ? u32(v, stsc.start + 8 + (e + 1) * 12) - 1 : nChunks;
    for (let c = first; c < last && s < count; c++) {
      let o = chunkOff(c);
      for (let k = 0; k < per && s < count; k++) {
        offs[s] = o;
        o += sizes[s];
        s++;
      }
    }
  }
  if (s !== count) return null;

  // decode time → presentation time (B-frames)
  const dts = new Array<number>(count);
  const nt = u32(v, stts.start + 4);
  let n = 0;
  let t = 0;
  for (let e = 0; e < nt && n < count; e++) {
    const c = u32(v, stts.start + 8 + e * 8);
    const d = u32(v, stts.start + 12 + e * 8);
    for (let k = 0; k < c && n < count; k++) {
      dts[n++] = t;
      t += d;
    }
  }
  if (n !== count) return null;
  const cts = dts.slice();
  const ctts = find(v, stbl, "ctts");
  if (ctts) {
    const signed = v.getUint8(ctts.start) === 1;
    const ne = u32(v, ctts.start + 4);
    let i = 0;
    for (let e = 0; e < ne && i < count; e++) {
      const c = u32(v, ctts.start + 8 + e * 8);
      const o = signed ? v.getInt32(ctts.start + 12 + e * 8) : u32(v, ctts.start + 12 + e * 8);
      for (let k = 0; k < c && i < count; k++) cts[i++] += o;
    }
  }
  const stss = find(v, stbl, "stss");
  const sync = new Set<number>();
  if (stss) {
    const ne = u32(v, stss.start + 4);
    for (let i = 0; i < ne; i++) sync.add(u32(v, stss.start + 8 + i * 4) - 1);
  }
  let origin = Infinity;
  for (const c of cts) if (c < origin) origin = c;
  const samples: Sample[] = [];
  for (let i = 0; i < count; i++) samples.push({ off: offs[i], size: sizes[i], cts: cts[i] - origin, key: stss ? sync.has(i) : true });
  if (!samples[0].key && stss) return null; // does not start on a key frame: cannot be decoded from the start
  let last = 0;
  for (const x of samples) if (x.cts > last) last = x.cts;
  const step = count > 1 ? last / (count - 1) : 0;
  return { timescale, codec, description, width, height, rotation, samples, duration: (last + step) / timescale };
}

async function readMoov(blob: Blob): Promise<DataView | null> {
  let p = 0;
  while (p + 8 <= blob.size) {
    const head = new DataView(await blob.slice(p, p + 16).arrayBuffer());
    if (head.byteLength < 8) return null;
    let size = head.getUint32(0);
    const type = tag(head, 4);
    if (size === 1 && head.byteLength >= 16) size = Number(head.getBigUint64(8));
    else if (size === 0) size = blob.size - p;
    if (size < 8) return null;
    if (type === "moov") {
      if (size > 200_000_000) return null;
      return new DataView(await blob.slice(p, p + size).arrayBuffer());
    }
    p += size;
  }
  return null;
}

export interface FrameSource {
  /** size of the picture after it has been turned upright */
  width: number;
  height: number;
  duration: number;
  /**
   * Draws the picture that is showing at `t` seconds, upright, into `ctx` (a canvas of width × height).
   * Resolves true when this is a new picture, false when it is the one already there.
   */
  render(t: number, ctx: CanvasRenderingContext2D): Promise<boolean>;
  close(): void;
}

export async function openFrameSource(blob: Blob): Promise<FrameSource | null> {
  try {
    if (typeof VideoDecoder === "undefined" || typeof EncodedVideoChunk === "undefined") return null;
    const moov = await readMoov(blob);
    if (!moov) return null;
    const mv = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
    let track: Track | null = null;
    for (const b of boxes(mv, 8, mv.byteLength)) {
      if (b.type !== "trak") continue;
      track = parseTrack(mv, b);
      if (track) break;
    }
    if (!track) return null;
    const cfg: VideoDecoderConfig = { codec: track.codec, description: track.description, codedWidth: track.width, codedHeight: track.height };
    if (!(await VideoDecoder.isConfigSupported(cfg)).supported) return null;

    const tr = track;
    const samples = tr.samples;
    const q: VideoFrame[] = [];
    let err: unknown = null;
    let wake: (() => void) | null = null;
    const poke = () => wake?.();
    const decoder = new VideoDecoder({
      output: (f) => {
        lastProgress = performance.now();
        q.push(f);
        poke();
      },
      error: (e) => {
        err = e;
        poke();
      },
    });
    decoder.configure(cfg);

    let fed = 0;
    let flushed = false;
    let lastProgress = performance.now();
    const reads = new Map<number, Promise<ArrayBuffer>>();
    const read = (i: number) => {
      let r = reads.get(i);
      if (!r) {
        r = blob.slice(samples[i].off, samples[i].off + samples[i].size).arrayBuffer();
        reads.set(i, r);
      }
      return r;
    };
    // Decode order is the file's order. Feeding runs ahead on its own (a few pictures at most), so the decoder works while the
    // caller is drawing and encoding the previous frame instead of the two taking turns.
    let feeding = false;
    const pump = async () => {
      if (feeding) return;
      feeding = true;
      try {
        while (fed < samples.length && decoder.decodeQueueSize < 6 && q.length < 4 && !err) {
          for (let k = 1; k <= 6 && fed + k < samples.length; k++) void read(fed + k);
          const i = fed++;
          const data = await read(i);
          reads.delete(i);
          decoder.decode(new EncodedVideoChunk({ type: samples[i].key ? "key" : "delta", timestamp: Math.round((samples[i].cts / tr.timescale) * 1e6), data }));
        }
      } catch (e) {
        err = e;
        poke();
      } finally {
        feeding = false;
      }
    };
    const waitOutput = () =>
      new Promise<void>((resolve) => {
        const t = setTimeout(() => {
          wake = null;
          resolve();
        }, 4000);
        wake = () => {
          clearTimeout(t);
          wake = null;
          resolve();
        };
      });

    const rot = tr.rotation;
    const W = rot === 90 || rot === 270 ? tr.height : tr.width;
    const H = rot === 90 || rot === 270 ? tr.width : tr.height;
    // The file says exactly when each picture starts, so the right one is known without looking ahead. Pictures are copied into the
    // caller's canvas and closed at once: a decoder only has a few pictures to give out and stops when too many are kept.
    const starts = samples.map((x) => Math.round((x.cts / tr.timescale) * 1e6)).sort((x, y) => x - y);
    const targetFor = (us: number) => {
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= us) lo = mid;
        else hi = mid - 1;
      }
      return starts[lo];
    };
    let painted = -1;
    const paint = (ctx: CanvasRenderingContext2D, f: VideoFrame) => {
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (rot === 0) ctx.drawImage(f, 0, 0, w, h);
      else {
        ctx.translate(w / 2, h / 2);
        ctx.rotate((rot * Math.PI) / 180);
        // the frame is drawn in its own (unturned) size, centred
        const fw = rot === 180 ? w : h;
        const fh = rot === 180 ? h : w;
        ctx.drawImage(f, -fw / 2, -fh / 2, fw, fh);
      }
      ctx.restore();
    };

    return {
      width: W,
      height: H,
      duration: tr.duration,
      async render(t: number, ctx: CanvasRenderingContext2D) {
        // a millisecond of slack: times are rounded to microseconds, and a picture exactly on the beat must count as shown
        const target = targetFor(Math.max(0, t) * 1e6 + 1000);
        if (target === painted) {
          void pump();
          return false;
        }
        let idle = 0;
        for (;;) {
          while (q.length && q[0].timestamp < target) q.shift()!.close();
          if (q.length) break;
          if (err) throw err;
          if (performance.now() - lastProgress > 15000) throw new Error("video decoder stalled");
          if (fed < samples.length) {
            void pump();
            await waitOutput();
          } else if (!flushed) {
            flushed = true;
            void decoder.flush().then(poke, poke);
            await waitOutput();
          } else if (decoder.decodeQueueSize === 0 && idle++ > 2) return false;
          else await waitOutput();
        }
        const f = q.shift()!;
        try {
          paint(ctx, f);
          painted = f.timestamp;
        } finally {
          f.close();
        }
        void pump(); // the next pictures decode while this one is being used
        return true;
      },
      close() {
        try {
          while (q.length) q.shift()!.close();
          decoder.close();
        } catch {
          /* ignore */
        }
      },
    };
  } catch (e) {
    console.warn("frame source unavailable", e);
    return null;
  }
}
