/**
 * The "something interrupted" screen, shared by the app (ConnectionError.tsx) and the server's last-resort page below.
 * It carries its own styles on purpose: it has to look right even when the app's CSS or scripts failed to load.
 */
export const ERROR_CSS = `
.rx-err{min-height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:20px;background:#f0f0ec;font:15px/1.55 Inter,system-ui,-apple-system,sans-serif}
.rx-card{width:100%;max-width:560px;box-sizing:border-box;background:#fafaf8;border:1px solid #e4e4de;border-radius:18px;padding:38px 32px 30px;text-align:center;box-shadow:0 1px 2px rgba(0,0,0,.04),0 18px 44px -20px rgba(0,0,0,.18);animation:rx-in .35s ease both}
.rx-icon{width:84px;height:84px;margin:0 auto 24px;border-radius:50%;background:#ecece7;display:grid;place-items:center}
.rx-card h1{margin:0 0 10px;font-size:23px;line-height:1.3;font-weight:700;letter-spacing:-.01em;color:#151515!important}
.rx-card p{margin:0 auto;max-width:460px;color:#55555c!important}
.rx-actions{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin-top:26px}
.rx-btn{display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 18px;border-radius:9px;border:1px solid #d9d9d3;background:#fff;color:#1d1d1f!important;font-family:inherit;font-size:14.5px;font-weight:600;line-height:1;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.06);transition:transform .15s ease,background-color .15s ease}
.rx-btn *{color:inherit!important}
.rx-btn:hover{background:#f4f4f1;transform:translateY(-1px)}
.rx-btn:active{transform:translateY(0)}
.rx-btn.rx-main{background:#2e3138;border-color:#2e3138;color:#fff!important}
.rx-btn.rx-main:hover{background:#1f2126}
.rx-links{display:flex;flex-wrap:wrap;gap:6px 12px;justify-content:center;align-items:center;margin-top:28px;font-size:13.5px}
.rx-links a,.rx-links button{background:none;border:0;padding:0;font:inherit;cursor:pointer;color:#77777e!important;text-decoration:none}
.rx-links a:hover,.rx-links button:hover{color:#151515!important;text-decoration:underline}
.rx-dot{color:#b4b4ae}
.rx-btn:focus-visible,.rx-links a:focus-visible,.rx-links button:focus-visible{outline:2px solid #2e3138;outline-offset:3px}
@keyframes rx-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.rx-card{animation:none}.rx-btn{transition:none}}
@media (max-width:480px){.rx-card{padding:30px 20px 24px}.rx-btn{flex:1 1 100%;justify-content:center}}
`;

/** A plug pulled out of its socket, crossed by an amber line. */
export const ERROR_ICON = `<svg width="50" height="50" viewBox="0 0 48 48" fill="none" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round" stroke-width="3">
<g stroke="#6f7178" transform="rotate(-45 24 24)"><path d="M17 16h-4a8 8 0 0 0 0 16h4z"/><path d="M5 24H0M17 20h5M17 28h5"/><path d="M29 16h6a8 8 0 0 1 0 16h-6z"/><path d="M43 24h5"/></g>
<path d="M11 11l26 26" stroke="#e59a2f" stroke-width="3.5"/></svg>`;

export const SUPPORT_FALLBACK_URL = "https://discord.gg/pmMZvKJ7vY";

export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Connection interrupted</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>body{margin:0}${ERROR_CSS}</style>
  </head>
  <body>
    <main class="rx-err">
      <div class="rx-card">
        <div class="rx-icon">${ERROR_ICON}</div>
        <h1>Session Connection Interrupted</h1>
        <p>Realm couldn't get an answer from the server. Trades and journal entries you saved are safe. <span id="rx-count"></span></p>
        <div class="rx-actions">
          <button class="rx-btn rx-main" onclick="location.reload()">Try again</button>
          <button class="rx-btn" onclick="location.assign('/')">Go home</button>
        </div>
        <div class="rx-links"><a href="${SUPPORT_FALLBACK_URL}" target="_blank" rel="noopener noreferrer">Contact support</a></div>
      </div>
    </main>
    <script>
      (function(){
        var el=document.getElementById("rx-count"),k="realm:error-retries",s={n:0,t:0};
        try{s=JSON.parse(sessionStorage.getItem(k))||s}catch(e){}
        if(Date.now()-s.t>60000)s.n=0;
        if(s.n>=2){el.textContent="Automatic retry has stopped.";return}
        var left=5;
        (function tick(){
          if(left<=0){try{sessionStorage.setItem(k,JSON.stringify({n:s.n+1,t:Date.now()}))}catch(e){}location.reload();return}
          el.textContent="Retrying in "+left+" seconds...";left--;setTimeout(tick,1000)
        })();
      })();
    </script>
  </body>
</html>`;
}
