// The guide can play one chapter independently. Its in-memory state is
// discarded on exit. The normal journey keeps the browser's storage objects.
(() => {
  "use strict";
  if (new URLSearchParams(location.search).get("scene") !== "guide") return;
  const page = location.pathname.split("/").pop();
  if (!/^(index|planet-0[1-4]|space-0[1-3]|migration|arrival|terraform|end)\.html$/.test(page))
    return;
  const chapter = page.slice(0, -5);
  const returnURL = new URL("guide.html#scene-" + chapter, document.baseURI).href;
  function memory() {
    const items = new Map();
    return {
      get length() {
        return items.size;
      },
      key: (i) => Array.from(items.keys())[i] ?? null,
      getItem: (key) => items.get(String(key)) ?? null,
      setItem: (key, value) => items.set(String(key), String(value)),
      removeItem: (key) => items.delete(String(key)),
      clear: () => items.clear(),
    };
  }
  const silentRecorder = Object.freeze({
    sample: () => false,
    captureBefore: async () => false,
    flush: async () => {},
    update: () => {},
    persist: async () => true,
    snapshot: () => ({ mode: "guide" }),
  });
  window.BTKScenePreview = Object.freeze({
    active: true,
    session: memory(),
    local: memory(),
    recorder: silentRecorder,
    returnURL,
    exit: () => location.replace(returnURL),
  });
  document.documentElement.dataset.scenePreview = "guide";
  const style = document.createElement("style");
  style.textContent = `
    html[data-scene-preview] body :is(#return, #vehicle-preview-link, #ti-guide-link,
      #opening-links, #ti-field-archive, #ti-ending-archive, #archive,
      a[href*="field-archive.html"], a[href*="vehicles.html"], a[href^="index.html"]) {display:none!important}
    #btk-guide-exit {
      position:fixed;z-index:2147483600;right:max(14px,env(safe-area-inset-right));
      top:max(9px,env(safe-area-inset-top));box-sizing:border-box;
      display:inline-flex;align-items:center;gap:.65em;min-height:44px;padding:0 13px;
      border:1px solid #aad6da42;background:#03080bc9;color:#a9e7e5;
      font:13px/1.4 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;
      pointer-events:auto;text-decoration:none;touch-action:manipulation
    }
    #btk-guide-exit span { color:#b1bcc0;font-size:11px;letter-spacing:.04em }
    #btk-guide-exit:focus-visible {outline:2px solid currentColor;outline-offset:2px}
    #btk-guide-exit.guide-in-nav{position:static;min-height:44px;color:#a9e7e5;border:0;background:none;padding:0 3px;font-size:12px}
    #btk-guide-exit.guide-on-intro{left:max(12px,env(safe-area-inset-left));right:auto}
    @media(max-width:620px),(max-height:490px) {
      #btk-guide-exit {right:max(8px,env(safe-area-inset-right));top:max(3px,env(safe-area-inset-top));font-size:12px;padding:0 9px}
      #btk-guide-exit span {display:none}
    }
  `;
  document.head.append(style);
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const exit = document.createElement("a");
      exit.href = returnURL;
      exit.id = "btk-guide-exit";
      exit.setAttribute("aria-label", "장면만 보기 종료 · 관람 가이드로 돌아가기");
      exit.innerHTML = "<span>장면만 보기</span>가이드로 돌아가기";
      exit.addEventListener("click", (e) => {
        if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        e.preventDefault();
        window.BTKScenePreview.exit();
      });
      const slot = document.getElementById("vehicle-preview-link");
      if (slot && chapter !== "index") {
        exit.className = "guide-in-nav";
        slot.after(exit);
        slot.closest("nav")?.setAttribute("aria-label", "장면 조작과 관람 가이드");
      } else {
        exit.className = "guide-on-intro";
        document.body.append(exit);
      }
    },
    { once: true },
  );
})();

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
 * A work that is its own return page starts a new observation or voyage instead, once
 * after each visitor who touched it. DELAY falls to the horizon by itself in 16 s, so it
 * starts again after every 180 s without input.
 * Projector: START is pressed by the room, planet 4 settles by itself, and the ending
 * holds 20 s of black before the opening returns. Both roles hide the cursor, block
 * pinch / keyboard zoom, the context menu, link dragging and links that leave the site.
 */
