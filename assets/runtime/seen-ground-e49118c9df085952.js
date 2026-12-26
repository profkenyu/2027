// BEYOND THE KNOWN · ground the rover's camera has seen, and ground it has not.
// Planets 1–3 record the drive and work out the lines of sight while the rover moves.
// The planet-1 return and the field archive draw the same map from that record.
(() => {
  "use strict";

  const KEY = "terra-incognita:traverse:v1";

  // Mast camera of TR-R02 as a 16:9 picture of 1080 rows. Ground counts as seen when it is
  // inside the picture, the straight line to it is free, and one picture row covers at most
  // ROW_LIMIT metres of it. Lander, rover body, fibres and dust are left out.
  const EYE = 1.47;
  const TAN_V = Math.tan(Math.PI / 5);
  const TAN_H = (TAN_V * 16) / 9;
  const ROW = (2 * TAN_V) / 1080;
  const ROW_FINE = 0.05;
  const ROW_LIMIT = 2.5;
  const RANGE = 50;

  // The recorder covers GRID × CELL = 512 m. Records written before 2026-12-26 have 0.5 m cells.
  const CELL = 0.25;
  const GRID = 2048;
  // Neighbouring rays are 0.22 m apart at RANGE, so no cell is passed over.
  const RAYS = 600;
  // Half of the fan of rays. A camera that looks down sees wider than its field of view.
  const FAN = Math.atan(TAN_H) + 0.35;
  const STEP = 0.25;
  const MOVE = 1.5;
  const TURN = 0.12;
  const STOP_SECONDS = 3;
  const EVEN = 28; // of the 255 steps of fineness
  const MAX_VIEWS = 1600;
  const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

  // Unseen cells come in long runs: "." and two digits stand for up to 4095 of them.
  function pack(cells) {
    let text = "";
    for (let k = 0; k < cells.length;) {
      let run = 0;
      while (run < 4095 && k + run < cells.length && !cells[k + run]) run++;
      if (run > 3) {
        text += "." + DIGITS[run >> 6] + DIGITS[run & 63];
        k += run;
      } else text += DIGITS[cells[k++]];
    }
    return text;
  }
  // Also reads the earlier form without runs. Returns null when the length does not match.
  function unpack(text, length) {
    const cells = new Uint8Array(length);
    let k = 0;
    for (let i = 0; i < text.length && k < length; i++) {
      if (text[i] === ".") k += DIGITS.indexOf(text[++i]) * 64 + DIGITS.indexOf(text[++i]);
      else cells[k++] = Math.max(0, DIGITS.indexOf(text[i]));
    }
    return k === length ? cells : null;
  }

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const smooth = (x) => ((x = clamp(x, 0, 1)), x * x * (3 - 2 * x));

  function readAll(storage) {
    try {
      const saved = JSON.parse(storage?.getItem(KEY) || "null");
      if (saved?.version === 1 && saved.bodies && typeof saved.bodies === "object") return saved;
    } catch {}
    return { version: 1, bodies: {} };
  }

  // ---------------------------------------------------------------- record

  function createRecorder({ storage, seed, body, centre, heightAt }) {
    const x0 = Math.round(centre[0]) - (GRID * CELL) / 2;
    const z0 = Math.round(centre[1]) - (GRID * CELL) / 2;
    let height, best, first, strip;
    let views, stops, dwell, done, ray, seen, area, box, changed;
    let move = MOVE;

    function reset() {
      height = best = first = strip = null;
      views = [];
      stops = [];
      dwell = null;
      done = ray = seen = area = 0;
      box = { i0: GRID, j0: GRID, i1: 0, j1: 0 };
      move = MOVE;
      changed = false;
    }
    reset();

    function allocate() {
      // Left at zero, so that only the rows near the path take up memory.
      height = new Float32Array(GRID * GRID);
      best = new Uint8Array(GRID * GRID);
      first = new Uint16Array(GRID * GRID);
      strip = new Uint8Array(GRID * GRID);
    }
    function heightOf(i, j) {
      i = clamp(i, 0, GRID - 1);
      j = clamp(j, 0, GRID - 1);
      const k = j * GRID + i;
      const h = height[k];
      return h || (height[k] = heightAt(x0 + i * CELL, z0 + j * CELL) || 1e-6);
    }
    function groundAt(x, z) {
      const u = (x - x0) / CELL;
      const v = (z - z0) / CELL;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const a = u - i;
      const b = v - j;
      return (
        (heightOf(i, j) * (1 - a) + heightOf(i + 1, j) * a) * (1 - b) +
        (heightOf(i, j + 1) * (1 - a) + heightOf(i + 1, j + 1) * a) * b
      );
    }

    // One pose of the camera, in radians. forward = (-sin yaw, tan pitch, -cos yaw).
    function sample(x, z, yaw, pitch, speed, dt) {
      if (![x, z, yaw, pitch].every(Number.isFinite)) return;
      const last = views[views.length - 1];
      if (
        !last ||
        Math.hypot(x - last[0], z - last[1]) >= move ||
        Math.abs(wrap(yaw - last[2])) >= TURN ||
        Math.abs(pitch - last[3]) >= TURN
      ) {
        views.push([x, z, yaw, pitch]);
        changed = true;
        if (views.length >= MAX_VIEWS) thin();
      }
      if (Math.abs(speed) < 0.08) {
        dwell ??= { x, z, seconds: 0 };
        dwell.seconds += dt;
        const near = stops[stops.length - 1];
        if (dwell.seconds >= STOP_SECONDS) {
          if (near && near.open) near.seconds = dwell.seconds + near.before;
          else if (near && Math.hypot(near.x - x, near.z - z) < 3) {
            near.before = near.seconds;
            near.open = true;
          } else stops.push({ x, z, seconds: dwell.seconds, before: 0, open: true });
          changed = true;
        }
      } else if (dwell && Math.abs(speed) > 0.2) {
        dwell = null;
        if (stops.length) stops[stops.length - 1].open = false;
      }
    }
    // A very long drive keeps every other pose. What was seen stays on the grid.
    function thin() {
      const keep = views.filter((_, i) => i % 2 === 0 || i === views.length - 1);
      for (let k = 0; first && k < first.length; k++) first[k] = first[k] >> 1;
      done = Math.min(keep.length, Math.ceil(done / 2));
      views = keep;
      ray = 0;
      move *= 2;
    }

    function castRay(view, index, r) {
      const [x, z, yaw, pitch] = view;
      const eye = groundAt(x, z) + EYE;
      const offset = FAN * (1 - (2 * r) / (RAYS - 1));
      const dx = -Math.sin(yaw + offset);
      const dz = -Math.cos(yaw + offset);
      const side = Math.abs(Math.sin(offset));
      const ahead = Math.cos(offset);
      const sp = Math.sin(pitch);
      const cp = Math.cos(pitch);
      let horizon = -Infinity;
      let before = groundAt(x + dx * STEP, z + dz * STEP);
      for (let d = 2 * STEP; d <= RANGE; d += STEP) {
        const px = x + dx * d;
        const pz = z + dz * d;
        const h = groundAt(px, pz);
        const tangent = (h - eye) / d;
        const slope = (h - before) / STEP;
        before = h;
        if (tangent <= horizon) continue;
        horizon = tangent;
        const facing = slope - tangent;
        const depth = tangent * sp + ahead * cp;
        if (facing <= 0 || side > depth * TAN_H) continue;
        if (Math.abs(tangent * cp - ahead * sp) > depth * TAN_V) continue;
        const sine = facing / Math.sqrt((1 + slope * slope) * (1 + tangent * tangent));
        const row = (d * ROW) / sine;
        if (row > ROW_LIMIT) continue;
        const i = Math.round((px - x0) / CELL);
        const j = Math.round((pz - z0) / CELL);
        if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue;
        const k = j * GRID + i;
        const level = clamp(
          Math.round(255 * (1 - Math.log(row / ROW_FINE) / Math.log(ROW_LIMIT / ROW_FINE))),
          1,
          255,
        );
        if (!best[k]) {
          first[k] = index;
          if (strip[k]) seen++;
        }
        if (level > best[k]) best[k] = level;
      }
    }
    // Ground within RANGE of the path: the area the camera could have looked at.
    function widenStrip([x, z]) {
      const n = RANGE / CELL;
      const ci = Math.round((x - x0) / CELL);
      const cj = Math.round((z - z0) / CELL);
      box.i0 = Math.max(0, Math.min(box.i0, ci - n));
      box.i1 = Math.min(GRID - 1, Math.max(box.i1, ci + n));
      box.j0 = Math.max(0, Math.min(box.j0, cj - n));
      box.j1 = Math.min(GRID - 1, Math.max(box.j1, cj + n));
      for (let j = Math.max(0, cj - n); j <= Math.min(GRID - 1, cj + n); j++) {
        const w = Math.floor(Math.sqrt(n * n - (j - cj) ** 2));
        for (let i = Math.max(0, ci - w); i <= Math.min(GRID - 1, ci + w); i++) {
          const k = j * GRID + i;
          if (strip[k]) continue;
          strip[k] = 1;
          area++;
          if (best[k]) seen++;
        }
      }
    }
    // Work through the recorded poses for at most `budget` milliseconds.
    function step(budget = 1) {
      if (done >= views.length) return true;
      if (!height) allocate();
      const until = performance.now() + budget;
      while (done < views.length) {
        if (ray === 0) widenStrip(views[done]);
        while (ray < RAYS) {
          castRay(views[done], done, ray++);
          if (ray % 4 === 0 && performance.now() > until) return false;
        }
        ray = 0;
        done++;
        changed = true;
      }
      return true;
    }

    // The camera moves on without a break, but its poses are 1.5 m apart, which leaves faint stripes
    // beside the path. Each cell takes the mean of the 1.75 m around it along one axis; values
    // further away than EVEN belong to another view and keep their edge.
    function even(from, w, h, next) {
      const into = new Uint8Array(from.length);
      for (let j = 0, k = 0; j < h; j++)
        for (let i = 0; i < w; i++, k++) {
          const here = from[k];
          if (!here) continue;
          const at = next === 1 ? i : j;
          const end = next === 1 ? w : h;
          let sum = here;
          let count = 1;
          for (let d = 1; d <= 3; d++) {
            const a = at >= d ? from[k - d * next] : 0;
            const b = at + d < end ? from[k + d * next] : 0;
            if (a && Math.abs(a - here) <= EVEN) ((sum += a), count++);
            if (b && Math.abs(b - here) <= EVEN) ((sum += b), count++);
          }
          into[k] = sum / count + 0.5;
        }
      return into;
    }

    // Map values 0 (not seen) to 63: how finely the ground was seen, times its relief.
    function map() {
      if (!best || !area) return null;
      let i0 = GRID;
      let j0 = GRID;
      let i1 = 0;
      let j1 = 0;
      const include = (i, j) => {
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        j0 = Math.min(j0, j);
        j1 = Math.max(j1, j);
      };
      for (let j = box.j0; j <= box.j1; j++)
        for (let i = box.i0; i <= box.i1; i++)
          if (best[j * GRID + i] && strip[j * GRID + i]) include(i, j);
      for (const [x, z] of views)
        include(
          clamp(Math.round((x - x0) / CELL), 0, GRID - 1),
          clamp(Math.round((z - z0) / CELL), 0, GRID - 1),
        );
      const w = i1 - i0 + 1;
      const h = j1 - j0 + 1;
      const relief = new Float32Array(w * h);
      let level = new Uint8Array(w * h);
      let sum = 0;
      let count = 0;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const k = (j + j0) * GRID + i + i0;
          if (!best[k] || !strip[k]) continue;
          const sx = heightOf(i + i0 + 1, j + j0) - heightOf(i + i0 - 1, j + j0);
          const sz = heightOf(i + i0, j + j0 + 1) - heightOf(i + i0, j + j0 - 1);
          const s = (sx + sz) / Math.SQRT2;
          relief[j * w + i] = s;
          level[j * w + i] = best[k];
          sum += s * s;
          count++;
        }
      const spread = Math.sqrt(sum / Math.max(1, count)) || 1;
      level = even(even(level, w, h, 1), w, h, w);
      const cells = new Uint8Array(w * h);
      const order = new Uint16Array(w * h);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const k = (j + j0) * GRID + i + i0;
          if (!best[k] || !strip[k]) continue;
          const fine = level[j * w + i] / 255;
          const light = clamp(0.62 + 0.24 * (relief[j * w + i] / spread), 0.2, 1);
          cells[j * w + i] = clamp(Math.round(63 * (0.2 + 0.8 * fine) * light), 1, 63);
          order[j * w + i] = first[k];
        }
      return { x: x0 + i0 * CELL, z: z0 + j0 * CELL, cell: CELL, w, h, cells, order };
    }
    function result() {
      const grid = map();
      return (
        grid && {
          ...grid,
          body,
          share: seen / area,
          path: views.map(([x, z]) => [x, z]),
          stops: stops.map(({ x, z, seconds }) => [x, z, seconds]),
        }
      );
    }

    function save() {
      if (!changed || !views.length) return;
      const grid = result();
      if (!grid) return;
      const all = readAll(storage);
      all.bodies[body] = {
        seed,
        x: grid.x,
        z: grid.z,
        cell: grid.cell,
        w: grid.w,
        h: grid.h,
        share: Number(grid.share.toFixed(4)),
        // x, z in metres, yaw and pitch in radians
        views: views.map(([x, z, yaw, pitch]) => [
          Number(x.toFixed(1)),
          Number(z.toFixed(1)),
          Number(wrap(yaw).toFixed(2)),
          Number(pitch.toFixed(2)),
        ]),
        stops: grid.stops.map((row) => row.map((value) => Number(value.toFixed(1)))),
        cells: pack(grid.cells),
      };
      try {
        storage?.setItem(KEY, JSON.stringify(all));
        changed = false;
      } catch {}
    }
    // Continue after a reload. The lines of sight are worked out again from the poses.
    function resume() {
      reset();
      const saved = readAll(storage).bodies[body];
      if (saved?.seed !== seed || !Array.isArray(saved.views)) return;
      views = saved.views.filter((row) => row?.length === 4 && row.every(Number.isFinite));
      stops = (saved.stops ?? [])
        .filter((row) => row?.length === 3 && row.every(Number.isFinite))
        .map(([x, z, seconds]) => ({ x, z, seconds, before: 0, open: false }));
    }

    return {
      sample,
      step,
      save,
      reset,
      resume,
      result,
      get ready() {
        return views.length > 1 && done >= views.length;
      },
      get views() {
        return views.length;
      },
    };
  }

  // ---------------------------------------------------------------- read and draw

  function read(storage) {
    const saved = readAll(storage).bodies;
    const maps = {};
    for (const [body, row] of Object.entries(saved)) {
      const { w, h, cells, views, stops } = row ?? {};
      if (
        !(w > 0 && h > 0 && w <= GRID && h <= GRID) ||
        typeof cells !== "string" ||
        !Array.isArray(views) ||
        views.length < 2 ||
        ![row.x, row.z, row.cell, row.share].every(Number.isFinite)
      )
        continue;
      const values = unpack(cells, w * h);
      if (!values) continue;
      const numbers = (list, n) =>
        (Array.isArray(list) ? list : []).filter(
          (item) => Array.isArray(item) && item.length === n && item.every(Number.isFinite),
        );
      maps[body] = {
        body,
        x: row.x,
        z: row.z,
        cell: row.cell,
        w,
        h,
        share: clamp(row.share, 0, 1),
        cells: values,
        path: numbers(views, 4).map(([x, z]) => [x, z]),
        stops: numbers(stops, 3),
      };
    }
    return maps;
  }

  // Travel order of the drawing: driving at an even pace, pausing at every stop.
  function timeline(map) {
    const time = [0];
    const pause = map.stops.map(([x, z]) => {
      let at = 0;
      let near = Infinity;
      map.path.forEach(([px, pz], i) => {
        const d = Math.hypot(px - x, pz - z);
        if (d < near) [near, at] = [d, i];
      });
      return at;
    });
    let length = 0;
    for (let i = 1; i < map.path.length; i++)
      length += Math.hypot(
        map.path[i][0] - map.path[i - 1][0],
        map.path[i][1] - map.path[i - 1][1],
      );
    const rest = map.stops.length ? (0.35 * length) / map.stops.length : 0;
    const grow = [];
    let t = 0;
    for (let i = 0; i < map.path.length; i++) {
      if (i)
        t += Math.hypot(map.path[i][0] - map.path[i - 1][0], map.path[i][1] - map.path[i - 1][1]);
      time[i] = t;
      pause.forEach((at, s) => {
        if (at !== i) return;
        grow[s] = [t, t + rest];
        t += rest;
      });
    }
    return { time, grow, total: t || 1, rest };
  }

  // The edge of the seen ground is rounded over neighbouring cells (weights 1 4 6 4 1), so that
  // the enlarged map does not end in steps. Only the drawing changes: values 0..252 per cell.
  function outline({ w, h, cells, order }) {
    // Two empty cells on every side spare the loops their bounds.
    const wide = w + 4;
    const seen = new Uint8Array(wide * (h + 4));
    const across = new Uint8Array(seen.length);
    for (let j = 0, k = 0; j < h; j++)
      for (let i = 0, p = (j + 2) * wide + 2; i < w; i++, k++, p++) seen[p] = cells[k] ? 1 : 0;
    for (let p = 2; p < seen.length - 2; p++)
      across[p] = seen[p - 2] + seen[p + 2] + 4 * (seen[p - 1] + seen[p + 1]) + 6 * seen[p];
    const values = new Uint8Array(w * h);
    const seenAt = order && order.slice();
    for (let j = 0, k = 0; j < h; j++)
      for (let i = 0, p = (j + 2) * wide + 2; i < w; i++, k++, p++) {
        const cover =
          across[p - 2 * wide] +
          across[p + 2 * wide] +
          4 * (across[p - wide] + across[p + wide]) +
          6 * across[p];
        const share = clamp(2.4 * (cover / 256 - 0.5) + 0.5, 0, 1);
        if (!share) continue;
        let value = cells[k];
        if (!value) {
          // A cell just outside the edge takes the light of the seen cells around it.
          let sum = 0;
          let count = 0;
          let first = Infinity;
          for (let b = -2; b <= 2; b++)
            for (let a = -2; a <= 2; a++) {
              if (!seen[p + b * wide + a]) continue;
              const n = k + b * w + a;
              sum += cells[n];
              count++;
              if (order && order[n] < first) first = order[n];
            }
          value = sum / count;
          if (order) seenAt[k] = first;
        }
        values[k] = Math.round(4 * value * share);
      }
    return { values, order: seenAt };
  }

  // One or more maps side by side on one canvas, all at the same scale. progress 0..1
  // follows the drive. pixel is the number of canvas pixels per CSS pixel; inset keeps
  // the top and bottom of the canvas free, in CSS pixels.
  function createDrawing(canvas, maps, { pixel = 1, inset = { top: 0, bottom: 0 } } = {}) {
    const ctx = canvas.getContext("2d");
    const parts = maps.map((map) => {
      const ground = document.createElement("canvas");
      ground.width = map.w;
      ground.height = map.h;
      const groundCtx = ground.getContext("2d");
      const pixels = groundCtx.createImageData(map.w, map.h);
      // An opaque black sheet; reveal() writes the seen cells into it.
      const { values, order } = outline(map);
      for (let k = 3; k < pixels.data.length; k += 4) pixels.data[k] = 255;
      // The seen cells in the order in which the rover saw them.
      const from = new Uint32Array(map.path.length + 2);
      const at = (k) => (order ? Math.min(order[k], map.path.length - 1) : 0);
      for (let k = 0; k < values.length; k++) if (values[k]) from[at(k) + 2]++;
      for (let i = 2; i < from.length; i++) from[i] += from[i - 1];
      const queue = new Uint32Array(from[from.length - 1]);
      for (let k = 0; k < values.length; k++) if (values[k]) queue[from[at(k) + 1]++] = k;
      return {
        map,
        ground,
        groundCtx,
        pixels,
        values,
        queue,
        from,
        steps: timeline(map),
        shown: -1,
      };
    });
    let frame = null;

    // Maps follow each other along the long side of the frame. Each may be turned by a
    // quarter so that the common scale is as large as possible.
    function layout() {
      const width = canvas.width;
      const height = canvas.height;
      if (frame && frame.width === width && frame.height === height) return;
      const top = inset.top * pixel;
      const free = height - top - inset.bottom * pixel;
      const across = width >= free;
      const room = [width * 0.92, free * 0.92];
      const gap = (parts.length - 1) * 0.06 * (across ? room[0] : room[1]);
      let best = null;
      for (let turns = 0; turns < 1 << parts.length; turns++) {
        const sizes = parts.map(({ map }, i) => {
          const turned = !!((turns >> i) & 1);
          const w = map.w * map.cell;
          const h = map.h * map.cell;
          return { turned, w: turned ? h : w, h: turned ? w : h };
        });
        const sum = (key) => sizes.reduce((total, size) => total + size[key], 0);
        const most = (key) => Math.max(...sizes.map((size) => size[key]));
        const scale = across
          ? Math.min((room[0] - gap) / sum("w"), room[1] / most("h"))
          : Math.min(room[0] / most("w"), (room[1] - gap) / sum("h"));
        if (!best || scale > best.scale * 1.02) best = { scale, sizes, sum };
      }
      const { scale, sizes, sum } = best;
      const space = parts.length > 1 ? gap / (parts.length - 1) : 0;
      let at = across
        ? (width - sum("w") * scale - gap) / 2
        : top + (free - sum("h") * scale - gap) / 2;
      sizes.forEach((size, i) => {
        const long = (across ? size.w : size.h) * scale;
        const along = at + long / 2;
        at += long + space;
        Object.assign(parts[i], {
          turned: size.turned,
          scale,
          x: across ? along : width / 2,
          y: across ? top + free / 2 : along,
        });
      });
      frame = { width, height };
    }
    function place({ map, turned, scale, x, y }, px, pz) {
      const u = (px - map.x + (0.5 - map.w / 2) * map.cell) * scale;
      const v = (pz - map.z + (0.5 - map.h / 2) * map.cell) * scale;
      return turned ? [x - v, y + u] : [x + u, y + v];
    }
    function reveal(part, index) {
      if (index <= part.shown) return;
      const { w } = part.map;
      const { data } = part.pixels;
      let top = part.map.h;
      let bottom = -1;
      for (let q = part.from[part.shown + 1]; q < part.from[index + 1]; q++) {
        const k = part.queue[q];
        const value = part.values[k] / 252;
        data[4 * k] = 214 * value;
        data[4 * k + 1] = 218 * value;
        data[4 * k + 2] = 216 * value;
        const row = Math.floor(k / w);
        if (row < top) top = row;
        if (row > bottom) bottom = row;
      }
      if (part.shown < 0) part.groundCtx.putImageData(part.pixels, 0, 0);
      else if (bottom >= top)
        part.groundCtx.putImageData(part.pixels, 0, 0, 0, top, w, bottom - top + 1);
      part.shown = index;
    }
    function drawPart(part, progress) {
      const { map, steps } = part;
      const now = progress * steps.total;
      let index = 0;
      while (index < map.path.length - 1 && steps.time[index + 1] <= now) index++;
      reveal(part, progress >= 1 ? map.path.length - 1 : index);
      ctx.save();
      ctx.translate(part.x, part.y);
      if (part.turned) ctx.rotate(Math.PI / 2);
      ctx.scale(part.scale * map.cell, part.scale * map.cell);
      ctx.drawImage(part.ground, -map.w / 2, -map.h / 2);
      ctx.restore();

      const unit = pixel * Math.max(1, Math.min(frame.width, frame.height) / pixel / 720);
      const mark = parts.length > 1 ? 1.9 : 2.4;
      ctx.strokeStyle = ctx.fillStyle = "#fff";
      ctx.lineWidth = 1.15 * unit;
      ctx.beginPath();
      for (let i = 0; i <= index; i++) ctx.lineTo(...place(part, ...map.path[i]));
      ctx.stroke();
      // The area of a circle is the time spent at that stop.
      map.stops.forEach(([x, z, seconds], s) => {
        const [from, to] = steps.grow[s];
        const p = progress >= 1 ? 1 : smooth((now - from) / (to - from || 1));
        if (p <= 0) return;
        const [px, py] = place(part, x, z);
        ctx.beginPath();
        ctx.arc(px, py, Math.min(30, mark * Math.sqrt(seconds * p)) * unit, 0, 2 * Math.PI);
        ctx.stroke();
      });
      // Where the drive began, beside the lander.
      const [x, y] = place(part, ...map.path[0]);
      ctx.fillRect(x - 2.5 * unit, y - 2.5 * unit, 5 * unit, 5 * unit);
    }

    return {
      draw(progress = 1) {
        layout();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, frame.width, frame.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.lineJoin = ctx.lineCap = "round";
        for (const part of parts) drawPart(part, progress);
      },
    };
  }

  // ---------------------------------------------------------------- planet-1 return

  // The picture goes black, the drive is drawn again on black, and the picture returns.
  const PASSAGE = { fadeIn: 1200, draw: 9000, hold: 4300, fadeOut: 1500 };

  function createPassage({ still = false } = {}) {
    const opaqueUntil = PASSAGE.fadeIn + PASSAGE.draw + PASSAGE.hold;
    let layer = null;
    let drawing = null;
    let map = null;
    let t0 = 0;
    let drawn = -1;

    function fit() {
      if (!layer) return;
      const pixel = Math.min(window.devicePixelRatio || 1, 2160 / Math.max(1, innerHeight), 2);
      layer.width = Math.round(innerWidth * pixel);
      layer.height = Math.round(innerHeight * pixel);
      // The caption keeps the lower part of the picture.
      const inset = { top: 34, bottom: Math.min(196, innerHeight * 0.3) };
      drawing = createDrawing(layer, [map], { pixel, inset });
      if (drawn >= 0) drawing.draw(drawn);
    }
    window.addEventListener("resize", fit, { passive: true });

    return {
      begin(now, seen) {
        map = seen;
        layer = document.createElement("canvas");
        layer.id = "ti-seen-ground";
        layer.setAttribute("aria-hidden", "true");
        // Below the captions (31) and the controls, above everything else in the scene.
        layer.style.cssText =
          "position:fixed;inset:0;width:100%;height:100%;z-index:30;opacity:0;" +
          "background:#000;pointer-events:none";
        document.body.append(layer);
        document.body.classList.add("ti-seen-map");
        t0 = now;
        drawn = -1;
        fit();
      },
      update(now) {
        if (!layer) return;
        const t = now - t0;
        if (t >= opaqueUntil + PASSAGE.fadeOut) {
          this.end();
          return;
        }
        layer.style.opacity = String(
          smooth(t / PASSAGE.fadeIn) * (1 - smooth((t - opaqueUntil) / PASSAGE.fadeOut)),
        );
        const progress = still ? 1 : clamp((t - PASSAGE.fadeIn * 0.6) / PASSAGE.draw, 0, 1);
        if (progress !== drawn) drawing.draw((drawn = progress));
      },
      end() {
        layer?.remove();
        document.body.classList.remove("ti-seen-map");
        layer = drawing = map = null;
      },
      shift(ms) {
        t0 += ms;
      },
      get active() {
        return !!layer;
      },
      // Nothing of the scene is visible between the two fades.
      covers(now) {
        return !!layer && now - t0 >= PASSAGE.fadeIn && now - t0 < opaqueUntil;
      },
      opensIn: (now) => t0 + opaqueUntil - now,
      complete: (now) => !!layer && now - t0 >= PASSAGE.fadeIn * 0.6 + PASSAGE.draw,
    };
  }

  window.BTKSeenGround = Object.freeze({
    KEY,
    RANGE,
    createRecorder,
    createDrawing,
    createPassage,
    read,
  });
})();
