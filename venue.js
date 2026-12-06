// BEYOND THE KNOWN · venue mode (gallery operation, 2027.3.15–27)
//
// Off unless a page is opened with ?venue=… ; the choice is kept in sessionStorage,
// so it survives the journey's own page changes (which drop unknown parameters).
//
//   ?venue=kiosk  iMac stations. Cursor hides when still, browser zoom and the
//                 context menu are blocked, and after 3 minutes without input a
//                 standalone work fades to black and returns to its home page.
//                 Home = ?home=<url>, else the page that linked here, else the
//                 first page opened in venue mode.
//   ?venue=loop   projector. Same as kiosk on the journey pages, plus: START is
//                 pressed by itself, planet 4 chooses the settlement after a
//                 pause, and after the last sentence of the epilogue the screen
//                 stays dark, then the opening plays again from a fresh mission.
//   ?venue=0      turns venue mode off for this tab.
//
// Launch the browser itself in kiosk mode (e.g. Chrome --kiosk) so the address
// bar cannot be reached; a page script cannot do that part.
(() => {
  const KEY = "beyond-known:venue:v1";
  const params = new URLSearchParams(location.search);
  let config = null;
  try {
    config = JSON.parse(sessionStorage.getItem(KEY) || "null");
  } catch {}
  const asked = params.get("venue");
  if (asked !== null) {
    if (asked === "0" || asked === "off") {
      try {
        sessionStorage.removeItem(KEY);
      } catch {}
      return;
    }
    const mode = asked === "loop" ? "loop" : "kiosk";
    let home = params.get("home");
    if (!home && document.referrer) {
      try {
        const from = new URL(document.referrer);
        if (from.origin === location.origin && from.href !== location.href) home = from.href;
      } catch {}
    }
    if (!home) {
      const here = new URL(location.href);
      here.searchParams.delete("venue");
      home = here.href;
    }
    config = { mode, home: new URL(home, location.href).href };
    try {
      sessionStorage.setItem(KEY, JSON.stringify(config));
    } catch {}
  }
  if (!config) return;

  const page = location.pathname.split("/").pop() || "index.html";
  const JOURNEY = /^(index|planet-0[1-4]|space-0[1-3]|migration|arrival|terraform|end)\.html$/;
  const onJourney = JOURNEY.test(page);
  const loop = config.mode === "loop";
  const root = document.documentElement;
  root.dataset.venue = config.mode;

  // ---- STATE --------------------------------------------------------------
  let lastInput = performance.now();
  let leaving = false;
  const IDLE_FADE = 165e3; // standalone works: begin to fade after 2:45 of stillness
  const IDLE_RETURN = 180e3; // and return home at 3:00

  // ---- UI: cursor and the black veil ---------------------------------------
  const style = document.createElement("style");
  style.textContent = `
    html[data-venue].venue-still, html[data-venue].venue-still * { cursor: none !important; }
    html[data-venue] { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
    #venue-veil { position: fixed; inset: 0; z-index: 2147483646; background: #000;
      opacity: 0; pointer-events: none; transition: opacity 1.2s ease; }
  `;
  const veil = document.createElement("div");
  veil.id = "venue-veil";
  veil.setAttribute("aria-hidden", "true");
  const mount = () => {
    document.head.append(style);
    document.body.append(veil);
  };
  document.body ? mount() : addEventListener("DOMContentLoaded", mount, { once: true });

  function fadeTo(opacity, seconds) {
    veil.style.transition = `opacity ${seconds}s ease`;
    veil.style.opacity = String(opacity);
  }
  function leave(url, seconds = 4) {
    if (leaving) return;
    leaving = true;
    fadeTo(1, seconds);
    setTimeout(() => location.assign(url), seconds * 1e3 + 200);
  }

  // ---- INTERACTION: any input wakes the room --------------------------------
  let stillTimer = 0;
  const wake = () => {
    lastInput = performance.now();
    root.classList.remove("venue-still");
    clearTimeout(stillTimer);
    stillTimer = setTimeout(() => root.classList.add("venue-still"), 2500);
    if (!leaving && veil.style.opacity !== "0" && !onJourney) fadeTo(0, 0.6);
  };
  for (const type of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"]) {
    addEventListener(type, wake, { passive: true, capture: true });
  }
  wake();
  addEventListener("contextmenu", (e) => e.preventDefault(), { capture: true });
  addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) e.preventDefault();
    },
    { passive: false, capture: true },
  );
  addEventListener(
    "keydown",
    (e) => {
      if ((e.ctrlKey || e.metaKey) && ["+", "-", "=", "0"].includes(e.key)) e.preventDefault();
    },
    { capture: true },
  );
  addEventListener("gesturestart", (e) => e.preventDefault(), { capture: true });

  // ---- TEMPORAL: idle return for standalone works ---------------------------
  if (!onJourney) {
    setInterval(() => {
      if (leaving || document.hidden) return;
      const idle = performance.now() - lastInput;
      if (idle >= IDLE_RETURN) {
        const home = new URL(config.home);
        if (home.href === location.href) {
          leaving = true;
          location.reload();
        } else leave(home.href, 1);
      } else if (idle >= IDLE_FADE) {
        fadeTo(1, (IDLE_RETURN - IDLE_FADE) / 1e3);
      }
    }, 1000);
  }

  if (!loop || !onJourney) return;

  // ---- LOOP: the projector carries the journey by itself --------------------
  const visible = (el) => !!el && !el.hidden && !el.disabled && el.getClientRects().length > 0;
  let pending = null;
  const pressAfter = (el, delay) => {
    if (pending?.el === el) return;
    pending = { el, at: performance.now() + delay };
  };
  setInterval(() => {
    if (leaving) return;
    if (page === "index.html") {
      const restart = document.getElementById("ti-restart");
      const start = document.getElementById("ti-start");
      // a finished mission is cleared so every cycle is the same first voyage
      if (visible(restart)) pressAfter(restart, 8e3);
      else if (visible(start)) pressAfter(start, 8e3);
    }
    if (page === "planet-04.html") {
      const settle = document.querySelector('[data-venue-auto="settle"]');
      if (visible(settle)) pressAfter(settle, 20e3);
    }
    if (pending && performance.now() >= pending.at) {
      const el = pending.el;
      pending = null;
      if (visible(el)) el.click();
    }
  }, 500);

  if (page === "end.html") {
    // The last sentence rises and leaves; then darkness, then the opening again.
    let seen = false;
    let after = 0;
    setInterval(() => {
      if (leaving) return;
      const line = document.getElementById("line");
      if (!line) return;
      const opacity = parseFloat(getComputedStyle(line).opacity) || 0;
      if (opacity > 0.9) seen = true;
      if (seen && opacity < 0.02 && !after) {
        after = setTimeout(() => {
          fadeTo(1, 6);
          setTimeout(() => leave(new URL("index.html", location.href).href, 0.1), 6e3 + 20e3);
        }, 4e3);
      }
    }, 500);
  }
})();
