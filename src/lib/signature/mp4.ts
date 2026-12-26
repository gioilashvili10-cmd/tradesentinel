/**
 * A small MP4 writer for one video track (H.264 or VP9) made of WebCodecs chunks. Enough for the signature export,
 * so no extra dependency is needed. Layout: ftyp, moov (index first, so it plays while loading), mdat.
 */
export type Sample = { data: Uint8Array; key: boolean; pts: number /* microseconds */ };

const str = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u8 = (...v: number[]) => Uint8Array.from(v);
const u16 = (v: number) => u8((v >>> 8) & 255, v & 255);
const u32 = (...v: number[]) => {
  const out = new Uint8Array(v.length * 4);
  const dv = new DataView(out.buffer);
  v.forEach((x, i) => dv.setUint32(i * 4, x >>> 0));
  return out;
};
function cat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
const box = (type: string, ...body: Uint8Array[]) => {
  const inner = cat(body);
  return cat([u32(inner.length + 8), str(type), inner]);
};
const full = (type: string, version: number, flags: number, ...body: Uint8Array[]) => box(type, u32((version << 24) | flags), ...body);
const MATRIX = u32(0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000);

export function muxMp4(o: { codec: "avc" | "vp9"; description?: Uint8Array; width: number; height: number; fps: number; samples: Sample[] }): Uint8Array<ArrayBuffer> {
  const { width, height, fps, samples } = o;
  const scale = fps * 1000;
  const delta = 1000;
  const duration = samples.length * delta;
  const config =
    o.codec === "avc"
      ? box("avcC", o.description!)
      : full("vpcC", 1, 0, u8(0, 41, (8 << 4) | (1 << 1), 1, 1, 1, 0, 0));
  const entry = box(
    o.codec === "avc" ? "avc1" : "vp09",
    u8(0, 0, 0, 0, 0, 0),
    u16(1),
    new Uint8Array(16),
    u16(width),
    u16(height),
    u32(0x00480000, 0x00480000, 0),
    u16(1),
    new Uint8Array(32),
    u16(24),
    u16(0xffff),
    config,
  );
  // presentation offsets, only needed if the encoder reordered frames
  const offsets = samples.map((s, i) => Math.round((s.pts / 1e6) * scale) - i * delta);
  const stbl = (chunkOffset: number) =>
    box(
      "stbl",
      full("stsd", 0, 0, u32(1), entry),
      full("stts", 0, 0, u32(1, samples.length, delta)),
      ...(offsets.some((v) => v !== 0) ? [full("ctts", 1, 0, u32(samples.length, ...offsets.flatMap((v) => [1, v])))] : []),
      full("stss", 0, 0, u32(samples.filter((s) => s.key).length, ...samples.flatMap((s, i) => (s.key ? [i + 1] : [])))),
      full("stsc", 0, 0, u32(1, 1, samples.length, 1)),
      full("stsz", 0, 0, u32(0, samples.length, ...samples.map((s) => s.data.length))),
      full("stco", 0, 0, u32(1, chunkOffset)),
    );
  const moov = (chunkOffset: number) =>
    box(
      "moov",
      full("mvhd", 0, 0, u32(0, 0, scale, duration, 0x00010000), u16(0x0100), new Uint8Array(10), MATRIX, new Uint8Array(24), u32(2)),
      box(
        "trak",
        full("tkhd", 0, 3, u32(0, 0, 1, 0, duration, 0, 0), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width << 16, height << 16)),
        box(
          "mdia",
          full("mdhd", 0, 0, u32(0, 0, scale, duration), u16(0x55c4), u16(0)),
          full("hdlr", 0, 0, u32(0), str("vide"), new Uint8Array(12), str("VideoHandler\0")),
          box("minf", full("vmhd", 0, 1, new Uint8Array(8)), box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))), stbl(chunkOffset)),
        ),
      ),
    );
  const ftyp = box("ftyp", str("isom"), u32(512), str("isom"), str("iso2"), str(o.codec === "avc" ? "avc1" : "vp09"), str("mp41"));
  const bytes = samples.reduce((a, s) => a + s.data.length, 0);
  const offset = ftyp.length + moov(0).length + 8;
  return cat([ftyp, moov(offset), u32(bytes + 8), str("mdat"), ...samples.map((s) => s.data)]);
}
