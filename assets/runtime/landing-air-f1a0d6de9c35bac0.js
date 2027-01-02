/*
 * 엔진이 땅에서 걷어 올린 먼지와 눈가루, 탱크에서 빠지는 수증기 · 공기가 있는 행성과 정착지
 *
 * 공기 덩어리 하나하나가 지나온 거리만큼 주위 공기를 끌어들여 넓어지고, 그만큼 느려지고 옅어집니다.
 * 먼지는 땅을 따라 낮게 밀려 나가다가 앞쪽에서 말려 오르고, 차가운 수증기는 솟았다가 다시 가라앉습니다.
 *
 * 쓰는 곳   planet-engine.js (행성 1·2, 운동과 무늬), planet-04.html, settlement-*.js (terraform)
 *
 * 물리: 끌어들인 공기만큼 줄어드는 속도, 옅어질수록 약해지는 가라앉는 힘(Turner 1966의 분수와 20% 안).
 * 근사: 덩어리 수십 개로 나눈 흐름, 공기를 끌어들이는 비율 0.1, 가정한 대기압.
 * 연출: 먼지의 양과 색, 찢기는 무늬, 실제보다 느린 속도.
 */
(() => {
  "use strict";
  // Whatever a landing blows into air obeys one law here. A parcel of gas mixes with the air it
  // moves through: its half-width w grows with the distance covered (dw = MIX |v| dt) and, since
  // the momentum is shared out, its speed falls as 1 / w. Tank vapour is cold and heavier than
  // the air, so it also gains speed downward, less and less as it is diluted (reduced gravity
  // ~ 1 / w). In still air the rise comes out within 20 % of 2.46 w0 Fr, Fr = v0 / sqrt(g' w0),
  // the steady height measured for heavy fountains (Turner 1966).
  // Dust uses the same law along the ground, where the parcels roll instead of sinking.
  class AirParcels {
    constructor(dust, vapour, world) {
      const n = dust + vapour;
      this.world = world; // wind [x, z] m/s, settle m/s, heavy m/s2, heightAt, hull, free
      this.dust = dust;
      this.count = n;
      this.place = new Float32Array(n * 4); // x, y, z, half-width
      this.speed = new Float32Array(n * 3);
      this.age = new Float32Array(n);
      this.life = new Float32Array(n);
      this.mass = new Float32Array(n);
      this.first = new Float32Array(n);
      this.floor = new Float32Array(n);
      this.seed = new Float32Array(n); // where its pattern begins, in 1/256 of the tile
      this.alive = 0;
      this.beat = 0;
      this.born = 0;
    }
    clear() {
      this.life.fill(0);
      this.alive = 0;
    }
    // A parcel is never taken back while it can be seen.
    free(vapour) {
      const end = vapour ? this.count : this.dust;
      for (let i = vapour ? this.dust : 0; i < end; i++) if (this.age[i] >= this.life[i]) return i;
      return -1;
    }
    // `run`: metres of vapour that left the valve before this parcel; the pattern runs on from
    // one parcel to the next, so the stream has no joints.
    add(vapour, x, y, z, vx, vy, vz, width, mass, life, run = 0) {
      const i = this.free(vapour);
      if (i < 0) return;
      this.place.set([x, y, z, width], i * 4);
      this.speed.set([vx, vy, vz], i * 3);
      this.age[i] = 0;
      this.life[i] = life;
      this.mass[i] = mass;
      this.first[i] = width;
      this.floor[i] = this.world.heightAt(x, z);
      this.seed[i] = run ? Math.floor((run % 64) * 256 * ALONG) : (++this.born * 97) % 4096;
    }
    step(dt) {
      const { wind, settle, heavy, heightAt, hull, free } = this.world,
        { place, speed } = this;
      this.beat++;
      let alive = 0;
      for (let i = 0; i < this.count; i++) {
        if (this.age[i] >= this.life[i]) continue;
        this.age[i] += dt;
        alive++;
        const p = i * 4,
          s = i * 3,
          vapour = i >= this.dust;
        let w = place[p + 3],
          vx = speed[s] - wind[0],
          vy = speed[s + 1],
          vz = speed[s + 2] - wind[1];
        // Air taken in widens a parcel and slows it; without air it only opens (free).
        const grown = (free ? 0.3 : 0.1) * Math.hypot(vx, vy, vz) + 0.05,
          keep = free ? 1 : Math.exp((-grown * dt) / w);
        vx = vx * keep + wind[0];
        vy *= keep;
        vz = vz * keep + wind[1];
        if (vapour) vy -= ((heavy * this.first[i]) / w) * dt;
        w += grown * dt;
        let x = place[p] + vx * dt,
          y = place[p + 1] + vy * dt,
          z = place[p + 2] + vz * dt;
        // Cold vapour that falls back runs down over the hull.
        if (vapour && hull?.live) {
          const ex = (x - hull.x) / hull.rx,
            ey = (y - hull.y) / hull.ry,
            ez = (z - hull.z) / hull.rz,
            e = Math.hypot(ex, ey, ez);
          if (e < 1 && this.age[i] > 0.5) {
            let nx = ex / hull.rx,
              ny = ey / hull.ry,
              nz = ez / hull.rz;
            const l = Math.hypot(nx, ny, nz) + 1e-6,
              into = (vx * nx + vy * ny + vz * nz) / l;
            ((nx /= l), (ny /= l), (nz /= l));
            if (into < 0) ((vx -= nx * into), (vy -= ny * into), (vz -= nz * into));
            const out = (1 / Math.max(e, 0.2) - 1) * Math.min(1, dt * 7);
            ((x += (x - hull.x) * out), (y += (y - hull.y) * out), (z += (z - hull.z) * out));
          }
        }
        if ((i + this.beat) % 6 === 0) this.floor[i] += (heightAt(x, z) - this.floor[i]) * 0.5;
        const rest = this.floor[i] + w * (vapour ? 0.42 : 0.9 * this.tall(i));
        if (vapour) {
          if (y < rest) {
            // On the ground the fall turns into spreading.
            const cx = hull ? x - hull.x : vx,
              cz = hull ? z - hull.z : vz,
              c = Math.hypot(cx, cz) + 1e-3,
              turned = Math.max(0, -vy) * 0.55;
            ((vx += (cx / c) * turned), (vz += (cz / c) * turned));
            ((y = rest), (vy = 0));
          }
        } else {
          // Snow falls out of the cloud as it slows; fine sand dust stays up.
          if (settle) {
            y -= settle * dt;
            this.mass[i] *= Math.exp((-settle * dt) / (1.5 * w));
          }
          if (y < rest) ((y += (rest - y) * Math.min(1, dt * 8)), (vy = Math.max(vy, 0)));
        }
        ((place[p] = x), (place[p + 1] = y), (place[p + 2] = z), (place[p + 3] = w));
        ((speed[s] = vx), (speed[s + 1] = vy), (speed[s + 2] = vz));
      }
      this.alive = alive;
    }
    // Height over width of a parcel of dust: pressed flat by the gas that drives it, round once it
    // has taken in enough air to roll up.
    tall(i) {
      return Math.min(0.72, 0.3 + 0.13 * (this.place[i * 4 + 3] / this.first[i] - 1));
    }
    // Instances that face the camera, far to near:
    //   a  centre, half-width across   b  long axis on screen (x, y), length over width, optical depth
    //   c  floor, light, pattern + share of its life, 1 vapour or 0 dust
    draw(a, b, c, eye, right, up, gap) {
      const order = (this.order ??= new Uint16Array(this.count)),
        far = (this.far ??= new Float32Array(this.count));
      let n = 0;
      for (let i = 0; i < this.count; i++) {
        if (this.age[i] >= this.life[i]) continue;
        const p = i * 4,
          d = Math.hypot(
            this.place[p] - eye.x,
            this.place[p + 1] - eye.y,
            this.place[p + 2] - eye.z,
          );
        far[i] = d;
        let k = n++;
        for (; k > 0 && far[order[k - 1]] < d; k--) order[k] = order[k - 1];
        order[k] = i;
      }
      const fx = up.y * right.z - up.z * right.y, // where the camera looks
        fy = up.z * right.x - up.x * right.z,
        fz = up.x * right.y - up.y * right.x;
      const level = Math.min(1, Math.abs(up.y)); // 1 for a camera that looks level, 0 from above
      let shown = 0;
      for (let k = 0; k < n; k++) {
        const i = order[k],
          p = i * 4,
          s = i * 3,
          vapour = i >= this.dust,
          t = this.age[i] / this.life[i],
          ahead =
            (this.place[p] - eye.x) * fx + (this.place[p + 1] - eye.y) * fy + (this.place[p + 2] - eye.z) * fz,
          // Thinned out before the viewer is inside it, or before its picture slides past the eye.
          near =
            Math.min(1, Math.max(0, (far[i] / this.place[p + 3] - 1.1) / 1.6)) *
            Math.min(1, Math.max(0, ahead / this.place[p + 3] - 0.2)),
          shut = Math.min(1, Math.max(0, (t - 0.35) / 0.65)),
          fade =
            Math.min(1, this.age[i] / (vapour ? 0.06 : 0.3)) *
            (1 - shut * shut * (3 - 2 * shut)) *
            near;
        let w = this.place[p + 3];
        const vx = this.speed[s],
          vy = this.speed[s + 1],
          vz = this.speed[s + 2];
        let ax = vx * right.x + vy * right.y + vz * right.z,
          ay = vx * up.x + vy * up.y + vz * up.z,
          long,
          depth;
        const v = Math.hypot(ax, ay);
        if (vapour) {
          // Close behind the mouth a parcel is still a stretch of jet, one emission gap long.
          long = 1.15 + Math.min(4, (v * gap * 1.1) / w);
          ((ax /= v + 1e-4), (ay /= v + 1e-4));
          depth = this.mass[i] / (w * w * long);
        } else {
          // Low and wide: the long axis lies level, drawn a little toward where the parcel runs.
          const tall = this.tall(i) + (1 - this.tall(i)) * (1 - level),
            side = ax < 0 ? -1 : 1,
            lean = 0.5 * Math.sin(this.seed[i]);
          ((ax = side * (1 + 0.35 * Math.abs(ax))), (ay = 0.35 * ay * (1 - 0.6 * level) + 0.22 * lean));
          const l = Math.hypot(ax, ay);
          ((ax /= l), (ay /= l));
          depth = this.mass[i] / (w * w);
          long = 1.25 / tall;
          w *= tall;
        }
        depth *= fade;
        if (depth < 0.004) continue;
        const q = shown++ * 4,
          // The upper parts of the cloud stand in the sun, the lower ones in its shade.
          high = Math.min(1, Math.max(0, (this.place[p + 1] - this.floor[i]) / 2.6));
        ((a[q] = this.place[p]), (a[q + 1] = this.place[p + 1]), (a[q + 2] = this.place[p + 2]));
        ((a[q + 3] = w * 1.75), (b[q] = ax), (b[q + 1] = ay), (b[q + 2] = long), (b[q + 3] = depth));
        ((c[q] = this.floor[i]), (c[q + 1] = vapour ? 1 : 0.5 + 0.5 * high));
        ((c[q + 2] = this.seed[i] + Math.min(0.95, t)), (c[q + 3] = vapour ? 1 : 0));
      }
      return shown;
    }
  }
  const ALONG = 0.22; // repeats of the tile per metre of vapour

  // One pattern that repeats without a seam, 128 x 128:
  //   red, green  slope of the billows   blue  billows, rounded lobes   alpha  wisps, drawn threads
  function noiseTile(size = 128) {
    const data = new Uint8Array(size * size * 4),
      rand = (i, j, n, seed) => {
        const x = Math.sin((((i % n) + n) % n) * 127.1 + (((j % n) + n) % n) * 311.7 + seed * 74.7) * 43758.5453;
        return x - Math.floor(x);
      },
      value = (x, y, n, seed) => {
        const i = Math.floor(x * n),
          j = Math.floor(y * n),
          u = x * n - i,
          v = y * n - j,
          a = u * u * (3 - 2 * u),
          b = v * v * (3 - 2 * v);
        return (
          (rand(i, j, n, seed) * (1 - a) + rand(i + 1, j, n, seed) * a) * (1 - b) +
          (rand(i, j + 1, n, seed) * (1 - a) + rand(i + 1, j + 1, n, seed) * a) * b
        );
      },
      // Round heaps: how far the nearest of the scattered centres is.
      heaps = (x, y, n, seed) => {
        const i = Math.floor(x * n),
          j = Math.floor(y * n);
        let least = 4;
        for (let p = i - 1; p <= i + 1; p++)
          for (let q = j - 1; q <= j + 1; q++) {
            const dx = p + rand(p, q, n, seed) - x * n,
              dy = q + rand(p, q, n, seed + 5) - y * n;
            least = Math.min(least, dx * dx + dy * dy);
          }
        return Math.max(0, 1 - least);
      },
      relief = new Float32Array(size * size);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = x / size,
          v = y / size,
          bend = 0.05 * (value(u, v, 5, 21) - 0.5),
          U = (u + bend + 1) % 1,
          V = (v - bend + 1) % 1;
        relief[y * size + x] =
          0.3 * value(u, v, 4, 3) +
          0.36 * heaps(U, V, 5, 1) +
          0.22 * heaps(U, V, 11, 2) +
          0.12 * heaps(U, V, 23, 4);
        const turn = 0.16 * (value(u, v, 4, 31) - 0.5),
          p = (u + turn + 1) % 1,
          q = (v - turn + 1) % 1;
        data[(y * size + x) * 4 + 3] = Math.round(
          255 * Math.min(1, 0.5 * value(p, q, 5, 11) + 0.3 * value(p, q, 11, 12) + 0.2 * value(p, q, 23, 13)),
        );
      }
    let low = 1,
      high = 0;
    for (const r of relief) ((low = Math.min(low, r)), (high = Math.max(high, r)));
    const at = (x, y) => (relief[((y + size) % size) * size + ((x + size) % size)] - low) / (high - low);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const to = (y * size + x) * 4,
          slope = (d) => Math.max(0, Math.min(255, Math.round(128 + 127 * 5 * d)));
        data[to] = slope(at(x - 1, y) - at(x + 1, y));
        data[to + 1] = slope(at(x, y - 1) - at(x, y + 1));
        data[to + 2] = Math.round(255 * at(x, y));
      }
    return { data, size };
  }

  const vertex = /* glsl */ `
  attribute vec4 parcelPlace, parcelShape, parcelLight;
  uniform vec3 uRight, uUp;
  uniform vec2 uSlope;
  varying vec2 vAt, vTile;
  varying vec4 vShape, vState;
  void main() {
    vAt = position.xy;
    vShape = parcelShape;
    float pattern = floor(parcelLight.z)/256., aged = fract(parcelLight.z);
    bool steam = parcelLight.w > .5 && parcelLight.w < 1.5;
    vec2 turned = vec2(position.y*parcelShape.x*parcelShape.z-position.x*parcelShape.y,
      position.y*parcelShape.y*parcelShape.z+position.x*parcelShape.x)*parcelPlace.w;
    vec3 at = parcelPlace.xyz;
    if (parcelLight.w > 1.5) at += vec3(turned.x,dot(turned,uSlope)+.07,turned.y);
    else at += uRight*turned.x+uUp*turned.y;
    // The pattern of dust belongs to its parcel and rolls slowly through it. That of the vapour
    // runs along the whole stream.
    vTile = steam ? vec2(position.x*.2,pattern-position.y*parcelShape.z*parcelPlace.w*${ALONG})
      : position.yx*vec2(parcelShape.z,1.)*.115+vec2(pattern-.22*aged,pattern*5.37+.1*aged);
    vState = vec4((at.y-parcelLight.x)/parcelPlace.w,parcelLight.y,parcelLight.w,aged);
    vec4 seen = viewMatrix*vec4(at,1.);
    gl_Position = projectionMatrix*seen;
    if (parcelLight.w > 1.5) {
      // The snow is not flat. Its rises must not cut straight edges into the shade that lies on it.
      vec4 nearer = projectionMatrix*vec4(seen.xyz*(1.-min(.5,1.4/length(seen.xyz))),1.);
      gl_Position.z = nearer.z/nearer.w*gl_Position.w;
    }
  }`;
  const fragment = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uSun, uLit, uShade, uShadow;
  varying vec2 vAt, vTile;
  varying vec4 vShape, vState;
  void main() {
    float dome = 1.-dot(vAt,vAt);
    if (dome <= 0.) discard;
    vec4 big = texture2D(uNoise,vTile), fine = texture2D(uNoise,vTile*2.37+vec2(.31,.17)*vState.w);
    float steam = vState.z > .5 && vState.z < 1.5 ? 1. : 0.;
    float relief = mix(mix(big.b,fine.b,.3),mix(big.a,fine.a,.35),steam);
    // The rim is torn first. With age the tears reach further in, until only shreds are left.
    float torn = mix(mix(.62,.95,vState.w),1.02,steam);
    float body = max(0.,dome-torn*(1.-relief));
    float thick = body*body*(3.-2.*body)*(1.5+1.2*vState.w);
    float clear;
    vec3 color;
    if (vState.z > 1.5) {
      clear = exp(-1.5*thick*vShape.w);
      color = uShadow;
    } else {
      vec2 slope = mix(big.rg,fine.rg,.3)*2.-1.;
      vec2 q = vec2(vAt.x,vAt.y/vShape.z)*.62+vec2(slope.y,slope.x)*mix(.62,.3,steam);
      vec3 n = normalize(vec3(q.y*vShape.x-q.x*vShape.y,q.y*vShape.y+q.x*vShape.x,sqrt(dome)*.8+.2));
      clear = exp(-2.*thick*vShape.w*smoothstep(-.06,.6,vState.x));
      float facing = clamp(dot(n,uSun)*.6+.4,0.,1.);
      // Thin parts let the sun through toward a viewer who faces it.
      float through = pow(clamp(-uSun.z,0.,1.),2.)*(clear*.75+.25)*.6;
      color = mix(uShade,uLit,clamp((facing+through)*vState.y,0.,1.));
    }
    float alpha = 1.-clear;
    if (alpha < .003) discard;
    gl_FragColor = vec4(color,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

  // The parcels of one craft on the pages that draw with WebGL.
  //   count  parcels at most   shaded  also draw the shade they cast on the ground
  function cloud({ count, sun, lit, shade, shadow = [0, 0, 0], slope = [0, 0], faint = 0.06 }) {
    const { BufferGeometry, Color, DataTexture, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry,
      Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } = globalThis.BTKLibraries;
    const geometry = new InstancedBufferGeometry(),
      quad = new PlaneGeometry(2, 2),
      buffers = ["parcelPlace", "parcelShape", "parcelLight"].map((name) => {
        const a = new InstancedBufferAttribute(new Float32Array(count * 8), 4);
        return (a.setUsage(35048), geometry.setAttribute(name, a), a);
      }),
      puffs = [0, 1, 2].map(() => new Float32Array(count * 4));
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.attributes.position);
    geometry.instanceCount = 0;
    const { data, size } = (noiseTile.made ??= noiseTile()),
      noise = new DataTexture(data, size, size);
    noise.wrapS = noise.wrapT = 1000;
    noise.magFilter = 1006;
    noise.minFilter = 1008;
    noise.generateMipmaps = true;
    noise.needsUpdate = true;
    const sunward = new Vector3(...sun).normalize(),
      uniforms = {
        uNoise: { value: noise },
        uRight: { value: new Vector3(1, 0, 0) },
        uUp: { value: new Vector3(0, 1, 0) },
        uSun: { value: new Vector3(0, 0, 1) },
        uSlope: { value: new Vector2(...slope) },
        uLit: { value: new Color(...lit) },
        uShade: { value: new Color(...shade) },
        uShadow: { value: new Color(...shadow) },
      },
      material = new ShaderMaterial({
        uniforms,
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      });
    material.forceSinglePass = true;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 4;
    const turnTo = (camera) => {
      const e = camera.matrixWorld.elements,
        { uRight, uUp, uSun } = uniforms;
      (uRight.value.set(e[0], e[1], e[2]), uUp.value.set(e[4], e[5], e[6]));
      uSun.value.set(
        sunward.dot(uRight.value),
        sunward.dot(uUp.value),
        sunward.x * e[8] + sunward.y * e[9] + sunward.z * e[10],
      );
    };
    mesh.onBeforeRender = (renderer, scene, camera) => {
      turnTo(camera);
      material.uniformsNeedUpdate = true;
    };
    return {
      mesh,
      // Called with the camera that is about to draw. `hull`: what stands between parcels and sun.
      face(camera, parcels, gap, hull) {
        if (!parcels.alive) return (mesh.visible = false);
        camera.updateMatrixWorld();
        turnTo(camera);
        const { uRight, uUp } = uniforms;
        const [a, b, c] = puffs,
          [A, B, C] = buffers.map((buffer) => buffer.array),
          shown = parcels.draw(a, b, c, camera.position, uRight.value, uUp.value, gap);
        // Snow and vapour in the shadow of the hull get only the light of the sky.
        if (hull) {
          const sx = sunward.x / hull.rx,
            sy = sunward.y / hull.ry,
            sz = sunward.z / hull.rz,
            ss = sx * sx + sy * sy + sz * sz;
          for (let i = 0; i < shown * 4; i += 4) {
            const px = (hull.x - a[i]) / hull.rx,
              py = (hull.y - a[i + 1]) / hull.ry,
              pz = (hull.z - a[i + 2]) / hull.rz,
              along = (px * sx + py * sy + pz * sz) / ss;
            if (along <= 0) continue;
            const off = Math.hypot(px - sx * along, py - sy * along, pz - sz * along);
            c[i + 1] *= 0.2 + 0.8 * Math.min(1, Math.max(0, (off - 0.75) / 0.55));
          }
        }
        // Shadows first: the shade of a parcel lies where the sunlight through it meets the ground.
        // Every second parcel stands for two.
        let q = 0;
        for (let i = 0; i < shown * 4; i += 4) {
          if (!c[i + 3] && Math.floor(c[i + 2]) & 1) continue;
          const high = a[i + 1] - c[i],
            thin = ((c[i + 3] ? 0.6 : 0.35) * b[i + 3]) / (1 + 0.25 * high * high);
          if (thin < faint) continue;
          A[q] = a[i] - (sunward.x / sunward.y) * high;
          A[q + 1] = c[i];
          A[q + 2] = a[i + 2] - (sunward.z / sunward.y) * high;
          A[q + 3] = Math.min(4, a[i + 3] * Math.min(2, b[i + 2]));
          ((B[q] = b[i]), (B[q + 1] = b[i + 1]), (B[q + 2] = 1), (B[q + 3] = thin));
          ((C[q] = c[i]), (C[q + 1] = 0), (C[q + 2] = c[i + 2]), (C[q + 3] = 2));
          q += 4;
        }
        (A.set(a.subarray(0, shown * 4), q),
          B.set(b.subarray(0, shown * 4), q),
          C.set(c.subarray(0, shown * 4), q));
        q += shown * 4;
        for (const buffer of buffers) {
          buffer.clearUpdateRanges();
          buffer.addUpdateRange(0, q);
          buffer.needsUpdate = true;
        }
        geometry.instanceCount = q / 4;
        mesh.visible = q > 0;
      },
      dispose() {
        mesh.removeFromParent();
        (geometry.dispose(), material.dispose(), noise.dispose());
      },
    };
  }

  // Dust under craft whose flight is written in advance (the settlement). The same law, solved: with
  // dw = MIX v dt and v w = constant, w(t) = sqrt(w0^2 + 2 MIX v0 w0 t). Where a parcel is depends only
  // on when it left the ground, so the picture is the same after a pause, a jump or a slow frame.
  //   sources  x, z, size (lengths against those of an 18 t lander), share (thrust)   slots  parcels each
  function wash({ sources, slots, heightAt, sun, lit, shade, wind = [0.82, 0.37], settle = 0.45, laden = 1 }) {
    const n = sources.length * slots,
      LIFE = 5,
      STEP = 0.1,
      PAST = Math.ceil((LIFE + 1) / STEP) + 2,
      rand = (k) => {
        const x = Math.sin(k * 91.345 + 17.13) * 43758.5453;
        return x - Math.floor(x);
      },
      parcels = new AirParcels(n, 0, { wind, settle, heavy: 0, heightAt }),
      view = cloud({ count: n, sun, lit, shade, faint: Infinity }),
      past = sources.map(() => new Float32Array(PAST)),
      born = new Float64Array(n).fill(NaN),
      grounds = new Float32Array(n * 3),
      { place, speed, age, life, mass, first, floor, seed } = parcels;
    let camera = null,
      last = null,
      mark = 0;
    life.fill(LIFE);
    view.mesh.name = "landing-ground-wash";
    view.mesh.onBeforeRender = ((face) => (renderer, scene, eye) => {
      // A copy: while a scene is being moved on, its camera may stand anywhere.
      camera ??= { position: eye.position.clone(), matrixWorld: eye.matrixWorld.clone(), updateMatrixWorld() {} };
      camera.position.setFromMatrixPosition(eye.matrixWorld);
      camera.matrixWorld.copy(eye.matrixWorld);
      face(renderer, scene, eye);
    })(view.mesh.onBeforeRender);
    return {
      mesh: view.mesh,
      parcels,
      // loads: how hard each jet works the ground now, 0..1
      update(seconds, loads) {
        if (last === null || seconds < last || seconds - last > 1) {
          for (const row of past) row.fill(0);
          mark = Math.floor(seconds / STEP);
        }
        for (const now = Math.floor(seconds / STEP); mark <= now; mark++)
          past.forEach((row, j) => (row[mark % PAST] = loads[j]));
        last = seconds;
        let alive = 0;
        for (let i = 0; i < n; i++) {
          const j = Math.floor(i / slots),
            { x, z, size } = sources[j],
            turnover = seconds / LIFE - (i % slots) / slots,
            round = Math.floor(turnover),
            t = (turnover - round) * LIFE,
            birth = Math.floor((seconds - t) / STEP),
            load = birth < 0 || mark - birth > PAST ? 0 : past[j][birth % PAST];
          age[i] = load > 0.03 ? t : LIFE;
          if (!(load > 0.03)) continue;
          alive++;
          const k = round * n + i,
            turn = k * 2.399963 + 0.7 * rand(k),
            c = Math.cos(turn),
            s = Math.sin(turn),
            r0 = size * (1.3 + 1.4 * rand(k + 0.31)),
            v0 = size * (6.5 + 6 * rand(k + 0.57)) * (0.4 + 0.6 * load),
            w0 = size * (1.5 + 0.9 * rand(k + 0.83)),
            w = Math.sqrt(w0 * w0 + 0.2 * v0 * w0 * t) + 0.05 * t,
            far = (w - w0 - 0.05 * t) / 0.1,
            X = x + c * (r0 + far) + wind[0] * 0.6 * t,
            Z = z + s * (r0 + far) + wind[1] * 0.6 * t,
            reach = 10 * (Math.sqrt(w0 * w0 + v0 * w0) - w0);
          if (born[i] !== round) {
            born[i] = round;
            first[i] = w0;
            seed[i] = (k * 97) % 4096;
            for (let m = 0; m < 3; m++) {
              const d = r0 + (reach * m) / 2;
              grounds[i * 3 + m] = heightAt(x + c * d, z + s * d);
            }
          }
          const along = Math.min(1.999, (2 * far) / reach),
            m = Math.floor(along),
            v = (v0 * w0) / w;
          floor[i] = grounds[i * 3 + m] + (grounds[i * 3 + m + 1] - grounds[i * 3 + m]) * (along - m);
          place[i * 4 + 3] = w;
          place.set([X, 0, Z], i * 4);
          speed.set([c * v, 0, s * v], i * 3);
          mass[i] =
            size * size * (1.5 + 3.2 * rand(k + 0.47)) * (0.75 + 0.45 * Math.sin(3 * turn + 1.3)) *
            load * laden * Math.exp((-settle * t) / (1.5 * w));
          // Some of it is thrown higher at the front.
          place[i * 4 + 1] =
            floor[i] + 0.9 * parcels.tall(i) * w + 0.3 * rand(k + 0.13) ** 3 * far * Math.exp(-settle * t * 0.4);
        }
        parcels.alive = alive;
        // Sorted for the camera of the picture before; turned to the right one when drawn.
        if (camera && alive) view.face(camera, parcels, 1);
        if (!(camera && view.mesh.visible)) view.mesh.geometry.instanceCount = 0;
        // Shown even when this camera sees none of it: that is how it learns of another camera.
        view.mesh.visible = !camera || alive > 0;
      },
      dispose: view.dispose,
    };
  }

  globalThis.BTKLandingAir = Object.freeze({ AirParcels, noiseTile, ALONG, cloud, wash });
})();
