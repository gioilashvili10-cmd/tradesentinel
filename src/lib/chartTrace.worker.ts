/// <reference lib="webworker" />
import { lineFromChart, readChart } from "@/lib/chartTrace";

/**
 * Reads a chart screenshot off the main thread. Scanning a screenshot pixel by pixel takes from a quarter of a second to
 * several seconds, and done on the page itself it freezes everything (typing, scrolling, the card animation) for that long.
 */
interface Job { id: number; buf: ArrayBuffer; w: number; h: number; direction: string; entry?: number | string; exit?: number | string }

self.onmessage = (e: MessageEvent<Job>) => {
  const { id, buf, w, h, direction, entry, exit } = e.data;
  try {
    const img = { data: new Uint8ClampedArray(buf), width: w, height: h, colorSpace: "srgb" } as unknown as ImageData;
    const read = readChart(img);
    const out = read ? lineFromChart(read, { direction } as never, entry, exit) : null;
    (self as unknown as Worker).postMessage({ id, line: out && "line" in out ? out.line : null });
  } catch {
    (self as unknown as Worker).postMessage({ id, line: null });
  }
};
