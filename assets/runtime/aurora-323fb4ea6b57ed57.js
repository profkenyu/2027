/*
 * 행성 4의 오로라 — end.html이 부릅니다.
 *
 * 입력    시각(초), 카메라의 시선 방향, 화질 등급
 * 모형    자기력선을 따라 선 얇은 발광막. 막의 발자국은 고도 110 km의 곡선 v = V + c(u, t)이고,
 *         막은 그 곡선을 복각 76°의 자기력선 방향으로 세운 면입니다. 몇 곳에서는 바닥 평면을
 *         한 점 둘레로 비틀어(unroll) 막이 스스로 말리고 겹칩니다.
 * 계산    화소마다 시선이 막을 뚫는 구간을 찾아 밝기를 시선 방향으로 적분합니다. 막에서 멀면 크게,
 *         가까우면 잘게 나아갑니다. 막을 비스듬히 볼수록 빛이 겹쳐 밝아지므로, 주름의 가장자리와
 *         빛기둥은 그려 넣지 않아도 나타납니다.
 *
 * (A) 사실  고도에 따른 색: 산소 녹색(557.7 nm)은 약 100~150 km, 질소 이온의 청보라는 해가 아직
 *           비추는 높은 곳에서 햇빛을 산란해 더 위까지 보임. 아래 끝은 뚜렷하고 위는 서서히 사라짐.
 *           행성이 둥글어 먼 오로라일수록 지평선 가까이 내려앉음. 활발할 때 막이 접히고 말림.
 * (B) 근사  막의 주름은 파수가 다른 물결의 합(멱법칙 진폭), 말림은 중심에서 멀수록 약해지는 회전,
 *           높이 분포는 지수함수, 반지름 5,600 km. 막 둘레의 옅은 빛은 넓은 분포 하나로 대신함.
 * (C) 연출  밝기, 색의 채도, 활동의 시간표(실제보다 빠르게 압축), 말리는 자리와 크기, 서는 방위.
 */
