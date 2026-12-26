/*
 * 가까이 본 땅의 잔 굴곡 · 행성 2(모래와 풍식 암반), 행성 3(절리가 난 화강암), 행성 4와 정착지(눈)
 *
 * 항행 1과 2의 끝에서 보이는 행성(planet-surface-*.js)과 같은 짜임을 착륙지의 크기로 만듭니다.
 *   행성 2  바람을 따라 깎인 암반, 그 사이를 메운 모래와 바람에 직각인 모래 물결
 *   행성 3  두 방향의 절리를 따라 갈라진 암반의 덩어리와 턱, V자 틈, 낮은 곳을 메운 잔돌
 *   행성 4  바람이 깎아 낸 단단한 눈의 능선(사스트루기)과 그 사이에 쌓인 부드러운 눈, 잔물결
 *
 * 높이를 먼저 만들고 그 높이에서 기울기와, 해가 있는 쪽이 얼마나 높이 가리는지를 계산해 그림(타일) 두 장에 담습니다.
 * 재생 중에는 이 그림만 읽으므로 잡음을 픽셀마다 계산하던 때보다 일이 적고, 멀어져도 뭉개지거나 깜빡이지 않습니다.
 * 계산은 페이지를 여는 동안 다른 작업 줄기(Worker)에서 한 번만 합니다. 쓰는 곳은 planet-engine.js의 GroundSkin(행성 2, 3)과
 * planet-04.html, settlement-*.js(arrival, terraform), end.html의 눈(snow)입니다. 눈은 해가 높아 그늘 대신 높이를 담습니다.
 *
 * 물리: 빛의 입사각, 해보다 높이 선 땅 뒤에 지는 그늘. 근사: 그늘은 해 방향의 한 줄에서만 찾음.
 * 연출: 굴곡의 모양과 크기. 눈의 경계가 들쭉날쭉한 모양도 연출이며, 덮인 정도는 분지 모형의 값을 따릅니다.
 *       높이장, 로버의 주행, 측정값은 바뀌지 않습니다.
 */
