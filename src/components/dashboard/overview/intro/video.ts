/**
 * The 3D part of the film, already drawn (from source/): a video, which the graphics chip of any computer plays
 * without effort. Drawing it live made modest machines crawl.
 */
let loaded: { file: string; url: Promise<string> } | null = null;

function file() {
  const shape = window.innerHeight > window.innerWidth ? "tall" : "wide";
  const mp4 = document.createElement("video").canPlayType('video/mp4; codecs="avc1.640028"');
  return `/intro/film-${shape}.${mp4 ? "mp4" : "webm"}`;
}

/** The video for this screen, downloaded whole so it cannot stall half way. Safe to call early and again. */
export function fetchFilm(): Promise<string> {
  const name = file();
  if (loaded?.file !== name) {
    const url = fetch(name)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => name); // let the video element try for itself
    loaded = { file: name, url };
  }
  return loaded.url;
}
