/**
 * The "something interrupted" screen, shared by the app (ConnectionError.tsx) and the server's last-resort page below.
 * It carries its own styles on purpose: it has to look right even when the app's CSS or scripts failed to load.
 */
export const ERROR_CSS = `
.rx-err{--nm:#e9ecf4;--hi:rgba(255,255,255,.92);--lo:rgba(128,137,170,.36);--ink:#2a2e42;--ink2:#4a4f68;min-height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:28px;background:var(--nm);font:16px/1.6 Inter,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
.rx-card{width:100%;max-width:580px;box-sizing:border-box;padding:46px 40px 34px;border-radius:36px;text-align:center;background:linear-gradient(145deg,#eef0f7,#e5e8f2);border:1px solid rgba(255,255,255,.65);box-shadow:20px 20px 44px var(--lo),-18px -18px 40px var(--hi),inset 1px 1px 0 rgba(255,255,255,.6);animation:rx-in .4s cubic-bezier(.2,.8,.2,1) both}
.rx-icon{width:116px;height:116px;margin:0 auto 26px;border-radius:50%;display:grid;place-items:center;box-shadow:inset 6px 6px 13px var(--lo),inset -6px -6px 13px var(--hi)}
.rx-disc{width:82px;height:82px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(145deg,#f1f3f9,#e2e5ef);box-shadow:5px 6px 13px var(--lo),-4px -4px 10px var(--hi)}
.rx-card h1{margin:0 0 12px;font-size:27px;line-height:1.25;font-weight:800;letter-spacing:-.022em;color:var(--ink)!important;text-shadow:0 1px 0 #fff}
.rx-card p{margin:0 auto;max-width:430px;font-size:16.5px;font-weight:600;color:var(--ink2)!important}
.rx-count{display:block;width:max-content;max-width:100%;margin:18px auto 0;padding:7px 18px;border-radius:999px;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ink)!important;box-shadow:inset 3px 3px 7px var(--lo),inset -3px -3px 7px var(--hi)}
.rx-count:empty{display:none}
.rx-actions{display:flex;flex-wrap:wrap;gap:18px;justify-content:center;margin-top:28px}
.rx-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;height:52px;min-width:170px;padding:0 26px;border-radius:999px;border:1px solid rgba(255,255,255,.7);background:linear-gradient(145deg,#eff1f8,#e3e6f0);color:var(--ink)!important;font-family:inherit;font-size:15.5px;font-weight:700;line-height:1;cursor:pointer;box-shadow:7px 8px 16px var(--lo),-6px -6px 14px var(--hi);transition:transform .16s ease,box-shadow .16s ease}
.rx-btn *{color:inherit!important}
.rx-btn:hover{transform:translateY(-2px);box-shadow:9px 11px 20px var(--lo),-7px -7px 16px var(--hi)}
.rx-btn:active{transform:translateY(0);box-shadow:inset 4px 4px 9px var(--lo),inset -4px -4px 9px var(--hi)}
.rx-btn.rx-main{border-color:#14151b;background:linear-gradient(145deg,#353848,#14151b);color:#fff!important;box-shadow:7px 10px 20px rgba(52,58,92,.42),-5px -5px 12px var(--hi),inset 0 1px 0 rgba(255,255,255,.2)}
.rx-btn.rx-main:hover{box-shadow:9px 14px 26px rgba(52,58,92,.46),-6px -6px 14px var(--hi),inset 0 1px 0 rgba(255,255,255,.24)}
.rx-btn.rx-main:active{box-shadow:inset 4px 5px 11px rgba(0,0,0,.6)}
.rx-links{display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:center;align-items:center;margin-top:30px;font-size:14px;font-weight:700}
.rx-links a,.rx-links button{background:none;border:0;padding:4px 2px;font:inherit;cursor:pointer;color:#6a7090!important;text-decoration:none}
.rx-links a:hover,.rx-links button:hover{color:var(--ink)!important;text-decoration:underline;text-underline-offset:4px}
.rx-dot{color:#a9aec6}
.rx-btn:focus-visible,.rx-links a:focus-visible,.rx-links button:focus-visible{outline:3px solid #5457f5;outline-offset:3px}
@keyframes rx-in{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.rx-card{animation:none}.rx-btn{transition:none}}
@media (max-width:480px){.rx-err{padding:18px}.rx-card{padding:34px 22px 26px;border-radius:30px}.rx-card h1{font-size:23px}.rx-btn{flex:1 1 100%}}
`;

/** A plug pulled out of its socket, crossed by an amber line (the pale stroke under it keeps the two apart). */
export const ERROR_ICON = `<div class="rx-disc"><svg width="52" height="52" viewBox="0 0 48 48" fill="none" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
<g stroke="#4a4f68" stroke-width="3.4" transform="rotate(-45 24 24)"><path d="M16 16h-3a8 8 0 0 0 0 16h3z"/><path d="M5 24H1M16 20h4M16 28h4"/><path d="M31 16h4a8 8 0 0 1 0 16h-4z"/><path d="M43 24h4"/></g>
<path d="M12 12l24 24" stroke="#e8ebf4" stroke-width="9"/><path d="M12 12l24 24" stroke="#f09a26" stroke-width="4"/></svg></div>`;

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
        <p>Realm couldn't get an answer from the server. Trades and journal entries you saved are safe.</p>
        <span class="rx-count" id="rx-count" aria-live="polite"></span>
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
