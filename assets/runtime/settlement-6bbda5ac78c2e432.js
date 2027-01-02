/* ═══════════ 20회 개인전 《BEYOND THE KNOWN》 · assets/runtime/settlement-*.js ═══════════
 *
 * 무엇   도착·정착 공용 런타임 — 이주 함대의 도착(arrival)과 정착지 건설(terraform) 장면.
 * 순서   arrival.html · terraform.html 이 불러 씀 (파일 이름의 16자리는 내용 해시)
 * 함께   assets/runtime/libraries-*.js (three.js r185, Tone.js 15.1), assets/runtime/units-*.js (기체 모델),
 *        assets/canyon-light/*, assets/runtime/planet4-ground-*.js (행성 4의 협곡과 공기),
 *        assets/runtime/aurora-*.js (도착 장면에서 해 뜨기 전의 오로라. 정착 장면은 쓰지 않는다)
 *
 * 구성   이 스크립트에는 두 종류의 구역이 번갈아 나온다. 구역마다 앞에 표시 줄이 있다.
 *          // ────── [외부 라이브러리] …  원본 그대로 둔 구역. 정리·수정하지 않는다.
 *          // ────── [전시 코드] …        이 작품을 위해 쓴 코드. 서식을 정리했다.
 *        외부 라이브러리: anime.js 하나. three.js와 Tone.js는 위의 공용 파일에 있다.
 *        "// works/…/파일.js" 같은 줄은 원래 소스 파일이 시작하는 자리다.
 *        (works/first_dawn, works/shared, works/space, works/candidate, works/first_dawn/habitat 등)
 *
 * 지도   사이트 전체의 파일 구성과 여정 순서: README.md
 * ════════════════════════════════════════════════════════════════════ */
"use strict";
(async () => {
if (!window.BTKLibraries) throw new Error("Shared libraries failed to load");
const {
  ACESFilmicToneMapping,
  AdditiveBlending,
  Analyser,
  BackSide,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  Compressor,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  EquirectangularReflectionMapping,
  ExtrudeGeometry,
  FeedbackDelay,
  Filter,
  Float32BufferAttribute,
  FloatType,
  FogExp2,
  FrontSide,
  Gain,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  LineBasicMaterial,
  LineSegments,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NearestFilter,
  NoColorSpace,
  Noise,
  Object3D,
  OrthographicCamera,
  Oscillator,
  PCFShadowMap,
  PMREMGenerator,
  Panner,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  RGBAFormat,
  Raycaster,
  RepeatWrapping,
  Reverb,
  RoundedBoxGeometry,
  SRGBColorSpace,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Sphere,
  SphereGeometry,
  Texture,
  TorusGeometry,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  WebGLRenderer,
  getContext,
  getDestination,
  mergeGeometries,
  now: now2,
  start,
} = window.BTKLibraries;

// ────── [전시 코드] ────── 이 작품을 위해 쓴 코드
// works/first_dawn/load-response.js
function createLoadResponse(distance, duration, settling) {
  const step = 1 / 120;
  const count = Math.ceil((duration + settling) / step);
  const values = new Float64Array(count + 1);
  const omega = 1.6,
    damping = 0.82,
    lineLength = 8,
    gain = 0.085;
  let angle = 0,
    velocity = 0;
  for (let i = 1; i <= count; i++) {
    const u = Math.min(1, (i * step) / duration);
    const acceleration =
      u < 1 ? (distance * 60 * u * (1 - u) * (1 - 2 * u)) / (duration * duration) : 0;
    velocity +=
      (-2 * damping * omega * velocity -
        omega * omega * angle -
        (gain * acceleration) / lineLength) *
      step;
    angle += velocity * step;
    values[i] = Math.max(-0.018, Math.min(0.018, angle));
  }
  return (seconds2) => {
    if (seconds2 <= 0 || seconds2 >= count * step) return 0;
    const sample = seconds2 / step,
      index = Math.floor(sample);
    return values[index] + (values[index + 1] - values[index]) * (sample - index);
  };
}

// works/shared/settlement-bays.js
// Mission inserts fit the common front bay. Coordinates use the ramp hinge as datum.
// BEGIN reference settlement vehicles
// H2 (2026-12-08): superelastic NiTi woven tyre (NASA Glenn spring-tyre family).
// Two helical wire families cross on the carcass (local X is the axle). Open
// cells are real gaps, so the hub and the far side show through. Where a cell
// is smaller than a pixel the weave becomes its average shade instead of a cut.
const NITI_TYRE_GLSL = `
float nitiWeave(vec3 q, float R0, float pitch, float halfW, bool cut) {
  float s = atan(q.z, q.y) * R0;
  float mer = abs(q.x) + max(R0 - length(q.yz), 0.);
  vec2 g = vec2(s + mer, s - mer) / pitch;
  vec2 fw = fwidth(g);
  float unresolved = smoothstep(.22, .45, max(fw.x, fw.y));
  vec2 d = abs(fract(g) - .5);
  vec2 w = 1. - smoothstep(vec2(halfW) - fw, vec2(halfW) + fw, d);
  if (cut && max(w.x, w.y) < .5 && unresolved < .5) discard;
  float over = step(.25, fract((floor(g.x) + floor(g.y)) * .5));
  vec2 sect = .55 + .45 * sqrt(max(1. - d / halfW, 0.));
  float shade = max(w.x * mix(.78, 1., over) * sect.x, w.y * mix(1., .78, over) * sect.y);
  return mix(.35, 1., mix(shade, .56, unresolved));
}`;

function nitiTyreMaterial(T, { radius, cells, tier = "mid", half = 0.2, color = 0xa7a49e }) {
  const material = new T.MeshStandardMaterial({
    color,
    metalness: 0.72,
    roughness: 0.5,
    side: T.DoubleSide ?? 2,
  });
  const pitch = (2 * Math.PI * radius) / cells,
    cut = tier !== "low";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vNiTi;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvNiTi = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vNiTi;\n" + NITI_TYRE_GLSL)
      .replace(
        "#include <alphatest_fragment>",
        `#include <alphatest_fragment>
      diffuseColor.rgb *= nitiWeave(vNiTi, ${radius.toFixed(4)}, ${pitch.toFixed(5)}, ${half.toFixed(3)}, ${cut});`,
      );
  };
  material.customProgramCacheKey = () => `niti-v1-${radius}-${cells}-${half}-${cut}`;
  material.name = "niti-woven-tyre";
  return material;
}

const { settlementFinish, settlementSurfaceUV } = (() => {
  // Each cell follows a particular part's UV layout. The colour is a pigment
  // multiplier; the second image packs relief, roughness and metalness in RGB.
  const finishes = ["shell", "hatch", "tread", "deck", "cover", "sidewall", "shoe", "bearing"];
  const tiles = new Map();
  const cap = (n) => Math.max(0, Math.min(1, n));
  const band = (n, centre, radius, edge) =>
    cap((radius + edge - Math.abs(n - centre)) / (2 * edge));

  function makeFinishAtlas(tier) {
    const tile = { low: 64, mid: 96, high: 128 }[tier] ?? 96;
    const width = 4 * tile,
      height = 2 * tile,
      gutter = 3;
    const pigment = new Uint8Array(width * height * 4),
      pbr = new Uint8Array(pigment.length);
    for (let k = 0; k < finishes.length; k++) {
      const kind = finishes[k];
      for (let j = 0; j < tile; j++)
        for (let i = 0; i < tile; i++) {
          const u = cap((i - gutter) / (tile - 2 * gutter - 1));
          const v = cap((j - gutter) / (tile - 2 * gutter - 1));
          const edge = 0.54 / (tile - 2 * gutter);
          const ix = Math.floor(u * 127),
            iy = Math.floor(v * 127);
          const seed = Math.imul(ix + 97, 2246822519) ^ Math.imul(iy + 59, 1597334677);
          const grain = ((seed ^ (seed >>> 15)) >>> 0) / 4294967295 - 0.5;
          const left = Math.min(u, 1 - u),
            end = Math.min(v, 1 - v);
          let tone = 0.98,
            rough = 0.7,
            metal = 0.08,
            relief = 0.5,
            warmth = 0;
          if (kind === "shell" || kind === "cover" || kind === "hatch") {
            // Quarter-turn retainers trap a dark ring around a dull metal head.
            const cx = kind === "hatch" ? 0.112 : 0.089;
            const cy = kind === "shell" ? 0.2 : 0.12;
            const r = Math.hypot((left - cx) * (kind === "cover" ? 2.25 : 1), end - cy);
            const radius = kind === "cover" ? 0.028 : kind === "shell" ? 0.023 : 0.018;
            const seat = cap((radius + edge - r) / (2 * edge));
            const head = cap((radius * 0.55 + edge - r) / (2 * edge));
            const slot = head * band(left - cx - 0.4 * (end - cy), 0, 0.003, edge);
            // Faint annular burnishing around the captive tool seat and a quiet
            // change in lacquer gloss across the broad formed covers.
            const collar = band(r, radius * 1.36, 0.008, edge);
            const paint = (u * (1 - u) * 4 - 0.5) * (v * (1 - v) * 4);
            rough += paint * 0.092 - collar * 0.15;
            metal += collar * 0.075;
            tone -= 0.39 * seat - 0.21 * head + 0.19 * slot;
            rough -= 0.29 * head;
            metal += 0.65 * head;
            relief -= 0.19 * seat - 0.1 * head;
            if (kind === "cover") {
              // Recessed rectangular service panel with a returned edge and captive screws.
              const rim = Math.min((left - 0.038) * 2.25, end - 0.056);
              const seal = band(rim, 0, 0.012, edge),
                flange = band(rim, 0.028, 0.01, edge);
              tone -= 0.37 * seal + 0.1 * flange;
              relief -= 0.22 * seal;
              rough += 0.12 * seal;
            } else if (kind === "hatch") {
              const sill = cap((0.21 - v) * 5) * cap(1 - Math.abs(u - 0.5) * 2.6);
              const scuff = sill * cap((Math.sin(62 * v + 0.9 * Math.sin(8 * u)) + 0.16) * 2);
              tone -= 0.1 * sill + 0.12 * scuff;
              rough -= 0.24 * scuff;
              metal += 0.42 * scuff;
            } else {
              const returnEdge = band(left, 0.034, 0.01, edge);
              // Dry dust collects at the lower returns and around the retainers.
              // Only the exposed edge is rubbed smooth, not the full plate.
              const dust = cap(1 - 6 * v) ** 2 * (0.72 + 0.44 * grain);
              const wear = cap(1 - 18 * left) * (0.72 + 0.4 * grain);
              warmth += 0.075 * dust + 0.032 * collar;
              tone -= 0.12 * returnEdge + 0.075 * dust + 0.05 * wear;
              rough += 0.14 * dust - 0.19 * wear;
              metal += 0.18 * wear;
              relief -= 0.08 * returnEdge + 0.035 * wear;
            }
          } else if (kind === "tread") {
            // Across each air-stair tread: pressed grip recesses and a worn front nosing.
            const cell = Math.abs(((u * 8 + (v > 0.53 ? 0.5 : 0)) % 1) - 0.5);
            const slot =
              cap((0.31 - cell) * 6) * (band(v, 0.33, 0.085, edge) + band(v, 0.7, 0.085, edge));
            const lip = band(v, 0.1, 0.04, edge);
            tone = 0.78 - 0.41 * slot + 0.16 * lip;
            rough = 0.71 - 0.34 * lip;
            metal = 0.66;
            relief -= 0.32 * slot;
          } else if (kind === "deck") {
            // Four actual load stations: rubbed longitudinal support strips and
            // flush tie-down cups beside each pallet's envelope.
            const x = (u - 0.5) * 30.7,
              z = (0.5 - v) * 44.3;
            const column = x < 4.9 ? 0 : 9.8,
              dx = Math.abs(x - column);
            const slotZ = z < 4 ? -7 : 10;
            const station = Math.abs(z - slotZ) - (slotZ < 0 ? 8 : 2.3);
            const strip = band(dx, 2.72, 0.4, 0.13) * band(station, 0, 2.15, 0.42);
            const socket = Math.hypot(dx - 4.1, Math.abs(z - slotZ) - (slotZ < 0 ? 8 : 2.3));
            const pocket = cap((0.57 - socket) / 0.18),
              ring = band(socket, 0.59, 0.11, 0.11);
            const joint = band(Math.abs(((z + 24.5) % 8.5) - 4.25), 4.24, 0.07, 0.08);
            const edgeWalk = band(Math.abs(x), 13.7, 0.24, 0.1);
            tone = 0.95 - 0.18 * strip - 0.38 * pocket - 0.19 * joint - 0.16 * edgeWalk;
            warmth = edgeWalk * 0.19;
            metal = 0.22 + 0.32 * strip + 0.3 * ring;
            // Parallel rubs stay inside the two actual saddle travel lanes.
            const rub = strip * (0.5 + 0.5 * Math.cos(dx * 37 + z * 0.12));
            rough = 0.75 - 0.25 * strip - 0.16 * rub - 0.19 * ring;
            relief -= 0.25 * pocket + 0.1 * joint;
          } else if (kind === "sidewall") {
            // Molded sidewalls have concentric bead rings around the metal hub.
            const x = u - 0.5,
              y = v - 0.5,
              r = Math.hypot(x, y);
            const rings = band(r, 0.38, 0.008, edge) + band(r, 0.435, 0.007, edge);
            const rib = band(r, 0.412, 0.009, edge) * cap(Math.cos(20 * Math.atan2(y, x)) * 5);
            tone = 0.86 + 0.12 * rings + 0.1 * rib;
            rough = 0.9 - 0.13 * rings;
            metal = 0;
            relief += 0.15 * (rings + rib);
            // A hub always masks the centre of the wheel. Store its turned rim
            // there and give the metal end caps their own planar UVs on both faces.
            if (r < 0.33) {
              const h = r / 0.31;
              const shoulder = band(h, 0.9, 0.037, edge * 2);
              const groove = band(h, 0.56, 0.022, edge * 2) + band(h, 0.8, 0.014, edge * 2);
              const turning = Math.sin(h * 126) * 0.024;
              tone = 0.94 - 0.16 * shoulder - 0.19 * groove + turning;
              rough = 0.54 + 0.16 * groove - 0.21 * shoulder + turning;
              metal = 0.69;
              relief = 0.49 - 0.16 * groove + 0.1 * shoulder;
            }
          } else if (kind === "shoe") {
            // H2 titanium chevron: the crown is polished by ground contact, the
            // bead-blasted shoulders and the groove stay matte.
            const crown = cap((left - 0.07) * 13) * cap((end - 0.08) * 10);
            const sipe = band(v + 0.24 * (u - 0.5), 0.53, 0.021, edge) * crown;
            tone = 0.84 + 0.12 * crown - 0.22 * sipe;
            rough = 0.62 - 0.2 * crown + 0.2 * sipe;
            metal = 0.35;
            relief -= 0.2 * sipe;
          } else {
            // Smooth contact face of an extending saddle; parallel drag marks
            // stop at the edge of the pad.
            const swept = cap((left - 0.04) * 9) * cap((end - 0.09) * 10);
            const score = band((v * 5 + u * 0.03) % 1, 0.4, 0.036, edge) * swept;
            tone = 0.77 + 0.2 * swept - 0.16 * score;
            rough = 0.69 - 0.37 * swept + 0.17 * score;
            metal = 0.79;
            relief -= 0.12 * score;
          }
          const offset = 4 * ((j + (k >> 2) * tile) * width + i + (k % 4) * tile);
          const value = tone + grain * (kind === "shoe" ? 0.05 : 0.018);
          pigment[offset] = 255 * cap(value + warmth * 0.2);
          pigment[offset + 1] = 255 * cap(value - warmth * 0.16);
          pigment[offset + 2] = 255 * cap(value - warmth);
          pigment[offset + 3] = pbr[offset + 3] = 255;
          pbr[offset] = 255 * cap(relief + grain * 0.024);
          pbr[offset + 1] = 255 * cap(rough + grain * 0.07);
          pbr[offset + 2] = 255 * cap(metal);
        }
    }
    function texture(bytes, colorSpace) {
      const result = new DataTexture(bytes, width, height);
      result.colorSpace = colorSpace;
      result.minFilter = LinearMipmapLinearFilter;
      result.magFilter = LinearFilter;
      result.generateMipmaps = true;
      result.anisotropy = tier === "high" ? 4 : 2;
      result.needsUpdate = true;
      return result;
    }
    return {
      pigment: texture(pigment, SRGBColorSpace),
      pbr: texture(pbr, NoColorSpace),
      tile,
      gutter,
    };
  }

  function finishAtlas(tier) {
    if (!tiles.has(tier)) tiles.set(tier, makeFinishAtlas(tier));
    return tiles.get(tier);
  }

  function settlementFinish(base, tier, bumpScale) {
    const atlas = finishAtlas(tier),
      material = base.clone();
    material.map = atlas.pigment;
    material.roughnessMap = material.metalnessMap = atlas.pbr;
    material.roughness = material.metalness = 1;
    if (tier !== "low") {
      material.bumpMap = atlas.pbr;
      material.bumpScale = bumpScale;
    }
    return material;
  }

  function settlementSurfaceUV(geometry, kind, tier, faces = "all") {
    const tile = finishAtlas(tier),
      cell = finishes.indexOf(kind);
    const { position, normal, uv } = geometry.attributes;
    const data = new Float32Array(position.count * 2);
    const radius = Math.max(
      geometry.parameters?.radiusTop || 0,
      geometry.parameters?.radiusBottom || 0,
    );
    for (let i = 0; i < position.count; i++) {
      let u = uv ? uv.getX(i) : 0.5,
        v = uv ? uv.getY(i) : 0.5;
      const nx = normal.getX(i),
        ny = normal.getY(i);
      if ((faces === "upper" && ny < 0.8) || (faces === "cab" && Math.abs(nx) < 0.7 && ny < 0.7)) {
        u = v = 0.002;
      } else if (faces === "hub") {
        u = Math.abs(nx) > 0.9 ? 0.5 + (0.31 * position.getZ(i)) / radius : 0.81;
        v = Math.abs(nx) > 0.9 ? 0.5 + (0.31 * position.getY(i)) / radius : 0.5;
      } else if (faces === "rim") {
        if (Math.abs(nx) > 0.9) {
          u = 0.5 + position.getZ(i) / 5.3;
          v = 0.5 + position.getY(i) / 5.3;
        } else u = v = 0.002;
      }
      const ox = (cell % 4) * tile.tile,
        oy = (cell >> 2) * tile.tile;
      data[i * 2] =
        (ox + tile.gutter + 0.5 + u * (tile.tile - tile.gutter * 2 - 1)) / (4 * tile.tile);
      data[i * 2 + 1] =
        (oy + tile.gutter + 0.5 + v * (tile.tile - tile.gutter * 2 - 1)) / (2 * tile.tile);
    }
    geometry.setAttribute("uv", new Float32BufferAttribute(data, 2));
    return geometry;
  }

  return { settlementFinish, settlementSurfaceUV };
})();

// A one-unit grid over the transporter lanes. Allocate only the visited tiles.
function createCarrierGround(heightAt, wheelRadius, halfTreadWidth) {
  const tiles = new Map();
  const terrainSeams = new Map();
  const tileWidth = 16;
  let dx = 0,
    dz = 0;

  function grid(x, z) {
    const tx = Math.floor(x / tileWidth),
      tz = Math.floor(z / tileWidth);
    const key = (tx + 32768) * 65536 + tz + 32768;
    let tile = tiles.get(key);
    if (!tile) {
      tile = new Float64Array(tileWidth * tileWidth).fill(NaN);
      tiles.set(key, tile);
    }
    const i = (z - tz * tileWidth) * tileWidth + x - tx * tileWidth;
    if (Number.isNaN(tile[i])) tile[i] = heightAt(x, z);
    return tile[i];
  }

  function height(x, z) {
    const ix = Math.floor(x),
      iz = Math.floor(z);
    const u = x - ix,
      v = z - iz;
    const a = grid(ix, iz),
      b = grid(ix + 1, iz);
    const c = grid(ix, iz + 1),
      d = grid(ix + 1, iz + 1);
    const key = (ix + 32768) * 65536 + iz + 32768;
    let seam = terrainSeams.get(key);
    if (seam === undefined) {
      // A triangle edge can also cut straight across a cell, leaving no mixed slope.
      seam =
        Math.abs(a + d - (b + c)) > 0.001 ||
        Math.abs(heightAt(ix + 0.5, iz + 0.5) - (a + b + c + d) / 4) > 0.001;
      terrainSeams.set(key, seam);
    }
    if (seam) {
      const y = heightAt(x, z);
      dx = (heightAt(x + 0.02, z) - y) / 0.02;
      dz = (heightAt(x, z + 0.02) - y) / 0.02;
      return y;
    }
    dx = (b - a) * (1 - v) + (d - c) * v;
    dz = (c - a) * (1 - u) + (d - b) * u;
    return (1 - v) * (a + u * (b - a)) + v * (c + u * (d - c));
  }

  // Raise the tread until the oriented cylinder is tangent to the ground.
  // Each shoulder can touch a different terrain triangle. A second tangent
  // estimate crosses a facet boundary without sampling every tread vertex.
  function wheelCentre(x, z, sinYaw, cosYaw) {
    let centre = -Infinity;
    for (let i = -1; i <= 1; i++) {
      const axle = i * halfTreadWidth;
      const sx = x + axle * cosYaw,
        sz = z - axle * sinYaw;
      let level = height(sx, sz);
      centre = Math.max(centre, level + wheelRadius);
      let oldOffset = Infinity;
      for (let iteration = 0; iteration < 2; iteration++) {
        const grade = dx * sinYaw + dz * cosYaw;
        const normal = Math.sqrt(1 + grade * grade);
        const offset = (wheelRadius * grade) / normal;
        if (Math.abs(offset - oldOffset) < 0.025) break;
        level = height(sx + offset * sinYaw, sz + offset * cosYaw);
        centre = Math.max(centre, level + wheelRadius / normal);
        if (Number.isFinite(oldOffset)) {
          // The contact can sit on the common ridge of two faces.
          const mid = (offset + oldOffset) / 2;
          const ridge = height(sx + mid * sinYaw, sz + mid * cosYaw);
          centre = Math.max(centre, ridge + Math.sqrt(wheelRadius ** 2 - mid ** 2));
        }
        oldOffset = offset;
      }
    }
    return centre;
  }

  return { height, wheelCentre };
}

// The crew capsule has its own pressure hull and air stair. The terrain-
// following landing gear keeps the same physical hardpoints as the survey rig.
// Local x, z, casting scale and exit elevation. The TR-Q packed bell opens
// at 0.45, and its machined radius at that plane is 0.44 times its scale.
const SURVEY_DESCENT_OUTLETS = [
  [0, 0, 2, 0.45],
  [-1.45, -1.25, 0.65, 0.45],
  [1.45, -1.25, 0.65, 0.45],
  [-1.45, 1.25, 0.65, 0.45],
  [1.45, 1.25, 0.65, 0.45],
];
const FERRY_DESCENT_OUTLETS = [
  [-1.54, -1.41, 1.08, 0.64],
  [1.54, -1.41, 1.08, 0.64],
  [-1.54, 1.41, 1.08, 0.64],
  [1.54, 1.41, 1.08, 0.64],
];

// The exhaust itself: assets/runtime/landing-exhaust-*.js. In the 90 kPa of the settlement model
// the gas is pinched harder than on the first visit and its bright cells lie closer together.
const DESCENT_EXHAUST = { air: 90000, cool: [0.62, 0.61, 0.59], hot: [2.1, 0.98, 0.34] };

// Soil lifted where the jets meet the ground, in one transparent batch.
const descentFlowTiers = {
  low: { soil: 28 },
  mid: { soil: 40 },
  high: { soil: 64 },
};
const descentFlowVertex = /* glsl */ `
  attribute vec4 flowOutlet;
  attribute vec4 flowParticle;
  attribute vec3 flowGround;
  uniform mat4 uHull;
  uniform vec3 uSite;
  uniform float uClock, uSoil, uAfter;
  varying float vKind, vPower, vAbove, vSeed;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vKind = flowParticle.x;
    vSeed = flowParticle.z;
    // Once the valve closes the current cohort continues outward. No new
    // sediment appears at the old impact point during the settling tail.
    float rate = .25 + .045 * flowParticle.w;
    float age = fract(flowParticle.y + (uClock-uAfter)*rate) + uAfter*rate;
    float turn = flowParticle.z;
    vec2 radial = vec2(cos(turn),sin(turn));
    float reach = 6.4 + 3.4*flowParticle.w;
    float progress = (1. - exp(-1.85*min(age,1.))) / .84276;
    float radiusNow = reach*progress;
    float width = 1.25 + 4.2*progress;
    float loft = sin(min(1.,age)*3.14159);
    // The fresh impact point tracks the last lateral drift of the hull.
    // Older grains and the settling tail stay in the ground frame.
    vec2 offset = (uHull[3].xz - uSite.xz) * (1. - smoothstep(.0,.38,age));
    vec2 center = uSite.xz + flowOutlet.xz + offset;
    bool sheet = vKind > 2.5;
    if (sheet) {
      // Oblique fans retain their direction even from an overhead camera.
      radiusNow += position.y * min(width, 1.85 * radiusNow);
      center += vec2(-radial.y,radial.x) * position.x * width * .89;
    }
    float base = mix(flowGround.x,flowGround.y,clamp(radiusNow/3.,0.,1.));
    base = mix(base,flowGround.z,clamp((radiusNow-3.)/(reach-3.),0.,1.));
    center += radial * radiusNow;
    float lift = sheet ? .042 + .075*loft : .04 + loft*(.115+.22*flowParticle.w);
    vec4 view = viewMatrix * vec4(center.x,base+lift,center.y,1.);
    vAbove = lift;
    if (!sheet) {
      vec2 bill = position.xy * vec2(width, width*(.1+.085*flowParticle.w));
      view.xy += bill;
      vAbove += dot(viewMatrix[1].xy,bill);
    }
    gl_Position = projectionMatrix * view;
    vPower = uSoil*smoothstep(.0,.12,age)*(1.-smoothstep(.48,1.,age));
  }
`;
const descentFlowFragment = /* glsl */ `
  uniform float uSoilWeight;
  uniform vec3 uDustColor;
  varying float vKind, vPower, vAbove, vSeed;
  varying vec2 vUv;
  void main() {
    vec2 p = 2.*vUv-1.;
    float r2 = dot(p,p);
    float veil = exp(-2.55*r2)*(1.-smoothstep(.55,1.,r2));
    float streaks = vKind > 2.5 ? p.x*21.+p.y*1.8 : p.y*10.+p.x*1.7;
    float breakup = .88+.18*sin(streaks+vSeed+sin(4.*p.x-1.3*p.y));
    float alpha = vPower * uSoilWeight * veil * breakup * smoothstep(-.018,.067,vAbove);
    vec3 color = uDustColor * (vKind > 2.5 ? .78 : 1.10);
    if (alpha < .001) discard;
    gl_FragColor = vec4(color,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createDescentGas(
  scene,
  landerGroup,
  heightAt,
  tier = "mid",
  outlets = SURVEY_DESCENT_OUTLETS,
  landingSite = null,
  dustTint = null,
) {
  const quality = descentFlowTiers[tier] ?? descentFlowTiers.mid;
  const count = quality.soil;
  const geometry = new PlaneGeometry(1, 1);
  const outletData = new Float32Array(count * 4),
    particleData = new Float32Array(count * 4);
  const groundData = new Float32Array(count * 3);
  landerGroup.updateWorldMatrix(true, false);
  const site = new Vector3().setFromMatrixPosition(landerGroup.matrixWorld);
  if (landingSite) site.set(landingSite.x, landingSite.ground, landingSite.z);
  else site.y = heightAt(site.x, site.z);
  let cursor = 0;
  function record(outlet, kind, fraction, angle, width, near, mid, far) {
    const [x, z, scale, y] = outlet;
    outletData.set([x, y, z, scale], cursor * 4);
    particleData.set([kind, fraction, angle, width], cursor * 4);
    groundData.set([near, mid, far], cursor * 3);
    cursor++;
  }
  for (let i = 0; i < quality.soil; i++) {
    const outlet = outlets[i % outlets.length],
      direction = Math.atan2(outlet[1], outlet[0]),
      sweep = Math.floor(i / outlets.length) * 2.39996323,
      angle = outlet[0] || outlet[1] ? direction + 1.38 * Math.sin(sweep) : sweep,
      spread = ((i * 13) % 29) / 29;
    const dx = Math.cos(angle),
      dz = Math.sin(angle),
      reach = 6.4 + 3.4 * spread;
    const x = site.x + outlet[0],
      z = site.z + outlet[1];
    record(
      outlet,
      Math.floor(i / outlets.length) % 3 === 0 ? 3 : 2,
      ((i * 17) % quality.soil) / quality.soil,
      angle,
      spread,
      heightAt(x, z),
      heightAt(x + dx * 3, z + dz * 3),
      heightAt(x + dx * reach, z + dz * reach),
    );
  }
  geometry.setAttribute("flowOutlet", new InstancedBufferAttribute(outletData, 4));
  geometry.setAttribute("flowParticle", new InstancedBufferAttribute(particleData, 4));
  geometry.setAttribute("flowGround", new InstancedBufferAttribute(groundData, 3));
  const uniforms = {
    uClock: { value: 0 },
    uHull: { value: new Matrix4() },
    uSite: { value: site },
    uSoil: { value: 0 },
    uAfter: { value: 0 },
    uSoilWeight: { value: (0.36 * 64) / quality.soil },
    uDustColor: { value: dustTint ?? new Color(0xaaa49b) },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: descentFlowVertex,
    fragmentShader: descentFlowFragment,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
  });
  material.forceSinglePass = true;
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = "candidate-descent-gas";
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  const jets = window.BTKLandingExhaust.jets({ ...DESCENT_EXHAUST, outlets, site, heightAt, tier });
  scene.add(jets.mesh);
  let currentPhase = "",
    currentAltitude = 0,
    power = 0;
  return {
    update(seconds, phase, phaseTime, altitude) {
      const time = Math.max(0, phaseTime || 0);
      currentAltitude = Math.max(0, altitude || 0);
      currentPhase = phase;
      let gas = 0,
        soil = 0,
        after = 0;
      if (phase === "landing") {
        const upper = MathUtils.smoothstep(currentAltitude, 0, 6);
        const braking = 1 - MathUtils.smoothstep(currentAltitude, 9, 64);
        gas = 0.34 + 0.26 * upper + 0.34 * braking;
        // Limit the wash to actual jet reach. The soil responds before
        // contact, while the dark footprint is still separated from the feet.
        soil =
          Math.exp(-currentAltitude * 0.37) * (1 - MathUtils.smoothstep(currentAltitude, 3.5, 7));
      } else if (phase === "deploy") {
        // The engines run down while the legs take over the weight.
        const { CUTOFF, thrustLeft } = BTKLandingLoad,
          valve = thrustLeft(time);
        after = Math.max(0, time - CUTOFF / 2);
        gas = valve * 0.34;
        soil =
          Math.exp(-currentAltitude * 0.37 - after * 0.63) *
          (0.72 + 0.28 * valve) *
          (1 - MathUtils.smoothstep(after, 2.1, 4));
      }
      uniforms.uClock.value = seconds;
      uniforms.uSoil.value = soil;
      uniforms.uAfter.value = after;
      mesh.visible = soil > 0.001;
      if (mesh.visible) {
        landerGroup.updateWorldMatrix(true, false);
        uniforms.uHull.value.copy(landerGroup.matrixWorld);
      }
      power = gas;
      jets.update(seconds, gas, landerGroup);
    },
    snapshot() {
      return {
        phase: currentPhase,
        altitude: currentAltitude,
        visible: mesh.visible || jets.mesh.visible,
        gasPower: power,
        dustPower: uniforms.uSoil.value,
        outlets: outlets.length,
        gasInstances: jets.mesh.count,
        dustInstances: quality.soil,
        drawCalls: Number(mesh.visible) + Number(jets.mesh.visible),
        site: site.toArray(),
      };
    },
    dispose() {
      jets.dispose();
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

// A single coloured mesh per ID, including all faces. No font, texture or
// camera-facing sprite. Positions and dimensions stay local to the cargo.
function fitCargoStencil(parent, id, faces) {
  // Each stroke is a list of xy pairs on a 4 by 6 grid, read from the bottom.
  const strokes = {
    H: "0006 4046 0343",
    A: "0004264440 0343",
    B: "00063645443303 3342413000",
    R: "00063645443303 1340",
    E: "46060040 0333",
    C: "461605011040",
    X: "0640 0046",
    "0": "103041453616050110",
    "1": "052620 1030",
    "2": "0516364544010040",
    "3": "05163645443313 334241301001",
    "4": "30360242",
    O: "103041453616050110",
    "-": "0343",
  };
  const points = [],
    colors = [];
  const panel = new Color(0x343d41),
    ink = new Color(0xe3e2d9);
  const tab = new Color(id.startsWith("H2O") ? 0x7fa7b9 : 0xc48d54);
  const width = 7 * id.length + 5;
  for (const [x, y, z, axis, span] of faces) {
    const scale = span / width,
      sign = Math.sign(axis);
    function vertex(u, v, h, tint) {
      u = (u - width / 2) * scale;
      v = (v - 3) * scale;
      h *= scale;
      if (Math.abs(axis) === 1) points.push(x + sign * h, y + v, z - sign * u);
      else if (Math.abs(axis) === 2) points.push(x + u, y + sign * h, z - sign * v);
      else points.push(x + sign * u, y + v, z + sign * h);
      colors.push(tint.r, tint.g, tint.b);
    }
    function stripe(a, b, c, d, thickness, h, color) {
      const f = thickness / (2 * Math.hypot(c - a, d - b));
      const u = (c - a) * f,
        v = (d - b) * f;
      vertex(a + v, b - u, h, color);
      vertex(c + v, d - u, h, color);
      vertex(c - v, d + u, h, color);
      vertex(c - v, d + u, h, color);
      vertex(a - v, b + u, h, color);
      vertex(a + v, b - u, h, color);
    }
    stripe(0, 3, width, 3, 10, 0, panel);
    stripe(0, 3, 2.7, 3, 10, 0.1, tab);
    if (id === "HAB-02" || id === "HAB-04") stripe(3.6, 3, 4.7, 3, 10, 0.1, tab);
    for (let i = 0; i < id.length; i++) {
      const offset = i * 7 + 6;
      for (const path of strokes[id[i]].split(" ")) {
        for (let j = 2; j < path.length; j += 2) {
          const x0 = +path[j - 2],
            y0 = +path[j - 1];
          const x1 = +path[j],
            y1 = +path[j + 1];
          const u = (x1 - x0) * 0.06,
            v = (y1 - y0) * 0.06;
          stripe(offset + x0 - u, y0 - v, offset + x1 + u, y1 + v, 1.07, 0.12, ink);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const plate = new Mesh(
    geometry,
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.77,
      metalness: 0.09,
    }),
  );
  plate.name = "transfer-mark-" + id;
  plate.receiveShadow = true;
  plate.userData.blueprintOmit = plate.userData.distantOmit = true;
  parent.add(plate);
}

// END reference settlement vehicles

// works/first_dawn/installation.js
var LEGACY_INSTALL_READY = 284;
// Landing pads on the settlement ground (assets/runtime/pad-marks-*.js). Landed masses are assumed,
// as for the wheel marks: the TR-Q family 18 t, H-01 20 t, CRADLE with its cargo 300 t.
const LANDING_SITES = {
  power: [-1422, 3160],
  assembly: [-1360, 3170],
  crew: [-1360, 3442],
  cargo: [-1362, 3486],
};
const LANDER_PADS = { radius: 0.9, mass: 18e3, stop: 0.6 };
const FERRY_MASS = 20e3;
// The four engine pods of CRADLE, from its middle.
const CARGO_PODS = [-18, 18].flatMap((x) => [-23, 23].map((z) => [x, z]));
// Weights of CRADLE as it comes down, kg, with their middles in metres from the middle of its deck.
// The total is the 300 t of the pads. How it divides is assumed: a habitat of 8 x 24 m with its
// fittings 80 t, REC-01 25 t, H2O-01 empty 5 t, PORTER 30 t, the platform with propellant 80 t.
const CARGO_SLOTS = [
  [0, 10.9, -7],
  [10.0, 10.9, -7],
  [0, 6.16, 10],
  [9.6, 6.9, 10],
];
const CARGO_WEIGHTS = [
  ...[80e3, 80e3, 25e3, 5e3].map((mass, i) => ({ mass, x: CARGO_SLOTS[i][0], z: CARGO_SLOTS[i][2] })),
  { mass: 30e3, x: 0, z: -7 },
  { mass: 80e3, x: 0, z: 0 },
];
// Share of each engine, 1 = a quarter of the thrust. The four forces carry the weight and leave
// no moment about the centre of mass; of all such sets this one differs least from equal thrust.
const CARGO_BALANCE = (() => {
  const total = CARGO_WEIGHTS.reduce((sum, { mass }) => sum + mass, 0),
    middle = (axis) => CARGO_WEIGHTS.reduce((sum, w) => sum + w.mass * w[axis], 0) / total,
    [x, z] = [middle("x"), middle("z")];
  return { x, z, share: (px, pz) => 1 + x / px + z / pz };
})();
const CARGO_SHARES = CARGO_PODS.map(([x, z]) => CARGO_BALANCE.share(x, z));
const landerSink = () =>
  globalThis.BTKPadMarks?.padSinkage(LANDER_PADS.mass, 4, LANDER_PADS.radius, LANDER_PADS.stop) ??
  0;
function createPadSite(surface, surveyor, tier) {
  if (!globalThis.BTKPadMarks) return null;
  const place = ([x, z], feet) => feet.map(([i, k]) => [x + i, z + k]),
    gear = [
      [4.243, 4.243],
      [-4.243, 4.243],
      [-4.243, -4.243],
      [4.243, -4.243],
    ],
    lander = (at) => ({ ...LANDER_PADS, feet: place(at, gear) }),
    [x, y, z] = TERRAIN_SUN;
  // The jets and their heat (assets/runtime/ground-heat-*.js): the craft that land on engines, and
  // TR-Q1, whose melted ground has long been ice again. The pads take over this ground afterwards.
  const heated = ["surveyor", "power", "assembly", "crew"],
    kit = { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector2, Vector3, Vector4 },
    heat = globalThis.BTKGroundHeat?.create(kit, surface.ground.mesh.material, {
      sites: [
        { x: surveyor.site.x, z: surveyor.site.z },
        ...["power", "assembly", "crew"].map((name) => ({
          x: LANDING_SITES[name][0],
          z: LANDING_SITES[name][1],
          bells: name === "crew" ? 4 : 5,
        })),
        ...CARGO_PODS.map(([x, z]) => ({
          x: LANDING_SITES.cargo[0] + x,
          z: LANDING_SITES.cargo[1] + z,
          bells: 1,
        })),
      ],
      crust: [0.65, 0.69, 0.755],
      water: [0.45, 0.54, 0.64],
      tier,
    });
  const marks = BTKPadMarks.create(kit, {
    ground: surface.ground,
    material: heat?.material,
    tier,
    sun: new Vector3(x, y, z).normalize(),
    tone: new Vector3(0.875, 0.862, 0.846), // as the wheel marks: dusty snow darkens, not blue
    crafts: {
      surveyor: lander([surveyor.site.x, surveyor.site.z]),
      power: lander(LANDING_SITES.power),
      assembly: lander(LANDING_SITES.assembly),
      parked: lander([-1430, 3284]), // TR-Q4 back on its pads beside the recovery module
      crew: { ...lander(LANDING_SITES.crew), mass: FERRY_MASS },
      cargo: {
        radius: 2.13,
        mass: 300e3,
        feet: place(LANDING_SITES.cargo, [
          [-22.2, -20.6],
          [-22.2, 20.6],
          [22.2, -20.6],
          [22.2, 20.6],
        ]),
      },
      // Half of an 80 t load each while a module hangs over the side.
      outriggers: {
        radius: 1.54,
        mass: 80e3,
        feet: place(LANDING_SITES.cargo, [
          [-41.66, -31.59],
          [-41.71, 40.23],
        ]),
      },
    },
  });
  heat?.cover(surface.ground);
  marks.press("surveyor", 1);
  heat?.set(0, { swept: 1, melted: 1, ice: 1 });
  surface.ground.mesh.userData.padGround = marks.mesh;
  return {
    ...marks,
    heat(name, state) {
      // Each engine of CRADLE warms the ground by its share of the thrust.
      if (name === "cargo")
        CARGO_SHARES.forEach((share, i) =>
          heat?.set(heated.length + i, { ...state, melted: state.melted * share }),
        );
      else heat?.set(heated.indexOf(name), state);
    },
  };
}
// Wheel marks of the settlement vehicles, or null when the shared script did not load.
function createTrackSite(tier, heightAt) {
  const [x, y, z] = TERRAIN_SUN;
  return (
    globalThis.BTKWheelTracks?.createSite(
      { BufferGeometry, BufferAttribute, Mesh, ShaderMaterial },
      { sun: new Vector3(x, y, z).normalize(), tier, heightAt },
    ) ?? null
  );
}
function validInstallation(s) {
  return (
    [1, 2].includes(s?.version) &&
    typeof s.existing === "boolean" &&
    [s.elapsed, s.clockOffset].every((v) => Number.isFinite(v) && v >= 0 && v < 1e8) &&
    s.clockOffset <= s.elapsed
  );
}

// Until the first supply ship approaches, a new site has no surface hardware.
function stageInstallation(create, habitat, saved, inherited, elapsed) {
  if (
    inherited ||
    saved?.existing ||
    saved?.clockOffset ||
    Math.max(elapsed, saved?.elapsed || 0) >= 132
  )
    return create();
  let active,
    model = habitat.model,
    clock = Math.max(elapsed, saved?.elapsed || 0),
    recordedClock = clock;
  const hidden = { visible: false };
  habitat.group.visible = false;
  function prepare() {
    if (!active) {
      active = create();
      active.update(clock, model);
    }
    return active;
  }
  return {
    get root() {
      return active?.root ?? hidden;
    },
    get crewLanded() {
      return active?.crewLanded ?? false;
    },
    get crewAccessReady() {
      return active?.crewAccessReady ?? false;
    },
    get serviceMoving() {
      return active?.serviceMoving ?? false;
    },
    get serviceCutTime() {
      return active?.serviceCutTime ?? Infinity;
    },
    editStep(dt) {
      return active?.editStep(dt) ?? dt;
    },
    get cutVeil() {
      return active?.cutVeil ?? 0;
    },
    get omitted() {
      return active?.omitted ?? 0;
    },
    get caption() {
      return active?.caption ?? "";
    },
    get captionEn() {
      return active?.captionEn ?? "";
    },
    update(time, currentModel) {
      clock = Math.max(0, time);
      recordedClock = Math.max(clock, recordedClock);
      model = currentModel;
      if (active) active.update(time, model);
      else if (clock >= 132) prepare();
    },
    frame(camera) {
      active?.frame(camera);
    },
    physicsTime(time, origin) {
      return active?.physicsTime(time, origin) ?? 0;
    },
    departureAt() {
      return active?.departureAt() ?? Infinity;
    },
    save() {
      const saved = active?.save();
      return saved
        ? { ...saved, elapsed: Math.max(saved.elapsed, recordedClock) }
        : { version: 2, existing: false, elapsed: recordedClock, clockOffset: 0 };
    },
    snapshot() {
      return prepare().snapshot();
    },
  };
}

// Measure the actual support footprints once, before the delivery sequence.
// These are elevation checks on the local height field, not soil load tests.
function checkBasinSite(plan, loads, heightAt, tier) {
  if (!plan) return null;
  const { x, z } = loads[2].target;
  const base = heightAt(x, z);
  const east = heightAt(x + 2, z),
    west = heightAt(x - 2, z);
  const north = heightAt(x, z - 2),
    south = heightAt(x, z + 2);
  const grade = (Math.atan(Math.hypot(east - west, north - south) / 4) * 180) / Math.PI;
  const localRelief =
    Math.max(east, west, north, south, base) - Math.min(east, west, north, south, base);
  let siteReading, siteEn;
  if (plan.site === "grade") {
    siteReading = `회수 설비 부지 · 경사 ${grade.toFixed(1)}°`;
    siteEn = `Recovery plant site · slope ${grade.toFixed(1)}°`;
  }
  else if (plan.site === "shade") {
    const sun = terrainSunVisibility(heightAt, x, base, z, tier);
    siteReading = `회수 설비 부지 · ${sun >= 0.5 ? "직사광 도달" : "지형에 의한 그늘"}`;
    siteEn = `Recovery plant site · ${sun >= 0.5 ? "in direct sunlight" : "shaded by the terrain"}`;
  } else if (plan.site === "seam") {
    const step = Math.max(
      Math.abs(east - base),
      Math.abs(west - base),
      Math.abs(north - base),
      Math.abs(south - base),
    );
    siteReading = `회수 설비 부지 · 2 m 구간 최대 단차 ${step.toFixed(2)} m`;
    siteEn = `Recovery plant site · largest step within 2 m: ${step.toFixed(2)} m`;
  } else if (plan.site === "pad") {
    const levels = [-4, 4].flatMap((i) => [-3, 3].map((j) => heightAt(x + i, z + j)));
    const range = (Math.max(...levels) - Math.min(...levels)).toFixed(2);
    siteReading = `회수 설비 부지 · 높이 차 ${range} m`;
    siteEn = `Recovery plant site · height difference ${range} m`;
  } else {
    siteReading = `부지 재측량 · 경사 ${grade.toFixed(1)}° · 높이 차 ${localRelief.toFixed(2)} m`;
    siteEn = `Site surveyed again · slope ${grade.toFixed(1)}° · height difference ${localRelief.toFixed(2)} m`;
  }

  let delta = 0;
  for (const { target } of loads.slice(0, 2)) {
    const pile = (i, j) => heightAt(target.x + i * 4.62, target.z + j * 9);
    for (const side of [-1, 1]) {
      if (plan.foundation !== "across")
        delta = Math.max(delta, Math.abs(pile(side, 1) - pile(side, -1)));
      if (plan.foundation !== "along")
        delta = Math.max(delta, Math.abs(pile(1, side) - pile(-1, side)));
    }
  }
  const axis = { along: "종단", across: "횡단", cross: "교차" }[plan.foundation];
  const axisEn = { along: "lengthwise", across: "crosswise", cross: "both ways" }[plan.foundation];
  return {
    siteReading,
    siteEn,
    foundationReading: `거주 모듈 기초 ${axis} 측량 · 최대 높이 차 ${delta.toFixed(2)} m`,
    foundationEn: `Habitat foundation surveyed ${axisEn} · largest height difference ${delta.toFixed(2)} m`,
  };
}

// Phones and tablets leave out the dust thrown off the carrier's wheels. Same test as
// isPhoneOrTablet in planet-engine.js; the quality tier cannot pick them out.
function isPhoneOrTablet(device = navigator, viewport = globalThis) {
  if (!(device.maxTouchPoints > 0)) return false;
  const agent = device.userAgent || "";
  if (/Android|iPhone|iPad|iPod/i.test(agent)) return true;
  if (!viewport.matchMedia("(pointer: coarse)").matches) return false;
  // A touch-only exhibition PC (?venue=1) is still a venue display; an iPad is not.
  return !viewport.TIVenue || /Macintosh/i.test(agent);
}

function createInstallation(
  T,
  {
    scene,
    habitat,
    surveyor,
    heightAt,
    pads = null,
    dustAt = () => new T.Color(0xaaa49b),
    tier,
    saved = null,
    inherited = false,
    elapsed = 0,
    crewService = true,
  },
) {
  const CARGO_ENTRY = 162,
    CARGO_TOUCHDOWN = 190;
  const CONTACT = 14.5,
    STAIRS = 17.5,
    HATCH = 21,
    OPEN = 24;
  const CREW_SHOT = 2.5;
  const CARRIER_RELEASE = 194;
  const CARRY_HEIGHT = 4.22;
  const COMMISSIONING_START = 64;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const ease = (x) => {
    const p = clamp(x);
    return p * p * p * (p * (p * 6 - 15) + 10);
  };
  const phase = (t, a, b) => ease((t - a) / (b - a));
  const heatTaken = globalThis.BTKGroundHeat?.descent(
    (t) => ({ y: 110 * ease(1 - t / CONTACT) }),
    CONTACT,
  );
  const cargoHeat = globalThis.BTKGroundHeat?.descent(
    (t) => ({ y: 240 * ease(1 - t / (CARGO_TOUCHDOWN - CARGO_ENTRY)) }),
    CARGO_TOUCHDOWN - CARGO_ENTRY,
  );
  // Ground under a lander `elapsed` s after the start of its descent, its hull `rise` m up.
  function heatGround(p, elapsed, rise) {
    pads?.heat(p.mark, {
      swept: elapsed < 0 ? 0 : 1 - T.MathUtils.smoothstep(rise, 0.4, 14),
      melted: elapsed < 0 ? 0 : (heatTaken?.(elapsed) ?? 0),
      ice: globalThis.BTKGroundHeat?.frozen(elapsed - CONTACT) ?? 0,
      rise,
    });
  }
  const existing = validInstallation(saved) ? saved.existing : inherited;
  let clockOffset = validInstallation(saved)
    ? saved.clockOffset + (inherited && elapsed === 0 ? saved.elapsed - saved.clockOffset : 0)
    : 0;
  let clock = validInstallation(saved) ? saved.elapsed : 0,
    recordedClock = clock,
    ready = false,
    crewAt = null,
    crewLanded = existing,
    hatchOpen = 0,
    caption = "",
    captionEn = "",
    stage = "survey";
  const checks = { power: existing, seal: existing, ventilation: existing };
  const parts = habitat.installationParts;
  const plan = existing ? null : habitat.model.testPlan;
  const siteChecks = checkBasinSite(plan, parts.payloads, heightAt, tier);
  const root = new T.Group();
  root.name = "uncrewed-installation-mission";
  scene.add(root);
  const metal = new T.MeshStandardMaterial({
    color: 0x7b858a,
    metalness: 0.48,
    roughness: 0.67,
  });
  const dark = new T.MeshStandardMaterial({
    color: 0x202a30,
    metalness: 0.3,
    roughness: 0.82,
  });
  const panels = new T.MeshStandardMaterial({
    color: 0x1e303d,
    metalness: 0.12,
    roughness: 0.54,
  });
  const mark = new T.MeshStandardMaterial({
    color: 0xa89d78,
    metalness: 0.25,
    roughness: 0.8,
  });
  const segments = { high: 16, mid: 10, low: 6 }[tier];
  const matrix = new T.Matrix4();
  function box(parent, w, h, d, x, y, z, mat = metal, geometry = null) {
    const m = new T.Mesh(geometry ?? new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = tier !== "low" || w * d >= 80;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function repeated(parent, geometry, positions, material = metal) {
    const m = new T.InstancedMesh(geometry, material, positions.length);
    for (let i = 0; i < positions.length; i++) {
      matrix.makeTranslation(...positions[i]);
      m.setMatrixAt(i, matrix);
    }
    m.castShadow = tier !== "low";
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const powerIndicator = new T.MeshStandardMaterial({
    color: 0x48514f,
    emissive: 0xadceac,
    emissiveIntensity: existing ? 0.9 : 0,
    roughness: 0.62,
  });
  const units = createSettlementUnits(tier, { powerIndicator });
  // The crew ferry shares the articulated gear with the surveyors.
  function probe(registration, role, mark, [x, z] = LANDING_SITES[mark]) {
    const name = registration + " / " + role;
    const outlets = registration === "H-01" ? FERRY_DESCENT_OUTLETS : SURVEY_DESCENT_OUTLETS;
    const ground = standingHeight(heightAt, outlets, x, z);
    const placeholder = new T.Group();
    placeholder.name = name;
    placeholder.visible = false;
    const result = { group: placeholder, mark, x, z, ground, ramp: null, rig: null, prepare };
    function prepare() {
      if (result.group !== placeholder) return;
      const unit =
        registration === "H-01"
          ? units.ferry()
          : units.lander({
              id: registration,
              bay: registration === "TR-Q3" ? "power" : "assembly",
            });
      const g = unit.group,
        { bay, ramp } = unit,
        dock = unit.dock ?? surveyor.site.dock;
      const sink = pads?.sink[mark] ?? 0;
      const rig = createLandingRig(unit, dock, {
        x,
        z,
        ground,
        heightAt,
        sink,
        mass: registration === "H-01" ? FERRY_MASS : LANDER_PADS.mass,
      });
      g.position.set(x, ground, z);
      rig.stand(rig.gear.at(Infinity));
      g.name = name;
      root.add(g);
      if (registration === "TR-Q4") result.mobility = createQ4Mobility(units, g, rig, sink);
      if (bay && !existing) bay.pose(0);
      const run = dock.hatchZ - dock.entryZ;
      const toeHeight = Math.max(
        ...[-dock.halfWidth, 0, dock.halfWidth].map((offset) =>
          heightAt(x + offset, z + dock.entryZ),
        ),
      );
      // Two rigid wheel tracks share the last deck plate's upper edge. Each
      // reaches its own elevation on the cross-slope at the unloading site.
      const toeTracks = [];
      if (bay) {
        const headZ = dock.entryZ + 0.12,
          span = 2.1;
        const mainAngle = Math.atan2(toeHeight - ground - dock.floorY, run);
        for (const lane of [-0.65, 0.65]) {
          const headY = rig.rampHeight(lane, headZ, mainAngle, run, 0);
          const tipY = heightAt(x + lane, z + headZ - span) - ground + 0.005;
          const length = Math.hypot(span, tipY - headY);
          const pivot = new T.Group();
          pivot.name = "wheel-lane-toe-track";
          pivot.position.set(lane, headY, headZ);
          pivot.visible = false;
          g.add(pivot);
          const plate = box(pivot, 0.8, 0.07, length, 0, 0, 0, metal);
          plate.geometry.translate(0, -0.035, -length / 2);
          toeTracks.push({
            pivot,
            plate,
            length,
            headZ,
            headY,
            span,
            tipY,
            angle: Math.atan2(tipY - headY, span),
            mainAngle,
          });
        }
      }
      finishPlainParts(g, true);
      Object.assign(result, {
        group: g,
        ramp: ramp.pivot ?? ramp,
        rig,
        bay,
        toeTracks,
        run,
        toeHeight,
        floorY: dock.floorY,
        poseStairs: unit.poseStairs,
      });
    }
    return result;
  }
  const b = probe("TR-Q3", "POWER", "power"),
    c = probe("TR-Q4", "ASSEMBLY", "assembly");
  const crew = probe("H-01", "CREW TRANSFER", "crew");
  let maintenance = null,
    serviceTime = null;
  function poseMaintenance(time) {
    serviceTime = crewService ? time : null;
    if (serviceTime !== null && serviceTime >= MAINTENANCE_SHOT.begin && !maintenance) {
      maintenance = createHabitatMaintenance(units, habitat, heightAt, tier);
      finishPlainParts(habitat.group, true);
    }
    maintenance?.update(serviceTime);
  }
  const cargo = new T.Group();
  cargo.name = "X01-cargo-descent-platform";
  root.add(cargo);
  // The six bearing plates and the port-side handoff sit on the alluvial terrace.
  const [cx, cz] = LANDING_SITES.cargo,
    // Include the departing cab and suspension under the aft lip of the deck.
    cy =
      0.18 +
      Math.max(
        ...[-11, 0, 11].flatMap((x) => [-19, 0, 19, 38].map((z) => heightAt(cx + x, cz + z))),
      );
  const supportBoxes = new Map();
  function supportBox(parent, w, h, d, x, y, z, material) {
    const key = [w, h, d].join("/");
    if (!supportBoxes.has(key)) supportBoxes.set(key, new T.BoxGeometry(w, h, d));
    return box(parent, w, h, d, x, y, z, material, supportBoxes.get(key));
  }
  const cargoContact = settlementFinish(metal, tier, 0.024);
  // The underside of a pad sits on the local load-bearing plane. Sample the
  // whole perimeter so the bearing plate does not cut a neighboring triangle.
  const bearingNormal = new T.Vector3(),
    bearingUp = new T.Vector3(0, 1, 0);
  const platePose = new T.Group();
  function seatPlate(x, z, radius) {
    const h = heightAt(x, z);
    const dx = (heightAt(x + radius, z) - heightAt(x - radius, z)) / (2 * radius);
    const dz = (heightAt(x, z + radius) - heightAt(x, z - radius)) / (2 * radius);
    bearingNormal.set(-dx, 1, -dz).normalize();
    platePose.quaternion.setFromUnitVectors(bearingUp, bearingNormal);
    let intercept = h;
    for (let i = 0; i < 16; i++) {
      const a = (2 * Math.PI * i) / 16;
      const ox = radius * Math.cos(a),
        oz = radius * Math.sin(a);
      intercept = Math.max(intercept, heightAt(x + ox, z + oz) - dx * ox - dz * oz);
    }
    platePose.position.set(x - cx, intercept - cy, z - cz);
    platePose.updateMatrix();
    return platePose.position.y;
  }
  const feet = [-22.2, 22.2].flatMap((x) =>
    [-20.6, 20.6].map((z) => {
      seatPlate(cx + x, cz + z, 2.13);
      platePose.position.y -= pads?.sink.cargo ?? 0;
      platePose.updateMatrix();
      return platePose.matrix.clone();
    }),
  );
  const cradle = units.cradle({ feet }),
    { gantry, hook, craneHeight } = cradle;
  cargo.add(cradle.group);
  // Four powered descent pods are integrated into the load-bearing frame.
  // The exhaust follows the authored descent interval; it is not a fluid solver.
  const descentPods = CARGO_PODS;
  const nozzleExitY = 0.78;
  // Scene-scale approximation: a narrow exhaust sheet carries turbulent
  // density downward. Suspended dust is a separate response to ground contact.
  const fogUniforms = () => ({
    fogColor: { value: new T.Color(0xffffff) },
    fogDensity: { value: 0.00025 },
    fogNear: { value: 1 },
    fogFar: { value: 2000 },
  });
  const noiseGLSL = `
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
  `;
  const plumeVertex = `
    varying vec2 vUv;
    varying float vLength;
    varying float vSeed;
    varying float vShare;
    #include <common>
    #include <fog_pars_vertex>
    void main() {
      vUv = uv;
      vLength = instanceMatrix[1].y;
      vSeed = instanceColor.r;
      vShare = instanceColor.g;
      float along = 1.0 - uv.y;
      // Keep the sheet vertical and its upper edge fixed to the nozzle.
      vec2 horizontal = vec2(modelViewMatrix[0].x, modelViewMatrix[2].x);
      horizontal /= max(0.001, length(horizontal));
      vec3 p = vec3(horizontal.x * position.x, -along * vLength, horizontal.y * position.x);
      vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz + p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `;
  const plumeFragment = `
    varying vec2 vUv;
    uniform vec3 uColor;
    uniform vec3 uCore;
    uniform float uClock;
    uniform float uFreeLength;
    varying float vLength;
    varying float vSeed;
    varying float vShare;
    uniform float uStrength;
    #include <common>
    #include <fog_pars_fragment>
    ${noiseGLSL}
    void main() {
      float strength = uStrength * vShare;
      float along = 1.0 - vUv.y;
      float depth = along * vLength;
      float scroll = depth * 0.54 - uClock * (4.1 + 0.0565 * vSeed);
      float eddy = noise(vec2(scroll * 0.43, vSeed + 1.7));
      float spread = smoothstep(0.1, 8.0, depth);
      float centre = (eddy - 0.5) * 0.28 * spread;
      float x = vUv.x * 2.0 - 1.0 - centre;
      // The projected chord thins as the jet expands. Only mixed outer gas
      // develops shear. The luminous stream remains connected to the bell.
      float width = mix(0.30, 0.79, spread) * (1.0 + (eddy - 0.5) * 0.34 * spread);
      float radius = abs(x) / width;
      float chord = max(0.0, 1.0 - radius * radius);
      float cloud = noise(vec2(x * 6.0 + vSeed * 2.1, scroll));
      #ifdef FINE_FLOW
        cloud = mix(cloud, noise(vec2(x * 13.0 - vSeed, scroll * 1.91)), 0.26);
      #endif
      float hot = exp(-radius * radius * 4.2 - depth / (0.62 + 1.42 * strength));
      float rim = exp(-depth*6.0);
      hot = min(1.0, hot + rim*0.64);
      float mixing = mix(1.0, 0.4 + cloud, spread * (1.0 - hot));
      float fade = 1.0 - smoothstep(0.30, 1.0, depth / (4.0 + (uFreeLength - 4.0) * vShare));
      float alpha = strength * fade * chord * (0.36 * mixing * 0.30 / width + 0.68 * hot);
      gl_FragColor = vec4(mix(uColor, uCore, hot), alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `;
  const exhaustShape = new T.PlaneGeometry(8, 1);
  const exhaustMaterial = new T.ShaderMaterial({
    name: "cargo-descent-exhaust",
    defines: tier === "low" ? {} : { FINE_FLOW: 1 },
    uniforms: {
      ...fogUniforms(),
      uColor: { value: new T.Color(0x9eafbb) },
      uCore: { value: new T.Color(0xffe7c7) },
      uClock: { value: 0 },
      uFreeLength: { value: 1 },
      uStrength: { value: 0 },
    },
    vertexShader: plumeVertex,
    fragmentShader: plumeFragment,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    fog: true,
  });
  const exhaust = new T.InstancedMesh(exhaustShape, exhaustMaterial, descentPods.length);
  exhaust.name = "cargo-descent-plumes";
  exhaust.frustumCulled = false;
  exhaust.visible = false;
  for (let i = 0; i < descentPods.length; i++)
    exhaust.setColorAt(i, new T.Color().setRGB(i * 2.83, CARGO_SHARES[i], 0));
  cargo.add(exhaust);
  // One draw for all four recessed emitters. Above the cargo deck only the
  // gas can be seen. Looking up, the bell occludes the warm chamber edge.
  const lipFace = new T.PlaneGeometry(1.22, 1.22);
  lipFace.rotateX(Math.PI / 2);
  const lipMaterial = new T.ShaderMaterial({
    name: "cargo-chamber-light",
    uniforms: { ...fogUniforms(), uStrength: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying float vShare;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vShare = instanceColor.r;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vShare;
      uniform float uStrength;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 q = vUv * 2.0 - 1.0;
        float r2 = dot(q, q);
        float hot = exp(-3.9 * r2);
        float alpha = uStrength * vShare * (1.0 - smoothstep(0.56, 0.98, r2));
        gl_FragColor = vec4(mix(vec3(.34,.22,.13), vec3(.98,.88,.73), hot), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const chamberLight = new T.InstancedMesh(lipFace, lipMaterial, descentPods.length);
  chamberLight.name = "cargo-descent-chambers";
  descentPods.forEach(([x, z], i) => {
    chamberLight.setMatrixAt(i, matrix.makeTranslation(x, cradle.chamberY, z));
    chamberLight.setColorAt(i, new T.Color().setRGB(CARGO_SHARES[i], 0, 0));
  });
  chamberLight.visible = false;
  cargo.add(chamberLight);
  const dustPerPod = { high: 15, mid: 10, low: 6 }[tier];
  const dustMaterial = new T.ShaderMaterial({
    name: "cargo-descent-surface-wash",
    uniforms: { ...fogUniforms(), uColor: { value: dustAt(cx, cz) } },
    vertexShader: `
      varying vec2 vUv;
      varying float vOpacity;
      varying float vSeed;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vOpacity = instanceColor.r;
        vSeed = instanceColor.g;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        if (instanceColor.b > .5) {
          // The bed of entrained fines spreads along the local terrain facet.
          vec3 radial = instanceMatrix[2].xyz;
          vec3 across = vec3(-radial.z,0.,radial.x);
          vec3 sheet = instanceMatrix[0].x * (position.x * across + .78 * position.y * radial);
          mvPosition += modelViewMatrix * vec4(sheet,0.);
        } else {
          mvPosition.xy += position.xy * vec2(instanceMatrix[0].x, instanceMatrix[1].y);
        }
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vOpacity;
      varying float vSeed;
      uniform vec3 uColor;
      #include <common>
      #include <fog_pars_fragment>
      ${noiseGLSL}
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float shape = length(p) + (noise(p * 2.4 + vSeed * 7.0) - 0.5) * 0.32;
        float coverage = 1.0 - smoothstep(0.13, 0.96, shape);
        gl_FragColor = vec4(uColor, coverage * coverage * vOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    fog: true,
  });
  const dust = new T.InstancedMesh(
    new T.PlaneGeometry(2, 2),
    dustMaterial,
    descentPods.length * dustPerPod,
  );
  dust.name = "cargo-descent-ground-dust";
  dust.frustumCulled = false;
  dust.visible = false;
  root.add(dust);
  const dustColor = new T.Color();
  const dustParticles = descentPods.flatMap(([x, z], pod) =>
    Array.from({ length: dustPerPod }, (_, i) => {
      const seed = ((i * 37 + pod * 53 + 17) % 137) / 137;
      const direction = Math.atan2(z, x) + (seed - 0.5) * 3.4;
      return {
        x: Math.cos(direction),
        z: Math.sin(direction),
        seed,
        offset: i / dustPerPod,
        speed: 0.75 + 0.5 * seed,
      };
    }),
  );
  const dustOpacity = { high: 0.37, mid: 0.46, low: 0.61 }[tier];
  function updateDust(pod, state, time) {
    const start = pod * dustPerPod;
    for (let i = start; i < start + dustPerPod; i++) {
      const p = dustParticles[i];
      const afterClosure = Math.max(0, time - (CARGO_TOUCHDOWN - CARGO_ENTRY + 1.4));
      const progress = (time - afterClosure) * 0.51 + p.offset;
      const age = Math.min(1, progress - Math.floor(progress) + afterClosure * 0.51);
      const distance = age * state.washRadius * p.speed;
      const x = state.worldX + p.x * distance;
      const z = state.worldZ + p.z * distance;
      const sheet = (i - start) % 3 !== 0;
      const width = 2.2 + 7.4 * age;
      const height = 0.38 + 0.9 * age;
      const ground = heightAt(x, z);
      const y = ground + (sheet ? 0.11 + 0.08 * age : height * (0.44 + 0.14 * age));
      const opacity =
        dustOpacity * state.washStrength * phase(age, 0, 0.14) * (1 - phase(age, 0.35, 1));
      matrix.makeScale(width, height, 1);
      if (sheet) {
        matrix.elements[8] = p.x;
        matrix.elements[9] = (heightAt(x + p.x * 2, z + p.z * 2) - ground) / 2;
        matrix.elements[10] = p.z;
      }
      matrix.setPosition(x, y, z);
      dust.setMatrixAt(i, matrix);
      dustColor.setRGB(opacity, p.seed, sheet ? 1 : 0);
      dust.setColorAt(i, dustColor);
    }
  }
  const propulsion = {
    clock: 0,
    verticalAcceleration: 0,
    throttle: 0,
    pods: descentPods.map(([x, z], index) => ({
      index,
      share: CARGO_SHARES[index],
      x,
      z,
      worldX: 0,
      worldZ: 0,
      groundHeight: 0,
      clearance: 0,
      strength: 0,
      length: 0,
      washStrength: 0,
      washRadius: 0,
    })),
  };
  let propulsionGroundFall = NaN;
  function updatePropulsion(t, fall) {
    // d²[240 * (1 - smootherstep(u))]/dt², in authored scene units.
    // The dimensionless support budget is an artistic throttle approximation;
    // it does not infer vehicle mass, fuel flow, or an atmospheric solution.
    const descentTime = CARGO_TOUCHDOWN - CARGO_ENTRY;
    const u = clamp((t - CARGO_ENTRY) / descentTime);
    const acceleration = (-240 / (descentTime * descentTime)) * 60 * u * (1 - u) * (1 - 2 * u);
    const support = clamp(0.64 + 0.17 * acceleration);
    const ignition = phase(t, 162, 163.4);
    const shutdown = 1 - phase(t, CARGO_TOUCHDOWN, CARGO_TOUCHDOWN + 1.4);
    const aftermath = 1 - phase(t, CARGO_TOUCHDOWN, CARGO_TOUCHDOWN + 3);
    const throttle = support * ignition * shutdown;
    propulsion.clock = t;
    propulsion.verticalAcceleration = acceleration;
    propulsion.throttle = throttle;
    chamberLight.visible = throttle > 0.001;
    lipMaterial.uniforms.uStrength.value = throttle;
    if (fall !== propulsionGroundFall) {
      for (let i = 0; i < propulsion.pods.length; i++) {
        const state = propulsion.pods[i];
        state.worldX = cargo.position.x + state.x;
        state.worldZ = cargo.position.z + state.z;
        state.groundHeight = heightAt(state.worldX, state.worldZ);
        state.clearance = Math.max(0, cargo.position.y + nozzleExitY - state.groundHeight);
      }
      propulsionGroundFall = fall;
    }
    dust.visible = false;
    const nominalLength = 4 + 17 * support;
    exhaust.visible = throttle > 0.001;
    if (exhaust.visible) {
      const uniforms = exhaustMaterial.uniforms;
      uniforms.uClock.value = t - CARGO_ENTRY;
      uniforms.uStrength.value = throttle;
      uniforms.uFreeLength.value = nominalLength;
    }
    for (let i = 0; i < propulsion.pods.length; i++) {
      const state = propulsion.pods[i];
      const reach = 4 + 17 * support * state.share,
        length = Math.min(reach, Math.max(0, state.clearance - 0.18));
      state.strength = throttle * state.share;
      state.length = length * phase(throttle, 0, 0.12);
      if (exhaust.visible) {
        matrix.makeScale(1, state.length, 1);
        matrix.setPosition(state.x, nozzleExitY, state.z);
        exhaust.setMatrixAt(i, matrix);
      }

      // Dust only lifts where the jet approaches the ground. It outlasts
      // the nozzle briefly and keeps dispersing after the platform stops.
      const contact = 1 - phase(state.clearance, 0.54 * reach, reach + 2);
      state.washStrength = support * state.share * ignition * aftermath * contact;
      // The momentum of a jet spreads over an area, so its radius grows with the root of the thrust.
      state.washRadius =
        Math.sqrt(state.share) *
        (3 + 12 * contact + 3 * phase(t, CARGO_TOUCHDOWN, CARGO_TOUCHDOWN + 3));
      if (state.washStrength > 0.001) dust.visible = true;
    }
    if (exhaust.visible) exhaust.instanceMatrix.needsUpdate = true;
    if (dust.visible) {
      for (let i = 0; i < propulsion.pods.length; i++)
        updateDust(i, propulsion.pods[i], t - CARGO_ENTRY);
      dust.instanceMatrix.needsUpdate = true;
      dust.instanceColor.needsUpdate = true;
    }
  }
  // Telescoping ground outriggers support the temporary port-side cantilever.
  const outriggerPads = cradle.outriggers.map(({ end }) => ({
    y: seatPlate(cx + end.x, cz + end.z, 1.54) - (pads?.sink.outriggers ?? 0),
    quaternion: platePose.quaternion.clone(),
  }));
  // Short chord chains show slack only after another support takes the load.
  const cableAxis = new T.Vector3(0, 1, 0),
    cableDirection = new T.Vector3();
  function suspension(parent, width) {
    const group = new T.Group();
    parent.add(group);
    const pieces = Array.from({ length: tier === "low" ? 2 : 3 }, () =>
      supportBox(group, width, 1, width, 0, 0, 0, dark),
    );
    return { group, pieces, slack: 0 };
  }
  function shapeSuspension(line, x, top, bottom, z, slack, bottomOffset = 0) {
    line.slack = slack;
    const count = line.pieces.length;
    for (let i = 0; i < count; i++) {
      const u = i / count,
        v = (i + 1) / count;
      const ax = x + bottomOffset * u + slack * 4 * u * (1 - u),
        bx = x + bottomOffset * v + slack * 4 * v * (1 - v),
        ay = top + (bottom - top) * u,
        by = top + (bottom - top) * v;
      const piece = line.pieces[i];
      piece.position.set((ax + bx) / 2, (ay + by) / 2, z);
      cableDirection.set(bx - ax, by - ay, 0);
      const length = cableDirection.length();
      piece.scale.y = Math.max(0.0001, length);
      if (length > 0.0001)
        piece.quaternion.setFromUnitVectors(cableAxis, cableDirection.multiplyScalar(1 / length));
    }
  }
  const hoist = suspension(gantry, 0.16);
  function setHoist(bottom, z, slack = 0) {
    cradle.poseCrane(z);
    shapeSuspension(hoist, 0, craneHeight - 1.05, Math.min(craneHeight - 1.08, bottom), z, slack);
    hook.position.set(0, bottom - 0.18, z);
  }
  const stowLines = [],
    GIRDER = 4.9;
  for (const x of [-5.5, 5.5])
    for (const z of [-19.8, 5.8]) stowLines.push(supportBox(cargo, 0.07, 1, 0.07, x, 3, z, dark));
  const porter = units.porter(),
    { group: carrier, chassis, cab, wheels, wheelRadius } = porter;
  carrier.name = "heavy-module-transporter";
  root.add(carrier);
  const saddleShoes = [];
  // Only the four load-bearing shoes change finish as the load transfers.
  // The shared motor and hub material must stay neutral.
  const shoeFinish = cargoContact.clone();
  const shoeDatum = new T.Color(0xb88e57);
  const saddleFace = settlementSurfaceUV(
    new T.BoxGeometry(1, 0.44, 1.31),
    "bearing",
    tier,
    "upper",
  );
  for (const side of [-1, 1]) {
    for (const station of [-8, 8]) {
      const shoe = box(carrier, 1, 0.44, 1.31, side * 5.62, 4.2, station, shoeFinish, saddleFace);
      saddleShoes.push({ shoe, side, station });
    }
  }
  // Height of the crossheads: portalBase + portalTravel * portalLift.
  const portalBase = 5.04,
    portalTravel = 11.56;
  let portalLift = 0.03;
  const slings = porter.rails.flatMap(() =>
    [0, 1].map(() => {
      const sling = suspension(carrier, 0.09);
      sling.group.name = "porter-suspension";
      return sling;
    }),
  );
  const contactCentres = new Float64Array(8);
  // Include the raised lug corners, which project just beyond the nominal radius.
  const trackGround = createCarrierGround(heightAt, 2.846, 0.852);
  let contactX, contactZ, contactYaw, supportHeight;
  // The frame and the work portals stay level; eight legs reach the ground.
  // B's folded package fits the existing rover bay. Deployed arrays stay attached.
  const power = new T.Group();
  power.name = "deployable-power-and-relay";
  root.add(power);
  box(power, 1.2, 0.7, 2, 0, 0.5, 0, dark);
  box(power, 1, 0.15, 1.8, 0, 0.94, 0);
  const wings = [];
  for (const side of [-1, 1]) {
    const hinge = new T.Group();
    hinge.position.set(side * 0.58, 0.97, 0);
    power.add(hinge);
    box(hinge, 1.1, 0.045, 1.8, side * 0.55, 0, 0, panels);
    const tip = new T.Group();
    tip.position.set(side * 1.1, 0.035, 0);
    hinge.add(tip);
    box(tip, 1.1, 0.045, 1.8, side * 0.55, 0.035, 0, panels);
    wings.push({ hinge, tip, side });
  }
  const antenna = new T.Group();
  antenna.position.set(0, 0.95, 0.65);
  power.add(antenna);
  box(antenna, 0.035, 1.95, 0.035, 0, 0.975, 0);
  const antennaHead = box(power, 0.5, 0.04, 0.5, 0, 2.9, 0.65);
  const powerTyres = repeated(
    power,
    new T.CylinderGeometry(0.24, 0.24, 0.16, segments).rotateZ(Math.PI / 2),
    [-0.65, 0.65].flatMap((x) => [-0.7, 0.7].map((z) => [x, 0.24, z])),
    dark,
  );
  // C carries a connector cart, not a habitat-sized payload.
  const tool = new T.Group();
  tool.name = "connector-and-winch-cart";
  root.add(tool);
  box(tool, 1.25, 0.5, 2.2, 0, 0.65, 0, dark);
  box(tool, 0.4, 0.65, 0.5, 0, 1.2, -0.5);
  box(tool, 0.12, 0.15, 1.1, 0, 1.65, -0.8);
  const toolTyres = repeated(
    tool,
    new T.CylinderGeometry(0.28, 0.28, 0.2, segments).rotateZ(Math.PI / 2),
    [
      [-0.65, 0.3, -0.7],
      [0.65, 0.3, -0.7],
      [-0.65, 0.3, 0.7],
      [0.65, 0.3, 0.7],
    ],
    dark,
  );
  const coupling = new T.Group();
  coupling.name = "TR-Q4-alignment-head";
  tool.add(coupling);
  coupling.position.set(0, 1.61, -1.2);
  box(coupling, 0.24, 0.19, 0.86, 0, 0, -0.39, metal);
  repeated(
    coupling,
    new T.CylinderGeometry(0.18, 0.18, 0.22, segments).rotateX(Math.PI / 2),
    [[0, 0, -0.87]],
    dark,
  );
  repeated(coupling, new T.BoxGeometry(0.035, 0.035, 0.16), [
    [-0.095, 0, -1],
    [0.095, 0, -1],
  ]);
  const actuator = box(tool, 0.15, 1, 0.18, 0, 1.5, -0.85, metal);
  // Park beyond the toe, leaving both ramp edges clear when the plate retracts.
  const rollOut = -surveyor.site.dock.entryZ + 3.25;
  const powerParkZ = b.z - rollOut;
  const cableSegments = [];
  const cablePoints = [
    [b.x, powerParkZ],
    [-1466, powerParkZ],
    [-1466, 3294],
    [-1434.77, 3294],
  ];
  const cableLegs = [];
  let cableLength = 0;
  for (let i = 1; i < cablePoints.length; i++) {
    const from = cablePoints[i - 1],
      to = cablePoints[i],
      count = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 6);
    const offset = cableLength;
    for (let k = 0; k < count; k++) {
      const x = from[0] + ((to[0] - from[0]) * k) / count,
        z = from[1] + ((to[1] - from[1]) * k) / count,
        nx = from[0] + ((to[0] - from[0]) * (k + 1)) / count,
        nz = from[1] + ((to[1] - from[1]) * (k + 1)) / count;
      const a = new T.Vector3(x, heightAt(x, z) + 0.23, z),
        v = new T.Vector3(nx, heightAt(nx, nz) + 0.23, nz),
        length = a.distanceTo(v);
      const m = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, length, segments), dark);
      m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().sub(a).normalize());
      root.add(m);
      cableSegments.push({ mesh: m, a, b: v, length, offset: cableLength });
      cableLength += length;
    }
    cableLegs.push({
      offset,
      length: cableLength - offset,
      yaw: Math.atan2(from[0] - to[0], from[1] - to[1]),
    });
  }
  // Keep the pickup approach outside the port outriggers. The main transport
  // aisle passes west of the installed modules and the crew access area.
  const stagingLaneX = cx - 55,
    transportLaneX = -1452,
    parkingZ = cz + 40;
  // Saved commissioning cues use the travel times of the original four round trips.
  const dispatchDistances = [
    [241, 241],
    [248, 265],
    [220, 220],
    [206, 218],
  ];
  const cargoSlots = CARGO_SLOTS;
  const placements = parts.payloads.map((p, i) => ({
    ...p,
    index: i,
    slot: new T.Vector3(cx + cargoSlots[i][0], cy + cargoSlots[i][1], cz + cargoSlots[i][2]),
    home: p.target.clone(),
  }));
  for (let i = 0; i < parts.foundations.length; i++) {
    const f = parts.foundations[i],
      p = placements[i];
    for (const child of f.children) child.position.sub(p.home);
    f.position.copy(p.home);
    habitat.group.updateMatrixWorld(true);
    p.group.attach(f);
    f.scale.y = 0.12;
  }
  habitat.group.updateMatrixWorld(true);
  for (const p of placements) {
    // A stencil or its backing pad cannot change the support footprint,
    // ground clearance or hoist travel of the load.
    const bounds = new T.Box3();
    for (const child of p.group.children) {
      if (!child.name.startsWith("transfer-mark-")) bounds.expandByObject(child);
    }
    bounds.min.sub(p.home);
    bounds.max.sub(p.home);
    p.bounds = bounds;
    p.unloadX = cx - 38;
    p.lane = transportLaneX;
    p.roof = p.bounds.max.y;
    p.base = p.bounds.min.y;
    const lugX = p.index < 2 ? 3 : 2,
      lugZ = p.index < 2 ? 8 : 2;
    p.liftAnchor = p.index < 2 ? Math.sqrt(4.12 ** 2 - lugX ** 2) + 0.19 : p.roof + 0.1;
    repeated(
      p.group,
      new T.BoxGeometry(0.54, 0.23, 0.57),
      [-lugX, lugX].flatMap((x) => [-lugZ, lugZ].map((z) => [x, p.liftAnchor - 0.09, z])),
      metal,
    ).name = "porter-sling-hardpoints";
    // Captive jaws stay on this pallet until its own hoist is taut.
    p.locks = [-1, 1].map((side) => {
      const jaw = new T.Group();
      jaw.position.set(
        p.slot.x - cx + side * (p.bounds.max.x + 0.22),
        p.slot.y - cy + p.base + 0.28,
        p.slot.z - cz,
      );
      cargo.add(jaw);
      // The block that carries the hinge of the jaw stands on the deck.
      const seat = jaw.position.y + 0.04 - 6.74;
      box(cargo, 0.5, seat, 1.1, jaw.position.x, 6.74 + seat / 2, jaw.position.z, dark);
      box(jaw, 0.28, 0.94, 1.4, 0, 0.44, 0, mark);
      if (tier !== "low") {
        const id = ["HAB-01", "HAB-02", "REC-01", "H2O-01"][p.index];
        fitCargoStencil(jaw, id, [[side * 0.148, 0.44, 0, side, 0.59]]);
      }
      return { jaw, side };
    });
    p.carryY = groundSupport(p.unloadX, p.slot.z) + CARRY_HEIGHT - p.base;
    p.liftY = Math.max(
      p.slot.y + Math.max(5, 11.5 - (p.slot.y - cy + p.base)),
      groundSupport(p.unloadX, p.slot.z) + 6.2 - p.base,
    );
  }
  // Level the equipment against its whole footprint, not only its centre point.
  for (const p of placements) {
    let highest = -Infinity;
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 8; j++)
        highest = Math.max(
          highest,
          heightAt(
            p.home.x + p.bounds.min.x + ((p.bounds.max.x - p.bounds.min.x) * i) / 4,
            p.home.z + p.bounds.min.z + ((p.bounds.max.z - p.bounds.min.z) * j) / 8,
          ),
        );
    // H3: habitat modules ride an air gap over their thermosyphon piles.
    p.raise = Math.max(0, highest + (p.index < 2 ? 1.6 : 0.45) - p.base - p.home.y);
    p.home.y += p.raise;
    p.target.copy(p.home);
    p.group.position.copy(p.home);
    p.levelFeet = [];
    if (p.index >= 2) {
      const wx = (p.bounds.max.x - p.bounds.min.x) * 0.32,
        wz = (p.bounds.max.z - p.bounds.min.z) * 0.32;
      for (const x of [-wx, wx])
        for (const z of [-wz, wz]) {
          const top = p.base + 0.1,
            bottom = heightAt(p.home.x + x, p.home.z + z) - p.home.y - 0.12;
          const foot = box(p.group, 0.5, 1, 0.5, x, (top + bottom) / 2, z, dark);
          foot.scale.y = top - bottom;
          p.levelFeet.push({ mesh: foot, top, length: top - bottom });
        }
    }
    const footing = parts.foundations[p.index];
    if (footing)
      for (const leg of footing.children) {
        if (leg.userData.fixed || leg.geometry.parameters.width > 1) continue;
        const top = leg.userData.top ?? -2.3,
          bottom = heightAt(p.home.x + leg.position.x, p.home.z + leg.position.z) - p.home.y - 0.25;
        leg.position.y = (top + bottom) / 2;
        leg.scale.y = (top - bottom) / leg.geometry.parameters.height;
      }
  }
  for (const segment of parts.connections) {
    for (const point of [segment.a, segment.b]) {
      const p = placements.find(
        (p) => Math.abs(point.x - p.home.x) < 0.01 && Math.abs(point.z - p.home.z) < 0.01,
      );
      if (p) point.y += p.raise;
    }
    const old = segment.mesh.geometry,
      shape = old.parameters;
    segment.length = segment.a.distanceTo(segment.b);
    segment.mesh.geometry = new T.CylinderGeometry(
      shape.radiusTop,
      shape.radiusBottom,
      segment.length,
      shape.radialSegments,
    );
    old.dispose();
    segment.mesh.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      segment.b.clone().sub(segment.a).normalize(),
    );
  }
  // PORTER's runs. The clock of the site stays; within it the speed comes from one limit for
  // braking, pulling away and cornering alike, so the corners are taken slowly. A run that ends
  // opposite to the last one is driven in reverse: the wheels do not turn round on the spot.
  const wrapTurn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function planRun(p, arrive, wheelYaw, steer, top) {
    const from = p.legs[0].start,
      ds = p.arcTotal / Math.ceil(p.arcTotal / 0.2),
      n = Math.round(p.arcTotal / ds),
      bend = new Float64Array(n + 1),
      limit = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const at = onArc(p, i * ds),
        leg = p.legs[at.index];
      const entry = at.distance < leg.enter,
        exit = at.distance > leg.length - leg.exit;
      if (!entry && !exit) continue;
      const r = entry ? leg.enter : leg.exit,
        b = ((entry ? at.distance : at.distance - leg.length) + r) / (2 * r);
      bend[i] = 1 / (2 * r * ((1 - b) ** 2 + b ** 2) ** 1.5);
    }
    const SMOOTH = 0.6,
      span = arrive - from - 2 * SMOOTH;
    const run = (a, cap) => {
      for (let i = 0; i <= n; i++)
        limit[i] = Math.min(cap, Math.sqrt(a / Math.max(1e-6, bend[i])));
      limit[0] = limit[n] = 0;
      for (let i = 1; i <= n; i++)
        limit[i] = Math.min(limit[i], Math.sqrt(limit[i - 1] ** 2 + 2 * a * ds));
      for (let i = n - 1; i >= 0; i--)
        limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 2 * a * ds));
      let time = 0;
      for (let i = 1; i <= n; i++) time += (2 * ds) / (limit[i] + limit[i - 1]);
      return time;
    };
    let low = 0.05,
      high = 20;
    for (let k = 0; k < 28; k++) {
      const a = (low + high) / 2;
      if (run(a, top) > span) low = a;
      else high = a;
    }
    run(high, top);
    const STEP = 0.05,
      count = Math.ceil((arrive - from) / STEP),
      raw = new Float64Array(count + 1);
    let i = 0,
      clock = 0;
    for (let k = 0; k <= count; k++) {
      const t = k * STEP - SMOOTH;
      if (t <= 0) continue;
      while (i < n) {
        const d = (2 * ds) / (limit[i] + limit[i + 1]);
        if (clock + d > t) break;
        clock += d;
        i++;
      }
      raw[k] =
        i >= n
          ? p.arcTotal
          : i * ds +
            limit[i] * (t - clock) +
            ((limit[i + 1] ** 2 - limit[i] ** 2) / (4 * ds)) * (t - clock) ** 2;
    }
    // Pull away and stop without a jolt: the run is averaged over 2 x SMOOTH seconds.
    const half = Math.round(SMOOTH / 2 / STEP);
    let table = raw;
    for (let pass = 0; pass < 2; pass++) {
      const next = new Float64Array(count + 1);
      for (let k = 0; k <= count; k++) {
        let sum = 0;
        for (let j = -half; j <= half; j++) sum += table[Math.max(0, Math.min(count, k + j))];
        next[k] = sum / (2 * half + 1);
      }
      table = next;
    }
    table[0] = 0;
    table[count] = p.arcTotal;
    p.plan = { from, arrive, step: STEP, table };
    p.arrive = arrive;
    p.steerFrom = steer[0];
    p.steerTo = steer[1];
    p.previousYaw = wheelYaw;
    const turn = wrapTurn(p.legs[0].yaw - wheelYaw);
    p.sign = Math.abs(turn) > Math.PI / 2 + 0.01 ? -1 : 1;
    p.yaw0 = wheelYaw + wrapTurn(turn + (p.sign < 0 ? Math.PI : 0));
    // Unwound yaw at the end of each leg.
    let yaw = p.yaw0;
    p.legs.forEach((leg, k) => {
      if (k) yaw += wrapTurn(leg.yaw - p.legs[k - 1].yaw);
      leg.wheelYaw = yaw;
      const reach = (s) => {
        let a = 0,
          b = count;
        while (b - a > 1) {
          const c = (a + b) >> 1;
          if (table[c] < s) a = c;
          else b = c;
        }
        return from + b * STEP;
      };
      leg.end = k === p.legs.length - 1 ? arrive : reach(leg.arcStart + leg.arc.at(-1));
      if (k) leg.start = leg.steerAt = p.legs[k - 1].end;
      leg.plan = p.plan;
    });
    p.lastYaw = yaw;
  }
  function onArc(p, s) {
    let index = 0;
    while (index < p.legs.length - 1 && s > p.legs[index].arcStart + p.legs[index].arc.at(-1))
      index++;
    const leg = p.legs[index],
      local = s - leg.arcStart;
    let a = 0,
      b = leg.arc.length - 1;
    while (b - a > 1) {
      const c = (a + b) >> 1;
      if (leg.arc[c] <= local) a = c;
      else b = c;
    }
    const u = clamp((local - leg.arc[a]) / (leg.arc[b] - leg.arc[a] || 1));
    return { index, distance: ((a + u) / (leg.arc.length - 1)) * leg.length };
  }
  function planned(p, time) {
    const { from, step, table } = p.plan,
      k = Math.max(0, Math.min(table.length - 1.000001, (time - from) / step)),
      i = Math.floor(k);
    return table[i] + (table[i + 1] - table[i]) * (k - i);
  }
  function path(points, start, speed, dispatchDistance = null) {
    const legs = [];
    let at = start,
      total = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.001) continue;
      const dx = (b[0] - a[0]) / length,
        dz = (b[1] - a[1]) / length;
      // Preserve the checkpoint clock while using the old steering time
      // to roll through intermediate corners at low speed.
      const end = at + (0.8 + Math.max(1.8, (1.875 * length) / speed));
      legs.push({
        a,
        b,
        dx,
        dz,
        length,
        yaw: Math.atan2(-dx, -dz),
        steerAt: at,
        start: legs.length ? at : at + 0.8,
        end,
        total,
        previousYaw: 0,
        enter: 0,
        exit: 0,
        inSpeed: 0,
        outSpeed: 0,
      });
      at = end;
      total += length;
    }
    if (dispatchDistance !== null) {
      // Allocate the original travel interval over the new route by distance.
      // Steering and wheel rotation continue to use the actual rounded track.
      const travelTime = (1.875 * dispatchDistance) / speed;
      at = start;
      for (let i = 0; i < legs.length; i++) {
        const leg = legs[i];
        leg.steerAt = at;
        leg.start = i ? at : at + 0.8;
        at += 0.8 + (travelTime * leg.length) / total;
        leg.end = at;
      }
    }
    for (let i = 1; i < legs.length; i++) {
      const prev = legs[i - 1],
        next = legs[i];
      // PORTER takes wide turns. The small carts keep to their narrow lanes.
      const [turn, share] = dispatchDistance === null ? [3, 0.2] : [8, 0.4];
      prev.exit = next.enter = Math.min(turn, prev.length * share, next.length * share);
      prev.outSpeed = next.inSpeed =
        0.65 *
        Math.min(prev.length / (prev.end - prev.start), next.length / (next.end - next.start));
    }
    let arcTotal = 0;
    const previous = [0, 0],
      current = [0, 0];
    for (let index = 0; index < legs.length; index++) {
      const leg = legs[index];
      const samples = Math.max(48, Math.ceil(leg.length * 4));
      leg.arc = new Float64Array(samples + 1);
      leg.arcStart = arcTotal;
      lanePoint(legs, index, 0, previous);
      for (let i = 1; i <= samples; i++) {
        lanePoint(legs, index, (leg.length * i) / samples, current);
        leg.arc[i] =
          leg.arc[i - 1] + Math.hypot(current[0] - previous[0], current[1] - previous[1]);
        previous[0] = current[0];
        previous[1] = current[1];
      }
      arcTotal += leg.arc[samples];
    }
    return { legs, total, arcTotal, end: at, wheelOffset: 0 };
  }
  function lanePoint(legs, index, distance, point) {
    const leg = legs[index];
    point[0] = leg.a[0] + leg.dx * distance;
    point[1] = leg.a[1] + leg.dz * distance;
    const entry = distance < leg.enter;
    if (!entry && distance <= leg.length - leg.exit) return;
    const before = entry ? legs[index - 1] : leg;
    const after = entry ? leg : legs[index + 1];
    const radius = before.exit;
    const blend = ((entry ? distance : distance - leg.length) + radius) / (2 * radius);
    const left = radius * (1 - blend) ** 2,
      right = radius * blend ** 2;
    point[0] = after.a[0] - before.dx * left + after.dx * right;
    point[1] = after.a[1] - before.dz * left + after.dz * right;
  }
  const route = new T.Vector3();
  let routeYaw = 0,
    routeDistance = 0,
    carrierWheelDistance = 0;
  function distanceOnLeg(leg, time) {
    if (leg.plan) {
      const at = onArc(
        { legs: [leg] },
        Math.min(leg.arcStart + leg.arc.at(-1), Math.max(leg.arcStart, planned(leg, time))),
      );
      return at.distance;
    }
    const duration = leg.end - leg.start;
    const u = clamp((time - leg.start) / duration),
      u2 = u * u;
    return (
      clamp(
        u2 * (3 - 2 * u) +
          (u * (1 - u) * duration * ((1 - u) * leg.inSpeed - u * leg.outSpeed)) / leg.length,
      ) * leg.length
    );
  }
  function legAt(p, time) {
    let index = 0;
    if (p.plan) return onArc(p, planned(p, time)).index;
    while (index < p.legs.length - 1 && time > p.legs[index].end) index++;
    return index;
  }
  function samplePath(p, time) {
    const index = legAt(p, time),
      leg = p.legs[index],
      distance = distanceOnLeg(leg, time);
    route.set(leg.a[0] + leg.dx * distance, 0, leg.a[1] + leg.dz * distance);
    routeYaw = leg.yaw;
    if (!p.plan && time < leg.start) {
      const delta = leg.yaw - leg.previousYaw;
      routeYaw =
        leg.previousYaw +
        Math.atan2(Math.sin(delta), Math.cos(delta)) * phase(time, leg.steerAt, leg.start);
    }
    const atEntry = distance < leg.enter;
    const atExit = distance > leg.length - leg.exit;
    if (atEntry || atExit) {
      const before = atEntry ? p.legs[index - 1] : leg;
      const after = atEntry ? leg : p.legs[index + 1];
      const radius = before.exit;
      const local = atEntry ? distance : distance - leg.length;
      const blend = (local + radius) / (2 * radius);
      // A quadratic rounds the corner inside the surveyed lane.
      const left = radius * (1 - blend) ** 2,
        right = radius * blend ** 2;
      route.set(
        after.a[0] - before.dx * left + after.dx * right,
        0,
        after.a[1] - before.dz * left + after.dz * right,
      );
      routeYaw = Math.atan2(
        -before.dx * (1 - blend) - after.dx * blend,
        -before.dz * (1 - blend) - after.dz * blend,
      );
    }
    // Crab steering keeps the deck level and unrotated: all wheel centres
    // share this translation. Integrate its rounded path rather than lane chords.
    if (p.plan) {
      // Steering of the eight wheels: on the spot only as far as needed, then with the lane.
      const turned = wrapTurn(routeYaw + (p.sign < 0 ? Math.PI : 0) - leg.wheelYaw);
      routeYaw = leg.wheelYaw + turned;
      if (time < p.steerTo)
        routeYaw = p.previousYaw + (p.yaw0 - p.previousYaw) * phase(time, p.steerFrom, p.steerTo);
      routeDistance = p.wheelOffset + p.sign * planned(p, time);
      return;
    }
    const sample = (distance / leg.length) * (leg.arc.length - 1);
    const a = Math.min(leg.arc.length - 2, Math.floor(sample));
    routeDistance =
      p.wheelOffset + leg.arcStart + leg.arc[a] + (leg.arc[a + 1] - leg.arc[a]) * (sample - a);
  }
  function groundSupport(x, z) {
    if (contactX === x && contactZ === z) return supportHeight;
    contactX = x;
    contactZ = z;
    contactYaw = undefined;
    supportHeight = -Infinity;
    for (let i = 0; i < wheels.length; i++) {
      const wheel = wheels[i].position;
      supportHeight = Math.max(supportHeight, trackGround.height(x + wheel.x, z + wheel.z));
    }
    return supportHeight;
  }
  function poseCarrier(x, z, y = groundSupport(x, z), contact = 1) {
    carrierWheelDistance = routeDistance;
    carrier.position.set(x, y, z);
    carrier.rotation.y = 0;
    if (contact) {
      groundSupport(x, z);
      if (contactYaw !== routeYaw) {
        const sinYaw = Math.sin(routeYaw),
          cosYaw = Math.cos(routeYaw);
        for (let i = 0; i < wheels.length; i++) {
          const wheel = wheels[i].position;
          contactCentres[i] = trackGround.wheelCentre(x + wheel.x, z + wheel.z, sinYaw, cosYaw);
        }
        contactYaw = routeYaw;
      }
    }
    // The frame stays level, loaded or empty. It rides on the highest wheel and
    // the legs of the others reach down to their own ground.
    let ride = contact ? -Infinity : 0;
    if (contact) {
      for (let i = 0; i < wheels.length; i++)
        ride = Math.max(ride, (contactCentres[i] - supportHeight - wheelRadius) * contact);
      // clearance under the nose, beyond the front axle
      for (const side of [-1, 1]) {
        const ground = trackGround.height(x + side * 7.5, z + 18.1) - supportHeight;
        ride = Math.max(ride, (ground + 0.6 - 3.1) * contact);
      }
    }
    chassis.position.y = frameTop === null ? ride : frameTop - y;
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      w.position.y = contact
        ? wheelRadius + (contactCentres[i] - supportHeight - wheelRadius) * contact
        : wheelRadius;
    }
    porter.poseWheels(routeYaw, routeDistance);
  }
  // How far the eight legs give under a full load (assumed), by the share of it they carry.
  // Masses as in CARGO_WEIGHTS (assumed), kg.
  const SQUAT = 0.22,
    PORTER_MASS = 30e3,
    LOAD_MASS = [80e3, 80e3, 25e3, 5e3];
  const settle = (t, a, b) => {
    // One return past the rest height, as at the landings.
    const u = Math.max(0, (t - a) / (b - a));
    return u <= 0
      ? 0
      : 1 - Math.exp(-4.2 * u) * (Math.cos(3.6 * u) + (4.2 / 3.6) * Math.sin(3.6 * u));
  };
  function stance(t) {
    let up = clamp((t - deploy.arrive + 12) / 4);
    up = up * up * (3 - 2 * up);
    for (const p of placements) {
      if (t < p.handoffAt || t > p.releaseAt + 20) continue;
      up -=
        (LOAD_MASS[p.index] / LOAD_MASS[0]) *
        (settle(t, p.handoffAt + 0.4, p.unhookAt + 0.6) -
          settle(t, p.groundAt - 0.7, p.groundAt + 1.9));
    }
    return SQUAT * up;
  }
  // Frame height along a run: the highest wheel sets it, rounded over the breaks of the slope.
  function profile(p) {
    const step = 0.5,
      n = Math.ceil(p.arcTotal / step),
      raw = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const at = onArc(p, Math.min(p.arcTotal, i * step)),
        q = [0, 0];
      lanePoint(p.legs, at.index, at.distance, q);
      const ahead = [0, 0],
        next = onArc(p, Math.min(p.arcTotal, i * step + 0.3)),
        last = onArc(p, Math.max(0, i * step - 0.3)),
        behind = [0, 0];
      lanePoint(p.legs, next.index, next.distance, ahead);
      lanePoint(p.legs, last.index, last.distance, behind);
      routeYaw = Math.atan2(behind[0] - ahead[0], behind[1] - ahead[1]);
      poseCarrier(q[0], q[1]);
      raw[i] = carrier.position.y + chassis.position.y;
    }
    const at = (a, i) => a[Math.max(0, Math.min(n, i))];
    const mean = (a, w) =>
      a.map((_, i) => {
        let sum = 0,
          weight = 0;
        for (let j = -w; j <= w; j++) {
          const k = w + 1 - Math.abs(j);
          sum += k * at(a, i + j);
          weight += k;
        }
        return sum / weight;
      });
    const soft = mean(raw, 6);
    const short = raw.map((v, i) => Math.max(0, v - soft[i]));
    const cover = mean(
      short.map((_, i) => {
        let m = 0;
        for (let j = -4; j <= 4; j++) m = Math.max(m, at(short, i + j));
        return m;
      }),
      4,
    );
    return { step, line: soft.map((v, i) => v + cover[i]) };
  }
  function frameLine(p, t) {
    const k = Math.min(p.frame.line.length - 1.000001, Math.max(0, planned(p, t) / p.frame.step)),
      i = Math.floor(k);
    return p.frame.line[i] + (p.frame.line[i + 1] - p.frame.line[i]) * (k - i);
  }
  let frameTop = null;
  function driveCarrier(p, t) {
    samplePath(p, t);
    frameTop = p.frame ? frameLine(p, t) + stance(t) : null;
    poseCarrier(route.x, route.z);
    frameTop = null;
  }
  const backZ = cz + 60;
  const deploy = path(
    [
      [cx, cz - 7],
      [cx, backZ],
      [stagingLaneX, backZ],
      [stagingLaneX, cz - 7],
      [placements[0].unloadX, cz - 7],
    ],
    CARRIER_RELEASE,
    14,
    200, // keeps the clock of the first run with the lane at cx - 52
  );
  planRun(deploy, 241, 0, [CARRIER_RELEASE, CARRIER_RELEASE + 0.8], 9);
  let nextStart = deploy.end + 5;
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i],
      next = placements[i + 1];
    p.start = nextStart;
    p.hookAt = p.start + 1.4;
    p.liftAt = p.start + 2.5;
    p.slideAt = p.start + 8;
    p.lowerAt = p.start + 16;
    p.haulAt = p.start + 25;
    p.handoffAt = p.haulAt - 5;
    p.unhookAt = p.haulAt - 3;
    const delivery =
      i === 1 || i === 3
        ? [
            [p.unloadX, p.slot.z],
            [p.lane, p.slot.z],
            [p.lane, i === 1 ? 3338 : 3362],
            [p.home.x, i === 1 ? 3338 : 3362],
            [p.home.x, p.home.z],
          ]
        : [
            [p.unloadX, p.slot.z],
            [p.lane, p.slot.z],
            [p.lane, p.home.z],
            [p.home.x, p.home.z],
          ];
    p.delivery = path(delivery, p.haulAt, 9, dispatchDistances[i][0]);
    p.delivery.offset = i
      ? placements[i - 1].returnPath.offset + placements[i - 1].returnPath.total
      : deploy.total;
    const before = i ? placements[i - 1].returnPath : deploy;
    p.delivery.wheelOffset = before.wheelOffset + before.sign * before.arcTotal;
    planRun(p.delivery, p.delivery.end, before.lastYaw, [p.haulAt - 0.8, p.haulAt], 9);
    p.sway = createLoadResponse(
      p.unloadX - p.slot.x,
      p.lowerAt - p.slideAt,
      p.handoffAt - p.lowerAt,
    );
    p.delivery.legs[0].previousYaw = (i ? placements[i - 1].returnPath : deploy).legs.at(-1).yaw;
    p.settleAt = p.delivery.end;
    p.groundAt = p.settleAt + 5;
    p.releaseAt = p.settleAt + 7;
    const exitZ = p.home.z + 36;
    p.returnPath = path(
      [
        [p.home.x, p.home.z],
        [p.home.x, exitZ],
        [p.lane, exitZ],
        [p.lane, next ? next.slot.z : parkingZ],
        ...(next ? [[next.unloadX, next.slot.z]] : []),
      ],
      p.releaseAt + 3,
      14,
      dispatchDistances[i][1],
    );
    p.returnPath.offset = p.delivery.offset + p.delivery.total;
    p.returnPath.wheelOffset = p.delivery.wheelOffset + p.delivery.sign * p.delivery.arcTotal;
    // The crane needs about 16 s for the next load: PORTER may still be on its way meanwhile.
    planRun(
      p.returnPath,
      p.returnPath.end + 14,
      p.delivery.lastYaw,
      [p.releaseAt - 0.6, p.releaseAt + 3.4],
      11,
    );
    p.returnPath.legs[0].previousYaw = p.delivery.legs.at(-1).yaw;
    p.end = p.returnPath.end;
    nextStart = p.end + 3;
  }
  // Heights of the frame, once all runs are known.
  {
    const runs = [deploy, ...placements.flatMap((p) => [p.delivery, p.returnPath])];
    for (const p of runs) p.frame = profile(p);
    // One height at every stop between two runs.
    const blend = (line, from, to) => {
      const d = to - line[from],
        dir = from ? -1 : 1;
      for (let i = 0; i < 12; i++) line[from + dir * i] += d * (1 - phase(i, 0, 11));
    };
    for (let i = 1; i < runs.length; i++) {
      const a = runs[i - 1].frame.line,
        b = runs[i].frame.line,
        top = Math.max(a.at(-1), b[0]);
      blend(a, a.length - 1, top);
      blend(b, 0, top);
    }
    for (const p of placements)
      p.carryY = p.delivery.frame.line[0] + SQUAT - 0.03 + CARRY_HEIGHT - p.base;
  }
  const loadNames = [
    "거주 모듈 HAB-01",
    "거주 모듈 HAB-02",
    "물 회수 설비 REC-01",
    "저수조 H2O-01",
  ];
  const loadNamesEn = [
    "Habitat module HAB-01",
    "Habitat module HAB-02",
    "Water recovery plant REC-01",
    "Water tank H2O-01",
  ];
  // All rigging, hauling and deployment stays on the original site clock.
  // Ellipses only replace empty travel. Later returns overlap Q4 and the cable cart.
  const emptyReturns = placements.slice(0, 2).map((p) => ({
    out: p.releaseAt + 3 + 7,
    back: p.end - 5,
  }));
  const connectionAt = placements[3].end,
    readyAt = connectionAt + 25;
  // Wheel ejecta stay at their emission site when the transporter turns or
  // stops. Reconstruct the recent rolling positions for seeks and saved runs.
  const carrierPaths = [deploy, ...placements.flatMap((p) => [p.delivery, p.returnPath])];
  const grainLife = 0.9;
  const grainSteps = { high: 16, mid: 12, low: 8 }[tier];
  const grainInterval = grainLife / grainSteps;
  const wheelDust = isPhoneOrTablet()
    ? null
    : new T.InstancedMesh(dust.geometry, dustMaterial, grainSteps * 2);
  if (wheelDust) {
    wheelDust.name = "porter-wheel-soil";
    wheelDust.frustumCulled = false;
    wheelDust.visible = false;
    root.add(wheelDust);
  }
  const oldTrack = [0, 0],
    releaseTrack = [0, 0];
  let lastDustTime = NaN;
  function wheelTrackAt(p, time, point) {
    const i = legAt(p, time);
    lanePoint(p.legs, i, distanceOnLeg(p.legs[i], time), point);
  }
  function updateWheelDust(time) {
    if (!wheelDust || time === lastDustTime) return;
    lastDustTime = time;
    wheelDust.visible = false;
    // There is a stationary interval between every pair of paths.
    const path = carrierPaths.find((p) => time >= p.legs[0].start && time < p.arrive + grainLife);
    if (!path) return;
    const epoch = path.legs[0].start,
      tick = Math.floor((time - epoch) / grainInterval);
    let count = 0;
    for (let i = 0; i < grainSteps && tick >= i; i++) {
      const event = tick - i,
        birth = epoch + event * grainInterval;
      if (birth >= path.arrive) continue;
      wheelTrackAt(path, birth, releaseTrack);
      const sample = Math.min(0.08, birth - epoch);
      if (sample < 0.001) continue;
      wheelTrackAt(path, birth - sample, oldTrack);
      const dx = releaseTrack[0] - oldTrack[0],
        dz = releaseTrack[1] - oldTrack[1];
      const distance = Math.hypot(dx, dz),
        rolling = phase(distance / sample, 0.3, 3.8);
      if (rolling < 0.02) continue;
      const age = clamp((time - birth) / grainLife),
        vx = dx / distance,
        vz = dz / distance;
      const fade = phase(age, 0, 0.11) * (1 - phase(age, 0.39, 1));
      // Alternate axles. Each puff originates just behind an actual tire in
      // its rolling direction, including reverse and sideways approaches.
      for (let side = 0; side < 2; side++) {
        const wheel = wheels[4 * side + ((event + side * 2) % 4)].position;
        const seed = ((event * 43 + side * 31) % 97) / 97;
        const outward = (side * 2 - 1) * (0.13 + 0.48 * age) * (0.65 + 0.5 * seed);
        const behind = 0.47 + age * (0.35 + 0.95 * rolling);
        const x = releaseTrack[0] + wheel.x - vx * behind + vz * outward;
        const z = releaseTrack[1] + wheel.z - vz * behind - vx * outward;
        const radius = 0.32 + 0.87 * age,
          height = 0.19 + 0.5 * age;
        const lift = 4 * age * (1 - age) * (0.13 + 0.28 * rolling);
        matrix.makeScale(radius, height, 1);
        matrix.setPosition(x, heightAt(x, z) + height * 0.65 + lift, z);
        wheelDust.setMatrixAt(count, matrix);
        dustColor.setRGB((0.36 + seed * 0.16) * rolling * fade, seed, 0);
        wheelDust.setColorAt(count++, dustColor);
      }
    }
    wheelDust.count = count;
    wheelDust.visible = count > 0;
    if (count) {
      wheelDust.instanceMatrix.needsUpdate = true;
      wheelDust.instanceColor.needsUpdate = true;
    }
  }
  const recovery = placements[2];
  const q4Run = createQ4ServiceRun(c, recovery, heightAt, recovery.releaseAt + 14, tier, pads);
  function poseQ4(time, inspect = false) {
    if (q4Run.update(time)) {
      if (c.flowActive) poseProbeExhaust(c, time, -1);
      pads?.press(c.mark, 1);
      pads?.heat(c.mark, {
        swept: 1,
        melted: 1,
        ice: globalThis.BTKGroundHeat?.frozen(time - 147 - CONTACT) ?? 0,
        rise: 100, // it has driven away: nothing stands over the ice
      });
      return;
    }
    landProbe(c, time, 147, inspect);
    c.mobility?.pose(0, 0);
  }
  box(recovery.group, 0.25, 0.56, 0.6, -4.57, 4.65, 0, dark);
  repeated(
    recovery.group,
    new T.CylinderGeometry(0.21, 0.21, 0.18, segments).rotateZ(Math.PI / 2),
    [[-4.68, 4.65, 0]],
    metal,
  ).name = "settlement-power-inlet";
  const terminalFoot = heightAt(-1434.77, 3294) + 0.23 - recovery.home.y;
  box(recovery.group, 0.11, 4.65 - terminalFoot, 0.11, -4.77, (4.65 + terminalFoot) / 2, 0, dark);
  const serviceLamp = powerIndicator.clone();
  // The receiving end recalls the one warm window on TR-X06.
  serviceLamp.emissive.setHex(0xffb35c);
  const statusLamp = box(placements[2].group, 0.08, 0.28, 1.15, -4.53, 4.4, 1.8, serviceLamp);
  // Matching keys on the Q4 tool and the receiving socket indicate axial
  // alignment. The inset panel remains dark until the cable is continuous.
  box(coupling, 0.09, 0.08, 0.36, 0, 0.15, -0.77, mark).name = "q4-plug-key";
  box(recovery.group, 0.18, 0.09, 0.13, -4.68, 4.89, 0, mark).name = "power-inlet-key";
  const sourceLamp = box(power, 0.045, 0.13, 0.52, -0.61, 0.62, 0, powerIndicator);
  sourceLamp.name = "q3-power-output-indicator";
  sourceLamp.castShadow = false;
  statusLamp.name = "recovery-power-accepted";
  // A narrow return around the casing keeps the same receiver signal
  // visible after the service cart backs away, including oblique views.
  const indicators = repeated(
    recovery.group,
    new T.BoxGeometry(1.12, 0.25, 0.07),
    [
      [-3.8, 4.4, -3],
      [-3.8, 4.4, 3],
    ],
    serviceLamp,
  );
  indicators.name = "recovery-power-returns";
  indicators.castShadow = false;
  statusLamp.castShadow = false;
  const cableEnd = connectionAt + 1;
  const cableStart = cableEnd - 56;
  const connectionIn = cableEnd - 3.5,
    connectionOut = connectionAt + 22;
  // The haul seen from the ground, 16 s for each module, and the first set-down.
  // PORTER never turns: it crabs along the lane, so offsets are in site axes.
  // Heights are above the ground, averaged over 48 m so that the camera does not
  // take the bumps the wheels take. With `post` it stands and only turns to follow.
  const [hab1, hab2, rec1] = placements;
  const ride = (p) => ({ from: p.haulAt + 14, to: p.haulAt + 30, at: carrier.position });
  const haulShots = [
    { ...ride(hab1), eye: [-24, 3.4, -33], look: [1.5, 8.4, 0] },
    {
      from: hab1.settleAt - 0.5,
      to: hab1.releaseAt + 5,
      at: hab1.home,
      eye: [-30, 4.6, -25],
      look: [0, 6, 1.4],
    },
    { ...ride(hab2), post: true, eye: [-1422, 2.8, 3358], look: [0, 8.4, 0] },
    { ...ride(rec1), eye: [18, 19, 50], look: [6, 4.5, -8] },
  ];
  function railHeight(x, z) {
    let sum = 0;
    for (let i = -6; i <= 6; i++) sum += (7 - Math.abs(i)) * heightAt(x, z + 4 * i);
    return sum / 49;
  }
  const focusCuts = [
    ...q4Run.cuts,
    connectionIn,
    connectionOut,
    ...haulShots.flatMap((shot) => [shot.from, shot.to]),
  ];
  const cartWait = cableStart - 42;
  const socketLead = 7;
  let cableTime = cableStart;
  for (const leg of cableLegs) {
    leg.start = cableTime;
    leg.end = cableTime + 53 * (leg.length / cableLength);
    cableTime = leg.end + 1.5;
  }
  const cartToPower = path([[-1492, 3270], [-1492, powerParkZ], cablePoints[0]], cartWait, 10);
  cartToPower.legs[0].previousYaw = Math.atan2(c.x + 1492, c.z - rollOut - 3270);
  const cartPark = path(
    [
      [-1430 - socketLead, 3294],
      [-1430 - socketLead, 3286],
      [-1448, 3286],
    ],
    connectionAt + 16,
    6,
  );
  cartPark.legs[0].previousYaw = cableLegs.at(-1).yaw;
  const socketX = cartPark.legs[0].a[0];
  const socketDistance =
    cableLength -
    cableSegments
      .slice(-2)
      .reduce(
        (sum, segment) =>
          sum +
          segment.length *
            clamp((segment.b.x - Math.max(socketX, segment.a.x)) / (segment.b.x - segment.a.x)),
        0,
      );
  function deckHeight(probe, x, z) {
    const dock = surveyor.site.dock;
    const local = z - probe.z;
    if (!probe.bay || Math.abs(x - probe.x) > dock.halfWidth) return heightAt(x, z);
    const track = probe.toeTracks?.[x < probe.x ? 0 : 1];
    if (
      track &&
      local < track.headZ &&
      local >= track.headZ - track.span &&
      Math.abs(x - probe.x - track.pivot.position.x) <= 0.4
    ) {
      const top =
        probe.group.position.y +
        track.headY +
        ((track.tipY - track.headY) * (track.headZ - local)) / track.span;
      if (local < dock.entryZ) return Math.max(heightAt(x, z), top);
      const angle = Math.atan2(probe.toeHeight - probe.group.position.y - dock.floorY, probe.run);
      return Math.max(
        top,
        probe.group.position.y + probe.rig.rampHeight(x - probe.x, local, angle, probe.run, 0),
      );
    }
    if (local < dock.entryZ) return heightAt(x, z);
    if (local >= dock.hatchZ) return probe.group.position.y + dock.floorY;
    const rise = probe.toeHeight - probe.group.position.y - dock.floorY;
    const localHeight = probe.rig.rampHeight(
      x - probe.x,
      local,
      Math.atan2(rise, probe.run),
      probe.run,
      0,
    );
    return probe.group.position.y + localHeight;
  }
  // Contact follows both axles as they cross the floor, the leaves and the toe.
  let lastPowerZ = NaN;
  const contactPoint = new T.Vector3();
  const tyreRigs = new Map();
  for (const [cart, tyres] of [
    [power, powerTyres],
    [tool, toolTyres],
  ]) {
    const rim = [],
      vertices = tyres.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(vertices, i);
      if (p.y >= -0.04 || rim.some((q) => q.distanceToSquared(p) < 1e-7)) continue;
      rim.push(p);
    }
    const centres = [];
    for (let i = 0; i < tyres.count; i++) {
      tyres.getMatrixAt(i, matrix);
      centres.push(new T.Vector3().setFromMatrixPosition(matrix));
    }
    tyreRigs.set(cart, { tyres, rim, centres });
  }
  function fitTransferCart(probe, cart, wheelOffset, amount = 1) {
    const yaw = cart.rotation.y;
    cart.rotation.set(0, yaw, 0, "YXZ");
    const contact = (x, z) => {
      contactPoint.set(x, -wheelOffset, z).applyQuaternion(cart.quaternion);
      return (
        deckHeight(probe, cart.position.x + contactPoint.x, cart.position.z + contactPoint.z) -
        contactPoint.y
      );
    };
    // Pitch changes each axle's horizontal location near the toe. Re-sample
    // after tilting; the last supporting tyre sets the body's minimum height.
    for (let pass = 0; pass < 3; pass++) {
      const fl = contact(-0.65, -0.7),
        fr = contact(0.65, -0.7),
        rl = contact(-0.65, 0.7),
        rr = contact(0.65, 0.7);
      cart.rotation.x = Math.max(
        -0.55,
        Math.min(0.55, cart.rotation.x + Math.atan((fl + fr - rl - rr) / 2.8)),
      );
      cart.rotation.z = Math.max(
        -0.4,
        Math.min(0.4, cart.rotation.z + Math.atan((fr + rr - fl - rl) / 2.6)),
      );
    }
    cart.rotation.x *= amount;
    cart.rotation.z *= amount;
    const supported = Math.max(
      contact(-0.65, -0.7),
      contact(0.65, -0.7),
      contact(-0.65, 0.7),
      contact(0.65, 0.7),
    );
    cart.position.y += (supported - cart.position.y) * amount;
    // A rigid cart cannot follow a twisted surface with four fixed hubs. Seat
    // each existing wheel on its own rim through the short suspension travel.
    const { tyres, rim, centres } = tyreRigs.get(cart);
    const vertical = contactPoint.set(0, 1, 0).applyQuaternion(cart.quaternion).y;
    for (let i = 0; i < centres.length; i++) {
      const hub = centres[i];
      let travel = 0;
      for (let pass = 0; pass < 2; pass++) {
        let correction = -Infinity;
        for (const point of rim) {
          contactPoint.copy(point).add(hub);
          contactPoint.y += travel;
          contactPoint.applyQuaternion(cart.quaternion).add(cart.position);
          correction = Math.max(
            correction,
            deckHeight(probe, contactPoint.x, contactPoint.z) - contactPoint.y,
          );
        }
        travel += correction / vertical;
      }
      tyres.setMatrixAt(i, matrix.makeTranslation(hub.x, hub.y + travel * amount, hub.z));
    }
    tyres.instanceMatrix.needsUpdate = true;
  }
  function placeTool(x, z, yaw) {
    tool.position.set(x, heightAt(x, z) - 0.02, z);
    tool.rotation.set(0, yaw, 0, "YXZ");
  }
  function cablePayout(t) {
    const index = cableLegs.findIndex((leg) => t <= leg.end + 1.5);
    const leg = cableLegs[index === -1 ? cableLegs.length - 1 : index];
    return leg.offset + leg.length * phase(t, leg.start, leg.end);
  }
  function positionTool(t, paidOut) {
    if (t < cartWait) {
      const travel = phase(t, 174, 200);
      placeTool(
        c.x + (-1492 - c.x) * travel,
        c.z - rollOut * phase(t, 167, 174) + (3270 - (c.z - rollOut)) * travel,
        cartToPower.legs[0].previousYaw * phase(t, 173, 175),
      );
      if (t < 178 && c.bay) fitTransferCart(c, tool, -0.02, 1 - phase(t, 174, 178));
    } else if (t < cableStart) {
      samplePath(cartToPower, t);
      const turn = phase(t, cartToPower.end, cableStart);
      placeTool(route.x, route.z, routeYaw + Math.PI * turn);
    } else if (t < connectionAt + 16) {
      // The cart stops beside the recovery module. The final lead reaches
      // the socket without moving the cart through the equipment.
      const distance = Math.min(paidOut, socketDistance);
      const section =
        cableSegments.find((segment) => distance <= segment.offset + segment.length) ??
        cableSegments.at(-1);
      const p = clamp((distance - section.offset) / section.length);
      const index = cableLegs.findIndex((leg) => t <= leg.end + 1.5);
      const leg = cableLegs.at(index);
      const next = index >= 0 ? cableLegs[index + 1] : null;
      const turn = next ? phase(t, leg.end, next.start) : 0;
      const yaw = leg.yaw + (Math.PI * turn) / 2;
      const x = section.a.x + (section.b.x - section.a.x) * p;
      const z = section.a.z + (section.b.z - section.a.z) * p;
      placeTool(x, z, yaw);
    } else {
      samplePath(cartPark, t);
      placeTool(route.x, route.z, routeYaw);
    }
  }
  // Wheel marks in the snow (assets/runtime/wheel-tracks-*.js). All routes are known here, so the
  // lanes are laid once and the site clock uncovers them. Vehicle masses are assumed.
  const trackClock = { value: 0 };
  const trackSite = existing ? null : createTrackSite(tier, heightAt);
  if (trackSite) {
    // One mesh for each run: a later run prints over the marks of the earlier ones.
    let heavy = null,
      lanes = [],
      round = 0;
    const laneSpecs = wheels.map(() =>
      trackSite.spec(PORTER_MASS, 8, 1.72, 2.82, tier === "low" ? 12 : 18),
    );
    const nextRound = () => {
      if (heavy) root.add(heavy.bake());
      heavy = trackSite.strips(
        "porter-tracks",
        2,
        trackClock,
        0.11 * round++,
        trackGround.height,
      );
      lanes = laneSpecs.map((spec) => heavy.openLane(spec));
    };
    nextRound();
    // A rut stays as deep as the heaviest run pressed it (cells of 1 m), when a lighter one follows.
    const ruts = new Map();
    const rutDepth = (x, z, depth) => {
      const i = Math.round(x),
        j = Math.round(z),
        deepest = Math.max(depth, ruts.get(i * 65536 + j) ?? 0);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const key = (i + a) * 65536 + j + b;
          if (!(ruts.get(key) >= depth)) ruts.set(key, depth);
        }
      return deepest;
    };
    const point = [0, 0],
      ahead = [0, 0];
    let heading = null;
    for (const path of [deploy, ...placements.flatMap((p) => [p.delivery, p.returnPath])]) {
      const from = path.legs[0].start;
      // Each run presses by what it carries: the empty vehicle, and the mass of its load.
      const carried = placements.find((p) => p.delivery === path);
      if (path !== deploy) nextRound();
      const pressed = trackSite.spec(
        PORTER_MASS + (carried ? LOAD_MASS[carried.index] : 0),
        8,
        1.72,
        2.82,
      );
      lanes.forEach((lane) => lane.hold(from));
      const until = path.arrive;
      const count = Math.ceil((until - from) / 0.12);
      for (let i = 0; i <= count; i++) {
        const time = from + ((until - from) * i) / count;
        const leg = legAt(path, time);
        lanePoint(path.legs, leg, distanceOnLeg(path.legs[leg], time), point);
        // Its wheels always turn towards the way they roll, also when it comes back.
        const later = Math.min(until, time + 0.12),
          next = legAt(path, later);
        lanePoint(path.legs, next, distanceOnLeg(path.legs[next], later), ahead);
        if (Math.hypot(ahead[0] - point[0], ahead[1] - point[1]) > 1e-3)
          heading =
            Math.atan2(ahead[0] - point[0], ahead[1] - point[1]) + (path.sign < 0 ? Math.PI : 0);
        wheels.forEach((wheel, k) => {
          const x = point[0] + wheel.position.x,
            z = point[1] + wheel.position.z;
          laneSpecs[k].depth = rutDepth(x, z, pressed.depth);
          lanes[k].press(x, z, time, heading);
        });
      }
    }
    root.add(heavy.bake());
    // The two small carts, from the foot of the ramp on.
    const light = trackSite.strips("cart-tracks", 0.6, trackClock, 1);
    const cartLanes = (mass, width, radius) =>
      [-0.65, 0.65].flatMap((x) =>
        [-0.7, 0.7].map((z) => ({
          x,
          z,
          lane: light.openLane(trackSite.spec(mass, 4, width, radius)),
        })),
      );
    const rampFoot = surveyor.site.dock.entryZ - 2.1;
    const roll = (cart, probe, x, z, yaw, time) => {
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw);
      for (const wheel of cart) {
        const wx = x + wheel.x * cos + wheel.z * sin,
          wz = z - wheel.x * sin + wheel.z * cos;
        if (Math.abs(wx - probe.x) < 1.6 && wz - probe.z > rampFoot && wz - probe.z < 6)
          wheel.lane.lift();
        else wheel.lane.press(wx, wz, time, yaw);
      }
    };
    const powerLanes = cartLanes(300, 0.16, 0.24);
    for (let time = 162; time <= 169; time += 0.1)
      roll(powerLanes, b, b.x, b.z - rollOut * phase(time, 162, 169), 0, time);
    const toolLanes = cartLanes(400, 0.2, 0.28);
    for (let time = 167; time <= cartPark.end; time += 0.15) {
      positionTool(time, cablePayout(time));
      roll(toolLanes, c, tool.position.x, tool.position.z, tool.rotation.y, time);
    }
    root.add(light.bake());
  }
  // Upgrade old checkpoints without replaying finished work or rolling the resource model back.
  if (validInstallation(saved) && saved.version === 1 && !existing) {
    let mapped = saved.elapsed;
    if (mapped >= LEGACY_INSTALL_READY) mapped = readyAt + mapped - LEGACY_INSTALL_READY;
    else if (mapped >= 270) mapped = connectionAt + ((mapped - 270) / 14) * 25;
    else if (mapped >= 190) {
      const i = Math.min(3, Math.floor((mapped - 190) / 20)),
        p = placements[i];
      mapped = p.start + ((mapped - 190 - i * 20) / 20) * (p.end - p.start);
    }
    clockOffset += mapped - saved.elapsed;
    clock = mapped;
    recordedClock = mapped;
  }
  function movePayload(p, t) {
    p.group.rotation.z = 0;
    p.loadAngle = 0;
    if (t < p.start) {
      p.group.position.copy(p.slot);
      return;
    }
    if (t >= p.releaseAt) {
      p.group.position.copy(p.home);
      return;
    }
    const carryY = p.carryY;
    if (t < p.haulAt) {
      const lift = phase(t, p.liftAt, p.slideAt),
        slide = phase(t, p.slideAt, p.lowerAt),
        lower = phase(t, p.lowerAt, p.handoffAt);
      p.group.position.set(
        p.slot.x + (p.unloadX - p.slot.x) * slide,
        (p.slot.y + (p.liftY - p.slot.y) * lift) * (1 - lower) +
          (carryY + stance(t) - SQUAT) * lower,
        p.slot.z,
      );
      // The roof attachment stays beneath the hook while the suspended mass
      // lags lateral acceleration. Seating absorbs the response completely.
      p.loadAngle = p.sway(t - p.slideAt) * (1 - phase(t, p.lowerAt, p.handoffAt));
      p.group.rotation.z = p.loadAngle;
      p.group.position.x += Math.sin(p.loadAngle) * p.roof;
      p.group.position.y += (1 - Math.cos(p.loadAngle)) * p.roof;
    } else {
      samplePath(p.delivery, t);
      const y =
        frameLine(p.delivery, t) +
        stance(Math.min(t, p.groundAt - 0.7)) -
        0.03 +
        CARRY_HEIGHT -
        p.base;
      p.group.position.set(
        route.x,
        y + (p.home.y - y) * phase(t, p.settleAt + 0.8, p.groundAt),
        route.z,
      );
    }
  }
  let lastAssemblyTime = -Infinity,
    lastActive = null;
  function assembly(t) {
    t = Math.min(t, placements.at(-1).returnPath.arrive);
    if (t === lastAssemblyTime) return lastActive;
    lastAssemblyTime = t;
    const nextLoad = placements.find((p) => t < p.end);
    const active = nextLoad && t >= nextLoad.start ? nextLoad : undefined;
    const descending = t < CARGO_TOUCHDOWN,
      fall = 1 - phase(t, CARGO_ENTRY, CARGO_TOUCHDOWN);
    cargo.visible = t >= CARGO_ENTRY;
    cargo.position.set(cx, cy + 240 * fall, cz + 30 * fall);
    updatePropulsion(t, fall);
    // The bearing plates reach the ground while the platform still comes down.
    if (pads) pads.press("cargo", cargo.visible ? clamp(1 - (240 * fall) / pads.sink.cargo) : 0);
    pads?.heat("cargo", {
      swept: cargo.visible ? 1 - T.MathUtils.smoothstep(240 * fall, 0.4, 14) : 0,
      melted: cargo.visible ? 1.3 * (cargoHeat?.(t - CARGO_ENTRY) ?? 0) : 0,
      ice: globalThis.BTKGroundHeat?.frozen(t - CARGO_TOUCHDOWN) ?? 0,
      rise: 100, // the deck stands high and to the side: the sky is mirrored
    });
    for (const p of placements) {
      p.group.rotation.z = 0;
      p.loadAngle = 0;
      if (descending) p.group.position.set(p.slot.x, p.slot.y + 240 * fall, p.slot.z + 30 * fall);
      else movePayload(p, t);
    }
    for (let i = 0; i < parts.foundations.length; i++) {
      const p = placements[i];
      parts.foundations[i].visible = t >= CARGO_ENTRY;
      parts.foundations[i].scale.y = 0.12 + 0.88 * phase(t, p.settleAt, p.groundAt);
    }
    for (const p of placements)
      for (const f of p.levelFeet) {
        const extension = 0.08 + 0.92 * phase(t, p.settleAt, p.groundAt);
        f.mesh.scale.y = f.length * extension;
        f.mesh.position.y = f.top - (f.length * extension) / 2;
      }
    carrier.visible = t >= CARGO_ENTRY;
    if (t < CARRIER_RELEASE) {
      const q = phase(t, CARGO_TOUCHDOWN + 1.6, CARRIER_RELEASE),
        base = groundSupport(cx, cz - 7);
      routeYaw = deploy.legs[0].previousYaw;
      routeDistance = 0;
      poseCarrier(cx, cz - 7 + 30 * fall, cy + 240 * fall + (base - cy) * q, q);
    } else if (t < placements[0].start) driveCarrier(deploy, t);
    else if (active) {
      if (t < active.haulAt)
        driveCarrier(active.index ? placements[active.index - 1].returnPath : deploy, t);
      else if (t < active.releaseAt - 0.6) driveCarrier(active.delivery, t);
      else driveCarrier(active.returnPath, t);
    } else {
      const previous = placements.findLast((p) => t >= p.end);
      if (previous) driveCarrier(previous.returnPath, t);
    }
    const clearOfDeck = phase(
      Math.max(Math.abs(carrier.position.x - cx) - 23.2, Math.abs(carrier.position.z - cz) - 40.8),
      0,
      4.0,
    );
    const unloaded = 0.03,
      emptyHeight = 0.63;
    const workingHeight = active
      ? (active.roof - active.base + CARRY_HEIGHT + 1.8 - portalBase) / portalTravel
      : emptyHeight;
    if (active) {
      const lifted = phase(t, active.lowerAt, active.handoffAt);
      const clear = phase(t, active.returnPath.legs[0].end, active.returnPath.legs[0].end + 3);
      const next = placements[active.index + 1];
      const approach = next ? 1 - phase(t, next.start - 10, next.start - 3) : 1;
      portalLift =
        unloaded +
        ((workingHeight - unloaded) * lifted * (1 - clear) +
          (emptyHeight - unloaded) * clear * approach);
    } else {
      const raised = phase(t, CARRIER_RELEASE, CARRIER_RELEASE + 3) * clearOfDeck;
      const approach = nextLoad ? 1 - phase(t, nextLoad.start - 10, nextLoad.start - 3) : 1;
      portalLift = unloaded + (emptyHeight - unloaded) * raised * approach;
    }
    const slingTop = chassis.position.y + portalBase + portalTravel * portalLift - 0.25;
    let headClosure = 1;
    if (active && t < active.haulAt) {
      const roof = active.group.position.y - carrier.position.y + active.roof;
      headClosure = t < active.lowerAt ? 0 : phase(slingTop - roof, 0.75, 1.45);
    } else {
      const receiving = active ? placements[active.index + 1] : nextLoad;
      if (receiving) headClosure = 1 - phase(t, receiving.start - 8, receiving.start - 4);
    }
    const cabRaised = phase(t, CARRIER_RELEASE, CARRIER_RELEASE + 2) * clearOfDeck;
    cab.position.set(0, 4.03 + 1.22 * cabRaised, 15.16);
    const support = active
      ? phase(t, active.handoffAt, active.unhookAt) *
        (1 - phase(t, active.settleAt - 2, active.settleAt + 0.6))
      : 0;
    const shortRig = phase(t, placements[1].releaseAt + 3, placements[1].end - 4);
    shoeFinish.color.copy(cargoContact.color).lerp(shoeDatum, support);
    for (const { shoe, side, station } of saddleShoes) {
      const reach = 0.48 + 3.5 * support;
      shoe.scale.x = reach;
      shoe.position.set(
        side * (5.72 - reach / 2),
        chassis.position.y -
          0.03 +
          CARRY_HEIGHT -
          0.15 +
          (active?.index < 2 ? 0.42 : 0) * support,
        station * (1 - 0.75 * shortRig),
      );
    }
    const deployed =
      phase(t, CARRIER_RELEASE, placements[0].start - 2) *
      (1 - phase(t, placements.at(-1).unhookAt + 3, placements.at(-1).haulAt + 13));
    cradle.poseOutriggers(deployed, outriggerPads);
    if (pads) {
      // They come down over the last part of their reach; the marks stay when they are taken in.
      const down = clamp((phase(t, CARRIER_RELEASE, placements[0].start - 2) - 0.72) / 0.28),
        rest = 3.59 - outriggerPads[0].y,
        above = rest * (1 - down * down * (3 - 2 * down));
      pads.press("outriggers", clamp(1 - above / pads.sink.outriggers));
    }
    for (const line of stowLines) {
      line.visible = t < CARRIER_RELEASE;
      // They end on the girders, whose top lies GIRDER above the middle of the vehicle.
      const bottom = carrier.position.y - cargo.position.y + GIRDER;
      line.position.y = (6.4 + bottom) / 2;
      line.scale.y = Math.max(0.02, 6.4 - bottom);
    }
    const p = nextLoad || placements.at(-1);
    const next = placements[p.index + 1];
    if (t < p.start) {
      const initial = !p.index;
      const x = initial ? cx + (p.slot.x - cx) * phase(t, CARRIER_RELEASE, p.start) : p.slot.x;
      const z = initial ? (p.slot.z - cz) * phase(t, CARRIER_RELEASE, p.start) : p.slot.z - cz;
      gantry.position.x = x - cx;
      setHoist(craneHeight - 1.12, z);
    } else if (t < p.unhookAt) {
      gantry.position.x = p.group.position.x - Math.sin(p.loadAngle) * p.roof - cx;
      const roof = p.group.position.y - cargo.position.y + Math.cos(p.loadAngle) * p.roof;
      setHoist(
        craneHeight - 1.12 + (roof + 0.36 - (craneHeight - 1.12)) * phase(t, p.start, p.hookAt),
        p.slot.z - cz,
        0.26 * phase(t, p.handoffAt, p.unhookAt),
      );
    } else {
      // Pay the load onto the carrier before the empty hook returns.
      const roof = p.carryY + stance(p.unhookAt) - SQUAT - cy + p.roof;
      const retract = phase(t, p.unhookAt, p.haulAt);
      const u = phase(t, p.haulAt + 1, p.end);
      gantry.position.x = p.unloadX - cx + ((next?.slot.x ?? cx) - p.unloadX) * u;
      setHoist(
        roof + 0.36 + (craneHeight - 1.12 - roof - 0.36) * retract,
        p.slot.z - cz + ((next?.slot.z ?? p.slot.z) - p.slot.z) * u,
        0.26 * (1 - retract),
      );
    }
    // The payload-side spreaders keep the four winches at x=±3. For smaller
    // modules the lines angle in toward the x=±2 brackets at the bottom.
    const short = active && active.index >= 2 ? 1 : 0;
    const winchStation = 8 - 6 * shortRig;
    const portalTop = chassis.position.y + portalBase + portalTravel * portalLift;
    porter.poseLift(portalTop, headClosure, winchStation);
    for (let i = 0; i < slings.length; i++) {
      const sling = slings[i],
        carrying = active && t >= active.handoffAt && t < active.releaseAt + 3;
      sling.group.visible = !!carrying;
      if (!carrying) continue;
      const top = active.group.position.y - carrier.position.y + active.liftAnchor;
      const engaged =
        phase(t, active.handoffAt, active.unhookAt) *
        (1 - phase(t, active.releaseAt, active.releaseAt + 3));
      const winchTop = portalTop - porter.winchDrop;
      const bottom = winchTop + (top - winchTop) * engaged;
      const grounded = phase(t, active.groundAt - 0.8, active.groundAt + 1);
      const slack = 0.32 * grounded * (1 - phase(t, active.releaseAt, active.releaseAt + 3));
      shapeSuspension(
        sling,
        porter.rails[i >> 1].rail.position.x,
        winchTop,
        Math.min(winchTop - 0.03, bottom),
        (i % 2 ? 1 : -1) * winchStation,
        (i < 2 ? -1 : 1) * slack,
        (i < 2 ? 1 : -1) * short * engaged,
      );
    }
    for (const payload of placements) {
      const released = phase(t, payload.hookAt, payload.liftAt);
      for (const { jaw, side } of payload.locks) jaw.rotation.z = -side * released * 1.32;
    }
    lastActive = active;
    return active;
  }
  function extend(segment, p) {
    segment.mesh.visible = p > 0;
    segment.mesh.scale.y = Math.max(0.00001, p);
    segment.mesh.position.copy(segment.a).lerp(segment.b, p * 0.5);
  }
  function poseProbeExhaust(p, time, elapsed, altitude = 0) {
    if (elapsed < 0 || elapsed >= CONTACT + 5) {
      if (p.flowActive) p.flow.update(time, "parked", 0, 0);
      p.flowActive = false;
      return;
    }
    if (!p.flow) {
      const outlets = p === crew ? FERRY_DESCENT_OUTLETS : SURVEY_DESCENT_OUTLETS;
      p.flow = createDescentGas(root, p.group, heightAt, tier, outlets, p, dustAt(p.x, p.z));
    }
    const airborne = elapsed < CONTACT;
    p.flow.update(
      time,
      airborne ? "landing" : "deploy",
      airborne ? elapsed : elapsed - CONTACT,
      altitude,
    );
    p.flowActive = true;
  }
  function landProbe(p, time, start, inspect = false) {
    if (!inspect && time < start - 3) {
      p.group.visible = false;
      pads?.press(p.mark, 0);
      heatGround(p, -1, 0);
      poseProbeExhaust(p, time, -1);
      return;
    }
    p.prepare();
    const { gear } = p.rig,
      elapsed = time - start,
      pose =
        elapsed < CONTACT ? gear.approach(elapsed, CONTACT, 110, ease) : gear.at(elapsed - CONTACT),
      altitude = p.rig.stand(pose),
      left = phase(CONTACT - elapsed, 0, CONTACT);
    pads?.press(p.mark, pose.press);
    heatGround(p, elapsed, altitude);
    p.group.position.set(p.x, p.ground + altitude, p.z + 20 * left);
    p.group.visible = time >= start;
    poseProbeExhaust(p, time, elapsed, altitude);
    if (p.ramp) {
      const open = phase(time, start + STAIRS, start + 20);
      const rise = p.toeHeight - p.group.position.y - p.floorY;
      if (p.poseStairs) {
        p.poseStairs(
          open,
          rise,
          phase(time, start + 18.6, start + 20),
          phase(time, start + HATCH, start + OPEN),
        );
        return;
      }
      if (p.bay) {
        // The transfer deck emerges horizontally under the door. Park it below
        // the floor again before returning the heavy work rack to its frame.
        const door = phase(time, start + 16.8, start + 18.5);
        const unload =
          phase(time, start + 18.5, start + 19.35) * (1 - phase(time, start + 34, start + 36));
        const working = phase(time, start + 36, start + 39);
        p.bay.pose(door, working);
        const toes =
          phase(time, start + 19.35, start + 20) * (1 - phase(time, start + 33, start + 34));
        for (const track of p.toeTracks) {
          track.pivot.visible = toes > 0;
          if (!track.pivot.visible) continue;
          const slide = phase(toes, 0, 0.64),
            tilt = phase(toes, 0.64, 1);
          track.pivot.rotation.x = track.mainAngle + (track.angle - track.mainAngle) * tilt;
          track.plate.position.set(0, -0.085 * (1 - tilt), track.length * (1 - slide));
        }
        p.ramp.visible = unload > 0;
        if (unload > 0) p.rig.setRamp(unload, Math.atan2(rise, p.run), p.run, 0, true);
      }
    }
  }
  function update(elapsed, model) {
    clock = Math.max(0, elapsed + clockOffset);
    recordedClock = Math.max(recordedClock, clock);
    if (existing) {
      for (const p of placements) {
        p.group.position.copy(p.home);
        p.group.rotation.z = 0;
        p.loadAngle = 0;
      }
      for (const f of parts.foundations) {
        f.visible = true;
        f.scale.y = 1;
      }
      for (const c of parts.connections) extend(c, 1);
      ready = true;
      serviceLamp.emissiveIntensity =
        0.32 * phase(model.state.time, COMMISSIONING_START, COMMISSIONING_START + 2);
      root.visible = false;
      habitat.group.visible = true;
      crewLanded = true;
      stage = "existing";
      if (model.state.eventAt !== null && crewAt === null) crewAt = clock;
      poseMaintenance(model.state.eventAt !== null && model.equipped !== false ? Infinity : null);
      return;
    }
    const t = clock;
    root.visible = t >= 142;
    habitat.group.visible = t >= CARGO_ENTRY;
    landProbe(b, t, 142);
    poseQ4(t);
    const active = assembly(t);
    updateWheelDust(t);
    trackClock.value = t;
    const pz = b.z - rollOut * phase(t, 162, 169);
    if (t >= 162 && pz !== lastPowerZ) {
      power.position.set(b.x, heightAt(b.x, pz), pz);
      fitTransferCart(b, power, 0);
      lastPowerZ = pz;
    }
    power.visible = t >= 162;
    const unfold = phase(t, 169, 177);
    antenna.scale.y = 0.26 + 0.74 * unfold;
    antennaHead.position.y = antenna.position.y + 1.95 * antenna.scale.y;
    for (const w of wings) {
      w.hinge.rotation.z = w.side * (Math.PI / 2) * (1 - unfold);
      w.tip.rotation.z = -w.side * Math.PI * (1 - unfold);
    }
    tool.visible = t >= 167;
    const allPlaced = placements.every((p) => p.group.position.distanceTo(p.home) < 0.001);
    for (let i = 0; i < parts.connections.length; i++) {
      const segment = parts.connections[i];
      extend(segment, allPlaced ? phase(t, connectionAt + i, connectionAt + 6 + i) : 0);
    }
    const paidOut = cablePayout(t);
    for (const segment of cableSegments)
      extend(segment, t >= cableEnd ? 1 : clamp((paidOut - segment.offset) / segment.length));
    positionTool(t, paidOut);
    // The cart aligns, advances axially to mate, then leaves the cable connected.
    const insertion =
      phase(t, connectionAt + 1, connectionAt + 6) *
      (1 - phase(t, connectionAt + 11, connectionAt + 15));
    const alignment =
      phase(t, connectionAt - 4, connectionAt + 1) *
      (1 - phase(t, connectionAt + 12, connectionAt + 16));
    coupling.position.y = 1.61 + alignment * (recovery.home.y + 4.65 - tool.position.y - 1.61);
    coupling.position.z = -0.85 - insertion * 0.38;
    const stroke = Math.max(0.08, coupling.position.y - 1.2);
    actuator.scale.y = stroke;
    actuator.position.y = 1.2 + stroke * 0.5;
    checks.power =
      allPlaced &&
      t >= connectionAt + 8 &&
      cableSegments.every((segment) => segment.mesh.scale.y === 1);
    const connected =
      checks.power && parts.connections.every((segment) => segment.mesh.scale.y === 1);
    // Authored acceptance sequence: pressure-difference hold and fan run-up.
    // Both clocks are relative to final coupling; checkpoint seeks are deterministic.
    const hold = Math.max(0, Math.min(6, t - connectionAt - 15));
    const retainedPressure = Math.exp(-0.0015 * hold);
    checks.seal = connected && hold === 6 && retainedPressure >= 0.98;
    const fanTime = Math.max(0, t - connectionAt - 21);
    const airFlow = 1 - Math.exp(-fanTime / 0.85);
    checks.ventilation = checks.seal && airFlow >= 0.98;
    ready = checks.ventilation && t >= readyAt;
    // Two acknowledgement cues, both conditional on a complete line. The
    // delay depicts equipment startup, not electrical propagation time.
    powerIndicator.emissiveIntensity = checks.power
      ? 0.9 * phase(t, connectionAt + 8, connectionAt + 9)
      : 0;
    serviceLamp.emissiveIntensity = checks.power
      ? 1.35 * phase(t, connectionAt + 9.2, connectionAt + 11)
      : 0;
    crewAt =
      ready && model.state.eventAt !== null
        ? Math.max(readyAt, readyAt + model.state.eventAt - COMMISSIONING_START)
        : null;
    crew.group.visible = crewAt !== null && t >= crewAt;
    crewLanded = false;
    hatchOpen = 0;
    if (crewAt === null) {
      pads?.press(crew.mark, 0);
      heatGround(crew, -1, 0);
      poseProbeExhaust(crew, t, -1);
    } else {
      landProbe(crew, t, crewAt);
      crewLanded = t >= crewAt + CONTACT;
      hatchOpen = phase(t, crewAt + HATCH, crewAt + OPEN);
    }
    poseMaintenance(crewAt === null ? null : t - crewAt);
    // Every caption has one short English line under the Korean one.
    if (t < 142) {
      stage = "survey";
      say("", "");
    } else if (t < CARGO_ENTRY) {
      stage = "support-landing";
      if (!siteChecks || t < 150)
        say("정착 지원 기체 TR-Q3·TR-Q4 착륙", "Support craft TR-Q3 and TR-Q4 landing");
      else if (t < 156) say(siteChecks.siteReading, siteChecks.siteEn);
      else say(siteChecks.foundationReading, siteChecks.foundationEn);
    } else if (t < CARGO_TOUCHDOWN) {
      stage = "cargo-landing";
      say(
        "TR-X01의 화물을 실은 CRADLE 하강 중",
        "CRADLE descending with cargo from TR-X01",
      );
    } else if (t < placements[0].start) {
      stage = "carrier-deployment";
      if (t < CARRIER_RELEASE) say("CRADLE 착륙", "CRADLE has landed");
      else say("운반차 PORTER 전개", "The carrier PORTER rolls out");
    } else if (t < connectionAt) {
      stage = "placement";
      if (q4Run.framing(t)) say(q4Run.caption(t), q4Run.captionEn(t));
      else if (!active) say("PORTER · 다음 화물 인수 준비", "PORTER · ready for the next load");
      else {
        const load = loadNames[active.index],
          loadEn = loadNamesEn[active.index];
        if (t < active.haulAt) say(load + " · PORTER에 인계", loadEn + " · handed to PORTER");
        else if (t < active.settleAt) say(load + " 운반", loadEn + " · on the move");
        else if (t < active.releaseAt + 3) say(load + " 설치", loadEn + " · being set in place");
        else if (t >= cableStart)
          say("회수 설비까지 전력선 연결 중", "Laying the power line to the recovery plant");
        else if (t >= q4Run.start) say(q4Run.caption(t), q4Run.captionEn(t));
        else say("PORTER · 다음 화물을 받으러 복귀 중", "PORTER · going back for the next load");
      }
    } else if (!ready) {
      stage = "connection";
      if (!checks.power) say("배관과 전력선 연결 중", "Connecting pipes and power lines");
      else if (!connected || hold === 0)
        say("전력 공급 확인 · 기밀 시험 준비", "Power is on · preparing the air-tightness test");
      else if (!checks.seal)
        say("거주 모듈 기밀 시험 중", "Testing whether the habitat is airtight");
      else
        say(
          "기밀 시험 통과 · 환기 시험 중",
          "Air-tightness test passed · testing the ventilation",
        );
    } else if (crewAt === null || t < crewAt) {
      stage = "commissioning";
      // Convert the live grid sum with the same cell area used by the archive.
      // A coarse readout stays quiet as the pump starts and stops.
      const kilograms = model.state.stored * (SITE.size / (GRID - 1)) ** 2;
      const tenths = Math.floor(kilograms / 100);
      const tonnes = (tenths / 10).toFixed(1);
      if (plan && model.state.time < COMMISSIONING_START + 6) {
        const [reason, reasonEn] =
          plan.water === "repeat"
            ? ["수화 신호 편차", "Uneven hydration signal"]
            : plan.water === "unknown"
              ? ["비교 자료 부족", "Too little data to compare"]
              : ["물 회수 설비 시험", "Testing the water recovery plant"];
        say(
          `${reason} · 펌프 유량 ${plan.flow}% 설정`,
          `${reasonEn} · pump flow set to ${plan.flow}%`,
        );
      } else if (plan && model.state.stableFor > 0) {
        const held = `${Math.min(plan.stableSeconds, Math.floor(model.state.stableFor + 1e-7))}/${plan.stableSeconds}`;
        say(
          `저수량 ${tonnes} t · 축전지 충전율·가열 구역 온도 확인 중 ${held}초`,
          `${tonnes} t of water stored · checking battery and heater ${held} s`,
        );
      } else if (kilograms <= 0)
        say(
          "환기 시험 통과 · 물 회수 설비 시험 가동",
          "Ventilation test passed · trial run of the water recovery plant",
        );
      else if (tenths < 3)
        say("물 회수 시작 · 저수조로 유입 중", "Water recovery begins · filling the tank");
      else if (model.state.stableFor > 0)
        say(
          `저수량 ${tonnes} t · 축전지 충전율·가열 구역 온도 확인 중`,
          `${tonnes} t of water stored · checking battery and heater`,
        );
      else
        say(
          `저수량 ${tonnes} t · 물 회수 설비 시험 중`,
          `${tonnes} t of water stored · testing the recovery plant`,
        );
    } else if (!crewLanded) {
      stage = "crew-landing";
      if (t < crewAt + CREW_SHOT) say("생명유지 설비 시험 통과", "Life support tests passed");
      else if (t < crewAt + 6.5) say("H-01 · TR-X05에서 출발", "H-01 leaves TR-X05");
      else
        say(
          "H-01 · 첫 정착 대원을 태우고 하강 중",
          "H-01 descending with the first settlers on board",
        );
    } else if (hatchOpen < 1) {
      stage = "crew-access";
      if (t < crewAt + STAIRS) say("H-01 착륙", "H-01 has landed");
      else if (t < crewAt + HATCH)
        say("승하선 계단 전개 및 고정", "The boarding stairs unfold and lock");
      else say("외부 기밀문 개방", "The outer airlock door opens");
    } else if (serviceTime >= MAINTENANCE_SHOT.begin && serviceTime < MAINTENANCE_SHOT.end) {
      stage = "crew-maintenance";
      if (serviceTime < MAINTENANCE_SHOT.parked)
        say("TR-W01·TR-W02 · 거주 모듈로 이동", "TR-W01 and TR-W02 drive to the habitat");
      else
        say(
          "TR-W01·TR-W02 · 외부 연결부 점검",
          "TR-W01 and TR-W02 check the outside connections",
        );
    } else {
      stage = "operating";
      say("", "");
    }
  }
  function say(ko, en) {
    caption = ko;
    captionEn = en;
  }
  const observer = new T.PerspectiveCamera(),
    aim = new T.Vector3(),
    pos = new T.Vector3(),
    detailAim = new T.Vector3(),
    detailPos = new T.Vector3(),
    ferryCloseup = new T.Vector3(crew.x - 9, crew.ground + 5.5, crew.z - 15);
  // Soft min(max(x, 0), span): exact outside +-h of each stop, C1 inside.
  const railStops = (x, span, h) => {
    const low = x <= -h ? 0 : x >= h ? x : ((x + h) * (x + h)) / (4 * h);
    const room = span - low;
    return room >= h ? low : room <= -h ? span : span - ((room + h) * (room + h)) / (4 * h);
  };
  // Over the last metre the view no longer rides on the hull, so the legs are seen to give.
  function aimHeight({ group, ground }) {
    const height = Math.max(0, group.position.y - ground);
    return height < 1 ? (height * height) / 2 : height - 0.5;
  }
  function frame(camera) {
    if (existing || clock < 142) return;
    // An overview keeps A/B/C and the installation site in a single terrain frame.
    // Move closer only to make the load-to-ground relationship legible.
    const close = phase(clock, 170, 178),
      wide = phase(clock, connectionAt + 15, readyAt);
    const q = close * (1 - wide),
      narrow = arrivalNarrow(camera.aspect);
    const base = heightAt(-1415, 3335);
    pos.set(-1580 + 30 * q, base + 110 - 30 * q, 3565 - 25 * q);
    aim.set(
      -1415 - 15 * q + 32 * wide,
      base + 34 + 40 * (1 - phase(clock, 178, CARGO_TOUCHDOWN)) * q + 14 * wide,
      3320 + 45 * q + 68 * wide,
    );
    // Pan along the basin between the northern shelf and the fixed habitat.
    // The rail eases into its end stops instead of halting or starting at the
    // carrier's full speed (0 to 10 m/s in one frame before).
    const follow = q * railStops(carrier.position.z - 3378, 86, 14);
    pos.z += follow;
    aim.z += follow;
    // Look along the shelf so the feet and the open apron share a low horizon.
    const landingView = phase(clock, 163, 169) * (1 - phase(clock, 190, 196));
    detailAim.set(cx, cy + 15, cz);
    detailPos.set(cx - 75, cy + 53, cz + 124);
    aim.lerp(detailAim, landingView);
    pos.lerp(detailPos, landingView);

    // Teach the unloading motion once from a stationary viewpoint.
    const first = placements[0];
    const loadView =
      phase(clock, first.start - 6, first.start + 2) *
      (1 - phase(clock, first.unhookAt, first.haulAt + 8));
    detailAim.set((cx + first.unloadX) / 2, cy + 17, first.slot.z);
    detailPos.set(cx - 81, cy + 43, cz + 79);
    aim.lerp(detailAim, loadView);
    pos.lerp(detailPos, loadView);

    // Cuts instead of two 220 m swoops (70 m/s, 3 g) in and out of the detail.
    const connectView = clock >= connectionIn && clock < connectionOut ? 1 : 0;
    const connectAim =
      phase(clock, placements[3].releaseAt + 3, connectionIn) *
      (1 - phase(clock, connectionOut, connectionOut + 7));
    detailAim.set(-1425, heightAt(-1425, 3306) + 4, 3306);
    detailPos.set(-1505, detailAim.y + 39, 3369);
    aim.lerp(detailAim, connectAim);
    pos.lerp(detailPos, connectView);
    let cameraClearance = 12;
    const q4View = q4Run.framing(clock);
    // Centre the same feature on both sides of each cut, without flying the eye
    // across the work site. Ease the wide shot into and out of that framing.
    const [rollIn, rollOut, gripIn, gripOut] = q4Run.cuts;
    const grip = clock >= (rollOut + gripIn) * 0.5;
    const inTime = grip ? gripIn : rollIn,
      outTime = grip ? gripOut : rollOut;
    const q4Aim = phase(clock, inTime - 7, inTime) * (1 - phase(clock, outTime, outTime + 7));
    if (q4Aim > 0) {
      const probe = c.group.position;
      if (grip) {
        // From the west shoulder, the opening between the pressure hull and
        // recovery skid silhouettes the gripper against the ground.
        detailAim.set(probe.x, probe.y + 2.1, probe.z + 2.5);
        detailPos.set(probe.x - 16, probe.y + 6, probe.z + 4);
      } else {
        detailAim.set(probe.x, probe.y + 2.1, probe.z);
        detailPos.set(probe.x - 12.7, probe.y + 6.2, probe.z - 17.4);
      }
      aim.lerp(detailAim, q4Aim);
      pos.lerp(detailPos, q4View);
      cameraClearance += (3 - cameraClearance) * q4View;
    }
    if (crewAt !== null) {
      // Cut to the ferry instead of a 270 m flight. With the maintenance shot
      // the overview comes back only behind that shot's own cut.
      const leaveAt = crewAt + (maintenance ? MAINTENANCE_SHOT.cut + 1 : 27.5);
      const arrivalView = clock >= crewAt + CREW_SHOT && clock < leaveAt ? 1 : 0;
      const arrivalAim = phase(clock, crewAt, crewAt + CREW_SHOT) * (clock < leaveAt ? 1 : 0);
      // Follow the descending capsule, then settle low enough to see the
      // four outlets clear the dust before resuming the airlock view.
      const approach = phase(clock, crewAt + 5.0, crewAt + 14.1);
      const handoff = phase(clock, crewAt + CONTACT + 2, crewAt + 21);
      detailAim.copy(crew.group.position);
      detailAim.y = crew.ground + aimHeight(crew) + 3 - 0.65 * approach * (1 - handoff);
      detailPos.set(
        crew.x - 32 + 24 * approach,
        crew.ground + 16 - 13.6 * approach,
        crew.z - 40 + 28 * approach,
      );
      detailPos.lerp(ferryCloseup, handoff);
      // Preserve horizontal clearance for the outriggers on narrow phones.
      const clearance = (1.1 - 0.48 * narrow) / Math.max(0.1, camera.aspect);
      if (clearance > 1) detailPos.sub(detailAim).multiplyScalar(clearance).add(detailAim);
      cameraClearance -= (10.2 * approach - 2.2 * handoff) * arrivalView;
      aim.lerp(detailAim, arrivalAim);
      pos.lerp(detailPos, arrivalView);
      if (maintenance && serviceTime >= MAINTENANCE_SHOT.begin) {
        // Cut from open airlock to the crew at the habitat apron. The unseen
        // transfer takes place between shots, rather than as a fast camera flight.
        // Hard cuts both ways; the way out meets the habitat view (departure - 5.5).
        const inspection =
          serviceTime >= MAINTENANCE_SHOT.cut && serviceTime < MAINTENANCE_SHOT.departure - 5.5
            ? 1
            : 0;
        const car = maintenance.position;
        detailAim.set(car.x + 0.85, car.y + 1.32, car.z);
        detailPos.set(car.x - 6.3, car.y + 3.45, car.z - 8.6);
        aim.lerp(detailAim, inspection);
        pos.lerp(detailPos, inspection);
        cameraClearance += (2 - cameraClearance) * inspection;
      }
    }
    const haul = haulShots.find((shot) => clock >= shot.from && clock < shot.to);
    if (haul) {
      const { at, eye, look } = haul;
      aim.set(at.x + look[0], railHeight(at.x, at.z) + look[1], at.z + look[2]);
      if (haul.post) pos.set(eye[0] + 26 * narrow, 0, eye[2]);
      else {
        pos.set(at.x + eye[0], aim.y, at.z + eye[2]);
        pos.lerpVectors(aim, pos, 1 + 1.1 * narrow);
      }
      pos.y = railHeight(pos.x, pos.z) + eye[1];
      cameraClearance = 1.4;
    } else if (narrow > 0) pos.lerpVectors(aim, pos, 1 + 0.9 * narrow);
    pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + cameraClearance);
    observer.position.copy(pos);
    observer.up.set(0, 1, 0);
    observer.lookAt(aim);
    // The page change is the cut: no 8 s flight from the arrival rest view.
    const blend = 1;
    camera.position.lerp(pos, blend);
    camera.quaternion.slerp(observer.quaternion, blend);
    camera.fov = camera.fov * (1 - blend) + (48 + 2 * narrow) * blend;
    camera.near = 0.5;
    camera.updateProjectionMatrix();
  }
  return {
    root,
    get b() {
      if (existing) b.prepare();
      else landProbe(b, clock, 142, true);
      return b;
    },
    get c() {
      if (existing) c.prepare();
      else poseQ4(clock, true);
      return c;
    },
    cargo,
    carrier,
    power,
    tool,
    get crew() {
      if (crewAt !== null && !existing) landProbe(crew, clock, crewAt, true);
      else {
        crew.prepare();
        crew.group.visible = false;
      }
      return crew;
    },
    placements,
    update,
    frame,
    get ready() {
      return ready;
    },
    get crewLanded() {
      return crewLanded;
    },
    get crewAccessReady() {
      return existing || hatchOpen === 1;
    },
    get serviceMoving() {
      return serviceTime >= MAINTENANCE_SHOT.begin && serviceTime <= MAINTENANCE_SHOT.coupled;
    },
    get serviceCutTime() {
      return existing || crewAt === null ? Infinity : crewAt - clockOffset + MAINTENANCE_SHOT.cut;
    },
    editStep(dt) {
      if (!existing) {
        for (const { out, back } of emptyReturns) {
          if (clock < out && clock + dt >= out) return dt + (back - out);
        }
      }
      return dt;
    },
    // Continuous atmospheric time even when a viewer seeks into an old return.
    get omitted() {
      if (existing) return 0;
      let duration = 0;
      for (const { out, back } of emptyReturns) {
        duration += Math.max(0, Math.min(clock, back) - out);
      }
      return duration;
    },
    get cutVeil() {
      if (existing) return 0;
      let veil = 0;
      for (const { out, back } of emptyReturns) {
        if (clock <= out || clock >= back)
          veil = Math.max(veil, transitionVeil(clock, clock <= out ? out : back));
      }
      for (const at of focusCuts) veil = Math.max(veil, transitionVeil(clock, at));
      if (crewAt !== null) {
        veil = Math.max(
          veil,
          transitionVeil(clock, crewAt + CREW_SHOT),
          transitionVeil(clock, crewAt + MAINTENANCE_SHOT.departure - 5.5),
        );
      }
      return veil;
    },
    advanceEndingService(seconds) {
      if (!existing && crewAt !== null) poseMaintenance(clock - crewAt + seconds);
    },
    get captionEn() {
      return captionEn;
    },
    get caption() {
      return caption;
    },
    physicsTime(elapsed, origin = 0) {
      if (existing) return origin + elapsed;
      return clock >= readyAt && ready ? COMMISSIONING_START + clock - readyAt : 0;
    },
    departureAt() {
      return crewAt === null
        ? Infinity
        : Math.max(crewAt + (existing ? 32 : MAINTENANCE_SHOT.departure), clockOffset) -
            clockOffset;
    },
    save() {
      return { version: 2, existing, elapsed: recordedClock, clockOffset };
    },
    snapshot() {
      return {
        ...this.save(),
        elapsed: clock,
        readyAt,
        connectionAt,
        omitted: this.omitted,
        plan: placements.map((p) => ({
          start: p.start,
          slideAt: p.slideAt,
          lowerAt: p.lowerAt,
          handoffAt: p.handoffAt,
          groundAt: p.groundAt,
          haulAt: p.haulAt,
          settleAt: p.settleAt,
          releaseAt: p.releaseAt,
          end: p.end,
        })),
        stage,
        ready,
        crewAt,
        crewLanded,
        hatchOpen,
        maintenance: maintenance?.snapshot() ?? null,
        q4Service: q4Run.snapshot(clock),
        crewAccessReady: existing || hatchOpen === 1,
        commissioned: ready,
        habitatChecks: { ...checks },
        ...(siteChecks ? { testPlan: { ...plan }, siteChecks: { ...siteChecks } } : {}),
        carrier: carrier.position.toArray(),
        cargo: cargo.position.toArray(),
        loadResponse: {
          angles: placements.map((p) => p.loadAngle || 0),
          hoistSlack: hoist.slack,
          slingSlack: slings.map((s) => (s.group.visible ? s.slack : 0)),
          wheelDistance: carrierWheelDistance,
          wheelRotations: wheels.map((w) => w.rotation.x),
          arcDistance: deploy.arcTotal,
          nominalDistance: deploy.total,
        },
        propulsion: {
          clock: propulsion.clock,
          verticalAcceleration: propulsion.verticalAcceleration,
          throttle: propulsion.throttle,
          pods: propulsion.pods.map((p) => ({ ...p })),
        },
        crewVisible: crew.group.visible,
        modules: placements.map((p) => ({
          name: p.name,
          atTarget: p.group.position.distanceTo(p.home) < 0.001,
          position: p.group.position.toArray(),
          target: p.home.toArray(),
        })),
        supportCount: 2,
        siteSurveyors: 3,
        totalSurveyors: 4,
        largeCargoSeparate: true,
        installed: placements.filter((p) => p.group.position.distanceTo(p.home) < 0.001).length,
      };
    },
  };
}

// works/shared/shadow-budget.js
function createShadowBudget(renderer2, tier2) {
  let last = -Infinity,
    lastKey = null,
    updates = 0,
    reuses = 0;
  return {
    update(seconds2, key2, { moving = true, close = false } = {}) {
      if (tier2 !== "low") return;
      const changed = key2 !== lastKey || seconds2 < last;
      const due = moving && seconds2 - last >= 1 / (close ? 30 : 15) - 1e-3;
      renderer2.shadowMap.autoUpdate = false;
      if (changed || due || renderer2.shadowMap.needsUpdate) {
        renderer2.shadowMap.needsUpdate = true;
        last = seconds2;
        lastKey = key2;
        updates++;
      } else reuses++;
    },
    snapshot: () => ({
      mode: tier2 === "low" ? "scheduled" : "authored",
      updates,
      reuses,
    }),
  };
}

// works/first_dawn/fleet-lod.js
function createFleetLOD(fleet, tier) {
  const threshold = { low: 200, mid: 140, high: 100 }[tier];
  // The cylinder/clevis diameter and service strokes fall below one pixel at
  // the far cutoff. Keep both wing skins, the full spine and the bearing mounts.
  const smallHardware = new Set([
    "wing-actuator-barrels",
    "wing-actuator-rods",
    "wing-moving-knuckles-and-clevises",
    "wing-actuator-fixed-clevises",
    "wing-access-seams",
  ]);
  const data = fleet.map((ship) => {
    const radius = new Box3().setFromObject(ship).getBoundingSphere(new Sphere()).radius;
    const owners = [],
      near = [],
      far = [],
      fine = new Set();
    ship.traverse((object) => {
      if (object.isGroup) owners.push(object);
      if (
        object.visible &&
        (object.isMesh || object.isLineSegments) &&
        (object.userData.distantOmit ||
          object.userData.vehicleMarking ||
          smallHardware.has(object.name))
      ) {
        fine.add(object);
      }
    });
    for (const owner of owners) {
      const batches = new Map();
      for (const mesh of [...owner.children]) {
        if (!mesh.isMesh || fine.has(mesh)) continue;
        if (
          mesh.isInstancedMesh ||
          mesh.userData.fabrication ||
          Array.isArray(mesh.material) ||
          mesh.material.transparent ||
          !mesh.visible
        )
          continue;
        const attributes = Object.entries(mesh.geometry.attributes)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(
            ([name, attribute]) =>
              `${name}/${attribute.itemSize}/${attribute.normalized}/${attribute.array.constructor.name}`,
          )
          .join(",");
        const key = [
          [mesh.material.uuid, mesh.castShadow, mesh.receiveShadow, !!mesh.geometry.index],
          attributes,
        ].join(":");
        if (!batches.has(key)) batches.set(key, []);
        batches.get(key).push(mesh);
      }
      for (const meshes of batches.values()) {
        if (meshes.length < 2) continue;
        const geometries = meshes.map((mesh) => {
          mesh.updateMatrix();
          const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrix);
          geometry.clearGroups();
          return geometry;
        });
        const merged = mergeGeometries(geometries);
        geometries.forEach((geometry) => geometry.dispose());
        if (!merged) continue;
        const proxy = new Mesh(merged, meshes[0].material);
        proxy.name = "distant-hull-batch";
        proxy.castShadow = meshes[0].castShadow;
        proxy.receiveShadow = meshes[0].receiveShadow;
        proxy.visible = false;
        proxy.userData.blueprintOmit = true;
        owner.add(proxy);
        near.push(...meshes);
        far.push(proxy);
      }
    }
    return { ship, radius, near, far, fine: [...fine], distant: false };
  });
  const position = new Vector3();
  return {
    update(camera, height, subject = -1) {
      fleet.forEach((ship, index) => {
        const entry = data[index];
        ship.getWorldPosition(position);
        const scale = Math.max(ship.scale.x, ship.scale.y, ship.scale.z);
        const pixels =
          (entry.radius * scale * camera.projectionMatrix.elements[5] * height) /
          Math.max(1, position.distanceTo(camera.position));
        // A returning close-up takes full detail immediately; ordinary distance
        // transitions have a dead band so small camera movements cannot flicker.
        const cutoff = entry.distant ? threshold * 1.1 : threshold;
        const distant = index !== subject && pixels < cutoff;
        if (distant === entry.distant) return;
        entry.distant = distant;
        entry.near.forEach((mesh) => {
          mesh.visible = !distant;
        });
        entry.fine.forEach((mesh) => {
          mesh.visible = !distant;
        });
        entry.far.forEach((mesh) => {
          mesh.visible = distant;
        });
      });
    },
    snapshot: () =>
      data.map((entry) => ({
        distant: entry.distant,
        nearCalls: entry.near.length + entry.fine.length,
        farCalls: entry.far.length,
      })),
  };
}

// works/shared/performance-policy.js
function performanceTier(
  params2 = new URLSearchParams(globalThis.location?.search || ""),
  device = globalThis.navigator || {},
  viewport = globalThis,
) {
  const forced = params2.get("quality");
  if (["high", "mid", "low"].includes(forced)) return forced;
  if (params2.has("terminal") || forced === "critical") return "low";
  if (params2.has("full")) return "high";
  const coarse = viewport.matchMedia?.("(any-pointer: coarse)").matches;
  const mobile =
    /Android|iPhone|iPad|iPod/i.test(device.userAgent || "") ||
    (device.maxTouchPoints > 0 && coarse);
  if (mobile || (viewport.innerWidth || 1024) < 700) return "low";
  return (device.hardwareConcurrency || 4) >= 8 && (device.deviceMemory ?? 8) >= 8 ? "high" : "mid";
}
var FramePacer = class {
  constructor(tier2, dpr, onResolution = () => {}, { minimum = tier2 === "low" ? 0.6 : 0.8 } = {}) {
    this.fps = tier2 === "low" ? 30 : 60;
    this.interval = 1e3 / this.fps;
    this.dpr = dpr;
    this.minimum = minimum;
    this.onResolution = onResolution;
    this.samples = [];
    this.frames = 0;
    this.changes = 0;
    this.p95 = 0;
    this.cooldown = 0;
    this.reset();
  }
  reset() {
    this.last = null;
    this.next = null;
    this.samples.length = 0;
  }
  step(now3) {
    if (this.next !== null && now3 < this.next - 0.5) return null;
    const elapsed = this.last === null ? this.interval : now3 - this.last;
    this.last = now3;
    this.next = this.next === null ? now3 + this.interval : this.next + this.interval;
    if (this.next <= now3) this.next = now3 + this.interval;
    this.frames++;
    this.samples.push(elapsed);
    if (this.samples.length >= this.fps * 3) {
      this.samples.sort((a, b) => a - b);
      // One long stall (a shader build, a returning tab) is not a slow device: a frame counts for three at most.
      const mean =
        this.samples.reduce((sum, value) => sum + Math.min(value, this.interval * 3), 0) /
        this.samples.length;
      this.p95 = this.samples[Math.floor(this.samples.length * 0.95)];
      if (now3 >= this.cooldown && mean > this.interval * 1.22 && this.dpr > this.minimum) {
        this.dpr = Math.max(this.minimum, Math.round((this.dpr - 0.1) * 100) / 100);
        this.onResolution(this.dpr);
        this.changes++;
        this.cooldown = now3 + 1e4;
      }
      this.samples.length = 0;
    }
    return Math.min(0.1, Math.max(0, elapsed / 1e3));
  }
  snapshot() {
    return {
      targetFPS: this.fps,
      renderedFrames: this.frames,
      dpr: this.dpr,
      p95: this.p95,
      resolutionChanges: this.changes,
    };
  }
};

// works/shared/landing-kinematics.js
var LANDING_MECHANICS = Object.freeze({
  minimumLength: 1.65,
  reachMargin: 0.015,
});
function poseLandingLeg(leg, foot, compression = 0, fold = 0) {
  const angle = Math.atan2(leg.shoulder[2], leg.shoulder[0]);
  const cx = Math.cos(angle),
    cz = Math.sin(angle);
  const r0 = Math.hypot(leg.shoulder[0], leg.shoulder[2]);
  const r1 = Math.hypot(foot[0], foot[2]);
  const dx2 = r1 - r0,
    dy = foot[1] - leg.shoulder[1];
  const distance = Math.max(1e-6, Math.hypot(dx2, dy));
  const upper = leg.upperLength;
  const lower = Math.max(
    LANDING_MECHANICS.minimumLength,
    leg.lowerRest - compression,
    Math.abs(distance - upper) + LANDING_MECHANICS.reachMargin,
  );
  leg.lowerExtension = lower;
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  const radius = r0 + (dx2 / distance) * along - (dy / distance) * height;
  const y = leg.shoulder[1] + (dy / distance) * along + (dx2 / distance) * height;
  leg.a.set(...leg.shoulder);
  leg.b.set(cx * radius, y, cz * radius);
  leg.c.set(...foot);
  leg.render(fold);
}
// All legs for a hull at `pose` (assets/runtime/landing-load-*.js): feet on their spot of ground, or
// hanging with the leg out at full length, `rest` below the loaded pose. reach 0: every leg equally
// long as in flight, 1: each one has found the height of its own ground.
function poseLandingGear(legs, pose, rest, reach = 1) {
  for (const leg of legs) {
    const hang = MathUtils.lerp(leg.foot[1], leg.deployedFoot[1], reach) - rest;
    const foot = BTKLandingLoad.placeFoot(leg, pose, rest, hang);
    poseLandingLeg(leg, foot, Math.max(0, foot[1] - leg.deployedFoot[1]));
  }
}

// works/shared/aerospace-textures.js
var cache = /* @__PURE__ */ new Map();
var AEROSPACE_FINISH = Object.freeze({
  white: { color: 14211541, roughness: 0.76, metalness: 0.025, bump: 15e-4 },
  aluminum: { color: 11909561, roughness: 0.62, metalness: 0.86, bump: 6e-4 },
  steel: { color: 10267054, roughness: 0.42, metalness: 0.92, bump: 8e-4 },
  titanium: { color: 7831947, roughness: 0.7, metalness: 0.62, bump: 1e-3 },
  foil: { color: 11967064, roughness: 0.48, metalness: 0.86, bump: 9e-3 },
  thermal: { color: 2435888, roughness: 0.92, metalness: 0.03, bump: 3e-3 },
  rubber: { color: 2106151, roughness: 0.96, metalness: 0, bump: 18e-4 },
  radiator: { color: 12897482, roughness: 0.68, metalness: 0.18, bump: 1e-3 },
  cmc: { color: 2895406, roughness: 0.82, metalness: 0.06, bump: 0.0032 },
  aerogel: { color: 13225425, roughness: 0.95, metalness: 0, bump: 0.0038 },
  mesh: { color: 10986654, roughness: 0.55, metalness: 0.72, bump: 0.0012 },
});
var fract = (x) => x - Math.floor(x);
var clamp2 = (x) => Math.max(0, Math.min(1, x));

let finishLattice;
function getFinishLattice() {
  if (finishLattice) return finishLattice;
  finishLattice = new Uint16Array(128 * 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++)
      finishLattice[y * 128 + x] = Math.round(
        fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453) * 65535,
      );
  return finishLattice;
}
function surfaceFinishNoise(field, u, v, cells) {
  const x = u * cells,
    y = v * cells;
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const a = fx * fx * (3 - 2 * fx),
    b = fy * fy * (3 - 2 * fy);
  const nextX = ix + 1 === cells ? 0 : ix + 1;
  const row = iy * 128,
    nextRow = iy + 1 === cells ? 0 : row + 128;
  const top = field[row + ix] * (1 - a) + field[row + nextX] * a;
  const bottom = field[nextRow + ix] * (1 - a) + field[nextRow + nextX] * a;
  return (top + (bottom - top) * b) / 65535;
}
function aerospaceTextures(kind, tier2 = "mid") {
  const key2 = kind + ":" + tier2;
  if (cache.has(key2)) return cache.get(key2);
  const size = { high: 512, mid: 256, low: 128 }[tier2] ?? 256;
  const color = new Uint8Array(size * size * 4),
    data = new Uint8Array(size * size * 4);
  const lattice = getFinishLattice();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size,
        n = lattice[Math.floor(v * 128) * 128 + Math.floor(u * 128)] / 65535;
      const broad = surfaceFinishNoise(lattice, u, v, 8),
        fine = surfaceFinishNoise(lattice, u, v, 48),
        finishField = surfaceFinishNoise(lattice, fract(u + 0.317), fract(v + 0.619), 13);
      let tone = 1,
        height = 0.5,
        rough = 0.9,
        tint = 0;
      if (kind === "foil") {
        // Broad tension folds intersect smaller compressed creases. Lighting is
        // derived from relief; dark diagonal bands are never painted into albedo.
        const warp = (broad - 0.5) * 0.65;
        const fold = Math.sin(2 * Math.PI * (u * 4 + v * 2 + warp));
        const cross = Math.sin(2 * Math.PI * (v * 9 - u * 3 + warp * 0.55));
        const crease = Math.exp(-Math.abs(fold) * 15),
          crinkle = Math.exp(-Math.abs(cross) * 12);
        height = clamp2(
          0.5 + fold * 0.19 + cross * 0.065 - crease * 0.2 - crinkle * 0.065 + (fine - 0.5) * 0.05,
        );
        tone = 0.956 + (broad - 0.5) * 0.03;
        rough = clamp2(
          0.72 + (broad - 0.5) * 0.23 + crease * 0.19 + crinkle * 0.11 + (finishField - 0.5) * 0.09,
        );
        tint = (broad - 0.5) * 0.025;
      } else if (
        kind === "aluminum" ||
        kind === "steel" ||
        kind === "ship-steel" ||
        kind === "ship-titanium"
      ) {
        // Brushing is carried mainly by relief and roughness, not painted highlights.
        // Irregular machining passes replace a repeated sinusoidal rib pattern.
        // Independent finish variation changes reflection without painting stains.
        const machining = (surfaceFinishNoise(lattice, 0, v, 64) - 0.5) * 0.32;
        const brush = (surfaceFinishNoise(lattice, u, v, 64) - 0.5) * 0.04 + machining;
        const scratch =
          Math.pow(Math.max(0, Math.sin(2 * Math.PI * (v * 23 + u))), 42) *
          Math.max(0, broad - 0.57);
        tone = 0.962 + (broad - 0.5) * 0.04 - scratch * 0.06;
        height = 0.5 + brush * 0.033 + machining * 0.02 + (fine - 0.5) * 0.01 - scratch * 0.08;
        rough = clamp2(
          (kind.endsWith("steel") ? 0.82 : 0.9) +
            brush * 0.32 +
            (finishField - 0.5) * 0.17 +
            scratch * 0.18,
        );
        tint = (broad - 0.5) * (kind.includes("titanium") ? 0.042 : 0.014);
      } else if (kind === "titanium" || kind === "mesh") {
        // H1 material system: bead-blasted Ti-6Al-4V (and drawn NiTi wire) scatter
        // isotropically. Micro-craters replace machining passes; no brushing direction.
        const pit = Math.max(0, (n - 0.64) / 0.36);
        tone =
          (kind === "mesh" ? 0.975 : 0.958) +
          (broad - 0.5) * 0.03 +
          (fine - 0.5) * 0.024 -
          pit * 0.035;
        height = 0.5 + (fine - 0.5) * 0.05 + (n - 0.5) * 0.024 - pit * 0.05;
        rough = clamp2(0.86 + (finishField - 0.5) * 0.1 + (n - 0.5) * 0.05 + pit * 0.04);
        tint = (broad - 0.5) * 0.01;
      } else if (kind === "cmc") {
        // SiC/SiC ceramic-matrix composite, 2x2 twill: each tow passes over two and
        // under two crossing tows, one place further per row, so the ribs run diagonally.
        const tows = 32,
          cu = u * tows,
          cv = v * tows;
        const iu = Math.floor(cu),
          iv = Math.floor(cv),
          fu = cu - iu,
          fv = cv - iv;
        const warp = ((iu + iv) & 3) < 2;
        const across = warp ? fu : fv,
          along = warp ? fv : fu;
        const crown = Math.sin(Math.PI * across);
        const gap = Math.exp(-Math.min(across, 1 - across) * 22);
        tone = 0.9 + crown * 0.07 + (warp ? 0.018 : -0.018) + (broad - 0.5) * 0.05 - gap * 0.1;
        height =
          0.5 +
          crown * 0.14 +
          (warp ? 0.05 : -0.05) -
          gap * 0.08 +
          Math.sin(Math.PI * along) * 0.02;
        rough = clamp2(0.84 - crown * 0.08 + (finishField - 0.5) * 0.12 + gap * 0.06);
      } else if (kind === "aerogel") {
        // Fibre-reinforced silica aerogel blanket stitched in quilted cells. The faint
        // cool cast is Rayleigh scattering in the silica network.
        const qu = Math.abs(fract(u * 6) - 0.5),
          qv = Math.abs(fract(v * 6) - 0.5);
        const seam = Math.exp(-(0.5 - Math.max(qu, qv)) * 45);
        const pillow = Math.cos(Math.PI * qu) * Math.cos(Math.PI * qv);
        tone = 0.95 + (broad - 0.5) * 0.03 + (fine - 0.5) * 0.03 - seam * 0.09;
        height = 0.4 + pillow * 0.18 - seam * 0.12 + (fine - 0.5) * 0.04;
        rough = clamp2(0.95 + (n - 0.5) * 0.05);
        tint = -0.014;
      } else if (kind === "thermal") {
        // Thermal hardware is not all tiled: actual shield seams belong to geometry.
        // A fine porous coating avoids false hexagons crossing hinges and housings.
        const pore = Math.max(0, (fine - 0.71) / 0.29);
        tone = 0.96 + (broad - 0.5) * 0.025 - pore * 0.025;
        height = 0.5 + (fine - 0.5) * 0.022 - pore * 0.035;
        rough = clamp2(0.94 + (finishField - 0.5) * 0.08 + n * 0.035 + pore * 0.05);
      } else if (kind === "radiator") {
        const channel = Math.abs(fract(v * 12) - 0.5) > 0.465;
        tone = channel ? 0.66 : 0.955 + (broad - 0.5) * 0.025;
        height = channel ? 0.27 : 0.52 + (fine - 0.5) * 0.012;
        rough = 0.91 + (broad - 0.5) * 0.09;
      } else if (kind === "rubber") {
        tone = 0.94 + (broad - 0.5) * 0.05 + (fine - 0.5) * 0.02;
        height = 0.5 + (fine - 0.5) * 0.08;
        rough = 0.96 + n * 0.035;
      } else {
        // Continuous coating: panel joints belong to geometry, not a repeating
        // texture grid crossing doors, curved tank heads and instrument housings.
        tone = 0.973 + (broad - 0.5) * 0.035;
        const stipple = fine - 0.5;
        height = 0.5 + stipple * 0.075 + (n - 0.5) * 0.012;
        rough = 0.92 + (finishField - 0.5) * 0.145 + stipple * 0.07;
        tint = (broad - 0.5) * 0.014;
      }
      const i = (y * size + x) * 4;
      color[i] = Math.round(clamp2(tone + tint) * 255);
      color[i + 1] = Math.round(clamp2(tone) * 255);
      color[i + 2] = Math.round(clamp2(tone - tint) * 255);
      color[i + 3] = 255;
      data[i] = Math.round(clamp2(height) * 255);
      data[i + 1] = Math.round(clamp2(rough) * 255);
      // Spare channel: irregular coverage of a thin film. Only flown craft
      // opt into this mask. Clear optics and unexposed fittings retain their finish.
      data[i + 2] = Math.round(255 * clamp2((broad * 0.8 + finishField * 0.2 - 0.29) * 1.95));
      data[i + 3] = 255;
    }
  const make = (bytes, srgb) => {
    const t = new DataTexture(bytes, size, size);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.anisotropy = tier2 === "high" ? 4 : 2;
    t.needsUpdate = true;
    return t;
  };
  const result = { color: make(color, true), data: make(data, false), size };
  cache.set(key2, result);
  return result;
}
function aerospaceMaterial(kind, tier2, options = {}) {
  const finish = AEROSPACE_FINISH[kind],
    maps = aerospaceTextures(kind, tier2);
  const properties = {
    color: finish.color,
    roughness: finish.roughness,
    metalness: finish.metalness,
    map: maps.color,
    roughnessMap: maps.data,
    bumpMap: tier2 === "low" ? null : maps.data,
    bumpScale: finish.bump,
    ...options,
  };
  const brushed = tier2 !== "low" && kind === "steel";
  const material = brushed
    ? new MeshPhysicalMaterial({
        ...properties,
        anisotropy: kind === "steel" ? 0.42 : 0.23,
        anisotropyRotation: Math.PI / 2,
      })
    : new MeshStandardMaterial(properties);
  material.name = "aerospace-" + kind;
  material.userData.aerospace = { kind, resolution: maps.size };
  return material;
}
function aerospaceUV(geometry, scale = 1) {
  const p = geometry.attributes.position,
    n = geometry.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)),
      y = Math.abs(n.getY(i)),
      z = Math.abs(n.getZ(i));
    uv[i * 2] = (x > y && x > z ? p.getZ(i) : p.getX(i)) * scale;
    uv[i * 2 + 1] = (y > x && y > z ? p.getZ(i) : p.getY(i)) * scale;
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  return geometry;
}

// works/space/surfaces.js
var flightSun = (passage) => new Vector3(passage === 2 ? -28 : 28, 24, 26);
function flightMaterial(rgb, kind, tier2 = "mid", profile = null) {
  const properties = {
    ceramic: [0.7, 0.025],
    metal: [0.38, 0.9],
    graphite: [0.9, 0.04],
    foil: [0.56, 0.86],
    glass: [0.18, 0],
    dark: [0.87, 0.05],
  };
  const [roughness, metalness] = properties[kind];
  const options = {
    color: new Color(...rgb),
    roughness,
    metalness,
    envMapIntensity:
      kind === "glass" ? 0.65 : kind === "metal" ? 0.68 : kind === "foil" ? 0.55 : 0.45,
    side: DoubleSide,
  };
  profile ??=
    {
      ceramic: "white",
      metal: "titanium",
      graphite: "thermal",
      foil: "foil",
      dark: "rubber",
    }[kind] ?? null;
  const material = profile
    ? aerospaceMaterial(profile, tier2, options)
    : kind === "glass"
      ? new MeshPhysicalMaterial({
          ...options,
          ior: 1.46,
          clearcoat: tier2 === "low" ? 0 : 0.8,
          clearcoatRoughness: 0.12,
        })
      : new MeshStandardMaterial(options);
  material.name = `flight-${kind}`;
  const exposure = { value: 0 };
  material.userData.exposure = exposure;
  material.onBeforeCompile = function (shader) {
    shader.uniforms.flightExposure = this.userData.exposure;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHullPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvHullPosition=position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
      varying vec3 vHullPosition;
      uniform float flightExposure;
      float hullGrain(vec3 p){return sin(p.x*139.+p.z*91.+sin(p.y*31.))*sin(p.y*157.-p.z*69.+sin(p.x*43.));}
    `,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      float grain=hullGrain(vHullPosition);
      float resolved=1.-smoothstep(.02,.12,length(fwidth(vHullPosition)));
      diffuseColor.rgb*=1.+grain*resolved*.006;
      ${kind === "metal" && !profile ? "diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.225,.24,.255),smoothstep(2.8,3.4,vHullPosition.y)*.7);" : ""}
    `,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+grain*resolved*.012,.12,.95);
      // Very faint returned exhaust film around the four swivelling thrusters.
      // Read the coverage from the existing roughness lookup, once per fragment.
      #ifdef USE_ROUGHNESSMAP
      vec3 shoulder = abs(vHullPosition) - vec3(3.62, 4.40, 1.65);
      float shoulderDistance = dot(shoulder*vec3(.78, 1.25, .78), shoulder*vec3(.78, 1.25, .78));
      float proximity = 1.-smoothstep(.08, 2.30, shoulderDistance);
      float deposit = flightExposure * (.010+.038*proximity) * texelRoughness.b;
      diffuseColor.rgb *= mix(vec3(1.), vec3(.64,.56,.51), deposit);
      roughnessFactor = min(.98, roughnessFactor+deposit*.20);
      #endif
      ${kind === "metal" && !profile ? "roughnessFactor=mix(roughnessFactor,.53,smoothstep(2.8,3.4,vHullPosition.y));" : ""}
    `,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
      ${kind === "metal" && !profile ? "metalnessFactor=mix(metalnessFactor,.28,smoothstep(2.8,3.4,vHullPosition.y));" : ""}
    `,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
      // Derivative surface gradient in view space; detail disappears when unresolved.
      float relief=resolved*${kind === "foil" ? "0.00035" : "0.000025"}*grain;
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 rx=cross(dy,normal),ry=cross(normal,dx);
      float det=dot(dx,rx);
      normal=normalize(abs(det)*normal-sign(det)*(dFdx(relief)*rx+dFdy(relief)*ry));
    `,
      );
  };
  material.customProgramCacheKey = () => `flight-surface-v7-${kind}-${profile ?? "plain"}`;
  return material;
}
const H1_TUNE = {
  titanium: { roughness: 0.62, metalness: 0.62 },
  mesh: { roughness: 0.5, metalness: 0.72 },
  cmc: { roughness: 0.9, metalness: 0.05 },
  aerogel: { roughness: 0.95, metalness: 0, envMapIntensity: 0.3 },
};
function h1Tune(material, profile) {
  if (H1_TUNE[profile]) Object.assign(material, H1_TUNE[profile]);
  return material;
}

function createFlightEnvironment(renderer2, tier2, passage, directions = {}) {
  const width = tier2 === "high" ? 512 : 256,
    height = width / 2,
    data = new Float32Array(width * height * 4);
  const sun = (directions.sun?.clone() ?? flightSun(passage)).normalize();
  const planet = (
    directions.planet?.clone() ?? new Vector3(passage === 2 ? -1650 : 1450, -250, -5700)
  ).normalize();
  const direction2 = new Vector3(),
    planetColor =
      directions.planetColor ?? (passage === 2 ? [0.095, 0.12, 0.14] : [0.13, 0.095, 0.06]),
    sunColor = directions.sunColor ?? (passage === 2 ? [0.91, 0.96, 1] : [1, 0.91, 0.77]);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const theta = (Math.PI * (y + 0.5)) / height,
        phi = (2 * Math.PI * (x + 0.5)) / width;
      direction2.set(
        -Math.cos(phi) * Math.sin(theta),
        Math.cos(theta),
        Math.sin(phi) * Math.sin(theta),
      );
      const solar = Math.exp((direction2.dot(sun) - 1) * 1800) * 12;
      const bounce = MathUtils.smoothstep(direction2.dot(planet), 0.65, 0.95);
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++)
        data[i + c] = 15e-4 + solar * sunColor[c] + bounce * planetColor[c];
      data[i + 3] = 1;
    }
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  const generator = new PMREMGenerator(renderer2),
    environment2 = generator.fromEquirectangular(texture);
  generator.dispose();
  texture.dispose();
  return environment2;
}

// works/shared/vehicle-markings.js
var words = [
  "TR-Q1",
  "TR-X01",
  "TR-X02",
  "TR-X03",
  "TR-X04",
  "TR-X05",
  "TR-X06",
  "TERRAFORMING_PROJECT",
  "OBSERVE / SAMPLE",
  "F2345",
  "F1021",
  "F2406",
  "F3108",
  "I77",
  "I62",
  "TR-W01",
  "TR-W02",
  "TR-R01",
  "PORTER",
  "NO STEP",
  "SUPPLY / SERVICE",
  "CRADLE",
  "RCS / KEEP CLEAR",
  "CARGO / SERVICE",
  "ACCESS / 01",
  "W-L/U",
  "W-L/L",
  "W-R/U",
  "W-R/L",
  "W-L",
  "W-R",
  "TAIL / 06",
  "HABITAT / SERVICE",
  "TR-Q3",
  "TR-Q4",
  "H-01",
];
var ROW = 28;
var ATLAS_HEIGHT = 2048;
var atlases = /* @__PURE__ */ new Map();
function paint(tier2) {
  if (atlases.has(tier2)) return atlases.get(tier2);
  if (typeof document === "undefined") {
    const material2 = new MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0,
    });
    material2.name = "mission-stencil-paint";
    material2.userData = { vehicleMarking: true, geometryOnly: true };
    atlases.set(tier2, material2);
    return material2;
  }
  const canvas = document.createElement("canvas"),
    scale = tier2 === "high" ? 2 : 1;
  canvas.width = 512 * scale;
  canvas.height = 2048 * scale;
  const c = canvas.getContext("2d");
  c.scale(scale, scale);
  for (let ink = 0; ink < 2; ink++)
    words.forEach((word, i) => {
      const row = ink * words.length + i,
        y = row * ROW;
      c.fillStyle = ink ? "#20282d" : "#d9dfdf";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = `${word.startsWith("TR-") || /^I[0-9]/.test(word) ? 900 : 600} ${word.length > 14 ? 18 : 24}px Arial, sans-serif`;
      c.save();
      c.translate(256, y + ROW / 2);
      c.scale(470 / c.measureText(word).width, 1);
      c.fillText(word, 0, 0);
      c.restore();
      c.save();
      c.globalCompositeOperation = "destination-out";
      for (let j = 0; j < 7; j++)
        c.fillRect(24 + ((i * 37 + j * 71) % 465), y + 6 + ((j * 7) % 20), 0.6, 1.3);
      c.restore();
    });
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = tier2 === "high" ? 8 : 2;
  const material = new MeshStandardMaterial({
    map,
    roughness: 0.86,
    metalness: 0,
    alphaTest: 0.35,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.name = "mission-stencil-paint";
  material.userData.vehicleMarking = true;
  atlases.set(tier2, material);
  return material;
}
function markingBatch(parent, tier2 = "mid", minReach = 0) {
  // Pre-filter for the parallel stencil rays below (output unchanged, see project()).
  // In the parent's frame every ray is origin + a*u + b*v + s*n, |a| <= w/2, |b| <= h/2,
  // s <= reach. A triangle can be hit only if its (u, v) footprint meets that rectangle
  // and part of it lies at s <= reach; the test is exact under affine maps and padded.
  const frames = new WeakMap();
  function parentFrame(mesh, pos, toParent) {
    const key =
      mesh.matrixWorld.elements.join() +
      "|" +
      parent.matrixWorld.elements.join() +
      "|" +
      pos.version +
      "|" +
      pos.count;
    let f = frames.get(mesh);
    if (f && f.key === key) return f;
    const m = toParent.clone().multiply(mesh.matrixWorld),
      count = pos.count,
      xyz = new Float64Array(count * 3);
    const e = m.elements,
      a = pos.array;
    if (e[3] !== 0 || e[7] !== 0 || e[11] !== 0 || e[15] !== 1) return null;
    for (let i = 0; i < count; i++) {
      const x = a[i * 3],
        y = a[i * 3 + 1],
        z = a[i * 3 + 2];
      xyz[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      xyz[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      xyz[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count * 3; i++) {
      const k = i % 3;
      if (xyz[i] < lo[k]) lo[k] = xyz[i];
      if (xyz[i] > hi[k]) hi[k] = xyz[i];
    }
    f = { key, xyz, lo, hi };
    frames.set(mesh, f);
    return f;
  }
  function markCandidates(targets, origin, u, v, n, width, height, reach) {
    if (
      Math.abs(u.lengthSq() - 1) > 1e-9 ||
      Math.abs(v.lengthSq() - 1) > 1e-9 ||
      Math.abs(u.dot(v)) > 1e-9
    )
      return targets;
    const hu = width / 2,
      hv = height / 2,
      pad = 0.01 * Math.max(width, height) + 1e-3;
    const toParent = parent.matrixWorld.clone().invert(),
      out = [];
    const ox = origin.x,
      oy = origin.y,
      oz = origin.z;
    const span = (lo, hi, d) => {
      const c = (lo[0] + hi[0]) / 2 - ox,
        cy = (lo[1] + hi[1]) / 2 - oy,
        cz = (lo[2] + hi[2]) / 2 - oz;
      const mid = c * d.x + cy * d.y + cz * d.z;
      const r =
        (Math.abs(d.x) * (hi[0] - lo[0])) / 2 +
        (Math.abs(d.y) * (hi[1] - lo[1])) / 2 +
        (Math.abs(d.z) * (hi[2] - lo[2])) / 2;
      return [mid - r, mid + r];
    };
    for (const mesh of targets) {
      const g = mesh.geometry,
        pos = g && g.attributes && g.attributes.position;
      if (
        !mesh.isMesh ||
        mesh.isInstancedMesh ||
        mesh.isSkinnedMesh ||
        mesh.isBatchedMesh ||
        Array.isArray(mesh.material) ||
        !pos ||
        pos.isInterleavedBufferAttribute ||
        pos.normalized ||
        !(pos.array instanceof Float32Array) ||
        pos.itemSize !== 3 ||
        (g.morphAttributes && g.morphAttributes.position && mesh.morphTargetInfluences)
      ) {
        out.push(mesh);
        continue;
      }
      const f = parentFrame(mesh, pos, toParent);
      if (!f) {
        out.push(mesh);
        continue;
      }
      const P = f.xyz;
      const su = span(f.lo, f.hi, u),
        sv = span(f.lo, f.hi, v),
        sn = span(f.lo, f.hi, n);
      if (
        su[1] < -hu - pad ||
        su[0] > hu + pad ||
        sv[1] < -hv - pad ||
        sv[0] > hv + pad ||
        sn[0] > reach + pad
      )
        continue;
      const count = pos.count,
        cu = new Float64Array(count),
        cv = new Float64Array(count),
        cn = new Float64Array(count);
      for (let i = 0; i < count; i++) {
        const x = P[i * 3] - ox,
          y = P[i * 3 + 1] - oy,
          z = P[i * 3 + 2] - oz;
        cu[i] = x * u.x + y * u.y + z * u.z;
        cv[i] = x * v.x + y * v.y + z * v.z;
        cn[i] = x * n.x + y * n.y + z * n.z;
      }
      const index = g.index,
        range = g.drawRange;
      const start = Math.max(0, range.start),
        end = Math.min(index ? index.count : count, range.start + range.count);
      const keep = [];
      for (let i = start; i < end; i += 3) {
        const a = index ? index.getX(i) : i,
          b = index ? index.getX(i + 1) : i + 1,
          c = index ? index.getX(i + 2) : i + 2;
        if (Math.max(cu[a], cu[b], cu[c]) < -hu - pad || Math.min(cu[a], cu[b], cu[c]) > hu + pad)
          continue;
        if (Math.max(cv[a], cv[b], cv[c]) < -hv - pad || Math.min(cv[a], cv[b], cv[c]) > hv + pad)
          continue;
        if (Math.min(cn[a], cn[b], cn[c]) > reach + pad) continue;
        keep.push(a, b, c);
      }
      if (!keep.length) continue;
      const src = pos.array,
        flat = new Float32Array(keep.length * 3);
      for (let k = 0; k < keep.length; k++) {
        const o = keep[k] * 3;
        flat[k * 3] = src[o];
        flat[k * 3 + 1] = src[o + 1];
        flat[k * 3 + 2] = src[o + 2];
      }
      if (g.boundingSphere === null) g.computeBoundingSphere();
      const pg = new BufferGeometry();
      pg.setAttribute("position", new Float32BufferAttribute(flat, 3));
      pg.boundingSphere = g.boundingSphere;
      pg.boundingBox = g.boundingBox;
      const proxy = new Mesh(pg, mesh.material);
      proxy.matrixWorld.copy(mesh.matrixWorld);
      proxy.layers.mask = mesh.layers.mask;
      out.push(proxy);
    }
    return out;
  }

  const positions = [],
    normals = [],
    uvs = [],
    labels = [];
  const ray = new Raycaster(),
    normalMatrix = new Matrix3();
  return {
    project(text, targets, centre, right, up, width, height, dark = false, offset = 0.08) {
      // Hull-centred rays must still start outside the plating for a small stencil.
      const reach = Math.max(minReach, Math.max(width, height) * 4 + 10);
      parent.updateWorldMatrix(true, true);
      const origin = new Vector3(...centre),
        u = new Vector3(...right),
        v = new Vector3(...up);
      const n = new Vector3().crossVectors(u, v).normalize(),
        inverse = parent.matrixWorld.clone().invert();
      const steps = tier2 === "low" ? 8 : 16,
        rows = 4,
        points = [];
      const row = words.indexOf(text) + (dark ? words.length : 0);
      if (words.indexOf(text) < 0) throw Error("Unknown vehicle marking: " + text);
      const candidates = markCandidates(targets, origin, u, v, n, width, height, reach);
      for (let y = 0; y <= rows; y++)
        for (let x = 0; x <= steps; x++) {
          const p = origin
            .clone()
            .addScaledVector(u, (x / steps - 0.5) * width)
            .addScaledVector(v, (y / rows - 0.5) * height);
          const start2 = p.clone().addScaledVector(n, reach).applyMatrix4(parent.matrixWorld);
          ray.set(start2, n.clone().negate().transformDirection(parent.matrixWorld));
          const hit = ray.intersectObjects(candidates, false)[0];
          if (!hit) {
            points.push(null);
            continue;
          }
          const face = hit.face.normal
            .clone()
            .applyMatrix3(normalMatrix.getNormalMatrix(hit.object.matrixWorld))
            .normalize();
          if (face.dot(ray.ray.direction) > -0.15) {
            points.push(null);
            continue;
          }
          const local = hit.point.clone().applyMatrix4(inverse).addScaledVector(n, offset);
          points.push({
            p: local,
            n: face.transformDirection(inverse),
            uv: [x / steps, 1 - (row * ROW + (1 - y / rows) * ROW) / ATLAS_HEIGHT],
          });
        }
      const before = positions.length;
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < steps; x++) {
          const a = y * (steps + 1) + x,
            b = a + 1,
            d = a + steps + 1,
            e = d + 1;
          for (const tri of [
            [a, b, e],
            [a, e, d],
          ])
            if (tri.every((i) => points[i]))
              for (const i of tri) {
                const q = points[i];
                positions.push(...q.p.toArray());
                normals.push(...q.n.toArray());
                uvs.push(...q.uv);
              }
        }
      if (positions.length > before) labels.push(text);
    },
    finish() {
      if (!positions.length) return null;
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(positions, 3));
      g.setAttribute("normal", new Float32BufferAttribute(normals, 3));
      g.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
      g.computeBoundingSphere();
      const mesh = new Mesh(g, paint(tier2));
      mesh.name = "mission-markings";
      mesh.receiveShadow = true;
      mesh.userData = {
        vehicleMarking: true,
        blueprintOmit: true,
        flightHardware: true,
        labels,
      };
      parent.add(mesh);
      return mesh;
    },
  };
}

// works/candidate/model-decoder.js
// Decode the packed, little-endian arrays without allocating one JS array entry per byte.
function decodeModelBytes(encoded) {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(encoded);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const createSurveyRamp = (() => {
  // Each manufactured plate nests below the preceding one, including its curbs.
  const PLATE = 2.74,
    TRAVEL = 2.4,
    STEP = 0.018;
  const ease = (value) => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };

  function createSurveyRamp(pivot, dock) {
    if (!pivot) return null;
    let sections = pivot.children.filter((child) => child.name === "survey-ramp-section");
    if (!sections.length) {
      const original = new Group();
      original.name = "survey-ramp-section";
      for (const mesh of [...pivot.children]) {
        if (!dock.rampPlateLength) {
          // Previous files baked all extended leaves into each material batch,
          // with the root plate first. Retain its complete triangles and UVs.
          const old = mesh.geometry,
            position = old.attributes.position;
          let count = 0;
          while (
            count < position.count &&
            Math.min(position.getZ(count), position.getZ(count + 1), position.getZ(count + 2)) >=
              -PLATE - 0.001
          )
            count += 3;
          if (count > 0 && count < position.count) {
            const compact = new BufferGeometry();
            for (const [name, attribute] of Object.entries(old.attributes)) {
              compact.setAttribute(
                name,
                new BufferAttribute(
                  attribute.array.slice(0, count * attribute.itemSize),
                  attribute.itemSize,
                  attribute.normalized,
                ),
              );
            }
            mesh.geometry = compact;
            old.dispose();
          }
        }
        original.add(mesh);
      }
      pivot.add(original);
      sections = [original];
    }

    const nominalRun = dock.hatchZ - dock.entryZ;
    let lastProgress, lastAngle, lastRun, lastRoll, lastDrawer;
    function pose(
      progress,
      angle = dock.openAngle,
      run = nominalRun,
      roll = dock.crossRoll ?? 0,
      drawer = false,
    ) {
      const p = Math.max(0, Math.min(1, progress));
      if (
        p === lastProgress &&
        angle === lastAngle &&
        run === lastRun &&
        roll === lastRoll &&
        drawer === lastDrawer
      )
        return;
      lastProgress = p;
      lastAngle = angle;
      lastRun = run;
      lastRoll = roll;
      lastDrawer = drawer;
      const fold = drawer ? ease((p - 0.36) / 0.28) : ease(p / 0.48);
      const slide = drawer ? ease((p - 0.64) / 0.36) : ease((p - 0.52) / 0.48);
      const first = drawer ? PLATE * (1 - ease(p / 0.36)) : 0;
      const raise = drawer ? -0.16 * (1 - fold) : 0;
      const targetLength = run / Math.cos(angle);
      const count = Math.max(1, Math.ceil((targetLength - PLATE) / TRAVEL));
      while (sections.length <= count) {
        const plate = sections[0].clone();
        pivot.add(plate);
        sections.push(plate);
      }
      const step = Math.max(0, targetLength - PLATE) / count;
      // A global Z rotation cross-levels the toe after the X pitch rotates.
      pivot.rotation.set(
        (drawer ? 0 : Math.PI / 2) * (1 - fold) + angle * fold,
        0,
        roll * fold,
        "ZXY",
      );
      for (let i = 0; i < sections.length; i++) {
        sections[i].visible = i <= count;
        sections[i].position.set(0, raise - STEP * i, first - i * step * slide);
      }
    }

    function height(x, z, angle = dock.openAngle, run = nominalRun, roll = dock.crossRoll ?? 0) {
      const length = run / Math.cos(angle);
      const count = Math.max(1, Math.ceil((length - PLATE) / TRAVEL));
      const step = Math.max(0, length - PLATE) / count;
      const d = dock.hatchZ - z;
      let plate = 0;
      while (
        plate < count &&
        d > (PLATE + step * plate) * Math.cos(angle) + STEP * plate * Math.sin(angle)
      )
        plate++;
      return (
        dock.floorY +
        x * Math.tan(roll) +
        (d * Math.tan(angle) - (STEP * plate) / Math.cos(angle)) / Math.cos(roll)
      );
    }

    return { pose, height };
  }

  return createSurveyRamp;
})();

// works/candidate/survey-vehicles.js
// What the shared unit script (assets/runtime/units-*.js) builds with.
const UNIT_CLASSES = {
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
};

// The settlement's vehicles: the shapes come from the shared unit script, this page supplies the surfaces.
// flown: a faint exhaust film on the shell and the bare titanium of a hull that has already landed.
function createSettlementUnits(tier, { flown = false, powerIndicator = null } = {}) {
  return createPlanetaryUnits(UNIT_CLASSES, {
    tier,
    flightMaterial(rgb, kind, quality, profile) {
      const material = flightMaterial(rgb, kind, quality, profile);
      if (flown && (profile === "white" || profile === "titanium"))
        material.userData.exposure.value = 1;
      return material;
    },
    h1Tune(material, profile) {
      h1Tune(material, profile);
      if (profile === "titanium") {
        // Bare metal mirrors the orange valley and would read as timber: fewer reflections, a cooler grey.
        material.metalness = 0.5;
        material.color.multiply(new Color(1.2, 1.28, 1.38));
      }
      return material;
    },
    markingBatch,
    tyre: (radius, cells) =>
      nitiTyreMaterial({ MeshStandardMaterial, DoubleSide }, { radius, cells, tier }),
    finish: (name) => (name === "indicator" ? powerIndicator : null),
  });
}

// TR-Q1 as planet 4 left it: feet and pads measured there, ramp stowed, dish on its last bearing.
function createParkedSurveyor(tier) {
  const units = createSettlementUnits(tier, { flown: true }),
    { group, legs, ramp, uplink } = units.lander(),
    site = units.landingPlace();
  site.legs.forEach(({ foot, pad }, i) => {
    legs[i].deployedFoot[1] = foot - landerSink();
    legs[i].padRotation.fromArray(pad);
    poseLandingLeg(legs[i], legs[i].deployedFoot);
  });
  createSurveyRamp(ramp.pivot, site.dock).pose(0);
  uplink.elevation.rotation.set(-0.24, 0, 0);
  group.position.set(site.x, site.y, site.z);
  return { group, site };
}

// Height of a level hull at x, z. On a slope it stands higher than the ground under its middle, so
// that the rising side stays clear of the engine bells; the legs make up the difference.
const BELL_CLEARANCE = 0.2; // m
function standingHeight(heightAt, outlets, x, z, yaw = 0) {
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  let height = heightAt(x, z);
  for (const [ox, oz, scale, exit] of outlets)
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8,
        bx = ox + 0.44 * scale * Math.cos(angle),
        bz = oz + 0.44 * scale * Math.sin(angle),
        soil = heightAt(x + bx * cos + bz * sin, z - bx * sin + bz * cos);
      height = Math.max(height, soil + BELL_CLEARANCE - exit);
    }
  return height;
}

// A hull on its own ground: every foot finds its height and slope, the legs take over the weight.
function createLandingRig({ group, legs, ramp }, dock, { x, z, ground, heightAt, sink = 0, mass }) {
  const up = new Vector3(0, 1, 0),
    normal = new Vector3(),
    padRotation = new Quaternion();
  let bodyDropLimit = 0.11;
  for (const mesh of group.children) {
    // The engine bells already have their own clearance (standingHeight).
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.name === "hull-bell") continue;
    const positions = mesh.geometry.attributes.position;
    mesh.updateMatrix();
    for (let i = 0; i < positions.count; i++) {
      normal.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrix);
      if (normal.y > 1.5) continue;
      bodyDropLimit = Math.min(
        bodyDropLimit,
        ground + normal.y - heightAt(x + normal.x, z + normal.z) - 5e-3,
      );
    }
  }
  bodyDropLimit = Math.max(0, bodyDropLimit);
  for (const leg of legs) {
    const wx = x + leg.deployedFoot[0],
      wz = z + leg.deployedFoot[2],
      sample = 0.35;
    leg.sink = sink;
    leg.deployedFoot[1] = heightAt(wx, wz) - ground + 0.16 - sink;
    normal
      .set(
        (heightAt(wx - sample, wz) - heightAt(wx + sample, wz)) / (2 * sample),
        1,
        (heightAt(wx, wz - sample) - heightAt(wx, wz + sample)) / (2 * sample),
      )
      .normalize();
    const tilt = Math.acos(MathUtils.clamp(normal.y, -1, 1));
    padRotation.setFromUnitVectors(up, normal);
    leg.padRotation.identity().slerp(padRotation, tilt > 0.28 ? 0.28 / tilt : 1);
  }
  const deck = ramp.pivot && createSurveyRamp(ramp.pivot, dock);
  const gear = BTKLandingLoad.landing({
    mass,
    gravity: globalThis.BTKPadMarks?.GRAVITY ?? 0.8 * 9.81,
    feet: legs.map(({ deployedFoot: [i, , k] }) => [i, k]),
    sink,
    soil: (load, most) => BTKPadMarks.padDepth(most, LANDER_PADS.radius),
  });
  let standing = NaN,
    legRevision = 0;
  return {
    group,
    gear,
    setRamp: deck?.pose,
    rampHeight: deck?.height,
    get legRevision() {
      return legRevision;
    },
    // A driving lander chooses new foot heights as it crosses terrain.
    // The pad normals of its landing place are kept.
    setMobileFeet(heights, normals) {
      standing = NaN;
      for (let i = 0; i < legs.length; i++) {
        const leg = legs[i];
        padRotation.copy(leg.padRotation);
        leg.padRotation.setFromUnitVectors(up, normals[i]);
        leg.poseFoot[0] = leg.deployedFoot[0];
        leg.poseFoot[1] = heights[i];
        leg.poseFoot[2] = leg.deployedFoot[2];
        poseLandingLeg(leg, leg.poseFoot);
        leg.padRotation.copy(padRotation);
      }
      legRevision++;
    },
    // The hull at pose.y above its resting height, leaning by pose.pitch and pose.roll. A low hull
    // never moves into the terrain. The height that it takes is left to the caller to apply.
    stand(pose) {
      const y = Math.max(pose.y, -bodyDropLimit),
        key = y + 7 * pose.pitch + 11 * pose.roll + 13 * pose.press;
      if (key === standing) return y;
      standing = key;
      group.rotation.set(pose.pitch, 0, pose.roll, "YXZ");
      // On a slope the uphill legs draw in over the last 3 m, so that all four touch down together.
      const reach = MathUtils.smoothstep(1 - (y - gear.contact) / 3, 0, 1);
      poseLandingGear(legs, { ...pose, y }, gear.rest, reach);
      legRevision++;
      return y;
    },
    landingSnapshot: () =>
      legs.map((leg) => ({
        contact: !!leg.terrainContact,
        compression: leg.contactCompression ?? 0,
        foot: leg.c.toArray(),
        target: leg.deployedFoot.slice(),
        upperLength: leg.a.distanceTo(leg.b),
        expectedUpperLength: leg.upperLength,
      })),
  };
}

// works/shared/frame-capture.js
function copyFrame(source, width = 480, maxHeight = 640) {
  if (!source.width || !source.height) throw new Error("Empty capture source");
  const scale = Math.min(width / source.width, maxHeight / source.height, 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
function backgroundTurn() {
  if (globalThis.scheduler?.postTask)
    return scheduler.postTask(() => {}, { priority: "background" });
  return new Promise((resolve) => {
    if (globalThis.requestIdleCallback) requestIdleCallback(resolve, { timeout: 700 });
    else setTimeout(resolve, 0);
  });
}
async function encodeFrame(canvas, quality2 = 0.7) {
  await backgroundTurn();
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("Capture encoding failed"))),
      "image/jpeg",
      quality2,
    );
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// works/shared/exhibition-store.js

// Place recording: generated from the same modules as the authoring edition.
var placeRecordBindings;
function placeRecordsForScene() {
  if (!placeRecordBindings) {
    const placeDependencies = {
      WebGLRenderTarget,
      Scene,
      Color,
      FogExp2,
      HemisphereLight,
      DirectionalLight,
      Vector3,
      SRGBColorSpace,
      PerspectiveCamera,
      validInstallation,
      POST_PHASES,
      SITE,
      GRID,
      createBasinModel,
      createEastRidgeObservation,
      groundHeight,
    };
    var bundledPlaceRecords = (() => {
      var __defProp = Object.defineProperty;
      var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
      var __getOwnPropNames = Object.getOwnPropertyNames;
      var __hasOwnProp = Object.prototype.hasOwnProperty;
      var __export = (target, all) => {
        for (var name in all) __defProp(target, name, { get: all[name], enumerable: true });
      };
      var __copyProps = (to, from, except, desc) => {
        if ((from && typeof from === "object") || typeof from === "function") {
          for (let key of __getOwnPropNames(from))
            if (!__hasOwnProp.call(to, key) && key !== except)
              __defProp(to, key, {
                get: () => from[key],
                enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable,
              });
        }
        return to;
      };
      var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

      // <stdin>
      var stdin_exports = {};
      __export(stdin_exports, {
        createPlaceRecorder: () => createPlaceRecorder,
        createRecordStatus: () => createRecordStatus,
        inheritPlace: () => inheritPlace,
        openExhibition: () => openExhibition,
        placeRenderTier: () => placeRenderTier,
        readExhibition: () => readExhibition,
        readPlaceBaseline: () => readPlaceBaseline,
        readPlaceBaselineContext: () => readPlaceBaselineContext,
        readSurfacePair: () => readSurfacePair,
        recordQuality: () => recordQuality,
        writeExhibitionRecord: () => writeExhibitionRecord,
        writeSurfaceExposure: () => writeSurfaceExposure,
        writeWorld: () => writeWorld,
      });

      // works/shared/surface-exposure.js
      function isSurfaceMoisture(stage, liquid, ice) {
        if (!Number.isFinite(liquid) || !Number.isFinite(ice) || liquid < 0 || ice < 0)
          return false;
        if (stage === "surface-wet") return liquid >= 0.065 && ice <= 0.012;
        if (stage === "surface-dry") return liquid <= 3e-3 && liquid + ice <= 0.012;
        return false;
      }
      function exactView(record) {
        const c = record.camera,
          site = record.site;
        if (
          !site ||
          !(c?.aspect > 0) ||
          !(c.fov > 0 && c.fov < 180) ||
          !Array.isArray(c.position) ||
          c.position.length !== 3 ||
          !Array.isArray(c.quaternion) ||
          c.quaternion.length !== 4
        )
          return null;
        const values = [...c.position, ...c.quaternion, c.fov, c.aspect, site.x, site.z, site.size];
        return values.every(Number.isFinite) ? values.join("/") : null;
      }
      function matchingSurfaceObservation(records) {
        const observed = (r, stage) =>
          r?.stage === stage &&
          r.id === stage &&
          r.viewpoint === "equipment-ground-v1" &&
          Number.isFinite(r.seconds) &&
          r.seconds >= 64 &&
          Number.isFinite(r.surface?.x) &&
          Number.isFinite(r.surface?.z) &&
          isSurfaceMoisture(stage, r.surface.liquid, r.surface.ice);
        const wet = records.find((r) => observed(r, "surface-wet"));
        const lens = wet && exactView(wet);
        if (!lens) return [];
        const dry = records.find(
          (r) =>
            observed(r, "surface-dry") &&
            typeof wet.capturedAt === "string" &&
            Number.isFinite(Date.parse(wet.capturedAt)) &&
            r.surface.wetCapturedAt === wet.capturedAt &&
            r.surface.wetAt === wet.seconds &&
            r.seconds > wet.seconds &&
            r.surface.x === wet.surface.x &&
            r.surface.z === wet.surface.z &&
            exactView(r) === lens,
        );
        return dry ? [wet, dry] : [wet];
      }

      // works/shared/exhibition-store.js
      var EXHIBITION_DB = "beyond-known-place-v1";
      var META = "record-meta";
      var AFTERMATH_INDEX = "stage-seconds";
      var connection;
      var blocked = false;
      function isRecordImage(image) {
        return (
          (typeof Blob !== "undefined" &&
            image instanceof Blob &&
            image.type === "image/jpeg" &&
            image.size > 0) ||
          (typeof image === "string" &&
            /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))
        );
      }
      function recordMetadata(collection, record) {
        const { image, ...fields } = record;
        return {
          collection,
          id: record.id,
          revision: crypto.randomUUID?.() ?? String(Math.random()),
          data: { ...fields, hasImage: isRecordImage(image) },
        };
      }
      function openExhibition() {
        if (globalThis.BTKScenePreview?.active)
          return Promise.reject(new Error("Archive disabled in chapter view"));
        if (blocked)
          return Promise.reject(new Error("Installation storage is blocked by an older tab"));
        if (connection) return connection;
        let request;
        try {
          request = indexedDB.open(EXHIBITION_DB, 2);
        } catch (error) {
          return Promise.reject(error);
        }
        connection = new Promise((resolve, reject) => {
          request.onupgradeneeded = () => {
            const db = request.result;
            const tx = request.transaction;
            for (const name of ["world", "frames", "vehicles"]) {
              if (!db.objectStoreNames.contains(name))
                db.createObjectStore(name, { keyPath: "id" });
            }
            tx.objectStore("frames").createIndex(AFTERMATH_INDEX, ["stage", "seconds"]);
            const meta = db.createObjectStore(META, { keyPath: ["collection", "id"] });
            for (const name of ["frames", "vehicles"]) {
              const scan = tx.objectStore(name).openCursor();
              scan.onsuccess = () => {
                const cursor = scan.result;
                if (!cursor) return;
                meta.put(recordMetadata(name, cursor.value));
                cursor.continue();
              };
            }
          };
          request.onblocked = () => {
            blocked = true;
            reject(new Error("Installation storage is blocked by an older tab"));
          };
          request.onsuccess = () => {
            const db = request.result;
            blocked = false;
            connection = Promise.resolve(db);
            const release = () => {
              db.close();
              connection = void 0;
            };
            db.onversionchange = release;
            db.onclose = () => {
              connection = void 0;
            };
            resolve(db);
          };
          request.onerror = () => {
            blocked = false;
            connection = void 0;
            reject(request.error);
          };
        });
        return connection;
      }
      function complete(tx, result) {
        return new Promise((resolve, reject) => {
          tx.oncomplete = () => resolve(result());
          tx.onabort = () => reject(tx.error || new Error("Storage transaction aborted"));
        });
      }
      function portableImage(image) {
        if (typeof Blob === "undefined" || !(image instanceof Blob)) return image;
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.onabort = () => reject(new Error("Photograph read interrupted"));
          reader.readAsDataURL(image);
        });
      }
      async function readWorld() {
        const db = await openExhibition();
        const tx = db.transaction("world");
        const request = tx.objectStore("world").get("basin");
        return complete(tx, () => request.result ?? null);
      }
      async function readPlaceBaselineContext({ metadataOnly = false } = {}) {
        const db = await openExhibition();
        const collection = metadataOnly ? META : "frames";
        const tx = db.transaction(metadataOnly ? [META, "frames", "world"] : ["frames", "world"]);
        const before = tx
          .objectStore(collection)
          .get(metadataOnly ? ["frames", "before"] : "before");
        const world = tx.objectStore("world").getKey("basin");
        const ids = metadataOnly ? tx.objectStore("frames").getAllKeys() : null;
        return complete(tx, () => ({
          frame: metadataOnly ? before.result?.data : before.result,
          hasWorld: world.result !== void 0,
          ...(ids ? { frameIds: ids.result } : {}),
        }));
      }
      async function readPlaceBaseline() {
        return (await readPlaceBaselineContext()).frame ?? null;
      }
      async function readSurfacePair() {
        const db = await openExhibition();
        const tx = db.transaction(META),
          meta = tx.objectStore(META);
        const wet = meta.get(["frames", "surface-wet"]);
        const dry = meta.getKey(["frames", "surface-dry"]);
        return complete(tx, () => ({ wet: wet.result?.data, dry: dry.result !== void 0 }));
      }
      async function readExhibition() {
        const db = await openExhibition();
        const tx = db.transaction(["world", "frames", "vehicles"]);
        const world = tx.objectStore("world").get("basin");
        const frames = tx.objectStore("frames").getAll();
        const vehicles = tx.objectStore("vehicles").getAll();
        const snapshot = await complete(tx, () => ({
          version: 1,
          scope: "this-browser-and-address",
          world: world.result ?? null,
          frames: frames.result,
          vehicles: vehicles.result,
        }));
        for (const records of [snapshot.frames, snapshot.vehicles]) {
          for (const record of records) {
            if (record.image instanceof Blob) record.image = await portableImage(record.image);
          }
        }
        return snapshot;
      }
      function comparePlaceProgress(a, b) {
        const clock = (value) => (Number.isFinite(value) ? value : -1);
        return (
          clock(a?.basin?.state?.time) - clock(b?.basin?.state?.time) ||
          clock(a?.installation?.elapsed) - clock(b?.installation?.elapsed)
        );
      }
      function worldRecord(state) {
        return {
          id: "basin",
          version: 1,
          basin: state.basin,
          ...(state.installation ? { installation: { ...state.installation } } : {}),
          seed: state.seed,
          evidence: state.evidence,
          updatedAt: /* @__PURE__ */ new Date().toISOString(),
        };
      }
      async function writeWorld(state) {
        if (!state?.basin?.equipment || !Number.isFinite(state.basin.state?.time)) return false;
        const db = await openExhibition();
        const tx = db.transaction("world", "readwrite"),
          store = tx.objectStore("world");
        const req = store.get("basin");
        let written = false;
        req.onsuccess = () => {
          if (comparePlaceProgress(state, req.result) < 0) return;
          store.put(worldRecord(state));
          written = true;
        };
        return complete(tx, () => written);
      }
      function trimAftermath(frames, meta) {
        const range = IDBKeyRange.bound(["aftermath", 0], ["aftermath", Infinity]);
        const request = frames.index(AFTERMATH_INDEX).openKeyCursor(range, "prev");
        let count = 0;
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          if (++count > 32) {
            frames.delete(cursor.primaryKey);
            meta.delete(["frames", cursor.primaryKey]);
          }
          cursor.continue();
        };
      }
      function writeCapture(record, kind, checkpoint, surface) {
        if (!record || typeof record.id !== "string" || !record.id || !isRecordImage(record.image))
          throw new Error("Invalid recorded photograph");
        if (kind === "frames" && (!Number.isFinite(record.seconds) || record.seconds < 0))
          throw new Error("Invalid exposure time");
        if (
          checkpoint &&
          (!checkpoint.basin?.equipment || !Number.isFinite(checkpoint.basin.state?.time))
        )
          throw new Error("Invalid capture checkpoint");
        return openExhibition().then((db) => {
          const withWorld = checkpoint || (kind === "frames" && record.id === "before");
          const tx = db.transaction(withWorld ? [kind, META, "world"] : [kind, META], "readwrite");
          const collection = tx.objectStore(kind),
            meta = tx.objectStore(META);
          const existing = collection.getKey(record.id);
          const wet = surface ? meta.get(["frames", "surface-wet"]) : null;
          const dry = surface ? meta.getKey(["frames", "surface-dry"]) : null;
          const world = withWorld ? tx.objectStore("world").get("basin") : null;
          const lastRequest = world || dry || existing;
          let result = true;
          lastRequest.onsuccess = () => {
            if (surface) result = { wet: wet.result?.data, dry: dry.result !== void 0 };
            if (kind === "frames" && existing.result !== void 0) return;
            if (record.id === "before" && world?.result) {
              result = false;
              return;
            }
            if (surface) {
              const wetStage = record.id === "surface-wet";
              const pair = matchingSurfaceObservation(wetStage ? [record] : [result.wet, record]);
              if (result.dry || pair.length !== (wetStage ? 1 : 2)) return;
            }
            if (kind === "frames") collection.add(record);
            else collection.put(record);
            const row = recordMetadata(kind, record);
            meta.put(row);
            if (checkpoint && comparePlaceProgress(checkpoint, world.result) >= 0)
              tx.objectStore("world").put(worldRecord(checkpoint));
            if (kind === "frames" && record.stage === "aftermath") trimAftermath(collection, meta);
            if (surface) {
              if (record.id === "surface-wet") result.wet = row.data;
              else result.dry = true;
            }
          };
          return complete(tx, () => result);
        });
      }
      async function writeSurfaceExposure(record, checkpoint) {
        if (!["surface-wet", "surface-dry"].includes(record?.id) || record.stage !== record.id)
          throw new Error("Unknown surface exposure");
        return writeCapture(record, "frames", checkpoint, true);
      }
      async function writeExhibitionRecord(record, kind = "frames", checkpoint) {
        if (kind !== "frames" && kind !== "vehicles") throw new Error("Unknown record store");
        if (kind === "frames" && (record?.id === "surface-wet" || record?.id === "surface-dry"))
          throw new Error("Use the linked surface exposure writer");
        return writeCapture(record, kind, checkpoint, false);
      }

      // current-scene:../installation.js
      var validInstallation = placeDependencies.validInstallation;

      // current-scene:../../shared/post-mission-state.js
      var POST_PHASES = placeDependencies.POST_PHASES;

      // works/shared/frame-capture.js
      function backgroundTurn() {
        if (globalThis.scheduler?.postTask)
          return scheduler.postTask(() => {}, { priority: "background" });
        return new Promise((resolve) => {
          if (globalThis.requestIdleCallback) requestIdleCallback(resolve, { timeout: 700 });
          else setTimeout(resolve, 0);
        });
      }
      async function encodeFrame(canvas, quality = 0.7) {
        await backgroundTurn();
        const blob = await new Promise((resolve, reject) => {
          canvas.toBlob(
            (value) => (value ? resolve(value) : reject(new Error("Capture encoding failed"))),
            "image/jpeg",
            quality,
          );
        });
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
      }

      // current-scene:three
      var WebGLRenderTarget = placeDependencies.WebGLRenderTarget;
      var Scene = placeDependencies.Scene;
      var Color = placeDependencies.Color;
      var FogExp2 = placeDependencies.FogExp2;
      var HemisphereLight = placeDependencies.HemisphereLight;
      var DirectionalLight = placeDependencies.DirectionalLight;
      var Vector3 = placeDependencies.Vector3;
      var SRGBColorSpace = placeDependencies.SRGBColorSpace;
      var PerspectiveCamera = placeDependencies.PerspectiveCamera;

      // current-scene:./model.js
      var SITE = placeDependencies.SITE;
      var GRID = placeDependencies.GRID;
      var createBasinModel = placeDependencies.createBasinModel;

      // current-scene:./observation.js
      var createEastRidgeObservation = placeDependencies.createEastRidgeObservation;

      // works/first_dawn/habitat/capture-queue.js
      function createCaptureQueue() {
        let tail = Promise.resolve(),
          count = 0;
        return {
          run(task) {
            count++;
            const result = tail.then(task).finally(() => {
              count--;
            });
            tail = result.catch(() => {});
            return result;
          },
          get busy() {
            return count > 0;
          },
          flush() {
            return tail;
          },
        };
      }

      // current-scene:../surface.js
      var groundHeight = placeDependencies.groundHeight;

      // works/first_dawn/habitat/surface-observation.js
      var groundColumn = 31;
      var groundRow = 33;
      var groundCell = groundRow * GRID + groundColumn;
      var SURFACE_SPOT = Object.freeze({
        x: SITE.x + (groundColumn / (GRID - 1) - 0.5) * SITE.size,
        z: SITE.z + (groundRow / (GRID - 1) - 0.5) * SITE.size,
      });
      var groundViewpoint = "equipment-ground-v1";
      function surfaceStage(model, wet) {
        if (!model.equipped || model.state.time < 64) return null;
        const liquid = model.liquid[groundCell],
          total = model.fields.water[groundCell];
        if (!Number.isFinite(liquid) || !Number.isFinite(total)) return null;
        const ice = Math.max(0, total - liquid);
        if (!wet) return isSurfaceMoisture("surface-wet", liquid, ice) ? "surface-wet" : null;
        if (
          wet.stage !== "surface-wet" ||
          !Number.isFinite(wet.seconds) ||
          !isSurfaceMoisture("surface-wet", wet.surface?.liquid, wet.surface?.ice) ||
          !Number.isFinite(Date.parse(wet.capturedAt)) ||
          wet.viewpoint !== groundViewpoint ||
          wet.surface.x !== SURFACE_SPOT.x ||
          wet.surface?.z !== SURFACE_SPOT.z ||
          model.state.time <= wet.seconds ||
          model.wetHistory[groundCell] + 1e-8 < wet.surface.liquid
        )
          return null;
        return isSurfaceMoisture("surface-dry", liquid, ice) ? "surface-dry" : null;
      }
      function groundCamera(lens) {
        const { x, z } = SURFACE_SPOT;
        const camera = new PerspectiveCamera(47, 1.6, 0.5, 8e4);
        if (lens) {
          camera.position.fromArray(lens.position);
          camera.quaternion.fromArray(lens.quaternion);
          camera.fov = lens.fov;
          camera.aspect = lens.aspect;
          camera.updateProjectionMatrix();
          return camera;
        }
        camera.position.set(x + 14, groundHeight(x + 14, z + 14) + 21, z + 14);
        camera.lookAt(x - 1, groundHeight(x - 1, z) + 1, z);
        return camera;
      }
      function createSurfaceObserver(model, prepare, report) {
        let pair,
          savedObservation,
          pending = null,
          lastStep = -1,
          retryAt = 0,
          available = true;
        function retry(error) {
          available = false;
          report(error);
          retryAt = performance.now() + 1e4;
          lastStep = -1;
        }
        function commit(result) {
          pair = result;
          available = true;
          savedObservation = null;
          report(null);
        }
        function update() {
          if (pending || pair?.dry || performance.now() < retryAt) return;
          if (!pair) {
            pending = readSurfacePair()
              .then(commit)
              .catch(retry)
              .finally(() => {
                pending = null;
              });
            return;
          }
          if (!savedObservation) {
            if (model.state.steps === lastStep) return;
            lastStep = model.state.steps;
            const stage = surfaceStage(model, pair.wet);
            if (!stage) return;
            if (pair.wet && !matchingSurfaceObservation([pair.wet]).length) return;
            const surface = {
              ...SURFACE_SPOT,
              liquid: model.liquid[groundCell],
              ice: Math.max(0, model.fields.water[groundCell] - model.liquid[groundCell]),
              ...(pair.wet ? { wetAt: pair.wet.seconds, wetCapturedAt: pair.wet.capturedAt } : {}),
            };
            try {
              const camera = groundCamera(pair.wet?.camera);
              savedObservation = prepare(stage, stage, {
                camera,
                viewpoint: groundViewpoint,
                surface,
              });
            } catch (error) {
              retry(error);
              return;
            }
          }
          pending = savedObservation()
            .then(commit)
            .catch(retry)
            .finally(() => {
              pending = null;
            });
        }
        update();
        return {
          update,
          async flush() {
            await pending;
            update();
            await pending;
          },
          snapshot: () => ({ available, wet: !!pair?.wet, dry: !!pair?.dry, busy: !!pending }),
        };
      }

      // works/first_dawn/habitat/record.js
      async function inheritPlace(state, phase, loadWorld = readWorld) {
        let available = true,
          recovered = !!state.baselineClosed && !state.basin;
        function valid(checkpoint) {
          if (!checkpoint?.basin) return false;
          try {
            if (checkpoint.installation != null && !validInstallation(checkpoint.installation)) {
              throw new Error("Invalid installation checkpoint");
            }
            createBasinModel(groundHeight, checkpoint.basin);
            return true;
          } catch {
            recovered = true;
            return false;
          }
        }
        let durable;
        try {
          durable = await loadWorld();
        } catch {
          available = false;
        }
        const tabValid = valid(state);
        const preferDurable =
          durable &&
          (!tabValid || !state.basin.equipment || comparePlaceProgress(durable, state) > 0);
        const useDurable = preferDurable && valid(durable) && durable.basin.equipment;
        if (state.basin || durable || state.elapsed > 0 || !available) state.baselineClosed = true;
        if (!useDurable && tabValid) {
          if (phase === "ending" && state.endingOrigin == null) {
            state.endingOrigin = Math.max(0, state.basin.state.time - state.elapsed);
          }
          if (phase === "terraform" && state.installation && !state.installation.existing) {
            const assemblyElapsed = state.installation.elapsed - state.installation.clockOffset;
            state.elapsed = Math.max(state.elapsed, assemblyElapsed - POST_PHASES.arrival.duration);
          }
          return { source: "session", inherited: false, available, recovered };
        }
        if (!tabValid && state.basin) {
          delete state.basin;
          delete state.installation;
          delete state.basinOrigin;
          delete state.basinSceneElapsed;
          delete state.endingOrigin;
          delete state.placeInherited;
          state.elapsed = 0;
          state.outcome = null;
        }
        if (!useDurable) return { source: "none", inherited: false, available, recovered };
        const time = durable.basin.state.time;
        const tabTime = tabValid ? state.basin.state.time : 0;
        const elapsed = state.elapsed;
        state.basin = durable.basin;
        state.installation = durable.installation;
        state.placeInherited = true;
        state.outcome = null;
        if (phase === "ending" || tabValid || !state.evidence) {
          state.seed = durable.seed ?? null;
          state.evidence = durable.evidence ?? null;
        }
        if (phase === "ending") {
          const origin = tabValid
            ? Math.min(time, state.endingOrigin ?? Math.max(0, tabTime - elapsed))
            : time;
          state.endingOrigin = origin;
          state.elapsed = time - origin;
        } else {
          const survey = POST_PHASES.arrival.duration;
          const installed = durable.installation;
          const assemblyElapsed = installed ? installed.elapsed - installed.clockOffset : 0;
          if (phase === "terraform" && installed && !installed.existing) {
            state.elapsed = Math.max(0, assemblyElapsed - survey);
          } else if (phase === "arrival" && (tabValid || POST_PHASES.arrival.openEnded)) {
            const sceneEnd = POST_PHASES.arrival.openEnded ? Infinity : survey;
            state.elapsed = Math.min(sceneEnd, Math.max(elapsed, assemblyElapsed));
          }
          state.basinOrigin = time;
          state.basinSceneElapsed = (phase === "terraform" ? survey : 0) + state.elapsed;
        }
        return { source: "world", inherited: true, available, recovered: recovered || tabValid };
      }
      function regions(model) {
        return [-1, 0, 1].map((zone) => {
          let ice = 0,
            liquid = 0,
            trace = 0,
            deposited = 0,
            eroded = 0,
            count = 0;
          for (let j = 0; j < GRID; j++)
            for (let i = 0; i < GRID; i++) {
              if (Math.floor(i / (GRID / 3)) - 1 !== zone) continue;
              const k = j * GRID + i;
              ice += model.fields.water[k] - model.liquid[k];
              liquid += model.liquid[k];
              trace += model.fields.trace[k];
              const delta = model.fields.sediment[k] - model.sedimentOrigin[k];
              deposited += Math.max(0, delta);
              eroded += Math.max(0, -delta);
              count++;
            }
          return {
            zone: zone === 0 ? "회수 설비 주변" : "설치 구역 주변의 경계 지역",
            side: zone,
            ice: ice / count,
            liquid: liquid / count,
            trace: trace / count,
            deposited: deposited / count,
            eroded: eroded / count,
          };
        });
      }
      function createPlaceRecorder(
        renderer,
        scene,
        surface,
        habitat,
        tier,
        state,
        { recordTier = tier, onStatus } = {},
      ) {
        const completed = /* @__PURE__ */ new Set(),
          failed = /* @__PURE__ */ new Map(),
          queue = createCaptureQueue();
        const camera = createEastRidgeObservation();
        const width = recordTier === "low" ? 960 : recordTier === "high" ? 1920 : 1440;
        const height = (width * 5) / 8;
        const params = new URLSearchParams(globalThis.location?.search);
        const measure = params.has("test") || params.has("recordMetrics");
        let viewpoint = "east-ridge-v1",
          baselineRead,
          status,
          latestTiming = null;
        let wideJob,
          pendingWide,
          retryAt = 0,
          beforeUnavailable = false;
        function report(part, error) {
          if (!error) failed.delete(part);
          else {
            const code =
              error.name === "QuotaExceededError"
                ? "quota"
                : error.name === "WebGLContextLostError"
                  ? "context"
                  : error.name === "PlaceCaptureError"
                    ? "capture"
                    : "storage";
            failed.set(part, code);
          }
          const next =
            ["context", "quota", "storage", "capture"].find((code) =>
              [...failed.values()].includes(code),
            ) ?? null;
          if (next !== status) {
            status = next;
            onStatus?.(status);
          }
        }
        function readLens() {
          if (baselineRead) return baselineRead;
          baselineRead = readPlaceBaselineContext({ metadataOnly: true })
            .then(({ frame, hasWorld, frameIds }) => {
              for (const id of frameIds) {
                if (id === "intervention" || /^aftermath:\d+$/.test(id)) completed.add(id);
              }
              const saved = frame?.camera;
              if (
                frame?.id === "before" &&
                frame.stage === "before" &&
                (!frame.site ||
                  (frame.site.x === SITE.x &&
                    frame.site.z === SITE.z &&
                    frame.site.size === SITE.size)) &&
                saved?.aspect === camera.aspect &&
                saved.fov > 0 &&
                saved.fov < 179 &&
                Array.isArray(saved.position) &&
                saved.position.length === 3 &&
                Array.isArray(saved.quaternion) &&
                saved.quaternion.length === 4 &&
                [...saved.position, ...saved.quaternion].every(Number.isFinite) &&
                Math.abs(Math.hypot(...saved.quaternion) - 1) <= 1e-5
              ) {
                viewpoint = frame.viewpoint === "east-ridge-v1" ? frame.viewpoint : null;
                camera.position.fromArray(saved.position);
                camera.quaternion.fromArray(saved.quaternion);
                camera.fov = saved.fov;
                camera.updateProjectionMatrix();
              }
              return { present: frame?.hasImage === true, locked: !!frame || hasWorld };
            })
            .catch((error) => {
              baselineRead = null;
              throw error;
            });
          return baselineRead;
        }
        function checkpoint() {
          if (!habitat.model.equipped) return null;
          return {
            seed: state.seed,
            evidence: state.evidence,
            basin: habitat.save(),
            ...(state.installation ? { installation: { ...state.installation } } : {}),
          };
        }
        async function durable() {
          try {
            if (wideJob?.id === "before" && pendingWide) await pendingWide;
            const saved = checkpoint();
            if (!saved) return false;
            const written = await writeWorld(saved);
            report("world", null);
            return written;
          } catch (error) {
            report("world", error);
            return false;
          }
        }
        function checkContext() {
          if (renderer.getContext().isContextLost())
            throw new DOMException(
              "GPU context lost during place exposure",
              "WebGLContextLostError",
            );
        }
        async function expose(stage, id, observation, sample) {
          checkContext();
          const lens = observation?.camera ?? camera;
          const lensName = observation?.viewpoint ?? viewpoint;
          const { s, capturedAt, capturedRegions, terrain, equipment } = sample;
          const target = new WebGLRenderTarget(width, height);
          target.texture.colorSpace = SRGBColorSpace;
          const frame = new Scene();
          frame.background = new Color(197895);
          frame.environment = sample.environment;
          frame.environmentIntensity = 0.55;
          frame.fog = new FogExp2(7489080, 75e-6);
          frame.add(terrain, equipment, new HemisphereLight(12111079, 4278871, 0.16));
          const light = new DirectionalLight(0xffe5c6, 2.45);
          light.target.position.set(SITE.x, surface.heightAt(SITE.x, SITE.z), SITE.z);
          light.position.copy(light.target.position).add(new Vector3(-1400, 2600, 1700));
          light.castShadow = true;
          light.shadow.mapSize.setScalar(tier === "low" ? 256 : 1024);
          Object.assign(light.shadow.camera, {
            left: -1e3,
            right: 1e3,
            top: 1e3,
            bottom: -1e3,
            near: 100,
            far: 9e3,
          });
          const shadowTexel = 2e3 / light.shadow.mapSize.x;
          light.shadow.bias = (-shadowTexel * 1.2) / 8900;
          light.shadow.normalBias = shadowTexel * 1.5;
          const fill = new DirectionalLight(0xffc396, 0.27);
          fill.position.set(-1380, 540, -2610);
          frame.add(light, light.target, fill);
          const previous = renderer.getRenderTarget(),
            auto = renderer.shadowMap.autoUpdate,
            previousShadowUpdate = renderer.shadowMap.needsUpdate;
          const buffer = new Uint8Array(width * height * 4);
          try {
            let readback;
            try {
              renderer.shadowMap.autoUpdate = true;
              renderer.setRenderTarget(target);
              sample.drawSurface(() => renderer.render(frame, lens));
              readback = renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, buffer);
            } finally {
              renderer.setRenderTarget(previous);
              renderer.shadowMap.autoUpdate = auto;
              renderer.shadowMap.needsUpdate = previousShadowUpdate;
            }
            await readback;
            checkContext();
            const stride = width * 4,
              row = new Uint8Array(stride);
            for (let y = 0; y < height / 2; y++) {
              const first = y * stride,
                last = (height - 1 - y) * stride;
              row.set(buffer.subarray(first, first + stride));
              buffer.copyWithin(first, last, last + stride);
              buffer.set(row, last);
            }
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.putImageData(
              new ImageData(new Uint8ClampedArray(buffer.buffer), width, height),
              0,
              0,
            );
            let imageURL;
            try {
              imageURL = await encodeFrame(canvas, 0.91);
            } finally {
              canvas.width = canvas.height = 0;
            }
            return {
              id,
              stage,
              seconds: s.time,
              image: imageURL,
              width,
              height,
              tier: recordTier,
              capturedAt,
              site: { ...SITE },
              ...(lensName ? { viewpoint: lensName } : {}),
              ...(observation ? { surface: observation.surface } : {}),
              camera: {
                position: lens.position.toArray(),
                quaternion: lens.quaternion.toArray(),
                fov: lens.fov,
                aspect: lens.aspect,
              },
              status: observation
                ? stage === "surface-wet"
                  ? "물기가 생긴 지표"
                  : "마른 지표"
                : stage === "before"
                  ? "개입 이전"
                  : !s.heatPower && !s.pumpPower
                    ? "설비 대기"
                    : s.eventAt === null
                      ? "초기 가동"
                      : "안정 운전",
              resources: {
                stored: s.storedKilograms,
                reserve: s.reserve,
                heatPower: s.heatPower,
                pumpPower: s.pumpPower,
                eventAt: s.eventAt,
                changed: s.changed,
                operation: s.operation,
                surfaceChange: s.surfaceChange,
              },
              regions: capturedRegions,
            };
          } finally {
            target.dispose();
            light.shadow.dispose();
            frame.traverse((node) => {
              if (node.isInstancedMesh) node.dispose();
            });
          }
        }
        function prepare(stage, id, observation) {
          const world = checkpoint();
          let sample = {
            s: habitat.snapshot(),
            capturedAt: /* @__PURE__ */ new Date().toISOString(),
            capturedRegions: regions(habitat.model),
            environment: scene.environment,
            terrain: surface.group.clone(true),
            equipment: habitat.group.clone(true),
            drawSurface: habitat.freezeObservedSurface(),
          };
          sample.terrain.visible = true;
          sample.equipment.visible = stage !== "before" && habitat.model.equipped;
          let record, captureMs;
          return () =>
            queue.run(async () => {
              if (!observation) {
                const baseline = await readLens();
                if (stage === "before" && baseline.locked) return baseline.present;
                if (completed.has(id)) return true;
              }
              if (!record) {
                const start2 = performance.now();
                try {
                  record = await expose(stage, id, observation, sample);
                } catch (error) {
                  checkContext();
                  throw Object.assign(new Error("Place image capture failed", { cause: error }), {
                    name: "PlaceCaptureError",
                  });
                }
                captureMs = performance.now() - start2;
                sample = null;
              }
              const start = performance.now();
              const result = observation
                ? await writeSurfaceExposure(record, world)
                : await writeExhibitionRecord(record, "frames", world);
              latestTiming = { stage, captureMs, writeMs: performance.now() - start };
              if (measure)
                window.dispatchEvent(
                  new CustomEvent("place-record-saved", { detail: latestTiming }),
                );
              return result;
            });
        }
        const observer =
          habitat.model.equipped && ["arrival", "terraform", "ending"].includes(state.phase)
            ? createSurfaceObserver(habitat.model, prepare, (error) => report("surface", error))
            : null;
        function writeWide(stage, id) {
          if (pendingWide) return pendingWide;
          try {
            wideJob ??= { id, run: prepare(stage, id) };
          } catch (error) {
            report("wide", error);
            retryAt = performance.now() + 1e4;
            return Promise.resolve(false);
          }
          const job = wideJob;
          pendingWide = job
            .run()
            .then((result) => {
              if (job.id === "before" && !result) beforeUnavailable = true;
              else completed.add(job.id);
              wideJob = null;
              retryAt = 0;
              report("wide", null);
              return !!result;
            })
            .catch((error) => {
              report("wide", error);
              retryAt = performance.now() + 1e4;
              return false;
            })
            .finally(() => {
              pendingWide = null;
            });
          return pendingWide;
        }
        function pristine() {
          return (
            habitat.model.state.time === 0 &&
            !state.baselineClosed &&
            !state.placeInherited &&
            !state.installation?.existing &&
            !(state.installation?.elapsed >= 142)
          );
        }
        function update() {
          observer?.update();
          if (pendingWide || performance.now() < retryAt || !habitat.model.equipped) return;
          if (wideJob) {
            writeWide();
            return;
          }
          const s = habitat.model.state;
          const stage =
            s.time < 64
              ? "before"
              : s.eventAt !== null && s.time >= s.eventAt + 60
                ? "aftermath"
                : "intervention";
          if (stage === "before" && (beforeUnavailable || state.phase !== "arrival" || !pristine()))
            return;
          if (stage === "intervention" && s.time < 64.2) return;
          const id =
            stage === "aftermath"
              ? `aftermath:${Math.floor((s.time - s.eventAt - 60) / 300)}`
              : stage;
          if (!completed.has(id)) writeWide(stage, id);
        }
        return {
          update,
          async captureBefore() {
            if (completed.has("before")) return true;
            if (beforeUnavailable || !pristine() || performance.now() < retryAt) return false;
            return writeWide("before", "before");
          },
          persist: durable,
          async flush() {
            await Promise.all([pendingWide, observer?.flush()]);
            await queue.flush();
            return durable();
          },
          snapshot: () => ({
            available: status == null,
            status: status ?? null,
            completed: [...completed],
            busy: !!pendingWide || queue.busy,
            latestTiming,
            recordTier,
            ...(observer ? { surface: observer.snapshot() } : {}),
          }),
        };
      }

      // works/shared/performance-policy.js
      function performanceTier(
        params = new URLSearchParams(globalThis.location?.search || ""),
        device = globalThis.navigator || {},
        viewport = globalThis,
      ) {
        const forced = params.get("quality");
        if (["high", "mid", "low"].includes(forced)) return forced;
        if (params.has("terminal") || forced === "critical") return "low";
        if (params.has("full")) return "high";
        const coarse = viewport.matchMedia?.("(any-pointer: coarse)").matches;
        const mobile =
          /Android|iPhone|iPad|iPod/i.test(device.userAgent || "") ||
          (device.maxTouchPoints > 0 && coarse);
        if (mobile || (viewport.innerWidth || 1024) < 700) return "low";
        return (device.hardwareConcurrency || 4) >= 8 && (device.deviceMemory ?? 8) >= 8
          ? "high"
          : "mid";
      }
      function placeRenderTier(
        params = new URLSearchParams(globalThis.location?.search || ""),
        device = globalThis.navigator || {},
        viewport = globalThis,
      ) {
        const requested = params.get("quality");
        if (["low", "mid", "high"].includes(requested)) return requested;
        if (/Macintosh/i.test(device.userAgent || "") && device.maxTouchPoints > 1) return "low";
        const automatic = new URLSearchParams(params);
        automatic.delete("full");
        return performanceTier(automatic, device, viewport) === "low" ? "low" : "mid";
      }
      function recordQuality(sceneTier, params) {
        const requested = params.get("recordQuality");
        return ["low", "mid", "high"].includes(requested) ? requested : sceneTier;
      }

      // works/first_dawn/habitat/record-status.js
      var notices = {
        quota:
          "저장 공간이 부족해 새 기록을 보관하지 못했습니다. 기존 기록을 내보낸 뒤 기기의 여유 공간을 확인해 주세요.",
        storage:
          "장소 기록을 저장할 수 없습니다. 브라우저의 저장 권한과 여유 공간을 확인해 주세요.",
        capture: "현장 사진을 저장하지 못했습니다. 관측 조건이 맞으면 촬영을 다시 시도합니다.",
        context: "그래픽 연결이 끊겨 현장 촬영을 일시 중지했습니다.",
        session:
          "이 탭의 진행 위치를 저장하지 못했습니다. 브라우저의 저장 권한과 여유 공간을 확인해 주세요.",
        world: "장기 저장소의 체크포인트에서 관측을 재개했습니다.",
        tab: "이 탭에 남은 체크포인트에서 관측을 재개했습니다.",
        reset: "이전 진행 위치를 복구할 수 없어 현재 장면을 처음부터 엽니다.",
      };
      function createRecordStatus(recovery) {
        let capture = recovery.available ? null : "storage",
          session = null;
        let resume = recovery.recovered
          ? recovery.source === "world"
            ? "world"
            : recovery.source === "session"
              ? "tab"
              : "reset"
          : null;
        let node;
        function display() {
          const code = capture || session || resume;
          if (!code) {
            if (node) node.hidden = true;
            return;
          }
          if (!node) {
            node = document.createElement("p");
            node.id = "place-record-status";
            node.setAttribute("role", "status");
            node.style.cssText =
              "position:fixed;z-index:12;left:max(18px,env(safe-area-inset-left));bottom:calc(68px + env(safe-area-inset-bottom));max-width:min(38ch,82vw);margin:0;padding:8px 12px;background:rgba(3,9,12,.85);color:#e4eeee;font:13px/1.6 system-ui;pointer-events:none";
            document.body.append(node);
          }
          if (node.dataset.status !== code) {
            node.dataset.status = code;
            node.textContent = notices[code];
          }
          node.hidden = false;
        }
        display();
        if (resume)
          setTimeout(() => {
            resume = null;
            display();
          }, 7e3);
        return {
          recorder(code) {
            capture = code;
            display();
          },
          session(saved) {
            session = saved ? null : "session";
            display();
          },
        };
      }
      return __toCommonJS(stdin_exports);
    })();

    placeRecordBindings = bundledPlaceRecords;
  }
  return placeRecordBindings;
}
function writeExhibitionRecord(...args) {
  return placeRecordsForScene().writeExhibitionRecord(...args);
}
function inheritPlace(...args) {
  if (globalThis.BTKScenePreview?.active)
    return Promise.resolve({ source: "none", available: true, inherited: false, recovered: false });
  return placeRecordsForScene().inheritPlace(...args);
}
function createPlaceRecorder(...args) {
  if (globalThis.BTKScenePreview?.active) return globalThis.BTKScenePreview.recorder;
  return placeRecordsForScene().createPlaceRecorder(...args);
}
function placeRenderTier(...args) {
  return placeRecordsForScene().placeRenderTier(...args);
}
function recordQuality(...args) {
  return placeRecordsForScene().recordQuality(...args);
}
function createRecordStatus(...args) {
  return placeRecordsForScene().createRecordStatus(...args);
}

// works/shared/candidate-survey.js
var PRESERVE_X = -1310;
var INTERVENTION = Object.freeze({
  minX: -1475,
  maxX: -1325,
  minZ: 3120,
  maxZ: 3480,
});
var CANDIDATE_STATIONS = Object.freeze([
  {
    id: "P04-001",
    body: "candidate",
    planet: "PLANET 04",
    world: "CANDIDATE BASIN",
    label: "POTENTIAL WATER SOURCE · HYDRATED MINERALS",
    ko: "물 공급원 후보 · 수화광물",
    elements: ["H", "O"],
    compounds: "수화광물 · 가열 시 수분 회수 가능성",
    x: -1320,
    z: 3280,
    radius: 8,
    order: 0,
    capture: {
      profile: "wide",
      lens: "FOLLOW CAMERA",
      viewpoint: "ROVER FOLLOW / BOUNDARY",
      aspect: 1.6,
      zoom: 1,
      projection: "rectilinear",
    },
  },
  {
    id: "P04-002",
    body: "candidate",
    planet: "PLANET 04",
    world: "CANDIDATE BASIN",
    label: "POTENTIAL SOURCES OF CARBON AND NITROGEN · CARBONATES AND NITRATES",
    ko: "탄소·질소 공급원 후보 · 탄산염과 질산염",
    elements: ["C", "N"],
    compounds: "탄산염과 질산염 · 이산화탄소와 질소 공급원 후보",
    x: -1410,
    z: 3300,
    radius: 8,
    order: 1,
    capture: {
      profile: "wide",
      lens: "FOLLOW CAMERA",
      viewpoint: "ROVER FOLLOW / FOOTPRINT",
      aspect: 1.6,
      zoom: 1,
      projection: "rectilinear",
    },
  },
  {
    id: "P04-003",
    body: "candidate",
    planet: "PLANET 04",
    world: "CANDIDATE BASIN",
    label: "POTENTIAL CROP NUTRIENTS · PHOSPHATES AND SULFATES",
    ko: "작물 양분 후보 · 인산염과 황산염",
    elements: ["P", "S"],
    compounds: "인산염과 황산염 · 비료 원료 후보",
    x: -1450,
    z: 3220,
    radius: 8,
    order: 2,
    capture: {
      profile: "wide",
      lens: "FOLLOW CAMERA",
      viewpoint: "ROVER FOLLOW / REFERENCE",
      aspect: 1.6,
      zoom: 1,
      projection: "rectilinear",
    },
  },
]);
function validDecision(d) {
  return (
    d?.version === 1 &&
    d.planet === "candidate" &&
    d.status === "limited-settlement" &&
    d.preserveX === PRESERVE_X &&
    Object.keys(INTERVENTION).every((k) => d.intervention?.[k] === INTERVENTION[k]) &&
    Array.isArray(d.observations) &&
    d.observations.length === 3 &&
    CANDIDATE_STATIONS.every((s) => d.observations.includes(s.id))
  );
}

// works/first_dawn/habitat/conditions.js
function validSurvey(s) {
  return (
    s?.version === 1 &&
    s.sampleCount === 6 &&
    s.siteCount === 3 &&
    ["insulation", "conduction", "thermalDemand", "fines", "correlation", "substrate"].every(
      (k) => Number.isFinite(s[k]) && s[k] >= 0 && s[k] <= 1,
    )
  );
}
var BASE_OPERATION = Object.freeze({
  version: 1,
  source: "baseline",
  heatCost: 1,
  pumpCost: 1,
  heatTransfer: 1,
  recoveryRate: 1,
  stableSeconds: 10,
});
function operationFromSurvey(s) {
  if (!validSurvey(s)) return { ...BASE_OPERATION };
  return {
    version: 1,
    source: "mission-record",
    heatCost: 1.2 - 0.16 * s.insulation - 0.1 * s.conduction + 0.12 * s.thermalDemand,
    pumpCost: 0.92 + 0.28 * s.fines + 0.18 * s.substrate,
    heatTransfer: 1.06 + 0.08 * s.conduction - 0.02 * s.thermalDemand,
    recoveryRate: 1.18 - 0.16 * s.fines - 0.08 * s.substrate,
    stableSeconds: 10 + 3 * (1 - s.correlation),
  };
}
// Surface-comparison journeys do not claim the six legacy samples.
// The operator caps pump throughput and its proportional electrical load.
// The heat model and the initial amount of water remain local to the basin.
function validTestPlan(p) {
  return (
    p?.version === 1 &&
    ["grade", "shade", "seam", "pad", "cross"].includes(p.site) &&
    ["along", "across", "cross"].includes(p.foundation) &&
    ["standard", "repeat", "unknown"].includes(p.water) &&
    p.flow === { standard: 100, repeat: 95, unknown: 90 }[p.water] &&
    (p.slope === null || (Number.isFinite(p.slope) && p.slope >= 0 && p.slope <= 90)) &&
    Number.isInteger(p.stableSeconds) &&
    p.stableSeconds >= 10 &&
    p.stableSeconds <= 13
  );
}
function restoreOperation(saved, survey, plan) {
  if (!saved) {
    if (!validTestPlan(plan)) return operationFromSurvey(survey);
    const limit = plan.flow / 100;
    return {
      ...BASE_OPERATION,
      source: "mission-record",
      pumpCost: limit,
      recoveryRate: limit,
      stableSeconds: plan.stableSeconds,
      testPlan: { ...plan },
    };
  }
  const p = saved.operation ?? BASE_OPERATION;
  if (
    p.version !== 1 ||
    !["baseline", "mission-record"].includes(p.source) ||
    !["heatCost", "pumpCost", "heatTransfer", "recoveryRate"].every(
      (k) => Number.isFinite(p[k]) && p[k] >= 0.7 && p[k] <= 1.6,
    ) ||
    !Number.isFinite(p.stableSeconds) ||
    p.stableSeconds < 10 ||
    p.stableSeconds > 13
  )
    throw Error("Invalid basin operating conditions");
  return { ...p };
}

// works/first_dawn/habitat/model.js
var GRID = 64;
var STEP = 0.1;
var TIME_SCALE = 30;
var SITE = Object.freeze({ x: -1400, z: 3300, size: 640 });
var COUNT = GRID * GRID;
var L = 334e3;
var LV = 25e5;
var CP = 4200;
var SOIL = 3e4;
var clamp3 = (x, a, b) => Math.max(a, Math.min(b, x));
function createBasinModel(
  heightAt,
  saved = null,
  { equipment = true, survey = null, decision = null } = {},
) {
  const equipped = saved?.equipment ?? equipment;
  const policy = validDecision(decision)
    ? decision
    : validDecision(saved?.decision)
      ? saved.decision
      : null;
  const operation = Object.freeze(restoreOperation(saved, survey, policy?.testPlan));
  const fields = {};
  for (const name of ["water", "enthalpy", "vapor", "vaporHeat", "sediment", "trace"])
    fields[name] = new Float64Array(COUNT);
  const { water, enthalpy, vapor, vaporHeat, sediment, trace } = fields;
  const height = new Float64Array(COUNT),
    sedimentOrigin = new Float64Array(COUNT),
    wetHistory = new Float64Array(COUNT),
    shelter = new Float64Array(COUNT),
    heater = new Float64Array(COUNT);
  const liquid = new Float64Array(COUNT),
    temperature = new Float64Array(COUNT);
  let initialWater = 0,
    initialSediment = 0,
    initialHeat = 0;
  for (let j = 0; j < GRID; j++)
    for (let i = 0; i < GRID; i++) {
      const k = j * GRID + i,
        x = SITE.x + (i / (GRID - 1) - 0.5) * SITE.size,
        z = SITE.z + (j / (GRID - 1) - 0.5) * SITE.size;
      height[k] = heightAt(x, z);
      shelter[k] = clamp3((heightAt(x - 110, z + 80) - height[k]) / 65, 0, 1);
      const valley = Math.exp(-Math.pow((x - SITE.x - 70 * Math.sin(j * 0.055)) / 200, 2));
      water[k] =
        (0.03 + 0.85 * valley * (0.35 + 0.65 * shelter[k])) *
        Math.pow(Math.sin((Math.PI * i) / (GRID - 1)) * Math.sin((Math.PI * j) / (GRID - 1)), 2);
      enthalpy[k] = (-3 - shelter[k] * 4) * (SOIL + water[k] * CP);
      sediment[k] = 0.2 + 0.1 * shelter[k];
      sedimentOrigin[k] = sediment[k];
      heater[k] = Math.exp(-Math.pow((i - 32) / 8, 2) - Math.pow((j - 30) / 21, 4));
      if (
        policy &&
        (x < policy.intervention.minX ||
          x > policy.intervention.maxX ||
          z < policy.intervention.minZ ||
          z > policy.intervention.maxZ)
      )
        heater[k] = 0;
      initialHeat += enthalpy[k];
      initialWater += water[k];
      initialSediment += sediment[k];
    }
  const state2 = {
    version: 1,
    steps: 0,
    time: 0,
    reserve: 0.72,
    stored: 0,
    storedHeat: 0,
    pumped: 0,
    waterOut: 0,
    sedimentOut: 0,
    heatBoundary: 0,
    heatOut: 0,
    generated: 0,
    consumed: 0,
    heating: false,
    pumping: false,
    stableFor: 0,
    eventAt: null,
    eventCount: 0,
    wind: 0,
    flow: 0,
    pumpPower: 0,
    heatPower: 0,
    storageWarning: false,
  };
  if (saved) {
    if (
      saved.version !== 1 ||
      typeof saved.equipment !== "boolean" ||
      !saved.state ||
      !Number.isInteger(saved.state.steps) ||
      saved.state.steps < 0 ||
      !Object.values(saved.state).every((v) => typeof v !== "number" || Number.isFinite(v)) ||
      Object.keys(fields).some(
        (name) =>
          !Array.isArray(saved[name]) ||
          saved[name].length !== COUNT ||
          saved[name].some((v) => !Number.isFinite(v) || (name !== "enthalpy" && v < 0)),
      )
    )
      throw new Error("Invalid local basin checkpoint");
    for (const [key2, value] of Object.entries(state2)) {
      const restored = saved.state[key2];
      if (key2 === "pumped" && restored === void 0) continue;
      if (key2 === "eventAt") {
        if (
          restored !== null &&
          (!Number.isFinite(restored) || restored < 0 || restored > saved.state.time)
        )
          throw new Error("Invalid basin event clock");
      } else if (
        typeof restored !== typeof value ||
        (typeof value === "number" && !Number.isFinite(restored))
      )
        throw new Error("Invalid basin scalar: " + key2);
    }
    if (
      saved.state.reserve < 0 ||
      saved.state.reserve > 1 ||
      saved.state.stored < 0 ||
      saved.state.waterOut < 0 ||
      Math.abs(saved.state.time - saved.state.steps * STEP) > 1e-6
    )
      throw new Error("Invalid basin resource balance");
    Object.assign(state2, saved.state);
    for (const name of Object.keys(fields)) fields[name].set(saved[name]);
    if (saved.surfaceHistory) {
      for (const key2 of ["sedimentOrigin", "wetHistory"]) {
        const values = saved.surfaceHistory[key2];
        if (
          !Array.isArray(values) ||
          values.length !== COUNT ||
          values.some((v) => !Number.isFinite(v) || v < 0)
        )
          throw Error("Invalid basin surface history");
      }
      sedimentOrigin.set(saved.surfaceHistory.sedimentOrigin);
      wetHistory.set(saved.surfaceHistory.wetHistory);
    } else {
      sedimentOrigin.set(sediment);
    }
    if (saved.balance) {
      const { water: water2, sediment: sediment2, heat } = saved.balance;
      if (![water2, sediment2, heat].every(Number.isFinite) || water2 <= 0 || sediment2 <= 0)
        throw new Error("Invalid basin conservation baseline");
      initialWater = water2;
      initialSediment = sediment2;
      initialHeat = heat;
    } else {
      initialWater = state2.stored + state2.waterOut;
      initialSediment = state2.sedimentOut;
      initialHeat = state2.storedHeat + state2.heatOut - state2.heatBoundary;
      for (let k = 0; k < COUNT; k++) {
        initialWater += water[k] + vapor[k];
        initialSediment += sediment[k];
        initialHeat += enthalpy[k] + vaporHeat[k];
      }
    }
  }
  function phases() {
    for (let k = 0; k < COUNT; k++) {
      const latent = water[k] * L,
        e = enthalpy[k];
      liquid[k] = e < 0 ? 0 : e < latent ? e / L : water[k];
      temperature[k] =
        e < 0 ? e / (SOIL + water[k] * CP) : e > latent ? (e - latent) / (SOIL + water[k] * CP) : 0;
    }
  }
  phases();
  function recordWetSurface() {
    for (let k = 0; k < COUNT; k++) wetHistory[k] = Math.max(wetHistory[k], liquid[k]);
  }
  function move(a, b, amount) {
    amount = Math.min(amount, liquid[a]);
    if (!(amount > 0)) return;
    const heat = amount * (L + CP * temperature[a]);
    water[a] -= amount;
    liquid[a] -= amount;
    enthalpy[a] -= heat;
    water[b] += amount;
    liquid[b] += amount;
    enthalpy[b] += heat;
    const s = Math.min(sediment[a], amount * 0.016);
    sediment[a] -= s;
    sediment[b] += s;
    trace[a] += s;
    trace[b] += s;
    state2.flow += amount;
  }
  function step() {
    const dt = STEP * TIME_SCALE,
      t = state2.steps * STEP;
    const active = equipped && t >= 64;
    state2.wind = 2.7 + 1.2 * Math.sin(t / 89) + 0.4 * Math.sin(t / 31);
    const sunlight = 145 + 30 * Math.sin(t / 310);
    const generation = active ? 36e-4 * (0.8 + 0.2 * Math.cos(t / 210)) : 0;
    const capacity = Math.min(generation * STEP, 1 - state2.reserve);
    state2.reserve += capacity;
    state2.generated += capacity;
    let available = 0;
    for (let k = 0; k < COUNT; k++) available += liquid[k] * heater[k];
    if (!active) state2.heating = state2.pumping = false;
    else {
      if (state2.reserve < 0.18 || state2.stored > 44) state2.heating = false;
      else if (state2.reserve > 0.56 && state2.stored < 24) state2.heating = true;
      if (state2.reserve < 0.12 || state2.stored > 65) state2.pumping = false;
      else if (state2.reserve > 0.3 && state2.stored < 48 && available > 0.08)
        state2.pumping = true;
    }
    if (available < 0.02) state2.pumping = false;
    const maintenance = state2.eventAt !== null;
    const pumpRate = maintenance ? 0.38 : 1;
    const heatRate = maintenance ? 0.65 : 1;
    const demand = active
      ? 6e-4 +
        (state2.heating ? 48e-4 * heatRate * operation.heatCost : 0) +
        (state2.pumping ? 11e-4 * pumpRate * operation.pumpCost : 0)
      : 0;
    const used = Math.min(state2.reserve, demand * STEP),
      power = demand ? used / (demand * STEP) : 0;
    state2.reserve -= used;
    state2.consumed += used;
    state2.heatPower = state2.heating ? power * heatRate : 0;
    state2.pumpPower = state2.pumping ? power * pumpRate : 0;
    state2.flow = 0;
    for (let k = 0; k < COUNT; k++) {
      const ice = water[k] - liquid[k],
        albedo = 0.19 + 0.49 * clamp3(ice / 0.32, 0, 1);
      const kelvin = temperature[k] + 273.15;
      const loss = 0.92 * 5670374419e-17 * (kelvin ** 4 - 250 ** 4) + 1.6 * (kelvin - 263);
      const q =
        (sunlight * (1 - albedo) * (1 - 0.48 * shelter[k]) -
          loss +
          250 * heater[k] * state2.heatPower * operation.heatTransfer) *
        dt;
      enthalpy[k] += q;
      state2.heatBoundary += q;
      const evaporation = Math.min(
        liquid[k],
        Math.max(0, enthalpy[k]) / (L + LV + CP * Math.max(0, temperature[k])),
        liquid[k] * 25e-6 * dt,
      );
      water[k] -= evaporation;
      vapor[k] += evaporation;
      const evaporationHeat = evaporation * (L + LV + CP * Math.max(0, temperature[k]));
      enthalpy[k] -= evaporationHeat;
      vaporHeat[k] += evaporationHeat;
      const condensed = vapor[k] * 9e-4 * dt;
      const condensationHeat = vaporHeat[k] * 9e-4 * dt;
      vapor[k] -= condensed;
      water[k] += condensed;
      vaporHeat[k] -= condensationHeat;
      enthalpy[k] += condensationHeat;
      const escaped = vapor[k] * 15e-5 * dt;
      const escapedHeat = vaporHeat[k] * 15e-5 * dt;
      vaporHeat[k] -= escapedHeat;
      state2.heatOut += escapedHeat;
      vapor[k] -= escaped;
      state2.waterOut += escaped;
      if (state2.pumping && heater[k] > 0.3) {
        const take = Math.min(
          Math.max(0, liquid[k] - evaporation),
          water[k],
          35e-5 * dt * state2.pumpPower * heater[k] * operation.recoveryRate,
        );
        const heat = take * (L + CP * Math.max(0, temperature[k]));
        water[k] -= take;
        enthalpy[k] -= heat;
        liquid[k] -= take;
        state2.stored += take;
        state2.pumped += take;
        state2.storedHeat += heat;
      }
    }
    if (active && state2.eventAt !== null && state2.stored > 0) {
      const use = Math.min(state2.stored, 0.065 * STEP);
      const heat = (state2.storedHeat * use) / state2.stored;
      state2.storedHeat -= heat;
      state2.heatOut += heat;
      state2.stored -= use;
      state2.waterOut += use;
    }
    phases();
    recordWetSurface();
    const reverse = state2.steps % 2;
    for (let n = 0; n < COUNT; n++) {
      const a = reverse ? COUNT - 1 - n : n,
        i = a % GRID,
        j = Math.floor(a / GRID);
      for (let direction2 = 0; direction2 < 2; direction2++) {
        const b = direction2 === 0 ? (i < GRID - 1 ? a + 1 : -1) : j < GRID - 1 ? a + GRID : -1;
        if (b < 0) continue;
        const difference = height[a] - height[b] + (liquid[a] - liquid[b]) * 1e-3;
        const from = difference > 0 ? a : b,
          to = difference > 0 ? b : a;
        move(from, to, liquid[from] * Math.min(0.08, Math.abs(difference) * 7e-4 * dt));
        if (state2.wind > 3.2 && liquid[a] < 0.015) {
          const dust = Math.min(sediment[a], 4e-6 * dt * (state2.wind - 3.2));
          sediment[a] -= dust;
          sediment[b] += dust;
          trace[a] += dust;
          trace[b] += dust;
        }
      }
    }
    phases();
    recordWetSurface();
    let mean = 0,
      weight = 0;
    for (let k = 0; k < COUNT; k++) {
      mean += temperature[k] * heater[k];
      weight += heater[k];
    }
    mean /= weight;
    const ready = active && state2.stored >= 18 && state2.reserve >= 0.28 && mean > -2 && mean < 12;
    state2.stableFor = ready ? state2.stableFor + STEP : 0;
    if (state2.eventAt === null && state2.stableFor >= operation.stableSeconds) {
      state2.eventAt = t;
      state2.heating = false;
      state2.eventCount++;
    }
    state2.steps++;
    state2.time = state2.steps * STEP;
  }
  function snapshot() {
    let total = state2.stored,
      solid = 0,
      fluid = 0,
      soil = 0,
      minTemp = Infinity,
      maxTemp = -Infinity,
      changed = 0,
      erosion = 0,
      deposition = 0,
      dryTrace = 0,
      heat = state2.storedHeat;
    for (let k = 0; k < COUNT; k++) {
      heat += enthalpy[k] + vaporHeat[k];
      total += water[k] + vapor[k];
      solid += water[k] - liquid[k];
      fluid += liquid[k];
      soil += sediment[k];
      changed += trace[k];
      const delta = sediment[k] - sedimentOrigin[k];
      erosion += Math.max(0, -delta);
      deposition += Math.max(0, delta);
      if (wetHistory[k] > 0.012 && liquid[k] < 3e-3) dryTrace++;
      minTemp = Math.min(minTemp, temperature[k]);
      maxTemp = Math.max(maxTemp, temperature[k]);
    }
    return {
      ...state2,
      ice: solid,
      liquid: fluid,
      water: total,
      waterError: (total + state2.waterOut - initialWater) / initialWater,
      sedimentError: (soil + state2.sedimentOut - initialSediment) / initialSediment,
      heatError:
        (heat + state2.heatOut - initialHeat - state2.heatBoundary) /
        Math.max(1, Math.abs(initialHeat), Math.abs(state2.heatBoundary)),
      reserveError: state2.reserve - 0.72 - state2.generated + state2.consumed,
      minTemp,
      maxTemp,
      changed,
      surfaceChange: {
        erodedKilograms: erosion * (SITE.size / (GRID - 1)) ** 2,
        depositedKilograms: deposition * (SITE.size / (GRID - 1)) ** 2,
        dryTraceArea: dryTrace * (SITE.size / (GRID - 1)) ** 2,
      },
      equipment: equipped,
      settlementDecision: policy,
      directInterventionCells: heater.reduce((count, h) => count + Number(h > 0), 0),
      grid: GRID,
      localOnly: true,
      operation: { ...operation },
      storedKilograms: state2.stored * (SITE.size / (GRID - 1)) ** 2,
      atmosphere: {
        pressurePa: 9e4,
        airKelvin: 263,
        skyKelvin: 250,
        authored: true,
      },
    };
  }
  return {
    state: state2,
    equipped,
    testPlan: validTestPlan(operation.testPlan) ? operation.testPlan : null,
    fields,
    sedimentOrigin,
    wetHistory,
    height,
    liquid,
    temperature,
    step,
    snapshot,
    advance(seconds2) {
      const steps = Math.floor((seconds2 + 1e-7) / STEP);
      while (state2.steps < steps) step();
    },
    save() {
      const result = {
        version: 1,
        equipment: equipped,
        ...(policy ? { decision: policy } : {}),
        operation: { ...operation },
        surfaceHistory: {
          sedimentOrigin: Array.from(sedimentOrigin),
          wetHistory: Array.from(wetHistory),
        },
        state: { ...state2 },
        balance: {
          water: initialWater,
          sediment: initialSediment,
          heat: initialHeat,
        },
      };
      for (const name of Object.keys(fields)) result[name] = Array.from(fields[name]);
      return result;
    },
  };
}

// works/first_dawn/terrain-light.js
var TERRAIN_SUN = Object.freeze([-1400, 2600, 1700]);
var horizontal = Math.hypot(TERRAIN_SUN[0], TERRAIN_SUN[2]);
var dx = TERRAIN_SUN[0] / horizontal;
var dz = TERRAIN_SUN[2] / horizontal;
var elevation = Math.atan2(TERRAIN_SUN[1], horizontal);
var smooth = (a, b, x) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
var PROFILES = Object.fromEntries(
  Object.entries({ high: 48, mid: 40, low: 28 }).map(([tier2, count]) => {
    const width = 465e-5 + { high: 0.012, mid: 0.017, low: 0.027 }[tier2];
    return [
      tier2,
      {
        distances: Float64Array.from(
          { length: count },
          (_, i) => 2 * Math.pow(2300, i / (count - 1)),
        ),
        lo: Math.tan(elevation - width),
        hi: Math.tan(elevation + width),
      },
    ];
  }),
);
function terrainSunVisibility(heightAt, x, y, z, tier2 = "mid") {
  const profile = PROFILES[tier2];
  let horizon = -Infinity;
  for (const distance of profile.distances)
    horizon = Math.max(
      horizon,
      (heightAt(x + dx * distance, z + dz * distance) - y - 0.12) / distance,
    );
  return 1 - smooth(profile.lo, profile.hi, horizon);
}
var PALE_MINERAL_GLSL = `
  vec3 mineralNormal=normalize(basinNormal);
  vec3 mineralDx=dFdx(basinPosition),mineralDy=dFdy(basinPosition);
  float mineralMetric=max(dot(mineralDx,mineralDx)+dot(mineralDy,mineralDy),.0001);
  float mineralCurvature=(dot(dFdx(mineralNormal),mineralDx)+dot(dFdy(mineralNormal),mineralDy))/mineralMetric;
  float mineralPocket=smoothstep(.00008,.0013,-mineralCurvature);
  float mineralCrest=smoothstep(.00008,.0013,mineralCurvature);
  float sedimentStability=1.-smoothstep(.045,.30,basinSlope);
  float sedimentShelter=clamp((1.-basinAO)*2.1+mineralPocket*.22,0.,1.);
  float looseDeposit=sedimentStability*(.35+.65*sedimentShelter);
  vec2 depositWarp=vec2(sin(basinPosition.z*.0017),sin(basinPosition.x*.0021))*95.;
  float depositDistance=length((basinPosition.xz-vec2(-1456.,3190.)+depositWarp)*vec2(1.15,.62));
  float depositReach=1.-smoothstep(380.,1550.,depositDistance);
  float depositFloor=smoothstep(1360.,1635.,-basinPosition.y)*sedimentStability;
  float paleDeposit=depositReach*depositFloor;
  // Dry mineral fines collect on the sheltered floor. Keep their value below
  // the white vehicle panels so that glancing light can still reveal texture.
  float bedPixel=sqrt(mineralMetric);
  float bedWarp=basinNoise(basinPosition.xz*.0018)-.5;
  float bedExposure=smoothstep(650.,840.,-basinPosition.y)*
                    (1.-smoothstep(1430.,1670.,-basinPosition.y));
  float bedWall=smoothstep(.045,.48,basinSlope)*(.55+.45*bedExposure);
  float bedFoot=smoothstep(1150.,1570.,-basinPosition.y)*
                smoothstep(.012,.14,basinSlope)*(1.-smoothstep(.2,.56,basinSlope));
  // Follow the elevation scale of the 58 m ledges. Uneven beds weather
  // differently. A tilted section crosses the horizontal mineral layers.
  float bedHeight=basinPosition.y+23.*bedWarp+dot(basinPosition.xz,vec2(.014,-.009));
  float bedFamily=basinNoise(vec2(bedHeight*.009,4.25+basinPosition.z*.0008))-.5;
  // Thick and thin beds alternate: the family stretches the sequence without folding it.
  float bedPhase=(bedHeight+46.*bedFamily)*.10833;
  float bedVisible=1.-smoothstep(.45,2.8,fwidth(bedPhase));
  // A second, slightly tilted sequence: beds swell, pinch out and merge along the wall.
  float bedEdge=(.66*sin(bedPhase)+.62*sin(bedPhase*.437+dot(basinPosition.xz,vec2(.0031,.0054))+1.7))*bedVisible;
  float bedRib=smoothstep(.18,.93,bedEdge)*(.65+.65*bedFamily);
  float bedShade=smoothstep(.22,.96,-bedEdge);
  // Elongated runnels follow the banks, opening into pale talus at the foot.
  vec2 bedFlow=vec2(basinPosition.z+.23*basinPosition.x+39.*bedWarp,
                    basinPosition.y+.15*basinPosition.x);
  // They spread and gather down the wall, and a resistant bed interrupts them.
  float bedFan=clamp(basinPosition.y+1150.,-420.,420.)*(.9*bedWarp+.1);
  float bedRill=basinNoise(vec2(bedFlow.x+bedFan+30.*bedFamily,bedFlow.y)*vec2(.031,.0085))-.5;
  float bedRun=bedRill*(1.-smoothstep(5.,26.,bedPixel))*(1.-.75*bedRib-.35*bedShade*bedWall);
  float bedWash=basinNoise((basinPosition.xz+vec2(36.,8.)*bedWarp)*vec2(.036,.009))-.5;
  float bedFines=bedWash*(1.-smoothstep(8.,34.,bedPixel));
  vec3 bedDust=vec3(.395,.368,.328)*(1.+.25*bedFines+.11*bedWarp);
  diffuseColor.rgb=mix(diffuseColor.rgb,bedDust,paleDeposit*.80);
  diffuseColor.rgb=mix(diffuseColor.rgb,bedDust,bedFoot*(.21+.28*bedRun));
  diffuseColor.rgb*=1.+bedWall*(.27*bedFamily+.18*bedRib-.14*bedShade+.26*bedRun+
                    (.10*mineralCrest-.13*mineralPocket)*smoothstep(1.,4.,bedPixel))+.19*bedFines*looseDeposit;
  diffuseColor.rgb*=mix(vec3(1.),vec3(1.04,.96,.90),bedWall*(.5+bedFamily));
  float bedRelief=bedWall*(1.9*bedRib-1.1*bedShade+3.2*bedRun)+.76*bedFoot*bedRun;
`;
function installTerrainLight(shader) {
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute float basinSunlight; varying float basinSun;",
    )
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nbasinSun=basinSunlight;");
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <common>",
    "#include <common>\n#define GROUND_SELF\nvarying float basinSun;",
  );
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <lights_fragment_begin>",
    ShaderChunk.lights_fragment_begin.replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      "getDirectionalLightInfo( directionalLight, directLight );\nif ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= basinSun;",
    ),
  );
}

// works/first_dawn/mobile-surface.js
function installMobileSurface(material) {
  material.userData.surfaceProfile = "mobile-planar";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 basinPosition; varying vec3 basinNormal; varying float basinSlope; varying float basinAO; attribute float basinOcclusion;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nbasinPosition=position; basinNormal=normal; basinSlope=1.-abs(normal.y); basinAO=basinOcclusion;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 basinPosition; varying vec3 basinNormal;
        varying float basinSlope; varying float basinAO;
        float mobileHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float basinNoise(vec2 p){
          vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(mobileHash(i),mobileHash(i+vec2(1,0)),f.x),
            mix(mobileHash(i+vec2(0,1)),mobileHash(i+vec2(1,1)),f.x),f.y);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        ${PALE_MINERAL_GLSL}
        vec3 planeNormal=abs(basinNormal);
        vec2 mineralPlane=planeNormal.y>max(planeNormal.x,planeNormal.z)?basinPosition.xz:
          (planeNormal.x>planeNormal.z?basinPosition.yz:basinPosition.xy);
        float rock=smoothstep(.10,.58,basinSlope)*(1.-looseDeposit*.42);
        // At a slant on the walls, so that beds and runnels do not weave with it.
        float mineral=basinNoise((planeNormal.y>max(planeNormal.x,planeNormal.z)?mineralPlane:
          mat2(.79,.61,-.61,.79)*mineralPlane)*.027);
        float nearDetail=1.-smoothstep(90.,380.,length(vViewPosition));
        float grain=0.;
        if(nearDetail>.001)grain=(basinNoise(mineralPlane*.6)-.5)*
          (1.-smoothstep(.25,.8,length(fwidth(mineralPlane*.6))));
        diffuseColor.rgb*=1.+(mineral-.5)*(.08+.09*rock)+grain*.15*nearDetail;
        diffuseColor.rgb*=mix(vec3(1.025,1.018,1.01),vec3(.91,.925,.94),rock*(.48+.12*mineralCrest));
        // Sub-metre aggregate
        float veil=1.-exp(-length(vViewPosition)*.00042);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.195,.15),veil*.10);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor=clamp(mix(.99,.85,rock)+looseDeposit*.025,.80,1.);",
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float relief=((mineral-.5)*mix(.14,2.1,rock)+bedRelief)*(1.-looseDeposit*.48);
        float visibility=1.-smoothstep(.45,1.5,length(fwidth(mineralPlane*.027)));
        vec3 sigmaX=dFdx(-vViewPosition),sigmaY=dFdy(-vViewPosition);
        vec3 gradX=cross(sigmaY,normal),gradY=cross(normal,sigmaX);
        float determinant=dot(sigmaX,gradX)*faceDirection;
        vec3 gradient=sign(determinant)*(dFdx(relief)*gradX+dFdy(relief)*gradY)*visibility;
        normal=normalize(max(abs(determinant),1.e-8)*normal-gradient);`,
      )
      .replace(
        "#include <aomap_fragment>",
        "#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=basinAO; reflectedLight.indirectSpecular*=basinAO;",
      )
      .replace(
        "#include <fog_fragment>",
        "#include <fog_fragment>\nfloat terrainLuma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));gl_FragColor.rgb=mix(vec3(terrainLuma),gl_FragColor.rgb,.672);",
      );
  };
  const detailCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    detailCompile(shader);
    installTerrainLight(shader);
  };
  material.customProgramCacheKey = () => "canyon-mobile-mineral-sun-v6";
}

// works/first_dawn/timeline.js
var DURATION = 108;
var CUTS = Object.freeze([20, 40, 68, 82]);
var SURFACE_AT = CUTS[3];
var LOW_PASS_AT = CUTS[3];

// works/first_dawn/surface-flight.js
var SURFACE_TRAVEL = 1280;
function surfaceProgress(seconds2) {
  const u = Math.max(0, Math.min(1, (seconds2 - LOW_PASS_AT) / (DURATION - LOW_PASS_AT)));
  return u * u * u * (10 + u * (-15 + 6 * u));
}
var surfaceTrackX = (progress) => 300 + 430 * progress;
var surfaceTrackZ = (progress) => 1020 + SURFACE_TRAVEL * (1 - progress);

// works/first_dawn/surface.js
var canyonCenter = (z) =>
  -1600 +
  245 * Math.sin(z * 32e-5) +
  145 * canyonNoise(z / 1900, 3, 11) +
  65 * canyonNoise(z / 650, 7, 29);
function canyonHash(x, z, seed) {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (((n ^ (n >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}
function canyonNoise(x, z, seed) {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = x - ix,
    fz = z - iz;
  const u = fx * fx * fx * (10 + fx * (-15 + 6 * fx)),
    v = fz * fz * fz * (10 + fz * (-15 + 6 * fz));
  const a = canyonHash(ix, iz, seed),
    b = canyonHash(ix + 1, iz, seed);
  const c = canyonHash(ix, iz + 1, seed),
    d = canyonHash(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a + (d - c - b + a) * u) * v;
}
function faultNoise(z, scale, seed) {
  const p = z / scale,
    i = Math.floor(p),
    f = p - i;
  const u = f * f * f * (10 + f * (-15 + 6 * f));
  return canyonHash(i, seed, 223) * (1 - u) + canyonHash(i + 1, seed, 223) * u;
}
var bankCuts = [];
for (const bank of [-1, 1]) {
  let z = -2500;
  for (let i = 0; i < 35; i++) {
    const sample = canyonHash(i, bank, 179) * 0.5 + 0.5;
    z += 145 + sample * 355;
    bankCuts.push([
      z,
      bank,
      canyonHash(i, bank, 181) * 0.76,
      45 + (canyonHash(i, bank, 183) * 0.5 + 0.5) * 155,
      65 + (canyonHash(i, bank, 187) * 0.5 + 0.5) * 120,
      0.98 + (canyonHash(i, bank, 191) * 0.5 + 0.5) * 0.52,
    ]);
  }
}
function canyonSection(x, z) {
  const center = canyonCenter(z),
    side = x < center ? -1 : 1,
    distance = Math.abs(x - center);
  const rim =
    125 * faultNoise(z, 1100, side * 41) +
    48 * faultNoise(z, 390, side * 59) +
    8 * faultNoise(z, 170, side * 67);
  const width = 710 + 70 * canyonNoise(z / 1700, side, 17) + rim;
  const q = distance / width;
  return { side, distance, width, q };
}
function parallelRift(z) {
  const center =
    canyonCenter(z) - 1710 + 145 * faultNoise(z, 1700, 251) + 42 * faultNoise(z, 570, 269);
  const chamber = 0.5 + 0.5 * canyonNoise(z / 1100, 4, 257);
  const opening = MathUtils.smoothstep(chamber, 0.28, 0.78);
  return {
    center,
    width: 65 + 310 * opening + 35 * faultNoise(z, 480, 263),
    depth: 100 + 690 * opening,
  };
}
var impacts = [
  [-4650, 5450, 330, 0.34],
  [-4360, 2100, 255, 0.31],
  [-2710, 4450, 190, 0.36],
  [-2850, 6500, 125, 0.3],
  [650, 4100, 230, 0.32],
];
for (let i = 0; i < 110; i++) {
  const x = -6800 + (canyonHash(i, 3, 271) * 0.5 + 0.5) * 8400;
  const z = -1800 + (canyonHash(i, 7, 277) * 0.5 + 0.5) * 10600;
  const r = 28 + Math.pow(canyonHash(i, 11, 281) * 0.5 + 0.5, 2.8) * 118;
  const section = canyonSection(x, z),
    rift = parallelRift(z);
  if (
    section.distance < section.width + r * 1.5 ||
    Math.abs(x - rift.center) < rift.width + r * 1.5 ||
    Math.hypot(x - 730, z - 1020) < 700 + r
  )
    continue;
  if (impacts.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr + r * 1.4)) continue;
  impacts.push([x, z, r, 0.28 + (canyonHash(i, 13, 283) * 0.5 + 0.5) * 0.13]);
}
function groundHeight(x, z) {
  const { side, distance, width, q } = canyonSection(x, z);
  const shoulder = 0.035 * canyonNoise(z / 780, side * 3, 353);
  const rise =
    0.18 * MathUtils.smoothstep(q, 0.18, 0.54) +
    0.15 * MathUtils.smoothstep(q, 0.49, 0.76) +
    0.4 * MathUtils.smoothstep(q, 0.64 + shoulder, 0.98 + shoulder) +
    0.27 * MathUtils.smoothstep(q, 0.84 + shoulder, 1.09 + shoulder);
  const incision = 1 - rise,
    wall = incision * (1 - incision) * 4;
  const plain =
    -620 +
    29 * canyonNoise(x / 2100, z / 1800, 127) +
    14 * canyonNoise(x / 650, z / 900, 139) +
    2.5 * canyonNoise(x / 70, z / 90, 317) +
    0.9 * canyonNoise(x / 24, z / 29, 331);
  const depth = 1040 + 95 * canyonNoise(z / 1700, 2, 101);
  const rockBreak =
    22 * canyonNoise(x / 90, z / 115, 193) * wall + 9 * canyonNoise(x / 38, z / 51, 197) * wall;
  const buttress = 44 * faultNoise(z + x * 0.32, 380, 73) * wall;
  const floorMask = 1 - MathUtils.smoothstep(q, 0.12, 0.35);
  const floor2 =
    12 * canyonNoise(x / 310, z / 500, 97) * floorMask +
    3 * Math.sin(x * 0.028 + z * 0.014 + canyonNoise(x / 420, z / 520, 199) * 2) * floorMask;
  const center = canyonCenter(z);
  const tributaryAxis = center + 760 + (z - 2800) * 0.4 + 80 * canyonNoise(z / 650, 9, 113);
  const tributary =
    (1 - MathUtils.smoothstep(Math.abs(x - tributaryAxis), 45, 270)) *
    Math.exp(-Math.pow((z - 2800) / 1900, 2));
  const bedPhase = (plain - incision * depth + 18 * canyonNoise(x / 1100, z / 1400, 347)) / 58;
  const bed = bedPhase - Math.floor(bedPhase);
  const ledge = MathUtils.smoothstep(bed, 0.2, 0.42) - MathUtils.smoothstep(bed, 0.68, 0.92) - 0.5;
  const ledgeRelief = ledge * 19 * wall * (0.65 + 0.35 * canyonNoise(x / 180, z / 260, 349));
  let surface =
    plain - incision * depth + buttress + rockBreak + floor2 - tributary * 220 + ledgeRelief;
  if (q < 1.8)
    for (const [head, bank, slope, cutDepth, cutWidth, reach] of bankCuts) {
      if (bank !== side || Math.abs(z - head) > 520) continue;
      const axis3 =
        head + slope * (distance - width * 0.64) + 26 * canyonNoise(distance / 210, bank * 2, 163);
      const taper = cutWidth * (0.62 + 0.52 * MathUtils.smoothstep(q, 0.45, 1.1));
      const gully = Math.exp(-Math.pow(Math.abs(z - axis3) / taper, 2));
      const exposed =
        MathUtils.smoothstep(q, 0.22 + reach * 0.09, 0.5) *
        (1 - MathUtils.smoothstep(q, reach - 0.22, reach + 0.18));
      surface -= cutDepth * gully * exposed;
      if (cutDepth > 145) {
        const fork = MathUtils.smoothstep(q, 0.54, 1.08);
        const branchAxis = axis3 + bank * cutWidth * 2.1 * fork;
        const branch = Math.exp(-Math.pow(Math.abs(z - branchAxis) / (taper * 0.36), 1.7));
        surface -= cutDepth * 0.24 * branch * exposed * fork;
      }
      const fan =
        Math.exp(-Math.pow((q - 0.27) / 0.17, 2)) *
        Math.exp(-Math.pow((z - head + slope * width * 0.3) / (cutWidth * 2.1), 2));
      surface += cutDepth * fan * (0.32 + 0.06 * canyonNoise(x / 28, z / 37, 317));
    }
  const rift = parallelRift(z),
    rq = Math.abs(x - rift.center) / rift.width;
  if (rq < 1.5) {
    const profile =
      0.38 * MathUtils.smoothstep(rq, 0.1, 0.78) + 0.62 * MathUtils.smoothstep(rq, 0.48, 1.14);
    surface -= rift.depth * (1 - profile);
    surface += 12 * faultNoise(z + x * 0.6, 280, 293) * (1 - MathUtils.smoothstep(rq, 0.7, 1.3));
  }
  const mesaMask = MathUtils.smoothstep(q, 1.04, 1.25) * MathUtils.smoothstep(rq, 1.12, 1.4);
  if (x < canyonCenter(z) && mesaMask > 0) {
    for (const [offset, head, length] of [
      [1040, 1800, 1450],
      [1280, 4700, 2100],
    ]) {
      const along = (z - head) / length;
      if (Math.abs(along) >= 1) continue;
      const envelope = (1 - along * along) ** 2;
      const axis3 = canyonCenter(z) - offset + 62 * faultNoise(z, 920, offset) + along * 85;
      const d = Math.abs(x - axis3);
      const opening = 14 + 26 * envelope * (0.7 + 0.3 * canyonNoise(z / 310, 5, offset));
      surface -= 12 * envelope * Math.exp(-Math.pow(d / opening, 2)) * mesaMask;
    }
  }
  for (const [cx, cz, r, depthRatio] of impacts) {
    if (Math.abs(x - cx) > r * 1.6 || Math.abs(z - cz) > r * 1.6) continue;
    const angle = Math.atan2(z - cz, x - cx);
    const d =
      Math.hypot(x - cx, z - cz) /
      (r * (1 + 0.024 * Math.sin(angle * 5 + cx) + 0.016 * Math.sin(angle * 9 + cz)));
    if (d > 1.55) continue;
    const bowl = 1 - MathUtils.smoothstep(d, 0.42, 1.02);
    const rim = Math.exp(-Math.pow((d - 1.03) / 0.14, 2));
    const ejecta =
      Math.exp(-Math.pow((d - 1.22) / 0.28, 2)) * (0.65 + 0.35 * canyonNoise(x / 34, z / 37, 307));
    surface += r * (-depthRatio * bowl + 0.085 * rim + 0.018 * ejecta);
  }
  // A shallow alluvial terrace crosses the basin floor at the cargo site.
  // Its outer bank joins the existing relief and drains along the basin.
  if (x > -1520 && x < -1310 && z > 3392 && z < 3690) {
    const dx = (x + 1391) / 82,
      dz = (z - 3524) / 111;
    const edge = dx ** 4 + dz ** 4;
    const bank = 1 - MathUtils.smoothstep(edge, 1, 5);
    const shelfWeight =
      bank * MathUtils.smoothstep(-1310 - x, 0, 17) * MathUtils.smoothstep(z, 3392, 3458);
    const west = Math.max(0, -1418 - x);
    const shelf =
      -1683 +
      (z - 3492) * 0.005 -
      (x + 1350) * 0.008 +
      0.0013 * west * west +
      0.18 * canyonNoise(x / 69, z / 81, 463);
    surface += 0.98 * shelfWeight * (shelf - surface);
  }
  return surface;
}
function focusedAxis(t, nearLo, nearHi, a, b) {
  return t < a
    ? -1e4 + (t / a) * (nearLo + 1e4)
    : t < b
      ? nearLo + ((t - a) / (b - a)) * (nearHi - nearLo)
      : nearHi + ((t - b) / (1 - b)) * (1e4 - nearHi);
}
function axisCell(axis3, value) {
  let lo = 0,
    hi = axis3.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (axis3[mid] <= value) lo = mid;
    else hi = mid;
  }
  return lo;
}
var canyonLightFiles = {
  "low": {
    "file": "low-ceb84f2b1d185221.js",
    "vertices": 19881,
  },
  "mid": {
    "file": "mid-2d2cbbf55157d65a.js",
    "vertices": 48841,
  },
  "high": {
    "file": "high-595405f066bd265e.js",
    "vertices": 103041,
  },
};

// works/first_dawn/canyon-light.js
var canyonDirections = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
var canyonRadii = [0, 80, 240, 650];
function occlusionFromHorizon(heightAt, x, y, z, packed) {
  let blocked = 0;
  for (const [dx2, dz2] of canyonDirections) {
    const r = canyonRadii[packed & 3];
    packed >>>= 2;
    if (!r) continue;
    const horizon = Math.max(0, (heightAt(x + dx2 * r, z + dz2 * r) - y) / r);
    blocked += horizon / Math.sqrt(1 + horizon * horizon);
  }
  return Math.max(0.42, 1 - blocked * 0.145);
}
async function loadCanyonLighting(tier2) {
  const item = canyonLightFiles[tier2];
  if (!item || typeof DecompressionStream === "undefined") return null;
  const sourcePage = /\/works\/(?:candidate|first_dawn)\/[^/]+\.html$/.test(location.pathname);
  const folder = sourcePage ? "../../assets/canyon-light/" : "./assets/canyon-light/";
  const tag = document.createElement("script");
  try {
    const encoded = await new Promise((resolve) => {
      const timeout = setTimeout(() => finish(null), 15e3);
      function finish(value) {
        clearTimeout(timeout);
        tag.onload = tag.onerror = null;
        resolve(value);
      }
      tag.onload = () => finish(tag.dataset.payload);
      tag.onerror = () => finish(null);
      tag.src = new URL(folder + item.file, document.baseURI).href;
      document.head.append(tag);
    });
    if (!encoded) return null;
    const compressed = decodeModelBytes(encoded);
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
    const buffer = await new Response(stream).arrayBuffer();
    if (buffer.byteLength !== item.vertices * 5) return null;
    return {
      sunlight: new Float32Array(buffer, 0, item.vertices),
      horizons: new Uint8Array(buffer, item.vertices * 4),
    };
  } catch {
    return null;
  } finally {
    tag.remove();
  }
}
async function takeCanyonLighting(pending, tier2) {
  let timeout;
  const budget = { low: 20, mid: 40, high: 75 }[tier2] ?? 20;
  const fallback = new Promise((resolve) => {
    timeout = setTimeout(() => resolve(null), budget);
  });
  try {
    return await Promise.race([pending, fallback]);
  } finally {
    clearTimeout(timeout);
  }
}

// works/first_dawn/canyon-surface.js
function createSurface(scene2, tier2, bakedLight = null, dawnSky = null) {
  const group = new Group();
  group.name = "incised-mineral-plateau";
  group.visible = false;
  scene2.add(group);
  const segments = { high: 320, mid: 220, low: 140 }[tier2];
  const xs = new Float64Array(segments + 1),
    zs = new Float64Array(segments + 1);
  for (let i = 0; i <= segments; i++) {
    xs[i] = focusedAxis(i / segments, -5200, 1200, 0.06, 0.96);
    zs[i] = focusedAxis(i / segments, -1200, 7800, 0.05, 0.96);
  }
  const extent = 2e4;
  const geometry = new PlaneGeometry(extent, extent, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position,
    colors = [];
  const pale = new Color(9988430),
    dark = new Color(6902345),
    layer = new Color(11373673),
    c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const ix = i % (segments + 1),
      iz = Math.floor(i / (segments + 1));
    const x = xs[ix],
      z = zs[iz],
      y = groundHeight(x, z);
    pos.setXYZ(i, x, y, z);
    const depth = MathUtils.smoothstep(-y, 680, 1650);
    const strata = 0.5 + 0.5 * Math.sin(y * 0.026 + canyonNoise(x / 1100, z / 900, 151) * 1.7);
    const exposure =
      MathUtils.smoothstep(-y, 760, 1040) * (1 - MathUtils.smoothstep(-y, 1420, 1690));
    c.copy(pale)
      .lerp(dark, depth * 0.28)
      .multiplyScalar(0.92 + strata * 0.055 + canyonNoise(x / 220, z / 270, 311) * 0.055);
    c.lerp(layer, exposure * strata * 0.18);
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const heightAt = (x, z) => {
    const ix = axisCell(xs, x),
      iz = axisCell(zs, z);
    const fx = MathUtils.clamp((x - xs[ix]) / (xs[ix + 1] - xs[ix]), 0, 1);
    const fz = MathUtils.clamp((z - zs[iz]) / (zs[iz + 1] - zs[iz]), 0, 1);
    const a = iz * (segments + 1) + ix,
      b = a + segments + 1;
    return fx + fz <= 1
      ? pos.getY(a) + (pos.getY(a + 1) - pos.getY(a)) * fx + (pos.getY(b) - pos.getY(a)) * fz
      : pos.getY(b + 1) +
          (pos.getY(b) - pos.getY(b + 1)) * (1 - fx) +
          (pos.getY(a + 1) - pos.getY(b + 1)) * (1 - fz);
  };
  const occlusion = new Float32Array(pos.count),
    directions = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ],
    radii = [80, 240, 650];
  const useBake =
    bakedLight?.horizons?.length === pos.count && bakedLight?.sunlight?.length === pos.count;
  const sunlight = useBake ? bakedLight.sunlight : new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    if (useBake) {
      occlusion[i] = occlusionFromHorizon(heightAt, x, y, z, bakedLight.horizons[i]);
      continue;
    }
    let blocked = 0;
    for (const [dx2, dz2] of directions) {
      let horizon = 0;
      for (const r of radii)
        horizon = Math.max(horizon, (heightAt(x + dx2 * r, z + dz2 * r) - y) / r);
      blocked += horizon / Math.sqrt(1 + horizon * horizon);
    }
    occlusion[i] = Math.max(0.42, 1 - blocked * 0.145);
    sunlight[i] = terrainSunVisibility(heightAt, x, y, z, tier2);
  }
  geometry.setAttribute("basinOcclusion", new Float32BufferAttribute(occlusion, 1));
  geometry.setAttribute("basinSunlight", new Float32BufferAttribute(sunlight, 1));
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  material.shadowSide = DoubleSide;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 basinPosition;varying float basinSlope;varying float basinAO;varying vec3 basinNormal;attribute float basinOcclusion;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nbasinPosition=position;basinSlope=1.-abs(normal.y);basinAO=basinOcclusion;basinNormal=normal;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
      varying vec3 basinPosition;varying float basinSlope;varying float basinAO;varying vec3 basinNormal;
      float basinHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float basinNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
        return mix(mix(basinHash(i),basinHash(i+vec2(1,0)),f.x),
          mix(basinHash(i+vec2(0,1)),basinHash(i+vec2(1,1)),f.x),f.y);
      }
      // Blended planar sampling avoids stretching the wall into vertical streaks.
      float basinStone(vec3 p,float frequency){
        vec3 w=pow(abs(basinNormal),vec3(4.));w/=max(dot(w,vec3(1.)),.001);
        // On the walls the lattice lies at a slant to the beds and runnels, so the three do not weave.
        const mat2 slant=mat2(.79,.61,-.61,.79);
        return basinNoise(slant*p.yz*frequency)*w.x+basinNoise(p.xz*frequency)*w.y+basinNoise(slant*p.xy*frequency)*w.z;
      }
      float basinJoint(vec2 p){
        vec2 cell=floor(p),f=fract(p);float first=8.,second=8.;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
          vec2 q=vec2(float(x),float(y));
          vec2 seed=vec2(basinHash(cell+q),basinHash(cell+q+vec2(71.,19.)));
          float d=length(q+.2+.6*seed-f);
          second=min(second,max(first,d));first=min(first,d);
        }
        return second-first;
      }
      // Sparse exposed joints: variable spacing and interrupted continuity.
      // Use the dominant rock plane so cliff detail is not stretched in XZ.
      float basinFracture(vec3 p){
        vec3 n=abs(basinNormal);
        vec2 plane=n.y>max(n.x,n.z)?p.xz:(n.x>n.z?p.yz:p.xy);
        vec2 warp=vec2(basinNoise(plane*.018),basinNoise(plane*.018+39.7))-.5;
        vec2 domain=plane*.16+warp*1.6;
        float gap=basinJoint(domain);
        float width=mix(.008,.026,basinNoise(plane*.037+17.));
        float aa=max(fwidth(gap),.003);
        float seam=1.-smoothstep(width,width+aa,gap);
        float exposed=smoothstep(.43,.68,basinNoise(plane*.026+warp));
        return seam*exposed;
      }
      float basinRockMask(vec3 p){
        float slopes=smoothstep(.10,.58,basinSlope);
        float outcrop=smoothstep(.56,.76,basinNoise(p.xz*.021));
        return max(slopes,outcrop*.65);
      }
      float basinRelief(vec3 p,float rock,float deposited,float bedding,float jointCut){
        float stone=(basinStone(p,.027)-.5)*1.15;
        ${tier2 === "low" ? "" : "stone+=(basinStone(p,.087)-.5)*.32;"}
        // Exposed beds retain metre-scale relief; sheltered fines soften it.
        float relief=stone*mix(.14,2.4,rock)+bedding;
        relief*=1.-deposited*.48;
        float closeRange=1.-smoothstep(90.,380.,length(vViewPosition));
        relief-=jointCut*.035;
        ${tier2 === "low" ? "" : "if(closeRange>0.)relief+=(basinStone(p,1.8)-.5)*.014*closeRange*(1.-rock);"}
        float grains=closeRange>0.?basinNoise(p.xz*${tier2 === "high" ? "40." : tier2 === "mid" ? "22." : "12."}):.5;
        float grainFootprint=length(fwidth(p.xz*${tier2 === "high" ? "40." : tier2 === "mid" ? "22." : "12."}));
        relief+=(grains-.5)*.0027*closeRange*(1.-smoothstep(.25,.8,grainFootprint));
        float windPhase=dot(p.xz,vec2(8.1,3.6));if(closeRange>0.)windPhase+=basinNoise(p.xz*.65)*3.;
        float rippleAA=1.-smoothstep(.3,1.1,fwidth(windPhase));
        relief+=sin(windPhase)*.014*deposited*closeRange*rippleAA;
        return relief;
      }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      ${PALE_MINERAL_GLSL}
      float materialRock=basinRockMask(basinPosition)*(1.-looseDeposit*.42);
      // Resolve finer shale only where its projected width exceeds a pixel.
      float layerAA=1.-smoothstep(1.,6.,bedPixel);
      float shale=basinNoise(vec2(bedHeight*.125,bedFlow.x*.015))-.5;
      float chip=${tier2 === "high" ? "basinNoise(vec2(bedFlow.x+.45*bedFlow.y,bedFlow.y-.3*bedFlow.x)*vec2(.15,.055))-.5" : "0."};
      float fineRock=(shale+.6*chip)*layerAA*bedWall;
      float microAA=1.-smoothstep(.12,.7,length(fwidth(basinPosition.xz*.36)));
      float microNear=1.-smoothstep(90.,380.,length(vViewPosition));
      float joints=0.;if(microNear>.001&&materialRock>.01)joints=basinFracture(basinPosition);
      float jointCut=joints*materialRock*microNear*microAA;
      diffuseColor.rgb*=1.+fineRock*.24+.08*bedWarp*materialRock-.14*jointCut;
      // Sub-metre aggregate remains readable in penumbra; filter it at distance.
      float sandAA=1.-smoothstep(.35,1.2,length(fwidth(basinPosition.xz*4.8)));
      float clastAA=1.-smoothstep(.23,.77,bedPixel*1.25);
      // Weightless beyond this distance, so the noise is not read there.
      bool nearGround=microNear>0.;
      float aggregate=nearGround?(basinNoise(basinPosition.xz*1.25)-.5)*clastAA:0.;
      float mineralGrain=nearGround?basinNoise(basinPosition.xz*4.8)-.5:0.;
      float fineFrequency=${tier2 === "high" ? "40." : tier2 === "mid" ? "22." : "12."};
      float fineAA=1.-smoothstep(.25,.8,length(fwidth(basinPosition.xz*fineFrequency)));
      float fineGrain=nearGround?basinNoise(basinPosition.xz*fineFrequency)-.5:0.;
      diffuseColor.rgb*=1.+(aggregate*.18+mineralGrain*.13*sandAA+fineGrain*.17*fineAA)*microNear;
      float veil=1.-exp(-length(vViewPosition)*.00042);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.195,.15),veil*.10);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
      roughnessFactor=clamp(mix(.99,.85,materialRock)+(basinStone(basinPosition,.17)-.5)*.035+looseDeposit*.025,.80,1.);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
      // Surface-gradient bump mapping in view space; amplitude is in world units.
      float relief=basinRelief(basinPosition,materialRock,looseDeposit,bedRelief+.48*fineRock,jointCut);
      float detailVisibility=1.-smoothstep(.45,1.5,length(fwidth(basinPosition.xz*.027)));
      vec3 sigmaX=dFdx(-vViewPosition),sigmaY=dFdy(-vViewPosition);
      vec3 gradX=cross(sigmaY,normal),gradY=cross(normal,sigmaX);
      float determinant=dot(sigmaX,gradX)*faceDirection;
      vec3 gradient=sign(determinant)*(dFdx(relief)*gradX+dFdy(relief)*gradY)*detailVisibility;
      normal=normalize(max(abs(determinant),1.e-8)*normal-gradient);`,
      )
      .replace(
        "#include <fog_fragment>",
        `#include <fog_fragment>
      float terrainLuma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
      gl_FragColor.rgb=mix(vec3(terrainLuma),gl_FragColor.rgb,.672);`,
      )
      .replace(
        "#include <aomap_fragment>",
        "#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=basinAO;reflectedLight.indirectSpecular*=basinAO;",
      );
  };
  const detailCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    detailCompile(shader);
    installTerrainLight(shader);
  };
  material.customProgramCacheKey = () => `canyon-mineral-sun-v14-${tier2}`;
  if (tier2 === "low") installMobileSurface(material);
  const terrain = new Mesh(geometry, material);
  terrain.castShadow = false;
  terrain.receiveShadow = true;
  group.add(terrain);
  const rockGeometry = new IcosahedronGeometry(1, tier2 === "low" ? 0 : 1);
  const rockPos = rockGeometry.attributes.position;
  for (let i = 0; i < rockPos.count; i++) {
    const x = rockPos.getX(i),
      y = rockPos.getY(i),
      z = rockPos.getZ(i);
    const split = 1 + 0.13 * Math.sin(x * 6.3 + z * 4.7) + 0.07 * Math.sin(z * 9.1 - y * 3.2);
    rockPos.setXYZ(i, x * split, Math.max(-0.62, Math.min(0.62, y)) * 0.8, z * split);
  }
  rockGeometry.computeVertexNormals();
  const rockMaterial = new MeshStandardMaterial({
    color: 7755850,
    roughness: 0.87,
  });
  rockMaterial.defines.GROUND_SELF = "";
  const rocks = new InstancedMesh(rockGeometry, rockMaterial, tier2 === "low" ? 2 : 5);
  const dummy = new Object3D();
  let seed = 7103;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < rocks.count; i++) {
    const along = (i + 0.5) / rocks.count,
      side = i % 2 ? 1 : -1;
    let x = surfaceTrackX(along) + side * (110 + rand() * 250);
    let z = surfaceTrackZ(along) + (rand() - 0.5) * SURFACE_TRAVEL * 0.07;
    let r = 1.5 + rand() * 3;
    const fragments = [
      [728.1, 1018.7, 0.32],
      [732.6, 1017.5, 0.19],
      [729.2, 1014.4, 0.13],
    ];
    if (i < Math.min(rocks.count, 3)) [x, z, r] = fragments[i];
    dummy.position.set(x, heightAt(x, z) + r * 0.2, z);
    dummy.scale.set(r, r * 0.55, r * 0.8);
    dummy.rotation.set(rand(), rand() * 6, rand());
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.castShadow = rocks.receiveShadow = true;
  rocks.computeBoundingSphere();
  group.add(rocks);
  const skylight = new HemisphereLight(12895688, 7361350, 0.58);
  group.add(skylight);
  const skyUniforms = {
    elapsed: { value: SURFACE_AT },
    surfaceStart: { value: SURFACE_AT },
    solar: { value: new Vector3(...TERRAIN_SUN).normalize() },
    ...dawnSky?.uniforms,
  };
  // Draw the sky at far depth. Reconstruct each camera ray in world axes
  // instead of clipping a large tessellated dome against the viewport.
  const sky = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: skyUniforms,
      depthWrite: false,
      depthTest: true,
      vertexShader: `
      varying vec3 skyDirection;
      void main(){
        vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        vec2 ray=(position.xy+projectionMatrix[2].xy)/focal;
        skyDirection=vec3(ray,-1.)*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
      fragmentShader: `
      uniform float elapsed;uniform float surfaceStart;varying vec3 skyDirection;
      uniform vec3 solar;${dawnSky?.declare ?? ""}
      void main(){
        vec3 direction=normalize(skyDirection);
        float h=max(0.,direction.y),az=atan(direction.x,-direction.z);
        float age=max(0.,elapsed-surfaceStart);
        float emergence=smoothstep(0.,10.,age);
        float airMass=1./sqrt(h*h+.025);
        vec3 beta=vec3(.12,.17,.235),transmittance=exp(-beta*airMass);
        float mu=dot(direction,solar),g=.72;
        float mie=(1.-g*g)/pow(max(.08,1.+g*g-2.*g*mu),1.5);
        float rayleigh=.75*(1.+mu*mu);
        vec3 col=vec3(.014,.023,.042)*transmittance;
        col+=(1.-transmittance)*mix(vec3(.30,.205,.125),vec3(.09,.14,.20),smoothstep(.1,.8,h))*(.62+rayleigh*.13);
        col+=vec3(.22,.135,.065)*(1.-transmittance)*mie*.045;
        float bend=.13+.035*sin(az*3.+age*.037)+.018*sin(az*7.-age*.022);
        float envelope=smoothstep(.015,.075,h)*(1.-smoothstep(.32,.58,h));
        float curtain=exp(-abs(h-bend)*12.);
        float folds=.62+.22*sin(az*22.+sin(az*5.+age*.045)*2.5)+.10*sin(az*49.-age*.03);
        float mist=exp(-pow(abs(h-.22)/.19,2.));
        float shift=.5+.5*sin(az*2.+age*.055);
        vec3 gasTint=mix(vec3(.032,.092,.075),vec3(.077,.047,.088),shift);
        float rays=pow(.5+.5*sin(az*58.+sin(az*6.+age*.025)*1.8),4.);
        col+=gasTint*(curtain*(folds*.46+rays*.075)+mist*.145)*envelope*emergence*.28;
        // Broad horizon strata remain separate from the aurora's luminous folds.
        float layerBend=.048+.009*sin(az*2.+age*.009)+.004*sin(az*4.-age*.006);
        float lowerGas=exp(-pow(abs(h-layerBend)/.027,2.));
        float upperGas=exp(-pow(abs(h-layerBend-.075)/.048,2.));
        float gasDepth=(lowerGas*.085+upperGas*.035)*(1.-smoothstep(.22,.38,h));
        float gasTransmission=exp(-gasDepth*airMass);
        vec3 gasLight=mix(vec3(.29,.205,.145),vec3(.14,.165,.18),smoothstep(.04,.16,h));
        col=col*gasTransmission+gasLight*(1.-gasTransmission)*.72;
        // Warm dust along the low solar bearing, fading into the cool upper sky.
        float rim=exp(-h*10.)*(.35+.65*smoothstep(-.5,1.,mu));
        col=mix(col*vec3(1.,.94,.91),vec3(.035,.052,.088),.45*smoothstep(.06,.55,h));
        col+=vec3(.22,.083,.026)*rim;${dawnSky?.apply ?? ""}
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  // Drawn after the ground and the ships, the aurora is worked out only where the sky shows.
  if (dawnSky) sky.renderOrder = 1;
  sky.frustumCulled = false;
  sky.position.set(850, -760, 1800);
  group.add(sky);
  return {
    group,
    skylight,
    material,
    heightAt,
    ground: { mesh: terrain, xs, zs, segments },
    observerHeight: heightAt(850, 1800),
    dustAt(x, z) {
      const nearest = (axis, value) => {
        const i = axisCell(axis, value);
        return value > (axis[i] + axis[i + 1]) * 0.5 ? i + 1 : i;
      };
      const index = nearest(zs, z) * (segments + 1) + nearest(xs, x);
      const soil = new Color().fromBufferAttribute(geometry.attributes.color, index);
      const light = geometry.attributes.basinSunlight.getX(index);
      return new Color(0xaaa49b).lerp(soil, 0.18).multiplyScalar(0.88 + 0.12 * light);
    },
    update(seconds2, observer) {
      if (observer) sky.position.copy(observer.position);
      skyUniforms.elapsed.value = seconds2;
    },
  };
}

// works/shared/fabrication-geometry.js
function fabricatedPanel(corners, thickness, bevel) {
  const centre = corners.reduce((v, p) => v.add(p), new Vector3()).multiplyScalar(0.25);
  const normal = corners[1]
    .clone()
    .sub(corners[0])
    .cross(corners[3].clone().sub(corners[0]))
    .normalize();
  const shortest = Math.min(...corners.map((p, i) => p.distanceTo(corners[(i + 1) % 4])));
  const inset = Math.min(0.12, (2 * bevel) / shortest);
  const rings = [
    corners,
    corners.map((p) => p.clone().addScaledVector(normal, thickness * 0.55)),
    corners.map((p) => p.clone().lerp(centre, inset).addScaledVector(normal, thickness)),
  ];
  const positions = [];
  const tri = (a, b, c) => positions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  tri(rings[0][0], rings[0][2], rings[0][1]);
  tri(rings[0][0], rings[0][3], rings[0][2]);
  tri(rings[2][0], rings[2][1], rings[2][2]);
  tri(rings[2][0], rings[2][2], rings[2][3]);
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        a = rings[r],
        b = rings[r + 1];
      tri(a[i], a[j], b[j]);
      tri(a[i], b[j], b[i]);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.userData.fabricatedPanel = true;
  return geometry;
}

// works/first_dawn/ship-detail.js
var SHIP_FINISH = Object.freeze({
  // Authored PBR separation, not measured optical constants for a specific alloy.
  white: Object.freeze({ roughness: 0.74, metalness: 0 }),
  thermal: Object.freeze({ roughness: 0.98, metalness: 0 }),
  radiator: Object.freeze({ roughness: 0.86, metalness: 0.035 }),
  steel: Object.freeze({ roughness: 0.33, metalness: 0.88 }),
  titanium: Object.freeze({ roughness: 0.42, metalness: 0.81 }),
  foil: Object.freeze({ roughness: 0.49, metalness: 0.86 }),
});
function shipMaterial(kind, tier2, options = {}) {
  const material = aerospaceMaterial(kind, tier2, {
    ...SHIP_FINISH[kind],
    ...options,
  });
  if (kind === "white") {
    const maps = aerospaceTextures("hull", tier2);
    material.map = maps.color;
    material.roughnessMap = maps.data;
    material.bumpMap = tier2 === "low" ? null : maps.data;
    material.bumpScale = 7e-4;
  }
  if (kind === "steel" || kind === "titanium") {
    const maps = aerospaceTextures("ship-" + kind, tier2);
    material.map = maps.color;
    material.roughnessMap = maps.data;
    material.bumpMap = tier2 === "low" ? null : maps.data;
    material.bumpScale = kind === "steel" ? 25e-5 : 35e-5;
    if (tier2 !== "low") {
      const physical = new MeshPhysicalMaterial({
        color: material.color,
        map: material.map,
        roughnessMap: material.roughnessMap,
        bumpMap: material.bumpMap,
        bumpScale: material.bumpScale,
        roughness: material.roughness,
        metalness: material.metalness,
        anisotropy:
          kind === "steel" ? (tier2 === "high" ? 0.52 : 0.3) : tier2 === "high" ? 0.28 : 0.16,
        // Native turned surfaces use U around the circumference. Formed
        // rails map U along their extrusion; no shared world-space direction.
        anisotropyRotation: 0,
        ...options,
      });
      physical.name = material.name;
      physical.userData = material.userData;
      material.dispose();
      return physical;
    }
  }
  if (kind === "foil") material.bumpScale = 32e-4;
  return material;
}
function nozzleAssembly(tier2, radius, length, outer, inner) {
  const r = radius,
    t = 1.05;
  const axialSteps = { high: 12, mid: 9, low: 6 }[tier2];
  const radiusAt = (u) => r * (0.65 + 0.04 * u + 0.31 * u * u);
  const profile = [];
  for (let i = 0; i <= axialSteps; i++) {
    const u = (i / axialSteps) * 0.98;
    profile.push([radiusAt(u), length * u]);
  }
  profile.push([r - t * 0.12, length - 0.15], [r - t * 0.5, length]);
  const outerEdges = profile.length - 1;
  profile.push([r - t * 0.88, length - 0.15]);
  for (let i = axialSteps; i >= 0; i--) {
    const u = (i / axialSteps) * 0.98;
    profile.push([radiusAt(u) - t, length * u]);
  }
  profile.push([r * 0.65, 0]);
  const segments = { high: 48, mid: 32, low: 20 }[tier2];
  const geometry = new LatheGeometry(
    profile.map((p) => new Vector2(...p)),
    segments,
  );
  geometry.rotateX(-Math.PI / 2);
  const edges = profile.length - 1;
  geometry.clearGroups();
  for (let slice = 0; slice < segments; slice++) {
    geometry.addGroup(slice * edges * 6, outerEdges * 6, 0);
    geometry.addGroup((slice * edges + outerEdges) * 6, (edges - outerEdges) * 6, 1);
  }
  const indices = geometry.index.array,
    ordered = [];
  for (const materialIndex of [0, 1])
    for (const group2 of geometry.groups)
      if (group2.materialIndex === materialIndex)
        for (let i = group2.start; i < group2.start + group2.count; i++) ordered.push(indices[i]);
  geometry.setIndex(ordered);
  geometry.clearGroups();
  geometry.addGroup(0, segments * outerEdges * 6, 0);
  geometry.addGroup(segments * outerEdges * 6, segments * (edges - outerEdges) * 6, 1);
  const group = new Group();
  group.name = "layered-engine-nozzle";
  const liner = inner.clone();
  liner.emissive.set(2378329);
  liner.emissiveIntensity = 0.045;
  const bell = new Mesh(geometry, [outer, liner]);
  bell.name = "engine-nozzle";
  bell.castShadow = bell.receiveShadow = true;
  group.add(bell);
  const collarGeometry = new CylinderGeometry(r * 0.72, r * 0.72, 6, segments);
  collarGeometry.rotateX(Math.PI / 2);
  collarGeometry.translate(0, 0, 2);
  const jacket = [],
    mounts = [collarGeometry],
    radialSegments = { high: 40, mid: 28, low: 16 }[tier2];
  for (const u of [0.18, 0.4, 0.7]) {
    const radiusAt2 =
      u < 0.38 ? r * (0.66 + ((u - 0.16) / 0.22) * 0.05) : r * (0.71 + ((u - 0.38) / 0.32) * 0.12);
    const band = new TorusGeometry(radiusAt2 + 0.28, 0.65, 4, radialSegments);
    band.translate(0, 0, -length * u);
    jacket.push(band);
  }
  const flange = new TorusGeometry(r * 0.73, 1.05, 5, radialSegments);
  flange.translate(0, 0, 3);
  mounts.push(flange);
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4;
    const bolt = new CylinderGeometry(0.85, 0.85, 1.6, 6);
    bolt.rotateX(Math.PI / 2);
    bolt.translate(Math.cos(a) * r * 0.73, Math.sin(a) * r * 0.73, 4);
    mounts.push(bolt);
    if (j % 2 === 0)
      for (const [u, v, ra, rb] of [
        [0.18, 0.38, 0.665, 0.71],
        [0.38, 0.7, 0.71, 0.83],
      ]) {
        const start2 = new Vector3(
          Math.cos(a) * (r * ra + 0.35),
          Math.sin(a) * (r * ra + 0.35),
          -length * u,
        );
        const end = new Vector3(
          Math.cos(a) * (r * rb + 0.35),
          Math.sin(a) * (r * rb + 0.35),
          -length * v,
        );
        jacket.push(detailTube(start2, end, 0.45, tier2));
      }
  }
  const ribs = { high: 20, mid: 14, low: 8 }[tier2];
  for (let j = 0; j < ribs; j++) {
    const a = (j / ribs) * Math.PI * 2;
    for (const [u, v, ra, rb] of [
      [0.18, 0.38, 0.665, 0.71],
      [0.38, 0.7, 0.71, 0.83],
      [0.7, 0.965, 0.83, 0.9802],
    ]) {
      jacket.push(
        detailTube(
          new Vector3(Math.cos(a) * (r * ra + 0.18), Math.sin(a) * (r * ra + 0.18), -length * u),
          new Vector3(Math.cos(a) * (r * rb + 0.18), Math.sin(a) * (r * rb + 0.18), -length * v),
          r * 9e-3,
          tier2,
        ),
      );
    }
  }
  bell.add(mergedShipDetail(jacket, outer, "nozzle-jacket-bands", 3));
  group.add(mergedShipDetail(mounts, outer, "nozzle-bolted-flange", 3));
  group.userData.outlet = { radius, length };
  return group;
}
// ── Engine bells ────────────────────────────────────────────────────────────
// A cooled metal section runs from the throat to the joint, a carbon skirt from the
// joint to the lip. The bore is a paraboloid: its section area grows evenly from the
// throat to the mouth. Lengths are shares of the lip radius. The bells of this fleet
// are short, so the throat (1 : 32 in area) is wider than the 1 : 300 of a real engine.
const BELL = { mouth: 0.96, throat: 0.17, joint: 0.64 };
// Bore radius at u, counted from the lip (0) to the throat (1).
const boreRadius = (u) =>
  Math.sqrt(BELL.throat ** 2 + (BELL.mouth ** 2 - BELL.throat ** 2) * (1 - u));
// Station of the throat as a share of the nozzle depth.
const CLUSTER_THROAT = 0.7;
const BELL_TINT = {
  lip: 0x5a5653,
  carbon: 0x2f2d2c,
  warm: 0x3d3936,
  metal: 0xaaa598,
  flange: 0xc0b9aa,
  neck: 0x8d867b,
  channel: 0x3a3430,
  throat: 0x4c443e,
  dark: 0x2c2826,
};

// Sections [radius, z, colour] of a cluster nozzle. The jacket runs from the joint into
// the ship; the lining runs back down the bore, round the lip and up the outside of the
// skirt, as the skirt is a single wall of carbon.
function clusterBell(depth) {
  const T = BELL_TINT,
    L = depth * CLUSTER_THROAT,
    J = BELL.joint,
    rj = boreRadius(J);
  const at = (u, wall, colour) => [boreRadius(u) + wall, L * u, colour];
  return {
    jacket: [
      [rj + 0.02, L * (J - 0.025), T.flange],
      [rj + 0.1, L * (J - 0.025), T.flange],
      [rj + 0.1, L * (J + 0.025), T.flange],
      [rj + 0.045, L * (J + 0.035), T.metal],
      at(0.78, 0.05, T.metal),
      at(0.88, 0.06, T.metal),
      at(0.96, 0.08, T.neck),
      [0.27, L, T.neck],
      [0.27, L * 1.05, T.neck],
      [0.36, L * 1.13, T.neck],
      [0.5, L * 1.24, T.neck],
      [0.54, depth, T.neck],
    ],
    lining: [
      [0.5, depth, T.dark],
      [0.42, L * 1.16, T.dark],
      [BELL.throat, L, T.throat],
      ...[0.95, 0.88, 0.78, J + 0.02].map((u) => at(u, 0, T.channel)),
      at(J + 0.012, 0.014, T.dark),
      at(J - 0.008, 0.014, T.dark),
      ...[J - 0.015, 0.45, 0.28, 0.12].map((u) => at(u, 0, T.carbon)),
      [BELL.mouth, 0, T.lip],
      [0.99, 0, T.lip],
      [1, L * 0.012, T.lip],
      [0.994, L * 0.035, T.lip],
      [0.972, L * 0.09, T.carbon],
      ...[0.17, 0.3, 0.46].map((u) => at(u, 0.035, T.carbon)),
      at(J, 0.035, T.warm),
    ],
  };
}
function pressureVesselGeometry(radius, length, tier2) {
  const h = length / 2,
    dome = radius * 0.44,
    steps = { high: 6, mid: 5, low: 4 }[tier2];
  const profile = [];
  for (let j = 0; j <= steps; j++) {
    const a = ((j / steps) * Math.PI) / 2;
    profile.push(new Vector2(radius * Math.sin(a), -h + dome * (1 - Math.cos(a))));
  }
  for (let j = 0; j <= steps; j++) {
    const a = ((j / steps) * Math.PI) / 2;
    profile.push(
      new Vector2(j === steps ? 0 : radius * Math.cos(a), h - dome + dome * Math.sin(a)),
    );
  }
  const g = new LatheGeometry(profile, { high: 40, mid: 28, low: 16 }[tier2]);
  const position = g.attributes.position,
    normal = g.attributes.normal;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i),
      cap = Math.abs(y) > h - dome;
    const nx = position.getX(i) / (radius * radius),
      nz = position.getZ(i) / (radius * radius);
    const ny = cap ? (y - Math.sign(y) * (h - dome)) / (dome * dome) : 0;
    const norm = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(i, nx / norm, ny / norm, nz / norm);
  }
  const uv = g.attributes.uv;
  let arc = 0;
  const distances = [0];
  for (let j = 1; j < profile.length; j++) {
    arc += profile[j].distanceTo(profile[j - 1]);
    distances.push(arc);
  }
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) * 2 * Math.PI * radius) / 48, distances[i % profile.length] / 48);
  g.rotateX(Math.PI / 2);
  g.userData = { radius, length, dome, headSteps: steps };
  return g;
}
function pressureVesselFittings(radius, length, tier2, straps = false) {
  const shoulder = length / 2 - radius * 0.44,
    segments = { high: 24, mid: 16, low: 12 }[tier2],
    parts = [];
  for (const side of [-1, 1]) {
    const weld = new TorusGeometry(radius - 0.02, radius * (straps ? 0.008 : 0.012), 3, segments);
    weld.translate(0, 0, side * shoulder);
    parts.push(weld);
    if (straps) {
      const r = radius,
        profile = [
          [r - 0.12, -2],
          [r + 0.8, -2],
          [r + 1.2, -1.6],
          [r + 1.2, 1.6],
          [r + 0.8, 2],
          [r - 0.12, 2],
          [r - 0.12, -2],
        ];
      const band = new LatheGeometry(
        profile.map((p) => new Vector2(...p)),
        segments,
      );
      band.rotateX(Math.PI / 2);
      band.translate(0, 0, side * (shoulder - 3));
      parts.push(band);
    }
  }
  if (straps) {
    const cover = new CylinderGeometry(radius * 0.265, radius * 0.3, radius * 0.065, segments);
    cover.rotateX(-Math.PI / 2);
    cover.translate(0, 0, -length / 2 + radius * 0.016);
    parts.push(cover);
    const seal = new TorusGeometry(radius * 0.285, radius * 0.012, 4, segments);
    seal.translate(0, 0, -length / 2 - radius * 6e-3);
    parts.push(seal);
    if (tier2 !== "low")
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3,
          bolt = new CylinderGeometry(radius * 0.018, radius * 0.018, radius * 0.025, 6);
        bolt.rotateX(Math.PI / 2);
        bolt.translate(
          Math.cos(a) * radius * 0.23,
          Math.sin(a) * radius * 0.23,
          -length / 2 - radius * 0.022,
        );
        parts.push(bolt);
      }
  }
  return parts;
}
// Store panel coordinates on the actual, rotating cassette. The first two
// channels run across the arc and radius. The others tag edge occlusion and
// material, sharing the same packed layout as the two carrier skins.
function registerRingShield(geometry, inner, outer, angle, width, paint) {
  const { position, normal } = geometry.attributes;
  const surface = new Float32Array(position.count * 4);
  const ca = Math.cos(angle),
    sa = Math.sin(angle);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i);
    const offset = Math.atan2(y * ca - x * sa, x * ca + y * sa);
    const face = Math.abs(normal.getZ(i)) > 0.95;
    surface[4 * i] = MathUtils.clamp(0.5 + offset / width, 0, 1);
    surface[4 * i + 1] = MathUtils.clamp((Math.hypot(x, y) - inner) / (outer - inner), 0, 1);
    surface[4 * i + 2] = face ? 1 : 0.76;
    surface[4 * i + 3] = face ? (paint ? 1.25 : 1) : 2;
  }
  geometry.setAttribute("shieldSurface", new BufferAttribute(surface, 4));
}
function ringShieldGeometry(inner, outer, depth, angle, arc, tier2) {
  const shape = new Shape(),
    steps =
      arc > Math.PI ? { high: 64, mid: 40, low: 24 }[tier2] : { high: 8, mid: 5, low: 3 }[tier2];
  for (let i = 0; i <= steps; i++) {
    const a = angle - arc / 2 + (arc * i) / steps,
      x = outer * Math.cos(a),
      y = outer * Math.sin(a);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = angle - arc / 2 + (arc * i) / steps;
    shape.lineTo(inner * Math.cos(a), inner * Math.sin(a));
  }
  shape.closePath();
  const g = new ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: tier2 !== "low",
    bevelThickness: 0.24,
    bevelSize: 0.24,
    bevelSegments: 1,
  });
  g.translate(0, 0, -depth / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 48, uv.getY(i) / 48);
  return g;
}
function mergedShipDetail(geometries, material, name, blueprintPart) {
  const normalized = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  const geometry = mergeGeometries(normalized);
  normalized.forEach((g, i) => {
    g.dispose();
    if (g !== geometries[i]) geometries[i].dispose();
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.blueprintPart = blueprintPart;
  return mesh;
}
function detailTube(a, b, radius, tier2) {
  const delta = b.clone().sub(a),
    g = new CylinderGeometry(radius, radius, delta.length(), tier2 === "low" ? 6 : 8);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()));
  g.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
  return g;
}

// works/first_dawn/paired-radiator.js
var geometryCache = /* @__PURE__ */ new Map();
var axis2 = new Vector3(0, 1, 0);
var barrelLength = 25.5;
var rodLength = 25.5;
function wingGeometry(side, leaf, width, length, front, rear) {
  const key2 = `${side}:${leaf}:${width}:${length}:${front}:${rear}`;
  if (geometryCache.has(key2)) return geometryCache.get(key2);
  const corners = [
    [2, length / 2],
    [2 + width * front, length / 2],
    [2 + width * rear, -length / 2],
    [2, -length / 2],
  ].map(([x, z]) => new Vector3(side * x, 0, z));
  if (side * leaf < 0) corners.reverse();
  const g = fabricatedPanel(corners, 3, 0.65);
  const positions = g.attributes.position,
    uv = [];
  for (let i = 0; i < positions.count; i++)
    uv.push((Math.abs(positions.getX(i)) / width) * 2, (positions.getZ(i) / length + 0.5) * 8);
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.userData.wingPlan = { frontSpan: width * front, rearSpan: width * rear, length };
  geometryCache.set(key2, g);
  return g;
}
function cylinder(radius, length, tier2) {
  return new CylinderGeometry(radius, radius, length, tier2 === "low" ? 8 : 12);
}
function knuckle(parts, tier2, x, y, z, r, length) {
  const g = cylinder(r, length, tier2);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  parts.push(g);
}
function block(parts, x, y, z, w, h, d) {
  parts.push(new BoxGeometry(w, h, d).translate(x, y, z));
}
// Heat pipes: low ridges from the root to the edge of a leaf, on both faces, and the
// manifold they start from. Each ridge has two sloping sides and no ends.
function leafPipes(side, leaf, width, length, front, rear, tier) {
  const position = [],
    normal = [],
    uv = [],
    pitch = tier === "high" ? 7.2 : tier === "mid" ? 10.8 : 21.6;
  const count = Math.max(4, Math.round((length - 8) / pitch)),
    half = 0.42,
    rise = 0.42;
  const ridge = (x0, x1, z, y, up) => {
    for (const s of [-1, 1]) {
      const a = [x0, y, z + s * half],
        b = [x1, y, z + s * half],
        c = [x1, y + up * rise, z],
        d = [x0, y + up * rise, z];
      const outward = side * s * up > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
      for (const p of outward) {
        position.push(...p);
        normal.push(0, up * Math.SQRT1_2, s * Math.SQRT1_2);
        uv.push(p[0] / 48, p[2] / 48);
      }
    }
  };
  for (let i = 0; i <= count; i++) {
    const z = -length / 2 + 4 + ((length - 8) * i) / count,
      span = width * (rear + (front - rear) * (z / length + 0.5));
    if (span < 9) continue;
    ridge(side * 5, side * (2 + span - 2.6), z, leaf * 3, leaf);
    ridge(side * 5, side * (2 + span - 1.2), z, 0, -leaf);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  return g;
}
// Painted numbers by formation slot. The slots, timings and tables below keep the order in which the
// ships were first built, so the slot index is not the number: 0 carrier, 1 crew, 2 supply, 3 habitats, 4 plant, 5 ring.
const HULL_NUMBERS = ["TR-X04", "TR-X05", "TR-X03", "TR-X02", "TR-X01", "TR-X06"];
function pairedRadiator({
  owner,
  side,
  position,
  surface,
  metal,
  tier: tier2,
  width,
  length,
  index = 0,
  paired = true,
  front = 1,
  rear = 0.48,
  labelAt = 46,
  reach = 28,
  pipes = false,
}) {
  const leaves = [],
    fixed = [];
  const skin =
    surface ??
    shipMaterial("titanium", tier2, {
      color: 6517118,
      roughness: 0.67,
      metalness: 0.58,
    });
  const body = shipMaterial("titanium", tier2, {
    color: 4673883,
    roughness: 0.55,
    metalness: 0.72,
  });
  block(fixed, -side * 19, 0, 0, 18, 16, length * 0.76);
  for (const z of [-length * 0.32, length * 0.32])
    for (const face of [-1, 1]) {
      const shape = new Shape();
      shape.moveTo(-side * 28, face * 7);
      shape.lineTo(-side * 28, face * 15);
      shape.lineTo(-side * 10, face * 7);
      shape.closePath();
      const web = new ExtrudeGeometry(shape, {
        depth: 5,
        bevelEnabled: false,
      });
      web.translate(0, 0, z - 2.5);
      fixed.push(web);
    }
  for (const z of [-length * 0.32, length * 0.32]) {
    knuckle(fixed, tier2, 0, 0, z, 3.1, 30);
    for (const end of [-12, 12]) {
      knuckle(fixed, tier2, 0, 0, z + end, 6.2, 6);
      block(fixed, -side * 8, 0, z + end, 16, 10, 6);
    }
  }
  const mount = new Group();
  mount.name = "wing-fixed-mount";
  mount.position.copy(position);
  mount.add(mergedShipDetail(fixed, body, "wing-shaft-and-bearing-housings", 2));
  owner.add(mount);
  for (const leaf of paired ? [1, -1] : [1]) {
    const pivot = new Group();
    pivot.name = "radiator-wing";
    pivot.position.copy(position);
    const panel = new Mesh(wingGeometry(side, leaf, width, length, front, rear), skin);
    panel.name = leaf === 1 ? "wing-upper-skin" : "wing-lower-skin";
    panel.castShadow = panel.receiveShadow = true;
    pivot.add(panel);
    const moving = [];
    for (const z of [-length * 0.32, length * 0.32]) {
      knuckle(moving, tier2, 0, 0, z - leaf * 4, 5.3, 7);
      block(moving, side * 9, leaf * 1.5, z - leaf * 4, 18, 4.4, 7);
    }
    const stations = [-length * 0.22, length * 0.22];
    const anchors = stations.map((z) => new Vector3(-side * 20, leaf * 12, z));
    const tips = stations.map((z) => new Vector3(side * reach, leaf * 6, z));
    const fixedEyes = [];
    for (let j = 0; j < 2; j++) {
      const a = anchors[j],
        b = tips[j];
      knuckle(fixedEyes, tier2, a.x, a.y, a.z, 3.7, 6);
      block(fixedEyes, a.x, a.y - leaf * 4, a.z, 8, 8, 7);
      knuckle(moving, tier2, b.x, b.y, b.z, 3.2, 6);
      block(moving, b.x, leaf * 4.5, b.z, 7, 4, 7);
    }
    mount.add(mergedShipDetail(fixedEyes, body, "wing-actuator-fixed-clevises", 2));
    pivot.add(mergedShipDetail(moving, metal, "wing-moving-knuckles-and-clevises", 2));
    const seams = [];
    // Local +Z is forward. Stop each joint on the flat face inside the bevel.
    const rim = Math.min(0.12, 1.3 / Math.min(length, width * front, width * rear));
    const margin = width * (front + rear) * 0.25 * rim + 0.35;
    for (const z of [-length * 0.16, length * 0.16]) {
      const span = width * (rear + (front - rear) * (z / length + 0.5));
      seams.push(side * (2 + margin), leaf * 3.035, z, side * (2 + span - margin), leaf * 3.035, z);
    }
    const seamGeometry = new BufferGeometry();
    seamGeometry.setAttribute("position", new Float32BufferAttribute(seams, 3));
    const seam = new LineSegments(
      seamGeometry,
      new LineBasicMaterial({
        color: 2568507,
        transparent: true,
        opacity: 0.34,
      }),
    );
    seam.name = "wing-access-seams";
    seam.userData.blueprintOmit = true;
    pivot.add(seam);
    owner.add(pivot);
    // Centre the stack between access seams. Read it top to bottom on
    // either face, with clearance for the narrower tapered leaves.
    const label = markingBatch(pivot, tier2);
    const column = side * Math.min(labelAt, 2 + width * (front + rear) * 0.5 - 14);
    const line = (text, y, w, h) =>
      label.project(
        text,
        [panel],
        [column, 0, -leaf * y],
        [1, 0, 0],
        [0, 0, -leaf],
        w,
        h,
        false,
        0.045,
      );
    line(HULL_NUMBERS[index], 2.1, 5.6, 1.5);
    line(`W-${side < 0 ? "L" : "R"}${paired ? (leaf > 0 ? "/U" : "/L") : ""}`, 0, 3.9, 1.05);
    line("NO STEP", -1.75, 3.8, 0.84);
    label.finish();
    if (pipes) {
      // The marks lie on the plain skin; the ridges join the same mesh afterwards.
      const plan = panel.geometry.userData;
      panel.geometry = mergeGeometries([
        panel.geometry,
        leafPipes(side, leaf, width, length, front, rear, tier2),
      ]);
      panel.geometry.userData = plan;
    }
    const barrels = new InstancedMesh(cylinder(2.65, barrelLength, tier2), body, 2);
    const rods = new InstancedMesh(cylinder(1.15, rodLength, tier2), metal, 2);
    barrels.name = "wing-actuator-barrels";
    rods.name = "wing-actuator-rods";
    for (const mesh of [barrels, rods]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.boundingSphere = new Sphere(new Vector3(), length * 0.3 + 60);
      mount.add(mesh);
    }
    leaves.push({
      pivot,
      side,
      leaf,
      drive: {
        anchors,
        tips,
        barrels,
        rods,
        position: new Vector3(),
        direction: new Vector3(),
        rotation: new Quaternion(),
        matrix: new Matrix4(),
        lengths: [0, 0],
      },
    });
  }
  return leaves;
}
function updateWingDrives(ship) {
  for (const { pivot, drive: d } of ship.userData.deployables) {
    if (!d) continue;
    const q = pivot.quaternion;
    if (
      d.lastDriveX === q.x &&
      d.lastDriveY === q.y &&
      d.lastDriveZ === q.z &&
      d.lastDriveW === q.w
    )
      continue;
    for (let j = 0; j < 2; j++) {
      d.position.copy(d.tips[j]).applyQuaternion(pivot.quaternion);
      d.direction.subVectors(d.position, d.anchors[j]);
      const length = d.direction.length();
      d.lengths[j] = length;
      d.direction.multiplyScalar(1 / length);
      d.rotation.setFromUnitVectors(axis2, d.direction);
      d.position.copy(d.anchors[j]).addScaledVector(d.direction, barrelLength * 0.5);
      d.matrix.makeRotationFromQuaternion(d.rotation).setPosition(d.position);
      d.barrels.setMatrixAt(j, d.matrix);
      d.position.copy(d.anchors[j]).addScaledVector(d.direction, length - rodLength * 0.5);
      d.matrix.setPosition(d.position);
      d.rods.setMatrixAt(j, d.matrix);
    }
    d.barrels.instanceMatrix.needsUpdate = d.rods.instanceMatrix.needsUpdate = true;
    d.lastDriveX = q.x;
    d.lastDriveY = q.y;
    d.lastDriveZ = q.z;
    d.lastDriveW = q.w;
  }
}
var closureStarts = [33, 37, 48, 54, 60, 80];
function radiatorClosure(seconds2, index, duration = 16) {
  const u = MathUtils.clamp((seconds2 - closureStarts[index]) / duration, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
}
function poseRadiators(ship, closure, opening = 1, updateDrives = true) {
  const angle = (1 - closure) * (1.05 + 0.23 * opening);
  for (const { pivot, side, leaf = 1 } of ship.userData.deployables) {
    const rotation = side * leaf * angle * (pivot.userData.swing ?? 1);
    if (!Object.is(pivot.rotation.z, rotation)) pivot.rotation.z = rotation;
  }
  if (updateDrives) updateWingDrives(ship);
}

// works/shared/vehicle-archive.js
var VEHICLE_ARCHIVE_KEY = "terra-incognita:vehicle-archive:v1";
var kinds = /* @__PURE__ */ new Set(["rover", "surveyor", "fleet"]);
var contexts = /* @__PURE__ */ new Set([
  "terra",
  "desert",
  "granite",
  "candidate",
  "migration",
  "arrival",
]);
function readVehicleArchive(storage) {
  try {
    const source = JSON.parse(storage.getItem(VEHICLE_ARCHIVE_KEY) || "null");
    if (source?.version !== 1) return [];
    return (Array.isArray(source.records) ? source.records : [])
      .slice(0, 10)
      .filter(
        (r) =>
          r &&
          r.id === `${r.kind}:${r.context}` &&
          kinds.has(r.kind) &&
          contexts.has(r.context) &&
          typeof r.image === "string" &&
          r.image.length < 1e5 &&
          /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.image) &&
          Number.isFinite(r.seconds) &&
          r.status &&
          typeof r.status === "object",
      );
  } catch {
    return [];
  }
}
function createVehicleRecorder() {
  if (globalThis.BTKScenePreview?.active) return globalThis.BTKScenePreview.recorder;
  let records,
    storage,
    disabled = false,
    busy = false,
    pending = Promise.resolve();
  const low = performanceTier() === "low";
  try {
    storage = globalThis.BTKScenePreview?.session ?? globalThis.sessionStorage;
    records = null;
  } catch {
    disabled = true;
    records = [];
  }
  const clocks = /* @__PURE__ */ new Map(),
    seen = /* @__PURE__ */ new Map();
  return {
    sample({ kind, context: place, seconds: seconds2, source, eligible, status }) {
      if (disabled || busy || !eligible || !Number.isFinite(seconds2)) return false;
      const id = `${kind}:${place}`,
        previous = clocks.get(id);
      if (previous !== void 0 && seconds2 < previous + 12) return false;
      clocks.set(id, seconds2);
      try {
        if (records === null) {
          records = readVehicleArchive(storage);
          for (const r of records) seen.set(r.id, r.seen || 1);
        }
        if (records.length && !storage.getItem(VEHICLE_ARCHIVE_KEY)) {
          records = [];
          seen.clear();
        }
        const count = (seen.get(id) || 0) + 1;
        seen.set(id, count);
        if (Math.random() >= 1 / count) return false;
        if (!source.width || !source.height) return false;
        const canvas = copyFrame(source, low ? 320 : 480, low ? 426 : 640);
        const capturedStatus = status();
        busy = true;
        pending = (async () => {
          try {
            await backgroundTurn();
            const probe = document.createElement("canvas");
            probe.width = probe.height = 16;
            const probeContext = probe.getContext("2d", {
              willReadFrequently: true,
            });
            probeContext.drawImage(canvas, 0, 0, 16, 16);
            const pixels = probeContext.getImageData(0, 0, 16, 16).data;
            let bright = 0;
            for (let i = 0; i < pixels.length; i += 4)
              if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 45) bright++;
            if (bright < 2) return;
            const image = await encodeFrame(canvas, 0.64);
            if (image.length >= 1e5) return;
            const record = {
              id,
              kind,
              context: place,
              seconds: seconds2,
              seen: count,
              status: capturedStatus,
              image,
              width: canvas.width,
              height: canvas.height,
            };
            const next2 = [...records.filter((r) => r.id !== id), record].slice(-10);
            await backgroundTurn();
            storage.setItem(VEHICLE_ARCHIVE_KEY, JSON.stringify({ version: 1, records: next2 }));
            records = next2;
            await writeExhibitionRecord(record, "vehicles").catch(() => {});
          } catch {
            disabled = true;
          } finally {
            busy = false;
          }
        })();
        return true;
      } catch {
        disabled = true;
        return false;
      }
    },
    flush: () => pending,
    snapshot: () => ({
      busy,
      records: records?.length || 0,
      storage: disabled ? "unavailable" : "available",
    }),
  };
}

// works/first_dawn/attitude-jets.js
var smooth2 = (x, a, b) => {
  const p = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return p * p * (3 - 2 * p);
};
var ATTITUDE_PROFILES = {
  carrier: {
    period: 19.5,
    response: 4.1,
    valve: 0.38,
    tail: 0.62,
    length: 100,
    width: 22,
    opacity: 0.26,
  },
  escort: {
    period: 16.8,
    response: 2.4,
    valve: 0.13,
    tail: 0.36,
    length: 66,
    width: 13,
    opacity: 0.21,
  },
  capsule: {
    period: 21.4,
    response: 3.2,
    valve: 0.22,
    tail: 0.48,
    length: 75,
    width: 23,
    opacity: 0.23,
  },
  habitat: {
    period: 25.6,
    response: 5.8,
    valve: 0.62,
    tail: 0.95,
    length: 84,
    width: 30,
    opacity: 0.2,
  },
};
function attitudePulse(seconds2, index, pair, kind = "carrier") {
  const p = ATTITUDE_PROFILES[kind],
    time = seconds2 - (6.4 + index * 1.87),
    period = p.period + index * 0.73;
  if (time < 0) return -1;
  const cycle = Math.floor(time / period),
    phase2 = time - cycle * period;
  const age = phase2 - (pair === cycle % 2 ? 0 : p.response);
  return age >= 0 && age < p.valve + p.tail ? age : -1;
}
var ATTITUDE_DEFLECTION = { carrier: 11e-4, escort: 18e-4, capsule: 14e-4, habitat: 7e-4 };
function valveIntegral(t, valve) {
  if (t <= 0) return 0;
  if (t >= valve) return t - valve * 0.5;
  const u = t / valve;
  return valve * u ** 4 * (2.5 + u * (-3 + u));
}
function attitudeOffset(seconds2, index, kind = "carrier") {
  const p = ATTITUDE_PROFILES[kind],
    time = seconds2 - (6.4 + index * 1.87);
  if (time <= 0) return 0;
  const period = p.period + index * 0.73,
    cycle = Math.floor(time / period),
    phase2 = time - cycle * period;
  const amplitude = ATTITUDE_DEFLECTION[kind];
  const angle =
    (amplitude / p.response) *
    (valveIntegral(phase2, p.valve) - valveIntegral(phase2 - p.response, p.valve));
  return cycle % 2 ? amplitude - angle : angle;
}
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
// Four swivelling thrusters, two a side, in place of twelve fixed nozzles. Hardware is one mesh:
// collar, dark ball and bell differ only by vertex colour, and a turn rewrites the vertices of
// that one thruster. The port's own y axis points out of the hull, its x axis along the hull's height.
const SWIVEL_SIZE = 5.8, // radius of the ball in scene units
  SWIVEL_SEAT = 4.6, // its centre above the port
  SWIVEL_TONES = {
    collar: 0x7d868e,
    ball: 0x34383c,
    seam: 0x0d0f11,
    bell: 0x62696f,
    throat: 0x070b0d,
  };
function createSwivelHardware(ship, tier2, ports, turns) {
  const segments = { high: 20, mid: 16, low: 12 }[tier2] ?? 16,
    parts = swivelParts(segments),
    seat = new CylinderGeometry(SWIVEL_SIZE * 1.52, SWIVEL_SIZE * 1.7, 2.6, segments, 1, true),
    base = new CylinderGeometry(5, 5, 3, segments, 1, true),
    back = new CircleGeometry(SWIVEL_SIZE * 1.7, segments).rotateX(Math.PI / 2),
    count = parts.reduce((sum, part) => sum + part.position.length, 0),
    fixed = [
      [seat, SWIVEL_SEAT - 0.7 * SWIVEL_SIZE - 1.2],
      [base, -1.5],
      [back, SWIVEL_SEAT - 0.7 * SWIVEL_SIZE - 2.5],
    ].map(([g, y]) => g.toNonIndexed().translate(0, y, 0)),
    total = count + fixed.reduce((sum, g) => sum + g.attributes.position.array.length, 0),
    position = new Float32Array(total * ports.length),
    normal = new Float32Array(total * ports.length),
    colour = new Float32Array(total * ports.length),
    geometry = new BufferGeometry(),
    point = new Vector3(),
    tone = new Color();
  const local = new Float32Array(count),
    facing = new Float32Array(count);
  const paint = (hex, from, length) => {
    tone.set(hex);
    for (let i = from; i < from + length; i += 3) tone.toArray(colour, i);
  };
  const store = (port, length, p, q, at) => {
    for (let i = 0; i < length; i += 3) {
      point.fromArray(p, i).applyMatrix4(port.matrix).toArray(position, at + i);
      point.fromArray(q, i).transformDirection(port.matrix).toArray(normal, at + i);
    }
  };
  const pose = (index, pair) => {
    let o = 0;
    for (const part of parts) {
      poseSwivel(part, pair, local, facing, o);
      o += part.position.length;
    }
    for (let i = 0; i < count; i++) local[i] *= SWIVEL_SIZE;
    for (let i = 1; i < count; i += 3) local[i] += SWIVEL_SEAT;
    store(ports[index], count, local, facing, index * total);
  };
  ports.forEach((port, index) => {
    let o = index * total;
    for (const part of parts) {
      paint(SWIVEL_TONES[part.tone], o, part.position.length);
      o += part.position.length;
    }
    for (const g of fixed) {
      const { position: p, normal: q } = g.attributes;
      paint(SWIVEL_TONES.collar, o, p.array.length);
      store(port, p.array.length, p.array, q.array, o);
      o += p.array.length;
    }
    pose(index, turns[index]);
  });
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("color", new BufferAttribute(colour, 3));
  geometry.computeBoundingSphere();
  // The bells swing out by less than one ball.
  geometry.boundingSphere.radius += SWIVEL_SIZE;
  [seat, base, back, ...fixed].forEach((g) => g.dispose());
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.55 }),
  );
  mesh.name = "attitude-port-hardware";
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData = { blueprintPart: 3 };
  ship.add(mesh);
  return (index, pair) => {
    pose(index, pair);
    const { position: p, normal: q } = geometry.attributes;
    for (const attribute of [p, q]) {
      attribute.addUpdateRange(index * total, count);
      attribute.needsUpdate = true;
    }
  };
}
function createAttitudeJets(ship, tier2, stations, kind = "carrier") {
  const segments = tier2 === "high" ? 20 : tier2 === "mid" ? 14 : 10;
  const gas = new CylinderGeometry(1, 0.065, 1, segments, 4, true);
  gas.translate(0, 0.5, 0);
  const jets = [],
    ports = [];
  for (const [station, [z, x]] of stations.entries())
    for (const side of [-1, 1]) {
      const port = new Group();
      port.name = "attitude-control-port";
      port.position.set(side * x, 0, z);
      port.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(side, 0, 0));
      port.userData.blueprintPart = 3;
      ship.add(port);
      port.updateMatrix();
      ports.push(port);
      const material = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { strength: { value: 0 }, release: { value: 0 } },
        vertexShader: `varying float axial;varying vec3 normalView;varying vec3 towardEye;
        void main(){axial=position.y;normalView=normalize(normalMatrix*normal);vec4 view=modelViewMatrix*vec4(position,1.);towardEye=-view.xyz;gl_Position=projectionMatrix*view;}`,
        fragmentShader: `uniform float strength;uniform float release;varying float axial;varying vec3 normalView;varying vec3 towardEye;
        void main(){float t=clamp(axial,0.,1.);float facing=abs(dot(normalize(normalView),normalize(towardEye)));
          float density=smoothstep(0.,mix(.07,.28,release),t)*pow(1.-t,1.7)*pow(smoothstep(0.,.65,facing),1.4);
          // Smooth rarefied expansion: no atmospheric smoke billows or periodic bands.
          gl_FragColor=vec4(vec3(.66,.73,.77),strength*density);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      });
      const jet = new Mesh(gas, material);
      jet.name = "attitude-gas-puff";
      jet.position.y = 8.2;
      jet.visible = false;
      jet.userData = {
        blueprintOmit: true,
        flightHardware: true,
        kind,
        pair: side === (station === 0 ? -1 : 1) ? 0 : 1,
        station,
        side,
      };
      port.add(jet);
      jets.push(jet);
    }
  // The bells rest straight out of the hull here: no pulse is shown over the planet.
  createSwivelHardware(
    ship,
    tier2,
    ports,
    ports.map(() => [0, 0]),
  );
  return jets;
}
function updateAttitudeJets(ship, index, seconds2) {
  for (const jet of ship.userData.jets) {
    const p = ATTITUDE_PROFILES[jet.userData.kind];
    const age = attitudePulse(seconds2, index, jet.userData.pair, jet.userData.kind);
    jet.visible = age >= 0;
    if (!jet.visible) {
      jet.material.uniforms.strength.value = 0;
      jet.material.uniforms.release.value = 0;
      jet.position.y = 8.2;
      jet.scale.set(1, 1, 1);
      continue;
    }
    const detached = Math.max(0, age - p.valve),
      release = smooth2(detached, 0, p.tail);
    const strength = smooth2(age, 0, Math.min(0.065, p.valve * 0.3)) * (1 - release);
    jet.material.uniforms.strength.value = p.opacity * strength;
    jet.material.uniforms.release.value = release;
    const ramp = Math.min(1, detached / (p.tail * 0.3));
    const travel =
      detached < p.tail * 0.3
        ? p.tail * 0.3 * (ramp ** 3 - 0.5 * ramp ** 4)
        : detached - p.tail * 0.15;
    jet.position.y = 8.2 + travel * (p.length / (p.valve + p.tail)) * 0.65;
    const length = p.length * (0.24 + 0.76 * smooth2(age, 0, p.valve + p.tail * 0.3));
    const width = p.width * (0.45 + 0.55 * smooth2(age, 0, p.valve + p.tail));
    jet.scale.set(width, length, width);
  }
}

// works/first_dawn/migration-sequence.js
var MIGRATION_OPENING_SPEED = 0.7;
var OPENING_PATH_DURATION = 28 / MIGRATION_OPENING_SPEED;
var OPENING_PASS_SPEED = 8960 / OPENING_PATH_DURATION;
var APPROACH_DURATION = 16;
var APPROACH_INITIAL_SPEED = 24;
var OPENING_START_OFFSET =
  8960 - (OPENING_PASS_SPEED - APPROACH_INITIAL_SPEED) * APPROACH_DURATION * 0.5;
var MIGRATION_OPENING = OPENING_PATH_DURATION - 10;
var MIGRATION_EXTENSION = MIGRATION_OPENING - 3;
var RING_PASSAGE_DURATION = 52;
var RING_REAR_DURATION = 9;
var ringStart = 23 + MIGRATION_EXTENSION;
var MIGRATION_CUTS = Object.freeze([
  MIGRATION_OPENING,
  ringStart,
  ringStart + RING_PASSAGE_DURATION,
  ringStart + RING_PASSAGE_DURATION + RING_REAR_DURATION,
]);
var FLEET_FRONT_DURATION = 14;
var MIGRATION_DURATION = MIGRATION_CUTS[3] + FLEET_FRONT_DURATION;
function migrationClock(t) {
  if (t >= MIGRATION_CUTS[3]) return 57 + t - MIGRATION_CUTS[3];
  if (t >= MIGRATION_CUTS[2]) return 51 + ((t - MIGRATION_CUTS[2]) * 6) / RING_REAR_DURATION;
  if (t >= MIGRATION_CUTS[1]) return 23 + ((t - MIGRATION_CUTS[1]) * 28) / RING_PASSAGE_DURATION;
  if (t >= MIGRATION_OPENING) return t - MIGRATION_EXTENSION;
  const u = Math.max(0, t / MIGRATION_OPENING);
  const a = MIGRATION_OPENING / 3,
    n = 2 * a - 1;
  return 3 * u ** n * (a + (1 - a) * u);
}
function openingPassageOffset(t) {
  if (t >= MIGRATION_OPENING) return 0;
  const time = Math.max(0, t);
  if (time < APPROACH_DURATION) {
    const u = time / APPROACH_DURATION;
    const travel =
      APPROACH_INITIAL_SPEED * time +
      (OPENING_PASS_SPEED - APPROACH_INITIAL_SPEED) *
        APPROACH_DURATION *
        (u * u * u - 0.5 * u * u * u * u);
    return OPENING_START_OFFSET - travel;
  }
  return 8960 * (1 - time / OPENING_PATH_DURATION);
}
function openingFlyby(position, index, t, attitude) {
  if (index !== 0) return;
  const offset = openingPassageOffset(t);
  if (attitude) {
    const { x, y, z, w } = attitude;
    position.x -= offset * 2 * (x * z + w * y);
    position.y -= offset * 2 * (y * z - w * x);
    position.z -= offset * (1 - 2 * (x * x + y * y));
  } else position.z -= offset;
}

// works/first_dawn/ring-motion.js
var HABITAT_RING_Z = Object.freeze([87.5, -146.5]);
var HABITAT_RING_SCALE = Object.freeze([1.44, 1.44]);
// M-X06 ring period 80 s (2026-12-09): a = (2*pi/80)^2 * 253 = 1.56 m/s^2 = 0.16 g at the
// rim (r = 176*1.44 = 253 units, read as m); 1 g would need 31.9 s.
var HABITAT_RING_PERIOD = Object.freeze([80, 80]);
var HABITAT_RING_RATES = Object.freeze(HABITAT_RING_PERIOD.map((t) => (Math.PI * 2) / t));
function updateHabitatRings(ship, phase2, seconds2) {
  const elapsed = phase2 === "arrival" ? MIGRATION_DURATION + seconds2 - 68 : seconds2;
  const rings = ship.userData.habitatRings;
  if (!rings) return;
  for (let i = 0; i < rings.length; i++)
    rings[i].rotation.z = (i === 0 ? 1 : -1) * elapsed * HABITAT_RING_RATES[i];
}

// works/shared/journey-controls.js
function installJourneyControls(audio2, button) {
  if (window.TIJourneyAudio?.manual) return window.TIJourneyAudio.bindButton(audio2, button);
  const chosen = () => {
    try {
      return (globalThis.BTKScenePreview?.session ?? globalThis.sessionStorage).getItem(
        "ti_audio_muted",
      );
    } catch {
      return null;
    }
  };
  function unlock(event) {
    if (
      chosen() === "1" ||
      event.target.closest?.("button,a") ||
      (event.type === "keydown" &&
        ["Shift", "Control", "Alt", "Meta", "Tab", "Escape"].includes(event.key))
    )
      return;
    if (!audio2.enabled || audio2.snapshot().context !== "running") audio2.enable();
  }
  button.addEventListener("click", () => {
    if (audio2.enabled && audio2.snapshot().context === "running") audio2.mute();
    else audio2.enable();
  });
  addEventListener("pointerdown", unlock);
  addEventListener("keydown", unlock);
  if (chosen() === "0") audio2.enable();
}

// works/shared/voyage-resonance.js
var events = [14.5, 19, 46, 52, 65, 74, 81, 98];
function propulsionLoad(t) {
  let load = 0.24;
  for (const at of events) {
    const u = (t - at) / 1.8;
    if (u > 0 && u < 1) load += 0.62 * Math.sin(Math.PI * u) ** 4;
  }
  return load;
}
function dampedMode(t, hz, decay, delay = 0) {
  let response2 = 0;
  for (const at of events) {
    const elapsed = t - at - delay;
    if (elapsed > 0 && elapsed < 16)
      response2 += Math.sin(2 * Math.PI * hz * elapsed) * Math.exp(-decay * elapsed);
  }
  return response2;
}

// works/first_dawn/approach-vibration.js
var smooth3 = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
var wave = (t, hz, phase2 = 0) => Math.sin(t * Math.PI * 2 * hz + phase2);
function approachVibrationStrength(t, distance) {
  return (smooth3(t / 3) * smooth3((MIGRATION_OPENING - t) / 4)) / (1 + (distance / 1050) ** 4);
}
function closePassVibrationStrength(t, start2, end, distance) {
  return (
    (0.85 * smooth3((t - start2) / 2.5) * smooth3((end - t) / 2.5)) / (1 + (distance / 3e3) ** 4)
  );
}
function createApproachVibration(ship) {
  const wings = (ship.userData.deployables || []).map(({ pivot, side }) => ({
    pivot,
    side,
    x: pivot.rotation.x,
    y: pivot.rotation.y,
  }));
  const bells = [];
  ship.traverse((part) => {
    if (part.name === "engine-nozzle") bells.push({ part, x: part.rotation.x, y: part.rotation.y });
  });
  let strength = 0;
  return {
    update(t, camera2, override = null) {
      strength =
        override ?? approachVibrationStrength(t, camera2.position.distanceTo(ship.position));
      const load = propulsionLoad(t);
      const flex = dampedMode(t, 0.88, 0.55, 0.35);
      const chatter = dampedMode(t, 8.6, 4);
      wings.forEach(({ pivot, side, x, y }) => {
        const i = side < 0 ? 0 : 1;
        pivot.rotation.x =
          x + strength * 28e-4 * (0.3 * load * wave(t, 0.78, i * 0.25) + 0.7 * flex);
        pivot.rotation.y =
          y + strength * 7e-4 * side * (0.25 * load * wave(t, 1.18, 1 + i) + 0.6 * flex);
      });
      bells.forEach(({ part, x, y }, i) => {
        part.rotation.x =
          x +
          strength *
            13e-4 *
            (load * (0.75 * wave(t, 7.3, i * 1.4) + 0.25 * wave(t, 10.7, i)) + 0.2 * chatter);
        part.rotation.y = y + strength * 9e-4 * load * wave(t, 8.6, i * 1.1);
      });
      applyCameraVibration(t, camera2, strength);
    },
    snapshot: () => ({
      strength,
      wings: wings.map(({ pivot }) => [pivot.rotation.x, pivot.rotation.y]),
      nozzles: bells.map(({ part }) => [part.rotation.x, part.rotation.y]),
    }),
  };
}
function applyCameraVibration(t, camera2, strength) {
  strength *= 0.35 + 0.65 * propulsionLoad(t);
  camera2.rotateX(strength * 58e-5 * (0.7 * wave(t, 3.1) + 0.3 * wave(t, 6.7, 0.8)));
  camera2.rotateY(strength * 38e-5 * (0.75 * wave(t, 2.7, 1.3) + 0.25 * wave(t, 5.9)));
  camera2.rotateZ(strength * 18e-5 * wave(t, 2.1, 0.4));
  camera2.updateMatrixWorld();
}

// works/first_dawn/voyage-shadows.js
function createVoyageShadowFit(light, fleet2) {
  const radii = /* @__PURE__ */ new Map();
  for (const ship of fleet2) {
    ship.updateMatrixWorld(true);
    const sphere = new Box3().setFromObject(ship).getBoundingSphere(new Sphere());
    radii.set(ship, sphere.radius + sphere.center.distanceTo(ship.position));
  }
  let lastSpan = -1,
    lastUnderpass = false;
  return (ship, underpass = false) => {
    const span =
      Math.ceil(
        ((radii.get(ship) || 900) * Math.max(ship.scale.x, ship.scale.y, ship.scale.z) + 32) / 8,
      ) * 8;
    if (span === lastSpan && underpass === lastUnderpass) return;
    lastSpan = span;
    lastUnderpass = underpass;
    Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span });
    light.shadow.camera.updateProjectionMatrix();
    const texel = (2 * span) / light.shadow.mapSize.x;
    light.shadow.normalBias = underpass
      ? 0.22 + (light.shadow.mapSize.x <= 512 ? 0.86 : 0.62) * texel
      : Math.max(0.12, Math.min(1.1, texel * 0.16));
    light.shadow.bias = underpass ? -95e-6 : -45e-6;
  };
}

// works/first_dawn/ring-encounter.js
function createRingEncounter() {
  const direction2 = new Vector3();
  const ramp = (t, a, b) => MathUtils.smootherstep(t, a, b);
  let lighting = 0;
  return {
    update(phase2, t) {
      lighting =
        phase2 === "migration"
          ? ramp(t, MIGRATION_CUTS[1] - 2, MIGRATION_CUTS[1] + 5) *
            (1 - ramp(t, MIGRATION_CUTS[3] - 3, MIGRATION_CUTS[3] + 2))
          : 0;
    },
    light(scene2, hemisphere, fill, ark) {
      scene2.environmentIntensity = MathUtils.lerp(0.55, 0.44, lighting);
      hemisphere.intensity = MathUtils.lerp(0.16, 0.12, lighting);
      if (!lighting) return;
      direction2.set(600, 900, -3e3).applyQuaternion(ark.quaternion).add(ark.position);
      fill.position.lerp(direction2, lighting);
      fill.target.position.lerp(ark.position, lighting);
      fill.intensity = MathUtils.lerp(fill.intensity, 0.28, lighting);
    },
    snapshot: () => ({ lighting }),
  };
}

// works/first_dawn/formed-members.js
function formedMemberBatch(matrices, material, tier2, parts = null) {
  const position = new Vector3(),
    rotation = new Quaternion();
  const size = new Vector3();
  const geometries = matrices.map((matrix) => {
    matrix.decompose(position, rotation, size);
    const dimensions = size.toArray().map(Math.abs);
    const radius = Math.min(0.65, Math.min(...dimensions) * 0.055);
    const geometry2 =
      tier2 === "low"
        ? new BoxGeometry(...dimensions)
        : new RoundedBoxGeometry(...dimensions, 1, radius);
    memberUV(geometry2, dimensions);
    geometry2.applyQuaternion(rotation);
    geometry2.translate(...position.toArray());
    return geometry2;
  });
  const geometry = mergeGeometries(geometries);
  geometries.forEach((g) => g.dispose());
  if (!geometry) throw new Error("Formed member geometry could not be combined");
  const mesh = new Mesh(geometry, material);
  mesh.name = "formed-metal-members";
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.blueprintMatrices = matrices.map((matrix) =>
    Array.from(Float32Array.from(matrix.elements)),
  );
  mesh.userData.blueprintParts = parts;
  mesh.userData.blueprintBox = true;
  mesh.userData.fabrication = "constant-radius / longitudinal-finish";
  geometry.computeBoundingSphere();
  return mesh;
}
function memberUV(geometry, dimensions) {
  const order = [0, 1, 2].sort((a, b) => dimensions[b] - dimensions[a]);
  const p = geometry.attributes.position,
    n = geometry.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  const point = new Vector3(),
    normal = new Vector3();
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i);
    normal.fromBufferAttribute(n, i);
    const components = normal.toArray().map(Math.abs);
    const face = components.indexOf(Math.max(...components));
    const u = order.find((axis3) => axis3 !== face);
    const v = [0, 1, 2].find((axis3) => axis3 !== face && axis3 !== u);
    uv[i * 2] = point.getComponent(u) / Math.max(1, dimensions[u]) + 0.5;
    uv[i * 2 + 1] = point.getComponent(v) / Math.max(1, dimensions[v]) + 0.5;
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  return geometry;
}

// works/first_dawn/flush-outlet.js

// works/shared/detail-scale.js
var ACCESS_SCALE = Object.freeze({
  leafHeight: 10.2,
  leafWidth: 6.2,
  fastener: 0.3,
  gripThickness: 0.32,
});

// works/first_dawn/service-scale.js
function serviceHatch(
  block2,
  origin,
  orientation = new Quaternion(),
  tier2 = "high",
  _readableAccess = false,
  _recessedSill = false,
  hand = 1,
) {
  const put = (material, x, y, z, w, h, d) => {
    const p = new Vector3(x, y, z).applyQuaternion(orientation).add(origin);
    block2(material, p.x, p.y, p.z, w, h, d, orientation);
  };
  put("dark", 0, 0, 0.28, 7.6, 11.6, 0.55);
  put("paint", 0, 0, 0.62, ACCESS_SCALE.leafWidth, ACCESS_SCALE.leafHeight, 0.42);
  for (const x of [-3.6, 3.6]) put("steel", x, 0, 0.9, 0.45, 11.6, 0.55);
  for (const y of [-5.55, 5.55]) put("steel", 0, y, 0.9, 7.6, 0.5, 0.55);
  for (const y of [-2.6, 2.6]) {
    put("steel", 4.8 * hand, y, 1.05, ACCESS_SCALE.gripThickness, 2.4, 0.55);
    if (tier2 !== "low")
      for (const dy of [-1, 1]) put("steel", 4.8 * hand, y + dy, 0.55, 0.6, 0.45, 1.1);
  }
  put("steel", 0, -7.1, 1.1, 9, 0.6, 2.2);
  put("dark", 0, 3.5, 0.92, 2.3, 0.9, 0.18);
}

// works/first_dawn/ships.js
// works/first_dawn/spine-ships.js
// TR-X01..X03 formation scale x1.2247 (spine formation area x1.5)
// TR-X01..X03 shadow-shield spine ships.
// Rule: every reactor carries its own frustum shield, and its umbra is the cone
// R(z) = rc + K (z - zc) from the core rim through the shield rim. Crew, payload,
// propellant and radiator leaves (over their whole swing) stay inside the
// intersection of all cones of one ship; bare structure alone may stand outside it.
var SPINE_K = Math.tan((11.8 * Math.PI) / 180);
function spineReactors(layout, aftZ = -520) {
  const backZ = aftZ + 6;
  return layout.map(([x, y, radius]) => {
    const exit = aftZ - 5 - radius * 1.12;
    const rc = radius * 0.55,
      zc = backZ + radius * 0.62;
    const shieldRear = backZ + radius * 1.32,
      shieldFront = shieldRear + radius * 0.42;
    return {
      x,
      y,
      radius,
      exit,
      depth: backZ - exit,
      coreZ: exit + (backZ - exit) * CLUSTER_THROAT,
      backZ,
      rc,
      zc,
      vesselFront: backZ + radius * 1.25,
      shieldRear,
      shieldFront,
    };
  });
}
var spineUmbra = (e, z) => e.rc + SPINE_K * (z - e.zc);
// Smallest station at which every point (x, y) is inside every umbra with a margin.
// Distance from (ox, oy) along a unit direction to the first umbra boundary.
function spineReach(reactors, z, ox, oy, ux, uy) {
  let t = Infinity;
  for (const e of reactors) {
    const R = spineUmbra(e, z);
    if (R <= 0 || z < e.shieldFront) return 0;
    const dx = ox - e.x,
      dy = oy - e.y,
      b = ux * dx + uy * dy,
      c = dx * dx + dy * dy - R * R,
      d = b * b - c;
    if (d < 0) return 0;
    t = Math.min(t, -b + Math.sqrt(d));
  }
  return Math.max(0, t);
}
// Usable leaf span at station z for a mount whose stowed leaf points along phi,
// over the full opening swing (+/- alpha) and with a 4 u edge margin.
function spineLeafSpan(reactors, z, phi, root, alpha) {
  const ox = root * Math.cos(phi),
    oy = root * Math.sin(phi);
  let s = Infinity;
  for (let k = 0; k <= 16; k++) {
    const a = phi - alpha + (2 * alpha * k) / 16;
    s = Math.min(s, spineReach(reactors, z, ox, oy, Math.cos(a), Math.sin(a)));
  }
  return Math.max(0, s - 6);
}
// ── TR-X01…X03, the shadow-shield ships ─────────────────────────────────────
// Each reactor carries its own small shield, and behind that shield the shadow opens
// as a cone of 11.8 degrees. Nothing but bare structure stands outside the common
// shadow of all reactors, so the shadow draws these ships: the tank that widens with
// it, the leaves cut along its edge, the cargo that keeps inside it. The bow is the one
// these ships have always had: a flat bumper of two quilted walls with ice between them,
// and the bridge seated on top of the cargo so that it looks out over the bumper's edge.
function spineYard(index, tier, kit) {
  const K = formKit(tier),
    T = FLEET_TINT,
    { pick, turn, tube, bar, box, at, plate, tile } = K;
  const E = spineReactors(kit.sternLayouts[index]),
    root = new Group();
  root.name = `ark-${index + 1}`;
  const shieldFront = Math.max(...E.map((e) => e.shieldFront)),
    beamZ = shieldFront + 4,
    node = shieldFront + 42;
  const move = (x, y, z = 0) => new Matrix4().makeTranslation(x, y, z);
  const deployables = [];
  let fins = null;

  // Nozzle, reactor vessel and shield. The flank of the shield lies on its own shadow cone.
  for (const e of E)
    at(move(e.x, e.y), () => {
      const { radius: r, exit, depth: d, backZ, rc } = e,
        sectors = pick(28, 22, 14) - (r < 14 ? 4 : 0);
      const bell = (list) => list.map(([k, z, c]) => [r * k, exit + z, c]),
        rim = -520 - exit,
        { jacket, lining } = clusterBell(d);
      turn("jacket", bell(jacket), sectors, { crease: 0.9 });
      turn(
        "jacket",
        bell([
          [0.24, rim - 0.6, 0x6f6c66],
          [0.62, rim - 1.6, 0x8a8882],
          [0.62, rim - 2.2, 0x9a958b],
          [0.75, rim - 2.2, 0xb1aaa0],
          [0.84, rim - 1.4, 0xa6a095],
          [0.85, rim + 0.35, 0x776f68],
          // Forward face, down to the neck.
          [0.26, rim + 0.35, 0x6f6c66],
        ]),
        sectors,
        { crease: 0.9 },
      );
      turn("liner", bell(lining), sectors, { crease: 0.9 });
      turn(
        "liner",
        [
          [0, backZ, 0x554b44],
          [r * 0.505, backZ, 0x554b44],
        ],
        sectors,
      );
      const rv = rc * 1.1,
        head = e.vesselFront;
      turn(
        "frame",
        [
          [r * 0.55, backZ],
          [rv, backZ + 1.2],
          [rv, head - 1.4],
          [rv * 0.82, head],
          [0, head],
        ],
        sectors,
        { colour: T.frameDim },
      );
      for (const z of [backZ + 1.6, head - 1.8])
        turn(
          "frame",
          [
            [rv, z - 0.7],
            [rv + 0.9, z - 0.7],
            [rv + 0.9, z + 0.7],
            [rv, z + 0.7],
          ],
          sectors,
          { colour: T.frame },
        );
      turn(
        "frame",
        [
          [rc * 0.58, head - 0.2],
          [rc * 0.58, e.shieldRear + 0.2],
        ],
        sectors,
        { colour: T.frameDark },
      );
      const r1 = spineUmbra(e, e.shieldRear),
        r2 = spineUmbra(e, e.shieldFront);
      turn(
        "black",
        [
          [0, e.shieldRear],
          [r1, e.shieldRear],
          [r2, e.shieldFront],
          [0, e.shieldFront],
        ],
        sectors,
        { colour: T.frame },
      );
      for (const f of tier === "low" ? [1] : [0.34, 0.66, 1]) {
        const z = MathUtils.lerp(e.shieldRear, e.shieldFront, f),
          s = spineUmbra(e, z);
        turn(
          "frame",
          [
            [s, z - 0.6],
            [s + 0.7, z - 0.6],
            [s + 0.7, z + 0.6],
            [s - 1.5, z + 0.6],
          ],
          sectors,
          { colour: T.frameDark },
        );
      }
    });

  // Shields tied by one beam; three struts from every rim meet the spine at its first node.
  const thrust = (chords) => {
    const flat = E.every((e) => Math.abs(e.y) < 4),
      cy = E.reduce((v, e) => v + e.y, 0) / E.length;
    const order = [...E].sort((a, b) =>
      flat ? a.x - b.x : Math.atan2(a.y - cy, a.x) - Math.atan2(b.y - cy, b.x),
    );
    for (let k = 1; k < order.length + (flat ? 0 : 1); k++) {
      const a = order[k - 1],
        b = order[k % order.length];
      bar("frame", [a.x, a.y, beamZ], [b.x, b.y, beamZ], 7, 5, T.frame, { up: [0, 0, 1] });
    }
    // A smaller engine has its shield further aft; a post carries its thrust up to the beam.
    for (const e of E)
      if (beamZ - e.shieldFront > 6)
        bar("frame", [e.x, e.y, e.shieldFront - 0.5], [e.x, e.y, beamZ + 2.4], 8, 6, T.frame);
    for (const e of E) {
      const r = spineUmbra(e, e.shieldFront) * 0.78;
      for (let k = 0; k < 3; k++) {
        const a = Math.PI / 2 + (k * 2 * Math.PI) / 3,
          rim = [e.x + Math.cos(a) * r, e.y + Math.sin(a) * r];
        const to = chords.reduce((p, c) =>
          Math.hypot(c[0] - rim[0], c[1] - rim[1]) < Math.hypot(p[0] - rim[0], p[1] - rim[1])
            ? c
            : p,
        );
        tube("frame", [...rim, e.shieldFront + 0.5], [...to, node], 1.6, pick(6, 5, 4), T.frame);
      }
    }
  };
  // Straight truss on any set of corners: chords, battens, one diagonal per face and bay.
  const lattice = (corners, z0, z1, bay, { r = 2.2, web = 0.95, open = [] } = {}) => {
    const n = Math.max(1, Math.round((z1 - z0) / bay)),
      step = (z1 - z0) / n,
      m = corners.length,
      sides = pick(5, 4, 3);
    for (const c of corners) tube("frame", [...c, z0], [...c, z1], r, pick(8, 6, 5), T.frame);
    for (let j = 0; j <= n; j++)
      for (let k = 0; k < m; k++) {
        const a = corners[k],
          b = corners[(k + 1) % m],
          z = z0 + j * step,
          turnOver = (j + k) % 2;
        tube("frameFine", [...a, z], [...b, z], web, sides, T.frameDim);
        if (j < n && !open.includes(k))
          tube(
            "frameFine",
            [...(turnOver ? a : b), z],
            [...(turnOver ? b : a), z + step],
            web,
            sides,
            T.frameDim,
          );
      }
  };
  // Pipes run unbroken from one vessel to the next, with a round elbow at every bend:
  // coolant between the reactors and the leaves (bare), hydrogen from the tank (wrapped).
  const pipe = (bin, path, r, colour = bin === "tank" ? T.wrap : T.head) => {
    const sides = pick(8, 6, 5),
      s = r * 1.12,
      d = s * Math.SQRT1_2;
    for (let k = 1; k < path.length; k++) {
      tube(bin, path[k - 1], path[k], r, sides, colour);
      if (k > 1)
        at(move(...path[k - 1]), () =>
          turn(
            bin,
            [
              [0, -s],
              [d, -d],
              [s, 0],
              [d, d],
              [0, s],
            ],
            sides,
            { colour, crease: 1.2 },
          ),
        );
    }
  };
  // The hydrogen line divides at the thrust beam, one branch to each reactor. No blanket
  // there: it would not last beside the shields, so the last stretch is bare metal.
  const feed = ([x, y, z], low = y) => {
    const r = 1.9,
      end = (e) => e.shieldFront - 0.4;
    if (E.every((e) => Math.abs(e.y) < 4)) {
      const row = [...E].sort((a, b) => a.x - b.x),
        Z = beamZ + 4.7,
        [first, last] = [row[0], row.at(-1)];
      pipe("frame", [[x, y, z], ...(low === y ? [] : [[x, low, z - 6]]), [x, low, Z]], r);
      pipe(
        "frame",
        [
          [first.x, low, end(first)],
          [first.x, low, Z],
          [last.x, low, Z],
          [last.x, low, end(last)],
        ],
        r,
      );
      for (const e of row.slice(1, -1))
        pipe(
          "frame",
          [
            [e.x, low, Z],
            [e.x, low, end(e)],
          ],
          r,
        );
    } else
      for (const e of E) {
        const aim = [e.x - Math.sign(e.x) * 5.2, e.y - Math.sign(e.y) * 4.2];
        pipe(
          "frame",
          [
            [x, y, z],
            [...aim, beamZ + 8],
            [...aim, end(e)],
          ],
          r,
        );
      }
  };
  // Hydrogen tank from any profile [r, z] listed forward: blanket, girth rings, taped gores.
  const tankOf = (profile, rings) => {
    const segs = pick(36, 24, 16),
      gores = pick(12, 12, 8),
      phase = Math.PI / gores;
    const wrap = profile.map(([r, z, c]) => [r, z, c ?? T.wrap]);
    turn("tank", wrap, segs, { crease: 0.9, from: phase, gore: segs / gores });
    const at0 = (z) => {
      let k = 0;
      while (k < profile.length - 2 && z > profile[k + 1][1]) k++;
      const [a, b] = [profile[k], profile[k + 1]];
      return MathUtils.lerp(a[0], b[0], (z - a[1]) / (b[1] - a[1]));
    };
    for (const z of rings)
      turn(
        "frame",
        [
          [at0(z - 1.5) + 0.1, z - 1.5],
          [at0(z - 1.5) + 0.9, z - 1.5],
          [at0(z + 1.5) + 0.9, z + 1.5],
          [at0(z + 1.5) + 0.1, z + 1.5],
        ],
        segs,
        { colour: T.frame },
      );
    if (tier !== "low")
      for (let g = 0; g < gores; g++) {
        const w = 1.1 / Math.max(...profile.map((p) => p[0]));
        turn(
          "tankFine",
          profile.map(([r, z]) => [r + 0.12, z, 0xbdbcb0]),
          1,
          { from: phase + (g / gores) * Math.PI * 2 - w / 2, arc: w, crease: 0.9 },
        );
      }
    return at0;
  };
  const capsule = (r, z0, z1, steps = pick(5, 4, 3)) => {
    const rear = [],
      front = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      rear.push([r * Math.sin(a), z0 + 0.44 * r * (1 - Math.cos(a)), i < steps ? T.head : T.wrap]);
      front.push([
        i === steps ? 0 : r * Math.cos(a),
        z1 - 0.44 * r * (1 - Math.sin(a)),
        i ? T.head : T.wrap,
      ]);
    }
    return [...rear, ...front];
  };
  // Radiator leaves: root, plan and swing are cut from the common shadow.
  const wings = (phis, hinge, from, to, swing, seats, { pad = 0, reach = 28 } = {}) => {
    const alpha = swing * 1.28,
      curve = (z) => Math.min(...phis.map((p) => spineLeafSpan(E, z, p, hinge, alpha))) - pad;
    const s1 = curve(to),
      length = to - from,
      mid = (from + to) / 2;
    let s0 = Infinity;
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      s0 = Math.min(s0, (curve(from + length * t) - s1 * t) / (1 - t));
    }
    s0 = Math.max(0, Math.floor(s0 * 10) / 10);
    for (const phi of phis) {
      const frame = new Group(),
        c = Math.cos(phi),
        s = Math.sin(phi);
      frame.name = "radiator-mount-frame";
      frame.rotation.z = phi;
      root.add(frame);
      const leaves = pairedRadiator({
        owner: frame,
        side: 1,
        position: new Vector3(hinge, 0, mid),
        surface: kit.radiatorSurface,
        metal: kit.steel,
        tier,
        width: s1,
        length,
        index,
        front: 1,
        rear: s0 / s1,
        labelAt: Math.max(16, s1 * 0.42),
        reach,
        pipes: true,
      });
      leaves.forEach((leaf) => (leaf.pivot.userData.swing = swing));
      deployables.push(...leaves);
      for (const dz of [-0.33, 0, 0.33]) seats((r) => [c * r, s * r], mid + dz * length, phi);
    }
    const area = phis.length * length * (s0 + s1);
    fins = {
      f0: from,
      f1: to,
      s0,
      s1,
      alpha,
      area,
      rejected: area * 2 * 0.88 * 5.670374e-8 * 500 ** 4,
    };
  };
  // Bow: bridge, bumper and docking seat. `half`, `top` and `bottom` bound the cargo behind it.
  const CABIN = 446,
    BUMPER = 474;
  let bridgeProfile = null,
    bowMark = 0;
  const bow = ({ half, top, bottom, seat = bottom, round = false, panoramic = true, sill }) => {
    const plan = panoramic
      ? [
          [-35, -15],
          [35, -15],
          [38, -8],
          [38, 9],
          [0, 22],
          [-38, 9],
          [-38, -8],
        ]
      : [
          [-34, -16],
          [34, -16],
          [34, 6],
          [0, 18],
          [-34, 6],
        ];
    const base = top + 1,
      windowBottom = base + 9,
      windowTop = windowBottom + 8,
      roof = windowTop + 3.4;
    const plain = [0.5, 0.5, 1, 0],
      lying = (y) => move(0, y, CABIN).multiply(new Matrix4().makeRotationX(-Math.PI / 2));
    for (const dz of [-7, 6]) box("frame", [0, top, CABIN + dz], [sill, 3.4, 3.6], T.frame);
    const flat = plan.map(([x, z]) => [x, -z]);
    for (const [a, b] of [
      [base, windowBottom],
      [windowTop, roof],
    ])
      at(lying(a), () => plate("skin", flat, [], b - a, T.skin, { chamfer: 0.35, tag: plain }));
    plan.forEach((a, i) => {
      const b = plan[(i + 1) % plan.length],
        out = [a[1] - b[1], 0, b[0] - a[0]].map((v) => -v),
        mid = [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2];
      const facing = K.dot(out, mid) < 0 ? out.map((v) => -v) : out;
      const glazed = panoramic || facing[2] > Math.abs(facing[0]) * 0.3;
      tile(
        glazed ? "glass" : "skin",
        [
          [a[0], windowBottom, CABIN + a[1]],
          [b[0], windowBottom, CABIN + b[1]],
          [b[0], windowTop, CABIN + b[1]],
          [a[0], windowTop, CABIN + a[1]],
        ],
        glazed ? T.frame : T.skin,
        facing,
        0,
      );
      box(
        "frame",
        [a[0], (windowBottom + windowTop) / 2, CABIN + a[1]],
        [1.6, windowTop - windowBottom, 1.6],
        T.frameDim,
      );
    });
    tube("frameFine", [0, roof, CABIN - 6], [0, roof + 14, CABIN - 6], 1, 5, T.frame);
    tube("frameFine", [0, roof + 9, CABIN - 6], [0, roof + 9, CABIN - 0.1], 0.9, 5, T.frame);
    at(move(0, roof + 9, CABIN - 6), () =>
      turn(
        "frame",
        [0.9, 0.6, 0.3, 0].map((a) => [6 * Math.sin(a), 6 * Math.cos(a)]),
        pick(12, 10, 8),
        { colour: T.frame, crease: 0.9 },
      ),
    );

    // Two walls and the ice stand apart, so a grain that breaks on the first is spent on the rest.
    const hw = half + 10,
      hi = windowBottom - 1,
      lo = bottom - 10,
      c = Math.min(hw, (hi - lo) / 2) * (round ? 0.82 : 0.45),
      n = pick(8, 8, 4);
    const outline = (inset) =>
      [
        [1, -1, -90],
        [1, 1, 0],
        [-1, 1, 90],
        [-1, -1, 180],
      ].flatMap(([sx, sy, from]) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const a = ((from + (i * 90) / n) * Math.PI) / 180,
            r = c - inset;
          return [sx * (hw - c) + r * Math.cos(a), (sy > 0 ? hi - c : lo + c) + r * Math.sin(a)];
        }),
      );
    for (const [bin, z, d, inset] of [
      ["quilt", 0, 2.4, 0],
      ["ice", 5, 6, 3.5],
      ["quilt", 20, 1.6, 0],
    ])
      at(move(0, 0, BUMPER + z), () => plate(bin, outline(inset), [], d, T.frame));
    at(move(0, 0, BUMPER + 19.2), () => plate("frame", outline(-0.5), [outline(2.2)], 3, T.frame));
    box("skinFine", [0, (hi + lo) / 2, BUMPER + 21.85], [2 * hw - 5, 1.3, 0.5], 0xb9bdbd);
    const inset = Math.max(8, c * (1 - Math.SQRT1_2) + 2.5);
    for (const [x, y] of [
      [hw - inset, lo + inset],
      [-hw + inset, lo + inset],
      [hw - inset, hi - inset],
      [-hw + inset, hi - inset],
      [0, lo + 4],
      [0, hi - 4],
    ])
      tube("frameFine", [x, y, BUMPER + 2.4], [x, y, BUMPER + 20], 1.2, 5, T.frame);

    // Docking seat for the landing craft, under the forward end of the cargo.
    at(move(0, seat, 424).multiply(new Matrix4().makeRotationX(Math.PI / 2)), () => {
      const m = pick(40, 40, 24);
      box("frame", [0, 0, 0.4], [30, 30, 3], T.frameDim);
      turn(
        "frame",
        [
          [16, 0.4],
          [16, 2.6],
          [14.4, 2.6],
          [14.4, 4.2],
          [13.4, 4.9],
          [12.4, 4.2],
          [12.4, 2.6],
        ],
        m,
        { colour: T.frame, crease: 0.4 },
      );
      turn(
        "void",
        [
          [12.4, 4.2],
          [11, 4.2],
        ],
        m,
        { colour: T.frame },
      );
      turn(
        "skin",
        [
          [11, 4],
          [11, 4.9],
          [0, 4.9],
        ],
        m,
        { colour: T.skin },
      );
    });
    bridgeProfile = {
      base,
      roof,
      deck: base,
      panoramic,
      horizontalCoverageDegrees: panoramic ? 360 : 70,
      eyeY: (windowBottom + windowTop) / 2,
      windowBottom,
      windowTop,
      windowFacets: plan.length,
      cargoRoof: top,
      sightlineClearance: windowBottom - top,
    };
    bowMark = (hi + lo) / 2;
    return { hw, hi, lo };
  };
  const markBow = (b, id, owner) => {
    const wall = [root.getObjectByName("bumper-walls")],
      right = [1, 0, 0],
      up = [0, 1, 0];
    b.project(id, wall, [0, bowMark + 3.1, BUMPER + 24], right, up, 15.5, 4.2, true);
    b.project(owner, wall, [0, bowMark - 3.1, BUMPER + 24], right, up, 7.2, 2.35, true);
  };
  const finish = (data) => {
    const seat = Math.max(...E.map((e) => Math.abs(e.x) + spineUmbra(e, e.shieldFront))),
      rearX = Math.max(...E.map((e) => Math.abs(e.x)));
    const [front, x] = data.jet;
    for (const side of [-1, 1]) {
      bar("frame", [side * rearX, 0, beamZ], [side * (seat + 4), 0, beamZ + 10], 6, 6, T.frameDim);
      box("frame", [side * (seat + 1), 0, beamZ + 10], [6, 9, 13], T.frameDim);
    }
    const jets = createAttitudeJets(
      root,
      tier,
      [
        [front, x],
        [beamZ + 10, seat + 4],
      ],
      data.kind === "habitat" ? "capsule" : "escort",
    );
    root.add(
      ...[
        K.mesh("jacket", kit.bellMetal, "cluster-nozzle-jackets", { part: 3 }),
        K.mesh("liner", kit.refractory, "cluster-nozzle-liners", { part: 3 }),
        K.mesh("skin", kit.armour, "shield-hull"),
        K.mesh("skinFine", kit.armour, "hull-small-plates", { fine: true, shadow: false }),
        K.mesh("frame", kit.frameMetal, "load-path"),
        K.mesh("frameFine", kit.frameMetal, "load-path-bracing", { fine: true }),
        K.mesh("tank", kit.tankAlloy, "lh2-tank", { part: 2 }),
        K.mesh("tankFine", kit.tankAlloy, "blanket-closures", {
          fine: true,
          shadow: false,
          part: 2,
        }),
        K.mesh("black", kit.dark, "reactor-shadow-shields", { part: 3 }),
        K.mesh("void", kit.dark, "recesses", { shadow: false }),
        K.mesh("glass", kit.glazing, "bridge-window-belt", { shadow: false }),
        K.mesh("glassFine", kit.glazing, "small-windows", {
          fine: true,
          shadow: false,
          omit: true,
        }),
        K.mesh("quilt", kit.quilt, "bumper-walls"),
        K.mesh("ice", kit.ice, "bumper-ice-layer"),
      ].filter(Boolean),
    );
    root.userData = {
      engineOutlets: E.map(({ x, y, radius, exit, depth, coreZ }) => ({
        x,
        y,
        radius,
        exit,
        depth,
        coreZ,
      })),
      joints: [],
      panels: 0,
      instances: 0,
      accessHatches: 1,
      serviceBays: 0,
      jets,
      deployables,
      bridgeProfile,
      spine: { shadowHalfAngle: 11.8, node, fins, ...data.spine },
      ...data.user,
      kind: data.kind,
    };
    updateWingDrives(root);
    root.updateMatrixWorld(true);
    return root;
  };
  return {
    K,
    T,
    E,
    root,
    node,
    beamZ,
    move,
    thrust,
    lattice,
    pipe,
    feed,
    tankOf,
    capsule,
    wings,
    bow,
    markBow,
    finish,
  };
}
var createSpineShip = (index, tier, kit) =>
  [createSupplyShip, createHabitatShip, createPlantShip][index - 2](tier, kit);

// ── TR-X03, supply: a blade ─────────────────────────────────────────────────
// Four reactors stand in a row, so the place where their four shadows overlap is narrow
// and tall. The whole ship is stacked upright inside it.
function createSupplyShip(tier, kit) {
  const Y = spineYard(2, tier, kit),
    { K, T, root, node, move } = Y;
  const { pick, tile, tube, bar, box, plate, strap, at } = K;
  const chords = [
      [10, 20],
      [-10, 20],
      [-10, -20],
      [10, -20],
    ],
    sides = [-1, 1];

  // 1. Deep narrow truss, leaves above and below, their shafts between its two planes.
  Y.thrust(chords);
  Y.lattice(chords, node, 94, 30, { r: 2.4 });
  // Coolant out through one line and back through the other, each with a riser to both leaves.
  for (const s of sides) {
    const z = s > 0 ? 58 : -66;
    Y.pipe(
      "frame",
      [
        [s * 3.4, 0, Y.beamZ],
        [s * 3.4, 0, z],
        [s * 3.4, 11, z],
      ],
      1.7,
    );
    Y.pipe(
      "frame",
      [
        [s * 3.4, 0, z],
        [s * 3.4, -11, z],
      ],
      1.7,
    );
    // Hydrogen: both tanks drain into one line, which runs aft along the truss.
    Y.pipe(
      "tank",
      [
        [0, -7, 99],
        [0, s * 47, 99],
        [0, s * 47, 104.5],
      ],
      2.4,
    );
  }
  Y.pipe(
    "tank",
    [
      [0, -7, 99],
      [0, -7, node - 20],
    ],
    2.4,
  );
  Y.feed([0, -7, node - 20]);
  Y.wings(
    [Math.PI / 2, -Math.PI / 2],
    38,
    -96,
    88,
    0.2,
    (p, z) => {
      for (const s of sides)
        bar("frame", [s * 10, p(20)[1], z], [s * 7, p(27)[1], z], 3, 7, T.frameDim);
    },
    { pad: 5, reach: 17 },
  );

  // 2. Two hydrogen tanks, one above the other. The beams run in the grooves between them.
  const R = 46,
    C = 47,
    t0 = 103,
    t1 = 273;
  for (const s of sides)
    at(move(0, s * C), () => Y.tankOf(Y.capsule(R, t0, t1), [t0 + 20.4, t1 - 20.4]));
  const lens = [];
  for (const [cy, from] of [
    [C, 0],
    [-C, Math.PI],
  ])
    for (let i = 0; i <= pick(14, 10, 6); i++) {
      const a = from + (i / pick(14, 10, 6)) * Math.PI;
      lens.push([(R + 0.5) * Math.cos(a), cy + (R + 0.5) * Math.sin(a)]);
    }
  for (const z of [144, 188, 232]) strap("frame", lens, z - 2.6, z + 2.6, 1.8, T.frame);
  for (const s of sides) {
    bar("frame", [s * 33, 0, 92], [s * 33, 0, 282], 8, 15, T.frame);
    // Saddles under the straps: cut to the curve of both tanks, they seat them on the beam.
    const edge = [26, 29, 32, 35, 38].map((x) => [s * x, C + 0.5 - Math.sqrt(R * R - x * x)]);
    for (const z of [144, 188, 232])
      at(move(0, 0, z - 3), () =>
        plate("frame", [...edge, ...edge.map(([x, y]) => [x, -y]).reverse()], [], 6, T.frame, {
          chamfer: 0.4,
        }),
      );
  }
  const eye = [
    [37, -11],
    [37, 11],
    [13, 54],
    [-13, 54],
    [-37, 11],
    [-37, -11],
    [-13, -54],
    [13, -54],
  ];
  at(move(0, 0, 90), () =>
    plate(
      "frame",
      eye,
      [
        [0, 0, 7.5],
        [0, 34, 8.5],
        [0, -34, 8.5],
        [20, 10.5, 6],
        [-20, 10.5, 6],
        [20, -10.5, 6],
        [-20, -10.5, 6],
      ].map(([x, y, r]) => K.circle(x, y, r, pick(14, 10, 8))),
      5,
      T.frame,
      { chamfer: 0.6 },
    ),
  );

  // 3. Rack: two bays, four tiers. Seven cassettes of forty 12 m containers; the upper
  // forward slot is empty and shows its rails.
  const BACK = 282,
    MID = 374,
    FRONT = 466,
    tiers = [-57, -19, 19, 57],
    levels = [-76, -38, 0, 38, 76];
  at(move(0, 0, BACK - 5), () =>
    plate(
      "frame",
      [
        [29, -72],
        [29, 72],
        [22, 79],
        [-22, 79],
        [-29, 72],
        [-29, -72],
        [-22, -79],
        [22, -79],
      ],
      tiers.flatMap((y) => sides.map((s) => K.circle(s * 13.5, y, 10.5, pick(16, 12, 8)))),
      5,
      T.frame,
      { chamfer: 0.6 },
    ),
  );
  for (const z of [MID, FRONT]) {
    for (const s of sides) bar("frame", [s * 26, -78, z], [s * 26, 78, z], 5, 5, T.frame);
    for (const y of levels) bar("frame", [-24, y, z], [24, y, z], 4, 3.4, T.frame);
  }
  for (const s of sides) {
    for (const y of levels) bar("frame", [s * 26, y, BACK], [s * 26, y, FRONT], 3.6, 4, T.frame);
    for (const [z0, z1] of [
      [BACK, MID],
      [MID, FRONT],
    ])
      for (const [a, b] of [
        [-76, 0],
        [0, 76],
        [0, -76],
        [76, 0],
      ])
        tube("frameFine", [s * 28.6, a, z0 + 2], [s * 28.6, b, z1 - 2], 0.55, 4, T.frame);
  }
  const greys = [0xc3c8c8, 0x8f999d, 0xdadbd5, 0xa7b0b3, 0xb3b09c, 0x7f898e, 0xcbcdc9],
    missionPayloads = [];
  for (const [k, y0] of tiers.entries())
    for (const [j, z0] of [BACK + 46, MID + 46].entries()) {
      for (const s of sides)
        bar(
          "frame",
          [s * 15, y0 - 16.6, z0 - 45.5],
          [s * 15, y0 - 16.6, z0 + 45.5],
          3,
          2.2,
          T.frameDim,
        );
      if (k === 3 && j === 1) continue;
      const y = y0 + 0.6;
      box("void", [0, y, z0], [42.4, 31.2, 77.6], T.frame);
      const tone = (n) =>
        new Color(greys[(n * 3 + k * 5 + j * 2) % 7]).multiplyScalar(
          0.94 + 0.05 * Math.sin(n * 2.4 + k),
        );
      for (let q = 0; q < 2; q++) {
        const za = z0 + (q ? 1.1 : -38.8),
          zb = za + 37.7;
        for (let n = 0; n < 4; n++) {
          const ya = y - 15.6 + n * 7.85,
            yb = ya + 7.6;
          for (const s of sides)
            tile(
              "skin",
              [
                [s * 21.7, ya, za],
                [s * 21.7, ya, zb],
                [s * 21.7, yb, zb],
                [s * 21.7, yb, za],
              ],
              tone(n + q * 4 + (s > 0 ? 9 : 0)),
              [s, 0, 0],
            );
        }
        for (let n = 0; n < 5; n++) {
          const xa = -21.3 + n * 8.6,
            xb = xa + 8.2;
          for (const s of sides)
            tile(
              "skin",
              [
                [xa, y + s * 15.9, za],
                [xb, y + s * 15.9, za],
                [xb, y + s * 15.9, zb],
                [xa, y + s * 15.9, zb],
              ],
              tone(n + q * 5 + 3),
              [0, s, 0],
            );
          for (let m = 0; m < 4; m++) {
            const ya = y - 15.6 + m * 7.85,
              s = q ? 1 : -1;
            tile(
              "skin",
              [
                [xa, ya, z0 + s * 39.1],
                [xb, ya, z0 + s * 39.1],
                [xb, ya + 7.6, z0 + s * 39.1],
                [xa, ya + 7.6, z0 + s * 39.1],
              ],
              tone(n * 3 + m),
              [0, 0, s],
            );
          }
        }
      }
      missionPayloads.push({
        role: "spares-cassettes",
        position: [0, y, z0],
        size: [44, 32, 80],
        slot: missionPayloads.length,
      });
    }

  // 4. Bow, seated on the rack.
  const nose = Y.bow({ half: 27, top: 77.3, bottom: -77.3, panoramic: false, sill: 53 });
  for (const z of [412, 436]) bar("frame", [-26, -76, z], [26, -76, z], 4, 3.4, T.frame);
  for (const s of sides) {
    for (const y of [76, -76])
      tube(
        "frame",
        [s * 26, y, FRONT],
        [s * nose.hw * 0.6, y > 0 ? nose.hi - 14 : nose.lo + 14, 475],
        1.6,
        pick(6, 5, 4),
        T.frameDim,
      );
    box("frame", [s * 29, 0, 446], [5, 9, 11], T.frameDim);
  }
  Y.finish({
    jet: [446, 31],
    kind: "migration",
    spine: { payload: [BACK, FRONT], tank: { kind: "twin", t0, t1, r: R, offset: C }, bow: 500 },
    user: {
      payloadRole: "spares-cassettes",
      missionPayloads,
      serviceBays: 8,
      payloadFrames: [
        {
          position: [0, levels[0], (BACK + FRONT) / 2],
          rotation: [0, 0, 0, 1],
          size: [50, FRONT - BACK],
          footprint: [],
        },
      ],
    },
  });
  const b = markingBatch(root, tier, 110),
    tank = [root.getObjectByName("lh2-tank")];
  for (const s of sides) {
    const along = [0, 0, -s],
      up = [0, 1, 0];
    b.project("TR-X03", tank, [s * 60, C + 3, 210], along, up, 26, 7, true);
    b.project("TERRAFORMING_PROJECT", tank, [s * 60, C - 4, 210], along, up, 22.6, 2.4, true);
    b.project("SUPPLY / SERVICE", tank, [s * 60, -C, 210], along, up, 17, 2.2, true);
  }
  Y.markBow(b, "TR-X03", "F3108");
  b.finish();
  return root;
}

// ── TR-X02, habitats: a round cage ──────────────────────────────────────────
// The tank widens exactly as fast as the shadow does, until it is as wide as the cage it
// pushes. Inside, both habitats hang at their true size: thin stays run from the two
// lifting collars of each module to the hoops, the way the ring ship carries its hub.
// The two side faces have no diagonals, so a module can leave sideways.
function createHabitatShip(tier, kit) {
  const Y = spineYard(3, tier, kit),
    { K, T, root, node, move } = Y;
  const { pick, sheet, turn, tube, bar, box, plate, at, pane } = K;
  const M = 1 / 0.2625,
    sides = [-1, 1],
    deg = Math.PI / 180,
    CAGE = 48;
  const posts = [30, 90, 150, 210, 270, 330],
    polar = (a, r) => [r * Math.cos(a * deg), r * Math.sin(a * deg)];
  const chords = [90, 210, 330].map((a) => polar(a, 11));

  // 1. Spine and tank. Radius = shadow radius less 6 units, then the width of the cage.
  Y.thrust(chords);
  Y.lattice(chords, node, -226, 26, { r: 2.2 });
  Y.pipe(
    "tank",
    [
      [0, -3, -225],
      [0, -3, node - 16],
    ],
    2.2,
  );
  Y.feed([0, -3, node - 16], -7.6);
  const cone = (z) => SPINE_K * z + 52.4,
    WIDE = 46,
    knee = (WIDE - 52.4) / SPINE_K,
    t1 = 114;
  const profile = [
    [0, -228, T.head],
    [4.4, -226.6, T.head],
    [cone(-218), -218],
    [cone(-150), -150],
    [cone(-84), -84],
    [WIDE, knee],
    [WIDE, t1 - 20.2],
  ];
  for (let i = 1, n = pick(5, 4, 3); i <= n; i++) {
    const a = (i / n) * (Math.PI / 2);
    profile.push([i === n ? 0 : WIDE * Math.cos(a), t1 - 20.2 * (1 - Math.sin(a)), T.head]);
  }
  Y.tankOf(profile, [-212, -150, -90, knee, 32, t1 - 21]);
  // Six stringers on the flank carry the thrust from the spine to the posts of the cage.
  for (const a of posts) {
    const up = [...polar(a, 1), 0],
      p = (r, z) => [...polar(a, r), z];
    tube("frame", p(11, -240), p(cone(-212) + 1.6, -212), 1.8, pick(6, 5, 4), T.frame);
    bar("frame", p(cone(-212) + 1.4, -212), p(WIDE + 1.4, knee), 3, 3.4, T.frame, { up });
    bar("frame", p(WIDE + 1.4, knee - 0.6), p(WIDE + 1.4, 122), 3, 3.4, T.frame, { up });
  }
  // Coolant follows the upper and lower stringers over the tank and enters the root of each
  // leaf: out along one side of the stringer, back along the other.
  for (const s of sides) {
    Y.pipe(
      "frame",
      [
        [s * 2.6, 2, Y.beamZ],
        [s * 2.6, 2, -238],
      ],
      1.6,
    );
    for (const v of sides) {
      const over = (r, z) => [s * 3.5, v * Math.sqrt((r + 1.9) ** 2 - 3.5 ** 2), z];
      Y.pipe(
        "frame",
        [
          [s * 2.6, 2, -238],
          over(cone(-212), -212),
          over(WIDE, knee),
          over(WIDE, 112),
          [s * 3.5, v * 55, 118],
          [s * 3.5, v * 55, 162],
        ],
        1.4,
      );
    }
  }
  // Inlet block on the end of each root: both pipes are seen to meet the leaf.
  for (const v of sides) box("frame", [0, v * 55.4, 156.6], [13.6, 6.4, 3.6], T.frame);

  // 2. Cage: six posts, seven hoops, diagonals on four faces. The side segments of the
  // hoops at the collars are gates.
  const berths = [
      ["HAB-04", 210],
      ["HAB-03", 376],
    ],
    reach = 8 * M;
  const hoops = [124, 210 - reach, 210 + reach, 293, 376 - reach, 376 + reach, 462],
    n = pick(40, 28, 18);
  for (const [k, z] of hoops.entries()) {
    const ring = [
      [CAGE - 3, z - 3],
      [CAGE + 3, z - 3],
      [CAGE + 3, z + 3],
      [CAGE - 3, z + 3],
      [CAGE - 3, z - 3],
    ];
    if (![1, 2, 4, 5].includes(k)) {
      turn("frame", ring, n, { colour: T.frame });
      continue;
    }
    for (const from of [33, 213])
      turn("frame", ring, Math.round(n * 0.32), {
        from: from * deg,
        arc: 114 * deg,
        colour: T.frame,
      });
    for (const from of [-31, 149]) {
      turn(
        "frame",
        ring.map(([r, w]) => [CAGE + (r - CAGE) * 0.62, z + (w - z) * 0.7]),
        Math.round(n * 0.18),
        { from: from * deg, arc: 62 * deg, colour: T.frameDark },
      );
      for (const a of [from - 1, from + 63])
        box(
          "frame",
          [...polar(a, CAGE), z],
          [7, 7, 8],
          T.frame,
          new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a * deg),
        );
    }
  }
  for (const [k, a] of posts.entries()) {
    tube("frame", [...polar(a, CAGE), 120], [...polar(a, CAGE), 466], 2.7, pick(10, 8, 6), T.frame);
    if (k === 5 || k === 2) continue;
    for (let j = 0; j < 6; j++) {
      const f = (j + k) % 2,
        b = posts[k + 1];
      tube(
        "frame",
        [...polar(f ? a : b, CAGE), hoops[j] + 3],
        [...polar(f ? b : a, CAGE), hoops[j + 1] - 3],
        1.1,
        pick(6, 5, 4),
        T.frameDim,
      );
    }
  }

  // 3. The habitats, as they stand on planet 4: 8 m wide, 24 m long, dry water jackets on.
  const R = 4 * M,
    L = 12 * M,
    segs = pick(32, 24, 16),
    missionPayloads = [];
  for (const [id, zc] of berths) {
    at(move(0, 0, zc), () => {
      turn(
        "frame",
        [
          [0, -L],
          [R, -L],
          [R, L],
          [0, L],
        ],
        segs,
        { colour: T.frameDim },
      );
      const cells = pick(24, 24, 12);
      for (const [a, b] of [
        [-11.75, -8.3],
        [-7.7, 7.7],
        [8.3, 11.75],
      ]) {
        const rows = Math.max(1, Math.round(((b - a) / 1.04) * (cells / 24)));
        sheet(
          "skin",
          (u, v) => {
            const t = u * Math.PI * 2;
            return [(R + 1) * Math.cos(t), (R + 1) * Math.sin(t), MathUtils.lerp(a, b, v) * M];
          },
          cells,
          rows,
          {
            colour: (u, v) =>
              new Color(0xf2efe6).multiplyScalar(
                0.965 + 0.035 * Math.sin(Math.floor(u * 24) * 2.4 + Math.floor(v * 24) * 1.7),
              ),
            out: (p) => [p[0], p[1], 0],
            type: 0,
            thickness: 1,
            edges: "vV",
            finish: 0.78,
          },
        );
        // Stitch lines of the jacket, one metre apart.
        if (tier === "low") continue;
        for (let j = 1; j < rows; j++) {
          const z = MathUtils.lerp(a, b, j / rows) * M;
          turn(
            "skinFine",
            [
              [R + 1.08, z - 0.14],
              [R + 1.08, z + 0.14],
            ],
            cells,
            { colour: 0x9a9d99 },
          );
        }
        for (let i = 0; i < 24; i++)
          turn(
            "skinFine",
            [
              [R + 1.08, a * M],
              [R + 1.08, b * M],
            ],
            1,
            { from: (i / 24) * Math.PI * 2 - 0.009, arc: 0.018, colour: 0x9a9d99 },
          );
      }
      for (const s of sides) {
        turn(
          "frame",
          [
            [R, s * reach - 1.2],
            [R + 2.4, s * reach - 1.2],
            [R + 2.4, s * reach + 1.2],
            [R, s * reach + 1.2],
          ],
          segs,
          { colour: T.frameDark },
        );
        box("void", [0, 0, s * (L + 0.5)], [4.5 * M, 5 * M, 1.4], T.frame);
        box("frame", [0, -0.2 * M, s * (L + 0.9)], [3 * M, 3.8 * M, 1.6], T.frameDim);
        for (const a of posts)
          for (const d of [-52, 52])
            tube(
              "frameFine",
              [...polar(a + d, R + 2), s * reach],
              [...polar(a + Math.sign(d) * 3, CAGE - 2.6), s * reach],
              0.75,
              pick(4, 3, 3),
              T.frame,
            );
      }
      box("void", [0, R + 1.2, 0], [7 * M, 0.8 * M, 16 * M], T.frame);
      for (const dz of [-5, 0, 5]) {
        pane(
          "frame",
          [R + 0.9, 1 * M, dz * M],
          [1, 0.2, 0],
          [0, 1, 0],
          2.7 * M,
          2.5 * M,
          T.frameDark,
          0.25,
        );
        pane(
          "glass",
          [R + 0.9, 1 * M, dz * M],
          [1, 0.2, 0],
          [0, 1, 0],
          2 * M,
          1.9 * M,
          T.frame,
          0.5,
        );
      }
    });
    fitCargoStencil(
      root,
      id,
      sides.map((s) => [s * (CAGE * Math.cos(30 * deg) + 2.75), -24, zc, s, 34]),
    );
    missionPayloads.push({
      role: "pressure-modules",
      position: [0, 0, zc],
      size: [R * 2, R * 2, L * 2],
    });
    // The piles that will hold the module off the ice travel under it.
    for (const x of [-13.5, -4.5, 4.5, 13.5]) {
      tube("frame", [x, -35, zc - 27], [x, -35, zc + 15], 1.7, pick(8, 6, 5), T.frameDim, {
        caps: true,
      });
      box("frame", [x, -35, zc + 21], [6.4, 6.4, 13], T.head);
    }
    for (const dz of [-20, 10])
      bar("frame", [-40, -28, zc + dz], [40, -28, zc + dz], 3, 3, T.frameDim);
    for (const dz of [-20, 10])
      bar("frame", [-15.8, -36.9, zc + dz], [15.8, -36.9, zc + dz], 3, 2, T.frameDim);
    for (const dz of [-20, 10])
      for (const x of [-9, 9])
        bar("frame", [x, -28, zc + dz], [x, -36, zc + dz], 2, 2, T.frameDim, { up: [0, 0, 1] });
  }

  // 4. Leaves on the upper and lower posts.
  Y.wings([Math.PI / 2, -Math.PI / 2], 80, 124, 408, 0.27, (p, z) =>
    bar("frame", [...p(CAGE + 2), z], [...p(56), z], 9, 9, T.frameDim, { up: [0, 0, 1] }),
  );

  // 5. Bow. The bridge stands on two trestles over the forward end of the cage.
  const nose = Y.bow({ half: 49, top: 66, bottom: -66, seat: -53, round: true, sill: 42 });
  const saddle = [
    [21, 66],
    [-21, 66],
    [-31, 40],
    [-24, 43.5],
    [-12, 48.5],
    [0, 50],
    [12, 48.5],
    [24, 43.5],
    [31, 40],
  ];
  for (const z of [437, 450])
    at(move(0, 0, z), () =>
      plate(
        "frame",
        saddle,
        [
          K.circle(0, 58, 4.6, pick(14, 10, 8)),
          ...sides.map((s) => K.circle(s * 14.5, 56.5, 4, pick(14, 10, 8))),
        ],
        4,
        T.frame,
        { chamfer: 0.5 },
      ),
    );
  for (const s of sides) {
    for (const a of [55, -55])
      tube(
        "frame",
        [...polar(s > 0 ? a : 180 - a, CAGE), 463],
        [s * nose.hw * 0.6, a > 0 ? nose.hi - 14 : nose.lo + 14, 475],
        1.6,
        pick(6, 5, 4),
        T.frameDim,
      );
    box("frame", [s * 49.2, 0, 446], [8, 9, 11], T.frameDim);
    bar("frame", [s * 49, 0, 451], [s * 48, 0, 461], 5, 7, T.frameDim);
  }
  // The docking seat hangs from the lowest post of the cage.
  for (const z of [412, 436]) bar("frame", [-14, -51, z], [14, -51, z], 4, 3.4, T.frame);
  Y.finish({
    jet: [446, 53],
    kind: "habitat",
    spine: {
      payload: [124, 462],
      tank: { kind: "cone", t0: -228, t1, rRear: cone(-218), rFront: WIDE },
      bow: 500,
    },
    user: {
      payloadRole: "pressure-modules",
      missionPayloads,
      payloadFrames: [
        { position: [0, -CAGE, 293], rotation: [0, 0, 0, 1], size: [80, 338], footprint: [] },
      ],
    },
  });
  const b = markingBatch(root, tier, 110),
    tank = [root.getObjectByName("lh2-tank")];
  for (const s of sides) {
    const along = [0, 0, -s],
      up = [0, 1, 0];
    b.project("TR-X02", tank, [s * 60, 3, 62], along, up, 26, 7, true);
    b.project("TERRAFORMING_PROJECT", tank, [s * 60, -4, 62], along, up, 22.6, 2.4, true);
  }
  Y.markBow(b, "TR-X02", "F2406");
  b.finish();
  return root;
}

// ── TR-X01, plant: a box and a cross ────────────────────────────────────────
// Four reactors in a square leave a square shadow. Its corners hold the frame of the
// lander that will work on planet 4, carried at its true size with both plants on deck.
// The frame is open below, so the lander can drop straight out. Ahead of it the ship
// narrows to a waist and four pairs of leaves fill the diagonals.
function createPlantShip(tier, kit) {
  const Y = spineYard(4, tier, kit),
    { K, T, root, node, move } = Y;
  const { pick, turn, tube, bar, box, plate, at, pane } = K;
  const M = 1 / 0.2711,
    sides = [-1, 1],
    corners = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
  const chords = corners.map(([x, y]) => [x * 9, y * 9]);

  // 1. Square truss and tank.
  Y.thrust(chords);
  Y.lattice(chords, node, -126, 26, { r: 2.2 });
  const R = 44,
    t0 = -122,
    t1 = 74;
  Y.tankOf(Y.capsule(R, t0, t1), [t0 + 19.5, -40, 0, t1 - 19.5]);
  Y.pipe(
    "tank",
    [
      [0, -4, t0 + 1.5],
      [0, -4, node - 16],
    ],
    2.2,
  );
  Y.feed([0, -4, node - 16]);
  const k = Math.SQRT1_2;
  for (const [x, y] of corners) {
    // Thrust goes round the tank: out behind its dome, then along it to the bay.
    const p = (r, z) => [x * r * k, y * r * k, z],
      shoulder = t0 + 9;
    Y.pipe(
      "frame",
      [[x * 9, y * 9, -128], p(R + 2.4, shoulder), p(R + 2.4, 34), [x * 77, y * 51, 90]],
      2.6,
      T.frame,
    );
  }

  // 2. Lander bay: two gates open below and one closed bulkhead, tied by four rails. The
  // engines of the lander stand outboard of its deck and pass between the lower rails.
  const z0 = 88,
    z1 = 272,
    mid = (z0 + z1) / 2,
    W = 82,
    top = 55,
    foot = -57;
  const holes = (list) => list.map(([x, y, r]) => K.circle(x, y, r, pick(14, 10, 8)));
  const gate = [
    [-W, foot],
    [-W, top - 14],
    [-W + 14, top],
    [W - 14, top],
    [W, top - 14],
    [W, foot],
    [W - 7.5, foot],
    [W - 7.5, top - 30],
    [W - 26, top - 7],
    [-W + 26, top - 7],
    [-W + 7.5, top - 30],
    [-W + 7.5, foot],
  ];
  for (const z of [z0, mid])
    at(move(0, 0, z - 3), () =>
      plate(
        "frame",
        gate,
        holes(
          sides.flatMap((s) => [
            [s * (W - 11.5), top - 13.5, 5],
            [s * (W - 3.8), 2, 2.4],
            [s * (W - 3.8), -18, 2.4],
            [s * (W - 3.8), -38, 2.4],
          ]),
        ),
        6,
        T.frame,
        { chamfer: 0.6 },
      ),
    );
  const octagon = [
    [-W, foot + 14],
    [-W, top - 14],
    [-W + 14, top],
    [W - 14, top],
    [W, top - 14],
    [W, foot + 14],
    [W - 14, foot],
    [-W + 14, foot],
  ];
  at(move(0, -0, z1 - 3), () =>
    plate(
      "frame",
      octagon,
      holes([
        ...sides.flatMap((s) => [
          [s * (W - 20), 30, 13],
          [s * (W - 20), -32, 13],
          [s * (W - 18), -1, 11],
        ]),
        [0, 38, 11],
        [0, -40, 11],
        [0, 0, 17],
      ]),
      6,
      T.frame,
      { chamfer: 0.6 },
    ),
  );
  for (const s of sides) {
    bar("frame", [s * (W - 5), top - 5, z0], [s * (W - 5), top - 5, z1], 7, 7, T.frame);
    bar("frame", [s * (W - 3.7), foot + 3.5, z0], [s * (W - 3.7), foot + 3.5, z1], 6, 7, T.frame);
    for (const [a, b] of [
      [z0, mid],
      [mid, z1],
    ]) {
      tube(
        "frameFine",
        [s * (W - 1), foot + 6, a + 3],
        [s * (W - 1), top - 9, b - 3],
        0.65,
        4,
        T.frame,
      );
      tube(
        "frameFine",
        [s * (W - 1), top - 9, a + 3],
        [s * (W - 1), foot + 6, b - 3],
        0.65,
        4,
        T.frame,
      );
    }
  }

  // Coolant on its long way forward: reactors, truss, over the tank beside the upper
  // members, under the rails of the bay, and through the bulkhead to the waist.
  for (const s of sides)
    Y.pipe(
      "frame",
      [
        [s * Math.max(...Y.E.map((e) => Math.abs(e.x))), 2, Y.beamZ],
        [s * 2.8, 2, Y.beamZ + 26],
        [s * 2.8, 2, -131],
        [s * 37.6, 27.3, t0 + 9],
        [s * 37.6, 27.3, 34],
        [s * (W - 7.5), top - 10.2, z0],
        [s * (W - 7.5), top - 10.2, z1 + 5],
        [s * 9, 0, z1 + 5],
        [s * 9, 0, 380],
      ],
      1.6,
    );

  // 3. The lander, in metres of the ground scene. It is CRADLE as it comes down in terraform
  // (buildCradle in the units script, cargoSlots in the installation): the same deck, cranes,
  // outboard engines, cargo and PORTER under the deck. Only its legs are swung up beside the
  // deck, and the bay is as wide as its engines need. It is an object of its own: over planet 4
  // the ship lets it go (createCradleExhaust, placeReleasedCradle).
  const missionPayloads = [],
    berth = mid - 7,
    metre = new Matrix4().makeScale(M, M, M),
    CARGO = { hab: [0, 10], rec: [0, 10], tank: [9.6, 10] },
    BARE = 0xa9a498,
    OLIVE = 0x8d8c76;
  const cradle = formKit(tier);
  cradle.at(move(0, foot + 1.5, berth).multiply(metre), () => {
    const { turn, tube, bar, box, plate, at, pane } = cradle;
    const put = (x, y, z, w, h, d, colour, bin = "frame") =>
      box(bin, [x, y, z], [w, h, d], colour, null, bin === "skin" ? [0.5, 0.5, 1, 0] : null);
    const stand = (x, y, z) => move(x, y, z).multiply(new Matrix4().makeRotationX(-Math.PI / 2));
    const chamfered = (w, d, c) => [
      [-w + c, -d],
      [w - c, -d],
      [w, -d + c],
      [w, d - c],
      [w - c, d],
      [-w + c, d],
      [-w, d - c],
      [-w, -d + c],
    ];
    const round = pick(14, 10, 8);
    // Deck, tie-down tracks, keels with their lightening holes, cross beams.
    at(stand(0, 6.36, 0), () =>
      plate("skin", chamfered(15.35, 22.15, 1.4), [], 0.4, BARE, { chamfer: 0.12 }),
    );
    for (const x of [-11, -5.5, 0, 5.5, 11])
      pane("void", [x, 6.76, 0], [0, 1, 0], [0, 0, 1], 0.36, 38.4, T.frame, 0.03);
    for (const s of sides)
      pane("void", [0, 6.76, s * 19.2], [0, 1, 0], [0, 0, 1], 27.6, 0.36, T.frame, 0.03);
    for (const s of sides) {
      put(s * 12.54, 5.7, 0, 3.4, 1.4, 27, BARE, "skin");
      for (const e of sides) put(s * 12.54, 5.4, e * 17.85, 3.4, 2, 8.7, BARE, "skin");
      for (const z of [-7.6, -2.55, 2.55, 7.6])
        pane("void", [s * 14.24, 5.76, z], [s, 0, 0], [0, 1, 0], 3.9, 0.62, T.frame, 0.03);
    }
    for (const z of [-19.6, -9.8, 0, 9.8, 19.6]) put(0, 6.22, z, 21.6, 0.36, 0.7, BARE, "skin");
    for (const x of sides)
      for (const z of sides) {
        // Nacelle and engine at the end of a forked arm.
        at(stand(x * 18, 3.06, z * 23), () =>
          plate("skin", chamfered(1.75, 1.75, 0.55), [], 4.88, T.skin, {
            chamfer: 0.42,
            tag: [0.5, 0.5, 1, 0],
          }),
        );
        at(stand(x * 18, 5.5, z * 23), () =>
          plate("frame", chamfered(1.8, 1.8, 0.56), [], 0.36, T.frameDim),
        );
        for (const o of [-0.62, 0, 0.62])
          pane("void", [x * 18, 7.94, z * 23 + o], [0, 1, 0], [0, 0, 1], 1.7, 0.26, T.frame, 0.02);
        at(stand(x * 18, 0, z * 23), () => {
          turn(
            "jacket",
            [
              [1.4, 0.78, 0x6d6a66],
              [1.47, 0.78, 0x6d6a66],
              [1.4, 1.15, 0x7d7874],
              [1.08, 1.95, 0x898381],
              [0.6, 2.8, 0x9c978e],
            ],
            pick(20, 14, 10),
          );
          turn(
            "liner",
            [
              [0.4, 2.7, 0x47413d],
              [1.01, 1.9, 0x665c53],
              [1.4, 0.78, 0x83756c],
            ],
            pick(20, 14, 10),
          );
          turn(
            "frame",
            [
              [0.5, 2.7],
              [1.42, 2.7],
              [1.6, 3.08],
              [0.5, 3.08],
            ],
            round,
            { colour: T.frameDark },
          );
        });
        bar("skin", [x * 12.94, 6.05, z * 19], [x * 17, 5.95, z * 21.7], 1.2, 0.6, BARE);
        bar("skin", [x * 13.04, 4.75, z * 18.6], [x * 17, 4.4, z * 21.7], 1.2, 0.5, BARE);
        // Leg: the piston is drawn in and the leg stands on its hinge beside the deck.
        const hinge = [x * 14.6, 5.35, z * 18],
          crown = [x * 17.5, 11.6, z * 18];
        bar("skin", hinge, crown, 1.1, 0.9, BARE, { up: [0, 0, 1], taper: 0.75 });
        tube(
          "frame",
          [hinge[0], hinge[1], z * 18 - 0.95],
          [hinge[0], hinge[1], z * 18 + 0.95],
          0.5,
          round,
          T.frameDark,
          { caps: true },
        );
        at(move(...crown).multiply(new Matrix4().makeRotationX(-Math.PI / 2)), () =>
          turn(
            "skin",
            [
              [0, -0.45],
              [0.7, -0.35],
              [1.4, 0],
              [2.13, 0.12],
              [2.08, 0.3],
              [0, 0.36],
            ],
            pick(24, 16, 10),
            { colour: BARE },
          ),
        );
      }
    // An A-frame at each end, the header between them, winch and hook at rest in the middle.
    for (const s of sides) {
      const z = s * 21.1;
      for (const e of sides) {
        bar("skin", [e * 4.6, 6.6, z], [e * 0.62, 26.4, z], 1.7, 1.25, BARE, {
          up: [1, 0, 0],
          taper: 0.62,
        });
        put(e * 4.6, 6.9, z, 2.1, 0.4, 2, BARE, "skin");
      }
      put(0, 14.2, z, 6.4, 0.7, 0.62, BARE, "skin");
      put(0, 26.8, z, 2.3, 1.7, 1.5, BARE, "skin");
    }
    put(0, 27.1, 0, 1.4, 1.2, 43.4, BARE, "skin");
    for (const e of sides)
      pane("void", [e * 0.7, 27.42, 0], [e, 0, 0], [0, 1, 0], 37.6, 0.24, T.frame, 0.03);
    put(0, 26.38, 0, 2.5, 1.9, 2.9, T.frameDark);
    put(0, 25.48, 0, 10.5, 0.98, 1.42, BARE, "skin");
    put(0, 25, 0, 1.7, 0.8, 1.8, T.skin, "skin");

    // HAB-01 and HAB-02 side by side, REC-01 and H2O-01 aft of them.
    const girth = pick(32, 22, 14);
    for (const x of CARGO.hab) {
      at(move(x, 10.9, -7), () => {
        turn(
          "skin",
          [
            [4.12, -11.5],
            [4.12, 11.5],
          ],
          girth,
          { colour: T.skin },
        );
        for (const s of sides)
          turn(
            "skin",
            s > 0
              ? [
                  [4.12, 11.5],
                  [0, 11.5],
                ]
              : [
                  [0, -11.5],
                  [4.12, -11.5],
                ],
            girth,
            { colour: OLIVE },
          );
        for (const z of [-7.75, 7.75])
          turn(
            "void",
            [
              [4.12, z - 0.3],
              [4.2, z - 0.3],
              [4.2, z + 0.3],
              [4.12, z + 0.3],
            ],
            girth,
            { colour: T.frame },
          );
        for (const s of sides) {
          pane("void", [0, -0.4, s * 11.5], [0, 0, s], [0, 1, 0], 3.4, 5, T.frame, 0.06);
          pane("skin", [0, -0.6, s * 11.5], [0, 0, s], [0, 1, 0], 2.4, 3.9, OLIVE, 0.12);
          for (const z of [-4.9, 0, 4.9])
            pane("glass", [s * 3.95, 1.1, z], [s, 0.28, 0], [0, 0, 1], 2, 1.9, T.frame, 0.12);
        }
        put(0, 4.18, 0, 6.6, 0.46, 15, T.frame, "void");
      });
      for (const z of [-15, 1]) put(x, 6.9, z, 5.4, 0.5, 1.2, T.frameDark);
    }
    const [recX, recZ] = CARGO.rec;
    put(recX, 6.98, recZ, 7.6, 0.44, 4.8, T.frameDark);
    put(recX, 9.16, recZ, 9, 4, 6, OLIVE, "skin");
    put(recX, 12.2, recZ, 8.2, 2.4, 5.2, T.frame, "void");
    for (let i = 0; i < 6; i++) put(recX, 11.16 + i * 0.5, recZ, 9, 0.18, 6, OLIVE, "skin");
    tube("void", [recX - 4.2, 9.16, recZ], [recX - 4.95, 9.16, recZ], 1.3, round, T.frame, {
      caps: true,
    });
    const [tankX, tankZ] = CARGO.tank;
    at(stand(tankX, 6.76, tankZ), () =>
      turn(
        "skin",
        [
          [3, 0],
          [3, 10.1],
          [0, 10.1],
        ],
        pick(24, 18, 12),
        { colour: OLIVE },
      ),
    );
    pane("glass", [tankX, 11.8, tankZ - 3], [0, 0, -1], [0, 1, 0], 0.4, 6, T.frame, 0.08);

    // PORTER, hung on four lines that end on its girders, cab aft.
    for (const x of sides) {
      put(x * 5.5, 4.24, -6.9, 1.1, 1.42, 26.4, BARE, "skin");
      for (const z of [-12, -2])
        pane("void", [x * 6.05, 4.24, z], [x, 0, 0], [0, 1, 0], 5, 0.6, T.frame, 0.03);
      for (const z of [-19.8, 5.8])
        tube("frameFine", [x * 5.5, 4.93, z], [x * 5.5, 6.4, z], 0.06, 4, T.frameDark);
      for (const z of [-17, -10.33, -3.67, 3]) {
        bar("skin", [x * 5.5, 4.6, z], [x * 9.3, 5.72, z], 0.9, 0.36, BARE);
        tube("frame", [x * 7.9, 2.82, z], [x * 8.6, 2.82, z], 0.6, round, T.frameDark, {
          caps: true,
        });
        at(move(x * 9.3, 2.82, z).multiply(new Matrix4().makeRotationY(Math.PI / 2)), () => {
          turn(
            "frame",
            [
              [1.75, -0.8],
              [2.45, -0.85],
              [2.66, -0.6],
              [2.66, 0.6],
              [2.45, 0.85],
              [1.75, 0.8],
            ],
            pick(20, 14, 10),
            { colour: 0x8d8577 },
          );
          for (const s of sides)
            turn(
              "frame",
              s > 0
                ? [
                    [1.75, 0.62],
                    [0, 0.5],
                  ]
                : [
                    [0, -0.5],
                    [1.75, -0.62],
                  ],
              pick(20, 14, 10),
              { colour: T.frameDark },
            );
        });
      }
    }
    for (const z of [-19.4, 5.6]) put(0, 4.24, z, 10.6, 1, 1.1, BARE, "skin");
    put(0, 3.3, 8.4, 10.6, 2.9, 4.2, T.skin, "skin");
    pane("glass", [0, 3.9, 10.5], [0, 0, 1], [0, 1, 0], 9.6, 0.6, T.frame, 0.05);
  });
  // Clamps: four arms from the lower rails hold the edge of the deck until it is let down.
  for (const s of sides)
    for (const z of [berth - 50, berth + 50]) {
      box("frame", [s * (W - 4), foot + 14, z], [6.4, 18, 10], T.frame);
      bar("frame", [s * (W - 4), foot + 22, z], [s * 57.2, foot + 24, z], 9, 5, T.frame);
    }
  missionPayloads.push({
    role: "settlement-equipment",
    position: [0, -4, berth],
    size: [146, 104, 183],
  });

  const lander = new Group();
  lander.name = "cradle-aboard";
  lander.add(
    ...[
      cradle.mesh("jacket", kit.bellMetal, "cradle-nozzles"),
      cradle.mesh("liner", kit.refractory, "cradle-nozzle-liners"),
      cradle.mesh("skin", kit.armour, "cradle-panels"),
      cradle.mesh("frame", kit.frameMetal, "cradle-frame"),
      cradle.mesh("frameFine", kit.frameMetal, "cradle-crane-cables", { fine: true }),
      cradle.mesh("void", kit.dark, "cradle-recesses", { shadow: false }),
      cradle.mesh("glass", kit.glazing, "cradle-level-window", { shadow: false }),
    ].filter(Boolean),
  );
  root.add(lander);
  const deckY = foot + 1.5 + 6.76 * M,
    plant = [berth + 10 * M, berth + 10 * M];
  fitCargoStencil(lander, "REC-01", [
    [0, deckY + 2.4 * M, plant[0] + 3.03 * M, 3, 11],
    [-4.53 * M, deckY + 2.4 * M, plant[0] - 7.2, -1, 7],
  ]);
  fitCargoStencil(
    lander,
    "H2O-01",
    sides.map((s) => [(9.6 + s * 3.05) * M, deckY + 6.4 * M, plant[1], s, 9]),
  );
  missionPayloads.push(
    { role: "settlement-equipment", position: [0, deckY + 13, plant[0]], size: [33, 25, 22] },
    { role: "settlement-equipment", position: [9.6 * M, deckY + 21, plant[1]], size: [22, 37, 22] },
  );

  for (const [i, x] of [0, 10].entries())
    fitCargoStencil(lander, `HAB-0${i + 1}`, [
      [x * M, deckY + 6.5 * M, berth - 18.62 * M, -3, 7],
      [x * M, deckY + 6.5 * M, berth + 4.62 * M, 3, 7],
    ]);

  // 4. Waist: a slim truss round the crew's way to the bay, and the leaves on its edges.
  const S = 13,
    waist = [274, 412],
    posts = corners.map(([x, y]) => [x * S, y * S]);
  Y.lattice(posts, waist[0], waist[1], 34, { r: 2.6, web: 1.1 });
  turn(
    "skin",
    [
      [6.4, 262],
      [6.4, waist[1] + 1],
    ],
    pick(16, 12, 8),
    { colour: T.skin },
  );
  // The crew's tube is held in the middle of the bulkhead by a collar.
  turn(
    "frame",
    [
      [6.4, 262],
      [8.6, 262],
      [8.6, 270],
      [17.6, 270],
      [17.6, 273],
      [6.4, 273],
    ],
    pick(16, 12, 8),
    { colour: T.frame },
  );
  turn(
    "glass",
    [
      [0, 263],
      [6.4, 263],
    ],
    pick(16, 12, 8),
    { colour: T.frame },
  );
  // Supply and return: a ring round the tube at each end of the leaves, a stub to every root.
  for (const z of [326, 380]) {
    turn(
      "frame",
      [
        [7.6, z],
        [9, z - 1.4],
        [10.4, z],
        [9, z + 1.4],
        [7.6, z],
      ],
      pick(16, 12, 8),
      { colour: T.head, crease: 1.2 },
    );
    // Each stub passes beside the post of the waist, not through it.
    for (const [x, y] of corners) {
      const beside = (r) => [x * (r - 4.4) * k, y * (r + 4.4) * k, z];
      Y.pipe("frame", [beside(7.8), beside(23.4)], 1.4);
    }
  }
  Y.wings(
    [1, 3, -3, -1].map((q) => (q * Math.PI) / 4),
    50,
    298,
    408,
    0.4,
    (p, z) =>
      bar("frame", [...p(S * Math.SQRT2 - 1), z], [...p(25), z], 7, 7, T.frameDim, {
        up: [0, 0, 1],
      }),
  );

  // 5. Bow. A short open frame spreads the waist to the width of the bumper and carries the
  // bridge; the crew's tube ends in the round cabin inside it.
  const nose = Y.bow({ half: 47, top: 42, bottom: -42, sill: 91 });
  const ribs = [
    [-47, -35],
    [-47, 35],
    [-40, 42],
    [40, 42],
    [47, 35],
    [47, -35],
    [40, -42],
    [-40, -42],
  ];
  const opening = ribs.map(([x, y]) => [x * 0.84, y * 0.82]);
  at(move(0, 0, 414), () =>
    plate(
      "frame",
      ribs,
      [
        ...corners.map(([x, y]) => K.circle(x * 29, y * 25, 10, pick(14, 10, 8))),
        K.circle(0, 0, 11, pick(20, 14, 10)),
      ],
      5,
      T.frame,
      { chamfer: 0.6 },
    ),
  );
  at(move(0, 0, 464), () => plate("frame", ribs, [opening], 5, T.frame, { chamfer: 0.6 }));
  for (const [x, y] of corners) {
    bar("frame", [x * 43.5, y * 38.5, 418], [x * 43.5, y * 38.5, 465], 6, 6, T.frame);
    tube("frame", [x * S, y * S, waist[1] - 2], [x * 30, y * 27, 415], 2.4, pick(8, 6, 5), T.frame);
    tube(
      "frame",
      [x * 43.5, y * 38.5, 466],
      [x * nose.hw * 0.6, y > 0 ? nose.hi - 14 : nose.lo + 14, 475],
      1.6,
      pick(6, 5, 4),
      T.frameDim,
    );
  }
  for (const s of sides) box("frame", [s * 47, 0, 446], [8, 9, 26], T.frameDim);
  for (const s of sides)
    for (const d of sides)
      tube("frameFine", [s * 44, -d * 36, 419], [s * 44, d * 36, 465], 0.8, 4, T.frame);
  turn(
    "skin",
    [
      [6.4, 412],
      [6.4, 421],
      [22, 421],
      [26.6, 422.6],
      [28, 427],
      [28, 455],
      [26.6, 459.4],
      [22, 461],
      [0, 461],
    ],
    pick(36, 26, 16),
    { colour: T.skin, crease: 0.5 },
  );
  for (const z of [427, 455])
    turn(
      "frame",
      [
        [28, z - 1.3],
        [29.2, z - 1.3],
        [29.2, z + 1.3],
        [28, z + 1.3],
      ],
      pick(36, 26, 16),
      { colour: T.frame },
    );
  at(move(0, 26, 441).multiply(new Matrix4().makeRotationX(-Math.PI / 2)), () =>
    turn(
      "skin",
      [
        [9, 0],
        [9, 17],
      ],
      pick(20, 14, 10),
      { colour: T.skin },
    ),
  );

  for (const s of sides) box("frame", [s * (W + 1), 0, z1 - 2], [6, 14, 14], T.frameDim);
  Y.finish({
    jet: [z1 - 2, W + 3.5],
    kind: "migration",
    spine: { payload: [z0, waist[1]], tank: { kind: "capsule", t0, t1, r: R }, bow: 500 },
    user: {
      payloadRole: "settlement-equipment",
      cradle: {
        object: lander,
        middle: new Vector3(0, -8, berth),
        nozzles: sides.flatMap((x) =>
          sides.map((z) => [x * 18 * M, berth + z * 23 * M, foot + 1.5 + 0.78 * M]),
        ),
        nozzleRadius: 1.47 * M,
      },
      missionPayloads,
      payloadFrames: [
        { position: [0, foot, mid], rotation: [0, 0, 0, 1], size: [2 * W, z1 - z0], footprint: [] },
      ],
    },
  });
  const b = markingBatch(root, tier, 110),
    tank = [root.getObjectByName("lh2-tank")];
  for (const s of sides) {
    const along = [0, 0, -s],
      up = [0, 1, 0];
    b.project("TR-X01", tank, [s * 60, 3, -20], along, up, 26, 7, true);
    b.project("TERRAFORMING_PROJECT", tank, [s * 60, -4, -20], along, up, 22.6, 2.4, true);
  }
  Y.markBow(b, "TR-X01", "F3108");
  b.finish();
  return root;
}

// ── Fleet form kit ──────────────────────────────────────────────────────────
// Every ship is read by one rule: white holds air, bare metal carries load, the
// olive blanket holds hydrogen, black stops radiation. The kit writes each kind
// straight into one vertex list, so a whole ship needs a handful of meshes and
// no instanced shader variants.
var FLEET_TINT = {
  skin: 0xfffdf5,
  skinAlt: 0xf0f1ea,
  skinLow: 0xe5e7e8,
  inner: 0x5d666b,
  frame: 0xffffff,
  frameDim: 0xc3cad0,
  frameDark: 0x78838c,
  wrap: 0xdddcd1,
  wrapAlt: 0xd2d1c5,
  head: 0xa9b3b6,
};
function formKit(tier) {
  const bins = new Map(),
    tints = new Map();
  const pick = (high, mid, low) => (tier === "high" ? high : tier === "mid" ? mid : low);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const along = (a, n, d) => [a[0] + n[0] * d, a[1] + n[1] * d, a[2] + n[2] * d];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const tint = (c) => {
    if (c instanceof Color) return c;
    if (!tints.has(c)) tints.set(c, new Color(c));
    return tints.get(c);
  };
  const bin = (name) => {
    if (!bins.has(name)) bins.set(name, { p: [], n: [], t: [], c: [], s: [], f: [] });
    return bins.get(name);
  };
  let frame = null,
    normalFrame = null;
  const at = (matrix, draw) => {
    const before = [frame, normalFrame];
    frame = frame ? frame.clone().multiply(matrix) : matrix.clone();
    normalFrame = new Matrix3().getNormalMatrix(frame);
    draw();
    [frame, normalFrame] = before;
  };
  const P = new Vector3();
  const place = (a) =>
    frame
      ? P.set(...a)
          .applyMatrix4(frame)
          .toArray()
      : a;
  const aim = (a) =>
    frame
      ? P.set(...a)
          .applyMatrix3(normalFrame)
          .normalize()
          .toArray()
      : a;

  // One triangle. The corner order follows the normals, so callers never wind faces.
  function tri(name, pts, normals, colours, tags, finish = 0.5, uvs = null) {
    const B = bin(name);
    const p = pts.map(place),
      n = normals.map(aim);
    const g = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    if (dot(g, g) < 1e-9) return;
    const order = dot(g, n[0]) + dot(g, n[1]) + dot(g, n[2]) < 0 ? [0, 2, 1] : [0, 1, 2];
    const [ax, ay, az] = g.map(Math.abs),
      scale = name === "quilt" ? 90 : 48;
    for (const i of order) {
      B.p.push(...p[i]);
      B.n.push(...n[i]);
      if (uvs) B.t.push(...uvs[i]);
      else
        B.t.push(
          (ax > ay && ax > az ? p[i][2] : p[i][0]) / scale,
          (ay > ax && ay > az ? p[i][2] : p[i][1]) / scale,
        );
      const c = tint(Array.isArray(colours) ? colours[i] : colours);
      B.c.push(c.r, c.g, c.b);
      B.s.push(...(tags ? tags[i] : [0.5, 0.5, 1, 0]));
      B.f.push(finish);
    }
  }
  const quad = (name, q, normals, colour, tags, finish, uvs) => {
    const c = Array.isArray(colour) ? colour : [colour, colour, colour, colour];
    const pickThree = (list, a, b, d) => [list[a], list[b], list[d]];
    for (const [a, b, d] of [
      [0, 1, 2],
      [0, 2, 3],
    ])
      tri(
        name,
        pickThree(q, a, b, d),
        pickThree(normals, a, b, d),
        pickThree(c, a, b, d),
        tags && pickThree(tags, a, b, d),
        finish,
        uvs && pickThree(uvs, a, b, d),
      );
  };
  const flatNormal = (q, facing) => {
    let n = unit(cross(sub(q[2], q[0]), sub(q[3] ?? q[1], q[1])));
    if (facing && dot(n, facing) < 0) n = n.map((v) => -v);
    return n;
  };
  // A flat plate carrying one tile of the shield register (seam and corner seats).
  const tile = (name, q, colour, facing, type = 1, contact = 1, finish) => {
    const n = flatNormal(q, facing),
      c = mix(q[0], q[2], 0.5);
    quad(
      name,
      q,
      [n, n, n, n],
      colour,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([u, v]) => [u, v, contact, type]),
      finish ??
        0.5 + 0.5 * Math.sin(Math.round(c[2]) * 0.031 + Math.abs(c[0]) * 0.017 + c[1] * 0.029),
    );
  };
  // A curved or flat sheet. surface(u, v) is its outer face, `out` points away from
  // the ship. `tiles` repeats the shield register; a thickness adds the cut edges.
  function sheet(
    name,
    surface,
    nu,
    nv,
    {
      colour,
      out,
      tiles = [1, 1],
      finish = 0.5,
      type = 1,
      contact = 1,
      thickness = 0,
      edges = "uUvV",
      back = null,
      edgeColour = null,
    },
  ) {
    const e = 1e-3,
      pts = [],
      nor = [];
    const slope = (u, v, du, dv) =>
      sub(
        surface(Math.min(1, u + du), Math.min(1, v + dv)),
        surface(Math.max(0, u - du), Math.max(0, v - dv)),
      );
    const mid = surface(0.5, 0.5);
    const sign = dot(cross(slope(0.5, 0.5, e, 0), slope(0.5, 0.5, 0, e)), out(mid)) < 0 ? -1 : 1;
    for (let j = 0; j <= nv; j++) {
      pts.push([]);
      nor.push([]);
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv;
        pts[j].push(surface(u, v));
        nor[j].push(unit(cross(slope(u, v, e, 0), slope(u, v, 0, e))).map((x) => x * sign));
      }
    }
    const local = (i, n, t, end) => (i * t) / n - Math.floor((end * t) / n + 1e-6);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const at4 = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ];
        const c = typeof colour === "function" ? colour((i + 0.5) / nu, (j + 0.5) / nv) : colour;
        quad(
          name,
          at4.map(([a, b]) => pts[b][a]),
          at4.map(([a, b]) => nor[b][a]),
          c,
          at4.map(([a, b]) => [
            local(a, nu, tiles[0], i),
            local(b, nv, tiles[1], j),
            contact,
            type,
          ]),
          typeof finish === "function" ? finish((i + 0.5) / nu, (j + 0.5) / nv) : finish,
        );
        if (back !== null)
          quad(
            name,
            at4.map(([a, b]) => along(pts[b][a], nor[b][a], -thickness)),
            at4.map(([a, b]) => nor[b][a].map((x) => -x)),
            back,
            at4.map(() => [0.5, 0.5, 0.6, 3]),
            0.4,
          );
      }
    if (!thickness) return;
    const border = (list, away) => {
      for (let k = 1; k < list.length; k++) {
        const [a, b] = [list[k - 1], list[k]];
        const pa = pts[a[1]][a[0]],
          pb = pts[b[1]][b[0]],
          na = nor[a[1]][a[0]],
          nb = nor[b[1]][b[0]];
        const run = unit(sub(pb, pa));
        const face = (n) => {
          const f = unit(cross(run, n)),
            hint = away(a);
          return dot(f, hint) < 0 ? f.map((x) => -x) : f;
        };
        quad(
          name,
          [pa, pb, along(pb, nb, -thickness), along(pa, na, -thickness)],
          [face(na), face(nb), face(nb), face(na)],
          edgeColour ?? (typeof colour === "function" ? colour(0.5, 0.5) : colour),
          [
            [0.5, 0.5, 0.76, 2],
            [0.5, 0.5, 0.76, 2],
            [0.5, 0.5, 0.6, 2],
            [0.5, 0.5, 0.6, 2],
          ],
          0.6,
        );
      }
    };
    const row = (j) => Array.from({ length: nu + 1 }, (_, i) => [i, j]);
    const column = (i) => Array.from({ length: nv + 1 }, (_, j) => [i, j]);
    const lead = (i, j, di, dj) => sub(pts[j + dj][i + di], pts[j][i]);
    if (edges.includes("v")) border(row(0), ([i]) => lead(i, 1, 0, -1));
    if (edges.includes("V")) border(row(nv), ([i]) => lead(i, nv - 1, 0, 1));
    if (edges.includes("u")) border(column(0), ([, j]) => lead(1, j, -1, 0));
    if (edges.includes("U")) border(column(nu), ([, j]) => lead(nu - 1, j, 1, 0));
  }
  // A turned part about +z. Stations are [radius, z, colour]; travel towards +z shows
  // the outer face, travel towards -z the bore. Corners sharper than `crease` stay sharp.
  function turn(
    name,
    stations,
    segments,
    {
      colour,
      from = 0,
      arc = Math.PI * 2,
      crease = 0.6,
      finish = 0.5,
      tiles = null,
      type = 1,
      contact = 1,
      gore = 0,
    } = {},
  ) {
    // Texture runs round the girth and along the profile, both in units of 48. With
    // `gore` segments to a gore each piece is cut flat, as a blanket for a dome is.
    const n = stations.length - 1,
      face = [],
      run = [0],
      girth = Math.max(...stations.map((p) => p[0])) / 48;
    for (let j = 0; j < n; j++) {
      const dr = stations[j + 1][0] - stations[j][0],
        dz = stations[j + 1][1] - stations[j][1];
      const l = Math.hypot(dr, dz) || 1;
      face.push([dz / l, -dr / l]);
      run.push(run[j] + l / 48);
    }
    const shared = (j, side) => {
      const a = face[j],
        b = face[j + side];
      if (!b || a[0] * b[0] + a[1] * b[1] < Math.cos(crease)) return a;
      const s = [a[0] + b[0], a[1] + b[1]],
        l = Math.hypot(...s) || 1;
      return [s[0] / l, s[1] / l];
    };
    for (let j = 0; j < n; j++) {
      const [a, b] = [stations[j], stations[j + 1]],
        na = shared(j, -1),
        nb = shared(j, 1);
      for (let i = 0; i < segments; i++) {
        const t0 = from + (arc * i) / segments,
          t1 = from + (arc * (i + 1)) / segments;
        const put = (s, t) => [s[0] * Math.cos(t), s[0] * Math.sin(t), s[1]];
        const nrm = (v, t) => [v[0] * Math.cos(t), v[0] * Math.sin(t), v[1]];
        const [tu, tv] = tiles ?? [1, 1];
        const u0 = ((i * tu) / segments) % 1,
          u1 = u0 + tu / segments;
        const v0 = ((j * tv) / n) % 1,
          v1 = v0 + tv / n;
        quad(
          name,
          [put(a, t0), put(a, t1), put(b, t1), put(b, t0)],
          [nrm(na, t0), nrm(na, t1), nrm(nb, t1), nrm(nb, t0)],
          [a[2] ?? colour, a[2] ?? colour, b[2] ?? colour, b[2] ?? colour],
          tiles
            ? [
                [u0, v0, contact, type],
                [u1, v0, contact, type],
                [u1, v1, contact, type],
                [u0, v1, contact, type],
              ]
            : null,
          typeof finish === "function" ? finish(i, j) : finish,
          gore
            ? [
                [a, t0, run[j]],
                [a, t1, run[j]],
                [b, t1, run[j + 1]],
                [b, t0, run[j + 1]],
              ].map(([s, t, v]) => {
                const g = Math.floor(i / gore);
                return [
                  ((t - from - (arc * (g + 0.5) * gore) / segments) * s[0]) / 48 + g * 0.37,
                  v + g * 0.11,
                ];
              })
            : [
                [t0 * girth, run[j]],
                [t1 * girth, run[j]],
                [t1 * girth, run[j + 1]],
                [t0 * girth, run[j + 1]],
              ],
        );
      }
    }
  }
  const basis = (a, b, up = [0, 1, 0]) => {
    const z = unit(sub(b, a));
    let x = cross(up, z);
    if (dot(x, x) < 1e-6) x = cross([1, 0, 0], z);
    x = unit(x);
    return [x, cross(z, x), z];
  };
  // Round member. Thin ones stay open because their ends sit inside a node.
  function tube(
    name,
    a,
    b,
    radius,
    sides,
    colour,
    { radiusB = radius, caps = radius >= 1.2 } = {},
  ) {
    const [x, y, z] = basis(a, b);
    const ring = (o, r, t) => o.map((v, i) => v + r * (x[i] * Math.cos(t) + y[i] * Math.sin(t)));
    const nrm = (t) => x.map((v, i) => v * Math.cos(t) + y[i] * Math.sin(t));
    for (let i = 0; i < sides; i++) {
      const t0 = (i / sides) * Math.PI * 2,
        t1 = ((i + 1) / sides) * Math.PI * 2;
      quad(
        name,
        [ring(a, radius, t0), ring(a, radius, t1), ring(b, radiusB, t1), ring(b, radiusB, t0)],
        [nrm(t0), nrm(t1), nrm(t1), nrm(t0)],
        colour,
      );
      if (caps) {
        const back = z.map((v) => -v);
        tri(name, [a, ring(a, radius, t0), ring(a, radius, t1)], [back, back, back], colour);
        tri(name, [b, ring(b, radiusB, t0), ring(b, radiusB, t1)], [z, z, z], colour);
      }
    }
  }
  // Rectangular member from a to b; w lies across `up`, h along it.
  function bar(
    name,
    a,
    b,
    w,
    h,
    colour,
    { up = [0, 1, 0], caps = true, taper = 1, tag = null } = {},
  ) {
    const [x, y, z] = basis(a, b, up);
    const corner = (o, i, k) => {
      const sx = [-1, 1, 1, -1][i] * 0.5 * w * k,
        sy = [-1, -1, 1, 1][i] * 0.5 * h * k;
      return o.map((v, j) => v + x[j] * sx + y[j] * sy);
    };
    const faces = [y.map((v) => -v), x, y, x.map((v) => -v)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        n = faces[i];
      quad(
        name,
        [corner(a, i, 1), corner(a, j, 1), corner(b, j, taper), corner(b, i, taper)],
        [n, n, n, n],
        colour,
        tag && [tag, tag, tag, tag],
      );
    }
    if (!caps) return;
    for (const [o, k, n] of [
      [a, 1, z.map((v) => -v)],
      [b, taper, z],
    ])
      quad(
        name,
        [0, 1, 2, 3].map((i) => corner(o, i, k)),
        [n, n, n, n],
        colour,
        tag && [tag, tag, tag, tag],
      );
  }
  const box = (name, [x, y, z], [w, h, d], colour, quaternion = null, tag = null) => {
    const draw = () => bar(name, [0, 0, -d / 2], [0, 0, d / 2], w, h, colour, { tag });
    at(
      new Matrix4().compose(
        new Vector3(x, y, z),
        quaternion ?? new Quaternion(),
        new Vector3(1, 1, 1),
      ),
      draw,
    );
  };
  const circle = (x, y, r, n, start = 0) =>
    Array.from({ length: n }, (_, k) => [
      x + r * Math.cos(start + (k / n) * Math.PI * 2),
      y + r * Math.sin(start + (k / n) * Math.PI * 2),
    ]);
  const areaOf = (loop) =>
    loop.reduce((s, p, i) => {
      const q = loop[(i + 1) % loop.length];
      return s + (p[0] * q[1] - q[0] * p[1]) / 2;
    }, 0);
  const wound = (loop, sign) => (areaOf(loop) * sign < 0 ? [...loop].reverse() : loop);
  // Corner directions of a closed loop: one averaged normal, or two at a sharp corner.
  function loopNormals(loop, crease = 0.6) {
    const n = loop.length,
      edge = loop.map((p, i) => {
        const q = loop[(i + 1) % n],
          l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
      });
    return loop.map((_, i) => {
      const a = edge[(i + n - 1) % n],
        b = edge[i],
        c = a[0] * b[0] + a[1] * b[1];
      const s = [a[0] + b[0], a[1] + b[1]],
        l = Math.hypot(...s) || 1,
        m = [s[0] / l, s[1] / l];
      const smooth = c > Math.cos(crease);
      return {
        before: smooth ? m : a,
        after: smooth ? m : b,
        mitre: m,
        reach: 1 / Math.max(0.35, m[0] * b[0] + m[1] * b[1]),
      };
    });
  }
  // A flat plate cut from sheet in the local xy plane, from z = 0 to z = depth.
  // The chamfer gives the cut edge the thin highlight that shows its thickness.
  function plate(
    name,
    outline,
    holes,
    depth,
    colour,
    { chamfer = 0, holeChamfer = 0, faces = "both", tag = null } = {},
  ) {
    const loops = [wound(outline, 1), ...holes.map((h) => wound(h, -1))];
    const normals = loops.map((l) => loopNormals(l));
    const cuts = loops.map((_, k) => (tier === "low" ? 0 : k ? holeChamfer : chamfer));
    const inset = loops.map((l, k) =>
      l.map((p, i) => {
        const { mitre, reach } = normals[k][i];
        return [p[0] - mitre[0] * cuts[k] * reach, p[1] - mitre[1] * cuts[k] * reach];
      }),
    );
    const all = inset.flat(),
      v2 = inset.map((l) => l.map(([x, y]) => new Vector2(x, y)));
    const cells = ShapeUtils.triangulateShape(v2[0], v2.slice(1));
    const tags = tag && [tag, tag, tag];
    for (const [z, n] of [
      [depth, [0, 0, 1]],
      [0, [0, 0, -1]],
    ]) {
      if ((faces === "front" && z === 0) || (faces === "rear" && z > 0)) continue;
      for (const f of cells)
        tri(
          name,
          f.map((i) => [all[i][0], all[i][1], z]),
          [n, n, n],
          colour,
          tags,
        );
    }
    loops.forEach((loop, k) =>
      loop.forEach((p, i) => {
        const j = (i + 1) % loop.length,
          q = loop[j];
        const c = cuts[k],
          na = [...normals[k][i].after, 0],
          nb = [...normals[k][j].before, 0];
        quad(
          name,
          [
            [...p, c],
            [...q, c],
            [...q, depth - c],
            [...p, depth - c],
          ],
          [na, nb, nb, na],
          colour,
          tag && [tag, tag, tag, tag],
        );
        if (!c) return;
        const a = inset[k][i],
          b = inset[k][j];
        for (const [zo, zi, s] of [
          [depth - c, depth, 1],
          [c, 0, -1],
        ]) {
          if ((faces === "front" && s < 0) || (faces === "rear" && s > 0)) continue;
          const ta = unit([na[0], na[1], s]),
            tb = unit([nb[0], nb[1], s]);
          quad(
            name,
            [
              [...p, zo],
              [...q, zo],
              [...b, zi],
              [...a, zi],
            ],
            [ta, tb, tb, ta],
            colour,
            tag && [tag, tag, tag, tag],
          );
        }
      }),
    );
  }
  // A closed strap round a bundle: `path` is its inner line in the xy plane.
  function strap(name, path, z0, z1, thickness, colour) {
    const loop = wound(path, 1),
      normals = loopNormals(loop, 0.9);
    const outer = loop.map((p, i) => {
      const { mitre, reach } = normals[i];
      return [p[0] + mitre[0] * thickness * reach, p[1] + mitre[1] * thickness * reach];
    });
    loop.forEach((p, i) => {
      const j = (i + 1) % loop.length,
        a = outer[i],
        b = outer[j],
        q = loop[j];
      const na = [...normals[i].after, 0],
        nb = [...normals[j].before, 0];
      quad(
        name,
        [
          [...a, z0],
          [...b, z0],
          [...b, z1],
          [...a, z1],
        ],
        [na, nb, nb, na],
        colour,
      );
      quad(
        name,
        [
          [...p, z0],
          [...q, z0],
          [...q, z1],
          [...p, z1],
        ],
        [na, nb, nb, na].map((n) => n.map((v) => -v)),
        colour,
      );
      quad(
        name,
        [
          [...p, z1],
          [...q, z1],
          [...b, z1],
          [...a, z1],
        ],
        Array(4).fill([0, 0, 1]),
        colour,
      );
      quad(
        name,
        [
          [...p, z0],
          [...q, z0],
          [...b, z0],
          [...a, z0],
        ],
        Array(4).fill([0, 0, -1]),
        colour,
      );
    });
  }
  // A small flat pane lying on a surface: centre, outward normal, upward direction.
  const pane = (name, centre, normal, up, w, h, colour, lift = 0.15) => {
    const n = unit(normal),
      x = unit(cross(up, n)),
      y = cross(n, x),
      c = along(centre, n, lift);
    quad(
      name,
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => c.map((v, k) => v + (x[k] * i * w) / 2 + (y[k] * j * h) / 2)),
      [n, n, n, n],
      colour,
    );
  };
  // Any ready-made geometry (nozzle bells, RCS mounts) joined to a list.
  function graft(name, geometry, colour) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.attributes.position,
      n = g.attributes.normal;
    for (let i = 0; i < p.count; i += 3)
      tri(
        name,
        [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]),
        [0, 1, 2].map((k) => [n.getX(i + k), n.getY(i + k), n.getZ(i + k)]),
        colour,
      );
  }
  function mesh(
    name,
    material,
    label,
    { fine = false, shadow = true, part = 1, omit = false } = {},
  ) {
    const B = bins.get(name);
    if (!B?.p.length) return null;
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(B.p, 3));
    g.setAttribute("normal", new Float32BufferAttribute(B.n, 3));
    g.setAttribute("uv", new Float32BufferAttribute(B.t, 2));
    if (material.vertexColors) g.setAttribute("color", new Float32BufferAttribute(B.c, 3));
    if (material.userData.shieldRegister) {
      g.setAttribute("shieldSurface", new Float32BufferAttribute(B.s, 4));
      g.setAttribute("shieldFinish", new Float32BufferAttribute(B.f, 1));
    }
    bins.delete(name);
    const m = new Mesh(g, material);
    m.name = label;
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.userData.blueprintPart = part;
    if (fine) m.userData.distantOmit = true;
    if (omit) m.userData.blueprintOmit = true;
    return m;
  }
  return {
    pick,
    at,
    tri,
    quad,
    tile,
    sheet,
    turn,
    tube,
    bar,
    box,
    plate,
    strap,
    pane,
    graft,
    mesh,
    circle,
    unit,
    sub,
    cross,
    dot,
    mix,
    along,
    count: (name) => (bins.get(name)?.p.length ?? 0) / 9,
  };
}
// ── TR-X04, heavy cargo ─────────────────────────────────────────────────────
// A closed white wedge with two lines in it. Two beams start at the two engine groups,
// run straight along the hold doors and bend once to meet at the bow; they lie in the only
// two grooves of the hull. The hold hangs between them. The hydrogen stays out of sight in
// the shoulders: each tank is the largest sphere that fits under the plates, so where the
// hull tapers every tank is about a tenth smaller than the last. What shows of them is
// the rhythm of the joints, which stand where the tanks end, and one cap over each tank.
function createCarrierShip(tier, kit) {
  const { armour, frameMetal, dark, glazing, steel, radiatorSurface, buildStern, chineRing } = kit;
  const root = new Group();
  root.name = "ark-1";
  const K = formKit(tier),
    T = FLEET_TINT;
  const { pick, sheet, tile, turn, bar, box, plate, at, pane, mix } = K;
  const hull = [
    [-520, 150, 34],
    [-420, 205, 45],
    [-220, 220, 49],
    [80, 153, 37],
    [330, 83, 23],
    [525, 32, 11],
  ];
  const section = (z) => {
    let k = 0;
    while (k < hull.length - 2 && z > hull[k + 1][0]) k++;
    const [a, b] = [hull[k], hull[k + 1]],
      t = MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
    return { w: MathUtils.lerp(a[1], b[1], t), h: MathUtils.lerp(a[2], b[2], t) };
  };
  const SHIELD = [-484, -467],
    PROW = 436,
    HALF_BEAM = 6.5;
  let bend = 8;
  const girder = (z) => 88 - 0.1385 * Math.max(0, z - bend);

  // Shoulder of the hull in cross section, from the groove of the beam out to the chine.
  const LIP = 2.4,
    RISE = 0.94,
    CHINE = 0.4;
  const shoulder = (z) => {
    const { w, h } = section(z),
      g = girder(z) + HALF_BEAM + LIP;
    return [
      [g, RISE * h],
      [Math.max(g + 0.12 * (w - g), 0.7 * w), RISE * h],
      [w, CHINE * h],
    ];
  };

  // 1. Propellant: pack spheres into the shoulder from the shield bulkhead forward.
  const largest = (z0) => {
    for (let r = 47; r >= 9; r -= 0.25) {
      const z = z0 + r,
        { w, h } = section(z),
        low = 0.67 * w,
        [, a, b] = shoulder(z);
      const n = [-0.55 * h, 0.33 * w],
        l = Math.hypot(...n),
        m = [a[1] - b[1], b[0] - a[0]],
        q = Math.hypot(...m);
      for (let k = 0; k <= 10; k++) {
        const from = girder(z) + HALF_BEAM + 2 + r,
          to = w - 5 - r;
        if (to < from) break;
        const x = MathUtils.lerp(from, to, k / 10);
        const y = Math.max(-h + 2.5 + r, -h + ((r + 1.5) * l - n[0] * (x - low)) / n[1]);
        if (y + r <= RISE * h - 3 && (m[0] * (x - a[0]) + m[1] * (y - a[1])) / q <= -r - 3)
          return { r, x, y, z };
      }
    }
    return null;
  };
  let tanks, bays;
  for (let pass = 0; pass < 8; pass++) {
    tanks = [];
    bays = [SHIELD[1] + 2];
    for (;;) {
      const tank = largest(bays.at(-1) + 1.6);
      if (!tank || tank.z + tank.r > PROW - 14) break;
      tanks.push(tank);
      bays.push(tank.z + tank.r + 1.6);
    }
    bend = bays.reduce((a, b) => (Math.abs(b - 8) < Math.abs(a - 8) ? b : a));
  }
  const last = bays.at(-1);
  if (PROW - last > 60) bays.push((last + PROW) / 2);
  bays.push(PROW);

  // 2. Lower shell: the approved belly with its two hold covers, unchanged.
  carrierKeel(K, hull, section, PROW, girder);
  for (let s = 0; s < hull.length - 1; s++) {
    const a = hull[s],
      end = hull[s + 1],
      b = end[0] > PROW ? [PROW, section(PROW).w, section(PROW).h] : end;
    for (const side of [-1, 1]) {
      const lip = (p) => [side * p[1], -0.45 * p[2], p[0]],
        heel = (p) => [side * 0.67 * p[1], -p[2], p[0]];
      tile("skin", [lip(a), lip(b), heel(b), heel(a)], T.skinLow, [side * 0.4, -1, 0], 0);
    }
  }
  // Every plate and frame shares the stations of the tank gaps.
  const breaks = hull.map((p) => p[0]);
  const stations = (z0, z1) => [z0, ...breaks.filter((z) => z > z0 + 2 && z < z1 - 2), z1];
  const between = (list, u) => {
    const s = u * (list.length - 1),
      k = Math.min(list.length - 2, Math.floor(s));
    return MathUtils.lerp(list[k], list[k + 1], s - k);
  };
  const shade = (k) =>
    new Color(k % 2 ? T.skinAlt : T.skin).multiplyScalar(0.93 + 0.025 * Math.sin(k * 2.4));
  // One plate to a tank on every face of the shoulder; its frame shows in the joint.
  for (let k = 0; k < bays.length - 1; k++) {
    const run = stations(bays[k] + (k ? 0.6 : 1.5), bays[k + 1] - 0.6),
      z = bays[k + 1];
    for (const side of [-1, 1]) {
      const at3 = ([x, y], w, d = 0) => [side * (x - d), y - d, w];
      const faces = [
        [
          (w) => {
            const [a] = shoulder(w);
            return [[a[0], section(w).h * 0.6], a];
          },
          [-side, 0, 0],
          T.skinLow,
        ],
        [(w) => shoulder(w).slice(0, 2), [0, 1, 0], shade(k)],
        [(w) => shoulder(w).slice(1), [side * 0.4, 1, 0], shade(k)],
        [
          (w) => [
            [section(w).w, CHINE * section(w).h],
            [section(w).w, -0.45 * section(w).h],
          ],
          [side, 0, 0],
          shade(k + 3),
        ],
      ];
      for (const [n, [edge, facing, colour]] of faces.entries()) {
        sheet(
          "skin",
          (u, v) => {
            const w = between(run, v),
              [a, b] = edge(w);
            return at3(mix(a, b, u), w);
          },
          1,
          run.length - 1,
          {
            colour,
            out: () => facing,
            thickness: 1.6,
            edges: "vV",
            type: n ? 1 : 0,
            finish: 0.5 + 0.12 * Math.sin(k * 1.9 + n),
          },
        );
        if (k < bays.length - 2)
          K.quad(
            "frame",
            [
              [0, -1],
              [1, -1],
              [1, 1],
              [0, 1],
            ].map(([u, d]) => {
              const w = z + d * 1.4,
                [a, b] = edge(w);
              return n
                ? at3(mix(a, b, u), w, 1.4)
                : at3(mix([a[0] + 1.4, a[1]], [b[0] + 1.4, b[1]], u), w);
            }),
            Array(4).fill(K.unit(facing)),
            T.frameDark,
          );
      }
    }
  }

  // 3. The two beams, each a perforated cap in its groove.
  const roof = (z, s) => {
    const { h } = section(z);
    return [s * (girder(z) - HALF_BEAM - 1.5), h * (1 - 0.3 * Math.abs(s) ** 3.5), z];
  };
  const capY = (z) => section(z).h * 0.74;
  for (const side of [-1, 1])
    for (let k = 0; k < bays.length - 1; k++) {
      const [z0, z1] = [bays[k], bays[k + 1]],
        g0 = girder(z0),
        g1 = girder(z1),
        y0 = capY(z0),
        y1 = capY(z1);
      const length = Math.hypot(z1 - z0, g1 - g0, y1 - y0);
      // Local x runs forward along the beam, y across it, z out of its top.
      const X = new Vector3(side * (g1 - g0), y1 - y0, z1 - z0).normalize();
      const Z = new Vector3(0, 1, 0).addScaledVector(X, -X.y).normalize(),
        Y = Z.clone().cross(X);
      const m = new Matrix4().makeBasis(X, Y, Z).setPosition(side * g0, y0, z0);
      const count = Math.max(1, Math.round((length - 6) / 21)),
        pitch = (length - 6) / count;
      at(m, () => {
        plate(
          "frame",
          [
            [0, -HALF_BEAM],
            [length, -HALF_BEAM],
            [length, HALF_BEAM],
            [0, HALF_BEAM],
          ],
          Array.from({ length: count }, (_, i) =>
            K.circle(3 + pitch * (i + 0.5), 0, Math.min(4.2, pitch * 0.3), pick(10, 8, 6)),
          ),
          2.6,
          T.frame,
          { chamfer: 0.35, faces: "front" },
        );
      });
      // Dark floor of the groove, seen through the holes and beside the beam.
      const floor = (z, d) => [side * (girder(z) + d * (HALF_BEAM + LIP + 1)), capY(z) - 4, z];
      K.quad(
        "void",
        [floor(z0, -1), floor(z0, 1), floor(z1, 1), floor(z1, -1)],
        Array(4).fill([0, 1, 0]),
        T.frame,
      );
    }

  // 4. Closed hold: bumper plates lapped like roof tiles, each lifted over the next one aft.
  for (let k = 0; k < bays.length - 1; k++) {
    const z0 = bays[k] + (k ? 1.1 : 6),
      z1 = bays[k + 1] - 1.1,
      nu = pick(12, 8, 6);
    sheet(
      "skin",
      (u, v) => {
        const z = MathUtils.lerp(z0, z1, v),
          p = roof(z, u * 2 - 1);
        return [p[0], p[1] + MathUtils.lerp(2.6, -0.9, v), z];
      },
      nu,
      2,
      {
        colour: shade(k * 3 + 1),
        out: () => [0, 1, 0],
        thickness: 2.2,
        edges: k === bays.length - 2 ? "uUv" : "uUvV",
        tiles: [2, 1],
        finish: 0.5 + 0.12 * Math.sin(k * 2.1),
      },
    );
    // The frame each plate hangs from shows in the joint.
    const across = pick(10, 8, 6);
    for (const z of k === bays.length - 2 ? [] : k ? [bays[k + 1]] : [bays[0] + 4.9, bays[1]])
      sheet(
        "frame",
        (u, v) => {
          // Cap, then the web that closes the lap up to the underside of the next plate.
          const p = roof(z - 2.5 + 4.5 * Math.min(1, v * 2), u * 2 - 1);
          return [p[0], p[1] - 1.7 + 2.8 * Math.max(0, v * 2 - 1), p[2]];
        },
        across,
        2,
        { colour: T.frameDark, out: () => [0, 1, 0] },
      );
  }

  // 5. A cap over every tank, drawn to the size of the tank below it.
  const lying = new Matrix4().makeRotationX(-Math.PI / 2);
  for (const side of [-1, 1])
    for (const t of tanks) {
      const [a, b] = shoulder(t.z),
        r = Math.min(t.r * 0.15, (b[0] - a[0]) * 0.36),
        slope = RISE * (section(t.z + 1).h - section(t.z).h);
      at(
        new Matrix4()
          .makeTranslation((side * (a[0] + b[0])) / 2, a[1], t.z)
          .multiply(new Matrix4().makeRotationX(-slope))
          .multiply(lying),
        () => {
          const n = pick(t.r > 25 ? 24 : 16, 12, 8);
          turn(
            "skinFine",
            [
              [r, 0],
              [r, 0.55],
              [0, 0.55],
            ],
            n,
            { colour: T.skinAlt, crease: 0.4 },
          );
          turn(
            "frameFine",
            [
              [r + 0.8, 0.35],
              [r, 0.35],
            ],
            n,
            { colour: T.frameDark },
          );
        },
      );
    }

  // 6. Shield bulkhead, then the reactor bay. The slab spans the whole section, so every
  // part of the ship ahead of it lies in its shadow.
  const ring = (z, proud = 0) =>
    chineRing(section(z).w + proud, section(z).h + proud).map(([x, y]) => [x, y, z]);
  const [sa, sb] = SHIELD;
  const slab = [ring(sa, 0.8), ring(sb, 0.8)];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8,
      q = [slab[0][i], slab[0][j], slab[1][j], slab[1][i]],
      c = mix(q[0], q[2], 0.5);
    K.quad(
      "black",
      q,
      Array(4).fill(
        K.unit(K.cross(K.sub(q[1], q[0]), K.sub(q[3], q[0]))).map((v, _, n) =>
          K.dot(n, [c[0], c[1], 0]) < 0 ? -v : v,
        ),
      ),
      T.frame,
    );
    for (const [z0, z1] of [
      [sa - 1.5, sa + 1],
      [(sa + sb) / 2 - 0.8, (sa + sb) / 2 + 0.8],
      [sb - 1, sb + 1.5],
    ]) {
      const [a, b] = [ring(z0, 1.6), ring(z1, 1.6)],
        r = [a[i], a[j], b[j], b[i]];
      tile("frame", r, T.frameDark, [c[0], c[1], 0], 0);
      for (const [o, z, s] of [
        [a, z0, -1],
        [b, z1, 1],
      ]) {
        const l = ring(z, -1.5);
        K.quad("frame", [l[i], l[j], o[j], o[i]], Array(4).fill([0, 0, s]), T.frameDark);
      }
    }
  }
  for (const [z, s] of [
    [sa, -1],
    [sb, 1],
  ]) {
    const loop = ring(z, 0.8);
    for (let i = 1; i < 7; i++)
      K.tri("black", [loop[0], loop[i], loop[i + 1]], Array(3).fill([0, 0, s]), T.frame);
  }
  const bay = [ring(-520), ring(sa + 0.2)];
  // Sides and top only; the lower shell runs on to the stern.
  for (const i of [0, 1, 2, 6, 7]) {
    const j = (i + 1) % 8,
      q = [bay[0][i], bay[0][j], bay[1][j], bay[1][i]],
      c = mix(q[0], q[2], 0.5);
    const halves = i ? 1 : 3;
    for (let n = 0; n < halves; n++) {
      const cut = (e, t) => mix(e[0], e[1], t);
      const cutBy = halves > 1 ? 0.002 : 0,
        t0 = n / halves + (n ? cutBy : 0),
        t1 = (n + 1) / halves - (n < halves - 1 ? cutBy : 0);
      tile(
        "skin",
        [
          cut([q[0], q[1]], t0),
          cut([q[0], q[1]], t1),
          cut([q[3], q[2]], t1),
          cut([q[3], q[2]], t0),
        ],
        shade(i + n),
        [c[0], c[1], 0],
      );
    }
  }

  // 7. Prow: the only crewed volume, as far from the reactors as the ship goes. A belt of
  // glass 2.2 m high runs round it, the same real height as on every ship of the fleet.
  const SCALE = 0.5714,
    belt = 2.2 / SCALE,
    TIP = 528;
  const bow0 = section(PROW);
  const prow = (z, phi, lift = 0) => {
    const t = MathUtils.clamp((z - PROW) / (TIP - PROW), 0, 1),
      n = 3.3 - 1.1 * t;
    const a = bow0.w * (1 - 0.3 * t) * Math.sqrt(Math.max(0, 1 - t ** 5)) + lift;
    const b = bow0.h * (1 - 0.3 * t) * Math.sqrt(Math.max(0, 1 - t ** 4.2)) + lift;
    const c = Math.cos(phi),
      s = Math.sin(phi);
    return [
      a * Math.sign(c) * Math.abs(c) ** (2 / n),
      b * Math.sign(s) * Math.abs(s) ** (2 / n),
      z,
    ];
  };
  const around = pick(48, 32, 20),
    beltZ = 462;
  const skinOf = (list, name, options) =>
    sheet(
      name,
      (u, v) => prow(between(list, v), u * Math.PI * 2 + 0.0001, options.lift ?? 0),
      around,
      list.length - 1,
      { out: (p) => [p[0], p[1] * 6, 0.01], edges: "vV", ...options },
    );
  skinOf([PROW + 1, 445, beltZ - 1], "skin", {
    colour: T.skin,
    thickness: 1.6,
    type: 0,
    finish: 0.6,
  });
  skinOf([beltZ - 1, beltZ + belt + 1], "glass", { colour: T.frame, lift: -1 });
  skinOf(
    [beltZ + belt + 1, 474, 484, 494, 503, 510.5, 516.5, 521, 524.3, 526.6, TIP - 0.5],
    "skin",
    { colour: T.skin, thickness: 1.4, type: 0, edges: "v", finish: 0.42 },
  );
  if (tier !== "low")
    for (let i = 0; i < 72; i++) {
      const phi = ((i + 0.5) / 72) * Math.PI * 2,
        p = prow(beltZ + belt / 2, phi, -0.9),
        q = prow(beltZ + belt / 2, phi + 0.01, -0.9);
      const along2 = K.sub(q, p),
        n = K.unit([along2[1], -along2[0], 0]);
      pane(
        "skinFine",
        p,
        K.dot(n, [p[0], p[1] * 6, 0]) < 0 ? n.map((v) => -v) : n,
        [0, 0, 1],
        0.7,
        belt + 2.2,
        T.skinAlt,
      );
    }
  // Collar frame: both beams and the bow meet here.
  sheet(
    "frame",
    (u, v) => prow(PROW, u * Math.PI * 2, 2.4).map((x, i) => (i === 2 ? PROW - 5 + 7 * v : x)),
    around,
    1,
    { colour: T.frame, out: (p) => [p[0], p[1] * 6, 0], thickness: 3, edges: "vV" },
  );
  const port = [
    [7.4, TIP - 4],
    [7.4, TIP + 1.2],
    [6.8, TIP + 1.8],
    [5.6, TIP + 1.8],
    [5.6, TIP],
  ];
  turn("frame", port, pick(24, 16, 10), { colour: T.frame });
  turn(
    "glass",
    [
      [5.6, TIP + 0.4],
      [0, TIP + 0.4],
    ],
    pick(24, 16, 10),
    { colour: T.frame },
  );

  // 8. Radiators on the widest frames, thrusters on the chine.
  const deployables = [],
    radiatorZ = -287,
    radiatorLength = 235,
    rootWidth = 28 + 220;
  for (const side of [-1, 1]) {
    const position = new Vector3(side * rootWidth, 4, radiatorZ);
    for (const dz of [-0.32, 0, 0.32]) {
      const z = radiatorZ + dz * radiatorLength,
        { w, h } = section(z);
      bar(
        "frame",
        [side * (w - 3), -0.05 * h, z],
        [side * (rootWidth - 24), 4, z],
        7,
        6,
        T.frameDim,
      );
    }
    deployables.push(
      ...pairedRadiator({
        owner: root,
        side,
        position,
        surface: radiatorSurface,
        metal: steel,
        tier,
        width: 90,
        length: radiatorLength,
        pipes: true,
        index: 0,
      }),
    );
  }
  const aftJetZ = radiatorZ - radiatorLength / 2 - 15.5;
  for (const z of [310, aftJetZ])
    for (const side of [-1, 1]) {
      const { w, h } = section(z);
      box(
        "skin",
        [side * (w - 7.2), -0.02 * h - 2, z],
        [13, 13, 13],
        T.skinAlt,
        null,
        [0.5, 0.5, 1, 0],
      );
    }
  const jets = createAttitudeJets(
    root,
    tier,
    [
      [310, section(310).w - 0.7],
      [aftJetZ, section(aftJetZ).w - 0.7],
    ],
    "carrier",
  );
  // One crew door a side gives the bulwark its true size.
  const doorZ = -127,
    door = section(doorZ);
  for (const side of [-1, 1]) {
    const y = -0.27 * door.h;
    pane(
      "frame",
      [side * (door.w + 0.1), y, doorZ],
      [side, 0, -0.22],
      [0, 1, 0],
      6.4,
      9.4,
      T.frameDark,
      0.3,
    );
    pane(
      "skinFine",
      [side * (door.w + 0.1), y, doorZ],
      [side, 0, -0.22],
      [0, 1, 0],
      4.6,
      7.6,
      T.skinAlt,
      0.7,
    );
  }

  // Plugs in both ends of the joint between the two halves of the aft wall.
  for (const s of [-1, 1]) box("black", [0, s * 29.9, -519], [1.5, 1.4, 2.1], T.frame);
  const outlets = buildStern(root, 0, chineRing(150, 34), -520);
  root.add(
    ...[
      K.mesh("skin", armour, "shield-hull"),
      K.mesh("skinFine", armour, "hull-small-plates", { fine: true, shadow: false }),
      K.mesh("frame", frameMetal, "load-path-beams"),
      K.mesh("frameFine", frameMetal, "tank-cap-rings", { fine: true, shadow: false, part: 2 }),
      K.mesh("void", dark, "beam-grooves", { shadow: false }),
      K.mesh("black", dark, "reactor-shield-bulkhead", { part: 3 }),
      K.mesh("glass", glazing, "prow-window-belt", { shadow: false }),
    ].filter(Boolean),
  );

  root.userData = {
    engineOutlets: outlets,
    joints: [],
    bridgeProfile: {
      base: -bow0.h,
      roof: bow0.h,
      deck: 0,
      panoramic: true,
      horizontalCoverageDegrees: 360,
      eyeY: 0,
      windowBottom: beltZ,
      windowTop: beltZ + belt,
      windowFacets: 72,
      cargoRoof: section(PROW).h,
      sightlineClearance: 0,
    },
    serviceBays: 0,
    accessHatches: 2,
    panels: bays.length * 5,
    instances: 0,
    jets,
    kind: "carrier",
    payloadRole: "heavy-cargo",
    missionPayloads: [{ role: "heavy-cargo", position: [0, 0, -117], size: [148, 56, 334] }],
    payloadFrames: [],
    deployables,
    tanks: tanks.map((t) => [t.r, t.x, t.y, t.z].map((v) => +v.toFixed(2))),
    bays: bays.map((v) => +v.toFixed(1)),
  };
  updateWingDrives(root);
  markCarrier(root, tier, section);
  return root;
}
function markCarrier(root, tier, section) {
  const b = markingBatch(root, tier, 240),
    skin = [root.getObjectByName("shield-hull")];
  const forward = [0, 0, -1],
    port = [-1, 0, 0],
    up = [0, 1, 0];
  b.project("TR-X04", skin, [9, 0, 150], forward, port, 16.2, 4.4, true);
  b.project("CARGO / SERVICE", skin, [14.2, 0, 150], forward, port, 12, 1.55, true);
  b.project("F3108", skin, [-45, 0, -503], [1, 0, 0], forward, 7.6, 2.45, true);
  for (const side of [-1, 1]) {
    const along = [0, 0, -side],
      line = (z, f) => -f * section(z).h;
    b.project("TR-X04", skin, [0, line(178, 0.21), 178], along, up, 16.2, 4.4, true);
    b.project("TERRAFORMING_PROJECT", skin, [0, line(178, 0.36), 178], along, up, 14, 1.45, true);
    b.project(
      "ACCESS / 01",
      skin,
      [side * 150, line(-104, 0.27), -104],
      along,
      up,
      7.2,
      1.25,
      true,
    );
    b.project("RCS / KEEP CLEAR", skin, [0, line(284, 0.3), 284], along, up, 9.4, 1.15, true);
  }
  b.finish();
}
// The belly approved in December: two flush covers, their side grooves and latches.
function carrierKeel(K, hull, section, end, girder) {
  const seamZ = -105,
    locks = [-300, 46];
  const cuts = [
    ...hull.map((p) => p[0]).filter((z) => z < end),
    end,
    -508,
    -494,
    -478,
    -476,
    -473,
    -454,
    -328,
    -160,
    0,
    188,
    285,
    304,
    307,
    309,
    ...locks.flatMap((z) => [-12, -10.9, -9, -7.7, 7.7, 9, 10.9, 12].map((dz) => z + dz)),
    ...[-0.45, -0.16, 0.16, 0.45].map((dz) => seamZ + dz),
  ].sort((a, b) => a - b);
  const row = (z) => {
    const { w, h } = section(z);
    const run = MathUtils.clamp(Math.min(z + 478, 309 - z) / 5, 0, 1);
    const corner = Math.max(0, -454 - z, z - 285);
    const half = Math.min(82, 0.485 * w) - Math.min(19, 0.79 * corner, 0.3 * w);
    const groove = Math.min(1, w / 140);
    const split = 1 - MathUtils.smoothstep(Math.abs(z - seamZ), 0.16, 0.45);
    const near = Math.min(...locks.map((l) => Math.abs(l - z)));
    const frame = 1 - MathUtils.smoothstep(near, 10.9, 12),
      pocket = 1 - MathUtils.smoothstep(near, 7.7, 9);
    const shoe = 5.9 - 4.65 * frame,
      edge = half + 9 * groove,
      door = 1.1 * run + 0.9 * split;
    const point = (x, depth) => [x, -h + depth, z],
      inset = (x, depth) => point(half + x * groove, run * depth);
    return [
      point(0, door),
      point(half - 1.8, door),
      point(half, door),
      inset(0.58, 1.6),
      inset(1.28, 5.9),
      inset(1.98, 5.9),
      inset(2.31, shoe),
      inset(3.05, shoe),
      inset(3.4, shoe + 2.8 * pocket),
      inset(5.6, shoe + 2.8 * pocket),
      inset(5.95, shoe),
      inset(6.69, shoe),
      inset(7.02, 5.9),
      inset(7.72, 5.9),
      inset(8.42, 0.52),
      point(edge, 0),
      point(0.67 * w, 0),
    ];
  };
  const rail = [
    0xbac2c5, 0x78838a, 0x414b52, 0x555e64, 0x515b64, 0x3d444d, 0x414951, 0x3d444d, 0x515b64,
    0x555e64, 0x414b52, 0x74808a, 0xbfc6c9,
  ];
  let a = row(cuts[0]);
  for (let i = 1; i < cuts.length; i++) {
    const b = row(cuts[i]),
      z = (cuts[i - 1] + cuts[i]) / 2,
      inBay = z > -478 && z < 309,
      d = Math.abs(z - seamZ);
    const lock = locks.some((l) => Math.abs(z - l) < 11.5),
      well = locks.some((l) => Math.abs(z - l) < 8.5);
    for (let j = 0; j < a.length - 1; j++) {
      let colour = 0xe9eaeb,
        type = 0;
      if (inBay && j < 2)
        colour = d < 0.16 ? 0x4b5359 : d < 0.45 ? 0x939ea5 : z < seamZ ? 0xdee2e4 : 0xe3e5e5;
      else if (inBay && j < 15) {
        colour = rail[j - 2];
        type = j === 2 || j === 14 ? 2 : 3;
        if (lock && j >= 5 && j <= 11) {
          const inner = well && j >= 7 && j <= 9;
          colour = inner ? 0x262f35 : j === 5 || j === 11 ? 0x74818a : 0x939ea5;
          type = inner ? 3 : 2;
        }
      }
      const q = [a[j], a[j + 1], b[j + 1], b[j]];
      K.tile("skin", q, colour, [0, -1, 0], type);
      K.tile(
        "skin",
        q.map(([x, y, w]) => [-x, y, w]),
        colour,
        [0, -1, 0],
        type,
      );
    }
    a = b;
  }
}
// ── TR-X05, crew transfer ───────────────────────────────────────────────────
// Seven equal tubes, because exactly six circles close round a seventh. The middle one
// is the storm shelter and the way through the ship. Round it crew tubes (white) and
// hydrogen (olive) alternate, so every crew tube has propellant on both sides; behind
// all of them stands one more bay of hydrogen, then the shield. Loads run only in the
// six outer grooves, tied by straps where the frames stand.
function createCrewShip(tier, kit) {
  const { armour, frameMetal, tankAlloy, dark, glazing, buildStern } = kit;
  const root = new Group();
  root.name = "ark-2";
  const K = formKit(tier),
    T = FLEET_TINT;
  const { pick, sheet, turn, tube, bar, box, plate, strap, at, pane, mix } = K;
  const SCALE = 0.2321,
    R = 35.5,
    PITCH = 76,
    DECK = 3 / SCALE;
  const deg = Math.PI / 180;
  const crew = [30, 150, 270],
    fuel = [90, 210, 330],
    grooves = [0, 60, 120, 180, 240, 300];
  const axisOf = (angle, r = PITCH) => [r * Math.cos(angle * deg), r * Math.sin(angle * deg)];
  const bayLength = 115,
    frames = [0, 1, 2, 3, 4, 5].map((k) => -310 + k * bayLength);
  const AFT = [-446, frames[0] - 4],
    FUEL = [frames[0] + 4, frames[4] - 5],
    CREW = [frames[0] + 4, frames[5] - 5];
  const SHIELD = [-477, -455];
  const segs = pick(24, 18, 12);
  const move = (x, y, z = 0) => new Matrix4().makeTranslation(x, y, z);

  // Domed vessel, dome depth 0.44 r as on every tank of the fleet.
  const head = (r, z, s, steps) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i / steps) * (Math.PI / 2);
      return s < 0
        ? [r * Math.sin(a), z + 0.44 * r * (1 - Math.cos(a))]
        : [r * Math.cos(a), z - 0.44 * r * (1 - Math.sin(a))];
    });
  const vessel = (r, z0, z1, rear, front, wrap, ends, bin) => {
    const steps = pick(4, 3, 2),
      d = 0.44 * r;
    if (rear)
      turn(
        bin,
        head(r, z0, -1, steps).map((p) => [...p, ends]),
        segs,
        { crease: 0.9, gore: 3 },
      );
    const a = z0 + (rear ? d : 0),
      b = z1 - (front ? d : 0);
    turn(
      bin,
      [
        [r, a, wrap],
        [r, b, wrap],
      ],
      segs,
      { gore: bin === "tank" ? 3 : 0 },
    );
    if (front)
      turn(
        bin,
        head(r, z1, 1, steps).map((p) => [...p, ends]),
        segs,
        { crease: 0.9, gore: 3 },
      );
  };

  // 1. Hydrogen: the full bay behind the crew, then the three long tanks between them.
  for (const angle of grooves.map((a) => a + 30)) {
    const [x, y] = axisOf(angle);
    at(move(x, y), () => {
      vessel(R, AFT[0], AFT[1], true, true, T.wrap, T.head, "tank");
      if (fuel.includes(angle)) vessel(R, FUEL[0], FUEL[1], true, true, T.wrap, T.head, "tank");
      const lines = fuel.includes(angle)
        ? [
            [AFT[0] + 15.6, AFT[1] - 15.6],
            [FUEL[0] + 15.6, FUEL[1] - 15.6],
          ]
        : [[AFT[0] + 15.6, AFT[1] - 15.6]];
      for (const [a, b] of lines) {
        for (const z of [a, b])
          turn(
            "frame",
            [
              [R - 1.4, z - 1.5],
              [R + 0.7, z - 1.5],
              [R + 0.7, z + 1.5],
              [R - 1.4, z + 1.5],
            ],
            segs,
            { colour: T.frame },
          );
        // Taped gores on the side that shows.
        if (tier !== "low")
          for (const da of [-50, 0, 50]) {
            const t = (angle + da) * deg;
            turn(
              "tankFine",
              [
                [R + 0.12, a + 2],
                [R + 0.12, b - 2],
              ],
              1,
              { from: t - 0.014, arc: 0.028, colour: 0xbdbcb0 },
            );
          }
      }
    });
  }
  at(move(0, 0), () => {
    turn(
      "tank",
      [
        [R, AFT[0] + 15, T.wrap],
        [R, AFT[1], T.wrap],
      ],
      pick(16, 12, 8),
    );
    // Thrust tube: carries the shield and the engines on the core.
    turn(
      "frame",
      [
        [34, SHIELD[1]],
        [34, AFT[0] + 16],
      ],
      pick(16, 12, 8),
      { colour: T.frame },
    );
  });
  // The three long tanks empty through the short ones behind them, and all six feed the
  // reactors through the shield.
  for (const angle of grooves.map((a) => a + 30)) {
    const [x, y] = axisOf(angle),
      joint = (a, b) => tube("tank", [x, y, a], [x, y, b], 3, pick(12, 8, 6), T.head);
    joint(SHIELD[1] - 0.2, AFT[0] + 0.6);
    if (fuel.includes(angle)) joint(AFT[1] - 0.6, FUEL[0] + 0.6);
  }

  // 2. Crew tubes: one set of bumper plates per bay, open joints under the straps.
  const plated = (z0, z1, facing, k, bin = "skin") => {
    const around = 6,
      gap = 0.012,
      cells = pick(4, 3, 2);
    for (let j = 0; j < around; j++) {
      const from = facing * deg + ((j - 0.5) / around) * Math.PI * 2 + gap,
        arc = (Math.PI * 2) / around - 2 * gap;
      const tone = 0.965 + 0.03 * Math.sin(k * 2.399 + j * 1.71);
      sheet(
        bin,
        (u, v) => {
          const t = from + arc * u;
          return [(R + 1) * Math.cos(t), (R + 1) * Math.sin(t), MathUtils.lerp(z0, z1, v)];
        },
        cells,
        1,
        {
          colour: new Color(j % 2 ? T.skinAlt : T.skin).multiplyScalar(tone),
          out: (p) => [p[0], p[1], 0],
          thickness: 1,
          edges: "vV",
          finish: 0.5 + 0.2 * Math.sin(k + j * 2.1),
        },
      );
    }
  };
  for (const [n, angle] of crew.entries()) {
    const [x, y] = axisOf(angle);
    at(move(x, y), () => {
      vessel(R - 0.4, CREW[0], CREW[1], true, true, T.skinLow, T.skin, "skin");
      for (let k = 0; k < 5; k++) {
        const z0 = k ? frames[k] + 4.6 : CREW[0] + 15,
          z1 = k < 4 ? frames[k + 1] - 4.6 : CREW[1] - 15.4;
        if (k > 0) plated(z0, z1, angle, k + n * 3);
        // Two window lines, one pane to a deck, only where people live.
        if (k > 0 && k !== 2)
          for (const da of [-24, 24])
            for (let d = 1; d * DECK < z1 - z0 - 4; d++) {
              const t = (angle + da) * deg,
                lit = (d * 7 + k * 3 + n * 5 + (da > 0 ? 2 : 0)) % 11 === 0;
              pane(
                lit ? "lit" : "glassFine",
                [(R + 1) * Math.cos(t), (R + 1) * Math.sin(t), z0 + d * DECK],
                [Math.cos(t), Math.sin(t), 0],
                [0, 0, 1],
                4.6,
                3,
                lit ? 0xffffff : T.frame,
                0.12,
              );
            }
      }
      // The bay next to the hydrogen wears a metre of water in a quilted jacket.
      const z0 = CREW[0] + 14,
        z1 = frames[1] - 4.6,
        around = 6,
        rows = 6,
        per = pick(2, 2, 1);
      sheet(
        "skin",
        (u, v) => {
          const t = angle * deg + (u - 0.5) * 200 * deg,
            a = (u * around) % 1,
            b = (v * rows) % 1;
          const swell =
            1.2 + 3 * Math.sqrt(Math.max(0, Math.sin(Math.PI * a) * Math.sin(Math.PI * b)));
          return [(R + swell) * Math.cos(t), (R + swell) * Math.sin(t), MathUtils.lerp(z0, z1, v)];
        },
        around * per,
        rows * per,
        {
          colour: 0xf4f0e6,
          out: (p) => [p[0], p[1], 0],
          tiles: [around, rows],
          thickness: 1.8,
          finish: 0.75,
          contact: 0.94,
        },
      );
    });
  }

  // 3. Frames, straps and the six longerons in the grooves.
  const hullLine = (list, r) => {
    // Taut line round equal circles whose centres stand at the given angles.
    const path = [],
      steps = pick(5, 4, 2);
    list.forEach((angle, i) => {
      const [x, y] = axisOf(angle),
        next = list[(i + 1) % list.length],
        last = list[(i + list.length - 1) % list.length];
      const into = ((((angle - last) % 360) + 360) % 360) / 2,
        out = ((((next - angle) % 360) + 360) % 360) / 2;
      for (let s = 0; s <= steps; s++) {
        const t = (angle - into + ((into + out) * s) / steps) * deg;
        path.push([x + r * Math.cos(t), y + r * Math.sin(t)]);
      }
    });
    return path;
  };
  for (const z of frames.slice(0, 5)) {
    strap(
      "frame",
      hullLine(
        grooves.map((a) => a + 30),
        R,
      ),
      z - 3.2,
      z + 3.2,
      3.2,
      T.frame,
    );
    for (const angle of grooves)
      at(new Matrix4().makeRotationZ(angle * deg).setPosition(0, 0, z - 2), () =>
        plate(
          "frame",
          [
            [68, -4],
            [82, -11],
            [101.8, -25],
            [101.8, 25],
            [82, 11],
            [68, 4],
          ],
          [],
          4,
          T.frameDim,
          { chamfer: 0.5 },
        ),
      );
  }
  // Ahead of the last tank the crew tubes stand free: one ring each, saddled on the centre tube.
  const front = CREW[1] - 26;
  turn(
    "frame",
    [
      [R + 1, front - 5],
      [R + 4, front - 5],
      [R + 4, front + 5],
      [R + 1, front + 5],
    ],
    pick(32, 24, 14),
    { colour: T.frame },
  );
  for (const angle of crew) {
    at(move(...axisOf(angle)), () =>
      turn(
        "frame",
        [
          [R + 1, front - 3.4],
          [R + 3, front - 3.4],
          [R + 3, front + 3.4],
          [R + 1, front + 3.4],
        ],
        segs,
        { colour: T.frame },
      ),
    );
    at(new Matrix4().makeRotationZ(angle * deg).setPosition(0, 0, front - 3), () =>
      plate(
        "frame",
        [
          [34, -20],
          [41, -20],
          [46, -26],
          [46, 26],
          [41, 20],
          [34, 20],
        ],
        [],
        6,
        T.frameDim,
        { chamfer: 0.5 },
      ),
    );
  }
  for (const angle of grooves) {
    const p = (z, r = 82) => [...axisOf(angle, r), z],
      up = [...axisOf(angle, 1), 0];
    bar("frame", p(SHIELD[1]), p(frames[4]), 7, 11, T.frame, { up });
    // Saddles between the short tanks, cut to their curve.
    const edge = [72, 78, 84, 88].map((r) => [
      r,
      PITCH / 2 + 0.4 - Math.sqrt(R * R - (r - PITCH * Math.cos(30 * deg)) ** 2),
    ]);
    for (const z of [AFT[0] + 20, AFT[1] - 20])
      at(new Matrix4().makeRotationZ(angle * deg).setPosition(0, 0, z - 3), () =>
        plate("frame", [...edge.map(([r, w]) => [r, -w]), ...edge.reverse()], [], 6, T.frameDim, {
          chamfer: 0.4,
        }),
      );
    // Bays without a tank beside them are braced; the thrust reaches the centre tube here.
    tube("frame", p(frames[4], 88), [...axisOf(angle, R + 2), front], 2.6, pick(8, 6, 5), T.frame);
  }

  // 4. Centre tube, unbroken from the hydrogen bay to the nose. Same belt of glass as the ring ship, 2.2 m high.
  const belt = 2.2 / SCALE,
    beltZ = 432;
  const neck = [AFT[1], 396];
  turn(
    "skin",
    [
      [R, neck[0]],
      [R, neck[1]],
    ],
    pick(40, 28, 16),
    { colour: T.skinLow },
  );
  plated(frames[5] + 4, 330, 30, 9);
  plated(331.5, neck[1] - 2, 30, 11);
  {
    const d0 = frames[5] + 4 + DECK;
    for (let d = 0; d < 9; d++)
      for (let a = 0; a < 8; a++) {
        if (d % 3 === 2) continue;
        const t = (a * 45 + 22.5) * deg,
          lit = (d * 5 + a * 7) % 23 === 0;
        pane(
          lit ? "lit" : "glassFine",
          [(R + 1) * Math.cos(t), (R + 1) * Math.sin(t), d0 + d * DECK],
          [Math.cos(t), Math.sin(t), 0],
          [0, 0, 1],
          4.6,
          3,
          lit ? 0xffffff : T.frame,
          0.12,
        );
      }
  }
  const noseSegs = pick(40, 28, 18);
  turn(
    "frame",
    [
      [R + 0.6, neck[1] - 3],
      [40.4, neck[1] - 3],
      [40.4, neck[1] + 1.5],
      [R + 0.6, neck[1] + 1.5],
    ],
    noseSegs,
    { colour: T.frame },
  );
  turn(
    "skin",
    [
      [36, 397.6],
      [40.6, 401],
      [42.4, 409],
      [42.8, 418],
      [42.8, beltZ - 0.8],
      [41.2, beltZ - 0.8],
    ],
    noseSegs,
    { colour: T.skin, crease: 0.5 },
  );
  turn(
    "glass",
    [
      [41.6, beltZ - 1],
      [41.6, beltZ + belt + 1],
    ],
    noseSegs,
    { colour: T.frame },
  );
  turn(
    "skin",
    [
      [41.2, beltZ + belt + 0.8],
      [42.6, beltZ + belt + 0.8],
      [41.6, 454],
      [39.4, 466],
      [36, 478],
      [31.6, 490],
      [26.2, 502],
      [20.6, 512],
      [17.4, 517.5],
      [15.6, 519.4],
      [12.6, 519.4],
      [12.6, 517],
      [0, 517],
    ],
    noseSegs,
    { colour: T.skin, crease: 0.5 },
  );
  if (tier !== "low")
    for (let i = 0; i < 60; i++) {
      const t = (i / 60) * Math.PI * 2;
      pane(
        "skinFine",
        [41.7 * Math.cos(t), 41.7 * Math.sin(t), beltZ + belt / 2],
        [Math.cos(t), Math.sin(t), 0],
        [0, 0, 1],
        0.8,
        belt + 1.6,
        T.skinAlt,
      );
    }
  turn(
    "frame",
    [
      [12.6, 518.6],
      [15.4, 518.6],
      [15.8, 520.6],
      [15, 523.4],
      [13.2, 524.6],
      [12, 523.6],
      [12, 518.6],
    ],
    pick(32, 22, 14),
    { colour: T.frame },
  );
  turn(
    "glass",
    [
      [12, 519.2],
      [0, 519.2],
    ],
    pick(24, 16, 10),
    { colour: T.frame },
  );

  // 5. H-01: the crew port on the upper starboard tube, where the landing craft docks.
  const portZ = (frames[2] + frames[3]) / 2,
    dir = [Math.cos(30 * deg), Math.sin(30 * deg), 0];
  const portFrame = new Matrix4()
    .makeBasis(new Vector3(0, 0, -1), new Vector3(-dir[1], dir[0], 0), new Vector3(...dir))
    .setPosition(...axisOf(30), portZ);
  // H-01 is 6.8 m across and docks with a ring of 2.1 m; one unit of this hull is 0.232 m. The
  // ring below has that size. It stands on a flat landing face as wide as the ferry.
  const ringSegs = pick(40, 28, 18);
  at(portFrame, () => {
    turn(
      "skin",
      [
        [17.5, 12],
        [17.5, 39.4],
        [16.6, 40.6],
        [6.6, 40.6],
      ],
      ringSegs,
      { colour: T.skin, crease: 0.5 },
    );
    turn(
      "frame",
      [
        [6.6, 40.2],
        [6.6, 41.6],
        [4.9, 43],
        [4.55, 43.6],
        [3.9, 43.6],
        [3.7, 43.2],
        [3.7, 41.8],
      ],
      ringSegs,
      { colour: T.frame },
    );
    turn(
      "void",
      [
        [3.7, 42.2],
        [2.9, 42.2],
      ],
      ringSegs,
      { colour: T.frame },
    );
    turn(
      "skin",
      [
        [2.9, 42],
        [2.9, 42.5],
        [2.6, 42.7],
        [0, 42.7],
      ],
      ringSegs,
      { colour: T.skinAlt, crease: 0.5 },
    );
    // Four stops on the rim of the face take the shoulder of the ferry.
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2 + Math.PI / 4;
      box(
        "frame",
        [13.6 * Math.cos(a), 13.6 * Math.sin(a), 41],
        [3.4, 1.8, 1.2],
        T.frameDark,
        new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a),
      );
    }
    bar("frame", [-1.7, 0, 42.8], [1.7, 0, 42.8], 0.25, 0.4, T.frame);
  });
  const label = new Group();
  label.name = "H-01-crew-transfer-port";
  portFrame.decompose(label.position, label.quaternion, label.scale);
  root.add(label);
  fitCargoStencil(label, "H-01", [[0, -9.8, 40.62, 3, 6.2]]);

  // 6. Shield bulkhead over the whole section, then the reactor bay.
  const hex = (r) =>
    [30, 90, 150, 210, 270, 330].flatMap((a) => [-9, 9].map((d) => axisOf(a + d, r)));
  const wall = (bin, r0, z0, r1, z1, colour, options) => {
    const a = hex(r0),
      b = hex(r1);
    a.forEach((p, i) => {
      const j = (i + 1) % 12,
        q = [
          [...p, z0],
          [...a[j], z0],
          [...b[j], z1],
          [...b[i], z1],
        ],
        c = mix(q[0], q[2], 0.5);
      K.tile(
        bin,
        q,
        typeof colour === "function" ? colour(i) : colour,
        [c[0], c[1], 0],
        options ?? 1,
      );
    });
  };
  const cap = (bin, r, z, s) => {
    const l = hex(r);
    for (let i = 1; i < 11; i++)
      K.tri(
        bin,
        [
          [...l[0], z],
          [...l[i], z],
          [...l[i + 1], z],
        ],
        Array(3).fill([0, 0, s]),
        T.frame,
      );
  };
  wall("black", 113, SHIELD[0], 113, SHIELD[1], T.frame, 0);
  cap("black", 113, SHIELD[0], -1);
  cap("black", 113, SHIELD[1], 1);
  for (const z of [SHIELD[0] - 1, (SHIELD[0] + SHIELD[1]) / 2 - 1, SHIELD[1] - 1]) {
    wall("frame", 113.9, z, 113.9, z + 2, T.frameDark, 0);
    const [a, b] = [hex(112.9), hex(113.9)];
    for (const [w, s] of [
      [z, -1],
      [z + 2, 1],
    ])
      a.forEach((p, i) => {
        const j = (i + 1) % 12;
        K.quad(
          "frame",
          [
            [...p, w],
            [...a[j], w],
            [...b[j], w],
            [...b[i], w],
          ],
          Array(4).fill([0, 0, s]),
          T.frameDark,
        );
      });
  }
  wall("skin", 90, -520, 109, SHIELD[0] + 0.2, (i) =>
    new Color(i % 2 ? T.skinAlt : T.skin).multiplyScalar(0.95 + 0.02 * Math.sin(i * 2.4)),
  );

  // 7. Thrusters in the two side grooves.
  const jetStations = [
    [frames[4], 104],
    [-412, 104],
  ];
  for (const [z, x] of jetStations)
    for (const side of [-1, 1]) box("frame", [side * 94, 0, z], [21, 13, 16], T.frameDim);
  const jets = createAttitudeJets(root, tier, jetStations, "escort");

  // Plugs in both ends of the joint between the two halves of the aft wall.
  for (const s of [-1, 1]) box("black", [0, s * 79.2, -519], [1.5, 1.6, 2.1], T.frame);
  const outlets = buildStern(root, 1, hex(90), -520);
  root.add(
    ...[
      K.mesh("skin", armour, "shield-hull"),
      K.mesh("skinFine", armour, "hull-small-plates", { fine: true, shadow: false }),
      K.mesh("frame", frameMetal, "groove-longerons-and-straps"),
      K.mesh("tank", tankAlloy, "hydrogen-tubes", { part: 2 }),
      K.mesh("tankFine", tankAlloy, "blanket-closures", { fine: true, shadow: false, part: 2 }),
      K.mesh("void", dark, "port-recess", { shadow: false }),
      K.mesh("black", dark, "reactor-shield-bulkhead", { part: 3 }),
      K.mesh("glass", glazing, "nose-window-belt", { shadow: false }),
      K.mesh("glassFine", glazing, "crew-windows", { fine: true, shadow: false, omit: true }),
      K.mesh("lit", kit.cabinGlow, "crew-windows-lit", { fine: true, shadow: false, omit: true }),
    ].filter(Boolean),
  );
  root.userData = {
    engineOutlets: outlets,
    joints: [],
    bridgeProfile: {
      base: -R,
      roof: R,
      deck: 0,
      panoramic: true,
      horizontalCoverageDegrees: 360,
      eyeY: 0,
      windowBottom: beltZ,
      windowTop: beltZ + belt,
      windowFacets: 60,
      cargoRoof: R,
      sightlineClearance: 0,
    },
    serviceBays: 0,
    accessHatches: 1,
    panels: 0,
    instances: 0,
    jets,
    kind: "migration",
    payloadRole: "crew-transfer",
    missionPayloads: [],
    payloadFrames: [],
    deployables: [],
  };
  updateWingDrives(root);
  markCrewShip(root, tier, { frames, R, axisOf });
  return root;
}
function markCrewShip(root, tier, { frames, R, axisOf }) {
  const b = markingBatch(root, tier, 60),
    skin = [root.getObjectByName("shield-hull")],
    deg = Math.PI / 180;
  for (const side of [-1, 1]) {
    // Read along the upper crew tubes, from outboard and above.
    const angle = side > 0 ? 30 : 150,
      [x, y] = axisOf(angle),
      out = [Math.cos(angle * deg), Math.sin(angle * deg)];
    const along = [0, 0, -side],
      up = [-out[1] * side, out[0] * side, 0];
    const p = (z, d) => [x + (R + 6) * out[0] + up[0] * d, y + (R + 6) * out[1] + up[1] * d, z];
    b.project("TR-X05", skin, p(frames[3] + 57, 3.4), along, up, 26, 7, true);
    b.project("TERRAFORMING_PROJECT", skin, p(frames[3] + 57, -3.2), along, up, 22.6, 2.4, true);
    b.project("ACCESS / 01", skin, p(frames[2] + 13, -8), along, up, 12, 2.1, true);
    b.project("HABITAT / SERVICE", skin, p(frames[4] + 40, -8), along, up, 17, 2.2, true);
  }
  b.finish();
}

// Stand-ins for the six ships: a position and attitude, nothing to draw.
function createShipPlaces(count = 6) {
  return Array.from({ length: count }, () => {
    const place = new Group();
    place.name = "ship-place";
    Object.assign(place.userData, {
      jets: [],
      deployables: [],
      engineOutlets: [],
      habitatRings: [],
    });
    return place;
  });
}

function createFleet(tier, count = 5, readableAccess = false) {
  const armour = shipMaterial("white", tier, { color: 0xf1e8d8, vertexColors: true });
  const steel = shipMaterial("steel", tier),
    dark = shipMaterial("thermal", tier),
    ivory = shipMaterial("white", tier, { color: 0xefe7d9 });
  const radiatorSurface = shipMaterial("titanium", tier, {
    color: 0x63717e,
    roughness: 0.67,
    metalness: 0.58,
  });
  const box = new RoundedBoxGeometry(1, 1, 1, 1, 0.055);
  // Fixed, aft-facing propulsion clusters. These proportions and finishes are
  // visual designs for the exhibition. Each outlet also locates its own light.
  const sternLayouts = [
    [
      [-72, 0, 21],
      [-38, 14, 10],
      [-38, -14, 10],
      [38, 14, 10],
      [38, -14, 10],
      [72, 0, 21],
    ],
    [
      [-38, 0, 22],
      [38, 0, 22],
    ],
    [
      [-69, 0, 15],
      [-23, 0, 15],
      [23, 0, 15],
      [69, 0, 15],
    ],
    [
      [-54, -3, 13],
      [0, 1, 23],
      [54, -3, 13],
    ],
    [
      [-38, 15, 12.5],
      [38, 15, 12.5],
      [-38, -15, 12.5],
      [38, -15, 12.5],
    ],
  ];
  const bellMetal = shipMaterial("titanium", tier, {
    color: 0xe8e3d6,
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.65,
  });
  const refractory = shipMaterial("thermal", tier, {
    color: 0xc1bfbd,
    vertexColors: true,
    roughness: 0.87,
    metalness: 0.17,
  });
  const buildStern = (root, index, surround, aftZ) => {
    const jackets = [],
      liners = [];
    const backZ = aftZ + 6;
    const outlets = sternLayouts[index].map(([x, y, radius]) => {
      const exit = aftZ - 5 - radius * 1.12;
      return {
        x,
        y,
        radius,
        exit,
        depth: backZ - exit,
        coreZ: exit + (backZ - exit) * CLUSTER_THROAT,
      };
    });
    function colorize(geometry, colorAt) {
      const position = geometry.attributes.position;
      const colors = new Float32Array(position.count * 3);
      const tint = new Color();
      for (let i = 0; i < position.count; i++) {
        tint.set(colorAt(i)).toArray(colors, i * 3);
      }
      geometry.setAttribute("color", new BufferAttribute(colors, 3));
      return geometry;
    }
    const polygon = (points) => new Shape(points.map(([x, y]) => new Vector2(x, y)));
    // The ceramic perimeter frames a segmented metallic heat shield. Its deep
    // backing closes the gaps between removable sectors while leaving the bores open.
    const edge = surround.map(([x, y]) => [x * 0.91, y * 0.9]);
    const perimeter = polygon(surround);
    perimeter.holes.push(polygon(edge));
    const plate = (shape, z, tint, sockets = []) => {
      const geometry = new ShapeGeometry(shape, tier === "low" ? 8 : 16);
      // ShapeGeometry faces +Z; the aft-facing shield needs outward winding.
      const indices = geometry.index.array;
      for (let i = 0; i < indices.length; i += 3)
        [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
      geometry.computeVertexNormals();
      const pos = geometry.attributes.position,
        uv = geometry.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 55, pos.getY(i) / 55);
      geometry.translate(0, 0, z);
      if (tint !== undefined) {
        const fresh = new Color(tint),
          stained = new Color(0x776e64);
        const sample = new Color();
        colorize(geometry, (i) => {
          let contact = 0;
          for (const { x, y, radius } of sockets) {
            const dx = pos.getX(i) - x,
              dy = pos.getY(i) - y;
            const falloff = Math.max(0, 1 - Math.max(0, Math.hypot(dx, dy) / radius - 0.72) / 0.95);
            contact = Math.max(
              contact,
              falloff * (0.58 + 0.13 * Math.cos(Math.atan2(dy, dx) * 2 + index)),
            );
          }
          return sample.copy(fresh).lerp(stained, contact);
        });
      }
      return geometry;
    };
    const rim = new Mesh(plate(perimeter, aftZ), ivory);
    rim.name = "aft-armour-perimeter";
    rim.castShadow = rim.receiveShadow = true;
    rim.userData.blueprintPart = 3;
    root.add(rim);
    const punch = (sheet, engines, ratio) => {
      for (const { x, y, radius } of engines) {
        const hole = new Path();
        hole.absarc(x, y, radius * ratio, 0, Math.PI * 2, true);
        sheet.holes.push(hole);
      }
      return sheet;
    };
    liners.push(plate(punch(polygon(edge), outlets, 0.49), aftZ + 1.6, 0x666361));
    const clipAt = (points, stop, keep) => {
      const clipped = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length];
        const aIn = (a[0] - stop) * keep >= 0,
          bIn = (b[0] - stop) * keep >= 0;
        if (aIn) clipped.push(a);
        if (aIn !== bIn)
          clipped.push([stop, a[1] + ((b[1] - a[1]) * (stop - a[0])) / (b[0] - a[0])]);
      }
      return clipped;
    };
    const seams = [[0], [0], [-46, 0, 46], [-31, 31], [0]][index];
    const ends = [-200, ...seams, 200];
    for (let i = 1; i < ends.length; i++) {
      const low = ends[i - 1] + 0.72,
        high = ends[i] - 0.72;
      const panel = clipAt(clipAt(edge, low, 1), high, -1);
      const apertures = outlets.filter((o) => o.x > low && o.x < high);
      jackets.push(
        plate(
          punch(polygon(panel), apertures, 0.73),
          aftZ - 0.12,
          i % 2 ? 0xa7aaa5 : 0xa0a4a1,
          apertures,
        ),
      );
    }
    for (const { x, y, radius, exit, depth } of outlets) {
      const sectors = { low: 16, mid: 24, high: 32 }[tier] - (radius < 14 ? 4 : 0);
      const turn = (sections) => {
        const profile = sections.map(([r, z]) => new Vector2(radius * r, z));
        const geometry = new LatheGeometry(profile, sectors);
        colorize(geometry, (i) => sections[i % sections.length][2]);
        geometry.rotateX(Math.PI / 2);
        geometry.translate(x, y, exit);
        geometry.normalizeNormals();
        return geometry;
      };
      const { jacket, lining } = clusterBell(depth);
      jackets.push(turn(jacket));
      const flange = aftZ - exit;
      jackets.push(
        turn([
          [0.24, flange - 0.6, 0x6f6c66],
          [0.62, flange - 1.6, 0x8a8882],
          [0.62, flange - 2.2, 0x9a958b],
          [0.75, flange - 2.2, 0xb1aaa0],
          [0.84, flange - 1.4, 0xa6a095],
          [0.85, flange + 0.35, 0x776f68],
        ]),
      );
      liners.push(turn(lining));
      const rear = new CircleGeometry(radius * 0.505, sectors);
      rear.rotateY(Math.PI);
      rear.translate(x, y, backZ);
      liners.push(colorize(rear, () => 0x554b44));
    }
    for (const [pieces, material, name] of [
      [jackets, bellMetal, "cluster-nozzle-jackets"],
      [liners, refractory, "cluster-nozzle-liners"],
    ]) {
      const geometry = mergeGeometries(pieces);
      pieces.forEach((piece) => piece.dispose());
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.blueprintPart = 3;
      root.add(mesh);
    }
    return outlets;
  };
  const skinned = (m) => ((m.userData.shieldRegister = true), m);
  const forms = {
    armour: skinned(armour),
    steel,
    dark,
    ivory,
    radiatorSurface,
    bellMetal,
    refractory,
    box,
    sternLayouts,
    buildStern,
    frameMetal: shipMaterial("steel", tier, {
      vertexColors: true,
      roughness: 0.4,
      metalness: 0.82,
    }),
    tankAlloy: shipMaterial("titanium", tier, {
      color: 0xe5e3da,
      roughness: 0.48,
      metalness: 0.54,
      vertexColors: true,
    }),
    glazing: new MeshPhysicalMaterial({
      color: 0x15313e,
      metalness: 0.2,
      roughness: 0.14,
      clearcoat: tier === "low" ? 0 : 1,
      clearcoatRoughness: 0.08,
    }),
    cabinGlow: new MeshStandardMaterial({
      color: 0x1f2429,
      emissive: 0xffb35c,
      emissiveIntensity: 1.5,
      roughness: 0.48,
    }),
    quilt: (() => {
      // Stuffed Whipple bumper: fabric layers stitched into quilted blankets.
      const q = aerospaceTextures("aerogel", tier),
        m = shipMaterial("white", tier, { color: 0xefece5 });
      m.map = q.color;
      m.roughnessMap = q.data;
      m.bumpMap = tier === "low" ? null : q.data;
      m.bumpScale = 9e-4;
      return m;
    })(),
    ice: Object.assign(
      new MeshStandardMaterial({ color: 0xb4c4c9, roughness: 0.3, metalness: 0 }),
      { name: "bumper-ice-layer" },
    ),
    chineRing: (w, h) => [
      [-w * 0.72, h],
      [w * 0.72, h],
      [w, h * 0.42],
      [w, -h * 0.45],
      [w * 0.67, -h],
      [-w * 0.67, -h],
      [-w, -h * 0.45],
      [-w, h * 0.42],
    ],
  };
  const create = (index) => {
    if (index === 0) return createCarrierShip(tier, forms);
    if (index === 1) return createCrewShip(tier, forms);
    return createSpineShip(index, tier, forms);
  };
  const fleet = Array.from({ length: count }, (_, i) => create(i));
  return fleet;
}

// works/first_dawn/cruciform-tail.js
var TAIL_RCS_STATION = Object.freeze([-366, 215.5]);
function addCruciformTail(ship, tier2) {
  const tail = new Group();
  tail.name = "cruciform-tail";
  tail.userData.blueprintPart = 3;
  tail.userData.role = "fixed-equipment-and-rcs-support";
  ship.add(tail);
  const skin = shipMaterial("titanium", tier2, {
    color: 8556698,
    roughness: 0.64,
    metalness: 0.58,
  });
  const edge = shipMaterial("white", tier2, {
    color: 11186353,
    roughness: 0.76,
  });
  const root = shipMaterial("steel", tier2, {
    color: 5792620,
    roughness: 0.56,
  });
  const insulation = shipMaterial("thermal", tier2, { color: 3160126 });
  const definitions = [
    {
      id: "dorsal",
      span: 170,
      corners: [
        [0, 65, -346],
        [0, 235, -414],
        [0, 235, -467],
        [0, 65, -471],
      ],
      normal: [1, 0, 0],
    },
    {
      id: "port",
      span: 64,
      corners: [
        [-183, 0, -330],
        [-247, 0, -354],
        [-247, 0, -386],
        [-183, 0, -394],
      ],
      normal: [0, 1, 0],
    },
    {
      id: "starboard",
      span: 64,
      corners: [
        [183, 0, -330],
        [247, 0, -354],
        [247, 0, -386],
        [183, 0, -394],
      ],
      normal: [0, 1, 0],
    },
    {
      id: "ventral",
      span: 24,
      corners: [
        [0, -55, -385],
        [0, -79, -410],
        [0, -79, -445],
        [0, -55, -453],
      ],
      normal: [1, 0, 0],
    },
  ];
  const size = 0.5;
  const mounts = [],
    fittings = [],
    seals = [],
    edgeCaps = [];
  const radialSegments = { high: 12, mid: 8, low: 6 }[tier2];
  const block2 = (parts, dimensions, position) =>
    parts.push(new BoxGeometry(...dimensions).translate(...position));
  const brace = (from, to, radius) => {
    const delta = to.clone().sub(from);
    const tube = new CylinderGeometry(radius, radius, delta.length(), radialSegments);
    tube.applyQuaternion(
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()),
    );
    tube.translate(...from.clone().add(to).multiplyScalar(0.5).toArray());
    fittings.push(tube);
  };
  for (const d of definitions) {
    const anchor = new Vector3(...d.corners[0])
      .add(new Vector3(...d.corners[3]))
      .multiplyScalar(0.5);
    d.corners = d.corners.map((p) =>
      new Vector3(...p).sub(anchor).multiplyScalar(size).add(anchor).toArray(),
    );
    const n = new Vector3(...d.normal),
      corners = d.corners.map((p) => new Vector3(...p));
    if (corners[1].clone().sub(corners[0]).cross(corners[3].clone().sub(corners[0])).dot(n) < 0)
      corners.reverse();
    const geometry = fabricatedPanel(
      corners.map((p) => p.clone().addScaledVector(n, -3 * size)),
      6 * size,
      1.05 * size,
    );
    const span = d.span * size;
    const radiusAt = (p) => (d.normal[0] ? Math.abs(p.y - anchor.y) : Math.abs(p.x - anchor.x));
    const halfThickness = (p) => MathUtils.lerp(3.5, 1, Math.min(1, radiusAt(p) / span));
    const point = new Vector3(),
      positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      point.addScaledVector(n, point.dot(n) * (halfThickness(point) / (3 * size) - 1));
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    geometry.computeVertexNormals();
    const uv = [],
      pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++)
      uv.push((d.normal[0] ? pos.getY(i) : pos.getX(i)) * 0.025, pos.getZ(i) * 0.045);
    geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    const fin = new Mesh(geometry, skin);
    fin.name = `tail-fin-${d.id}`;
    fin.castShadow = fin.receiveShadow = true;
    fin.userData = {
      blueprintPart: 3,
      span,
      role:
        d.id === "dorsal" ? "sensor-support" : d.id === "ventral" ? "service-keel" : "rcs-support",
    };
    tail.add(fin);
    const a = new Vector3(...d.corners[0]),
      b = new Vector3(...d.corners[1]);
    const aft = new Vector3(0, 0, -1.7 * size),
      caps = [];
    for (const face of [-1, 1]) {
      const points = [a.clone(), b.clone(), b.clone().add(aft), a.clone().add(aft)].map((p) =>
        p.addScaledVector(n, face * (halfThickness(p) + 0.035)),
      );
      const cross = points[1].clone().sub(points[0]).cross(points[3].clone().sub(points[0]));
      if (cross.dot(n) * face < 0) points.reverse();
      caps.push(fabricatedPanel(points, 0.12 * size, 0.025 * size));
    }
    edgeCaps.push(...caps);
    if (d.id !== "ventral") {
      const outward = new Vector3(...d.corners[1]).sub(anchor);
      outward.z = 0;
      outward.normalize();
      for (const face of [-1, 1]) {
        const seat = anchor.clone().addScaledVector(n, face * 5.2);
        seat.z += 7;
        const end = anchor.clone().addScaledVector(outward, span * 0.3);
        end.z += 2;
        end.addScaledVector(n, face * (halfThickness(end) + 0.6));
        brace(seat, end, d.id === "dorsal" ? 1.15 : 0.85);
      }
    }
  }
  tail.add(mergedShipDetail(edgeCaps, edge, "tail-edge-strips", 3));
  mounts.push(new BoxGeometry(13, 7, 64).translate(0, 64, -409));
  mounts.push(new BoxGeometry(12 * size, 7 * size, 68 * size).translate(0, -54.5, -419));
  for (const side of [-1, 1])
    mounts.push(new BoxGeometry(10, 10, 33).translate(side * 181, 0, -362));
  for (const side of [-1, 1]) {
    block2(fittings, [6, 8, 14], [side * 213, 0, TAIL_RCS_STATION[0]]);
    block2(seals, [1.3, 9, 15], [side * 209.5, 0, TAIL_RCS_STATION[0]]);
    block2(seals, [1.2, 10.6, 30], [side * 185, 0, -362]);
    if (tier2 !== "low")
      for (const dz2 of [-12, 12])
        for (const y of [-3.8, 3.8])
          block2(fittings, [1.8, 1.2, 1.2], [side * 186.2, y, -362 + dz2]);
  }
  block2(fittings, [9, 8, 16], [0, 149, -423]);
  block2(seals, [9.6, 1.3, 16.6], [0, 145, -423]);
  block2(seals, [6, 0.9, 10], [0, 153.2, -423]);
  block2(fittings, [8, 1.5, 13], [0, 154.5, -423]);
  block2(seals, [13.6, 1.1, 60], [0, 67, -409]);
  if (tier2 !== "low")
    for (const x of [-5, 5])
      for (const z of [-434, -409, -384]) block2(fittings, [1.4, 1.2, 1.4], [x, 68, z]);
  tail.add(mergedShipDetail([...mounts, ...fittings], root, "tail-load-path-and-equipment", 3));
  tail.add(mergedShipDetail(seals, insulation, "tail-thermal-breaks", 3));
  return tail;
}

// works/first_dawn/ring-markings.js
var materials = /* @__PURE__ */ new Map();
function modulePaint(tier2) {
  if (materials.has(tier2)) return materials.get(tier2);
  let map = null;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas"),
      scale = tier2 === "low" ? 1 : 2;
    canvas.width = 512 * scale;
    canvas.height = 512 * scale;
    const c = canvas.getContext("2d");
    c.scale(scale, scale);
    for (let i = 0; i < 48; i++) {
      const x = (i % 8) * 64,
        y = Math.floor(i / 8) * 64;
      c.fillStyle = "#202a31";
      c.fillRect(x + 3, y + 13, 58, 38);
      c.fillStyle = "#f1f3f2";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "700 13.5px Arial, sans-serif";
      c.fillText(`${i < 24 ? "A" : "B"}${String((i % 24) + 1).padStart(2, "0")}`, x + 32, y + 33);
    }
    map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = tier2 === "high" ? 8 : 2;
  }
  const material = new MeshStandardMaterial({
    map,
    roughness: 0.86,
    metalness: 0,
    alphaTest: 0.35,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.name = "ring-module-stencil-paint";
  material.userData.vehicleMarking = true;
  materials.set(tier2, material);
  return material;
}
function markArk(ship, tier) {
  const paint = markingBatch(ship, tier);
  const bow = [ship.getObjectByName("faceted-forward-pressure-section")];
  const jacket = [ship.getObjectByName("axial-propulsion-jacket")];
  const across = [1, 0, 0],
    aft = [0, 0, -1],
    up = [0, 1, 0];
  // Keep the dorsal pair between the pressure-section shoulders at 325 and 353.
  paint.project("TR-X06", bow, [0, 60, 342], across, aft, 9.2, 2.5, true);
  paint.project("HABITAT / SERVICE", bow, [0, 60, 339.1], across, aft, 7.4, 0.98, true);
  for (const side of [-1, 1]) {
    const right = [0, 0, -side],
      x = side * 60;
    paint.project("TR-X06", bow, [x, 13, 341.5], right, up, 8.4, 2.25, true);
    paint.project("TERRAFORMING_PROJECT", bow, [x, 10.3, 341.5], right, up, 7.4, 0.84, true);
    paint.project("ACCESS / 01", bow, [x, 10, 316.5], right, up, 4.5, 0.78, true);
    paint.project("RCS / KEEP CLEAR", bow, [x, -10, 389.5], right, up, 6.1, 0.75, true);
    // The small tail fins sit inside the jacket. Use its exposed panels between bands.
    paint.project(side < 0 ? "F2345" : "F1021", jacket, [x, 9.5, -435.5], right, up, 4.6, 1.55);
    paint.project("RCS / KEEP CLEAR", jacket, [x, -10, -400], right, up, 5.7, 0.72);
  }
  paint.project("TAIL / 06", jacket, [0, 60, -402], across, aft, 4.1, 0.86);
  paint.finish();

  // Centre the three local inspection codes between adjacent ribs and collar bands.
  const bell = ship.getObjectByName("engine-nozzle");
  const engine = markingBatch(bell, tier);
  const pitch = (2 * Math.PI) / { high: 20, mid: 14, low: 8 }[tier];
  const facet = (2 * Math.PI) / bell.geometry.parameters.segments;
  const { radius, length } = bell.parent.userData.outlet;
  for (const axis of [0, Math.PI / 2, Math.PI]) {
    // Align the middle row with a facet boundary so the ink follows both faces.
    const centre = (Math.floor(axis / pitch) + 0.5) * pitch;
    const a = Math.round(centre / facet) * facet;
    const c = Math.cos(a),
      s = Math.sin(a),
      sign = c < 0 ? -1 : 1;
    engine.project(
      "I62",
      [bell],
      [c * radius, s * radius, -length * 0.55],
      [0, 0, -sign],
      [-s * sign, c * sign, 0],
      2.8,
      1.65,
      false,
      0.045,
    );
  }
  engine.finish();
}
// One pitch reference for the rotating skin and the printed cassette IDs.
// Preserve the access opening while slimming the exposed expansion joints.
function ringCassettePlan(count) {
  const pitch = (2 * Math.PI) / count;
  const arc = pitch - 0.0075;
  const bayWidth = (pitch - 0.013) * 0.32;
  const sideWidth = (arc - bayWidth) * 0.5;
  return { arc, sideWidth, sideOffset: (bayWidth + sideWidth) * 0.5 };
}
function markRingModules(ship, tier2) {
  const count = tier2 === "low" ? 16 : 24,
    meshes = [];
  const { arc } = ringCassettePlan(count);
  const surfaceZ = 17.5 + (tier2 === "low" ? 0 : 0.24) + 0.05;
  for (const [ring, z] of HABITAT_RING_Z.entries()) {
    const positions = [],
      normals = [],
      uvs = [],
      labels = [];
    for (let j = 0; j < count; j++) {
      // Centre each tag on the wider cassette, or on the inner strip below an open bay.
      const openBay = j % (count / 4) === 0;
      const a = (j / count) * Math.PI * 2 - (openBay ? 0 : arc * 0.21),
        ca = Math.cos(a),
        sa = Math.sin(a),
        index = ring * 24 + j;
      const label = `${ring ? "B" : "A"}${String(j + 1).padStart(2, "0")}`;
      for (const face of [1, -1]) {
        const centre = new Vector3(
          ca * 165.75 * HABITAT_RING_SCALE[ring],
          sa * 165.75 * HABITAT_RING_SCALE[ring],
          z + face * surfaceZ,
        );
        const right = new Vector3(sa * face, -ca * face, 0),
          up = new Vector3(ca, sa, 0);
        const corners = [
          [-0.5, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
        ];
        for (const i of [0, 1, 2, 0, 2, 3]) {
          const [x, y] = corners[i],
            p = centre
              .clone()
              .addScaledVector(right, x * 3.35)
              .addScaledVector(up, y * 1.72);
          positions.push(p.x, p.y, p.z);
          normals.push(0, 0, face);
          uvs.push(
            ((index % 8) * 64 + (x + 0.5) * 64) / 512,
            1 - (Math.floor(index / 8) * 64 + (1 - (y + 0.5)) * 64) / 512,
          );
        }
        labels.push(label);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, modulePaint(tier2));
    mesh.name = "ring-module-numbers";
    mesh.receiveShadow = true;
    mesh.userData = {
      vehicleMarking: true,
      blueprintOmit: true,
      flightHardware: true,
      labels,
      moduleCount: count,
    };
    (ship.userData.habitatRings?.[ring] || ship).add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}

// works/first_dawn/reference-ark.js
function createReferenceArk(tier, readableAccess = false) {
  const detail = { high: 64, mid: 40, low: 24 }[tier];
  // Narrow edge highlights reveal structure during the close ring passage.
  // Low retains the silhouette while omitting bevel tessellation.
  const box = tier === "low" ? new BoxGeometry(1, 1, 1) : new RoundedBoxGeometry(1, 1, 1, 1, 0.025);
  const radial = tier === "high" ? 24 : tier === "mid" ? 16 : 12;
  const mats = [
    shipMaterial("white", tier, { color: 0xf1e8d8 }),
    shipMaterial("thermal", tier),
    shipMaterial("steel", tier),
    shipMaterial("white", tier, { color: 0xe0d9ca }),
    new MeshStandardMaterial({
      color: 0x9bafb6,
      emissive: 0x8caebc,
      emissiveIntensity: 0.28,
      roughness: 0.4,
    }),
    shipMaterial("foil", tier),
  ];

  {
    const ship = new Group();
    ship.name = "sf-migration-ark";
    const batches = mats.map(() => []),
      batchParts = mats.map(() => []),
      batchFine = mats.map(() => []),
      batchOwners = mats.map(() => []),
      matrix = new Matrix4();
    let blueprintPart = 4,
      serviceBays = 0,
      accessHatches = 0,
      partParent = ship;
    const habitatRings = [];
    function block(mat, x, y, z, w, h, d, q) {
      matrix.compose(new Vector3(x, y, z), q || new Quaternion(), new Vector3(w, h, d));
      batches[mat].push(matrix.clone());
      batchOwners[mat].push(partParent);
      batchParts[mat].push(blueprintPart);
      batchFine[mat].push(Math.min(w, h, d) <= 3);
    }
    function beam(a, b, r = 3, mat = 2) {
      const av2 = new Vector3(...a),
        bv2 = new Vector3(...b),
        delta = bv2.clone().sub(av2);
      block(
        mat,
        ...av2.add(bv2).multiplyScalar(0.5).toArray(),
        r,
        delta.length(),
        r,
        new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()),
      );
    }
    function mesh(geo, mat, x, y, z) {
      const m = new Mesh(geo, mats[mat]);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = mat !== 4;
      m.userData.blueprintPart = blueprintPart;
      m.userData.blueprintOmit = mat === 4;
      partParent.add(m);
      return m;
    }
    // Fixed axial spine. Only the reach ahead of the first journal changes.
    // Terminate the last diagonal at the capsule bulkhead, clear of the tanks.
    const bulkhead = 296,
      tip = 460;
    const trussEnd = bulkhead + 2;
    block(1, 0, 0, (trussEnd - 467) / 2, 18, 14, trussEnd + 467);
    for (const side of [-1, 1]) {
      for (const level of [-1, 1])
        beam([side * 28, level * 25, -453], [side * 28, level * 25, trussEnd], 5);
      for (let bay = 0; bay < 10; bay++) {
        const z = -440 + bay * 72,
          next = bay === 9 ? bulkhead : z + 72;
        const rise = bay % 2 === 0 ? 25 : -25;
        beam([side * 28, rise, z], [side * 28, -rise, next], 3.2);
        block(2, side * 28, 0, z, 4.2, 50, 4.2);
      }
      block(2, side * 28, 0, bulkhead, 4.2, 50, 4.2);
    }
    block(0, 0, 28, (trussEnd - 420) / 2, 61, 5.5, trussEnd + 420);

    // Rolled shoulder, gradual ogive and a recessed pressure door. Preserve
    // the 65-unit beam radius while shortening the nose-to-ring distance 20%.
    const noseProfile = [
      [0, bulkhead],
      [46, bulkhead],
      [52, 298],
      [58, 303],
      [62.4, 311],
      [64.5, 319],
      [65, 325],
      [65, 338],
      [63.5, 353],
      [60, 370],
      [55, 388],
      [48, 407],
      [40, 425],
      [32, 440],
      [25, 452],
      [21, 458],
      [19.5, tip],
      [15, tip],
      [15, tip - 3],
      [0, tip - 3],
    ];
    const sectors = { high: 48, mid: 36, low: 24 }[tier];
    const nose = new LatheGeometry(
      noseProfile.map(([r, z]) => new Vector2(r, z)),
      sectors,
    );
    nose.rotateX(Math.PI / 2);
    mesh(nose, 0, 0, 0, 0).name = "faceted-forward-pressure-section";
    const dockingSeal = mesh(new TorusGeometry(16.6, 1.9, 8, sectors), 2, 0, 0, tip + 0.3);
    dockingSeal.name = "stationary-axial-docking-collar";
    const hatch = new CylinderGeometry(14.65, 14.65, 2.3, sectors);
    hatch.rotateX(Math.PI / 2);
    mesh(hatch, 1, 0, 0, tip - 2).name = "stationary-axial-pressure-hatch";
    blueprintPart = 1;
    const pressureDetails = [];
    // Three exposed pressure cylinders on each side leave free annular paths
    // around the two spoke planes. Both ends remain attached to the fixed truss.
    const tankGeometry = pressureVesselGeometry(33, 136, tier);
    const alloy = shipMaterial("titanium", tier, {
      color: 0xe5e3da,
      roughness: 0.48,
      metalness: 0.54,
      vertexColors: true,
    });
    // The formed heads and wrapped barrel share a weld land at each shoulder.
    const vesselPos = tankGeometry.attributes.position;
    const shellColours = new Float32Array(vesselPos.count * 3);
    const wrap = new Color(0xdddcd1),
      head = new Color(0xa9b3b6),
      finish = new Color();
    for (let i = 0; i < vesselPos.count; i++) {
      const station = Math.abs(vesselPos.getZ(i));
      const blend = MathUtils.smoothstep(station, 51, 58);
      finish
        .copy(wrap)
        .lerp(head, blend)
        .toArray(shellColours, i * 3);
    }
    tankGeometry.setAttribute("color", new Float32BufferAttribute(shellColours, 3));
    for (const side of [-1, 1])
      for (const z of [-240, -28, 207]) {
        const x = side * 69,
          y = -5;
        const tank = mesh(tankGeometry, 3, x, y, z);
        tank.name = "pressure-module";
        tank.material = alloy;
        for (const fitting of pressureVesselFittings(33, 136, tier, true)) {
          fitting.translate(x, y, z);
          pressureDetails.push(fitting);
        }
        for (const dz of [-46, 46]) {
          beam([side * 28, -25, z + dz], [x, -21, z + dz], 7);
          block(1, x, -35, z + dz, 28, 5, 11);
        }
      }
    ship.add(mergedShipDetail(pressureDetails, mats[2], "pressure-module-straps-and-welds", 1));
    blueprintPart = 0;
    const bearings = [];
    for (const [ringIndex, z] of HABITAT_RING_Z.entries()) {
      const radiusScale = HABITAT_RING_SCALE[ringIndex],
        rim = (r) => r * radiusScale;
      const ring = new Group();
      ring.name = z > 0 ? "habitat-ring-A" : "habitat-ring-B";
      ring.userData.axialPosition = z;
      ship.add(ring);
      habitatRings.push(ring);
      partParent = ring;
      const shields = [],
        edgeBands = [],
        backs = [],
        hubs = [],
        spokes = [];
      // Each slender tube ends in two turned sockets. A single continuous
      // profile prevents overlapping sleeves and keeps the circular cross section.
      const spokeLength = rim(164) - 59;
      const socketProfile = [
        [9.3, 0],
        [9.3, 8.5],
        [8.8, 10],
        [5.4, 15],
        [4.7, 18],
        [4.7, spokeLength - 18],
        [5.2, spokeLength - 15],
        [9.7, spokeLength - 8],
        [10.4, spokeLength - 6],
        [10.4, spokeLength],
        [3.45, spokeLength],
        [3.45, 0],
        [9.3, 0],
      ];
      const spoke = new LatheGeometry(
        socketProfile.map(([r, t]) => new Vector2(r, t)),
        { high: 20, mid: 16, low: 10 }[tier],
      );
      spoke.translate(0, 59, z);
      mesh(new TorusGeometry(rim(176), 10, 6, detail), 1, 0, 0, z);
      mesh(new TorusGeometry(rim(193), 3, 5, detail), 2, 0, 0, z);
      const segments = tier === "low" ? 16 : 24;
      const { arc, sideWidth, sideOffset } = ringCassettePlan(segments);
      const jointGap = 0.0038; // Radians. Both 0.24-unit bevels still clear at the inner edge.
      // FRAME DRAG. With the two 80 s rotations, these two physical plates
      // cross in projection near 57 s. The forward ring hides the aft mark.
      // On the 16-sector shell the aft mark uses the narrower of the two plates.
      const datumIndex = Math.round(((ringIndex === 0 ? 5 : 1) * segments) / 12);
      const narrowDatum = segments === 16 && ringIndex === 1;
      const datumPaint = new Color(ringIndex === 0 ? 0xba7944 : 0x536d7f);
      for (let j = 0; j < segments; j++) {
        const a = (j / segments) * Math.PI * 2,
          q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a);
        const openBay = j % (segments / 4) === 0;
        const shieldPieces = openBay
          ? [
              [161.5, 170, a, arc],
              [182, 190.5, a, arc],
              [170, 182, a - sideOffset, sideWidth],
              [170, 182, a + sideOffset, sideWidth],
            ]
          : [
              [161.5, 190.5, a - arc * 0.21, arc * 0.58 - jointGap],
              [161.5, 190.5, a + arc * 0.29, arc * 0.42 - jointGap],
            ];
        if (!openBay) {
          // The narrow sheet-metal joint exposes a recessed dark closure strip.
          const closure = ringShieldGeometry(rim(162), rim(190), 32, a + arc * 0.08, 0.021, tier);
          backs.push(closure.translate(0, 0, z));
        }
        for (const [inner, outer, angle, width] of shieldPieces) {
          const shield = ringShieldGeometry(rim(inner), rim(outer), 35, angle, width, tier);
          // Index the cassette beside each access bay, never the open hatch.
          const offset = ringIndex === 0 ? 1 : segments / 4 - 1;
          const datum = j === datumIndex && !openBay && angle > a === narrowDatum;
          if (datum) ring.userData.datum = { slot: j + 1, angle, width };
          const paint = !datum && j % (segments / 4) === offset && angle > a;
          registerRingShield(shield, rim(inner), rim(outer), angle, width, paint);
          shield.translate(0, 0, z);
          // One restrained finish value per fabricated cassette, including its rim strips.
          const finish = datum ? 0.76 : 0.5 + 0.18 * Math.sin(j * 2.399 + ringIndex * 1.73);
          shield.setAttribute(
            "shieldFinish",
            new Float32BufferAttribute(
              new Float32Array(shield.attributes.position.count).fill(finish),
              1,
            ),
          );
          const colors = new Float32Array(shield.attributes.position.count * 3).fill(1);
          const panelShade = datum
            ? datumPaint
            : new Color(!openBay && angle > a ? 0xedefe8 : 0xfffdf5);
          for (let k = 0; k < colors.length; k += 3) panelShade.toArray(colors, k);
          shield.setAttribute("color", new Float32BufferAttribute(colors, 3));
          shields.push(shield);
        }
        if (openBay) {
          const backing = ringShieldGeometry(rim(166), rim(186), 23, a, arc * 0.76, tier);
          backing.translate(0, 0, z);
          backs.push(backing);
          for (const sign of [-1, 1]) {
            const p = new Vector3(rim(176) * Math.cos(a), rim(176) * Math.sin(a), z + sign * 11.3);
            const faceQ =
              sign === 1
                ? q
                : q
                    .clone()
                    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI));
            serviceHatch(
              (kind, ...args) => block({ steel: 2, dark: 1, paint: 3 }[kind], ...args),
              p,
              faceQ,
              tier,
              readableAccess && ringIndex === 1 && j === segments / 2 && sign === -1,
            );
            accessHatches++;
          }
          serviceBays++;
        }
        const band = ringShieldGeometry(rim(190.5), rim(192.3), 31, a, arc - 0.006, tier);
        band.translate(0, 0, z);
        edgeBands.push(band);
        // Recessed service plate and paired latches share the cassette orientation.
        const equipmentSector = j % (segments / 4) === Math.floor(segments / 8);
        if (!openBay && equipmentSector) {
          block(1, rim(176) * Math.cos(a), rim(176) * Math.sin(a), z + 17.8, 11, 16, 1.0, q);
          block(3, rim(176) * Math.cos(a), rim(176) * Math.sin(a), z + 18.5, 9.4, 14.4, 0.7, q);
          if (tier !== "low")
            for (const delta of [-0.034, 0.034])
              block(
                2,
                rim(176) * Math.cos(a + delta),
                rim(176) * Math.sin(a + delta),
                z + 19,
                1.5,
                1.5,
                0.8,
                q,
              );
          block(4, rim(176) * Math.cos(a), rim(176) * Math.sin(a), z + 18, 3, 0.65, 1, q);
        }
      }
      // Each spoke seats into an annular hub and a rim shoe, closing its load path.
      for (const dz of [-9, 9]) {
        const hub = ringShieldGeometry(56, 68, 4, 0, Math.PI * 2, tier);
        hub.translate(0, 0, z + dz);
        hubs.push(hub);
      }
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3;
        spokes.push(spoke.clone().rotateZ(a - Math.PI / 2));
      }
      spoke.dispose();
      const tubularSpokes = mergedShipDetail(spokes, mats[2], "tubular-ring-spokes", 0);
      tubularSpokes.userData.spokeCount = 6;
      tubularSpokes.userData.section = "circular-hollow";
      ring.add(tubularSpokes);
      ring.add(mergedShipDetail(hubs, mats[2], "habitat-spoke-hubs", 0));
      const backing = mergedShipDetail(backs, mats[1], "recessed-ring-pressure-backs", 0);
      backing.userData.blueprintOmit = true; // Covered by the exterior shield in the assembly drawing.
      ring.add(backing);
      const skin = mats[0].clone();
      skin.vertexColors = true;
      const cassetteShields = mergedShipDetail(shields, skin, "curved-habitat-shields", 0);
      if (readableAccess && ringIndex === 1) cassetteShields.userData.inspectionBayCount = segments;
      ring.add(cassetteShields);
      const edgeTrim = mergedShipDetail(edgeBands, mats[3], "habitat-shield-edge-bands", 0);
      edgeTrim.userData.blueprintOmit = true;
      ring.add(edgeTrim);
      // Fixed journal and four adapters close the load path to the axial frame.
      // A radial gap separates this housing from the rotating hub's inner edge.
      const bearing = ringShieldGeometry(48, 55.2, 20, 0, Math.PI * 2, tier);
      bearing.translate(0, 0, z);
      bearings.push(bearing);
      partParent = ship;
      // The coloured cassette on each moving ring passes the fixed white
      // index on the nearest spoke support. Keep clear of the 56-unit bore.
      const indexSide = ringIndex === 0 ? 1 : -1;
      for (const face of [-1, 1]) {
        block(0, 42 * indexSide, 0, z + 8.1 * face, 11.5, 4.2, 0.36);
        block(0, 51.8 * indexSide, 0, z + 10.88 * face, 6.2, 4.2, 0.36);
      }
      for (let j = 0; j < 4; j++) {
        const a = (j * Math.PI) / 2,
          q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a);
        // Radius 5 seats in the fixed 18 × 14 axial spine; radius 51 seats
        // inside the journal. No part of this support crosses the rotor bore.
        block(2, 28 * Math.cos(a), 28 * Math.sin(a), z, 46, 8, 16, q);
      }
    }
    ship.add(mergedShipDetail(bearings, mats[1], "stationary-ring-bearing-housings", 0));
    const seals = [];
    for (const z of HABITAT_RING_Z) {
      for (const dz of [-10.2, 10.2]) {
        // Stationary retaining lips retain radial clearance from the rotating 56-unit bore.
        // Allow for both bevels and the polygonal rotor's minimum radius.
        const lip = ringShieldGeometry(52, 55.15, 1.2, 0, Math.PI * 2, tier);
        lip.translate(0, 0, z + dz);
        seals.push(lip);
      }
    }
    // Fixed dark journal, narrow metal retaining lips and the brighter rotating
    // hub reveal the existing bearing clearance without enlarging the mechanism.
    ship.add(mergedShipDetail(seals, mats[2], "stationary-hub-seal-lips", 0));
    partParent = ship;
    blueprintPart = 3;
    const propulsionProfile = [
      [39, -478],
      [44, -478],
      [58, -457],
      [62, -410],
      [57, -370],
      [38, -343],
      [0, -343],
    ];
    const propulsion = new LatheGeometry(
      propulsionProfile.map(([r, z]) => new Vector2(r, z)),
      radial,
    );
    propulsion.rotateX(Math.PI / 2);
    mesh(propulsion, 1, 0, 0, 0).name = "axial-propulsion-jacket";
    // Reactor engines keep the current layout. Each core sits just forward of its
    // bell throat behind a W/LiH frustum whose 49.7 deg umbra covers both rings,
    // the pressure modules and the truss (shield mass approximate, review 12-10).
    {
      const shieldParts = [],
        vesselParts = [],
        finParts = [];
      const cores = [[0, 0, 3, 1.5]];
      for (let i = 0; i < 8; i++) {
        const angle = ((i + 0.5) * Math.PI) / 4;
        cores.push([72 * Math.cos(angle), 72 * Math.sin(angle), 1.8, 0.9]);
      }
      const K = 1.18,
        coreZ = -462;
      for (const [x, y, size, rc] of cores) {
        const z0 = coreZ + size,
          z1 = coreZ + 2.4 * size;
        const r0 = rc + K * size,
          r1 = rc + K * 2.4 * size;
        const shield = new LatheGeometry(
          [
            [0, z0],
            [r0, z0],
            [r1, z1],
            [r1 * 0.985, z1 + 0.12],
            [0, z1 + 0.12],
          ].map(([r, z]) => new Vector2(r, z)),
          radial,
        );
        shield.rotateX(Math.PI / 2);
        shieldParts.push(shield.translate(x, y, 0));
        const vessel = new LatheGeometry(
          [
            [0, -0.8],
            [0.92, -0.8],
            [1.15, -0.55],
            [1.15, 0.55],
            [0.92, 0.9],
            [0, 0.9],
          ].map(([r, z]) => new Vector2(r * rc, coreZ + z * size)),
          Math.max(10, radial >> 1),
        );
        vessel.rotateX(Math.PI / 2);
        vesselParts.push(vessel.translate(x, y, 0));
      }
      ship.add(mergedShipDetail(shieldParts, mats[2], "reactor-shield-frusta", 3));
      ship.add(mergedShipDetail(vesselParts, mats[1], "reactor-pressure-vessels", 3));
      // Two radiator fins on the spine centreline, about 20 x 106 m each (4,240 m2
      // for an assumed 24 MW at 500 K), six panels on a root header. None existed
      // before the reactor change.
      for (const [rootY, dir] of [
        [30.75, 1],
        [-7, -1],
      ]) {
        const header = new BoxGeometry(2.2, 1.6, 110);
        finParts.push(header.translate(0, rootY + dir * 0.8, -335 + 54.3));
        for (let k = 0; k < 6; k++) {
          const panel = new BoxGeometry(0.7, 18.8, 17.4);
          finParts.push(panel.translate(0, rootY + dir * 10.6, -335 + 9.05 + k * 18.1));
        }
      }
      const finFinish = shipMaterial("titanium", tier, {
        color: 0x63717e,
        roughness: 0.67,
        metalness: 0.58,
      });
      ship.add(mergedShipDetail(finParts, finFinish, "spine-radiator-fins", 3));
    }
    for (const z of [-389, -420, -451]) {
      const i = propulsionProfile.findIndex(([, station]) => station >= z);
      const [r0, z0] = propulsionProfile[i - 1],
        [r1, z1] = propulsionProfile[i];
      const jacketRadius = MathUtils.lerp(r0, r1, (z - z0) / (z1 - z0));
      const band = new TorusGeometry(jacketRadius + 0.6, 1.65, 6, radial);
      mesh(band, 2, 0, 0, z);
    }
    // A common thrust frame seats the primary bell and eight smaller axial
    // engines. The independent attitude valves remain forward on the hull.
    const primary = {
      role: "primary",
      x: 0,
      y: 0,
      radius: 49,
      depth: 60,
      exit: -534,
      coreZ: -491,
      maxPlumeLength: 500,
    };
    const outlets = [primary];
    const nozzle = nozzleAssembly(tier, primary.radius, primary.depth, mats[2], mats[1]);
    nozzle.position.z = primary.exit + primary.depth;
    nozzle.traverse((node) => {
      node.userData.blueprintPart = 3;
      if (node.name === "nozzle-bolted-flange" || node.name === "nozzle-jacket-bands")
        node.userData.blueprintOmit = true;
    });
    ship.add(nozzle);

    const hotMetal = shipMaterial("titanium", tier, {
      color: 0xe5e1d8,
      roughness: 0.45,
      metalness: 0.72,
      vertexColors: true,
    });
    const bell = nozzle.getObjectByName("engine-nozzle");
    bell.material[0] = hotMetal;
    bell.material[1].vertexColors = true;
    const mainPositions = bell.geometry.attributes.position;
    const mainColor = new Float32Array(mainPositions.count * 3);
    const cool = new Color(0xe1e1de),
      oxide = new Color(0x937c70);
    const heated = new Color();
    for (let i = 0; i < mainPositions.count; i++) {
      const station = -mainPositions.getZ(i) / primary.depth;
      const angle = Math.atan2(mainPositions.getY(i), mainPositions.getX(i));
      const band = Math.exp(-((station - 0.82) ** 2) / 0.017) * (0.78 + 0.16 * Math.cos(4 * angle));
      heated
        .copy(cool)
        .lerp(oxide, band)
        .toArray(mainColor, i * 3);
    }
    bell.geometry.setAttribute("color", new Float32BufferAttribute(mainColor, 3));

    const faces = [],
      liners = [],
      seats = [];
    const assistSegments = { high: 28, mid: 20, low: 14 }[tier];
    // Go down the outer jacket to the rolled lip and back up the bore. The
    // liner and its recessed injector face have real depth when the engines idle.
    const assistSection = [
      [5.7, 0, 0xaba99e],
      [6.25, 4, 0xc2c3be],
      [6.15, 10, 0xada99d],
      [7.7, 19, 0xb4aca3],
      [9.6, 26.8, 0x93817c],
      [11.65, 32.15, 0x9a8573],
      [11.8, 32.8, 0xc6b9a5],
      [11.55, 33, 0xd2c9b4],
      [10.65, 32.8, 0xb5a88c],
      [10.4, 31.8, 0x695e58],
      [9.65, 29.5, 0x7d6e63],
      [9.54, 29.0, 0x474342],
      [8.15, 24, 0x403b3a],
      [5.9, 15, 0x403c3a],
      [3.85, 6, 0x312f2d],
      [3.85, 0, 0x302e2d],
      [5.7, 0, 0x6b6763],
    ];
    const assistBell = new LatheGeometry(
      assistSection.map(([r, z]) => new Vector2(r, z)),
      assistSegments,
    );
    assistBell.rotateX(-Math.PI / 2);
    const tint = assistSection.map((s) => new Color(s[2]));
    const colours = new Float32Array(assistBell.attributes.position.count * 3);
    for (let i = 0; i < assistBell.attributes.position.count; i++)
      tint[i % tint.length].toArray(colours, i * 3);
    assistBell.setAttribute("color", new Float32BufferAttribute(colours, 3));

    // Clipped panel shoulders leave expansion joints between the eight sectors.
    // An extruded hole in each sector locates its engine; the plate cannot cap its bore.
    const frameProfile = [
      [42, -14.2],
      [58, -21.4],
      [76, -20.4],
      [86, -12.5],
      [86, 12.5],
      [76, 20.4],
      [58, 21.4],
      [42, 14.2],
    ];
    const frameSector = new Shape(frameProfile.map(([r, t]) => new Vector2(r, t)));
    const opening = new Path();
    opening.absarc(72, 0, 7.65, 0, Math.PI * 2, true);
    frameSector.holes.push(opening);
    const sectorGeometry = new ExtrudeGeometry(frameSector, {
      depth: 8,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.5,
      bevelThickness: 0.5,
      curveSegments: tier === "low" ? 6 : 10,
    });
    const uv = sectorGeometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 40, uv.getY(i) / 40);

    for (let i = 0; i < 8; i++) {
      const angle = ((i + 0.5) * Math.PI) / 4;
      const x = 72 * Math.cos(angle),
        y = 72 * Math.sin(angle);
      outlets.push({
        role: "axial-assist",
        x,
        y,
        radius: 11.8,
        depth: 33,
        exit: -502,
        coreZ: -480.5,
        coreWidth: 8.5,
        coreHeight: 8.5,
        maxPlumeLength: 112,
      });
      faces.push(sectorGeometry.clone().rotateZ(angle).translate(0, 0, -469));
      liners.push(assistBell.clone().translate(x, y, -469));
      const flange = new LatheGeometry(
        [
          [7.8, -5.5],
          [7.8, 0.3],
          [7, 1.6],
          [5.8, 1.6],
          [4.05, 0.4],
          [4.05, -5.5],
          [7.8, -5.5],
        ].map(([r, depth]) => new Vector2(r, depth)),
        assistSegments,
      );
      seats.push(flange.rotateX(-Math.PI / 2).translate(x, y, -469));
      const injector = new CylinderGeometry(3.9, 3.9, 1.25, assistSegments);
      injector.rotateX(Math.PI / 2);
      seats.push(injector.translate(x, y, -467.3));
      // One pair of opposed fasteners ties the outer edge into its load frame.
      for (const side of [-1, 1]) {
        const bolt = new CylinderGeometry(1.5, 1.6, 1.25, 6);
        bolt.rotateX(Math.PI / 2);
        seats.push(
          bolt.translate(
            78 * Math.cos(angle) - side * 11 * Math.sin(angle),
            78 * Math.sin(angle) + side * 11 * Math.cos(angle),
            -469.85,
          ),
        );
      }
    }
    sectorGeometry.dispose();
    assistBell.dispose();
    const frameFinish = shipMaterial("titanium", tier, {
      color: 0xb8b9b1,
      roughness: 0.54,
      metalness: 0.64,
    });
    ship.add(mergedShipDetail(faces, frameFinish, "aft-segmented-thrust-frame", 3));
    ship.add(mergedShipDetail(liners, hotMetal, "eight-axial-assist-bells", 3));
    const injectorSeats = mergedShipDetail(seats, mats[1], "axial-engine-seats-and-injectors", 3);
    injectorSeats.userData.blueprintOmit = true;
    ship.add(injectorSeats);
    ship.userData.engineOutlets = outlets;
    const tail = addCruciformTail(ship, tier);
    tail.traverse((node) => {
      if (node.isMesh) node.userData.blueprintPart = 2;
    });
    tail.scale.setScalar(0.3);
    tail.position.z = -290;
    const jets = createAttitudeJets(
      ship,
      tier,
      [
        [389.5, 53],
        [-400, 63.8],
      ],
      "habitat",
    );
    const deployables = [];
    blueprintPart = 4;
    // Low four-way sensor head on the stationary forward deck. The foot
    // straddles a frame node; the head stays between the rotor and capsule.
    const mastZ = 223;
    block(2, 0, 31.8, mastZ, 25, 3.5, 24);
    block(1, 0, 58, mastZ, 13, 52, 15);
    block(2, 0, 84, mastZ, 17, 6, 17);
    block(3, 0, 91, mastZ, 16, 18, 16);
    for (const side of [-1, 1]) {
      block(0, side * 18, 89, mastZ, 22, 11.5, 14);
      block(0, 0, 89, mastZ + side * 16, 14, 11.5, 18);
    }
    const fineBox = new BoxGeometry(1, 1, 1);
    batches.forEach((arr, k) => {
      for (const owner of [ship, ...habitatRings])
        for (const fine of [false, true]) {
          const selected = arr
            .map((m, i) => i)
            .filter((i) => batchFine[k][i] === fine && batchOwners[k][i] === owner);
          if (!selected.length) continue;
          const formed = !fine && k === 2;
          const inst = formed
            ? formedMemberBatch(
                selected.map((i) => arr[i]),
                mats[k],
                tier,
                selected.map((i) => batchParts[k][i]),
              )
            : new InstancedMesh(fine ? fineBox : box, mats[k], selected.length);
          inst.userData.blueprintParts = selected.map((i) => batchParts[k][i]);
          inst.userData.blueprintFine = selected.map((i) => batchFine[k][i]);
          inst.userData.blueprintBox = true;
          inst.userData.distantOmit = fine;
          inst.userData.blueprintOmit = k === 4;
          if (!formed) {
            selected.forEach((i, j) => inst.setMatrixAt(j, arr[i]));
            inst.instanceMatrix.needsUpdate = true;
          }
          inst.castShadow = inst.receiveShadow = k !== 4;
          if (inst.isInstancedMesh) inst.computeBoundingSphere();
          owner.add(inst);
        }
    });
    ship.userData = {
      engineOutlets: ship.userData.engineOutlets,
      jets,
      deployables,
      habitatRings,
      serviceBays,
      accessHatches,
      kind: "migration-ark",
      design: "tapered pressure capsule / twin habitat rings / axial keel",
    };
    markArk(ship, tier);
    markRingModules(ship, tier);
    return ship;
  }
}

// works/first_dawn/atmosphere.js
function createAtmosphere(planet, sun, tier2) {
  const steps = { high: 16, mid: 12, low: 8 }[tier2];
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    uniforms: { center: { value: planet.position.clone() }, sun: { value: sun } },
    vertexShader: `varying vec3 worldPoint;void main(){vec4 p=modelMatrix*vec4(position,1.);worldPoint=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `
      precision highp float;
      varying vec3 worldPoint;uniform vec3 center;uniform vec3 sun;
      const float R=1.;const float A=1.0273;
      vec2 hit(vec3 o,vec3 d,float radius){float b=dot(o,d),c=dot(o,o)-radius*radius,k=b*b-c;if(k<0.)return vec2(1e6,-1e6);return vec2(-b-sqrt(k),-b+sqrt(k));}
      void main(){
        vec3 origin=(cameraPosition-center)/16500.,ray=normalize(worldPoint-cameraPosition);
        vec2 shell=hit(origin,ray,A),ground=hit(origin,ray,R);
        float begin=max(0.,shell.x),end=shell.y;
        if(ground.x>0.&&ground.x<end)end=ground.x;
        if(end<=begin)discard;
        float stride=(end-begin)/float(${steps});
        vec3 betaR=vec3(3.2,5.6,9.2),betaM=vec3(8.8,7.6,6.2);
        float mu=dot(ray,sun),phaseR=.059683*(1.+mu*mu),g=.68;
        float phaseM=.079577*(1.-g*g)/pow(max(.05,1.+g*g-2.*g*mu),1.5);
        vec3 optical=vec3(0.),scatter=vec3(0.);
        for(int i=0;i<${steps};i++){
          vec3 p=origin+ray*(begin+(float(i)+.5)*stride);
          float h=max(0.,length(p)-R);
          float rhoR=exp(-h/.006),rhoM=exp(-h/.0021);
          vec3 extinction=(betaR*rhoR+betaM*rhoM)*stride;
          float sunMu=dot(normalize(p),sun);
          // Curvature-limited slant column avoids a flat-atmosphere singularity.
          float column=1./sqrt(sunMu*sunMu+.025);
          vec3 sunDepth=(betaR*rhoR*.006+betaM*rhoM*.0021)*column;
          vec2 shadow=hit(p+normalize(p)*.00001,sun,R);
          float lit=shadow.x>0.&&shadow.y>0.?0.:1.;
          scatter+=exp(-optical-extinction*.5-sunDepth)*(betaR*rhoR*phaseR+betaM*rhoM*phaseM)*stride*lit;
          optical+=extinction;
        }
        float alpha=clamp(1.-exp(-dot(optical,vec3(.2126,.7152,.0722))),0.,.96);
        if(alpha<.0001)discard;
        gl_FragColor=vec4(scatter*5.5/max(alpha,.001),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const shell = new Mesh(
    new SphereGeometry(16950, tier2 === "low" ? 64 : 96, tier2 === "low" ? 40 : 64),
    material,
  );
  shell.position.copy(planet.position);
  shell.name = "single-scattering-atmosphere";
  return shell;
}

// works/first_dawn/environment.js
function createEnvironment(scene2, tier2, { terrain = true, bakedLight = null, dawnSky = null } = {}) {
  const uniforms = {
    time: { value: 0 },
    dawn: { value: 0 },
    sun: { value: new Vector3(-1400, 2600, 1700).normalize() },
  };
  const geometry = new SphereGeometry(16500, tier2 === "low" ? 64 : 128, tier2 === "low" ? 40 : 80);
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: `
    varying vec3 vN;varying vec3 vP;
    void main(){vN=normalize(normalMatrix*normal);vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
    fragmentShader: `
    precision highp float;varying vec3 vN;varying vec3 vP;uniform float time;uniform float dawn;uniform vec3 sun;
    float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
    float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.07+vec3(17,3,8);a*=.5;}return s;}
    void main(){
      vec3 n=normalize(vP);
      float light=max(0.,dot(n,sun));
      // Broad, opaque aerosol banks obscure the mineral surface. This is an
      // authored atmosphere, not a claim about the composition of Mars.
      vec3 drift=vec3(time*.00055,0.,time*.00018);
      float warp=fbm(n*3.4+drift);
      float bank=fbm(n*8.+vec3(warp*2.8,n.y*5.,0.)+drift);
      float veil=smoothstep(.22,.78,bank);
      vec3 gas=mix(vec3(.14,.09,.067),vec3(.38,.29,.205),veil);
      gas=mix(gas,vec3(.31,.255,.20),.28+.15*warp);
      float limb=pow(1.-max(0.,vN.z),2.5);
      vec3 color=gas*(.065+light*1.3)+vec3(.24,.17,.105)*limb*pow(light,.4)*.48;
      // Bessel Bloom's radial interference, confined to three settlement regions.
      float wave=0.;for(int i=0;i<3;i++){
        vec3 origin=normalize(vec3(-.09+float(i)*.11,.95,.3+float(i)*.07));
        float r=length(n-origin)*75.;float age=max(0.,time-110.-float(i)*5.);
        float front=1.-smoothstep(age*.08,age*.08+.3,r);
        wave+=cos(r*12.-age*.6-.7854)/sqrt(max(1.,r*12.))*front*exp(-r*.4);
      }
      color+=vec3(.27,.15,.07)*wave*wave*dawn*.035;
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
  });
  const planet = new Mesh(geometry, material);
  planet.position.set(0, -17400, -10500);
  scene2.add(planet);
  const planetHome = planet.position.clone(),
    planetRight = new Vector3(),
    planetDelta = new Vector3();
  const atmo = createAtmosphere(planet, uniforms.sun.value, tier2);
  atmo.position.copy(planet.position);
  scene2.add(atmo);
  const points = [],
    colours = [],
    sizes = [];
  let seed = 231;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const count = { high: 3500, mid: 2300, low: 1e3 }[tier2];
  const direction2 = new Vector3();
  for (let i = 0; i < count; i++) {
    const az = rand() * Math.PI * 2;
    const band = i > count * 0.58;
    const latitude = band ? (rand() + rand() + rand() - 1.5) * 0.14 : Math.asin(rand() * 2 - 1);
    direction2.set(
      Math.cos(latitude) * Math.cos(az),
      Math.sin(latitude),
      Math.cos(latitude) * Math.sin(az),
    );
    direction2.applyAxisAngle(new Vector3(0, 0, 1), 0.42);
    points.push(direction2.x * 6e4, direction2.y * 6e4, direction2.z * 6e4);
    const bright = rand(),
      power = band ? 0.13 + bright * 0.19 : 0.23 + Math.pow(bright, 5) * 0.72;
    const warm = rand() > 0.75;
    colours.push(power * (warm ? 1 : 0.83), power * 0.9, power * (warm ? 0.76 : 1));
    sizes.push(band ? 0.85 + rand() * 0.55 : 1.05 + Math.pow(bright, 7) * 2.1);
  }
  const stars = new BufferGeometry();
  stars.setAttribute("position", new Float32BufferAttribute(points, 3));
  stars.setAttribute("color", new Float32BufferAttribute(colours, 3));
  stars.setAttribute("starSize", new Float32BufferAttribute(sizes, 1));
  const starfield = new Points(
    stars,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      uniforms: { pixelScale: { value: Math.min(devicePixelRatio, 1.5) } },
      vertexShader: `attribute float starSize;uniform float pixelScale;varying vec3 tint;void main(){tint=color;gl_PointSize=starSize*pixelScale;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 tint;void main(){float r=length(gl_PointCoord-.5)*2.;float alpha=1.-smoothstep(.2,1.,r);if(alpha<.01)discard;gl_FragColor=vec4(tint,alpha);
#include <colorspace_fragment>
}`,
    }),
  );
  scene2.add(starfield);
  let surface = terrain ? createSurface(scene2, tier2, bakedLight, dawnSky) : null;
  const ensureSurface = () => (surface ??= createSurface(scene2, tier2, bakedLight, dawnSky));
  const surfaceFog = new FogExp2(7489080, 14e-5);
  return {
    surfaceFog,
    get surface() {
      return ensureSurface();
    },
    planetPosition: (out) => (out ? out.copy(planet.position) : planet.position.toArray()),
    get observerHeight() {
      return surface ? surface.observerHeight : groundHeight(850, 1800);
    },
    surfaceHeightAt: (x, z) => (surface ? surface.heightAt(x, z) : groundHeight(x, z)),
    update(
      seconds2,
      onSurface = false,
      camera2 = null,
      elapsed = seconds2,
      symmetricPlanet = false,
    ) {
      planet.position.copy(planetHome);
      if (symmetricPlanet && camera2) {
        planetRight.set(1, 0, 0).applyQuaternion(camera2.quaternion);
        planetDelta.subVectors(planetHome, camera2.position);
        planet.position.addScaledVector(planetRight, -planetDelta.dot(planetRight));
      }
      atmo.position.copy(planet.position);
      atmo.material.uniforms.center.value.copy(planet.position);
      if (onSurface) ensureSurface().update(elapsed, camera2);
      if (camera2) starfield.position.copy(camera2.position);
      uniforms.time.value = seconds2;
      uniforms.dawn.value = MathUtils.smoothstep(seconds2, 110, 160);
      planet.visible = atmo.visible = starfield.visible = !onSurface;
      if (surface) surface.group.visible = onSurface;
      if (onSurface && camera2)
        surfaceFog.density = MathUtils.lerp(
          14e-5,
          75e-6,
          MathUtils.smoothstep(
            camera2.position.y - ensureSurface().heightAt(camera2.position.x, camera2.position.z),
            80,
            1800,
          ),
        );
      scene2.fog = onSurface ? surfaceFog : null;
    },
  };
}

// ────── [외부 라이브러리] anime.js ────── 원본 그대로 둔 구역 (정리·수정하지 않음)
// node_modules/animejs/dist/modules/core/consts.js
var isBrowser = typeof window !== "undefined";
var win = isBrowser ? (
  /** @type {AnimeJSWindow} */
  /** @type {unknown} */
  window
) : null;
var doc = isBrowser ? document : null;
var tweenTypes = {
  OBJECT: 0,
  ATTRIBUTE: 1,
  CSS: 2,
  TRANSFORM: 3,
  CSS_VAR: 4
};
var valueTypes = {
  NUMBER: 0,
  UNIT: 1,
  COLOR: 2,
  COMPLEX: 3
};
var tickModes = {
  NONE: 0,
  AUTO: 1,
  FORCE: 2
};
var compositionTypes = {
  replace: 0,
  none: 1,
  blend: 2
};
var isRegisteredTargetSymbol = Symbol();
var isDomSymbol = Symbol();
var isSvgSymbol = Symbol();
var transformsSymbol = Symbol();
var proxyTargetSymbol = Symbol();
var minValue = 1e-11;
var maxValue = 1e12;
var K = 1e3;
var maxFps = 240;
var emptyString = "";
var cssVarPrefix = "var(";
var emptyArray = [];
var shortTransforms = /* @__PURE__ */ (() => {
  const map = /* @__PURE__ */ new Map();
  map.set("x", "translateX");
  map.set("y", "translateY");
  map.set("z", "translateZ");
  return map;
})();
var validTransforms = [
  "perspective",
  "translateX",
  "translateY",
  "translateZ",
  "rotate",
  "rotateX",
  "rotateY",
  "rotateZ",
  "scale",
  "scaleX",
  "scaleY",
  "scaleZ",
  "skew",
  "skewX",
  "skewY"
];
var transformsFragmentStrings = /* @__PURE__ */ validTransforms.reduce((a, v) => ({ ...a, [v]: v + "(" }), {});
var noop = () => {
};
var noopModifier = (v) => v;
var validRgbHslRgx = /\)\s*[-.\d]/;
var hexTestRgx = /(^#([\da-f]{3}){1,2}$)|(^#([\da-f]{4}){1,2}$)/i;
var rgbExecRgx = /rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i;
var rgbaExecRgx = /rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(-?\d+|-?\d*.\d+)\s*\)/i;
var hslExecRgx = /hsl\(\s*(-?\d+|-?\d*.\d+)\s*,\s*(-?\d+|-?\d*.\d+)%\s*,\s*(-?\d+|-?\d*.\d+)%\s*\)/i;
var hslaExecRgx = /hsla\(\s*(-?\d+|-?\d*.\d+)\s*,\s*(-?\d+|-?\d*.\d+)%\s*,\s*(-?\d+|-?\d*.\d+)%\s*,\s*(-?\d+|-?\d*.\d+)\s*\)/i;
var digitWithExponentRgx = /[-+]?\d*\.?\d+(?:e[-+]?\d)?/gi;
var unitsExecRgx = /^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)([a-z]+|%)$/i;
var lowerCaseRgx = /([a-z])([A-Z])/g;
var relativeValuesExecRgx = /(\*=|\+=|-=)/;
var cssVariableMatchRgx = /var\(\s*(--[\w-]+)(?:\s*,\s*([^)]+))?\s*\)/;

// node_modules/animejs/dist/modules/core/globals.js
var defaults = {
  id: null,
  keyframes: null,
  playbackEase: null,
  playbackRate: 1,
  frameRate: maxFps,
  loop: 0,
  reversed: false,
  alternate: false,
  autoplay: true,
  persist: false,
  duration: K,
  delay: 0,
  loopDelay: 0,
  ease: "out(2)",
  composition: compositionTypes.replace,
  modifier: noopModifier,
  onBegin: noop,
  onBeforeUpdate: noop,
  onUpdate: noop,
  onLoop: noop,
  onPause: noop,
  onComplete: noop,
  onRender: noop
};
var scope = {
  /** @type {Scope} */
  current: null,
  /** @type {Document|DOMTarget} */
  root: doc
};
var globals = {
  /** @type {DefaultsParams} */
  defaults,
  /** @type {Number} */
  precision: 4,
  /** @type {Number} equals 1 in ms mode, 0.001 in s mode */
  timeScale: 1,
  /** @type {Number} */
  tickThreshold: 200,
  /** @type {EditorGlobals|null} */
  editor: null
};
var globalVersions = { version: "4.5.0", engine: null };
if (isBrowser) {
  if (!win.AnimeJS) win.AnimeJS = [];
  win.AnimeJS.push(globalVersions);
}

// node_modules/animejs/dist/modules/core/helpers.js
var toLowerCase = (str) => str.replace(lowerCaseRgx, "$1-$2").toLowerCase();
var stringStartsWith = (str, sub) => str.indexOf(sub) === 0;
var now = Date.now;
var isArr = Array.isArray;
var isObj = (a) => a && a.constructor === Object;
var isNum = (a) => typeof a === "number" && !isNaN(a);
var isStr = (a) => typeof a === "string";
var isFnc = (a) => typeof a === "function";
var isUnd = (a) => typeof a === "undefined";
var isNil = (a) => isUnd(a) || a === null;
var isSvg = (a) => isBrowser && a instanceof SVGElement;
var isHex = (a) => hexTestRgx.test(a);
var isRgb = (a) => stringStartsWith(a, "rgb");
var isHsl = (a) => stringStartsWith(a, "hsl");
var isCol = (a) => isHex(a) || (isRgb(a) || isHsl(a)) && (a[a.length - 1] === ")" || !validRgbHslRgx.test(a));
var isKey = (a) => !globals.defaults.hasOwnProperty(a);
var svgCssReservedProperties = ["opacity", "rotate", "overflow", "color"];
var isValidSVGAttribute = (el, propertyName) => {
  if (svgCssReservedProperties.includes(propertyName)) return false;
  if (el.getAttribute(propertyName) || propertyName in el) {
    if (propertyName === "scale") {
      const elParentNode = (
        /** @type {SVGGeometryElement} */
        /** @type {DOMTarget} */
        el.parentNode
      );
      return elParentNode && elParentNode.tagName === "filter";
    }
    return true;
  }
};
var pow = Math.pow;
var sqrt = Math.sqrt;
var sin = Math.sin;
var cos = Math.cos;
var floor = Math.floor;
var asin = Math.asin;
var PI = Math.PI;
var _round = Math.round;
var clamp4 = (v, min, max) => v < min ? min : v > max ? max : v;
var round = (v, decimalLength) => {
  if (decimalLength < 0) return v;
  if (!decimalLength) return _round(v);
  const p = 10 ** decimalLength;
  return _round(v * p) / p;
};
var lerp2 = (start2, end, factor) => factor === 1 ? end : factor === 0 ? start2 : start2 + (end - start2) * factor;
var clampInfinity = (v) => v === Infinity ? maxValue : v === -Infinity ? -maxValue : v;
var normalizeTime = (v) => v <= minValue ? minValue : clampInfinity(round(v, 11));
var cloneArray = (a) => isArr(a) ? [...a] : a;
var mergeObjects = (o1, o2) => {
  const merged = (
    /** @type {T & U} */
    { ...o1 }
  );
  for (let p in o2) {
    const o1p = (
      /** @type {T & U} */
      o1[p]
    );
    merged[p] = isUnd(o1p) ? (
      /** @type {T & U} */
      o2[p]
    ) : o1p;
  }
  return merged;
};
var forEachChildren = (parent, callback, reverse, prevProp = "_prev", nextProp = "_next") => {
  let next2 = parent._head;
  let adjustedNextProp = nextProp;
  if (reverse) {
    next2 = parent._tail;
    adjustedNextProp = prevProp;
  }
  while (next2) {
    const currentNext = next2[adjustedNextProp];
    callback(next2);
    next2 = currentNext;
  }
};
var removeChild = (parent, child, prevProp = "_prev", nextProp = "_next") => {
  const prev = child[prevProp];
  const next2 = child[nextProp];
  prev ? prev[nextProp] = next2 : parent._head = next2;
  next2 ? next2[prevProp] = prev : parent._tail = prev;
  child[prevProp] = null;
  child[nextProp] = null;
};
var addChild = (parent, child, sortMethod, prevProp = "_prev", nextProp = "_next") => {
  let prev = parent._tail;
  while (prev && sortMethod && sortMethod(prev, child)) prev = prev[prevProp];
  const next2 = prev ? prev[nextProp] : parent._head;
  prev ? prev[nextProp] = child : parent._head = child;
  next2 ? next2[prevProp] = child : parent._tail = child;
  child[prevProp] = prev;
  child[nextProp] = next2;
};

// node_modules/animejs/dist/modules/core/transforms.js
var parseInlineTransforms = (target2, propName, animationInlineStyles) => {
  const inlineTransforms = target2.style.transform;
  if (inlineTransforms) {
    const cachedTransforms = target2[transformsSymbol];
    let pos = 0;
    const len = inlineTransforms.length;
    let fullTranslateValue;
    while (pos < len) {
      while (pos < len && inlineTransforms.charCodeAt(pos) === 32) pos++;
      if (pos >= len) break;
      const nameStart = pos;
      while (pos < len && inlineTransforms.charCodeAt(pos) !== 40) pos++;
      if (pos >= len) break;
      const name = inlineTransforms.substring(nameStart, pos);
      let depth = 1;
      const valueStart = pos + 1;
      let c1 = -1, c2 = -1;
      pos++;
      while (pos < len && depth > 0) {
        const c = inlineTransforms.charCodeAt(pos);
        if (c === 40) depth++;
        else if (c === 41) depth--;
        else if (c === 44 && depth === 1) {
          if (c1 === -1) c1 = pos;
          else if (c2 === -1) c2 = pos;
        }
        pos++;
      }
      const valueEnd = pos - 1;
      if (name === "translate" || name === "translate3d") {
        if (c1 === -1) {
          cachedTransforms.translateX = inlineTransforms.substring(valueStart, valueEnd).trim();
        } else {
          cachedTransforms.translateX = inlineTransforms.substring(valueStart, c1).trim();
          if (c2 === -1) {
            cachedTransforms.translateY = inlineTransforms.substring(c1 + 1, valueEnd).trim();
          } else {
            cachedTransforms.translateY = inlineTransforms.substring(c1 + 1, c2).trim();
            cachedTransforms.translateZ = inlineTransforms.substring(c2 + 1, valueEnd).trim();
          }
        }
        fullTranslateValue = inlineTransforms.substring(valueStart, valueEnd);
      } else if (name === "scale" || name === "scale3d") {
        if (c1 === -1) {
          cachedTransforms.scale = inlineTransforms.substring(valueStart, valueEnd).trim();
        } else {
          cachedTransforms.scaleX = inlineTransforms.substring(valueStart, c1).trim();
          if (c2 === -1) {
            cachedTransforms.scaleY = inlineTransforms.substring(c1 + 1, valueEnd).trim();
          } else {
            cachedTransforms.scaleY = inlineTransforms.substring(c1 + 1, c2).trim();
            cachedTransforms.scaleZ = inlineTransforms.substring(c2 + 1, valueEnd).trim();
          }
        }
      } else {
        cachedTransforms[name] = inlineTransforms.substring(valueStart, valueEnd);
      }
    }
    if (propName === "translate3d" && fullTranslateValue) {
      if (animationInlineStyles) animationInlineStyles[propName] = fullTranslateValue;
      return fullTranslateValue;
    }
    const cached = cachedTransforms[propName];
    if (!isUnd(cached)) {
      if (animationInlineStyles) animationInlineStyles[propName] = cached;
      return cached;
    }
  }
  return propName === "translate3d" ? "0px, 0px, 0px" : propName === "rotate3d" ? "0, 0, 0, 0deg" : stringStartsWith(propName, "scale") ? "1" : stringStartsWith(propName, "rotate") || stringStartsWith(propName, "skew") ? "0deg" : "0px";
};
var buildTransformString = (props) => {
  let str = emptyString;
  for (let i = 0, l = validTransforms.length; i < l; i++) {
    const key2 = validTransforms[i];
    const val = props[key2];
    if (val !== void 0) {
      if (key2 === "translateX") {
        const next2 = props.translateY;
        if (next2 !== void 0) {
          const next22 = props.translateZ;
          if (next22 !== void 0) {
            str += `translate3d(${val},${next2},${next22}) `;
            i += 2;
          } else {
            str += `translate(${val},${next2}) `;
            i += 1;
          }
          continue;
        }
      }
      if (key2 === "scaleX" && props.scale === void 0) {
        const next2 = props.scaleY;
        if (next2 !== void 0) {
          const next22 = props.scaleZ;
          if (next22 !== void 0) {
            str += `scale3d(${val},${next2},${next22}) `;
            i += 2;
          } else {
            str += `scale(${val},${next2}) `;
            i += 1;
          }
          continue;
        }
      }
      str += `${transformsFragmentStrings[key2]}${val}) `;
    }
    if (key2 === "rotateZ") {
      if (props.rotate3d !== void 0) str += `rotate3d(${props.rotate3d}) `;
    }
  }
  if (props.matrix !== void 0) str += `matrix(${props.matrix}) `;
  if (props.matrix3d !== void 0) str += `matrix3d(${props.matrix3d}) `;
  return str;
};

// node_modules/animejs/dist/modules/adapters/registry.js
var adapters = (
  /** @type {Adapter[]} */
  []
);
function resolveAdapterEntry(target2, name) {
  if (!target2) return null;
  const al = adapters.length;
  outer: for (let i = 0; i < al; i++) {
    const a = adapters[i];
    if (a.detect && !a.detect(target2)) continue;
    const tas = a.targetAdapters;
    for (let j = 0, m = tas.length; j < m; j++) {
      const ta = tas[j];
      if (ta.detect(target2)) {
        const entry = ta.props[name];
        if (entry && (!entry.gate || entry.gate(target2))) return entry;
        break outer;
      }
    }
  }
  for (let i = 0; i < al; i++) {
    const a = adapters[i];
    if (a.detect && !a.detect(target2)) continue;
    const rs = a.propertyResolvers;
    for (let j = 0, m = rs.length; j < m; j++) {
      const entry = rs[j](target2, name);
      if (entry) return entry;
    }
  }
  return null;
}

// node_modules/animejs/dist/modules/core/colors.js
var rgbToRgba = (rgbValue) => {
  const rgba = rgbExecRgx.exec(rgbValue) || rgbaExecRgx.exec(rgbValue);
  const a = !isUnd(rgba[4]) ? +rgba[4] : 1;
  return [
    +rgba[1],
    +rgba[2],
    +rgba[3],
    a
  ];
};
var hexToRgba = (hexValue) => {
  const hexLength = hexValue.length;
  const isShort = hexLength === 4 || hexLength === 5;
  return [
    +("0x" + hexValue[1] + hexValue[isShort ? 1 : 2]),
    +("0x" + hexValue[isShort ? 2 : 3] + hexValue[isShort ? 2 : 4]),
    +("0x" + hexValue[isShort ? 3 : 5] + hexValue[isShort ? 3 : 6]),
    hexLength === 5 || hexLength === 9 ? +(+("0x" + hexValue[isShort ? 4 : 7] + hexValue[isShort ? 4 : 8]) / 255).toFixed(3) : 1
  ];
};
var hue2rgb2 = (p, q, t) => {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
};
var hslToRgba = (hslValue) => {
  const hsla = hslExecRgx.exec(hslValue) || hslaExecRgx.exec(hslValue);
  const h = +hsla[1] / 360;
  const s = +hsla[2] / 100;
  const l = +hsla[3] / 100;
  const a = !isUnd(hsla[4]) ? +hsla[4] : 1;
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = round(hue2rgb2(p, q, h + 1 / 3) * 255, 0);
    g = round(hue2rgb2(p, q, h) * 255, 0);
    b = round(hue2rgb2(p, q, h - 1 / 3) * 255, 0);
  }
  return [r, g, b, a];
};
var convertColorStringValuesToRgbaArray = (colorString) => {
  return isRgb(colorString) ? rgbToRgba(colorString) : isHex(colorString) ? hexToRgba(colorString) : isHsl(colorString) ? hslToRgba(colorString) : [0, 0, 0, 1];
};

// node_modules/animejs/dist/modules/core/values.js
var setValue = (targetValue, defaultValue) => {
  return isUnd(targetValue) ? defaultValue : targetValue;
};
var resolveCssVar = (value, target2) => {
  const match = value.match(cssVariableMatchRgx);
  const el = target2[isDomSymbol] ? target2 : document.documentElement;
  let computed = getComputedStyle(
    /** @type {HTMLElement} */
    el
  )?.getPropertyValue(match[1]);
  if ((!computed || computed.trim() === emptyString) && match[2]) computed = match[2].trim();
  return computed || 0;
};
var getFunctionValue = (value, target2, index, targets, store, prevTween) => {
  if (isFnc(value)) {
    if (!store) {
      const computed = (
        /** @type {Function} */
        value(target2, index, targets, prevTween)
      );
      return !isNaN(+computed) ? +computed : computed || 0;
    }
    const func = () => {
      const computed = (
        /** @type {Function} */
        value(target2, index, targets, prevTween)
      );
      return !isNaN(+computed) ? +computed : computed || 0;
    };
    store.func = func;
    return func();
  }
  if (isStr(value) && stringStartsWith(value, cssVarPrefix)) {
    if (!store) return resolveCssVar(
      /** @type {String} */
      value,
      target2
    );
    const func = () => resolveCssVar(
      /** @type {String} */
      value,
      target2
    );
    store.func = func;
    return func();
  }
  return value;
};
var getTweenType = (target2, prop) => {
  return !target2[isDomSymbol] ? tweenTypes.OBJECT : (
    // Handle SVG attributes
    target2[isSvgSymbol] && isValidSVGAttribute(target2, prop) ? tweenTypes.ATTRIBUTE : (
      // Handle CSS Transform properties differently than CSS to allow individual animations
      validTransforms.includes(prop) || shortTransforms.get(prop) ? tweenTypes.TRANSFORM : (
        // CSS variables
        stringStartsWith(prop, "--") ? tweenTypes.CSS_VAR : (
          // All other CSS properties
          prop in /** @type {DOMTarget} */
          target2.style ? tweenTypes.CSS : (
            // Handle other DOM Attributes
            prop in target2 ? tweenTypes.OBJECT : tweenTypes.ATTRIBUTE
          )
        )
      )
    )
  );
};
var getCSSValue = (target2, propName, animationInlineStyles) => {
  const inlineStyles = target2.style[propName];
  if (inlineStyles && animationInlineStyles) {
    animationInlineStyles[propName] = inlineStyles;
  }
  const value = inlineStyles || getComputedStyle(target2[proxyTargetSymbol] || target2).getPropertyValue(propName);
  return value === "auto" ? "0" : value;
};
var getOriginalAnimatableValue = (target2, propName, tweenType, animationInlineStyles) => {
  const type = !isUnd(tweenType) ? tweenType : getTweenType(target2, propName);
  const adapterProp = resolveAdapterEntry(target2, propName);
  if (adapterProp) {
    const value = adapterProp.get(target2);
    if (value && animationInlineStyles) animationInlineStyles[propName] = value;
    return value == null ? 0 : value;
  }
  if (type === tweenTypes.OBJECT) {
    const value = target2[propName];
    if (value && animationInlineStyles) animationInlineStyles[propName] = value;
    return value || 0;
  }
  if (type === tweenTypes.ATTRIBUTE) {
    const value = (
      /** @type {DOMTarget} */
      target2.getAttribute(propName)
    );
    if (value && animationInlineStyles) animationInlineStyles[propName] = value;
    return value;
  }
  return type === tweenTypes.TRANSFORM ? parseInlineTransforms(
    /** @type {DOMTarget} */
    target2,
    propName,
    animationInlineStyles
  ) : type === tweenTypes.CSS_VAR ? getCSSValue(
    /** @type {DOMTarget} */
    target2,
    propName,
    animationInlineStyles
  ).trimStart() : getCSSValue(
    /** @type {DOMTarget} */
    target2,
    propName,
    animationInlineStyles
  );
};
var getRelativeValue = (x, y, operator) => {
  return operator === "-" ? x - y : operator === "+" ? x + y : x * y;
};
var createDecomposedValueTargetObject = () => {
  return {
    /** @type {valueTypes} */
    t: valueTypes.NUMBER,
    n: 0,
    u: null,
    o: null,
    d: null,
    s: null
  };
};
var decomposeRawValue = (rawValue, targetObject) => {
  targetObject.t = valueTypes.NUMBER;
  targetObject.n = 0;
  targetObject.u = null;
  targetObject.o = null;
  targetObject.d = null;
  targetObject.s = null;
  if (!rawValue) return targetObject;
  const num = +rawValue;
  if (!isNaN(num)) {
    targetObject.n = num;
    return targetObject;
  }
  let str = (
    /** @type {String} */
    rawValue
  );
  if (str[1] === "=") {
    targetObject.o = str[0];
    str = str.slice(2);
  }
  const unitMatch = str.includes(" ") ? false : unitsExecRgx.exec(str);
  if (unitMatch) {
    targetObject.t = valueTypes.UNIT;
    targetObject.n = +unitMatch[1];
    targetObject.u = unitMatch[2];
    return targetObject;
  } else if (targetObject.o) {
    targetObject.n = +str;
    return targetObject;
  } else if (isCol(str)) {
    targetObject.t = valueTypes.COLOR;
    targetObject.d = convertColorStringValuesToRgbaArray(str);
    return targetObject;
  } else {
    const matchedNumbers = str.match(digitWithExponentRgx);
    targetObject.t = valueTypes.COMPLEX;
    targetObject.d = matchedNumbers ? matchedNumbers.map(Number) : [];
    targetObject.s = str.split(digitWithExponentRgx) || [];
    return targetObject;
  }
};
var decomposeTweenValue = (tween, targetObject) => {
  targetObject.t = tween._valueType;
  targetObject.n = tween._toNumber;
  targetObject.u = tween._unit;
  targetObject.o = null;
  targetObject.d = cloneArray(tween._toNumbers);
  targetObject.s = cloneArray(tween._strings);
  return targetObject;
};
var decomposedOriginalValue = createDecomposedValueTargetObject();
var composeComplexValue = (tween, progress, precision) => {
  const mod = tween._modifier;
  const fn = tween._fromNumbers;
  const tn = tween._toNumbers;
  const ts = tween._strings;
  let v = ts[0];
  for (let j = 0, l = tn.length; j < l; j++) {
    const n = (
      /** @type {Number} */
      mod(round(lerp2(fn[j], tn[j], progress), precision))
    );
    const s = ts[j + 1];
    v += `${s ? n + s : n}`;
    tween._numbers[j] = n;
  }
  return v;
};

// node_modules/animejs/dist/modules/core/render.js
var render = (tickable, time, muteCallbacks, internalRender, tickMode) => {
  const parent = tickable.parent;
  const duration = tickable.duration;
  const completed = tickable.completed;
  const iterationDuration = tickable.iterationDuration;
  const iterationCount = tickable.iterationCount;
  const _currentIteration = tickable._currentIteration;
  const _loopDelay = tickable._loopDelay;
  const _reversed = tickable._reversed;
  const _alternate = tickable._alternate;
  const _hasChildren = tickable._hasChildren;
  const tickableDelay = tickable._delay;
  const tickablePrevAbsoluteTime = tickable._currentTime;
  const tickableEndTime = tickableDelay + iterationDuration;
  const tickableAbsoluteTime = time - tickableDelay;
  const tickablePrevTime = clamp4(tickablePrevAbsoluteTime, -tickableDelay, duration);
  const tickableCurrentTime = clamp4(tickableAbsoluteTime, -tickableDelay, duration);
  const deltaTime = tickableAbsoluteTime - tickablePrevAbsoluteTime;
  const isCurrentTimeAboveZero = tickableCurrentTime > 0;
  const isCurrentTimeEqualOrAboveDuration = tickableCurrentTime >= duration;
  const isSetter = duration <= minValue;
  const forcedTick = tickMode === tickModes.FORCE;
  let isOdd = 0;
  let iterationElapsedTime = tickableAbsoluteTime;
  let hasRendered = 0;
  if (iterationCount > 1) {
    const period = iterationDuration + (isCurrentTimeEqualOrAboveDuration ? 0 : _loopDelay);
    const currentIteration = ~~(tickableCurrentTime / period);
    tickable._currentIteration = clamp4(currentIteration, 0, iterationCount);
    if (isCurrentTimeEqualOrAboveDuration) tickable._currentIteration--;
    isOdd = tickable._currentIteration % 2;
    iterationElapsedTime = tickableCurrentTime - currentIteration * period || 0;
  }
  const isReversed = _reversed ^ (_alternate && isOdd);
  const _ease = (
    /** @type {Renderable} */
    tickable._ease
  );
  let iterationTime = isCurrentTimeEqualOrAboveDuration ? isReversed ? 0 : duration : isReversed ? iterationDuration - iterationElapsedTime : iterationElapsedTime;
  if (_ease) iterationTime = iterationDuration * _ease(iterationTime / iterationDuration) || 0;
  const isRunningBackwards = (parent ? parent.backwards : tickableAbsoluteTime < tickablePrevAbsoluteTime) ? !isReversed : !!isReversed;
  tickable._currentTime = tickableAbsoluteTime;
  tickable._iterationTime = iterationTime;
  tickable.backwards = isRunningBackwards;
  if (isCurrentTimeAboveZero && !tickable.began) {
    tickable.began = true;
    if (!muteCallbacks && !(parent && (isRunningBackwards || !parent.began))) {
      tickable.onBegin(
        /** @type {CallbackArgument} */
        tickable
      );
    }
  } else if (tickableAbsoluteTime <= 0) {
    tickable.began = false;
  }
  if (!muteCallbacks && !_hasChildren && isCurrentTimeAboveZero && tickable._currentIteration !== _currentIteration) {
    tickable.onLoop(
      /** @type {CallbackArgument} */
      tickable
    );
  }
  if (forcedTick || tickMode === tickModes.AUTO && // Timeline children render from their offset instead of their delay so the gap left by a truncated sibling is covered on seek.
  (time >= (parent && tickableDelay > 0 ? 0 : tickableDelay) && time <= tickableEndTime || // Normal render
  time <= tickableDelay && tickablePrevTime > tickableDelay || // Playhead is before the animation start time so make sure the animation is at its initial state
  time >= tickableEndTime && tickablePrevTime !== duration) || iterationTime >= tickableEndTime && tickablePrevTime !== duration || // iterationTime is per-iteration, compared to the delay to catch a backward seek into a looped iteration's delay region. Exclude the final settled end, where iterationTime clamps to duration and would falsely match the delay region when the delay exceeds the duration.
  iterationTime <= tickableDelay && tickablePrevTime > 0 && !isCurrentTimeEqualOrAboveDuration || time <= tickablePrevTime && tickablePrevTime === duration && completed || // Force a render if a seek occurs on an completed animation
  isCurrentTimeEqualOrAboveDuration && !completed && isSetter) {
    if (isCurrentTimeAboveZero) {
      tickable.computeDeltaTime(tickablePrevTime);
      if (!muteCallbacks) tickable.onBeforeUpdate(
        /** @type {CallbackArgument} */
        tickable
      );
    }
    if (!_hasChildren) {
      const forcedRender = forcedTick || (isRunningBackwards ? deltaTime * -1 : deltaTime) >= globals.tickThreshold;
      const absoluteTime = round(tickable._offset + (parent ? parent._offset : 0) + tickableDelay + iterationTime, 12);
      let tween = (
        /** @type {Tween} */
        /** @type {JSAnimation} */
        tickable._head
      );
      let tweenTarget;
      let tweenStyle;
      let tweenTargetTransforms;
      let tweenTargetTransformsProperties;
      let tweenTransformsNeedUpdate = 0;
      while (tween) {
        const tweenComposition = tween._composition;
        const tweenCurrentTime = tween._currentTime;
        const tweenChangeDuration = tween._changeDuration;
        const tweenAbsEndTime = tween._absoluteStartTime + tween._changeDuration;
        const tweenNextRep = tween._nextRep;
        const tweenPrevRep = tween._prevRep;
        const tweenHasComposition = tweenComposition !== compositionTypes.none;
        const tweenPrevRepEndTime = tweenPrevRep ? tweenPrevRep._absoluteStartTime + tweenPrevRep._changeDuration : 0;
        const tweenPrevRepIsCrossParent = tweenPrevRep && tweenPrevRep.parent !== tween.parent;
        const tweenNextRepTakeover = !tweenNextRep || tweenNextRep._isOverridden ? tweenAbsEndTime : tweenNextRep.parent === tween.parent ? tweenAbsEndTime + tweenNextRep._delay : tweenNextRep._absoluteStartTime < tweenNextRep._absoluteUpdateStartTime ? tweenNextRep._absoluteStartTime : tweenNextRep._absoluteUpdateStartTime;
        if ((forcedRender || // Tail keyframes always re-evaluate the gate so an earlier keyframe cannot leave the target stale by writing past its own range after a backward seek.
        (tweenCurrentTime !== tweenChangeDuration || absoluteTime <= tweenNextRepTakeover || tweenPrevRep && !tweenPrevRepIsCrossParent && (!tweenNextRep || tweenNextRep.parent !== tween.parent)) && // A cross parent tween re-renders its from value from the previous sibling truncated end so the handoff gap holds.
        // A keyframe re-renders its from revert while the next keyframe time is stale so a backward jump over its range cannot leave the next value in place.
        (tweenCurrentTime !== 0 || absoluteTime >= tween._absoluteStartTime || tweenPrevRepIsCrossParent && !tween._hasFromValue && !tweenPrevRep._isOverridden && absoluteTime >= tweenPrevRepEndTime || tweenNextRep && !tweenNextRep._isOverridden && tweenNextRep.parent === tween.parent && tweenNextRep._currentTime !== 0 && iterationTime < tweenNextRep._startTime)) && // Non-first keyframes wait until the iteration reaches their own start before rendering, so the previous keyframe can handle the from-revert when scrubbed backward past this tween's range.
        (!tweenPrevRep || tweenPrevRepIsCrossParent || iterationTime >= tween._startTime) && (!tweenHasComposition || !tween._isOverridden && (!tween._isOverlapped || absoluteTime <= tweenAbsEndTime) && // The next sibling owns the value past its takeover point, so yielding there keeps writes single owner in both directions.
        (!tweenNextRep || tweenNextRep._isOverridden || absoluteTime <= tweenNextRepTakeover) && // The previous sibling owns the value up to its truncated end.
        // Cross parent tweens take over the hold from that point, explicit from values wait for their own start.
        (!tweenPrevRep || (tweenPrevRep._isOverridden || (!tweenPrevRepIsCrossParent ? absoluteTime >= tweenPrevRepEndTime + tween._delay : absoluteTime >= tween._absoluteStartTime || !tween._hasFromValue && absoluteTime >= tweenPrevRepEndTime))))) {
          const tweenNewTime = tween._currentTime = clamp4(iterationTime - tween._startTime, 0, tweenChangeDuration);
          const tweenProgress = tween._ease(tweenNewTime / tween._updateDuration);
          const tweenModifier = tween._modifier;
          const tweenValueType = tween._valueType;
          const tweenType = tween._tweenType;
          const tweenIsObject = tweenType === tweenTypes.OBJECT;
          const tweenIsNumber = tweenValueType === valueTypes.NUMBER;
          const tweenPrecision = tweenIsNumber && tweenIsObject || tweenProgress === 0 || tweenProgress === 1 ? -1 : globals.precision;
          let value;
          let number;
          if (tweenIsNumber) {
            value = number = /** @type {Number} */
            tweenModifier(round(lerp2(tween._fromNumber, tween._toNumber, tweenProgress), tweenPrecision));
          } else if (tweenValueType === valueTypes.UNIT) {
            number = /** @type {Number} */
            tweenModifier(round(lerp2(tween._fromNumber, tween._toNumber, tweenProgress), tweenPrecision));
            value = `${number}${tween._unit}`;
          } else if (tweenValueType === valueTypes.COLOR) {
            const ns = tween._numbers;
            const fn = tween._fromNumbers;
            const tn = tween._toNumbers;
            const omt = 1 - tweenProgress;
            const fr = fn[0], fg = fn[1], fb = fn[2];
            const tr = tn[0], tg = tn[1], tb = tn[2];
            ns[0] = /** @type {Number} */
            tweenModifier(Math.sqrt(fr * fr * omt + tr * tr * tweenProgress));
            ns[1] = /** @type {Number} */
            tweenModifier(Math.sqrt(fg * fg * omt + tg * tg * tweenProgress));
            ns[2] = /** @type {Number} */
            tweenModifier(Math.sqrt(fb * fb * omt + tb * tb * tweenProgress));
            ns[3] = /** @type {Number} */
            tweenModifier(lerp2(fn[3], tn[3], tweenProgress));
            if (!tween._setter || internalRender) {
              value = `rgba(${round(ns[0], 0)},${round(ns[1], 0)},${round(ns[2], 0)},${ns[3]})`;
            }
          } else if (tweenValueType === valueTypes.COMPLEX) {
            value = composeComplexValue(tween, tweenProgress, tweenPrecision);
          }
          if (tweenHasComposition) {
            tween._number = number;
          }
          if (!internalRender && tweenComposition !== compositionTypes.blend) {
            const tweenProperty = tween.property;
            tweenTarget = tween.target;
            if (tween._setter) {
              tween._setter(tweenTarget, number, tween);
            } else if (tweenIsObject) {
              tweenTarget[tweenProperty] = value;
            } else if (tweenType === tweenTypes.ATTRIBUTE) {
              tweenTarget.setAttribute(
                tweenProperty,
                /** @type {String} */
                value
              );
            } else {
              tweenStyle = /** @type {DOMTarget} */
              tweenTarget.style;
              if (tweenType === tweenTypes.TRANSFORM) {
                if (tweenTarget !== tweenTargetTransforms) {
                  tweenTargetTransforms = tweenTarget;
                  tweenTargetTransformsProperties = tweenTarget[transformsSymbol];
                }
                tweenTargetTransformsProperties[tweenProperty] = value;
                tweenTransformsNeedUpdate = 1;
              } else if (tweenType === tweenTypes.CSS) {
                tweenStyle[tweenProperty] = value;
              } else if (tweenType === tweenTypes.CSS_VAR) {
                tweenStyle.setProperty(
                  tweenProperty,
                  /** @type {String} */
                  value
                );
              }
            }
            if (isCurrentTimeAboveZero) hasRendered = 1;
          } else {
            tween._value = value;
          }
        } else if (tweenCurrentTime && tweenPrevRep && !tweenPrevRepIsCrossParent && iterationTime < tween._startTime) {
          tween._currentTime = 0;
        }
        if (tweenTransformsNeedUpdate && tween._renderTransforms) {
          tweenStyle.transform = buildTransformString(tweenTargetTransformsProperties);
          tweenTransformsNeedUpdate = 0;
        }
        tween = tween._next;
      }
      if (!muteCallbacks && hasRendered) {
        tickable.onRender(
          /** @type {JSAnimation} */
          tickable
        );
      }
    }
    if (!muteCallbacks && isCurrentTimeAboveZero) {
      tickable.onUpdate(
        /** @type {CallbackArgument} */
        tickable
      );
    }
  }
  if (parent && isSetter) {
    if (!muteCallbacks && // (tickableAbsoluteTime > 0 instead) of (tickableAbsoluteTime >= duration) to prevent floating point precision issues
    // see: https://github.com/juliangarnier/anime/issues/1088
    (parent.began && !isRunningBackwards && tickableAbsoluteTime > 0 && !completed || isRunningBackwards && tickableAbsoluteTime <= minValue && completed)) {
      tickable.onComplete(
        /** @type {CallbackArgument} */
        tickable
      );
      tickable.completed = !isRunningBackwards;
    }
  } else if (isCurrentTimeAboveZero && isCurrentTimeEqualOrAboveDuration) {
    if (iterationCount === Infinity) {
      tickable._startTime += tickable.duration;
    } else if (tickable._currentIteration >= iterationCount - 1) {
      tickable.paused = true;
      if (!completed && !_hasChildren) {
        tickable.completed = true;
        if (!muteCallbacks && !(parent && (isRunningBackwards || !parent.began))) {
          tickable.onComplete(
            /** @type {CallbackArgument} */
            tickable
          );
          tickable._resolve(
            /** @type {CallbackArgument} */
            tickable
          );
        }
      }
    }
  } else {
    tickable.completed = false;
  }
  return hasRendered;
};
var tick = (tickable, time, muteCallbacks, internalRender, tickMode) => {
  const _currentIteration = tickable._currentIteration;
  render(tickable, time, muteCallbacks, internalRender, tickMode);
  if (tickable._hasChildren) {
    const tl = (
      /** @type {Timeline} */
      tickable
    );
    const tlIsRunningBackwards = tl.backwards;
    const tlChildrenTime = internalRender ? time : tl._iterationTime;
    const tlCildrenTickTime = now();
    let tlChildrenHasRendered = 0;
    let tlChildrenHaveCompleted = true;
    if (!internalRender && tl._currentIteration !== _currentIteration) {
      const tlIterationDuration = tl.iterationDuration;
      forEachChildren(tl, (child) => {
        if (!tlIsRunningBackwards) {
          if (!child.completed && !child.backwards && child._currentTime < child.iterationDuration) {
            render(child, tlIterationDuration, muteCallbacks, 1, tickModes.FORCE);
          }
          child.began = false;
          child.completed = false;
        } else {
          const childDuration = child.duration;
          const childStartTime = child._offset + child._delay;
          const childEndTime = childStartTime + childDuration;
          if (!muteCallbacks && childDuration <= minValue && (!childStartTime || childEndTime === tlIterationDuration)) {
            child.onComplete(child);
          }
        }
      });
      if (!muteCallbacks) tl.onLoop(
        /** @type {CallbackArgument} */
        tl
      );
    }
    forEachChildren(tl, (child) => {
      const childTime = round((tlChildrenTime - child._offset) * child._speed, 12);
      if (tlIsRunningBackwards && childTime > child._delay + child.duration) return;
      const childTickMode = child._fps < tl._fps ? child.requestTick(tlCildrenTickTime) : tickMode;
      tlChildrenHasRendered += render(child, childTime, muteCallbacks, internalRender, childTickMode);
      if (!child.completed && tlChildrenHaveCompleted) tlChildrenHaveCompleted = false;
    }, tlIsRunningBackwards);
    if (!muteCallbacks && tlChildrenHasRendered) tl.onRender(
      /** @type {CallbackArgument} */
      tl
    );
    if ((tlChildrenHaveCompleted || tlIsRunningBackwards) && tl._currentTime >= tl.duration) {
      tl.paused = true;
      if (!tl.completed) {
        tl.completed = true;
        if (!muteCallbacks) {
          tl.onComplete(
            /** @type {CallbackArgument} */
            tl
          );
          tl._resolve(
            /** @type {CallbackArgument} */
            tl
          );
        }
      }
    }
  }
};

// node_modules/animejs/dist/modules/core/styles.js
var propertyNamesCache = {};
var sanitizePropertyName = (propertyName, target2, tweenType) => {
  if (tweenType === tweenTypes.TRANSFORM) {
    const t = shortTransforms.get(propertyName);
    return t ? t : propertyName;
  } else if (tweenType === tweenTypes.CSS || // Handle special cases where properties like "strokeDashoffset" needs to be set as "stroke-dashoffset"
  // but properties like "baseFrequency" should stay in lowerCamelCase
  tweenType === tweenTypes.ATTRIBUTE && (isSvg(target2) && propertyName in /** @type {DOMTarget} */
  target2.style)) {
    const cachedPropertyName = propertyNamesCache[propertyName];
    if (cachedPropertyName) {
      return cachedPropertyName;
    } else {
      const lowerCaseName = propertyName ? toLowerCase(propertyName) : propertyName;
      propertyNamesCache[propertyName] = lowerCaseName;
      return lowerCaseName;
    }
  } else {
    return propertyName;
  }
};
var revertValues = (renderable, inlineStylesOnly = false) => {
  if (renderable._hasChildren) {
    forEachChildren(renderable, (child) => revertValues(child, inlineStylesOnly), true);
  } else {
    const animation = (
      /** @type {JSAnimation} */
      renderable
    );
    animation.pause();
    forEachChildren(animation, (tween) => {
      const tweenProperty = tween.property;
      const tweenTarget = tween.target;
      const tweenType = tween._tweenType;
      const originalInlinedValue = tween._inlineValue;
      const tweenHadNoInlineValue = isNil(originalInlinedValue) || originalInlinedValue === emptyString;
      if (tween._setter) {
        if (!inlineStylesOnly && !tweenHadNoInlineValue) {
          decomposeRawValue(originalInlinedValue, decomposedOriginalValue);
          if (decomposedOriginalValue.d) {
            const src = decomposedOriginalValue.d;
            const dst = tween._numbers;
            for (let i = 0, l = src.length; i < l; i++) dst[i] = src[i];
          } else {
            tween._number = decomposedOriginalValue.n;
          }
          tween._setter(tween.target, tween._number, tween);
        }
      } else if (tweenType === tweenTypes.OBJECT) {
        if (!inlineStylesOnly && !tweenHadNoInlineValue) {
          tweenTarget[tweenProperty] = originalInlinedValue;
        }
      } else if (tweenTarget[isDomSymbol]) {
        if (tweenType === tweenTypes.ATTRIBUTE) {
          if (!inlineStylesOnly) {
            if (tweenHadNoInlineValue) {
              tweenTarget.removeAttribute(tweenProperty);
            } else {
              tweenTarget.setAttribute(
                tweenProperty,
                /** @type {String} */
                originalInlinedValue
              );
            }
          }
        } else {
          const targetStyle = (
            /** @type {DOMTarget} */
            tweenTarget.style
          );
          if (tweenType === tweenTypes.TRANSFORM) {
            const cachedTransforms = tweenTarget[transformsSymbol];
            if (tweenHadNoInlineValue) {
              delete cachedTransforms[tweenProperty];
            } else {
              cachedTransforms[tweenProperty] = originalInlinedValue;
            }
            if (tween._renderTransforms) {
              if (!Object.keys(cachedTransforms).length) {
                targetStyle.removeProperty("transform");
              } else {
                targetStyle.transform = buildTransformString(cachedTransforms);
              }
            }
          } else {
            if (tweenHadNoInlineValue) {
              targetStyle.removeProperty(toLowerCase(tweenProperty));
            } else {
              targetStyle[tweenProperty] = originalInlinedValue;
            }
          }
        }
      }
      if (tweenTarget[isDomSymbol] && animation._tail === tween) {
        animation.targets.forEach((t) => {
          if (t.getAttribute && t.getAttribute("style") === emptyString) {
            t.removeAttribute("style");
          }
        });
      }
    });
  }
  return renderable;
};

// node_modules/animejs/dist/modules/core/clock.js
var Clock2 = class {
  /** @param {Number} [initTime] */
  constructor(initTime = 0) {
    this.deltaTime = 0;
    this._currentTime = initTime;
    this._lastTickTime = initTime;
    this._startTime = initTime;
    this._lastTime = initTime;
    this._frameDuration = K / maxFps;
    this._fps = maxFps;
    this._speed = 1;
    this._hasChildren = false;
    this._head = null;
    this._tail = null;
  }
  get fps() {
    return this._fps;
  }
  set fps(frameRate) {
    const fr = +frameRate;
    const fps = fr < minValue ? minValue : fr;
    const frameDuration = K / fps;
    if (fps > defaults.frameRate) defaults.frameRate = fps;
    this._fps = fps;
    this._frameDuration = frameDuration;
  }
  get speed() {
    return this._speed;
  }
  set speed(playbackRate) {
    const pbr = +playbackRate;
    this._speed = pbr < minValue ? minValue : pbr;
  }
  /**
   * @param  {Number} time
   * @return {tickModes}
   */
  requestTick(time) {
    const frameDuration = this._frameDuration;
    const elapsed = time - this._lastTickTime;
    const scaled = frameDuration * 0.25;
    const tolerance = scaled < 4 ? scaled : 4;
    if (elapsed + tolerance < frameDuration) return tickModes.NONE;
    this._lastTickTime = elapsed >= frameDuration ? time - elapsed % frameDuration : time;
    return tickModes.AUTO;
  }
  /**
   * @param  {Number} time
   * @return {Number}
   */
  computeDeltaTime(time) {
    const delta = time - this._lastTime;
    this.deltaTime = delta;
    this._lastTime = time;
    return delta;
  }
};

// node_modules/animejs/dist/modules/animation/additive.js
var additive = {
  animation: null,
  update: noop
};
var addAdditiveAnimation = (lookups2) => {
  let animation = additive.animation;
  if (!animation) {
    animation = {
      duration: minValue,
      computeDeltaTime: noop,
      _offset: 0,
      _delay: 0,
      _head: null,
      _tail: null
    };
    additive.animation = animation;
    additive.update = () => {
      lookups2.forEach((propertyAnimation) => {
        for (let propertyName in propertyAnimation) {
          const tweens = propertyAnimation[propertyName];
          const lookupTween = tweens._head;
          if (lookupTween) {
            const valueType = lookupTween._valueType;
            const additiveValues = valueType === valueTypes.COMPLEX || valueType === valueTypes.COLOR ? cloneArray(lookupTween._fromNumbers) : null;
            let additiveValue = lookupTween._fromNumber;
            let tween = tweens._tail;
            while (tween && tween !== lookupTween) {
              if (additiveValues) {
                for (let i = 0, l = tween._numbers.length; i < l; i++) additiveValues[i] += tween._numbers[i];
              } else {
                additiveValue += tween._number;
              }
              tween = tween._prevAdd;
            }
            lookupTween._toNumber = additiveValue;
            lookupTween._toNumbers = additiveValues;
          }
        }
      });
      render(animation, 1, 1, 0, tickModes.FORCE);
    };
  }
  return animation;
};

// node_modules/animejs/dist/modules/engine/engine.js
var engineTickMethod = /* @__PURE__ */ (() => isBrowser ? requestAnimationFrame : setImmediate)();
var engineCancelMethod = /* @__PURE__ */ (() => isBrowser ? cancelAnimationFrame : clearImmediate)();
var Engine = class extends Clock2 {
  /** @param {Number} [initTime] */
  constructor(initTime) {
    super(initTime);
    this.useDefaultMainLoop = true;
    this.pauseOnDocumentHidden = true;
    this.defaults = defaults;
    this.paused = true;
    this.reqId = 0;
  }
  update() {
    const time = this._currentTime = now();
    if (this.requestTick(time)) {
      this.computeDeltaTime(time);
      const engineSpeed = this._speed;
      const engineFps = this._fps;
      let activeTickable = (
        /** @type {Tickable} */
        this._head
      );
      while (activeTickable) {
        const nextTickable = activeTickable._next;
        if (!activeTickable.paused) {
          tick(
            activeTickable,
            (time - activeTickable._startTime) * activeTickable._speed * engineSpeed,
            0,
            // !muteCallbacks
            0,
            // !internalRender
            activeTickable._fps < engineFps ? activeTickable.requestTick(time) : tickModes.AUTO
          );
        } else {
          removeChild(this, activeTickable);
          this._hasChildren = !!this._tail;
          activeTickable._running = false;
          if (activeTickable.completed && !activeTickable._cancelled) {
            activeTickable.cancel();
          }
        }
        activeTickable = nextTickable;
      }
      additive.update();
    }
  }
  wake() {
    if (this.useDefaultMainLoop && !this.reqId) {
      this.requestTick(now());
      this.reqId = engineTickMethod(tickEngine);
    }
    return this;
  }
  pause() {
    if (!this.reqId) return;
    this.paused = true;
    return killEngine();
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    forEachChildren(this, (child) => child.resetTime());
    return this.wake();
  }
  // Getter and setter for speed
  get speed() {
    return this._speed * (globals.timeScale === 1 ? 1 : K);
  }
  set speed(playbackRate) {
    const speed = playbackRate * globals.timeScale;
    if (this._speed === speed) return;
    this._speed = speed;
    forEachChildren(this, (child) => child.speed = child._speed);
  }
  // Getter and setter for timeUnit
  get timeUnit() {
    return globals.timeScale === 1 ? "ms" : "s";
  }
  set timeUnit(unit) {
    const secondsScale = 1e-3;
    const isSecond = unit === "s";
    const newScale = isSecond ? secondsScale : 1;
    if (globals.timeScale !== newScale) {
      globals.timeScale = newScale;
      globals.tickThreshold = 200 * newScale;
      const scaleFactor = isSecond ? secondsScale : K;
      this.defaults.duration *= scaleFactor;
      this._speed *= scaleFactor;
    }
  }
  // Getter and setter for precision
  get precision() {
    return globals.precision;
  }
  set precision(precision) {
    globals.precision = precision;
  }
};
var engine = /* @__PURE__ */ (() => {
  const engine2 = new Engine(now());
  if (isBrowser) {
    globalVersions.engine = engine2;
    doc.addEventListener("visibilitychange", () => {
      if (!engine2.pauseOnDocumentHidden) return;
      doc.hidden ? engine2.pause() : engine2.resume();
    });
  }
  return engine2;
})();
var tickEngine = () => {
  if (engine._head) {
    engine.reqId = engineTickMethod(tickEngine);
    engine.update();
  } else {
    engine.reqId = 0;
  }
};
var killEngine = () => {
  engineCancelMethod(
    /** @type {NodeJS.Immediate & Number} */
    engine.reqId
  );
  engine.reqId = 0;
  return engine;
};

// node_modules/animejs/dist/modules/animation/composition.js
var lookups = {
  /** @type {TweenReplaceLookups} */
  _rep: /* @__PURE__ */ new WeakMap(),
  /** @type {TweenAdditiveLookups} */
  _add: /* @__PURE__ */ new Map()
};
var getTweenSiblings = (target2, property, lookup = "_rep") => {
  const lookupMap = lookups[lookup];
  let targetLookup = lookupMap.get(target2);
  if (!targetLookup) {
    targetLookup = {};
    lookupMap.set(target2, targetLookup);
  }
  return targetLookup[property] ? targetLookup[property] : targetLookup[property] = {
    _head: null,
    _tail: null
  };
};
var addTweenSortMethod = (p, c) => {
  return p._isOverridden || p._absoluteStartTime > c._absoluteStartTime;
};
var overrideTween = (tween) => {
  tween._isOverlapped = 1;
  tween._isOverridden = 1;
  tween._changeDuration = minValue;
  tween._currentTime = minValue;
};
var composeTween = (tween, siblings) => {
  const tweenCompositionType = tween._composition;
  if (tweenCompositionType === compositionTypes.replace) {
    const tweenAbsStartTime = tween._absoluteStartTime;
    addChild(siblings, tween, addTweenSortMethod, "_prevRep", "_nextRep");
    const prevSibling = tween._prevRep;
    if (prevSibling) {
      const prevParent = prevSibling.parent;
      const prevAbsEndTime = prevSibling._absoluteEndTime;
      if (
        // Check if the previous tween is from a different animation
        tween.parent.id !== prevParent.id && // Check if the animation has loops
        prevParent.iterationCount > 1 && // Check if _absoluteChangeEndTime of last loop overlaps the current tween
        prevAbsEndTime + (prevParent.duration - prevParent.iterationDuration) > tweenAbsStartTime
      ) {
        overrideTween(prevSibling);
        let prevPrevSibling = prevSibling._prevRep;
        while (prevPrevSibling && prevPrevSibling.parent.id === prevParent.id) {
          overrideTween(prevPrevSibling);
          prevPrevSibling = prevPrevSibling._prevRep;
        }
      }
      const absoluteUpdateStartTime = tween._absoluteUpdateStartTime;
      if (prevAbsEndTime > absoluteUpdateStartTime) {
        const prevChangeStartTime = prevSibling._startTime;
        const prevTLOffset = prevAbsEndTime - (prevChangeStartTime + prevSibling._updateDuration);
        const updatedPrevChangeDuration = round(absoluteUpdateStartTime - prevTLOffset - prevChangeStartTime, 12);
        prevSibling._changeDuration = updatedPrevChangeDuration;
        prevSibling._currentTime = updatedPrevChangeDuration;
        prevSibling._isOverlapped = 1;
        if (updatedPrevChangeDuration < minValue) {
          overrideTween(prevSibling);
        }
      }
      const tweenParentTL = tween.parent.parent;
      if (!tweenParentTL || tweenParentTL !== prevParent.parent) {
        let pausePrevParentAnimation = true;
        forEachChildren(prevParent, (t) => {
          if (!t._isOverlapped) pausePrevParentAnimation = false;
        });
        if (pausePrevParentAnimation) {
          const prevParentTL = prevParent.parent;
          if (prevParentTL) {
            let pausePrevParentTL = true;
            forEachChildren(prevParentTL, (a) => {
              if (a !== prevParent) {
                forEachChildren(a, (t) => {
                  if (!t._isOverlapped) pausePrevParentTL = false;
                });
              }
            });
            if (pausePrevParentTL) {
              prevParentTL.cancel();
            }
          } else {
            prevParent.cancel();
          }
        }
      }
    }
  } else if (tweenCompositionType === compositionTypes.blend) {
    const additiveTweenSiblings = getTweenSiblings(tween.target, tween.property, "_add");
    const additiveAnimation = addAdditiveAnimation(lookups._add);
    let lookupTween = additiveTweenSiblings._head;
    if (!lookupTween) {
      lookupTween = { ...tween };
      lookupTween._composition = compositionTypes.replace;
      lookupTween._updateDuration = minValue;
      lookupTween._startTime = 0;
      lookupTween._numbers = cloneArray(tween._fromNumbers);
      lookupTween._number = 0;
      lookupTween._next = null;
      lookupTween._prev = null;
      addChild(additiveTweenSiblings, lookupTween);
      addChild(additiveAnimation, lookupTween);
    }
    const toNumber = tween._toNumber;
    tween._fromNumber = lookupTween._fromNumber - toNumber;
    tween._toNumber = 0;
    tween._numbers = cloneArray(tween._fromNumbers);
    tween._number = 0;
    lookupTween._fromNumber = toNumber;
    if (tween._toNumbers.length) {
      const toNumbers = cloneArray(tween._toNumbers);
      toNumbers.forEach((value, i) => {
        tween._fromNumbers[i] = lookupTween._fromNumbers[i] - value;
        tween._toNumbers[i] = 0;
      });
      lookupTween._fromNumbers = toNumbers;
    }
    addChild(additiveTweenSiblings, tween, null, "_prevAdd", "_nextAdd");
  }
  return tween;
};
var removeTweenSliblings = (tween) => {
  const tweenComposition = tween._composition;
  if (tweenComposition !== compositionTypes.none) {
    const tweenTarget = tween.target;
    const tweenProperty = tween.property;
    const replaceTweensLookup = lookups._rep;
    const replaceTargetProps = replaceTweensLookup.get(tweenTarget);
    const tweenReplaceSiblings = replaceTargetProps[tweenProperty];
    removeChild(tweenReplaceSiblings, tween, "_prevRep", "_nextRep");
    if (tweenComposition === compositionTypes.blend) {
      const addTweensLookup = lookups._add;
      const addTargetProps = addTweensLookup.get(tweenTarget);
      if (!addTargetProps) return;
      const additiveTweenSiblings = addTargetProps[tweenProperty];
      const additiveAnimation = additive.animation;
      removeChild(additiveTweenSiblings, tween, "_prevAdd", "_nextAdd");
      const lookupTween = additiveTweenSiblings._head;
      if (lookupTween && lookupTween === additiveTweenSiblings._tail) {
        removeChild(additiveTweenSiblings, lookupTween, "_prevAdd", "_nextAdd");
        removeChild(additiveAnimation, lookupTween);
        let shouldClean = true;
        for (let prop in addTargetProps) {
          if (addTargetProps[prop]._head) {
            shouldClean = false;
            break;
          }
        }
        if (shouldClean) {
          addTweensLookup.delete(tweenTarget);
        }
      }
    }
  }
  return tween;
};
var removeTargetsFromJSAnimation = (targetsArray, animation, propertyName) => {
  let tweensMatchesTargets = false;
  forEachChildren(animation, (tween) => {
    const tweenTarget = tween.target;
    if (targetsArray.includes(tweenTarget)) {
      const tweenName = tween.property;
      const tweenType = tween._tweenType;
      const normalizePropName = sanitizePropertyName(propertyName, tweenTarget, tweenType);
      if (!normalizePropName || normalizePropName && normalizePropName === tweenName) {
        if (tween.parent._tail === tween && tween._tweenType === tweenTypes.TRANSFORM && tween._prev && tween._prev._tweenType === tweenTypes.TRANSFORM) {
          tween._prev._renderTransforms = 1;
        }
        removeChild(animation, tween);
        removeTweenSliblings(tween);
        tweensMatchesTargets = true;
      }
    }
  }, true);
  return tweensMatchesTargets;
};
var removeTargetsFromRenderable = (targetsArray, renderable, propertyName) => {
  const parent = (
    /** @type {Renderable|typeof engine} **/
    renderable ? renderable : engine
  );
  let removeMatches;
  if (parent._hasChildren) {
    let iterationDuration = 0;
    forEachChildren(parent, (child) => {
      if (!child._hasChildren) {
        removeMatches = removeTargetsFromJSAnimation(
          targetsArray,
          /** @type {JSAnimation} */
          child,
          propertyName
        );
        if (removeMatches && !child._head) {
          child.cancel();
          removeChild(parent, child);
        } else {
          const childTLOffset = child._offset + child._delay;
          const childDur = childTLOffset + child.duration;
          if (childDur > iterationDuration) {
            iterationDuration = childDur;
          }
        }
      }
      if (child._head) {
        removeTargetsFromRenderable(targetsArray, child, propertyName);
      } else {
        child._hasChildren = false;
      }
    }, true);
    if (!isUnd(
      /** @type {Renderable} */
      parent.iterationDuration
    )) {
      parent.iterationDuration = iterationDuration;
    }
  } else {
    removeMatches = removeTargetsFromJSAnimation(
      targetsArray,
      /** @type {JSAnimation} */
      parent,
      propertyName
    );
  }
  if (removeMatches && !parent._head) {
    parent._hasChildren = false;
    if (
      /** @type {Renderable} */
      parent.cancel
    ) parent.cancel();
  }
};

// node_modules/animejs/dist/modules/timer/timer.js
var resetTimerProperties = (timer) => {
  timer.paused = true;
  timer.began = false;
  timer.completed = false;
  return timer;
};
var reviveTimer = (timer) => {
  if (!timer._cancelled) return timer;
  if (timer._hasChildren) {
    forEachChildren(timer, reviveTimer);
  } else {
    forEachChildren(timer, (tween) => {
      if (tween._composition !== compositionTypes.none) {
        composeTween(tween, getTweenSiblings(tween.target, tween.property));
      }
    });
  }
  timer._cancelled = 0;
  return timer;
};
var timerId = 0;
var sortByPriority = (prev, child) => prev._priority > child._priority;
var Timer2 = class extends Clock2 {
  /**
   * @param {TimerParams} [parameters]
   * @param {Timeline} [parent]
   * @param {Number} [parentPosition]
   */
  constructor(parameters = {}, parent = null, parentPosition = 0) {
    super(0);
    ++timerId;
    const {
      id,
      delay,
      duration,
      reversed,
      alternate,
      loop,
      loopDelay,
      autoplay,
      frameRate,
      playbackRate,
      priority,
      onComplete,
      onLoop,
      onPause,
      onBegin,
      onBeforeUpdate,
      onUpdate
    } = parameters;
    if (scope.current) scope.current.register(this);
    const timerInitTime = parent ? 0 : engine._lastTickTime;
    const timerDefaults = parent ? parent.defaults : globals.defaults;
    const timerDelay = (
      /** @type {Number} */
      isFnc(delay) || isUnd(delay) ? timerDefaults.delay : +delay
    );
    const timerDuration = isFnc(duration) || isUnd(duration) ? Infinity : +duration;
    const timerLoop = setValue(loop, timerDefaults.loop);
    const timerLoopDelay = setValue(loopDelay, timerDefaults.loopDelay);
    let timerIterationCount = timerLoop === true || timerLoop === Infinity || /** @type {Number} */
    timerLoop < 0 ? Infinity : (
      /** @type {Number} */
      timerLoop + 1
    );
    let offsetPosition = 0;
    if (parent) {
      offsetPosition = parentPosition;
    } else {
      if (!engine.reqId) engine.requestTick(now());
      offsetPosition = (engine._lastTickTime - engine._startTime) * globals.timeScale;
    }
    this.id = !isUnd(id) ? id : timerId;
    this.parent = parent;
    this.duration = clampInfinity((timerDuration + timerLoopDelay) * timerIterationCount - timerLoopDelay) || minValue;
    this.backwards = false;
    this.paused = true;
    this.began = false;
    this.completed = false;
    this.onBegin = onBegin || timerDefaults.onBegin;
    this.onBeforeUpdate = onBeforeUpdate || timerDefaults.onBeforeUpdate;
    this.onUpdate = onUpdate || timerDefaults.onUpdate;
    this.onLoop = onLoop || timerDefaults.onLoop;
    this.onPause = onPause || timerDefaults.onPause;
    this.onComplete = onComplete || timerDefaults.onComplete;
    this.iterationDuration = timerDuration;
    this.iterationCount = timerIterationCount;
    this._autoplay = parent ? false : setValue(autoplay, timerDefaults.autoplay);
    this._offset = offsetPosition;
    this._delay = timerDelay;
    this._loopDelay = timerLoopDelay;
    this._iterationTime = 0;
    this._currentIteration = 0;
    this._resolve = noop;
    this._running = false;
    this._reversed = +setValue(reversed, timerDefaults.reversed);
    this._reverse = this._reversed;
    this._cancelled = 0;
    this._alternate = setValue(alternate, timerDefaults.alternate);
    this._prev = null;
    this._next = null;
    this._lastTickTime = timerInitTime;
    this._startTime = timerInitTime;
    this._lastTime = timerInitTime;
    this._fps = setValue(frameRate, timerDefaults.frameRate);
    this._speed = setValue(playbackRate, timerDefaults.playbackRate);
    this._priority = +setValue(priority, 1);
  }
  get cancelled() {
    return !!this._cancelled;
  }
  set cancelled(cancelled) {
    cancelled ? this.cancel() : this.reset(true).play();
  }
  get currentTime() {
    return clamp4(round(this._currentTime, globals.precision), -this._delay, this.duration);
  }
  set currentTime(time) {
    const paused2 = this.paused;
    this.pause().seek(+time);
    if (!paused2) this.resume();
  }
  get iterationCurrentTime() {
    return clamp4(round(this._iterationTime, globals.precision), 0, this.iterationDuration);
  }
  set iterationCurrentTime(time) {
    this.currentTime = this.iterationDuration * this._currentIteration + time;
  }
  get progress() {
    return clamp4(round(this._currentTime / this.duration, 10), 0, 1);
  }
  set progress(progress) {
    this.currentTime = this.duration * progress;
  }
  get iterationProgress() {
    return clamp4(round(this._iterationTime / this.iterationDuration, 10), 0, 1);
  }
  set iterationProgress(progress) {
    const iterationDuration = this.iterationDuration;
    this.currentTime = iterationDuration * this._currentIteration + iterationDuration * progress;
  }
  get currentIteration() {
    return this._currentIteration;
  }
  set currentIteration(iterationCount) {
    this.currentTime = this.iterationDuration * clamp4(+iterationCount, 0, this.iterationCount - 1);
  }
  get reversed() {
    return !!this._reversed;
  }
  set reversed(reverse) {
    reverse ? this.reverse() : this.play();
  }
  get speed() {
    return super.speed;
  }
  set speed(playbackRate) {
    super.speed = playbackRate;
    this.resetTime();
  }
  /**
   * @param  {Boolean} [softReset]
   * @return {this}
   */
  reset(softReset = false) {
    reviveTimer(this);
    if (this._reversed && !this._reverse) this.reversed = false;
    this._iterationTime = this.iterationDuration;
    tick(this, 0, 1, ~~softReset, tickModes.FORCE);
    resetTimerProperties(this);
    if (this._hasChildren) {
      forEachChildren(this, resetTimerProperties);
    }
    return this;
  }
  /**
   * @param  {Boolean} internalRender
   * @return {this}
   */
  init(internalRender = false) {
    this.fps = this._fps;
    this.speed = this._speed;
    if (!internalRender && this._hasChildren) {
      tick(this, this.duration, 1, ~~internalRender, tickModes.FORCE);
    }
    this.reset(internalRender);
    const autoplay = this._autoplay;
    if (autoplay === true) {
      this.resume();
    } else if (autoplay && !isUnd(
      /** @type {ScrollObserver} */
      autoplay.linked
    )) {
      autoplay.link(this);
    }
    return this;
  }
  /** @return {this} */
  resetTime() {
    const timeScale = 1 / (this._speed * engine._speed);
    this._startTime = now() - (this._currentTime + this._delay) * timeScale;
    return this;
  }
  /** @return {this} */
  pause() {
    if (this.paused) return this;
    this.paused = true;
    this.onPause(this);
    return this;
  }
  /** @return {this} */
  resume() {
    if (!this.paused) return this;
    this.paused = false;
    if (this.duration <= minValue && !this._hasChildren) {
      tick(this, minValue, 0, 0, tickModes.FORCE);
    } else {
      if (!this._running) {
        addChild(engine, this, sortByPriority);
        engine._hasChildren = true;
        this._running = true;
      }
      this.resetTime();
      this._startTime -= 12;
      engine.wake();
    }
    return this;
  }
  /** @return {this} */
  restart() {
    return this.reset().resume();
  }
  /**
   * @param  {Number} time
   * @param  {Boolean|Number} [muteCallbacks]
   * @param  {Boolean|Number} [internalRender]
   * @return {this}
   */
  seek(time, muteCallbacks = 0, internalRender = 0) {
    reviveTimer(this);
    this.completed = false;
    const isPaused = this.paused;
    this.paused = true;
    tick(this, time + this._delay, ~~muteCallbacks, ~~internalRender, tickModes.AUTO);
    return isPaused ? this : this.resume();
  }
  /** @return {this} */
  alternate() {
    const reversed = this._reversed;
    const count = this.iterationCount;
    const duration = this.iterationDuration;
    const iterations = count === Infinity ? floor(maxValue / duration) : count;
    this._reversed = +(this._alternate && !(iterations % 2) ? reversed : !reversed);
    if (count === Infinity) {
      this.iterationProgress = this._reversed ? 1 - this.iterationProgress : this.iterationProgress;
    } else {
      this.seek(duration * iterations - this._currentTime);
    }
    this.resetTime();
    return this;
  }
  /** @return {this} */
  play() {
    if (this._reversed) this.alternate();
    return this.resume();
  }
  /** @return {this} */
  reverse() {
    if (!this._reversed) this.alternate();
    return this.resume();
  }
  // TODO: Move all the animation / tweens / children related code to Animation / Timeline
  /** @return {this} */
  cancel() {
    if (this._hasChildren) {
      forEachChildren(this, (child) => child.cancel(), true);
    } else {
      forEachChildren(this, removeTweenSliblings);
    }
    this._cancelled = 1;
    return this.pause();
  }
  /**
   * @param  {Number} newDuration
   * @return {this}
   */
  stretch(newDuration) {
    const currentDuration = this.duration;
    const normlizedDuration = normalizeTime(newDuration);
    if (currentDuration === normlizedDuration) return this;
    const timeScale = newDuration / currentDuration;
    const isSetter = newDuration <= minValue;
    this.duration = isSetter ? minValue : normlizedDuration;
    this.iterationDuration = isSetter ? minValue : normalizeTime(this.iterationDuration * timeScale);
    this._offset *= timeScale;
    this._delay *= timeScale;
    this._loopDelay *= timeScale;
    return this;
  }
  /**
    * Cancels the timer by seeking it back to 0 and reverting the attached scroller if necessary
    * @return {this}
    */
  revert() {
    tick(this, 0, 1, 0, tickModes.AUTO);
    const ap = (
      /** @type {ScrollObserver} */
      this._autoplay
    );
    if (ap && ap.linked && ap.linked === this) ap.revert();
    return this.cancel();
  }
  /**
    * Imediatly completes the timer, cancels it and triggers the onComplete callback
    * @param  {Boolean|Number} [muteCallbacks]
    * @return {this}
    */
  complete(muteCallbacks = 0) {
    return this.seek(this.duration, muteCallbacks).cancel();
  }
  /**
   * @typedef {this & {then: null}} ResolvedTimer
   */
  /**
   * @param  {Callback<ResolvedTimer>} [callback]
   * @return Promise<this>
   */
  then(callback = noop) {
    const then = this.then;
    const onResolve = () => {
      this.then = null;
      callback(
        /** @type {ResolvedTimer} */
        this
      );
      this.then = then;
      this._resolve = noop;
    };
    return new Promise((r) => {
      this._resolve = () => r(onResolve());
      if (this.completed) this._resolve();
      return this;
    });
  }
};

// node_modules/animejs/dist/modules/core/targets.js
function getNodeList(v) {
  const n = isStr(v) ? scope.root.querySelectorAll(v) : v;
  if (n instanceof NodeList || n instanceof HTMLCollection) return n;
}
function parseTargets(targets) {
  if (isNil(targets)) return (
    /** @type {TargetsArray} */
    []
  );
  if (!isBrowser) return (
    /** @type {JSTargetsArray} */
    isArr(targets) && targets.flat(Infinity) || [targets]
  );
  if (isArr(targets)) {
    const flattened = targets.flat(Infinity);
    const parsed = [];
    for (let i = 0, l = flattened.length; i < l; i++) {
      const item = flattened[i];
      if (!isNil(item)) {
        const nodeList2 = getNodeList(item);
        if (nodeList2) {
          for (let j = 0, jl = nodeList2.length; j < jl; j++) {
            const subItem = nodeList2[j];
            if (!isNil(subItem)) {
              let isDuplicate = false;
              for (let k = 0, kl = parsed.length; k < kl; k++) {
                if (parsed[k] === subItem) {
                  isDuplicate = true;
                  break;
                }
              }
              if (!isDuplicate) {
                parsed.push(subItem);
              }
            }
          }
        } else {
          let isDuplicate = false;
          for (let j = 0, jl = parsed.length; j < jl; j++) {
            if (parsed[j] === item) {
              isDuplicate = true;
              break;
            }
          }
          if (!isDuplicate) {
            parsed.push(item);
          }
        }
      }
    }
    return parsed;
  }
  const nodeList = getNodeList(targets);
  if (nodeList) return (
    /** @type {DOMTargetsArray} */
    Array.from(nodeList)
  );
  return (
    /** @type {TargetsArray} */
    [targets]
  );
}
function registerTargets(targets) {
  const parsedTargetsArray = parseTargets(targets);
  const parsedTargetsLength = parsedTargetsArray.length;
  for (let i = 0; i < parsedTargetsLength; i++) {
    const target2 = parsedTargetsArray[i];
    if (!target2[isRegisteredTargetSymbol]) {
      target2[isRegisteredTargetSymbol] = true;
      const isSvgType = isSvg(target2);
      const isDom = (
        /** @type {DOMTarget} */
        target2.nodeType || isSvgType
      );
      if (isDom) {
        target2[isDomSymbol] = true;
        target2[isSvgSymbol] = isSvgType;
        target2[transformsSymbol] = {};
      }
    }
  }
  return parsedTargetsArray;
}

// node_modules/animejs/dist/modules/core/units.js
var angleUnitsMap = { "deg": 1, "rad": 180 / PI, "turn": 360 };
var convertedValuesCache = {};
var convertValueUnit = (el, decomposedValue, unit, force = false) => {
  const currentUnit = decomposedValue.u;
  const currentNumber = decomposedValue.n;
  if (decomposedValue.t === valueTypes.UNIT && currentUnit === unit) {
    return decomposedValue;
  }
  const cachedKey = currentNumber + currentUnit + unit;
  const cached = convertedValuesCache[cachedKey];
  if (!isUnd(cached) && !force) {
    decomposedValue.n = cached;
  } else {
    let convertedValue;
    if (currentUnit in angleUnitsMap) {
      convertedValue = currentNumber * angleUnitsMap[currentUnit] / angleUnitsMap[unit];
    } else {
      const baseline = 100;
      const tempEl = (
        /** @type {DOMTarget} */
        el.cloneNode()
      );
      const parentNode = el.parentNode;
      const parentEl = parentNode && parentNode !== doc ? parentNode : doc.body;
      parentEl.appendChild(tempEl);
      const elStyle = tempEl.style;
      elStyle.width = baseline + currentUnit;
      const currentUnitWidth = (
        /** @type {HTMLElement} */
        tempEl.offsetWidth || baseline
      );
      elStyle.width = baseline + unit;
      const newUnitWidth = (
        /** @type {HTMLElement} */
        tempEl.offsetWidth || baseline
      );
      const factor = currentUnitWidth / newUnitWidth;
      parentEl.removeChild(tempEl);
      convertedValue = factor * currentNumber;
    }
    decomposedValue.n = convertedValue;
    convertedValuesCache[cachedKey] = convertedValue;
  }
  decomposedValue.t === valueTypes.UNIT;
  decomposedValue.u = unit;
  return decomposedValue;
};

// node_modules/animejs/dist/modules/easings/none.js
var none = (t) => t;

// node_modules/animejs/dist/modules/easings/eases/parser.js
var easeInPower = (p = 1.68) => (t) => pow(t, +p);
var easeTypes = {
  in: (easeIn) => (t) => easeIn(t),
  out: (easeIn) => (t) => 1 - easeIn(1 - t),
  inOut: (easeIn) => (t) => t < 0.5 ? easeIn(t * 2) / 2 : 1 - easeIn(t * -2 + 2) / 2,
  outIn: (easeIn) => (t) => t < 0.5 ? (1 - easeIn(1 - t * 2)) / 2 : (easeIn(t * 2 - 1) + 1) / 2
};
var halfPI = PI / 2;
var doublePI = PI * 2;
var easeInFunctions = {
  [emptyString]: easeInPower,
  Quad: easeInPower(2),
  Cubic: easeInPower(3),
  Quart: easeInPower(4),
  Quint: easeInPower(5),
  /** @type {EasingFunction} */
  Sine: (t) => 1 - cos(t * halfPI),
  /** @type {EasingFunction} */
  Circ: (t) => 1 - sqrt(1 - t * t),
  /** @type {EasingFunction} */
  Expo: (t) => t ? pow(2, 10 * t - 10) : 0,
  /** @type {EasingFunction} */
  Bounce: (t) => {
    let pow2, b = 4;
    while (t < ((pow2 = pow(2, --b)) - 1) / 11) ;
    return 1 / pow(4, 3 - b) - 7.5625 * pow((pow2 * 3 - 2) / 22 - t, 2);
  },
  /** @type {BackEasing} */
  Back: (overshoot = 1.7) => (t) => (+overshoot + 1) * t * t * t - +overshoot * t * t,
  /** @type {ElasticEasing} */
  Elastic: (amplitude = 1, period = 0.3) => {
    const a = clamp4(+amplitude, 1, 10);
    const p = clamp4(+period, minValue, 2);
    const s = p / doublePI * asin(1 / a);
    const e = doublePI / p;
    return (t) => t === 0 || t === 1 ? t : -a * pow(2, -10 * (1 - t)) * sin((1 - t - s) * e);
  }
};
var eases = /* @__PURE__ */ (() => {
  const list = { linear: none, none };
  for (let type in easeTypes) {
    for (let name in easeInFunctions) {
      const easeIn = easeInFunctions[name];
      const easeType = easeTypes[type];
      list[type + name] = /** @type {EasingFunctionWithParams|EasingFunction} */
      name === emptyString || name === "Back" || name === "Elastic" ? (a, b) => easeType(
        /** @type {EasingFunctionWithParams} */
        easeIn(a, b)
      ) : easeType(
        /** @type {EasingFunction} */
        easeIn
      );
    }
  }
  return (
    /** @type {EasesFunctions} */
    list
  );
})();
var easesLookups = { linear: none, none };
var parseEaseString = (string) => {
  if (easesLookups[string]) return easesLookups[string];
  if (string.indexOf("(") <= -1) {
    const hasParams = easeTypes[string] || string.includes("Back") || string.includes("Elastic");
    const parsedFn = (
      /** @type {EasingFunction} */
      hasParams ? (
        /** @type {EasingFunctionWithParams} */
        eases[string]()
      ) : eases[string]
    );
    return parsedFn ? easesLookups[string] = parsedFn : none;
  } else {
    const split = string.slice(0, -1).split("(");
    const parsedFn = (
      /** @type {EasingFunctionWithParams} */
      eases[split[0]]
    );
    return parsedFn ? easesLookups[string] = parsedFn(...split[1].split(",")) : none;
  }
};
var deprecated = ["steps(", "irregular(", "linear(", "cubicBezier("];
var parseEase = (ease) => {
  if (isStr(ease)) {
    for (let i = 0, l = deprecated.length; i < l; i++) {
      if (stringStartsWith(ease, deprecated[i])) {
        console.warn(`String syntax for \`ease: "${ease}"\` has been removed from the core and replaced by importing and passing the easing function directly: \`ease: ${ease}\``);
        return none;
      }
    }
  }
  const easeFunc = isFnc(ease) ? ease : isStr(ease) ? parseEaseString(
    /** @type {String} */
    ease
  ) : none;
  return easeFunc;
};

// node_modules/animejs/dist/modules/animation/animation.js
var fromTargetObject = createDecomposedValueTargetObject();
var toTargetObject = createDecomposedValueTargetObject();
var inlineStylesStore = {};
var toFunctionStore = { func: null };
var fromFunctionStore = { func: null };
var keyframesTargetArray = [null];
var fastSetValuesArray = [null, null];
var keyObjectTarget = { to: null };
var tweenId = 0;
var JSAnimationId = 0;
var keyframes;
var key;
var generateKeyframes = (keyframes2, parameters) => {
  const properties = {};
  if (isArr(keyframes2)) {
    const propertyNames = [].concat(.../** @type {DurationKeyframes} */
    keyframes2.map((key2) => Object.keys(key2))).filter(isKey);
    for (let i = 0, l = propertyNames.length; i < l; i++) {
      const propName = propertyNames[i];
      const propArray = (
        /** @type {DurationKeyframes} */
        keyframes2.map((key2) => {
          const newKey = {};
          for (let p in key2) {
            const keyValue = (
              /** @type {TweenPropValue} */
              key2[p]
            );
            if (isKey(p)) {
              if (p === propName) {
                newKey.to = keyValue;
              }
            } else {
              newKey[p] = keyValue;
            }
          }
          return newKey;
        })
      );
      properties[propName] = /** @type {ArraySyntaxValue} */
      propArray;
    }
  } else {
    const totalDuration = (
      /** @type {Number} */
      setValue(parameters.duration, globals.defaults.duration)
    );
    const keys = Object.keys(keyframes2).map((key2) => {
      return { o: parseFloat(key2) / 100, p: keyframes2[key2] };
    }).sort((a, b) => a.o - b.o);
    keys.forEach((key2) => {
      const offset = key2.o;
      const prop = key2.p;
      for (let name in prop) {
        if (isKey(name)) {
          let propArray = (
            /** @type {Array} */
            properties[name]
          );
          if (!propArray) propArray = properties[name] = [];
          const duration = offset * totalDuration;
          let length = propArray.length;
          let prevKey = propArray[length - 1];
          const keyObj = { to: prop[name] };
          let durProgress = 0;
          for (let i = 0; i < length; i++) {
            durProgress += propArray[i].duration;
          }
          if (length === 1) {
            keyObj.from = prevKey.to;
          }
          if (prop.ease) {
            keyObj.ease = prop.ease;
          }
          keyObj.duration = duration - (length ? durProgress : 0);
          propArray.push(keyObj);
        }
      }
      return key2;
    });
    for (let name in properties) {
      const propArray = (
        /** @type {Array} */
        properties[name]
      );
      let prevEase;
      for (let i = 0, l = propArray.length; i < l; i++) {
        const prop = propArray[i];
        const currentEase = prop.ease;
        prop.ease = prevEase ? prevEase : void 0;
        prevEase = currentEase;
      }
      if (!propArray[0].duration) {
        propArray.shift();
      }
    }
  }
  return properties;
};
var JSAnimation = class extends Timer2 {
  /**
   * @param {TargetsParam} targets
   * @param {AnimationParams} parameters
   * @param {Timeline} [parent]
   * @param {Number} [parentPosition]
   * @param {Boolean} [fastSet=false]
   * @param {Number} [index=0]
   * @param {TargetsArray} [allTargets]
   */
  constructor(targets, parameters, parent, parentPosition, fastSet = false, index = 0, allTargets) {
    super(
      /** @type {TimerParams & AnimationParams} */
      parameters,
      parent,
      parentPosition
    );
    this._head;
    this._tail;
    ++JSAnimationId;
    const parsedTargets = registerTargets(targets);
    const targetsLength = parsedTargets.length;
    const kfParams = (
      /** @type {AnimationParams} */
      parameters.keyframes
    );
    const params2 = (
      /** @type {AnimationParams} */
      kfParams ? mergeObjects(generateKeyframes(
        /** @type {DurationKeyframes} */
        kfParams,
        parameters
      ), parameters) : parameters
    );
    const {
      id,
      delay,
      duration,
      ease,
      playbackEase,
      modifier,
      composition,
      onRender
    } = params2;
    const animDefaults = parent ? parent.defaults : globals.defaults;
    const animEase = setValue(ease, animDefaults.ease);
    const animPlaybackEase = setValue(playbackEase, animDefaults.playbackEase);
    const parsedAnimPlaybackEase = animPlaybackEase ? parseEase(animPlaybackEase) : null;
    const hasSpring = !isUnd(
      /** @type {Spring} */
      animEase.ease
    );
    const tEasing = hasSpring ? (
      /** @type {Spring} */
      animEase.ease
    ) : setValue(ease, parsedAnimPlaybackEase ? "linear" : animDefaults.ease);
    const tDuration = hasSpring ? (
      /** @type {Spring} */
      animEase.settlingDuration
    ) : setValue(duration, animDefaults.duration);
    const tDelay = setValue(delay, animDefaults.delay);
    const tModifier = modifier || animDefaults.modifier;
    const tComposition = isUnd(composition) && targetsLength >= K ? compositionTypes.none : !isUnd(composition) ? composition : animDefaults.composition;
    const absoluteOffsetTime = this._offset + (parent ? parent._offset : 0);
    if (hasSpring) animEase.parent = this;
    let iterationDuration = NaN;
    let iterationDelay = NaN;
    let animationAnimationLength = 0;
    let shouldTriggerRender = 0;
    for (let targetIndex = 0; targetIndex < targetsLength; targetIndex++) {
      const target2 = parsedTargets[targetIndex];
      const ti = index || targetIndex;
      const tl = allTargets || parsedTargets;
      let lastTransformGroupIndex = NaN;
      let lastTransformGroupLength = NaN;
      for (let p in params2) {
        if (isKey(p)) {
          const tweenType = getTweenType(target2, p);
          const adapterProp = resolveAdapterEntry(target2, p);
          const propName = sanitizePropertyName(p, target2, tweenType);
          let propValue = params2[p];
          const isPropValueArray = isArr(propValue);
          if (fastSet && !isPropValueArray) {
            fastSetValuesArray[0] = propValue;
            fastSetValuesArray[1] = propValue;
            propValue = fastSetValuesArray;
          }
          if (isPropValueArray) {
            const arrayLength = (
              /** @type {Array} */
              propValue.length
            );
            const isNotObjectValue = !isObj(propValue[0]);
            if (arrayLength === 2 && isNotObjectValue) {
              keyObjectTarget.to = /** @type {TweenParamValue} */
              /** @type {unknown} */
              propValue;
              keyframesTargetArray[0] = keyObjectTarget;
              keyframes = keyframesTargetArray;
            } else if (arrayLength > 2 && isNotObjectValue) {
              keyframes = [];
              propValue.forEach((v, i) => {
                if (!i) {
                  fastSetValuesArray[0] = v;
                } else if (i === 1) {
                  fastSetValuesArray[1] = v;
                  keyframes.push(fastSetValuesArray);
                } else {
                  keyframes.push(v);
                }
              });
            } else {
              keyframes = /** @type {Array.<TweenKeyValue>} */
              propValue;
            }
          } else {
            keyframesTargetArray[0] = propValue;
            keyframes = keyframesTargetArray;
          }
          let siblings = null;
          let prevTween = null;
          let firstTweenChangeStartTime = NaN;
          let lastTweenChangeEndTime = 0;
          let tweenIndex = 0;
          for (let l = keyframes.length; tweenIndex < l; tweenIndex++) {
            const keyframe = keyframes[tweenIndex];
            if (isObj(keyframe)) {
              key = keyframe;
            } else {
              keyObjectTarget.to = /** @type {TweenParamValue} */
              keyframe;
              key = keyObjectTarget;
            }
            toFunctionStore.func = null;
            fromFunctionStore.func = null;
            const computedComposition = getFunctionValue(setValue(key.composition, tComposition), target2, ti, tl, null, null);
            const tweenComposition = isNum(computedComposition) ? computedComposition : compositionTypes[computedComposition];
            if (!siblings && tweenComposition !== compositionTypes.none) siblings = getTweenSiblings(target2, propName);
            const tailTween = siblings ? siblings._tail : null;
            const prevSiblingTween = parent && tailTween && tailTween.parent.parent === parent ? tailTween : prevTween;
            const computedToValue = getFunctionValue(key.to, target2, ti, tl, toFunctionStore, prevSiblingTween);
            let tweenToValue;
            if (isObj(computedToValue) && !isUnd(computedToValue.to)) {
              key = computedToValue;
              tweenToValue = computedToValue.to;
            } else {
              tweenToValue = computedToValue;
            }
            const tweenFromValue = getFunctionValue(key.from, target2, ti, tl, fromFunctionStore, prevSiblingTween);
            const easeToParse = key.ease || tEasing;
            const easeFunctionResult = getFunctionValue(easeToParse, target2, ti, tl, null, prevSiblingTween);
            const keyEasing = isFnc(easeFunctionResult) || isStr(easeFunctionResult) ? easeFunctionResult : easeToParse;
            const hasSpring2 = !isUnd(keyEasing) && !isUnd(
              /** @type {Spring} */
              keyEasing.ease
            );
            const tweenEasing = hasSpring2 ? (
              /** @type {Spring} */
              keyEasing.ease
            ) : keyEasing;
            const tweenDuration = hasSpring2 ? (
              /** @type {Spring} */
              keyEasing.settlingDuration
            ) : getFunctionValue(setValue(key.duration, l > 1 ? getFunctionValue(tDuration, target2, ti, tl, null, prevSiblingTween) / l : tDuration), target2, ti, tl, null, prevSiblingTween);
            const tweenDelay = getFunctionValue(setValue(key.delay, !tweenIndex ? tDelay : 0), target2, ti, tl, null, prevSiblingTween);
            const tweenModifier = key.modifier || tModifier;
            const hasFromvalue = !isUnd(tweenFromValue);
            const hasToValue = !isUnd(tweenToValue);
            const isFromToArray = isArr(tweenToValue);
            const isFromToValue = isFromToArray || hasFromvalue && hasToValue;
            const tweenUpdateStartLocal = prevTween ? lastTweenChangeEndTime : 0;
            const tweenStartTime = prevTween ? lastTweenChangeEndTime + tweenDelay : tweenDelay;
            const absoluteStartTime = round(absoluteOffsetTime + tweenStartTime, 12);
            const absoluteUpdateStartTime = round(absoluteOffsetTime + tweenUpdateStartLocal, 12);
            if (!shouldTriggerRender && (hasFromvalue || isFromToArray)) shouldTriggerRender = 1;
            let prevSibling = prevTween;
            if (tweenComposition !== compositionTypes.none) {
              let nextSibling = siblings._head;
              while (nextSibling && nextSibling._absoluteStartTime <= absoluteStartTime) {
                if (!nextSibling._isOverridden) prevSibling = nextSibling;
                nextSibling = nextSibling._nextRep;
                if (nextSibling && nextSibling._absoluteStartTime >= absoluteStartTime) {
                  while (nextSibling) {
                    overrideTween(nextSibling);
                    nextSibling = nextSibling._nextRep;
                  }
                }
              }
            }
            if (isFromToValue) {
              decomposeRawValue(isFromToArray ? getFunctionValue(tweenToValue[0], target2, ti, tl, fromFunctionStore, prevSiblingTween) : tweenFromValue, fromTargetObject);
              decomposeRawValue(isFromToArray ? getFunctionValue(tweenToValue[1], target2, ti, tl, toFunctionStore, prevSiblingTween) : tweenToValue, toTargetObject);
              const originalValue = getOriginalAnimatableValue(target2, propName, tweenType, inlineStylesStore);
              if (fromTargetObject.t === valueTypes.NUMBER) {
                if (prevSibling) {
                  if (prevSibling._valueType === valueTypes.UNIT) {
                    fromTargetObject.t = valueTypes.UNIT;
                    fromTargetObject.u = prevSibling._unit;
                  }
                } else {
                  decomposeRawValue(
                    originalValue,
                    decomposedOriginalValue
                  );
                  if (decomposedOriginalValue.t === valueTypes.UNIT) {
                    fromTargetObject.t = valueTypes.UNIT;
                    fromTargetObject.u = decomposedOriginalValue.u;
                  }
                }
              }
            } else {
              if (hasToValue) {
                decomposeRawValue(tweenToValue, toTargetObject);
              } else {
                if (prevTween) {
                  decomposeTweenValue(prevTween, toTargetObject);
                } else {
                  decomposeRawValue(parent && prevSibling && prevSibling.parent.parent === parent ? prevSibling._value : getOriginalAnimatableValue(target2, propName, tweenType, inlineStylesStore), toTargetObject);
                }
              }
              if (hasFromvalue) {
                decomposeRawValue(tweenFromValue, fromTargetObject);
              } else {
                if (prevTween) {
                  decomposeTweenValue(prevTween, fromTargetObject);
                } else {
                  decomposeRawValue(parent && prevSibling && prevSibling.parent.parent === parent ? prevSibling._value : getOriginalAnimatableValue(target2, propName, tweenType, inlineStylesStore), fromTargetObject);
                }
              }
            }
            if (fromTargetObject.o) {
              fromTargetObject.n = getRelativeValue(
                !prevSibling ? decomposeRawValue(
                  getOriginalAnimatableValue(target2, propName, tweenType, inlineStylesStore),
                  decomposedOriginalValue
                ).n : prevSibling._toNumber,
                fromTargetObject.n,
                fromTargetObject.o
              );
            }
            if (toTargetObject.o) {
              toTargetObject.n = getRelativeValue(fromTargetObject.n, toTargetObject.n, toTargetObject.o);
            }
            if (fromTargetObject.t !== toTargetObject.t) {
              if (fromTargetObject.t === valueTypes.COMPLEX || toTargetObject.t === valueTypes.COMPLEX) {
                const complexValue = fromTargetObject.t === valueTypes.COMPLEX ? fromTargetObject : toTargetObject;
                const notComplexValue = fromTargetObject.t === valueTypes.COMPLEX ? toTargetObject : fromTargetObject;
                notComplexValue.t = valueTypes.COMPLEX;
                notComplexValue.s = cloneArray(complexValue.s);
                notComplexValue.d = complexValue.d.map(() => notComplexValue.n);
              } else if (fromTargetObject.t === valueTypes.UNIT || toTargetObject.t === valueTypes.UNIT) {
                const unitValue = fromTargetObject.t === valueTypes.UNIT ? fromTargetObject : toTargetObject;
                const notUnitValue = fromTargetObject.t === valueTypes.UNIT ? toTargetObject : fromTargetObject;
                notUnitValue.t = valueTypes.UNIT;
                notUnitValue.u = unitValue.u;
              } else if (fromTargetObject.t === valueTypes.COLOR || toTargetObject.t === valueTypes.COLOR) {
                const colorValue = fromTargetObject.t === valueTypes.COLOR ? fromTargetObject : toTargetObject;
                const notColorValue = fromTargetObject.t === valueTypes.COLOR ? toTargetObject : fromTargetObject;
                notColorValue.t = valueTypes.COLOR;
                notColorValue.d = colorValue.d.map(() => 0);
              }
            }
            if (fromTargetObject.u !== toTargetObject.u) {
              let valueToConvert = toTargetObject.u ? fromTargetObject : toTargetObject;
              valueToConvert = convertValueUnit(
                /** @type {DOMTarget} */
                target2,
                valueToConvert,
                toTargetObject.u ? toTargetObject.u : fromTargetObject.u,
                false
              );
            }
            if (toTargetObject.d && fromTargetObject.d && toTargetObject.d.length !== fromTargetObject.d.length) {
              const longestValue = fromTargetObject.d.length > toTargetObject.d.length ? fromTargetObject : toTargetObject;
              const shortestValue = longestValue === fromTargetObject ? toTargetObject : fromTargetObject;
              shortestValue.d = longestValue.d.map((_, i) => isUnd(shortestValue.d[i]) ? 0 : shortestValue.d[i]);
              shortestValue.s = cloneArray(longestValue.s);
            }
            const tweenUpdateDuration = round(+tweenDuration || minValue, 12);
            let inlineValue = inlineStylesStore[propName];
            if (!isNil(inlineValue)) inlineStylesStore[propName] = null;
            const tweenSetter = adapterProp ? adapterProp.set : null;
            lastTweenChangeEndTime = round(tweenStartTime + tweenUpdateDuration, 12);
            const fromD = fromTargetObject.d;
            const toD = toTargetObject.d;
            const toS = toTargetObject.s;
            const tween = {
              parent: this,
              id: tweenId++,
              property: propName,
              target: target2,
              _value: null,
              _toFunc: toFunctionStore.func,
              _fromFunc: fromFunctionStore.func,
              _ease: parseEase(tweenEasing),
              _fromNumbers: fromD ? cloneArray(fromD) : emptyArray,
              _toNumbers: toD ? cloneArray(toD) : emptyArray,
              _strings: toS ? cloneArray(toS) : emptyArray,
              _fromNumber: fromTargetObject.n,
              _toNumber: toTargetObject.n,
              _numbers: fromD ? cloneArray(fromD) : emptyArray,
              // For additive tween and animatables
              _number: fromTargetObject.n,
              // For additive tween and animatables
              _unit: toTargetObject.u,
              _modifier: tweenModifier,
              _currentTime: 0,
              _startTime: tweenStartTime,
              _delay: +tweenDelay,
              _updateDuration: tweenUpdateDuration,
              _changeDuration: tweenUpdateDuration,
              _absoluteStartTime: absoluteStartTime,
              _absoluteUpdateStartTime: absoluteUpdateStartTime,
              _absoluteEndTime: round(absoluteOffsetTime + lastTweenChangeEndTime, 12),
              _hasFromValue: hasFromvalue || isFromToArray ? 1 : 0,
              // NOTE: Investigate bit packing to stores ENUM / BOOL
              _tweenType: tweenType,
              _setter: tweenSetter,
              _valueType: toTargetObject.t,
              _composition: tweenComposition,
              _isOverlapped: 0,
              _isOverridden: 0,
              _renderTransforms: 0,
              _inlineValue: inlineValue,
              _prevRep: null,
              // For replaced tween
              _nextRep: null,
              // For replaced tween
              _prevAdd: null,
              // For additive tween
              _nextAdd: null,
              // For additive tween
              _prev: null,
              _next: null
            };
            if (tweenComposition !== compositionTypes.none) {
              composeTween(tween, siblings);
            }
            const vt = tween._valueType;
            if (vt === valueTypes.COMPLEX) {
              tween._value = composeComplexValue(tween, 1, -1);
            } else if (vt === valueTypes.UNIT) {
              tween._value = `${tweenModifier(tween._toNumber)}${tween._unit}`;
            } else if (vt === valueTypes.COLOR) {
              const d = toTargetObject.d;
              tween._value = `rgba(${round(d[0], 0)},${round(d[1], 0)},${round(d[2], 0)},${d[3]})`;
            } else {
              tween._value = tweenModifier(tween._toNumber);
            }
            if (isNaN(firstTweenChangeStartTime)) {
              firstTweenChangeStartTime = tween._startTime;
            }
            prevTween = tween;
            animationAnimationLength++;
            addChild(this, tween);
          }
          if (isNaN(iterationDelay) || firstTweenChangeStartTime < iterationDelay) {
            iterationDelay = firstTweenChangeStartTime;
          }
          if (isNaN(iterationDuration) || lastTweenChangeEndTime > iterationDuration) {
            iterationDuration = lastTweenChangeEndTime;
          }
          if (tweenType === tweenTypes.TRANSFORM) {
            lastTransformGroupIndex = animationAnimationLength - tweenIndex;
            lastTransformGroupLength = animationAnimationLength;
          }
        }
      }
      if (!isNaN(lastTransformGroupIndex)) {
        let i = 0;
        forEachChildren(this, (tween) => {
          if (i >= lastTransformGroupIndex && i < lastTransformGroupLength) {
            tween._renderTransforms = 1;
            if (tween._composition === compositionTypes.blend) {
              forEachChildren(additive.animation, (additiveTween) => {
                if (additiveTween.id === tween.id) {
                  additiveTween._renderTransforms = 1;
                }
              });
            }
          }
          i++;
        });
      }
    }
    if (!targetsLength) {
      console.warn(`No target found. Make sure the element you're trying to animate is accessible before creating your animation.`);
    }
    if (iterationDelay) {
      forEachChildren(this, (tween) => {
        if (!(tween._startTime - tween._delay)) {
          tween._delay -= iterationDelay;
        }
        tween._startTime -= iterationDelay;
      });
      iterationDuration -= iterationDelay;
    } else {
      iterationDelay = 0;
    }
    if (!iterationDuration) {
      iterationDuration = minValue;
      this.iterationCount = 0;
    }
    this.targets = parsedTargets;
    this.id = !isUnd(id) ? id : JSAnimationId;
    this.duration = iterationDuration === minValue ? minValue : clampInfinity((iterationDuration + this._loopDelay) * this.iterationCount - this._loopDelay) || minValue;
    this.onRender = onRender || animDefaults.onRender;
    this._ease = parsedAnimPlaybackEase;
    this._delay = iterationDelay;
    this.iterationDuration = iterationDuration;
    if (!this._autoplay && shouldTriggerRender) this.onRender(this);
  }
  /**
   * @param  {Number} newDuration
   * @return {this}
   */
  stretch(newDuration) {
    const currentDuration = this.duration;
    if (currentDuration === normalizeTime(newDuration)) return this;
    const timeScale = newDuration / currentDuration;
    forEachChildren(this, (tween) => {
      tween._updateDuration = normalizeTime(tween._updateDuration * timeScale);
      tween._changeDuration = normalizeTime(tween._changeDuration * timeScale);
      tween._currentTime *= timeScale;
      tween._delay *= timeScale;
      tween._startTime *= timeScale;
      tween._absoluteStartTime *= timeScale;
      tween._absoluteUpdateStartTime *= timeScale;
      tween._absoluteEndTime *= timeScale;
    });
    return super.stretch(newDuration);
  }
  /**
   * @return {this}
   */
  refresh() {
    forEachChildren(this, (tween) => {
      const toFunc = tween._toFunc;
      const fromFunc = tween._fromFunc;
      if (toFunc || fromFunc) {
        if (fromFunc) {
          decomposeRawValue(fromFunc(), fromTargetObject);
          if (fromTargetObject.u !== tween._unit && tween.target[isDomSymbol]) {
            convertValueUnit(
              /** @type {DOMTarget} */
              tween.target,
              fromTargetObject,
              tween._unit,
              true
            );
          }
          tween._fromNumbers = cloneArray(fromTargetObject.d);
          tween._fromNumber = fromTargetObject.n;
        } else if (toFunc) {
          decomposeRawValue(getOriginalAnimatableValue(tween.target, tween.property, tween._tweenType), decomposedOriginalValue);
          tween._fromNumbers = cloneArray(decomposedOriginalValue.d);
          tween._fromNumber = decomposedOriginalValue.n;
        }
        if (toFunc) {
          decomposeRawValue(toFunc(), toTargetObject);
          tween._toNumbers = cloneArray(toTargetObject.d);
          tween._strings = cloneArray(toTargetObject.s);
          tween._toNumber = toTargetObject.o ? getRelativeValue(tween._fromNumber, toTargetObject.n, toTargetObject.o) : toTargetObject.n;
        }
      }
    });
    if (this.duration === minValue) this.restart();
    return this;
  }
  /**
   * Cancel the animation and revert all the values affected by this animation to their original state
   * @return {this}
   */
  revert() {
    super.revert();
    return revertValues(this);
  }
  /**
   * @typedef {this & {then: null}} ResolvedJSAnimation
   */
  /**
   * @param  {Callback<ResolvedJSAnimation>} [callback]
   * @return Promise<this>
   */
  then(callback) {
    return super.then(callback);
  }
};

// node_modules/animejs/dist/modules/timeline/position.js
var getPrevChildOffset = (timeline, timePosition) => {
  if (stringStartsWith(timePosition, "<")) {
    const goToPrevAnimationOffset = timePosition[1] === "<";
    const prevAnimation = (
      /** @type {Tickable} */
      timeline._tail
    );
    const prevOffset = prevAnimation ? prevAnimation._offset + prevAnimation._delay : 0;
    return goToPrevAnimationOffset ? prevOffset : prevOffset + prevAnimation.duration;
  }
};
var parseTimelinePosition = (timeline, timePosition) => {
  let tlDuration = timeline.iterationDuration;
  if (tlDuration === minValue) tlDuration = 0;
  if (isUnd(timePosition)) return tlDuration;
  if (isNum(+timePosition)) return +timePosition;
  const timePosStr = (
    /** @type {String} */
    timePosition
  );
  const tlLabels = timeline ? timeline.labels : null;
  const hasLabels = !isNil(tlLabels);
  const prevOffset = getPrevChildOffset(timeline, timePosStr);
  const hasSibling = !isUnd(prevOffset);
  const matchedRelativeOperator = relativeValuesExecRgx.exec(timePosStr);
  if (matchedRelativeOperator) {
    const fullOperator = matchedRelativeOperator[0];
    const split = timePosStr.split(fullOperator);
    const labelOffset = hasLabels && split[0] ? tlLabels[split[0]] : tlDuration;
    const parsedOffset = hasSibling ? prevOffset : hasLabels ? labelOffset : tlDuration;
    const parsedNumericalOffset = +split[1];
    return getRelativeValue(parsedOffset, parsedNumericalOffset, fullOperator[0]);
  } else {
    return hasSibling ? prevOffset : hasLabels ? !isUnd(tlLabels[timePosStr]) ? tlLabels[timePosStr] : tlDuration : tlDuration;
  }
};

// node_modules/animejs/dist/modules/timeline/timeline.js
function getTimelineTotalDuration(tl) {
  return clampInfinity((tl.iterationDuration + tl._loopDelay) * tl.iterationCount - tl._loopDelay) || minValue;
}
function addTlChild(childParams, tl, timePosition, targets, index, allTargets) {
  const isSetter = isNum(childParams.duration) && /** @type {Number} */
  childParams.duration <= minValue;
  const adjustedPosition = isSetter ? timePosition - minValue : timePosition;
  if (tl.composition) tick(tl, adjustedPosition, 1, 1, tickModes.AUTO);
  const tlChild = targets ? new JSAnimation(
    targets,
    /** @type {AnimationParams} */
    childParams,
    tl,
    adjustedPosition,
    false,
    index,
    allTargets
  ) : new Timer2(
    /** @type {TimerParams} */
    childParams,
    tl,
    adjustedPosition
  );
  if (tl.composition) tlChild.init(true);
  addChild(tl, tlChild);
  forEachChildren(tl, (child) => {
    const childTLOffset = child._offset + child._delay;
    const childDur = childTLOffset + child.duration;
    if (childDur > tl.iterationDuration) tl.iterationDuration = childDur;
  });
  tl.duration = getTimelineTotalDuration(tl);
  return tl;
}
var TLId = 0;
var Timeline = class extends Timer2 {
  /**
   * @param {TimelineParams} [parameters]
   */
  constructor(parameters = {}) {
    super(
      /** @type {TimerParams&TimelineParams} */
      parameters,
      null,
      0
    );
    ++TLId;
    this.id = !isUnd(parameters.id) ? parameters.id : TLId;
    this.duration = 0;
    this.labels = {};
    const defaultsParams = parameters.defaults;
    const globalDefaults = globals.defaults;
    this.defaults = defaultsParams ? mergeObjects(defaultsParams, globalDefaults) : globalDefaults;
    this.composition = setValue(parameters.composition, true);
    this.onRender = parameters.onRender || globalDefaults.onRender;
    const tlPlaybackEase = setValue(parameters.playbackEase, globalDefaults.playbackEase);
    this._ease = tlPlaybackEase ? parseEase(tlPlaybackEase) : null;
    this.iterationDuration = 0;
  }
  /**
   * @overload
   * @param {TargetsParam} a1
   * @param {AnimationParams} a2
   * @param {TimelinePosition|StaggerFunction<Number|String>|TweakRegister} [a3]
   * @return {this}
   *
   * @overload
   * @param {TimerParams} a1
   * @param {TimelinePosition} [a2]
   * @return {this}
   *
   * @param {TargetsParam|TimerParams} a1
   * @param {TimelinePosition|AnimationParams} a2
   * @param {TimelinePosition|StaggerFunction<Number|String>|TweakRegister} [a3]
   */
  add(a1, a2, a3) {
    const isAnim = isObj(a2);
    const isTimer = isObj(a1);
    if (isAnim || isTimer) {
      this._hasChildren = true;
      if (isAnim) {
        const childParams = (
          /** @type {AnimationParams} */
          a2
        );
        const editorHook = globals.editor && globals.editor.addTimelineChild;
        const isStaggerType = a3 && /** @type {TweakRegister} */
        a3.type === "Stagger" && globals.editor;
        const staggeredPosition = isFnc(a3) ? a3 : null;
        if (staggeredPosition || isStaggerType) {
          const parsedTargetsArray = parseTargets(
            /** @type {TargetsParam} */
            a1
          );
          const tlDuration = this.duration;
          const tlIterationDuration = this.iterationDuration;
          const id = childParams.id;
          let i = 0;
          const parsedLength = parsedTargetsArray.length;
          const resolvedParams = editorHook ? editorHook(
            /** @type {TargetsParam} */
            a1,
            childParams,
            this.id,
            a3,
            parsedLength
          ) : null;
          const staggerFn = staggeredPosition || globals.editor.resolveStagger(
            /** @type {TweakRegister} */
            a3.defaultValue
          );
          parsedTargetsArray.forEach((target2) => {
            const staggeredChildParams = { ...resolvedParams || childParams };
            this.duration = tlDuration;
            this.iterationDuration = tlIterationDuration;
            if (!isUnd(id)) staggeredChildParams.id = id + "-" + i;
            const staggeredTimePosition = parseTimelinePosition(this, staggerFn(target2, i, parsedTargetsArray, null, this));
            addTlChild(
              staggeredChildParams,
              this,
              staggeredTimePosition,
              target2,
              i,
              parsedTargetsArray
            );
            i++;
          });
        } else {
          const resolvedChildParams = editorHook ? editorHook(
            /** @type {TargetsParam} */
            a1,
            childParams,
            this.id,
            a3
          ) : childParams;
          const resolvedPosition = a3 && /** @type {*} */
          a3.type ? (
            /** @type {*} */
            a3.defaultValue
          ) : a3;
          addTlChild(
            resolvedChildParams,
            this,
            parseTimelinePosition(this, resolvedPosition),
            /** @type {TargetsParam} */
            a1
          );
        }
      } else {
        addTlChild(
          /** @type TimerParams */
          a1,
          this,
          parseTimelinePosition(this, a2)
        );
      }
      if (this.composition) this.init(true);
      return this;
    }
  }
  /**
   * @overload
   * @param {Tickable} [synced]
   * @param {TimelinePosition} [position]
   * @return {this}
   *
   * @overload
   * @param {globalThis.Animation} [synced]
   * @param {TimelinePosition} [position]
   * @return {this}
   *
   * @overload
   * @param {WAAPIAnimation} [synced]
   * @param {TimelinePosition} [position]
   * @return {this}
   *
   * @param {Tickable|WAAPIAnimation|globalThis.Animation} [synced]
   * @param {TimelinePosition} [position]
   */
  sync(synced, position) {
    if (isUnd(synced) || synced && isUnd(synced.pause)) return this;
    synced.pause();
    const duration = +/** @type {globalThis.Animation} */
    (synced.effect ? (
      /** @type {globalThis.Animation} */
      synced.effect.getTiming().duration
    ) : (
      /** @type {Tickable} */
      synced.duration
    ));
    if (!isUnd(synced) && !isUnd(
      /** @type {WAAPIAnimation} */
      synced.persist
    )) {
      synced.persist = true;
    }
    const editor = globals.editor;
    const childHook = editor && editor.addTimelineChild;
    if (editor && editor.addTimelineSync) {
      position = editor.addTimelineSync(synced, position, this.id);
      editor.addTimelineChild = null;
    }
    const result = this.add(synced, { currentTime: [0, duration], duration, delay: 0, ease: "linear", playbackEase: "linear" }, position);
    if (editor) editor.addTimelineChild = childHook;
    return result;
  }
  /**
   * @param  {TargetsParam} targets
   * @param  {AnimationParams} parameters
   * @param  {TimelinePosition|StaggerFunction<Number|String>|TweakRegister} [position]
   * @return {this}
   */
  set(targets, parameters, position) {
    if (isUnd(parameters)) return this;
    parameters.duration = minValue;
    parameters.composition = compositionTypes.replace;
    return this.add(targets, parameters, position);
  }
  /**
   * @param {Callback<Timer>} callback
   * @param {TimelinePosition} [position]
   * @return {this}
   */
  call(callback, position) {
    if (isUnd(callback) || callback && !isFnc(callback)) return this;
    if (globals.editor && globals.editor.addTimelineCall) position = globals.editor.addTimelineCall(callback, position, this.id);
    return this.add({ duration: 0, delay: 0, onComplete: () => callback(this) }, position);
  }
  /**
   * @param {String} labelName
   * @param {TimelinePosition} [position]
   * @return {this}
   *
   */
  label(labelName, position) {
    if (isUnd(labelName) || labelName && !isStr(labelName)) return this;
    if (globals.editor && globals.editor.addTimelineLabel) position = globals.editor.addTimelineLabel(labelName, position, this.id);
    this.labels[labelName] = parseTimelinePosition(this, position);
    return this;
  }
  /**
   * @param  {TargetsParam} targets
   * @param  {String} [propertyName]
   * @return {this}
   */
  remove(targets, propertyName) {
    removeTargetsFromRenderable(parseTargets(targets), this, propertyName);
    return this;
  }
  /**
   * @param  {Number} newDuration
   * @return {this}
   */
  stretch(newDuration) {
    const currentDuration = this.duration;
    if (currentDuration === normalizeTime(newDuration)) return this;
    const timeScale = newDuration / currentDuration;
    const labels = this.labels;
    forEachChildren(this, (child) => child.stretch(child.duration * timeScale));
    for (let labelName in labels) labels[labelName] *= timeScale;
    return super.stretch(newDuration);
  }
  /**
   * @return {this}
   */
  refresh() {
    forEachChildren(this, (child) => {
      if (
        /** @type {JSAnimation} */
        child.refresh
      ) child.refresh();
    });
    return this;
  }
  /**
   * @return {this}
   */
  revert() {
    super.revert();
    forEachChildren(this, (child) => child.revert, true);
    return revertValues(this);
  }
  /**
   * @typedef {this & {then: null}} ResolvedTimeline
   */
  /**
   * @param  {Callback<ResolvedTimeline>} [callback]
   * @return Promise<this>
   */
  then(callback) {
    return super.then(callback);
  }
};
var createTimeline = (parameters) => {
  if (globals.editor) {
    return (
      /** @type {Timeline} */
      /** @type {unknown} */
      globals.editor.addTimeline(parameters)
    );
  }
  return new Timeline(parameters).init();
};

// ────── [전시 코드] ────── 이 작품을 위해 쓴 코드
// works/first_dawn/arrival-sequence.js
var ARRIVAL_FLEET_AT = 82;
var ARRIVAL_GROUND_AT = 102;
var arrivalStoryTime = (t) =>
  t < ARRIVAL_FLEET_AT
    ? 68 + (t - 68) * (14 / (ARRIVAL_FLEET_AT - 68))
    : t < ARRIVAL_GROUND_AT
      ? 82 + (t - ARRIVAL_FLEET_AT) * (26 / (ARRIVAL_GROUND_AT - ARRIVAL_FLEET_AT))
      : t + 108 - ARRIVAL_GROUND_AT;
// After the fleet passes, ease the atmosphere from the approach rate to
// a slow drift. Simulation and camera clocks retain their original units.
function atmosphereTime(t) {
  if (t <= ARRIVAL_GROUND_AT) return arrivalStoryTime(t);
  const dt = t - ARRIVAL_GROUND_AT;
  const drift = 0.12,
    entry = 26 / (ARRIVAL_GROUND_AT - ARRIVAL_FLEET_AT);
  return 108 + drift * dt - (entry - drift) * 4 * Math.expm1(-dt / 4);
}
var arrivalShot = (t) =>
  t < ARRIVAL_FLEET_AT ? "surface-overhead" : t < ARRIVAL_GROUND_AT ? "surface-fleet" : "surface";
// Flight coordinates relative to the observation post. The same lanes and
// hull sizes are used on all displays, including during the shadow fit.
// [cross-track, height above datum, range, hull scale, approach angle, roll-out end]
const arrivalFormation = [
  [-258, 484, 1870, 1.6, 6.8, 8.0],
  [620, 640, 5940, 0.65, 0, 0],
  [391, 574, 2910, 0.906, 8.8, 9.7],
  [-410, 406, 3250, 0.735, 7.9, 11.4],
  [53, 421, 2960, 0.759, 7.3, 13.3],
  [-330, 270, 5280, 2.8, 0, 0],
];
const arrivalSpeedRatio = [1.08, 0.1, 0.9, 0.75, 0.8, 0.36];
const arrivalScale = 1.25 / arrivalFormation[0][3];
const flightLength = Math.hypot(780, 1500);
const flightX = 780 / flightLength,
  flightZ = 1500 / flightLength;
const flightYaw = Math.atan2(flightX, flightZ);
// Integrate a quintic velocity blend. End the approach at the existing
// 1350-unit waypoint and match the speed of the following ground pass.
const integratedStep = (u) => u * u * u * u * (2.5 + u * (-3 + u));
const approachDuration = ARRIVAL_GROUND_AT - ARRIVAL_FLEET_AT;
const approachRange = 1350,
  approachPeakAt = 5.2,
  entrySpeed = 55;
const passSpeed = (approachRange * 0.65 * 0.8) / 13.8; // inherited drone pass speed
const peakSpeed =
  (2 * approachRange -
    entrySpeed * approachPeakAt -
    passSpeed * (approachDuration - approachPeakAt)) /
  approachDuration;
function arrivalApproachTravel(seconds) {
  const t = MathUtils.clamp(seconds - ARRIVAL_FLEET_AT, 0, approachDuration + 30);
  if (t >= approachDuration) return approachRange + (t - approachDuration) * passSpeed;
  if (t <= approachPeakAt)
    return (
      entrySpeed * t +
      (peakSpeed - entrySpeed) * approachPeakAt * integratedStep(t / approachPeakAt)
    );
  const tail = t - approachPeakAt,
    span = approachDuration - approachPeakAt;
  return (
    0.5 * approachPeakAt * (entrySpeed + peakSpeed) +
    peakSpeed * tail +
    (passSpeed - peakSpeed) * span * integratedStep(tail / span)
  );
}
// Pitch follows the tangent of the descent. Integrating the remaining
// slope makes altitude and angular velocity continuous at level flight.
const arrivalGlides = arrivalFormation.map((f, i) => {
  if (!f[5]) return null;
  const level = arrivalApproachTravel(ARRIVAL_FLEET_AT + f[5]);
  // The lead vessel is already rounding out when the camera joins it.
  const begin = i === 0 ? 0 : arrivalApproachTravel(ARRIVAL_FLEET_AT + f[5] - 6.6);
  return { level, span: level - begin, grade: Math.tan(MathUtils.degToRad(f[4])) };
});
const SUPPORT_PASS_END = ARRIVAL_FLEET_AT + 8;
const supportAim = new Vector3();
function frameSupportPass(camera, lead, seconds, heightAt) {
  // Dolly on a shallow arc around the stern. The eye moves in world
  // space with a fixed lens, so the nozzles grow against the far ridge.
  const u = MathUtils.clamp(
    (seconds - ARRIVAL_FLEET_AT) / (SUPPORT_PASS_END - ARRIVAL_FLEET_AT),
    0,
    1,
  );
  const progress = 0.62 * u + 0.38 * MathUtils.smoothstep(u, 0, 1);
  const angle = MathUtils.degToRad(29.7 + 5.1 * progress);
  const radius = 1740 - 375 * progress;
  const side = -radius * Math.sin(angle),
    back = radius * Math.cos(angle);
  const eye = camera.position;
  eye.set(
    lead.position.x + flightZ * side - flightX * back,
    lead.position.y - radius * (0.095 + 0.042 * progress),
    lead.position.z - flightX * side - flightZ * back,
  );
  eye.y = Math.max(eye.y, heightAt(eye.x, eye.z) + 60);
  const focus = 204 + 60 * progress;
  supportAim.set(
    lead.position.x - flightX * focus,
    lead.position.y + 43 - 57 * progress,
    lead.position.z - flightZ * focus,
  );
  const field = MathUtils.lerp(0.422, 0.435, MathUtils.smootherstep(camera.aspect, 0.48, 1.6));
  camera.fov = MathUtils.radToDeg(2 * Math.atan(field / Math.min(1.78, camera.aspect)));
  camera.up.set(0, 1, 0);
  camera.lookAt(supportAim);
  camera.updateProjectionMatrix();
}
function arrivalNarrow(aspect) {
  return 1 - MathUtils.smootherstep(aspect, 0.65, 1.35);
}
function placeArrivalFleet(fleet, seconds, surfaceHeightAt) {
  const travel = arrivalApproachTravel(seconds);
  const anchorHeight = surfaceHeightAt(730, 1020) + 6;
  for (let i = 0; i < fleet.length; i++) {
    const ship = fleet[i],
      f = arrivalFormation[i],
      glide = arrivalGlides[i];
    ship.visible = !!glide; // TR-X05 and TR-X06 stay in orbit.
    if (!glide) continue;
    const ratio = arrivalSpeedRatio[i],
      depth = f[2] - travel * ratio;
    const remaining = Math.max(0, glide.level - travel);
    const u = Math.min(1, remaining / glide.span);
    // The lead's slope is already easing at entry. Its integral supplies
    // the altitude above level flight, so the hull follows its trajectory.
    const slope = i === 0 ? u * u * (2 - u) : MathUtils.smootherstep(u, 0, 1);
    const area = i === 0 ? u * u * u * (2 / 3 - u / 4) : integratedStep(u);
    const lift = glide.grade * ratio * (glide.span * area + Math.max(0, remaining - glide.span));
    const pitch = Math.atan(glide.grade * slope);
    ship.position.set(
      730 + flightZ * f[0] - flightX * depth,
      anchorHeight + f[1] + lift,
      1020 - flightX * f[0] - flightZ * depth,
    );
    ship.scale.setScalar(f[3] * arrivalScale);
    ship.rotation.set(pitch, flightYaw, 0.015 * (i - 2) * (0.4 + 0.6 * slope), "YXZ");
    for (const jet of ship.userData.jets) jet.visible = false;
    if (ship.userData.cradle) placeReleasedCradle(ship, seconds);
  }
}

// ── TR-X01 lets CRADLE go ───────────────────────────────────────────────────
// The bay is open below. CRADLE falls free for a moment, until it is clear of the ship, then its
// four engines take up its weight, turn it upright and brake its forward speed. The braking comes
// from the lean of the hull: tan(lean) = forward braking / vertical thrust, as for every lander.
// It is the lander that comes down in terraform (CARGO_ENTRY).
//
// Accurate: free fall, and that a craft brakes sideways only by leaning.
// Approximate: no air drag; each engine force settles in along an exponential.
// Artistic: the fleet is drawn 2.19 times as large as the ground scene, and gravity (0.8 g) with
// it, so that the fall looks right beside the ships; the moment of release and the rate of descent.
const CRADLE_RELEASE = {
  at: 107.5,
  freeFall: 2.2,
  gravity: 0.8 * 9.81 * 2.19,
  descent: 14,
  settle: 1.15,
  braking: 4.6,
  brakingRise: 0.6,
  upright: 2.4,
  gone: 14,
};
function cradleFlight(seconds) {
  const { at, freeFall, gravity: g, descent, settle, braking, brakingRise } = CRADLE_RELEASE;
  const t = Math.max(0, seconds - at),
    fall = Math.min(t, freeFall),
    b = t - fall;
  // Speed downward after ignition: descent + (k + c b) e^(-b / settle). It starts with the speed
  // and the acceleration of the fall, so the thrust grows from nothing.
  const k = g * freeFall - descent,
    c = g + k / settle,
    e = Math.exp(-b / settle),
    r = brakingRise,
    f = Math.exp(-b / r);
  const drop =
    0.5 * g * fall * fall +
    descent * b +
    k * settle * (1 - e) +
    c * settle * (settle * (1 - e) - b * e);
  const lift = b > 0 ? g - (c - (k + c * b) / settle) * e : 0;
  // The braking follows the thrust with a short delay, so the hull turns without a jerk.
  const push = braking * (1 - (1 + b / r) * f);
  return {
    drop,
    behind: braking * (0.5 * b * b - 2 * r * b + 3 * r * r * (1 - f) - r * b * f),
    lean: b > 0 ? Math.atan2(push, Math.max(lift, 1e-6)) : 0,
    thrust: Math.hypot(lift, push) / g,
    engines: b,
  };
}
const cradleTurn = new Quaternion(),
  cradleHull = new Quaternion(),
  cradleAxis = new Vector3(),
  cradleMiddle = new Vector3();
function placeReleasedCradle(ship, seconds) {
  const { object, middle } = ship.userData.cradle,
    t = seconds - CRADLE_RELEASE.at;
  // Aboard before the release. Out of the picture at the end it returns to its place unseen, so
  // that the shadow frame, which measures the ships, does not grow with the fall.
  object.visible = t < CRADLE_RELEASE.gone;
  object.position.set(0, 0, 0);
  object.quaternion.identity();
  if (t <= 0 || !object.visible) return;
  const flight = cradleFlight(seconds),
    held = 1 - MathUtils.smootherstep(flight.engines, 0, CRADLE_RELEASE.upright);
  cradleHull.copy(ship.quaternion).invert();
  // The turning order of the ship: heading, pitch, roll.
  object.quaternion
    .copy(cradleHull)
    .multiply(cradleTurn.setFromAxisAngle(cradleAxis.set(0, 1, 0), ship.rotation.y))
    .multiply(
      cradleTurn.setFromAxisAngle(cradleAxis.set(1, 0, 0), ship.rotation.x * held - flight.lean),
    )
    .multiply(cradleTurn.setFromAxisAngle(cradleAxis.set(0, 0, 1), ship.rotation.z * held));
  object.position
    .set(-flightX * flight.behind, -flight.drop, -flightZ * flight.behind)
    .applyQuaternion(cradleHull)
    .divideScalar(ship.scale.x)
    .add(middle)
    .sub(cradleMiddle.copy(middle).applyQuaternion(object.quaternion));
}

// The gas of its four engines: the law that all landers on planet 4 share.
function createCradleExhaust(scene, ship, tier) {
  const { object, nozzles, nozzleRadius } = ship.userData.cradle;
  // Its cargo lies off the middle, so each engine has a thrust and a gas of its own.
  const [, middleZ] = nozzles.reduce(([x, z], at) => [x + at[0] / 4, z + at[1] / 4], [0, 0]),
    engines = nozzles.map(([x, z, y]) => {
      const jets = window.BTKLandingExhaust.jets({
        ...DESCENT_EXHAUST,
        outlets: [[x, z, (nozzleRadius * arrivalFormation[4][3] * arrivalScale) / 0.44, y]],
        site: new Vector3(),
        heightAt: () => -3000, // far below: these jets never reach the ground
        tier,
      });
      jets.mesh.name = "cradle-release-exhaust";
      scene.add(jets.mesh);
      return { jets, share: CARGO_BALANCE.share(Math.sign(x) * 18, Math.sign(z - middleZ) * 23) };
    });
  return {
    update(seconds) {
      const flight = cradleFlight(seconds);
      if (!object.visible || flight.engines <= 0) {
        for (const { jets } of engines) jets.mesh.visible = false;
        return;
      }
      for (const { jets, share } of engines)
        jets.update(seconds, 0.72 * Math.min(1.25, flight.thrust) * share, object);
    },
  };
}

// works/first_dawn/camera.js
var shotAt = (t) =>
  t < CUTS[0]
    ? "arrival"
    : t < CUTS[1]
      ? "hull"
      : t < CUTS[2]
        ? "ring-passage"
        : t < CUTS[3]
          ? "surface-overhead"
          : "surface";
var target = new Vector3();
var passageLateral = new Vector3();
var passageSight = new Vector3();
function ringDollyProgress(u) {
  const raw = MathUtils.clamp(u, 0, 1),
    p = raw + 0.095 * Math.sin(2 * Math.PI * raw) * Math.sin(Math.PI * raw) ** 2,
    r = 0.15;
  const edge = (q) => {
    const v = q / r;
    return (r * (v * v * v - 0.5 * v * v * v * v)) / (1 - r);
  };
  return p < r ? edge(p) : p > 1 - r ? 1 - edge(1 - p) : (p - r * 0.5) / (1 - r);
}
function directCamera(camera2, t, lead, surfaceHeightAt, referenceArk, arrivalSeconds = null) {
  const portrait = camera2.aspect < 1,
    shot = arrivalSeconds === null ? shotAt(t) : arrivalShot(arrivalSeconds);
  camera2.near = shot === "surface" ? 0.5 : 2;
  camera2.up.set(0, 1, 0);
  if (shot === "arrival") {
    const progress = MathUtils.smoothstep(t, 0, CUTS[0]);
    camera2.fov = portrait ? 48 : 34;
    camera2.position.set(
      (portrait ? 3200 : 4100) - progress * 260,
      5e3 - progress * 110,
      -3600 - progress * 4800,
    );
    target.copy(lead.position);
    target.x -= portrait ? 260 : 360;
    target.y += (portrait ? 1700 : 1400) - progress * (portrait ? 2420 : 1820);
  } else if (shot === "hull") {
    const progress = MathUtils.smootherstep(t, CUTS[0], CUTS[1]);
    camera2.fov = portrait ? 55.5 : 45.5;
    camera2.position
      .copy(lead.position)
      .add(
        target.set(
          (portrait ? 1350 : 980) - progress * (portrait ? 230 : 300),
          -245 + progress * 80,
          (portrait ? 1700 : 1050) - progress * 260,
        ),
      );
    target.copy(lead.position);
    target.y += 25;
    target.z += -40 + progress * 65;
  } else if (shot === "ring-passage") {
    const progress = ringDollyProgress((t - CUTS[1]) / (CUTS[2] - CUTS[1]));
    const aftReveal = MathUtils.smootherstep(progress, 0.5, 1);
    camera2.fov = (portrait ? 63 : 50) - 5 * Math.sin(Math.PI * progress) ** 4;
    camera2.position
      .copy(referenceArk.position)
      .add(
        target.set(
          (portrait ? 1480 : 1220) -
            progress * (portrait ? 480 : 440) +
            aftReveal * (portrait ? 420 : 620),
          -340 + progress * 120 + aftReveal * 330 + observationLift(aftReveal, 260),
          1600 - progress * 3200 - aftReveal * (portrait ? 2100 : 1800),
        ),
      );
    target.copy(referenceArk.position);
    target.y += 30;
    target.z += 460 - progress * 900 - aftReveal * 1200;
  } else if (shot === "surface-overhead") {
    const progress = MathUtils.clamp((t - CUTS[2]) / (CUTS[3] - CUTS[2]), 0, 1);
    const z = 6300 - 4800 * progress;
    const x = MathUtils.lerp(canyonCenter(6300) - 1450, canyonCenter(1500) - 130, progress);
    camera2.up.set(0, 0, -1);
    camera2.fov = 39 + 12 * arrivalNarrow(camera2.aspect);
    camera2.position.set(x, 4650, z);
    target.set(x, -700, z);
  } else if (
    shot === "surface-fleet" ||
    (arrivalSeconds !== null && arrivalSeconds >= ARRIVAL_GROUND_AT)
  ) {
    const p = MathUtils.smootherstep(arrivalSeconds, ARRIVAL_FLEET_AT, ARRIVAL_GROUND_AT),
      x = 730 - 30 * (1 - p),
      z = 1020 + 60 * (1 - p);
    // Ease back to the exact drone lens and sight line before the handoff.
    const follow = 1 - MathUtils.smootherstep(arrivalSeconds, SUPPORT_PASS_END, ARRIVAL_GROUND_AT);
    const narrow = arrivalNarrow(camera2.aspect);
    camera2.fov = 58 + 9 * narrow - 10 * (1 - narrow) * follow;
    camera2.position.set(x, surfaceHeightAt(x, z) + 8 - 2 * p, z);
    target.set(x - 780, camera2.position.y + 160 + 58 * follow, z - 1500);
  } else {
    const progress = surfaceProgress(t);
    const x = surfaceTrackX(progress),
      z = surfaceTrackZ(progress);
    camera2.fov = portrait ? 67 - progress * 4 : 58 - progress * 3;
    camera2.position.set(x, surfaceHeightAt(x, z) + 70 - 64 * progress, z);
    target.set(x - (portrait ? 1050 : 780), surfaceHeightAt(x - 650, z - 1200) - 120, z - 1500);
  }
  camera2.lookAt(target);
  camera2.updateProjectionMatrix();
  return shot;
}
function directFleetCloseup(camera2, elapsed, ship) {
  const p = MathUtils.clamp(elapsed / FLEET_FRONT_DURATION, 0, 1),
    portrait = camera2.aspect < 1;
  camera2.near = 1;
  camera2.fov = portrait ? 62 : 49;
  camera2.position.set(0, observationLift(p, 26), (portrait ? 1400 : 1200) - p * 340);
  target.set(0, 0, 0);
  ship.updateMatrixWorld(true);
  camera2.up.set(0, 1, 0).transformDirection(ship.matrixWorld);
  ship.localToWorld(camera2.position);
  ship.localToWorld(target);
  camera2.lookAt(target);
  camera2.updateProjectionMatrix();
  return "escort-closeup";
}
var migrationRearTarget = new Vector3();
function observationLift(progress, height) {
  if (progress <= 0 || progress >= 1) return 0;
  return height * Math.sin(Math.PI * MathUtils.smootherstep(progress, 0, 1));
}
function directMigrationRear(camera2, elapsed, ship, duration) {
  const p = MathUtils.clamp(elapsed / duration, 0, 1),
    portrait = camera2.aspect < 1;
  camera2.near = 2;
  camera2.fov = portrait ? 52 : 46;
  camera2.position.set(0, observationLift(p, 58), (portrait ? -1460 : -1250) + p * 130);
  migrationRearTarget.set(0, 0, -500);
  ship.updateMatrixWorld(true);
  ship.localToWorld(camera2.position);
  ship.localToWorld(migrationRearTarget);
  camera2.up.set(0, 1, 0).transformDirection(ship.matrixWorld);
  camera2.lookAt(migrationRearTarget);
  camera2.updateProjectionMatrix();
}
function directMigrationSequence(camera2, t, fleet2, surface) {
  if (t < MIGRATION_OPENING) {
    const portrait = camera2.aspect < 1;
    const ship = fleet2[0];
    camera2.near = 1;
    camera2.fov = portrait ? 64 : 52;
    const offset = openingPassageOffset(t);
    camera2.position.set(0, -185, -2800 + offset / ship.scale.z);
    const axial = camera2.position.z;
    const edge = Math.max(0, 1 - (axial / 2800) ** 2);
    const gazeHeight = 185 + 235 * Math.exp(-((axial / 700) ** 2)) * edge * edge;
    target.set(0, 0, axial * (1 - 185 / gazeHeight));
    ship.updateMatrixWorld(true);
    ship.localToWorld(camera2.position);
    ship.localToWorld(target);
    passageLateral.set(1, 0, 0).transformDirection(ship.matrixWorld);
    passageSight.subVectors(target, camera2.position).normalize();
    camera2.up.crossVectors(passageLateral, passageSight).normalize().negate();
    camera2.lookAt(target);
    camera2.updateProjectionMatrix();
    return { name: "lead-underpass", subject: 0 };
  }
  t = migrationClock(t);
  if (t < 23) {
    return {
      name: directCamera(camera2, t < 3 ? (t * 20) / 3 : t + 17, fleet2[0], surface, fleet2[5]),
      subject: 0,
    };
  }
  if (t < 51) {
    return { name: directCamera(camera2, 40 + t - 23, fleet2[0], surface, fleet2[5]), subject: 5 };
  }
  if (t < 57) {
    directMigrationRear(camera2, t - 51, fleet2[5], 6);
    return { name: "ring-rear", subject: 5 };
  }
  return { name: directFleetCloseup(camera2, t - 57, fleet2[1]), subject: 1 };
}

// works/first_dawn/flight.js
function approachProgress(progress) {
  const u = Math.max(0, Math.min(1, progress)),
    brake = 0.86,
    tail = 1 - brake;
  const coast = (x) => 0.08 * x + (2 * x * x * x) / 3;
  const speed = 0.08 + 2 * brake * brake;
  const total = coast(brake) + (speed * tail) / 2;
  if (progress < 0) return (0.08 * progress) / total;
  if (u <= brake) return coast(u) / total;
  const q = (u - brake) / tail;
  return (coast(brake) + speed * tail * (q / 2 + Math.sin(Math.PI * q) / (2 * Math.PI))) / total;
}

// works/shared/arrival-handoff.js
var ARRIVAL_HANDOFF = Object.freeze({ settleAt: 100, stillAt: 104, traceAt: 108, recoverAt: 114 });
var smooth4 = (t, a, b) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
function arrivalHandoffGain(elapsed) {
  const t = elapsed + 68,
    h = ARRIVAL_HANDOFF;
  return 1 - smooth4(t, h.settleAt, h.stillAt) + smooth4(t, h.traceAt, h.recoverAt);
}

// works/shared/journey-score.js
var clamp6 = (x) => Math.max(0, Math.min(1, x));
var swell = (t, start2, end) => {
  const x = clamp6((t - start2) / (end - start2));
  return x * x * (3 - 2 * x);
};
var window3 = (t, a, b, c, d) => swell(t, a, b) * (1 - swell(t, c, d));
function journeyScore(phase2, seconds2, duration, distance = 12e3) {
  const t = Math.max(0, Math.min(duration, seconds2));
  const proximity = 1 / (1 + Math.max(0, distance) / 1600);
  const base = {
    body: 0,
    sub: 0,
    resonance: 0,
    tension: 0,
    horizon: 0,
    third: 0,
    crown: 0,
    air: 0,
    wet: 0.5,
    cutoff: 1200,
    proximity,
    envelope: swell(t, 0, 3) * (1 - swell(t, duration - 4, duration)),
  };
  if (phase2.startsWith("space-")) {
    const second = phase2 === "space-02";
    const coast = window3(t, 27, 34, 42, 49);
    return {
      ...base,
      body: (0.65 - 0.46 * coast) * (second ? 0.8 : 1),
      sub: 0.22 - 0.12 * coast,
      resonance: (second ? 0.36 : 0.16) * swell(t, 7, 22),
      tension: second ? 0.12 * window3(t, 13, 28, 43, 56) : 0,
      air: 0.24 - 0.17 * coast,
      wet: second ? 0.48 : 0.25,
      cutoff: second ? 1150 : 780,
      chapter: coast > 0.8 ? "quiet-coast" : second ? "leaving-the-familiar" : "human-cabin",
    };
  }
  if (phase2 === "migration") {
    return {
      ...base,
      body:
        (0.18 + 0.24 * proximity) *
        (1 - 0.65 * swell(t, 30, 80)) *
        (0.75 + 0.25 * propulsionLoad(t)),
      sub: 0.42 + 0.15 * window3(t, 32, 48, 60, 78),
      resonance: 0.32 + 0.58 * swell(t, 4, 40),
      tension: 0.5 * window3(t, 16, 44, 67, 96),
      horizon: 0.22 * swell(t, 72, 96),
      air: 0.045,
      wet: 0.72 + 0.18 * swell(t, 8, 56),
      cutoff: 920 + 520 * swell(t, 28, 76),
      chapter: t < 28 ? "threshold" : t < 76 ? "space-resonance" : "distant-horizon",
    };
  }
  if (phase2 === "arrival") {
    return {
      ...base,
      envelope: base.envelope * arrivalHandoffGain(t),
      body: 0.1 * (1 - swell(t, 8, 32)),
      sub: 0.46 - 0.18 * swell(t, 24, 58),
      resonance: 0.85 - 0.32 * swell(t, 24, 60),
      tension: 0.3 * (1 - swell(t, 8, 36)),
      horizon: 0.18 + 0.54 * swell(t, 12, 50),
      third: 0.27 * swell(t, 38, 60),
      crown: 0.12 * swell(t, 45, 61),
      air: 0.025,
      wet: 0.86 - 0.12 * swell(t, 32, 60),
      cutoff: 1400 + 800 * swell(t, 12, 56),
      chapter:
        t >= 36 && t <= 40
          ? "stillness"
          : t < 24
            ? "resonant-arrival"
            : t < 48
              ? "opening-horizon"
              : "first-light",
    };
  }
  return {
    ...base,
    envelope: swell(t, 0, 2.5) * (1 - swell(t, 13, duration)),
    sub: 0.6,
    body: 0.08,
    resonance: 0.48 + 0.2 * swell(t, 1, 6),
    horizon: 0.32 + 0.68 * swell(t, 1.5, 7),
    third: 0.88 * swell(t, 3.5, 8.5),
    crown: 0.7 * swell(t, 6, 10.5),
    wet: 0.78,
    cutoff: 1300 + 1900 * swell(t, 2, 10),
    chapter:
      t < 4 ? "new-ground" : t < 13 ? "humanity-begins" : t < duration ? "afterglow" : "silence",
  };
}

// works/shared/journey-audio.js
var TIERS = {
  high: { decay: 12, echo: true },
  mid: { decay: 9, echo: true },
  low: { decay: 6, echo: false },
};
var BANDS = ["body", "sub", "resonance", "tension", "horizon", "third", "crown", "air"];
function createJourneyAudio({
  phase: phase2,
  duration,
  tier: tier2 = "low",
  inspect = false,
  onState = () => {},
  response: response2 = null,
}) {
  const mobile = window.TIJourneyAudio?.manual === true;
  // The ending always sets the habitat state before sound is available.
  // Its music bus stays at zero, so only the environmental sources are needed.
  const ambienceOnly = mobile && phase2 === "ending";
  const quality2 = mobile
    ? { decay: ambienceOnly ? 0 : 2, echo: false }
    : TIERS[tier2] || TIERS.low;
  const gate = window.TIJourneyAudio?.createGate();
  let environment2 = null;
  let graph = null,
    pending = null,
    enabled = false,
    paused2 = false,
    disposed = false;
  let generation = 0,
    seconds2 = 0,
    distance = 12e3,
    level = 1,
    lastUpdate = -Infinity,
    suspendTimer;
  let context2 = mobile ? null : getContext();
  const preference = (muted) => {
    if (mobile) return;
    try {
      (globalThis.BTKScenePreview?.session ?? globalThis.sessionStorage).setItem(
        "ti_audio_muted",
        muted ? "1" : "0",
      );
    } catch {}
  };
  const snapshot = () => ({
    enabled,
    ready: !!graph && (!mobile || !paused2),
    state: graph ? context2.state : "locked",
    context: graph ? context2.state : "locked",
    phase: phase2,
    time: seconds2,
    duration,
    decay: quality2.decay,
    gain: graph?.master.gain.value ?? 0,
    environment: environment2,
    environmentMix: environment2
      ? {
          wind: graph?.environmentGates.wind?.gain.value ?? 0,
          water: graph?.environmentGates.water?.gain.value ?? 0,
          pump: graph?.environmentGates.pump?.gain.value ?? 0,
          music:
            environment2.eventAt != null
              ? Math.max(0, 1 - (environment2.time - environment2.eventAt) / 8)
              : phase2 === "ending"
                ? 0
                : 1,
        }
      : null,
    toneHz: response2?.toneHz ?? 73.416,
    score: journeyScore(phase2, seconds2, duration, distance),
    ...(graph?.meter ? { waveform: Array.from(graph.meter.getValue()) } : {}),
  });
  const notify = () => {
    if (!disposed) onState(snapshot());
  };
  context2?.on("statechange", notify);
  async function build(token) {
    const nodes = [],
      own = (node) => {
        nodes.push(node);
        return node;
      };
    try {
      const master = own(new Gain(0));
      const highpass = own(new Filter({ type: "highpass", frequency: 28, rolloff: -24 }));
      const compressor = own(
        new Compressor({
          threshold: -18,
          ratio: 4,
          attack: 0.06,
          release: 0.8,
        }),
      );
      master.chain(highpass, compressor, getDestination());
      const meter = inspect ? own(new Analyser("waveform", 2048)) : null;
      if (meter) compressor.connect(meter);
      let gates, wet, colour;
      if (!ambienceOnly) {
        const dry = own(new Gain(0.68)).connect(master);
        wet = own(new Gain(0)).connect(master);
        const reverb = own(new Reverb({ decay: quality2.decay, preDelay: 0.16, wet: 1 })).connect(
          wet,
        );
        colour = own(
          new Filter({
            type: "lowpass",
            frequency: 1200,
            rolloff: -24,
            Q: 0.4,
          }),
        );
        colour.connect(dry);
        colour.connect(reverb);
        if (quality2.echo) {
          const echo = own(
            new FeedbackDelay({
              delayTime: 2.8,
              maxDelay: 3,
              feedback: 0.16,
              wet: 1,
            }),
          );
          const echoGain = own(new Gain(0.14));
          colour.chain(echo, echoGain, reverb);
        }
        gates = Object.fromEntries(BANDS.map((name) => [name, own(new Gain(0)).connect(colour)]));
        const voice = (hz, type, gain, band, pan = 0) => {
          const oscillator = own(new Oscillator({ frequency: hz, type }));
          const amplitude = own(new Gain(gain));
          const position = own(new Panner(pan));
          oscillator.chain(amplitude, position, gates[band]);
          oscillator.start();
        };
        if (!mobile) voice(36.708, "sine", 0.14, "sub");
        voice(73.416, "sine", 0.1, "sub");
        voice(response2?.toneHz ?? 73.416, "triangle", 0.05, "body");
        if (!mobile) voice(110, "sine", 0.08, "resonance", -0.28);
        voice(146.832, "triangle", 0.045, "resonance", 0.28);
        voice(147.13, "sine", 0.023, "resonance", -0.38);
        voice(155.563, "sine", 0.027, "tension", -0.32);
        if (!mobile) voice(156.01, "sine", 0.018, "tension", 0.32);
        if (!mobile) voice(220, "triangle", 0.05, "horizon", -0.25);
        voice(293.665, "sine", 0.06, "horizon", 0.25);
        voice(185, "triangle", 0.065, "third", -0.12);
        if (!mobile) voice(369.994, "sine", 0.035, "third", 0.12);
        voice(440, "sine", 0.045, "crown", -0.3);
        if (!mobile) voice(587.33, "sine", 0.032, "crown", 0.3);
        const noise2 = own(new Noise("brown"));
        const noiseFilter = own(new Filter({ type: "bandpass", frequency: 180, Q: 0.6 }));
        const noiseGain = own(new Gain(0.09));
        noise2.chain(noiseFilter, noiseGain, gates.air);
        noise2.start();
        await reverb.ready;
      }
      if (disposed || token !== generation) {
        nodes.forEach((node) => node.dispose());
        return;
      }
      const environmentGates = {};
      if (phase2 === "arrival" || phase2 === "ending") {
        for (const [name, frequency, kind] of [
          ["wind", 450, "brown"],
          ["water", 1600, "pink"],
        ]) {
          const source2 = own(new Noise(kind));
          const filter = own(new Filter({ type: "bandpass", frequency, Q: 0.6 }));
          const gate2 = own(new Gain(0));
          source2.chain(filter, gate2, master);
          source2.start();
          environmentGates[name] = gate2;
        }
        const source = own(new Oscillator(92, "triangle")),
          gate = own(new Gain(0));
        source.chain(gate, master);
        source.start();
        environmentGates.pump = gate;
      }
      graph = { nodes, master, gates, wet, colour, meter, environmentGates };
    } catch (error2) {
      nodes.forEach((node) => node.dispose());
      throw error2;
    }
  }
  const ramp = (param, target2, now3) => {
    param.cancelAndHoldAtTime(now3);
    param.linearRampToValueAtTime(target2, now3 + 0.12);
  };
  function update(t, d = 12e3, envelope = 1) {
    seconds2 = Math.max(0, environment2 ? t : Math.min(duration, t));
    distance = d;
    level = Math.max(0, Math.min(1, envelope));
    // Track the visual clock even when no AudioParam work is necessary.
    if (mobile && (!enabled || paused2 || context2?.state !== "running")) return;
    if (!graph || (Math.abs(seconds2 - lastUpdate) < 0.075 && seconds2 !== duration)) return;
    lastUpdate = seconds2;
    const score = ambienceOnly
        ? null
        : journeyScore(
            phase2,
            environment2 ? Math.min(seconds2, 53) : seconds2,
            environment2 ? (phase2 === "arrival" ? 64 : 18) : duration,
            distance,
          ),
      now3 = now2();
    if (score) {
      const eventFade =
        environment2?.eventAt != null
          ? Math.max(0, 1 - (environment2.time - environment2.eventAt) / 8)
          : 1;
      const music = environment2 ? (phase2 === "ending" ? 0 : eventFade) : 1;
      for (const band of BANDS)
        ramp(
          graph.gates[band].gain,
          score[band] *
            music *
            (phase2 === "migration" ? migrationListeningGain(band, seconds2) : 1),
          now3,
        );
      ramp(graph.wet.gain, score.wet, now3);
      ramp(graph.colour.frequency, score.cutoff, now3);
    }
    if (environment2) {
      const fade = Math.min(1, Math.max(0, (environment2.time - 20) / 16));
      ramp(
        graph.environmentGates.wind.gain,
        Math.max(0, environment2.wind - 1.6) * 0.018 * fade,
        now3,
      );
      ramp(
        graph.environmentGates.water.gain,
        Math.min(0.028, environment2.flow * 0.025) * fade,
        now3,
      );
      ramp(graph.environmentGates.pump.gain, environment2.pumpPower * 0.024 * fade, now3);
    }
    ramp(
      graph.master.gain,
      enabled && !paused2 ? 0.85 * (environment2 ? 1 : (score?.envelope ?? 0)) * level : 0,
      now3,
    );
    if (!enabled || (seconds2 >= duration && !environment2)) {
      if (!suspendTimer)
        suspendTimer = setTimeout(() => {
          suspendTimer = null;
          if (!enabled || (seconds2 >= duration && !environment2))
            context2.rawContext.suspend().catch(() => {});
        }, 240);
    } else {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
  }
  function refresh() {
    lastUpdate = -Infinity;
    update(seconds2, distance, level);
  }
  function enable() {
    if (disposed || (mobile && paused2)) return Promise.resolve(false);
    enabled = true;
    preference(false);
    gate?.cancel();
    clearTimeout(suspendTimer);
    suspendTimer = null;
    // Request the unlock inside the tap. A rapid re-enable may arrive while
    // the existing reverb is still being prepared, so reuse that graph.
    let unlocked;
    try {
      if (!context2) {
        context2 = getContext();
        context2.on("statechange", notify);
      }
      unlocked = start();
    } catch (error2) {
      enabled = false;
      notify();
      console.warn("Journey audio unavailable", error2);
      return Promise.resolve(false);
    }
    if (pending) {
      unlocked.catch(() => {});
      return pending;
    }
    const token = generation;
    pending = (async () => {
      try {
        await unlocked;
        if (disposed || token !== generation) return false;
        if (mobile && (!enabled || paused2)) {
          gate.mute(context2.rawContext, 0);
          return false;
        }
        if (!graph) await build(token);
        if (disposed || token !== generation) return false;
        if (paused2 || (mobile && !enabled)) await context2.rawContext.suspend();
        refresh();
        notify();
        return context2.state === "running";
      } catch (error2) {
        if (disposed || token !== generation) return false;
        if (mobile) gate.mute(context2.rawContext, 0);
        enabled = false;
        notify();
        console.warn("Journey audio unavailable", error2);
        return false;
      } finally {
        if (token === generation) pending = null;
      }
    })();
    return pending;
  }
  function mute() {
    enabled = false;
    preference(true);
    if (mobile) {
      if (graph) ramp(graph.master.gain, 0, now2());
      gate.mute(context2?.rawContext, 300);
    } else refresh();
    notify();
  }
  function pause2() {
    paused2 = true;
    if (mobile) {
      gate.cancel();
      context2?.rawContext.suspend().catch(() => {});
    } else {
      refresh();
      if (graph) context2.rawContext.suspend().catch(() => {});
    }
    notify();
  }
  function resume2() {
    if (mobile && !paused2) return;
    paused2 = false;
    if (mobile && enabled && !graph) return enable();
    if (graph && enabled && (seconds2 < duration || environment2))
      context2.rawContext
        .resume()
        .then(() => {
          refresh();
          notify();
        })
        .catch(notify);
    else notify();
  }
  function destroy() {
    gate?.cancel();
    if (mobile && (disposed || !enabled)) context2?.rawContext.suspend().catch(() => {});
    clearTimeout(suspendTimer);
    graph?.nodes.forEach((node) => node.dispose());
    graph = null;
  }
  function replay2() {
    generation++;
    destroy();
    pending = null;
    seconds2 = 0;
    lastUpdate = -Infinity;
    if (enabled) enable();
  }
  return {
    setEnvironment(value) {
      environment2 = value;
    },
    enable,
    mute,
    pause: pause2,
    resume: resume2,
    update,
    replay: replay2,
    snapshot,
    get enabled() {
      return enabled;
    },
    dispose() {
      disposed = true;
      generation++;
      enabled = false;
      context2?.off("statechange", notify);
      destroy();
    },
  };
}
function migrationListeningGain(band, t) {
  const smooth7 = (x) => {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  };
  const direct = band === "body" || band === "air";
  const fade = 1 - smooth7((t - (direct ? 82 : 88)) / (direct ? 8 : 10));
  const returnGain = smooth7((t - 108) / 8);
  return Math.max(fade, returnGain);
}

// works/first_dawn/audio.js
function createDeepSpaceAudio(
  tier2,
  onState,
  { inspect = false, phase: phase2 = "migration", duration = 100 } = {},
) {
  return createJourneyAudio({
    tier: tier2,
    inspect,
    phase: phase2,
    duration,
    onState: (state2) => onState(state2.enabled && state2.ready && state2.context === "running"),
  });
}

// works/shared/cinema-frame.js
function installCinemaFrame(onResize) {
  const style = document.createElement("style");
  style.textContent = `
    :root{--cinema-top:0px;--cinema-bottom:0px;--cinema-left:0px;--cinema-right:0px;--cinema-matte:64px;--ui-label:clamp(11px,.8vw,12px);--ui-caption:clamp(12px,1.05vw,15px);--ui-micro:10px}
    header{top:calc(var(--cinema-top) + max(18px,env(safe-area-inset-top)));left:calc(var(--cinema-left) + max(20px,4vw));right:calc(var(--cinema-right) + max(20px,4vw));z-index:5;font-size:var(--ui-micro);line-height:1.5;letter-spacing:.18em;color:#919bA1}
    header span{font-size:inherit;color:#7f8a91}
    footer{bottom:calc(var(--cinema-bottom) + max(10px,env(safe-area-inset-bottom)));left:calc(var(--cinema-left) + max(16px,4vw));right:calc(var(--cinema-right) + max(16px,4vw));display:flex;align-items:center;justify-content:space-between;gap:12px;z-index:5;font:var(--ui-label)/1.5 Arial,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;letter-spacing:.08em;color:#a5afb5}
    footer nav{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;column-gap:8px;row-gap:0}
    footer button,footer a{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;padding:8px 10px;white-space:nowrap;color:#bdc6ca;font-size:inherit;line-height:1.5}
    footer button:focus-visible,footer a:focus-visible{outline:none;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:5px}
    footer #credit{max-width:none;white-space:nowrap;font-size:var(--ui-micro);letter-spacing:.04em}
    footer #sound{width:44px;padding:0}footer #sound svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
    footer #sound .sound-waves{display:none}footer #sound[aria-pressed=true] .sound-waves{display:initial}footer #sound[aria-pressed=true] .sound-muted{display:none}
    .matte.bottom,.frame.bottom{height:calc(var(--cinema-bottom) + var(--cinema-matte));z-index:2}
    .matte.top,.frame.top{height:calc(var(--cinema-top) + max(48px,7svh));z-index:2}
    #veil,#cut{z-index:3}#error,#loading{z-index:8}canvas{position:fixed}
    #line{bottom:calc(var(--cinema-bottom) + var(--cinema-matte) + 7svh)}
    @media(max-width:600px){footer{flex-direction:column-reverse;gap:0}footer nav{width:100%;justify-content:center;column-gap:3px}footer button,footer a{padding:8px 6px}footer #credit{line-height:18px}header{letter-spacing:.12em}}
    @media(max-height:420px) and (orientation:landscape){footer{flex-direction:row;gap:8px}footer nav{width:auto;flex:1;justify-content:flex-end}footer #credit{font-size:9px}header{top:calc(var(--cinema-top) + max(10px,env(safe-area-inset-top)))}}
  `;
  document.head.append(style);
  const root = document.documentElement;
  const footer = document.querySelector("footer");
  const viewport = window.visualViewport;
  const values = /* @__PURE__ */ new Map();
  let frame = 0,
    lastWidth = -1,
    lastHeight = -1,
    lastLeft = -1,
    lastTop = -1;
  function setValue2(name, value) {
    if (values.get(name) === value) return;
    values.set(name, value);
    root.style.setProperty(name, `${value}px`);
  }
  function sync() {
    frame = 0;
    const currentViewport = window.visualViewport;
    const width = Math.max(1, Math.round(currentViewport?.width || innerWidth));
    const height = Math.max(1, Math.round(currentViewport?.height || innerHeight));
    const top = currentViewport?.offsetTop || 0,
      left = currentViewport?.offsetLeft || 0;
    setValue2("--cinema-top", top);
    setValue2("--cinema-left", left);
    setValue2("--cinema-bottom", Math.max(0, innerHeight - height - top));
    setValue2("--cinema-right", Math.max(0, innerWidth - width - left));
    setValue2("--cinema-matte", Math.ceil((footer?.getBoundingClientRect().height || 40) + 24));
    if (width !== lastWidth || height !== lastHeight || left !== lastLeft || top !== lastTop) {
      lastWidth = width;
      lastHeight = height;
      lastLeft = left;
      lastTop = top;
      onResize?.(width, height, left, top);
    }
  }
  const schedule2 = () => {
    if (!frame) frame = requestAnimationFrame(sync);
  };
  for (const event of ["resize", "orientationchange", "pageshow"])
    addEventListener(event, schedule2);
  viewport?.addEventListener("resize", schedule2);
  viewport?.addEventListener("scroll", schedule2, { passive: true });
  const observer = new ResizeObserver(schedule2);
  if (footer) observer.observe(footer);
  sync();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
    for (const event of ["resize", "orientationchange", "pageshow"])
      removeEventListener(event, schedule2);
    viewport?.removeEventListener("resize", schedule2);
    viewport?.removeEventListener("scroll", schedule2);
    style.remove();
  };
}

// works/first_dawn/mission-response.js
var clamp7 = (x) => Math.max(0, Math.min(1, x));
function migrationResponse(evidence) {
  if (!evidence)
    return { source: "preview", energy: null, thermal: null, opening: 1, duration: 16 };
  const energy = clamp7(evidence.energy),
    thermal = clamp7((evidence.temperature - 210) / 65);
  return {
    source: "mission-record",
    energy,
    thermal,
    opening: 0.48 + 0.32 * thermal + 0.2 * energy,
    duration: 22 - 8 * energy,
  };
}

// works/shared/post-mission-state.js
var POST_KEY = "beyond-known:post-mission:v1";
var POST_PHASES = Object.freeze({
  migration: {
    file: "migration.html",
    start: 0,
    duration: MIGRATION_DURATION,
    next: "arrival",
  },
  arrival: {
    file: "arrival.html",
    start: 68,
    duration: 142,
    next: "terraform",
  },
  terraform: {
    file: "terraform.html",
    start: 210,
    duration: 180,
    openEnded: true,
    next: "ending",
  },
  ending: {
    file: "end.html",
    start: 0,
    duration: 78,
    openEnded: true,
    next: null,
  },
});
function readPostMission() {
  try {
    const s = JSON.parse(
      (globalThis.BTKScenePreview?.session ?? globalThis.sessionStorage).getItem(POST_KEY) ||
        "null",
    );
    if (
      s?.phase === "arrival" &&
      Number.isFinite(s.elapsed) &&
      s.elapsed >= POST_PHASES.arrival.duration
    ) {
      s.phase = "terraform";
      s.elapsed -= POST_PHASES.arrival.duration;
    }
    if (
      s?.version !== 1 ||
      !Object.hasOwn(POST_PHASES, s.phase) ||
      !Number.isFinite(s.elapsed) ||
      s.elapsed < 0 ||
      [s.basinOrigin, s.basinSceneElapsed, s.endingOrigin].some(
        (t) => t !== void 0 && (!Number.isFinite(t) || t < 0),
      ) ||
      (!POST_PHASES[s.phase].openEnded && s.elapsed > POST_PHASES[s.phase].duration)
    )
      return null;
    if (
      s.evidence &&
      (!/^[0-9a-f]{6}$/i.test(s.seed) ||
        !Number.isFinite(s.evidence.temperature) ||
        !Number.isFinite(s.evidence.energy) ||
        !Number.isFinite(s.evidence.radiation) ||
        (s.evidence.surveyProtocol === "surface-comparison"
          ? !validDecision(s.evidence.settlementDecision)
          : s.evidence.samples !== 6 || s.evidence.water !== true || s.evidence.nodes !== 3))
    )
      return null;
    if (s.evidence?.settlementDecision != null && !validDecision(s.evidence.settlementDecision))
      return null;
    const signatures = s.evidence?.sampleSignatures;
    if (s.evidence?.settlementSurvey != null && !validSurvey(s.evidence.settlementSurvey))
      return null;
    if (
      signatures != null &&
      (!Array.isArray(signatures) ||
        signatures.length !== 6 ||
        signatures.some((v) => !Number.isFinite(v) || v < 0 || v > 1))
    )
      return null;
    if (s.installation != null && !validInstallation(s.installation)) return null;
    return s;
  } catch {
    return null;
  }
}
function savePostMission(state2) {
  try {
    (globalThis.BTKScenePreview?.session ?? globalThis.sessionStorage).setItem(
      POST_KEY,
      JSON.stringify(state2),
    );
    return true;
  } catch {
    return false;
  }
}
function enterPostMission(phase2) {
  const saved = readPostMission();
  const state2 = saved ?? {
    version: 1,
    phase: phase2,
    elapsed: 0,
    seed: null,
    evidence: null,
    outcome: null,
  };
  if (!saved) {
    try {
      if (
        (globalThis.BTKScenePreview?.session ?? globalThis.sessionStorage).getItem(POST_KEY) != null
      )
        state2.baselineClosed = true;
    } catch {}
  }
  if (state2.phase !== phase2) {
    state2.phase = phase2;
    state2.elapsed = 0;
  }
  return state2;
}

// works/first_dawn/habitat/world.js
var smooth5 = (x) => {
  x = MathUtils.clamp(x, 0, 1);
  return x * x * x * (10 + x * (-15 + x * 6));
};
// One terrestrial landmark and one settlement footprint determine the gaze.
// Analytic terrain heights pin the lens across all three mesh resolutions.
function createEastRidgeObservation() {
  const camera = new PerspectiveCamera(97, 1.6, 0.5, 80000);
  const eye = camera.position.set(-1560, groundHeight(-1560, 3040) + 45, 3040);
  const site = new Vector3(-1400, groundHeight(-1400, 3300) + 6, 3300);
  const crest = new Vector3(-720, groundHeight(-720, 3300) + 8, 3300);
  const direction = site.sub(eye).normalize().lerp(crest.sub(eye).normalize(), 0.465).normalize();
  camera.lookAt(direction.add(eye));
  return camera;
}

function frameEastRidge(camera, reference, weight, surface) {
  if (weight <= 0) return;
  camera.position.lerp(reference.position, weight);
  camera.position.y = Math.max(
    camera.position.y,
    surface.heightAt(camera.position.x, camera.position.z) + 6,
  );
  camera.quaternion.slerp(reference.quaternion, weight);
  // Both landmarks fit in the central 0.85:1 crop on a narrow screen.
  const span = Math.tan(MathUtils.degToRad(reference.fov / 2));
  const fov = MathUtils.radToDeg(2 * Math.atan(span * Math.max(1, 0.85 / camera.aspect)));
  camera.fov = MathUtils.lerp(camera.fov, fov, weight);
  camera.updateProjectionMatrix();
}

function createBasinObservation() {
  const camera = new PerspectiveCamera(42, 1.6, 0.5, 80000);
  const target = new Vector3(-1370, groundHeight(-1370, 3292) + 16, 3292);
  camera.position.set(-1376, groundHeight(-1376, 3580) + 134, 3580);
  camera.lookAt(target);
  return { camera, target };
}

function createHabitatWorld(scene2, surface, tier2, checkpoint, options = {}) {
  const model = createBasinModel(groundHeight, checkpoint, options);
  const arrays = [new Float32Array(GRID * GRID * 4), new Float32Array(GRID * GRID * 4)];
  const textures = arrays.map((data) => {
    const texture = new DataTexture(data, GRID, GRID, RGBAFormat, FloatType);
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  });
  const uniforms = {
    basinCurrent: { value: textures[0] },
    basinPrevious: { value: textures[1] },
    basinMix: { value: 1 },
    basinSite: { value: new Vector3(SITE.x, SITE.z, SITE.size) },
  };
  const previousCompile = surface.material.onBeforeCompile;
  surface.material.onBeforeCompile = (shader) => {
    previousCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      "normal=normalize(max(abs(determinant),1.e-8)*normal-gradient);",
      "normal=normalize(max(abs(determinant),1.e-8)*normal-gradient*.35);",
    );
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
      uniform sampler2D basinCurrent; uniform sampler2D basinPrevious;
      uniform float basinMix; uniform vec3 basinSite;`,
      )
      .replace(
        "// Sub-metre aggregate",
        `
      vec2 siteUV=(basinPosition.xz-basinSite.xy)/basinSite.z+.5;
      float insideSite=step(0.,siteUV.x)*step(0.,siteUV.y)*step(siteUV.x,1.)*step(siteUV.y,1.);
      vec4 basinState=mix(texture2D(basinPrevious,siteUV),texture2D(basinCurrent,siteUV),basinMix)*insideSite;
      float frost=smoothstep(.012,.24,basinState.r);
      float wet=smoothstep(.001,.10,basinState.g);
      // Net solid displacement and observed wetting remain after the water recedes.
      // Their locations come from transport history, never from decorative noise.
      float deposited=smoothstep(.0002,.012,max(0.,basinState.b));
      float eroded=smoothstep(.0002,.012,max(0.,-basinState.b));
      float dryTrace=smoothstep(.012,.10,basinState.a)*(1.-wet)*(1.-frost);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.86,.81,.76),dryTrace*.46);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.77,.78,.8),eroded*.48*(1.-frost));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.29,.24),deposited*.36*(1.-frost));
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.27,wet);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.53,.54),frost*.82);
      // Sub-metre aggregate`,
      )
      .replace(
        "roughnessFactor=clamp(mix(.97,.79,materialRock)+(basinStone(basinPosition,.17)-.5)*.045,.73,1.);",
        "roughnessFactor=mix(clamp(mix(.97,.79,materialRock)+deposited*.035-eroded*.045,.7,1.),.18,wet*(1.-frost));",
      )
      .replace(
        "roughnessFactor=mix(.97,.79,rock);",
        "roughnessFactor=mix(clamp(mix(.97,.79,rock)+deposited*.035-eroded*.045,.7,1.),.18,wet*(1.-frost));",
      );
  };
  surface.material.customProgramCacheKey = () => `inhabited-basin-v4-${tier2}`;
  surface.material.needsUpdate = true;
  const group = new Group();
  const payloads = [],
    foundations = [],
    connections = [];
  function payloadSince(first, position, name) {
    const members = group.children.slice(first);
    const part = new Group();
    part.name = name;
    part.position.copy(position);
    group.add(part);
    group.updateMatrixWorld(true);
    for (const mesh of members) part.attach(mesh);
    payloads.push({ group: part, target: position.clone(), name });
    return part;
  }
  group.name = "sealed-first-settlement";
  scene2.add(group);
  const metal = new MeshStandardMaterial({
    color: 8949129,
    roughness: 0.67,
    metalness: 0.38,
  });
  const dark = new MeshStandardMaterial({
    color: 2370607,
    roughness: 0.78,
    metalness: 0.3,
  });
  const glass = new MeshStandardMaterial({
    color: 1516331,
    roughness: 0.17,
    metalness: 0.42,
  });
  const light = new MeshStandardMaterial({
    color: 9409668,
    roughness: 0.48,
    emissive: 8088909,
    emissiveIntensity: 0,
  });
  function box(w, h, d, material, x, y, z, parent = group) {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function pipe(a, b, r, material = dark) {
    const delta = new Vector3().subVectors(b, a);
    const mesh = new Mesh(
      new CylinderGeometry(r, r, delta.length(), tier2 === "low" ? 8 : 12),
      material,
    );
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
    mesh.castShadow = true;
    group.add(mesh);
    connections.push({ mesh, a: a.clone(), b: b.clone(), length: mesh.geometry.parameters.height });
    return mesh;
  }
  // H3: one shared pile and one shared finned condenser (pipe + four radial fins).
  const h3Pile = new CylinderGeometry(0.3, 0.3, 5, tier2 === "low" ? 8 : 14);
  const h3Radiator = (() => {
    const parts = [new CylinderGeometry(0.11, 0.11, 3.2, tier2 === "low" ? 6 : 10)];
    for (let k = 0; k < 4; k++) {
      const fin = new BoxGeometry(0.03, 2.8, 0.42).translate(0, -0.1, 0.32);
      parts.push(fin.rotateY((k * Math.PI) / 2 + Math.PI / 4));
    }
    const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
    const count = flat.reduce((n, g) => n + g.attributes.position.count, 0);
    const pos = new Float32Array(count * 3),
      nor = new Float32Array(count * 3);
    let at = 0;
    for (const g of flat) {
      pos.set(g.attributes.position.array, at * 3);
      nor.set(g.attributes.normal.array, at * 3);
      at += g.attributes.position.count;
    }
    const out = new BufferGeometry();
    out.setAttribute("position", new BufferAttribute(pos, 3));
    out.setAttribute("normal", new BufferAttribute(nor, 3));
    return out;
  })();
  // White silicate radiator coat: high emittance, low solar absorptance, neutral.
  const h3Fin = new MeshStandardMaterial({ color: 13619408, roughness: 0.74, metalness: 0.04 });
  const modulePoints = [
    [-1408, 3278],
    [-1377, 3302],
  ];
  const lamps = [];
  // M4 water wall (2026-12-09). Water is the most hydrogen-rich shield a crew can
  // make on site: heavy cosmic-ray ions break into light fragments with little
  // secondary radiation. HAB-01 wears a quilted 0.2 m water jacket. It travels
  // dry and is filled on P4 from the recovered basin water; the waterline rises
  // level under gravity, and the walls are full before the crew may land.
  const JACKET_R = 4.02,
    JACKET_RISE = 0.16;
  const waterJackets = [];
  const jacketGeometry = (() => {
    const per = tier2 === "low" ? 2 : tier2 === "high" ? 5 : 4,
      ring = 24 * per;
    const segments = [
      [-11.75, -10.6, -9.45, -8.3],
      [-7.7, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 7.7],
      [8.3, 9.45, 10.6, 11.75],
    ];
    // Window bays: the two cells above the +X waterline at each window station.
    const windowRows = new Set([-5.5, -4.5, -0.5, 0.5, 4.5, 5.5]);
    const pos = [],
      nor = [],
      cell = [],
      index = [];
    for (const bounds of segments) {
      const base = pos.length / 3,
        rows = (bounds.length - 1) * per;
      for (let j = 0; j <= rows; j++) {
        const k = Math.min(bounds.length - 2, Math.floor(j / per)),
          t = j / per - k;
        const z = bounds[k] + (bounds[k + 1] - bounds[k]) * t;
        const bay = windowRows.has((bounds[k] + bounds[k + 1]) / 2);
        for (let i = 0; i <= ring; i++) {
          const a = (i / ring) * Math.PI * 2,
            c = Math.min(23, Math.floor(i / per));
          pos.push(JACKET_R * Math.sin(a), -JACKET_R * Math.cos(a), z);
          nor.push(Math.sin(a), -Math.cos(a), 0);
          cell.push(i / per, j / per, bay && (c === 6 || c === 7) ? 1 : 0);
        }
      }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < ring; i++) {
          const a = base + j * (ring + 1) + i,
            b = a + ring + 1;
          index.push(a, a + 1, b, a + 1, b + 1, b);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute("jacketCell", new BufferAttribute(new Float32Array(cell), 3));
    g.setIndex(index);
    g.computeBoundingSphere();
    return g;
  })();
  function waterJacket() {
    const level = { value: -JACKET_R - 1 };
    const material = new MeshStandardMaterial({
      color: 0xc6c9c7,
      roughness: 0.84,
      metalness: 0.02,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.jacketLevel = level;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
attribute vec3 jacketCell; uniform float jacketLevel; varying vec3 vJacket; varying float vJacketBay;`,
        )
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
vec2 jf = fract(jacketCell.xy);
float jFill = smoothstep(-.12, .12, jacketLevel - position.y) * (1. - jacketCell.z);
float ju = sin(3.14159265 * jf.x), jv = sin(3.14159265 * jf.y), jRise = ${JACKET_RISE.toFixed(3)} * jFill;
vec3 jr = normalize(vec3(position.xy, 0.)), jt = vec3(-jr.y, jr.x, 0.);
objectNormal = normalize(jr - jRise * 3.14159265 * cos(3.14159265 * jf.x) * jv / ${((2 * Math.PI * JACKET_R) / 24).toFixed(4)} * jt
  - jRise * 3.14159265 * ju * cos(3.14159265 * jf.y) / 1.06 * vec3(0., 0., 1.));
vJacket = vec3(jacketCell.xy, jFill); vJacketBay = jacketCell.z;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
transformed += jr * (jRise * ju * jv);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vJacket; varying float vJacketBay;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
vec2 jq = fract(vJacket.xy);
float jSeam = 1. - smoothstep(.015, .06, min(min(jq.x, 1. - jq.x), min(jq.y, 1. - jq.y)));
// Filled cells: P4 water seen through the translucent bladder reads dark and glossy.
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .2, .225), vJacket.z * .8);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .22, .23), vJacketBay);
diffuseColor.rgb *= 1. - .36 * jSeam;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, .34, vJacket.z * (1. - jSeam));`,
        );
    };
    material.customProgramCacheKey = () => "m4-water-jacket-" + tier2;
    material.userData.jacketLevel = level;
    return { material, level };
  }
  for (const [x, z] of modulePoints) {
    const y = surface.heightAt(x, z) + 4;
    const first = group.children.length;
    const cylinder2 = new Mesh(new CylinderGeometry(4, 4, 24, 16), metal);
    cylinder2.rotation.x = Math.PI / 2;
    cylinder2.position.set(x, y, z);
    cylinder2.castShadow = cylinder2.receiveShadow = true;
    group.add(cylinder2);
    // The same restraint stations travel from X02 to the ground transporter.
    const collarGeometry = new CylinderGeometry(4.12, 4.12, 0.56, 16);
    for (const station of [-8, 8]) {
      const collar = new Mesh(collarGeometry, dark);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(x, y, z + station);
      collar.castShadow = collar.receiveShadow = true;
      group.add(collar);
    }
    for (const dz2 of [-12.05, 12.05]) {
      box(4.5, 5, 0.24, dark, x, y, z + dz2);
      box(3, 3.8, 0.28, metal, x, y - 0.2, z + dz2);
    }
    lamps.push(box(3, 0.7, 0.35, light, x, y + 1.5, z - 12.25));
    box(7, 0.8, 16, dark, x, y + 4, z);
    {
      const jacket = waterJacket();
      const mesh = new Mesh(jacketGeometry, jacket.material);
      mesh.name = payloads.length === 0 ? "hab-01-water-wall" : "hab-02-water-wall";
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      waterJackets.push(jacket.level);
    }
    for (const dz2 of [-5, 0, 5]) box(0.3, 1.9, 2, glass, x + 3.9, y + 1, z + dz2);
    payloadSince(first, new Vector3(x, y, z), `sealed-habitat-${payloads.length + 1}`);
    // All four IDs belong to the transferable group through descent,
    // hoist, transporter handoff, placement and the final settlement.
    const habitat = payloads[payloads.length - 1].group;
    fitCargoStencil(habitat, payloads.length === 1 ? "HAB-01" : "HAB-02", [
      [0, 0.32, 12.21, 3, 1.18],
      [0, 0.32, -12.21, -3, 1.18],
      [0, 4.415, -2, 2, 2.16],
    ]);
    const foundation = new Group();
    foundation.name = "anchored-module-foundation";
    group.add(foundation);
    foundations.push(foundation);
    // H3: thermosyphon piles. Each pile holds a sealed two-phase loop: in winter
    // the fluid condenses in the finned radiator, which stands outboard of the
    // hull in open sky, and runs back down as liquid, pulling heat out of the
    // frozen ground; in summer the loop stalls. The module rides on an air gap,
    // so its floor heat is radiated away instead of melting the ground under it.
    for (const dz2 of [-9, 9]) {
      box(10, 0.8, 3, dark, x, y - 3, z + dz2, foundation);
      for (const dx2 of [-4.62, 4.62]) {
        const pile = new Mesh(h3Pile, metal);
        pile.position.set(x + dx2, y - 5.9, z + dz2);
        pile.userData.top = -3.4;
        pile.castShadow = pile.receiveShadow = true;
        foundation.add(pile);
        const radiator = new Mesh(h3Radiator, h3Fin);
        radiator.position.set(x + dx2, y - 1.0, z + dz2);
        radiator.userData.fixed = true;
        radiator.castShadow = radiator.receiveShadow = true;
        foundation.add(radiator);
      }
    }
  }
  const px2 = -1430,
    pz2 = 3294,
    py2 = surface.heightAt(px2, pz2);
  const processingFirst = group.children.length;
  box(9, 4, 6, metal, px2, py2 + 3, pz2);
  const rotor = new Mesh(new CylinderGeometry(1.3, 1.3, 0.7, 12), dark);
  rotor.rotation.z = Math.PI / 2;
  rotor.position.set(px2 - 4.6, py2 + 3, pz2);
  group.add(rotor);
  for (let i = 0; i < 6; i++) box(9, 0.18, 6, metal, px2, py2 + 5 + i * 0.5, pz2);
  // The hoist lifts the module by lugs on the top plate. Six posts just inside the rim carry
  // the plates and tie them to the housing. Their ends stay inside the first and last plate.
  const rack = new InstancedMesh(new BoxGeometry(0.36, 2.5, 0.36), metal, 6);
  rack.name = "radiator-rack-posts";
  rack.position.set(px2, py2 + 6.25, pz2);
  for (let i = 0; i < 6; i++) {
    rack.setMatrixAt(i, new Matrix4().makeTranslation(((i % 3) - 1) * 4.2, 0, i < 3 ? -2.7 : 2.7));
  }
  rack.castShadow = rack.receiveShadow = true;
  group.add(rack);
  payloadSince(processingFirst, new Vector3(px2, py2, pz2), "resource-recovery-module");
  fitCargoStencil(
    payloads[2].group,
    "REC-01",
    [-1, 1].map((s) => [0, 3.48, s * 3.02, s * 3, 1.84]),
  );
  let end = new Vector3(px2, py2 + 1, pz2);
  for (let i = 1; i <= 5; i++) {
    const x = px2 - 7 * i,
      z = pz2 + 3 * i;
    const next2 = new Vector3(x, surface.heightAt(x, z) + 0.7, z);
    pipe(end, next2, 0.38);
    end = next2;
  }
  pipe(
    new Vector3(-1408, surface.heightAt(-1408, 3278) + 2, 3278),
    new Vector3(px2, py2 + 2, pz2),
    0.7,
  );
  const tankFirst = group.children.length;
  const tank = new Mesh(new CylinderGeometry(3, 3, 10, 16), metal);
  tank.position.set(-1418, surface.heightAt(-1418, 3320) + 5, 3320);
  group.add(tank);
  const gauge = box(0.35, 6, 0.2, glass, -1418, surface.heightAt(-1418, 3320) + 5, 3316.95);
  payloadSince(
    tankFirst,
    new Vector3(-1418, surface.heightAt(-1418, 3320), 3320),
    "water-storage-tank",
  );
  const reservoir = payloads[3].group;
  // The service label is mounted on a flat pad, clear of the level gauge.
  for (const s of [-1, 1]) {
    const pad = box(0.48, 0.78, 3.03, dark, s * 2.79, 6.4, 0, reservoir);
    pad.name = "transfer-mark-pad";
  }
  fitCargoStencil(
    reservoir,
    "H2O-01",
    [-1, 1].map((s) => [s * 3.05, 6.4, 0, s, 1.26]),
  );
  pipe(
    new Vector3(px2, py2 + 1, pz2),
    new Vector3(-1418, surface.heightAt(-1418, 3320) + 1, 3320),
    0.3,
  );
  pipe(
    new Vector3(px2, py2 + 2, pz2),
    new Vector3(-1377, surface.heightAt(-1377, 3302) + 2, 3302),
    0.35,
  );
  // Slim boundary posts. A pale metal band catches the sun at mast
  // height. The four posts still share a single mesh and the original tips.
  const stake = new CylinderGeometry(0.15, 0.36, 3.4, 8, 16);
  const shaft = stake.attributes.position;
  const finish = new BufferAttribute(new Float32Array(shaft.count * 3), 3);
  for (let i = 0; i < shaft.count; i++) {
    const y = shaft.getY(i);
    const band = y > 1.02 && y < 1.42;
    const foot = y < -1.31;
    const r = foot ? 1.25 : 1;
    shaft.setXYZ(i, shaft.getX(i) * r, y < -1.69 ? -2.06 : y, shaft.getZ(i) * r);
    if (band) finish.setXYZ(i, 0.72, 0.73, 0.7);
    else finish.setXYZ(i, 0.078, 0.088, 0.093);
  }
  stake.setAttribute("color", finish);
  stake.computeVertexNormals();
  const posts = new InstancedMesh(
    stake,
    new MeshStandardMaterial({ vertexColors: true, metalness: 0.16, roughness: 0.71 }),
    4,
  );
  posts.castShadow = posts.receiveShadow = true;
  posts.name = "preservation-survey-stakes";
  for (const [index, z] of [3220, 3260, 3300, 3340].entries()) {
    posts.setMatrixAt(
      index,
      new Matrix4().makeTranslation(PRESERVE_X, surface.heightAt(PRESERVE_X, z) + 1.7, z),
    );
  }
  surface.group.add(posts);
  const observation = createBasinObservation();
  const look = new Vector3();
  let tick = -1,
    slot = 0,
    clock = model.state.time;
  let display = model,
    review = null;
  function upload() {
    slot = 1 - slot;
    const data = arrays[slot];
    for (let k = 0; k < GRID * GRID; k++) {
      data[k * 4] = display.fields.water[k] - display.liquid[k];
      data[k * 4 + 1] = display.liquid[k];
      data[k * 4 + 2] = display.fields.sediment[k] - display.sedimentOrigin[k];
      data[k * 4 + 3] = display.wetHistory[k];
    }
    textures[slot].needsUpdate = true;
    uniforms.basinPrevious.value = textures[1 - slot];
    uniforms.basinCurrent.value = textures[slot];
    tick = display.state.steps;
  }
  upload();
  arrays[1 - slot].set(arrays[slot]);
  textures[1 - slot].needsUpdate = true;
  function update(time, replay = false) {
    const previous = display,
      previousTick = tick;
    if (replay && time < model.state.time - 1e-7) {
      // Rebuild a separate deterministic view. A rewind leaves the survey's
      // conserved water, heat, sediment and archived observations intact.
      if (!review || time < review.state.time - 1e-7) {
        const seed = checkpoint && time >= checkpoint.state.time ? checkpoint : null;
        review = createBasinModel(groundHeight, seed, options);
      }
      display = review;
    } else {
      display = model;
      review = null;
    }
    clock = Math.max(display.state.time, time);
    display.advance(clock);
    if (previous !== display || tick !== display.state.steps) {
      upload();
      // Discontinuous seeks have no adjacent frame to interpolate from.
      if (previous !== display || Math.abs(tick - previousTick) > 1) {
        arrays[1 - slot].set(arrays[slot]);
        textures[1 - slot].needsUpdate = true;
      }
    }
    uniforms.basinMix.value = Math.min(1, (clock - display.state.time) / STEP);
    group.visible = time >= 34 && model.equipped;
    rotor.rotation.x = display.state.pumped * 0.7;
    light.emissiveIntensity = time < 64 ? 0 : 0.14 * Math.min(1, (time - 64) / 18);
    gauge.scale.y = 0.08 + Math.min(1, display.state.stored / 65) * 0.92;
    // M4: the first 18 units of recovered water (the settlement threshold) fill
    // module 1, then module 2. A thin annulus filled to arc fraction f has its
    // level at -R cos(pi f). Once the threshold event exists the walls stay full.
    const recovered =
      display.state.eventAt !== null ? 1 : Math.min(1, (display.state.pumped || 0) / 18);
    for (let i = 0; i < waterJackets.length; i++) {
      const f = MathUtils.clamp(recovered * waterJackets.length - i, 0, 1);
      waterJackets[i].value = -(JACKET_R + 0.15) * Math.cos(Math.PI * f);
    }
  }
  function frame(camera2, blend = 1, liveTarget = null) {
    const p = smooth5(blend);
    if (p <= 0) return;
    const reference = observation.camera;
    if (liveTarget) look.copy(liveTarget);
    else
      camera2
        .getWorldDirection(look)
        .multiplyScalar(camera2.position.distanceTo(observation.target))
        .add(camera2.position);
    camera2.position.lerp(reference.position, p);
    camera2.position.y = Math.max(
      camera2.position.y,
      surface.heightAt(camera2.position.x, camera2.position.z) + 6,
    );
    camera2.lookAt(look.lerp(observation.target, p));
    const vertical = Math.tan(MathUtils.degToRad(reference.fov * 0.5));
    const fov2 =
      2 * MathUtils.radToDeg(Math.atan(vertical * Math.max(1, reference.aspect / camera2.aspect)));
    camera2.fov = MathUtils.lerp(camera2.fov, fov2, p);
    camera2.updateProjectionMatrix();
  }
  return {
    model,
    get displayModel() {
      return display;
    },
    update,
    frame,
    freezeObservedSurface() {
      // Keep the completed physics step even if the GPU is busy with another exposure.
      // Only an accepted observation copies this small field. Live steps use their usual buffers.
      const pixels = arrays[slot].slice(),
        intensity = light.emissiveIntensity;
      return (draw) => {
        const captured = new DataTexture(pixels, GRID, GRID, RGBAFormat, FloatType);
        captured.minFilter = captured.magFilter = LinearFilter;
        captured.needsUpdate = true;
        const current = uniforms.basinCurrent.value,
          previous = uniforms.basinPrevious.value;
        const mix = uniforms.basinMix.value,
          liveIntensity = light.emissiveIntensity;
        uniforms.basinCurrent.value = uniforms.basinPrevious.value = captured;
        uniforms.basinMix.value = 1;
        light.emissiveIntensity = intensity;
        try {
          return draw();
        } finally {
          light.emissiveIntensity = liveIntensity;
          uniforms.basinCurrent.value = current;
          uniforms.basinPrevious.value = previous;
          uniforms.basinMix.value = mix;
          captured.dispose();
        }
      };
    },
    save: model.save,
    snapshot: () => display.snapshot(),
    group,
    installationParts: { payloads, foundations, connections },
  };
}

// works/first_dawn/first-dawn-sky.js
// Night, aurora and daybreak over the arriving fleet (arrival only). When the day is full, every
// light, the fog and the sky are exactly those of the settlement scene that follows.
// (A) An aurora is drowned by the growing twilight long before the sun is up. The twilight arch
//     stands over the place where the sun will rise.
// (B) One number, `day`, drives sun, sky, fog and ground. The aurora is that of assets/runtime/aurora-*.js.
// (C) Hours are pressed into 34 seconds. The sun grows brighter at its place of day instead of
//     climbing there, so the shadows keep the direction in which the canyon light was computed.
const DAYBREAK = [101, 135]; // seconds of the arrival clock
const daybreak = (seconds) => {
  const s = MathUtils.smoothstep(seconds, ...DAYBREAK);
  return s * Math.sqrt(s);
};
function createDawnSky(tier) {
  const aurora = window.BTKAurora?.create({ DataTexture, RGBAFormat, FloatType }, tier, [
    { at: 3.2, power: 1, thick: 0.024, seed: 0, fold: 1 },
    { at: 6.5, power: 0.32, thick: 0.05, seed: 311, fold: 1.3 },
  ]);
  const day = { value: 1 },
    dusk = { value: 0 };
  return {
    aurora,
    day,
    dusk,
    uniforms: { day, dusk, ...aurora?.uniforms },
    declare: `
      uniform float day,dusk;
      ${aurora?.glsl ?? "vec3 aurora(vec3 d){return vec3(0.);}"}`,
    apply: `
        if(day<1.){
          vec3 night=mix(vec3(.018,.031,.053),vec3(.003,.007,.019),smoothstep(0.,.42,h));
          float sunward=.5+.5*dot(normalize(direction.xz+1e-5),normalize(solar.xz));
          night+=dusk*(vec3(.20,.085,.030)*exp(-h*8.)*sunward*sunward+vec3(.012,.020,.038)*exp(-h*2.));
          vec3 cell=direction*150.,id=floor(cell);
          vec3 seat=fract(sin(vec3(dot(id,vec3(127.1,311.7,74.7)),dot(id,vec3(269.5,183.3,246.1)),dot(id,vec3(113.5,271.9,124.6))))*43758.5453);
          float star=(1.-smoothstep(.02,.085,length(fract(cell)-.25-.5*seat)))*step(.955,seat.x);
          night+=vec3(.42,.50,.60)*star*(.25+seat.y*seat.y)*smoothstep(.01,.16,h)*max(0.,1.-.45*dusk);
          // The lower the aurora stands, the more air dims it, the green less than the violet.
          if(auroraLight>0.&&direction.y>-.035)
            night+=aurora(direction)*exp(-vec3(.045,.055,.085)/(h+.045))*smoothstep(-.035,.03,direction.y);
          col=mix(night,col,day);
        }`.replace("auroraLight>0.", aurora ? "auroraShow.x>0." : "false"),
  };
}
function createFirstDawn(sky, { scene, keyLight, fillLight, hemisphereLight, skylight, fog, trails }) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lamps = [
    // light, its colour before dawn, its strength before dawn as a share of the day
    [hemisphereLight, 0x86aed0, 1.5],
    [skylight, 0x86aed0, 0.95],
    [fillLight, 0x84aadb, 0.6],
  ].map(([light, night, share]) => ({
    light,
    night: new Color(night),
    share,
    day: light.color.clone(),
    full: light.intensity,
  }));
  const key = { day: keyLight.color.clone(), full: keyLight.intensity },
    keyNight = new Color(0x9fd0ee),
    keyLow = new Color(0xffb27a), // the sun through much air
    fogDay = fog.color.clone(),
    fogNight = new Color(0x18222b),
    environment = scene.environmentIntensity,
    white = new Color(1, 1, 1),
    trailNight = new Color(0.11, 0.14, 0.19);
  return {
    update(seconds) {
      const day = daybreak(seconds);
      sky.day.value = day;
      sky.dusk.value = 0.7 + 0.7 * MathUtils.smoothstep(seconds, 72, 94) + 1.5 * MathUtils.smoothstep(seconds, 96, 116);
      // Before the sun is up the ground is lit by the whole sky, so there is next to no shadow.
      // The view from above, before the cut, is exposed for the dark: there is no sky in it.
      const exposed = seconds < ARRIVAL_FLEET_AT ? 1.7 : 1;
      const twilight = exposed + 0.6 * MathUtils.smoothstep(seconds, 96, 114);
      const warm = MathUtils.smoothstep(day, 0, 0.3);
      keyLight.color.copy(keyNight).lerp(keyLow, warm).lerp(key.day, MathUtils.smoothstep(day, 0.2, 1));
      keyLight.intensity = MathUtils.lerp(0.26 * exposed ** 2, key.full, day);
      for (const lamp of lamps) {
        lamp.light.color.copy(lamp.night).lerp(lamp.day, day);
        lamp.light.intensity = lamp.full * MathUtils.lerp(lamp.share * twilight, 1, day);
      }
      scene.environmentIntensity = environment * MathUtils.lerp(0.4 * exposed, 1, day);
      fog.color.copy(fogNight).lerp(fogDay, day);
      trails.copy(trailNight).lerp(white, day);
      if (!sky.aurora) return;
      // It brightens as the fleet comes into view and is gone before the sun is.
      const light = 0.62 * (1 - MathUtils.smoothstep(seconds, 99, 115));
      if (light > 0 || sky.aurora.uniforms.auroraShow.value.x > 0)
        sky.aurora.update(still ? 74 : seconds - 40, 2.51, light, 1, 1.7);
    },
  };
}

// works/first_dawn/arrival-light.js
function createArrivalLight(light, fleet2, heightAt, tier2, sunlightOffset2) {
  const shadow = light.shadow,
    shadowCamera = shadow.camera;
  const sun = sunlightOffset2.clone().normalize();
  const anchor = new Vector3(730, heightAt(730, 1020), 1020);
  const origin = anchor.clone().addScaledVector(sun, 24e3);
  const box = new Box3(),
    point = new Vector3(),
    view = new Vector3(),
    receiver = new Vector3();
  let fittedKey = null,
    fits = 0;
  function update(observer, seconds2) {
    light.target.position.copy(anchor);
    light.position.copy(origin);
    light.target.updateMatrixWorld();
    light.updateMatrixWorld();
    const overhead = seconds2 < ARRIVAL_FLEET_AT;
    const key2 = overhead ? `canyon-${observer.aspect.toFixed(3)}` : "fleet";
    if (fittedKey === key2) return;
    shadow.updateMatrices(light);
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity,
      minDepth = Infinity,
      maxDepth = -Infinity;
    const include = (p) => {
      view.copy(p).applyMatrix4(shadowCamera.matrixWorldInverse);
      minX = Math.min(minX, view.x);
      maxX = Math.max(maxX, view.x);
      minY = Math.min(minY, view.y);
      maxY = Math.max(maxY, view.y);
      minDepth = Math.min(minDepth, -view.z);
      maxDepth = Math.max(maxDepth, -view.z);
    };
    if (overhead) {
      const halfZ = 7200 * Math.tan(((39 + 12 * arrivalNarrow(observer.aspect)) * Math.PI) / 360),
        halfX = halfZ * observer.aspect;
      const x0 = Math.max(-1e4, -4e3 - halfX - 1400),
        x1 = Math.min(1e4, -800 + halfX + 200);
      const z0 = Math.max(-1e4, 1500 - halfZ - 200),
        z1 = Math.min(1e4, 6300 + halfZ + 1600);
      for (const x of [x0, x1])
        for (const y of [-2200, 200])
          for (const z of [z0, z1]) {
            point.set(x, y, z);
            include(point);
          }
    } else {
      for (const at of [ARRIVAL_FLEET_AT, ARRIVAL_GROUND_AT + 30]) {
        placeArrivalFleet(fleet2, at, heightAt);
        for (const ship of fleet2) {
          if (!ship.visible) continue;
          ship.updateWorldMatrix(true, true);
          box.setFromObject(ship);
          for (let i = 0; i < 8; i++) {
            point.set(
              i & 1 ? box.max.x : box.min.x,
              i & 2 ? box.max.y : box.min.y,
              i & 4 ? box.max.z : box.min.z,
            );
            include(point);
            receiver.copy(point).addScaledVector(sun, -Math.max(0, (point.y + 2200) / sun.y));
            include(receiver);
          }
        }
      }
      for (const x of [650, 810])
        for (const z of [940, 1100]) {
          point.set(x, heightAt(x, z), z);
          include(point);
        }
      placeArrivalFleet(fleet2, seconds2, heightAt);
    }
    const width = Math.ceil((maxX - minX + 320) / 64) * 64,
      height = Math.ceil((maxY - minY + 320) / 64) * 64;
    const texelX = width / shadow.mapSize.x,
      texelY = height / shadow.mapSize.y;
    const cx = Math.round(((minX + maxX) * 0.5) / texelX) * texelX,
      cy = Math.round(((minY + maxY) * 0.5) / texelY) * texelY;
    Object.assign(shadowCamera, {
      left: cx - width / 2,
      right: cx + width / 2,
      bottom: cy - height / 2,
      top: cy + height / 2,
      near: Math.max(0.5, Math.floor((minDepth - 160) / 64) * 64),
      far: Math.ceil((maxDepth + 160) / 64) * 64,
    });
    const footprint = Math.max(texelX, texelY);
    shadow.bias = (-footprint * 1.2) / (shadowCamera.far - shadowCamera.near);
    shadow.normalBias = footprint * 1.5;
    shadowCamera.updateProjectionMatrix();
    shadow.updateMatrices(light);
    fittedKey = key2;
    fits++;
  }
  return {
    update,
    snapshot: () => ({
      fits,
      near: shadowCamera.near,
      far: shadowCamera.far,
      width: shadowCamera.right - shadowCamera.left,
      height: shadowCamera.top - shadowCamera.bottom,
    }),
  };
}

// works/first_dawn/arrival-drone.js
var DRONE_START = 34;
var ARRIVAL_HOLD = 8;
var ARRIVAL_HORIZON_AT = 134;
var originalDroneEnd = () => 124;
var INSPECTION_EXTENSION = 18;
var droneEnd = (inherited) => originalDroneEnd(inherited) + INSPECTION_EXTENSION;
function arrivalInstallationDeparture(inherited, installationDeparture) {
  return Math.max(installationDeparture, droneEnd(inherited) + ARRIVAL_HOLD);
}
function createArrivalDrone(
  heightAt = groundHeight,
  landing = { x: -1380, y: groundHeight(-1380, 3175), z: 3175 },
) {
  const ease = (p) => MathUtils.smootherstep(p, 0, 1);
  // The observing post where the arrival flight comes to rest. Terraform
  // starts from this camera, so it stays exactly where it was.
  const horizonObserver = new PerspectiveCamera();
  horizonObserver.position.set(
    landing.x - 30,
    Math.max(landing.y + 20, heightAt(landing.x - 30, landing.z - 80) + 12),
    landing.z - 80,
  );
  horizonObserver.lookAt(landing.x + 50, landing.y + 20, landing.z + 210);
  const rest = horizonObserver.position;
  const curve = new CatmullRomCurve3(
    [
      [730, heightAt(730, 1020) + 6, 1020],
      [520, -480, 550],
      [-200, -470, 240],
      [-970, -600, 420],
      [-1460, -1050, 1050],
      [-1480, -1370, 1910],
      // One continuous glide down the valley: the drone loses height and
      // speed together and comes to rest at the observing post, instead of
      // climbing over the surveyor and dropping back.
      [landing.x - 96, landing.y + 74, landing.z - 420],
      [landing.x - 58, landing.y + 30, landing.z - 165],
      [rest.x, rest.y, rest.z],
    ].map((p) => new Vector3(...p)),
    false,
    "centripetal",
  );
  curve.arcLengthDivisions = 8192;
  const length = curve.getLength();
  const surveyorTarget = new Vector3(landing.x, landing.y + 3, landing.z);
  // One speed law in flight time, smooth to the second derivative: lift-off
  // ramp, cruise, a single long braking ease into a slow glide, then a stop at
  // the observing post. The cruise speed is solved so the path ends exactly
  // when the flight does.
  const glideSpeed = 14;
  const span = ARRIVAL_HORIZON_AT - DRONE_START,
    steps = 2400,
    step = span / steps;
  const speedShape = (elapsed, cruise) =>
    MathUtils.smootherstep(elapsed, DRONE_START, DRONE_START + 16) *
    MathUtils.lerp(cruise, glideSpeed, MathUtils.smootherstep(elapsed, 83, 108)) *
    (1 - MathUtils.smootherstep(elapsed, 119, ARRIVAL_HORIZON_AT));
  const travelled = new Float64Array(steps + 1);
  const integrate = (cruise) => {
    for (let i = 1; i <= steps; i++)
      travelled[i] = travelled[i - 1] + speedShape(DRONE_START + (i - 0.5) * step, cruise) * step;
    return travelled[steps];
  };
  const still = integrate(0),
    perUnit = integrate(1) - still;
  integrate((length - still) / perUnit);
  function pathProgress(elapsed) {
    const x = MathUtils.clamp((elapsed - DRONE_START) / step, 0, steps),
      i = Math.min(steps - 1, Math.floor(x));
    return Math.min(1, MathUtils.lerp(travelled[i], travelled[i + 1], x - i) / length);
  }
  const ahead = new Vector3();
  const aheadFar = new Vector3();
  const target2 = new Vector3();
  const helper = new PerspectiveCamera();
  helper.position.copy(curve.points[0]);
  helper.lookAt(730 - 780, helper.position.y + 160, 1020 - 1500);
  const entryRotation = helper.quaternion.clone();
  // Terrain under the drone, box-filtered so the clearance floor has no kinks.
  function groundUnder(x, z) {
    const r = 7;
    return (
      (heightAt(x, z) * 2 +
        heightAt(x + r, z) +
        heightAt(x - r, z) +
        heightAt(x, z + r) +
        heightAt(x, z - r)) /
      6
    );
  }
  const softMax = (a, b, k) => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));
  function frame(camera2, elapsed, inherited = false) {
    if (elapsed <= DRONE_START) return;
    const u = (elapsed - DRONE_START) / (ARRIVAL_HORIZON_AT - DRONE_START);
    const p = pathProgress(elapsed);
    curve.getPointAt(p, camera2.position);
    const clearance = 6 + 2 * ease(u / 0.06);
    const horizon = ease((elapsed - (ARRIVAL_HORIZON_AT - 16)) / 16);
    // The path itself ends at the observing post; only the small lift of the
    // clearance floor is released as the drone settles there.
    const floor = softMax(
      camera2.position.y,
      groundUnder(camera2.position.x, camera2.position.z) + clearance,
      6,
    );
    // Ease in the soft clearance margin from the exact ground-camera pose.
    const lift = ease((elapsed - DRONE_START) / 1.5);
    camera2.position.y += (floor - camera2.position.y) * (1 - horizon) * lift;
    // Gaze leads the flight path; two look-ahead points keep it from snapping
    // through the bends.
    curve.getPointAt(Math.min(1, p + 170 / length), ahead);
    curve.getPointAt(Math.min(1, p + 340 / length), aheadFar);
    target2.copy(ahead).add(aheadFar).multiplyScalar(0.5).sub(camera2.position);
    target2.y = 0;
    if (target2.lengthSq() < 1e-8) target2.set(20, 0, 520);
    target2.normalize().multiplyScalar(520);
    target2.y = -110;
    target2.add(camera2.position);
    const distance = camera2.position.distanceTo(surveyorTarget);
    target2.lerp(surveyorTarget, 1 - ease((distance - 220) / 320));
    helper.position.copy(camera2.position);
    helper.up.set(0, 1, 0);
    helper.lookAt(target2);
    camera2.quaternion.slerpQuaternions(entryRotation, helper.quaternion, ease(u / 0.18));
    camera2.up.set(0, 1, 0);
    const narrow = arrivalNarrow(camera2.aspect);
    camera2.fov = MathUtils.lerp(58 + 9 * narrow, 42 + 8 * narrow, ease(p));
    camera2.quaternion.slerp(horizonObserver.quaternion, horizon);
    camera2.fov = MathUtils.lerp(camera2.fov, 42 + 8 * narrow, horizon);
    camera2.near = 0.5;
    camera2.updateProjectionMatrix();
  }
  return {
    frame,
    snapshot(camera2) {
      const projected = surveyorTarget.clone().project(camera2);
      return {
        position: surveyorTarget.toArray(),
        ndc: projected.toArray(),
        distance: camera2.position.distanceTo(surveyorTarget),
      };
    },
  };
}

// works/shared/voyage-age.js
var clamp8 = (x) => Math.max(0, Math.min(1, x));
function voyageAge(phase2, seconds2, state2 = {}) {
  const days =
    phase2 === "arrival"
      ? 360 + 4 * clamp8((seconds2 - 68) / 64)
      : 340 + 20 * clamp8(seconds2 / MIGRATION_DURATION);
  const exposure = days / 365;
  state2.days = days;
  state2.exposure = exposure;
  state2.deposit = exposure ** 1.4;
  return state2;
}

// works/first_dawn/mobile-plume.js

function arrivalMainDrive(t) {
  // The bright core follows positive acceleration. Its fading wake is
  // sampled separately so the braking phase never fires a fresh aft jet.
  const u = (t - ARRIVAL_FLEET_AT) / approachPeakAt;
  return u > 0 && u < 1 ? 16 * u * u * (1 - u) * (1 - u) : 0;
}

// Optical cues only. Retain the flight law and burn windows. Separate
// peaks slightly by hull, advancing or delaying the middle of each pulse.
const fleetLightSkew = [0.18, 0, -0.13, -0.32, 0.34, -0.07];
function fleetLightTime(t, i, start, end) {
  const u = (t - start) / (end - start);
  return t + (fleetLightSkew[i] ?? 0) * (end - start) * u * (1 - u);
}
function approachEmission(t, i) {
  const end = ARRIVAL_FLEET_AT + approachPeakAt;
  if (!arrivalGlides[i] || t <= ARRIVAL_FLEET_AT || t >= end) return 0;
  return arrivalMainDrive(fleetLightTime(t, i, ARRIVAL_FLEET_AT, end));
}

const assistLag = [0.24, 0, 0.18, 0.14, 0.2, 0.28];
// Light, auxiliary channel. Mirror pairs share a single clock.
function nozzleResponse(index, outlet) {
  if (outlet.role === "axial-assist") return [0.34, 1];
  if (index === 2 && Math.abs(outlet.x) > 46) return [0.81, 1];
  if (index === 4 && outlet.y < 0) return [0.84, 1];
  if (index === 0 && outlet.radius < 15) return [0.49, 1];
  if (index === 3 && outlet.radius < 18) return [0.63, 1];
  return [1, 0];
}

// Refraction in the atmosphere, confined to the hot gas behind each bell.
// One view-facing strip per outlet, using the same poses and clock as the light.
// Capture after the transparent exhaust has drawn, so even a featureless sky
// gives the shear layer a bright edge to displace. No second scene render.
function createArrivalHeat(ship, outlets, shipIndex, flow, tier) {
  const geometry = new PlaneGeometry(2, 1);
  geometry.setAttribute(
    "outlet",
    new InstancedBufferAttribute(
      new Float32Array(
        outlets.flatMap((o, i) => [...nozzleResponse(shipIndex, o), shipIndex * 1.37 + i * 0.61]),
      ),
      3,
    ),
  );
  const rect = new Vector4(0, 0, 0, 0);
  const viewport = new Vector2(),
    origin = new Vector2();
  const clip = new Matrix4(),
    point = new Vector3();
  const image = { value: null };
  const material = new ShaderMaterial({
    name: "arrival-exhaust-refraction",
    uniforms: {
      ...flow,
      heatFrame: image,
      captureRect: { value: rect },
      frameSize: { value: viewport },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    forceSinglePass: true,
    side: DoubleSide,
    defines: tier === "low" ? { HEAT_LOW: 1 } : {},
    vertexShader: `
      uniform vec2 frameSize;
      uniform vec2 thermalDrive;
      attribute vec3 outlet; // light, main or auxiliary channel, phase
      varying float vHeat;
      varying vec4 stream;
      varying vec3 optical;
      void main() {
        mat4 nozzle = modelViewMatrix * instanceMatrix;
        vec3 mouth = (nozzle * vec4(0.,0.,.5,1.)).xyz;
        vec3 axis = -nozzle[2].xyz;
        vec3 side = cross(axis, mouth);
        side /= max(length(side), .00001);
        float radius = length(vec2(dot(nozzle[0].xyz,side),dot(nozzle[1].xyz,side)));
        float t = 1. - uv.y;
        vHeat = mix(thermalDrive.x,thermalDrive.y,outlet.y);
        float reach = mix(.35,1.,sqrt(vHeat));
        float spread = mix(.62,1.70,t);
        vec3 p = mouth + axis*(t*reach) + side*(radius*position.x*spread);
        gl_Position = projectionMatrix*vec4(p,1.);
        vec2 normal = side.xy*(-mouth.z) + mouth.xy*side.z;
        normal /= max(length(normal),.00001);
        float px = radius * projectionMatrix[1][1] * .5*frameSize.y / max(1.,-mouth.z);
        stream = vec4(position.x*spread,t,normal);
        optical = vec3(px,outlet.z,sqrt(outlet.x));
      }
    `,
    fragmentShader: `
      uniform sampler2D heatFrame;
      uniform vec4 captureRect;
      uniform float engineClock;
      varying float vHeat;
      varying vec4 stream;
      varying vec3 optical;
      void main() {
        if (captureRect.z < 1.) discard;
        float t = stream.y;
        float drive = vHeat;
        float edge = abs(stream.x)/(.62+1.08*t);
        float column = smoothstep(.018,.145,t)*(1.-smoothstep(.43,1.,t));
        float density = column*(1.-smoothstep(.40,.90,edge))*optical.z;
        float power = sqrt(drive)*smoothstep(1.,4.,optical.x);
        // Two convected scales, with shear along the cooler outer boundary.
        // Derive phase from flight time to keep pauses and seeks deterministic.
        float clock = engineClock-82.;
        float x = stream.x, seed = optical.y;
        float u = 24.*t - 10.1*clock + seed + 1.4*x*x;
        float v = 37.*t - 14.4*clock + 2.3*seed - 3.6*x;
        float a = sin(u + 1.5*sin(v*.47+2.8*x));
        float b = cos(v + 1.2*a);
        float curl = .72*a + .48*b;
        #ifndef HEAT_LOW
          curl += .23*sin(67.*t-21.*clock+6.1*x+1.8*b+seed);
        #endif
        vec2 across = stream.zw;
        vec2 deflection = across*curl + vec2(-across.y,across.x)*(.32*b-.18*a);
        float amplitude = min(6.,0.07*optical.x+.4)*power;
        vec2 local = gl_FragCoord.xy-captureRect.xy;
        vec2 at = clamp(local+amplitude*deflection,vec2(.5),captureRect.zw-.5);
        vec3 displaced = texture2D(heatFrame,at/captureRect.zw).rgb;
        // Input is the display-encoded framebuffer. Keep its transfer curve intact.
        gl_FragColor = vec4(displaced, .94*density*smoothstep(0.,.38,power));
      }
    `,
  });
  const sheet = new InstancedMesh(geometry, material, outlets.length);
  sheet.name = "voyage-exhaust-heat";
  const pose = new Matrix4(),
    bounds = new Box3();
  outlets.forEach(({ x, y, radius, exit }, i) => {
    const length = 9 * radius,
      wide = 1.8 * radius;
    sheet.setMatrixAt(
      i,
      pose.makeScale(radius, radius, length).setPosition(x, y, exit - length / 2),
    );
    bounds.expandByPoint(new Vector3(x - wide, y - wide, exit - length));
    bounds.expandByPoint(new Vector3(x + wide, y + wide, exit));
  });
  sheet.boundingSphere = bounds.getBoundingSphere(new Sphere());
  sheet.visible = false;
  sheet.renderOrder = 5;
  ship.add(sheet);

  function release() {
    if (image.value) image.value.dispose();
    image.value = null;
    rect.set(0, 0, 0, 0);
  }
  sheet.onBeforeRender = (renderer, scene, camera) => {
    rect.z = 0;
    if (renderer.getRenderTarget() || flow.thermalDrive.value.lengthSq() < 1e-6) return;
    renderer.getDrawingBufferSize(viewport);
    const w = viewport.x,
      h = viewport.y;
    if (w < 2 || h < 2) return;
    clip
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(sheet.matrixWorld);
    let left = w,
      bottom = h,
      right = 0,
      top = 0;
    for (let i = 0; i < 8; i++) {
      point
        .set(
          (i & 1 ? bounds.max : bounds.min).x,
          (i & 2 ? bounds.max : bounds.min).y,
          (i & 4 ? bounds.max : bounds.min).z,
        )
        .applyMatrix4(clip);
      if (point.z < -1 || point.z > 1) return;
      const x = (point.x + 1) * w * 0.5,
        y = (point.y + 1) * h * 0.5;
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    }
    if (right <= left || top <= bottom) return;
    // Reserve a small sampling border and grow in blocks, never per-frame.
    const width = Math.min(w, Math.ceil((right - left + 24) / 64) * 64);
    const height = Math.min(h, Math.ceil((top - bottom + 24) / 64) * 64);
    let tex = image.value;
    if (
      !tex ||
      tex.image.width < width ||
      tex.image.height < height ||
      tex.image.width > w ||
      tex.image.height > h
    ) {
      const tw = Math.min(w, Math.max(width, tex?.image.width || 0));
      const th = Math.min(h, Math.max(height, tex?.image.height || 0));
      release();
      tex = new Texture({ width: tw, height: th });
      tex.isFramebufferTexture = true;
      tex.magFilter = tex.minFilter = LinearFilter;
      tex.flipY = tex.generateMipmaps = false;
      tex.needsUpdate = true;
      image.value = tex;
    }
    origin.set(
      MathUtils.clamp(Math.floor((left + right - tex.image.width) * 0.5), 0, w - tex.image.width),
      MathUtils.clamp(Math.floor((bottom + top - tex.image.height) * 0.5), 0, h - tex.image.height),
    );
    renderer.copyFramebufferToTexture(tex, origin);
    rect.set(origin.x, origin.y, tex.image.width, tex.image.height);
  };
  return (active) => {
    if (!active && sheet.visible) release();
    sheet.visible = active;
  };
}

// White trails behind the four ships that come down through the air (arrival only).
// They are not exhaust and take no part in the thrust or the flight path.
// (A) After a burn a nuclear engine has to be cooled with hydrogen for some time.
//     Cold hydrogen in air freezes moisture out of it, and that ice is what looks white.
// (B) The trail widens as it draws in air and thins out in proportion. Once shed, a
//     parcel stays where it is in the air, so the pattern runs aft at the ship's speed.
// (C) The flow, the moisture of the air, the length and the brightness are authored.
// [length in hull units (2.8 to the metre), thickness of the ice]
const frostTrails = [[420, 0.55], null, [470, 1.15], [400, 1.15], [410, 1.15], null];
function createArrivalFrost(fleet, tier, sunlight) {
  const sun = sunlight.clone().normalize();
  const daylight = { value: new Color(1, 1, 1) };
  const steps = { low: 10, mid: 14, high: 18 }[tier];
  const trails = [];
  fleet.forEach((ship, index) => {
    if (!frostTrails[index]) return;
    const [reach, thickness] = frostTrails[index];
    const widest = Math.max(...ship.userData.engineOutlets.map((o) => o.radius));
    const outlets = ship.userData.engineOutlets.filter((o) => o.radius > widest * 0.45);
    const geometry = new PlaneGeometry(2, 1, 2, steps);
    geometry.setAttribute(
      "outlet",
      new InstancedBufferAttribute(
        Float32Array.from(outlets.flatMap((o, i) => [o.radius, reach, index * 2.7 + i * 1.9])),
        3,
      ),
    );
    const flown = { value: 0 },
      sunView = { value: new Vector3() };
    const material = new ShaderMaterial({
      name: "arrival-frost-trail",
      uniforms: { flown, sunView, daylight, thickness: { value: thickness } },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      forceSinglePass: true,
      side: DoubleSide,
      defines: tier === "low" ? { FROST_LOW: 1 } : {},
      vertexShader: `
        uniform float flown;
        uniform vec3 sunView;
        attribute vec3 outlet;
        varying vec4 parcel;
        varying vec4 body;
        varying float mixing;
        void main() {
          mat4 nozzle = modelViewMatrix * instanceMatrix;
          float t = uv.y * uv.y;
          float s = t * outlet.y;
          float radius = .86 * outlet.x + .11 * s;
          float shed = flown - s;
          float unit = length(nozzle[2].xyz);
          vec3 axis = nozzle[2].xyz / unit;
          vec3 at = (nozzle * vec4(0., 0., -s, 1.)).xyz;
          vec3 look = normalize(-at);
          vec3 side = cross(axis, look);
          float sine = length(side);
          side /= max(sine, .0001);
          float sway = .6 * sin(shed * .019 + outlet.z) + .4 * sin(shed * .043 + 2.3 * outlet.z);
          at += side * unit * (1.5 * radius * position.x + .035 * s * sway);
          gl_Position = projectionMatrix * vec4(at, 1.);
          // Eddies are sized by the nozzle. A slanting line of sight crosses more ice.
          parcel = vec4(shed / (2.1 * outlet.x), 1.5 * radius * position.x / (1.7 * outlet.x), outlet.z, t);
          body = vec4(1.5 * position.x, .86 * outlet.x / radius / max(sine, .5),
                      dot(side, sunView), dot(look, sunView));
          body.y *= smoothstep(80., 420., -at.z);
          mixing = s / outlet.x;
        }
      `,
      fragmentShader: `
        uniform float thickness;
        uniform vec3 daylight;
        varying vec4 parcel;
        varying vec4 body;
        varying float mixing;
        float hash(vec2 p) {
          p = fract(p * vec2(.1031, .1130));
          p += dot(p, p.yx + 33.33);
          return fract((p.x + p.y) * p.x * 43.7);
        }
        float eddy(vec2 p) {
          vec2 i = floor(p), f = p - i;
          f *= f * (3. - 2. * f);
          return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
                     mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
        }
        void main() {
          float t = parcel.w, x = body.x;
          vec2 p = vec2(parcel.x, parcel.y + 7.3 * parcel.z);
          float n = eddy(p);
          #ifndef FROST_LOW
            n = .62 * n + .38 * eddy(2.3 * p + vec2(5.2, 1.7));
          #endif
          // The ice forms where air has mixed in: at the rim first, a little aft of the lip.
          // The air then tears it from the edge inwards, more so further back.
          float across = exp(-1.7 * x * x) * (1. - smoothstep(1., 1.5, abs(x)));
          float torn = max(0., across * (.55 + .9 * n) - (.10 + .34 * t) * (1. - n));
          float ice = thickness * body.y * torn * pow(1. - t, 1.4) * smoothstep(0., 2.4, mixing + .5 * x * x);
          float light = .5 + .5 * clamp(body.z * clamp(x, -1., 1.) + body.w * sqrt(max(0., 1. - x * x)), -1., 1.);
          gl_FragColor = vec4(mix(vec3(.55, .53, .53), vec3(.95, .93, .89), light) * daylight, 1. - exp(-ice));
        }
      `,
    });
    const trail = new InstancedMesh(geometry, material, outlets.length);
    trail.name = "arrival-frost-trail";
    const pose = new Matrix4(),
      box = new Box3();
    outlets.forEach((o, i) => {
      trail.setMatrixAt(i, pose.makeTranslation(o.x, o.y, o.exit));
      const wide = 1.6 * (o.radius + 0.15 * reach);
      box.expandByPoint(new Vector3(o.x - wide, o.y - wide, o.exit - reach));
      box.expandByPoint(new Vector3(o.x + wide, o.y + wide, o.exit));
    });
    trail.boundingSphere = box.getBoundingSphere(new Sphere());
    trail.visible = false;
    // Behind the light of the burn, in front of the sky.
    trail.renderOrder = -1;
    trail.onBeforeRender = (renderer, scene, camera) => {
      sunView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
      material.uniformsNeedUpdate = true;
    };
    ship.add(trail);
    trails.push({ ship, index, trail, flown });
  });
  return {
    daylight: daylight.value,
    update(seconds) {
      const shown = seconds >= ARRIVAL_FLEET_AT;
      for (const { ship, index, trail, flown } of trails) {
        trail.visible = shown;
        if (shown)
          flown.value = (arrivalApproachTravel(seconds) * arrivalSpeedRatio[index]) / ship.scale.x;
      }
    },
  };
}

// ── Engine light in the air of planet 4 ─────────────────────────────────────
// The bore is that of the migration scene. The gas is not: air holds the jet together.
// (A) A bell of 1 : 300 hands hydrogen to the air at under 1 kPa. Air of 30 to 90 kPa
//     pushes back, so the flow leaves the wall inside the bell (at about 0.35 times the
//     pressure of the air) and goes on as a narrow column with a row of shock cells.
// (B) Column and cells from one-dimensional flow at 7 MPa: Mach 3.5 to 4.3. Pressed in to
//     two thirds of its width at the wall, the column has a cell every 4.3 to 5.3 diameters.
//     Width and density are smooth curves, not a flow solution.
// (C) Hydrogen is all but invisible; its density is drawn as light. The column is drawn
//     wider than it would be, in step with the throat of these bells.
const JET = { width: 0.4, cell: 2.6, reach: 15, edge: 1.6 };
const NOZZLE_RAY = /* glsl */ `
    attribute vec3 nozzle; // light, main or auxiliary channel, depth of the bore
    uniform vec2 engineDrive, wakeDrive, wallHeat;
    varying vec3 vEye, vPoint, vNozzle;
    varying vec2 vDrive;
    varying float vLayer, vHeat;
    void main() {
      mat4 view = modelViewMatrix * instanceMatrix;
      vPoint = position;
      vEye = -(transpose(mat3(view)) * view[3].xyz) / dot(view[0].xyz, view[0].xyz);
      vNozzle = nozzle;
      vLayer = float(gl_InstanceID);
      vDrive = nozzle.y > .5 ? vec2(engineDrive.y, wakeDrive.y) : vec2(engineDrive.x, wakeDrive.x);
      vHeat = nozzle.y > .5 ? wallHeat.y : wallHeat.x;
      gl_Position = projectionMatrix * view * vec4(position, 1.);
      #ifdef GAS
      // Gas has no surface to test for depth. Test where the sight line passes the axis,
      // so that a neighbouring bell standing in the thin edge of a jet does not cut it.
      float off = length(vEye.xy), beyond = -dot(position.xy, vEye.xy) / max(off, 1.e-4);
      if (beyond > 0.) {
        vec4 middle = projectionMatrix * view * vec4(mix(vEye, position, off / (off + beyond)), 1.);
        if (middle.w > 0.) gl_Position.z = max(middle.z / middle.w, -.9999) * gl_Position.w;
      }
      #endif
    }`;
const NOZZLE_FRAGMENT = /* glsl */ `
    varying vec3 vEye, vPoint, vNozzle;
    varying vec2 vDrive;`;

// Looking into the bore. The sight line is carried on to the wall behind the
// mouth, so throat, cooled wall and glowing skirt keep their true parallax.
const BORE_FRAGMENT = /* glsl */ `
    ${NOZZLE_FRAGMENT}
    varying float vHeat;
    const float MOUTH = ${BELL.mouth.toFixed(3)}, THROAT = ${BELL.throat.toFixed(3)}, JOINT = ${BELL.joint.toFixed(3)};
    // Thermal radiation relative to a 2,700 K throat at 610, 550 and 465 nm (Wien).
    vec3 incandescence(float kelvin) {
      return vec3(1., .66, .36) * exp(vec3(23587., 26160., 30942.) * (1. / 2700. - 1. / kelvin));
    }
    void main() {
      vec3 ray = normalize(vPoint - vEye);
      float depth = vNozzle.z, taper = MOUTH * MOUTH - THROAT * THROAT;
      // Bore: radius² falls linearly from the mouth to the throat.
      float a = dot(ray.xy, ray.xy);
      float b = dot(vPoint.xy, ray.xy) + .5 * taper * ray.z / depth;
      float c = min(0., dot(vPoint.xy, vPoint.xy) - MOUTH * MOUTH);
      float travel = -c / (b + sqrt(b * b - a * c) + 1.e-6);
      float u = travel * ray.z / depth;
      vec2 wall = vPoint.xy + travel * ray.xy;
      // Cooling channels run the length of the forward section.
      float turn = atan(wall.y, wall.x) * CHANNELS / 6.2831853;
      float fine = 1. - smoothstep(.25, .7, fwidth(turn));
      float drive = vDrive.x;
      // Chamber and wall cool after the burn: both temperatures follow vHeat.
      vec3 light, throat = incandescence(2700. * mix(vHeat, 1., drive)) * (.35 + .65 * drive);
      if (u >= 1.) {
        // The chamber behind the throat, its converging wall a little cooler.
        float rim = length(vPoint.xy + depth / ray.z * ray.xy) / THROAT;
        light = throat * mix(1., .034, smoothstep(.45, 1., rim));
      } else {
        // Light the throat throws on the wall.
        float back = (1. - u) * depth;
        vec3 inward = -normalize(vec3(wall, .5 * taper / depth));
        vec3 toThroat = vec3(-wall, back);
        float d2 = dot(toThroat, toThroat);
        float lit = THROAT * THROAT * back * max(0., dot(inward, toThroat)) / (d2 * d2);
        // Hydrogen in the wall keeps the forward section dark. The carbon skirt has only
        // its own radiation to cool it: hottest at the joint, fading towards the lip.
        float skirt = 1. - smoothstep(JOINT - .012, JOINT + .012, u);
        float along = clamp(u / JOINT, 0., 1.);
        float kelvin = mix(1290., 1960., pow(along, 1.25)) * vHeat;
        float groove = mix(.8, .55 + .45 * smoothstep(.08, .3, abs(fract(turn) - .5)), fine);
        light = throat * lit * mix(.24 * groove, .08, skirt) + incandescence(kelvin) * .9 * skirt;
        light *= .25 + .75 * smoothstep(0., .022, abs(u - JOINT));
      }
      // Gas in the bore, densest at the throat: density follows 1/distance² from it.
      vec3 toCentre = vec3(-vPoint.xy, depth);
      float nearest = max(length(cross(toCentre, ray)), .5 * THROAT), ahead = dot(toCentre, ray);
      light += throat * GLOW * drive * THROAT * THROAT / nearest
        * (atan(travel - ahead, nearest) + atan(ahead, nearest));
      gl_FragColor = vec4(1. - exp(-42. * light * mix(.7, 1., vNozzle.x)), 1.);
      #include <colorspace_fragment>
    }`;

const JET_FRAGMENT = /* glsl */ `
    ${NOZZLE_FRAGMENT}
    varying float vLayer;
    const float WIDTH = ${JET.width.toFixed(3)}, CELL = ${JET.cell.toFixed(3)}, REACH = ${JET.reach.toFixed(3)};
    void main() {
      vec3 ray = normalize(vPoint - vEye);
      // Where the sight line passes closest to the axis. A line that runs along the jet
      // is taken where it enters or leaves the drawn length.
      float sine2 = max(dot(ray.xy, ray.xy), 1.e-4), sine = sqrt(sine2);
      vec3 p = vEye - ray * dot(vEye.xy, ray.xy) / sine2;
      float s = clamp(-p.z, 0., REACH);
      if (s != -p.z) p = vEye + ray * (-s - vEye.z) / (abs(ray.z) < 1.e-4 ? 1.e-4 : ray.z);
      // The column widens as its edge mixes with the air and thins out in proportion.
      float width = WIDTH + .03 * s + .0035 * s * s;
      float b2 = dot(p.xy, p.xy) / (width * width);
      // Length of the slanting line inside the column, and how far that smears the pattern.
      float chord = width / max(sine, .3), slant = width * abs(ray.z) / sine;
      float left = 1. - s / REACH, thin = WIDTH / width;
      float gas = thin * thin * exp(-s / 8.) * left * left;
      float lip = clamp(.5 + .5 * s / (.8 * slant + .04), 0., 1.);
      // Behind each crossing of the shocks the gas is dense and hot again. The pattern
      // fades as the edge layer eats into the column.
      float beat = .5 + .5 * cos(6.2831853 * (s / CELL - .5));
      float cells = beat * beat * beat * exp(-s / (2.4 * CELL)) * exp(-slant * slant / (.14 * CELL * CELL));
      float drive = mix(vDrive.x, vDrive.y, smoothstep(0., .6 * REACH, s));
      vec3 colour = mix(vec3(1., .90, .76), vec3(.80, .83, .95), smoothstep(0., .5 * REACH, s));
      vec3 light = GAIN * chord * gas * lip * drive
        * (1.15 * exp(-1.3 * b2) * colour + 1.1 * cells * exp(-3.6 * b2) * vec3(1., .93, .84));
      vec3 shown = 1. - exp(-light * vNozzle.x);
      float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588 * vLayer, vec2(.06711056, .00583715))));
      gl_FragColor = vec4(shown + (grain - .5) / 255., 1.);
    }`;

// How hot the bore is, as a share of its running temperature. It has been cooling since
// the last braking burn, is heated by this one, and then loses heat by radiation alone:
// dT/dt ~ -T⁴, with the time constant of 6 mm of carbon at 1,960 K.
function boreHeat(t) {
  const peak = ARRIVAL_FLEET_AT + 0.55 * approachPeakAt;
  if (t < peak) return MathUtils.lerp(0.62, 1, MathUtils.smootherstep(t, ARRIVAL_FLEET_AT, peak));
  return (1 + (t - peak) / 9.9) ** (-1 / 3);
}

function installVoyageEngineGlow(fleet, tier) {
  const segments = { low: 20, mid: 28, high: 40 }[tier];
  const light = {
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  };
  // The far side of the volume is drawn, so a camera close to a jet still sees it.
  const volume = new CylinderGeometry(1.1, 1.1 + JET.edge, JET.reach, segments >> 1);
  volume.translate(0, -JET.reach / 2, 0).rotateX(Math.PI / 2);
  const mouth = new CircleGeometry(BELL.mouth, segments).rotateY(Math.PI).translate(0, 0, 0.02);
  const engineClock = { value: 0 },
    banks = [];
  fleet.forEach((ship, shipIndex) => {
    // TR-X05 and TR-X06 stay in orbit and are never drawn here.
    if (!arrivalGlides[shipIndex]) return;
    const outlets = ship.userData.engineOutlets;
    const drive = Object.fromEntries(
      ["engineDrive", "wakeDrive", "wallHeat"].map((name) => [name, { value: new Vector2() }]),
    );
    const nozzle = new InstancedBufferAttribute(
      new Float32Array(
        outlets.flatMap((o) => [...nozzleResponse(shipIndex, o), (o.coreZ - o.exit) / o.radius]),
      ),
      3,
    );
    const bank = (name, shape, fragmentShader, defines, side) => {
      const geometry = shape.clone().setAttribute("nozzle", nozzle);
      const material = new ShaderMaterial({
        ...light,
        name,
        uniforms: drive,
        vertexShader: NOZZLE_RAY,
        fragmentShader,
        defines,
        side,
      });
      const mesh = new InstancedMesh(geometry, material, outlets.length);
      mesh.name = name;
      const pose = new Matrix4();
      outlets.forEach(({ x, y, exit, radius }, i) =>
        mesh.setMatrixAt(i, pose.makeScale(radius, radius, radius).setPosition(x, y, exit)),
      );
      mesh.computeBoundingSphere();
      ship.add(mesh);
      return mesh;
    };
    const bore = bank(
      "voyage-engine-core",
      mouth,
      BORE_FRAGMENT,
      { CHANNELS: "60.", GLOW: "0.035" },
      FrontSide,
    );
    const jets = bank(
      "voyage-engine-plume",
      volume,
      JET_FRAGMENT,
      { GAS: 1, GAIN: "1.2" },
      BackSide,
    );
    const thermalDrive = { value: new Vector2() };
    const heat = createArrivalHeat(ship, outlets, shipIndex, { engineClock, thermalDrive }, tier);
    banks.push({ ...drive, thermalDrive, bore, jets, heat, shipIndex });
  });
  let idleBanks = false;
  return {
    update(seconds) {
      engineClock.value = seconds;
      // Once the close pass is over the sterns are out of sight: clear the banks once,
      // also on a seek backwards.
      const idle = seconds < ARRIVAL_FLEET_AT || seconds >= SUPPORT_PASS_END;
      if (idle && idleBanks) return;
      idleBanks = idle;
      for (const {
        engineDrive,
        wakeDrive,
        wallHeat,
        thermalDrive,
        bore,
        jets,
        heat,
        shipIndex,
      } of banks) {
        // Analytic samples of one impulse keep pauses and seeks stable. The far part of
        // the jet lags the throat; hot metal and refracted air outlast the jet.
        for (let channel = 0; channel < 2; channel++) {
          const t = seconds - channel * assistLag[shipIndex];
          const at = (delay) => (idle ? 0 : approachEmission(t - delay, shipIndex));
          engineDrive.value.setComponent(channel, at(0));
          wakeDrive.value.setComponent(channel, at(0.42));
          wallHeat.value.setComponent(channel, boreHeat(t));
          thermalDrive.value.setComponent(
            channel,
            0.29 * at(0) + 0.49 * at(0.42) + 0.156 * at(1.55) + 0.06 * at(2.45),
          );
        }
        bore.visible = !idle;
        jets.visible = Math.max(engineDrive.value.lengthSq(), wakeDrive.value.lengthSq()) > 1e-6;
        heat(thermalDrive.value.lengthSq() >= 1e-6);
      }
    },
  };
}

// One hull-space field shared by every vessel. Each ship passes its bell lips as
// uniforms (nozzleHeatUniforms), so the fleet shares one program per finish
// instead of compiling one per engine layout. Heat belongs to the nearest bell only.
const VOYAGE_OUTLET_MAX = 12;
const VOYAGE_ENGINE_FIELD = `
    uniform vec4 voyageOutletMount[${VOYAGE_OUTLET_MAX}];
    uniform float voyageOutletJoint[${VOYAGE_OUTLET_MAX}];
    uniform int voyageOutletCount;
    uniform vec2 voyageOutletRange;
    void nearestLip(vec3 p, vec4 mount, float joint,
                    inout float nearest, inout float heat) {
      vec3 local = p - mount.xyz;
      vec2 offset = vec2(length(local.xy) - mount.w, local.z);
      nearest = min(nearest, dot(offset,offset));
      // The carbon skirt is hottest at its joint and has cooled at the lip.
      float along = local.z / joint;
      if (along > 0. && along < 1. && offset.x < .08 * mount.w) heat = pow(along, 2.2);
    }
    vec2 voyageEngines(vec3 p) {
      if (voyageOutletCount == 0 || p.z < voyageOutletRange.x || p.z > voyageOutletRange.y)
        return vec2(10000.,0.);
      float nearest=1.e8;
      float heat=0.;
      for (int i = 0; i < voyageOutletCount; i++) {
        nearestLip(p, voyageOutletMount[i], voyageOutletJoint[i], nearest, heat);
      }
      return vec2(sqrt(nearest),heat);
    }`;

// Uniform values for one ship's bell lips: mount (x, y, exit plane, lip radius) and
// the distance from the lip to the skirt joint. The 4-decimal rounding of the former GLSL literals is kept.
function nozzleHeatUniforms(outlets) {
  const number = (value) => Number(value.toFixed(4));
  if (outlets.length > VOYAGE_OUTLET_MAX)
    console.warn(`voyage ageing: ${outlets.length} engine outlets, ${VOYAGE_OUTLET_MAX} used`);
  const used = outlets.slice(0, VOYAGE_OUTLET_MAX);
  const mounts = [];
  const joints = [];
  for (let i = 0; i < VOYAGE_OUTLET_MAX; i++) {
    const o = used[i];
    if (!o) {
      mounts.push(new Vector4());
      joints.push(0);
      continue;
    }
    mounts.push(new Vector4(number(o.x), number(o.y), number(o.exit), number(o.radius * 0.96)));
    joints.push(number((o.coreZ - o.exit) * BELL.joint));
  }
  const exits = used.map((o) => o.exit);
  return {
    voyageOutletMount: { value: mounts },
    voyageOutletJoint: { value: joints },
    voyageOutletCount: { value: used.length },
    voyageOutletRange: {
      value: used.length
        ? new Vector2(number(Math.min(...exits) - 230), number(Math.max(...exits) + 230))
        : new Vector2(),
    },
  };
}

function installVoyageAgeing(fleet2, tier2) {
  const detail = tier2 === "high" ? 2 : tier2 === "mid" ? 1 : 0;
  let treated = 0,
    paintMaterials = 0;
  const ageUniform = { value: 340 / 365 },
    depositUniform = { value: (340 / 365) ** 1.4 };
  let ageState = voyageAge("migration", 0);
  const histories = fleet2.map((_, i) => ({
    impact: [0.85, 1.1, 0.72, 1.18, 0.94, 1.04][i % 6],
    heat: [1, 0.78, 1.12, 0.88, 1.16, 0.92][i % 6],
    deposit: [0.9, 1.16, 0.82, 1.04, 0.95, 1.1][i % 6],
  }));
  const roles = ["habitat", "transport", "supply", "transport", "survey-relay", "habitat-core"];
  histories.forEach((h, i) => {
    h.role = roles[i];
    if (i === 2) h.deposit *= 1.12;
    if (i === 5) h.heat *= 0.88;
  });
  fleet2.forEach((ship, index) => {
    const engineUniforms = nozzleHeatUniforms(ship.userData.engineOutlets);
    ship.updateMatrixWorld(true);
    const inverse = ship.matrixWorld.clone().invert();
    ship.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const toShip = inverse.clone().multiply(mesh.matrixWorld);
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox;
      const partCentre = bounds.min.clone().add(bounds.max).multiplyScalar(0.5);
      const partExtent = bounds.max.clone().sub(bounds.min).multiplyScalar(0.5);
      partExtent.set(
        Math.max(partExtent.x, 0.01),
        Math.max(partExtent.y, 0.01),
        Math.max(partExtent.z, 0.01),
      );
      const normalToShip = new Matrix3().getNormalMatrix(toShip);
      const weather = (original) => {
        if (
          !original.isMeshStandardMaterial ||
          (original.transparent && !original.userData.vehicleMarking) ||
          (original.emissive &&
            original.emissive.getHex() !== 0 &&
            original.emissiveIntensity > 0.05)
        )
          return original;
        const material = original.clone();
        const isPaint = !!original.userData.vehicleMarking;
        const plateFinish = !!mesh.geometry.getAttribute("shieldFinish");
        const shieldSurface = !!mesh.geometry.getAttribute("shieldSurface");
        const finishKind = isPaint ? "paint" : original.userData.aerospace?.kind;
        const closeHullWear = index === 0 && ["white", "steel", "titanium"].includes(finishKind);
        // Only close hull wear and the core ship's ochre bay plates change the shader
        // text. Every other vessel shares one program per finish.
        const programRole = closeHullWear
          ? "lead"
          : index === 5 && shieldSurface
            ? "core-bays"
            : "fleet";
        // Steel and titanium generate the same GLSL (heat, patina, grain), so they
        // share programs. Split them here if their shader text ever differs.
        const shaderFinish = finishKind === "titanium" ? "steel" : finishKind;
        if (isPaint) paintMaterials++;
        if (material.bumpMap) material.bumpScale *= 40;
        const depositStrength =
          finishKind === "foil" ? 0.025 : finishKind === "white" ? 0.13 : 0.065;
        material.name = (original.name || "hull") + "-voyage-aged";
        material.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, engineUniforms);
          shader.uniforms.voyageAge = ageUniform;
          shader.uniforms.voyageDeposit = depositUniform;
          shader.uniforms.voyageToShip = { value: toShip };
          shader.uniforms.voyageNormalToShip = { value: normalToShip };
          shader.uniforms.voyageHistory = {
            value: new Vector3(
              histories[index].impact,
              histories[index].heat,
              histories[index].deposit,
            ),
          };
          shader.uniforms.voyagePartCentre = { value: partCentre };
          shader.uniforms.voyagePartExtent = { value: partExtent };
          shader.uniforms.voyageSeed = { value: index * 37.13 + 11.7 };
          shader.uniforms.voyageReference = {
            value: ship.name === "sf-migration-ark" ? 1 : 0,
          };
          shader.vertexShader =
            "uniform mat4 voyageToShip; uniform mat3 voyageNormalToShip; varying vec3 vVoyageNormal; uniform vec3 voyagePartCentre; uniform vec3 voyagePartExtent; varying vec3 vVoyagePart; varying vec3 vVoyageHull;\n" +
            shader.vertexShader;
          shader.vertexShader = shader.vertexShader.replace(
            "#include <project_vertex>",
            `
            vVoyagePart = (transformed-voyagePartCentre)/voyagePartExtent;
            vec4 agePosition = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              agePosition = instanceMatrix * agePosition;
            #endif
            vVoyageHull = (voyageToShip * agePosition).xyz;
            vec3 ageNormal = objectNormal;
            #ifdef USE_INSTANCING
              mat3 ageInstance = mat3(instanceMatrix);
              ageNormal /= vec3(dot(ageInstance[0],ageInstance[0]),dot(ageInstance[1],ageInstance[1]),dot(ageInstance[2],ageInstance[2]));
              ageNormal = ageInstance * ageNormal;
            #endif
            vVoyageNormal = normalize(voyageNormalToShip * ageNormal);
            #include <project_vertex>
          `,
          );
          if (plateFinish) {
            shader.vertexShader =
              "attribute float shieldFinish; varying float vShieldFinish;\n" +
              (shieldSurface
                ? "attribute vec4 shieldSurface; varying vec4 vShieldSurface;\n"
                : "") +
              shader.vertexShader;
            shader.vertexShader = shader.vertexShader.replace(
              "#include <begin_vertex>",
              `#include <begin_vertex>
vShieldFinish=shieldFinish;
${shieldSurface ? "vShieldSurface = shieldSurface;" : ""}`,
            );
            shader.fragmentShader =
              "varying float vShieldFinish;\n" +
              (shieldSurface ? "varying vec4 vShieldSurface;\n" : "") +
              shader.fragmentShader;
          }
          shader.fragmentShader =
            `
            uniform float voyageAge;
            uniform float voyageDeposit;
            uniform float voyageSeed;
            uniform vec3 voyageHistory;
            varying vec3 vVoyageNormal;
            uniform float voyageReference;
            // Localised residues and heat cycling are an authored year-long voyage cue.
            // They are not a simulated temperature or a prediction of material lifetime.
            ${VOYAGE_ENGINE_FIELD}
            varying vec3 vVoyagePart;
            varying vec3 vVoyageHull;
            float voyageHash(vec3 p) {
              p = fract(p * .1031); p += dot(p, p.yzx + 33.33);
              return fract((p.x + p.y) * p.z);
            }
            float voyageNoise(vec3 p) {
              vec3 cell = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
              return mix(mix(mix(voyageHash(cell),voyageHash(cell+vec3(1,0,0)),f.x),
                mix(voyageHash(cell+vec3(0,1,0)),voyageHash(cell+vec3(1,1,0)),f.x),f.y),
                mix(mix(voyageHash(cell+vec3(0,0,1)),voyageHash(cell+vec3(1,0,1)),f.x),
                mix(voyageHash(cell+vec3(0,1,1)),voyageHash(cell+vec3(1,1,1)),f.x),f.y),f.z);
            }
          ` + shader.fragmentShader;
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <color_fragment>",
            `
            #include <color_fragment>
            vec3 ageP = vVoyageHull + vec3(voyageSeed);
            float ageBroad = voyageNoise(ageP * vec3(.033,.046,.022));
            float ageGrain = voyageNoise(ageP * .32);
            ${plateFinish ? "diffuseColor.rgb*=.97+.05*vShieldFinish;" : ""}
            // Deposit only near the engine assembly and a few exposed part edges.
            // The fixed ship-space seed survives cuts and does not mirror wear.
            vec2 engineField=voyageEngines(vVoyageHull);
            vec3 ageEdge = abs(abs(vVoyagePart)-vec3(1.0));
            float ageEdgeDistance = min(max(ageEdge.x,ageEdge.y),min(max(ageEdge.x,ageEdge.z),max(ageEdge.y,ageEdge.z)));
            float ageEdgeMask = 1.0-smoothstep(.012,.045,ageEdgeDistance);
            ${
              shieldSurface
                ? `
            float shieldBorder = min(min(vShieldSurface.x, 1.0 - vShieldSurface.x),
              min(vShieldSurface.y, 1.0 - vShieldSurface.y));
            float isTile = step(.5, vShieldSurface.w) * (1.0 - step(1.5, vShieldSurface.w));
            float isTrim = step(1.5, vShieldSurface.w) * (1.0 - step(2.5, vShieldSurface.w));
            float isLiner = step(2.5, vShieldSurface.w);
            // Dark residue collects in the seam. A narrow clean return catches
            // grazing light. Roll these details away at subpixel scale.
            vec2 shieldXY = min(vShieldSurface.xy, 1.0 - vShieldSurface.xy);
            vec2 shieldPixel = fwidth(vShieldSurface.xy);
            float shieldAA = max(.002, max(shieldPixel.x, shieldPixel.y));
            float shieldDetail = isTile * (1. - smoothstep(.035, .17, shieldAA));
            // As the pixel footprint widens, reduce darkening to avoid thick distant lines.
            float seamWidth = .014 + .42 * shieldAA;
            float seam = (1. - smoothstep(.001, seamWidth, shieldBorder))
              * shieldDetail * (.009 / seamWidth);
            float shieldContact = vShieldSurface.z * (1. - seam * .33);
            float seat = seam * (.16 + .29 * ageBroad + .12 * ageGrain);
            diffuseColor.rgb *= (.83 + .17 * shieldContact) * (1. - vec3(.88,.96,1.) * seat);
            ${
              index === 5
                ? `
            // Non-emissive ochre registration bars on both sides of each ring.
            float stripe = 1. - smoothstep(.046, .053 + shieldAA, abs(vShieldSurface.x - .20));
            stripe *= step(1.12, vShieldSurface.w) * shieldDetail;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.57,.278,.073), stripe * .92);
            `
                : ""
            }
            ${
              detail > 0
                ? `
            // Recessed corner seats become visible only in close flybys.
            float seatDist = length((shieldXY - vec2(.061, .055)) * vec2(.86, 1.));
            float fastener = (1. - smoothstep(.012, .016 + shieldAA, seatDist))
              * shieldDetail * (1. - smoothstep(.012,.044,shieldAA));
            diffuseColor.rgb *= 1. - .53 * fastener;
            `
                : ""
            }
            `
                : ""
            }
            float ageZone = max(exp(-engineField.x/46.0),ageEdgeMask*.42);
            float ageDeposit = smoothstep(.44,.73,ageBroad + (ageGrain-.5)*.18)*ageZone*voyageHistory.z*voyageDeposit;
            // Restrained, uneven discolouration; no terrestrial rust or liquid streaks.
            vec3 ageTint = mix(vec3(1.0),vec3(.40,.37,.32),ageDeposit);
            // Broken thin deposits catch on exposed panel returns. Their reflectance
            // changes before their colour does. All patterns are fixed to the hull.
            float filmPatch = smoothstep(.39,.76,ageBroad + .16*(ageGrain-.5));
            float filmFacing = smoothstep(.12,.83,normalize(vVoyageNormal).z);
            float filmCover = filmPatch * (.18 + .33*filmFacing + .49*ageEdgeMask) * voyageDeposit;
            diffuseColor.rgb *= vec3(1.) - filmCover * vec3(.022,.029,.034);
            // Sparse projected pits: forward-facing shield surfaces receive more exposure.
            // The direction is authored (+Z travel), not a meteoroid flux prediction.
            vec3 ageN=normalize(vVoyageNormal),ageAbsN=abs(ageN);
            vec2 agePlane=ageAbsN.z>=max(ageAbsN.x,ageAbsN.y)?ageP.xy:
              (ageAbsN.y>=ageAbsN.x?ageP.xz:ageP.yz);
            vec2 ageGrid=agePlane/19.0;
            vec3 ageCell=vec3(floor(ageGrid),floor(dot(vVoyageHull,ageN)/80.0));
            vec3 ageOffset=vec3(voyageHash(ageCell),voyageHash(ageCell+19.2),voyageHash(ageCell+43.8));
            float ageFacing=pow(max(ageN.z,0.0),2.0);
            float ageExposure=(.002+.018*ageFacing)*voyageHistory.x*voyageAge;
            float ageRadius=length(fract(ageGrid)-(.2+.6*ageOffset.xy));
            float ageSize=.028+.024*ageOffset.x;
            float ageWidth=max(fwidth(ageRadius)*1.1,.003);
            float ageHit=step(1.0-ageExposure,ageOffset.z);
            float agePit=(1.0-smoothstep(ageSize-ageWidth,ageSize+ageWidth,ageRadius))*ageHit;
            float ageRim=(1.0-smoothstep(.004,.004+ageWidth,abs(ageRadius-ageSize-.009)))*ageHit;
            diffuseColor.rgb *= mix(vec3(1.0),ageTint,${depositStrength.toFixed(3)}) * (1.0-agePit*.28);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.35,ageRim*.11);
            float engineResidue=exp(-engineField.x/42.0)*smoothstep(.30,.73,ageBroad+ageGrain*.12)*voyageHistory.z*voyageDeposit;
            float engineHeat=engineField.y*(.55+.45*ageBroad);
            // Deposits remain strongest around the nozzle assembly, with no long dirt streaks.
            diffuseColor.rgb*=mix(vec3(1.0),vec3(.45,.41,.37),engineResidue*.23);
            float heatStain=exp(-engineField.x/32.0)*(.35+.65*ageBroad)*voyageHistory.y*voyageAge*${finishKind === "steel" || finishKind === "titanium" || finishKind === "thermal" ? "0.24" : "0.035"};
            vec3 thermalTint=mix(vec3(.72,.79,.86),vec3(1.10,.83,.61),smoothstep(.22,.76,ageBroad));
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*thermalTint,heatStain);
            ${
              finishKind === "steel" || finishKind === "titanium"
                ? `
            // Temper colour follows distance to the closest actual bell lip.
            // Light from active engines remains independent of this baked wear.
            float patina = (1. - smoothstep(1., 21., engineField.x)) * voyageAge;
            vec3 oxide = mix(vec3(.59,.62,.72), vec3(1.04,.67,.41),
              smoothstep(.19,.71,patina + .25*(ageBroad-.5)));
            diffuseColor.rgb *= mix(vec3(1.), oxide, patina * (.61 + .28 * ageGrain));
            `
                : ""
            }
            // Rare paint chips: broken edges and a few impact rims, never a full flaking coat.
            float ageChip = smoothstep(.72,.88,ageGrain)*step(.86,ageOffset.x)*ageEdgeMask;
            ageChip = max(ageChip,ageRim*step(.96,ageOffset.x)*.65);
            ageChip*=${finishKind === "white" ? "1.0" : "0.0"};
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.39,.40,.39),ageChip*.78);
            ${
              closeHullWear
                ? `
            // Fixed hull-space wear: small handling scratches, local deposits and
            // shallow nicks. Pixel footprints soften unresolved details on phones.
            vec3 wearNormal = abs(normalize(vVoyageNormal));
            vec2 wearPlane = wearNormal.y >= max(wearNormal.x, wearNormal.z) ? vVoyageHull.xz
              : (wearNormal.x >= wearNormal.z ? vVoyageHull.yz : vVoyageHull.xy);
            vec2 wearGrid = wearPlane / vec2(18.0, 23.0);
            vec3 wearCell = vec3(floor(wearGrid), voyageSeed + 71.0);
            float wearSeed = voyageHash(wearCell);
            // Handling marks accumulate near fittings and propulsion. Tile faces stay quiet.
            float wearExposure = max(exp(-engineField.x / 38.0), ${shieldSurface ? "max(seam * .62, isTrim)" : "mix(.18, .84, ageEdgeMask)"});
            wearExposure = mix(.08, 1.0, wearExposure);
            float wearAngle = (voyageHash(wearCell + 13.7) - .5) * 2.2;
            vec2 wearCentre = .3 + .4 * vec2(voyageHash(wearCell + 7.2), voyageHash(wearCell + 29.1));
            vec2 wearLocal = (fract(wearGrid) - wearCentre) * vec2(18.0, 23.0);
            vec2 wearDirection = vec2(cos(wearAngle), sin(wearAngle));
            float wearAlong = dot(wearLocal, wearDirection);
            float wearAcross = dot(wearLocal, vec2(-wearDirection.y, wearDirection.x));
            float wearLength = mix(1.3, 3.8, voyageHash(wearCell + 42.8));
            float wearDistance = length(vec2(max(abs(wearAlong) - wearLength, 0.0), wearAcross));
            float wearPixel = max(length(fwidth(wearPlane)), .001);
            float wearVisibility = 1.0 - smoothstep(.3, 1.8, wearPixel);
            float wearWidth = mix(.08, .18, voyageHash(wearCell + 58.6));
            float wearScratch = (1.0 - smoothstep(wearWidth, wearWidth + wearPixel, wearDistance))
              * step(.88, wearSeed) * wearVisibility * wearExposure;
            float wearRadius = mix(.16, .45, voyageHash(wearCell + 93.1));
            float wearPit = (1.0 - smoothstep(wearRadius, wearRadius + wearPixel, length(wearLocal)))
              * step(wearSeed, .035) * wearVisibility * wearExposure;
            float wearPatch = voyageNoise(ageP * vec3(.072, .091, .041) + vec3(18.3));
            float wearResidue = smoothstep(.52, .76, wearPatch)
              * smoothstep(.38, .64, ageBroad) * wearExposure;
            diffuseColor.rgb *= mix(vec3(1.0), vec3(.59, .56, .51), wearResidue * .18);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.43, .45, .46), wearScratch * .17);
            diffuseColor.rgb *= 1.0 - wearPit * .14;
            `
                : ""
            }

            // Two flush service patches use the same hull-space register on
            // coatings and printed IDs. A maintained area accumulates less residue.
            vec2 repairUV=vec2(vVoyageHull.z+300.0,abs(vVoyageHull.x)-86.0);
            float repair=step(abs(repairUV.x),14.0)*step(abs(vVoyageHull.y-28.0),.7)*step(abs(repairUV.y),10.0);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.055,repair*voyageAge);
            ${
              isPaint
                ? `float paintLoss=clamp(agePit*.78+engineResidue*.16+ageDeposit*.12,0.0,.88);
            diffuseColor.a*=1.0-paintLoss*voyageAge;
            diffuseColor.rgb*=1.0-ageDeposit*.08*voyageAge;`
                : ""
            }

            ${detail > 0 ? "diffuseColor.rgb *= .994+.009*ageGrain;" : ""}
            ${detail > 1 ? "diffuseColor.rgb *= .9965+.005*voyageNoise(ageP*1.3);" : ""}
          `,
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <roughnessmap_fragment>",
            `
            #include <roughnessmap_fragment>
            ${plateFinish ? "roughnessFactor=clamp(roughnessFactor+(vShieldFinish-.5)*.24,.48,.94);" : ""}
            ${
              plateFinish
                ? `
            // Rolled sheet stock catches grazing light along the manufacturing direction.
            // Average the grain away as the projected panel gets smaller.
            float stockPhase = vVoyageHull.z * .36 + vShieldFinish * 21.0;
            float stockFilter = 1.0-smoothstep(.35,2.3,fwidth(stockPhase));
            float rollCut = .60*sin(stockPhase+3.9*ageBroad)+.40*sin(stockPhase*2.31+.7*ageGrain);
            roughnessFactor = clamp(roughnessFactor + .065*rollCut*stockFilter, .28,.97);
            `
                : ""
            }
            // Ceramic skins retain a diffuse grain while tracked alloy picks up
            // a finer change in the width of its highlights.
            roughnessFactor = clamp(roughnessFactor + filmCover*.054
              + (ageGrain-.5)*${finishKind === "white" ? ".067" : finishKind === "steel" || finishKind === "titanium" ? ".095" : ".032"}, .14, 1.);
            roughnessFactor = min(1.0, roughnessFactor + ageDeposit*.055 + agePit*.09 + engineResidue*.085 - ageChip*.17);
            ${finishKind === "steel" || finishKind === "titanium" ? "roughnessFactor = min(1., roughnessFactor + .12 * patina);" : ""}
            ${closeHullWear ? "roughnessFactor = clamp(roughnessFactor + wearResidue*.09 + wearPit*.05 - wearScratch*.12, .22, .96);" : ""}
            ${
              shieldSurface
                ? `
            roughnessFactor = clamp(roughnessFactor + seat * .23 - .065 * shieldDetail, .34, .98);
            roughnessFactor = mix(roughnessFactor, .37 + .06 * vShieldFinish, isTrim);
            roughnessFactor = mix(roughnessFactor, .91, isLiner);
            `
                : ""
            }
          `,
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <emissivemap_fragment>",
            `
            #include <emissivemap_fragment>
            totalEmissiveRadiance+=vec3(.016,.022,.029)*exp(-engineField.x/24.0)*${isPaint ? "0.0" : "1.0"};
            // A restrained amber-red hot lip; exhaust retains its authored blue-white palette.
            totalEmissiveRadiance+=mix(vec3(.045,.003,.0003),vec3(.13,.023,.002),engineHeat*engineHeat)*engineHeat*${finishKind === "steel" || finishKind === "titanium" || finishKind === "thermal" ? "1.0" : "0.0"};
          `,
          );
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <metalnessmap_fragment>",
            `
            #include <metalnessmap_fragment>
            metalnessFactor = mix(metalnessFactor*(1.0-ageDeposit*.075-engineResidue*.1),.72,ageChip);
            ${closeHullWear ? "metalnessFactor = mix(metalnessFactor * (1.0 - wearResidue*.12), .65, wearScratch*.22);" : ""}
            ${shieldSurface ? "metalnessFactor = mix(metalnessFactor, .74, isTrim) * (1.0 - isLiner);" : ""}
          `,
          );
          if (shieldSurface) {
            shader.fragmentShader = shader.fragmentShader
              .replace(
                "#include <lights_physical_fragment>",
                `#include <lights_physical_fragment>
                      material.specularColor *= 1.0 + isTile * (.22 * (vShieldFinish - .5));
                      material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
          `,
              )
              .replace(
                "#include <aomap_fragment>",
                `#include <aomap_fragment>
                      reflectedLight.indirectDiffuse *= shieldContact;
                      reflectedLight.indirectSpecular *= mix(shieldContact * shieldContact, shieldContact, isTrim);
          `,
              );
          }
          if (closeHullWear && detail > 0) {
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <normal_fragment_maps>",
              `#include <normal_fragment_maps>
            // Shallow relief affects highlights without changing the hull silhouette.
            float wearHeight = -.045 * wearPit - .012 * wearScratch;
            vec3 wearDx = dFdx(-vViewPosition), wearDy = dFdy(-vViewPosition);
            vec3 wearCrossX = cross(wearDy, normal), wearCrossY = cross(normal, wearDx);
            float wearDet = dot(wearDx, wearCrossX);
            vec3 wearGradient = dFdx(wearHeight) * wearCrossX + dFdy(wearHeight) * wearCrossY;
            if (abs(wearDet) > 0.000001) {
              vec3 wearRelief = normalize(abs(wearDet) * normal - sign(wearDet) * wearGradient);
              normal = normalize(mix(normal, wearRelief, .2));
            }
              `,
            );
          }
        };
        if (tier2 === "low") {
          const detailed = material.onBeforeCompile;
          material.onBeforeCompile = (shader) => {
            detailed(shader);
            shader.fragmentShader = shader.fragmentShader.replace(
              "float ageGrain = voyageNoise(ageP * .32);",
              "float ageGrain = ageBroad;",
            );
            const start2 = shader.fragmentShader.indexOf("vec3 ageN=normalize(vVoyageNormal)");
            const end = shader.fragmentShader.indexOf(
              "diffuseColor.rgb *= mix(vec3(1.0),ageTint",
              start2,
            );
            if (start2 >= 0 && end > start2)
              shader.fragmentShader =
                shader.fragmentShader.slice(0, start2) +
                "float agePit=0.0,ageRim=0.0;vec3 ageOffset=vec3(.5);\n" +
                shader.fragmentShader.slice(end);
          };
        }
        material.customProgramCacheKey = () =>
          "voyage-ageing-v19-shared-" +
          programRole +
          "-" +
          detail +
          "-" +
          shaderFinish +
          "-" +
          plateFinish +
          "-" +
          shieldSurface;
        treated++;
        return material;
      };
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(weather)
        : weather(mesh.material);
    });
  });
  return {
    update(phase2, seconds2) {
      ageState = voyageAge(phase2, seconds2, ageState);
      ageUniform.value = ageState.exposure;
      depositUniform.value = ageState.deposit;
    },
    snapshot: () => ({ ...ageState, paintMaterials }),
    vessels: fleet2.length,
    materials: treated,
    detail,
    contaminationStrength: 0.13,
    wearDistribution: "forward-impacts / joint-residue / local-thermal-cycling",
    histories,
    impactCellProbability: { side: 2e-3, forward: 0.02 },
    voyageAge: "approximately-one-year",
    localEngineHeat: true,
    model: "authored-deposition-impact-and-thermal-masks",
  };
}

// works/shared/context-recovery.js
function installContextRecovery(renderer2, pause2) {
  let lost = false,
    reloading = false;
  const error2 = document.getElementById("error");
  const reload = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };
  renderer2.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    pause2();
    error2.hidden = false;
    error2.setAttribute("role", "status");
    const message = document.createElement("p");
    message.textContent =
      "\uD654\uBA74 \uC5F0\uACB0\uC744 \uBCF5\uAD6C\uD558\uACE0 \uC788\uC2B5\uB2C8\uB2E4. \uC7A0\uC2DC\uB9CC \uAE30\uB2E4\uB824 \uC8FC\uC138\uC694.";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "새로고침";
    retry.style.cssText = "min-height:44px;padding:10px 18px;border:1px solid currentColor";
    retry.addEventListener("click", reload);
    error2.replaceChildren(message, retry);
  });
  renderer2.domElement.addEventListener("webglcontextrestored", () => {
    if (lost) reload();
  });
  return {
    get lost() {
      return lost || renderer2.getContext().isContextLost();
    },
  };
}

// works/first_dawn/../shared/q4-mobility.js
// TR-Q4 driving on its landing legs: one wheel unit per foot, lowered beside the pad.
function createQ4Mobility(units, hull, rig, sink = 0) {
  const drive = units.drive(hull),
    { wheelRadius, reach } = drive;
  const feet = rig.landingSnapshot().map((leg) => leg.target);
  const wheels = feet.map(([x, , z]) => new Vector3(x + Math.sign(x) * reach, 0, z));
  const heights = feet.map((foot) => foot[1]),
    normals = feet.map(() => new Vector3(0, 1, 0)),
    up = new Vector3(0, 1, 0);
  const angles = new Float64Array(4),
    rolls = new Float64Array(4);
  const contactPoints = drive.tread,
    contactWork = new Float64Array(contactPoints.length * 4);
  function contactHeight(ground, wx, wz, steer, roll) {
    const sx = (ground(wx + 0.3, wz) - ground(wx - 0.3, wz)) / 0.6;
    const sz = (ground(wx, wz + 0.3) - ground(wx, wz - 0.3)) / 0.6;
    const cs = Math.cos(steer),
      sn = Math.sin(steer),
      cr = Math.cos(roll),
      sr = Math.sin(roll);
    let highest = -Infinity,
      contact = -Infinity,
      next = 0;
    for (const p of contactPoints) {
      const y = p.y * cr - p.z * sr;
      if (y > -0.39) continue;
      const z = p.z * cr + p.y * sr,
        dx = cs * p.x + sn * z,
        dz = cs * z - sn * p.x;
      const projection = sx * dx + sz * dz - y;
      highest = Math.max(highest, projection);
      contactWork[next++] = projection;
      contactWork[next++] = dx;
      contactWork[next++] = dz;
      contactWork[next++] = y;
    }
    for (let i = 0; i < next; i += 4)
      if (contactWork[i] >= highest - 0.045)
        contact = Math.max(
          contact,
          ground(wx + contactWork[i + 1], wz + contactWork[i + 2]) - contactWork[i + 3],
        );
    return contact;
  }
  let lastDeployment, lastDistance, lastSteer, lastRevision, lastGrounded;
  const ease = (x, a, b) => MathUtils.smoothstep(x, a, b);
  function pose(
    deployment = 0,
    signedDistance = 0,
    localGroundAt = null,
    steerAngle = 0,
    wheelTravel = null,
  ) {
    const f = MathUtils.clamp(deployment, 0, 1);
    const lowering = ease(f, 0, 0.52),
      lifting = ease(f, 0.52, 1);
    const grounded = Boolean(localGroundAt);
    const steer = steerAngle * f;
    // Each stance height matters even if a chapter is restored directly on a slope.
    let changed =
      f !== lastDeployment ||
      signedDistance !== lastDistance ||
      steer !== lastSteer ||
      lastRevision !== rig.legRevision ||
      grounded !== lastGrounded;
    const nativeFeet = !grounded && changed ? rig.landingSnapshot?.() : null;
    if (!grounded && !changed) return;
    for (let i = 0; i < 4; i++) {
      const [x, restY, z] = feet[i],
        side = Math.sign(x),
        wx = x + side * 1.13;
      const angle = (wheelTravel?.angles[i] ?? steerAngle) * f;
      const roll = -(wheelTravel?.distances[i] ?? signedDistance) / wheelRadius;
      if (angles[i] !== angle || rolls[i] !== roll) changed = true;
      angles[i] = angle;
      rolls[i] = roll;
      let ankle, wheelY;
      const normal = normals[i];
      if (grounded) {
        const slopeX = (localGroundAt(x + 0.28, z) - localGroundAt(x - 0.28, z)) / 0.56;
        const slopeZ = (localGroundAt(x, z + 0.28) - localGroundAt(x, z - 0.28)) / 0.56;
        const invLength = 1 / Math.hypot(slopeX, 1, slopeZ);
        const nx = -slopeX * invLength,
          ny = invLength,
          nz = -slopeZ * invLength;
        if (Math.abs(normal.x - nx) + Math.abs(normal.z - nz) > 1e-6) changed = true;
        normal.set(nx, ny, nz);
        // The pads leave the pits they have pressed, and press new ones where it stops.
        ankle = localGroundAt(x, z) + 0.16 / ny - sink + (0.6 + sink) * lifting;
        const contactY =
          lowering > 0
            ? contactHeight(localGroundAt, wx, z, angle, roll)
            : localGroundAt(wx, z) + wheelRadius;
        wheelY = MathUtils.lerp(Math.max(ankle + 1.26, contactY + 0.38), contactY, lowering);
      } else {
        ankle = nativeFeet?.[i]?.foot?.[1] ?? restY;
        wheelY = ankle + 1.26;
        normal.copy(up);
      }
      if (Math.abs(heights[i] - ankle) > 1e-6 || Math.abs(wheels[i].y - wheelY) > 1e-6)
        changed = true;
      heights[i] = ankle;
      wheels[i].set(wx, wheelY, z);
    }
    if (!changed) return;
    if (grounded) rig.setMobileFeet(heights, normals);
    for (let i = 0; i < 4; i++) {
      const [x, , z] = feet[i];
      drive.place(i, x, z, heights[i], wheels[i].y, angles[i], rolls[i]);
    }
    lastDeployment = f;
    lastDistance = signedDistance;
    lastSteer = steer;
    lastGrounded = grounded;
    lastRevision = rig.legRevision;
  }
  pose();
  return { pose, wheelRadius, wheels };
}

// works/first_dawn/habitat/maintenance.js
const { MAINTENANCE_SHOT, createHabitatMaintenance } = (() => {
  // Seconds after H-01 starts its descent. The exterior hatch is fully open at 24.
  const MAINTENANCE_SHOT = {
    begin: 25,
    cut: 27.5,
    parked: 40,
    coupled: 47,
    end: 53,
    departure: 61,
  };

  // The crew brings two service vehicles. Both reverse up to the western wall of
  // the installed HAB-01 on parallel lanes: TR-W01 to the southern service port,
  // TR-W02 to the northern one, clear of the process main that leaves the hull. TR-Q4 stands
  // parked behind the northern lane, so TR-W02 came round it in a bend and the last run is short.
  // This inspection takes place after Q4 has connected and tested the unmanned plant.
  const SERVICE_CREWS = [
    {
      vehicle: "TR-W01",
      port: "HAB-01",
      lane: -5,
      bend: 0,
      depart: 29,
      deploy: MAINTENANCE_SHOT.parked + 0.7,
    },
    {
      vehicle: "TR-W02",
      port: "HAB-01-north",
      lane: 0,
      bend: 0.35, // radians, on a radius of 6 m
      depart: 29.6,
      deploy: MAINTENANCE_SHOT.parked + 1.2,
    },
  ];

  function createServiceRig(units, habitat, heightAt, crew, tier) {
    const home = habitat.installationParts.payloads[0].target;
    const rig = units.serviceVehicle({ id: crew.vehicle });
    const vehicle = rig.group;
    const apron = new Group();
    apron.name = `${crew.port}-crew-service-apron`;
    apron.add(vehicle);
    habitat.group.add(apron);
    const hubs = rig.wheels.map((wheel) => wheel.position.clone());
    const run = 4.5,
      dockX = home.x - 7.25,
      laneZ = home.z + crew.lane;
    const ground = new Float64Array(hubs.length);
    const point = new Vector3();
    let lastDistance = -1,
      deployment = 0;
    function travel(distance) {
      if (distance === lastDistance) return;
      lastDistance = distance;
      const x = dockX - run + distance;
      // At this heading local +Z runs east, local +X runs north. Fit the two
      // axles and both shoulders to the actual rendered terrain, at every tier.
      for (const [i, hub] of hubs.entries()) ground[i] = heightAt(x + hub.z, laneZ - hub.x);
      const [frontLeft, frontRight, rearLeft, rearRight] = ground;
      const pitch = -Math.atan(
        (rearLeft + rearRight - frontLeft - frontRight) / (2 * (hubs[2].z - hubs[0].z)),
      );
      const roll = Math.atan(
        (frontRight + rearRight - frontLeft - rearLeft) / (2 * (hubs[1].x - hubs[0].x)),
      );
      vehicle.position.set(x, (frontLeft + frontRight + rearLeft + rearRight) / 4, laneZ);
      vehicle.rotation.set(pitch, Math.PI / 2, roll, "YXZ");
      const vertical = Math.cos(pitch) * Math.cos(roll);
      for (let i = 0; i < hubs.length; i++) {
        point
          .set(hubs[i].x, 0, hubs[i].z)
          .applyQuaternion(vehicle.quaternion)
          .add(vehicle.position);
        const residual = heightAt(point.x, point.z) - point.y;
        rig.wheels[i].position.y = hubs[i].y + residual / vertical;
      }
    }

    // Size the replaceable coupling to the parked tool. The wall fitting stays
    // fixed in the settlement throughout travel and across pauses and seeks.
    travel(run);
    rig.pose(1, -run);
    const contact = rig.toolTip.getWorldPosition(new Vector3());
    const wallX = home.x - 3.32;
    const neckLength = wallX - contact.x;
    const steel = new MeshStandardMaterial({ color: 0x778080, roughness: 0.69, metalness: 0.46 });
    const seal = new MeshStandardMaterial({ color: 0x3e4748, roughness: 0.81, metalness: 0.22 });
    const flange = new Mesh(new BoxGeometry(0.42, 0.46, 0.5), seal);
    flange.position.set(wallX, contact.y, contact.z);
    apron.add(flange);
    // HAB-01 sits on levelled footings. A vertical service drop joins its
    // curved hull even where the wheel-contact terrain is below the floor.
    const upperY = Math.max(contact.y, home.y - 1.65);
    if (upperY - contact.y > 0.05) {
      const drop = new Mesh(new CylinderGeometry(0.12, 0.12, upperY - contact.y, 12), steel);
      drop.name = `${crew.port}-service-drop`;
      drop.position.set(wallX, (upperY + contact.y) / 2, contact.z);
      apron.add(drop);
    }
    const pipe = new Mesh(new CylinderGeometry(0.103, 0.103, neckLength, 12), steel);
    pipe.name = `${crew.port}-exterior-service-fitting`;
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set((contact.x + wallX) / 2, contact.y, contact.z);
    apron.add(pipe);
    const collar = new Mesh(new CylinderGeometry(0.155, 0.155, 0.11, 12), seal);
    collar.rotation.z = Math.PI / 2;
    collar.position.copy(contact);
    collar.position.x += 0.13;
    apron.add(collar);
    apron.visible = false;

    // Both vehicles come from the ferry before the shot begins, so their tracks already lie
    // behind them, and lengthen as they back up to the wall. 3 t assumed on four wheels.
    const trackClock = { value: Infinity };
    const site = createTrackSite(tier, heightAt);
    if (site) {
      const strips = site.strips(`${crew.vehicle}-tracks`, 0.4, trackClock, 3);
      const lanes = hubs.map(() =>
        strips.openLane(site.spec(3e3, 4, 0.308, rig.wheelRadius, tier === "low" ? 14 : 20)),
      );
      const lay = (distance, time, amount) => {
        // Before the shot: a bend up to the lane, and a straight line before that.
        const back = Math.max(-distance, 0),
          turn = Math.min(back / 6, crew.bend),
          straight = back - 6 * turn,
          sin = Math.sin(turn),
          cos = Math.cos(turn),
          x = dockX - run + Math.max(distance, 0) - 6 * sin - straight * cos,
          z = laneZ - 6 * (1 - cos) - straight * sin;
        hubs.forEach((hub, i) =>
          lanes[i].press(
            x + hub.z * cos + hub.x * sin,
            z + hub.z * sin - hub.x * cos,
            time,
            -Math.PI / 2 - turn,
            amount,
          ),
        );
      };
      for (let back = 14; back > 0; back -= 0.25) lay(-back, 0, Math.min(1, (14 - back) / 6));
      for (let time = crew.depart; time <= MAINTENANCE_SHOT.parked; time += 0.05)
        lay(run * MathUtils.smootherstep(time, crew.depart, MAINTENANCE_SHOT.parked), time, 1);
      apron.add(strips.bake());
    }

    function update(time) {
      trackClock.value = time ?? 0;
      apron.visible = time !== null && time >= MAINTENANCE_SHOT.begin;
      if (!apron.visible) return;
      const move = MathUtils.smootherstep(time, crew.depart, MAINTENANCE_SHOT.parked);
      deployment = MathUtils.smootherstep(time, crew.deploy, MAINTENANCE_SHOT.coupled);
      const distance = move * run;
      travel(distance);
      rig.pose(deployment, -distance);
    }
    return {
      update,
      get position() {
        return vehicle.position;
      },
      snapshot() {
        if (!apron.visible) return null;
        return {
          vehicle: crew.vehicle,
          port: crew.port,
          position: vehicle.position.toArray(),
          travel: lastDistance,
          deployment,
          toolGap: rig.toolTip.getWorldPosition(point).distanceTo(contact),
        };
      },
    };
  }

  function createHabitatMaintenance(units, habitat, heightAt, tier) {
    const rigs = SERVICE_CREWS.map((crew) =>
      createServiceRig(units, habitat, heightAt, crew, tier),
    );
    let lastTime = null;
    function update(time) {
      if (time !== null) time = Math.min(time, MAINTENANCE_SHOT.coupled);
      if (time === lastTime) return;
      lastTime = time;
      for (const rig of rigs) rig.update(time);
    }
    return {
      update,
      // The inspection shot stays on TR-W01; TR-W02 works in the same frame beyond it.
      get position() {
        return rigs[0].position;
      },
      snapshot() {
        const crews = rigs.map((rig) => rig.snapshot());
        return crews[0] && { ...crews[0], crews };
      },
    };
  }
  return { MAINTENANCE_SHOT, createHabitatMaintenance };
})();

// works/first_dawn/mobile-surveyor.js
const { createQ4ServiceRun } = (() => {
  // Each steerable wheel follows its own offset curve. A stationary lookup
  // table preserves mileage and steering on a direct seek as well as during playback.
  function createWheelTracks(lane, wheels, heightAt) {
    const steps = Math.ceil(lane.getLength() / 0.32);
    const point = new Vector3(),
      tangent = new Vector3();
    const paths = wheels.map(() => new Float64Array((steps + 1) * 3));
    const mileage = wheels.map(() => new Float64Array(steps + 1));
    const headings = new Float64Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      lane.getPointAt(u, point);
      lane.getTangentAt(u, tangent);
      const yaw = Math.atan2(-tangent.x, -tangent.z);
      headings[i] = yaw;
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      for (let w = 0; w < wheels.length; w++) {
        const wheel = wheels[w],
          path = paths[w],
          j = 3 * i;
        const x = point.x + wheel.x * cos + wheel.z * sin;
        const z = point.z - wheel.x * sin + wheel.z * cos;
        path[j] = x;
        path[j + 1] = heightAt(x, z);
        path[j + 2] = z;
        if (i)
          mileage[w][i] =
            mileage[w][i - 1] +
            Math.hypot(x - path[j - 3], path[j + 1] - path[j - 2], z - path[j - 1]);
      }
    }
    const steering = paths.map((path) => {
      const angles = new Float64Array(steps + 1);
      for (let i = 0; i <= steps; i++) {
        const j = 3 * Math.max(0, i - 1),
          k = 3 * Math.min(steps, i + 1);
        const dx = path[k] - path[j],
          dz = path[k + 2] - path[j + 2];
        const yaw = headings[i],
          sin = Math.sin(yaw),
          cos = Math.cos(yaw);
        angles[i] = Math.atan2(-dx * cos + dz * sin, -dx * sin - dz * cos);
      }
      return angles;
    });
    const motion = {
      angles: new Float64Array(wheels.length),
      distances: new Float64Array(wheels.length),
    };
    return (u) => {
      const t = u * steps,
        i = Math.min(steps - 1, Math.floor(t)),
        f = t - i;
      for (let w = 0; w < wheels.length; w++) {
        motion.angles[w] = MathUtils.lerp(steering[w][i], steering[w][i + 1], f);
        motion.distances[w] = MathUtils.lerp(mileage[w][i], mileage[w][i + 1], f);
      }
      return motion;
    };
  }

  // The process-line coupling of REC-01 on the axis of TR-Q4's arm. The arm comes to rest
  // reaching 29 degrees down, so the fitting leans by the same angle out of the upright wall and
  // the two faces meet square. Along the axis, z = 0 at the socket face, z rising into the wall.
  // The collar waits 30 cm back while the arm swings in, then slides out over the locating pins.
  const COUPLING = { travel: 0.3, from: 7.5, to: 9 };
  function createArmCoupling(tier, lean, wall) {
    const around = { low: 14, mid: 20, high: 28 }[tier];
    // Every step of the outline keeps its own normals, so edges stay crisp.
    const turned = (outline, material) => {
      const position = [],
        normal = [],
        index = [];
      for (let i = 1; i < outline.length; i++) {
        const strip = new LatheGeometry(
          [outline[i - 1], outline[i]].map(([x, y]) => new Vector2(x, y)),
          around,
        );
        strip.rotateX(Math.PI / 2);
        const base = position.length / 3;
        position.push(...strip.attributes.position.array);
        normal.push(...strip.attributes.normal.array);
        for (const k of strip.index.array) index.push(base + k);
        strip.dispose();
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
      geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
      geometry.setIndex(index);
      return dress(new Mesh(geometry, material));
    };
    const dress = (mesh) => {
      mesh.castShadow = tier !== "low";
      mesh.receiveShadow = true;
      return mesh;
    };
    // Pale and matt: this wall stands in shade, where bare metal would read as black.
    const pale = new MeshStandardMaterial({ color: 0xc3c4bd, metalness: 0.12, roughness: 0.62 });
    const steel = new MeshStandardMaterial({ color: 0x8b9292, metalness: 0.3, roughness: 0.6 });
    const dark = new MeshStandardMaterial({ color: 0x15181a, metalness: 0.2, roughness: 0.85 });
    const group = new Group();
    group.name = "recovery-north-service-coupling";
    const axis = new Group();
    axis.rotation.x = lean;
    group.add(axis);
    // Fixed: a boss leaning out of the wall, its flange and the guide sleeve.
    const reach = wall / Math.cos(lean);
    axis.add(
      turned(
        [
          [0, 0.66],
          [0.17, 0.66],
          [0.19, 0.68],
          [0.19, 0.82],
          [0.27, 0.82],
          [0.3, 0.85],
          [0.3, reach + 0.3],
        ],
        pale,
      ),
    );
    const plate = dress(new Mesh(new BoxGeometry(0.8, 0.9, 0.07), steel));
    plate.position.set(0, -reach * Math.sin(lean), wall - 0.02);
    group.add(plate);
    // Sliding: the collar that takes the pins, on its tube. It rests against the front of the arm.
    const collar = new Group();
    collar.name = "recovery-north-service-collar";
    collar.add(
      turned(
        [
          [0.125, 0],
          [0.125, -0.033],
          [0.225, -0.033],
          [0.25, -0.008],
          [0.25, 0.25],
          [0.2, 0.3],
          [0.125, 0.33],
          [0.125, 0.8],
        ],
        pale,
      ),
      turned(
        [
          [0, 0],
          [0.125, 0],
        ],
        dark,
      ),
    );
    for (const x of [-0.17, 0.17]) {
      const bore = new Mesh(new CylinderGeometry(0.042, 0.042, 0.004, 12), dark);
      bore.rotation.x = Math.PI / 2;
      bore.position.set(x, 0, -0.034);
      collar.add(bore);
    }
    axis.add(collar);
    return { group, slide: (seated) => (collar.position.z = COUPLING.travel * (1 - seated)) };
  }

  // After the recovery module has been unloaded and the heavy carrier has cleared
  // its north face, the surveyor takes the outer lane around the parked TR-Q1.
  function createQ4ServiceRun(probe, recovery, heightAt, start, tier, pads = null) {
    const home = recovery.home,
      finalZ = home.z - 10;
    // A broad turn keeps the centre of rotation outside every wheel and gets
    // the hull clear of its landing apron before it swings towards the module.
    const radius = 18;
    const turn = Array.from({ length: 13 }, (_, i) => {
      const a = (i * Math.PI) / 12;
      return [probe.x + radius * (1 - Math.cos(a)), probe.z - 5 - radius * Math.sin(a)];
    });
    const lane = new CatmullRomCurve3(
      [
        [probe.x, probe.z],
        ...turn,
        [probe.x + 2 * radius, 3171],
        [probe.x + 2 * radius - 1, 3183],
        [-1334, 3197],
        [-1353, 3212],
        [-1380, 3227],
        [-1404, 3241],
        [-1419, 3255],
        [-1427, 3268],
        [home.x, 3277],
        [home.x, finalZ],
      ].map(([x, z]) => new Vector3(x, 0, z)),
    );
    lane.arcLengthDivisions = 720;
    const length = lane.getLength(),
      depart = start + 5,
      stop = depart + 56;
    const point = new Vector3(),
      ahead = new Vector3(),
      tip = new Vector3();
    let wheelMotion;
    const face = new Vector3(),
      reach = new Vector3();
    let unit = null,
      socket = null,
      coupling = null,
      lastTime,
      yaw = 0;
    let distance = 0,
      wheelsDown = 0,
      sin = 0,
      cos = 1;
    const localGround = (lx, lz) =>
      heightAt(unit.position.x + lx * cos + lz * sin, unit.position.z - lx * sin + lz * cos) -
      unit.position.y;
    // It drives off at the height it landed at and arrives at the height its new place asks for.
    const lifts = [0, 1].map((u) => {
      const { x, z } = lane.getPointAt(u, point),
        heading = lane.getTangentAt(u, ahead);
      return (
        standingHeight(heightAt, SURVEY_DESCENT_OUTLETS, x, z, Math.atan2(-heading.x, -heading.z)) -
        heightAt(x, z)
      );
    });
    function spot(u) {
      lane.getPointAt(u, point);
      lane.getTangentAt(u, ahead);
      yaw = Math.atan2(-ahead.x, -ahead.z);
      sin = Math.sin(yaw);
      cos = Math.cos(yaw);
      unit.position.set(
        point.x,
        heightAt(point.x, point.z) + MathUtils.lerp(lifts[0], lifts[1], u),
        point.z,
      );
      unit.rotation.set(0, yaw, 0);
    }
    function prepareSocket() {
      // A replaceable process-line coupling on the opposite face from the mobile
      // cart's electrical inlet.
      socket = probe.bay.contact;
      spot(1);
      probe.bay.pose(1, 1);
      // The socket face, not the decorative pair of longer locating pins.
      socket.getWorldPosition(face);
      // The arm decides the angle: the fitting on the upright wall (3 m north of the centre) leans to it.
      socket.getWorldDirection(reach);
      coupling = createArmCoupling(
        tier,
        Math.atan2(Math.abs(reach.y), Math.abs(reach.z)),
        home.z - 3 - face.z,
      );
      coupling.group.position.copy(face).sub(home);
      recovery.group.add(coupling.group);
    }
    // TR-Q4 on its four drive wheels, 18 t assumed. The lanes follow the offset curve of each wheel.
    const trackClock = { value: 0 };
    let tracks = null;
    function layTracks() {
      const site = createTrackSite(tier, heightAt);
      if (!site) return;
      const strips = site.strips("survey-carrier-tracks", 0.7, trackClock, 2);
      const lanes = probe.mobility.wheels.map(() =>
        strips.openLane(site.spec(18e3, 4, 0.45, 0.703, tier === "low" ? 12 : 18)),
      );
      for (let time = depart; time <= stop; time += 0.1) {
        spot(MathUtils.smootherstep(time, depart, stop));
        probe.mobility.wheels.forEach((wheel, i) =>
          lanes[i].press(
            unit.position.x + wheel.x * cos + wheel.z * sin,
            unit.position.z - wheel.x * sin + wheel.z * cos,
            time,
          ),
        );
      }
      tracks = strips.bake();
      unit.parent.add(tracks);
    }
    function update(t) {
      if (tracks) {
        trackClock.value = t;
        tracks.visible = t >= depart;
      }
      if (pads) {
        const raised = MathUtils.smootherstep(t, stop + 0.3, stop + 4),
          s = pads.sink.assembly;
        pads.press(
          "parked",
          t < stop
            ? 0
            : MathUtils.clamp(
                1 - ((0.6 + s) * MathUtils.smoothstep(1 - raised, 0.52, 1)) / s,
                0,
                1,
              ),
        );
      }
      if (t < start) {
        if (unit && lastTime !== undefined) {
          unit.rotation.y = 0;
          if (coupling) coupling.group.visible = false;
          lastTime = undefined;
        }
        return false;
      }
      probe.prepare();
      if (!unit) {
        unit = probe.group;
        wheelMotion = createWheelTracks(lane, probe.mobility.wheels, heightAt);
        prepareSocket();
        layTracks();
      }
      t = Math.min(t, stop + COUPLING.to);
      if (t === lastTime) return true;
      coupling.group.visible = true;
      coupling.slide(MathUtils.smootherstep(t, stop + COUPLING.from, stop + COUPLING.to));
      unit.visible = true;
      const u = MathUtils.smootherstep(t, depart, stop);
      spot(u);
      distance = u * length;
      wheelsDown =
        MathUtils.smootherstep(t, start + 0.5, depart) *
        (1 - MathUtils.smootherstep(t, stop + 0.3, stop + 4));
      probe.mobility.pose(wheelsDown, distance, localGround, 0, wheelMotion(u));
      const useArm =
        1 -
        MathUtils.smootherstep(t, start, start + 2) +
        MathUtils.smootherstep(t, stop + 4, stop + 8);
      probe.bay.pose(useArm, useArm);
      if (probe.ramp) probe.ramp.visible = false;
      for (const track of probe.toeTracks ?? []) track.pivot.visible = false;
      lastTime = t;
      return true;
    }
    const cuts = [start + 0.5, depart + 14, stop - 5.5, stop + 10.5];
    function framing(t) {
      return (t >= cuts[0] && t < cuts[1]) || (t >= cuts[2] && t < cuts[3]) ? 1 : 0;
    }
    return {
      update,
      framing,
      cuts,
      start,
      depart,
      stop,
      caption(t) {
        return t < depart
          ? "TR-Q4 · 착륙 다리를 주행 모드로 전환"
          : t < stop
            ? "TR-Q4 · 회수 설비로 이동"
            : "TR-Q4 · 차체 고정 및 설비 연결";
      },
      captionEn(t) {
        return t < depart
          ? "TR-Q4 · landing legs switch to driving mode"
          : t < stop
            ? "TR-Q4 · driving to the recovery plant"
            : "TR-Q4 · locked in place and connected";
      },
      snapshot(t) {
        if (!unit || t < start) return null;
        return {
          position: unit.position.toArray(),
          yaw,
          distance,
          wheelsDown,
          start,
          depart,
          stop,
          toolGap: socket ? socket.getWorldPosition(tip).distanceTo(face) : null,
        };
      },
    };
  }
  return { createQ4ServiceRun };
})();

// works/first_dawn/main.js
var vehicleRecorder = createVehicleRecorder();
var params = new URLSearchParams(location.search);
var phase = document.body.dataset.phase;
var segment = POST_PHASES[phase];
var surfacePhase = phase === "arrival" || phase === "terraform";
var surfaceStart = POST_PHASES.arrival.start;
var targetPath = (file) =>
  location.pathname.includes("/works/first_dawn/") ? "../terra_incognita/" + file : file;
var resumed = readPostMission();
if (phase === "arrival" && resumed?.phase === "terraform") {
  const destination = new URL(targetPath(POST_PHASES.terraform.file), location.href);
  destination.search = location.search;
  globalThis.BTKScenePreview?.active
    ? globalThis.BTKScenePreview.exit()
    : location.replace(destination.href);
  await new Promise(() => {});
}
var state = enterPostMission(phase);
var endTime = segment.openEnded ? Infinity : segment.start + segment.duration;
var placeStorage = surfacePhase ? await inheritPlace(state, phase) : null;
var recordStatus = placeStorage ? createRecordStatus(placeStorage) : null;
var basinOrigin = (state.basinOrigin ?? 0) - (state.basinSceneElapsed ?? 0);
var placeRecorder;
var arrivalDrone;
// Match the settlement's last composition to the opening frame of the epilogue.
const departureRidge = phase === "terraform" ? createEastRidgeObservation() : null;
var installation;
var response = migrationResponse(state.evidence);
let settlementCamera = phase === "terraform" ? settleFromArrival(state.arrivalView) : null;
var leaving = false;
var lastSaved = -1;
var transferRetryAt = 0;
var habitat;
var recovery;
var tier = surfacePhase ? placeRenderTier(params) : performanceTier(params);
var canyonLighting = loadCanyonLighting(tier);
var quality = {
  high: { dpr: 1.65, shadow: 2048 },
  mid: { dpr: 1.25, shadow: 1024 },
  low: { dpr: 0.9, shadow: 1024 },
}[tier];
var smooth6 = (x) => {
  x = MathUtils.clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
var schedule = [
  { start: 1.5, duration: 69, z: -150, x: 50, y: 20, scale: arrivalFormation[0][3] },
  { start: 4, duration: 70, z: -1400, x: -800, y: 220, scale: arrivalFormation[1][3] },
  { start: 6, duration: 72, z: -1750, x: 1050, y: 420, scale: arrivalFormation[2][3] },
  { start: 8, duration: 73, z: -2500, x: -1620, y: 80, scale: arrivalFormation[3][3] },
  { start: 9.5, duration: 74, z: -3200, x: 1830, y: 490, scale: arrivalFormation[4][3] },
  { start: 3, duration: 92, z: -4100, x: -1250, y: 620, scale: arrivalFormation[5][3] },
];
var motion = schedule.map(() => ({ approach: 0, deploy: 0 }));
var ringEncounter = createRingEncounter();
var hemisphereLight;
var choreography = createTimeline({ autoplay: false });
schedule.forEach((s, i) => {
  choreography.add(
    motion[i],
    { approach: [0, 1], duration: s.duration * 1e3, ease: "linear" },
    s.start * 1e3,
  );
});
var currentShot = "arrival";
var renderer;
var scene;
var camera;
var fleet;
var fleetLOD;
var approachVibration;
var ringVibration;
var fitVoyageShadow;
var environment;
var keyLight;
var fillLight;
var arrivalLight;
var settledLighting = false;
var sunShadow;
var seconds = segment.start + state.elapsed;
var recordedSeconds = seconds;
var paused = false;
var pixelRatio = Math.min(devicePixelRatio, quality.dpr);
var pacer = new FramePacer(tier, pixelRatio, (value) => {
  pixelRatio = value;
  renderer.setPixelRatio(budgetPixelRatio(value));
});
// Pixel budget (12-11): this tier's DPR on a 1728x1117 view (16-inch MacBook default).
// Laptops and phones keep their resolution; a larger screen (4K at DPR 1) renders at most as many pixels.
// In the dark the ground is drawn with fewer pixels (12-30): it is most of the work and shows least.
var DARK_DETAIL = 0.8;
var detail = 1;
function setDetail(value) {
  if (detail === value) return;
  detail = value;
  renderer.setPixelRatio(budgetPixelRatio(pixelRatio));
}
function budgetPixelRatio(ratio, w, h) {
  const c = renderer?.domElement;
  w = w || c?.clientWidth || innerWidth;
  h = h || c?.clientHeight || innerHeight;
  const full = Math.min(
    ratio,
    Math.sqrt((1728 * 1117 * quality.dpr * quality.dpr) / Math.max(1, w * h)),
  );
  // A device that has already gone down on its own is not taken below 0.6.
  return Math.max(full * detail, Math.min(full, 0.6));
}
var shadowBudget;
var sunlightOffset = new Vector3(...TERRAIN_SUN);
var arrivalFrost = null;
var firstDawn = null;
var cradleExhaust = null;
var underpassLightOffset = new Vector3(-1100, -1750, 2050);
var title = document.getElementById("line");
// The Korean words of the caption on the screen, without the English line below them.
var shownCaption = "";
var cut = document.getElementById("cut");
var loading = document.getElementById("loading");
var arrivalIntro = document.getElementById("arrival-intro");
var replay = document.getElementById("replay");
var archive = document.getElementById("archive");
var sound = document.getElementById("sound");
var cutTimes = surfacePhase ? [ARRIVAL_FLEET_AT, SUPPORT_PASS_END] : MIGRATION_CUTS;
var audio = createDeepSpaceAudio(
  tier,
  (on) => {
    sound.setAttribute("aria-pressed", String(on));
    sound.setAttribute(
      "aria-label",
      on ? "\uC18C\uB9AC \uB044\uAE30" : "\uC18C\uB9AC \uCF1C\uAE30",
    );
    sound.title = on ? "\uC18C\uB9AC \uB044\uAE30" : "\uC18C\uB9AC \uCF1C\uAE30";
  },
  {
    inspect: params.has("test"),
    phase: surfacePhase ? "arrival" : phase,
    duration: segment.duration,
  },
);
document.getElementById("return").href = location.pathname.includes("/works/first_dawn/")
  ? "../terra_incognita/index.html"
  : "index.html";
archive.href = location.pathname.includes("/works/first_dawn/")
  ? "../terra_incognita/field-archive.html"
  : "field-archive.html";
title.textContent = "";
title.style.opacity = "0";
replay.hidden = true;
var cutOpacity = -1;
var introOpacity = -1;
function persist() {
  state.elapsed = (surfacePhase ? recordedSeconds : seconds) - segment.start;
  if (segment.next === "terraform" && seconds >= endTime) state.arrivalView = cameraState(camera);
  if (habitat) {
    state.basin = habitat.save();
    state.installation = installation?.save();
    state.outcome = habitat.model.snapshot();
    void placeRecorder?.persist();
  }
  const saved = savePostMission(state);
  recordStatus?.session(saved);
  return saved;
}
function cameraState(camera) {
  return {
    position: camera.position.toArray(),
    quaternion: camera.quaternion.toArray(),
    fov: camera.fov,
    near: camera.near,
  };
}

// Durable settlement clocks may already be far ahead of the arrival flyover.
// Carry the actual audience view across the page load, then join that clock.
function settleFromArrival(view) {
  if (
    !Array.isArray(view?.position) ||
    view.position.length !== 3 ||
    !Array.isArray(view.quaternion) ||
    view.quaternion.length !== 4 ||
    !view.position.every((x) => Number.isFinite(x) && Math.abs(x) < 100000) ||
    !view.quaternion.every(Number.isFinite) ||
    Math.abs(Math.hypot(...view.quaternion) - 1) > 0.001 ||
    !Number.isFinite(view.fov) ||
    view.fov <= 0 ||
    view.fov >= 179
  )
    return null;
  const position = new Vector3().fromArray(view.position);
  const rotation = new Quaternion().fromArray(view.quaternion);
  return (camera, elapsed, heightAt) => {
    if (elapsed >= 5) return;
    const t = Math.max(0, elapsed / 5),
      mix = t * t * t * (10 + t * (-15 + 6 * t));
    camera.position.lerp(position, 1 - mix);
    camera.quaternion.slerp(rotation, 1 - mix);
    camera.fov += (view.fov - camera.fov) * (1 - mix);
    if (Number.isFinite(view.near) && view.near > 0)
      camera.near += (view.near - camera.near) * (1 - mix);
    if (t > 0)
      camera.position.y = Math.max(
        camera.position.y,
        heightAt(camera.position.x, camera.position.z) + 0.5,
      );
    camera.updateProjectionMatrix();
  };
}

function phaseURL(phaseName) {
  const url = new URL(targetPath(POST_PHASES[phaseName].file), location.href);
  for (const key of ["quality", "recordQuality", "recordMetrics", "full", "terminal", "test"]) {
    if (params.has(key)) url.searchParams.set(key, params.get(key));
  }
  return url.href;
}
// Compile every program and upload every texture and buffer behind the
// loading veil. Objects that first appear later (other vehicles, the rover at
// deployment, plumes and jets) would otherwise compile on the frame they appear
// and stall the show. Lights keep the visibility they really have.
// Finish pass (2026-12-10): every vehicle, rig and settlement module carries
// the same surface finish as the spine ships. Plain standard materials under
// the named hardware roots get the aerospace detail maps (albedo grain, roughness
// field, relief) at one physical texel scale (0.85 tile/m, box-projected). The
// art-directed mean colour and roughness are kept: the map means are divided out.
// Glass (roughness < .3), emissive, transparent and shader-patched materials stay.
// (B) Micro-surface statistics, not modelled panel-by-panel geometry.
const FINISH_PASS_ROOTS = new Set([
  "uncrewed-installation-mission",
  "sealed-first-settlement",
  "preservation-survey-stakes",
  "tr-t1-transfer-stage",
  "survey-lander-flight",
]);
const finishPassMeans = new Map();
function finishPassMean(kind, tier) {
  const key = kind + ":" + tier;
  if (!finishPassMeans.has(key)) {
    const maps = aerospaceTextures(kind, tier),
      c = maps.color.image.data,
      d = maps.data.image.data;
    const lin = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
    let tone = 0,
      rough = 0;
    for (let i = 0; i < c.length; i += 4) {
      tone += lin(c[i + 1] / 255);
      rough += d[i + 1] / 255;
    }
    finishPassMeans.set(key, { maps, tone: tone / (c.length / 4), rough: rough / (d.length / 4) });
  }
  return finishPassMeans.get(key);
}
function finishPassKind(m) {
  const c = m.color,
    lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (m.metalness >= 0.6) return m.roughness < 0.5 ? "steel" : "aluminum";
  if (m.metalness >= 0.3) return lum >= 0.07 ? "titanium" : "thermal";
  return lum >= 0.045 ? "white" : "thermal";
}
function finishPassPlain(m) {
  return (
    m &&
    m.isMeshStandardMaterial &&
    !m.isMeshPhysicalMaterial &&
    !m.userData.finishPass &&
    !m.map &&
    !m.normalMap &&
    !m.roughnessMap &&
    !m.bumpMap &&
    !m.alphaMap &&
    !m.emissiveMap &&
    !m.transparent &&
    m.opacity === 1 &&
    m.roughness >= 0.3 &&
    m.emissive.r + m.emissive.g + m.emissive.b === 0 &&
    !Object.prototype.hasOwnProperty.call(m, "onBeforeCompile") &&
    !Object.prototype.hasOwnProperty.call(m, "customProgramCacheKey")
  );
}
// own: treat the given object itself as a hardware root (parts built after warm-up).
function finishPlainParts(scene, own = false) {
  let tier = "mid";
  scene.traverse((o) => {
    const a =
      o.isMesh && [o.material].flat().find((m) => m?.userData?.aerospace)?.userData.aerospace;
    if (a) tier = a.resolution >= 512 ? "high" : a.resolution <= 128 ? "low" : "mid";
  });
  const roots = own ? [scene] : [];
  if (!own)
    scene.traverse((o) => {
      if (FINISH_PASS_ROOTS.has(o.name)) roots.push(o);
    });
  const keep = new Set(),
    targets = [];
  for (const root of roots)
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const mats = [o.material].flat();
      if (
        mats.some(finishPassPlain) ||
        (!o.geometry.userData.finishUV && mats.some((m) => m?.userData?.finishPass))
      )
        targets.push(o);
      if (mats.some((m) => m && (m.map || m.bumpMap || m.normalMap) && !m.userData?.finishPass))
        keep.add(o.geometry);
    });
  const done = new Map();
  for (const o of targets) {
    for (const m of [o.material].flat()) {
      if (!finishPassPlain(m)) continue;
      const kind = finishPassKind(m),
        mean = finishPassMean(kind, tier),
        finish = AEROSPACE_FINISH[kind];
      m.color.multiplyScalar(1 / mean.tone);
      m.roughness = Math.min(1, m.roughness / mean.rough);
      m.map = mean.maps.color;
      m.roughnessMap = mean.maps.data;
      if (tier !== "low") {
        m.bumpMap = mean.maps.data;
        m.bumpScale = finish.bump;
      }
      m.userData.finishPass = kind;
      m.needsUpdate = true;
    }
    let g = o.geometry;
    if (done.has(g)) {
      o.geometry = done.get(g);
      continue;
    }
    if (g.userData.finishUV || !g.attributes.normal || !g.attributes.position) {
      done.set(g, g);
      continue;
    }
    const out = keep.has(g) && g.attributes.uv ? g.clone() : g;
    aerospaceUV(out, 0.85);
    out.userData.finishUV = true;
    done.set(g, out);
    o.geometry = out;
  }
  return targets.length;
}
async function warmRenderer() {
  finishPlainParts(scene);
  const objects = [],
    lights = [];
  scene.traverse((object) => {
    if (object.isLight) {
      let shown = true;
      for (let node = object; node; node = node.parent) shown = shown && node.visible;
      lights.push([object, object.visible, shown]);
    } else objects.push([object, object.visible, object.frustumCulled]);
  });
  // An instanced mesh whose shader reads instanceColor gets its colour buffer
  // on first use. Give it a temporary one so the program compiled here is the
  // one that will run (and not an invalid variant without the attribute).
  const uncoloured = [];
  const zero = {
    toArray(array, offset) {
      array[offset] = array[offset + 1] = array[offset + 2] = 0;
    },
  };
  for (const [object] of objects) {
    object.visible = true;
    object.frustumCulled = false;
    if (
      object.isInstancedMesh &&
      !object.instanceColor &&
      [object.material]
        .flat()
        .some((material) => /instanceColor/.test(material?.vertexShader || ""))
    ) {
      object.setColorAt(0, zero);
      uncoloured.push(object);
    }
  }
  for (const [light, , shown] of lights) light.visible = shown;
  try {
    await renderer.compileAsync(scene, camera);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  } catch (error) {
    console.warn("warm-up skipped", error);
  } finally {
    for (const [object, visible, culled] of objects) {
      object.visible = visible;
      object.frustumCulled = culled;
    }
    for (const [light, visible] of lights) light.visible = visible;
    for (const object of uncoloured) object.instanceColor = null;
  }
}
async function next() {
  if (leaving || performance.now() < transferRetryAt) return;
  if (phase === "arrival" && seconds < endTime) return;
  if (
    phase === "terraform" &&
    (habitat?.displayModel.state.eventAt === null || !installation?.crewAccessReady)
  )
    return;
  if (!persist() && surfacePhase) {
    const box = document.getElementById("error");
    transferRetryAt = performance.now() + 1e4;
    box.hidden = false;
    box.textContent =
      "\uAE30\uB85D \uC800\uC7A5 \uACF5\uAC04\uC744 \uD655\uC778\uD55C \uD6C4 \uB2E4\uC2DC \uC5F4\uC5B4 \uC8FC\uC138\uC694.";
    return;
  }
  const successor = {
    ...state,
    phase: segment.next,
    elapsed: 0,
    ...(phase === "terraform" && habitat
      ? {
          endingOrigin: habitat.model.state.time,
          endingView: {
            position: camera.position.toArray(),
            quaternion: camera.quaternion.toArray(),
            fov: camera.fov,
            aspect: camera.aspect,
          },
        }
      : {}),
  };
  if (!savePostMission(successor) && surfacePhase) {
    transferRetryAt = performance.now() + 1e4;
    const box = document.getElementById("error");
    box.hidden = false;
    box.textContent =
      "\uAE30\uB85D \uC800\uC7A5 \uACF5\uAC04\uC744 \uD655\uC778\uD55C \uD6C4 \uB2E4\uC2DC \uC5F4\uC5B4 \uC8FC\uC138\uC694.";
    return;
  }
  Object.assign(state, successor);
  leaving = true;
  audio.pause();
  await Promise.all([vehicleRecorder.flush(), placeRecorder?.flush()]);
  globalThis.BTKScenePreview?.active
    ? globalThis.BTKScenePreview.exit()
    : location.assign(phaseURL(segment.next));
}
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 56 : 42;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(budgetPixelRatio(pixelRatio, innerWidth, innerHeight));
  renderer.setSize(innerWidth, innerHeight);
}
var voyageClock = (t) => ((surfacePhase ? t + 7 : migrationClock(t)) * 68) / 75;
function transitionVeil(t, cut2) {
  const u = MathUtils.clamp((Math.abs(t - cut2) - 0.1) / 0.42, 0, 1);
  return 1 - u * u * u * (u * (u * 6 - 15) + 10);
}
// The first pass over render only sets the scene up. Drawing it would link every
// shader one after another; warmRenderer() links them together, then frames draw.
let prepared = false;
function render2(t) {
  seconds = MathUtils.clamp(t, segment.start, endTime);
  recordedSeconds = Math.max(recordedSeconds, seconds);
  const reviewing = surfacePhase && seconds < recordedSeconds - 1e-7;
  window.VOYAGE_AGEING?.update(surfacePhase ? "arrival" : phase, seconds);
  window.VOYAGE_ENGINES?.update(seconds);
  arrivalFrost?.update(seconds);
  const migrationTime = migrationClock(seconds);
  const timelineTime = surfacePhase
    ? arrivalStoryTime(seconds)
    : seconds < MIGRATION_OPENING
      ? (seconds * 20) / MIGRATION_OPENING
      : migrationTime <= 23
        ? migrationTime + 17
        : 40 + ((migrationTime - 23) * 28) / 52;
  const sceneTime = Math.min(timelineTime, DURATION),
    simulationTime = voyageClock(seconds),
    flightTime = simulationTime * 2;
  choreography.seek(simulationTime * 1e3);
  const opening = phase === "migration" && seconds < MIGRATION_OPENING;
  fleet.forEach((ship, i) => {
    const s = schedule[i],
      p = opening
        ? ((migrationClock(MIGRATION_OPENING) * 68) / 75 - s.start) / s.duration
        : simulationTime < s.start
          ? (simulationTime - s.start) / s.duration
          : motion[i].approach;
    const anchorZ = 1e3,
      near = anchorZ - s.z,
      far = 16e3 + i * 2200;
    const travel = approachProgress(p);
    const depth = MathUtils.lerp(far, near, travel);
    ship.position.set(s.x, s.y, anchorZ - depth);
    ship.scale.setScalar(s.scale);
    ship.visible = phase === "migration" && (!opening || i === 0);
    const correction = smooth6((flightTime - 64 - i * 3) / 22);
    ship.rotation.set(-0.025 + i * 8e-3, -0.13 + correction * 0.085, (i - 2) * 0.012);
    if (phase === "migration") openingFlyby(ship.position, i, seconds, ship.quaternion);
    if (phase === "migration")
      ship.rotateY(attitudeOffset(seconds, i, ship.userData.jets[0]?.userData.kind));
    updateAttitudeJets(ship, i, phase === "migration" ? seconds : -1);
    motion[i].deploy = surfacePhase ? 1 : radiatorClosure(seconds, i, response.duration);
    poseRadiators(ship, motion[i].deploy, response.opening, false);
  });
  ringEncounter.update(surfacePhase ? "arrival" : phase, seconds);
  updateHabitatRings(fleet[5], surfacePhase ? "arrival" : phase, seconds);
  const migrationShot =
    phase === "migration"
      ? directMigrationSequence(camera, seconds, fleet, environment.surfaceHeightAt)
      : null;
  currentShot =
    migrationShot?.name ??
    directCamera(camera, sceneTime, fleet[0], environment.surfaceHeightAt, fleet[5], seconds);
  if (approachVibration) {
    const hullStrength =
      seconds < MIGRATION_OPENING
        ? null
        : closePassVibrationStrength(
            seconds,
            MIGRATION_CUTS[0],
            MIGRATION_CUTS[1],
            camera.position.distanceTo(fleet[0].position),
          );
    approachVibration.update(seconds, camera, hullStrength);
    ringVibration.update(
      seconds,
      camera,
      closePassVibrationStrength(
        seconds,
        MIGRATION_CUTS[1],
        MIGRATION_CUTS[2],
        camera.position.distanceTo(fleet[5].position),
      ),
    );
  }
  fleet.forEach(updateWingDrives);
  if (phase === "migration" && seconds >= MIGRATION_CUTS[2]) {
    const start2 = currentShot === "ring-rear" ? MIGRATION_CUTS[2] : MIGRATION_CUTS[3];
    const end = currentShot === "ring-rear" ? MIGRATION_CUTS[3] : segment.duration;
    const envelope =
      smooth6((seconds - start2) / 1.5) *
      smooth6((end - seconds) / (currentShot === "ring-rear" ? 1.5 : 4));
    applyCameraVibration(seconds, camera, 0.7 * envelope);
  }
  if (surfacePhase && seconds >= ARRIVAL_FLEET_AT)
    placeArrivalFleet(fleet, seconds, environment.surfaceHeightAt);
    cradleExhaust?.update(seconds);
  if (phase === "arrival" && seconds >= ARRIVAL_FLEET_AT && seconds < SUPPORT_PASS_END)
    frameSupportPass(camera, fleet[0], seconds, environment.surfaceHeightAt);
  if (habitat) {
    const elapsed = seconds - surfaceStart;
    const installationTime =
      phase === "arrival" ? Math.min(elapsed, POST_PHASES.arrival.duration - 1e-6) : elapsed;
    installation.update(installationTime, habitat.displayModel);
    habitat.update(installation.physicsTime(installationTime, basinOrigin), reviewing);
    installation.update(installationTime, habitat.displayModel);
    state.installation = installation.save();
    arrivalDrone.frame(camera, elapsed, !!state.placeInherited);
    if (phase === "terraform") {
      installation.frame(camera);
      if (installation.crewAccessReady) {
        const departure = arrivalInstallationDeparture(
          !!state.placeInherited,
          installation.departureAt(),
        );
        if (elapsed >= departure - 5.5) {
          frameEastRidge(camera, departureRidge, 1, environment.surface);
        }
      }
    } else installation.root.visible = false;
    // The two crew ships stay in orbit. Only the support fleet appears below.
    // Keep the close pass clear, including above the footer on a short screen.
    const groundTime = seconds - SUPPORT_PASS_END - 0.5;
    const orbitalCue = phase === "arrival" && groundTime >= 0 && groundTime < 8;
    const releaseTime = seconds - CRADLE_RELEASE.at - 1;
    const releaseCue = phase === "arrival" && releaseTime >= 0 && releaseTime < 7;
    const caption =
      phase === "terraform"
        ? installation.caption
        : orbitalCue
          ? "이주선 TR-X05·TR-X06은 궤도에서 대기합니다."
          : releaseCue
            ? "TR-X01에서 화물 착륙 플랫폼 CRADLE 분리"
            : "";
    const captionEn =
      phase === "terraform"
        ? installation.captionEn
        : orbitalCue
          ? "TR-X05 and TR-X06 wait in orbit"
          : releaseCue
            ? "TR-X01 releases the cargo lander CRADLE"
            : "";
    if (shownCaption !== caption) {
      shownCaption = caption;
      if (caption) {
        const en = document.createElement("small");
        en.lang = "en";
        en.textContent = captionEn;
        title.replaceChildren(caption, en);
      } else title.replaceChildren();
    }
    const captionOpacity = orbitalCue
      ? String(0.88 * smooth6(groundTime) * (1 - smooth6(groundTime - 7)))
      : releaseCue
        ? String(0.88 * smooth6(releaseTime) * (1 - smooth6(releaseTime - 6)))
        : caption
        ? "0.82"
        : "0";
    if (title.style.opacity !== captionOpacity) title.style.opacity = captionOpacity;
    if (elapsed >= 64)
      fleet.forEach((ship) => {
        ship.visible = false;
      });
    else for (const i of [1, 5]) fleet[i].visible = false;
  }
  if (phase === "terraform" && (!installation || installation.crewAccessReady))
    settlementCamera?.(camera, seconds - segment.start, environment.surfaceHeightAt);
  const shadowSubject = fleet[migrationShot?.subject ?? 0];
  if (phase === "migration") {
    keyLight.intensity = opening ? 0.8 : 2.6;
    fitVoyageShadow(shadowSubject, opening);
  }
  if (surfacePhase) {
    if (seconds - surfaceStart < 64) {
      renderer.shadowMap.autoUpdate = true;
      settledLighting = false;
      sunShadow.release();
      arrivalLight.update(camera, seconds);
    } else {
      if (!settledLighting) {
        keyLight.target.position.set(-1400, environment.surfaceHeightAt(-1400, 3300), 3300);
        keyLight.position.copy(keyLight.target.position).add(sunlightOffset);
        Object.assign(keyLight.shadow.camera, { near: 100, far: 9e3 });
        renderer.shadowMap.needsUpdate = true;
        settledLighting = true;
      }
      if (sunShadow.update(camera, seconds)) renderer.shadowMap.needsUpdate = true;
      renderer.shadowMap.autoUpdate = !installation?.crewAccessReady || installation.serviceMoving;
    }
  } else if (currentShot.startsWith("surface")) {
    keyLight.target.position.set(
      camera.position.x,
      environment.surfaceHeightAt(camera.position.x, camera.position.z),
      camera.position.z,
    );
    keyLight.position.copy(keyLight.target.position).add(sunlightOffset);
  } else {
    keyLight.target.position.copy(shadowSubject.position);
    keyLight.position
      .copy(shadowSubject.position)
      .add(opening ? underpassLightOffset : sunlightOffset);
  }
  fillLight.intensity = opening ? 0.38 : 0.27;
  if (opening) {
    fillLight.position
      .set(0, -1250, 1350)
      .applyQuaternion(fleet[0].quaternion)
      .add(fleet[0].position);
    fillLight.target.position.copy(fleet[0].position);
  } else {
    fillLight.position.set(-1380, 540, -2610);
    fillLight.target.position.set(0, 0, 0);
  }
  ringEncounter.light(scene, hemisphereLight, fillLight, fleet[5]);
  firstDawn?.update(seconds);
  environment.update(
    flightTime,
    currentShot.startsWith("surface"),
    camera,
    surfacePhase ? atmosphereTime(seconds - (installation?.omitted ?? 0)) : sceneTime,
    phase === "migration" &&
      (opening || currentShot === "ring-rear" || currentShot === "escort-closeup"),
  );
  if (phase === "migration") {
    environment.planetPosition(fillLight.position);
    fillLight.target.position.copy(shadowSubject.position);
  }
  if (habitat) audio.setEnvironment(habitat.displayModel.state);
  const enter = smooth6((seconds - segment.start) / 0.75),
    exit = 1 - smooth6((seconds - (endTime - 1.2)) / 0.9);
  let veil = Math.max(1 - enter, 1 - exit);
  for (const at of cutTimes) veil = Math.max(veil, transitionVeil(seconds, at));
  if (phase === "terraform")
    veil = Math.max(
      veil,
      installation.cutVeil,
      transitionVeil(seconds - surfaceStart, installation.serviceCutTime),
    );
  if (veil !== cutOpacity) {
    cutOpacity = veil;
    cut.style.opacity = String(veil);
  }
  if (arrivalIntro && phase === "arrival") {
    const introTime = seconds - segment.start;
    const opacity = smooth6((introTime - 0.4) / 1.5) * (1 - smooth6((introTime - 5) / 2));
    if (opacity !== introOpacity) {
      introOpacity = opacity;
      arrivalIntro.style.opacity = String(opacity);
    }
  }
  const archiveHidden = !surfacePhase || seconds - surfaceStart < 34;
  if (archive.hidden !== archiveHidden) archive.hidden = archiveHidden;
  audio.update(
    surfacePhase ? seconds - surfaceStart : seconds - segment.start,
    camera.position.distanceTo(shadowSubject.position),
    enter * exit,
  );
  if (!reviewing) placeRecorder?.update();
  fleetLOD.update(
    camera,
    renderer.domElement.clientHeight || innerHeight,
    phase === "migration" ? (migrationShot?.subject ?? 0) : -1,
  );
  shadowBudget.update(seconds, currentShot, {
    moving:
      !(surfacePhase && settledLighting && installation?.crewAccessReady) ||
      installation.serviceMoving,
    close: phase === "migration" && camera.position.distanceTo(shadowSubject.position) < 5e3,
  });
  if (surfacePhase) {
    if (seconds - surfaceStart >= 64)
      fleet.forEach((ship) => {
        ship.visible = false;
      });
    else for (const i of [1, 5]) fleet[i].visible = false;
  }
  // Overhead the fleet throws its shadow from up to 2 km; later the craft in view set the reach.
  BTKSunShadow.setPenumbra(
    keyLight,
    phase === "migration" ? 0 : settledLighting ? sunShadow.reach : 2000,
  );
  // Before the sun is up, see DAYBREAK. Full detail is back as the ground becomes visible.
  if (phase === "arrival") setDetail(seconds < 112 ? DARK_DETAIL : 1);
  if (!prepared) return;
  renderer.render(scene, camera);
  vehicleRecorder.sample({
    kind: "fleet",
    context: phase,
    seconds,
    source: renderer.domElement,
    eligible: enter * exit > 0.95 && phase === "migration" && !opening && seconds > 31,
    status: () => ({
      role: "HABITATION / CONTINUOUS LOAD",
      voyageDays: window.VOYAGE_AGEING.snapshot().days ?? 340,
      surfaceHistory:
        "\uD56D\uD574 \uC2DC\uAC04\uACFC \uC784\uBB34\uC5D0 \uB530\uB978 \uD45C\uBA74 \uC190\uC0C1 \uD45C\uD604",
      shot: currentShot,
      ships: fleet.length,
      ringPeriodSeconds: HABITAT_RING_PERIOD[0],
      sceneSeconds: seconds,
    }),
  });
}
function tick2(now3) {
  requestAnimationFrame(tick2);
  if (
    paused ||
    leaving ||
    document.hidden ||
    !loading.hidden ||
    recovery?.lost ||
    params.has("test")
  ) {
    pacer.reset();
    return;
  }
  const dt = pacer.step(now3);
  if (dt === null) return;
  render2(seconds + (phase === "terraform" ? installation.editStep(dt) : dt));
  if (seconds - lastSaved >= 10) {
    persist();
    lastSaved = seconds;
  }
  if (
    seconds >= endTime ||
    (phase === "terraform" &&
      habitat &&
      seconds - surfaceStart >=
        arrivalInstallationDeparture(!!state.placeInherited, installation.departureAt()))
  )
    next();
}
function pause() {
  paused = true;
  if (!leaving) persist();
  audio.pause();
}
function resume() {
  if (leaving) {
    const saved = readPostMission();
    if (saved)
      globalThis.BTKScenePreview?.active
        ? globalThis.BTKScenePreview.exit()
        : location.replace(phaseURL(saved.phase));
    return;
  }
  if (recovery?.lost) return;
  paused = false;
  pacer.reset();
  audio.resume();
}
try {
  const penumbraReady = BTKSunShadow.installPenumbra(ShaderChunk, tier);
  // The craft receive the light of the ground below them (assets/runtime/ground-relief-*.js).
  window.BTKGroundRelief?.light(ShaderChunk, {
    floor: [0.6, 0.61, 0.6],
    plain: [0.248, 0.154, 0.113],
  });
  renderer = new WebGLRenderer({
    antialias: true,
    powerPreference: tier === "low" ? "low-power" : "high-performance",
  });
  renderer.setPixelRatio(budgetPixelRatio(pixelRatio, innerWidth, innerHeight));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = penumbraReady ? 0 : PCFShadowMap;
  shadowBudget = createShadowBudget(renderer, tier);
  document.body.prepend(renderer.domElement);
  scene = new Scene();
  scene.background = new Color(197895);
  camera = new PerspectiveCamera(42, innerWidth / innerHeight, 2, 8e4);
  resize();
  scene.environment = createFlightEnvironment(renderer, tier, 1, {
    sun: sunlightOffset,
    planet: new Vector3(0, -17400, -10500),
    sunColor: [0.89, 0.95, 1],
    planetColor: [0.105, 0.112, 0.13],
  }).texture;
  scene.environmentIntensity = 0.55;
  hemisphereLight = new HemisphereLight(12111079, 4278871, 0.16);
  scene.add(hemisphereLight);
  keyLight = new DirectionalLight(
    phase === "migration" ? 0xfff2dd : 0xffe5c6,
    phase === "migration" ? 2.6 : 2.45,
  );
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.setScalar(quality.shadow);
  Object.assign(keyLight.shadow.camera, {
    left: -1900,
    right: 1900,
    top: 1900,
    bottom: -1900,
    near: 100,
    far: 9e3,
  });
  keyLight.shadow.bias = -12e-5;
  keyLight.shadow.normalBias = 1.1;
  scene.add(keyLight, keyLight.target);
  fillLight = new DirectionalLight(0xffc396, 0.27);
  fillLight.position.set(-1380, 540, -2610);
  scene.add(fillLight, fillLight.target);
  const dawnSky = phase === "arrival" ? createDawnSky(tier) : null;
  environment = createEnvironment(scene, tier, {
    terrain: surfacePhase,
    dawnSky,
    bakedLight: await takeCanyonLighting(canyonLighting, tier),
  });
  // The settlement starts after the ships have left the sky. Only their places
  // remain, which the shared camera, light and sound calculations still read.
  fleet =
    phase === "terraform" ? createShipPlaces() : [...createFleet(tier), createReferenceArk(tier)];
  fleetLOD = createFleetLOD(fleet, tier);
  fleet.forEach((ship) => scene.add(ship));
  if (phase === "migration") {
    approachVibration = createApproachVibration(fleet[0]);
    ringVibration = createApproachVibration(fleet[5]);
  }
  fitVoyageShadow = createVoyageShadowFit(keyLight, fleet);
  // After the landing the shadow map covers what the camera sees, not a fixed square.
  sunShadow = BTKSunShadow.createFit({
    light: keyLight,
    scene,
    floor: environment.surfaceHeightAt(-1400, 3300) - 40,
    split: true,
  });
  window.VOYAGE_AGEING = installVoyageAgeing(fleet, tier);
  if (phase === "arrival") window.VOYAGE_ENGINES = installVoyageEngineGlow(fleet, tier);
  if (phase === "arrival") arrivalFrost = createArrivalFrost(fleet, tier, sunlightOffset);
  if (phase === "arrival") cradleExhaust = createCradleExhaust(scene, fleet[4], tier);
  if (dawnSky)
    firstDawn = createFirstDawn(dawnSky, {
      scene,
      keyLight,
      fillLight,
      hemisphereLight,
      skylight: environment.surface.skylight,
      fog: environment.surfaceFog,
      trails: arrivalFrost.daylight,
    });
  if (surfacePhase)
    arrivalLight = createArrivalLight(
      keyLight,
      fleet,
      environment.surfaceHeightAt,
      tier,
      sunlightOffset,
    );
  if (surfacePhase) {
    const surveyor = createParkedSurveyor(tier);
    surveyor.group.name = "landed-candidate-surveyor";
    scene.add(surveyor.group);
    arrivalDrone = createArrivalDrone(environment.surfaceHeightAt, surveyor.site);
    if (phase === "terraform" && !settlementCamera && state.elapsed < 5) {
      arrivalDrone.frame(camera, POST_PHASES.arrival.duration, !!state.placeInherited);
      settlementCamera = settleFromArrival(cameraState(camera));
    }
    habitat = createHabitatWorld(scene, environment.surface, tier, state.basin, {
      survey: state.evidence?.settlementSurvey,
      decision: state.evidence?.settlementDecision,
    });
    // The snow of planet 4, with the same relief (assets/runtime/ground-relief-*.js).
    globalThis.BTKGroundRelief?.snow(
      { DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter },
      environment.surface.material,
      tier,
      // Thawed where the model has, or had, water.
      window.BTKPlanet4?.snow({ thaw: true }),
    );
    // Beds, joints, plateau and air: assets/runtime/planet4-ground-*.js. After the snow, which it reads.
    window.BTKPlanet4?.ground(window.BTKLibraries, {
      renderer,
      material: environment.surface.material,
      mesh: environment.surface.ground.mesh,
      tier,
      bankCuts,
      impacts,
      floorTone: [0.6, 0.61, 0.6],
    });
    // Cut into the ground before the first frame, so that nothing is built during the scene.
    const pads = createPadSite(environment.surface, surveyor, tier);
    installation = stageInstallation(
      () =>
        createInstallation(
          {
            Box3,
            Group,
            Mesh,
            Vector3,
            Matrix4,
            MeshStandardMaterial,
            MeshBasicMaterial,
            BoxGeometry,
            CylinderGeometry,
            PlaneGeometry,
            CanvasTexture,
            InstancedMesh,
            PerspectiveCamera,
            ShaderMaterial,
            Color,
            DoubleSide,
            Sphere,
            Vector2,
            Object3D,
            LatheGeometry,
            MathUtils,
          },
          {
            scene,
            habitat,
            surveyor,
            heightAt: environment.surfaceHeightAt,
            pads,
            dustAt: environment.surface.dustAt,
            tier,
            crewService: phase === "terraform",
            saved: state.installation,
            inherited: !!state.placeInherited || (!!state.basin && !state.installation),
            elapsed: seconds - surfaceStart,
          },
        ),
      habitat,
      state.installation,
      !!state.placeInherited || (!!state.basin && !state.installation),
      seconds - surfaceStart,
    );
    installation.update(seconds - surfaceStart, habitat.model);
    state.installation = installation.save();
    placeRecorder = createPlaceRecorder(
      renderer,
      scene,
      environment.surface,
      habitat,
      tier,
      state,
      { recordTier: recordQuality(tier, params), onStatus: recordStatus.recorder },
    );
    placeRecorder.update();
    habitat.update(installation.physicsTime(seconds - surfaceStart, basinOrigin));
    installation.update(seconds - surfaceStart, habitat.model);
  }
  render2(seconds);
  // Arrival builds the (hidden) installation at surface clock 132; build it
  // here behind the veil instead of on a frame near the end of the shot.
  installation?.snapshot();
  await warmRenderer();
  prepared = true;
  renderer.shadowMap.needsUpdate = true;
  render2(seconds);
  document.getElementById("loading").classList.add("done");
  setTimeout(() => {
    document.getElementById("loading").hidden = true;
    pacer.reset();
  }, 1300);
  installCinemaFrame((width, height, left, top) => {
    camera.aspect = width / height;
    renderer.setPixelRatio(budgetPixelRatio(pixelRatio, width, height));
    renderer.setSize(width, height);
    Object.assign(renderer.domElement.style, {
      left: `${left}px`,
      top: `${top}px`,
    });
    render2(seconds);
  });
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : resume()));
  addEventListener("pagehide", pause);
  addEventListener("pageshow", resume);
  recovery = installContextRecovery(renderer, pause);
  replay.addEventListener("click", () => {
    audio.replay();
    render2(segment.start);
    resume();
  });
  installJourneyControls(audio, sound);
  window.FIRST_DAWN = {
    snapshot: () => ({
      phase,
      seconds,
      simulationSeconds: voyageClock(seconds),
      voyageAge: window.VOYAGE_AGEING.snapshot(),
      observedShip:
        currentShot === "escort-closeup"
          ? fleet[1].name
          : currentShot === "ring-passage" || currentShot === "ring-rear"
            ? fleet[5].name
            : fleet[0].name,
      elapsed: seconds - segment.start,
      surfaceElapsed: surfacePhase ? seconds - surfaceStart : null,
      cameraSettledAt: surfacePhase ? ARRIVAL_HORIZON_AT : null,
      departureAt:
        phase === "arrival"
          ? segment.duration
          : habitat
            ? arrivalInstallationDeparture(!!state.placeInherited, installation.departureAt()) -
              POST_PHASES.arrival.duration
            : null,
      duration: segment.duration,
      endTime,
      preview: !state.evidence,
      habitat: habitat?.snapshot() ?? null,
      installation: installation?.snapshot() ?? null,
      fleetVisible: fleet.map((ship) => ship.visible),
      landedSurveyor: arrivalDrone?.snapshot(camera) ?? null,
      placeArchive: placeRecorder?.snapshot() ?? null,
      placeStorage,
      tier,
      role: "HABITATION / CONTINUOUS LOAD",
      voyageDays: window.VOYAGE_AGEING.snapshot().days ?? 340,
      surfaceHistory:
        "\uD56D\uD574 \uC2DC\uAC04\uACFC \uC784\uBB34\uC5D0 \uB530\uB978 \uD45C\uBA74 \uC190\uC0C1 \uD45C\uD604",
      shot: currentShot,
      cameraPosition: camera.position.toArray(),
      cameraFov: camera.fov,
      cameraQuaternion: camera.quaternion.toArray(),
      approachVibration: approachVibration?.snapshot() ?? null,
      ringVibration: ringVibration?.snapshot() ?? null,
      planetPosition: environment.planetPosition(),
      surfaceHeight: environment.surfaceHeightAt(camera.position.x, camera.position.z),
      ships: fleet.filter((s) => s.visible).length,
      total: fleet.length,
      attitudeJets: fleet.map((s) =>
        s.userData.jets.map((j) => ({
          visible: j.visible,
          pair: j.userData.pair,
          station: j.userData.station,
          side: j.userData.side,
          strength: j.material.uniforms.strength.value,
        })),
      ),
      habitatRings: fleet[5].userData.habitatRings.map((r) => ({
        name: r.name,
        angle: r.rotation.z,
      })),
      ringEncounter: ringEncounter.snapshot(),
      structure: fleet.map((s) => ({
        bays: s.userData.serviceBays,
        hatches: s.userData.accessHatches,
      })),
      shadowSpan: keyLight.shadow.camera.right,
      referenceArks: fleet.filter((s) => s.name === "sf-migration-ark").length,
      originalArks: fleet.filter((s) => s.name.startsWith("ark-")).length,
      paused,
      triangles: renderer.info.render.triangles,
      calls: renderer.info.render.calls,
      pixelRatio,
      performance: pacer.snapshot(),
      shadows: { ...shadowBudget.snapshot(), sun: sunShadow.snapshot() },
      detailLevels: fleetLOD.snapshot(),
      independent: !window.TI_WORLD,
      animation: "anime.js",
      motion: "restrained-distant / accelerating-approach / finite-braking",
      deployment: motion.map((s) => s.deploy),
    }),
    ...(params.has("test")
      ? {
          seek: render2,
          next,
          persist,
          flushArchive: () => Promise.all([vehicleRecorder.flush(), placeRecorder?.flush()]),
          positions: () => fleet.map((s) => s.position.toArray()),
        }
      : {}),
  };
  if (params.has("test")) window.FIRST_DAWN.audio = audio.snapshot;
  window.FIRST_DAWN.missionResponse = () => ({
    ...response,
    resourceLinked: !!state.evidence?.sampleSignatures,
    angles: fleet.map((ship) => ship.userData.deployables.map(({ pivot }) => pivot.rotation.z)),
  });
  requestAnimationFrame(tick2);
} catch (error2) {
  document.getElementById("loading").hidden = true;
  const box = document.getElementById("error");
  box.hidden = false;
  box.textContent = /basin|checkpoint/i.test(error2.message)
    ? "\uC800\uC7A5\uB41C \uD658\uACBD \uC0C1\uD0DC\uB97C \uC77D\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. \uC2DC\uC791 \uD654\uBA74\uC5D0\uC11C \uC0C8 \uD0D0\uC0AC\uB97C \uC120\uD0DD\uD574 \uC8FC\uC138\uC694."
    : /creating\s+WebGL\s+context|WebGL.{0,24}not supported/i.test(
          String(error2?.message || error2),
        )
      ? "3D \uD654\uBA74\uC744 \uC2DC\uC791\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4. WebGL\uC744 \uC9C0\uC6D0\uD558\uB294 \uBE0C\uB77C\uC6B0\uC800\uC5D0\uC11C \uB2E4\uC2DC \uC5F4\uC5B4 \uC8FC\uC138\uC694."
      : "3D \uD654\uBA74 \uCD08\uAE30\uD654 \uC911 \uC624\uB958\uAC00 \uBC1C\uC0DD\uD588\uC2B5\uB2C8\uB2E4. \uC0C8\uB85C\uACE0\uCE68\uD574 \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.";
  console.error(error2);
}
/*! Bundled license information:

animejs/dist/modules/core/consts.js:
animejs/dist/modules/core/globals.js:
animejs/dist/modules/core/helpers.js:
animejs/dist/modules/core/transforms.js:
animejs/dist/modules/core/colors.js:
animejs/dist/modules/core/values.js:
animejs/dist/modules/core/render.js:
animejs/dist/modules/core/styles.js:
animejs/dist/modules/core/clock.js:
animejs/dist/modules/core/targets.js:
animejs/dist/modules/core/units.js:
  (**
   * Anime.js - core - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)

animejs/dist/modules/adapters/registry.js:
  (**
   * Anime.js - adapters - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)

animejs/dist/modules/animation/additive.js:
animejs/dist/modules/animation/composition.js:
animejs/dist/modules/animation/animation.js:
  (**
   * Anime.js - animation - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)

animejs/dist/modules/engine/engine.js:
  (**
   * Anime.js - engine - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)

animejs/dist/modules/timer/timer.js:
  (**
   * Anime.js - timer - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)

animejs/dist/modules/easings/none.js:
animejs/dist/modules/easings/eases/parser.js:
  (**
   * Anime.js - easings - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)

animejs/dist/modules/timeline/position.js:
animejs/dist/modules/timeline/timeline.js:
  (**
   * Anime.js - timeline - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)

animejs/dist/modules/index.js:
  (**
   * Anime.js - ESM
   * @version v4.5.0
   * @license MIT
   * @copyright 2026 - Julian Garnier
   *)
*/


})().catch(error => {
  console.error(error);
  const loading = document.getElementById("loading");
  if (loading) loading.hidden = true;
  const box = document.getElementById("error");
  if (box) { box.hidden = false; box.textContent = "장면을 불러오지 못했습니다. 페이지를 다시 열어 주세요."; }
});
