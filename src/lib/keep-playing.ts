/**
 * Keeps a muted, looping background video running. Browsers and computers stop one for their own reasons (saving power,
 * waking from sleep, a graphics driver reset, coming back to a tab), and nothing would ever start it again.
 * A stop is undone at once; a picture that has frozen while the video still claims to play is nudged, then reloaded.
 */
export function keepPlaying(v: HTMLVideoElement): () => void {
  const root = document.documentElement;
  // not while nobody can see it, nor while a share video is being rendered (that switches the page off on purpose)
  const wanted = () => !document.hidden && !root.classList.contains("exporting");
  let last = -1; // the time shown at the previous check
  let frozen = 0; // checks in a row without the picture moving
  let reloads = 0; // in a row, so a file that cannot be played is not reloaded for ever

  const play = () => {
    if (wanted() && v.paused && !v.error) v.play().catch(() => undefined); // refused: the next check or click tries again
  };
  const reload = () => {
    frozen = 0;
    last = -1;
    if (reloads >= 4) return;
    reloads++;
    v.load();
    play();
  };

  const check = () => {
    if (!wanted()) { frozen = 0; last = -1; return; }
    if (v.error) { if (v.error.code !== MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) reload(); return; }
    if (v.paused) { play(); return; }
    if (v.currentTime !== last) {
      if (last >= 0) reloads = 0;
      last = v.currentTime;
      frozen = 0;
      return;
    }
    frozen++;
    const ready = v.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA; // if not, it is only waiting for the network
    if (ready && frozen === 2 && v.duration > 0) {
      v.currentTime = (v.currentTime + 0.1) % v.duration;
      last = v.currentTime; // the nudge itself is not the picture moving again
    } else if ((ready && frozen >= 4) || frozen >= 20) reload();
  };

  let replayed = 0;
  const later = () => {
    if (Date.now() - replayed < 1000) return; // something insists on pausing: leave it to the once-a-second check
    replayed = Date.now();
    window.setTimeout(play, 0);
  };
  const rewind = () => { v.currentTime = 0; play(); }; // "loop" should never let it end
  const visibility = () => {
    frozen = 0;
    last = -1;
    if (document.hidden) v.pause();
    else play();
  };
  const back = () => { reloads = 0; check(); };

  v.addEventListener("pause", later);
  v.addEventListener("ended", rewind);
  v.addEventListener("canplay", play);
  document.addEventListener("visibilitychange", visibility);
  // a browser that refuses to start a video by itself allows it on the first click or key
  document.addEventListener("pointerdown", play, true);
  document.addEventListener("keydown", play, true);
  window.addEventListener("focus", play);
  window.addEventListener("pageshow", back);
  window.addEventListener("online", back);
  const timer = window.setInterval(check, 1000);
  play();

  return () => {
    window.clearInterval(timer);
    v.removeEventListener("pause", later);
    v.removeEventListener("ended", rewind);
    v.removeEventListener("canplay", play);
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("pointerdown", play, true);
    document.removeEventListener("keydown", play, true);
    window.removeEventListener("focus", play);
    window.removeEventListener("pageshow", back);
    window.removeEventListener("online", back);
  };
}
