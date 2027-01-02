/*
 * 땅의 그림을 앞 장면에서 미리 계산 · 컴퓨터에서만
 *
 * 행성 1~3의 땅 무늬(타일)와 행성 1의 먼 산줄기는 페이지를 여는 동안 계산합니다(planet-01-ground.js, ground-relief.js).
 * 그 계산을 바로 앞 장면이 재생되는 동안 작업 줄기(Worker) 하나에서 천천히 해 두고, 브라우저 저장소(IndexedDB)에서 꺼내 씁니다.
 *   행성 1  앞 장면은 index.html(오프닝). 산줄기는 방문마다 다르므로 방문 번호(universe_seed)를 오프닝에서 먼저 정합니다.
 *   행성 2  앞 장면은 space-01.html
 *   행성 3  앞 장면은 space-02.html
 *
 * 계산식은 원래 파일을 그대로 불러 씁니다. 저장한 그림은 파일 주소의 ?v=와 계산에 쓴 값이 모두 같을 때만 쓰고,
 * 하나라도 다르거나 저장소를 쓸 수 없으면 지금까지처럼 행성 페이지가 직접 계산합니다. 화면은 어느 쪽이든 같습니다.
 * 아래 recipe의 값은 planet-engine.js의 GroundSkin, FarRange와 같아야 합니다. 다르면 미리 계산한 그림이 쓰이지 않습니다.
 *
 * 관측 기록과는 다른 저장소(btk-ground-v1)를 쓰고, 행성마다 마지막 그림 한 벌만 남깁니다(모두 합해 약 38MB).
 */
