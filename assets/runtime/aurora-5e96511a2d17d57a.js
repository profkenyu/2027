/*
 * 행성 4의 오로라 — end.html이 부릅니다.
 *
 * 입력    시각(초), 카메라의 시선 방향, 화질 등급
 * 모형    자기력선을 따라 선 얇은 발광막. 막의 발자국은 고도 110 km의 곡선 v = V + c(u, t)이고,
 *         막은 그 곡선을 복각 76°의 자기력선 방향으로 세운 면입니다.
 * 계산    화소마다 시선이 막을 뚫는 구간을 찾아 밝기를 시선 방향으로 적분합니다. 막을 비스듬히
 *         볼수록 빛이 겹쳐 밝아지므로, 주름의 가장자리와 빛기둥은 그려 넣지 않아도 나타납니다.
 *
 * (A) 사실  고도에 따른 색: 산소 녹색(557.7 nm)은 약 100~150 km, 질소 이온의 청보라는 해가 아직
 *           비추는 높은 곳에서 햇빛을 산란해 더 위까지 보임. 아래 끝은 뚜렷하고 위는 서서히 사라짐.
 *           행성이 둥글어 먼 오로라일수록 지평선 가까이 내려앉음.
 * (B) 근사  막의 주름은 파수가 다른 물결의 합(멱법칙 진폭), 높이 분포는 지수함수, 반지름 5,600 km,
 *           시선 구간을 몇 토막으로 나누어 토막마다 정확히 적분.
 * (C) 연출  밝기, 색의 채도, 활동의 시간표(실제보다 빠르게 압축), 오로라가 서는 방위.
 */