window.BTKGroundRelief = (() => {
  "use strict";
  const work = () => {
    const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
    const step = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));
    const mix = (a, b, t) => a + (b - a) * t;
    function random(seed) {
      let s = seed >>> 0 || 1;
      return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    // Gradient noise about zero that repeats after one tile: nx by ny cells.
    function field(nx, ny, seed) {
      const next = random(seed),
        g = new Float32Array(nx * ny * 2);
      for (let i = 0; i < nx * ny; i++) {
        const a = next() * 6.283185307;
        g[i * 2] = Math.cos(a) * 1.5;
        g[i * 2 + 1] = Math.sin(a) * 1.5;
      }
      return (u, v) => {
        const x = (u - Math.floor(u)) * nx,
          y = (v - Math.floor(v)) * ny;
        const i = Math.floor(x),
          j = Math.floor(y),
          fx = x - i,
          fy = y - j;
        const i0 = i % nx,
          i1 = (i + 1) % nx,
          j0 = (j % ny) * nx,
          j1 = ((j + 1) % ny) * nx;
        const s = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
          t = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const a = (j0 + i0) * 2,
          b = (j0 + i1) * 2,
          c = (j1 + i0) * 2,
          d = (j1 + i1) * 2;
        const p = g[a] * fx + g[a + 1] * fy,
          q = g[b] * (fx - 1) + g[b + 1] * fy;
        const r = g[c] * fx + g[c + 1] * (fy - 1),
          w = g[d] * (fx - 1) + g[d + 1] * (fy - 1);
        const top = p + (q - p) * s,
          low = r + (w - r) * s;
        return top + (low - top) * t;
      };
    }
    function fractal(nx, ny, octaves, gain, seed) {
      const parts = [];
      let a = 1;
      for (let i = 0; i < octaves; i++)
        (parts.push([field(nx << i, ny << i, seed + i * 101), a]), (a *= gain));
      return (u, v) => {
        let s = 0;
        for (const [f, k] of parts) s += f(u, v) * k;
        return s;
      };
    }
    const smax = (a, b, k) => {
      const h = Math.max(k - Math.abs(a - b), 0) / k;
      return Math.max(a, b) + h * h * k * 0.25;
    };

    const TILES = {
      // Metres. u runs with the wind, v across it.
      sandRelief() {
        const bendU = fractal(3, 4, 2, 0.5, 11),
          bendV = fractal(4, 3, 2, 0.5, 23);
        const ground = fractal(2, 4, 4, 0.55, 31),
          supply = fractal(3, 4, 3, 0.5, 37);
        const keelA = field(4, 22, 41),
          keelB = field(7, 43, 43),
          keelC = field(13, 90, 47);
        const rough = fractal(24, 32, 4, 0.6, 53),
          level = fractal(3, 3, 2, 0.5, 59),
          fork = fractal(5, 6, 2, 0.5, 61);
        return (u, v) => {
          const bu = bendU(u, v),
            bv = bendV(u, v);
          const p = u + bu * 0.03,
            q = v + bv * 0.03;
          const g = ground(p, q) + 0.05 * rough(u, v);
          const bare = step(0.1, 0.42, g);
          const keel =
            (1 - 2.1 * Math.abs(keelA(p, q))) * 0.3 +
            (1 - 2.1 * Math.abs(keelB(p, q))) * 0.15 +
            (1 - 2.1 * Math.abs(keelC(p, q))) * 0.07;
          const rock = 0.9 * (g - 0.26) + bare * (keel - 0.15) + 0.09 * rough(u, v) * (0.35 + bare);
          // Transverse ridges of coarse sand, about 4.6 m apart; two trains that meet in forks.
          const phase = (n, s) => (u * n + bu * 1.1 + bv * 0.35 + s) * 6.283185307;
          const ridge = (a) => {
            const c = 0.5 + 0.5 * Math.sin(a + 0.35 * Math.sin(a));
            return c * c * (0.55 + 0.45 * c);
          };
          const t = step(-0.12, 0.12, fork(u, v));
          const crest = mix(ridge(phase(14, 0)), ridge(phase(13, 0.3)), t);
          const plenty = step(-0.35, 0.3, supply(u, v));
          const sand = 0.05 * level(u, v) + (0.03 + 0.17 * plenty) * crest;
          const h = smax(rock, sand, 0.06);
          return [h, step(-0.05, 0.05, sand - rock)];
        };
      },
      sandSkin() {
        const bend = fractal(3, 3, 3, 0.55, 71),
          bendB = fractal(4, 3, 2, 0.5, 73),
          fork = fractal(4, 5, 2, 0.5, 79);
        const strength = fractal(3, 4, 2, 0.5, 83),
          grains = fractal(96, 96, 2, 0.8, 89),
          lumps = fractal(20, 24, 2, 0.5, 97);
        const wave = (a) => {
          a -= Math.floor(a);
          return a < 0.68
            ? Math.sin((a / 0.68) * 1.5707963) ** 1.6
            : Math.cos(((a - 0.68) / 0.32) * 1.5707963) ** 1.3;
        };
        return (u, v) => {
          const b = bend(u, v),
            c = bendB(u, v);
          const a1 = u * 25 + b * 1.5 + 0.3 * lumps(u, v) * 0.5,
            a2 = u * 24 + b * 1.2 + c * 1.4 + 0.4;
          const t = step(-0.1, 0.1, fork(u, v));
          const crest = mix(wave(a1), wave(a2), t);
          const amount = 0.55 + 0.75 * strength(u, v);
          const h = 0.0125 * clamp(amount, 0.15, 1) * crest + 0.004 * lumps(u, v) + 0.0011 * grains(u, v);
          return [h, clamp(0.5 + 0.3 * (crest - 0.5) * amount + 0.55 * grains(u, v) + 0.2 * lumps(u, v))];
        };
      },
      // Two joint sets, about 72 degrees apart: blocks, scarps and valleys follow them.
      rockRelief() {
        const bendU = fractal(3, 3, 2, 0.5, 111),
          bendV = fractal(3, 3, 2, 0.5, 123),
          fray = fractal(24, 24, 4, 0.62, 129);
        const broad = fractal(2, 2, 4, 0.5, 131),
          rough = fractal(14, 14, 5, 0.62, 137),
          swellA = fractal(5, 16, 4, 0.55, 139),
          swellB = fractal(17, 6, 4, 0.55, 149);
        const turn = fractal(3, 3, 2, 0.5, 151),
          level = fractal(4, 4, 3, 0.5, 157);
        const gates = [163, 167, 173, 179].map((seed, i) => fractal(4 + i, 5 + i, 2, 0.5, seed));
        // Joints run where m x - n y and k x + m y are whole numbers (m, n, k whole, so the tile closes).
        // Each block between them has its own height and leans its own way.
        const blocks = (m, n, k, seed) => {
          const next = random(seed),
            all = m * m + k * n,
            h = new Float32Array(all * 3);
          for (let i = 0; i < h.length; i++) h[i] = next() - 0.5;
          return (a, b) => {
            const i = Math.floor(a),
              j = Math.floor(b),
              at = ((((i * m + j * n) % all) + all) % all) * 3;
            return h[at] + 0.6 * (h[at + 1] * (a - i - 0.5) + h[at + 2] * (b - j - 0.5));
          };
        };
        const big = blocks(5, 2, 4, 191),
          small = blocks(13, 5, 9, 193);
        const line = (s) => Math.abs(s - Math.round(s));
        return (u, v) => {
          const f = fray(u, v),
            bu = bendU(u, v),
            bv = bendV(u, v);
          const x = u + bu * 0.075 + f * 0.012,
            y = v + bv * 0.075 - fray(v, u) * 0.012;
          const a = x * 5 - y * 2,
            b = x * 4 + y * 5,
            c = x * 13 - y * 5,
            d = x * 9 + y * 13;
          const cut = (s, spacing, gate, wide) => {
            const open = step(-0.05, 0.5, gate(u, v));
            return open * (1 - step(0, 1, (line(s) * spacing) / (wide * (0.3 + open))));
          };
          const R = rough(u, v),
            B = broad(u, v),
            high = B + 0.3 * R + 0.12 * big(a, b);
          const stand = step(-0.06, 0.1, high);
          const grain = mix(swellA(u, v), swellB(u, v), step(-0.15, 0.15, turn(u, v)));
          let h = 0.24 * B + 0.034 * R * (0.35 + stand) + 0.045 * grain * (0.3 + stand);
          h += stand * (0.16 + 0.2 * big(a, b) + 0.1 * small(c, d) * step(-0.1, 0.3, gates[2](v, u)));
          h -= 0.34 * Math.max(cut(a, 11.9, gates[0], 1.1), cut(b, 10, gates[1], 1));
          h -= 0.09 * Math.max(cut(c, 4.6, gates[2], 0.3), cut(d, 4, gates[3], 0.3)) * (0.3 + stand);
          const grit = -0.05 + 0.07 * level(u, v) + 0.005 * R;
          return [smax(h, grit, 0.04), step(-0.03, 0.05, grit - h)];
        };
      },
      rockSkin() {
        const rough = fractal(12, 12, 5, 0.62, 211),
          pits = fractal(26, 26, 2, 0.5, 223),
          grains = fractal(110, 110, 2, 0.8, 227),
          patch = fractal(6, 6, 3, 0.6, 229);
        const bend = fractal(4, 4, 3, 0.55, 233),
          gate = fractal(4, 4, 2, 0.5, 239);
        // Loose stones: x, y, radius, height, turn, width.
        const next = random(241),
          n = 28,
          cells = Array.from({ length: n * n }, () => []);
        for (let i = 0; i < 420; i++) {
          const x = next(),
            y = next(),
            r = 0.0022 + 0.0105 * next() ** 6;
          const stone = [x, y, r, 0.25 + 0.45 * next(), next() * 6.28, 0.5 + 0.5 * next()];
          const cx = Math.floor(x * n),
            cy = Math.floor(y * n);
          for (let q = -1; q <= 1; q++)
            for (let p = -1; p <= 1; p++) cells[((cy + q + n) % n) * n + ((cx + p + n) % n)].push(stone);
        }
        const line = (s) => Math.abs(s - Math.round(s));
        return (u, v) => {
          const R = rough(u, v),
            grit = step(-0.2, 0.25, patch(u, v) + 0.12 * R);
          const x = u + bend(u, v) * 0.03,
            y = v + bend(v, u) * 0.03;
          const open = step(-0.05, 0.4, gate(u, v));
          const crack =
            open * Math.max(1 - step(0, 0.004, line(x * 3) / 3), 1 - step(0, 0.0035, line(y * 3 + x) / 3));
          const pit = Math.max(0, pits(u, v) - 0.32);
          let h = 0.0052 * R - 0.012 * pit - 0.013 * crack;
          h = mix(h, 0.003 * R + 0.001, 0.7 * grit) + 0.0004 * grains(u, v) * (0.6 + grit);
          let stone = 0;
          const list = cells[Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))];
          for (const s of list) {
            let dx = u - s[0],
              dy = v - s[1];
            dx -= Math.round(dx);
            dy -= Math.round(dy);
            const ca = Math.cos(s[4]),
              sa = Math.sin(s[4]),
              a = (dx * ca + dy * sa) / s[2],
              b = (dy * ca - dx * sa) / (s[2] * s[5]);
            // Broken, not rounded: the outline is a rough polygon.
            const d = Math.max(
              Math.hypot(a, b) * 0.9,
              Math.abs(a) * 0.95,
              Math.abs(a * 0.5 + b * 0.87) * 1.02,
              Math.abs(a * 0.5 - b * 0.87) * 0.98,
            );
            if (d < 1) {
              const top = s[2] * 4.5 * s[3] * 0.8 * Math.min(1, (1 - d) * 2.2);
              if (top > stone) stone = top;
            }
          }
          return [
            h + stone,
            clamp(0.5 + 0.12 * (grit - 0.5) + 0.5 * grains(u, v) + 0.25 * R + (stone > 0 ? 0.12 : 0)),
          ];
        };
      },

      // Hard old snow: u runs with the wind. The wind cuts it into low ridges with sharp noses
      // (sastrugi) and lays soft drifts between them.
      snowRelief() {
        const bendU = fractal(3, 4, 2, 0.5, 311),
          bendV = fractal(4, 3, 2, 0.5, 317),
          zone = fractal(3, 4, 3, 0.5, 331),
          drift = fractal(4, 5, 3, 0.45, 337);
        const cutA = field(9, 34, 347),
          cutB = field(16, 61, 349),
          cutC = field(29, 113, 353),
          rough = fractal(30, 40, 3, 0.6, 359);
        // A flake of old crust: steep where the wind strikes it, drawn out behind.
        const flake = (f, p, q) => {
          const n = f(p, q);
          return step(0.02, 0.2, n) * (0.6 + n);
        };
        return (u, v) => {
          const p = u + bendU(u, v) * 0.03,
            q = v + bendV(u, v) * 0.035;
          const old = step(-0.18, 0.28, zone(u, v)),
            soft = drift(u, v);
          const crust =
            0.075 * flake(cutA, p, q) + 0.045 * flake(cutB, p + 0.02 * soft, q) + 0.02 * flake(cutC, p, q);
          const h = 0.16 * soft + old * crust + 0.006 * rough(u, v) * (0.4 + old);
          return [h, clamp(0.5 + 0.5 * (old * crust * 9 - 0.3) - 0.35 * soft)];
        };
      },
      snowSkin() {
        const bend = fractal(3, 3, 3, 0.55, 371),
          strength = fractal(3, 4, 3, 0.5, 373),
          lumps = fractal(18, 22, 3, 0.55, 379),
          grains = fractal(100, 100, 2, 0.8, 383),
          pits = field(38, 44, 389);
        return (u, v) => {
          const a = Math.sin((u * 26 + bend(u, v) * 1.7) * 6.283185307),
            l = lumps(u, v),
            blown = step(-0.1, 0.35, strength(u, v));
          const h =
            0.0032 * blown * (a + 0.25 * a * a) +
            0.0042 * l -
            0.004 * Math.max(0, pits(u, v) - 0.25) +
            0.0007 * grains(u, v);
          return [h, clamp(0.5 + 0.45 * grains(u, v) + 0.25 * l + 0.08 * a * blown)];
        };
      },
    };

    // Heights, then slope (r, g), height of the horizon towards the sun or the height itself (b), cover (a).
    // sun: direction towards the sun in the tile's axes (unit vector on the ground).
    function bake({ name, period, slope, horizon, reach, level }, n, sun) {
      const at = TILES[name](),
        cell = period / n;
      const h = new Float32Array(n * n),
        cover = new Float32Array(n * n),
        out = new Uint8Array(n * n * 4);
      for (let j = 0, k = 0; j < n; j++)
        for (let i = 0; i < n; i++, k++) {
          const [y, c] = at((i + 0.5) / n, (j + 0.5) / n);
          h[k] = y;
          cover[k] = c;
        }
      const wrap = (i) => ((i % n) + n) % n;
      const steps = [];
      for (let d = 1.2; !level && d * cell < reach; d = d * 1.22 + 0.5) steps.push(d);
      const next = random(977);
      for (let j = 0, k = 0; j < n; j++)
        for (let i = 0; i < n; i++, k++) {
          const e = j * n + wrap(i + 1),
            w = j * n + wrap(i - 1),
            s = wrap(j + 1) * n + i,
            o = wrap(j - 1) * n + i;
          const gx = (h[e] - h[w]) / (2 * cell),
            gy = (h[s] - h[o]) / (2 * cell);
          let up = -1;
          for (const d of steps) {
            const x = i + sun[0] * d,
              y = j + sun[1] * d,
              x0 = Math.floor(x),
              y0 = Math.floor(y),
              fx = x - x0,
              fy = y - y0;
            const r0 = wrap(y0) * n,
              r1 = wrap(y0 + 1) * n,
              c0 = wrap(x0),
              c1 = wrap(x0 + 1);
            const q =
              (h[r0 + c0] * (1 - fx) + h[r0 + c1] * fx) * (1 - fy) +
              (h[r1 + c0] * (1 - fx) + h[r1 + c1] * fx) * fy;
            const t = (q - h[k]) / (d * cell);
            if (t > up) up = t;
          }
          const put = (v) => Math.floor(clamp(v) * 255 + next());
          out[k * 4] = Math.min(255, put(0.5 + (0.5 * gx) / slope));
          out[k * 4 + 1] = Math.min(255, put(0.5 + (0.5 * gy) / slope));
          out[k * 4 + 2] = Math.min(
            255,
            put(level ? 0.5 + (0.5 * h[k]) / level : 0.5 + (0.5 * up) / horizon),
          );
          out[k * 4 + 3] = Math.min(255, put(cover[k]));
        }
      return out;
    }
    return bake;
  };

  // Steepest slope and horizon a tile can hold (rise over run), and how far the shadow is looked up, m.
  // Snow under a high sun throws no such shadow: b holds the height itself, `level` m each way.
  const SETS = {
    sand: [
      { name: "sandRelief", period: 64, slope: 0.8, horizon: 0.8, reach: 14 },
      { name: "sandSkin", period: 4, slope: 0.8, horizon: 0.8, reach: 0.5 },
    ],
    rock: [
      { name: "rockRelief", period: 64, slope: 1.2, horizon: 1.2, reach: 14 },
      { name: "rockSkin", period: 4.5, slope: 1.2, horizon: 1.2, reach: 0.6 },
    ],
    snow: [
      { name: "snowRelief", period: 48, slope: 0.6, level: 0.24 },
      { name: "snowSkin", period: 4, slope: 0.5, level: 0.012 },
    ],
  };

  // Level ground in full sun until the tiles are there. `ready` resolves when all are.
  function open(kind, sizes, sun) {
    const tiles = SETS[kind].map((set, i) => {
      const size = sizes[i],
        data = new Uint8Array(size * size * 4);
      for (let k = 0; k < data.length; k += 4) data[k] = data[k + 1] = data[k + 3] = 128;
      return { ...set, size, data };
    });
    const here = () => {
      const bake = work();
      for (const tile of tiles) tile.data.set(bake(tile, tile.size, sun));
    };
    const away = (tile) =>
      new Promise((done, failed) => {
        const address = URL.createObjectURL(
          new Blob(
            [
              `const bake=(${work})();onmessage=({data:[t,n,s]})=>{const d=bake(t,n,s);postMessage(d,[d.buffer])}`,
            ],
            {
              type: "text/javascript",
            },
          ),
        );
        const worker = new Worker(address);
        const end = () => (worker.terminate(), URL.revokeObjectURL(address));
        worker.onmessage = ({ data }) => (tile.data.set(data), end(), done());
        worker.onerror = (event) => (event.preventDefault(), end(), failed(event));
        const { data, ...set } = tile;
        worker.postMessage([set, tile.size, sun]);
      });
    tiles.ready = (async () => {
      try {
        await Promise.all(tiles.map(away));
      } catch {
        here(); // no worker allowed: on this thread
      }
    })();
    return tiles;
  }
  // Snow of planet 4, for the canyon material of its pages (basinPosition, basinSlope, frost).
  const WIND = [0.914, 0.406]; // the axis the ripples of that ground already followed
  let snowTiles = null;
  const prepare = (tier) =>
    (snowTiles ??= open("snow", { high: [1024, 512], mid: [512, 512] }[tier] ?? [512, 512], [1, 0]));

  const SNOW_COMMON = /* glsl */ `
      uniform sampler2D snowRelief, snowSkin;
      float snowHold; vec2 snowSlope; vec3 snowTone;
      // Hold: where snow stays at a cover of 0..1. It lies on ledges and in lows and leaves brows and
      // steep faces first, so its edge is ragged, while the area it covers stays that of the model.
      void snowGround(vec3 p,float cover,float ledge,float steep,float soft){
        snowHold=0.;snowSlope=vec2(0.);snowTone=vec3(1.);
        if(cover<.002)return;
        vec2 q=vec2(dot(p.xz,vec2(${WIND[0]},${WIND[1]})),dot(p.xz,vec2(-${WIND[1]},${WIND[0]})));
        vec4 far=texture2D(snowRelief,q/vec2(410.,330.)+.21),mid=texture2D(snowRelief,q/48.+.13),near=texture2D(snowSkin,q/4.);
        float worn=clamp(far.a*1.5-.15,.12,1.);
        float edge=.5;
        if(cover<.998)edge=clamp(.5-.24*ledge+.9*(far.b-.5)+.7*(basinNoise(p.xz*vec2(.045,.06))-.5)+.45*(.5-mid.b),soft+.01,.99-soft);
        snowHold=smoothstep(edge-soft,edge+soft,cover)*(1.-smoothstep(.28,.42,steep));
        // Drifts of tens of metres, the wind-cut crust on them, ripples and grain.
        snowSlope=(far.rg*2.-1.)*vec2(.20,.26)+(mid.rg*2.-1.)*(.6*worn)+(near.rg*2.-1.)*.5*(1.-.45*worn);
        float crust=mid.a*worn;
        snowTone=mix(vec3(1.035,1.03,1.02),vec3(.925,.95,.975),crust)*(.84+.32*mix(.5,mid.b,worn))*(.95+.10*near.a);
        // On a steep face the drifts thin out and only the grain is left.
        snowSlope*=1.-.75*smoothstep(.05,.32,steep);
      }`;

  // Lays the relief into the snow of `ground`. `cover` is the GLSL share of snow, `tint` its colour,
  // `fields` the GLSL that `cover` needs,
  // `soft` how gradually its edge thins out (0.08 broken, 0.2 a dusting).
  function snow(
    T,
    ground,
    tier,
    { cover = "frost", tint = "vec3(.49,.53,.54)", share = 0.82, soft = 0.17, fields = "" } = {},
  ) {
    const tiles = prepare(tier);
    const [relief, skin] = tiles.map(({ data, size }) => {
      const t = new T.DataTexture(data, size, size);
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.magFilter = T.LinearFilter;
      t.minFilter = T.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = tier === "high" ? 4 : 1;
      t.needsUpdate = true;
      return t;
    });
    tiles.ready.then(() => (relief.needsUpdate = skin.needsUpdate = true));
    const before = ground.onBeforeCompile,
      key = ground.customProgramCacheKey.bind(ground);
    ground.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      shader.uniforms.snowRelief = { value: relief };
      shader.uniforms.snowSkin = { value: skin };
      const put = (line, code) => {
        if (!shader.fragmentShader.includes(line)) throw new Error(`snow ground: no ${line}`);
        shader.fragmentShader = shader.fragmentShader.replace(line, () => code);
      };
      put("#include <color_pars_fragment>", `#include <color_pars_fragment>\n${SNOW_COMMON}`);
      // Rock, beds and dust under a closed cover of snow are not worked out: their noise is left at its mean.
      put(
        "float basinNoise(vec2 p){",
        "bool buried=false;\n      float basinNoise(vec2 p){if(buried)return .5;",
      );
      const from = shader.fragmentShader.indexOf("vec2 siteUV="),
        last = "float frost=smoothstep(.012,.24,basinState.r);",
        to = shader.fragmentShader.indexOf(last) + last.length;
      if (from < 0 || to < from) throw new Error("snow ground: no snow of the model");
      const state = shader.fragmentShader.slice(from, to);
      put(state, "");
      put(
        "#include <color_fragment>",
        `${state}
      ${fields}
      float snowCover=${cover};
      bool snowClosed=snowCover>=.998&&basinSlope<.27;
      buried=snowClosed;
      #include <color_fragment>`,
      );
      put(
        "diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.53,.54),frost*.82);",
        `buried=false;
      snowGround(basinPosition,snowCover,bedEdge*bedWall,basinSlope,${soft});
      buried=snowClosed;
      vec3 snowColor=mix(diffuseColor.rgb,${tint}*snowTone,${share});`,
      );
      // Over the grain of the bare ground, under the haze of distance.
      put(
        "float veil=1.-exp(",
        `buried=false;
      diffuseColor.rgb=mix(diffuseColor.rgb,snowColor,snowHold);
      float veil=1.-exp(`,
      );
      if (shader.fragmentShader.includes("float relief=basinRelief("))
        put("float relief=basinRelief(", "buried=snowClosed;\n      float relief=basinRelief(");
      put(
        "normal=normalize(max(abs(determinant),1.e-8)*normal-gradient*.35);",
        `buried=false;
      normal=normalize(max(abs(determinant),1.e-8)*normal-gradient*(.35-.31*snowHold));
      if(snowHold>.002){
        vec2 lie=vec2(dot(snowSlope,vec2(${WIND[0]},-${WIND[1]})),dot(snowSlope,vec2(${WIND[1]},${WIND[0]})))*snowHold;
        normal=normalize(normal-(viewMatrix*vec4(lie.x,0.,lie.y,0.)).xyz*(1.-basinSlope));
      }`,
      );
    };
    ground.customProgramCacheKey = () => `${key()}-snow-relief-v1-${tier}`;
    ground.needsUpdate = true;
    return tiles.ready;
  }

  // Light that the ground of planet 4 sends back to whatever stands or flies above it: lander, rover,
  // carriers, ships, habitats. The colour is that of the sun and the sky of the page itself, times that
  // of the ground, so the craft follow the light of the scene. The ground takes no part (GROUND_SELF).
  //   Physics: a wide plain in sunlight E gives a surface above it albedo x E x (1 - n.y) / 2, at any
  //   height. Approximation: one colour for the floor of the canyon and one for the plateau; the shade a
  //   landed craft throws under itself and to its lee side is judged from its height and the way a
  //   surface faces. No light travels on between the parts.
  // HULL_LIFT: height above the ground, m. HULL_SHELTER: share of that light a place receives.
  function light(chunks, { floor, plain, rim = [-1100, -250] }) {
    const rgb = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(",")})`;
    chunks.lights_fragment_end += `