window.BTKGroundAhead = (() => {
  "use strict";
  const DB = "btk-ground-v1",
    STORE = "ground";
  const session = () => globalThis.BTKScenePreview?.session ?? globalThis.sessionStorage;

  // Same choice as deviceTier() of planet-engine.js. null: a phone, a tablet or a small computer.
  function tierHere() {
    const params = new URLSearchParams(location.search),
      forced = params.get("quality"),
      cores = navigator.hardwareConcurrency || 4;
    if (
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 0 && matchMedia("(any-pointer: coarse)").matches) ||
      innerWidth < 700 ||
      cores < 4 ||
      params.has("terminal") ||
      params.get("gpu") === "webgl" ||
      !globalThis.indexedDB ||
      !globalThis.Worker
    )
      return null;
    if (forced) return ["high", "mid"].includes(forced) ? forced : null;
    return params.has("full") || (cores >= 8 && (navigator.deviceMemory ?? 8) >= 8)
      ? "high"
      : "mid";
  }

  const SUN = [-0.42, 0.115, -0.9],
    SHEAR = [0.669, -0.743],
    WIND = [0.9906, 0.1366],
    SEED_BASE = 20260824;
  const sunAlong = ([c, s]) => {
    const flat = Math.hypot(SUN[0], SUN[2]),
      [x, z] = [SUN[0] / flat, SUN[2] / flat];
    return [x * c + z * s, z * c - x * s];
  };
  // The calls planet-engine.js will make: [slot, function, arguments].
  function recipe(planet, tier, seed) {
    const high = tier === "high",
      two = high ? [1024, 1024] : [512, 1024];
    if (planet === "planet-02") return [["planet-02", "open", ["sand", two, sunAlong(WIND)]]];
    if (planet === "planet-03") return [["planet-03", "open", ["rock", two, sunAlong([1, 0])]]];
    if (planet !== "planet-01") return [];
    const number = parseInt(seed, 16) || 0;
    return [
      ["planet-01", "open", [[1024, 1024, high ? 1024 : 512], sunAlong(SHEAR)]],
      [
        "planet-01-range",
        "range",
        [
          {
            W: high ? 8192 : 6144,
            H: high ? 320 : 256,
            fine: true,
            low: -0.164,
            high: 0.076,
            sun: SUN,
            strike: SHEAR,
            seed: (SEED_BASE + number) >>> 0,
            eye: 9,
            air: {
              reach: 9500,
              colour: [0.021, 0.041, 0.052],
              glow: [0.12, 0.092, 0.06],
              sun: 2.05,
            },
          },
        ],
      ],
    ];
  }
  const nameOf = (file) => file.split("#")[0].split("/").pop();
  const keyOf = (file, call, args) => `${nameOf(file)} ${call} ${JSON.stringify(args)}`;

  function openStore() {
    return new Promise((done, failed) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => done(request.result);
      request.onerror = request.onblocked = () => failed(request.error);
    });
  }

  // Runs in the worker: one piece after another on this one thread.
  async function bake(openStore, STORE, file, jobs) {
    self.window = self;
    self.Worker = undefined; // the ground files then work here instead of starting helpers
    importScripts(file);
    const ground = self.BTKPlanet1Ground ?? self.BTKGroundRelief,
      db = await openStore(),
      finished = (request) =>
        new Promise((done, failed) => {
          request.onsuccess = () => done(request.result);
          request.onerror = () => failed(request.error);
        });
    for (const [slot, call, args, key] of jobs) {
      const kept = await finished(db.transaction(STORE).objectStore(STORE).get(`${slot}:key`));
      if (kept === key) continue;
      const made = ground[call](...args);
      await made.ready;
      const pictures = call === "open" ? made.map((tile) => ({ ...tile })) : [{ data: made.data }];
      await new Promise((done, failed) => {
        const change = db.transaction(STORE, "readwrite"),
          store = change.objectStore(STORE);
        store.put(pictures, slot);
        store.put(key, `${slot}:key`);
        change.oncomplete = done;
        change.onerror = change.onabort = () => failed(change.error);
      });
    }
    db.close();
  }

  // On the page before: planet as "planet-01", file of the ground pictures, seed of a visit to resume.
  let worker = null;
  function prepare(planet, file, seed) {
    const tier = tierHere();
    if (worker || !tier || globalThis.BTKScenePreview?.active) return;
    const visit = seed ?? (planet === "planet-01" ? nextSeed() : null),
      jobs = recipe(planet, tier, visit).map(([slot, call, args]) => [
        slot,
        call,
        args,
        keyOf(file, call, args),
      ]);
    if (!jobs.length) return;
    const address = URL.createObjectURL(
      new Blob(
        [
          `const DB=${JSON.stringify(DB)},STORE=${JSON.stringify(STORE)};${openStore}
          onmessage=({data:[file,jobs]})=>(${bake})(openStore,STORE,file,jobs).then(()=>postMessage("done"),()=>postMessage("failed"))`,
        ],
        { type: "text/javascript" },
      ),
    );
    const end = () => (worker?.terminate(), URL.revokeObjectURL(address));
    try {
      worker = new Worker(address);
      worker.onmessage = end;
      worker.onerror = (event) => (event.preventDefault(), end());
      worker.postMessage([new URL(file, location.href).href, jobs]);
    } catch {
      end();
    }
  }

  // The number of the visit, settled before planet 1 opens. planet-01.html takes it over.
  function nextSeed() {
    try {
      const store = session();
      let seed = store.getItem("universe_seed") || store.getItem("universe_next");
      if (!seed) {
        seed = Math.floor(Math.random() * 16777216)
          .toString(16)
          .padStart(6, "0")
          .toUpperCase();
        store.setItem("universe_next", seed);
      }
      return seed;
    } catch {
      return null;
    }
  }

  // On the page of the planet: read what is there while planet-engine.js is still arriving.
  const kept = new Map();
  let file = "";
  async function read(slots) {
    const db = await openStore();
    try {
      await new Promise((done, failed) => {
        const look = db.transaction(STORE),
          store = look.objectStore(STORE);
        for (const slot of slots) {
          const key = store.get(`${slot}:key`),
            pictures = store.get(slot);
          pictures.onsuccess = () => {
            if (key.result && pictures.result) kept.set(key.result, pictures.result);
          };
        }
        look.oncomplete = done;
        look.onerror = look.onabort = () => failed(look.error);
      });
    } finally {
      db.close();
    }
  }
  const planet = document.currentScript?.dataset.planet;
  let ready = null;
  if (planet && tierHere()) {
    file =
      document.querySelector('script[src*="planet-01-ground.js"],script[src*="ground-relief.js"]')?.src ??
      "";
    ready = Promise.race([
      read(planet === "planet-01" ? [planet, "planet-01-range"] : [planet]).catch(() => {}),
      new Promise((done) => setTimeout(done, 400)), // a store that does not answer
    ]);
  }
  // What was stored for exactly this call, in the shape the call would have returned.
  function take(call, ...args) {
    const key = keyOf(file, call, args),
      pictures = kept.get(key);
    if (!pictures) return null;
    kept.delete(key);
    const made = call === "open" ? pictures : pictures[0];
    made.ready = Promise.resolve();
    return made;
  }

  return Object.freeze({ prepare, ready, take });
})();