window.BTKAurora = (() => {
  // Lengths are in units of 100 km.
  const PLANET = 56,
    FOOT = 1.1,
    SPAN = 18, // the footprint is worked out from u = -SPAN to SPAN
    LEAN = Math.tan((14 * Math.PI) / 180);
  // `at`: how far away the arc runs. `thick`: half its width. `fold`: how strongly it folds.
  const ARCS = [
    { at: 3.6, power: 1, thick: 0.024, seed: 0, fold: 1 },
    { at: 7, power: 0.32, thick: 0.05, seed: 311, fold: 1.3 },
  ];
  // Places where the sheet rolls up on itself, as a sheet of current does. The first one comes and
  // goes with each brightening and travels with it; the others turn slowly all night.
  // `u`: place along the arc, `size`: radius, `turn`: how far it rolls, in radians.
  const CURLS = [
    { sheet: 0, u: 4.7, size: 1.8, turn: 2.2, surge: true },
    { sheet: 0, u: 1.3, size: 0.9, turn: 1.4, pace: 0.05, phase: 0.4 },
    { sheet: 0, u: -0.7, size: 1.2, turn: 1.5, pace: 0.041, phase: 2.4 },
    { sheet: 0, u: -3.4, size: 1.6, turn: 1.4, pace: 0.033, phase: 4 },
    { sheet: 1, u: 0.8, size: 1.5, turn: 1.5, pace: 0.037, phase: 2.1 },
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
      weight: late < 0 ? smooth(1 + late / 11) : Math.exp(-late / 9) * smooth((22 - late) / 8),
      size: k ? 0.6 + 0.4 * Math.abs(noise(k * 5.3)) * 2 : 1,
    };
  }

  const widthOf = (tier) => (tier === "low" ? 1024 : 2048);
  function createFootprint({ DataTexture, RGBAFormat, FloatType }, tier, arcs) {
    const width = widthOf(tier),
      data = new Float32Array(width * arcs.length * 4),
      texture = new DataTexture(data, width, arcs.length, RGBAFormat, FloatType);
    const curls = new Float32Array(CURLS.length * 4);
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
      CURLS.forEach((curl, k) => {
        const spot = curl.surge ? curl.u - surge.late * 0.1 : curl.u + 0.8 * noise(time * 0.011 + k * 9),
          row = Math.min(curl.sheet, arcs.length - 1),
          i = Math.min(width - 1, Math.max(0, Math.round((spot + SPAN) / step)));
        const wound = curl.surge
          ? smooth((surge.late + 12) / 16) * smooth((21 - surge.late) / 15) * surge.size
          : ray * (0.7 + 0.3 * Math.sin(time * curl.pace + curl.phase));
        // The roll turns about the sheet itself.
        curls.set([spot, data[(row * width + i) * 4], 1 / curl.size ** 2, curl.turn * wound], k * 4);
      });
      texture.needsUpdate = true;
    }
    return { texture, width, curls, update };
  }

  // The most steps along one line of sight.
  const steps = { high: 56, mid: 40, low: 24 };
  // vec3 aurora(vec3 direction): the light of the sheets along one line of sight, before the air
  // of the lower sky dims it.
  const glsl = (tier, arcs) => `
    uniform highp sampler2D auroraFoot;
    uniform vec2 auroraNorth;
    uniform vec4 auroraShow; // overall light, how far it has unfurled, sunlit height, unused
    float auroraColumnAt(float u) { return (u / ${(2 * SPAN).toFixed(1)} + .5) * ${widthOf(tier) - 1}.; }
    uniform vec4 auroraCurl[${CURLS.length}]; // place along and across the arc, 1 / size^2, angle
    float auroraFlux(float u, int sheet) {
      return texelFetch(auroraFoot, ivec2(clamp(auroraColumnAt(u) + .5, 0., ${widthOf(tier) - 1}.), sheet), 0).y;
    }
    float auroraOpen(float u) { return smoothstep(0., .22, auroraShow.y * 1.25 - (.5 - u / 16.)); }
    // Rolls the plane back around each curl, so that a sheet drawn as one line can overlap itself.
    vec3 unroll(vec2 p, int sheet) {
      float rolled = 0.;
      ${CURLS.map(
        (curl, k) => `if (sheet == ${curl.sheet}) {
        vec2 q = p - auroraCurl[${k}].xy;
        float hold = 1. - .3 * dot(q, q) * auroraCurl[${k}].z;
        if (hold > 0.) {
          float turn = auroraCurl[${k}].w * hold * hold * hold, c = cos(turn), n = sin(turn);
          p = auroraCurl[${k}].xy + vec2(c * q.x - n * q.y, n * q.x + c * q.y);
          rolled += abs(turn);
        }
      }`,
      ).join("\n      ")}
      return vec3(p, rolled);
    }
    vec4 footprint(float u, int sheet) {
      float x = clamp(auroraColumnAt(u), 0., ${widthOf(tier) - 2}.);
      int i = int(x);
      return mix(texelFetch(auroraFoot, ivec2(i, sheet), 0),
        texelFetch(auroraFoot, ivec2(i + 1, sheet), 0), x - float(i));
    }
    // Place on the footprint plane, traced down the field line, and height, after s along the ray.
    // d: how the ray runs along the arc, across it, and up.
    vec3 auroraPlace(vec3 d, float s) {
      float height = sqrt(${(PLANET * PLANET).toFixed(1)} + s * (${(2 * PLANET).toFixed(1)} * d.z + s)) - ${PLANET.toFixed(1)};
      return vec3(d.xy * (s / (1. + height * ${(1 / PLANET).toFixed(6)})) + vec2(.06, ${LEAN.toFixed(4)}) * (height - ${FOOT}), height);
    }
    float auroraReach(float slope, float height) {
      float b = ${PLANET.toFixed(1)} * slope;
      return sqrt(b * b + height * (2. * ${PLANET.toFixed(1)} + height)) - b;
    }
    // Place in the rolled-back plane, height, and how far it is rolled there.
    vec4 auroraSheet(vec3 d, float s, float middle, int sheet) {
      vec3 at = auroraPlace(d, s), flat3 = unroll(at.xy - vec2(0., middle), sheet);
      return vec4(flat3.xy, at.z, flat3.z);
    }
    // How much of the sheet lies along a short stretch, across which the distance to it changes
    // evenly. It is densest in its middle: w^2 / 2(w^2 + g^2)^1.5, whose integral is known.
    float auroraColumn(float gapFrom, float gapTo, float square) {
      float change = gapTo - gapFrom;
      if (abs(change) < 1e-4) return .5 * square * inversesqrt(square + gapTo * gapTo) / (square + gapTo * gapTo);
      return .5 * (gapTo * inversesqrt(square + gapTo * gapTo) - gapFrom * inversesqrt(square + gapFrom * gapFrom)) / change;
    }
    // Colour and strength of the sheet at one place.
    vec3 auroraTint(vec4 meet, int sheet) {
      vec4 foot = footprint(meet.x, sheet);
      float bend = (footprint(meet.x + .03, sheet).x - footprint(meet.x - .03, sheet).x) / .06;
      float x = meet.z - 1.06 - foot.z, above = max(x, 0.);
      float base = smoothstep(-.055, .05, x);
      float strong = clamp(foot.y, 0., 2.6);
      float green = base * (exp(-above / (.21 + .10 * strong)) + .07 * exp(-above / .6));
      // Sunlight reaches the top of the sheet first on the side where the sun went down.
      float lit = auroraShow.z + .055 * meet.x;
      float roof = 1. - smoothstep(1.7, 2.7, x);
      float high = smoothstep(lit - .45, lit + .45, meet.z) * exp(-above / 1.1) * roof;
      float glow = smoothstep(.5, 1.2, x) * exp(-above / 1.3) * roof;
      float edge = foot.w * exp(-(x + .02) * (x + .02) * 400.);
      vec3 tint = green * vec3(.047, .178, .118) + (high * vec3(.045, .035, .100) + glow * vec3(.030, .010, .013))
        + edge * vec3(.044, .010, .026);
      return tint * foot.y * auroraOpen(meet.x) * sqrt(1. + min(bend * bend, 12.));
    }
    vec3 aurora(vec3 direction) {
      vec3 d = vec3(dot(direction.xz, vec2(-auroraNorth.y, auroraNorth.x)), dot(direction.xz, auroraNorth), direction.y);
      vec3 light = vec3(0.);
      float near = auroraReach(d.z, .92), far = auroraReach(d.z, 3.9);
      float vNear = auroraPlace(d, near).y, vFar = auroraPlace(d, far).y;
      float rate = (vFar - vNear) / (far - near);
      for (int sheet = 0; sheet < ${arcs.length}; sheet++) {
        float middle = sheet == 0 ? ${arcs[0].at.toFixed(2)} : ${arcs[1].at.toFixed(2)};
        float thin = sheet == 0 ? ${arcs[0].thick.toFixed(3)} : ${arcs[1].thick.toFixed(3)};
        // Only the stretch of the ray that can meet the folded sheet.
        float a = near, b = far, half2 = sheet == 0 ? 1.9 : 2.;
        if (abs(rate) > .02) {
          float p = near + (middle - half2 - vNear) / rate, q = near + (middle + half2 - vNear) / rate;
          a = clamp(min(p, q), near, far);
          b = clamp(max(p, q), near, far);
        }
        if (b - a < 1e-3) continue;
        // Long steps through empty sky, short ones close to the sheet.
        float least = max(.05, (b - a) / float(${steps[tier] ?? steps.mid}));
        vec4 from = auroraSheet(d, a, middle, sheet);
        float gapFrom = from.y - footprint(from.x, sheet).x, s = a;
        for (int i = 0; i < ${steps[tier] ?? steps.mid} && s < b; i++) {
          float stride = min(max(least, ${tier === "low" ? ".85" : ".7"} * abs(gapFrom)), b - s + 1e-4);
          s += stride;
          vec4 to = auroraSheet(d, s, middle, sheet);
          float gapTo = to.y - footprint(to.x, sheet).x;
          // A faint wide glow around the sheet: electrons scattered out of it, and haze.
          float between = .5 * (gapFrom + gapTo), haze = .09 + between * between;
          haze = .045 * inversesqrt(haze) / haze;
          if (haze > .012) {
            float along = .5 * (from.x + to.x), over = .5 * (from.z + to.z) - 1.06, above = max(over, 0.);
            light += vec3(.0102, .0315, .0246) * stride * haze * smoothstep(-.3, .5, over) / (1. + above * (2. + 3. * above))
              * auroraFlux(along, sheet) * auroraOpen(along);
          }
          // Where the sheet is rolled it is stirred, and so thicker.
          float thick = thin * (1. + 1.6 * to.w), square = thick * thick;
          float column = auroraColumn(gapFrom, gapTo, square);
          bool through = gapFrom * gapTo < 0.;
          if (through || column > .25) {
            // The ray meets the sheet here, or grazes it: look once more in between.
            float share = through ? clamp(gapFrom / (gapFrom - gapTo), .06, .94) : .5;
            vec4 mid = auroraSheet(d, s - stride * (1. - share), middle, sheet);
            float gapMid = mid.y - footprint(mid.x, sheet).x;
            column = auroraColumn(gapFrom, gapMid, square) * share + auroraColumn(gapMid, gapTo, square) * (1. - share);
            vec4 meet = gapMid * gapFrom < 0. ? mix(from, mid, gapFrom / (gapFrom - gapMid))
              : gapMid * gapTo < 0. ? mix(mid, to, gapMid / (gapMid - gapTo))
              : abs(gapMid) < min(abs(gapFrom), abs(gapTo)) ? mid : abs(gapFrom) < abs(gapTo) ? from : to;
            light += auroraTint(meet, sheet) * column * stride;
          } else if (column > .03) light += auroraTint(abs(gapFrom) < abs(gapTo) ? from : to, sheet) * column * stride;
          from = to;
          gapFrom = gapTo;
        }
      }
      // Where folds overlap the light adds up; it levels off instead of burning out.
      light /= 1. + .8 * dot(light, vec3(.3, .5, .2));
      return light * auroraShow.x;
    }`;

  function create(libraries, tier, arcs = ARCS) {
    const foot = createFootprint(libraries, tier, arcs);
    const uniforms = {
      auroraFoot: { value: foot.texture },
      auroraNorth: { value: { x: 0, y: 1, isVector2: true } },
      auroraShow: { value: { x: 0, y: 0, z: 0, w: 0, isVector4: true } },
      auroraCurl: { value: foot.curls },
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
