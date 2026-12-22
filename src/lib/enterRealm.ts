// The hand-over from onboarding to the dashboard. A curtain that lives outside React covers the page change,
// opens from the middle, and the dashboard's pieces arrive one after another behind it.

let running = false;

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

function arrive(el: Element | null, from: Keyframe, delay: number, duration = 1000) {
  if (!el || typeof el.animate !== "function") return;
  // `translate` / `scale` (not `transform`) so elements that are centred with a transform stay where they belong;
  // "backwards" holds the hidden state during the delay and leaves nothing behind afterwards
  el.animate([from, { opacity: 1, translate: "0 0", scale: "1", filter: "blur(0px)" }], { duration, delay, easing: EASE, fill: "backwards" });
}

function revealDashboard() {
  arrive(document.querySelector(".isl"), { opacity: 0, translate: "0 -34px", filter: "blur(8px)" }, 260);
  // outermost cards only: a section inside a section would be animated twice
  const cards = Array.from(document.querySelectorAll(".dashboard-shell section")).filter((el) => !el.parentElement?.closest("section"));
  cards.forEach((el, i) => {
    arrive(el, { opacity: 0, translate: "0 56px", scale: "0.95", filter: "blur(12px)" }, 340 + i * 170, 1150);
  });
  arrive(document.querySelector(".dk"), { opacity: 0, translate: "0 44px", filter: "blur(6px)" }, 700);
}

export function enterRealm(navigate: () => void) {
  if (running) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    navigate();
    return;
  }
  running = true;

  const curtain = document.createElement("div");
  curtain.className = "er-curtain";
  curtain.setAttribute("aria-hidden", "true");
  curtain.innerHTML = '<div class="er-mark"><img src="/logo-mark-light.webp" alt="" /><span>REALM</span></div>';
  document.body.appendChild(curtain);

  const startedAt = performance.now();
  const open = () => {
    curtain.classList.add("is-open");
    revealDashboard();
    window.setTimeout(() => {
      curtain.remove();
      running = false;
    }, 1350);
  };

  // change the page only once it is fully covered
  window.setTimeout(() => {
    navigate();
    const wait = () => {
      const there = !!document.querySelector(".dashboard-shell");
      const spent = performance.now() - startedAt;
      // never hold the person behind the curtain: after 4 s it opens on whatever is there
      if ((there && spent > 850) || spent > 4000) window.setTimeout(open, 60);
      else window.setTimeout(wait, 40);
    };
    wait();
  }, 380);
}
