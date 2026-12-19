import { drawCard } from "./draw";
import type { CardSpec } from "./model";

export interface RecordQuality {
  /** multiplier on the card's own size (1080 wide for the portrait ratios) */
  scale: number;
  fps: number;
}

const LEVELS: RecordQuality[] = [
  { scale: 1, fps: 60 },
  { scale: 0.75, fps: 60 },
  { scale: 0.75, fps: 30 },
  { scale: 0.5, fps: 30 },
];

/** A recorder that is given a few frames of the card, so the probe loads the encoder the way the real recording will. */
async function probe(spec: CardSpec, CW: number, CH: number, q: RecordQuality, mime: string, ms: number): Promise<number> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(CW * q.scale);
  canvas.height = Math.round(CH * q.scale);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return 0;
  const S = canvas.width / CW;
  drawCard(ctx, spec, 0.5, S);
  const stream = canvas.captureStream(q.fps);
  let rec: MediaRecorder | null = null;
  try {
    rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    rec.ondataavailable = () => {};
    rec.start();
  } catch {
    return 0;
  }
  const t0 = performance.now();
  let frames = 0;
  await new Promise<void>((resolve) => {
    const tick = () => {
      drawCard(ctx, spec, 0.5 + 0.0001 * frames, S);
      frames++;
      if (performance.now() - t0 >= ms) resolve();
      else requestAnimationFrame(tick);
    };
    tick();
  });
  const fpsDone = (frames * 1000) / (performance.now() - t0);
  try {
    rec.stop();
  } catch {
    /* ignore */
  }
  stream.getTracks().forEach((t) => t.stop());
  return fpsDone;
}

/**
 * Real-time recording drops frames when the device cannot draw and encode fast enough, which looks like glitching.
 * So the card is first test-recorded for a moment at each quality, from best to cheapest, and the best one that keeps up wins.
 */
const picked = new Map<string, RecordQuality>();

export async function pickQuality(spec: CardSpec, CW: number, CH: number, mime: string, tag = ""): Promise<RecordQuality> {
  // the device does not change between two exports: the answer is kept, so the next export starts at once
  const key = `${CW}x${CH}|${mime}|${tag}`;
  const known = picked.get(key);
  if (known) return known;
  let best = LEVELS[LEVELS.length - 1];
  for (const q of LEVELS) {
    const got = await probe(spec, CW, CH, q, mime, 500);
    if (got >= q.fps * 0.8) { best = q; break; }
  }
  picked.set(key, best);
  return best;
}
