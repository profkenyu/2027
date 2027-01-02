// TR-T1의 분사구와 분사광. space-01~03.html이 함께 쓴다.
// units 스크립트의 간단한 노즐을 대신한다. 엔진 좌표: +z가 뒤쪽, z = 3.12가 입구.
//
// (A) 수소는 이음부의 분배관으로 들어와 관벽을 식히며 목 쪽으로 흐른다. 그래서 불에
//     가장 가까운 앞쪽 금속은 어둡고, 냉각재가 없는 뒤쪽 탄소 스커트가 달아오른다.
// (A) 스커트의 온도: 가스가 주는 열 h(T_gas - T)과 양면 복사 2εσT⁴의 차이를 시간에 따라 푼다.
//     진공에서는 복사로만 식으므로, 뜨거울 때 빨리 식고 어두워질수록 느려진다.
// (B) h는 반지름의 -1.8제곱, 추력의 0.8제곱에 비례한다(Bartz 식의 지수). 이음부 1,650K,
//     탄소 두께 2.5mm는 가정이다. 두께 방향과 길이 방향의 전도는 넣지 않았다.
// (B) 빛의 세기와 색은 온도에서 나온다(Wien 근사). 햇빛을 받은 흰 선체를 기준으로 맞췄다.
// (C) 진공으로 나온 수소는 거의 보이지 않는다. 가스의 밀도를 옅은 빛으로 바꾸어 그린다.
//     목은 실제보다 넓다(팽창비 32, 실제 핵열 로켓은 100~300).
(() => {
  const LIP = 3.12,
    THROAT = { r: 0.17, z: 0.52 },
    MOUTH = 0.97,
    JOINT = 1.06,
    TUBES = 60,
    WALL = 0.03;
  // 종 모양: 목에서 34도로 벌어져 입구에서 9도로 나가는 포물선(Rao 근사).
  const BELL = (() => {
    const a = [0.185, 0.57],
      c = [MOUTH, LIP - 0.02],
      p = Math.tan((34 * Math.PI) / 180),
      q = Math.tan((9 * Math.PI) / 180);
    const z = (c[0] - a[0] + p * a[1] - q * c[1]) / (p - q);
    return { a, b: [a[0] + p * (z - a[1]), z], c };
  })();
  function bellPoint(u) {
    const { a, b, c } = BELL,
      v = 1 - u;
    return [0, 1].map((i) => v * v * a[i] + 2 * v * u * b[i] + u * u * c[i]);
  }
  function bellRadius(z) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 24; i++) {
      const u = (lo + hi) / 2;
      if (bellPoint(u)[1] < z) lo = u;
      else hi = u;
    }
    return bellPoint(lo)[0];
  }

  // ── 스커트의 온도 ─────────────────────────────────────────────
  const HEAT = {
    gas: 2600, // K, 벽 가까운 가스
    joint: 1650, // K, 최대 추력에서 이음부 (가정)
    emissivity: 0.85,
    areal: 1800 * 2100 * 0.0025, // J/m²K, 탄소 2.5mm
    step: 0.05,
    start: 250,
  };
  const NODES = 4;
  // 추력 곡선에서 미리 한 번 계산한다. 장면을 앞뒤로 옮겨도 같은 시각은 같은 온도다.
  function wallHistory(thrust, seconds) {
    const out = 2 * HEAT.emissivity * 5.67e-8,
      h0 = (out * HEAT.joint ** 4) / (HEAT.gas - HEAT.joint);
    const rj = bellRadius(JOINT),
      steps = Math.ceil(seconds / HEAT.step);
    const film = Array.from(
      { length: NODES },
      (_, k) => h0 * (rj / bellRadius(JOINT + ((LIP - 0.03 - JOINT) * k) / (NODES - 1))) ** 1.8,
    );
    const table = new Float32Array((steps + 1) * NODES).fill(HEAT.start);
    for (let i = 1; i <= steps; i++) {
      const flow = Math.max(0, thrust((i - 0.5) * HEAT.step)) ** 0.8;
      for (let k = 0; k < NODES; k++) {
        const T = table[(i - 1) * NODES + k];
        const net = film[k] * flow * (HEAT.gas - T) - out * (T ** 4 - HEAT.start ** 4);
        table[i * NODES + k] = T + (net * HEAT.step) / HEAT.areal;
      }
    }
    return (time, target) => {
      const x = Math.min(steps, Math.max(0, time / HEAT.step)),
        i = Math.min(steps - 1, Math.floor(x)),
        w = x - i;
      for (let k = 0; k < NODES; k++)
        target[k] = table[i * NODES + k] * (1 - w) + table[(i + 1) * NODES + k] * w;
      return target;
    };
  }

  // ── 형태 ─────────────────────────────────────────────────────
  function shapes(lib, tier) {
    const { BufferGeometry, Float32BufferAttribute } = lib;
    const around = { low: 32, mid: 48, high: 72 }[tier],
      rows = { low: 9, mid: 14, high: 20 }[tier];
    // 회전체. 각 꼭짓점의 법선은 단면에서 바로 구해 이음매가 없다.
    function lathe(profile, segments, extra) {
      const position = [],
        normal = [],
        mark = [];
      const put = (r, z, nr, nz, i, m) => {
        const a = (i * 2 * Math.PI) / segments,
          c = Math.cos(a),
          s = Math.sin(a);
        position.push(r * c, r * s, z);
        normal.push(nr * c, nr * s, nz);
        mark.push(m);
      };
      const edge = (p, q) => {
        const dr = q[0] - p[0],
          dz = q[1] - p[1],
          l = Math.hypot(dr, dz) || 1;
        return [dz / l, -dr / l];
      };
      for (let j = 1; j < profile.length; j++) {
        const p = profile[j - 1],
          q = profile[j],
          n = edge(p, q);
        const soft = (m) => {
          const l = Math.hypot(n[0] + m[0], n[1] + m[1]) || 1;
          return n[0] * m[0] + n[1] * m[1] > 0.86 ? [(n[0] + m[0]) / l, (n[1] + m[1]) / l] : n;
        };
        const np = j > 1 ? soft(edge(profile[j - 2], p)) : n,
          nq = j < profile.length - 1 ? soft(edge(q, profile[j + 1])) : n;
        const m = extra ? extra(j) : 0;
        for (let i = 0; i < segments; i++) {
          put(p[0], p[1], ...np, i, m);
          put(p[0], p[1], ...np, i + 1, m);
          put(q[0], q[1], ...nq, i, m);
          put(p[0], p[1], ...np, i + 1, m);
          put(q[0], q[1], ...nq, i + 1, m);
          put(q[0], q[1], ...nq, i, m);
        }
      }
      return { position, normal, mark };
    }
    function geometry(parts, marked) {
      const g = new BufferGeometry(),
        all = (k) => parts.flatMap((p) => p[k]);
      g.setAttribute("position", new Float32BufferAttribute(all("position"), 3));
      g.setAttribute("normal", new Float32BufferAttribute(all("normal"), 3));
      if (marked) g.setAttribute("bore", new Float32BufferAttribute(all("mark"), 1));
      return g;
    }
    // 바깥면 → 입술 → 안쪽면 → 목 → 노심 출구면. 벽에는 두께가 있다.
    const wall = [
      [0.42, -0.12],
      [0.4, 0.08],
      [0.36, 0.25],
      [0.27, 0.42],
      [THROAT.r + 0.045, THROAT.z],
    ];
    for (let i = 0; i <= rows; i++) {
      const [r, z] = bellPoint(i / rows);
      wall.push([r + WALL, z]);
    }
    // 가장자리를 말아 두껍게 한 입술.
    wall.push([MOUTH + 0.05, LIP - 0.015], [MOUTH + 0.05, LIP + 0.01], [MOUTH + 0.035, LIP + 0.025]);
    const turn = wall.length;
    wall.push([MOUTH + 0.01, LIP + 0.02], [MOUTH, LIP]);
    for (let i = rows; i >= 0; i--) wall.push(bellPoint(i / rows));
    wall.push([THROAT.r, THROAT.z], [0.22, 0.42], [0.31, 0.27], [0.34, 0.16], [0, 0.16]);
    const bell = geometry([lathe(wall, around, (j) => (j > turn ? 1 : 0))], true);

    // 고정 부품: 이음부의 분배관과 플랜지, 보강 띠, 냉각재 관, 짐벌 작동기.
    const ring = (r, z, dr, dz, n = 8) =>
      lathe(
        Array.from({ length: n + 1 }, (_, i) => {
          const a = (i * 2 * Math.PI) / n;
          return [r - dr * Math.cos(a), z - dz * Math.sin(a)];
        }),
        around,
      );
    const rod = (from, to, radius, sides = 8) => {
      const d = to.map((x, i) => x - from[i]),
        l = Math.hypot(...d),
        u = d.map((x) => x / l);
      const h = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
      let x = cross(h, u);
      const k = Math.hypot(...x);
      x = x.map((v) => v / k);
      const y = cross(u, x),
        position = [],
        normal = [];
      for (let i = 0; i < sides; i++) {
        const at = (j, end) => {
          const a = (j * 2 * Math.PI) / sides,
            n = x.map((v, m) => v * Math.cos(a) + y[m] * Math.sin(a));
          position.push(...n.map((v, m) => (end ? to : from)[m] + v * radius));
          normal.push(...n);
        };
        at(i, 0), at(i + 1, 0), at(i, 1), at(i + 1, 0), at(i + 1, 1), at(i, 1);
      }
      return { position, normal, mark: [] };
    };
    const P = (r, a, z) => [r * Math.cos(a), r * Math.sin(a), z];
    const joint = bellRadius(JOINT) + WALL,
      band = (z) => bellRadius(z) + WALL;
    const fittings = [
      ring(joint + 0.045, JOINT - 0.09, 0.055, 0.055, tier === "low" ? 6 : 10),
      // 금속과 탄소를 맞물리는 플랜지 한 쌍.
      ring(joint + 0.025, JOINT - 0.005, 0.045, 0.012, 4),
      ring(joint + 0.03, JOINT + 0.024, 0.045, 0.012, 4),
      ring(band(0.72) + 0.006, 0.72, 0.016, 0.018, 4),
      ring(band(0.87) + 0.006, 0.87, 0.016, 0.018, 4),
    ];
    // 목 둘레 고리에서 이음부 분배관으로 내려가는 냉각재 관.
    for (const a of [-Math.PI / 4, (-3 * Math.PI) / 4]) {
      const sides = tier === "low" ? 6 : 10;
      fittings.push(
        rod(P(0.52, a, 0.2), P(0.56, a, 0.4), 0.045, sides),
        rod(P(0.56, a, 0.4), P(joint + 0.13, a, JOINT - 0.22), 0.045, sides),
        rod(P(joint + 0.13, a, JOINT - 0.22), P(joint + 0.05, a, JOINT - 0.09), 0.045, sides),
      );
    }
    // 분사 방향을 돌리는 작동기 두 개. 원자로 끝에서 이음부까지 잇는다.
    for (const a of [Math.PI / 4, (3 * Math.PI) / 4]) {
      const top = P(0.77, a, -0.42),
        end = P(joint + 0.06, a, JOINT - 0.05),
        mid = top.map((v, i) => v + 0.56 * (end[i] - v));
      fittings.push(rod(top, mid, 0.052, 10), rod(mid, end, 0.026, 8));
    }
    if (tier !== "low")
      for (let i = 0; i < 24; i++) {
        const a = ((i + 0.5) * Math.PI) / 12;
        fittings.push(rod(P(joint + 0.05, a, JOINT - 0.02), P(joint + 0.05, a, JOINT + 0.045), 0.011, 6));
      }
    return { bell, fittings: geometry(fittings) };
  }

  // ── 벽의 재질 ─────────────────────────────────────────────────
  // 비행체의 금속 재질에 냉각관, 탄소 스커트, 열빛을 더한다.
  function dressWall(material, uniforms) {
    const base = material.onBeforeCompile,
      key = material.customProgramCacheKey?.bind(material);
    material.onBeforeCompile = function (shader, renderer) {
      base?.call(this, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute float bore;
          varying float vBore;
          varying vec3 vNozzle, vNozzleEye, vAround;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vBore = bore;
          vNozzle = position;
          vNozzleEye = -(transpose(mat3(modelViewMatrix)) * modelViewMatrix[3].xyz);
          vAround = normalMatrix * vec3(-position.y, position.x, 0.);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying float vBore;
          varying vec3 vNozzle, vNozzleEye, vAround;
          uniform vec4 skirtHeat;
          uniform float coreHeat, gasHeat;
          const float JOINT = ${JOINT.toFixed(3)}, LIP = ${LIP.toFixed(3)}, THROAT_R = ${THROAT.r.toFixed(3)}, THROAT_Z = ${THROAT.z.toFixed(3)};
          // Black-body light at 610, 550 and 465 nm (Wien). 1 = a white panel in full sun,
          // times the radiance that panel has in these scenes.
          vec3 incandescence(float kelvin) {
            return 290. * vec3(1., .66, .36) * exp(vec3(23587., 26160., 30942.) * (1. / 2700. - 1. / max(kelvin, 200.)));
          }
          float skirtKelvin(float s) {
            float x = clamp(s, 0., 1.) * 3.;
            return x < 1. ? mix(skirtHeat.x, skirtHeat.y, x)
              : x < 2. ? mix(skirtHeat.y, skirtHeat.z, x - 1.) : mix(skirtHeat.z, skirtHeat.w, x - 2.);
          }`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float skirt = smoothstep(JOINT - .004, JOINT + .004, vNozzle.z);
          float tubePhase = atan(vNozzle.y, vNozzle.x) * ${(TUBES / (2 * Math.PI)).toFixed(5)};
          float tubeFine = (1. - skirt) * smoothstep(.38, .62, vNozzle.z) * (1. - smoothstep(.2, .6, fwidth(vNozzle.x) * ${(TUBES / 6.2832).toFixed(3)} / .4 + fwidth(vNozzle.y) * ${(TUBES / 6.2832).toFixed(3)} / .4));
          float tubeSeam = abs(fract(tubePhase) - .5) * 2.;
          // Heat tint of the metal: straw, then blue-violet, next to the hot joint.
          float tint = (1. - skirt) * (1. - vBore) * smoothstep(.55, JOINT, vNozzle.z);
          diffuseColor.rgb = mix(diffuseColor.rgb * 1.7, vec3(.024, .023, .024), skirt);
          diffuseColor.rgb *= mix(vec3(1.), mix(vec3(1.12, .96, .74), vec3(.72, .74, 1.02), smoothstep(.55, .95, tint)), tint * .8);
          diffuseColor.rgb *= mix(1., 1. - .55 * smoothstep(.72, 1., tubeSeam), tubeFine);
          // Winding of the carbon cloth.
          diffuseColor.rgb *= 1. + skirt * .035 * sin(vNozzle.z * 84.);`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          `#include <metalnessmap_fragment>
          metalnessFactor *= 1. - .95 * skirt;
          roughnessFactor = mix(roughnessFactor, .86, skirt);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          normal = normalize(normal + normalize(vAround) * (fract(tubePhase) - .5) * 1.5 * tubeFine * (gl_FrontFacing ? 1. : -1.));`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          {
            vec3 light = incandescence(skirtKelvin((vNozzle.z - JOINT) / (LIP - .03 - JOINT))) * .85 * skirt;
            // Flange and tube ends pull heat out of the first centimetres.
            light *= mix(1., .35 + .65 * smoothstep(0., .07, vNozzle.z - JOINT), skirt);
            if (vBore > .5) {
              float r = length(vNozzle.xy);
              if (vNozzle.z < THROAT_Z + .01) {
                // Reactor outlet face, and the converging wall that only reflects it.
                light = incandescence(coreHeat * (vNozzle.z < .165 ? 1. : .74));
              } else {
                // The throat lights the wall as a small disc.
                float away = vNozzle.z - THROAT_Z;
                float d2 = r * r + away * away;
                float slope = mix(.62, .16, smoothstep(.6, LIP, vNozzle.z));
                float facing = max(0., (r - slope * away) / sqrt(d2 * (1. + slope * slope)) + .06);
                light += incandescence(coreHeat) * THROAT_R * THROAT_R * away / (d2 * sqrt(d2)) * facing
                  * mix(.10 * (1. - .4 * tubeSeam * tubeFine), .05, skirt);
              }
              // Gas between the mouth and the wall, densest at the throat (1/distance²).
              vec3 ray = normalize(vNozzle - vNozzleEye);
              float travel = ray.z < -.01 ? (vNozzle.z - LIP) / ray.z : 0.;
              vec3 toCentre = vec3(0., 0., THROAT_Z) - (vNozzle - ray * travel);
              float ahead = dot(toCentre, ray), near = max(length(toCentre - ray * ahead), .5 * THROAT_R);
              light += vec3(1., .82, .66) * gasHeat * .012 * THROAT_R / near * (atan(travel - ahead, near) + atan(ahead, near));
            }
            totalEmissiveRadiance += min(light, vec3(60.));
          }`,
        );
    };
    material.customProgramCacheKey = () => (key ? key() : "") + "-t1-nozzle";
    return material;
  }

  // ── 진공으로 나온 가스 ─────────────────────────────────────────
  // migration.html의 이주선과 같은 식. 입구 반지름 1, 가스는 -z로 흐른다.
  // 밀도를 시선을 따라 더한다. 진공에서는 세기가 바뀌어도 모양은 그대로다.
  const GAS = { core: 8.5, source: 2.2, spread: 0.27, reach: 20, edge: 0.44 };
  const GAS_VERTEX = /* glsl */ `
    varying vec3 vEye, vPoint;
    void main() {
      vPoint = position;
      vEye = -(transpose(mat3(modelViewMatrix)) * modelViewMatrix[3].xyz) / dot(modelViewMatrix[0].xyz, modelViewMatrix[0].xyz);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`;
  const GAS_FRAGMENT = /* glsl */ `
    varying vec3 vEye, vPoint;
    uniform vec2 drive; // at the mouth, far downstream
    const float CORE = ${GAS.core.toFixed(3)}, SOURCE = ${GAS.source.toFixed(3)}, SPREAD = ${GAS.spread.toFixed(3)},
      REACH = ${GAS.reach.toFixed(3)}, EDGE = ${GAS.edge.toFixed(3)}, DIVERGE = 5.7;
    // Part of the line o + t·d inside a cone of slope k, apex at distance s downstream.
    vec2 coneSpan(vec3 o, vec3 d, float s, float k, float far) {
      vec2 plane = vec2(-o.z, -far - o.z) / (abs(d.z) < 1.e-5 ? 1.e-5 : d.z);
      vec2 span = vec2(min(plane.x, plane.y), max(plane.x, plane.y));
      float z = o.z + s, k2 = k * k;
      float a = dot(d.xy, d.xy) - k2 * d.z * d.z;
      float b = dot(o.xy, d.xy) - k2 * z * d.z;
      float c = dot(o.xy, o.xy) - k2 * z * z;
      if (abs(a) < 1.e-5) a = 1.e-5;
      float disc = b * b - a * c;
      if (disc <= 0.) return a > 0. ? vec2(0.) : span;
      float q = -(b + (b < 0. ? -1. : 1.) * sqrt(disc));
      vec2 root = vec2(q / a, c / q);
      root = vec2(min(root.x, root.y), max(root.x, root.y));
      if (a > 0.) return vec2(max(span.x, root.x), min(span.y, root.y));
      bool beyond = (d.z < 0.) == (s < 0.);
      return beyond ? vec2(max(span.x, root.y), span.y) : vec2(span.x, min(span.y, root.x));
    }
    float gasDrive(float downstream) { return mix(drive.x, drive.y, smoothstep(0., .6 * REACH, downstream)); }
    void main() {
      vec3 ray = normalize(vPoint - vEye);
      float eye = dot(vEye, ray);
      vec3 near = vEye - ray * eye;
      // Undisturbed jet: a cone that closes downstream.
      vec2 span = coneSpan(near, ray, CORE, 1. / CORE, CORE);
      span.x = max(span.x, eye);
      float chord = max(0., span.y - span.x);
      float middle = -near.z - ray.z * .5 * (span.x + span.y);
      float across = 2. * max(.05, 1. - middle / CORE), thin = DIVERGE / (DIVERGE + middle);
      float jet = chord * min(1., chord / across) * thin * thin * gasDrive(middle);
      // Free expansion, density 1/distance². Equal angles take the 1/distance² out.
      span = coneSpan(near, ray, -SOURCE, EDGE, REACH);
      span.x = max(span.x, eye);
      float fan = 0.;
      if (span.y > span.x) {
        vec3 fromSource = near - vec3(0., 0., SOURCE);
        float foot = -dot(fromSource, ray);
        fromSource += foot * ray;
        float off = max(length(fromSource), 1.e-3);
        float from = atan(span.x - foot, off), to = atan(span.y - foot, off);
        float weight = SOURCE * SOURCE * (to - from) / off;
        if (weight * FAN_GAIN * max(drive.x, drive.y) > .002) for (int i = 0; i < SAMPLES; i++) {
          float angle = mix(from, to, (float(i) + .5) / float(SAMPLES));
          vec3 p = fromSource + off * tan(angle) * ray;
          float s = -p.z, tangent2 = dot(p.xy, p.xy) / (s * s), downstream = s - SOURCE;
          float remain = clamp(1. - downstream / REACH, 0., 1.);
          fan += exp(-tangent2 / (SPREAD * SPREAD)) * remain * remain * gasDrive(downstream);
        }
        fan *= weight / float(SAMPLES);
      }
      vec3 light = JET_GAIN * jet * mix(vec3(1., .95, .90), vec3(.70, .77, 1.), clamp(middle / CORE * 1.3, 0., 1.))
        + FAN_GAIN * fan * vec3(.55, .63, 1.);
      vec3 shown = 1. - exp(-light);
      float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      gl_FragColor = vec4(shown + (grain - .5) / 255., 1.);
    }`;
  function gasPlume(lib, tier) {
    const segments = { low: 20, mid: 28, high: 40 }[tier],
      wide = GAS.edge / Math.cos(Math.PI / segments);
    const volume = new lib.CylinderGeometry(
      wide * GAS.source,
      wide * (GAS.source + GAS.reach),
      GAS.reach,
      segments,
    );
    volume.translate(0, -GAS.reach / 2, 0).rotateX(Math.PI / 2);
    const uniforms = { drive: { value: [0, 0] } };
    const plume = new lib.Mesh(
      volume,
      new lib.ShaderMaterial({
        uniforms,
        vertexShader: GAS_VERTEX,
        fragmentShader: GAS_FRAGMENT,
        defines: { SAMPLES: { low: 3, mid: 5, high: 6 }[tier], JET_GAIN: "0.085", FAN_GAIN: "0.36" },
        transparent: true,
        depthWrite: false,
        blending: 2, // AdditiveBlending
        side: 1, // BackSide: 카메라가 가스 안에 들어가도 보인다
        toneMapped: false,
      }),
    );
    plume.name = "t1-hydrogen-plume";
    plume.renderOrder = 2;
    plume.rotation.x = Math.PI;
    plume.position.z = LIP;
    plume.scale.setScalar(MOUTH);
    return { plume, drive: uniforms.drive.value };
  }

  // engine: units.transfer()의 짐벌 그룹. part(형상, 재질, 이름)은 페이지의 부품 함수.
  // thrust(초): 점화부터 잰 추력 0~1, seconds: 그 길이.
  window.BTKTransferNozzle = {
    create({ lib, engine, tier, part, metal, fitting, thrust, seconds }) {
      const plain = engine.getObjectByName("nozzle");
      if (plain) {
        plain.removeFromParent();
        plain.geometry.dispose();
      }
      const { bell, fittings } = shapes(lib, tier);
      const uniforms = {
        skirtHeat: { value: [0, 0, 0, 0] },
        coreHeat: { value: 0 },
        gasHeat: { value: 0 },
      };
      engine.add(
        part(bell, dressWall(metal, uniforms), "t1-nozzle"),
        part(fittings, fitting, "t1-nozzle-fittings"),
      );
      const { plume, drive } = gasPlume(lib, tier);
      engine.add(plume);
      const history = wallHistory(thrust, seconds);
      return {
        plume,
        // since: 점화부터 초, core: 노심의 열 0~1, mouth/far: 가스의 세기.
        update(since, core, mouth, far) {
          history(since, uniforms.skirtHeat.value);
          uniforms.coreHeat.value = core > 0 ? 2700 * core ** 0.18 : 0;
          uniforms.gasHeat.value = mouth;
          drive[0] = mouth;
          drive[1] = far;
          plume.visible = mouth + far > 0.002;
        },
        snapshot: () => ({ skirtKelvin: Array.from(uniforms.skirtHeat.value), coreKelvin: uniforms.coreHeat.value }),
      };
    },
  };
})();
