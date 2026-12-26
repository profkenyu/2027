/*
 * 바퀴 자국 · 행성 1, 2, 4와 정착지
 *
 * 바퀴가 지나간 선을 따라 지면에 얇은 띠를 놓고, 띠 안에서 단면(눌린 바닥, 벽, 둔덕)과 돌기 무늬를 계산합니다.
 * 띠의 좌표는 옆 거리와 주행 거리(m)이므로 화면 해상도나 지형 격자의 크기와 관계없이 타이어의 실제 폭으로 보입니다.
 * 띠는 지면의 색에 배율만 곱합니다. 지면의 재질과 그림자는 바뀌지 않습니다.
 *
 * 쓰는 곳
 *   planet-engine.js    로버 (행성 1, 2). 띠는 여기서 만들고 셰이더는 같은 식을 TSL로 옮겨 씁니다.
 *   planet-04.html      로버
 *   settlement-*.js, end.html   PORTER, TR-Q4, 작업 수레, TR-W01·TR-W02
 *
 * 물리: 바퀴 하중 = 질량 x 중력 / 바퀴 수. 바퀴의 폭, 간격, 돌기 간격은 기체의 실제 치수.
 * 근사: 깊이는 Bekker의 바퀴 침하식. 질량과 지면의 단단한 정도는 가정입니다.
 * 연출: 둔덕의 높이, 벽의 거친 정도, 눌린 바닥의 색, 정착지의 오래된 자국이 바람에 메워지는 빠르기와 고르지 않은 정도.
 */
