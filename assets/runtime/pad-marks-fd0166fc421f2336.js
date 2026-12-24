/*
 * 착륙 발판이 눌린 자국 · 행성 4의 정착지
 *
 * TR-Q1, TR-Q2, TR-Q3, H-01, CRADLE의 발판이 눈 덮인 분지에 남기는 자국을 만듭니다.
 * 발판 둘레의 지면을 네모나게 잘라 내고, 눌린 바닥과 깨져 기운 눈 껍질을 가진 둥근 조각을 끼웁니다.
 * 조각은 지면과 같은 재질을 쓰므로 이음매가 보이지 않습니다. planet-04.html의 착륙 자국과 같은 계산입니다.
 *
 * 쓰는 곳   settlement-*.js (arrival, terraform), end.html
 *
 * 물리: 발판 하중 = 착륙 질량 x 중력 / 발판 수. 접지 압력 = 하중 / 발판 면적. 눈은 되살아나지 않습니다.
 * 근사: 깊이는 눈 껍질 5.5cm를 뚫은 뒤 Bekker의 압력과 침하의 관계식으로 구합니다. 질량, 닿는 속도,
 *       껍질의 두께와 눈의 단단한 정도는 가정입니다.
 * 연출: 껍질이 갈라지는 무늬와 눌린 눈의 색.
 */
