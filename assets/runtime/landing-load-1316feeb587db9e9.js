/*
 * 착륙과 이륙 때 지지대가 받는 무게 · 행성 1~4와 정착지의 착륙선
 *
 * TR-Q1, TR-Q3, TR-Q4, H-01의 지지대 네 개가 무게를 넘겨받아 눌리고, 이륙할 때 다시 펴지는 움직임을 계산합니다.
 * 땅에 선 자세가 무게를 다 받은 자세입니다. 공중에서는 지지대가 눌린 길이만큼 더 길게 뻗어 있습니다.
 * 그림은 그리지 않습니다. 시각을 받아 선체의 높이와 기울기, 발판이 눌린 정도를 돌려줍니다.
 *
 * 쓰는 곳   planet-engine.js (행성 1~3), planet-04.html, settlement-*.js (arrival, terraform), end.html
 *
 * 물리: 다리 하나의 하중 = 질량 x 중력 / 4. 기체 용수철은 누를수록 단단해집니다.
 *       선체의 상하 움직임과 앞뒤, 좌우 기울기를 네 다리의 힘으로 적분합니다.
 *       내려오던 기세로 선 자세보다 조금 더 눌렸다가 기체 용수철이 천천히 한 번 밀어 올립니다.
 * 근사: 질량, 닿는 속도 0.6m/s, 용수철과 감쇠기의 값, 닿을 때의 기울기, 엔진이 꺼지는 0.9초는 가정입니다.
 *       네 행성에서 같은 다리를 쓰므로 눌리고 되돌아오는 양의 차이는 중력에서만 나옵니다.
 * 연출: 땅에 선 뒤 남은 몇 mm의 움직임은 0.35초 안에 멎게 합니다.
 */
