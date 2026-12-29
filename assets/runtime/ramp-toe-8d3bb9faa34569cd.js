/*
 * 경사로 끝이 땅에 닿아 멈추는 움직임 · 행성 1의 섬유, 2의 모래, 3의 암석, 4의 눈
 *
 * 탐사선의 경사로는 구동 장치가 비탈 방향으로 밀어냅니다. 끝이 땅에 닿으면 흙이나 눈이 버티므로 느려지고,
 * 한 번 걸렸다가 조금 더 밀려 들어간 뒤 멈춥니다. 거둘 때에도 묻힌 끝이 잠깐 붙들렸다가 빠집니다.
 * 섬유는 끝을 받아 눌리고, 암석은 받자마자 세웁니다. 이 둘에서는 한 번에 멈추고 더 밀지 않습니다.
 * 그림은 그리지 않습니다. 시각을 받아 판이 나온 길이, 끝이 들린 높이, 묻힌 정도를 돌려줍니다.
 *
 * 쓰는 곳   planet-engine.js (행성 1~3), planet-04.html
 *
 * 물리: 판이 움직이는 방향의 힘의 균형 m a = 구동 장치의 힘 - 지면의 저항. 저항은 깊이 들어갈수록 커지고,
 *       멈춘 뒤 다시 움직이려면 미끄러질 때보다 큰 힘이 듭니다. 눈은 껍질이 깨지는 순간 저항이 떨어집니다.
 * 근사: 판의 앞날만 저항을 받는 1차원 계산입니다. 압력과 깊이는 착륙 발판과 같은 Bekker 식을 씁니다.
 *       끝이 들리는 양은 경첩과 판을 용수철 하나로 본 값입니다.
 * 가정: 판의 질량 160kg, 구동 장치의 힘(처음 3kN에서 한 번 쉬고 6kN에서 멈춤)과 단단한 정도, 껍질의 강도,
 *       정지 저항의 비율, 섬유와 암석의 단단한 정도, 밀려난 모래와 눈이 앞에 쌓이는 비율.
 * 연출: 없습니다. 밀려난 모래와 깨진 눈의 무늬는 쓰는 쪽에서 그립니다.
 */
