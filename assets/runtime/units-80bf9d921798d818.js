/*
 * 행성 운용체의 공용 모델
 *
 * TR-R01 탐사차, TR-Q1~Q4 착륙선, H-01 승무원 왕복선, TR-T1 이송 단계,
 * TR-W01·W02 승무원 차량, PORTER 운반차, CRADLE 하역대의 형태를 한곳에서 만듭니다.
 * 행성 1~4, 우주 비행, 도착, 정착, 엔딩과 관측·항해 작품이 모두 이 파일을 읽습니다.
 *
 * 부르는 법
 *   const units = createPlanetaryUnits(THREE 클래스 묶음, {
 *     tier,            "high" | "mid" | "low": 분할 수
 *     flightMaterial, h1Tune,  페이지의 기체 재질 함수. 있으면 모든 표면을 이 함수로 만듭니다.
 *     tyre(반지름, 칸 수),      니티놀 그물 바퀴 재질
 *     finish(name),    특정 표면만 바꿀 때 쓰는 재질. 이름은 white, ti, dark, black, glass, cell, bright, olive, bell,
 *                      brass, indicator, lamp, beacon, tyre, cleat. 돌려주지 않은 이름은 위 규칙을 따릅니다.
 *     markingBatch,    페이지의 표기 인쇄 함수 (없으면 표기를 생략)
 *     instancing,      false면 InstancedMesh를 쓰지 않습니다.
 *   })
 *   units.rover(), units.lander(), units.ferry() ... 는 { group, 움직이는 부분 }을 돌려줍니다.
 *
 * 형태의 규칙: 흰 외피 = 압력·온도를 지키는 부분, 티타늄 = 하중을 받거나 땅에 닿는 부분,
 *             검은 면 = 분사열·센서·관절, 올리브 덮개 = 액체수소 (TR-T1만).
 * 자세 제어 분사구는 TR-Q와 TR-T1에서 네 개의 회전식(반으로 나뉜 공), H-01에서 고정식입니다.
 * 치수, 바퀴·다리·주 엔진·출입구의 위치는 이전 모델과 같습니다. 도킹 고리는 축과 지름이 같고, 맞닿는 면이 4.4 m에 있습니다.
 */