(() => {
  "use strict";
  if (window.BTKScenePreview?.active) return;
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
    const role = asked === "1" ? (page === "index.html" && !sub ? "projector" : "station") : asked;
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
  // The projector has no visitor to press the sound button, so its scenes start with sound.
  // A mute chosen by hand on this tab is kept. Chrome needs the autoplay option (README, 8).
  if (role === "projector") {
    try {
      if (sessionStorage.getItem("ti_audio_muted") === null)
        sessionStorage.setItem("ti_audio_muted", "0");
    } catch {}
  }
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
#ti-venue-veil.on { opacity: 1; pointer-events: auto; }
/* Projector: seen from a distance, and nobody operates it. Captions 1.5 times the size
   on a computer; links, tools and key hints leave the picture but keep their place. */
html.ti-venue-projector body :is(footer nav, #journey-links, #ti-sound, #ti-rover-tools, #ti-ending-archive, #controls) {
  visibility: hidden !important;
}
html.ti-venue-projector body #fh-cap-line { width: min(86vw, 1080px); }
/* The seen-ground map leaves 196 px free below itself. */
html.ti-venue-projector body.ti-seen-map #fh-cap-line { margin-bottom: -26px; }
html.ti-venue-projector body #fh-cap-line .ko { font-size: 18px; }
html.ti-venue-projector body #fh-cap-line .en { font-size: 13.5px; }
html.ti-venue-projector body #fh-mission { transform: scale(1.5); transform-origin: 0 0; }
html.ti-venue-projector body #ti-yardang-spectra {
  transform: translateY(-50%) scale(1.5);
  transform-origin: 0 50%;
}
html.ti-venue-projector body #readout { max-width: 520px; font-size: 17.25px; }
html.ti-venue-projector body #intro p { font-size: 16.5px; }
html.ti-venue-projector body #decision p { font-size: 17.25px; }
html.ti-venue-projector body #decision h1 { font-size: clamp(24.75px, 3.3vw, 36.75px); }
html.ti-venue-projector body #decision .ground-maps { font-size: 17.25px; }
html.ti-venue-projector body #decision:is([data-view="review"], [data-view="complete"]) #decision-copy {
  width: min(1470px, 100%);
}
html.ti-venue-projector body #decision button { display: none; }
html.ti-venue-projector body #line { font-size: clamp(18.75px, 1.65vw, 27px); }
html.ti-venue-projector body :is(#line, #arrival-intro) span[lang="en"] {
  font-size: clamp(24px, 2.775vw, 39px);
}
html.ti-venue-projector body :is(#line, #arrival-intro) span[lang="ko"] {
  font-size: clamp(15.75px, 1.3125vw, 21px);
}
#ti-venue-place {
  position: fixed;
  z-index: 21;
  top: 0;
  left: max(24px, 4vw);
  right: max(24px, 4vw);
  height: max(48px, 7vh);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 2em;
  pointer-events: none;
  font: 400 17px/1.4 Arial, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
  letter-spacing: 0.04em;
  white-space: nowrap;
  color: #98a5ab;
}
#ti-venue-place b { margin-right: 1.1em; font-weight: 500; color: #e2e8ea; }
html.ti-venue-projector body:has(#ti-venue-place) > header { visibility: hidden; }
body[data-lift-off] > #ti-venue-place { visibility: hidden; }`;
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
  // Set by any press, key or wheel; cleared when the work has started again.
  let touched = false;
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"])
    addEventListener(type, () => (touched = true), { capture: true, passive: true });
  const startAgain = () => {
    const restart =
      sub && (touched || page === "delay.html") && document.getElementById("restart");
    if (!restart) return;
    touched = false;
    veilOn();
    setTimeout(() => {
      restart.click();
      setTimeout(() => veil.classList.remove("on"), 300);
    }, 2100);
  };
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
          startAgain();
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

  // Planets 1-4 carry their number and the purpose of the survey in the upper black band,
  // so that a visitor who comes in halfway can follow.
  const planet = role === "projector" && onMainPiece && /^planet-0([1-4])\.html$/.exec(page)?.[1];
  if (planet)
    addEventListener(
      "DOMContentLoaded",
      () => {
        const place = document.createElement("div");
        place.id = "ti-venue-place";
        place.setAttribute("aria-hidden", "true");
        place.innerHTML =
          `<span lang="ko"><b>행성 ${planet} / 4</b>로버가 사람이 살 곳을 찾는다</span>` +
          `<span lang="en">Planet ${planet} of 4 · A rover looks for a place to live</span>`;
        document.body.append(place);
      },
      { once: true },
    );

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

/* Phones and tablets play no sound, so they show no sound button either.
 * Same device rule as isPhoneOrTablet() in planet-engine.js: a computer with a touch
 * screen keeps its button, and so does a display in venue mode.
 * The button was the only way to start sound there; the M key is closed as well. */
(() => {
  "use strict";
  if (window.TIVenue || !(navigator.maxTouchPoints > 0)) return;
  const handheld =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "") ||
    window.matchMedia("(pointer: coarse)").matches;
  if (!handheld) return;
  const root = document.documentElement;
  root.classList.add("ti-silent");
  const style = document.createElement("style");
  style.id = "ti-silent-style";
  // The last selector is the sound row of the data panel on planets 1-3.
  style.textContent =
    'html.ti-silent body :is(#sound, #ti-sound, #fh-hud .kv:has([data-v="score"])) { display: none !important; }';
  (document.head || root).appendChild(style);
  addEventListener(
    "keydown",
    (e) => {
      if (e.code === "KeyM") e.stopImmediatePropagation();
    },
    { capture: true },
  );
})();
