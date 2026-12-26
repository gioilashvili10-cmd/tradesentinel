/** PNG and video export. Video is rendered frame by frame at full size, not screen-recorded. */
import { DURATION, type Composition } from "./compose";
import { muxMp4, type Sample } from "./mp4";

export const pngBlob = (c: Composition) =>
  new Promise<Blob>((ok, fail) => {
    c.render(DURATION);
    c.canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Could not create the image"))), "image/png");
  });

type VideoResult = { blob: Blob; ext: "mp4" | "webm"; note: string };

async function pickCodec(width: number, height: number, fps: number) {
  if (typeof VideoEncoder === "undefined") return null;
  const options: { codec: string; kind: "avc" | "vp9" }[] = [
    { codec: "avc1.64002A", kind: "avc" },
    { codec: "avc1.640033", kind: "avc" },
    { codec: "avc1.4D0034", kind: "avc" },
    { codec: "avc1.42E034", kind: "avc" },
    { codec: "vp09.00.41.08", kind: "vp9" },
  ];
  for (const o of options) {
    const config: VideoEncoderConfig = {
      codec: o.codec,
      width,
      height,
      framerate: fps,
      bitrate: 16_000_000,
      latencyMode: "quality",
      ...(o.kind === "avc" ? { avc: { format: "avc" as const } } : {}),
    };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return { ...o, config };
    } catch {
      /* try the next one */
    }
  }
  return null;
}

export async function videoBlob(c: Composition, progress: (p: number) => void, signal: AbortSignal, fps = 60): Promise<VideoResult> {
  const { width, height } = c.canvas;
  const picked = await pickCodec(width, height, fps);
  if (!picked) return recordRealtime(c, progress, signal);

  const samples: Sample[] = [];
  let description: Uint8Array | undefined;
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key", pts: chunk.timestamp });
      const d = meta?.decoderConfig?.description;
      if (d && !description) {
        const view = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer);
        description = view.slice();
      }
    },
    error(e) {
      failure = e;
    },
  });
  try {
    encoder.configure(picked.config);
    const total = Math.round(DURATION * fps);
    for (let i = 0; i < total; i++) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (failure) throw failure;
      c.render(i / fps);
      const frame = new VideoFrame(c.canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 4));
      if (i % 4 === 0) {
        progress(i / total);
        await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
      }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  if (picked.kind === "avc" && !description) throw new Error("The video encoder returned no configuration");
  const bytes = muxMp4({ codec: picked.kind, description, width, height, fps, samples });
  progress(1);
  return {
    blob: new Blob([bytes], { type: "video/mp4" }),
    ext: "mp4",
    note: picked.kind === "avc" ? `${width}×${height}, ${fps} fps, H.264` : `${width}×${height}, ${fps} fps, VP9 (some apps want H.264; export from Chrome, Edge or Safari for that)`,
  };
}

/** Last resort for browsers without WebCodecs: records the animation in real time. */
async function recordRealtime(c: Composition, progress: (p: number) => void, signal: AbortSignal): Promise<VideoResult> {
  if (typeof MediaRecorder === "undefined" || !c.canvas.captureStream) throw new Error("This browser cannot export video. The PNG export still works.");
  const type = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("This browser cannot export video. The PNG export still works.");
  const stream = c.canvas.captureStream(60);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  const t0 = performance.now();
  await new Promise<void>((done) => {
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      c.render(Math.min(t, DURATION));
      progress(Math.min(1, t / DURATION));
      if (t >= DURATION + 0.2 || signal.aborted) done();
      else requestAnimationFrame(step);
    };
    step();
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  const ext = type.startsWith("video/mp4") ? "mp4" : "webm";
  return { blob: new Blob(chunks, { type: type.split(";")[0] }), ext, note: "Recorded in real time: this browser has no frame-by-frame encoder. Chrome or Edge gives the best quality." };
}
