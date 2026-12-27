/*
 * 행성 1의 땅과 먼 산줄기 · planet-01.html에서 planet-engine.js가 부릅니다.
 *
 * 땅의 무늬(타일) 세 장: 전단 방향으로 누운 지층과 그 위의 암반(64m), 암반의 잔결(4.5m), 섬유 밑에 누운 잔섬유(2.4m).
 * 먼 산줄기: 가까운 땅의 격자 밖 54m~13km를 한 바퀴 둘러 그린 띠 한 장. 지형은 방문마다 다르므로 띠도 그때마다 그립니다.
 * 모두 페이지를 여는 동안 다른 작업 줄기(Worker)에서 한 번만 계산하고, 재생 중에는 그림만 읽습니다.
 * 타일의 짜임과 읽는 방식은 ground-relief-*.js(행성 2, 3, 4)와 같습니다.
 *
 * 물리: 빛의 입사각, 해보다 높이 선 땅 뒤에 지는 그늘, 거리와 행성의 곡률에 따라 보이는 산의 높이.
 * 근사: 그늘은 해 방향의 한 줄에서만 찾음. 대기는 거리에 따라 고르게 짙어짐.
 * 연출: 지층과 잔섬유의 모양, 산의 자리와 모양(착륙지와 같은 전단 방향, |sin(phase)|^n의 단면), 대기의 짙기와 색.
 *       높이장, 로버의 주행, 측정값은 바뀌지 않습니다.
 */