#if defined( STANDARD ) && ! defined( GROUND_SELF ) && NUM_DIR_LIGHTS > 0 && NUM_HEMI_LIGHTS > 0
{
  vec3 zenith = viewMatrix[ 1 ].xyz;
  float level = cameraPosition.y - dot( vViewPosition, zenith );
  float open = smoothstep( ${rim[0].toFixed(1)}, ${rim[1].toFixed(1)}, level );
  float lift = 40. * open;
  #ifdef HULL_LIFT
    lift += HULL_LIFT;
  #endif
  vec3 sunward = directionalLights[ 0 ].direction;
  vec3 day = directionalLights[ 0 ].color * max( dot( sunward, zenith ), 0. ), given = vec3( 0. );
  for ( int k = 0; k < NUM_HEMI_LIGHTS; k ++ ) {
    day += hemisphereLights[ k ].skyColor;
    given += hemisphereLights[ k ].groundColor;
  }
  float up = dot( geometryNormal, zenith ), down = max( - up, 0. ), lee = max( - dot( geometryNormal, sunward ), 0. );
  float shade = 1. - max( .74 * down * down, .42 * lee ) / ( 1. + lift * lift * .0625 );
  #ifdef HULL_SHELTER
    shade *= HULL_SHELTER;
  #endif
  vec3 land = max( mix( ${rgb(floor)}, ${rgb(plain)}, open ) * day * shade - given, 0. );
  reflectedLight.indirectDiffuse += land * ( .5 - .5 * up ) * BRDF_Lambert( material.diffuseColor );
  // Share of the mirrored view that ends on the ground.
  float seen = clamp( .5 - 1.4 * ( 2. * dot( geometryNormal, geometryViewDir ) * up - dot( geometryViewDir, zenith ) ), 0., 1. );
  reflectedLight.indirectSpecular += land * ( seen * .255 ) * material.specularColor;
}
#endif
`;
  }

  return Object.freeze({ open, prepare, snow, light });
})();
