/*
 * 경사로를 거둘 때 묻어 온 흙과 눈을 문턱에서 털어내는 과정 · 행성 1~4의 탐사선
 *
 * 경사로 끝에는 땅의 물질이 조금 묻고, 돌아온 로버의 바퀴도 길 위에 부스러기를 남깁니다. 판이 들어가는 동안
 * 위 판의 모서리가 끝에 묻은 것을 긁어 내리고, 문턱의 분사구가 질소를 세 번 짧게 내보내 나머지를 밖으로 밀어냅니다.
 * 문이 서기 시작하면 남은 부스러기가 안쪽으로 미끄러지므로 분사는 그 전에 끝납니다.
 * 이 파일은 알갱이의 움직임과 분사 시각만 계산합니다. 재질과 가스는 쓰는 쪽에서 그립니다.
 *
 * 쓰는 곳   planet-engine.js (행성 1~3), planet-04.html
 *
 * 물리: 행성마다 다른 중력, 판 위의 마찰, 가스의 항력(속도의 제곱에 비례, 알갱이가 클수록 덜 밀림), 공중의 감속.
 * 근사: 가스의 세기는 문턱에서 멀어질수록 약해지는 식 하나로 봅니다. 알갱이끼리는 부딪히지 않습니다.
 * 가정: 묻은 양과 크기, 마찰 계수 0.5, 분사의 세기와 간격. 탐사차 드릴 자리를 질소로 부는 장치는 실제로 있으나
 *       우주선 출입구에 쓴 예는 확인하지 못했습니다.
 * 연출: 가스의 속도와 진하기. 실제 가스는 더 빠르고 거의 보이지 않습니다.
 */
