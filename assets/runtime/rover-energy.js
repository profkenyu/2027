// BEYOND THE KNOWN · energy of the survey rover TR-R01 on planets 1–4.
// One battery, one law for its use, one control: STOP while it drives, RECHARGE when it is empty,
// RUN when it stands. planet-engine.js (planets 1–3) and planet-04.html drive the vehicle; this
// file decides when it may drive, when the solar panel goes up, and what the visitor can press.
//
// Physics   wheel power = m g (c cos θ + sin θ) v / η, panel power = 300 W × cosine to the sun.
//           c comes from the depth of the wheel marks on each planet.
// Staged    size of the battery (13 Wh, a hundredth of a real one; 137 Wh on planet 4), the start
//           charge, 15 s for a full charge, a quarter of the light left in shade.
(() => {
  "use strict";

  const ROVER = {
    mass: 450, // kg, assumed
    drivetrain: 0.55, // electric power to the ground
    panel: 300, // W with the sun square on the open panel
    electronics: 90, // W
    lamps: 60, // W
  };
  // gravity in g, rolling resistance, battery in Wh, charge at the start of the survey.
  // Planet 1 has new ground on every visit, so planet-engine.js works its start charge out.
  const WORLDS = {
    terra: { gravity: 0.2, rolling: 0.08, battery: 13, start: 0.48 },
    desert: { gravity: 0.3, rolling: 0.16, battery: 13, start: 0.61 },
    granite: { gravity: 0.1, rolling: 0.035, battery: 13, start: 0.9 },
    candidate: { gravity: 0.8, rolling: 0.177, battery: 137, start: 0.48 },
  };
  const LOW = 0.15;
  const RESERVE = 0.2;
  // Left in the battery while an empty rover still brakes for a station or measures.
  const TRACE = 0.002;
  // Seconds. An empty rover waits for the visitor, then helps itself; so does a stopped one.
  const WAIT = 8;
  const HOLD = 60;
  const CLOSE_UP = 1.2;
  const CHARGE = 15;
  const FULL = 1.1;
  const SHADE = 0.25;
  const PIVOT = 0.6; // rad/s on the spot
  const YELLOW = [49, 100, 55];
  const GREEN = [136, 62, 56];

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

  function drivePower(world, speed, slope) {
    const { gravity, rolling } = WORLDS[world],
      weight = ROVER.mass * 9.81 * gravity,
      pull = weight * (rolling * Math.cos(slope) + Math.sin(slope));
    return (Math.max(0, pull) * Math.abs(speed)) / ROVER.drivetrain;
  }

  // Headings as in planet-engine.js: forward is (−sin h, −cos h). The panel is hinged at its front
  // edge, so raising it turns its face forward: the rover has to look at the sun.
  const sunHeading = (sun) => Math.atan2(-sun[0], -sun[2]);
  // Light on the panel = level cos(tilt) + ahead sin(tilt), for a body with this heading, pitch
  // (nose up) and roll (right side up). 1 = the sun stands square on it.
  function sunOnBody({ heading, pitch, roll }, sun) {
    const size = Math.hypot(...sun),
      x = (sun[0] * Math.cos(heading) - sun[2] * Math.sin(heading)) / size,
      z = (sun[0] * Math.sin(heading) + sun[2] * Math.cos(heading)) / size,
      y = sun[1] / size;
    return {
      level: Math.cos(roll) * (Math.cos(pitch) * y + Math.sin(pitch) * z) - Math.sin(roll) * x,
      ahead: Math.sin(pitch) * y - Math.cos(pitch) * z,
    };
  }
  function panelLight(pose, sun) {
    const { level, ahead } = sunOnBody(pose, sun),
      tilt = pose.tilt ?? 0;
    return Math.max(0, level * Math.cos(tilt) + ahead * Math.sin(tilt));
  }
  // Angle between 0 and `most` that catches the most light.
  function panelTilt(pose, sun, most) {
    const { level, ahead } = sunOnBody(pose, sun);
    if (ahead <= 0) return level >= level * Math.cos(most) + ahead * Math.sin(most) ? 0 : most;
    return Math.min(most, Math.atan2(ahead, level));
  }

  // The headlights fade over the last part of the battery.
  function lampShare(charge) {
    const x = clamp(charge / 0.16, 0, 1);
    return x * x * (3 - 2 * x);
  }

  // Start charge that runs out at a good place on a predicted drive: on the move, away from the
  // stations, in the sun, at best before the first shade. Tested drives used about 2 %
  // less than predicted, never exactly that, so every choice is judged with 6, 2 and −2 % less.
  // `drive` holds { metres, seconds, watts, lit, clear }; watts without the headlights.
  function startCharge(world, drive, { from = 55, to = 100, part = 0.98, doubt = 0.04 } = {}) {
    const capacity = WORLDS[world].battery * 3600,
      [least, most] = [0.08, 0.95],
      use = (step, left, share = part) =>
        (step.watts * share + ROVER.lamps * lampShare(left / capacity)) * step.seconds,
      firstShade = drive.find((step) => !step.lit && step.metres > 30)?.metres ?? Infinity;
    // An empty rover rolls on for about a metre. It should still stand in the sun, with some room.
    let ahead = 0;
    const sunny = drive.map((step) => {
      while (ahead < drive.length - 1 && drive[ahead].metres < step.metres + 2.5) ahead++;
      return step.lit && drive[ahead].lit;
    });
    // How badly the place fits where a rover with this energy would stop. Not to stop is the worst.
    const misfit = (energy, share) => {
      let left = energy;
      for (const [index, step] of drive.entries()) {
        left = Math.min(capacity, left - use(step, left, share));
        if (left > 0) continue;
        if (!step.clear) {
          left = TRACE * capacity;
          continue;
        }
        return (
          Math.max(from - step.metres, step.metres - to, 0) +
          (step.metres > firstShade ? 15 : 0) +
          (sunny[index] ? 0 : 40)
        );
      }
      return 200;
    };
    let tried = 30,
      best = null;
    drive.forEach(({ metres, clear }, index) => {
      if (!clear || metres < tried) return;
      // Back from an empty battery at this place to the start.
      let energy = 0;
      for (let i = index; i >= 0; i--) energy = Math.max(0, energy + use(drive[i], energy));
      tried = metres + 1;
      if (energy < least * capacity) return;
      const off =
        misfit(energy, part - doubt) +
        2 * misfit(energy, part) +
        misfit(energy, part + doubt) +
        // An easy route uses little. A line that is yellow from the start is the last resort.
        (energy < LOW * 1.1 * capacity ? 60 : 0);
      // Of equal places the last one wins: the nearest to the shade.
      if (!best || off <= best.off) best = { off, energy };
    });
    return best ? Math.min(most, best.energy / capacity) : WORLDS[world].start;
  }

  const STYLE = `
#ti-drive {
  position: fixed;
  display: flex;
  align-items: center;
  gap: 8px;
  opacity: 0;
  visibility: hidden;
  transition: opacity .7s ease, visibility 0s .7s;
}
#ti-drive.on { opacity: 1; visibility: visible; transition-delay: 0s; }
#ti-drive button {
  box-sizing: border-box;
  min-width: 64px;
  min-height: 44px;
  padding: 0 10px;
  border: 0;
  background: none;
  color: #c9d0d4;
  font: 400 14px/1 Arial, sans-serif;
  letter-spacing: .14em;
  text-indent: .14em;
  white-space: nowrap;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
#ti-drive button[hidden] { display: none; }
#ti-drive button:is(:hover, :focus-visible) { color: #fff; }
#ti-drive button:focus-visible { outline: none; text-decoration: underline; text-underline-offset: 6px; }
#ti-drive .charge { color: var(--charge); }
#ti-drive .charge:is(:hover, :focus-visible) { color: var(--charge); }
#ti-drive .charge[aria-disabled="true"] { cursor: default; text-decoration: none; }
#ti-drive .charge span { animation: ti-drive-charge 2.4s ease-in-out infinite; }
@keyframes ti-drive-charge { 50% { opacity: var(--dim); } }
#ti-drive.end { flex-direction: row-reverse; }
#ti-drive.stacked { flex-direction: column-reverse; align-items: flex-end; gap: 0; }
#ti-drive.crowded button + button { display: none; }
@media (max-width: 600px) {
  #ti-drive button { font-size: 13px; letter-spacing: .1em; text-indent: .1em; min-width: 56px; padding: 0 8px; }
  #ti-drive.compact button { font-size: 12px; letter-spacing: .06em; text-indent: .06em; min-width: 44px; padding: 0 4px; }
}
@media (prefers-reduced-motion: reduce) { #ti-drive .charge span { animation: none; } }
html.ti-venue-autonomous #ti-drive { opacity: 0; pointer-events: none; }
#ti-charge {
  position: absolute;
  left: 0;
  right: 0;
  top: -2px;
  height: 2px;
  opacity: 0;
  transition: opacity .9s ease;
}
#ti-charge.on { opacity: 1; }
#ti-charge::before { content: ""; position: absolute; inset: 1px 0 0; background: #d9dde2; opacity: .14; }
#ti-charge i { position: absolute; inset: 0; background: var(--charge, #d9dde2); transform: scaleX(0); }
`;

  // The word in the black strip and the line on the edge of the picture above it.
  function createControl(strip, { nav, press, silent }) {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.append(style);
    const line = document.createElement("div"),
      level = document.createElement("i");
    line.id = "ti-charge";
    line.setAttribute("role", "meter");
    line.setAttribute("aria-label", "로버 축전지 잔량");
    line.setAttribute("aria-valuemin", "0");
    line.setAttribute("aria-valuemax", "100");
    line.append(level);
    strip.append(line);

    const root = document.createElement("div"),
      word = document.createElement("button"),
      text = document.createElement("span"),
      early = document.createElement("button");
    root.id = "ti-drive";
    word.type = early.type = "button";
    word.append(text);
    early.textContent = "RUN";
    early.setAttribute("aria-label", "충전을 마치기 전에 로버 운행");
    early.hidden = true;
    root.append(word, early);
    if (!silent) nav.after(root);
    for (const button of [word, early]) {
      button.addEventListener("pointerdown", (event) => event.stopPropagation());
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        press(button === early ? "RUN" : text.textContent);
      });
    }

    // Centre of the strip where that is free, else its right end, there in two rows on narrow
    // phones. The links of the page keep their places.
    function place() {
      if (silent) return;
      const { left: from, right: to, top: head } = nav.getBoundingClientRect(),
        links = [...nav.querySelectorAll("a, button")]
          .map((link) => link.getBoundingClientRect())
          .filter((rect) => rect.width && rect.height),
        rows = [...new Set(links.map((rect) => Math.round(rect.top)))].sort((a, b) => b - a);
      if (!rows.length) rows.push(Math.round(head));
      const free = (left, right, top, gap = 6) =>
        left >= 7 &&
        right <= innerWidth - 7 &&
        links.every(
          (rect) =>
            Math.abs(rect.top - top) > 22 || rect.right + gap <= left || rect.left - gap >= right,
        );
      // Widths with the longest word and with both words.
      const shownText = text.textContent,
        shownEarly = early.hidden;
      const widths = (compact) => {
        root.classList.remove("crowded");
        root.classList.toggle("compact", compact);
        word.style.minWidth = "";
        text.textContent = "RECHARGE";
        early.hidden = false;
        const size = [word.offsetWidth, early.offsetWidth];
        text.textContent = shownText;
        early.hidden = shownEarly;
        return size;
      };
      const edge = Math.max(12, Math.min(from, innerWidth - to, 40)),
        bottom = rows[0],
        upper = rows.at(-1);
      let [wide, run] = widths(false),
        spot = null,
        crowded = false;
      const middle = (innerWidth - wide) / 2,
        end = innerWidth - edge;
      if (free(middle - run - 8, middle + wide + run + 8, upper))
        spot = { left: middle, top: upper };
      else if (free(end - wide - run - 8, end, upper)) spot = { right: edge, top: upper };
      else if (free(edge, edge + wide + run + 8, upper)) spot = { left: edge, top: upper };
      else
        for (const [margin, compact] of [
          [edge, false],
          [10, true],
        ]) {
          [wide, run] = widths(compact);
          if (!free(innerWidth - margin - wide, innerWidth - margin, bottom)) continue;
          spot = { right: margin, top: bottom, stacked: true };
          crowded = !free(innerWidth - margin - run, innerWidth - margin, bottom - 44, 0);
          break;
        }
      // No room beside the links: at the right end, just above the strip.
      spot ??= { right: edge, top: strip.getBoundingClientRect().top - 48 };
      word.style.minWidth = spot.left === middle ? `${wide}px` : "";
      root.classList.toggle("stacked", !!spot.stacked);
      root.classList.toggle("crowded", crowded);
      root.classList.toggle("end", spot.right !== undefined);
      Object.assign(root.style, {
        zIndex: getComputedStyle(nav).zIndex === "auto" ? "5" : getComputedStyle(nav).zIndex,
        left: spot.left === undefined ? "" : `${spot.left}px`,
        right: spot.right === undefined ? "" : `${spot.right}px`,
        bottom: `${innerHeight - spot.top - 44}px`,
      });
    }
    let waiting = 0;
    const later = () => {
      cancelAnimationFrame(waiting);
      waiting = requestAnimationFrame(() => (waiting = requestAnimationFrame(place)));
    };
    addEventListener("resize", later, { passive: true });
    addEventListener("orientationchange", later, { passive: true });
    document.fonts?.ready.then(later);
    if (window.ResizeObserver) new ResizeObserver(later).observe(nav);

    let shown = {};
    return {
      place: later,
      show({ on, label, active, runs, charge, charging }) {
        const share = Math.round(charge * 100);
        if (on !== shown.on) {
          if (on) later();
          root.classList.toggle("on", on);
          line.classList.toggle("on", on);
        }
        if (label !== shown.label || active !== shown.active) {
          const recharge = label === "RECHARGE";
          text.textContent = label;
          word.classList.toggle("charge", recharge);
          word.setAttribute("aria-disabled", String(!active));
          word.setAttribute(
            "aria-label",
            recharge
              ? active
                ? "RECHARGE, 태양전지판을 세워 충전"
                : "RECHARGE, 충전 중"
              : label === "RUN"
                ? "RUN, 로버 자동 운행"
                : "STOP, 로버 정지",
          );
        }
        if (runs !== shown.runs) {
          // Keyboard focus must not stay on a button that is about to disappear.
          if (!runs && document.activeElement === early) word.focus({ preventScroll: true });
          early.hidden = !runs;
        }
        if (share !== shown.share || charging !== shown.charging) {
          const mix = YELLOW.map((value, i) => value + (GREEN[i] - value) * charge),
            colour = `hsl(${mix[0].toFixed(1)} ${mix[1].toFixed(1)}% ${mix[2].toFixed(1)}%)`;
          root.style.setProperty("--charge", colour);
          // The word breathes slowly; the fuller the battery, the calmer it gets.
          root.style.setProperty("--dim", (0.22 + 0.78 * charge).toFixed(3));
          line.style.setProperty("--charge", charging || charge < LOW ? colour : "#d9dde2");
          line.setAttribute("aria-valuenow", String(share));
        }
        level.style.transform = `scaleX(${charge.toFixed(4)})`;
        shown = { on, label, active, runs, share, charging };
      },
    };
  }

  // phase  run     drives, uses energy            hold  stopped by the visitor
  //        empty   nothing left, waits            turn  turns to the sun and raises the panel
  //        charge  fills up                       full  a moment at 100 %
  //        fold    lowers the panel and turns back to its route
  function create({ world, strip, nav, onPhase = () => {} }) {
    const silent = !!window.TIVenue?.projector;
    const capacity = WORLDS[world].battery * 3600;
    let charge = WORLDS[world].start,
      phase = "run",
      clock = 0,
      surveying = false,
      asked = false,
      solar = 0,
      load = 0;
    const control = createControl(strip, { nav, press, silent });

    function enter(next) {
      if (next === phase) return;
      const last = phase;
      phase = next;
      clock = 0;
      asked = false;
      onPhase(next, last);
    }
    function press(word) {
      if (!surveying) return false;
      if (word === "STOP" && (phase === "run" || phase === "fold")) enter("hold");
      else if (word === "RUN" && phase === "hold") enter("run");
      else if (word === "RUN" && phase === "charge") enter("fold");
      else if (word === "RECHARGE" && phase === "empty") asked = true;
      else return false;
      refresh();
      return true;
    }
    // A stopped rover starts again after a minute in which nobody touches anything.
    for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"])
      addEventListener(type, () => phase === "hold" && (clock = 0), {
        passive: true,
        capture: true,
      });

    function refresh() {
      const charging = ["turn", "charge", "full"].includes(phase);
      control.show({
        on: surveying,
        label: phase === "empty" || charging ? "RECHARGE" : phase === "hold" ? "RUN" : "STOP",
        active: !charging && !(phase === "empty" && asked),
        runs: phase === "charge",
        charge,
        charging,
      });
    }

    return {
      get charge() {
        return charge;
      },
      get phase() {
        return phase;
      },
      get solar() {
        return solar;
      },
      get load() {
        return load;
      },
      // Seconds until empty at the present rate.
      get endurance() {
        return load > solar ? (charge * capacity) / (load - solar) : Infinity;
      },
      get halted() {
        return phase !== "run";
      },
      get empty() {
        return phase === "empty";
      },
      get panelUp() {
        return phase === "turn" || phase === "charge" || phase === "full";
      },
      get closeUp() {
        return (phase === "empty" && clock > CLOSE_UP) || this.panelUp || phase === "fold";
      },
      // Yaw rate on the spot: to the sun while the panel goes up, back to the route afterwards.
      pivot(heading, sun, route) {
        const aim = this.panelUp ? sun : phase === "fold" ? route : null;
        if (aim === null) return 0;
        const off = wrap(aim - heading);
        if (Math.abs(off) < 0.01) return 0;
        return clamp(off * 2, -PIVOT, PIVOT) * Math.min(1, clock / 0.7);
      },
      reset(next = WORLDS[world].start) {
        charge = clamp(next, 0, 1);
        phase = "run";
        clock = 0;
        asked = false;
        surveying = false;
        refresh();
      },
      // seconds: time passed for the visitor. dt: time passed for the wheels.
      // v: { speed, slope, lamps, light, off, lift, busy }: lamps and light on the panel 0–1, off and
      // lift = angles still missing to the wanted heading and panel, busy = braking for a station or measuring.
      step(seconds, dt, v, active) {
        if (active !== surveying) {
          surveying = active;
          // The way home runs on a reserve, also when a stop was cut short by the visitor's skip.
          if (!active) {
            charge = Math.max(charge, RESERVE);
            enter("run");
          }
        }
        load = ROVER.electronics + ROVER.lamps * v.lamps + drivePower(world, v.speed, v.slope);
        solar = ROVER.panel * v.light;
        if (surveying) {
          clock += Math.min(seconds, 0.5);
          if (phase === "run" || phase === "hold") {
            charge = clamp(charge + ((solar - load) * dt) / capacity, 0, 1);
            // The motors trip the protection, so an empty rover always stops on the move.
            if (charge === 0) {
              if (phase === "run" && v.speed > 0.5 && !v.busy) enter("empty");
              else charge = TRACE;
            } else if (phase === "hold" && clock > HOLD) enter("run");
          } else if (phase === "empty") {
            if ((asked || clock > WAIT) && v.speed < 0.05) enter("turn");
          } else if (phase === "turn") {
            if ((Math.abs(v.off) < 0.06 && v.lift < 0.05) || clock > 12) enter("charge");
          } else if (phase === "charge") {
            charge = Math.min(
              1,
              charge + (Math.min(seconds, 0.5) / CHARGE) * Math.max(SHADE, v.light),
            );
            if (charge === 1) enter("full");
          } else if (phase === "full") {
            if (clock > FULL) enter("fold");
          } else if (phase === "fold")
            if ((Math.abs(v.off) < 0.2 && v.lift < 0.03) || clock > 9) enter("run");
        }
        refresh();
      },
      press,
      snapshot: () => ({ world, phase, clock, charge, solar, load, surveying }),
    };
  }

  window.BTKRoverEnergy = Object.freeze({
    ROVER,
    WORLDS,
    drivePower,
    panelLight,
    panelTilt,
    sunHeading,
    lampShare,
    startCharge,
    create,
  });
})();
