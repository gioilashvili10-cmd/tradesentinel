// A full load of the app (a reload, a new tab) builds itself in pieces: the bar, the wallpaper, the data, the cards. On a
// slower computer that looks like stuttering, so a plain cover with the logo stays up until the page is complete and the
// browser has calmed down. It is put up before the first paint (BOOT_SCRIPT, in the page head) and drawn by styles.css
// (html[data-boot]); runBootVeil() takes it away. Entrances wait for it through whenBooted().
import { isAppBgSettled } from "@/lib/app-background";

const BOOT_DONE = "ts:boot-done";
const LIMIT = 6000; // never hold anyone longer than this
const CALM_FRAMES = 12; // this many smooth frames in a row, with everything in place

// (the router may run head scripts again on a change of page: only the first run, the real load, counts)
export const BOOT_SCRIPT =
  '(function(){try{if(window.__tsBooted)return;window.__tsBooted=1;if(!/^\\/($|(dashboard|log|calendar|news|discipline|reviews|board|galaxy|links|settings|backtest|admin)(\\/|$)|trade\\/)/.test(location.pathname))return;var s=!!localStorage.getItem("ts-session-v1");for(var i=0;!s&&i<localStorage.length;i++){s=/^sb-.*-auth-token$/.test(localStorage.key(i))}if(!s)return;var p=null;try{p=JSON.parse(localStorage.getItem("ts:theme-prefs:v9")||"null")}catch(e){}var c=p&&/^#[0-9a-f]{6}$/i.test(p.bgColor)?p.bgColor:"#e9eef5";var n=parseInt(c.slice(1),16);var light=(0.299*(n>>16)+0.587*(n>>8&255)+0.114*(n&255))>115;var r=document.documentElement;r.style.setProperty("--boot-bg",c);r.style.setProperty("--boot-logo",light?"url(/logo-mark.webp)":"url(/logo-mark-light.webp)");r.setAttribute("data-boot","on");setTimeout(function(){r.removeAttribute("data-boot")},9000)}catch(e){}})();';

const isBooting = () => typeof document !== "undefined" && document.documentElement.getAttribute("data-boot") === "on";

/** Runs `fn` once the cover is gone (at once when there is none). Returns a way to call it off. */
export function whenBooted(fn: () => void): () => void {
  if (!isBooting()) {
    fn();
    return () => {};
  }
  window.addEventListener(BOOT_DONE, fn, { once: true });
  return () => window.removeEventListener(BOOT_DONE, fn);
}

function pageIsThere(): boolean {
  if (document.readyState !== "complete" || document.querySelector(".boot-cover")) return false;
  const bar = document.querySelector(".isl");
  // signed out after all (an expired sign-in): whatever page is shown instead
  if (!bar) return !!document.querySelector("form, main, .es");
  if (!document.querySelector("main .route-transition > *")) return false;
  if (!isAppBgSettled()) return false;
  const video = document.querySelector<HTMLVideoElement>(".app-bgmedia video");
  if (video && video.readyState < 2 && !video.error) return false;
  return Array.from(document.images).every((img) => img.complete || img.loading === "lazy");
}

export function runBootVeil(): () => void {
  if (!isBooting()) return () => {};
  const root = document.documentElement;
  const started = performance.now();
  let frame = 0;
  let calm = 0;
  let last = started;
  let fonts = !document.fonts;
  void document.fonts?.ready.then(() => { fonts = true; });

  const lift = () => {
    if (!isBooting()) return;
    cancelAnimationFrame(frame);
    window.clearTimeout(cap);
    root.setAttribute("data-boot", "out");
    window.dispatchEvent(new Event(BOOT_DONE));
    window.setTimeout(() => root.removeAttribute("data-boot"), 450);
  };
  const tick = (now: number) => {
    calm = now - last < 50 && fonts && pageIsThere() ? calm + 1 : 0;
    last = now;
    if (calm >= CALM_FRAMES || now - started > LIMIT) lift();
    else frame = requestAnimationFrame(tick);
  };
  // a tab in the background draws no frames: the timer lets it in all the same
  const cap = window.setTimeout(lift, LIMIT);
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(cap);
  };
}