"use strict";
globalThis.createPlanetaryUnits = function createPlanetaryUnits(THREE, host = {}) {
  const {
    Group,
    Mesh,
    InstancedMesh,
    BufferGeometry,
    BufferAttribute,
    Vector3,
    Quaternion,
    Matrix4,
    MeshStandardMaterial,
    DataTexture,
  } = THREE;
  const TIER = host.tier ?? "mid";
  const instancing = host.instancing !== false && !!InstancedMesh;
  const made = {};
  const finish = (name, build) => (made[name] ??= host.finish?.(name) ?? build());
  // ---- modelling kit for the unit redesign (three.js classes come from the runtime scope) ----
  const V3 = (x, y, z) => new Vector3(x, y, z);
  const SEG = { high: 1, mid: 0.7, low: 0.45 }[TIER];
  const seg = (n, min = 6) => Math.max(min, Math.round((n * SEG) / 2) * 2);
  // Triangle soup -> geometry. Faces meeting under `angle` share an area-weighted normal,
  // so a small bevel shades as a soft edge and the large faces stay flat.
  function crease(tris, angle = 50, caps = 0) {
    // the last `caps` triangles close an end
    const lim = Math.cos((angle * Math.PI) / 180),
      all = tris.length / 9;
    let n = 0;
    const pos = new Float32Array(all * 9),
      fn = new Float32Array(all * 3),
      area = new Float32Array(all);
    for (let i = 0; i < all; i++) {
      const o = i * 9,
        ax = tris[o + 3] - tris[o],
        ay = tris[o + 4] - tris[o + 1],
        az = tris[o + 5] - tris[o + 2],
        bx = tris[o + 6] - tris[o],
        by = tris[o + 7] - tris[o + 1],
        bz = tris[o + 8] - tris[o + 2],
        x = ay * bz - az * by,
        y = az * bx - ax * bz,
        z = ax * by - ay * bx,
        l = Math.hypot(x, y, z);
      if (l < 1e-10) continue;
      for (let k = 0; k < 9; k++) pos[n * 9 + k] = tris[o + k];
      fn[n * 3] = x / l;
      fn[n * 3 + 1] = y / l;
      fn[n * 3 + 2] = z / l;
      area[n++] = i < all - caps ? l : l * 1e3; // an end face stays flat, its bevel takes up the turn
    }
    // corners at the same place (0.2 mm grid) form one chain in a hash table
    const corners = n * 3,
      size = 1 << Math.ceil(Math.log2(corners * 2 + 2)),
      head = new Int32Array(size).fill(-1),
      next = new Int32Array(corners),
      slot = new Int32Array(corners),
      q = new Int32Array(corners * 3);
    for (let c = 0; c < corners; c++) {
      const x = (q[c * 3] = Math.round(pos[c * 3] * 5e3)),
        y = (q[c * 3 + 1] = Math.round(pos[c * 3 + 1] * 5e3)),
        z = (q[c * 3 + 2] = Math.round(pos[c * 3 + 2] * 5e3));
      let h =
        (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
      for (; head[h] >= 0; h = (h + 1) & (size - 1)) {
        const e = head[h] * 3;
        if (q[e] === x && q[e + 1] === y && q[e + 2] === z) break;
      }
      next[c] = head[h];
      head[h] = c;
      slot[c] = h;
    }
    const nor = new Float32Array(n * 9);
    for (let c = 0; c < corners; c++) {
      const i = Math.floor(c / 3) * 3;
      let x = 0,
        y = 0,
        z = 0;
      for (let e = head[slot[c]]; e >= 0; e = next[e]) {
        const f = Math.floor(e / 3),
          k = f * 3;
        if (fn[i] * fn[k] + fn[i + 1] * fn[k + 1] + fn[i + 2] * fn[k + 2] > lim) {
          x += fn[k] * area[f];
          y += fn[k + 1] * area[f];
          z += fn[k + 2] * area[f];
        }
      }
      const l = Math.hypot(x, y, z) || 1;
      nor[c * 3] = x / l;
      nor[c * 3 + 1] = y / l;
      nor[c * 3 + 2] = z / l;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos.subarray(0, n * 9), 3));
    g.setAttribute("normal", new BufferAttribute(nor, 3));
    return g;
  }
  // Turn the soup inside out when its signed volume is negative (closed bodies only).
  function outward(t) {
    let v = 0;
    for (let i = 0; i < t.length; i += 9)
      v +=
        t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) +
        t[i + 1] * (t[i + 5] * t[i + 6] - t[i + 3] * t[i + 8]) +
        t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6]);
    if (v < 0)
      for (let i = 0; i < t.length; i += 9)
        for (let c = 0; c < 3; c++) {
          const k = t[i + 3 + c];
          t[i + 3 + c] = t[i + 6 + c];
          t[i + 6 + c] = k;
        }
    return t;
  }
  // Skin through equal-length rings of points. Rings run counter-clockwise seen from the loft's end.
  function loft(rings, { closed = true, cap0 = true, cap1 = true, angle = 50, flip = false } = {}) {
    const t = [],
      n = rings[0].length;
    const push = (a, b, c) => {
      if (flip) [b, c] = [c, b];
      t.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    };
    for (let r = 1; r < rings.length; r++)
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = rings[r - 1][i],
          b = rings[r - 1][(i + 1) % n],
          c = rings[r][i],
          d = rings[r][(i + 1) % n];
        // split along the shorter diagonal, which keeps twisted quads calm
        if (a.distanceToSquared(d) <= b.distanceToSquared(c)) {
          push(a, b, d);
          push(a, d, c);
        } else {
          push(a, b, c);
          push(b, d, c);
        }
      }
    const cap = (ring, back) => {
      const m = V3(0, 0, 0);
      ring.forEach((p) => m.add(p));
      m.multiplyScalar(1 / ring.length);
      for (let i = 0; i < n; i++) {
        const a = ring[i],
          b = ring[(i + 1) % n];
        back ? push(m, b, a) : push(m, a, b);
      }
    };
    if (cap0) cap(rings[0], true);
    if (cap1) cap(rings.at(-1), false);
    return crease(
      closed && cap0 && cap1 ? outward(t) : t,
      angle,
      ((cap0 ? 1 : 0) + (cap1 ? 1 : 0)) * n,
    );
  }
  // 2D polygon with each corner replaced by a small bevel (n points on a quadratic curve)
  function bevel2(pts, c, n = 2) {
    const out = [],
      N = pts.length;
    for (let i = 0; i < N; i++) {
      const p = pts[i],
        a = pts[(i + N - 1) % N],
        b = pts[(i + 1) % N],
        r = Array.isArray(c) ? c[i] : (p[2] ?? c);
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1,
        lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
      const s = [
          p[0] + ((a[0] - p[0]) * Math.min(r, la * 0.49)) / la,
          p[1] + ((a[1] - p[1]) * Math.min(r, la * 0.49)) / la,
        ],
        e = [
          p[0] + ((b[0] - p[0]) * Math.min(r, lb * 0.49)) / lb,
          p[1] + ((b[1] - p[1]) * Math.min(r, lb * 0.49)) / lb,
        ];
      for (let k = 0; k < n; k++) {
        const u = n === 1 ? 0.5 : k / (n - 1),
          v = 1 - u;
        out.push([
          v * v * s[0] + 2 * u * v * p[0] + u * u * e[0],
          v * v * s[1] + 2 * u * v * p[1] + u * u * e[1],
        ]);
      }
    }
    return out;
  }
  const rect2 = (w, h) => [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ];
  const shrink2 = (pts, k) => {
    // move every point inwards by k (convex outlines around their centre)
    let cx = 0,
      cy = 0;
    for (const p of pts) {
      cx += p[0];
      cy += p[1];
    }
    cx /= pts.length;
    cy /= pts.length;
    let w = 0,
      h = 0;
    for (const p of pts) {
      w = Math.max(w, Math.abs(p[0] - cx));
      h = Math.max(h, Math.abs(p[1] - cy));
    }
    return pts.map((p) => [
      cx + (p[0] - cx) * Math.max(0, 1 - k / w),
      cy + (p[1] - cy) * Math.max(0, 1 - k / h),
    ]);
  };
  // Extruded outline (x,y) along z from z0 to z1, bevelled at both ends.
  // The bevel never takes more than 45 % of the depth from either end: beyond half, a thin plate turns inside out.
  function prism(
    pts,
    z0,
    z1,
    { c = 0.01, corner = c, n = TIER === "low" ? 2 : 3, angle = 50 } = {},
  ) {
    c = Math.min(c, Math.abs(z1 - z0) * 0.45);
    const ring = bevel2(pts, corner, n),
      area = ring.reduce((s, p, i) => {
        const q = ring[(i + 1) % ring.length];
        return s + p[0] * q[1] - q[0] * p[1];
      }, 0);
    const at = (k, z) => shrink2(ring, k).map((p) => V3(p[0], p[1], z));
    const rings =
      c > 0 ? [at(c, z0), at(0, z0 + c), at(0, z1 - c), at(c, z1)] : [at(0, z0), at(0, z1)];
    return loft(rings, { angle, flip: area < 0 });
  }
  const xform = (g, { p = [0, 0, 0], r = [0, 0, 0], s = 1, order = "XYZ" } = {}) => {
    const o = new Group();
    o.position.set(...p);
    o.rotation.set(...r, order);
    Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s);
    o.updateMatrix();
    return g.applyMatrix4(o.matrix);
  };
  const block = (w, h, d, p = [0, 0, 0], r = [0, 0, 0], c = Math.min(w, h, d) * 0.12) =>
    xform(prism(rect2(w, h), -d / 2, d / 2, { c, corner: c, n: 2 }), { p, r });
  const box0 = (w, h, d, p = [0, 0, 0], r = [0, 0, 0]) => {
    // plain box, 12 triangles
    const c = (i) => [i & 1 ? w / 2 : -w / 2, i & 2 ? h / 2 : -h / 2, i & 4 ? d / 2 : -d / 2],
      t = [];
    for (const [a, b, e, f] of [
      [1, 3, 7, 5],
      [0, 4, 6, 2],
      [2, 6, 7, 3],
      [0, 1, 5, 4],
      [4, 5, 7, 6],
      [0, 2, 3, 1],
    ])
      t.push(...c(a), ...c(b), ...c(e), ...c(a), ...c(e), ...c(f));
    return xform(crease(t, 20), { p, r });
  };
  // Flat band laid on a surface: 2 triangles per step. nrm(point) gives the surface normal.
  function ribbon(pts, w, nrm) {
    const t = [],
      L = [],
      Rr = [];
    pts.forEach((p, i) => {
      const d = pts[Math.min(i + 1, pts.length - 1)]
          .clone()
          .sub(pts[Math.max(i - 1, 0)])
          .normalize(),
        s = d
          .cross(nrm(p))
          .normalize()
          .multiplyScalar(w / 2);
      L.push(p.clone().add(s));
      Rr.push(p.clone().sub(s));
    });
    for (let i = 1; i < pts.length; i++)
      for (const v of [L[i - 1], Rr[i - 1], Rr[i], L[i - 1], Rr[i], L[i]]) t.push(v.x, v.y, v.z);
    const a = V3(t[3] - t[0], t[4] - t[1], t[5] - t[2]).cross(
      V3(t[6] - t[0], t[7] - t[1], t[8] - t[2]),
    );
    if (a.dot(nrm(pts[0])) < 0)
      for (let i = 0; i < t.length; i += 9)
        for (let c = 0; c < 3; c++) {
          const k = t[i + 3 + c];
          t[i + 3 + c] = t[i + 6 + c];
          t[i + 6 + c] = k;
        }
    return crease(t, 40);
  }
  // Surface of revolution about y. profile: [[radius, y], ...] listed so that the outside is on the left going up.
  function turn(profile, n = 24, { angle = 40, a0 = 0, a1 = Math.PI * 2, open = false } = {}) {
    n = seg(n, 8);
    const full = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6,
      t = [],
      q = (r, y, a) => [r * Math.cos(a), y, r * Math.sin(a)];
    for (let k = 1; k < profile.length; k++) {
      const [r0, y0] = profile[k - 1],
        [r1, y1] = profile[k];
      if (r0 < 1e-6 && r1 < 1e-6) continue;
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n,
          b = a0 + ((a1 - a0) * (i + 1)) / n;
        const A = q(r0, y0, a),
          B = q(r0, y0, b),
          C = q(r1, y1, a),
          D = q(r1, y1, b);
        if (r0 > 1e-6) t.push(...A, ...C, ...B);
        if (r1 > 1e-6) t.push(...B, ...C, ...D);
      }
    }
    return crease(open ? t : outward(t), angle);
  }
  const disc = (r, h, n = 20, c = Math.min(r, h) * 0.15) =>
    turn(
      [
        [0, -h / 2],
        [r - c, -h / 2],
        [r, -h / 2 + c],
        [r, h / 2 - c],
        [r - c, h / 2],
        [0, h / 2],
      ],
      n,
    );
  const AX = { x: [0, 0, -Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };
  const drum = (r, h, axis, p, n = 20, c) => xform(disc(r, h, n, c), { r: AX[axis], p });
  // place geometry built along +y between two points
  function along(g, a, b, roll = null) {
    const d = b.clone().sub(a),
      q = new Quaternion().setFromUnitVectors(V3(0, 1, 0), d.clone().normalize());
    if (roll) {
      // turn the local x axis towards `roll`
      const x = V3(1, 0, 0).applyQuaternion(q),
        y = d.clone().normalize(),
        want = roll.clone().addScaledVector(y, -roll.dot(y)).normalize();
      const ang = Math.atan2(x.clone().cross(want).dot(y), x.dot(want));
      q.premultiply(new Quaternion().setFromAxisAngle(y, ang));
    }
    return g.applyMatrix4(new Matrix4().compose(a.clone(), q, V3(1, 1, 1)));
  }
  const rod = (a, b, r0, r1 = r0, n = 10) =>
    along(
      turn(
        [
          [0, 0],
          [r0, 0],
          [r1, a.distanceTo(b)],
          [0, a.distanceTo(b)],
        ],
        n,
      ),
      a,
      b,
    );
  // Tapered, bevelled blade between two points: [width, thickness] at each end; `x` = direction of the width
  const blade = (a, b, A, B, x, c = 0.2) => {
    const L = a.distanceTo(b),
      ring = (s, y, k) =>
        shrink2(bevel2(rect2(...s), Math.min(...s) * c, 2), k).map((p) => V3(p[0], y, -p[1]));
    const e = Math.min(...A, ...B) * c * 0.8;
    return along(
      loft([ring(A, 0, e), ring(A, e, 0), ring(B, L - e, 0), ring(B, L, e)], { flip: false }),
      a,
      b,
      x,
    );
  };
  // Pipe through points with filleted corners.
  function pipe(pts, r, { fillet = r * 4, n = 8, bend = 4 } = {}) {
    n = seg(n, 5);
    bend = TIER === "low" ? 2 : bend;
    const path = [];
    pts.forEach((p, i) => {
      if (i === 0 || i === pts.length - 1) return path.push(p.clone());
      const a = pts[i - 1],
        b = pts[i + 1],
        f = Math.min(fillet, p.distanceTo(a) * 0.45, p.distanceTo(b) * 0.45);
      const s = p.clone().add(a.clone().sub(p).setLength(f)),
        e = p.clone().add(b.clone().sub(p).setLength(f));
      for (let k = 0; k <= bend; k++) {
        const u = k / bend,
          v = 1 - u;
        path.push(
          s
            .clone()
            .multiplyScalar(v * v)
            .addScaledVector(p, 2 * u * v)
            .addScaledVector(e, u * u),
        );
      }
    });
    const rings = [],
      tan = (i) =>
        path[Math.min(i + 1, path.length - 1)]
          .clone()
          .sub(path[Math.max(i - 1, 0)])
          .normalize();
    let nrm = V3(0, 1, 0),
      t0 = tan(0);
    if (Math.abs(t0.y) > 0.9) nrm = V3(1, 0, 0);
    for (let i = 0; i < path.length; i++) {
      const t = tan(i);
      nrm = nrm.addScaledVector(t, -nrm.dot(t)).normalize();
      const b = t.clone().cross(nrm);
      rings.push(
        Array.from({ length: n }, (_, k) => {
          const a = (k * 2 * Math.PI) / n;
          return path[i]
            .clone()
            .addScaledVector(nrm, r * Math.cos(a))
            .addScaledVector(b, r * Math.sin(a));
        }),
      );
    }
    return loft(rings, { angle: 60 });
  }
  const mirrorX = (g) => {
    // mirrored copy with corrected winding
    g = g.clone();
    const p = g.attributes.position.array,
      n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      p[i] = -p[i];
      n[i] = -n[i];
    }
    for (const a of [p, n])
      for (let i = 0; i < a.length; i += 9)
        for (let c = 0; c < 3; c++) {
          const t = a[i + 3 + c];
          a[i + 3 + c] = a[i + 6 + c];
          a[i + 6 + c] = t;
        }
    return g;
  };
  const both = (g) => [g, mirrorX(g)];
  function join(list) {
    list = list
      .flat(9)
      .filter(Boolean)
      .map((g) => (g.index ? g.toNonIndexed() : g));
    const n = list.reduce((s, g) => s + g.attributes.position.array.length, 0),
      p = new Float32Array(n),
      m = new Float32Array(n);
    let o = 0;
    for (const g of list) {
      p.set(g.attributes.position.array, o);
      m.set(g.attributes.normal.array, o);
      o += g.attributes.position.array.length;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    g.setAttribute("normal", new BufferAttribute(m, 3));
    return g;
  }
  // ---- finishes. A page may hand in its own material for any of these names, or its flightMaterial
  // and h1Tune functions, which then draw every surface below; plain materials are the last resort ----
  const FIN = Object.defineProperties(
    {},
    Object.fromEntries(
      Object.entries({
        white: {
          flight: [[0.7, 0.7, 0.7], "ceramic", "white"],
          plain: { color: 0xd9d9d9, roughness: 0.7, metalness: 0.03 },
          set: { shadowSide: 1 },
        },
        ti: {
          flight: [[0.42, 0.405, 0.385], "metal", "titanium", "titanium"],
          plain: { color: 0xaca9a5, roughness: 0.62, metalness: 0.62 },
        },
        dark: {
          flight: [[0.062, 0.062, 0.064], "graphite", "cmc", "cmc"],
          plain: { color: 0x474748, roughness: 0.9, metalness: 0.05 },
        },
        black: {
          flight: [[0.026, 0.026, 0.028], "graphite", "thermal"],
          plain: { color: 0x2c2c2e, roughness: 0.9, metalness: 0.04 },
        },
        glass: {
          flight: [[0.008, 0.016, 0.024], "glass"],
          plain: { color: 0x182229, roughness: 0.18, metalness: 0 },
        },
        bright: {
          flight: [[0.52, 0.51, 0.5], "metal", "titanium", "titanium"],
          plain: { color: 0xbfbdbb, roughness: 0.42, metalness: 0.8 },
          set: { roughness: 0.42, metalness: 0.8 },
        },
        olive: {
          flight: [[0.27, 0.262, 0.2], "ceramic", "aerogel", "aerogel"],
          plain: { color: 0x8f8d7c, roughness: 0.95, metalness: 0 },
        },
        bell: {
          flight: [[0.2, 0.19, 0.185], "metal", "titanium", "titanium"],
          plain: { color: 0x7b7876, roughness: 0.62, metalness: 0.62 },
        },
        brass: {
          flight: [[0.42, 0.33, 0.18], "metal", "titanium", "titanium"],
          plain: { color: 0xada075, roughness: 0.5, metalness: 0.75 },
        },
        indicator: {
          plain: { color: 0x48514f, emissive: 0xadceac, emissiveIntensity: 0.9, roughness: 0.4 },
        },
        lamp: {
          plain: { color: 0xc9cdcb, roughness: 0.35, emissive: 0xd8dcd6, emissiveIntensity: 0.25 },
        },
        beacon: {
          plain: { color: 0x8a5a22, roughness: 0.3, emissive: 0xffb23c, emissiveIntensity: 0.06 },
        },
        tyre: { plain: { color: 0xc0bfbb, roughness: 0.55, metalness: 0.7, side: 2 } },
      }).map(([name, recipe]) => [
        name,
        { get: () => finish(name, () => surface(recipe, "unit-" + name)) },
      ]),
    ),
  );
  function surface({ flight, plain, set }, name) {
    let m;
    if (flight && host.flightMaterial) {
      const [rgb, coating, profile, tune] = flight;
      m = host.flightMaterial(rgb, coating, TIER, profile);
      if (tune && host.h1Tune) m = host.h1Tune(m, tune);
    } else m = new MeshStandardMaterial(plain);
    return Object.assign(m, set, { name });
  }
  Object.defineProperty(FIN, "cell", { get: () => finish("cell", solarMaterial) });
  // woven tyre: a page draws the weave for the wheel's radius and cell count
  const tyreFinish = (radius, cells) =>
    finish("tyre-" + radius, () => host.tyre?.(radius, cells) ?? FIN.tyre);
  // the lugs share the tyre's motion under load, so a page may give them their own material
  Object.defineProperty(FIN, "cleat", { get: () => finish("cleat", () => FIN.ti) });
  // One small tiling texture replaces the grid of thin boxes: cells, gaps and bus lines.
  function solarMaterial() {
    const S = { high: 128, mid: 64, low: 32 }[TIER],
      d = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x + 0.5) / S,
          v = (y + 0.5) / S,
          gap = Math.min(u, 1 - u, v, 1 - v) < 0.022,
          bus = Math.abs(u - 0.33) < 0.012 || Math.abs(u - 0.67) < 0.012;
        const corner = Math.min(u, 1 - u) + Math.min(v, 1 - v) < 0.09;
        const c = gap || corner ? [92, 95, 100] : bus ? [70, 78, 92] : [22, 32, 52];
        d.set([...c, 255], (y * S + x) * 4);
      }
    const t = new DataTexture(d, S, S);
    t.wrapS = t.wrapT = 1000;
    t.magFilter = 1006;
    t.minFilter = 1008;
    t.generateMipmaps = true;
    t.colorSpace = "srgb";
    t.anisotropy = 8;
    t.needsUpdate = true;
    const m = new MeshStandardMaterial({
      map: t,
      color: 0xffffff,
      roughness: 0.36,
      metalness: 0.25,
      envMapIntensity: 0.8,
    });
    m.name = "unit-solar-cells";
    return m;
  }
  // Texture coordinates by the dominant face direction, 0.85 tiles per metre: same scale on every unit.
  function planarUV(g, scale = 0.85) {
    const p = g.attributes.position.array,
      n = g.attributes.normal.array,
      uv = new Float32Array((p.length / 3) * 2);
    for (let i = 0, k = 0; i < p.length; i += 3, k += 2) {
      const x = Math.abs(n[i]),
        y = Math.abs(n[i + 1]),
        z = Math.abs(n[i + 2]);
      uv[k] = (x > y && x > z ? p[i + 2] : p[i]) * scale;
      uv[k + 1] = (y > x && y > z ? p[i + 2] : p[i + 1]) * scale;
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    return g;
  }
  const shadowed = (m, name) => {
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  function mesh(parent, geos, mat, name) {
    const g = join([geos]);
    if (!g.attributes.position.count) return null;
    const m = shadowed(new Mesh(planarUV(g), mat), name);
    parent.add(m);
    return m;
  }
  // the same part at several fixed places
  function instanced(parent, geos, mat, name, matrices) {
    if (!instancing) {
      const g = join([geos]);
      return mesh(
        parent,
        matrices.map((m) => g.clone().applyMatrix4(m)),
        mat,
        name,
      );
    }
    const m = shadowed(new InstancedMesh(planarUV(join([geos])), mat, matrices.length), name);
    matrices.forEach((x, i) => m.setMatrixAt(i, x));
    m.frustumCulled = false;
    parent.add(m);
    return m;
  }
  // the same part at several places that move: set(index, matrix)
  function movable(parent, geos, mat, name, count) {
    const g = planarUV(join([geos]));
    if (!instancing) {
      const list = range(count, () => {
        const m = shadowed(new Mesh(g, mat), name);
        parent.add(m);
        return m;
      });
      return {
        set: (i, x) => x.decompose(list[i].position, list[i].quaternion, list[i].scale),
        meshes: list,
      };
    }
    const m = shadowed(new InstancedMesh(g, mat, count), name);
    m.frustumCulled = false;
    parent.add(m);
    return {
      set: (i, x) => {
        m.setMatrixAt(i, x);
        m.instanceMatrix.needsUpdate = true;
      },
      meshes: [m],
    };
  }
  // movable parts of wheels: the left ones are mirror images of the right ones, so that treads, spokes and
  // motors match across the vehicle. sides: 1 (right) or -1 (left) for every index.
  function mirroredWheels(parent, geos, mat, name, sides) {
    const right = [geos].flat(Infinity),
      order = sides.map((s, i) => sides.slice(0, i).filter((q) => q === s).length);
    const parts = Object.fromEntries(
      [-1, 1].map((s) => [
        s,
        movable(
          parent,
          s > 0 ? right : right.map(mirrorX),
          mat,
          name,
          sides.filter((q) => q === s).length,
        ),
      ]),
    );
    return {
      set: (i, x) => parts[sides[i]].set(order[i], x),
      meshes: [...parts[-1].meshes, ...parts[1].meshes],
    };
  }
  // matrix whose +y runs along `dir` from `at`, stretched by `k`; +x turns towards `side`
  function linkMatrix(at, dir, side, k = 1, out = new Matrix4()) {
    const y = linkMatrix.y.copy(dir).normalize(),
      x = linkMatrix.x.copy(side).addScaledVector(y, -side.dot(y)).normalize(),
      z = linkMatrix.z.copy(x).cross(y);
    return out.makeBasis(x, linkMatrix.t.copy(y).multiplyScalar(k), z).setPosition(at);
  }
  linkMatrix.x = V3(0, 0, 0);
  linkMatrix.y = V3(0, 0, 0);
  linkMatrix.z = V3(0, 0, 0);
  linkMatrix.t = V3(0, 0, 0);
  function stencil(parent, list) {
    // [text, target mesh, centre, right, up, width, height, offset]
    if (!host.markingBatch) return [];
    const batch = host.markingBatch(parent, TIER);
    for (const [text, target, centre, right, up, w, h, offset] of list)
      batch.project(text, [target], centre, right, up, w, h, true, offset);
    return [batch.finish() ?? []].flat();
  }
  // parts of one body, gathered by finish and written out as one mesh each
  const FINISHES = ["white", "ti", "dark", "black", "glass", "bright", "bell", "lamp"];
  const partList = () => Object.fromEntries(FINISHES.map((k) => [k, []]));
  const writeParts = (parent, parts, name) =>
    FINISHES.map((k) =>
      parts[k].length ? mesh(parent, parts[k], FIN[k], name + "-" + k) : null,
    ).filter(Boolean);
  // Open sheet through rings of points; `out(p)` tells which way the visible face looks.
  function sheet(rings, out, angle = 35) {
    const t = [];
    for (let r = 1; r < rings.length; r++)
      for (let i = 1; i < rings[r].length; i++) {
        const [a, b, c, d] = [rings[r - 1][i - 1], rings[r - 1][i], rings[r][i - 1], rings[r][i]];
        for (const v of [a, b, d, a, d, c]) t.push(v.x, v.y, v.z);
      }
    let s = 0;
    for (let i = 0; i < t.length; i += 9) {
      const a = V3(t[i + 3] - t[i], t[i + 4] - t[i + 1], t[i + 5] - t[i + 2]).cross(
        V3(t[i + 6] - t[i], t[i + 7] - t[i + 1], t[i + 8] - t[i + 2]),
      );
      s += a.dot(out(V3(t[i], t[i + 1], t[i + 2])));
    }
    if (s < 0)
      for (let i = 0; i < t.length; i += 9)
        for (let c = 0; c < 3; c++) {
          const k = t[i + 3 + c];
          t[i + 3 + c] = t[i + 6 + c];
          t[i + 6 + c] = k;
        }
    return crease(t, angle);
  }
  const lerp = (a, b, u) => a + (b - a) * u;
  // plain tapered bar, 12 triangles: for parts seen small and many times
  const bar = (a, b, A, B, x) => {
    const L = a.distanceTo(b),
      r = (s, y) => rect2(...s).map((p) => V3(p[0], y, -p[1])),
      t = [];
    const q = [r(A, 0), r(B, L)];
    const g = loft(q, { angle: 20 });
    void t;
    return along(g, a, b, x);
  };
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i, n > 1 ? i / (n - 1) : 0));
  const turnZ = (profile, n, o) => xform(turn(profile, n, o), { r: [Math.PI / 2, 0, 0] }); // profile [radius, z]
  // ---- TR-R01 / TR-R02 ------------------------------------------------------------------------
  // White warm box (electronics, batteries, sample store) carried between two titanium side rails.
  // Six wishbones hang from a keel beam under the belly; the damper of each leans on the rail.
  const RV = { track: 0.69, axle: [-0.98, 0, 0.98], hubY: -0.28, R: 0.29, W: 0.285 };
  function roverWheel() {
    const R = RV.R,
      W = RV.W,
      n = 40;
    // open-weave NiTi carcass: same crown radius and width as today
    const tyre = turn(
      [
        [0.185, -0.128],
        [0.215, -0.146],
        [0.243, -0.15],
        [0.259, -0.136],
        [0.264, -0.105],
        [0.264, 0.105],
        [0.259, 0.136],
        [0.243, 0.15],
        [0.215, 0.146],
        [0.185, 0.128],
      ],
      n,
      { angle: 60, open: true },
    );
    xform(tyre, { r: AX.x });
    const cleats = [],
      k = 20;
    for (let i = 0; i < k; i++)
      for (const s of [-1, 1]) {
        const g = prism(
          [
            [-0.0095, 0.262],
            [0.0095, 0.262],
            [0.0065, 0.29],
            [-0.0065, 0.29],
          ],
          0.004,
          0.128,
          { c: TIER === "low" ? 0 : 0.003, corner: 0.002, n: 1 },
        );
        // each bar runs from the centre line outwards and backwards: the same chevron as the ground track
        const p = g.attributes.position.array,
          m = g.attributes.normal.array;
        for (let j = 0; j < p.length; j += 3) {
          const a = (p[j + 2] / R) * 0.62;
          const c = Math.cos(a),
            q = Math.sin(a);
          const x = p[j],
            y = p[j + 1] - Math.max(0, p[j + 2] - 0.09) ** 2 * 11,
            nx = m[j],
            ny = m[j + 1];
          p[j] = x * c - y * q;
          p[j + 1] = x * q + y * c;
          m[j] = nx * c - ny * q;
          m[j + 1] = nx * q + ny * c;
        }
        xform(g, { r: [0, 0, (i * 2 * Math.PI) / k] });
        xform(g, { r: [0, Math.PI / 2, 0] });
        cleats.push(s > 0 ? g : mirrorX(g));
      }
    // rim: two bead rings joined by a coned disc with six windows
    const rim = [
      turn(
        [
          [0.17, 0.088],
          [0.192, 0.128],
          [0.2, 0.13],
          [0.2, 0.118],
          [0.184, 0.084],
        ],
        n,
        { angle: 45 },
      ),
      turn(
        [
          [0.17, -0.088],
          [0.192, -0.128],
          [0.2, -0.13],
          [0.2, -0.118],
          [0.184, -0.084],
        ],
        n,
        { angle: 45 },
      ),
      turn(
        [
          [0.17, -0.09],
          [0.183, -0.09],
          [0.183, 0.09],
          [0.17, 0.09],
          [0.17, -0.09],
        ],
        n,
      ),
    ];
    for (const g of rim) xform(g, { r: AX.x });
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3,
        u = V3(0, Math.cos(a), Math.sin(a)),
        v = V3(0, -Math.sin(a), Math.cos(a));
      rim.push(
        blade(
          V3(0.072, 0, 0).addScaledVector(u, 0.05),
          V3(0.03, 0, 0).addScaledVector(u, 0.176),
          [0.075, 0.03],
          [0.052, 0.022],
          v,
          0.25,
        ),
      );
    }
    const hub = [
      xform(
        turn(
          [
            [0, 0.112],
            [0.036, 0.112],
            [0.052, 0.1],
            [0.07, 0.074],
            [0.076, 0.03],
            [0.076, -0.12],
            [0.066, -0.14],
            [0, -0.14],
          ],
          24,
        ),
        { r: AX.x },
      ),
    ];
    return { tyre, cleats, rim, hub };
  }
  // body stations: z, belly half width, belly y, side half width, deck half width, deck y
  function roverHull() {
    const st = [
      [-1.236, 0.4, -0.004, 0.44, 0.425, 0.098],
      [-1.222, 0.41, -0.022, 0.462, 0.438, 0.12],
      [-1.12, 0.41, -0.082, 0.497, 0.452, 0.172],
      [-1.09, 0.41, -0.09, 0.503, 0.454, 0.178],
      [-0.43, 0.41, -0.09, 0.512, 0.456, 0.184],
      [-0.39, 0.41, -0.09, 0.512, 0.456, 0.194],
      [-0.265, 0.41, -0.09, 0.512, 0.434, 0.378],
      [-0.225, 0.41, -0.09, 0.512, 0.43, 0.392],
      [0.98, 0.41, -0.09, 0.512, 0.43, 0.392],
      [1.02, 0.41, -0.085, 0.51, 0.432, 0.38],
      [1.13, 0.4, -0.02, 0.488, 0.442, 0.236],
      [1.142, 0.39, -0.004, 0.476, 0.436, 0.214],
    ];
    const n = 2;
    return loft(
      st.map(([z, b, yb, w, d, yd]) =>
        bevel2(
          [
            [-b, yb],
            [b, yb],
            [w, Math.max(yb + 0.03, -0.045)],
            [w, Math.min(0.052, yd - 0.03)],
            [d, yd],
            [-d, yd],
            [-w, Math.min(0.052, yd - 0.03)],
            [-w, Math.max(yb + 0.03, -0.045)],
          ],
          [0.018, 0.018, 0.012, 0.016, 0.022, 0.022, 0.016, 0.012],
          n,
        ).map((p) => V3(p[0], p[1], z)),
      ),
      { angle: 20 },
    );
  }
  // Returns the moving parts by name; the page drives them.
  function buildRover({ id = "TR-R01", lid = 0, wings = 1, mast = 1 } = {}) {
    const g = new Group(),
      body = new Group();
    g.name = id;
    body.name = "rover-chassis";
    g.add(body);
    const hull = mesh(body, roverHull(), FIN.white, "warm-box");
    const ti = [],
      dark = [],
      black = [],
      white = [],
      glass = [],
      louvres = [];
    // side rails: one forged beam per side, upswept at both ends where it closes on the hull
    const railZ = [
      [-1.175, 0.05, 0.04, 0.012],
      [-1.06, 0.092, 0.06, 0],
      [1.0, 0.092, 0.06, 0],
      [1.112, 0.05, 0.04, 0.022],
    ];
    ti.push(
      ...both(
        loft(
          railZ.map(([z, h, w, y]) =>
            bevel2(rect2(w, h), 0.014, 2).map((p) =>
              V3(0.509 + p[0] - (Math.abs(z) > 1.08 ? 0.02 : 0), p[1] + y - 0.002, z),
            ),
          ),
          { angle: 20 },
        ),
      ),
    );
    // keel beam and six pairs of wishbones
    ti.push(
      loft(
        [
          [-1.1, 0.05, 0.05],
          [-1.04, 0.11, 0.09],
          [1.04, 0.11, 0.09],
          [1.1, 0.05, 0.05],
        ].map(([z, w, h]) =>
          bevel2(rect2(w * 2, h), 0.016, 2).map((p) => V3(p[0], p[1] - 0.128, z)),
        ),
        { angle: 42 },
      ),
    );
    const suspension = roverSuspension(body);
    // nose: a single recess holds the hazard cameras and the lamps
    black.push(block(0.86, 0.058, 0.03, [0, 0.055, -1.226], [0.0, 0, 0], 0.01));
    for (const x of [-0.17, 0.17])
      glass.push(drum(0.0205, 0.012, "z", [x, 0.055, -1.243], 18, 0.003));
    for (const x of [-0.105, 0.105])
      glass.push(drum(0.012, 0.012, "z", [x, 0.055, -1.243], 14, 0.002));
    const lamp = [];
    for (const x of [-0.345, 0.345])
      lamp.push(block(0.128, 0.026, 0.01, [x, 0.055, -1.242], [0, 0, 0], 0.004));
    mesh(body, lamp, FIN.lamp, "headlamps");
    // skid plate under the chin, tied to the keel
    ti.push(
      loft(
        [
          [-1.206, -0.036, 0.012, 0.3],
          [-1.12, -0.089, 0.016, 0.33],
          [-1.08, -0.102, 0.02, 0.34],
          [-0.98, -0.112, 0.02, 0.2],
        ].map(([z, y, h, w]) =>
          bevel2(rect2(w * 2, h), 0.004, 1).map((p) => V3(p[0], y + p[1], z)),
        ),
        { angle: 42 },
      ),
    );
    // calibration target on the front deck (position fixed by the mission)
    ti.push(block(0.24, 0.02, 0.105, [0.22, 0.186, -1.01], [0, 0, 0], 0.004));
    const sw = [black, dark, white];
    [0, 1, 2].forEach((i) =>
      sw[i].push(
        block(0.062, 0.009, 0.072, [0.22 + (i - 1) * 0.072, 0.2005, -1.01], [0, 0, 0], 0.002),
      ),
    );
    // panel break lines: removable side covers, one per side, flush with 4 mm gaps
    // (drawn as shallow dark seams so that the shell stays one surface)
    const seam = (a, b, w = 0.003) =>
      blade(
        a,
        b,
        [w, 0.003],
        [w, 0.003],
        b
          .clone()
          .sub(a)
          .cross(V3(1, 0.24, 0))
          .normalize(),
        0.1,
      );
    const onSide = (y, z) => V3(0.512 - ((y - 0.052) / (0.392 - 0.052)) * 0.082 + 0.0004, y, z);
    const cover = [
      [0.092, -0.14],
      [0.092, 0.44],
      [0.35, 0.44],
      [0.35, -0.14],
    ];
    for (let i = 0; i < 4; i++) {
      const [y0, z0] = cover[i],
        [y1, z1] = cover[(i + 1) % 4];
      black.push(...both(seam(onSide(y0, z0), onSide(y1, z1))));
    }
    // sky-facing radiator on the sloping flank aft of the cover: mirrored louvres, no moving parts
    for (let i = 0; i < 5; i++) {
      const y = 0.125 + i * 0.045,
        c = onSide(y, 0.72);
      louvres.push(...both(block(0.008, 0.03, 0.4, [c.x + 0.004, y, 0.72], [0, 0, 0.52], 0.002)));
    }
    mesh(
      body,
      louvres,
      finish("louvre", () => FIN.white),
      "radiator-louvres",
    );
    // tail: umbilical port used on the turntable, with its door frame
    black.push(block(0.5, 0.085, 0.02, [0, 0.11, 1.138], [0, 0, 0], 0.008));
    for (const x of [-0.16, 0, 0.16]) ti.push(drum(0.026, 0.02, "z", [x, 0.11, 1.147], 14, 0.003));
    ti.push(...both(block(0.05, 0.06, 0.05, [0.36, 0.03, 1.128], [0, 0, 0], 0.01))); // tie-down eyes for the bay clamps
    // solar lid: hinge line, two stays, panel and its two side leaves
    const lidG = new Group();
    lidG.name = "solar-lid";
    lidG.position.set(0, 0.46, -0.284);
    lidG.rotation.x = -lid;
    body.add(lidG);
    const L = 1.164,
      Wp = 1.0;
    ti.push(
      ...both(
        blade(
          V3(0.33, 0.33, -0.235),
          V3(0.33, 0.475, -0.284),
          [0.07, 0.03],
          [0.05, 0.03],
          V3(0, 0, 1),
          0.25,
        ),
      ),
      drum(0.02, 0.74, "x", [0, 0.46, -0.284], 14, 0.003),
    );
    const lt = [
      prism(
        [
          [-Wp / 2, -0.012],
          [Wp / 2, -0.012],
          [Wp / 2, 0.014],
          [-Wp / 2, 0.014],
        ],
        0.02,
        L,
        { c: 0.004, corner: 0.006, n: 2 },
      ),
    ];
    lt.push(...both(block(0.045, 0.035, 0.09, [0.33, -0.012, 0.03], [0, 0, 0], 0.006)));
    // solar cells: [x0, x1, z0, z1, columns, rows] at one height, one texture tile per cell
    const cellMesh = (parent, y, list, name) => {
      const p = [],
        u = [],
        g = new BufferGeometry();
      for (const [x0, x1, z0, z1, nx, nz] of list) {
        p.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
        u.push(0, 0, 0, nz, nx, nz, 0, 0, nx, nz, nx, 0);
      }
      g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
      g.setAttribute(
        "normal",
        new BufferAttribute(
          new Float32Array(p.length).map((_, i) => (i % 3 === 1 ? 1 : 0)),
          3,
        ),
      );
      g.setAttribute("uv", new BufferAttribute(new Float32Array(u), 2));
      g.userData.finishUV = true;
      parent.add(shadowed(new Mesh(g, FIN.cell), name));
    };
    mesh(lidG, lt, FIN.ti, "lid-frame");
    cellMesh(
      lidG,
      0.0155,
      [-0.485, 0.006].flatMap((x) =>
        [
          [0.036, L / 2 + 0.004],
          [L / 2 + 0.016, L - 0.016],
        ].map(([z0, z1]) => [x, x + 0.479, z0, z1, 4, 5]),
      ),
      "lid-cells",
    );
    const leaves = [];
    for (const s of [-1, 1]) {
      // leaf folds over the lid when the wings are shut; its hinge axis lies in the plane where the two meet
      const leaf = new Group();
      leaf.name = "solar-leaf";
      leaf.userData.side = s;
      leaves.push(leaf);
      leaf.position.set(s * 0.507, 0.017, L * 0.51);
      leaf.rotation.z = s * (1 - wings) * Math.PI * 0.98;
      lidG.add(leaf);
      const x0 = s > 0 ? 0.004 : -0.155,
        x1 = x0 + 0.151;
      mesh(
        leaf,
        [
          prism(
            [
              [x0, -0.022],
              [x1, -0.022],
              [x1, -0.004],
              [x0, -0.004],
            ],
            -L * 0.485,
            L * 0.485,
            { c: 0.003, corner: 0.004, n: 1 },
          ),
          drum(0.009, 0.2, "z", [0, -0.003, -0.36], 10, 0.002),
          drum(0.009, 0.2, "z", [0, -0.003, 0.36], 10, 0.002),
        ],
        FIN.ti,
        "leaf-frame",
      );
      cellMesh(
        leaf,
        -0.0025,
        [[x0 + 0.012, x1 - 0.012, -L * 0.485 + 0.012, L * 0.485 - 0.012, 1, 9]],
        "leaf-cells",
      );
    }
    // mast: foot blade, hinge, upper blade, head
    const hy = 0.55,
      hz = -0.825;
    ti.push(
      loft(
        [
          [0.176, 0.12, 0.19, -0.8],
          [0.196, 0.12, 0.19, -0.8],
        ].map(([y, w, d, z]) => bevel2(rect2(w * 2, d), 0.03, 3).map((p) => V3(p[0], y, z + p[1]))),
        { angle: 42 },
      ),
    );
    white.push(
      loft(
        [
          [0.19, 0.17, 0.15, -0.792],
          [0.26, 0.128, 0.118, -0.802],
          [0.5, 0.104, 0.094, -0.824],
          [0.53, 0.1, 0.09, -0.825],
        ].map(([y, w, d, z]) => bevel2(rect2(w, d), 0.022, 3).map((p) => V3(p[0], y, z + p[1]))),
        { angle: 42 },
      ),
    );
    dark.push(drum(0.052, 0.13, "x", [0, hy, hz], 22, 0.008));
    const hinge = new Group();
    hinge.name = "survey-mast-hinge";
    hinge.position.set(0, hy, hz);
    hinge.rotation.x = (1 - mast) * -1.5;
    body.add(hinge);
    const head = new Group();
    head.name = "survey-instrument-gimbal";
    head.position.set(0, 0.37, 0.125);
    hinge.add(head);
    mesh(
      hinge,
      [
        blade(
          V3(0, 0.035, 0.012),
          V3(0, 0.33, 0.112),
          [0.09, 0.08],
          [0.072, 0.066],
          V3(1, 0, 0),
          0.3,
        ),
      ],
      FIN.white,
      "mast-upper",
    );
    mesh(
      hinge,
      [
        drum(0.054, 0.034, "y", [0, 0.322, 0.109], 24, 0.006),
        blade(V3(0, 0.3, 0.103), V3(0, 0.345, 0.118), [0.1, 0.06], [0.12, 0.06], V3(1, 0, 0), 0.25),
      ],
      FIN.dark,
      "mast-pan-drive",
    );
    const hd = [
      prism(rect2(0.5, 0.128), -0.105, 0.075, { c: 0.016, corner: 0.026, n: 2, angle: 20 }),
    ];
    mesh(
      head,
      hd.map((q) => xform(q, { p: [0, 0.022, 0] })),
      FIN.white,
      "mast-head",
    );
    // one black sight window across the head: two stereo eyes, a long lens and a ranging port behind it
    mesh(
      head,
      [
        xform(prism(rect2(0.45, 0.086), -0.112, -0.098, { c: 0.004, corner: 0.02, n: 3 }), {
          p: [0, 0.022, 0],
        }),
        ...[-0.135, 0.135].map((x) =>
          xform(
            turn(
              [
                [0.035, 0],
                [0.047, 0],
                [0.047, 0.03],
                [0.041, 0.034],
                [0.035, 0.03],
                [0.035, 0],
              ],
              26,
              { angle: 45 },
            ),
            { r: [-Math.PI / 2, 0, 0], p: [x, 0.022, -0.11] },
          ),
        ),
      ],
      FIN.black,
      "sight-window",
    );
    mesh(
      head,
      [
        ...[-0.135, 0.135].map((x) =>
          xform(
            turn(
              [
                [0.035, 0],
                [0.026, 0.008],
                [0.012, 0.012],
                [0, 0.013],
              ],
              22,
              { open: true, angle: 60 },
            ),
            { r: [-Math.PI / 2, 0, 0], p: [x, 0.022, -0.111] },
          ),
        ),
        drum(0.024, 0.01, "z", [0, 0.03, -0.114], 20, 0.003),
        drum(0.01, 0.01, "z", [0.055, 0.012, -0.114], 12, 0.002),
        drum(0.01, 0.01, "z", [-0.055, 0.012, -0.114], 12, 0.002),
      ],
      FIN.glass,
      "sight-lenses",
    );
    // beacon: a low lens on the head instead of a caged lamp on the deck
    mesh(
      head,
      [
        xform(
          turn(
            [
              [0, 0],
              [0.026, 0],
              [0.026, 0.012],
              [0.018, 0.026],
              [0, 0.03],
            ],
            18,
          ),
          { p: [0.17, 0.085, 0.01] },
        ),
      ],
      FIN.beacon,
      "beacon",
    );
    // flat antenna on a short post, right side of the front deck
    ti.push(rod(V3(0.3, 0.175, -0.6), V3(0.3, 0.25, -0.6), 0.018, 0.016, 10));
    white.push(xform(disc(0.098, 0.016, 32, 0.004), { r: [-0.3, 0, 0], p: [0.3, 0.262, -0.6] }));
    dark.push(drum(0.026, 0.05, "x", [0.3, 0.246, -0.6], 12, 0.004));
    // sampling arm, folded along the left edge of the front deck on one rest
    const sh = V3(-0.345, 0.262, -1.03),
      el = V3(-0.345, 0.268, -0.5),
      wr = V3(-0.262, 0.268, -0.93);
    dark.push(
      drum(0.05, 0.085, "y", [sh.x, 0.212, sh.z], 20, 0.007),
      drum(0.04, 0.11, "x", [sh.x, sh.y + 0.012, sh.z], 18, 0.006),
      drum(0.036, 0.15, "x", [-0.304, el.y + 0.006, el.z], 18, 0.006),
      drum(0.03, 0.09, "x", [wr.x, wr.y, wr.z], 16, 0.005),
    );
    white.push(
      blade(
        V3(sh.x, sh.y + 0.012, sh.z + 0.03),
        V3(el.x, el.y + 0.006, el.z - 0.028),
        [0.056, 0.05],
        [0.046, 0.044],
        V3(1, 0, 0),
        0.3,
      ),
      blade(
        V3(wr.x, el.y + 0.006, el.z - 0.026),
        V3(wr.x, wr.y, wr.z + 0.024),
        [0.044, 0.042],
        [0.036, 0.036],
        V3(1, 0, 0),
        0.3,
      ),
    );
    dark.push(
      xform(
        turn(
          [
            [0, 0],
            [0.04, 0],
            [0.046, 0.012],
            [0.046, 0.06],
            [0.034, 0.074],
            [0.034, 0.09],
            [0, 0.09],
          ],
          20,
        ),
        { r: [-Math.PI / 2, 0, 0], p: [wr.x, wr.y - 0.004, wr.z - 0.024] },
      ),
    ); // drill and close-up camera
    ti.push(
      block(0.15, 0.05, 0.03, [-0.304, 0.206, -0.72], [0, 0, 0], 0.006),
      block(0.15, 0.03, 0.03, [-0.304, 0.24, -0.72], [0, 0, 0], 0.004),
    );
    mesh(body, ti, FIN.ti, "load-frame");
    mesh(body, dark, FIN.dark, "actuators");
    mesh(body, black, FIN.black, "recesses");
    mesh(body, white, FIN.white, "covers");
    mesh(
      body,
      glass,
      finish("port", () => FIN.glass),
      "hazard-cameras",
    );
    // wheels: one group per wheel (they turn separately), front pair first, left before right
    const part = roverWheel(),
      sides = {};
    for (const [k, list] of Object.entries(part)) {
      const right = join([list]);
      sides[k] = { 1: planarUV(right), [-1]: planarUV(mirrorX(right)) };
    }
    const wheels = [];
    for (const z of RV.axle)
      for (const s of [-1, 1]) {
        const w = new Group(),
          front = z === RV.axle[0] ? "-front" : "";
        w.name = "wheel";
        w.position.set(s * RV.track, RV.hubY, z);
        for (const [k, base, name] of [
          ["tyre", "tyre", "niti-woven-tyre"],
          ["cleats", "cleat", "titanium-chevrons"],
          ["rim", "rim", "wheel-rim"],
          ["hub", "hub", "wheel-motor"],
        ]) {
          const m = shadowed(
            new Mesh(
              sides[k][s],
              finish(base + front, () =>
                ({
                  tyre: () => tyreFinish(0.264, 40),
                  cleat: () => FIN.cleat,
                  rim: () => FIN.ti,
                  hub: () => FIN.dark,
                })[base](),
              ),
            ),
            name,
          );
          m.userData.role = k;
          w.add(m);
        }
        body.add(w);
        wheels.push(w);
      }
    stencil(
      body,
      [-1, 1].flatMap((s) => [
        [id, hull, [0, 0.265, 0.15], [0, 0, -s], [0, 1, 0], 0.2, 0.062, 0.002],
        ["OBSERVE / SAMPLE", hull, [0, 0.205, 0.15], [0, 0, -s], [0, 1, 0], 0.19, 0.021, 0.002],
      ]),
    );
    const reference = new Group();
    reference.name = "reflectance-calibration-target";
    reference.position.set(0.22, 0.205, -1.01);
    body.add(reference);
    const pose = (heights) => {
      for (let i = 0; i < 6; i++) {
        wheels[i].position.y = heights[i];
        suspension(i, heights[i] - RV.hubY);
      }
    };
    pose(Array(6).fill(RV.hubY));
    const lamps = [-0.345, 0.345].map((x) => [x, 0.055, -1.25]);
    return {
      group: g,
      body,
      hull,
      suspension: suspension.meshes,
      lamps,
      wheels,
      lid: lidG,
      leaves,
      mast: { hinge, head, reference },
      pose,
      poseWheel: (i, y) => suspension(i, y - RV.hubY),
      wheelRadius: RV.R,
      wheelWidth: RV.W,
    };
  }
  // Double wishbones between the keel beam and an upright that carries the drive motor.
  // The hub moves vertically, as the contact solver of every page assumes, so the arms are drawn to
  // the length the pose needs (B: at most 6 % within +-0.1 m of travel). Damper: cylinder on the
  // side rail, rod down to the lower arm.
  function roverSuspension(body) {
    const hubX = 0.505,
      side = V3(0, 0, 1),
      unit = V3(0, 1, 0),
      O = V3(0, 0, 0),
      X1 = V3(1, 0, 0);
    const lowerA = V3(0.1, -0.158, 0),
      lowerB = V3(hubX - 0.01, -0.318, 0),
      upperA = V3(0.1, -0.1, 0),
      upperB = V3(hubX - 0.012, -0.226, 0);
    const top = V3(0.452, -0.03, 0.075),
      at = 0.671,
      L0 = lowerA.distanceTo(lowerB),
      L1 = upperA.distanceTo(upperB),
      rest = lowerA.clone().lerp(lowerB, at).setZ(0.03).distanceTo(top);
    const arms = movable(
      body,
      [
        blade(O, V3(0, L0, 0), [0.26, 0.04], [0.1, 0.046], X1, 0.3),
        drum(0.03, 0.05, "x", [0.03, L0 * at, -0.012], 12, 0.004),
      ],
      FIN.ti,
      "lower-wishbones",
      6,
    );
    const links = movable(
      body,
      blade(O, V3(0, L1, 0), [0.07, 0.03], [0.05, 0.03], X1, 0.3),
      FIN.ti,
      "upper-wishbones",
      6,
    );
    const uprights = movable(
      body,
      blade(V3(hubX, -0.352, 0), V3(hubX, -0.2, 0), [0.1, 0.05], [0.07, 0.044], side, 0.3),
      FIN.ti,
      "wheel-uprights",
      6,
    );
    const motors = movable(
      body,
      drum(0.078, 0.11, "x", [hubX + 0.045, RV.hubY, 0], 22, 0.012),
      FIN.dark,
      "wheel-drives",
      6,
    );
    const barrels = movable(
      body,
      rod(O, V3(0, 0.13, 0), 0.03, 0.03, 12),
      FIN.dark,
      "damper-cylinders",
      6,
    );
    const rods = movable(body, rod(O, V3(0, rest, 0), 0.015, 0.015, 8), FIN.ti, "damper-rods", 6);
    const base = RV.axle.flatMap((z) =>
      [-1, 1].map((s) =>
        new Matrix4().compose(
          V3(0, 0, z),
          new Quaternion().setFromAxisAngle(unit, s > 0 ? 0 : Math.PI),
          V3(1, 1, 1),
        ),
      ),
    );
    const m = new Matrix4(),
      d = V3(0, 0, 0),
      a = V3(0, 0, 0);
    const solve = (i, dy) => {
      const put = (set, matrix) => set.set(i, matrix.premultiply(base[i]));
      d.copy(lowerB).sub(lowerA);
      d.y += dy;
      put(arms, linkMatrix(lowerA, d, side, d.length() / L0, m));
      a.copy(lowerA).addScaledVector(d, at);
      a.z = 0.03; // lower eye of the damper
      d.copy(upperB).sub(upperA);
      d.y += dy;
      put(links, linkMatrix(upperA, d, side, d.length() / L1, m));
      put(uprights, m.makeTranslation(0, dy, 0));
      put(motors, m.makeTranslation(0, dy, 0));
      d.copy(a).sub(top);
      put(barrels, linkMatrix(top, d, side, Math.min(1, (d.length() * 0.8) / 0.13), m));
      put(rods, linkMatrix(top, d, side, d.length() / rest, m));
    };
    solve.meshes = [arms, links, uprights, motors, barrels, rods].flatMap((q) => q.meshes);
    return solve;
  }
  // ---- TR-Q1 family (TR-Q1, Q2, Q3, Q4) -----------------------------------------------------------
  // One bare titanium load ring at the greatest diameter. Legs, bay portal, docking ring, thruster
  // pods and engine deck all tie into it. White shell above keeps the bay warm; the dark CMC bowl
  // below faces the exhaust. Every point the pages rely on (feet, bells, vents, hatch) is unchanged.
  const LN = {
    ring: [2.72, 3.2],
    ringR: 4.1,
    open: Math.asin(1.76 / 4.02),
    legs: [45, 135, 225, 315].map((d) => (d * Math.PI) / 180),
    shoulderR: 3.78,
    shoulderY: 2.24,
    kneeR: 4.64,
    kneeY: 1.35,
    footR: 6.0,
    footY: 0.16,
    upper: 1.2376,
    lower: 1.7717,
    foldR: 4.94,
    foldA: (-56 * Math.PI) / 180,
    minLower: 1.65,
    vents: [
      { position: [-4.08, 3.73, 0.15], direction: [-1, 0.04, 0.12] },
      { position: [0.58, 6.89, 0.41], direction: [0.18, 0.94, 0.3] },
    ],
    antenna: [-0.12, 6.38, -0.2],
    beacon: [-0.62, 0, 0.3],
    rampAngle: -0.3268556,
    driveAt: [0.92, 0.11], // drive pin on the A-arm: distance from the shoulder, offset above the arm
  };
  const DOME = [
    [4.0, 3.2],
    [4.015, 3.62],
    [3.965, 4.1],
    [3.84, 4.52],
    [3.62, 4.9],
    [3.3, 5.22],
    [2.86, 5.5],
    [2.3, 5.72],
    [1.7, 5.86],
    [1.12, 5.94],
  ];
  const BOWL = [
    [4.0, 2.72],
    [3.94, 2.38],
    [3.8, 2.0],
    [3.52, 1.62],
    [3.1, 1.32],
    [2.6, 1.12],
    [2.42, 1.06],
  ];
  const polar = (r, phi, y) => V3(r * Math.sin(phi), y, -r * Math.cos(phi)); // phi from the bay axis (-Z)
  // profile sampled at height y or radius r
  const domeAtR = (r) => {
    for (let i = 1; i < DOME.length; i++)
      if (r >= DOME[i][0] && i > 1) {
        const [a, b] = [DOME[i - 1], DOME[i]];
        return b[1] + ((a[1] - b[1]) * (r - b[0])) / (a[0] - b[0]);
      }
    return DOME[0][1];
  };
  const domeAtY = (y) => {
    for (let i = 1; i < DOME.length; i++)
      if (y <= DOME[i][1]) {
        const [a, b] = [DOME[i - 1], DOME[i]];
        return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
      }
    return 1;
  };
  function smoothProfile(pts, per) {
    // Catmull-Rom refinement in the meridian plane
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)],
        p1 = pts[i],
        p2 = pts[i + 1],
        p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let k = 0; k < per; k++) {
        const t = k / per,
          f = (a, b, c, d) =>
            0.5 *
            (2 * b +
              (c - a) * t +
              (2 * a - 5 * b + 4 * c - d) * t * t +
              (3 * b - a - 3 * c + d) * t ** 3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(pts.at(-1));
    return out;
  }
  // body of revolution about the hull axis with the bay sector left out between y0 and y1; `edge` gives the
  // half width of that opening for a point of the profile
  function shellOfRevolution(
    profile,
    { cut = null, n = 72, angle = 35, open = LN.open, edge = ([r]) => r * Math.sin(open) } = {},
  ) {
    n = seg(n, 24);
    const front = seg(14, 6),
      t = [];
    const around = (p) => {
      const o = Math.asin(edge(p) / p[0]);
      return range(n + 1, (i, u) => polar(p[0], o + (2 * Math.PI - 2 * o) * u, p[1]));
    };
    const inner = (p) => {
      const o = Math.asin(edge(p) / p[0]);
      return range(front + 1, (i, u) => polar(p[0], -o + 2 * o * u, p[1]));
    };
    const strip = (row, a, b) => {
      const lower = row(a),
        upper = row(b);
      for (let i = 1; i < lower.length; i++) {
        const A = lower[i - 1],
          B = lower[i],
          C = upper[i - 1],
          D = upper[i];
        for (const tri of [
          [A, C, B],
          [B, C, D],
        ])
          t.push(...tri.flatMap((v) => [v.x, v.y, v.z]));
      }
    };
    for (let k = 1; k < profile.length; k++) {
      strip(around, profile[k - 1], profile[k]);
      const y = (profile[k - 1][1] + profile[k][1]) / 2;
      if (!cut || y < cut[0] || y > cut[1]) strip(inner, profile[k - 1], profile[k]);
    }
    // orient outwards: compare one face normal with its radius
    const a = V3(t[3] - t[0], t[4] - t[1], t[5] - t[2]).cross(
      V3(t[6] - t[0], t[7] - t[1], t[8] - t[2]),
    );
    if (a.x * t[0] + a.z * t[2] < 0)
      for (let i = 0; i < t.length; i += 9)
        for (let c = 0; c < 3; c++) {
          const k = t[i + 3 + c];
          t[i + 3 + c] = t[i + 6 + c];
          t[i + 6 + c] = k;
        }
    return crease(t, angle);
  }
  // raised patch that follows the dome between two bearings and two profile parameters
  function domePatch(phi0, phi1, r0, r1, lift, { cols = 10, rows = 8, edge = 0.03 } = {}) {
    const at = (u, v, k) => {
      const r = r0 + (r1 - r0) * v,
        phi = phi0 + (phi1 - phi0) * u,
        y = domeAtR(r),
        d = 0.02,
        sl = (domeAtR(r - d) - domeAtR(r + d)) / (2 * d),
        l = Math.hypot(1, sl);
      return polar(r + (k * sl) / l, phi, y + k / l);
    };
    const t = [],
      quad = (a, b, c, d) => {
        for (const v of [a, b, d, a, d, c]) t.push(v.x, v.y, v.z);
      };
    cols = seg(cols, 4);
    rows = seg(rows, 4);
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++)
        quad(
          at(i / cols, j / rows, lift),
          at((i + 1) / cols, j / rows, lift),
          at(i / cols, (j + 1) / rows, lift),
          at((i + 1) / cols, (j + 1) / rows, lift),
        );
    for (let i = 0; i < cols; i++) {
      quad(
        at(i / cols, 0, -0.03),
        at((i + 1) / cols, 0, -0.03),
        at(i / cols, 0, lift),
        at((i + 1) / cols, 0, lift),
      );
      quad(
        at((i + 1) / cols, 1, -0.03),
        at(i / cols, 1, -0.03),
        at((i + 1) / cols, 1, lift),
        at(i / cols, 1, lift),
      );
    }
    for (let j = 0; j < rows; j++) {
      quad(
        at(0, (j + 1) / rows, -0.03),
        at(0, j / rows, -0.03),
        at(0, (j + 1) / rows, lift),
        at(0, j / rows, lift),
      );
      quad(
        at(1, j / rows, -0.03),
        at(1, (j + 1) / rows, -0.03),
        at(1, j / rows, lift),
        at(1, (j + 1) / rows, lift),
      );
    }
    // outward test on the first face
    const n = V3(t[3] - t[0], t[4] - t[1], t[5] - t[2]).cross(
      V3(t[6] - t[0], t[7] - t[1], t[8] - t[2]),
    );
    if (n.y < 0)
      for (let i = 0; i < t.length; i += 9)
        for (let c = 0; c < 3; c++) {
          const k = t[i + 3 + c];
          t[i + 3 + c] = t[i + 6 + c];
          t[i + 6 + c] = k;
        }
    return crease(t, 30);
  }
  const domeN = (p) => {
    const r = Math.hypot(p.x, p.z),
      d = 0.03,
      y =
        p.y > 3.3
          ? 1 /
            Math.max(
              0.08,
              (domeAtY(Math.min(5.93, p.y) - d) - domeAtY(Math.min(5.93, p.y) + d)) / (2 * d),
            )
          : 40,
      l = Math.hypot(1, 1 / y);
    return V3(p.x / r, 1 / y, p.z / r)
      .multiplyScalar(1 / l)
      .normalize();
  };
  const domeLine = (pts, w = 0.016) =>
    pts.length < 2
      ? []
      : [
          ribbon(
            pts.map((p) => p.clone().addScaledVector(domeN(p), 0.007)),
            w,
            domeN,
          ),
        ];
  // Aft docking port. y: height of its axis; face: plane in which the two rings meet; seat: plane on which the
  // lock of the ring rests; joint: radius at which the load ring ends inside the neck; petals: bearings of the
  // three guide petals of TR-T1, which enter the pockets of the ring.
  const AFT = {
    y: 3.6,
    face: 4.4,
    seat: 4.015,
    joint: 1.24,
    slope: Math.tan((65 * Math.PI) / 180),
    petals: [90, 210, 330].map((d) => (d * Math.PI) / 180),
  };
  const hullAtY = (y) => {
    if (y >= DOME[0][1]) return domeAtY(y);
    for (let i = 1; i < BOWL.length; i++)
      if (y > BOWL[i][1]) {
        const [a, b] = [BOWL[i - 1], BOWL[i]];
        return y >= a[1] ? a[0] : b[0] + ((a[0] - b[0]) * (y - b[1])) / (a[1] - b[1]);
      }
    return BOWL.at(-1)[0];
  };
  // Neck of the port. The hull leans by about 6 degrees where the port sits, so a frame that lies on the hull
  // cannot be parallel to the ring. The neck takes up the difference: a flat seat square to the docking axis, a
  // cone of one angle all the way round, and a narrow land where the cone runs out on the hull.
  function aftNeck() {
    const n = seg(72, 32),
      t = [],
      Z = AFT.seat - 0.055,
      LIFT = 0.022;
    const rings = range(n, (i) => {
      const a = (i * 2 * Math.PI) / n,
        c = Math.cos(a),
        d = Math.sin(a),
        at = (r, z) => V3(r * c, AFT.y + r * d, z);
      const hull = (r, h = 0) => {
        const f = (q) => Math.sqrt(hullAtY(AFT.y + q * d) ** 2 - (q * c) ** 2),
          k = (f(r + 0.01) - f(r - 0.01)) / 0.02;
        return f(r) + h * Math.hypot(1, k);
      };
      const cone = (r) => Z - AFT.slope * (r - 1.18);
      let lo = 1.18,
        hi = 2.1;
      for (let k = 0; k < 24; k++) {
        const m = (lo + hi) / 2;
        if (cone(m) > hull(m, LIFT)) lo = m;
        else hi = m;
      }
      const w = 0.07,
        P = at(lo - w * 0.6, cone(lo - w * 0.6)),
        F = at(lo, cone(lo)),
        L = at(lo + w, hull(lo + w, LIFT)),
        fillet = [0.33, 0.67].map((u) =>
          P.clone()
            .multiplyScalar((1 - u) ** 2)
            .addScaledVector(F, 2 * u * (1 - u))
            .addScaledVector(L, u * u),
        );
      return [
        at(0.9, 3.7),
        at(0.9, AFT.seat),
        at(1.185, AFT.seat),
        at(1.2, AFT.seat - 0.015),
        at(1.2, Z),
        at(1.18, Z),
        P,
        ...fillet,
        L,
        at(lo + w + 0.05, hull(lo + w + 0.05, LIFT)),
        at(lo + w + 0.06, hull(lo + w + 0.06, -0.06)),
        at(1.1, 3.5),
      ];
    });
    rings.forEach((A, i) => {
      const B = rings[(i + 1) % n];
      A.forEach((p, k) => {
        const q = (k + 1) % A.length;
        for (const v of [p, A[q], B[q], p, B[q], B[k]]) t.push(v.x, v.y, v.z);
      });
    });
    return crease(outward(t), 30);
  }
  // The ring itself: a cup with a thin rim, and three arcs between the pockets for the guide petals
  function dockingRing(aft) {
    const F = AFT.face,
      cup = xform(
        turn(
          [
            [0, 3.6],
            [0.98, 3.6],
            [0.98, F - 0.15],
            [0.92, F - 0.11],
            [0.92, F],
            [0.895, F],
            [0.895, F - 0.285],
            [0.62, F - 0.285],
            [0.62, F - 0.19],
            [0, F - 0.19],
          ],
          48,
        ),
        aft,
      );
    const arcs = AFT.petals.map((p) =>
      loft(
        range(seg(16, 8) + 1, (i, u) => {
          const a = p + 0.25 + ((2 * Math.PI) / 3 - 0.5) * u;
          return [
            [0.62, F - 0.3],
            [0.905, F - 0.3],
            [0.905, F - 0.001],
            [0.64, F - 0.001],
            [0.62, F - 0.02],
          ].map(([r, z]) => V3(r * Math.cos(a), AFT.y + r * Math.sin(a), z));
        }),
        { angle: 35 },
      ),
    );
    return [cup, ...arcs];
  }
  // Landing leg. Each part is drawn in its own frame (+y along the member, +x to the tangential side
  // of the hull) and placed from three points: shoulder a, knee b, ankle c.
  function legParts() {
    const O = V3(0, 0, 0),
      X1 = V3(1, 0, 0),
      U = LN.upper,
      at = (x, y, z) => V3(x, y, z);
    const upper = [],
      hinges = [],
      cylinder = [],
      pad = [];
    // upper member: a forged A-arm, 0.92 m wide at the ring, so side loads never reach the knee pin
    for (const s of [-1, 1]) {
      upper.push(
        blade(at(s * 0.42, 0, 0), at(s * 0.13, U, 0), [0.13, 0.24], [0.11, 0.2], X1, 0.22),
      );
      hinges.push(drum(0.17, 0.12, "x", [s * 0.42, 0, 0], 18, 0.02));
    }
    upper.push(
      blade(
        at(-0.3, U * 0.42, 0),
        at(0.3, U * 0.42, 0),
        [0.16, 0.07],
        [0.16, 0.07],
        V3(0, 1, 0),
        0.2,
      ),
      drum(0.12, 0.52, "x", [0, U, 0], 18, 0.015),
    );
    hinges.push(
      drum(0.21, 0.46, "x", [0, U, 0], 22, 0.03),
      drum(0.09, 0.2, "x", [0, LN.driveAt[0], LN.driveAt[1]], 14, 0.012),
    );
    // lower member: outer cylinder from the knee, polished stroke rod from the ankle
    const C = 1.1; // cylinder length; the rod is long enough for the shortest and the longest pose
    cylinder.push(
      turn(
        [
          [0, 0.1],
          [0.15, 0.1],
          [0.165, 0.2],
          [0.165, C - 0.11],
          [0.185, C - 0.1],
          [0.185, C - 0.02],
          [0.16, C],
          [0, C],
        ],
        20,
      ),
    );
    const stroke = rod(at(0, 0.02, 0), at(0, 1.3, 0), 0.105, 0.105, 16);
    // pad: a dish that thins out towards the edge, so the soil closes over it where it sinks in; eight ribs and the ankle ball. Origin at the ankle.
    pad.push(
      turn(
        [
          [0, -0.08],
          [0.87, -0.08],
          [0.9, -0.068],
          [0.9, -0.054],
          [0.88, -0.045],
          [0.62, 0],
          [0.3, 0.08],
          [0.26, 0.12],
          [0.16, 0.13],
          [0, 0.13],
        ],
        28,
        { angle: 40 },
      ),
    );
    for (let i = 0; i < 8; i++) {
      const q = (i * Math.PI) / 4 + Math.PI / 8;
      pad.push(
        loft(
          [
            V3(-Math.sin(q), 0, Math.cos(q)).multiplyScalar(-0.014),
            V3(-Math.sin(q), 0, Math.cos(q)).multiplyScalar(0.014),
          ].map((k) =>
            [
              [0.24, 0.02],
              [0.84, -0.05],
              [0.84, -0.028],
              [0.27, 0.118],
            ].map(([r, y]) => V3(r * Math.cos(q), y, r * Math.sin(q)).add(k)),
          ),
          { angle: 20 },
        ),
      );
    }
    pad.forEach((g) => g.translate(0, -0.08, 0));
    pad.push(
      turn(
        [
          [0, -0.17],
          [0.09, -0.16],
          [0.15, -0.1],
          [0.17, 0],
          [0.15, 0.1],
          [0.09, 0.16],
          [0, 0.17],
        ],
        16,
        { angle: 60 },
      ),
    );
    // drive: from the load ring down to the A-arm
    return {
      upper,
      hinges,
      cylinder,
      stroke,
      pad,
      drive: rod(O, at(0, 0.5, 0), 0.085, 0.085, 14),
      ram: rod(at(0, 0.3, 0), at(0, 1, 0), 0.045, 0.045, 12),
    };
  }
  // The four legs of one hull. pose(i, a, b, c, padRotation) follows the points the page has solved.
  function landingGear(parent) {
    const p = legParts(),
      n = 4;
    const upper = movable(parent, p.upper, FIN.ti, "leg-upper", n),
      hinges = movable(parent, p.hinges, FIN.dark, "leg-hinges", n),
      cylinder = movable(parent, p.cylinder, FIN.ti, "leg-cylinder", n),
      stroke = movable(parent, p.stroke, FIN.bright, "leg-stroke-rod", n),
      pad = movable(parent, p.pad, FIN.ti, "leg-pad", n),
      drive = movable(parent, p.drive, FIN.dark, "leg-drive", n),
      ram = movable(parent, p.ram, FIN.bright, "leg-drive-rod", n);
    const m = new Matrix4(),
      d = V3(0, 0, 0),
      side = V3(0, 0, 0),
      anchor = V3(0, 0, 0),
      tip = V3(0, 0, 0),
      one = V3(1, 1, 1);
    const pose = (i, a, b, c, turnOf) => {
      const r = Math.hypot(a.x, a.z),
        cx = a.x / r,
        cz = a.z / r;
      side.set(-cz, 0, cx);
      d.copy(b).sub(a);
      linkMatrix(a, d, side, d.length() / LN.upper, m);
      upper.set(i, m);
      hinges.set(i, m);
      tip.set(0, LN.driveAt[0], LN.driveAt[1]).applyMatrix4(m);
      d.copy(c).sub(b);
      cylinder.set(i, linkMatrix(b, d, side, 1, m));
      d.negate();
      stroke.set(i, linkMatrix(c, d, side, Math.max(1, (d.length() - 1) / 1.28), m)); // on low ground the rod runs out further and still ends inside the cylinder
      pad.set(i, m.compose(c, turnOf, one));
      anchor.set(cx * 3.98, 2.86, cz * 3.98);
      d.copy(tip).sub(anchor);
      drive.set(i, linkMatrix(anchor, d, side, (d.length() * 0.58) / 0.5, m));
      ram.set(i, linkMatrix(anchor, d, side, d.length(), m));
    };
    // What the leg solvers of the pages work on: fixed joints, the solved points a, b, c and the pad's
    // attitude. They fill these in and call render().
    const legs = LN.legs.map((angle, index) => {
      const cx = Math.cos(angle),
        cz = Math.sin(angle),
        at = (r, y) => [cx * r, y, cz * r],
        shoulder = at(LN.shoulderR, LN.shoulderY),
        elbow = at(LN.kneeR, LN.kneeY),
        foot = at(LN.footR, LN.footY);
      const locator = new Group(),
        turned = new Quaternion();
      locator.name = "landing-pad";
      parent.add(locator);
      const leg = {
        index,
        angle,
        shoulder,
        elbow,
        foot,
        deployedElbow: elbow.slice(),
        deployedFoot: foot.slice(),
        poseFoot: [0, 0, 0],
        upperLength: LN.upper,
        lowerRest: LN.lower,
        lowerExtension: LN.lower,
        foldOffset: [0, 2, 1, 3].indexOf(index) / 3,
        a: V3(...shoulder),
        b: V3(...elbow),
        c: V3(...foot),
        normal: V3(0, 1, 0),
        pad: locator,
        padMesh: pad.meshes[index] ?? pad.meshes[0],
        padRotation: new Quaternion(),
        stowPadRotation: new Quaternion().setFromUnitVectors(V3(0, 1, 0), V3(cx, 0, cz)),
        render(fold = 0) {
          turned.copy(leg.padRotation).slerp(leg.stowPadRotation, fold);
          pose(index, leg.a, leg.b, leg.c, turned);
          locator.quaternion.copy(turned);
          locator.position.set(0, -0.08, 0).applyQuaternion(turned).add(leg.c); // underside centre plus half a pad
        },
      };
      return leg;
    });
    return {
      legs,
      pose,
      meshes: [upper, hinges, cylinder, stroke, pad, drive, ram].flatMap((q) => q.meshes),
    };
  }
  // Shoulder, knee and ankle in the leg's plane for a parked or a stowed hull: same joints as poseLandingLeg.
  function legPose(fold, footY) {
    const a = [LN.shoulderR, LN.shoulderY];
    let b, c;
    if (fold) {
      b = [a[0] + Math.cos(LN.foldA) * LN.upper, a[1] + Math.sin(LN.foldA) * LN.upper];
      c = [LN.foldR, b[1] + Math.sqrt(LN.minLower ** 2 - (LN.foldR - b[0]) ** 2)];
    } else {
      c = [LN.footR, footY];
      const dx = c[0] - a[0],
        dy = c[1] - a[1],
        D = Math.hypot(dx, dy),
        lw = Math.max(LN.lower, D - LN.upper + 0.015),
        al = (LN.upper ** 2 - lw ** 2 + D * D) / (2 * D),
        h = Math.sqrt(LN.upper ** 2 - al * al);
      b = [a[0] + (dx / D) * al - (dy / D) * h, a[1] + (dy / D) * al + (dx / D) * h];
    }
    return [a, b, c];
  }
  function poseLegs(gear, fold = 0, footY = LN.footY) {
    const up = V3(0, 1, 0);
    LN.legs.forEach((angle, i) => {
      const out = V3(Math.cos(angle), 0, Math.sin(angle)),
        [a, b, c] = legPose(fold, footY).map(([r, y]) => V3(out.x * r, y, out.z * r));
      gear.pose(i, a, b, c, fold ? new Quaternion().setFromUnitVectors(up, out) : new Quaternion());
    });
  }
  const nozzle = (R, L, throat = 0.34, n = 28) => {
    // open bell along -y, exit at y = 0, with wall thickness
    if (n <= 16)
      return turn(
        [
          [0, L],
          [R * throat, L],
          [R * lerp(throat, 1, 0.66), L * 0.5],
          [R, 0],
          [R * 0.9, 0.0],
          [R * 0.6, L * 0.5],
          [0, L * 0.9],
        ],
        12,
        { angle: 50 },
      );
    const pr = [];
    const K = n > 30 ? 6 : 4;
    for (let i = 0; i <= K; i++) {
      const u = i / K;
      pr.push([R * (throat + (1 - throat) * Math.pow(u, 0.62)), L * (1 - u)]);
    }
    return turn(
      [
        [0, L * 1.02],
        [R * throat * 0.9, L * 1.02],
        ...pr.map(([r, y]) => [r, y]),
        [R * 0.965, 0],
        ...pr
          .slice(0, -1)
          .reverse()
          .map(([r, y]) => [r * 0.93, y - 0.004]),
        [0, L * 0.93],
      ],
      n,
      { angle: 50 },
    );
  };
  // A main engine, the way the ships' engines are built: a forward bell of metal that propellant
  // cools, a flange, and below it a skirt of bare carbon that only its own glow cools. Outline and
  // exit are those of nozzle(); each part goes to its own finish.
  const engineBell = (R, L, n, parts, [x, y, z]) => {
    const throat = 0.34,
      at = (u) => [R * (throat + (1 - throat) * Math.pow(u, 0.62)), L * (1 - u)],
      wall = (from, to, k) => range(k + 1, (_, f) => at(lerp(from, to, f))),
      shell = (rows, lip) => [
        ...rows,
        ...lip,
        ...rows.map(([r, h]) => [r * 0.93, h - 0.004 * L]).reverse(),
        rows[0],
      ],
      joint = 0.46,
      [jr, jh] = at(joint),
      put = (list, profile, angle = 50) => list.push(turn(profile, n, { angle }).translate(x, y, z));
    put(parts.bell, [
      [0, L * 1.02],
      [R * throat * 0.9, L * 1.02],
      ...wall(0, joint, n > 30 ? 4 : 3),
      [jr * 0.93, jh],
      ...wall(0, joint, 2).reverse().slice(1).map(([r, h]) => [r * 0.93, h]),
      [0, L * 0.93],
    ]);
    put(parts.dark, shell(wall(joint, 1, n > 30 ? 4 : 3), [[R * 0.965, 0]]));
    // The flange, and one band that keeps the thin forward wall round.
    const band = (r, h, out, half) =>
      put(
        parts.ti,
        [
          [r * 0.96, h - half],
          [r + out, h - half],
          [r + out, h + half],
          [r * 0.96, h + half],
          [r * 0.96, h - half],
        ],
        30,
      );
    band(jr, jh, 0.035 * R, 0.022 * L);
    if (TIER !== "low") band(...at(joint * 0.5), 0.03 * R, 0.01 * L);
  };
  // ── Swivelling thruster ─────────────────────────────────────────────────────
  // A ball split by a plane through its centre that leans 35 degrees from the hull normal (y).
  // The lower half turns about the normal, the upper half about the plane's own normal. The bell
  // leans 35 degrees from that one, so two turns aim it anywhere within 70 degrees of the hull
  // normal, and the ball never opens. The feed lines are coiled inside: no pressurised ball joint.
  // Accurate: the two turns and their reach. Assumed: size, turning speed, and that seals and
  // bearings last. The lengths below are in ball radii.
  const SWIVEL_LEAN = (35 * Math.PI) / 180;
  // [{ turn: 0 fixed, 1 lower half, 2 upper half and bell; tone; position, normal }], as triangles
  function swivelParts(n) {
    const parts = [],
      lean = (q, a) => [
        q[0],
        q[1] * Math.cos(a) - q[2] * Math.sin(a),
        q[1] * Math.sin(a) + q[2] * Math.cos(a),
      ];
    // rows[row][column] = [point, normal]; the bell is modelled on y and leans with the upper half
    const skin = (turn, tone, rows, tilt = 0) => {
      const position = [],
        normal = [];
      const face = (...corners) => {
        const [a, b, c] = corners.map(([p]) => p),
          u = b.map((x, i) => x - a[i]),
          v = c.map((x, i) => x - a[i]),
          w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (Math.hypot(...w) < 1e-9) return;
        const away = w.reduce((sum, x, i) => sum + x * corners[0][1][i], 0) < 0;
        for (const [p, q] of away ? [corners[0], corners[2], corners[1]] : corners)
          (position.push(...lean(p, tilt)), normal.push(...lean(q, tilt)));
      };
      for (let i = 1; i < rows.length; i++)
        for (let j = 1; j < rows[i].length; j++) {
          const [a, b, c, d] = [rows[i - 1][j - 1], rows[i - 1][j], rows[i][j - 1], rows[i][j]];
          (face(a, b, c), face(b, d, c));
        }
      parts.push({ turn, tone, position, normal });
    };
    // profile [radius, y] from the bottom up shows its outside, from the top down its inside
    const ring = (turn, tone, profile, { tilt = 0, ball = false, m = n } = {}) => {
      const around = Array.from({ length: m + 1 }, (_, j) => (j / m) * 2 * Math.PI),
        at = ([r, y], [u, v]) =>
          around.map((a) => [
            [r * Math.sin(a), y, r * Math.cos(a)],
            [u * Math.sin(a), v, u * Math.cos(a)],
          ]);
      for (let k = 1; k < profile.length; k++) {
        const [p, q] = [profile[k - 1], profile[k]],
          l = Math.hypot(q[0] - p[0], q[1] - p[1]),
          flat = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
        skin(turn, tone, [at(p, ball ? p : flat), at(q, ball ? q : flat)], tilt);
      }
    };
    const arc = (a, b, steps) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const t = ((a + ((b - a) * i) / steps) * Math.PI) / 180;
        return [Math.sin(t), Math.cos(t)];
      });
    ring(0, "collar", [
      [1.54, -0.7],
      [1.54, -0.46],
      [1.3, -0.4],
      [1.14, -0.12],
      [1.0, -0.14],
    ]);
    ring(1, "ball", arc(140, 91, 4), { ball: true });
    ring(1, "seam", [
      [0.985, -0.03],
      [0.985, 0.03],
    ]);
    // Upper half, from the round opening of the bell to the seam.
    const open = (25 * Math.PI) / 180,
      edge = (89 * Math.PI) / 180,
      steps = 4;
    skin(
      2,
      "ball",
      Array.from({ length: steps + 1 }, (_, k) =>
        Array.from({ length: n + 1 }, (_, j) => {
          const t = (j / n) * 2 * Math.PI,
            a = lean(
              [Math.sin(open) * Math.sin(t), Math.cos(open), Math.sin(open) * Math.cos(t)],
              -SWIVEL_LEAN,
            ),
            b = [Math.sin(edge) * Math.sin(t), Math.cos(edge), Math.sin(edge) * Math.cos(t)],
            w = Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]),
            p = a.map(
              (x, i) => (x * Math.sin((1 - k / steps) * w) + b[i] * Math.sin((k / steps) * w)) / Math.sin(w),
            );
          return [p, p];
        }),
      ),
    );
    const m = Math.max(8, Math.round(n * 0.7)),
      bell = [0, 0.18, 0.5, 1].map((u) => [0.13 + 0.33 * u ** 0.6, 0.62 + 0.9 * u]),
      tilt = -SWIVEL_LEAN;
    ring(2, "collar", [[0.44, 0.88], [0.42, 0.97], [0.24, 0.98]], { tilt, m });
    ring(2, "bell", [...bell, [0.42, 1.52]], { tilt, m });
    ring(2, "throat", [[0.42, 1.52], [0.27, 1.0], [0.1, 0.7], [0, 0.7]], { tilt, m });
    return parts;
  }
  // Direction of the bell for the two turns [lower, upper].
  function swivelDirection([a, b]) {
    const s = Math.sin(SWIVEL_LEAN),
      c = Math.cos(SWIVEL_LEAN),
      x = -s * Math.sin(b),
      z = s * c * (1 - Math.cos(b));
    return [
      x * Math.cos(a) + z * Math.sin(a),
      c * c + s * s * Math.cos(b),
      z * Math.cos(a) - x * Math.sin(a),
    ];
  }
  // Turns that aim the bell along [x, y, z], y = hull normal: the shortest way from `from`.
  function swivelTurns([x, y, z], from = [0, 0]) {
    const l = Math.hypot(x, y, z),
      s = Math.sin(SWIVEL_LEAN),
      c = Math.cos(SWIVEL_LEAN),
      tilt = Math.max(-1, Math.min(1, (y / l - c * c) / (s * s))),
      b = Math.acos(tilt);
    if (b < 1e-3) return [from[0], 0];
    let best = null,
      least = Infinity;
    for (const upper of [b, -b]) {
      const [u, , v] = swivelDirection([0, upper]),
        a = Math.atan2(x, z) - Math.atan2(u, v);
      for (const lower of [a - 2 * Math.PI, a, a + 2 * Math.PI]) {
        // Half a turn and a bit each way is all that the coiled lines allow.
        if (Math.abs(lower) > 1.25 * Math.PI) continue;
        const way = Math.max(Math.abs(lower - from[0]), Math.abs(upper - from[1]));
        if (way < least - 1e-6) ((least = way), (best = [lower, upper]));
      }
    }
    return best;
  }
  // Writes the triangles of `part` for the turns, in the frame of the swivel.
  function poseSwivel(part, [a, b], position, normal, offset = 0) {
    const s = Math.sin(SWIVEL_LEAN),
      c = Math.cos(SWIVEL_LEAN),
      [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    for (const [from, to] of [
      [part.position, position],
      [part.normal, normal],
    ])
      for (let i = 0; i < from.length; i += 3) {
        let x = from[i],
          y = from[i + 1],
          z = from[i + 2];
        if (part.turn === 2) [x, z] = [x * cb + z * sb, z * cb - x * sb];
        if (part.turn) {
          [y, z] = [y * c - z * s, y * s + z * c];
          [x, z] = [x * ca + z * sa, z * ca - x * sa];
        }
        ((to[offset + i] = x), (to[offset + i + 1] = y), (to[offset + i + 2] = z));
      }
  }
  // Turns at `time` for a list of pulses [{ at, end, to }] in order, `aims[to]` = turns: the bell turns, stands still
  // for a moment, and only then fires. It keeps its last aim. `turning` = seconds of a turn.
  function swivelAt(pulses, time, turning, aims) {
    if (!pulses.length) return aims[0];
    let i = 0;
    while (i + 1 < pulses.length && time >= pulses[i].end) i++;
    const now = pulses[i],
      before = pulses[i - 1];
    const to = aims[now.to];
    if (!before) return to;
    const from = aims[before.to];
    const stop = now.at - 0.25,
      start = Math.max(before.end, stop - turning),
      u = Math.max(0, Math.min(1, (time - start) / (stop - start))),
      k = u * u * u * (u * (u * 6 - 15) + 10);
    return to.map((x, j) => from[j] + (x - from[j]) * k);
  }
  // One swivelling thruster on a white seat: `point` on the skin, `normal` out of the hull. The rest
  // position, straight out, goes into the lists of the hull; with `moving` the caller turns the ball.
  const SWIVEL_BALL = 0.17,
    SWIVEL_SEGMENTS = seg(18, 10);
  const tonesOf = (lists) => ({
    collar: lists.ti,
    ball: lists.dark,
    seam: lists.dark,
    bell: lists.bell,
    throat: lists.dark,
  });
  function seatSwivel(point, normal, height, lists, moving = false) {
    const n = V3(...normal).normalize(),
      q = new Quaternion().setFromUnitVectors(V3(0, 1, 0), n),
      k = SWIVEL_BALL,
      centre = V3(...point).addScaledVector(n, height + 0.7 * k),
      frame = new Matrix4().compose(centre, q, V3(k, k, k));
    lists.white.push(
      turn(
        [
          [0, -0.25],
          [1.8 * k, -0.25],
          [1.66 * k, height - 0.03],
          [1.56 * k, height],
          [0, height],
        ],
        22,
        { angle: 32 },
      ).applyMatrix4(new Matrix4().compose(V3(...point), q, V3(1, 1, 1))),
    );
    for (const part of swivelParts(SWIVEL_SEGMENTS))
      if (!moving || !part.turn) tonesOf(lists)[part.tone].push(swivelGeometry([part], [0, 0], frame));
    return { centre, frame, quaternion: q };
  }
  function swivelGeometry(parts, turns, frame) {
    const n = parts.reduce((sum, part) => sum + part.position.length, 0),
      p = new Float32Array(n),
      m = new Float32Array(n);
    let o = 0;
    for (const part of parts) {
      poseSwivel(part, turns, p, m, o);
      o += part.position.length;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    g.setAttribute("normal", new BufferAttribute(m, 3));
    return g.applyMatrix4(frame);
  }
  // The moving halves of all thrusters of one unit: two meshes, whose vertices are rewritten when
  // a bell turns. Directions are those of the unit.
  function movingSwivels(parent, seats) {
    const parts = swivelParts(SWIVEL_SEGMENTS).filter((part) => part.turn),
      skins = [
        [FIN.dark, "swivel-balls", (tone) => tone !== "bell" && tone !== "collar"],
        [FIN.bell, "swivel-bells", (tone) => tone === "bell" || tone === "collar"],
      ].map(([material, name, of]) => {
        const own = parts.filter((part) => of(part.tone));
        return {
          own,
          mesh: mesh(
            parent,
            seats.map(({ frame }) => swivelGeometry(own, [0, 0], frame)),
            material,
            name,
          ),
        };
      });
    return seats.map(({ centre, frame, quaternion, side }, i) => {
      const inverse = quaternion.clone().invert();
      let now = [0, 0];
      return {
        side,
        turnsFor: (direction) =>
          swivelTurns(
            V3(...direction)
              .applyQuaternion(inverse)
              .toArray(),
          ),
        // turns the bell; returns its axis and exit in the frame of the unit
        pose(turns) {
          if (turns[0] !== now[0] || turns[1] !== now[1]) {
            now = [...turns];
            for (const { own, mesh: skin } of skins) {
              const g = swivelGeometry(own, turns, frame);
              for (const name of ["position", "normal"]) {
                const to = skin.geometry.attributes[name],
                  from = g.attributes[name].array;
                to.array.set(from, i * from.length);
                to.needsUpdate = true;
              }
            }
          }
          const axis = V3(...swivelDirection(turns)).applyQuaternion(quaternion);
          return { axis, exit: centre.clone().addScaledVector(axis, 1.52 * SWIVEL_BALL) };
        },
      };
    });
  }
  // Everything the four landers share. `sections` keeps the parts of one structural group together
  // (base, legs, service, hull, visor, bridge, crown, core), which the restoration on planets 1-3 shows
  // one after another; elsewhere all parts of one finish become a single mesh.
  function buildLander({
    id = "TR-Q1",
    bay = "rover",
    sections = false,
    dish = true,
    dock = true,
    fold = 0,
    footY = LN.footY,
    ramp = 0,
    plates = 2,
    seams = TIER !== "low",
    aiming = false,
  } = {}) {
    const g = new Group(),
      lists = {},
      groups = {};
    g.name = id;
    const part = (name) => (lists[sections ? name : "hull"] ??= partList());
    const keep = (name, ...objects) => {
      (groups[sections ? name : "hull"] ??= []).push(...objects.flat().filter(Boolean));
      return objects[0];
    };
    const base = part("base"),
      legs = part("legs"),
      service = part("service"),
      hull = part("hull"),
      visor = part("visor"),
      bridge = part("bridge"),
      crown = part("crown"),
      core = part("core");
    const per = TIER === "high" ? 2 : 1;
    // shell and bowl, open where the bay passes through
    const domeP = smoothProfile(DOME, per),
      bowlP = smoothProfile(BOWL, per).reverse();
    // the dome closes above the portal at y 5; its cut edge stays between the outer and the inner skin of the portal
    const cutP = [
      ...domeP.filter(([, y]) => y < 4.99),
      [domeAtY(5), 5],
      ...domeP.filter(([, y]) => y > 5.01),
    ];
    const shell = keep(
      "hull",
      mesh(
        g,
        shellOfRevolution(cutP, {
          cut: [2, 5],
          edge: ([r, y]) => Math.max(r * Math.sin(LN.open), y < 4.95 ? 1.72 : y < 5.01 ? 1.6 : 0),
        }),
        FIN.white,
        "warm-shell",
      ),
    );
    base.dark.push(
      shellOfRevolution(bowlP, { cut: [1.95, 5] }),
      turn(
        [
          [0, 1.06],
          [2.44, 1.06],
          [2.44, 1.1],
          [0, 1.1],
        ],
        48,
      ),
    );
    // load ring: one hoop, interrupted by the bay portal and by the aft docking frame, which carry its load around the openings
    const R = LN.ringR,
      [y0, y1] = LN.ring,
      sec = bevel2(
        [
          [R - 0.2, y0],
          [R - 0.02, y0 - 0.02],
          [R + 0.05, y0 + 0.1],
          [R + 0.05, y1 - 0.1],
          [R - 0.02, y1 + 0.02],
          [R - 0.2, y1],
        ],
        0.02,
        2,
      );
    const N = seg(84, 28),
      o = LN.open + 0.02;
    if (dock)
      for (const s of [-1, 1])
        legs.ti.push(
          loft(
            range(N / 2 + 1, (i, u) =>
              sec.map(([r, y]) => {
                const end = (h) =>
                    Math.PI - Math.asin(Math.sqrt(AFT.joint ** 2 - (h - AFT.y) ** 2) / R),
                  q = lerp(o, end(y1), u),
                  p =
                    q + (end(y) - end(y1)) * Math.max(0, Math.min(1, (q - 2.6) / (end(y1) - 2.6))),
                  k = Math.max(0, Math.min(1, (p - 2.52) / 0.24));
                return polar(lerp(r, Math.min(r, 4.05), k * k * (3 - 2 * k)), s * p, y);
              }),
            ),
            { angle: 25 },
          ),
        );
    else
      legs.ti.push(
        loft(
          range(N + 1, (i, u) => {
            const p = o + (2 * Math.PI - 2 * o) * u;
            return sec.map(([r, y]) => polar(r, p, y));
          }),
          { angle: 25 },
        ),
      );
    if (TIER !== "low")
      // hoop splices
      for (let i = 0; i < 24; i++) {
        const p = o + 0.1 + ((2 * Math.PI - 2 * o - 0.2) * i) / 23;
        if (!dock || Math.abs(p - Math.PI) > 0.64)
          legs.ti.push(
            xform(box0(0.07, 0.34, 0.03), {
              r: [0, -p, 0],
              p: polar(R + 0.06, p, (y0 + y1) / 2).toArray(),
            }),
          );
      }
    // portal: rounded frame, faired back into the shell
    const frame = (hw, yb, yt, r, z) =>
      bevel2(
        [
          [-hw, yb],
          [hw, yb],
          [hw, yt],
          [-hw, yt],
        ],
        r,
        4,
      ).map((p) => V3(p[0], p[1], z));
    const tube = (A, B) => {
      const t = [],
        n = A.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        for (const v of [A[i], A[j], B[j], A[i], B[j], B[i]]) t.push(v.x, v.y, v.z);
      }
      return t;
    };
    const O = [
        bay === "rover" ? frame(1.864, 1.892, 4.993, 0.347, -2.74) : frame(1.845, 1.91, 4.95, 0.34, -2.15), // the hall of TR-Q1 begins here
        frame(1.9, 1.86, 5.07, 0.36, -3.84),
        frame(1.94, 1.82, 5.11, 0.38, -3.84),
        frame(1.94, 1.82, 5.11, 0.38, -3.98),
        frame(1.9, 1.86, 5.07, 0.35, -4.03),
      ],
      I = [
        frame(1.68, 1.99, 4.93, 0.16, -4.03),
        frame(1.63, 2.02, 4.89, 0.13, -3.98),
        frame(1.63, 2.02, 4.89, 0.13, -3.2),
      ];
    bridge.white.push(crease(tube(O[1], O[0]), 28));
    bridge.ti.push(
      crease(
        [
          ...tube(O[2], O[1]),
          ...tube(O[3], O[2]),
          ...tube(O[4], O[3]),
          ...tube(I[0], O[4]),
          ...tube(I[1], I[0]),
          ...tube(I[2], I[1]),
        ],
        28,
      ),
    );
    // sill and hinge line, the part that takes the rover's weight
    bridge.ti.push(
      block(3.36, 0.16, 0.5, [0, 1.93, -3.78], [0, 0, 0], 0.03),
      drum(0.075, 3.2, "x", [0, 1.98, -3.86], 16, 0.01),
      ...both(
        blade(
          V3(1.55, 1.9, -3.7),
          V3(1.3, 1.45, -3.05),
          [0.12, 0.18],
          [0.1, 0.12],
          V3(1, 0, 0),
          0.2,
        ),
      ),
    );
    // bay interior: listed from the back to the front, so that the lining faces the inside of the bay
    if (bay === "rover") {
      bridge.ti.push(crease(tube(frame(1.63, 2.02, 4.89, 0.13, -2.68), frame(1.63, 2.02, 4.89, 0.13, -3.2)), 28));
      roverHall(bridge);
    }
    else {
      bridge.dark.push(
        crease(tube(frame(1.695, 1.98, 4.94, 0.18, 0.79), frame(1.695, 1.98, 4.94, 0.18, -3.3)), 28),
        box0(3.4, 2.95, 0.05, [0, 3.48, 0.8]),
      );
      bridge.ti.push(box0(3.4, 0.05, 4.4, [0, 2.0, -1.4]));
    }
    const rig =
      bay === "rover" ? roverBay(g, bridge, keep, ramp, plates) : bayInsert(g, id, bay, bridge);
    // four swivelling thrusters on the shoulders: each turns its bell where it is needed
    const seats = [];
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const a = Math.atan2(1.62, 3.55),
          n = [x * Math.cos(a), 0.22, z * Math.sin(a)];
        seats.push({
          ...seatSwivel([3.86 * n[0], 4.35, 3.86 * n[2]], n, 0.1, service, aiming),
          side: [x, z],
        });
      }
    // engine deck: five bells at the stations the plumes use, each under a heat collar
    engineBell(0.9, 0.64, 40, base, [0, 0.45, 0]);
    base.dark.push(
      turn(
        [
          [0.42, 1.0],
          [0.62, 0.98],
          [0.66, 1.08],
          [0.42, 1.08],
          [0.42, 1.0],
        ],
        36,
      ),
      turn(
        [
          [0, 0.94],
          [0.44, 0.94],
          [0.44, 1.07],
          [0, 1.07],
        ],
        24,
      ),
    );
    for (const x of [-1.45, 1.45])
      for (const z of [-1.25, 1.25]) {
        engineBell(0.305, 0.58, 20, base, [x, 0.45, z]);
        base.dark.push(
          turn(
            [
              [0.12, 0.98],
              [0.34, 0.95],
              [0.38, 1.08],
              [0.12, 1.08],
              [0.12, 0.98],
            ],
            24,
          ).translate(x, 0, z),
        );
      }
    // aft docking port: same axis and diameter as before; its face stands 0.15 m further out
    if (dock) {
      const aft = { r: [Math.PI / 2, 0, 0], p: [0, AFT.y, 0] };
      hull.ti.push(aftNeck());
      hull.bright.push(...dockingRing(aft));
      hull.dark.push(
        xform(
          turn(
            [
              [0, AFT.face - 0.22],
              [0.64, AFT.face - 0.22],
              [0.64, AFT.face - 0.184],
              [0, AFT.face - 0.184],
            ],
            48,
          ),
          aft,
        ),
      );
      for (const [w, h] of [
        [0.26, 0.03],
        [0.03, 0.26],
      ])
        hull.white.push(box0(w, h, 0.02, [0, AFT.y, AFT.face - 0.178])); // sighting cross for the approach camera
    }
    // crown: one low drum with a black sensor band; the vent and the antenna post stand on it
    crown.ti.push(
      turn(
        [
          [0, 5.9],
          [1.16, 5.9],
          [1.2, 5.95],
          [1.2, 6.02],
          [1.12, 6.05],
          [0, 6.05],
        ],
        48,
      ),
    );
    crown.black.push(
      turn(
        [
          [1.04, 6.04],
          [1.04, 6.24],
          [0, 6.24],
        ],
        48,
        { open: true },
      ),
    );
    crown.white.push(
      turn(
        [
          [0, 6.24],
          [1.09, 6.24],
          [1.11, 6.27],
          [1.05, 6.35],
          [0.7, 6.42],
          [0, 6.43],
        ],
        48,
        { angle: 30 },
      ),
    );
    for (let i = 0; i < 6; i++) {
      const p = (i * Math.PI) / 3 + Math.PI / 6;
      crown.glass.push(
        xform(block(0.34, 0.12, 0.05, [0, 0, 0], [0, 0, 0], 0.01), {
          r: [0, -p, 0],
          p: polar(1.03, p, 6.14).toArray(),
        }),
      );
    }
    // top vent and side vent; both outlets are the origins of the vapour in the pages (LN.vents)
    const vd = V3(...LN.vents[1].direction).normalize(),
      vt = V3(...LN.vents[1].position),
      vb = V3(0.46, 6.3, 0.3),
      vk = vt.clone().addScaledVector(vd, -0.34);
    crown.ti.push(
      pipe([vb, vk.lerp(vb, 0.12), vt.clone().addScaledVector(vd, -0.1)], 0.045, { fillet: 0.12 }),
      along(
        turn(
          [
            [0, 0],
            [0.075, 0],
            [0.085, 0.03],
            [0.085, 0.12],
            [0.065, 0.12],
            [0.06, 0.05],
            [0, 0.05],
          ],
          18,
        ),
        vt.clone().addScaledVector(vd, -0.12),
        vt,
      ),
    );
    const [vx, vy, vz] = LN.vents[0].position;
    bridge.black.push(
      xform(block(0.5, 0.26, 0.06, [0, 0, 0], [0, 0, 0], 0.03), {
        r: [0, -Math.PI * 1.5 + 0.038, 0],
        p: [-4.0, vy, vz],
      }),
    );
    bridge.ti.push(
      xform(
        turn(
          [
            [0.05, 0],
            [0.085, 0],
            [0.085, 0.1],
            [0.06, 0.1],
            [0.05, 0],
          ],
          16,
        ),
        { r: [0, 0, Math.PI / 2], p: [vx + 0.1, vy, vz] },
      ),
    );
    const uplink = dish ? antenna(g, crown, keep) : null;
    const beacon = keep(
      "core",
      mesh(
        g,
        [
          turn(
            [
              [0, 6.4],
              [0.075, 6.4],
              [0.075, 6.43],
              [0.058, 6.47],
              [0.03, 6.49],
              [0, 6.495],
            ],
            20,
            { angle: 50 },
          ).translate(...LN.beacon),
        ],
        FIN.beacon,
        "beacon",
      ),
    );
    core.ti.push(
      turn(
        [
          [0, 6.36],
          [0.1, 6.36],
          [0.1, 6.405],
          [0, 6.405],
        ],
        20,
      ).translate(...LN.beacon),
    );
    // two conformal radiators on the flanks, louvred, fed through the ring
    for (const s of [-1, 1]) {
      const c = s * 1.9,
        w = 0.36,
        k = 9;
      service.ti.push(domePatch(c - w, c + w, 3.74, 2.42, 0.035, { cols: 14, rows: 10 }));
      for (let i = 0; i < k; i++) {
        const r0 = 3.68 - (i * 1.2) / k;
        service.white.push(
          domePatch(c - w + 0.02, c + w - 0.02, r0, r0 - 0.1, 0.06, { cols: 14, rows: 2 }),
        );
      }
    }
    if (seams) {
      // weld lands of the shell, drawn as fine lines
      const line = (phi, r0, r1) =>
        domeLine(domeP.filter(([r]) => r <= r0 && r >= r1).map(([r, y]) => polar(r, phi, y)));
      for (let i = 0; i < 12; i++) {
        const p = (i * Math.PI) / 6,
          turned = Math.abs(((p + Math.PI) % (2 * Math.PI)) - Math.PI),
          rad = Math.abs(turned - 1.9) < 0.37;
        hull.black.push(...line(p, turned < 0.6 ? 3.2 : rad ? 2.4 : 5, 1.2));
        if (rad) hull.black.push(...line(p, 5, 3.76));
      }
      const r = domeAtY(4.1);
      hull.black.push(
        ...domeLine(range(85, (i, u) => polar(r, 0.52 + (2 * Math.PI - 1.04) * u, 4.1))),
      );
    }
    // forward navigation windows either side of the portal
    for (const s of [-1, 1]) {
      const p = s * 0.72,
        on = { r: [0, -p, 0], p: polar(3.99, p, 3.98).toArray() };
      visor.black.push(xform(block(0.52, 0.2, 0.08, [0, 0, 0], [0, 0, 0], 0.03), on));
      visor.glass.push(
        ...[-0.14, 0.14].map((x) =>
          xform(
            xform(disc(0.065, 0.03, 20, 0.008), { r: [Math.PI / 2, 0, 0], p: [x, 0, -0.045] }),
            on,
          ),
        ),
      );
    }
    // four legs, their shoulder forks and one stow latch each
    const gear = landingGear(g);
    keep("legs", gear.meshes);
    poseLegs(gear, fold, footY);
    for (const a of LN.legs) {
      const f = (q) => legs.ti.push(q.applyMatrix4(new Matrix4().makeRotationY(-a)));
      for (const s of [-1, 1])
        for (const e of [-0.085, 0.085])
          f(
            loft(
              [-0.02, 0.02].map((k) =>
                bevel2(
                  [
                    [3.6, 2.1],
                    [3.86, 2.08],
                    [3.96, 2.26],
                    [4.13, 2.8],
                    [3.7, 2.8],
                  ],
                  0.03,
                  2,
                ).map((p) => V3(p[0], p[1], s * 0.42 + e + k)),
              ),
              { angle: 25 },
            ),
          );
      f(blade(V3(4.08, 2.92, 0), V3(4.74, 2.8, 0), [0.17, 0.42], [0.28, 0.08], V3(0, 0, 1), 0.2));
      for (const s of [-1, 1]) f(block(0.16, 0.07, 0.05, [4.76, 2.8, s * 0.15], [0, 0, 0], 0.012));
    }
    for (const [name, parts] of Object.entries(lists)) keep(name, writeParts(g, parts, name));
    const marks = [];
    for (const s of [-1, 1]) {
      const p = s * 1.37,
        right = V3(0, 1, 0)
          .cross(polar(1, p, 0))
          .normalize()
          .toArray();
      for (const [text, y, w, h] of [
        [id, 3.72, 0.86, 0.24],
        ["TERRAFORMING_PROJECT", 3.5, 0.62, 0.062],
      ])
        marks.push([text, shell, polar(4.0, p, y).toArray(), right, [0, 1, 0], w, h, 0.006]);
    }
    keep("hull", stencil(g, marks));
    const swivels = aiming ? movingSwivels(g, seats) : null;
    return { group: g, shell, swivels, gear, legs: gear.legs, uplink, beacon, sections: groups, ...rig };
  }
  // Hall of TR-Q1. The rover is turned on the spot inside, so the hall is a barrel vault whose rear end is a half
  // dome about the axis of the turntable, wide enough for the rear wheels, which reach 2.05 m from it. Ribs carry the load of the wheel clamps (z ±0.98 from that axis) from
  // the floor into a belt at the height of the outer load ring; white quilted panels keep the hall warm.
  const HALL = { z: -1.2, half: 2.28, floor: 2.02, top: 4.92, bend: 1.0, front: -2.7, belt: [2.74, 2.93], eye: 0.36 };
  function roverHall(bridge) {
    const { z: Z, half: H, floor: F, top: T, bend: B, front, belt, eye } = HALL,
      low = TIER === "low",
      // the section, from the floor over the shoulder to the axis: distance along it -> [offset, height, inward normal]
      wall = T - B - F,
      arc = (Math.PI / 2) * B,
      section = (s) => {
        if (s <= wall) return [H, F + s, -1, 0];
        const a = Math.min((s - wall) / B, Math.PI / 2);
        return [H - B + B * Math.cos(a) - Math.max(0, s - wall - arc), T - B + B * Math.sin(a), -Math.cos(a), -Math.sin(a)];
      },
      // the plan: z along the straight walls, then the angle about the turntable; q runs 0..1 straight, 1..2 round
      place = (q, h, y) => {
        const s = q < 0 ? -1 : 1,
          k = Math.abs(q);
        return k >= 1 ? V3(s * h, y, lerp(Z, front, k - 1)) : V3(s * h * Math.sin((k * Math.PI) / 2), y, Z + h * Math.cos((k * Math.PI) / 2));
      },
      at = (q, s, lift = 0) => {
        const [h, y, nh, ny] = section(s);
        return place(q, h + nh * lift, y + ny * lift);
      },
      z2q = (z) => 1 + (z - Z) / (front - Z),
      deg = (a) => 1 - a / 90;
    const total = wall + arc + H - B,
      ribs = [z2q(front + 0.07), z2q(-1.95), 1, deg(30), deg(70)],
      stations = [...ribs, ...ribs.map((q) => -q).reverse()].sort((a, b) => a - b);
    // quilted panels between the ribs
    const s0 = -0.02,
      bands = [
        [s0, belt[0] - F],
        [belt[1] - F, wall],
        [wall, null],
      ],
      // the ceiling runs to the keel in the straight part and to the hub in the round part
      end = (q) => total - (Math.abs(q) > 1 ? 0.03 : eye - 0.02),
      // round the shoulder in equal steps, the same for ribs and panels
      bendSteps = low ? 3 : 6,
      cells = [];
    for (let i = 1; i < stations.length; i++)
      for (const [a, b] of bands) {
        const [q0, q1] = [stations[i - 1], stations[i]],
          nu = low ? 2 : 6,
          close = b ?? end((q0 + q1) / 2),
          steps = b ? range(low ? 3 : 7, (i, u) => lerp(a, b, u)) : [...range(bendSteps + 1, (i, u) => wall + arc * u), ...(low ? [close] : [lerp(wall + arc, close, 0.34), lerp(wall + arc, close, 0.8), close])],
          nv = steps.length - 1,
          p = (u, v) => {
            const e = (t) => 1 - Math.abs(2 * t - 1) ** 6,
              s = steps[Math.round(v * nv)];
            v = (s - a) / (close - a);
            return at(lerp(q0, q1, u), s, low ? 0.012 : -0.02 + 0.055 * e(u) * e(v));
          },
          t = [];
        for (let m = 0; m < nu; m++)
          for (let k = 0; k < nv; k++) {
            const [A, C, D, E] = [p(m / nu, k / nv), p((m + 1) / nu, k / nv), p((m + 1) / nu, (k + 1) / nv), p(m / nu, (k + 1) / nv)];
            for (const v of [A, D, C, A, E, D]) t.push(v.x, v.y, v.z);
          }
        cells.push(crease(t, 60));
      }
    bridge.white.push(...cells);
    // ribs: deep at the floor, slender in the vault, ending at the ring round the axis
    for (const q of stations) {
      const marks = [0, belt[0] - F, wall * 0.6, ...range(bendSteps + 1, (i, u) => wall + arc * u), lerp(wall + arc, end(q), 0.5), end(q)],
        side = place(q, H, 0).sub(place(q, H - 1, 0)),
        along_ = V3(-side.z, 0, side.x).setLength(0.05),
        rings = marks.map((s) => {
          const d = lerp(0.14, 0.085, Math.min(1, (s / total) * 1.6));
          const outer = at(q, s, -0.03),
            inner = at(q, s, d);
          return [
            outer.clone().add(along_),
            inner.clone().addScaledVector(along_, 0.8),
            inner.clone().addScaledVector(along_, -0.8),
            outer.clone().sub(along_),
          ];
        });
      bridge.ti.push(loft(rings, { angle: 30 }));
    }
    // belt at the height of the load ring
    const path = range(low ? 17 : 33, (i, u) => lerp(-1.96, 1.96, u));
    bridge.ti.push(
      loft(
        path.map((q) =>
          [
            [H + 0.03, belt[0]],
            [H - 0.055, belt[0] + 0.02],
            [H - 0.055, belt[1] - 0.02],
            [H + 0.03, belt[1]],
          ].map(([h, y]) => place(q, h, y)),
        ),
        { angle: 30 },
      ),
    );
    // ceiling: a slim keel along the straight part, and the hub on the axis of the turntable where the ribs meet
    bridge.ti.push(
      box0(0.1, 0.09, Z - front, [0, T - 0.045, (Z + front) / 2]),
      turn([[0, T - 0.1], [eye - 0.06, T - 0.1], [eye, T - 0.05], [eye, T], [0, T]], low ? 20 : 40).translate(0, 0, Z),
    );
    // floor round the turntable, and the two cheeks that close the hall against the portal
    const plan = [
      [-1.62, -3.6],
      [1.62, -3.6],
      [1.62, front],
      [H, front],
      ...range(low ? 9 : 17, (i, u) => [(H + 0.1) * Math.cos(Math.PI * u), Z + (H + 0.1) * Math.sin(Math.PI * u)]),
      [-H, front],
      [-1.62, front],
    ];
    bridge.dark.push(
      floorPlate(plan, 1.97, F),
      ...both(prism([[1.6, F], [H, F], [H, T - B], ...range(low ? 4 : 7, (i, u) => { const a = 0.05 + u * 1.19; return [H - B + B * Math.cos(a), T - B + B * Math.sin(a)]; }), [1.6, T - 0.06]], front - 0.03, front, { c: 0, corner: 0, n: 1 })),
    );
    // umbilical for the parked rover: head and line on the rear wall, clear of the turning rover
    const back = Z + H;
    bridge.ti.push(block(0.5, 0.44, 0.14, [0, 3.2, back - 0.09], [0, 0, 0], 0.03));
    bridge.black.push(
      drum(0.075, 0.05, "z", [0.12, 3.14, back - 0.18], low ? 10 : 20, 0.01),
      pipe([V3(-0.14, 3.1, back - 0.12), V3(-0.14, 2.6, back - 0.12), V3(-0.14, 2.0, back - 0.12)], 0.03, { fillet: 0.1 }),
    );
  }
  // flat plate from a star-shaped outline [x, z] about the first two points' middle
  function floorPlate(plan, y0, y1) {
    const t = [],
      c = [0, -1.9];
    plan.forEach((a, i) => {
      const b = plan[(i + 1) % plan.length];
      t.push(c[0], y1, c[1], b[0], y1, b[1], a[0], y1, a[1]);
      t.push(c[0], y0, c[1], a[0], y0, a[1], b[0], y0, b[1]);
    });
    return crease(t, 30);
  }
  // Bay of TR-Q1: turntable with wheel clamps, and the ramp in the portal
  function roverBay(g, bridge, keep, open, plates) {
    const [x, y, z] = [0.69, 2.04, -1.2]; // wheel track, floor, turntable centre
    const table = new Group();
    table.name = "bay-turntable";
    table.position.set(0, y, z);
    g.add(table);
    bridge.black.push(
      turn(
        [
          [1.6, -0.014],
          [1.645, -0.014],
          [1.645, -0.01],
          [1.6, -0.01],
          [1.6, -0.014],
        ],
        64,
      ).translate(0, y, z),
    );
    keep(
      "bridge",
      mesh(
        table,
        turn(
          [
            [0, -0.022],
            [1.56, -0.022],
            [1.6, -0.014],
            [1.6, -0.006],
            [0, -0.006],
          ],
          64,
        ),
        FIN.ti,
        "bay-turntable-deck",
      ),
      mesh(
        table,
        [
          both(box0(0.4, 0.008, 2.6, [x, -0.004, 0])),
          // slots that guide the clamps, and the sockets of their lock pins
          [-0.98, 0.98].flatMap((k) => [
            ...[-0.07, 0.07].flatMap((o) => both(box0(0.27, 0.008, 0.022, [1.025, -0.004, k + o]))),
            ...both(drum(0.03, 0.008, "y", [0.974, -0.004, k], 16, 0)),
          ]),
        ].flat(),
        FIN.black,
        "bay-turntable-lanes",
      ),
    );
    bridge.black.push(...both(box0(0.4, 0.008, 0.72, [x, y - 0.012, -3.2])));
    // Wheel clamps, one mesh per side because each side closes as one: a triangular frame between a cup on
    // the hub and two shoes under the tread, on a foot. The lock pins are separate, they drop through the
    // foot and the deck. Drawn closed at x 0.927; index.html draws the same clamp (povHoldDowns).
    const hub = 0.29,
      upright = (pts, w, x, c = 0.004) =>
        // outline [z, y] extruded across the axle, w wide around x
        xform(prism(pts, -w / 2, w / 2, { c, corner: 0.004, n: 1 }), {
          r: [0, Math.PI / 2, 0],
          p: [x, 0, 0],
        });
    const clampParts = (s) => {
      const parts = [
        drum(0.062, 0.04, "x", [0, hub, 0], seg(24)),
        drum(0.054, 0.042, "x", [-s * 0.107, hub, 0], seg(24), 0.004),
        drum(0.026, 0.131, "x", [-s * 0.0205, hub, 0], seg(16), 0.003),
        block(0.034, 0.044, 0.454, [0, 0.053, 0], [0, 0, 0], 0.004),
        drum(0.027, 0.11, "y", [s * 0.047, 0.085, 0], seg(16), 0.003),
        xform(
          prism(
            [
              [-0.055, -0.12],
              [0.02, -0.1],
              [0.078, -0.042],
              [0.078, 0.042],
              [0.02, 0.1],
              [-0.055, 0.12],
            ].map(([a, b]) => [s * a, b]),
            -0.015,
            0.015,
            { c: 0.004, corner: 0.006, n: 1 },
          ),
          { r: [Math.PI / 2, 0, 0], p: [0, 0.0165, 0] },
        ),
      ];
      for (const w of [-1, 1]) {
        const [cz, cy] = [w * 0.227, 0.086],
          l = Math.hypot(cz, cy - hub),
          [nz, ny] = [(w * (hub - cy)) / l, Math.abs(cz) / l];
        parts.push(
          drum(0.055, 0.04, "x", [0, cy, cz], seg(20)),
          upright(
            [
              [-nz * 0.062, hub + ny * 0.062],
              [-(cz + nz * 0.055), cy + ny * 0.055],
              [-(cz - nz * 0.012), cy - ny * 0.012],
              [nz * 0.012, hub - ny * 0.012],
            ],
            0.034,
            0,
          ),
        );
        for (let i = 0; i < 3; i++) {
          const at = (k, r) => {
            const f = ((39 + 6 * k) * Math.PI) / 180;
            return [-w * r * Math.sin(f), hub - r * Math.cos(f)];
          };
          parts.push(
            upright(
              [at(i, 0.293), at(i + 1, 0.293), at(i + 1, 0.317), at(i, 0.317)],
              0.22,
              -s * 0.13,
              0,
            ),
          );
        }
      }
      return parts;
    };
    const pinParts = (s) => [
      drum(0.015, 0.29, "y", [s * 0.047, 0.015, 0], seg(12), 0.002),
      drum(0.025, 0.022, "y", [s * 0.047, 0.171, 0], seg(16), 0.003),
    ];
    const perSide = (build, mat, name) =>
      [-1, 1].map((s) => {
        const m = mesh(
          table,
          [-0.98, 0.98].flatMap((k) => build(s).map((q) => q.translate(0, 0, k))),
          mat,
          name,
        );
        Object.assign(m.userData, { side: s, designRole: name });
        m.position.x = s * 1.15;
        keep("bridge", m);
        return m;
      });
    const clamps = perSide(clampParts, FIN.ti, "wheel-hold-down"),
      pins = perSide(pinParts, FIN.bright, "wheel-hold-down-pin");
    for (const m of pins) m.position.y = 0.13;
    return { turntable: table, holdDowns: clamps, holdDownPins: pins, ramp: bayRamp(g, open, plates) };
  }
  // Ramp in the portal: today's plate size and hinge, one ribbed panel per plate; the pages clone the first plate
  function bayRamp(g, open = 0, plates = 1) {
    const PL = 2.74,
      pivot = new Group(),
      plate = new Group();
    pivot.name = "bay-ramp";
    plate.name = "survey-ramp-section";
    pivot.position.set(0, 2.04, -3.78);
    g.add(pivot);
    pivot.add(plate);
    const t = [
        block(3.14, 0.08, PL, [0, -0.04, -PL / 2], [0, 0, 0], 0.015),
        ...both(block(0.07, 0.12, PL - 0.04, [1.53, 0, -PL / 2], [0, 0, 0], 0.015)),
      ],
      b = [],
      n = TIER === "low" ? 0 : 15;
    for (const s of [-1, 1]) {
      b.push(box0(0.44, 0.008, PL - 0.16, [s * 0.69, 0.001, -PL / 2]));
      for (let i = 0; i < n; i++)
        t.push(box0(0.42, 0.012, 0.022, [s * 0.69, 0.005, -0.2 - (i * (PL - 0.4)) / (n - 1)]));
    }
    mesh(
      plate,
      t,
      finish("ramp", () => FIN.ti),
      "ramp-plate",
    );
    mesh(
      plate,
      b,
      finish("ramp-track", () => FIN.black),
      "ramp-tracks",
    );
    const len = 4.9 / Math.cos(LN.rampAngle),
      step = (len - PL) / (plates - 1 || 1);
    pivot.rotation.x = open ? LN.rampAngle : Math.PI / 2;
    if (open)
      for (let i = 1; i < plates; i++) {
        const next = plate.clone();
        next.position.set(0, -0.018 * i, -step * i);
        pivot.add(next);
      }
    return { pivot, plate };
  }
  // Communications: post on the crown, two-axis drive, shallow reflector
  function antenna(g, crown, keep) {
    const root = new Group(),
      azimuth = new Group(),
      elevation = new Group(),
      [x, y, z] = LN.antenna;
    root.name = "uplink";
    root.position.set(x, y, z);
    azimuth.name = "uplink-azimuth";
    elevation.name = "uplink-elevation";
    elevation.position.y = 0.46;
    g.add(root);
    root.add(azimuth);
    azimuth.add(elevation);
    crown.ti.push(
      turn(
        [
          [0, 0],
          [0.2, 0],
          [0.13, 0.12],
          [0.1, 0.3],
          [0, 0.3],
        ],
        20,
      ).translate(x, y, z),
    );
    keep(
      "crown",
      mesh(
        azimuth,
        [
          turn(
            [
              [0, 0.29],
              [0.115, 0.29],
              [0.115, 0.34],
              [0.07, 0.36],
              [0, 0.36],
            ],
            20,
          ),
          ...[-1, 1].map((s) =>
            blade(
              V3(0, 0.32, s * 0.085),
              V3(0, 0.49, s * 0.085),
              [0.13, 0.028],
              [0.08, 0.028],
              V3(1, 0, 0),
              0.2,
            ),
          ),
        ],
        FIN.ti,
        "uplink-yoke",
      ),
    );
    const rim = turn(
      [
        [0, 0],
        [0.2, 0.012],
        [0.42, 0.055],
        [0.62, 0.122],
        [0.64, 0.125],
        [0.64, 0.14],
        [0.61, 0.142],
        [0.42, 0.078],
        [0.2, 0.034],
        [0, 0.022],
      ],
      44,
      { angle: 40 },
    );
    const feed = [
      ...range(3, (i) => {
        const a = (i * 2 * Math.PI) / 3;
        return rod(
          V3(0.44 * Math.cos(a), 0.07, 0.44 * Math.sin(a)),
          V3(0, 0.36, 0),
          0.009,
          0.009,
          6,
        );
      }),
      turn(
        [
          [0, 0.33],
          [0.05, 0.33],
          [0.05, 0.4],
          [0, 0.4],
        ],
        14,
      ),
    ];
    keep(
      "crown",
      mesh(
        elevation,
        [rim, ...feed].map((q) => q.translate(0, 0.07, 0)),
        FIN.white,
        "uplink-reflector",
      ),
      mesh(
        elevation,
        [
          drum(0.062, 0.2, "z", [0, 0, 0], 18, 0.01),
          turn(
            [
              [0, 0],
              [0.05, 0],
              [0.09, 0.08],
              [0, 0.08],
            ],
            16,
          ),
        ],
        FIN.dark,
        "uplink-drive",
      ),
    );
    azimuth.rotation.y = 0.6;
    elevation.rotation.z = -0.42;
    return { root, azimuth, elevation };
  }
  // ---- working bays of TR-Q2, TR-Q3, TR-Q4: same hull, one insert each ------------------------------
  // The insert of TR-Q3 and TR-Q4 hangs on a rack hinged at the starboard jamb. pose(open, working) opens the
  // door, swings the rack aside while the cart rolls out, then seats it again and unfolds the arm.
  function bayInsert(g, id, kind, { white, ti, dark, black, bright }) {
    const O = [0, 2.04, -3.78],
      at = (q) => q.translate(...O);
    if (kind === "reserve") {
      // two-piece service door, seated in the portal
      white.push(
        at(
          xform(prism(rect2(3.18, 1.92), -0.07, 0.05, { c: 0.02, corner: 0.09, n: 3 }), {
            p: [0, 1.83, 0],
          }),
        ),
        at(
          xform(prism(rect2(3.18, 0.78), -0.07, 0.05, { c: 0.02, corner: 0.09, n: 3 }), {
            p: [0, 0.45, 0],
          }),
        ),
      );
      dark.push(at(box0(3.2, 2.86, 0.06, [0, 1.42, 0.08])));
      bright.push(at(drum(0.19, 0.08, "z", [0.95, 0.45, -0.1], 28, 0.012)));
      black.push(at(drum(0.13, 0.03, "z", [0.95, 0.45, -0.145], 24, 0.006)));
      for (const s of [-1, 1])
        for (const y of [0.45, 1.2, 2.45])
          ti.push(at(block(0.1, 0.24, 0.12, [s * 1.52, y, -0.08], [0, 0, 0], 0.02)));
      return {};
    }
    const hinge = [1.48, 0, -0.22],
      rack = new Group();
    rack.name = id + "-work-rack";
    rack.position.set(O[0] + hinge[0], O[1], O[2] + hinge[2]);
    g.add(rack);
    const own = partList(),
      seat = (q) => q.translate(-hinge[0], 0, -hinge[2]);
    const smooth = (t) => {
      const x = Math.max(0, Math.min(1, t));
      return x * x * (3 - 2 * x);
    };
    let door = null,
      shoulder = null,
      elbow = null,
      contact = null;
    if (kind === "power") {
      // everything stays above y 0.88: the power cart rolls out under it
      own.dark.push(
        seat(box0(3.0, 1.94, 0.08, [0, 1.85, 0.62])),
        seat(block(1.6, 1.66, 0.54, [0.55, 1.76, 0.9], [0, 0, 0], 0.06)),
      );
      // cable reel: flanged drum on two cheeks, with the lead running to its own parked plug. It sits deep enough
      // for the door to close flat on the portal.
      const n = 13,
        turns = [];
      for (let i = 0; i < n; i++) {
        const x = -0.62 + (i * 1.24) / (n - 1),
          h = 0.62 / (n - 1);
        turns.push([0.52, x - h], [0.565, x - h * 0.4], [0.565, x + h * 0.4]);
      }
      turns.push([0.52, 0.67]);
      own.black.push(
        seat(
          xform(turn([[0, -0.67], ...turns, [0, 0.67]], 40, { angle: 30 }), {
            r: AX.x,
            p: [0.55, 1.76, 0.5],
          }),
        ),
      );
      for (const x of [-0.13, 1.23]) {
        own.ti.push(
          seat(
            xform(
              turn(
                [
                  [0, -0.03],
                  [0.62, -0.03],
                  [0.64, -0.01],
                  [0.64, 0.01],
                  [0.62, 0.03],
                  [0, 0.03],
                ],
                44,
                { angle: 30 },
              ),
              { r: AX.x, p: [x, 1.76, 0.5] },
            ),
          ),
          seat(block(0.12, 0.34, 0.6, [x + (x < 0.5 ? -0.1 : 0.1), 1.76, 0.6], [0, 0, 0], 0.03)),
        );
        own.dark.push(
          seat(drum(0.16, 0.1, "x", [x + (x < 0.5 ? -0.13 : 0.13), 1.76, 0.5], 22, 0.02)),
        );
      }
      own.white.push(seat(block(0.84, 1.5, 0.5, [-0.98, 1.72, 0.3], [0, 0, 0], 0.05)));
      own.dark.push(seat(drum(0.25, 0.09, "z", [-0.98, 1.68, 0.02], 32, 0.015)));
      mesh(
        rack,
        [
          [-0.08, -0.05],
          [0.08, -0.05],
          [0, 0.09],
        ].map(([x, y]) => seat(drum(0.036, 0.06, "z", [-0.98 + x, 1.68 + y, -0.05], 14, 0.006))),
        FIN.brass,
        "terminal-pins",
      );
      const lamp = mesh(
        rack,
        [seat(block(0.5, 0.07, 0.03, [-0.98, 2.16, 0.045], [0, 0, 0], 0.01))],
        FIN.indicator,
        "TR-Q3-terminal-indicator",
      );
      lamp.castShadow = false;
      own.ti.push(seat(block(1.36, 0.1, 0.16, [0.55, 0.95, 0], [0, 0, 0], 0.02))); // level-wind guide
      own.dark.push(seat(block(0.16, 0.2, 0.22, [0.2, 0.97, -0.02], [0, 0, 0], 0.03)));
      own.black.push(
        seat(
          pipe(
            [
              V3(0.2, 1.36, 0.13),
              V3(0.2, 0.95, -0.04),
              V3(-0.98, 0.95, -0.04),
              V3(-0.98, 1.0, 0.06),
            ],
            0.042,
            { fillet: 0.1 },
          ),
        ),
        seat(drum(0.1, 0.16, "y", [-0.98, 0.98, 0.06], 18, 0.02)),
      );
      own.white.push(seat(block(0.3, 0.1, 0.34, [-0.98, 0.94, 0.12], [0, 0, 0], 0.02))); // rest of the parked plug, under the terminal
      // the rack turns on a post at the starboard jamb: two brackets on the portal, two arms to its back plate
      own.ti.push(seat(drum(0.034, 1.96, "y", [hinge[0], 1.8, hinge[2]], 16, 0.006)));
      for (const y of [0.98, 2.62]) {
        own.ti.push(seat(block(0.05, 0.12, 0.84, [1.462, y, 0.2], [0, 0, 0], 0.01)));
        ti.push(at(block(0.18, 0.09, 0.066, [1.58, y - 0.12, hinge[2] + 0.004], [0, 0, 0], 0.01)));
      }
      // the door leaf hangs from two hinges on the port jamb and closes on the rim of the portal; its inner panel enters the opening
      const d = (door = new Group());
      d.name = "service-door";
      d.position.set(-1.8, O[1], O[2] - 0.34);
      g.add(d);
      for (const y of [0.5, 2.34])
        ti.push(at(block(0.2, 0.12, 0.18, [-1.86, y, -0.3], [0, 0, 0], 0.02)));
      mesh(
        d,
        [
          xform(prism(rect2(3.52, 3.06), -0.05, 0.05, { c: 0.018, corner: 0.26, n: 4 }), {
            p: [1.8, 1.42, 0],
          }),
        ],
        FIN.white,
        "door-skin",
      );
      mesh(
        d,
        [
          xform(prism(rect2(3.2, 2.76), 0.05, 0.08, { c: 0.01, corner: 0.12, n: 4 }), {
            p: [1.8, 1.42, 0],
          }),
          ...[0.5, 2.34].flatMap((y) => [
            drum(0.075, 0.34, "y", [0, y, 0], 16, 0.012),
            block(0.5, 0.12, 0.13, [0.24, y, 0], [0, 0, 0], 0.02),
          ]),
        ],
        FIN.ti,
        "door-frame",
      );
    } else {
      // assembly: one arm on a turned base, folded through the open face
      own.dark.push(seat(box0(2.96, 2.76, 0.4, [0, 1.42, 0.43])));
      own.white.push(
        seat(
          xform(prism(rect2(3.16, 2.8), 0.1, 0.24, { c: 0.02, corner: 0.09, n: 3 }), {
            p: [0, 1.42, 0],
          }),
        ),
      );
      own.black.push(
        seat(
          xform(prism(rect2(1.5, 1.5), 0.075, 0.12, { c: 0.01, corner: 0.2, n: 4 }), {
            p: [0.11, 1.57, 0],
          }),
        ),
      );
      own.ti.push(
        seat(
          xform(
            turn(
              [
                [0, 0],
                [0.56, 0],
                [0.56, 0.05],
                [0.46, 0.09],
                [0.42, 0.24],
                [0, 0.24],
              ],
              36,
              { angle: 30 },
            ),
            { r: [-Math.PI / 2, 0, 0], p: [0.11, 1.57, 0.1] },
          ),
        ),
      );
      for (const s of [-1, 1])
        for (const y of [0.35, 2.5])
          own.ti.push(seat(block(0.3, 0.22, 0.09, [s * 1.5, y, 0.1], [0, 0, 0], 0.03)));
      const sh = (shoulder = new Group());
      sh.name = "assembly-arm";
      sh.position.set(0.11 - hinge[0], 1.57, -0.17 - hinge[2]);
      rack.add(sh);
      const el = (elbow = new Group());
      el.position.set(0, 0, -0.94);
      sh.add(el);
      mesh(
        sh,
        [drum(0.3, 0.62, "x", [0, 0, 0], 30, 0.04), drum(0.23, 0.56, "x", [0, 0, -0.94], 26, 0.03)],
        FIN.dark,
        "arm-drives",
      );
      mesh(
        sh,
        [blade(V3(0, 0, -0.22), V3(0, 0, -0.78), [0.36, 0.4], [0.3, 0.32], V3(1, 0, 0), 0.25)],
        FIN.white,
        "arm-upper",
      );
      mesh(
        sh,
        [
          drum(0.17, 0.68, "x", [0, 0, 0], 24, 0.03),
          drum(0.13, 0.62, "x", [0, 0, -0.94], 22, 0.02),
        ],
        FIN.ti,
        "arm-pins",
      );
      mesh(
        el,
        [blade(V3(0, 0, -0.16), V3(0, 0, -0.9), [0.27, 0.29], [0.22, 0.23], V3(1, 0, 0), 0.25)],
        FIN.white,
        "arm-fore",
      );
      mesh(
        el,
        [
          xform(
            turn(
              [
                [0, 0],
                [0.16, 0],
                [0.24, 0.12],
                [0.26, 0.4],
                [0.22, 0.46],
                [0, 0.46],
              ],
              28,
              { angle: 30 },
            ),
            { r: [-Math.PI / 2, 0, 0], p: [0, 0, -0.86] },
          ),
        ],
        FIN.dark,
        "TR-Q4-manipulator-socket",
      );
      mesh(
        el,
        [
          ...both(rod(V3(0.17, 0, -1.28), V3(0.17, 0, -1.6), 0.034, 0.026, 12)),
          drum(0.12, 0.05, "z", [0, 0, -1.33], 22, 0.01),
        ],
        FIN.ti,
        "locating-pins",
      );
      contact = new Group();
      contact.name = "TR-Q4-manipulator-socket";
      contact.position.z = -1.355;
      el.add(contact); // centre of the socket face
    }
    writeParts(rack, own, "bay-insert");
    const ramp = bayRamp(g);
    ramp.pivot.visible = false; // the pages run it out for the cart
    const pose = (open, working = open) => {
      rack.rotation.y = -1.75 * (door ? smooth((open - 0.48) / 0.52) : open) * (1 - working);
      if (door) door.rotation.y = 1.96 * smooth(open / 0.48);
      if (!shoulder) return;
      const swing = smooth((working - 0.68) / 0.32);
      shoulder.rotation.x = lerp(1.34, 0.36, swing);
      elbow.rotation.x = lerp(-2.68, -0.87, swing);
    };
    pose(1);
    return { ramp, bay: { group: rack, contact, pose } };
  }
  // TR-Q4 drive: one forged fork per foot carries a vertical slide; the wheel rides on it from its stowed height
  // down to the ground. place(i, foot, side, ankle, axle, steer, roll) puts one unit together.
  function buildDrive(parent) {
    const R = 0.703,
      HALF = 0.225,
      tyre = xform(
        turn(
          [
            [0.42, -0.18],
            [0.5, -HALF],
            [0.6, -HALF],
            [0.675, -0.18],
            [0.7, -0.12],
            [0.7, 0.12],
            [0.675, 0.18],
            [0.6, HALF],
            [0.5, HALF],
            [0.42, 0.18],
          ],
          seg(48, 24),
          { angle: 60, open: true },
        ),
        { r: AX.x },
      );
    const rim = [
      xform(
        turn(
          [
            [0.38, 0.13],
            [0.45, 0.19],
            [0.47, 0.19],
            [0.47, 0.17],
            [0.4, 0.12],
            [0.4, -0.12],
            [0.47, -0.17],
            [0.47, -0.19],
            [0.45, -0.19],
            [0.38, -0.13],
            [0.38, 0.13],
          ],
          seg(40, 20),
          { angle: 35 },
        ),
        { r: AX.x },
      ),
    ];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3,
        u = V3(0, Math.cos(a), Math.sin(a));
      rim.push(
        blade(
          V3(0.1, 0, 0).addScaledVector(u, 0.12),
          V3(0.06, 0, 0).addScaledVector(u, 0.39),
          [0.17, 0.07],
          [0.12, 0.05],
          V3(0, -Math.sin(a), Math.cos(a)),
          0.25,
        ),
      );
    }
    const lugs = meshTyre(0.7, 0.45, { lugs: TIER === "low" ? 12 : 18, lug: 0.03 }).lugs;
    const collar = (y) =>
      xform(
        turn(
          [
            [0.17, 0],
            [0.2, 0],
            [0.2, 0.08],
            [0.17, 0.08],
            [0.17, 0],
          ],
          24,
        ),
        { p: [0.72, y, 0] },
      );
    const parts = {
      fork: movable(
        parent,
        [
          blade(V3(0.04, 0.14, 0), V3(0.74, 0.3, 0), [0.62, 0.24], [0.36, 0.3], V3(0, 0, 1), 0.25),
          collar(0.46),
          collar(1.3),
        ],
        FIN.ti,
        "q4-drive-forks",
        4,
      ),
      slide: movable(
        parent,
        xform(
          turn(
            [
              [0, 0],
              [0.15, 0],
              [0.17, 0.03],
              [0.17, 1.42],
              [0.14, 1.46],
              [0, 1.46],
            ],
            24,
            { angle: 35 },
          ),
          { p: [0.72, 0.06, 0] },
        ),
        FIN.dark,
        "q4-drive-slides",
        4,
      ),
      ram: movable(
        parent,
        rod(V3(0, 0, 0), V3(0, 1, 0), 0.105, 0.105, 18),
        FIN.bright,
        "q4-drive-rams",
        4,
      ),
      carriage: movable(
        parent,
        [
          block(0.24, 0.42, 0.3, [-0.39, 0, 0], [0, 0, 0], 0.04),
          xform(disc(0.13, 0.34, 20, 0.015), { r: AX.x, p: [-0.29, 0, 0] }),
        ],
        FIN.ti,
        "q4-drive-carriages",
        4,
      ),
      tyre: movable(parent, tyre, tyreFinish(R, 56), "q4-drive-wheel", 4),
      rim: mirroredWheels(
        parent,
        [...rim, ...lugs],
        FIN.ti,
        "q4-rims",
        LN.legs.map((a) => Math.sign(Math.cos(a))),
      ),
      hub: movable(
        parent,
        xform(
          turn(
            [
              [0, 0.17],
              [0.1, 0.17],
              [0.15, 0.13],
              [0.16, 0],
              [0.16, -0.22],
              [0.12, -0.25],
              [0, -0.25],
            ],
            26,
          ),
          { r: AX.x },
        ),
        FIN.dark,
        "q4-wheel-motors",
        4,
      ),
    };
    const UP = V3(0, 1, 0),
      out = new Quaternion(),
      turned = new Quaternion(),
      rolled = new Quaternion(),
      at = V3(0, 0, 0),
      size = V3(1, 1, 1),
      m = new Matrix4();
    function place(i, x, z, ankle, axle, steer = 0, roll = 0) {
      const side = Math.sign(x);
      out.setFromAxisAngle(UP, side > 0 ? 0 : Math.PI);
      m.compose(at.set(x, ankle, z), out, size);
      parts.fork.set(i, m);
      parts.slide.set(i, m);
      // below the slide the ram is out; above it the carriage hides it
      const low = Math.min(ankle + 0.06, axle),
        length = Math.max(0.05, ankle + 0.3 - low);
      parts.ram.set(i, m.compose(at.set(x + side * 0.72, low, z), out, size.set(1, length, 1)));
      size.set(1, 1, 1);
      at.set(x + side * 1.13, axle, z);
      parts.carriage.set(i, m.compose(at, out, size));
      turned.setFromAxisAngle(UP, steer);
      rolled.setFromAxisAngle(AXLE, roll);
      turned.multiply(rolled);
      parts.tyre.set(i, m.compose(at, turned, size));
      parts.rim.set(i, m); // rolling direction is the same on both sides
      parts.hub.set(
        i,
        m.compose(at, turned.setFromAxisAngle(UP, steer + (side > 0 ? 0 : Math.PI)), size),
      );
    }
    // points of the tread, for finding the first contact on uneven ground
    const tread = [
      ...new Map(
        [tyre, ...lugs].flatMap((q) => {
          const p = q.attributes.position.array,
            list = [];
          for (let i = 0; i < p.length; i += 3)
            if (Math.hypot(p[i + 1], p[i + 2]) > 0.66)
              list.push([
                [p[i], p[i + 1], p[i + 2]].map((v) => Math.round(v * 1e4)).join(),
                V3(p[i], p[i + 1], p[i + 2]),
              ]);
          return list;
        }),
      ).values(),
    ];
    return { place, tread, wheelRadius: 0.73, reach: 1.13 };
  }
  const AXLE = V3(1, 0, 0);
  // ---- H-01, crew ferry: the family's legs and load ring under a pressurised cabin at today's size ---
  const CABIN = [
    [3.14, 2.4],
    [3.15, 2.5],
    [3.15, 3.1],
    [3.14, 3.58],
    [3.08, 3.8],
    [2.95, 4.02],
    [2.72, 4.26],
    [2.38, 4.5],
    [1.9, 4.7],
    [1.35, 4.82],
    [1.0, 4.86],
  ];
  const HOLD = [
    [3.14, 1.98],
    [3.1, 1.74],
    [2.98, 1.52],
    [2.74, 1.37],
    [2.44, 1.3],
  ];
  // poseStairs(open, rise, railOpen, hatchOpen) lowers the stair to `rise` below the sill, raises the hand rails
  // and slides the hatch leaf aside. The nine treads stay level on uneven ground.
  function buildFerry({ stairs = 0, hatch = 0 } = {}) {
    const g = new Group();
    g.name = "H-01 / CREW TRANSFER";
    const white = [],
      ti = [],
      dark = [],
      black = [],
      glass = [],
      bright = [],
      open = Math.asin(0.96 / 3.15),
      PI = Math.PI;
    const per = TIER === "high" ? 2 : 1,
      cab = smoothProfile(CABIN, per),
      hold = smoothProfile(HOLD, per).reverse();
    const rAt = (y) => {
      for (let i = 1; i < cab.length; i++)
        if (y <= cab[i][1])
          return lerp(
            cab[i - 1][0],
            cab[i][0],
            (y - cab[i - 1][1]) / (cab[i][1] - cab[i - 1][1] || 1),
          );
      return 1;
    };
    const nAt = (phi, y) => {
      const s = (rAt(y + 0.03) - rAt(y - 0.03)) / 0.06,
        l = Math.hypot(1, s);
      return V3(Math.sin(phi) / l, -s / l, -Math.cos(phi) / l);
    };
    const on = (phi, y, k = 0) => polar(rAt(y), phi, y).addScaledVector(nAt(phi, y), k),
      away = (p) => V3(p.x, 0.4 * p.y, p.z);
    // the opening in the shell ends inside the thickness of the portal frame, rounded corners included
    const at = (list, y) => {
        const i = list.findIndex((p, k) => k && (p[1] - y) * (list[k - 1][1] - y) <= 0),
          [a, b] = [list[i - 1], list[i]];
        return [
          ...list.slice(0, i),
          [lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1])), y],
          ...list.slice(i),
        ];
      },
      edge = () => 0.9;
    const shell = mesh(
      g,
      shellOfRevolution(at(cab, 3.9), { cut: [1, 3.9], edge, n: 64 }),
      FIN.white,
      "pressure-cabin",
    );
    mesh(
      g,
      [
        shellOfRevolution(at(hold, 1.6), { cut: [1.6, 5], edge, n: 64 }),
        turn(
          [
            [0, 1.3],
            [2.46, 1.3],
            [2.46, 1.34],
            [0, 1.34],
          ],
          40,
        ),
      ],
      FIN.dark,
      "exhaust-bowl",
    );
    // load ring at the floor of the cabin; four box outriggers carry it to the shoulders of the family legs
    {
      const R = 3.17,
        y0 = 1.98,
        y1 = 2.4,
        sec = bevel2(
          [
            [R - 0.2, y0],
            [R + 0.02, y0],
            [R + 0.05, y0 + 0.08],
            [R + 0.05, y1 - 0.08],
            [R + 0.02, y1],
            [R - 0.2, y1],
          ],
          0.02,
          2,
        ),
        N = seg(76, 28),
        o = open - 0.01; // ends inside the portal frame
      ti.push(
        loft(
          range(N + 1, (i, u) => sec.map(([r, y]) => polar(r, o + (2 * PI - 2 * o) * u, y))),
          { angle: 25 },
        ),
      );
    }
    for (const a of LN.legs) {
      const f = (q) => ti.push(q.applyMatrix4(new Matrix4().makeRotationY(-a)));
      for (const s of [-1, 1])
        for (const e of [-0.085, 0.085])
          f(
            loft(
              [-0.02, 0.02].map((k) =>
                bevel2(
                  [
                    [3.05, 2.0],
                    [3.86, 2.08],
                    [3.97, 2.24],
                    [4.14, 2.84],
                    [4.02, 2.92],
                    [3.05, 2.52],
                  ],
                  0.03,
                  2,
                ).map((p) => V3(p[0], p[1], s * 0.42 + e + k)),
              ),
              { angle: 25 },
            ),
          );
      f(blade(V3(3.08, 2.52, 0), V3(4.08, 2.92, 0), [1.02, 0.05], [1.02, 0.05], V3(0, 0, 1), 0.2));
      f(blade(V3(3.1, 2.1, 0), V3(3.74, 2.13, 0), [0.8, 0.06], [0.8, 0.06], V3(0, 0, 1), 0.2));
    }
    // water wall: two belts of sixteen cells, below and above the window line
    {
      const n = 16,
        sub = TIER === "low" ? 2 : 4,
        o = open + 0.1,
        W = 2 * PI - 2 * o;
      for (const [a, b, rows] of [
        [2.5, 3.08, 5],
        [3.72, 4.32, 5],
      ])
        white.push(
          sheet(
            range(TIER === "low" ? 4 : rows + 1, (j, v) =>
              range(n * sub + 1, (i) => {
                const u = (i % sub) / sub,
                  e = Math.sin(PI * v) ** 0.55,
                  k = Math.sin(PI * u) ** 0.6;
                return on(
                  o + (W * i) / (n * sub),
                  lerp(a, b, v),
                  j === 0 || v === 1 || i === 0 || i === n * sub
                    ? -0.02
                    : 0.01 + 0.085 * e * (0.3 + 0.7 * k),
                );
              }),
            ),
            away,
            40,
          ),
        );
    }
    // window line: one dark frame each side of the hatch, thick panes set in it
    const pane = (phi, y, w, h) =>
      glass.push(
        xform(block(w, h, 0.03, [0, 0, 0], [0, 0, 0], 0.008), {
          r: [0, -phi, 0],
          p: polar(3.15 + 0.045, phi, y).toArray(),
        }),
      );
    for (const s of [-1, 1]) {
      const a0 = 0.47,
        a1 = 2.12,
        n = seg(20, 8),
        rows = [
          [3.2, -0.02],
          [3.22, 0.045],
          [3.52, 0.045],
          [3.54, -0.02],
        ];
      black.push(
        sheet(
          rows.map(([y, k]) => range(n + 1, (i, u) => on(s * lerp(a0, a1, u), y, k))),
          away,
          30,
        ),
      );
      for (const e of [a0, a1])
        black.push(
          xform(box0(0.03, 0.34, 0.07), { r: [0, -s * e, 0], p: on(s * e, 3.37, 0.012).toArray() }),
        );
      for (const p of [0.64, 0.98, 1.32, 1.66, 1.98]) pane(s * p, 3.37, 0.7, 0.19);
    }
    // hatch portal: sill and floor stay at z -3.18, y 1.74
    const fr = (hw, yb, yt, r, z) =>
      bevel2(
        [
          [-hw, yb],
          [hw, yb],
          [hw, yt],
          [-hw, yt],
        ],
        r,
        4,
      ).map((p) => V3(p[0], p[1], z));
    const tube = (A, B) => {
      const t = [],
        n = A.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        for (const v of [A[i], A[j], B[j], A[i], B[j], B[i]]) t.push(v.x, v.y, v.z);
      }
      return t;
    };
    const Of = [
        fr(1.0, 1.52, 4.0, 0.28, -2.3),
        fr(1.0, 1.52, 4.0, 0.28, -3.2),
        fr(0.96, 1.56, 3.96, 0.25, -3.26),
      ],
      If = [
        fr(0.78, 1.68, 3.8, 0.18, -3.26),
        fr(0.74, 1.71, 3.76, 0.16, -3.2),
        fr(0.74, 1.71, 3.76, 0.16, -2.3),
      ];
    ti.push(
      crease(
        [
          ...tube(Of[1], Of[0]),
          ...tube(Of[2], Of[1]),
          ...tube(If[0], Of[2]),
          ...tube(If[1], If[0]),
          ...tube(If[2], If[1]),
        ],
        28,
      ),
      box0(1.5, 0.06, 1.5, [0, 1.71, -2.45]),
    );
    dark.push(
      box0(1.6, 2.2, 0.06, [0, 2.75, -1.75]),
      box0(0.05, 2.2, 1.0, [-0.77, 2.75, -2.25]),
      box0(0.05, 2.2, 1.0, [0.77, 2.75, -2.25]),
      box0(1.6, 0.05, 1.0, [0, 3.79, -2.25]),
    );
    const leaf = new Group();
    leaf.name = "ferry-hatch-leaf";
    g.add(leaf); // slides aside on one overhead rail
    mesh(
      leaf,
      [
        xform(prism(rect2(1.44, 2.06), -0.045, 0.045, { c: 0.018, corner: 0.17, n: 4 }), {
          p: [0, 2.74, -3.36],
        }),
      ],
      FIN.white,
      "ferry-hatch-skin",
    );
    mesh(
      leaf,
      [
        drum(0.1, 0.05, "z", [-0.42, 2.74, -3.43], 22, 0.01),
        blade(
          V3(-0.42, 2.74, -3.45),
          V3(-0.2, 2.74, -3.45),
          [0.05, 0.03],
          [0.04, 0.03],
          V3(0, 1, 0),
          0.2,
        ),
        ...[-0.45, 0.45].map((x) => block(0.1, 0.24, 0.05, [x, 3.8, -3.39], [0, 0, 0], 0.012)),
      ],
      FIN.ti,
      "ferry-hatch-hangers",
    );
    mesh(
      leaf,
      [xform(block(0.42, 0.13, 0.03, [0, 0, 0], [0, 0, 0], 0.02), { p: [0, 3.3, -3.41] })],
      FIN.black,
      "ferry-hatch-port",
    );
    ti.push(block(2.9, 0.1, 0.15, [0.8, 3.9, -3.32], [0, 0, 0], 0.015));
    ti.push(
      blade(V3(2.12, 3.9, -3.3), V3(1.86, 3.88, -2.3), [0.1, 0.12], [0.1, 0.16], V3(0, 1, 0), 0.2),
    );
    // folding stair, drawn along its own -z from the hinge at the sill
    const dock = { floorY: 1.74, hatchZ: -3.18, entryZ: -5.98, halfWidth: 0.64 },
      run = dock.hatchZ - dock.entryZ,
      nominalLength = Math.hypot(run, dock.floorY),
      pitch0 = Math.atan2(dock.floorY, run);
    const ramp = new Group(),
      handrails = new Group();
    ramp.name = "ferry-folding-air-stair";
    handrails.name = "ferry-stair-handrails";
    ramp.position.set(0, dock.floorY, dock.hatchZ);
    g.add(ramp);
    ramp.add(handrails);
    handrails.matrixAutoUpdate = false;
    const TREADS = 9,
      along0 = (i) => (-(i + 0.5) * nominalLength) / TREADS;
    {
      const stair = [],
        rails = [],
        L = nominalLength,
        H = 0.95;
      for (const s of [-1, 1]) {
        stair.push(
          blade(
            V3(s * 0.6, -0.07, 0),
            V3(s * 0.6, -0.02, -L),
            [0.05, 0.2],
            [0.05, 0.13],
            V3(1, 0, 0),
            0.2,
          ),
          drum(0.06, 0.07, "x", [s * 0.6, 0, -L + 0.02], 16, 0.01),
        );
        // hand rail: drawn upright, then leaned so that its posts end up vertical
        rails.push(
          pipe(
            [
              V3(s * 0.65, 0, -0.2),
              V3(s * 0.65, H, -0.2),
              V3(s * 0.65, H, -L + 0.12),
              V3(s * 0.65, 0, -L + 0.12),
            ],
            0.02,
            { fillet: 0.13, n: 8 },
          ),
          ...[0.36, 0.67].map((f) =>
            rod(V3(s * 0.65, 0, -L * f), V3(s * 0.65, H, -L * f), 0.015, 0.015, 8),
          ),
        );
      }
      mesh(ramp, stair, FIN.ti, "ferry-stair-stringers");
      mesh(handrails, rails, FIN.bright, "ferry-stair-grips");
    }
    const treads = movable(
        ramp,
        [block(1.18, 0.045, 0.27, [0, 0, 0], [0, 0, 0], 0.01)],
        FIN.ti,
        "ferry-stair-treads",
        TREADS,
      ),
      treadMatrix = new Matrix4(),
      treadTurn = new Quaternion(),
      treadAt = V3(0, 0, 0),
      one = V3(1, 1, 1),
      ACROSS = V3(1, 0, 0);
    function poseStairs(open, rise, railOpen = open, hatchOpen = 0) {
      const release = open === 1 && railOpen === 1 ? hatchOpen : 0,
        glide = Math.max(0, Math.min(1, (release - 0.12) / 0.88)); // the hatch waits for the stair
      leaf.position.set(1.51 * glide, 0, -0.065 * Math.min(1, release / 0.12));
      const angle = Math.PI / 2 + (Math.atan2(rise, run) - Math.PI / 2) * open,
        extension = 1 + (Math.hypot(rise, run) / nominalLength - 1) * open;
      ramp.rotation.x = angle;
      ramp.scale.z = extension;
      const k = 0.04 + 0.96 * railOpen;
      handrails.matrix.makeBasis(
        V3(1, 0, 0),
        V3(0, k * Math.cos(pitch0), k * Math.sin(pitch0)),
        V3(0, 0, 1),
      );
      handrails.matrixWorldNeedsUpdate = true;
      treadTurn.setFromAxisAngle(
        ACROSS,
        -Math.atan2(extension * Math.sin(angle), Math.cos(angle)) * open,
      );
      for (let i = 0; i < TREADS; i++)
        treads.set(i, treadMatrix.compose(treadAt.set(0, 0.03, along0(i)), treadTurn, one));
    }
    poseStairs(stairs, -dock.floorY, stairs, hatch);
    // four engines, outlets unchanged, each under a heat collar
    const bells = [];
    for (const x of [-1.54, 1.54])
      for (const z of [-1.41, 1.41]) {
        engineBell(0.42, 0.66, 26, { bell: bells, dark, ti }, [x, 0.64, z]);
        dark.push(
          turn(
            [
              [0.2, 1.22],
              [0.4, 1.2],
              [0.46, 1.32],
              [0.2, 1.32],
              [0.2, 1.22],
            ],
            24,
          ).translate(x, 0, z),
        );
      }
    // Attitude thrusters: four pods between the legs, below the window line, on arms from the load
    // ring. Each has four small bells: up, down, out and along the hull. Together they push and turn
    // the craft both ways about every axis. The upper bells lean 30 degrees outward, so that their
    // gas passes beside the ship it docks with; those along the hull lean as much, past the legs.
    for (const s of [-1, 1])
      for (const e of [-1, 1]) {
        const z = e * 1.45;
        white.push(block(0.68, 0.42, 0.5, [s * 3.27, 2.82, z], [0, 0, 0], 0.06));
        for (const k of [-0.15, 0.15])
          ti.push(
            blade(
              V3(s * 2.8, 2.24, z + k),
              V3(s * 3.3, 2.66, z + k),
              [0.06, 0.12],
              [0.06, 0.09],
              V3(0, 0, 1),
              0.2,
            ),
          );
        for (const [from, dir] of [
          [[s * 3.42, 3.03, z], [s * 0.5, 0.866, 0]],
          [[s * 3.38, 2.61, z], [s * 0.174, -0.985, 0]],
          [[s * 3.61, 2.82, z], [s, 0, 0]],
          [[s * 3.42, 2.82, z + e * 0.25], [s * 0.5, 0, e * 0.866]],
        ]) {
          const way = V3(...dir).normalize(),
            turned = new Quaternion().setFromUnitVectors(V3(0, -1, 0), way),
            put = (part, reach) =>
              part.applyMatrix4(
                new Matrix4().compose(
                  V3(...from).addScaledVector(way, reach),
                  turned,
                  V3(1, 1, 1),
                ),
              );
          bells.push(put(nozzle(0.11, 0.2, 0.36, 14), 0.17));
          dark.push(put(drum(0.085, 0.05, "y", [0, 0, 0], 14, 0.01), 0.005));
        }
      }
    // roof: docking port, conformal radiators on the crown
    bright.push(
      turn(
        [
          [0, 4.84],
          [1.02, 4.84],
          [1.06, 4.88],
          [1.06, 5.0],
          [0.96, 5.04],
          [0.96, 5.26],
          [0.9, 5.3],
          [0.68, 5.3],
          [0.68, 5.16],
          [0, 5.16],
        ],
        48,
        { angle: 30 },
      ),
    );
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3;
      ti.push(xform(box0(0.16, 0.2, 0.07), { r: [0, -a, 0], p: polar(0.98, a, 5.14).toArray() }));
    }
    for (const s of [-1, 1]) {
      const c = s * 2.0,
        w = 0.42,
        cols = seg(12, 6),
        leaf = (y0, y1, k, w0) =>
          sheet(
            [
              [y0, -0.02],
              [y0, k],
              ...range(4, (i, u) => [lerp(y0, y1, u), k]),
              [y1, k],
              [y1, -0.02],
            ].map(([y, q]) => [
              on(c - w0, y, -0.02),
              ...range(cols + 1, (i, u) => on(c + lerp(-w0, w0, u), y, q)),
              on(c + w0, y, -0.02),
            ]),
            away,
            30,
          );
      ti.push(leaf(4.37, 4.795, 0.03, w));
      for (let i = 0; i < 6; i++) {
        const r0 = 2.5 - i * 0.165,
          yOf = (r) => {
            let a = 4.3,
              b = 4.86;
            for (let k = 0; k < 18; k++) {
              const m = (a + b) / 2;
              rAt(m) > r ? (a = m) : (b = m);
            }
            return a;
          };
        white.push(leaf(yOf(r0), yOf(r0 - 0.12), 0.055, w - 0.02));
      }
    }
    // grab rails either side of the hatch
    for (const s of [-1, 1]) {
      const x = s * 1.12,
        z = -3.2;
      if (s < 0)
        bright.push(
          pipe([V3(x, 2.2, -2.95), V3(x, 2.2, z), V3(x, 3.0, z), V3(x, 3.0, -2.95)], 0.018, {
            fillet: 0.06,
            n: 8,
          }),
        );
    }
    const gear = landingGear(g);
    poseLegs(gear);
    mesh(g, white, FIN.white, "covers");
    mesh(g, ti, FIN.ti, "load-frame");
    mesh(g, dark, FIN.dark, "vestibule");
    mesh(g, black, FIN.black, "window-frames");
    mesh(g, glass, FIN.glass, "windows");
    mesh(g, bright, FIN.bright, "docking-and-rails");
    mesh(g, bells, FIN.bell, "bells");
    stencil(
      g,
      [-1, 1].map((s) => {
        const p = s * 0.86;
        return [
          "H-01",
          shell,
          polar(3.15, p, 3.63).toArray(),
          V3(0, 1, 0)
            .cross(polar(1, p, 0))
            .normalize()
            .toArray(),
          [0, 1, 0],
          0.46,
          0.13,
          0.006,
        ];
      }),
    );
    return { group: g, legs: gear.legs, ramp, handrails, dock, nominalLength, poseStairs };
  }
  // ---- TR-T1, reactor transfer stage. Axis +z, docking face at z = 0 -------------------------------
  // The capture ring and the bayonet sleeve move with the docking sequence, so the space pages build
  // them; this is everything behind them. The page turns `engine` and aims `swivels`.
  function buildTransfer() {
    const g = new Group();
    g.name = "TR-T1";
    const PI = Math.PI;
    const white = [],
      ti = [],
      hoops = [],
      dark = [],
      black = [],
      bright = [],
      olive = [];
    const P = (r, a, z) => V3(r * Math.cos(a), r * Math.sin(a), z),
      N = 48;
    // docking adapter and the warm equipment bay behind it
    ti.push(
      turnZ(
        [
          [0, 0.36],
          [0.74, 0.36],
          [0.74, 0.92],
          [0.8, 0.98],
          [1.15, 1.16],
          [1.2, 1.22],
          [1.2, 1.3],
          [0, 1.3],
        ],
        N,
        { angle: 28 },
      ),
    );
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3;
      ti.push(
        blade(
          P(0.72, a, 0.5),
          P(1.14, a, 1.18),
          [0.05, 0.12],
          [0.05, 0.1],
          P(1, a + PI / 2, 0),
          0.2,
        ),
      );
    }
    white.push(
      turnZ(
        [
          [1.12, 1.24],
          [1.26, 1.26],
          [1.9, 1.62],
          [2.36, 2.0],
          [2.6, 2.34],
          [2.68, 2.62],
          [2.7, 2.8],
          [2.7, 3.2],
          [2.5, 3.2],
        ],
        N,
        { angle: 26 },
      ),
    );
    // load frames: tank ends, strap frames between, open truss aft
    const frame = (z0, z1, r, d = 0.2) =>
      hoops.push(
        turnZ(
          bevel2(
            [
              [r - d, z0],
              [r, z0],
              [r, z1],
              [r - d, z1],
            ],
            0.02,
            2,
          ).concat([
            bevel2(
              [
                [r - d, z0],
                [r, z0],
                [r, z1],
                [r - d, z1],
              ],
              0.02,
              2,
            )[0],
          ]),
          N,
          { angle: 25 },
        ),
      );
    frame(3.18, 3.52, 2.78);
    frame(20.0, 20.34, 2.78);
    frame(21.2, 21.46, 2.54);
    const straps = [6.83, 10.12, 13.42, 16.71];
    for (const z of straps)
      hoops.push(
        turnZ(
          [
            [2.66, z - 0.06],
            [2.715, z - 0.05],
            [2.715, z + 0.05],
            [2.66, z + 0.06],
          ],
          N,
          { angle: 30, open: true },
        ),
      );
    // tank blanket: the quilt swells between straps, the cap closes behind the aft frame
    {
      const cuts = [3.5, ...straps, 20.05],
        pr = [];
      for (let i = 1; i < cuts.length; i++) {
        const k = TIER === "low" ? 3 : 5;
        for (let j = i === 1 ? 0 : 1; j <= k; j++) {
          const u = j / k;
          pr.push([2.668 + 0.032 * Math.sin(PI * u) ** 0.45, lerp(cuts[i - 1], cuts[i], u)]);
        }
      }
      for (let i = 1; i <= 9; i++) {
        const a = ((i / 9) * PI) / 2;
        pr.push([2.668 * Math.cos(a), 20.05 + 1.35 * Math.sin(a)]);
      }
      olive.push(turnZ([[0, 3.5], ...pr], 52, { angle: 40 }));
    }
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * PI) / n + PI / 8,
        b = a + PI / n,
        c = a - PI / n;
      ti.push(
        rod(P(2.68, a, 20.3), P(2.46, b, 21.28), 0.05, 0.05, 8),
        rod(P(2.68, a, 20.3), P(2.46, c, 21.28), 0.05, 0.05, 8),
        block(0.16, 0.16, 0.14, P(2.68, a, 20.36).toArray(), [0, 0, a], 0.02),
      );
    }
    for (let k = 0; k < 8; k++) {
      const a = (Math.round(k / 2) * PI) / 2,
        b = ((k + 0.5) * PI) / 4;
      ti.push(rod(P(2.42, b, 21.4), P(0.95, a, 22.96), 0.062, 0.055, 10));
      if (k % 2) ti.push(block(0.24, 0.3, 0.14, P(0.96, a, 22.94).toArray(), [0, 0, a], 0.02));
    }
    ti.push(
      turnZ(
        [
          [0.55, 22.9],
          [1.02, 22.9],
          [1.05, 22.93],
          [1.05, 23.02],
          [1.02, 23.05],
          [0.55, 23.05],
          [0.55, 22.9],
        ],
        44,
        { angle: 25 },
      ),
    );
    // hydrogen path: sump, feed line, two pumps on the shield flange, down past the shield to the nozzle jacket
    bright.push(
      turnZ(
        [
          [0.78, 21.18],
          [0.76, 21.34],
          [0.6, 21.52],
          [0.36, 21.8],
          [0.26, 21.94],
          [0.26, 22.38],
          [0.35, 22.42],
          [0.35, 22.62],
          [0.2, 22.68],
          [0.2, 23.06],
        ],
        28,
        { open: true, angle: 35 },
      ),
    );
    for (const s of [-1, 1]) {
      dark.push(
        turnZ(
          [
            [0, 22.16],
            [0.13, 22.16],
            [0.18, 22.22],
            [0.18, 22.48],
            [0.22, 22.52],
            [0.22, 22.66],
            [0.16, 22.72],
            [0.16, 22.96],
            [0, 22.96],
          ],
          20,
          { angle: 35 },
        ).translate(s * 0.52, -0.25, 0),
      );
      bright.push(
        rod(V3(0, 0, 22.52), V3(s * 0.52, -0.25, 22.52), 0.11, 0.11, 12),
        pipe(
          [
            V3(s * 0.55, -0.32, 22.6),
            V3(s * 0.72, -0.72, 22.72),
            V3(s * 0.7, -0.7, 23.3),
            V3(s * 0.7, -0.7, 25.0),
            V3(s * 0.36, -0.36, 25.57),
          ],
          0.062,
          { fillet: 0.3 },
        ),
        pipe([V3(0, -0.62, 22.32), V3(s * 0.3, -0.6, 22.36), V3(s * 0.52, -0.3, 22.4)], 0.05, {
          fillet: 0.14,
        }),
      );
    }
    // pressurant line along the belly, saddled to every strap frame, and a cable duct on the back
    bright.push(
      pipe(
        [
          V3(0, -2.5, 3.86),
          V3(0, -2.84, 3.86),
          V3(0, -2.84, 20.62),
          V3(0, -0.66, 22.3),
          V3(0, -0.56, 22.42),
        ],
        0.08,
        { fillet: 0.35 },
      ),
    );
    for (const z of [...straps, 5.1, 18.4]) {
      ti.push(block(0.3, 0.16, 0.1, [0, -2.76, z], [0, 0, 0], 0.02));
    }
    ti.push(block(0.24, 0.12, 16.75, [0, 2.75, 11.76], [0, 0, 0], 0.03));
    // reactor: shadow shield, vessel with two hoops, turned nozzle on its gimbal
    dark.push(
      turnZ(
        [
          [0, 23.0],
          [0.88, 23.0],
          [0.9, 23.04],
          [0.8, 23.52],
          [0.76, 23.54],
          [0, 23.54],
        ],
        40,
        { angle: 28 },
      ),
      turnZ(
        [
          [0, 23.5],
          [0.6, 23.5],
          [0.72, 23.6],
          [0.74, 23.7],
          [0.74, 25.1],
          [0.68, 25.24],
          [0.5, 25.36],
          [0.4, 25.4],
          [0, 25.4],
        ],
        40,
        { angle: 28 },
      ),
    );
    for (const z of [23.86, 24.42, 24.98])
      ti.push(
        turnZ(
          [
            [0.72, z - 0.05],
            [0.785, z - 0.04],
            [0.785, z + 0.04],
            [0.72, z + 0.05],
          ],
          40,
          { open: true, angle: 25 },
        ),
      );
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3 + PI / 6;
      ti.push(xform(box0(0.05, 0.14, 1.3), { r: [0, 0, a], p: P(0.755, a, 24.42).toArray() }));
    } // control-drum actuators' rails
    bright.push(
      turnZ(
        [
          [0.36, 25.46],
          [0.5, 25.49],
          [0.55, 25.57],
          [0.5, 25.65],
          [0.38, 25.69],
        ],
        30,
        { open: true },
      ),
    );
    const eng = new Group();
    eng.name = "gimballed-nozzle";
    eng.position.z = 25.4;
    eng.rotation.x = -Math.atan2(0.3, 20.3);
    g.add(eng);
    {
      const w = [
          [0.42, -0.12],
          [0.36, 0.1],
          [0.42, 0.34],
          [0.5, 0.6],
          [0.61, 1.0],
          [0.7, 1.4],
          [0.79, 1.8],
          [0.86, 2.2],
          [0.93, 2.6],
          [0.97, 2.9],
          [1.02, 3.1],
        ],
        out = [];
      w.forEach(([r, z], i) => {
        out.push([r, z]);
        if (i >= 3 && i < 9) out.push([r + 0.028, z + 0.02], [r + 0.032, z + 0.08]);
      });
      mesh(
        eng,
        turnZ(
          [
            ...out,
            [0.99, 3.12],
            [0.97, 3.08],
            [0.86, 2.4],
            [0.68, 1.6],
            [0.48, 0.8],
            [0.32, 0.2],
            [0, 0.12],
          ],
          36,
          { open: true, angle: 30 },
        ),
        FIN.bell,
        "nozzle",
      );
    }
    // four swivelling thrusters in white covers on the equipment bay, none behind the tank: aimed
    // past TR-Q they brake, turned back they push
    const seats = [];
    for (const cx of [1, -1])
      for (const cy of [1, -1]) {
        const a = Math.atan2(cy, cx);
        white.push(
          xform(
            loft(
              [
                [0.0, 0.52, 0.62],
                [0.2, 0.5, 0.58],
                [0.3, 0.36, 0.4],
              ].map(([h, w, l]) =>
                bevel2(rect2(w, l), 0.09, 3).map((p) => V3(2.66 + h, p[0], p[1])),
              ),
              { angle: 28 },
            ),
            { r: [0, 0, a], p: [0, 0, 2.98] },
          ),
        );
        const n = [cx * Math.SQRT1_2, cy * Math.SQRT1_2, 0];
        seats.push({
          ...seatSwivel(
            [2.93 * n[0], 2.93 * n[1], 2.98],
            n,
            0.05,
            { white, ti, dark },
            true,
          ),
          side: [cx, cy],
        });
      }
    // conformal louvred radiators on the equipment bay, sensor slot forward
    for (const c of [0, PI / 2, PI]) {
      const w = 0.5,
        prof = [
          [1.96, 1.66],
          [2.36, 2.0],
          [2.6, 2.34],
        ],
        at = (u, a, q) => {
          const x = u * 2,
            i = Math.min(1, Math.floor(x)),
            f = x - i,
            r = lerp(prof[i][0], prof[i + 1][0], f),
            z = lerp(prof[i][1], prof[i + 1][1], f);
          return P(r + q * 0.68, a, z - q * 0.73);
        };
      const patch = (u0, u1, q, w0) =>
        sheet(
          [
            [u0, -0.03],
            [u0, q],
            [(u0 + u1) / 2, q],
            [u1, q],
            [u1, -0.03],
          ].map(([u, h]) => [
            at(u, c - w0, -0.03),
            ...range(seg(12, 6) + 1, (i, v) => at(u, c + lerp(-w0, w0, v), h)),
            at(u, c + w0, -0.03),
          ]),
          (p) => V3(p.x, p.y, -1.5),
          30,
        );
      ti.push(patch(0.0, 1, 0.035, w));
      for (let i = 0; i < 6; i++)
        white.push(patch(0.04 + i * 0.158, 0.04 + i * 0.158 + 0.118, 0.06, w - 0.02));
    }
    black.push(
      xform(block(0.9, 0.24, 0.08, [0, 0, 0], [0, 0, 0], 0.05), {
        r: [-0.86, 0, 0],
        p: [0, -2.18, 1.84],
      }),
    );
    for (const x of [-0.25, 0.25])
      bright.push(
        xform(disc(0.075, 0.05, 20, 0.01), { r: [PI / 2 - 0.86, 0, 0], p: [x, -2.2, 1.79] }),
      );
    const shell = mesh(g, white, FIN.white, "warm-covers");
    mesh(g, olive, FIN.olive, "hydrogen-tank");
    mesh(g, ti, FIN.ti, "load-frames");
    // the hoops stand a few centimetres proud: finer than the shadow map can draw
    mesh(g, hoops, FIN.ti, "tank-hoops").castShadow = false;
    mesh(g, dark, FIN.dark, "reactor-and-pumps");
    mesh(g, black, FIN.black, "sensor-slot");
    mesh(g, bright, FIN.bright, "hydrogen-lines");
    stencil(
      g,
      [-1, 1].map((s) => [
        "TR-T1",
        shell,
        [s * 2.7, 0, 2.94],
        [0, 0, -s],
        [0, 1, 0],
        0.4,
        0.13,
        0.006,
      ]),
    );
    return { group: g, engine: eng, swivels: movingSwivels(g, seats) };
  }
  // ---- NiTi wheel shared by the crewed vehicle (same tyre material as the rover) -----------------------
  function meshTyre(R, W, { lugs = 20, lug = 0.03, cells = 56, n = 48 } = {}) {
    const w = W / 2,
      t = xform(
        turn(
          [
            [R * 0.62, -w * 0.8],
            [R * 0.74, -w],
            [R * 0.88, -w],
            [R * 0.965, -w * 0.8],
            [R, -w * 0.5],
            [R, w * 0.5],
            [R * 0.965, w * 0.8],
            [R * 0.88, w],
            [R * 0.74, w],
            [R * 0.62, w * 0.8],
          ],
          n,
          { angle: 60, open: true },
        ),
        { r: AX.x },
      );
    const L = [];
    for (let i = 0; i < lugs; i++)
      for (const s of [-1, 1]) {
        // chevron lugs, one box bent over the shoulder
        const a = (i * 2 * Math.PI) / lugs,
          pts = [
            [0.02, R - 0.004, 0],
            [w * 0.55, R - 0.004, 0.11],
            [w * 0.97, R * 0.93, 0.19],
          ],
          hw = 0.9 / lugs;
        const P3 = TIER === "low" ? [pts[0], pts[2]] : pts,
          ring = P3.map(([x, r, d]) =>
            [
              [r, -hw],
              [r + lug, -hw * 0.7],
              [r + lug, hw * 0.7],
              [r, hw],
            ].map(([q, e]) => V3(s * x, q * Math.cos(a + d + e), q * Math.sin(a + d + e))),
          );
        const m = ring.at(-1),
          under = ring.slice(-2).map((q) => [q[0], q[3]]);
        L.push(
          sheet(ring, (p) => V3(0, p.y, p.z), 20),
          sheet(
            [
              [m[0], m[1]],
              [m[3], m[2]],
            ],
            () => V3(s, 0, 0),
            20,
          ),
          sheet(under, (p) => V3(0, -p.y, -p.z), 20),
        );
      } // closed underneath, because the lug stands clear of the carcass at the shoulder
    return { tyre: t, lugs: L, mat: tyreFinish(R, cells) };
  }
  const wheelRim = (R, W, spokes = 6) => {
    const w = W / 2,
      q = [
        xform(
          turn(
            [
              [R * 0.5, w * 0.62],
              [R * 0.6, w * 0.86],
              [R * 0.66, w * 0.86],
              [R * 0.66, w * 0.72],
              [R * 0.54, w * 0.5],
              [R * 0.54, -w * 0.5],
              [R * 0.66, -w * 0.72],
              [R * 0.66, -w * 0.86],
              [R * 0.6, -w * 0.86],
              [R * 0.5, -w * 0.62],
              [R * 0.5, w * 0.62],
            ],
            30,
            { angle: 35 },
          ),
          { r: AX.x },
        ),
      ];
    for (let i = 0; i < spokes; i++) {
      const a = (i * 2 * Math.PI) / spokes,
        u = V3(0, Math.cos(a), Math.sin(a));
      q.push(
        bar(
          V3(w * 0.4, 0, 0).addScaledVector(u, R * 0.14),
          V3(w * 0.36, 0, 0).addScaledVector(u, R * 0.54),
          [R * 0.26, w * 0.26],
          [R * 0.17, w * 0.2],
          V3(0, -Math.sin(a), Math.cos(a)),
        ),
      );
    }
    return q;
  };
  // ---- TR-W01 / TR-W02: rounded pressure cab on a bare chassis, drawn at concept size and scaled by SCALE ----------------------------------------
  // pose(deployment, distance) unfolds the main arm and the fine driver and rolls the wheels. The wheel stations are
  // plain locators: a page may move their y to follow the ground before it calls pose().
  function buildServiceVehicle({ id = "TR-W01", work = 0 } = {}) {
    const g = new Group(),
      PI = Math.PI,
      SCALE = (2.54 * (315 / 185)) / 4.49;
    g.name = id + "-body";
    const white = [],
      ti = [],
      dark = [],
      black = [],
      glass = [],
      bright = [],
      lamp = [];
    // plan outline of the cab at one height: hw half width, n nose, b back
    const N = TIER === "low" ? 3 : 5,
      plan = (hw, n, b, k = 0) =>
        bevel2(
          [
            [-hw, b, 0.2],
            [hw, b, 0.2],
            [hw, n + 0.5, 0.42],
            [hw * 0.66, n, 0.3],
            [-hw * 0.66, n, 0.3],
            [-hw, n + 0.5, 0.42],
          ],
          undefined,
          N,
        );
    const LV = [
      [0.74, 0.62, -1.9, -0.02],
      [0.8, 0.72, -2.04, 0.02],
      [1.03, 0.74, -2.16, 0.04],
      [1.09, 0.84, -2.22, 0.05],
      [1.16, 0.905, -2.27, 0.05],
      [1.3, 0.925, -2.27, 0.05],
      [1.42, 0.925, -2.21, 0.05],
      [1.86, 0.885, -1.83, 0.05],
      [1.98, 0.84, -1.7, 0.03],
      [2.07, 0.75, -1.56, -0.03],
      [2.115, 0.6, -1.38, -0.14],
    ];
    const rings = LV.map(([y, w, n, b]) => plan(w, n, b).map((p) => V3(p[0], y, p[1])));
    const cab = mesh(g, loft(rings, { angle: 26 }), FIN.white, "pressure-cab");
    const level = (y) => {
      let i = 1;
      while (i < LV.length - 1 && LV[i][0] < y) i++;
      const u = (y - LV[i - 1][0]) / (LV[i][0] - LV[i - 1][0]);
      return [0, 1, 2, 3].map((c) => lerp(LV[i - 1][c], LV[i][c], u));
    };
    const out2 = (p) => V3(p.x, 0.25, p.z + 0.9);
    // visor: one dark frame across the nose and along both sides, thick ports set into it
    const strip = (y, k, zmax) => {
      const [, w, n, b] = level(y),
        q = plan(w, n, b),
        c = q.map((p) => V3(p[0], y, p[1])); // points in order: back-left ... run from +x side round the nose
      const i0 = 2 * N,
        L = c.slice(i0 - 1);
      const a = V3(w, y, zmax),
        e = V3(-w, y, zmax);
      const line = [a, ...c.slice(2 * N, 6 * N), e];
      void L;
      return line.map((p, i) => {
        const s = line[Math.max(0, i - 1)],
          t = line[Math.min(line.length - 1, i + 1)],
          d = t.clone().sub(s),
          m = V3(-d.z, 0, d.x).normalize();
        if (m.dot(V3(p.x, 0, p.z + 0.9)) < 0) m.negate();
        return p
          .clone()
          .addScaledVector(m, k)
          .add(V3(0, k * 0.5, 0));
      });
    };
    const V0 = 1.44,
      V1 = 1.86;
    black.push(
      sheet(
        [
          strip(V0 - 0.015, -0.01, -0.82),
          strip(V0, 0.018, -0.82),
          strip((V0 + V1) / 2, 0.018, -0.82),
          strip(V1, 0.018, -0.82),
          strip(V1 + 0.015, -0.01, -0.82),
        ],
        out2,
        24,
      ),
    );
    for (const s of [-1, 1])
      black.push(
        box0(0.05, V1 - V0 + 0.02, 0.02, [s * 0.9, (V0 + V1) / 2, -0.815], [0, 0, s * 0.09]),
      );
    const port = (A, B, C, D, k = 0.03) => {
      // glass pane between four corners (A,B bottom, C,D top), slightly proud and bevelled
      const nrm = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
      const m = A.clone().add(B).add(C).add(D).multiplyScalar(0.25);
      if (nrm.dot(V3(m.x, 0.2, m.z + 0.9)) < 0) nrm.negate();
      const f = (p, i, h) => p.clone().lerp(m, i).addScaledVector(nrm, h);
      const r = (i, h) => {
        const Q = [A, B, D, C].map((p) => f(p, i, h)),
          o = [];
        for (let j = 0; j < 4; j++) {
          const p = Q[j],
            a = Q[(j + 3) % 4],
            b = Q[(j + 1) % 4];
          o.push(
            p.clone().lerp(a, 0.09),
            p.clone().lerp(a, 0.02).lerp(b, 0.05),
            p.clone().lerp(b, 0.09),
          );
        }
        return o;
      };
      glass.push(loft([r(0, 0), r(0, k * 0.5), r(0.05, k)], { angle: 20 }));
    };
    {
      const F = (x, y, k = 0.02) => {
          const [, w, n] = level(y);
          return V3(x * w * 0.66, y + k * 0.6, n - k * 0.8);
        },
        S = (s, z, y) => {
          const [, w] = level(y);
          return V3(s * (w + 0.02), y, z);
        };
      port(F(-0.8, 1.49), F(-0.06, 1.49), F(-0.8, 1.81), F(-0.06, 1.81));
      port(F(0.06, 1.49), F(0.8, 1.49), F(0.06, 1.81), F(0.8, 1.81));
      for (const s of [-1, 1])
        port(S(s, -1.32, 1.5), S(s, -0.9, 1.5), S(s, -1.18, 1.8), S(s, -0.9, 1.8));
    }
    // nose slot with lamps and hazard cameras, the rover's face at crew scale
    black.push(
      xform(prism(rect2(1.02, 0.105), -0.03, 0.03, { c: 0.008, corner: 0.045, n: 4 }), {
        p: [0, 1.235, -2.265],
      }),
    );
    for (const s of [-1, 1]) {
      lamp.push(
        xform(block(0.2, 0.05, 0.02, [0, 0, 0], [0, 0, 0], 0.012), {
          p: [s * 0.37, 1.235, -2.297],
        }),
      );
      glass.push(drum(0.026, 0.02, "z", [s * 0.09, 1.235, -2.3], 16, 0.006));
    }
    // chassis: two bare rails, nose blade, cross members; everything heavy hangs from them
    for (const s of [-1, 1]) {
      ti.push(
        xform(
          prism(
            [
              [-2.14, 0.6],
              [-1.96, 0.52],
              [1.96, 0.52],
              [2.1, 0.6],
              [2.1, 0.7],
              [-2.14, 0.7],
            ].map(([z, y]) => [z, y]),
            -0.05,
            0.05,
            { c: 0.012, corner: 0.03, n: 2 },
          ),
          { r: [0, -PI / 2, 0], p: [s * 0.5, 0, 0] },
        ),
      );
    }
    for (const z of [-1.95, -1.45, -0.6, 0.25, 1.45, 1.98])
      ti.push(block(1.02, 0.08, 0.1, [0, 0.61, z], [0, 0, 0], 0.015));
    ti.push(
      loft(
        [-0.78, -0.5, 0.5, 0.78].map((x) => {
          const e = Math.abs(x) > 0.6 ? 0.13 : 0;
          return bevel2(
            [
              [-2.27 + e, 0.58],
              [-2.12 + e, 0.5],
              [-2.06 + e, 0.72],
              [-2.22 + e, 0.8],
            ],
            0.02,
            2,
          ).map((p) => V3(x, p[1], p[0]));
        }),
        { angle: 25 },
      ),
    );
    for (const x of [-0.34, 0.34]) bright.push(drum(0.05, 0.06, "z", [x, 0.67, -2.25], 16, 0.01));
    for (const x of [-0.5, 0.5])
      for (const z of [-1.7, -0.45])
        ti.push(block(0.12, 0.09, 0.2, [x, 0.72, z], [0, 0, 0], 0.015));
    // battery and fuel-cell bay under the deck, deck plate, thermal box with its own louvres
    dark.push(
      xform(prism(rect2(1.16, 0.62), 0.12, 2.02, { c: 0.02, corner: 0.05, n: 3 }), {
        p: [0, 1.04, 0],
      }),
    );
    ti.push(
      xform(prism(rect2(1.8, 0.06), 0.09, 2.12, { c: 0.012, corner: 0.02, n: 2 }), {
        p: [0, 1.4, 0],
      }),
    );
    for (const s of [-1, 1]) {
      ti.push(block(0.05, 0.1, 1.98, [s * 0.885, 1.385, 1.105], [0, 0, 0], 0.012));
      for (const z of [0.2, 2.02])
        ti.push(
          blade(
            V3(s * 0.56, 0.7, z),
            V3(s * 0.84, 1.36, z),
            [0.09, 0.05],
            [0.09, 0.05],
            V3(0, 0, 1),
            0.2,
          ),
        );
    }
    for (const x of [-0.62, 0.72])
      for (const z of [0.3, 1.94])
        if (!(x > 0 && z < 1)) black.push(block(0.1, 0.02, 0.1, [x, 1.44, z], [0, 0, 0], 0.01));
    white.push(
      xform(prism(rect2(0.84, 0.3), 0.12, 0.66, { c: 0.02, corner: 0.06, n: 4 }), {
        p: [-0.42, 1.58, 0],
      }),
    );
    black.push(box0(0.74, 0.012, 0.46, [-0.42, 1.734, 0.39]));
    for (let i = 0; i < 6; i++)
      white.push(
        xform(box0(0.72, 0.01, 0.07), { r: [-0.5, 0, 0], p: [-0.42, 1.752, 0.2 + i * 0.076] }),
      );
    white.push(
      xform(prism(rect2(1.56, 0.42), -0.03, 0.03, { c: 0.012, corner: 0.05, n: 3 }), {
        r: [0, PI / 2, 0],
        p: [-0.62, 1.08, 1.1],
      }),
    ); // locker door
    // cable reel in its recess on the service side
    {
      const n = 10,
        tr = [];
      for (let i = 0; i < n; i++) {
        const x = -0.26 + (i * 0.52) / (n - 1),
          h = 0.26 / (n - 1);
        tr.push([0.17, x - h], [0.195, x - h * 0.4], [0.195, x + h * 0.4]);
      }
      black.push(
        xform(turn([[0, -0.28], ...tr, [0.17, 0.28], [0, 0.28]], 28, { angle: 30 }), {
          r: AX.z,
          p: [0.74, 1.1, 1.3],
        }),
      );
      for (const z of [1.0, 1.6]) {
        ti.push(
          drum(0.235, 0.035, "z", [0.74, 1.1, z], 30, 0.008),
          block(0.2, 0.12, 0.05, [0.62, 1.1, z + (z < 1.3 ? -0.04 : 0.04)], [0, 0, 0], 0.01),
        );
      }
      black.push(
        pipe(
          [V3(0.74, 0.92, 1.4), V3(0.74, 0.8, 1.55), V3(0.74, 0.82, 1.86), V3(0.72, 1.0, 1.86)],
          0.022,
          { fillet: 0.08 },
        ),
      );
      mesh(g, [drum(0.075, 0.1, "x", [0.68, 1.03, 1.86], 20, 0.012)], FIN.brass, "connector");
      ti.push(drum(0.1, 0.06, "x", [0.61, 1.03, 1.86], 20, 0.012));
    }
    // wheels on double wishbones with one inclined damper each; thin guards follow the tyre
    const R = 0.51,
      f = [],
      fd = [],
      fb = [];
    for (const [y, z] of [
      [0.42, 0.2],
      [0.66, 0.15],
    ])
      for (const s of [-1, 1])
        f.push(
          blade(
            V3(0.52, y + (y < 0.5 ? 0.12 : 0), s * z),
            V3(0.79, y, s * 0.04),
            [0.07, 0.045],
            [0.06, 0.04],
            V3(0, 0, 1),
            0.25,
          ),
        );
    f.push(blade(V3(0.8, 0.34, 0), V3(0.8, 0.74, 0), [0.1, 0.07], [0.1, 0.07], V3(0, 0, 1), 0.25));
    fd.push(drum(0.105, 0.1, "x", [0.85, 0.51, 0], 24, 0.012));
    fd.push(rod(V3(0.52, 0.92, 0.1), V3(0.66, 0.68, 0.08), 0.042, 0.042, 12));
    fb.push(rod(V3(0.6, 0.79, 0.09), V3(0.72, 0.47, 0.06), 0.02, 0.02, 8));
    f.push(block(0.1, 0.3, 0.08, [0.51, 0.82, 0.1], [0, 0, 0], 0.015));
    {
      const r0 = 0.61,
        a = [0.2, 2.72],
        n = seg(14, 8),
        ring = (u) => {
          const t = lerp(a[0], a[1], u),
            c = Math.cos(t),
            k = Math.sin(t);
          return bevel2(
            [
              [0.775, r0],
              [1.125, r0],
              [1.14, r0 - 0.03],
              [1.15, r0 - 0.03],
              [1.135, r0 + 0.018],
              [0.775, r0 + 0.018],
            ],
            0.004,
            1,
          ).map(([x, r]) => V3(x, 0.51 + r * k, r * c));
        };
      f.push(
        loft(
          range(n + 1, (i, u) => ring(u)),
          { angle: 30 },
        ),
        blade(V3(0.8, 0.72, 0), V3(0.8, 1.12, 0), [0.07, 0.04], [0.1, 0.03], V3(0, 0, 1), 0.2),
      );
    }
    const M = [-1.45, 1.45].flatMap((z) => [-1, 1].map((s) => [s, z])),
      wheels = M.map(([s, z]) => {
        const o = new Group();
        o.position.set(s * 0.95, R, z).multiplyScalar(SCALE);
        return o;
      });
    for (const [s, z] of M) {
      const put = (list, to) => {
        for (const q of list) {
          const c = s > 0 ? q.clone() : mirrorX(q);
          to.push(c.translate(0, 0, z));
        }
      };
      put(f, ti);
      put(fd, dark);
      put(fb, bright);
    }
    const T = meshTyre(R - 0.03, 0.32, {
        lugs: TIER === "low" ? 14 : 20,
        lug: 0.03,
        cells: 52,
        n: 40,
      }),
      tyres = movable(g, T.tyre, T.mat, "road-tyres", 4);
    const sides = M.map(([s]) => s),
      rims = mirroredWheels(
        g,
        [...T.lugs, ...wheelRim(R - 0.03, 0.32)],
        FIN.ti,
        "road-rims",
        sides,
      ),
      motors = mirroredWheels(
        g,
        [
          xform(
            turn(
              [
                [0, 0.12],
                [0.075, 0.12],
                [0.11, 0.09],
                [0.12, 0],
                [0.12, -0.13],
                [0, -0.13],
              ],
              24,
            ),
            { r: AX.x },
          ),
        ],
        FIN.dark,
        "road-motors",
        sides,
      );
    // suitports: the suit's backpack is the hatch, so dust stays outside
    for (const s of [-1, 1]) {
      const [, w] = level(1.54),
        x = s * w;
      ti.push(
        xform(prism(rect2(0.74, 0.9), -0.02, 0.035, { c: 0.012, corner: 0.14, n: 4 }), {
          r: [-0.09 * 0, (s * PI) / 2, 0],
          p: [x, 1.52, -0.375],
        }),
      );
      black.push(
        xform(prism(rect2(0.62, 0.78), 0.0, 0.05, { c: 0.01, corner: 0.11, n: 4 }), {
          r: [0, (s * PI) / 2, 0],
          p: [x, 1.52, -0.375],
        }),
      );
      for (const e of [-1, 1])
        ti.push(block(0.09, 0.14, 0.1, [x + s * 0.06, 1.66, -0.375 + e * 0.31], [0, 0, 0], 0.02));
      {
        const q = crewSuit(),
          o = new Group();
        o.position.set(x + s * 0.03, 1.5, -0.375);
        o.rotation.y = s > 0 ? 0 : PI;
        o.scale.setScalar(0.95);
        o.updateMatrix();
        for (const [k, L] of Object.entries(q))
          for (const e of L)
            ({ white, ti, dark, black, glass, bright })[k].push(e.applyMatrix4(o.matrix));
      }
    }
    // roof: flat antenna and a low camera drum, nothing that stands up
    black.push(
      turn(
        [
          [0, 2.1],
          [0.13, 2.1],
          [0.13, 2.19],
          [0, 2.19],
        ],
        28,
      ).translate(0.28, 0, -1.12),
    );
    white.push(
      turn(
        [
          [0, 2.18],
          [0.14, 2.18],
          [0.145, 2.2],
          [0.12, 2.225],
          [0, 2.23],
        ],
        28,
        { angle: 30 },
      ).translate(0.28, 0, -1.12),
    );
    glass.push(
      xform(block(0.12, 0.05, 0.03, [0, 0, 0], [0, 0, 0], 0.008), { p: [0.28, 2.145, -1.245] }),
    );
    white.push(
      xform(prism(rect2(0.42, 0.42), 0, 0.03, { c: 0.008, corner: 0.05, n: 3 }), {
        r: [-PI / 2, 0, 0],
        p: [-0.3, 2.105, -1.0],
      }),
    );
    ti.push(
      turn(
        [
          [0.2, 2.1],
          [0.25, 2.1],
          [0.25, 2.14],
          [0.21, 2.15],
          [0, 2.15],
        ],
        36,
        { angle: 30 },
      ).translate(0, 0, -0.48),
    );
    // main arm: tapered links between drum joints, same pins and poses as today
    const tur = new Group();
    tur.name = `${id}-shoulder-bearing`;
    tur.position.set(0.13, 1.68, 1.09);
    g.add(tur);
    ti.push(
      turn(
        [
          [0, 1.42],
          [0.31, 1.42],
          [0.31, 1.46],
          [0.24, 1.5],
          [0.21, 1.56],
          [0, 1.56],
        ],
        34,
        { angle: 30 },
      ).translate(0.13, 0, 1.09),
    );
    const sh = new Group(),
      el = new Group(),
      wr = new Group();
    el.position.z = 0.99;
    wr.position.z = 1.15;
    tur.add(sh);
    sh.add(el);
    el.add(wr);
    mesh(
      tur,
      [
        turn(
          [
            [0, -0.13],
            [0.2, -0.13],
            [0.2, -0.06],
            [0.15, -0.03],
            [0, -0.03],
          ],
          30,
        ),
        ...both(block(0.045, 0.22, 0.2, [0.165, -0.02, 0], [0, 0, 0], 0.03)),
      ],
      FIN.ti,
      "arm-yoke",
    );
    mesh(
      sh,
      [drum(0.15, 0.27, "x", [0, 0, 0], 28, 0.02), drum(0.125, 0.25, "x", [0, 0, 0.99], 26, 0.02)],
      FIN.dark,
      "arm-drives",
    );
    mesh(
      sh,
      [blade(V3(0, 0, 0.1), V3(0, 0, 0.9), [0.2, 0.22], [0.16, 0.17], V3(1, 0, 0), 0.28)],
      FIN.white,
      "arm-upper",
    );
    mesh(
      sh,
      [drum(0.07, 0.39, "x", [0, 0, 0], 20, 0.012), drum(0.06, 0.3, "x", [0, 0, 0.99], 18, 0.012)],
      FIN.bright,
      "arm-pins",
    );
    mesh(
      el,
      [blade(V3(0, 0, 0.09), V3(0, 0, 1.08), [0.15, 0.17], [0.115, 0.125], V3(1, 0, 0), 0.28)],
      FIN.white,
      "arm-fore",
    );
    mesh(el, [drum(0.085, 0.2, "x", [0, 0, 1.15], 22, 0.014)], FIN.dark, "wrist-drive");
    const jaws = new Group(),
      toolTip = new Group();
    toolTip.name = "gripper-contact";
    toolTip.position.z = 0.43;
    wr.add(jaws);
    jaws.add(toolTip);
    {
      const claw = [
        [
          [0.03, 0.1],
          [0.11, 0.12],
          [0.17, 0.27],
          [0.1, 0.27],
          [0.03, 0.16],
        ],
        [
          [0.1, 0.262],
          [0.17, 0.262],
          [0.17, 0.27],
          [0.06, 0.43],
          [0.03, 0.42],
        ],
      ].map((q) =>
        xform(prism(q, -0.035, 0.035, { c: 0.006, corner: 0.008, n: 2 }), { r: [PI / 2, 0, 0] }),
      );
      mesh(
        jaws,
        [
          xform(
            turn(
              [
                [0, 0.03],
                [0.07, 0.03],
                [0.09, 0.08],
                [0.09, 0.15],
                [0.05, 0.18],
                [0, 0.18],
              ],
              20,
            ),
            { r: [PI / 2, 0, 0] },
          ),
          ...claw,
          ...claw.map(mirrorX),
        ],
        FIN.ti,
        "gripper",
      );
    }
    // fine driver in its side bay
    const fine = new Group(),
      fore = new Group();
    fine.name = "service-driver";
    fine.position.set(0.96, 1.22, 0.31);
    fore.position.z = 0.295;
    g.add(fine);
    fine.add(fore);
    ti.push(
      blade(
        V3(0.56, 1.22, 0.31),
        V3(0.95, 1.22, 0.31),
        [0.1, 0.09],
        [0.08, 0.07],
        V3(0, 0, 1),
        0.2,
      ),
    );
    mesh(
      fine,
      [drum(0.062, 0.12, "x", [0, 0, 0], 20, 0.01), drum(0.05, 0.1, "x", [0, 0, 0.295], 18, 0.01)],
      FIN.dark,
      "driver-joints",
    );
    mesh(
      fine,
      [blade(V3(0, 0, 0.04), V3(0, 0, 0.26), [0.07, 0.075], [0.06, 0.06], V3(1, 0, 0), 0.25)],
      FIN.white,
      "driver-link",
    );
    mesh(
      fore,
      [blade(V3(0, 0, 0.04), V3(0, 0, 0.3), [0.055, 0.06], [0.05, 0.05], V3(1, 0, 0), 0.25)],
      FIN.white,
      "driver-fore",
    );
    mesh(fore, [rod(V3(0, 0, 0.29), V3(0, 0, 0.42), 0.022, 0.016, 12)], FIN.ti, "driver-bit");
    mesh(g, white, FIN.white, "covers");
    mesh(g, ti, FIN.ti, "chassis");
    mesh(g, dark, FIN.dark, "power-bay");
    mesh(g, black, FIN.black, "visor");
    mesh(g, glass, FIN.glass, "ports");
    mesh(g, bright, FIN.bright, "rods");
    mesh(g, lamp, FIN.lamp, "lamps").castShadow = false;
    stencil(
      g,
      [-1, 1].map((s) => [
        id,
        cab,
        [s * 0.92, 1.3, -1.12],
        [0, 0, -s],
        [0, 1, 0],
        0.3,
        0.085,
        0.003,
      ]),
    );
    g.scale.setScalar(SCALE);
    const root = new Group();
    root.name = id;
    root.add(g, ...wheels);
    const wheelRadius = R * SCALE,
      at = V3(0, 0, 0),
      one = V3(1, 1, 1),
      turned = new Quaternion(),
      m = new Matrix4();
    function pose(deployment = 0, distance = 0) {
      const u = Math.max(0, Math.min(1, deployment)),
        p = u * u * (3 - 2 * u);
      tur.rotation.y = 0.3 * p;
      sh.rotation.x = lerp(-2.83, -0.96, p);
      el.rotation.x = lerp(2.8, 1.64, p);
      wr.rotation.x = lerp(0.08, -0.45, p);
      jaws.rotation.z = lerp(0.12, 0.97, p);
      fine.rotation.set(lerp(-0.68, -0.18, p), 0.77 * p, 0, "YXZ");
      fore.rotation.x = lerp(2.69, 0.53, p);
      wheels.forEach((w, i) => {
        turned.setFromAxisAngle(AXLE, -distance / wheelRadius);
        m.compose(at.copy(w.position).divideScalar(SCALE), turned, one);
        tyres.set(i, m);
        rims.set(i, m);
        motors.set(i, m);
      });
    }
    pose(work);
    return { group: root, pose, wheels, wheelRadius, toolTip };
  }
  // Suit hanging on its backpack, frame: +x away from the hull, +y up
  function crewSuit() {
    const w = [],
      b = [],
      k = [],
      t = [],
      gl = [],
      PI = Math.PI,
      limb = (pts, r) =>
        w.push(
          ...pts.slice(1).map((p, i) => rod(V3(...pts[i]), V3(...p), r[i], r[i + 1], 14)),
          ...pts.slice(1, -1).map((p, i) =>
            turn(
              range(7, (j, u) => [r[i + 1] * Math.sin(PI * u), -r[i + 1] * Math.cos(PI * u)]),
              14,
              { angle: 70 },
            ).translate(...p),
          ),
        );
    t.push(block(0.08, 0.66, 0.5, [0.05, 0, 0], [0, 0, 0], 0.025));
    w.push(
      xform(prism(rect2(0.48, 0.64), 0, 0.17, { c: 0.03, corner: 0.09, n: 4 }), {
        r: [0, PI / 2, 0],
        p: [0.07, 0, 0],
      }),
    );
    w.push(
      xform(
        turn(
          [
            [0, -0.34],
            [0.17, -0.34],
            [0.2, -0.3],
            [0.21, -0.12],
            [0.24, 0.12],
            [0.24, 0.2],
            [0.19, 0.28],
            [0.13, 0.31],
            [0, 0.31],
          ],
          24,
          { angle: 45 },
        ),
        { s: [0.74, 1, 1.08], p: [0.36, 0, 0] },
      ),
    ); // torso
    w.push(
      xform(
        turn(
          [
            [0, -0.56],
            [0.13, -0.55],
            [0.2, -0.46],
            [0.2, -0.37],
            [0.17, -0.34],
            [0, -0.34],
          ],
          22,
          { angle: 45 },
        ),
        { s: [0.78, 1, 1.02], p: [0.36, 0, 0] },
      ),
    );
    t.push(
      xform(
        turn(
          [
            [0.17, -0.365],
            [0.2, -0.36],
            [0.2, -0.325],
            [0.17, -0.32],
          ],
          24,
          { open: true },
        ),
        { s: [0.78, 1, 1.05], p: [0.36, 0, 0] },
      ),
      xform(disc(0.14, 0.04, 24, 0.008), { p: [0.36, 0.32, 0] }),
    );
    w.push(
      turn(
        range(11, (i, u) => [0.165 * Math.sin(PI * u), -0.165 * Math.cos(PI * u)]),
        24,
        { angle: 70 },
      ).translate(0.36, 0.475, 0),
    );
    {
      const n = 9,
        m = 6,
        s = 0.171;
      gl.push(
        sheet(
          range(m, (j, v) =>
            range(n, (i, u) => {
              const a = lerp(-1.05, 1.05, u),
                e = lerp(-0.42, 0.62, v);
              return V3(
                0.36 + s * Math.cos(e) * Math.cos(a),
                0.475 + s * Math.sin(e),
                s * Math.cos(e) * Math.sin(a),
              );
            }),
          ),
          (p) => V3(p.x - 0.36, p.y - 0.475, p.z),
          60,
        ),
      );
    }
    for (const s of [-1, 1]) {
      t.push(drum(0.088, 0.05, "z", [0.36, 0.2, s * 0.265], 20, 0.01));
      limb(
        [
          [0.36, 0.2, s * 0.29],
          [0.4, -0.1, s * 0.34],
          [0.5, -0.33, s * 0.31],
        ],
        [0.085, 0.072, 0.058],
      );
      t.push(
        along(disc(0.064, 0.035, 18, 0.006), V3(0.49, -0.31, s * 0.312), V3(0.5, -0.33, s * 0.31)),
      );
      b.push(
        turn(
          range(7, (i, u) => [0.062 * Math.sin(PI * u), -0.08 * Math.cos(PI * u)]),
          14,
          { angle: 70 },
        ).translate(0.525, -0.385, s * 0.305),
      );
      limb(
        [
          [0.36, -0.47, s * 0.105],
          [0.4, -0.86, s * 0.125],
          [0.36, -1.2, s * 0.13],
        ],
        [0.11, 0.088, 0.082],
      );
      b.push(
        loft(
          [
            [0, 0.3, 0.15],
            [0.07, 0.29, 0.145],
            [0.12, 0.2, 0.13],
          ].map(([y, l, q]) =>
            bevel2(rect2(l, q), 0.05, 3).map((p) =>
              V3(0.41 + p[0] - y * 0.25, -1.31 + y, s * 0.13 + p[1]),
            ),
          ),
          { angle: 30 },
        ),
      );
    }
    k.push(block(0.06, 0.12, 0.2, [0.54, 0.05, 0], [0, 0, 0], 0.02));
    return { white: w, dark: b, black: k, ti: t, glass: gl };
  }
  // ---- PORTER, module transporter -----------------------------------------------------------------------
  // Two tapered girders carry everything. Every wheel steers under its own bracket: the guard over the tyre is the
  // crown of a one-legged fork, and the leg beside the tyre is a telescoping column that takes up the ground, so the
  // frame stays level on a slope. Four telescoping posts lift the load.
  // WX puts the kingpins one full sweep of the tyre (2.97 m, corners included) outside the girders, so the wheels
  // turn through any angle without touching the frame. The under edge of each bracket follows that sweep.
  //   chassis, cab       groups; the page sets the height of the level chassis, and the height of the cab
  //   wheels             eight locators (x -9.3 first, then 9.3); the page sets their y
  //   poseWheels(yaw, distance)            steers and rolls all wheels, after chassis and wheels are placed
  //   poseLift(top, closure, winchStation) height of the crossheads, 0 open .. 1 closed, winches at z = +-station
  function buildPorter({ top = 14.6, closure = 1 } = {}) {
    const g = new Group(),
      chassis = new Group(),
      cab = new Group(),
      PI = Math.PI;
    g.name = "PORTER";
    chassis.name = "porter-chassis";
    cab.name = "porter-power-and-sensing-unit";
    g.add(chassis);
    chassis.add(cab);
    const ti = [],
      black = [],
      X = 5.55,
      WX = 9.3,
      ZW = [-10, -3.3, 3.3, 10],
      R = 2.82,
      POST_BASE = 5.02;
    // girder: deep under the lift posts, slim at the tail, closed box with a lightened web
    const depth = [
      [-13.7, 3.75, 4.75],
      [-12.4, 3.4, 5.0],
      [-9.5, 3.2, 5.02],
      [-6.5, 3.2, 5.02],
      [-3.4, 3.62, 5.02],
      [3.4, 3.62, 5.02],
      [6.5, 3.2, 5.02],
      [9.5, 3.2, 5.02],
      [12.2, 3.3, 5.1],
      [13.6, 3.3, 4.9],
    ];
    const girder = loft(
      depth.map(([z, a, b]) =>
        bevel2(
          [
            [-0.53, a],
            [0.53, a],
            [0.53, b],
            [-0.53, b],
          ],
          0.12,
          2,
        ).map((p) => V3(p[0], p[1], z)),
      ),
      { angle: 14 },
    );
    for (const s of [-1, 1]) {
      ti.push(girder.clone().translate(s * X, 0, 0));
      for (const e of [-1, 1])
        for (const [z0, z1] of [
          [-6.1, -0.5],
          [0.5, 6.1],
        ])
          black.push(
            xform(
              prism(
                [
                  [z0 + 0.1, 4.02],
                  [z1 - 0.1, 4.02],
                  [z1 - 0.1, 4.82],
                  [z0 + 0.1, 4.82],
                ],
                -0.01,
                0.012,
                { c: 0, corner: 0.3, n: 4 },
              ),
              { r: [0, -PI / 2, 0], p: [s * X + e * 0.531, 0, 0] },
            ),
          );
    }
    // steering brackets: haunched arms from the outer face of the girder, flat on top to pass under CRADLE's deck
    const sweep = (u) =>
      u < 1.08 ? 2.98 : u < 2.54 ? Math.sqrt(10.05 - u * u) : Math.sqrt(Math.max(0, 8.84 - u * u));
    const arm = loft(
      [3.24, 2.92, 2.78, 2.62, 2.4, 2.1, 1.7, 1.2, 0.5, -0.5].map((u) => {
        const y0 = Math.max(3.72, R + sweep(u) + 0.045),
          w = lerp(0.98, 0.5, Math.min(1, (3.24 - u) / 2.9));
        return bevel2(
          [
            [-w, y0],
            [w, y0],
            [w, 5.985],
            [-w, 5.985],
          ],
          Math.min(0.07, (5.985 - y0) * 0.3),
          2,
        ).map((q) => V3(WX - u, q[1], q[0]));
      }),
      { angle: 20 },
    );
    for (const s of [-1, 1])
      for (const z of ZW)
        ti.push(
          (s < 0 ? mirrorX(arm.clone()) : arm.clone()).translate(0, 0, z),
          disc(0.46, 0.05, 28, 0.015).translate(s * WX, 5.815, z),
        );
    const wheels = [-1, 1].flatMap((s) =>
      ZW.map((z) => {
        const o = new Group();
        o.position.set(s * WX, R, z);
        return o;
      }),
    );
    g.add(...wheels);
    const r0 = 2.88,
      fork = loft(
        range(seg(18, 8) + 1, (i, u) => {
          const t = lerp(0.72, PI - 0.72, u),
            k = 0.05 + 0.05 * Math.sin(t) ** 6;
          return [
            [-0.9, r0],
            [0.9, r0],
            [1.08, r0 - 0.06],
            [1.08, r0 + k],
            [-0.9, r0 + k],
          ].map(([x, r]) => V3(x, r * Math.sin(t), r * Math.cos(t)));
        }),
        { angle: 30 },
      );
    // the leg stands on the girder's side of the tyre, clear of CRADLE's keels: a housing hung from the crown, three
    // stages nested in it, and a knuckle that carries the wheel motor from below
    const LEG = 1.61,
      HOUSING = -1.3,
      SOLE = -1.42,
      STROKE = 3.3;
    const housing = loft(
      [
        [2.92, 0.93, 1.09, 0.64],
        [2.38, 0.95, 1.46, 0.6],
        [2.02, 1.02, 1.93, 0.56],
        [1.42, 1.27, 1.93, 0.54],
        [HOUSING, 1.27, 1.93, 0.54],
      ].map(([y, a, b, d]) =>
        bevel2(
          [
            [a, -d],
            [b, -d],
            [b, d],
            [a, d],
          ],
          0.07,
          2,
        ).map((q) => V3(q[0], y, q[1])),
      ),
      { angle: 24 },
    );
    const forks = movable(
      g,
      [fork, housing, rod(V3(0, 2.9, 0), V3(0, 3.01, 0), 0.4, 0.4, 24)],
      FIN.ti,
      "porter-steering-forks",
      8,
    );
    const knuckles = movable(
      g,
      [
        prism(
          [
            [1.0, -0.3],
            [1.21, -0.3],
            [1.24, SOLE - 0.3],
            [1.0, SOLE - 0.3],
          ],
          -0.5,
          0.5,
          { c: 0.04, corner: 0.05 },
        ),
        prism(
          [
            [1.12, SOLE],
            [1.91, SOLE],
            [1.91, SOLE - 0.14],
            [1.7, SOLE - 0.27],
            [1.12, SOLE - 0.27],
          ],
          -0.46,
          0.46,
          { c: 0.04, corner: 0.05 },
        ),
      ],
      FIN.ti,
      "porter-knuckles",
      8,
    );
    const motors = movable(
      g,
      [
        xform(
          turn(
            [
              [0, 0.86],
              [0.7, 0.86],
              [0.92, 0.94],
              [0.98, 1.0],
              [0.98, 1.12],
              [0.9, 1.2],
              [0.5, 1.24],
              [0, 1.24],
            ],
            34,
            { angle: 30 },
          ),
          { r: [0, 0, -PI / 2] },
        ),
        rod(V3(0.42, 0, 0), V3(0.92, 0, 0), 0.28, 0.36, 24),
      ],
      FIN.dark,
      "porter-wheel-motors",
      8,
    );
    const legs = movable(
        g,
        [block(1, 1, 1, [0, 0.5, 0], [0, 0, 0], 0.045)],
        FIN.bright,
        "porter-leg-stages",
        24,
      ),
      bands = movable(
        g,
        [block(1, 1, 1, [0, 0.5, 0], [0, 0, 0], 0.045)],
        FIN.dark,
        "porter-leg-collars",
        24,
      );
    // tyre: woven NiTi carcass with bent lugs, same construction as the small wheels
    const T = meshTyre(2.66, 1.72, { lugs: TIER === "low" ? 12 : 18, lug: 0.16, cells: 64, n: 40 }),
      cap = xform(
        turn(
          [
            [0, 0.5],
            [0.3, 0.5],
            [0.52, 0.4],
            [0.6, 0.1],
            [0.6, -0.5],
            [0, -0.5],
          ],
          20,
          { angle: 30 },
        ),
        { r: AX.x },
      );
    const tyres = movable(g, T.tyre, T.mat, "porter-tyres", 8),
      sides = wheels.map((w) => Math.sign(w.position.x)),
      rims = mirroredWheels(
        g,
        [...T.lugs, ...wheelRim(2.66, 1.72, 7)],
        FIN.ti,
        "porter-rims",
        sides,
      ),
      hubs = mirroredWheels(g, cap, FIN.dark, "porter-hubs", sides);
    // power and sensing unit: one white wedge between the girder tips, black slot across the nose
    {
      const side = [
          [12.75, 3.15],
          [16.9, 3.15],
          [17.75, 3.75],
          [17.62, 4.45],
          [15.1, 6.62],
          [13.1, 6.62],
          [12.75, 6.2],
        ],
        sec = (x, k) =>
          bevel2(
            side.map(([z, y]) => [z - (z > 14 ? k * 1.0 : 0), y - (y > 5 ? k * 0.55 : 0)]),
            0.22,
            3,
          ).map((p) => V3(x, p[1], p[0]));
      const c = partList(),
        shift = (list) => list.map((q) => q.translate(0, -5.25, -15.16));
      c.white.push(
        loft(
          [
            sec(-7.2, 0.75),
            sec(-7.02, 0.22),
            sec(-6.5, 0),
            sec(6.5, 0),
            sec(7.02, 0.22),
            sec(7.2, 0.75),
          ],
          { angle: 22 },
        ),
      );
      c.ti.push(
        block(12.6, 0.6, 0.6, [0, 3.2, 17.05], [0, 0, 0], 0.12),
        block(13.0, 0.5, 2.6, [0, 3.12, 14.4], [0, 0, 0], 0.08),
      );
      for (const s of [-1, 1]) c.ti.push(block(1.14, 1.5, 1.6, [s * X, 4.1, 13.2], [0, 0, 0], 0.1));
      const tilt = Math.atan2(17.62 - 15.1, 6.62 - 4.45),
        q = (u) => [lerp(4.45, 6.62, u), lerp(17.62, 15.1, u)],
        [y, z] = q(0.2);
      c.black.push(
        xform(prism(rect2(12.2, 0.52), -0.05, 0.05, { c: 0.02, corner: 0.2, n: 4 }), {
          r: [-tilt, 0, 0],
          p: [0, y, z],
        }),
      );
      for (const s of [-1, 1]) {
        c.lamp.push(
          xform(block(1.5, 0.2, 0.05, [0, 0, 0.06], [0, 0, 0], 0.03), {
            r: [-tilt, 0, 0],
            p: [s * 4.9, y, z],
          }),
        );
        for (const x of [0.5, 1.6])
          c.glass.push(
            xform(disc(0.16, 0.06, 22, 0.02), {
              r: [PI / 2 - tilt, 0, 0],
              p: [s * x, y + 0.05 * Math.sin(tilt), z + 0.05 * Math.cos(tilt)],
            }),
          );
      }
      // louvred radiators on the sloping back of the wedge
      for (const s of [-1, 1]) {
        const [ry, rz] = q(0.68);
        c.ti.push(xform(box0(4.6, 1.75, 0.08), { r: [-tilt, 0, 0], p: [s * 3.1, ry, rz] }));
        for (let i = 0; i < 6; i++) {
          const [ly, lz] = q(0.44 + i * 0.094);
          c.white.push(
            xform(box0(4.4, 0.2, 0.05), {
              r: [-tilt, 0, 0],
              p: [s * 3.1, ly + 0.055 * Math.sin(tilt), lz + 0.055 * Math.cos(tilt)],
            }),
          );
        }
      }
      for (const list of Object.values(c)) shift(list);
      writeParts(cab, c, "porter-unit").forEach((m) => {
        if (m.material === FIN.lamp) m.castShadow = false;
      });
      stencil(
        cab,
        [-1, 1].map((s) => [
          "PORTER",
          cab.children[0],
          [s * 7.1, 4.3 - 5.25, 14.6 - 15.16],
          [0, 0, -s],
          [0, 1, 0],
          2.2,
          0.6,
          0.02,
        ]),
      );
      cab.position.set(0, 5.25, 15.16);
    }
    // lift posts: four equal stages nest in a housing sunk through the girder, so the stowed height stays under
    // CRADLE's deck. Each post starts from its own housing and thereby levels the crossheads on a tilted chassis.
    const POSTS = [-1, 1].flatMap((s) => [-8, 8].map((z) => [s * X, z])),
      STAGE = 2.8;
    for (const [x, z] of POSTS)
      ti.push(
        loft(
          [
            [2.2, 1.46],
            [3.2, 1.66],
            [4.3, 2.3],
            [POST_BASE, 1.72],
          ].map(([y, d]) => bevel2(rect2(1.08, d), 0.12, 2).map((q) => V3(x + q[0], y, z + q[1]))),
          { angle: 24 },
        ),
        block(1.12, 0.16, 1.62, [x, POST_BASE, z], [0, 0, 0], 0.05),
      );
    const unit = [block(1, 1, 1, [0, -0.5, 0], [0, 0, 0], 0.045)],
      lower = movable(g, unit, FIN.ti, "porter-post-lower-stages", 8),
      upper = movable(g, unit, FIN.bright, "porter-post-upper-stages", 8),
      collars = movable(g, unit, FIN.dark, "porter-post-collars", 12);
    const portal = new Group();
    portal.name = "porter-lift-heads";
    g.add(portal); // everything at the height of the crossheads
    mesh(
      portal,
      POSTS.map(([x, z]) => block(1.08, 0.95, 1.26, [x, -0.055, z], [0, 0, 0], 0.08)),
      FIN.ti,
      "porter-post-heads",
    );
    // crosshead: each half is three nested beams that slide outboard through the post head to let a load in from above
    const BEAM = 2.1,
      beams = movable(
        portal,
        [
          loft(
            [-BEAM / 2, BEAM / 2].map((x) =>
              bevel2(
                [
                  [-0.5, -0.46],
                  [0.5, -0.46],
                  [0.42, 0.38],
                  [-0.42, 0.38],
                ],
                0.08,
                2,
              ).map((q) => V3(x, q[1], q[0])),
            ),
            { angle: 20 },
          ),
        ],
        FIN.ti,
        "porter-crossheads",
        12,
      );
    const rails = [-1, 1].map((s) => {
      const rail = new Group();
      rail.name = "porter-winch-rail";
      portal.add(rail);
      mesh(
        rail,
        [block(0.4, 0.36, 16.9, [0, -0.12, 0], [0, 0, 0], 0.05)],
        FIN.ti,
        "porter-winch-track",
      );
      rail.userData.winches = [-1, 1].map(() => {
        const w = new Group();
        rail.add(w);
        mesh(w, [block(0.8, 0.46, 0.92, [0, -0.5, 0], [0, 0, 0], 0.08)], FIN.dark, "porter-winch");
        mesh(
          w,
          [xform(disc(0.21, 0.9, 20, 0.03), { r: AX.x, p: [0, -0.66, 0] })],
          FIN.ti,
          "porter-sheave",
        );
        return w;
      });
      return { rail, side: s, winches: rail.userData.winches };
    });
    // The loaded way out runs tail first: each girder tip carries a sensor slot and a lamp.
    const tail = partList();
    for (const s of [-1, 1]) {
      ti.push(block(1.3, 1.16, 0.62, [s * X, 4.25, -13.72], [0, 0, 0], 0.13));
      black.push(block(1.02, 0.44, 0.06, [s * X, 4.42, -14.03], [0, 0, 0], 0.03));
      tail.lamp.push(block(0.92, 0.17, 0.06, [s * X, 3.95, -14.03], [0, 0, 0], 0.03));
      for (const x of [-0.24, 0.24])
        tail.glass.push(
          xform(disc(0.13, 0.05, 20, 0.02), { r: [-PI / 2, 0, 0], p: [s * X + x, 4.42, -14.07] }),
        );
    }
    writeParts(chassis, { ...tail, ti, black }, "porter-frame").forEach((m) => {
      if (m.material === FIN.lamp) m.castShadow = false;
    });
    const at = V3(0, 0, 0),
      size = V3(1, 1, 1),
      none = new Quaternion(),
      steer = new Quaternion(),
      roll = new Quaternion(),
      half = new Quaternion().setFromAxisAngle(V3(0, 1, 0), PI),
      UP = V3(0, 1, 0),
      m = new Matrix4();
    function poseWheels(yaw = 0, distance = 0) {
      roll.setFromAxisAngle(AXLE, -distance / R);
      wheels.forEach((w, i) => {
        steer.setFromAxisAngle(UP, yaw);
        tyres.set(i, m.compose(w.position, steer.multiply(roll), size));
        rims.set(i, m);
        hubs.set(i, m);
        steer.setFromAxisAngle(UP, yaw);
        if (w.position.x > 0) steer.multiply(half); // leg on the inner side when driving straight
        motors.set(i, m.compose(w.position, steer, size));
        knuckles.set(i, m);
        // crown and housing stay under the bracket; the stages reach down to the wheel in equal steps
        const drop = Math.max(0, chassis.position.y + R - w.position.y),
          step = (HOUSING - SOLE + drop) / 3;
        at.copy(w.position).y += drop;
        forks.set(i, m.compose(at, steer, size));
        const x = w.position.x + LEG * Math.cos(yaw) * (w.position.x > 0 ? -1 : 1),
          z = w.position.z - LEG * Math.sin(yaw) * (w.position.x > 0 ? -1 : 1),
          foot = w.position.y + drop + HOUSING;
        for (let k = 0; k < 3; k++) {
          const a = 0.52 - 0.11 * k,
            b = 0.92 - 0.14 * k;
          legs.set(
            i * 3 + k,
            m.compose(at.set(x, foot - (k + 1) * step, z), steer, size.set(a, STROKE, b)),
          );
          bands.set(
            i * 3 + k,
            m.compose(
              at.set(x, foot - k * step, z),
              steer,
              size.set(a + 0.2, Math.min(0.2, 0.5 * step), b + 0.22),
            ),
          );
        }
        size.set(1, 1, 1);
      });
    }
    function poseLift(height, closed = 1, station = 8) {
      portal.position.y = height;
      chassis.updateMatrix();
      POSTS.forEach(([x, z], i) => {
        const foot = V3(x, POST_BASE, z).applyMatrix4(chassis.matrix),
          step = Math.max(0.01, (height - 0.3 - foot.y) / 4);
        for (let k = 0; k < 4; k++) {
          const w = 0.92 - k * 0.08,
            d = 1.4 - k * 0.13,
            u = (k + 1) / 4;
          at.set(lerp(foot.x, x, u), foot.y + (k + 1) * step, lerp(foot.z, z, u));
          (k < 2 ? lower : upper).set(i * 2 + (k % 2), m.compose(at, none, size.set(w, STAGE, d)));
          if (k < 3)
            collars.set(
              i * 3 + k,
              m.compose(at, none, size.set(w + 0.08, Math.min(0.18, 0.4 * step), d + 0.08)),
            );
        }
        for (let k = 0; k < 3; k++)
          beams.set(
            i * 3 + k,
            m.compose(
              at.set(Math.sign(x) * lerp(6.54, 5.0 - 2.02 * k, closed), 0, z),
              none,
              size.set(1, 1 - 0.1 * k, 1 - 0.12 * k),
            ),
          );
      });
      size.set(1, 1, 1);
      for (const r of rails) {
        r.rail.position.x = r.side * (X - 2.55 * closed);
        r.winches[0].position.z = -station;
        r.winches[1].position.z = station;
      }
    }
    poseWheels();
    poseLift(top, closure);
    return {
      group: g,
      chassis,
      cab,
      wheels,
      wheelRadius: R,
      rails,
      poseWheels,
      poseLift,
      winchDrop: 0.8,
    };
  }
  // ---- CRADLE, cargo landing platform --------------------------------------------------------------------
  // Keel girders and corner arms carry the load in bare metal; propellant sits in four corner nacelles.
  //   feet      four matrices, ground side centre of each pad (x -, z - first, then z +, then x +); flat ground if absent
  //   gantry    trolley and hook, moved along x by the page; hook is lowered by the page
  //   poseCrane(z)           winch carriage along the header, jib sections out to the trolley
  //   poseOutriggers(k, pads) booms toward the transporter lane, k 0..1; pads = [{ y, quaternion }]
  function buildCradle({ feet = null } = {}) {
    const g = new Group(),
      PI = Math.PI;
    g.name = "CRADLE";
    const white = [],
      ti = [],
      dark = [],
      black = [],
      bright = [],
      bells = [],
      K = 12.54;
    // deck: thin plate on cross beams, tapering edge; tie-down tracks instead of painted panels
    ti.push(
      loft(
        [
          [6.36, -0.9],
          [6.5, 0],
          [6.66, 0],
          [6.76, -0.12],
        ].map(([y, k]) =>
          bevel2(rect2(30.7 + 2 * k, 44.3 + 2 * k), 1.4, 3).map((p) => V3(p[0], y, p[1])),
        ),
        { angle: 20 },
      ),
    );
    for (const x of [-11, -5.5, 0, 5.5, 11]) black.push(box0(0.36, 0.03, 38.4, [x, 6.77, 0]));
    for (const s of [-1, 1]) black.push(box0(27.6, 0.03, 0.36, [0, 6.77, s * 19.2]));
    // keels: deep at the arms, slim between, with lightening holes; PORTER passes between them
    const prof = [
      [-22.2, 5.2],
      [-20.6, 4.35],
      [-15.5, 4.35],
      [-11, 5.0],
      [11, 5.0],
      [15.5, 4.35],
      [20.6, 4.35],
      [22.2, 5.2],
    ];
    for (const s of [-1, 1]) {
      ti.push(
        loft(
          prof.map(([z, y]) =>
            bevel2(
              [
                [s * K - 1.5, y],
                [s * K + 1.5, y],
                [s * K + 1.9, 6.42],
                [s * K - 1.9, 6.42],
              ],
              0.16,
              2,
            ).map((p) => V3(p[0], p[1], z)),
          ),
          { angle: 14 },
        ),
      );
      for (const e of [-1, 1])
        for (const z of [-7.6, -2.55, 2.55, 7.6])
          black.push(
            xform(prism(rect2(3.9, 0.62), -0.012, 0.012, { c: 0, corner: 0.28, n: 4 }), {
              r: [0, PI / 2, 0],
              p: [s * K + e * 1.72, 5.76, z],
            }),
          );
    }
    for (const z of [-19.6, -9.8, 0, 9.8, 19.6])
      ti.push(block(21.6, 0.36, 0.7, [0, 6.26, z], [0, 0, 0], 0.05));
    // corner: arm from the keel, nacelle, landing leg with one drag brace
    const c = { white: [], ti: [], dark: [], black: [], bright: [], bells: [] };
    {
      const N = [18, 23],
        kx = K + 1.2,
        rr = (w, k) => bevel2(rect2(w, w), k, 4),
        sec = [
          [3.06, 2.7, 0.9],
          [3.12, 3.0, 1.0],
          [3.5, 3.36, 1.1],
          [4.4, 3.5, 1.1],
          [6.9, 3.5, 1.1],
          [7.5, 3.3, 1.05],
          [7.82, 2.9, 0.95],
          [7.94, 2.4, 0.8],
        ];
      c.white.push(
        loft(
          sec.map(([y, w, k]) => rr(w, k).map((p) => V3(N[0] + p[0], y, N[1] + p[1]))),
          { angle: 24 },
        ),
      );
      c.ti.push(
        loft(
          [
            [5.5, 3.5],
            [5.5, 3.6],
            [5.86, 3.6],
            [5.86, 3.5],
          ].map(([y, w]) => rr(w, 1.12).map((p) => V3(N[0] + p[0], y, N[1] + p[1]))),
          { angle: 24 },
        ),
      );
      c.black.push(...[0.62, 0, -0.62].map((o) => box0(1.7, 0.02, 0.26, [N[0], 7.945, N[1] + o])));
      c.dark.push(
        turn(
          [
            [0.6, 2.75],
            [1.42, 2.75],
            [1.6, 3.08],
            [0.6, 3.08],
            [0.6, 2.75],
          ],
          36,
          { angle: 28 },
        ).translate(N[0], 0, N[1]),
      );
      engineBell(1.47, 2.05, 28, { bell: c.bells, dark: c.dark, ti: c.ti }, [N[0], 0.78, N[1]]);
      // forked arm: upper and lower chord with a web, from the keel end to the nacelle belt
      c.ti.push(
        blade(
          V3(K + 0.4, 6.1, 19.0),
          V3(N[0] - 1.0, 5.95, N[1] - 1.5),
          [1.5, 0.7],
          [0.9, 0.46],
          V3(0.65, 0, -0.76),
          0.16,
        ),
        blade(
          V3(K + 0.5, 4.75, 18.6),
          V3(N[0] - 1.0, 4.4, N[1] - 1.5),
          [1.5, 0.6],
          [0.9, 0.42],
          V3(0.65, 0, -0.76),
          0.16,
        ),
        blade(
          V3(K + 1.6, 4.8, 19.4),
          V3(N[0] - 1.4, 5.8, N[1] - 1.9),
          [0.34, 0.34],
          [0.3, 0.3],
          V3(0.65, 0, -0.76),
          0.2,
        ),
      );
    }
    for (const sx of [1, -1])
      for (const sz of [1, -1])
        for (const [k, L] of Object.entries(c))
          for (const q of L) {
            let w = q.clone();
            if (sz < 0) {
              w = mirrorX(w.rotateY(PI / 2)).rotateY(-PI / 2);
            }
            if (sx < 0) w = mirrorX(w);
            ({ white, ti, dark, black, bright, bells })[k].push(w);
          }
    // legs: hinge on the keel, piston to the pad, one drag brace to the arm. Each reaches down to its own ground.
    // The pads stand 1.2 m clear of the nozzle lips in plan, outside the exhaust.
    const PADS = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx * 22.2, sz * 20.6])),
      ribs = range(8, (i) =>
        xform(
          prism(
            [
              [0.55, 0.2],
              [1.95, 0.17],
              [0.6, 0.56],
            ],
            -0.045,
            0.045,
            { c: 0, corner: 0.01, n: 1 },
          ),
          { r: [0, (i * PI) / 4 + 0.39, 0] },
        ),
      );
    const pad = [
      turn(
        [
          [0, 0.0],
          [1.8, 0.0],
          [2.08, 0.06],
          [2.13, 0.16],
          [2.08, 0.22],
          [1.9, 0.2],
          [1.4, 0.26],
          [0.75, 0.42],
          [0.62, 0.6],
          [0.3, 0.62],
          [0, 0.62],
        ],
        40,
        { angle: 30 },
      ),
      ...ribs,
    ];
    PADS.forEach(([x, z], i) => {
      const sx = Math.sign(x),
        sz = Math.sign(z),
        seat = feet?.[i] ?? new Matrix4().makeTranslation(x, 0.02, z),
        A = V3(sx * 14.2, 5.35, sz * 18),
        F = V3(0, 0.6, 0).applyMatrix4(seat),
        d = F.clone().sub(A),
        at = (u) => A.clone().addScaledVector(d, u),
        side = V3(-0.43 * sx, 0, 0.9 * sz);
      ti.push(
        blade(A, at(0.56), [1.5, 0.95], [0.95, 0.8], side, 0.2),
        blade(
          V3(sx * 16.6, 4.6, sz * 21.3),
          at(0.5),
          [0.42, 0.42],
          [0.36, 0.36],
          V3(0, 0, 1),
          0.25,
        ),
        ...pad.map((q) => q.clone().applyMatrix4(seat)),
      );
      bright.push(rod(at(0.5), at(0.985), 0.32, 0.32, 20));
      dark.push(
        along(disc(0.58, 0.34, 24, 0.05), at(0.54), at(0.6)),
        rod(
          A.clone().addScaledVector(side, 0.95),
          A.clone().addScaledVector(side, -0.95),
          0.5,
          0.5,
          24,
        ),
        turn(
          range(6, (i, u) => [0.44 * Math.sin(PI * u), -0.44 * Math.cos(PI * u)]),
          14,
          { angle: 70 },
        ).translate(F.x, F.y, F.z),
      );
    });
    // one A-frame at each end and a haunched header: the crane is a single line over the cargo
    const H = 27.0;
    for (const s of [-1, 1]) {
      const z = s * 21.1;
      for (const e of [-1, 1])
        ti.push(
          blade(
            V3(e * 4.6, 6.6, z),
            V3(e * 0.62, H - 0.6, z),
            [1.25, 1.7],
            [0.66, 1.15],
            V3(1, 0, 0),
            0.16,
          ),
          block(2.1, 0.4, 2.7, [e * 4.6, 6.84, z], [0, 0, 0], 0.08),
        );
      ti.push(
        blade(V3(-3.2, 14.2, z), V3(3.2, 14.2, z), [0.7, 0.62], [0.7, 0.62], V3(0, 1, 0), 0.16),
        block(2.3, 1.7, 1.5, [0, H - 0.2, z], [0, 0, 0], 0.14),
      );
    }
    ti.push(
      loft(
        [-21.9, -20.4, -15.5, 0, 15.5, 20.4, 21.9].map((z) => {
          const a = Math.abs(z),
            h = a > 21 ? 1.0 : a > 20 ? 1.5 : a > 15 ? 0.9 : 1.05;
          return bevel2(
            [
              [-0.62, H + 0.72 - h * 1.25],
              [0.62, H + 0.72 - h * 1.25],
              [0.72, H + 0.72],
              [-0.72, H + 0.72],
            ],
            0.1,
            2,
          ).map((p) => V3(p[0], p[1], z));
        }),
        { angle: 16 },
      ),
    );
    for (const e of [-1, 1]) black.push(box0(0.02, 0.24, 37.6, [e * 0.712, H + 0.42, 0]));
    // travelling winch with its telescoping jib; the trolley and the hook hang from the jib's end
    const craneHeight = 25.8,
      carriage = new Group(),
      gantry = new Group(),
      trolley = new Group(),
      hook = new Group();
    carriage.name = "cradle-travelling-winch";
    gantry.name = "cradle-hoist-trolley";
    g.add(carriage, gantry);
    gantry.add(trolley, hook);
    mesh(
      carriage,
      [block(2.5, 1.9, 2.9, [0, H - 0.62, 0], [0, 0, 0], 0.14)],
      FIN.dark,
      "cradle-winch-housing",
    );
    mesh(
      carriage,
      [-1, 1].flatMap((e) =>
        [-0.95, 0.95].map((z) => block(0.16, 1.5, 0.5, [e * 1.08, H - 0.1, z], [0, 0, 0], 0.04)),
      ),
      FIN.ti,
      "cradle-winch-hangers",
    );
    mesh(
      carriage,
      [-1, 1].flatMap((e) =>
        [-0.95, 0.95].map((z) =>
          xform(disc(0.3, 0.3, 20, 0.04), { r: AX.x, p: [e * 0.86, H + 0.42, z] }),
        ),
      ),
      FIN.bright,
      "cradle-winch-rollers",
    );
    const JIB = 5,
      jib = movable(
        carriage,
        [block(1, 1, 1, [0, 0, 0], [0, 0, 0], 0.03)],
        FIN.ti,
        "cradle-jib",
        JIB,
      ),
      collars = movable(
        carriage,
        [block(1, 1, 1, [0, 0, 0], [0, 0, 0], 0.03)],
        FIN.dark,
        "cradle-jib-collars",
        2 * (JIB - 1),
      );
    mesh(
      trolley,
      [block(1.7, 0.88, 1.8, [0, craneHeight - 0.64, 0], [0, 0, 0], 0.16)],
      FIN.white,
      "cradle-trolley",
    );
    mesh(
      hook,
      [
        block(0.9, 0.26, 0.7, [0, 0.05, 0], [0, 0, 0], 0.06),
        ...both(block(0.12, 0.3, 0.5, [0.3, -0.03, 0], [0, 0, 0], 0.02)),
      ],
      FIN.ti,
      "cradle-hook",
    );
    // hand-over outriggers toward the transporter lane: eight nested sections stow through the keel. Their inner ends
    // stop short of PORTER's wheels, which stand under the deck during the descent.
    const SECTIONS = 8,
      REACH = 5.0,
      booms = [-1, 1].map((f) => {
        // clear of the landing legs beside them on the way out
        const start = V3(-13.6, 5.1, f > 0 ? 9 : -11.5),
          end = V3(-42, 4.94, f > 0 ? 40.5 : -31.8),
          dir = end.clone().sub(start),
          length = dir.length();
        dir.normalize();
        return {
          start,
          end,
          dir,
          length,
          turn: new Quaternion().setFromUnitVectors(V3(0, 0, 1), dir),
        };
      });
    const boom = movable(
        g,
        [block(1, 1, 1, [0, 0, -0.5], [0, 0, 0], 0.04)],
        FIN.ti,
        "cradle-outrigger-booms",
        2 * SECTIONS,
      ),
      jacks = movable(
        g,
        [rod(V3(0, 0, 0), V3(0, 1, 0), 0.28, 0.28, 20)],
        FIN.bright,
        "cradle-outrigger-jacks",
        2,
      );
    const soles = movable(
        g,
        [
          turn(
            [
              [0, 0],
              [1.3, 0],
              [1.52, 0.06],
              [1.54, 0.14],
              [1.4, 0.17],
              [0.6, 0.34],
              [0.42, 0.5],
              [0, 0.5],
            ],
            36,
            { angle: 30 },
          ),
        ],
        FIN.ti,
        "cradle-outrigger-feet",
        2,
      ),
      saddles = movable(
        g,
        [block(0.95, 0.8, 0.95, [0, 0, 0], [0, 0, 0], 0.1)],
        FIN.dark,
        "cradle-outrigger-saddles",
        2,
      );
    const m = new Matrix4(),
      p = V3(0, 0, 0),
      size = V3(1, 1, 1),
      none = new Quaternion();
    function poseCrane(z = 0) {
      carriage.position.z = trolley.position.z = z;
      const x = gantry.position.x,
        out = Math.sign(x) * Math.max(0, Math.abs(x) - 4.15),
        way = Math.sign(out) || 1;
      for (let i = 0; i < JIB; i++) {
        const h = 0.98 - 0.12 * i,
          w = 1.42 - 0.17 * i,
          cx = (out * i) / (JIB - 1);
        jib.set(i, m.compose(p.set(cx, craneHeight - 0.32, 0), none, size.set(10.5, h, w)));
        if (i < JIB - 1)
          for (const e of [-1, 1])
            collars.set(
              2 * i + (e + 1) / 2,
              m.compose(
                p.set(cx + e * way * 5.16, craneHeight - 0.32, 0),
                none,
                size.set(0.24, h + 0.1, w + 0.1),
              ),
            );
      }
    }
    function poseOutriggers(k = 0, pads = null) {
      const down = Math.max(0, Math.min(1, (k - 0.72) / 0.28)),
        load = down * down * (3 - 2 * down);
      booms.forEach((o, b) => {
        for (let i = 0; i < SECTIONS; i++)
          boom.set(
            b * SECTIONS + i,
            m.compose(
              p
                .copy(o.start)
                .addScaledVector(o.dir, lerp(2.3 + 0.05 * i, (o.length * (i + 1)) / SECTIONS, k)),
              o.turn,
              size.set(1.0 - 0.07 * i, 1.12 - 0.08 * i, REACH),
            ),
          );
        const tip = o.start.clone().addScaledVector(o.dir, lerp(2.2, o.length - 0.4, k)),
          rest = tip.y - 1.35,
          y = lerp(rest, pads?.[b].y ?? 0, load);
        size.set(1, 1, 1);
        saddles.set(b, m.compose(tip, o.turn, size));
        soles.set(b, m.compose(p.set(tip.x, y, tip.z), pads?.[b].quaternion ?? none, size));
        jacks.set(
          b,
          m.compose(
            p.set(tip.x, y + 0.4, tip.z),
            none,
            size.set(1, Math.max(0.05, tip.y - y - 0.4), 1),
          ),
        );
        size.set(1, 1, 1);
      });
    }
    const shells = writeParts(
        g,
        { ...partList(), white, ti, dark, black, bright, bell: bells },
        "cradle",
      ),
      shell = shells.find((q) => q.material === FIN.white);
    stencil(
      g,
      [-1, 1].flatMap((s) =>
        [-23, 23].map((z) => [
          "CRADLE",
          shell,
          [s * 19.75, 6.6, z],
          [0, 0, -s],
          [0, 1, 0],
          1.6,
          0.4,
          0.02,
        ]),
      ),
    );
    hook.position.y = 21.6;
    poseCrane();
    poseOutriggers();
    return {
      group: g,
      gantry,
      trolley,
      hook,
      craneHeight,
      outriggers: booms,
      poseCrane,
      poseOutriggers,
      chamberY: 2.6,
    };
  }
  // ---- where TR-Q1 stands on planet 4 -------------------------------------------------------------
  // Measured on the basin of each quality tier: hull height, ramp toe, pitch and cross roll of the ramp,
  // height of the four feet above the hull's origin and the tilt of their pads (quaternions).
  const BASIN = {
    x: -1382,
    z: 3148,
    tiers: {
      high: {
        y: -1674.773138,
        toeY: 0.378825,
        angle: -0.32685565,
        roll: 0.00106613,
        feet: [0.22643, 0.277325, 0.540208, 0.500515],
        pads: [
          [0.0244585, 0, 0.01211535, 0.99962743],
          [0.01546082, 0, -0.03223784, 0.99936064],
          [0.01546082, 0, -0.03223784, 0.99936064],
          [0.0154709, 0, 0.02460835, 0.99957745],
        ],
      },
      mid: {
        y: -1674.053746,
        toeY: 0.451807,
        angle: -0.31343663,
        roll: 0.03301016,
        feet: [-0.055992, -0.139822, 0.235799, 0.459822],
        pads: [
          [0.03035155, 0, 0.00493272, 0.99952711],
          [0.02691625, 0, 0.00999814, 0.99958769],
          [0.02204962, 0, 0.01649229, 0.99962084],
          [0.03035155, 0, 0.00493272, 0.99952711],
        ],
      },
      low: {
        y: -1671.943732,
        toeY: 0.439314,
        angle: -0.3157421,
        roll: -0.031394,
        feet: [-0.278528, 0.176649, 0.547996, 0.143351],
        pads: [
          [0.02480979, 0, -0.02676795, 0.99933375],
          [0.02480979, 0, -0.02676795, 0.99933375],
          [0.01224095, 0, -0.0092745, 0.99988206],
          [0.02480979, 0, -0.02676795, 0.99933375],
        ],
      },
    },
  };
  function landingPlace() {
    const at = BASIN.tiers[TIER];
    return {
      x: BASIN.x,
      y: at.y,
      z: BASIN.z,
      dock: {
        hatchZ: -3.78,
        toeZ: -8.68,
        entryZ: -8.68,
        floorY: 2.04,
        halfWidth: 1.45,
        backZ: 0.8,
        toeY: at.toeY,
        openAngle: at.angle,
        crossRoll: at.roll,
      },
      legs: at.feet.map((foot, i) => ({ foot, pad: at.pads[i] })),
    };
  }
  // TR-Q1 between the stars, for the observation and voyage works: legs folded, ramp closed, nothing moves.
  // One mesh per surface, at the scale and about the centre those scenes work with. It is seen small, where the
  // fine seams would break up into dots, so they are left out.
  function buildCruiser({ scale = 0.54, y = -1.313 } = {}) {
    const { group } = buildLander({ fold: 1, seams: false }),
      root = new Group(),
      surfaces = new Map(),
      place = new Matrix4(),
      scene = new Matrix4().makeScale(scale, scale, scale).setPosition(0, y, 0);
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (!o.isMesh) return;
      if (!surfaces.has(o.material)) surfaces.set(o.material, []);
      surfaces
        .get(o.material)
        .push(o.geometry.clone().applyMatrix4(place.multiplyMatrices(scene, o.matrixWorld)));
    });
    for (const [material, parts] of surfaces) mesh(root, parts, material, material.name);
    return {
      group: root,
      glass: FIN.glass,
      beacon: V3(LN.beacon[0], 6.5, LN.beacon[2]).applyMatrix4(scene),
    };
  }
  // ---- the units, by the names of the exhibition ----
  return Object.freeze({
    rover: buildRover,
    lander: buildLander,
    cruiser: buildCruiser,
    drive: buildDrive,
    ferry: buildFerry,
    transfer: buildTransfer,
    serviceVehicle: buildServiceVehicle,
    porter: buildPorter,
    cradle: buildCradle,
    landingPlace,
    swivelAt,
    geometry: Object.freeze({ legs: LN, wheel: RV }),
  });
};
