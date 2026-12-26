/*
 * 해 그림자 · 행성 4와 정착지, 엔딩
 *
 * 1. 범위 맞추기 (createFit)
 *
 * 해는 멀리 있으므로 물체와 그 그림자는 해에서 보면 같은 자리에 겹칩니다. 그래서 화면에 보이는 물체(또는
 * 그 그림자가 화면에 걸리는 물체)만 감싸는 사각형을 구하면 필요한 그림자가 모두 그 안에 들어옵니다.
 * 고정된 넓은 범위 대신 이 사각형을 쓰면 같은 크기의 그림자 지도로 훨씬 촘촘한 그림자가 나오고, 범위
 * 밖의 물체는 그림자 지도에 그리지 않습니다.
 *
 * 카메라 가까이 물체가 있으면 지도를 좌우로 나눕니다. 왼쪽은 가까운 물체, 오른쪽은 보이는 물체 전부입니다.
 *
 * 2. 그림자의 가장자리 (installPenumbra, setPenumbra)
 *
 * 해는 점이 아니라 원반이므로, 물체가 땅에서 멀수록 그림자의 가장자리가 넓게 번집니다. 화면의 점마다 해를 가리는
 * 물체까지의 거리를 지도에서 읽어 번지는 폭을 정합니다. 땅에 닿은 물체처럼 번지는 폭이 지도의 한 칸보다 좁으면,
 * 둘레 아홉 칸을 매끄러운 무게로 더해 계단이 보이지 않게 합니다.
 *   물리: 번지는 폭 = 거리 x 해의 지름각. 해는 멀리 있으므로 지도의 깊이가 곧 거리입니다.
 *   근사: 해의 반지름각 0.45도, 가리는 물체의 거리는 찾은 값의 평균입니다.
 *   연출: 먼지 낀 공기가 해 둘레 4도 안에서 흩뜨리는 빛을 4분의 1로 두었습니다.
 *
 * 쓰는 곳
 *   planet-04.html    탐사선과 로버. 카메라를 따라 다시 맞춥니다.
 *   settlement-*.js   arrival.html과 terraform.html. 카메라를 따라 다시 맞춥니다.
 *   end.html          모든 물체를 감싸는 범위로 한 번 맞춥니다.
 */