(() => {
  "use strict";
  // One plate, 3.14 m wide and 80 mm thick, pushed out along the slope of the ramp. kN, m, s, t.
  const PLATE = Object.freeze({ width: 3.14, thick: 0.08, mass: 0.16 });
  // push: stall force; stiff: screw and slide as a spring; damp: loss in the slide; toe: stiffness
  // of hinge and plate against lifting at the toe, wedge: share of the resistance that lifts it.
  const DRIVE = Object.freeze({
    push: 6,
    feel: 3,
    pause: 0.3,
    seat: 0.3,
    stiff: 48,
    damp: 2.4,
    toe: 95,
    wedge: 0.5,
  });
  // Pressure in kPa under the leading edge at depth z. sand: the loose skin of planet 2, as under
  // the pads. snow: the wind crust bends and holds, breaks, and the snow below is packed.
  const SOILS = Object.freeze({
    sand: Object.freeze({
      hold: 1.4,
      heaped: 0.4,
      grip: 1.1,
      pressure: (z) => (0.99 / PLATE.thick + 200) * Math.pow(z, 1.1),
    }),
    snow: Object.freeze({
      hold: 1.25,
      heaped: 0.18,
      grip: 1.9,
      crust: 0.03,
      breaks: 17,
      pressure: (z, broken) =>
        broken
          ? (4.37 / PLATE.thick + 1500) * Math.pow(Math.max(0, z - 0.05), 1.6) + 5
          : 17 * Math.min(1, z / 0.03),
    }),
    // once: the drive stops as soon as it feels this force, kN, instead of pushing again.
    fibre: Object.freeze({
      hold: 1.15,
      heaped: 0,
      grip: 0.5,
      once: 3,
      wedge: 0.2,
      pressure: (z) => 24 * Math.pow(z / 0.055, 1.3),
    }),
    rock: Object.freeze({
      hold: 1.05,
      heaped: 0,
      grip: 0.1,
      once: 1.5,
      wedge: 0.12,
      pressure: (z) => 8000 * z,
    }),
  });
  const RATE = 120,
    SUB = 10,
    H = 1 / (RATE * SUB),
    LOST = 0.02; // m/s, below this the grains lock again

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (x) => {
    const t = clamp(x);
    return t * t * (3 - 2 * t);
  };
  // The motor runs up, runs evenly and slows to a quarter before the toe reaches the ground.
  const CREEP = 0.3;
  const pace = (x) => ease(x / 0.22) * (1 - (1 - CREEP) * ease((x - 0.6) / 0.32));
  const PACE =
    Array.from({ length: 400 }, (_, i) => pace((i + 0.5) / 400)).reduce((a, b) => a + b) / 400;

  // out: length in m that slides out until the running surface meets the ground, angle of the ramp in
  // rad (below the horizontal), above: height of that surface over the ground then, seconds: time for `out`.
  function motion({ soil, out, angle, above = 0, seconds = 3.2 }) {
    const ground = SOILS[soil],
      slant = Math.abs(angle),
      down = Math.sin(slant),
      // The lower edge touches first.
      touch = out - (PLATE.thick * Math.cos(slant) - above) / down,
      face = PLATE.width * PLATE.thick,
      wedge = ground.wedge ?? DRIVE.wedge,
      speed = out / (PACE * seconds),
      rows = [];
    let x = 0,
      v = 0,
      lead = 0,
      lift = 0,
      liftSpeed = 0,
      broken = false,
      force = 0,
      stage = "run",
      since = 0,
      end = null;
    for (let i = 0; end === null || i <= end; i++) {
      rows.push([x, lift]);
      for (let k = 0; k < SUB; k++) {
        const t = i / RATE + k * H,
          depth = (x - touch) * down - lift;
        if (ground.crust && depth > ground.crust) broken = true;
        const q = depth > 0 ? ground.pressure(depth, broken) * face : 0;
        const to = (s) => ((stage = s), (since = 0));
        since += H;
        if (stage === "run" && ground.once && force > ground.once && q > 0) to("off");
        else if (stage === "run" && force > DRIVE.feel && q > 0) to("wait");
        else if (stage === "wait" && since > DRIVE.pause) to("seat");
        else if (stage === "seat" && force > DRIVE.push) to("off");
        let run = 0;
        if (stage === "run") run = speed * pace(Math.min(1, t / seconds));
        if (stage === "seat") run = DRIVE.seat * ease(since / 0.12);
        if (stage === "off") run = -Math.max(0, lead - x - (0.45 * DRIVE.push) / DRIVE.stiff) * 6;
        lead += run * H;
        force = DRIVE.stiff * (lead - x) + DRIVE.damp * (Math.max(0, run) - v);
        if (q > 0 && v < LOST && force < q * ground.hold) v = 0;
        else {
          v = Math.max(0, v + ((force - q) / PLATE.mass) * H);
          x += v * H;
        }
        const rest = (wedge * Math.min(q * ground.hold, Math.max(force, 0))) / DRIVE.toe;
        liftSpeed += ((q > 0 ? rest : 0) - lift) * 420 * H - 16 * liftSpeed * H;
        lift += liftSpeed * H;
      }
      if (stage === "off" && end === null) end = i + Math.round(0.7 * RATE);
      if (i > RATE * (seconds + 6)) throw new Error("ramp toe does not settle");
    }
    const last = rows[rows.length - 1],
      reach = last[0],
      gone = rows.findIndex((r) => r[0] >= touch) / RATE;
    // Drawing it in again: the sand or snow on the toe holds it until the slide pulls hard enough.
    function withdrawal(time) {
      const back = [],
        load = 0.45 * DRIVE.push,
        from = reach + load / DRIVE.stiff;
      let x = reach,
        v = 0,
        lift = last[1],
        liftSpeed = 0,
        loose = false;
      for (let i = 0; i <= Math.round((time + 0.35) * RATE); i++) {
        back.push([Math.max(0, x), lift, clamp((x - touch) / (reach - touch))]);
        for (let k = 0; k < SUB; k++) {
          const t = i / RATE + k * H,
            lead = from * (1 - ease(t / time)),
            pull = DRIVE.stiff * (x - lead),
            left = clamp((x - touch) / (reach - touch));
          if (pull > ground.grip) loose = true;
          if (!loose) v = 0;
          else {
            v +=
              ((-pull - DRIVE.damp * 1.6 * v + (v < 0 ? ground.grip * 0.4 * left : 0)) /
                PLATE.mass) *
              H;
            x += v * H;
          }
          // Held at the toe, the plate is bent down a little.
          const rest =
            left > 0 ? (-wedge * clamp(pull, 0, ground.grip) * left) / DRIVE.toe : 0;
          liftSpeed += (rest - lift) * 420 * H - 16 * liftSpeed * H;
          lift += liftSpeed * H;
        }
      }
      const end = back[back.length - 1];
      end[0] = end[1] = end[2] = 0;
      return back;
    }
    const read = (table, t) => {
      const at = clamp(t * RATE, 0, table.length - 1),
        i = Math.min(table.length - 2, Math.floor(at)),
        f = at - i;
      return table[i].map((a, k) => a + (table[i + 1][k] - a) * f);
    };
    let backTime = 0,
      back = null;
    // slide: length out in m; lift: the toe above the straight plate, m; dug: 0 to 1, how far the toe
    // has gone into the ground; pulled: 0 to 1, how far it has come out of its slot again.
    // The plate pushes aside what stood in its way. Part of it is heaped before the toe, H at the angle
    // of repose; the rest closes up beside it or is packed.
    const buried = 0.5 * PLATE.thick * (reach - touch + reach - out);
    return {
      heap: Math.sqrt(ground.heaped * buried * 0.62),
      seconds: (rows.length - 1) / RATE,
      contact: gone,
      out,
      reach,
      lift: last[1],
      // Depth of the running surface at the toe when it rests, m.
      depth: (reach - out) * down - above - last[1],
      push(t) {
        const [slide, lift] = read(rows, t);
        return { slide, lift, dug: clamp((slide - touch) / (reach - touch)), pulled: 0 };
      },
      pull(t, time = 1.3) {
        if (time !== backTime) ((backTime = time), (back = withdrawal(time)));
        const [slide, lift, left] = read(back, t);
        return { slide, lift, dug: 1, pulled: 1 - left, seconds: (back.length - 1) / RATE };
      },
    };
  }
  globalThis.BTKRampToe = { motion, PLATE };
})();