(() => {
  "use strict";

  // Bekker sinkage of a rigid wheel, m.  load kN, width b and diameter d in m; kc, kphi in kN, m.
  //   z = (3 W / (b (3 - n) (kc / b + kphi) sqrt(d))) ^ (2 / (2 n + 1))
  function wheelSinkage(load, b, d, { n, kc, kphi }) {
    return Math.pow((3 * load) / (b * (3 - n) * (kc / b + kphi) * Math.sqrt(d)), 2 / (2 * n + 1));
  }

  // Settled snow of the planet 4 basin, 0.8 g: the values of the pad marks in planet-04.html.
  const SNOW = Object.freeze({ gravity: 7.85, n: 1.6, kc: 4.37, kphi: 3000 });
  // A tyre is drawn standing on the surface, so a mark deeper than a fifth of its width would
  // contradict the wheel in it. Heavier vehicles stop at that depth.
  const markDepth = (mass, wheels, width, radius, soil = SNOW) =>
    Math.min(
      0.2 * width,
      wheelSinkage((mass * soil.gravity) / wheels / 1e3, width, 2 * radius, soil),
    );

  const EDGE = 1.75; // half width of the strip, in half widths of the tyre
  const FLOATS = 13; // per vertex: position 3, lane 4, tyre 3, way 3

  // One mesh for many lanes. Quads are written from the end of the index towards its start, so
  // the newest mark is drawn first; with depth writing each point of the ground is shaded once,
  // and a later wheel overprints an earlier one.
  function createStrips(
    T,
    { capacity, spacing = 0.3, heightAt = null, material, name = "wheel-tracks", level = 0 },
  ) {
    const data = new Float32Array(capacity * 4 * FLOATS);
    const position = new T.BufferAttribute(new Float32Array(capacity * 12), 3),
      lane = new T.BufferAttribute(new Float32Array(capacity * 16), 4),
      tyre = new T.BufferAttribute(new Float32Array(capacity * 12), 3),
      way = new T.BufferAttribute(new Float32Array(capacity * 12), 3);
    const parts = [
      [position, 0, 3],
      [lane, 3, 4],
      [tyre, 7, 3],
      [way, 10, 3],
    ];
    const index = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++)
      index.set(
        [0, 1, 2, 2, 1, 3].map((k) => i * 4 + k),
        i * 6,
      );
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", position);
    geometry.setAttribute("trackLane", lane);
    geometry.setAttribute("trackTyre", tyre);
    geometry.setAttribute("trackWay", way);
    geometry.setIndex(new T.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.renderOrder = -1 - level; // the mesh with the newer marks is drawn first
    mesh.visible = false;

    let count = 0,
      low = capacity,
      high = 0;
    // The two vertices at one end of quad q: end 0 is the older one.
    function writeEnd(q, end, p, nx, nz, s, birth, amount, spec, dx, dz, back) {
      const half = spec.width * 0.5 * EDGE;
      for (let side = 0; side < 2; side++) {
        const u = side ? half : -half,
          x = p.x + nx * u,
          z = p.z + nz * u;
        const at = (q * 4 + end * 2 + side) * FLOATS;
        data[at] = x;
        data[at + 1] = heightAt ? heightAt(x, z) : 0;
        data[at + 2] = z;
        data[at + 3] = u;
        data[at + 4] = s;
        data[at + 5] = birth;
        data[at + 6] = amount;
        data[at + 7] = spec.width * 0.5;
        data[at + 8] = spec.depth;
        data[at + 9] = back ? -spec.pitch : spec.pitch;
        data[at + 10] = dx;
        data[at + 11] = dz;
        data[at + 12] = (capacity - q) / capacity;
      }
      low = Math.min(low, q);
      high = Math.max(high, q + 1);
    }
    function flush() {
      if (high <= low) return;
      for (const [attribute, offset, size] of parts) {
        const to = attribute.array;
        for (let v = low * 4; v < high * 4; v++)
          for (let k = 0; k < size; k++) to[v * size + k] = data[v * FLOATS + offset + k];
        // The renderer empties the list when it uploads. Several steps can pass before a frame.
        if (attribute.updateRanges.length > 48) {
          attribute.clearUpdateRanges();
          attribute.addUpdateRange(0, to.length);
        } else attribute.addUpdateRange(low * 4 * size, (high - low) * 4 * size);
        attribute.needsUpdate = true;
      }
      low = capacity;
      high = 0;
      geometry.setDrawRange((capacity - count) * 6, count * 6);
      mesh.visible = count > 0;
    }
    const lanes = [];
    let laid = 0;
    // Finished segments by 4 m cell, to find ground that is already marked.
    const cells = new Map();
    const cellAt = (x, z) => (Math.floor(x / 4) + 32768) * 65536 + Math.floor(z / 4) + 32768;
    function remember(segment) {
      const a = cellAt(segment.ax, segment.az),
        b = cellAt(segment.bx, segment.bz);
      for (const key of a === b ? [a] : [a, b]) {
        const list = cells.get(key);
        if (list) list.push(segment);
        else cells.set(key, [segment]);
      }
    }
    // A full mesh drops its older half; those marks lie far behind the vehicle.
    function makeRoom() {
      const keep = capacity >> 1,
        shift = (capacity - keep) * 4 * FLOATS;
      data.copyWithin(shift, 0, keep * 4 * FLOATS);
      count = keep;
      for (const one of lanes) {
        one.live = one.last = one.prior = null;
      }
      cells.clear();
      low = capacity - keep;
      high = capacity;
    }

    function openLane(spec) {
      const one = { spec, last: null, live: null, s: 0, prior: null, step: 0 };
      lanes.push(one);
      // Does this wheel run in a mark that another wheel, or this one earlier, has left? A mark
      // that is only crossed does not count: the new one goes over it. Neither does a mark whose
      // newest print of lugs points the other way: a wheel that comes back leaves its own on top.
      function covered(x, z, reach, wayX, wayZ, armX, armZ) {
        let newest = 0,
          same = false;
        for (let i = -1; i <= 1; i++)
          for (let k = -1; k <= 1; k++) {
            const list = cells.get(cellAt(x + i * 4, z + k * 4));
            if (!list) continue;
            for (const g of list) {
              const ex = g.bx - g.ax,
                ez = g.bz - g.az,
                alike = !spec.pitch || (ex * armX + ez * armZ) * (g.back ? -1 : 1) >= 0;
              // The mark it is just laying.
              if (alike && g.lane === one && one.step - g.step < 6) continue;
              const t = Math.max(
                0,
                Math.min(1, ((x - g.ax) * ex + (z - g.az) * ez) / (ex * ex + ez * ez || 1)),
              );
              if (
                Math.abs(ex * wayX + ez * wayZ) <
                0.85 * Math.hypot(ex, ez) * Math.hypot(wayX, wayZ)
              )
                continue;
              if (g.order < newest) continue;
              if (
                Math.hypot(g.ax + ex * t - x, g.az + ez * t - z) <
                Math.min(reach, 0.5 * g.lane.spec.width)
              ) {
                newest = g.order;
                same = alike;
              }
            }
          }
        return same;
      }
      return {
        // The wheel leaves the ground here: the mark runs out instead of ending in a cut.
        lift() {
          const q = one.live ?? one.prior?.q ?? capacity;
          if (q < capacity) {
            data[(q * 4 + 2) * FLOATS + 6] = data[(q * 4 + 3) * FLOATS + 6] = 0;
            low = Math.min(low, q);
            high = Math.max(high, q + 1);
          }
          one.last = one.live = one.prior = null;
        },
        // x, z of the contact; heading = where the wheel points (rad, 0 = +z) or null.
        press(x, z, birth, heading = null, amount = 1) {
          const wayX = one.last ? x - one.last.x : heading === null ? 0 : Math.sin(heading),
            wayZ = one.last ? z - one.last.z : heading === null ? 0 : Math.cos(heading);
          const armX = heading === null ? wayX : Math.sin(heading),
            armZ = heading === null ? wayZ : Math.cos(heading);
          if (covered(x, z, (one.last ? 0.35 : 0.5) * spec.width, wayX, wayZ, armX, armZ))
            return this.lift();
          if (!one.last) {
            one.last = { x, z, birth, amount: 0 };
            return;
          }
          let dx = x - one.last.x,
            dz = z - one.last.z;
          const step = Math.hypot(dx, dz);
          if (step < 0.02) return;
          if (step > spacing * 12) {
            this.lift();
            return;
          }
          dx /= step;
          dz /= step;
          // A wheel dragged sideways leaves no clean print.
          const grip =
            heading === null ? 1 : Math.abs(dx * Math.sin(heading) + dz * Math.cos(heading));
          const print = amount * (0.35 + 0.65 * grip ** 6);
          // Driven backwards, the arms of the print point the other way along the lane.
          const back = heading !== null && dx * Math.sin(heading) + dz * Math.cos(heading) < 0;
          if (one.live === null) {
            if (count === capacity) {
              const from = { ...one.last };
              makeRoom();
              one.last = from;
            }
            one.live = capacity - ++count;
          }
          let nx = -dz,
            nz = dx;
          const prior = one.prior;
          if (prior && prior.q < capacity) {
            const mx = nx + prior.nx,
              mz = nz + prior.nz,
              m = Math.hypot(mx, mz);
            if (m > 0.8) {
              const k = Math.min(1.3, 2 / m) / m;
              const jx = mx * k,
                jz = mz * k;
              writeEnd(
                prior.q,
                1,
                one.last,
                jx,
                jz,
                one.s,
                one.last.birth,
                one.last.amount,
                spec,
                prior.dx,
                prior.dz,
                prior.back,
              );
              writeEnd(
                one.live,
                0,
                one.last,
                jx,
                jz,
                one.s,
                one.last.birth,
                one.last.amount,
                spec,
                dx,
                dz,
                back,
              );
            } else
              writeEnd(
                one.live,
                0,
                one.last,
                nx,
                nz,
                one.s,
                one.last.birth,
                one.last.amount,
                spec,
                dx,
                dz,
                back,
              );
          } else
            writeEnd(
              one.live,
              0,
              one.last,
              nx,
              nz,
              one.s,
              one.last.birth,
              one.last.amount,
              spec,
              dx,
              dz,
              back,
            );
          writeEnd(one.live, 1, { x, z }, nx, nz, one.s + step, birth, print, spec, dx, dz, back);
          const turned = prior ? Math.abs(prior.nx * dx + prior.nz * dz) : 0;
          one.close = () => {
            remember({
              lane: one,
              step: ++one.step,
              order: ++laid,
              ax: one.last.x,
              az: one.last.z,
              bx: x,
              bz: z,
              back,
            });
            one.prior = { q: one.live, nx, nz, dx, dz, back };
            one.s += step;
            one.last = { x, z, birth, amount: print };
            one.live = null;
          };
          if (step >= spacing || (turned > 0.12 && step > spacing * 0.35)) one.close();
        },
        // For lanes laid in advance: the wheel stands here until `birth`. The mark so far ends at
        // the time it stopped, and what follows starts when it rolls again.
        hold(birth) {
          if (one.live !== null) one.close();
          if (one.last) one.last.birth = birth;
          one.prior = null;
        },
      };
    }
    return {
      mesh,
      openLane,
      flush,
      clear() {
        count = 0;
        low = capacity;
        high = 0;
        for (const one of lanes) {
          one.last = one.live = one.prior = null;
          one.s = 0;
        }
        cells.clear();
        geometry.setDrawRange(0, 0);
        mesh.visible = false;
      },
      // For lanes known in advance: keep only the part in use, and the working copy no longer.
      bake() {
        flush();
        const from = (capacity - count) * 4;
        for (const [attribute, , size] of parts) {
          attribute.array = attribute.array.slice(from * size);
          attribute.count = count * 4;
          attribute.clearUpdateRanges();
        }
        geometry.setIndex(new T.BufferAttribute(index.slice(0, count * 6), 1));
        cells.clear();
        // Newest quads come first: start at the first one that a wheel has reached by now.
        const reached = new Float32Array(count);
        let first = Infinity;
        for (let q = 0; q < count; q++)
          reached[q] = first = Math.min(first, lane.array[q * 16 + 2]);
        mesh.onBeforeRender = () => {
          const now = material.uniforms.trackClock.value;
          let from = 0,
            to = count;
          while (from < to) {
            const middle = (from + to) >> 1;
            if (reached[middle] > now) from = middle + 1;
            else to = middle;
          }
          geometry.setDrawRange(from * 6, (count - from) * 6);
        };
        return mesh;
      },
      get count() {
        return count;
      },
    };
  }

  const SITE_TONE = Object.freeze([0.875, 0.862, 0.846]);
  // Marks of vehicles whose routes are known in advance (settlement pages). Every point carries
  // the time at which a wheel reached it; the clock of the scene uncovers the lanes, forwards and
  // on a direct seek alike.
  function createSite(T, { sun, tier, heightAt }) {
    const material = snowMaterial(T.ShaderMaterial, { sun });
    return {
      spec: (mass, wheels, width, radius, lugs = 0) => ({
        width,
        depth: markDepth(mass, wheels, width, radius),
        pitch: lugs ? (2 * Math.PI * radius) / lugs : 0,
      }),
      strips: (name, spacing, clock, level, ground = heightAt) => {
        const own = material.clone();
        own.uniforms.trackSun.value = sun;
        own.uniforms.trackClock = clock;
        own.uniforms.trackLevel.value = level;
        own.uniforms.trackFade.value = 200;
        // Dusty snow around the settlement: pressed, it darkens without turning blue.
        own.uniforms.trackTone.value = SITE_TONE;
        return createStrips(T, {
          capacity: 12000,
          spacing: spacing * (tier === "low" ? 1.6 : 1),
          heightAt: ground,
          material: own,
          name,
          level,
        });
      },
    };
  }

  // ---- Snow, for the pages that draw with GLSL ------------------------------------------------
  const vertexShader = /* glsl */ `
    attribute vec4 trackLane; attribute vec3 trackTyre, trackWay;
    uniform float trackLevel;
    varying vec4 vLane; varying vec3 vTyre, vAt; varying vec2 vWay;
    void main() {
      vLane = trackLane; vTyre = trackTyre; vWay = trackWay.xy;
      vec4 world = modelMatrix * vec4(position, 1.);
      vAt = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
      // Drawn at its place, tested a little nearer: the strip never sinks into the coarser
      // triangles of the ground. A newer mark lies above an older one.
      vec3 near = cameraPosition - world.xyz;
      float range = length(near);
      vec4 pulled = projectionMatrix * viewMatrix
        * vec4(world.xyz + near / range * min(range * .5, .03 + .05 * trackTyre.x + .0012 * range + .1 * trackLevel + .02 * (1. - trackWay.z)), 1.);
      gl_Position.z = pulled.z / pulled.w * gl_Position.w;
    }`;
  const fragmentShader = /* glsl */ `
    uniform vec3 trackSun, trackTone; uniform float trackSky, trackClock, trackSoft, trackFade;
    varying vec4 vLane; varying vec3 vTyre, vAt; varying vec2 vWay;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      if (vLane.z > trackClock) discard;
      // Wind fills an old mark, in some places sooner than in others: after about trackFade
      // seconds of the scene a tenth of it is left.
      float left = trackFade > 0.
        ? 1. - .9 * smoothstep(.05, 1., (min(trackClock, 1e6) - vLane.z) / trackFade * (.5 + noise(vAt.xz * .075)))
        : 1.;
      vec3 up = normalize(cross(dFdx(vAt), dFdy(vAt))); if (up.y < 0.) up = -up;
      vec3 ahead = normalize(vec3(vWay.x, 0., vWay.y) - up * dot(up, vec3(vWay.x, 0., vWay.y)));
      vec3 right = cross(ahead, up); // +u: (-dz, dx)
      if (dot(right.xz, vec2(-vWay.y, vWay.x)) < 0.) right = -right;
      // The strip is laid out on the map. Along a side slope the tyre covers less of it.
      float u = vLane.x / max(length(right.xz), .5), s = vLane.y, a = abs(u), side = u < 0. ? -1. : 1.;
      float w = vTyre.x, D = vTyre.y * vLane.w * left, pitch = abs(vTyre.z), arm = vTyre.z < 0. ? -.63 : .63;
      float pixel = max(length(vec2(dFdx(u), dFdy(u))), 1e-5), along = length(vec2(dFdx(s), dFdy(s)));
      // Crust breaks unevenly along the shoulder of the tyre.
      float fine = 1. - smoothstep(.02, .3, max(pixel, along) / w);
      float edge = w * (1. + (.09 * (noise(vec2(s / w * 1.7, side * 9.)) - .5) + .1 * (noise(vec2(s / w * 7., side * 23.)) - .5)) * fine);
      float wall = .1 * w + .5 * D + .6 * w * (1. - vLane.w) + .5 * w * (1. - left), x = clamp((edge + .5 * wall - a) / wall, 0., 1.);
      float down = x * x * (3. - 2. * x), slope = 6. * x * (1. - x) / max(wall, pixel * 1.2) * D;
      // Pushed-up crumbs beside the rut.
      float bw = .16 * w + .4 * D, e = (a - edge - .5 * wall - .55 * bw) / bw;
      float berm = .2 * D * exp(-e * e) * (.55 + .9 * noise(vec2(s / w * 3.1, side * 5.)));
      slope -= 2. * e * berm / bw;
      vec2 tilt = vec2(side * slope, 0.);
      // Print of the lugs: arms run forward from the centre line, as on the tyre.
      float print = 0.;
      if (pitch > 0.) {
        float t = (s - arm * a) / pitch, blur = fwidth(t);
        // Grains fall back into the print: here it is clear, there half filled.
        float kept = trackSoft * left * left * (.3 + .7 * smoothstep(.25, .75, noise(vec2(s / w * .9, u / w * 1.4 + 57.))));
        float f = abs(fract(t) - .5) * 2., bar = smoothstep(.5, .85, f);
        print = kept * bar * down * step(a, .93 * w) * (1. - smoothstep(.18, .55, blur)) * smoothstep(.4, .9, vLane.w);
        float rise = (step(.5, fract(t)) * 2. - 1.) * smoothstep(.45, .64, f) * (1. - smoothstep(.72, .92, f));
        rise *= (1. - smoothstep(.18, .55, blur)) * down * step(a, .93 * w) * smoothstep(.4, .9, vLane.w);
        tilt += rise * .6 * kept * vec2(arm * side, -1.);
      }
      // Loose crumbs on the broken shoulder.
      float loose = fine * max(1. - down, .12) * smoothstep(w * 1.7, w * 1.1, a);
      tilt += (vec2(noise(vAt.xz * 5.5 / w), noise(vAt.zx * 5.5 / w + 31.)) - .5) * .5 * loose * vLane.w;
      vec3 bent = normalize(up - right * tilt.x - ahead * tilt.y);
      float sunny = max(dot(up, trackSun), .02), across = dot(trackSun, right);
      // Shade of the wall towards the sun.
      float run = max(edge - u * sign(across), 0.), rise = run * dot(trackSun, up) / max(abs(across), 1e-3);
      float shade = down * vLane.w * (1. - smoothstep(.55, 1.05, rise / max(D * down + .15 * D, 1e-4)));
      float direct = max(dot(bent, trackSun), 0.) * (1. - .85 * shade);
      float sky = trackSky * (1. - .3 * down * smoothstep(0., .5, D / w) - .16 * print);
      float light = (sky + direct) / (trackSky + sunny);
      // Pressed snow is dense: darker and bluer than the loose surface.
      vec3 tone = mix(vec3(1.), trackTone, down * vLane.w * left) * (1. - .08 * print);
      vec3 value = clamp(tone * light, .25, 1.18);
      float seen = 1. - smoothstep(.7, 3., pixel / w);
      value = mix(vec3(1.), value, seen * smoothstep(1.75 * w, 1.5 * w, a));
      if (max(abs(value.r - 1.), abs(value.b - 1.)) < .012) discard;
      // The page has already applied its film curve to the ground below this strip.
      gl_FragColor = vec4(.5 * pow(value, vec3(.62)), 1.);
    }`;

  // sun: vector towards the light. sky: skylight on level ground / sunlight at normal incidence.
  function snowMaterial(ShaderMaterial, { sun, sky = 0.42, lugs = 1 }) {
    return new ShaderMaterial({
      name: "wheel-tracks-snow",
      vertexShader,
      fragmentShader,
      uniforms: {
        trackSun: { value: sun },
        trackSky: { value: sky },
        trackClock: { value: Infinity },
        trackSoft: { value: lugs },
        trackLevel: { value: 0 },
        trackFade: { value: 0 },
        trackTone: { value: [0.82, 0.84, 0.865] },
      },
      transparent: true,
      depthWrite: true,
      depthFunc: 2, // less: one shading per point of the ground
      side: 2,
      blending: 5, // custom: 2 x source x ground
      blendEquation: 100,
      blendSrc: 208,
      blendDst: 202,
      blendSrcAlpha: 200,
      blendDstAlpha: 201,
      toneMapped: false,
      fog: false,
    });
  }

  globalThis.BTKWheelTracks = Object.freeze({
    EDGE,
    SNOW,
    wheelSinkage,
    markDepth,
    createStrips,
    snowMaterial,
    createSite,
  });
})();