(() => {
  "use strict";
  // One leg: kN, m, s. Gas spring F = A ((1 - d / travel)^-gamma - 1).
  // Pressed in, the oil passes an orifice: kN per (m/s)², opening with the stroke by `opens`, so it
  // stops the touchdown but lets the hull run a little past its rest. On the way back a valve holds
  // the oil: `rebound` is its damping ratio, above 1 the hull comes up once and does not bob.
  const LEG = Object.freeze({
    travel: 0.5,
    gas: 13,
    gamma: 1.3,
    orifice: 24,
    opens: 0.7,
    rebound: 1.3,
  });
  const TOUCHDOWN = 0.6; // m/s
  const CUTOFF = 0.9; // s, thrust runs down from the first contact on
  const TILT = Object.freeze([0.007, 0.004]); // rad, pitch and roll at the first contact
  const GYRATION = 2.2; // m, radius of gyration of the hull
  const RATE = 120, // table entries per second
    STEP = 1 / (6 * RATE);

  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (x) => {
    const t = clamp(x);
    return t * t * (3 - 2 * t);
  };
  // Share of the thrust left t s after the first contact: throttled back, then cut.
  const thrustLeft = (t) => 1 - clamp(t / CUTOFF) ** 2;
  const room = (d) => 1 - clamp(d / LEG.travel, 0, 0.97);
  const spring = (d) => LEG.gas * (Math.pow(room(d), -LEG.gamma) - 1);
  const stiffness = (d) => ((LEG.gas * LEG.gamma) / LEG.travel) * Math.pow(room(d), -LEG.gamma - 1);
  // How far a leg is pressed in by a load in kN, m.
  const stroke = (load) =>
    LEG.travel * (1 - Math.pow(1 + Math.max(0, load) / LEG.gas, -1 / LEG.gamma));

  // The touchdown of one lander. mass kg, gravity m/s², feet [[x, z], ...] in hull axes,
  // sink: final depth of the pads in m, soil(load, most): depth under `load` kN on a pad after
  // it has carried `most` kN. Only the ratio to the final depth is used.
  function landing({ mass, gravity, feet, sink = 0, soil = null }) {
    const m = mass / 1e3,
      share = m / feet.length,
      weight = share * gravity,
      rest = stroke(weight),
      inertia = m * GYRATION ** 2;
    // The soil answers within about 30 ms. A first run finds the peak load and the final depth.
    const settled = [];
    let peak = 0;
    function run(scale, record) {
      let [pitch, roll] = TILT;
      const level = (i) => roll * feet[i][0] - pitch * feet[i][1];
      let height = -Math.min(...feet.map((_, i) => level(i))),
        speed = -TOUCHDOWN,
        spinPitch = 0,
        spinRoll = 0,
        depth = 0,
        most = 0;
      peak = 0;
      // The loads have peaked within 1.5 s; the table needs the whole settling.
      const steps = Math.round((record ? 3.4 : 1.5) / STEP),
        every = Math.round(1 / (RATE * STEP));
      for (let n = 0; n <= steps; n++) {
        const t = n * STEP;
        let lift = 0,
          turnPitch = 0,
          turnRoll = 0;
        for (let i = 0; i < feet.length; i++) {
          const pressed = -height - level(i) - depth,
            rate = -speed - spinRoll * feet[i][0] + spinPitch * feet[i][1];
          if (pressed <= 0) continue;
          const oil =
              rate > 0
                ? LEG.orifice * (1 - LEG.opens * clamp(pressed / LEG.travel)) * rate
                : LEG.rebound * 2 * Math.sqrt(stiffness(pressed) * share),
            force = Math.max(0, spring(pressed) + oil * rate);
          lift += force;
          turnRoll += force * feet[i][0];
          turnPitch -= force * feet[i][1];
          peak = Math.max(peak, force);
        }
        const mean = lift / feet.length;
        most = Math.max(most, mean);
        if (scale) depth += (soil(mean, most) * scale - depth) * (1 - Math.exp(-STEP / 0.03));
        if (record && n % every === 0) record(t, height, pitch, roll, depth, mean);
        const thrust = m * gravity * thrustLeft(t);
        speed += ((lift + thrust) / m - gravity) * STEP;
        height += speed * STEP;
        spinPitch += (turnPitch / inertia) * STEP;
        spinRoll += (turnRoll / inertia) * STEP;
        pitch += spinPitch * STEP;
        roll += spinRoll * STEP;
      }
      return most;
    }
    let scale = 0;
    if (soil && sink > 0) {
      scale = sink / soil(weight, run(0, null));
      scale = sink / soil(weight, run(scale, null));
    }
    run(scale, (...row) => settled.push(row));
    const end = -rest - sink;
    let last = 0;
    for (const [t, height, pitch, roll] of settled)
      if (Math.abs(height - end) > 0.004 || Math.abs(pitch) + Math.abs(roll) > 0.0006) last = t;
    // At rest from here on.
    const seconds = Math.min(3.3, Math.ceil((last + 0.35) * 20) / 20);
    const count = Math.round(seconds * RATE) + 1,
      table = new Float32Array(count * 5);
    for (let k = 0; k < count; k++) {
      const [t, height, pitch, roll, depth, mean] = settled[k],
        left = 1 - ease((t - seconds + 0.35) / 0.35),
        press = sink > 0 && scale ? depth / sink : 1;
      table[k * 5] = (height - end) * left;
      table[k * 5 + 1] = pitch * left;
      table[k * 5 + 2] = roll * left;
      table[k * 5 + 3] = 1 + (press - 1) * left;
      table[k * 5 + 4] = 1 + (mean / weight - 1) * left;
    }
    const contact = table[0];
    // y: hull above its resting height; press: pad depth / final depth; load: weight on the legs
    // / weight of the lander; thrust: what the engines still carry.
    function at(t, out = {}) {
      const x = clamp(t * RATE, 0, count - 1),
        k = Math.min(count - 2, Math.floor(x)),
        f = x - k,
        read = (c) => table[k * 5 + c] + (table[k * 5 + 5 + c] - table[k * 5 + c]) * f;
      out.y = read(0);
      out.pitch = read(1);
      out.roll = read(2);
      out.press = read(3);
      out.load = read(4);
      out.thrust = thrustLeft(t);
      return out;
    }
    // Descent from `from` metres in `duration` s: braking all the way, then the last metre at the
    // touchdown speed. The first pad meets the ground exactly at t = duration.
    // fall: height left over the share of the time left, 1 to 0, with no speed left at the end.
    function approach(t, duration, from, fall = (left) => Math.pow(left, 2.5), out = {}) {
      const left = clamp(duration - t, 0, duration),
        lean = ease(1 - left / 2.5);
      out.y =
        contact + TOUCHDOWN * left + (from - contact - TOUCHDOWN * duration) * fall(left / duration);
      out.pitch = TILT[0] * lean;
      out.roll = TILT[1] * lean;
      out.press = 0;
      out.load = 0;
      out.thrust = 1;
      return out;
    }
    // Lift-off: the hull rises by this much while the engines take the weight off the legs.
    // carried: thrust / weight, 0..1. The pads leave the ground once the hull is `rest` higher.
    const relief = (carried) => rest - stroke(weight * (1 - clamp(carried)));
    return Object.freeze({ rest, weight, peak, contact, seconds, touchdown: TOUCHDOWN, at, approach, relief });
  }

  // Feet of a hull that stands `y` higher than at rest and leans by pitch and roll. A foot stays on
  // its spot of ground until the leg is out at full length, then it hangs. Heights in hull axes.
  // leg.deployedFoot: the foot at rest in the pressed ground, leg.sink: depth of that ground.
  function placeFoot(leg, pose, rest, hang = leg.deployedFoot[1] - rest) {
    const [x, y, z] = leg.deployedFoot,
      foot = leg.poseFoot,
      up = y + (leg.sink ?? 0) * (1 - pose.press) - pose.y;
    // Inverse of Rx(pitch) Rz(roll), small angles.
    const sp = Math.sin(pose.pitch),
      cp = Math.cos(pose.pitch),
      sr = Math.sin(pose.roll),
      cr = Math.cos(pose.roll),
      ly = up * cp + z * sp;
    foot[0] = x * cr + ly * sr;
    foot[1] = ly * cr - x * sr;
    foot[2] = z * cp - up * sp;
    leg.terrainContact = foot[1] >= hang - 1e-5;
    if (!leg.terrainContact) {
      foot[0] = x;
      foot[1] = hang;
      foot[2] = z;
    }
    // Share of the stroke at rest that is used now; above 1 the leg is pressed further.
    leg.contactCompression = rest > 0 ? (foot[1] - hang) / rest : 0;
    return foot;
  }
  globalThis.BTKLandingLoad = Object.freeze({ LEG, CUTOFF, thrustLeft, stroke, landing, placeFoot });
})();
