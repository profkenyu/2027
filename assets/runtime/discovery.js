// BEYOND THE KNOWN · observations on the live view only.
// Reuse the scene clock. The overlay never renders into a field photograph.
(() => {
  "use strict";
  const ice = "#a0f4fa",
    white = "#f3feff",
    tau = Math.PI * 2;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function ease(x) {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
  }

  // An actual gap in the two-triangle strip is a break in the detected trace.
  function fracturePaths(site) {
    const pos = site?.strata?.material?.geometry?.attributes?.position?.array;
    if (!pos?.length) return [];
    const origin = site.root.position;
    const centre = (i, j) => [
      origin.x + (pos[i] + pos[j]) * 0.5,
      origin.y + (pos[i + 1] + pos[j + 1]) * 0.5,
      origin.z + (pos[i + 2] + pos[j + 2]) * 0.5,
    ];
    const paths = [];
    let last, run;
    for (let i = 0; i + 17 < pos.length; i += 18) {
      const a = centre(i, i + 15),
        b = centre(i + 3, i + 6);
      if (!last || last[0] !== a[0] || last[1] !== a[1] || last[2] !== a[2]) {
        run = [a];
        paths.push(run);
      }
      run.push(b);
      last = b;
    }
    return paths;
  }

  function create({ canvas, heightAt, tier, world, roverPosition }) {
    if (!canvas || !heightAt) return null;
    const low = tier === "low",
      high = tier === "high";
    const layer = document.createElement("canvas");
    layer.width = layer.height = 1;
    const ctx = layer.getContext("2d");
    if (!ctx) return null;
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText =
      "position:fixed;inset:auto;top:0;left:0;display:none;pointer-events:none;" +
      "user-select:none;z-index:" +
      (world === "candidate" ? 1 : 19);
    const quiet = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let cue = null,
      box,
      w,
      h,
      radius,
      size,
      halfW,
      halfH,
      pixel,
      dirty = true;
    let view, proj, mast, alpha, extend, lock, reveal, t, tx, ty;
    function layout() {
      box = canvas.getBoundingClientRect();
      w = box.width;
      h = box.height;
      if (!(w > 0 && h > 0)) return;
      radius = Math.min(418, w * 0.265, h * 0.48);
      size = clamp(Math.min(w / 1240, h / 720), 0.77, 1.25);
      halfW = Math.ceil(Math.min(w, Math.max(world === "candidate" ? 296 : 192, radius * 1.32)));
      halfH = Math.ceil(Math.min(h, Math.max(164, radius * 0.69)));
      pixel = Math.min(window.devicePixelRatio || 1, low ? 1 : high ? 1.75 : 1.35);
      layer.width = Math.ceil(2 * halfW * pixel);
      layer.height = Math.ceil(2 * halfH * pixel);
      layer.style.width = 2 * halfW + "px";
      layer.style.height = 2 * halfH + "px";
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      tx = ty = NaN;
      cue.steady = false;
      dirty = false;
    }
    window.addEventListener(
      "resize",
      () => {
        dirty = true;
      },
      { passive: true },
    );

    // Three's perspective matrix is column-major. The mast lens samples the
    // undistorted image, so invert its radial sampling function for the marks.
    function project(p) {
      const [x, y, z] = p;
      const d = -(view[2] * x + view[6] * y + view[10] * z + view[14]);
      if (!(d > 0.08)) return null;
      const a = ((view[0] * x + view[4] * y + view[8] * z + view[12]) * proj[0]) / d - proj[8];
      const b = ((view[1] * x + view[5] * y + view[9] * z + view[13]) * proj[5]) / d - proj[9];
      let k = 1;
      if (mast) {
        const r = (((a * w) / h) ** 2 + b * b) * 0.25;
        if (r > 1.1) return null;
        for (let i = 0; i < 5; i++) {
          const s = r * k * k;
          k = 1 + s * (0.18 + 0.02 * s);
        }
      }
      return [w * (0.5 + 0.5 * a * k), h * (0.5 - 0.5 * b * k), d];
    }

    // Sample once, in metres. The graphics are survey annotations, not new
    // elevation, mineral or reflectance measurements. No persistent simulation.
    function prepare(point) {
      const { x, z, kind, bandDepth } = cue.data;
      const span = kind === "basin" ? Math.min(h * 0.4, Math.max(radius, w * 0.45)) : radius;
      const scale = clamp((2 * span * point[2]) / (proj[0] * w), 0.1, 55);
      const length = Math.hypot(view[0], view[8]) || 1;
      const dx = view[0] / length,
        dz = view[8] / length;
      function ground(a, b) {
        const u = x + scale * (dx * a - dz * b);
        const v = z + scale * (dz * a + dx * b);
        return [u, heightAt(u, v) + 0.014, v];
      }
      const lines = [];
      if (kind === "basin") {
        // Irregular footprints bend with the local ground. Sample a common
        // perimeter and fit the smaller outlines inside it in surface space.
        const n = low ? 28 : high ? 56 : 40;
        const rings = low ? [1, 0.58] : [1, 0.71, 0.44];
        for (const r of rings) lines.push([]);
        for (let j = 0; j < n; ++j) {
          const a = (j * tau) / n;
          const u = Math.cos(a),
            v = Math.sin(a);
          const slope = (ground(0.75 * u, 0.75 * v)[1] - cue.origin[1]) / (0.75 * scale);
          const weight =
            1 -
            0.09 * Math.tanh(6 * slope) +
            0.05 * Math.sin(3 * a + x) +
            0.038 * Math.cos(7 * a + z) +
            0.027 * Math.sin(11 * a + x - z);
          rings.forEach((r, k) =>
            lines[k].push(ground((u - 0.17) * r * weight, (0.46 * v + 0.11 * u) * r * weight)),
          );
        }
        for (const line of lines) line.push(line[0]);
      } else {
        const n = low ? 14 : high ? 28 : 20;
        for (const sign of [-1, 1]) {
          const line = [];
          for (let j = 0; j <= n; ++j) {
            const u = (sign * j) / n;
            line.push(ground(u, kind === "surface" ? -0.28 * u : 0.23 * u - 0.24 * u * u));
          }
          lines.push(line);
        }
        if (kind === "spectrum") {
          // Open salt-plate edges fan out with measured band depth.
          const count = 3 + Math.round(clamp(bandDepth / 0.31, 0, 1) * (low ? 3 : 6));
          for (let j = 0; j < count; ++j) {
            const u = (j % 2 ? -1 : 1) * (0.028 + j * 0.043);
            const v = 0.23 * u - 0.24 * u * u,
              side = j % 4 < 2 ? -1 : 1;
            const depth = side * (0.056 + 0.024 * Math.sin(x + j * 4));
            lines.push([
              ground(u - 0.063, v),
              ground(u - 0.043, v + depth),
              ground(u + 0.029, v + depth * 1.45),
              ground(u + 0.051, v + depth * 0.62),
              ground(u + 0.079, v + 0.017),
            ]);
          }
        }
      }
      cue.lines = lines;
    }

    function stroke(colour, width, opacity) {
      ctx.globalAlpha = alpha * opacity;
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function segment(x, y, x2, y2) {
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
    }
    function text(str, x, y, px, colour, opacity) {
      if (opacity <= 0) return;
      ctx.font =
        "500 " +
        Math.max(12, px * size).toFixed(1) +
        'px "SFMono-Regular", Menlo, Consolas, monospace';
      ctx.globalAlpha = alpha * opacity;
      ctx.strokeStyle = "rgba(4,15,21,.75)";
      ctx.lineWidth = 2.6;
      ctx.strokeText(str, x, y);
      ctx.fillStyle = colour;
      ctx.fillText(str, x, y);
    }
    function path(line, f = 1) {
      let last = null;
      const end = (line.length - 1) * f;
      for (let i = 0; i <= Math.ceil(end); i++) {
        const p = project(line[i]);
        if (p && last) {
          const q = Math.min(1, end - i + 1);
          segment(last[0], last[1], last[0] + (p[0] - last[0]) * q, last[1] + (p[1] - last[1]) * q);
        }
        last = p;
      }
    }
    function reading(info) {
      if (info.kind === "spectrum") return "1.9 µm   " + (info.bandDepth * 100).toFixed(1) + "%";
      if (info.kind === "bedrock") return info.elements.join(" · ");
      switch (info.measure) {
        case "shear":
          return "OFFSET   " + info.laminaM.toFixed(2) + " m";
        case "footprint":
          return "RELIEF   " + info.reliefM.toFixed(1) + " m";
        case "sun":
          return "HORIZON   " + info.horizonDeg.toFixed(1) + "°";
        default:
          return "SLOPE   " + info.slopeDeg.toFixed(1) + "°";
      }
    }
    function surface(x, y, labelY) {
      const data = cue.data;
      const span = size * (data.measure === "shear" ? 10 + 9 * Math.tanh(data.laminaM * 6) : 11);
      const lines = cue.lines;
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        for (const line of lines) {
          let last;
          for (let i = 0; i < line.length && i <= extend * (line.length - 1); i++) {
            const p = project(line[i]);
            if (!p) {
              last = null;
              continue;
            }
            p[1] += sign * span * (1 - (0.94 * i) / (line.length - 1));
            if (last) segment(last[0], last[1], p[0], p[1]);
            last = p;
          }
        }
        stroke(ice, 1.18, 0.88);
      }
      ctx.beginPath();
      for (const line of lines) {
        for (let i = 1; i <= extend * (line.length - 1); i++) {
          const p = project(line[i]);
          if (!p) continue;
          const l = span * (1 - i / (line.length - 1)) * (i % 4 ? 0.57 : 1);
          segment(p[0], p[1] - l, p[0], p[1] + l);
        }
      }
      stroke(ice, 0.9, 0.65);
      const jaw = span + (1 - lock) * 10;
      ctx.beginPath();
      segment(x, y - jaw, x, y + jaw);
      for (const dy of [-jaw, jaw]) segment(x - 9 * size, y + dy, x + 9 * size, y + dy);
      stroke(white, 2, lock);
      text(cue.label, x, labelY, 15, ice, reveal);
    }
    function pin(x, y, toX, toY) {
      const endY = toY + Math.sign(y - toY) * 13 * size;
      ctx.beginPath();
      segment(x, y, x + (toX - x) * lock, y + (endY - y) * lock);
      stroke(white, 1, lock * 0.96);
      ctx.beginPath();
      ctx.arc(x, y, 2.9 * size, 0, tau);
      ctx.globalAlpha = alpha * lock;
      ctx.fillStyle = white;
      ctx.fill();
    }
    function spectrum(x, y, labelY) {
      const lines = cue.lines;
      ctx.beginPath();
      path(lines[0], extend);
      path(lines[1], extend);
      stroke(ice, 1.25, 0.9);
      ctx.beginPath();
      for (let j = 2; j < lines.length; ++j) path(lines[j], ease((extend - 0.1 * j) * 2));
      stroke(ice, 1, 0.74);
      pin(x, y, x, labelY);
      text(cue.label, x, labelY, 15.5, white, reveal);
    }
    function bedrock(x, y, labelY) {
      const a = (44 + 28 * (1 - lock)) * size,
        b = 0.64 * a;
      ctx.save();
      ctx.beginPath();
      // A short broken trace reads as the photographed joint, even in macro.
      const reach = Math.min(halfH * 0.89, radius * 0.75);
      ctx.arc(x, y, reach * extend, 0, tau);
      ctx.clip();
      const fade = ctx.createRadialGradient(x, y, 0, x, y, reach);
      fade.addColorStop(0, "#e4feff");
      fade.addColorStop(0.43, ice);
      fade.addColorStop(1, "rgba(160,244,250,0)");
      ctx.setLineDash([13 * size, 5 * size]);
      ctx.beginPath();
      for (const line of cue.lines) path(line);
      stroke(fade, 1.65, 0.94);
      ctx.restore();
      ctx.beginPath();
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          ctx.moveTo(x + i * (a - 15 * size), y + j * b);
          ctx.lineTo(x + i * a, y + j * b);
          ctx.lineTo(x + i * a, y + j * (b - 15 * size));
        }
      stroke(lock < 1 ? white : ice, 1.55, Math.max(0, extend - 0.08));
      text(cue.label, x, labelY, 19, ice, reveal);
    }
    function basin(x, y, labelY, showGround) {
      const data = cue.data;
      if (showGround) {
        // Leave the rover silhouette clear. Place the leader on a visible
        // edge of the measured footprint, away from the mast.
        ctx.save();
        const rover = roverPosition
          ? project([roverPosition.x, roverPosition.y, roverPosition.z])
          : project(cue.origin);
        if (rover) {
          const m = (h * proj[5]) / (2 * rover[2]);
          ctx.beginPath();
          ctx.rect(x - halfW, y - halfH, halfW * 2, halfH * 2);
          const centre = rover[1] - (roverPosition ? 0.22 : 0.6) * m;
          ctx.moveTo(rover[0] + 1.86 * m, centre);
          ctx.ellipse(rover[0], centre, 1.86 * m, 1.28 * m, 0, 0, tau);
          ctx.clip("evenodd");
        }
        for (let i = 0; i < cue.lines.length; i++) {
          ctx.beginPath();
          path(cue.lines[i], ease(extend * 1.55 - 0.25 * i));
          stroke(ice, i ? 1.18 : 1, 0.52 + i * 0.15);
        }
        ctx.restore();
        const ring = cue.lines[1];
        const side = x + radius * 0.7 > w - 60 ? (ring.length - 1) / 2 : 0;
        const anchor = project(ring[side]);
        if (anchor && anchor[0] > 15 && anchor[0] < w - 15 && anchor[1] < h * 0.84) {
          x = anchor[0];
          y = anchor[1];
        }
      }
      const { labels, selected } = cue;
      const gap = Math.min(91 * size, (w - 26) / 3);
      const left = clamp(x - selected * gap, gap / 2 + 8, w - (labels.length - 0.5) * gap - 8);
      if (showGround) pin(x, y, left + selected * gap, labelY);
      const united = data.complete ? (quiet?.matches ? 1 : ease((t - 1700) / 550)) : 0;
      for (let i = 0; i < labels.length; i++) {
        const lit = selected === i ? 1 : united;
        text(
          labels[i],
          left + i * gap,
          labelY,
          19,
          lit ? ice : "#c9ced0",
          reveal * (0.52 + 0.48 * lit),
        );
      }
    }
    function clear() {
      if (!cue) return;
      if (cue.data.marker) cue.data.marker.style.opacity = "0";
      cue = null;
      layer.style.display = "none";
      layer.width = layer.height = 1;
      dirty = true;
    }
    function show(data, now) {
      if (![data.x, data.z, now].every(Number.isFinite)) return;
      clear();
      const origin = [data.x, heightAt(data.x, data.z) + 0.014, data.z];
      cue = {
        data,
        start: now,
        duration: data.kind === "basin" && data.complete ? 5000 : 3200,
        origin,
        lines: null,
        label: data.kind === "basin" ? "" : reading(data),
      };
      if (data.kind === "basin") {
        cue.labels = data.pairs.filter(Boolean).map((p) => p.join(" · "));
        cue.selected = cue.labels.indexOf(data.elements.join(" · "));
      }
      if (!layer.parentNode) document.body.appendChild(layer);
      layer.style.display = "block";
      dirty = true;
    }
    function sample(now) {
      if (cue && now - cue.start >= cue.duration) clear();
      return cue?.data ?? null;
    }
    function draw(camera, now, throughLens = false) {
      const data = sample(now);
      if (!data || now <= cue.start) return;
      if (dirty) layout();
      if (dirty) return;
      t = Math.max(0, now - cue.start);
      const still = quiet?.matches;
      alpha = ease(t / 155) * ease((cue.duration - t) / 700);
      extend = still ? 1 : ease(t / 500);
      lock = still ? 1 : ease((t - 500) / 500);
      reveal = still ? 1 : ease((t - 765) / 235);
      if (data.marker) {
        const value = (alpha * lock).toFixed(2);
        if (value !== data.marker.style.opacity) data.marker.style.opacity = value;
      }
      view = camera.matrixWorldInverse.elements;
      proj = camera.projectionMatrix.elements;
      mast = throughLens;
      const kind = data.kind;
      // In a held shot the settled graphic is identical between frames.
      // Reuse it until the camera, projection or timing phase changes.
      const steady = kind !== "basin" && alpha === 1 && reveal === 1;
      if (steady) {
        if (
          cue.steady &&
          cue.mast === mast &&
          cue.view.every((v, i) => v === view[i]) &&
          cue.proj.every((v, i) => v === proj[i])
        )
          return;
        cue.view = view.slice();
        cue.proj = proj.slice();
        cue.mast = mast;
      }
      cue.steady = steady;
      if (kind === "bedrock" && !cue.lines) {
        // Pick a visible point on an existing joint nearest the station. Avoid
        // snapping between veins when the camera eases during the exposure.
        let best = Infinity,
          chosen;
        cue.lines = [];
        for (const line of data.paths ?? []) {
          let run = null;
          for (const pos of line) {
            const p = project(pos);
            if (!p || p[0] < -50 || p[0] > w + 50 || p[1] < 0 || p[1] > h) {
              run = null;
              continue;
            }
            if (!run) {
              run = [];
              cue.lines.push(run);
            }
            run.push(pos);
            if (p[0] < 56 || p[0] > w - 56 || p[1] < 0.23 * h || p[1] > 0.77 * h) continue;
            const d =
              Math.hypot(pos[0] - data.x, pos[2] - data.z) +
              Math.hypot(p[0] / w - 0.5, p[1] / h - 0.5) * 2.2;
            if (d < best) {
              cue.origin = pos;
              best = d;
              chosen = run;
            }
          }
        }
        if (chosen) {
          const near = project(cue.origin);
          // Preserve both banks of a short gap without lighting up the entire slab.
          cue.lines = cue.lines.filter(
            (run) =>
              run === chosen ||
              run.some((pos) => {
                const p = project(pos);
                return Math.hypot(near[0] - p[0], near[1] - p[1]) < 62 * size;
              }),
          );
        }
      }
      const point = project(cue.origin);
      const safeX = kind === "basin" ? 10 : kind === "bedrock" ? 55 : 81;
      const compact = kind === "spectrum" && (w < 660 || h < 440);
      const obscured =
        data.marker && !compact && point && point[0] < 350 && Math.abs(point[1] - 0.45 * h) < 148;
      const visible =
        point &&
        !obscured &&
        point[0] > safeX &&
        point[0] < w - safeX &&
        point[1] > h * 0.21 &&
        point[1] < h * 0.81;
      // When the camera looks away, keep a readout only. Never pin a false
      // ground coordinate to the centre of the frame.
      const x = visible ? point[0] : w * (kind === "spectrum" && !compact ? 0.64 : 0.5);
      const y = visible ? point[1] : h * 0.57;
      const labelGap =
        (kind === "surface" ? 47 : kind === "bedrock" ? 49 : kind === "basin" ? 124 : 67) * size;
      const labelY = visible ? (y - labelGap < 0.2 * h ? y + labelGap : y - labelGap) : h * 0.53;
      const dx = Math.round(x) - halfW,
        dy = Math.round(y) - halfH;
      if (tx !== dx || ty !== dy) {
        tx = dx;
        ty = dy;
        layer.style.transform = "translate3d(" + (box.left + dx) + "px," + (box.top + dy) + "px,0)";
      }
      ctx.setTransform(pixel, 0, 0, pixel, -pixel * dx, -pixel * dy);
      ctx.clearRect(dx - 1, dy - 1, 2 * halfW + 2, 2 * halfH + 2);
      ctx.shadowColor = "rgba(2,13,20,.9)";
      ctx.shadowBlur = low ? 0 : 2 * pixel;
      if (visible && !cue.lines) prepare(point);
      if (kind === "basin") basin(x, y, labelY, visible);
      else if (!visible) text(cue.label, x, labelY, 17, white, Math.max(reveal, extend));
      else if (kind === "surface") surface(x, y, labelY);
      else if (kind === "spectrum") spectrum(x, y, labelY);
      else bedrock(x, y, labelY);
    }
    return {
      show,
      draw,
      clear,
      sample,
      fracturePaths,
      shift(delta) {
        if (cue) cue.start += delta;
      },
      get active() {
        return !!cue;
      },
      get startedAt() {
        return cue?.start ?? -Infinity;
      },
    };
  }
  window.BTKDiscovery = Object.freeze({ create });
})();

