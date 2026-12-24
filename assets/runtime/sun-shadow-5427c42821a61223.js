/*
 * 해 그림자의 범위 맞추기 · 정착지와 엔딩
 *
 * 해는 멀리 있으므로 물체와 그 그림자는 해에서 보면 같은 자리에 겹칩니다. 그래서 화면에 보이는 물체(또는
 * 그 그림자가 화면에 걸리는 물체)만 감싸는 사각형을 구하면 필요한 그림자가 모두 그 안에 들어옵니다.
 * 고정된 넓은 범위 대신 이 사각형을 쓰면 같은 크기의 그림자 지도로 훨씬 촘촘한 그림자가 나오고, 범위
 * 밖의 물체는 그림자 지도에 그리지 않습니다.
 *
 * 카메라 가까이 물체가 있으면 지도를 좌우로 나눕니다. 왼쪽은 가까운 물체, 오른쪽은 보이는 물체 전부입니다.
 *
 * 쓰는 곳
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
   * split          true: near casters get their own half of the map (needs the shader of the
   *                settlement runtime), false: one box
   * whole          true: every caster of the site, wherever the camera looks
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
      fits = 0;
    const nearMatrix = shadow.matrix.clone();
    // inner: meshes well inside the near box. Their shadows never reach the wide half, so it leaves them out.
    // faint: far small parts whose shadow would be two or three pixels wide.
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
      if (mesh.isInstancedMesh) {
        mesh.computeBoundingSphere();
        sphere = mesh.boundingSphere;
      } else {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        sphere = mesh.geometry.boundingSphere;
      }
      spheres.set(mesh, { version, geometry: mesh.geometry, sphere });
      return sphere;
    }

    // Casters whose body or shadow may be on the screen: [distance, u, v, radius, mesh].
    function visibleCasters(view) {
      const planes = whole ? [] : viewPlanes(view),
        eye = view.position,
        found = [];
      const visit = (node) => {
        if (!node.visible) return;
        if (node.isMesh && node.castShadow) {
          const sphere = sphereOf(node),
            e = node.matrixWorld.elements,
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
              found.push([Math.max(1, distance), a, b, r, node]);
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
      const [left, right, bottom, top] = boxes[index];
      Object.assign(camera, { left, right, bottom, top });
      camera.updateProjectionMatrix();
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
        const casters = visibleCasters(view);
        if (!casters.length) return false;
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
        faint = new Set();
        if (!whole) for (const [d, , , r, mesh] of casters) if (r < FAINT * d) faint.add(mesh);
        if (near) {
          const [a, b, c, d] = boxes[0],
            rim = 0.1;
          const du = (b - a) * rim,
            dv = (d - c) * rim;
          for (const [, x, y, r, mesh] of casters)
            if (x - r > a + du && x + r < b - du && y - r > c + dv && y + r < d - dv) inner.add(mesh);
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
      },
      snapshot: () => ({
        parts: count,
        fits,
        metres: boxes.filter(Boolean).map((b) => [b[1] - b[0], b[3] - b[2]].map((x) => +x.toFixed(1))),
      }),
    };
  }

  window.BTKSunShadow = Object.freeze({ createFit });
})();