(() => {
  "use strict";
  const GRAVITY = 0.8 * 9.81;
  const CRUST = 0.055;
  // Sinkage of a pad, m. mass kg, radius m; stop: speed in m/s that the 0.11 m stroke of the
  // legs takes up at the touchdown. Wong's n and kc for snow, kphi raised for a wind-packed bed.
  function padSinkage(mass, pads, radius, stop = 0) {
    const load = (mass * (GRAVITY + stop ** 2 / (2 * 0.11))) / pads / 1e3,
      pressure = load / (Math.PI * radius ** 2);
    return CRUST + Math.pow(pressure / (4.37 / radius + 3e3), 1 / 1.6);
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smoothstep = (x, a, b) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // Share of the depth, ms after the touchdown: the crust flexes and holds, then punches
  // through, then the snow below compacts.
  function penetration(ms) {
    const t = Math.max(0, ms);
    if (t >= 1e3) return 1;
    if (t < 150) return (0.1 * t) / 150;
    if (t < 220) {
      const x = (t - 150) / 70;
      return 0.1 + 0.78 * x * x * x * (x * (x * 6 - 15) + 10);
    }
    return 0.88 + 0.12 * smoothstep(t, 220, 1e3);
  }
  // Eighth turns keep the corners of the square patch covered. The first craft, TR-Q1, keeps the
  // pattern that planet 4 left. The same rule stands in the shader.
  const turnOf = (id) => (id < 4 ? 0 : (((id * 3) % 8) * Math.PI) / 4);
  // The crust round each pad breaks into nine plates: [start angle, radius of the straight outer
  // break, share of the depth its inner edge is dragged down, length of the crack beside it].
  const PAD_PLATES = 9,
    PAD_EDGE = 0.935;
  function breakCrust(T) {
    let seed = 90217;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    return Array.from({ length: 4 * PAD_PLATES }, (_, i) => {
      const j = i % PAD_PLATES,
        whole = next() < 0.22;
      return new T.Vector4(
        -Math.PI + ((j + 0.5 + 0.62 * (next() - 0.5)) * 2 * Math.PI) / PAD_PLATES,
        1.1 + 0.42 * next(),
        whole ? 0.04 : 0.2 + 0.4 * next(),
        0.2 + 0.55 * next(),
      );
    });
  }
  function carveGround(T, { mesh, xs, zs, segments }, feet, plates, material, tier) {
    const row = segments + 1,
      src = mesh.geometry,
      names = ["position", "normal", "color", "basinOcclusion", "basinSunlight"],
      data = names.map(() => []),
      place = [], // centre x, z, size against a 0.9 m pad, number of the foot
      index = [],
      cellOf = (axis, v) => {
        let i = 0;
        while (i < segments - 1 && axis[i + 1] <= v) i++;
        return i;
      },
      // Every attribute between the corners of one cell, on its own two triangles.
      add = (ix, iz, fx, fz, foot) => {
        const a = iz * row + ix,
          b = a + row,
          w =
            fx + fz <= 1
              ? [
                  [a, 1 - fx - fz],
                  [a + 1, fx],
                  [b, fz],
                ]
              : [
                  [b + 1, fx + fz - 1],
                  [b, 1 - fx],
                  [a + 1, 1 - fz],
                ];
        names.forEach((name, n) => {
          const { array, itemSize } = src.attributes[name];
          for (let k = 0; k < itemSize; k++) {
            let v = 0;
            for (const [i, share] of w) v += array[i * itemSize + k] * share;
            data[n].push(v);
          }
        });
        place.push(foot.x, foot.z, foot.k, foot.id);
        return data[0].length / 3 - 1;
      },
      at = (x, z, foot) => {
        const ix = cellOf(xs, x),
          iz = cellOf(zs, z);
        return add(
          ix,
          iz,
          (x - xs[ix]) / (xs[ix + 1] - xs[ix]),
          (z - zs[iz]) / (zs[iz + 1] - zs[iz]),
          foot,
        );
      },
      cells = new Map();
    for (const f of feet)
      for (let iz = cellOf(zs, f.z - f.R - 0.2); iz <= cellOf(zs, f.z + f.R + 0.2); iz++)
        for (let ix = cellOf(xs, f.x - f.R - 0.2); ix <= cellOf(xs, f.x + f.R + 0.2); ix++)
          cells.set(iz * segments + ix, [ix, iz]);
    // These cells move over from the terrain, two triangles each as there. The shader leaves out the
    // squares of the feet: x, z and half the side in `holes`, those of one cell in a row.
    const holes = [];
    for (const [cell, [ix, iz]] of cells) {
      for (let k = 0; k < 6; k++) src.index.setX(cell * 6 + k, 0);
      const first = holes.length;
      for (const f of feet)
        if (
          f.x + f.R > xs[ix] &&
          f.x - f.R < xs[ix + 1] &&
          f.z + f.R > zs[iz] &&
          f.z - f.R < zs[iz + 1]
        )
          holes.push(new T.Vector4(f.x, f.z, f.R, 0));
      const own = { x: first, z: holes.length - first, k: -1, id: 0 },
        [a, b, c, d] = [
          [0, 0],
          [0, 1],
          [1, 1],
          [1, 0],
        ].map(([u, v]) => add(ix, iz, u, v, own));
      index.push(a, b, d, b, c, d);
    }
    // Rings from the foot (-1) and the top (-2) of the crust wall outward. The last one follows the
    // square, a little over its edge. Few rings: thin triangles make the snow shader run twice.
    const radii = {
        high: [-1, -2, 1.1, 1.3, 1.54, 0],
        mid: [-1, -2, 1.2, 1.5, 0],
        low: [-1, -2, 1.4, 0],
      }[tier],
      around = { high: 48, mid: 40, low: 32 }[tier],
      pits = [],
      cut = index.length, // up to here the ground round the feet, then the feet
      shapes = [];
    feet.forEach((f) => {
      const { k, turn: turned } = f,
        foot = f.id % 4;
      const centre = at(f.x, f.z, f);
      pits.push([centre, 1, 0, 0, f]);
      for (const ring of radii)
        for (let i = 0; i < around; i++) {
          const a = -Math.PI + (i / around) * 2 * Math.PI,
            edge = PAD_EDGE + 0.016 * Math.sin(a * 7 + foot) + 0.01 * Math.sin(a * 17 + 2 * foot),
            r =
              ring > 0
                ? ring
                : ring < 0
                  ? edge - 0.03 * (ring + 2)
                  : (2 + 0.05 / k) /
                    Math.max(Math.abs(Math.cos(a + turned)), Math.abs(Math.sin(a + turned))),
            qx = Math.cos(a) * r,
            qz = Math.sin(a) * r,
            own = foot * PAD_PLATES,
            turn = a < plates[own].x ? a + 2 * Math.PI : a;
          let j = PAD_PLATES - 1;
          while (j > 0 && turn < plates[own + j].x) j--;
          const { x: lo, y: break_, z: dip } = plates[own + j],
            hi = j === PAD_PLATES - 1 ? plates[own].x + 2 * Math.PI : plates[own + j + 1].x,
            d = Math.cos((lo + hi) / 2) * qx + Math.sin((lo + hi) / 2) * qz,
            up = smoothstep(r, edge - 0.03, edge),
            bent = clamp((break_ - d) / (break_ - PAD_EDGE), 0, 1);
          // The pattern of the crust is turned by a different angle under every foot.
          const wx = (qx * Math.cos(turned) - qz * Math.sin(turned)) * k,
            wz = (qx * Math.sin(turned) + qz * Math.cos(turned)) * k;
          pits.push([
            at(f.x + wx, f.z + wz, f),
            1 - up,
            up * bent * dip,
            up * 0.009 * k * Math.exp(-(((d - break_) / 0.06) ** 2)),
            f,
          ]);
        }
      for (let ring = 0; ring < radii.length; ring++)
        for (let i = 0; i < around; i++) {
          const a = centre + 1 + ring * around + i,
            b = centre + 1 + ring * around + ((i + 1) % around);
          if (ring === 0) index.push(centre, b, a);
          else index.push(a - around, b, a, a - around, b - around, b);
        }
      const coarse = [],
        step = around / 8, // the corners of the square stay
        last = radii.length - 1;
      for (let i = 0; i < around; i += step) {
        const [[a0, b0], [a1, b1], [a2, b2]] = [0, 1, last].map((ring) =>
          [i, (i + step) % around].map((k) => centre + 1 + ring * around + k),
        );
        coarse.push(centre, b0, a0, a0, b1, a1, a0, b0, b1, a1, b2, a2, a1, b1, b2);
      }
      const from = shapes.length ? shapes[shapes.length - 1].to : cut;
      shapes.push({ foot: f, near: true, y: 0, fine: index.slice(from), coarse, to: index.length });
    });
    src.index.needsUpdate = true;
    const geometry = new T.BufferGeometry();
    names.forEach((name, n) =>
      geometry.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(data[n]), src.attributes[name].itemSize),
      ),
    );
    geometry.setAttribute("padPlace", new T.BufferAttribute(new Float32Array(place), 4));
    geometry.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));
    geometry.computeBoundingSphere();
    const ground = new T.Mesh(geometry, material),
      heights = geometry.attributes.position,
      level = pits.map(([i]) => heights.getY(i));
    ground.name = "pad-marks";
    ground.receiveShadow = true;
    shapes.forEach((shape, n) => (shape.y = level[(n * pits.length) / shapes.length]));
    // A foot keeps its full shape while its edge would be off by more than about a pixel and a half.
    ground.onBeforeRender = (renderer, scene, camera) => {
      const eye = camera.matrixWorld.elements,
        scale = (camera.projectionMatrix.elements[5] * renderer.domElement.height) / 2 / 21;
      let changed = false;
      for (const shape of shapes) {
        const { x, z, k } = shape.foot,
          reach = scale * k * (shape.near ? 1.15 : 1),
          near = Math.hypot(eye[12] - x, eye[13] - shape.y, eye[14] - z) < reach;
        if (near !== shape.near) {
          shape.near = near;
          changed = true;
        }
      }
      if (!changed) return;
      let end = cut;
      for (const { near, fine, coarse } of shapes) {
        const part = near ? fine : coarse;
        geometry.index.array.set(part, end);
        end += part.length;
      }
      geometry.setDrawRange(0, end);
      geometry.index.needsUpdate = true;
    };
    mesh.parent.add(ground);
    material.userData.padHoles.value = holes;
    return {
      ground,
      // Lowers the pits and the plates of the feet of one craft.
      press(craft, sink, value) {
        const broken = smoothstep(value, 0.25, 0.45);
        pits.forEach(([i, pit, plate, lip, foot], n) => {
          if (foot.craft === craft)
            heights.setY(i, level[n] - sink * value * (pit + plate * broken) + lip * broken);
        });
        heights.needsUpdate = true;
      },
    };
  }

  const COMMON = /* glsl */ `
      varying vec4 vPadPlace; varying vec2 vPadState;
      uniform vec3 padSun, padTone; uniform vec4 padPlate[36];
      float padIce;
      float basinNoise(vec2 p);
      // The mark of pad k, q = offset from its centre (m). The crust gives way along the pad (a
      // 55 mm step) and its plates hinge down along their straight outer break; heights as in
      // carveGround, all lengths against a 0.9 m pad. Returns (dh/dx, dh/dz, sun factor, albedo tone); padIce = pressed snow.
      vec4 padCrust(vec2 q,int k,float aa,float padDepth,float padPress,vec2 sun){
        float r=length(q)+1e-5,a=atan(q.y,q.x),K=float(k);
        vec2 dir=q/r;
        float D=padDepth*padPress,broken=smoothstep(.25,.45,padPress);
        float edge=.935+.016*sin(a*7.+K)+.01*sin(a*17.+2.*K);
        // Which plate: the breaks stray by less than a third of a plate from even spacing.
        int j=int(floor((a+3.1415927)*1.4323945-.5));
        if(j<0){j=8;a+=6.2831853;}
        if(a<padPlate[k*9+j].x){j--;if(j<0){j=8;a+=6.2831853;}}
        else if(a>=(j==8?padPlate[k*9].x+6.2831853:padPlate[k*9+j+1].x)){j++;if(j>8){j=0;a-=6.2831853;}}
        vec4 plate=padPlate[k*9+j],after=padPlate[k*9+(j==8?0:j+1)];
        float hi=after.x+(j==8?6.2831853:0.),mid=.5*(plate.x+hi);
        vec2 axis=vec2(cos(mid),sin(mid));
        float d=dot(q,axis),span=1./(plate.y-.935),e=(d-plate.y)/.06,lip=.009*exp(-e*e);
        float bent=clamp((plate.y-d)*span,0.,1.),wall=clamp((r-edge)/.03+1.,0.,1.);
        float up=wall*wall*(3.-2.*wall),h=broken*(lip-D*plate.z*bent);
        vec2 slope=axis*(up*broken*(D*plate.z*span*step(d,plate.y)*step(.935,d)-lip*e/.03))
          +dir*((h+D)*6.*wall*(1.-wall)/max(.03,aa*1.5));
        float tone=1.;
        #ifdef PAD_GRAIN
        // Crust crumbled to grains where it broke; faint pressing marks under the pad.
        float loose=(1.-smoothstep(.015,.06,aa))*broken*mix(.05,.34*(1.-smoothstep(.98,1.3,r)),up);
        if(loose>.004){
          vec2 g=q*41.+K*11.;
          slope+=(vec2(basinNoise(g),basinNoise(g.yx+37.))-.5)*1.5*loose;
        }
        #endif
        // Shade of the crust wall on the pressed floor.
        vec2 s=normalize(sun);float tanE=padSun.y/length(padSun.xz);
        float b=dot(q,s),leave=-b+sqrt(max(b*b-r*r+edge*edge,0.));
        float light=1.-.55*(1.-up)*smoothstep(-.004,.012,D+h-leave*tanE);
        // Cracks: beside the plate, jagged at centimetre scale, and along its outer break.
        float width=.0035+aa*.8;
        vec2 sides=vec2(plate.x,hi),jag=.011*sin(r*23.+K*2.1+sides*6.)+.005*sin(r*61.+sides*9.);
        vec2 gap=abs(sin(vec2(a-plate.x,hi-a))*r+vec2(jag.x,-jag.y));
        vec2 beside=(1.-smoothstep(vec2(width*.45),vec2(width),gap))*(1.-smoothstep(vec2(.75),vec2(1.),(r-.935)/vec2(plate.w,after.w)));
        float hinge=(1.-smoothstep(width*.4,width,abs(d-plate.y+.006*sin(dot(q,axis.yx)*37.))))*step(.1,plate.z);
        float crack=max(max(beside.x,beside.y),hinge)*step(.93,r)*broken*(.0035/width);
        // Under the pad the snow is pressed dense: smoother and bluer. The twelve-sided plate
        // leaves its outline, and little sky reaches the foot of the wall.
        float floor_=1.-smoothstep(.89,.93,r);
        padIce=max(padIce,floor_*smoothstep(.3,.9,padPress));
        float side=.869/cos(mod(a+.2618,.5236)-.2618);
        tone*=1.-.12*(1.-smoothstep(.004,.012+aa,abs(r-side)))*floor_*padPress;
        tone*=1.-.3*exp(-abs(r-.925)/.03)*smoothstep(.01,.05,D);
        tone*=1.+.05*sin(mid*13.+K)*step(.935,r)*step(d,plate.y)*broken;
        return vec4(slope,light,tone*(1.-.62*crack));
      }`;
  // The ground round the feet is open where the patches of the feet lie.
  const HOLES = /* glsl */ `
      if(vPadPlace.z<0.){
        int first=int(vPadPlace.x+.5),after=first+int(vPadPlace.y+.5);
        for(int i=first;i<after;i++){
          vec2 off=abs(basinPosition.xz-padHoles[i].xy);
          if(max(off.x,off.y)<padHoles[i].z)discard;
        }
      }`;
  const COLOR = /* glsl */ `
      vec4 padMark=vec4(0.,0.,1.,1.);padIce=0.;
      if(vPadPlace.z>0.&&vPadState.y>.001){
        // Metres to pad sizes, and the pattern of the crust turned under each foot.
        float k=vPadPlace.z,turned=vPadPlace.w<3.5?0.:mod(floor(vPadPlace.w+.5)*3.,8.)*.78539816;
        int foot=int(mod(vPadPlace.w+.5,4.));
        mat2 back=mat2(cos(turned),-sin(turned),sin(turned),cos(turned));
        vec2 q=back*(basinPosition.xz-vPadPlace.xy)/k;
        if(dot(q,q)<3.4){
          padMark=padCrust(q,foot,length(fwidth(basinPosition.xz))/k,vPadState.x/k,vPadState.y,back*padSun.xz);
          padMark.xy=padMark.xy*back;
        }
      }
      diffuseColor.rgb*=padMark.w*padMark.z*mix(vec3(1.),padTone,padIce);`;
  const NORMAL = /* glsl */ `
      normal=normalize(normal+(viewMatrix*vec4(-padMark.x,0.,-padMark.y,0.)).xyz);`;

  // The ground's own material with the marks added. Uniforms of the ground stay shared.
  function markMaterial(ground, uniforms, crafts, tier) {
    const material = ground.clone();
    material.userData = { ...material.userData, padHoles: { value: [] } };
    material.onBeforeCompile = (shader, renderer) => {
      ground.onBeforeCompile(shader, renderer);
      Object.assign(shader.uniforms, uniforms, { padHoles: material.userData.padHoles });
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
      attribute vec4 padPlace; varying vec4 vPadPlace; varying vec2 vPadState;
      uniform vec2 padCraft[${crafts}]; uniform float padOwner[${uniforms.padOwner.value.length}];`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
      vPadPlace=padPlace;vPadState=padCraft[int(padOwner[int(padPlace.w+.5)]+.5)];`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>\n${tier === "low" ? "" : "#define PAD_GRAIN\n"}
      uniform vec4 padHoles[${material.userData.padHoles.value.length}];${COMMON}`,
        )
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>${HOLES}`,
        )
        .replace("#include <roughnessmap_fragment>", `${COLOR}\n#include <roughnessmap_fragment>`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>${NORMAL}`);
    };
    material.customProgramCacheKey = () => `${ground.customProgramCacheKey()}-pad-marks-v1-${tier}`;
    return material;
  }

  // crafts: { name: { feet: [[x, z], ...], radius, mass, pads, stop } }. The ground can be cut
  // only once, so every craft that will stand on it is named here, also those still to come.
  function create(T, { ground, crafts, sun, tone, tier }) {
    const names = Object.keys(crafts),
      sink = {},
      feet = [];
    names.forEach((name, craft) => {
      const { feet: places, radius, mass, pads = places.length, stop = 0 } = crafts[name];
      sink[name] = padSinkage(mass, pads, radius, stop);
      for (const [x, z] of places) {
        const k = radius / 0.9,
          id = feet.length;
        feet.push({ x, z, k, R: 2 * k, id, craft, turn: turnOf(id) });
      }
    });
    const states = names.map((name) => new T.Vector2(sink[name], 0)),
      plates = breakCrust(T);
    const uniforms = {
      padPlate: { value: plates },
      padSun: { value: sun },
      padTone: { value: tone },
      padCraft: { value: states },
      padOwner: { value: feet.map((f) => f.craft) },
    };
    const { ground: mesh, press } = carveGround(
      T,
      ground,
      feet,
      plates,
      markMaterial(ground.mesh.material, uniforms, names.length, tier),
      tier,
    );
    return {
      mesh,
      sink,
      press(name, value) {
        const craft = names.indexOf(name);
        if (states[craft].y === value) return;
        states[craft].y = value;
        press(craft, sink[name], value);
      },
      snapshot: () =>
        Object.fromEntries(
          names.map((name, i) => [name, { depth: sink[name], press: states[i].y }]),
        ),
    };
  }

  globalThis.BTKPadMarks = Object.freeze({ padSinkage, penetration, create });
})();