window.BTKPlanet1Ground = (() => {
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
      // u runs along the strike of the shear, v across it. Foliated rock: tilted beds that rise
      // gently and break off in a ledge, cut across by joints on which the beds have slipped; grit in the lows.
      shearRelief() {
        const bendV = fractal(3, 3, 3, 0.5, 411),
          fray = fractal(22, 26, 4, 0.62, 429),
          broad = fractal(2, 3, 4, 0.52, 431),
          rough = fractal(13, 17, 5, 0.62, 437),
          long = fractal(3, 13, 4, 0.55, 439),
          level = fractal(4, 4, 3, 0.5, 457),
          bare = fractal(3, 5, 3, 0.55, 461);
        const beds = (n, m, seed, scarp) => {
          const next = random(seed),
            r = new Float32Array(n * (m + 1) * 3);
          for (let i = 0; i < r.length; i++) r[i] = next();
          const shift = Float32Array.from({ length: n }, next);
          return (u, q) => {
            const j0 = Math.floor(q),
              f = q - j0,
              j = ((j0 % n) + n) % n,
              s = (u - Math.floor(u)) * m + shift[j],
              i0 = Math.floor(s),
              g = s - i0,
              i = i0 % m,
              at = (j * m + i) * 3;
            const face = f < 1 - scarp ? f / (1 - scarp) : (1 - f) / scarp;
            const end = Math.min(g, 1 - g);
            return [
              (r[at] - 0.5) * 0.9 +
                (0.35 + 0.65 * r[at + 1]) * face +
                0.35 * (r[at + 2] - 0.5) * (g - 0.5),
              end,
              face,
            ];
          };
        };
        const big = beds(9, 5, 463, 0.12),
          mid = beds(31, 14, 467, 0.16),
          thin = beds(89, 30, 479, 0.24);
        // Slip on joints that cross the beds: each stretch of ground has moved along by its own amount.
        const slips = [0, 0.42, -0.3, 0.2, 0.66, -0.12];
        return (u, v) => {
          const f = fray(u, v),
            b = bendV(u, v);
          const cross = u * 6 + 0.55 * bendV(v, u) + 0.05 * f,
            k = Math.floor(cross),
            slip = slips[((k % 6) + 6) % 6];
          const q = v + 0.055 * b + 0.007 * f + slip / 9;
          const R = rough(u, v),
            B = broad(u, v);
          const stand = step(-0.1, 0.1, 0.8 * B + 0.5 * bare(u, v) + 0.18 * R);
          const [h1, e1] = big(u, q * 9),
            [h2, e2] = mid(u, q * 31),
            [h3] = thin(u, q * 89);
          let h = 0.26 * B + 0.05 * long(u, v) + 0.045 * R * (0.4 + stand);
          h += stand * (0.3 * h1 + 0.085 * h2 + 0.022 * h3);
          // Open joints between the slabs.
          h -= stand * (0.16 * (1 - step(0, 0.035, e1)) + 0.05 * (1 - step(0, 0.045, e2)));
          const far = Math.abs(cross - Math.round(cross));
          h -= 0.14 * (1 - step(0, 0.022, far)) * (0.3 + stand);
          const grit = 0.0 + 0.09 * level(u, v) + 0.006 * R;
          return [smax(h, grit, 0.05), step(-0.03, 0.06, grit - h)];
        };
      },
      shearSkin() {
        const rough = fractal(12, 12, 5, 0.62, 511),
          grains = fractal(110, 110, 2, 0.8, 527),
          patch = fractal(5, 6, 3, 0.6, 529),
          bend = fractal(4, 4, 3, 0.55, 533),
          run = fractal(6, 20, 3, 0.55, 541);
        const next = random(547),
          n = 28,
          cells = Array.from({ length: n * n }, () => []);
        for (let i = 0; i < 520; i++) {
          const x = next(),
            y = next(),
            r = 0.0018 + 0.0125 * next() ** 7;
          // Plates that have come loose along the foliation: long, thin, lying the same way.
          const stone = [x, y, r, 0.2 + 0.4 * next(), (next() - 0.5) * 1.5, 0.35 + 0.5 * next()];
          const cx = Math.floor(x * n),
            cy = Math.floor(y * n);
          for (let q = -1; q <= 1; q++)
            for (let p = -1; p <= 1; p++)
              cells[((cy + q + n) % n) * n + ((cx + p + n) % n)].push(stone);
        }
        const saw = (s, w) => ((s -= Math.floor(s)), s < 1 - w ? s / (1 - w) : (1 - s) / w);
        return (u, v) => {
          const R = rough(u, v),
            grit = step(-0.22, 0.22, patch(u, v) + 0.14 * R),
            q = v + 0.03 * bend(u, v) + 0.004 * R,
            on = step(-0.25, 0.25, run(u, v));
          let h =
            0.0055 * R +
            0.012 * on * saw(q * 21, 0.22) +
            0.0045 * (1 - 0.6 * on) * saw(q * 57 + 0.4 * R, 0.3);
          h = mix(h, 0.0035 * R + 0.004, 0.72 * grit) + 0.0005 * grains(u, v) * (0.6 + grit);
          let stone = 0;
          for (const s of cells[
            Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))
          ]) {
            let dx = u - s[0],
              dy = v - s[1];
            dx -= Math.round(dx);
            dy -= Math.round(dy);
            const ca = Math.cos(s[4]),
              sa = Math.sin(s[4]),
              a = (dx * ca + dy * sa) / s[2],
              b = (dy * ca - dx * sa) / (s[2] * s[5]);
            const d = Math.max(
              Math.hypot(a, b) * 0.86,
              Math.abs(a) * 0.95,
              Math.abs(a * 0.62 + b * 0.78) * 1.02,
              Math.abs(a * 0.4 - b * 0.92) * 0.98,
            );
            if (d < 1)
              stone = Math.max(stone, s[2] * 4.5 * s[3] * 0.7 * Math.min(1, (1 - d) * 2.6));
          }
          return [
            h + stone,
            clamp(0.5 - 0.1 * (grit - 0.5) + 0.5 * grains(u, v) + 0.3 * R + (stone > 0 ? 0.14 : 0)),
          ];
        };
      },
      // The felt the strands of planet 1 stand in: short, thin, fallen fibres lying over each other,
      // most of them the way the shear runs. Cover holds their tone; the gaps between them are dark.
      matSkin() {
        const turn = fractal(4, 4, 3, 0.55, 611),
          pile = fractal(9, 9, 4, 0.6, 613),
          fine = fractal(90, 90, 2, 0.7, 617);
        const next = random(619),
          n = 64,
          cells = Array.from({ length: n * n }, () => []);
        for (let i = 0; i < 15000; i++) {
          const x = next(),
            y = next(),
            len = 0.014 + 0.024 * next(),
            a = (next() - 0.5) * 1.1 + 2.1 * turn(x, y);
          const s = [
            x,
            y,
            Math.cos(a),
            Math.sin(a),
            len,
            (next() - 0.5) * 9,
            next(),
            0.00062 + 0.00042 * next(),
          ];
          const x0 = Math.floor((x - len) * n),
            x1 = Math.floor((x + len) * n),
            y0 = Math.floor((y - len) * n),
            y1 = Math.floor((y + len) * n);
          for (let q = y0; q <= y1; q++)
            for (let p = x0; p <= x1; p++) cells[((q + n) % n) * n + ((p + n) % n)].push(s);
        }
        return (u, v) => {
          const P = pile(u, v);
          let top = -1,
            tone = 0;
          for (const s of cells[
            Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))
          ]) {
            let dx = u - s[0],
              dy = v - s[1];
            dx -= Math.round(dx);
            dy -= Math.round(dy);
            const a = dx * s[2] + dy * s[3];
            if (Math.abs(a) > s[4]) continue;
            const b = (dy * s[2] - dx * s[3] + s[5] * a * a) / s[7];
            if (Math.abs(b) > 1) continue;
            const h = s[6] + 0.22 * Math.sqrt(1 - b * b) - 0.3 * (a / s[4]) ** 2;
            if (h > top) ((top = h), (tone = 0.45 + 0.55 * s[6] * (1 - 0.35 * b * b)));
          }
          const open = top < 0;
          return [
            0.02 * P + (open ? 0 : 0.003 * top) + 0.0007 * fine(u, v),
            clamp((open ? 0.16 : tone) * (0.9 + 0.7 * P)),
          ];
        };
      },
    };

    // Rows j0 to j1 of a tile.
    function bake({ name, period, slope, horizon, reach }, n, sun, j0, j1) {
      const at = TILES[name](),
        cell = period / n;
      const h = new Float32Array(n * n),
        cover = new Float32Array(n * n),
        out = new Uint8Array((j1 - j0) * n * 4);
      const wrap = (i) => ((i % n) + n) % n;
      const steps = [];
      for (let d = 1.2; d * cell < reach; d = d * 1.22 + 0.5) steps.push(d);
      // The rows themselves and those that can shade them.
      const far = sun[1] * steps[steps.length - 1],
        from = j0 - 2 + Math.floor(Math.min(0, far)),
        to = Math.min(from + n, j1 + 2 + Math.ceil(Math.max(0, far)));
      for (let r = from; r < to; r++) {
        const j = wrap(r);
        for (let i = 0, k = j * n; i < n; i++, k++) {
          const [y, c] = at((i + 0.5) / n, (j + 0.5) / n);
          h[k] = y;
          cover[k] = c;
        }
      }
      const next = random(977 + j0);
      for (let j = j0, k = j0 * n, o4 = 0; j < j1; j++)
        for (let i = 0; i < n; i++, k++, o4 += 4) {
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
          out[o4] = Math.min(255, put(0.5 + (0.5 * gx) / slope));
          out[o4 + 1] = Math.min(255, put(0.5 + (0.5 * gy) / slope));
          out[o4 + 2] = Math.min(255, put(0.5 + (0.5 * up) / horizon));
          out[o4 + 3] = Math.min(255, put(cover[k]));
        }
      return out;
    }

    // Columns c0 to c1 of the strip.
    function range({ W, H, fine, low, high, sun, strike, seed, eye, air }, c0, c1) {
      const S = seed >>> 0;
      const hash = (x, y) => {
        let h = Math.imul(x ^ S, 0x27d4eb2d) ^ Math.imul(y + 0x5bd1, 0x165667b1);
        h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
        h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      };
      const noise = (x, y) => {
        const i = Math.floor(x),
          j = Math.floor(y),
          f = x - i,
          g = y - j;
        const s = f * f * f * (f * (f * 6 - 15) + 10),
          t = g * g * g * (g * (g * 6 - 15) + 10);
        return (
          mix(mix(hash(i, j), hash(i + 1, j), s), mix(hash(i, j + 1), hash(i + 1, j + 1), s), t) -
          0.5
        );
      };
      const fbm = (x, y, n, gain = 0.5) => {
        let s = 0,
          a = 1;
        for (let i = 0; i < n; i++) {
          s += a * noise(x + i * 17.3, y - i * 9.1);
          a *= gain;
          const q = 1.6 * x - 1.2 * y;
          y = 1.2 * x + 1.6 * y;
          x = q;
        }
        return s;
      };
      const ridged = (x, y, n, gain) => {
        let s = 0,
          a = 1;
        for (let i = 0; i < n; i++) {
          s += a * (0.5 - 2 * Math.abs(noise(x + i * 13.7, y + i * 7.9)));
          a *= gain;
          const q = 1.6 * x - 1.2 * y;
          y = 1.2 * x + 1.6 * y;
          x = q;
        }
        return s;
      };
      // Heights on a grid round the landing site.
      const N = fine ? 1024 : 672,
        cell = fine ? 26 : 39.6,
        half = N / 2,
        L = Math.hypot(...sun),
        flat = Math.hypot(sun[0], sun[2]);
      const sx = sun[0] / flat,
        sz = sun[2] / flat,
        rise = sun[1] / flat,
        sy = sun[1] / L;
      const [c, s] = strike,
        h = new Float32Array(N * N),
        wave = new Float32Array(N * N),
        rock = new Float32Array(N * N);
      for (let j = 0, k = 0; j < N; j++)
        for (let i = 0; i < N; i++, k++) {
          const x = (i - half) * cell,
            z = (j - half) * cell,
            r = Math.hypot(x, z);
          const u = x * c + z * s,
            v = z * c - x * s;
          const wa = fbm(u / 5200, v / 3600, 4),
            wb = fbm(u / 1500 + 31, v / 900, 4);
          const p = v / 1050 + 2.1 * wa + 0.42 * wb;
          const w = Math.abs(Math.sin(p * Math.PI));
          const run = step(-0.12, 0.3, fbm(u / 4200 + 71, v / 2400 + 9, 3));
          const crag = ridged(u / 1350, v / 480, 6, 0.5),
            broad = fbm(x / 3800 + 7, z / 3800, 4);
          // The ranges sink before the end of the grid, so that none is cut off there.
          const away = step(700, 3400, r) * (1 - step(12100, 13000, r)),
            stand = away * run * (0.2 + 1.0 * step(1200, 8000, r));
          h[k] =
            34 * broad * step(200, 2000, r) +
            stand * (300 * w ** 2.2 + 70 * w * crag + 60 * broad) +
            (5 + 22 * away) * crag * (0.25 + 0.75 * w);
          wave[k] = w;
          rock[k] = crag;
        }
      // Soft passes take the steps of the grid out of the crests.
      const soften = (map) => {
        const t = new Float32Array(N * N);
        for (let k = 1; k < N * N - 1; k++)
          t[k] = 0.25 * map[k - 1] + 0.5 * map[k] + 0.25 * map[k + 1];
        for (let k = N; k < N * N - N; k++) map[k] = 0.25 * t[k - N] + 0.5 * t[k] + 0.25 * t[k + N];
      };
      for (let i = 0; i < 3; i++) soften(h);
      const at = (map, x, z) => {
        const a = clamp(x / cell + half, 0, N - 1.001),
          b = clamp(z / cell + half, 0, N - 1.001);
        const i = a | 0,
          j = b | 0,
          f = a - i,
          g = b - j,
          k = j * N + i;
        return (
          (map[k] * (1 - f) + map[k + 1] * f) * (1 - g) +
          (map[k + N] * (1 - f) + map[k + N + 1] * f) * g
        );
      };
      // How much of the sun each place sees.
      const open = new Float32Array(N * N);
      for (let j = 0, k = 0; j < N; j++)
        for (let i = 0; i < N; i++, k++) {
          let top = -1;
          const x = (i - half) * cell,
            z = (j - half) * cell;
          for (let d = 1.5 * cell; d < 5200; d *= 1.23) {
            const t = (at(h, x + sx * d, z + sz * d) - h[k]) / d;
            if (t > top) top = t;
          }
          open[k] = step(-0.03, 0.03, rise - top);
        }
      for (let i = 0; i < 6; i++) soften(open);
      const wide = c1 - c0,
        out = new Uint8Array(wide * H * 4),
        R = 2.1e6,
        now = [0, 0, 0],
        was = [0, 0, 0];
      const range = high - low;
      // Samples in one point of the strip, across and up.
      const across = fine ? 2 : 1,
        up = fine ? 4 : 3,
        rows = H * up,
        sum = new Float32Array(rows * 3),
        acc = new Float32Array(H * 4);
      const day = [0.86, 0.78, 0.68],
        sky = [0.8, 1.05, 1.2];
      const highest = h.reduce((a, b) => Math.max(a, b), 0);
      for (let col = c0; col < c1; col++) {
        acc.fill(0);
        for (let sub = 0; sub < across; sub++) {
          const a = ((col + (sub + 0.5) / across) / W - 0.5) * 2 * Math.PI,
            dx = Math.sin(a),
            dz = Math.cos(a);
          const toward = dx * sx + dz * sz;
          const glow = 0.0045 / (1.0045 - Math.max(0, toward) * 0.9933);
          // Row that a height is seen at from a distance, over the curve of the planet.
          const rowOf = (y, d) => (((y - eye - (d * d) / (2 * R)) / d - low) / range) * rows;
          const seen = (d) => rowOf(at(h, dx * d, dz * d), d);
          let row = 0,
            joined = false;
          // Colour of the ground at d.
          const look = (d) => {
            const x = dx * d,
              z = dz * d;
            const e = 2 * cell,
              gx = (at(h, x + e, z) - at(h, x - e, z)) / (2 * e),
              gz = (at(h, x, z + e) - at(h, x, z - e)) / (2 * e);
            const n = 1 / Math.hypot(1, gx, gz),
              slope = 1 - n;
            const nl = Math.max(0, n * (sy - (gx * sun[0] + gz * sun[2]) / L)),
              lit = at(open, x, z);
            const w = at(wave, x, z),
              crag = at(rock, x, z);
            const u = x * c + z * s,
              v = z * c - x * s;
            const near = 1 - step(500, 1800, d),
              mott = fbm(x / 90, z / 90, 3) + (near > 0 ? near * 0.8 * fbm(u / 46, v / 13, 3) : 0);
            const pale = clamp(0.32 + 1.5 * slope + 0.45 * crag + 0.7 * mott + 0.3 * w ** 6);
            const flank = step(0.3, 0.72, w) * (1 - step(0.82, 0.99, w));
            const colony =
              step(0.1, 0.26, fbm(u / 420 + 3, v / 190, 4) + 0.3 * mott) *
              (0.25 + 0.75 * flank) *
              (1 - step(0.1, 0.3, slope));
            const veil = 1 - Math.exp(-d / air.reach);
            const base = [
              mix(mix(0.03, 0.118, pale), 0.23, colony * 0.85),
              mix(mix(0.036, 0.14, pale), 0.011, colony * 0.85),
              mix(mix(0.048, 0.168, pale), 0.022, colony * 0.85),
            ];
            for (let m = 0; m < 3; m++) {
              was[m] = now[m];
              now[m] = mix(
                base[m] * (air.sun * nl * lit * day[m] + 0.209 * sky[m] * (0.5 + 0.5 * n)),
                air.colour[m] * (0.75 + 0.5 * Math.max(0, toward)) + air.glow[m] * glow,
                veil,
              );
            }
          };
          // From the last row up to the one that the ground at d reaches. Between two steps of the same
          // slope the colour runs on; behind a crest it starts anew.
          const paint = (d, reach) => {
            look(d);
            const top = Math.min(reach, rows);
            for (let q = row; q < top; q++) {
              const f = joined ? (q - row + 1) / (reach - row) : 1;
              for (let m = 0; m < 3; m++) sum[q * 3 + m] = mix(was[m], now[m], f);
            }
            row = top;
          };
          let d = 54,
            before = -1e9,
            here = seen(d);
          while (d < 13000 && row < rows && rowOf(highest, d) > row) {
            const on = d < 900 ? 1.018 : 1.0135,
              after = seen(d * on);
            let reach = here,
              place = d;
            // On a crest the line of sight touches the ground between two steps: look there, or the
            // lit side behind it would show in some columns and not in others.
            if (here > row - 24 && here > before && here >= after && before > -1e8) {
              let a = d / on,
                b = d * on;
              for (let i = 0; i < 7; i++) {
                const p = a + (b - a) * 0.382,
                  q = a + (b - a) * 0.618;
                if (seen(p) < seen(q)) a = p;
                else b = q;
              }
              const top = seen((a + b) / 2);
              if (top > here) ((place = (a + b) / 2), (reach = top));
            }
            const shown = Math.floor(reach);
            if (shown > row) {
              if (!joined && shown > row + 2 && before > -1e8) {
                // Where the slope comes into sight over the crest before it.
                look((d / on) * on ** clamp((row - before) / (here - before)));
                joined = true;
              }
              // Up to a crest the light turns quickly: look in between as well.
              if (joined && here >= after)
                for (let i = 1, from = d / on; i < 5; i++) {
                  const p = from + ((place - from) * i) / 5,
                    r = Math.min(shown, Math.floor(seen(p)));
                  if (r > row) paint(p, r);
                }
              if (shown > row) paint(place, shown);
              joined = true;
            } else joined &&= shown === row && here > before;
            before = here;
            here = after;
            d *= on;
          }
          for (let q = 0; q < row; q++) {
            const k = ((q / up) | 0) * 4;
            for (let m = 0; m < 3; m++) acc[k + m] += sum[q * 3 + m];
            acc[k + 3]++;
          }
        }
        let last = [0, 0, 0];
        for (let r = 0; r < H; r++) {
          const k = (r * wide + col - c0) * 4,
            m = acc[r * 4 + 3];
          if (m) last = [acc[r * 4] / m, acc[r * 4 + 1] / m, acc[r * 4 + 2] / m];
          // The colour of the crest is carried on above it, so that its edge has no dark rim.
          for (let q = 0; q < 3; q++)
            out[k + q] = Math.round(255 * Math.sqrt(clamp(last[q] / 0.4)));
          out[k + 3] = Math.round((255 * m) / (across * up));
        }
      }
      return out;
    }
    return { bake, range };
  };

  // Steepest slope and horizon a tile can hold (rise over run), and how far the shadow is looked up, m.
  const SETS = [
    { name: "shearRelief", period: 64, slope: 1.2, horizon: 1.2, reach: 14 },
    { name: "shearSkin", period: 4.5, slope: 1.2, horizon: 1.2, reach: 0.6 },
    { name: "matSkin", period: 2.4, slope: 1.2, horizon: 1.2, reach: 0.12 },
  ];

  // Runs one piece of the work aside; on this thread if no worker is allowed.
  const away = (name, job) =>
    new Promise((done) => {
      const here = () => done(work()[name](...job));
      try {
        const address = URL.createObjectURL(
          new Blob(
            [
              `const w=(${work})();onmessage=({data:[n,j]})=>{const d=w[n](...j);postMessage(d,[d.buffer])}`,
            ],
            { type: "text/javascript" },
          ),
        );
        const worker = new Worker(address);
        const end = () => (worker.terminate(), URL.revokeObjectURL(address));
        worker.onmessage = ({ data }) => (end(), done(data));
        worker.onerror = (event) => (event.preventDefault(), end(), here());
        worker.postMessage([name, job]);
      } catch {
        here();
      }
    });
  // A picture is painted in a few parts at once where the computer has cores to spare.
  const cores = navigator.hardwareConcurrency || 4;
  const inParts = (length, parts, paint) =>
    Promise.all(
      Array.from({ length: parts }, (_, i) =>
        paint(Math.round((i * length) / parts), Math.round(((i + 1) * length) / parts)),
      ),
    );

  // The tiles: level ground in full sun until `ready`.
  function open(sizes, sun) {
    const tiles = SETS.map((set, i) => {
      const size = sizes[i],
        data = new Uint8Array(size * size * 4);
      for (let k = 0; k < data.length; k += 4) data[k] = data[k + 1] = data[k + 3] = 128;
      return { ...set, size, data };
    });
    tiles.ready = Promise.all(
      tiles.map(({ data, size }, i) =>
        inParts(size, size > 512 && cores >= 10 ? 2 : 1, async (from, to) => {
          data.set(await away("bake", [SETS[i], size, sun, from, to]), from * size * 4);
        }),
      ),
    );
    return tiles;
  }

  // The strip: colour (square root of the light over 0.4) and how much of the sky it covers.
  function range(job) {
    const { W, H } = job,
      data = new Uint8Array(W * H * 4);
    const ready = inParts(W, cores >= 10 ? 4 : 2, async (from, to) => {
      const part = await away("range", [job, from, to]),
        line = (to - from) * 4;
      for (let r = 0; r < H; r++)
        data.set(part.subarray(r * line, (r + 1) * line), (r * W + from) * 4);
    });
    return { data, ready };
  }

  return Object.freeze({ open, range });
})();
