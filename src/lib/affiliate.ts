/** Remembers which affiliate sent a visitor (`?a=code`) for 30 days, so it can be attached when they check out. */
const KEY = "ts:aff";
const TTL = 30 * 86_400_000;
const CODE_RE = /^[A-Za-z0-9_.-]{2,40}$/;

export function captureAffiliate() {
  try {
    const code = new URLSearchParams(window.location.search).get("a");
    if (code && CODE_RE.test(code)) localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {}
}

export function getAffiliate(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { code?: string; at?: number };
    if (!v.code || !CODE_RE.test(v.code) || !v.at || Date.now() - v.at > TTL) {
      localStorage.removeItem(KEY);
      return null;
    }
    return v.code;
  } catch {
    return null;
  }
}
