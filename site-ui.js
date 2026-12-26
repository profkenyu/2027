/* BEYOND THE KNOWN · quiet interface for the work screens
 *
 * M1  The seven independent works: after 4 s without input only the title line stays.
 *     A touch, a key or a moving mouse brings the rest back. The control help shows only
 *     the line for the visitor's input (Mouse or Touch) and leaves after the first operation.
 * M2  Phones: the series links stay on one line; a visitor who arrives in portrait is told
 *     once per visit that the work opens wider in landscape.
 * L2  The credit belongs to the START screen and the ending. On a work it appears with the
 *     title at entry and leaves with the first quiet; inside the main piece it is not shown.
 * Venue (venue.js): the works show no credit and no series links, except a way back to the
 *     station's selection screen when the visitor came from there.
 * P1  Main journey pages prefetch the next page (see the second block below).
 */
(() => {
  "use strict";
  const QUIET_MS = 4000;
  const LOADING_GRACE_MS = 12e3;
  const ROTATE_KEY = "btk-rotate-hint";
  const ROTATE_TEXT = "가로로 돌리면 작품을 더 넓게 볼 수 있습니다.";

  const here = new URL(location.href);
  const page = here.pathname.split("/").pop() || "index.html";
  const isWork = /\/(observe|voyage)\/[^/]+\.html$/.test(here.pathname);
  const INNER = /^(planet-0[1-4]|space-0[1-3]|migration|arrival|terraform)\.html$/;
  const venue = window.TIVenue || null;
  const root = document.documentElement;
  const style = document.createElement("style");
  style.id = "ti-site-ui";
  document.head.append(style);

  if (!isWork) {
    // L2: inside the main piece the credit is not shown (index START screen and end.html keep it).
    if (INNER.test(page))
      style.textContent = "#credit, #ti-copyright { display: none !important; }";
    return;
  }

  root.classList.add("ti-ui");
  style.textContent = `
html.ti-ui header > :not(h1),
html.ti-ui #hint,
html.ti-ui #telemetry > :not(#notice),
html.ti-ui footer nav,
html.ti-ui #credit {
  transition: opacity 0.3s ease, visibility 0s linear 0s !important;
}
html.ti-ui-quiet header > :not(h1),
html.ti-ui-quiet #hint,
html.ti-ui-quiet #telemetry > :not(#notice),
html.ti-ui-quiet footer nav,
html.ti-ui-hint-done #hint,
html.ti-ui-credit-gone #credit {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
  transition: opacity 1.4s ease, visibility 0s linear 1.4s !important;
}
html.ti-ui #hint .ti-ui-other { display: none !important; }
html.ti-venue.ti-ui #credit,
html.ti-venue.ti-ui footer .ti-ui-away { display: none !important; }
.ti-ui-rotate {
  position: fixed;
  z-index: 30;
  left: 50%;
  top: 62%;
  transform: translateX(-50%);
  margin: 0;
  width: max-content;
  max-width: calc(100vw - 48px);
  color: #a9b3b8;
  font: 400 12px/1.6 "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
  letter-spacing: 0.02em;
  text-align: center;
  word-break: keep-all;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.9s ease;
}
.ti-ui-rotate.on { opacity: 1; }
`;

  const now = () => performance.now();
  const visible = (el) => {
    if (!el || !el.isConnected || !el.getClientRects().length || !el.textContent.trim())
      return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && +cs.opacity > 0.05;
  };
  const operable = (target) =>
    !(target instanceof Element) ||
    !target.closest("header, footer, dialog, button, a, input, select, textarea");

  // ----- control help: one line, for this visitor's input, until the first operation -----
  let helps = [];
  let touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
  const setInput = (isTouch) => {
    touch = isTouch;
    for (const s of helps)
      s.classList.toggle("ti-ui-other", (s.dataset.input === "touch") !== touch);
  };
  const markHelp = () => {
    helps = [...document.querySelectorAll("#hint .control-help, #hint > span")].filter((s) =>
      /^\s*(Mouse|Touch)\b/.test(s.textContent),
    );
    for (const s of helps) s.dataset.input = /^\s*Touch/.test(s.textContent) ? "touch" : "mouse";
    if (
      helps.some((s) => s.dataset.input === "touch") &&
      helps.some((s) => s.dataset.input === "mouse")
    )
      setInput(touch);
  };
  const operated = () => root.classList.add("ti-ui-hint-done");

  // ----- quiet after 4 s -----
  let last = now();
  let quiet = false;
  let ready = false;
  const loadStarted = now();
  const wake = () => {
    last = now();
    if (quiet) {
      quiet = false;
      root.classList.remove("ti-ui-quiet");
    }
  };
  let px = -1;
  let py = -1;
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "mouse") {
        if (px >= 0 && Math.abs(e.clientX - px) + Math.abs(e.clientY - py) < 3) return;
        ((px = e.clientX), (py = e.clientY));
      }
      root.classList.contains("ti-ui-hint-done") || setInput(e.pointerType !== "mouse");
      wake();
    },
    { passive: true, capture: true },
  );
  addEventListener(
    "pointerdown",
    (e) => {
      root.classList.contains("ti-ui-hint-done") || setInput(e.pointerType !== "mouse");
      operable(e.target) && operated();
      wake();
    },
    { passive: true, capture: true },
  );
  addEventListener(
    "wheel",
    (e) => {
      operable(e.target) && operated();
      wake();
    },
    { passive: true, capture: true },
  );
  addEventListener(
    "keydown",
    (e) => {
      if (
        !["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock", "Escape"].includes(e.key) &&
        operable(e.target)
      )
        operated();
      wake();
    },
    { capture: true },
  );
  addEventListener("touchstart", wake, { passive: true, capture: true });

  const holdOpen = () => {
    if (document.querySelector("dialog[open]")) return true;
    const a = document.activeElement;
    return !!(a && a !== document.body && a.closest?.("footer") && a.matches?.(":focus-visible"));
  };
  const loading = () =>
    now() - loadStarted < LOADING_GRACE_MS &&
    ["#loading", "#status"].some((sel) => visible(document.querySelector(sel)));

  setInterval(() => {
    if (document.hidden) return;
    if (!ready) {
      if (loading() || document.querySelector("dialog[open]")) return;
      ((ready = true), (last = now()), showRotateHint());
    }
    if (holdOpen()) return wake();
    if (!quiet && now() - last >= QUIET_MS) {
      quiet = true;
      root.classList.add("ti-ui-quiet", "ti-ui-credit-gone");
    }
  }, 250);

  // ----- series links: one line on phones; at the venue only the way back to the station home -----
  const navs = () => [...document.querySelectorAll("footer nav.series-nav, footer nav.series")];
  // Keep the incoming guide route through sibling works and the archive, including FOLD's dialog.
  const carryGuideContext = () => {
    const parent = "../";
    if (venue || here.searchParams.get("from") !== "guide.html") return;
    for (const nav of navs()) {
      let link = nav.querySelector(".series-guide");
      if (!link) {
        link = document.createElement("a");
        link.className = "series-guide";
        link.href = parent + "guide.html#series";
        link.textContent = "가이드로 돌아가기";
      }
      if (nav.firstElementChild !== link) nav.prepend(link);
    }
    for (const a of document.querySelectorAll("footer nav a[href], dialog nav a[href]")) {
      const href = a.getAttribute("href");
      const archive = href.startsWith(parent + "field-archive.html?");
      if (!archive && !/^[a-z_]+\.html(?:[?#]|$)/.test(href)) continue;
      const to = new URL(href, here);
      if (to.searchParams.has(archive ? "via" : "from")) continue;
      const param = archive ? "via=guide" : "from=guide.html";
      a.setAttribute("href", href.split("#")[0] + (to.search ? "&" : "?") + param + to.hash);
    }
  };
  const fitNav = () => {
    for (const nav of navs()) {
      const links = [...nav.querySelectorAll("a")];
      for (const a of links) {
        a.dataset.full ??= a.textContent.trim();
        a.hasAttribute("aria-label") || a.setAttribute("aria-label", a.dataset.full);
        a.textContent = a.dataset.full;
      }
      if (!links.length) continue;
      const wraps = () => {
        const tops = new Set(
          links
            .filter((a) => a.getClientRects().length)
            .map((a) => Math.round(a.getBoundingClientRect().top)),
        );
        return tops.size > 1;
      };
      if (innerWidth > 640 && !wraps()) continue;
      for (const a of links)
        a.textContent = a.dataset.full.replace(/^(이전|다음) 작품 · /, "$1 · ");
      if (!wraps()) continue;
      for (const a of links)
        a.textContent = a.dataset.full
          .replace(/^(이전|다음) 작품 · .*$/, "$1")
          .replace(/^처음부터 · .*$/, "처음부터");
      if (!wraps()) continue;
      for (const a of links)
        a.textContent = a.textContent
          .replace(/^가이드로 돌아가기$/, "가이드")
          .replace(/^FIELD ARCHIVE$/, "기록실")
          .replace(/^처음부터$/, "처음");
    }
  };
  const venueNav = () => {
    if (!venue) return;
    const home = venue.home ? new URL(venue.home, location.href) : null;
    const atHome = home && home.pathname === here.pathname;
    for (const nav of navs()) {
      let kept = 0;
      for (const a of nav.querySelectorAll("a")) {
        const to = new URL(a.getAttribute("href") || "", location.href);
        const back = home && !atHome && to.pathname === home.pathname;
        a.classList.toggle("ti-ui-away", !back);
        kept += back ? 1 : 0;
      }
      nav.classList.toggle("ti-ui-away", !kept);
    }
  };

  // ----- once per visit, in portrait on a phone -----
  function showRotateHint() {
    if (venue || window.BTKScenePreview?.active) return;
    const portraitPhone = matchMedia(
      "(orientation: portrait) and (pointer: coarse) and (max-width: 820px)",
    );
    if (!portraitPhone.matches) return;
    try {
      if (sessionStorage.getItem(ROTATE_KEY)) return;
      sessionStorage.setItem(ROTATE_KEY, "1");
    } catch {}
    const p = document.createElement("p");
    p.className = "ti-ui-rotate";
    p.setAttribute("role", "status");
    p.textContent = ROTATE_TEXT;
    document.body.append(p);
    const leave = () => {
      p.classList.remove("on");
      setTimeout(() => p.remove(), 1000);
      portraitPhone.removeEventListener("change", leave);
    };
    portraitPhone.addEventListener("change", leave);
    requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add("on")));
    setTimeout(leave, 4200);
  }

  const settle = () => (markHelp(), carryGuideContext(), fitNav(), venueNav());
  // The work's DOMContentLoaded listener inserts its previous-work link.
  if (document.readyState !== "complete")
    addEventListener("DOMContentLoaded", settle, { once: true });
  if (document.readyState !== "loading") settle();
  addEventListener("load", () => (settle(), setTimeout(settle, 800)), { once: true });
  let resizeTimer = 0;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fitNav, 150);
  });
})();