(() => {
  "use strict";
  // Seconds after the ramp starts to come in. The door begins to rise at about 1.4 s.
  const PUFFS = Object.freeze([0.5, 0.86, 1.22]),
    OPEN = 0.16,
    PLATE = 2.74,
    LEAF = 0.018,
    FRONT = 9; // m/s, how fast the gust runs down the ramp as drawn
  // toe, lane: pieces on the toe and on the wheel lanes of a rover that has come back; size: m;
  // long: length over width; reach: m, where the gust has fallen to half; drag: s, slowing in the air.
  const KINDS = Object.freeze({
    fibre: { toe: 16, lane: 26, size: [0.004, 0.007], long: 14, reach: 2.6, drag: 0.35, bounce: 0 },
    sand: { toe: 84, lane: 40, size: [0.007, 0.026], long: 1.3, reach: 4, drag: 1.4, bounce: 0 },
    rock: { toe: 14, lane: 26, size: [0.004, 0.012], long: 1.4, reach: 2.4, drag: 1e3, bounce: 0.3 },
    snow: { toe: 72, lane: 44, size: [0.009, 0.034], long: 1.5, reach: 4.6, drag: 0.9, bounce: 0 },
  });
  const SHARE = { high: 1, mid: 0.8, low: 0.5 };
  const HELD = 1,
    LOOSE = 2,
    FLYING = 3,
    LYING = 4;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

  // gravity in m/s2, heightAt(x, z) in the world.
  function create({ soil, gravity, heightAt, tier = "mid" }) {
    const kind = KINDS[soil],
      share = SHARE[tier] ?? SHARE.mid,
      toes = Math.round(kind.toe * share),
      count = toes + Math.round(kind.lane * share),
      matrices = new Float32Array(count * 16),
      grains = [];
    let seed = 90173;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let clock = -1, // seconds since the ramp started to move, -1 while nothing happens
      told = -1,
      due = [],
      length = PLATE,
      alive = 0;
    function begin(plates, carried) {
      length = PLATE + plates.count * plates.step;
      grains.length = 0;
      for (let i = 0; i < count; i++) {
        const toe = i < toes,
          side = next() < 0.5 ? -1 : 1,
          size = kind.size[0] + (kind.size[1] - kind.size[0]) * next() ** 2.4,
          from = toe ? length - 0.015 - 0.24 * next() ** 1.7 : 0.12 + (length - 0.3) * next();
        if (!toe && !carried) continue;
        grains.push({
          // More of it where the wheels have pressed the ground against the plate.
          x: toe && next() < 0.45 ? (next() - 0.5) * 2.96 : side * (0.69 + (next() - 0.5) * 0.4),
          y: 0,
          z: -from,
          on: from > PLATE ? plates.count : 0,
          offset: plates.count * plates.step - from,
          vx: 0,
          vy: 0,
          vz: 0,
          size,
          long: kind.long * (0.7 + 0.6 * next()),
          flat: 0.55 + 0.4 * next(),
          a: next() * 6.283,
          b: soil === "fibre" ? (next() - 0.5) * 0.5 : next() * 6.283,
          spin: (next() - 0.5) * 16,
          grip: 0.5 + 1.2 * next(),
          state: HELD,
          age: 0,
          floor: 0,
        });
      }
      due = [...PUFFS];
      alive = grains.length;
    }
    // Speed of the gas, 0 to 1, at distance d below the sill. The last gust is the strongest.
    function gust(t, d) {
      let v = 0;
      PUFFS.forEach((at, k) => {
        const s = t - at - d / FRONT;
        if (s > 0 && s < 0.9)
          v = Math.max(v, (0.8 + 0.14 * k) * Math.min(1, s / 0.03) * Math.exp(-Math.max(0, s - 0.1) / 0.13));
      });
      return v / (1 + (d / kind.reach) ** 2);
    }
    function move(h, theta, plates, e) {
      const sin = Math.sin(theta),
        cos = Math.cos(theta),
        gy = -gravity * cos,
        gz = gravity * sin;
      const edge = -(PLATE + Math.max(0, plates.count - 1) * plates.step),
        toe = -(PLATE + plates.count * plates.step);
      for (const p of grains) {
        p.age += h;
        if (p.state === HELD || p.state === LOOSE) {
          if (p.on) {
            // On the last plate, which slides in under the one above it.
            const z = p.state === HELD ? -plates.count * plates.step + p.offset : p.z;
            if (z > edge - p.size) {
              p.state = LOOSE;
              p.z = Math.min(p.z, edge - p.size);
            } else p.z = z;
          }
          const d = -p.z,
            v = gust(clock, d),
            push = v * v * 17 * Math.sqrt(0.01 / p.size),
            press = Math.max(0, -gy);
          if (p.state === HELD && push > press * 0.5 * p.grip + 0.35 * p.grip) p.state = LOOSE;
          if (p.state === LOOSE) {
            p.vz += (gz - push) * h;
            const hold = 0.5 * press * h;
            p.vz = Math.abs(p.vz) > hold ? p.vz - Math.sign(p.vz) * hold : 0;
            p.vx += push * h * 0.12 * p.x;
            p.vx *= Math.exp(-h * 2);
            p.x += p.vx * h;
            p.z += p.vz * h;
            p.b += p.vz * h * 14;
          }
          p.y = (p.on ? -LEAF * plates.count : 0) + 0.35 * p.size * p.flat;
          if (p.z < toe || Math.abs(p.x) > 1.56) {
            // Over the edge: from here on in the world.
            const lx = p.vx,
              ly = Math.max(0, -p.vz) * 0.12 + p.vy,
              lz = Math.min(p.vz, -0.12),
              X = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12],
              Y = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13],
              Z = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14];
            Object.assign(p, {
              x: X,
              y: Y,
              z: Z,
              vx: e[0] * lx + e[4] * ly + e[8] * lz,
              vy: e[1] * lx + e[5] * ly + e[9] * lz,
              vz: e[2] * lx + e[6] * ly + e[10] * lz,
              state: FLYING,
              age: 0,
              floor: heightAt(X, Z),
            });
          }
        } else if (p.state === FLYING) {
          const keep = Math.exp(-h / kind.drag);
          p.vx *= keep;
          p.vz *= keep;
          p.vy = (p.vy - gravity * h) * keep;
          p.x += p.vx * h;
          p.y += p.vy * h;
          p.z += p.vz * h;
          p.a += p.spin * h * 0.4;
          p.b += p.spin * h;
          if (p.y < p.floor + 0.3 * p.size) {
            p.floor = heightAt(p.x, p.z);
            if (p.y < p.floor + 0.3 * p.size) {
              p.y = p.floor + 0.3 * p.size;
              if (-p.vy * kind.bounce > 0.12) {
                p.vy *= -kind.bounce;
                p.vx *= 0.6;
                p.vz *= 0.6;
              } else {
                p.state = LYING;
                p.age = 0;
              }
            }
          }
        }
      }
    }
    // One 4 x 4 matrix per piece, in the world.
    function pose(e, shown) {
      let n = 0;
      for (const p of grains) {
        const here = p.state === HELD || p.state === LOOSE,
          s = p.size * shown * (p.state === LYING ? 1 - clamp((p.age - 3.5) / 1.5) : 1);
        if (s < 1e-4) continue;
        const ca = Math.cos(p.a),
          sa = Math.sin(p.a),
          cb = Math.cos(p.b),
          sb = Math.sin(p.b),
          l = s * p.long,
          f = s * p.flat;
        // Turned about the upright by a, about its own length by b; columns of the matrix.
        const c = [
          [ca * l, 0, -sa * l],
          [sa * sb * f, cb * f, ca * sb * f],
          [sa * cb * s, -sb * s, ca * cb * s],
        ];
        const o = n++ * 16;
        for (let k = 0; k < 3; k++) {
          const [x, y, z] = c[k];
          for (let r = 0; r < 3; r++)
            matrices[o + k * 4 + r] = here ? e[r] * x + e[4 + r] * y + e[8 + r] * z : c[k][r];
          matrices[o + k * 4 + 3] = 0;
        }
        for (let r = 0; r < 3; r++)
          matrices[o + 12 + r] = here
            ? e[r] * p.x + e[4 + r] * p.y + e[8 + r] * p.z + e[12 + r]
            : [p.x, p.y, p.z][r];
        matrices[o + 15] = 1;
      }
      return n;
    }
    return {
      count,
      matrices,
      clear() {
        clock = told = -1;
        grains.length = due.length = alive = 0;
      },
      // shut: seconds since the ramp started to come in, null while it does not move; plates: { count, step }
      // of the slides; theta: turn of the hinge; world: its matrix; carried: a rover has come back over it.
      // Returns how many pieces to draw and the gusts that open in this step.
      step(dt, { shut, plates, theta, world, carried }) {
        if (shut !== null && (told < 0 || shut < told - 0.05)) {
          // A page opened in the middle of it starts with a clean ramp.
          if (shut < 0.45) begin(plates, carried);
          clock = shut;
        }
        if (shut === null) told = -1;
        else told = shut;
        const puffs = [];
        if (clock < 0) return { shown: 0, puffs };
        let left = clamp(dt, 0, 0.12);
        const to = shut !== null ? shut : clock + left;
        while (left > 1e-5) {
          const h = Math.min(left, 1 / 90);
          left -= h;
          clock = to - left;
          move(h, theta, plates, world);
        }
        while (due.length && clock >= due[0]) puffs.push(due.shift());
        if (clock > PUFFS[2] + OPEN + 9) this.clear();
        alive = grains.length ? pose(world, clamp(clock / 0.12)) : 0;
        return { shown: alive, puffs };
      },
      // For tests: how many pieces are held, sliding, in the air, on the ground.
      census: () => [HELD, LOOSE, FLYING, LYING].map((s) => grains.filter((p) => p.state === s).length),
    };
  }
  globalThis.BTKBayPurge = Object.freeze({ create, PUFFS, OPEN, KINDS });
})();
