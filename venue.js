/* BEYOND THE KNOWN · venue mode (unattended operation)
 *
 * Enter once with ?venue=1 and the mode stays on for the tab (sessionStorage).
 *   index.html?venue=1           projector: the main piece runs by itself and loops
 *   field-archive.html?venue=1   station (iMac): the entry page becomes the selection screen
 *   ?venue=projector|station     force a role · &home=<url> sets the station's return page
 *   ?venue=0                     leave venue mode
 *
 * Station: 90 s without input -> the interface recedes and the work runs on its own
 * dynamics; 180 s -> the screen fades to black and returns to the selection screen.
 * Projector: START is pressed by the room, planet 4 settles by itself, and the ending
 * holds 20 s of black before the opening returns. Both roles hide the cursor, block
 * pinch / keyboard zoom, the context menu, link dragging and links that leave the site.
 */
(() => {
  "use strict";
  const KEY = "btk-venue";
  const AUTONOMOUS_MS = 90e3;
  const RETURN_MS = 180e3;
  const ENDING_BLACK_MS = 20e3;
  const START_HOLD_MS = 9e3;
  const CURSOR_REST_MS = 2500;
  const STALL_MS = 30 * 60e3;
  const FAULT_MS = 20e3;

  const here = new URL(location.href);
  const sub = /\/(observe|voyage)\/[^/]*$/.test(here.pathname);
  const siteRoot = new URL(sub ? "../" : "./", here);
  const page = here.pathname.split("/").pop() || "index.html";
  const MAIN = /^(index|planet-0[1-4]|space-0[1-3]|migration|arrival|terraform|end)\.html$/;

  let config = null;
  try {
    config = JSON.parse(sessionStorage.getItem(KEY) || "null");
  } catch {}
  const asked = here.searchParams.get("venue");
  if (asked === "0") {
    try {
      sessionStorage.removeItem(KEY);
    } catch {}
    return;
  }
  if (asked === "1" || asked === "projector" || asked === "station") {
    const role =
      asked === "1" ? (page === "index.html" && !sub ? "projector" : "station") : asked;
    const homeParam = here.searchParams.get("home");
    const entry = new URL(here.href);
    for (const k of ["venue", "home", "fresh", "intro"]) entry.searchParams.delete(k);
    entry.hash = "";
    const home =
      role === "projector"
        ? new URL("index.html", siteRoot).href
        : homeParam
          ? new URL(homeParam, here).href
          : entry.href;
    config = { role, home, since: Date.now() };
    try {
      sessionStorage.setItem(KEY, JSON.stringify(config));
    } catch {}
  }
  if (!config || (config.role !== "projector" && config.role !== "station")) return;

  const role = config.role;
  const root = document.documentElement;
  const onMainPiece = MAIN.test(page) && !sub;
  // The projector loop belongs to the main piece; anything else behaves like a station.
  const autonomousPage = role === "projector" && onMainPiece;
  root.classList.add("ti-venue", `ti-venue-${role}`, "ti-venue-cursor-off");

  const style = document.createElement("style");
  style.id = "ti-venue-style";
  style.textContent = `
html.ti-venue, html.ti-venue body {
  overscroll-behavior: none;
  touch-action: pan-x pan-y;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
html.ti-venue.ti-venue-cursor-off, html.ti-venue.ti-venue-cursor-off * { cursor: none !important; }
html.ti-venue :is(#hint, footer, #opening-links, .series-nav, #controls) { transition: opacity 2.4s ease; }
html.ti-venue.ti-venue-autonomous :is(#hint, footer, #opening-links, .series-nav, #controls) {
  opacity: 0 !important;
  pointer-events: none !important;
}
#ti-venue-veil {
  position: fixed;
  inset: 0;
  z-index: 2147483646;
  background: #000;
  opacity: 0;
  pointer-events: none;
  transition: opacity 2s ease;
}
#ti-venue-veil.on { opacity: 1; pointer-events: auto; }`;
  (document.head || root).appendChild(style);

  let veil = null;
  const veilOn = () => {
    if (!veil) {
      veil = document.createElement("div");
      veil.id = "ti-venue-veil";
      veil.setAttribute("aria-hidden", "true");
      (document.body || root).appendChild(veil);
    }
    // Force a style flush so the fade runs even when the veil was just created.
    void veil.offsetWidth;
    veil.classList.add("on");
  };
  let leaving = false;
  const leave = (url, delay = 2100) => {
    if (leaving) return;
    leaving = true;
    veilOn();
    setTimeout(() => location.replace(url), delay);
  };

  /* ---------- input: activity, cursor, zoom and exits ---------- */
  let lastInput = performance.now();
  let cursorTimer = 0;
  let lastX = -1,
    lastY = -1;
  const wake = () => {
    lastInput = performance.now();
    if (root.classList.contains("ti-venue-autonomous")) {
      root.classList.remove("ti-venue-autonomous");
      dispatchEvent(new CustomEvent("ti-venue", { detail: { state: "attended" } }));
    }
  };
  const showCursor = () => {
    if (role === "projector") return;
    root.classList.remove("ti-venue-cursor-off");
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => root.classList.add("ti-venue-cursor-off"), CURSOR_REST_MS);
  };
  addEventListener(
    "pointermove",
    (e) => {
      if (Math.abs(e.screenX - lastX) + Math.abs(e.screenY - lastY) < 3) return;
      lastX = e.screenX;
      lastY = e.screenY;
      wake();
      if (e.pointerType === "mouse") showCursor();
    },
    { capture: true, passive: true },
  );
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"])
    addEventListener(type, wake, { capture: true, passive: true });

  const block = (e) => e.preventDefault();
  addEventListener("contextmenu", block, { capture: true });
  addEventListener("dragstart", block, { capture: true });
  for (const type of ["gesturestart", "gesturechange", "gestureend"])
    addEventListener(type, block, { capture: true, passive: false });
  addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), {
    capture: true,
    passive: false,
  });
  addEventListener(
    "keydown",
    (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const typing = e.target?.closest?.('input,textarea,select,[contenteditable="true"]');
      if (
        (mod && ["=", "+", "-", "_", "0"].includes(e.key)) ||
        (mod && ["[", "]", "l", "L", "o", "O", "p", "P", "s", "S"].includes(e.key)) ||
        (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) ||
        (e.key === "Backspace" && !typing) ||
        e.key === "F5" ||
        e.key === "F11"
      )
        e.preventDefault();
    },
    { capture: true },
  );
  // Links stay inside the exhibition and inside this tab.
  addEventListener(
    "click",
    (e) => {
      const a = e.target?.closest?.("a[href]");
      if (!a) return;
      let url;
      try {
        url = new URL(a.getAttribute("href"), location.href);
      } catch {
        return e.preventDefault();
      }
      const inside =
        (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "file:") &&
        url.origin === location.origin &&
        url.href.startsWith(siteRoot.href);
      if (!inside) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (a.target && a.target !== "_self") {
        e.preventDefault();
        location.assign(url.href);
      }
    },
    { capture: true },
  );
  const nativeOpen = window.open;
  window.open = (target, ...rest) => {
    try {
      const url = new URL(target, location.href);
      if (url.origin === location.origin && url.href.startsWith(siteRoot.href)) {
        location.assign(url.href);
        return window;
      }
    } catch {}
    void nativeOpen;
    void rest;
    return null;
  };

  /* ---------- station: autonomous phase and return ---------- */
  const isHome = () => {
    const h = new URL(config.home);
    return h.pathname === location.pathname;
  };
  if (!autonomousPage) {
    setInterval(() => {
      if (leaving || document.hidden) return;
      const idle = performance.now() - lastInput;
      if (idle >= AUTONOMOUS_MS && !root.classList.contains("ti-venue-autonomous")) {
        root.classList.add("ti-venue-autonomous");
        dispatchEvent(new CustomEvent("ti-venue", { detail: { state: "autonomous" } }));
      }
      if (idle >= RETURN_MS) {
        if (isHome()) {
          lastInput = performance.now();
          document.querySelectorAll("dialog[open]").forEach((d) => d.close?.());
          scrollTo({ top: 0, behavior: "smooth" });
        } else leave(config.home);
      }
    }, 1000);
  }

  /* ---------- projector: loop, faults, stalls ---------- */
  const faultVisible = () =>
    !!document.querySelector(
      "#fh-fatal, #fh-gate, #error:not([hidden]):not(:empty), #opening-error:not([hidden])",
    );
  if (role === "projector") {
    const loaded = performance.now();
    let faultSince = 0;
    setInterval(() => {
      if (leaving) return;
      const now = performance.now();
      faultSince = faultVisible() ? faultSince || now : 0;
      if ((faultSince && now - faultSince > FAULT_MS) || now - loaded > STALL_MS)
        leave(new URL("index.html", siteRoot).href);
      if (!onMainPiece && now - lastInput > RETURN_MS) leave(new URL("index.html", siteRoot).href);
    }, 2000);
  }

  let endingCalled = false;
  window.TIVenue = Object.freeze({
    role,
    home: config.home,
    startHold: START_HOLD_MS,
    projector: role === "projector",
    // end.html calls this once the closing sentence has faded: black, then the opening.
    ending() {
      if (role !== "projector" || endingCalled) return;
      endingCalled = true;
      veilOn();
      leaving = true;
      setTimeout(
        () => location.replace(new URL("index.html", siteRoot).href),
        2000 + ENDING_BLACK_MS,
      );
    },
  });
})();