(() => {
  "use strict";

  const STEP = 1.25, // sizes of the box: powers of this, so that small moves change nothing
    PAD = 1.08, // free rim around the casters
    INTERVAL = 0.2, // seconds of scene time between two looks at the casters
    FAINT = 0.0025, // radius over distance, about 3 pixels on a 1080-line screen
    SITE = 320; // m from the middle of the site; ships in the sky and stages elsewhere stay out

  const FEW = 64; // instanced meshes up to this many pieces are looked at piece by piece

  const grow = (box, u, v, r) => {
    if (u - r < box[0]) box[0] = u - r;
    if (u + r > box[1]) box[1] = u + r;
    if (v - r < box[2]) box[2] = v - r;
    if (v + r > box[3]) box[3] = v + r;
  };
  const empty = () => [Infinity, -Infinity, Infinity, -Infinity];
  const sized = (length) => STEP ** Math.ceil(Math.log(length * PAD) / Math.log(STEP));
  const inside = (box, need) =>
    box && need[0] >= box[0] && need[1] <= box[1] && need[2] >= box[2] && need[3] <= box[3];

  /*
   * light, scene   the sun (DirectionalLight) and the scene
   * floor          lowest ground under the site, m
   * split          true: near casters get their own half of the map, false: one box
   * whole          true: every caster of the site, wherever the camera looks
   * A mesh with userData.shadowRange casts only within so many metres of the camera.
   */
  function createFit({ light, scene, floor, split = false, whole = false }) {
    const shadow = light.shadow,
      camera = shadow.camera;
    const drawMatrices = shadow.updateMatrices;
    const spheres = new WeakMap();
    // Axes of the light: u and v span the map, s points to the sun.
    const s = [0, 1, 0],
      u = [1, 0, 0],
      v = [0, 0, 1];
    const origin = [0, 0, 0];
    let boxes = [null, null],
      count = 0,
      lastAt = null,
      lastView = null,
      tallest = 0, // farthest any caster in view stands from the ground, along the sunlight
      fits = 0;
    const nearMatrix = shadow.matrix.clone();
    // The wide half has a camera of its own: three.js sends a projection to the graphics card only when the
    // camera is another one than before, so a single camera would draw the wide half with the near box.
    const wideCamera = split ? camera.clone() : null;
    // inner: meshes well inside the near box. Their shadows never reach the wide half, so it leaves them out.
    // faint: far small parts whose shadow would be two or three pixels wide, or out of their range.
    const frustum = shadow.getFrustum(),
      holds = frustum.intersectsObject;
    let inner = new Set(),
      faint = new Set(),
      drawing = 0;
    frustum.intersectsObject = function (object) {
      if (count && (faint.has(object) || (drawing === 1 && inner.has(object)))) return false;
      return holds.call(this, object);
    };

    function readAxes() {
      const a = light.position,
        b = light.target.position;
      let l = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      s[0] = (a.x - b.x) / l;
      s[1] = (a.y - b.y) / l;
      s[2] = (a.z - b.z) / l;
      l = Math.hypot(s[2], s[0]);
      u[0] = s[2] / l;
      u[1] = 0;
      u[2] = -s[0] / l;
      v[0] = s[1] * u[2] - s[2] * u[1];
      v[1] = s[2] * u[0] - s[0] * u[2];
      v[2] = s[0] * u[1] - s[1] * u[0];
      origin[0] = a.x;
      origin[1] = a.y;
      origin[2] = a.z;
    }

    // Six planes of the view, inside positive.
    function viewPlanes(view) {
      view.updateMatrixWorld();
      const p = view.projectionMatrix.elements,
        w = view.matrixWorldInverse.elements,
        m = new Array(16);
      for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++)
          m[c * 4 + r] =
            p[r] * w[c * 4] + p[4 + r] * w[c * 4 + 1] + p[8 + r] * w[c * 4 + 2] + p[12 + r] * w[c * 4 + 3];
      const planes = [];
      for (let axis = 0; axis < 2; axis++)
        for (const sign of [1, -1]) {
          const plane = [0, 1, 2, 3].map((c) => m[c * 4 + 3] + sign * m[c * 4 + axis]);
          const l = Math.hypot(plane[0], plane[1], plane[2]);
          planes.push(plane.map((x) => x / l));
        }
      return planes;
    }

    function sphereOf(mesh) {
      const version = mesh.isInstancedMesh ? mesh.instanceMatrix.version + mesh.count / 1e6 : 0;
      const known = spheres.get(mesh);
      if (known && known.version === version && known.geometry === mesh.geometry) return known.sphere;
      let sphere;
      if (mesh.isInstancedMesh && !spread(mesh)) {
        mesh.computeBoundingSphere();
        sphere = mesh.boundingSphere;
      } else {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        sphere = mesh.geometry.boundingSphere;
      }
      spheres.set(mesh, { version, geometry: mesh.geometry, sphere });
      return sphere;
    }

    // Matrix and sphere of each piece of a mesh. A few posts far apart must not count as one huge body.
    const piece = light.matrixWorld.clone();
    const spread = (mesh) => mesh.isInstancedMesh && mesh.count <= FEW;
    function pieceOf(mesh, i) {
      if (!spread(mesh)) return mesh.matrixWorld.elements;
      mesh.getMatrixAt(i, piece);
      return piece.premultiply(mesh.matrixWorld).elements;
    }

    // Casters whose body or shadow may be on the screen: [distance, u, v, radius, mesh, way to the ground].
    function visibleCasters(view) {
      const planes = whole ? [] : viewPlanes(view),
        eye = view.position,
        found = [];
      const visit = (node) => {
        if (!node.visible) return;
        const pieces = !(node.isMesh && node.castShadow) ? 0 : spread(node) ? node.count : 1;
        for (let i = 0; i < pieces; i++) {
          const sphere = sphereOf(node),
            e = pieceOf(node, i),
            c = sphere.center;
          const x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12],
            y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13],
            z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
          const r =
            sphere.radius *
            Math.sqrt(
              Math.max(
                e[0] * e[0] + e[1] * e[1] + e[2] * e[2],
                e[4] * e[4] + e[5] * e[5] + e[6] * e[6],
                e[8] * e[8] + e[9] * e[9] + e[10] * e[10],
              ),
            );
          const dx = x - origin[0],
            dy = y - origin[1],
            dz = z - origin[2];
          const a = dx * u[0] + dy * u[1] + dz * u[2],
            b = dx * v[0] + dy * v[1] + dz * v[2];
          if (r > 0 && Math.abs(a) + r < SITE && Math.abs(b) + r < SITE) {
            const reach = Math.max(0, y + r - floor) / s[1];
            const fx = x - s[0] * reach,
              fy = y - s[1] * reach,
              fz = z - s[2] * reach;
            const seen = planes.every(
              (p) =>
                p[0] * x + p[1] * y + p[2] * z + p[3] > -r ||
                p[0] * fx + p[1] * fy + p[2] * fz + p[3] > -r,
            );
            if (seen) {
              const distance = Math.hypot(x - eye.x, y - eye.y, z - eye.z) - r;
              found.push([Math.max(1, distance), a, b, r, node, reach]);
            }
          }
        }
        for (const child of node.children) visit(child);
      };
      visit(scene);
      return found;
    }

    const boxOf = (casters) => {
      const box = empty();
      for (const [, a, b, r] of casters) grow(box, a, b, r);
      return box;
    };

    // Keeps the present box while it holds everything and is not much too large.
    function settle(index, need, width, height) {
      const now = boxes[index],
        w = sized(need[1] - need[0]),
        h = sized(need[3] - need[2]);
      if (inside(now, need) && now[1] - now[0] <= w * STEP * 1.01 && now[3] - now[2] <= h * STEP * 1.01)
        return false;
      const du = w / width,
        dv = h / height;
      const cu = Math.round((need[0] + need[1]) / 2 / du) * du,
        cv = Math.round((need[2] + need[3]) / 2 / dv) * dv;
      boxes[index] = [cu - w / 2, cu + w / 2, cv - h / 2, cv + h / 2];
      return true;
    }

    function aim(index) {
      const [left, right, bottom, top] = boxes[index],
        { near, far } = camera;
      shadow.camera = index ? wideCamera : camera;
      Object.assign(shadow.camera, { near, far, left, right, bottom, top });
      shadow.camera.updateProjectionMatrix();
    }

    // The renderer calls this once for each part of the map, the near part first.
    shadow.updateMatrices = function (sun, part = 0) {
      drawing = part;
      if (!count) return drawMatrices.call(this, sun);
      if (count === 1) {
        aim(0);
        return drawMatrices.call(this, sun);
      }
      aim(part);
      drawMatrices.call(this, sun);
      // Shaders start from the near box; the wide one follows from it (shadow.outer).
      if (part === 0) nearMatrix.copy(this.matrix);
      else this.matrix.copy(nearMatrix);
    };

    function publish() {
      const [a, b] = boxes,
        size = shadow.mapSize,
        two = count === 2;
      const w = a[1] - a[0],
        h = a[3] - a[2];
      shadow._viewportCount = count;
      shadow._viewports[0].set(0, 0, two ? 0.5 : 1, 1);
      if (split) {
        shadow._viewports[1] ??= shadow._viewports[0].clone();
        shadow._viewports[1].set(0.5, 0, 0.5, 1);
        shadow.outer ??= shadow._viewports[0].clone();
        if (two) {
          const bw = b[1] - b[0],
            bh = b[3] - b[2];
          shadow.outer.set(w / bw, h / bh, (a[0] - b[0]) / bw, (a[2] - b[2]) / bh);
        } else shadow.outer.set(0, 0, 0, 0);
      }
      const texel = Math.max(w / (size.x * (two ? 0.5 : 1)), h / size.y);
      shadow.bias = (-texel * 1.2) / (camera.far - camera.near);
      shadow.normalBias = texel * 1.5;
      shadow.box = { left: a[0], right: a[1], bottom: a[2], top: a[3], near: camera.near, far: camera.far, zoom: 1 };
      aim(0);
      fits++;
    }

    return {
      // Returns true when the box changed and the map has to be drawn again.
      update(view, time) {
        const q = view.quaternion,
          p = view.position;
        const cut =
          !lastView ||
          Math.hypot(p.x - lastView[0], p.y - lastView[1], p.z - lastView[2]) > 2 ||
          Math.abs(q.x * lastView[3] + q.y * lastView[4] + q.z * lastView[5] + q.w * lastView[6]) < 0.9995;
        if (!cut && lastAt !== null && time >= lastAt && time - lastAt < INTERVAL) return false;
        lastAt = time;
        lastView = [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
        readAxes();
        scene.updateMatrixWorld();
        const seen = visibleCasters(view),
          strong = ([distance, , , r, mesh]) =>
            r >= FAINT * distance && distance <= (mesh.userData.shadowRange ?? Infinity),
          casters = whole ? seen : seen.filter(strong);
        const plain = new Set(casters.map((c) => c[4]));
        faint = new Set(seen.map((c) => c[4]).filter((mesh) => !plain.has(mesh)));
        if (!casters.length) return false;
        tallest = Math.max(...casters.map((c) => c[5]));
        const all = boxOf(casters),
          size = shadow.mapSize;
        let near = null;
        if (split) {
          const closest = casters.reduce((d, c) => Math.min(d, c[0]), Infinity);
          if (closest < 60) {
            near = boxOf(casters.filter((c) => c[0] <= Math.max(30, 3 * closest)));
            const share = Math.max(
              (near[1] - near[0]) / (all[1] - all[0]),
              (near[3] - near[2]) / (all[3] - all[2]),
            );
            if (share > 0.5) near = null;
          }
        }
        const parts = near ? 2 : 1;
        let changed = parts !== count;
        if (changed) boxes = [null, null];
        count = parts;
        if (settle(0, near ?? all, size.x / parts, size.y)) changed = true;
        if (near && settle(1, all, size.x / 2, size.y)) changed = true;
        inner = new Set();
        if (near) {
          const [a, b, c, d] = boxes[0],
            rim = 0.1;
          const du = (b - a) * rim,
            dv = (d - c) * rim;
          inner = plain;
          for (const [, x, y, r, mesh] of casters)
            if (x - r < a + du || x + r > b - du || y - r < c + dv || y + r > d - dv) inner.delete(mesh);
        }
        if (changed) publish();
        return changed;
      },
      // Back to a box that other code sets.
      release() {
        if (!count) return;
        count = 0;
        boxes = [null, null];
        lastView = lastAt = null;
        shadow._viewportCount = 1;
        shadow._viewports[0].set(0, 0, 1, 1);
        shadow.outer?.set(0, 0, 0, 0);
        shadow.box = null;
        shadow.camera = camera;
      },
      get reach() {
        return tallest;
      },
      snapshot: () => ({
        parts: count,
        fits,
        metres: boxes.filter(Boolean).map((b) => [b[1] - b[0], b[3] - b[2]].map((x) => +x.toFixed(1))),
      }),
    };
  }

  const SUN = {
      radius: Math.tan((0.45 * Math.PI) / 180),
      aureole: Math.tan((4 * Math.PI) / 180),
      aureoleShare: 0.25,
    },
    // Readings of the map: to look for what stands in the light, over the disc, over the aureole.
    TAPS = { high: [9, 24, 20], mid: [8, 20, 16], low: [4, 8, 6] };
  // The nine texels round a point: the middle and the corners, read everywhere, and the sides, read near an edge only.
  const FIVE = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]],
    SIDES = [[0, -1], [-1, 0], [1, 0], [0, 1]];

  // Puts the filter into the shaders of three.js. To be called before the first material compiles,
  // with renderer.shadowMap.type = BasicShadowMap. Returns false when the shaders are not the
  // expected ones; the page then keeps the stock filter.
  function installPenumbra(chunks, tier) {
    const [search, core, halo] = TAPS[tier] || TAPS.low;
    const narrow = tier === "low" ? "3.0" : "1.0";
    const struct = /(struct DirectionalLightShadow \{[^}]*?vec2 shadowMapSize;)/;
    const call =
      "getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )";
    const {
      shadowmap_pars_fragment: frag,
      shadowmap_pars_vertex: vert,
      lights_fragment_begin: lit,
    } = chunks;
    if (!struct.test(frag) || !struct.test(vert) || !lit.includes(call)) return false;
    const field = "$1\n\t\t\tvec4 shadowPenumbra;\n\t\t\tvec4 shadowOuter;";
    const args =
      "sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 penumbra, vec4 outer, vec4 shadowCoord";
    const pass =
      "{ return getShadow( shadowMap, shadowMapSize, shadowIntensity, shadowBias, shadowRadius, shadowCoord ); }";
    const column = ["w0.x", "w1.x", "w2.x"],
      line = ["w0.y", "w1.y", "w2.y"];
    const read = (texels) =>
      texels
        .map(
          ([x, y]) => `uv = ( cell + vec2( ${x}.0, ${y}.0 ) ) / shadowMapSize;
	dz = z + dot( tilt, uv - shadowCoord.xy ) - textureLod( shadowMap, uv, 0.0 ).r;
	if ( dz > 0.0 ) { found += 1.0; gap += dz; } else near += ${column[x + 1]} * ${line[y + 1]};`,
        )
        .join("\n\t");
    chunks.shadowmap_pars_vertex = vert.replace(struct, field);
    chunks.shadowmap_pars_fragment =
      frag.replace(struct, field) +
      `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
#if defined( SHADOWMAP_TYPE_BASIC )
float penumbraNoise( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
// The next direction of a spiral, one golden angle further.
vec2 penumbraTurn( vec2 d ) { return vec2( -0.7373688780783197 * d.x - 0.6754902942615238 * d.y, 0.6754902942615238 * d.x - 0.7373688780783197 * d.y ); }
// penumbra.x: core radius (u) per unit depth = tan(sun radius) * depthRange / width
// penumbra.y: width / height   penumbra.z: deepest occluder gap searched   penumbra.w: aureole / sun radius
// outer: 0 = one box fills the map. Otherwise the left half holds the box around the near objects, the right
// half the box around everything in view, and outer.xy, outer.zw scale and shift the first into the second.
float getShadowPenumbra( ${args} ) {
	shadowCoord.xyz /= shadowCoord.w;
	shadowCoord.z += shadowBias;
	vec3 sx = dFdx( shadowCoord.xyz ), sy = dFdy( shadowCoord.xyz );
	float turn = penumbraNoise( gl_FragCoord.xy ), share = 1.0, half0 = 0.0;
	if ( outer.x > 0.0 ) {
		share = 0.5;
		vec2 rim = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
		if ( min( rim.x, rim.y ) < 0.03 + 0.05 * turn ) {
			shadowCoord.xy = shadowCoord.xy * outer.xy + outer.zw;
			sx.xy *= outer.xy;
			sy.xy *= outer.xy;
			penumbra.x *= outer.x;
			penumbra.y *= outer.y / outer.x;
			shadowCoord.z += shadowBias * ( 2.2 / outer.x - 1.0 );
			half0 = 0.5;
			rim = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
			if ( min( rim.x, rim.y ) < 0.015 ) return 1.0;
		}
	}
	// The ground leans against the light: its own depth at the places read beside the point.
	float det = sx.x * sy.y - sx.y * sy.x;
	vec2 tilt = abs( det ) > 1e-14 ? vec2( sy.y * sx.z - sx.y * sy.z, sx.x * sy.z - sy.x * sx.z ) / det : vec2( 0.0 );
	if ( any( lessThan( shadowCoord.xy, vec2( 0.0 ) ) ) || any( greaterThan( shadowCoord.xyz, vec3( 1.0 ) ) ) ) return 1.0;
	float z = shadowCoord.z, texel = 1.0 / ( shadowMapSize.x * share );
	vec2 aspect = vec2( share, penumbra.y );
	if ( penumbra.x > 0.0 ) tilt *= min( 1.0, 4.0 * ${SUN.radius.toFixed(7)} / penumbra.x / max( length( tilt ), 1e-6 ) );
	else tilt = vec2( 0.0 );
	tilt.x /= share;
	shadowCoord.x = shadowCoord.x * share + half0;

	// Nine texels round the point, weighted as a quadratic B-spline: an edge without steps.
	vec2 cell = floor( shadowCoord.xy * shadowMapSize ) + 0.5, f = shadowCoord.xy * shadowMapSize - cell;
	vec2 w0 = 0.5 * ( 0.5 - f ) * ( 0.5 - f ), w2 = 0.5 * ( 0.5 + f ) * ( 0.5 + f ), w1 = 1.0 - w0 - w2;
	float near = 0.0, found = 0.0, gap = 0.0, dz;
	vec2 uv;
	${read(FIVE)}
	// No edge here can be wider than a few texels: the nine are enough.
	float reach = penumbra.x * penumbra.w, widest = reach * min( z, penumbra.z );
	if ( widest < ${narrow} * texel ) {
		if ( found == 0.0 ) return 1.0;
		${read(SIDES)}
		return mix( 1.0, near, shadowIntensity );
	}

	// Farther out, in growing steps: something at distance dz can shade this point only from inside its cone.
	float r = 1.6 * texel, grow = pow( max( widest, 4.0 * texel ) / r, 1.0 / ${search}.0 );
	r *= pow( grow, turn );
	vec2 way = vec2( cos( turn * PI2 ), sin( turn * PI2 ) );
	for ( int i = 0; i < ${search}; i ++ ) {
		uv = way * r * aspect;
		way = penumbraTurn( way );
		dz = z + dot( tilt, uv ) - textureLod( shadowMap, shadowCoord.xy + uv, 0.0 ).r;
		if ( dz > 0.0 && r <= reach * dz + texel ) { found += 1.0; gap += dz; }
		r *= grow;
	}
	if ( found == 0.0 ) return 1.0;
	if ( found > ${search + FIVE.length}.0 - 0.5 ) return 1.0 - shadowIntensity; // everything round it is dark
	${read(SIDES)}
	gap /= found;
	float shadow = near, wide = smoothstep( 1.0, 2.0, penumbra.x * gap / texel );
	if ( wide > 0.0 ) {
		float sum = 0.0;
		for ( int i = 0; i < ${core}; i ++ ) {
			uv = way * sqrt( ( float( i ) + 0.5 ) / ${core}.0 ) * penumbra.x * gap * aspect;
			way = penumbraTurn( way );
			sum += step( z + dot( tilt, uv ), textureLod( shadowMap, shadowCoord.xy + uv, 0.0 ).r );
		}
		shadow = mix( near, sum / ${core}.0, wide );
	}
	vec2 around = max( reach * gap, texel ) * aspect;
	float aureole = 0.0;
	for ( int i = 0; i < ${halo}; i ++ ) {
		uv = way * sqrt( ( float( i ) + 0.5 ) / ${halo}.0 ) * around;
		way = penumbraTurn( way );
		aureole += step( z + dot( tilt, uv ), textureLod( shadowMap, shadowCoord.xy + uv, 0.0 ).r );
	}
	shadow = mix( shadow, aureole / ${halo}.0, ${SUN.aureoleShare.toFixed(3)} );
	return mix( 1.0, shadow, shadowIntensity );
}
#elif defined( SHADOWMAP_TYPE_PCF )
float getShadowPenumbra( ${args.replace("sampler2D", "sampler2DShadow")} ) ${pass}
#else
float getShadowPenumbra( ${args} ) ${pass}
#endif
#endif`;
    chunks.lights_fragment_begin = lit.replace(
      call,
      call
        .replace("getShadow(", "getShadowPenumbra(")
        .replace(
          "directionalLightShadow.shadowRadius,",
          "directionalLightShadow.shadowRadius, directionalLightShadow.shadowPenumbra, directionalLightShadow.shadowOuter,",
        ),
    );
    return true;
  }
  // reach: longest way from a caster to the ground, m along the sunlight; 0: edges one texel wide.
  function setPenumbra(light, reach) {
    const shadow = light.shadow,
      box = shadow.box ?? shadow.camera;
    const p = (shadow.penumbra ??= shadow._viewports[0].clone());
    if (!(reach > 0)) {
      p.set(0, 0, 0, 0);
      return;
    }
    const width = (box.right - box.left) / box.zoom,
      height = (box.top - box.bottom) / box.zoom,
      depth = box.far - box.near;
    p.set(
      (SUN.radius * depth) / width,
      width / height,
      Math.min(1, reach / depth),
      SUN.aureole / SUN.radius,
    );
  }

  window.BTKSunShadow = Object.freeze({ createFit, installPenumbra, setPenumbra });
})();
