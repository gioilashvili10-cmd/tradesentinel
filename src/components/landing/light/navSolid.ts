import { useEffect, useState, type RefObject } from "react";

/**
 * Should the landing header put its frosted bar on? Only when something would fight with the words: a dark part of the picture,
 * a dark block, or page text / media actually running underneath them. Over plain light paper the header stays bare.
 */
const WORDS = ".es-link, .es-login, .es-nav-cta, .es-brand-mark-link, .es-burger";
const DARK = 140; // 0..255; anything darker under a word counts

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const pixels = new Map<string, ImageData>();

/** Brightness of a hero-art layer at a screen point, or null where the layer is not (or is see-through). */
function artAt(img: HTMLImageElement, x: number, y: number): number | null {
  const r = img.getBoundingClientRect();
  if (!r.width || x < r.left || x >= r.right || y < r.top || y >= r.bottom || !img.complete || !img.naturalWidth) return null;
  let d = pixels.get(img.currentSrc);
  if (!d) {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = Math.max(1, Math.round((240 * img.naturalHeight) / img.naturalWidth));
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, 0, c.width, c.height);
    d = g.getImageData(0, 0, c.width, c.height);
    pixels.set(img.currentSrc, d);
  }
  const px = Math.floor(((x - r.left) / r.width) * d.width);
  const py = Math.floor(((y - r.top) / r.height) * d.height);
  const i = (py * d.width + px) * 4;
  return d.data[i + 3] < 128 ? null : luma(d.data[i], d.data[i + 1], d.data[i + 2]);
}

/** Text of this very element running through the box. */
function textIn(el: Element, box: DOMRect): boolean {
  const range = document.createRange();
  for (const node of el.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom) return true;
  }
  return false;
}

function busyUnder(header: HTMLElement): boolean {
  const artHost = document.querySelector(".es .es-art")?.parentElement ?? null;
  const art = [...document.querySelectorAll<HTMLImageElement>(".es .es-art img")];
  const read = (el: Element, box: DOMRect) => {
    if (el instanceof HTMLVideoElement || el instanceof HTMLCanvasElement || el instanceof HTMLImageElement || el instanceof SVGElement) return "busy";
    if (textIn(el, box)) return "busy";
    const s = getComputedStyle(el);
    const bg = s.backgroundImage.includes("gradient") ? s.backgroundImage : s.backgroundColor;
    const c = bg.match(/rgba?\(([^)]+)\)/)?.[1].split(/[ ,/]+/).map(Number);
    if (!c || (c[3] ?? 1) <= 0.5) return "clear";
    return luma(c[0], c[1], c[2]) < DARK ? "busy" : "light";
  };
  for (const word of header.querySelectorAll(WORDS)) {
    const w = word.getBoundingClientRect();
    if (!w.width) continue; // hidden at this screen size
    const box = new DOMRect(w.left, w.top - 12, w.width, w.height + 24); // a little early, so the bar is there before they touch
    // what each element under this word paints: something dark or busy, an opaque light sheet, or nothing that matters
    const seen = new Map<Element, "busy" | "light" | "clear">();
    for (const x of [box.left + box.width * 0.2, box.left + box.width * 0.8]) {
      // steps smaller than a line of small print, so none slips between two samples
      for (let y = Math.max(1, box.top); y <= box.bottom; y += 11) {
        for (const el of document.elementsFromPoint(x, y)) {
          if (header.contains(el)) continue;
          // the hero picture ignores the pointer, so it is never returned itself: read its pixels, top layer first
          if (el === artHost) {
            for (let i = art.length - 1; i >= 0; i--) {
              const v = artAt(art[i], x, y);
              if (v === null) continue;
              if (v < DARK) return true;
              break;
            }
            break;
          }
          let kind = seen.get(el);
          if (!kind) seen.set(el, (kind = read(el, box)));
          if (kind === "busy") return true;
          if (kind === "light") break; // nothing below it shows
        }
      }
    }
  }
  return false;
}

/** True while the header needs its bar. Never at the very top of the page. */
export function useNavSolid(header: RefObject<HTMLElement | null>): boolean {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    let timer = 0, off = 0;
    const check = () => {
      timer = 0;
      const el = header.current;
      if (!el) return;
      if (window.scrollY > 12 && busyUnder(el)) {
        window.clearTimeout(off);
        off = 0;
        setSolid(true);
      } else if (window.scrollY <= 12) {
        window.clearTimeout(off);
        off = 0;
        setSolid(false);
      } else if (!off) {
        // wait before switching off, so the bar does not blink in the gaps between two lines of text
        off = window.setTimeout(() => { off = 0; if (header.current && !busyUnder(header.current)) setSolid(false); }, 220);
      }
    };
    const later = () => { if (!timer) timer = window.setTimeout(check, 100); };
    check();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    window.addEventListener("load", later);
    document.addEventListener("click", later);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(off);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      window.removeEventListener("load", later);
      document.removeEventListener("click", later);
    };
  }, [header]);
  return solid;
}