window.BTKAurora = (() => {
  // Lengths are in units of 100 km.
  const PLANET = 56,
    FOOT = 1.1,
    SPAN = 18, // the footprint is worked out from u = -SPAN to SPAN
    LEAN = Math.tan((14 * Math.PI) / 180);
  // `at`: how far away the arc runs. `thick`: half its width. `fold`: how strongly it folds.
  const ARCS = [
    { at: 7.4, power: 1, thick: 0.035, seed: 0, fold: 1 },
    { at: 10.6, power: 0.4, thick: 0.06, seed: 311, fold: 1.3 },
  ];
  const smooth = (x) => {
    const p = Math.min(1, Math.max(0, x));
    return p * p * (3 - 2 * p);
  };

  // One smooth random line, read at any place: value noise with a table of slopes.
  const SIZE = 4096,
    table = new Float32Array(SIZE + 1);
  {
    const knots = new Float32Array(512);
    let seed = 0x4a11;
    for (let i = 0; i < 512; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      knots[i] = (seed / 4294967296) * 2 - 1;
    }
    for (let i = 0; i <= SIZE; i++) {
      const x = i / 8,
        k = Math.floor(x),
        f = x - k,
        a = knots[(k + 511) & 511],
        b = knots[k & 511],
        c = knots[(k + 1) & 511],
        d = knots[(k + 2) & 511];
      // Uniform cubic B-spline: slope and curvature stay continuous, so the sheet has no kinks.
      table[i] =
        (a * (1 - f) ** 3 +
          b * (3 * f * f * f - 6 * f * f + 4) +
          c * (-3 * f * f * f + 3 * f * f + 3 * f + 1) +
          d * f * f * f) /
        6;
    }
  }
  const noise = (x) => {
    const p = (x - Math.floor(x / 512) * 512) * 8,
      i = Math.min(SIZE - 1, Math.floor(p));
    return table[i] + (table[i + 1] - table[i]) * (p - i);
  };

  // A brightening every 47 s or so. The first one comes before the closing words, which then
  // stand under a quieter sky.
  const FIRST = 54,
    EVERY = 47;
  function surgeAt(time) {
    const k = Math.max(0, Math.round((time - FIRST) / EVERY)),
      peak = FIRST + k * EVERY + (k ? 6 * noise(k * 3.7 + 0.5) : 0),
      late = time - peak;
    // Quick to rise, slow to fade.
    return {
      late,
      weight: late < 0 ? smooth(1 + late / 11) : Math.exp(-late / 9),
      size: k ? 0.6 + 0.4 * Math.abs(noise(k * 5.3)) * 2 : 1,
    };
  }

  function createFootprint({ DataTexture, RGBAFormat, FloatType }, tier, arcs) {
    const width = tier === "low" ? 1024 : 2048,
      data = new Float32Array(width * arcs.length * 4),
      texture = new DataTexture(data, width, arcs.length, RGBAFormat, FloatType);
    let drawn = NaN;
    function update(time) {
      if (time === drawn) return;
      drawn = time;
      const surge = surgeAt(time),
        step = (2 * SPAN) / (width - 1),
        ray = smooth((time - 32) / 22);
      arcs.forEach((sheet, row) => {
        const s = sheet.seed,
          offset = row * width * 4;
        for (let i = 0; i < width; i++) {
          const u = -SPAN + i * step,
            // The brightening runs along the arc.
            front = (u - 2.2 + surge.late * 0.22) / 2.4,
            active = surge.weight * surge.size * Math.exp(-front * front) * (row ? 0.4 : 1);
          const swell = 0.95 * noise(u * 0.13 + s + time * 0.0021),
            fold = 0.8 * noise(u * 0.36 + s + 40 - time * 0.006),
            curl = (0.42 + 0.2 * active) * noise(u * 1.15 + s + 90 + time * 0.021),
            crimp = (0.06 + 0.06 * active) * noise(u * 3.1 + s + 150 - time * 0.055);
          // Rays: bundles of a few tens of kilometres, split into fine ones that drift with them.
          const drift = time * 0.03,
            bundle = noise((u - drift) * 0.9 + s + 210),
            coarse = noise((u - drift) * 4.3 + s + 260 + time * 0.012),
            fine = noise((u - drift * 1.4) * 13 + s + 330 - time * 0.03),
            contrast = ray * (0.16 + 0.84 * smooth(0.45 + bundle * 1.5)) + 0.22 * active,
            comb = Math.exp(contrast * (1.25 * coarse + 0.75 * fine));
          const patch = 0.62 + 0.75 * smooth(0.5 + 1.15 * noise(u * 0.24 + s + 400 + time * 0.007));
          const p = offset + i * 4;
          data[p] = sheet.fold * (swell + fold + curl + crimp);
          // An arc has ends: it thins out towards both, long before the table stops.
          const ends = smooth((SPAN - 1.5 - Math.abs(u)) / 7);
          // The brightest rays level off instead of burning out to white.
          const flux = patch * comb * (1 + 0.8 * active);
          data[p + 1] = (sheet.power * ends * 1.22 * flux) / (1 + 0.24 * flux);
          // Harder particles reach lower and light up a longer stretch of the field line.
          data[p + 2] = -0.05 * coarse * contrast - 0.06 * active + 0.05 * noise(u * 0.5 + s + 470);
          data[p + 3] = active;
        }
      });
      texture.needsUpdate = true;
    }
    return { texture, width, update };
  }

  const steps = { high: 16, mid: 12, low: 9 };
  // vec3 aurora(vec3 direction): the light of the sheets along one line of sight, before the air
  // of the lower sky dims it.
  const glsl = (tier, arcs) => `
    uniform highp sampler2D auroraFoot;
    uniform vec2 auroraNorth;
    uniform vec4 auroraShow; // overall light, how far it has unfurled, sunlit height, unused
    vec4 footprint(float u, int sheet) {
      float x = clamp((u / ${(2 * SPAN).toFixed(1)} + .5) * float(textureSize(auroraFoot, 0).x - 1),
        0., float(textureSize(auroraFoot, 0).x - 2));
      int i = int(x);
      return mix(texelFetch(auroraFoot, ivec2(i, sheet), 0),
        texelFetch(auroraFoot, ivec2(i + 1, sheet), 0), x - float(i));
    }
    // Place on the footprint plane, traced down the field line, and height, after s along the ray.
    vec3 auroraPlace(vec3 d, float s) {
      float up = ${PLANET.toFixed(1)} + s * d.y, out2 = s * s * dot(d.xz, d.xz);
      float height = sqrt(up * up + out2) - ${PLANET.toFixed(1)};
      vec2 flat2 = d.xz * s / (1. + height / ${PLANET.toFixed(1)});
      vec2 east = vec2(-auroraNorth.y, auroraNorth.x);
      return vec3(dot(flat2, east) + .06 * (height - ${FOOT}),
        dot(flat2, auroraNorth) + ${LEAN.toFixed(4)} * (height - ${FOOT}), height);
    }
    float auroraReach(float slope, float height) {
      float b = ${PLANET.toFixed(1)} * slope;
      return sqrt(b * b + height * (2. * ${PLANET.toFixed(1)} + height)) - b;
    }
    vec3 aurora(vec3 d) {
      vec3 light = vec3(0.);
      float near = auroraReach(d.y, .92), far = auroraReach(d.y, 4.2);
      float vNear = auroraPlace(d, near).y, vFar = auroraPlace(d, far).y;
      float rate = (vFar - vNear) / (far - near);
      for (int sheet = 0; sheet < ${arcs.length}; sheet++) {
        float middle = sheet == 0 ? ${arcs[0].at.toFixed(2)} : ${arcs[1].at.toFixed(2)};
        float thick = sheet == 0 ? ${arcs[0].thick.toFixed(3)} : ${arcs[1].thick.toFixed(3)};
        // Only the stretch of the ray that can meet the folded sheet.
        float a = near, b = far, half2 = sheet == 0 ? 1.25 : 1.55;
        if (abs(rate) > .02) {
          float p = near + (middle - half2 - vNear) / rate, q = near + (middle + half2 - vNear) / rate;
          a = clamp(min(p, q), near, far);
          b = clamp(max(p, q), near, far);
        }
        if (b - a < 1e-3) continue;
        float stride = (b - a) / float(${steps[tier] ?? steps.mid});
        vec3 from = auroraPlace(d, a);
        float gapFrom = from.y - middle - footprint(from.x, sheet).x;
        for (int i = 1; i <= ${steps[tier] ?? steps.mid}; i++) {
          vec3 to = auroraPlace(d, a + stride * float(i));
          float gapTo = to.y - middle - footprint(to.x, sheet).x;
          float change = gapTo - gapFrom;
          // The sheet is densest in its middle: w^2 / 2(w^2 + g^2)^1.5, whose integral is known.
          float sf = gapFrom / sqrt(thick * thick + gapFrom * gapFrom);
          float st = gapTo / sqrt(thick * thick + gapTo * gapTo);
          float column = abs(change) > 1e-4 ? .5 * (st - sf) / change
            : .5 * thick * thick / pow(thick * thick + gapTo * gapTo, 1.5);
          if (column > .004) {
            float share = clamp(gapFrom / (abs(change) > 1e-4 ? -change : 1e4), 0., 1.);
            vec3 meet = mix(from, to, share);
            vec4 foot = footprint(meet.x, sheet);
            float bend = (change - (to.y - from.y)) / max(1e-4, abs(to.x - from.x));
            float x = meet.z - 1.06 - foot.z;
            float base = smoothstep(-.055, .05, x);
            float strong = clamp(foot.y, 0., 2.6);
            float green = base * (exp(-max(x, 0.) / (.21 + .10 * strong)) + .07 * exp(-max(x, 0.) / .6));
            // Sunlight reaches the top of the sheet first on the side where the sun went down.
            float lit = auroraShow.z + .055 * meet.x;
            float roof = 1. - smoothstep(1.9, 3., x);
            float high = smoothstep(lit - .45, lit + .45, meet.z) * exp(-max(x, 0.) / 1.1) * roof;
            float glow = smoothstep(.5, 1.2, x) * exp(-max(x, 0.) / 1.3) * roof;
            float edge = foot.w * exp(-pow((x + .02) / .05, 2.));
            vec3 tint = green * vec3(.047, .178, .118) + (high * vec3(.045, .035, .100) + glow * vec3(.030, .010, .013))
              + edge * vec3(.044, .010, .026);
            float open = smoothstep(0., .22, auroraShow.y * 1.25 - (.5 - meet.x / 16.));
            light += tint * foot.y * open * column * stride * sqrt(1. + min(bend * bend, 12.));
          }
          from = to;
          gapFrom = gapTo;
        }
      }
      return light * auroraShow.x;
    }`;

  function create(libraries, tier, arcs = ARCS) {
    const foot = createFootprint(libraries, tier, arcs);
    const uniforms = {
      auroraFoot: { value: foot.texture },
      auroraNorth: { value: { x: 0, y: 1, isVector2: true } },
      auroraShow: { value: { x: 0, y: 0, z: 0, w: 0, isVector4: true } },
    };
    return {
      glsl: glsl(tier, arcs),
      uniforms,
      surgeAt,
      update(time, north, light, unfurled, sunlit = 1.8) {
        foot.update(time);
        uniforms.auroraNorth.value.x = Math.sin(north);
        uniforms.auroraNorth.value.y = Math.cos(north);
        uniforms.auroraShow.value.x = light;
        uniforms.auroraShow.value.y = unfurled;
        uniforms.auroraShow.value.z = sunlit;
      },
    };
  }
  return { create, surgeAt };
})();