/* P1  Prefetch (12-11): after a page of the main journey has run for 20 s, the browser fetches the
 *     next page and the files that page asks for at its start (runtime, tier model), at idle time,
 *     so the next page opens from the cache. Web only (not file://); skipped with Save-Data or 2G.
 *     Hashed file names are read from the next page itself, so a rebuild needs no change here.
 */
(() => {
  "use strict";
  if (window.BTKScenePreview?.active || !/^https?:$/.test(location.protocol)) return;
  const net = navigator.connection;
  if (net && (net.saveData || /2g/.test(net.effectiveType || ""))) return;
  const NEXT = {
    "planet-01.html": "space-01.html",
    "planet-02.html": "space-02.html",
    "planet-03.html": "space-03.html",
    "space-01.html": "planet-02.html",
    "space-02.html": "planet-03.html",
    "space-03.html": "planet-04.html",
    "planet-04.html": "migration.html",
    "migration.html": "arrival.html",
    "arrival.html": "terraform.html",
    "terraform.html": "end.html",
  };
  const next = NEXT[location.pathname.split("/").pop()];
  if (!next) return;
  const params = new URLSearchParams(location.search);
  // Same rules as the pages' performanceTier() and placeRenderTier().
  const performanceTier = (p = params) => {
    const forced = p.get("quality");
    if (["high", "mid", "low"].includes(forced)) return forced;
    if (p.has("terminal") || forced === "critical") return "low";
    if (p.has("full")) return "high";
    const coarse = matchMedia("(any-pointer: coarse)").matches;
    if (
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 0 && coarse) ||
      innerWidth < 700
    )
      return "low";
    return (navigator.hardwareConcurrency || 4) >= 8 && (navigator.deviceMemory ?? 8) >= 8
      ? "high"
      : "mid";
  };
  const placeTier = () => {
    const forced = params.get("quality");
    if (["low", "mid", "high"].includes(forced)) return forced;
    if (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1) return "low";
    const automatic = new URLSearchParams(params);
    automatic.delete("full");
    return performanceTier(automatic) === "low" ? "low" : "mid";
  };
  // [folder, manifest anchor, key inside the manifest (or null), tier rule]
  const transit = ["transit", "SCENE_MODEL_ASSETS = Object.freeze(", "transit", performanceTier];
  const MODELS = {
    "space-01.html": [transit],
    "space-02.html": [transit],
    "space-03.html": [transit],
    "planet-04.html": [
      ["candidate", "CANDIDATE_MODEL_ASSETS = Object.freeze(", null, placeTier],
      ["canyon-light", "canyonLightFiles = {", null, placeTier],
    ],
    "arrival.html": [
      ["arrival", "SCENE_MODEL_ASSETS = Object.freeze(", "arrival", placeTier],
      ["canyon-light", "canyonLightFiles = {", null, placeTier],
    ],
    "terraform.html": [
      ["arrival", "SCENE_MODEL_ASSETS = Object.freeze(", "arrival", placeTier],
      ["canyon-light", "canyonLightFiles = {", null, placeTier],
    ],
    "end.html": [["canyon-light", "canyonLightFiles = {", null, placeTier]],
  };
  const seen = new Set([
    new URL("venue.js?v=ddb06b171a840a88", location.href).href,
    document.querySelector('script[src*="site-ui.js"]')?.src ||
      new URL("site-ui.js", location.href).href,
  ]);
  const hint = (href) => {
    const url = new URL(href, new URL(next, location.href)).href;
    if (seen.has(url)) return;
    seen.add(url);
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = url;
    document.head.append(link);
  };
  // The page and its runtime are read as text (that request fills the cache); everything else is a hint.
  const text = (href) =>
    fetch(href, { credentials: "same-origin", priority: "low" }).then((r) =>
      r.ok ? r.text() : "",
    );
  const pick = (source, [folder, anchor, key, rule]) => {
    let at = source.indexOf(anchor);
    if (at < 0) return null;
    if (key) {
      const k = source.slice(at, at + 4000).search(new RegExp(`["']?${key}["']?\\s*:\\s*\\{`));
      if (k < 0) return null;
      at += k;
    }
    const tier = rule();
    const m = source
      .slice(at, at + 1200)
      .match(
        new RegExp(`["']?${tier}["']?\\s*:\\s*\\{\\s*["']?file["']?\\s*:\\s*["']([\\w.-]+)["']`),
      );
    return m && `assets/${folder}/${m[1]}`;
  };
  async function run() {
    // Use the same cache key as the incoming flight, including gpu and entry.
    const html = await text(window.BTKPassage?.destinationURL || next);
    if (!html) return;
    const sources = [html];
    for (const m of html.matchAll(
      /<(?:script|link)\b[^>]*?\b(?:src|data-src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g,
    )) {
      if (/^(\.\/)?assets\/runtime\//.test(m[1]))
        sources.push(await text(new URL(m[1], new URL(next, location.href)).href));
      else hint(m[1]);
    }
    for (const model of MODELS[next] || []) {
      for (const source of sources) {
        const href = pick(source, model);
        if (href) {
          hint(href);
          break;
        }
      }
    }
  }
  const start = () =>
    setTimeout(
      () =>
        (window.requestIdleCallback || setTimeout)(() => run().catch(() => {}), { timeout: 10000 }),
      20000,
    );
  document.readyState === "complete" ? start() : addEventListener("load", start, { once: true });
})();
