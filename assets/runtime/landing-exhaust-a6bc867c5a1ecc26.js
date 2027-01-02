/*
 * 이착륙 때 엔진에서 나오는 가스 · 행성 1~4와 정착지의 착륙선
 *
 * TR-Q1, TR-Q3, TR-Q4, H-01의 분사구에서 나온 가스가 공기의 압력에 따라 어떤 모양이 되는지 계산합니다.
 * 엔진은 모두 같고 바깥 공기만 다릅니다. 행성마다 모양을 따로 정하지 않고 law(대기압) 하나로 구합니다.
 *
 * 쓰는 곳   planet-engine.js (행성 1~3, law만 씀), planet-04.html, settlement-*.js (arrival, terraform), end.html
 *
 * 그림   분사구마다 세 조각을 한 번에 그립니다. 노즐 안쪽의 빛, 가스 기둥, 땅에 부딪혀 옆으로 퍼지는 층.
 *        밝기는 시선이 지나는 가스의 양에 비례합니다. 양은 적분 결과를 식으로 풀어 두어 반복 계산이 없습니다.
 *        추력이 바뀌면 가스의 양만 바뀌고, 노즐은 엔진이 꺼진 뒤 천천히 식습니다.
 *
 * 물리: 등엔트로피 팽창, 분사구 끝에서 꺾이는 각도(Prandtl-Meyer), 압력이 맞을 때의 굵기, 넓어진 만큼 옅어지는 밀도.
 * 근사: 출구 압력 2kPa, 출구 마하수 4.5, 비열비 1.25, 네 행성의 대기압은 가정입니다. 흐름은 1차원으로 보았고
 *       마디 간격은 Prandtl-Pack 식입니다. 빽빽한 공기에서 가스가 노즐 안쪽 벽에서 떨어지는 현상은 넣지 않았습니다.
 *       분사구 안은 포물면으로 보고 시선이 닿는 벽까지의 거리를 식으로 구했습니다. 가장자리는 공기와 섞이는 만큼 흐려집니다.
 * 연출: 색과 밝기, 마디의 밝은 정도, 벽의 온도, 땅에 부딪힌 층의 두께. 실제 가스는 이보다 훨씬 옅게 보입니다.
 */
(() => {
  "use strict";
  const GAMMA = 1.25,
    EXIT_MACH = 4.5,
    EXIT_PRESSURE = 2000, // Pa
    BELL_ANGLE = 0.14; // rad, how far the wall of the bell still opens at the exit
  const g1 = GAMMA - 1,
    g2 = GAMMA + 1;
  const heatOf = (M) => 1 + (g1 / 2) * M * M; // total over static temperature
  const area = (M) => ((2 / g2) * heatOf(M)) ** (g2 / (2 * g1)) / M; // over the throat
  const turning = (M) => {
    const k = Math.sqrt(g2 / g1),
      s = Math.sqrt(M * M - 1);
    return k * Math.atan(s / k) - Math.atan(s);
  };
  // The jet once its pressure equals the air's. Lengths in exit radii, angles in rad.
  function law(air) {
    const chamber = EXIT_PRESSURE * heatOf(EXIT_MACH) ** (GAMMA / g1),
      mach = Math.sqrt((((chamber / air) ** (g1 / GAMMA) - 1) * 2) / g1),
      width = Math.sqrt(area(mach) / area(EXIT_MACH)),
      turn = turning(mach) - turning(EXIT_MACH);
    return Object.freeze({
      air,
      ratio: EXIT_PRESSURE / air,
      mach,
      width,
      turn: turn > 0 ? turn + BELL_ANGLE : turn,
      cell: 2 * 1.306 * width * Math.sqrt(mach * mach - 1),
    });
  }

  // What the law becomes on the screen; both the GLSL below and planet-engine.js read this.
  //   body    width of the jet far from the bell    bend  how soon it gets there
  //   mix     widening as it takes up air           core  opening of the dense middle, its limit
  //   shell   gas gathered at the edge of the jet   cell  spacing of the bright cells, their strength
  //   reach   how far the glow carries, its end     foot  thickness of the layer on the ground
  //   first   where the first cell lies, in cells   narrow, fray  how short the cells, how torn the edge
  //   pile    how much gas is held up on the ground: no standing shock forms under a pinched jet, and
  //           powder and dust show where it runs    plate  how far the layer on the ground is drawn
  function shape(air) {
    const jet = law(air),
      free = jet.ratio > 400,
      held = !free && jet.ratio > 1;
    if (!held && !free) {
      // Denser air than the bell was made for pinches the jet. The mixing layer round it is part
      // of what is seen, so it is drawn somewhat wider than the law gives.
      const body = 0.24 + 0.86 * jet.width;
      return Object.freeze({ jet, body, bend: 1.5, mix: 0.05, core: [0.86, 0, 0.7], shell: 0, fray: 0.12,
        cell: jet.cell, bright: 0.8, first: 0.4, narrow: 2, reach: 5 * jet.cell, longest: 10 * jet.cell, foot: 0.3, pile: 0.45, plate: 2.5 });
    }
    // Past 60 degrees nearly nothing flows; a free jet keeps opening and never turns back.
    const slope = Math.tan(Math.min(jet.turn, 1.05)),
      body = free ? 1e3 : jet.width;
    return Object.freeze({ jet, body, bend: slope / (body - 1), mix: free ? 0 : 0.01,
      core: free ? [0.92, 0.3, 1] : [0.92, 0.3, 0.74], shell: free ? 0 : 0.9, fray: 0,
      cell: jet.cell, bright: held ? 1 : 0, first: 1, narrow: 4, reach: free ? 1e3 : 24, longest: free ? 40 : 50, foot: 0.24, pile: 1, plate: 4.4 });
  }

  const float = (x) => (Number.isInteger(x) ? x + "." : String(+x.toPrecision(5)));
  const constants = (s) => `
  const float BODY = ${float(s.body)}, BEND = ${float(s.bend)}, MIXING = ${float(s.mix)};
  const float CORE = ${float(s.core[0])}, CORE_OPEN = ${float(s.core[1])}, CORE_MOST = ${float(s.core[2])};
  const float SHELL = ${float(s.shell)}, CELL = ${float(s.cell)}, BRIGHT = ${float(s.bright)};
  const float FRAY = ${float(s.fray)}, FIRST = ${float(s.first)}, NARROW = ${float(s.narrow)};
  const float REACH = ${float(s.reach)}, LONGEST = ${float(s.longest)}, FOOT = ${float(s.foot)}, PILE = ${float(s.pile)}, PLATE = ${float(s.plate)};
  // Edge of the jet and width of its dense middle, x exit radii below the bell.
  float edgeAt(float x) { return BODY + (1. - BODY)*exp(-BEND*x) + MIXING*x; }
  float coreAt(float x) {
    float open = CORE + CORE_OPEN*x, most = CORE_MOST*edgeAt(x);
    return open*most / pow(open*open*open + most*most*most, .33333)*1.12;
  }
  // A chord through the jet whose edge is not a wall but a layer where gas and air mix.
  float chord(float u, float blur) { return sqrt(.5*(u + sqrt(u*u + blur*blur))); }
  float carry(float x) { return exp(-x*x/(REACH*REACH))*(1. - smoothstep(.5,1.,x/LONGEST)); }`;

  const vertex = (s) => /* glsl */ `
  attribute vec4 bell;   // place in the craft, exit radius
  attribute vec4 ground; // height under the bell, slope along x and z, part to draw
  attribute float share; // thrust of this engine, 1 = as much as the others
  varying float vShare;
  uniform mat4 uHull;
  varying vec3 vPlace, vWay, vAxis;
  varying vec3 vHullX, vHullY, vHullZ;
  varying vec4 vSize;
  varying vec2 vPlate;
  varying float vPart;
  ${constants(s)}
  void main() {
    vec3 mouth = (uHull*vec4(bell.xyz,1.)).xyz, toEye = cameraPosition - mouth, place;
    vec3 axis = normalize(mat3(uHull)*vec3(0.,1.,0.)); // a leaning hull carries its jets with it
    float a = bell.w, clear = max((mouth.y - ground.x)/axis.y, .02), x = clear/a;
    vec3 side = normalize(cross(toEye + vec3(1e-4,0.,0.), axis));
    vAxis = axis;
    (vHullX = normalize(uHull[0].xyz), vHullY = axis, vHullZ = normalize(uHull[2].xyz));
    vPart = ground.w;
    vShare = share;
    vPlate = vec2(position.x*2., uv.y*2. - 1.);
    if (vPart < .5) {
      // The column: a strip through its axis, turned to the eye, as wide as the gas.
      float down = uv.y*mix(uv.y,1.,.3)*min(x, LONGEST);
      float across = vPlate.x*min(1.3*edgeAt(down), 2.*coreAt(down) + 1.2);
      vPlace = vec3(across, down, 0.);
      vSize = vec4(x, a, 0., 0.);
      place = mouth + a*(side*across - axis*down);
    } else if (vPart < 1.5) {
      // Where it meets the ground: a flat cushion under the bell and a thinner, wider layer
      // running outward. Behind the bell the plate stands up, in front of it lies on the ground.
      float wide = a*(.5 + 1.2*coreAt(x)), flat_ = min(FOOT*wide, .1 + .5*clear);
      vSize = vec4(wide, flat_, 2.6*wide, x);
      vec3 foot = mouth - axis*clear, look = normalize(cameraPosition - foot);
      place = foot + PLATE*wide*(side*vPlate.x + cross(side,look)*vPlate.y*look.y)
        + vec3(0.,3.*flat_*vPlate.y,0.);
      vec3 way = place - cameraPosition;
      float under = ground.x + dot(ground.yz, place.xz - foot.xz) + .16 - place.y;
      if (under > 0. && way.y < -.01) place += way*max(under/way.y, -.6);
      vPlace = place - foot;
    } else {
      // The mouth of the bell, seen from below.
      vPlace = vec3(vPlate.x, 0., vPlate.y);
      vSize = vec4(ground.x, 0., 0., 0.); // depth of the bell in exit radii
      place = (uHull*vec4(bell.xyz + vec3(vPlace.x*a, .02, vPlace.z*a), 1.)).xyz;
    }
    vWay = place - cameraPosition;
    gl_Position = projectionMatrix*viewMatrix*vec4(place,1.);
  }`;

  const fragment = (s) => /* glsl */ `
  uniform float uPower, uHeat, uClock;
  varying float vShare;
  uniform vec3 uCool, uHot;
  uniform float uGain;
  varying vec3 vPlace, vWay, vAxis;
  varying vec3 vHullX, vHullY, vHullZ;
  varying vec4 vSize;
  varying float vPart;
  varying vec2 vPlate;
  ${constants(s)}
  // Gas along the line of sight through a flat bell-shaped cushion, down to the ground.
  float cushion(vec3 p, vec3 way, float wide, float flat_) {
    vec3 k = vec3(1./wide, 1./flat_, 1./wide), o = (p - vec3(0.,.2*flat_,0.))*k, d = way*k;
    float dd = dot(d,d), near = -dot(o,d)/dd, miss = dot(o,o) - dd*near*near;
    float hit = way.y < -.002 ? -p.y/way.y : 1e3;
    float seen = .5 + .5*clamp((hit - near)*sqrt(dd)*.8, -1., 1.);
    return exp(-miss)*sqrt(3.1416/dd)*seen;
  }
  void main() {
    float power = uPower*vShare, ember = uHeat*vShare;
    vec3 way = normalize(vWay);
    float gas = 0., heat = 0., slant = max(length(cross(way, vAxis)), .3);
    if (vPart < .5) {
      float x = vPlace.y, b = abs(vPlace.x);
      // Taking up dense air frays the edge; thin air leaves it smooth.
      b *= 1. + FRAY*smoothstep(1.,7.,x)*(sin(x*1.9 - uClock*11.) + sin(x*1.13 - uClock*7. + vPlace.x*2.));
      float core = coreAt(x), edge = edgeAt(x);
      float middle = exp(-b*b/(core*core))/core;
      float rim = 0.;
      if (SHELL > 0.) {
        // Gas that has turned back at the edge: a hollow skin, densest where the eye grazes it.
        float edge2 = edge*edge, blur = edge2*min(.07 + .025*x, .5);
        rim = (chord(edge2 - b*b, blur) - chord(.64*edge2 - b*b, blur))
          * (1. - 1./(core*core))/edge2*SHELL*(1. - smoothstep(.95, 1.28, b/edge));
      }
      // The pressure waves meet once per cell and squeeze the middle bright again.
      float node = pow(.5 + .5*cos(6.2832*(x/CELL - FIRST)), NARROW)*exp(-x/(2.6*CELL))*BRIGHT;
      if (x < (FIRST - .5)*CELL) node = 0.;
      float knot = node*exp(-3.2*b*b/(core*core));
      float close = smoothstep(0., .35 + .3*coreAt(vSize.x), vSize.x - x);
      float inside = 1. - smoothstep(.7, 1.1, b/edge);
      gas = (middle*(1. + 1.5*knot)*inside + rim)*carry(x)*close/slant;
      heat = exp(-x*.42)*exp(-1.1*b*b/(core*core)) + .9*knot;
    } else if (vPart < 1.5) {
      float x = vSize.w, core = coreAt(x);
      // The same gas, stopped: what arrives per square metre, packed into a thin layer.
      float arrives = carry(x)/(core*core);
      float a = vSize.x/(.5 + 1.2*core);
      float held = cushion(vPlace, way, vSize.x, vSize.y);
      float run = PILE < 1. ? 0. : cushion(vPlace, way, vSize.z, vSize.y*.8);
      vec2 rim = 1. - vPlate*vPlate;
      gas = PILE*arrives*(.9*held + .25*run*smoothstep(0.,.6,rim.x)*smoothstep(0.,.6,rim.y))/a;
      heat = .8*exp(-.3*x)*held/(held + run + .001);
    } else {
      float r2 = dot(vPlace.xz, vPlace.xz);
      if (r2 > 1.) discard;
      // The sight line is carried on to the wall behind the mouth (radius squared falls in a
      // straight line to the throat), so the bell has its true depth from every side. The gas
      // lights the throat. Propellant keeps the forward wall dark; the carbon skirt below the flange
      // glows for a while after the gas has stopped, hottest at the flange, fading to the lip.
      vec3 sight = way*mat3(vHullX, vHullY, vHullZ);
      float rise = max(sight.y, .05), a = dot(sight.xz, sight.xz), b = dot(vPlace.xz, sight.xz) + .44*rise/vSize.x;
      float t = (1. - r2)/(b + sqrt(max(0., b*b + a*(1. - r2))) + 1e-4), u = t*rise/vSize.x;
      vec2 floor_ = vPlace.xz + sight.xz*vSize.x/rise;
      float inner = smoothstep(.92, 1.08, u)*(1. - .6*smoothstep(.05, .16, dot(floor_, floor_)));
      float near = exp(-3.4*(1. - min(u, 1.)));
      float haze = exp(-5.*dot(floor_, floor_))*.35;
      float skirt = 1. - smoothstep(.5, .58, u), rise3 = min(u/.54, 1.);
      float glow = (skirt*(.012 + .62*rise3*rise3*rise3) + (1. - skirt)*.07 + .45*inner)
        *(.3 + .7*smoothstep(0., .06, abs(u - .54)));
      vec3 wall = vec3(1.,.31,.07)*ember*ember*glow;
      vec3 lit = uHot*power*(.015 + .32*near*(1. - .45*skirt) + 1.1*inner + haze);
      float cover = clamp(max(power*.92, .8*ember*ember), 0., 1.);
      gl_FragColor = vec4((wall + lit)/max(cover,.05), cover*smoothstep(1.,.9,r2));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }
    float alpha = 1. - exp(-gas*power*uGain);
    if (alpha < .002) discard;
    gl_FragColor = vec4(mix(uCool,uHot,min(heat,1.)), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

  // The jets of one craft for the pages that draw with WebGL (planet 4 and the settlement).
  // outlets: x, z, casting scale, height of the exit in the craft, depth of the bell in exit radii;
  // the exit radius is 0.44 x scale.
  function jets({ air, outlets, shares = [], site, heightAt, tier = "mid", cool, hot, gain = 1 }) {
    const { Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry,
      ShaderMaterial } = globalThis.BTKLibraries;
    const drawn = shape(air),
      count = 3 * outlets.length,
      geometry = new PlaneGeometry(1, 1, 1, { low: 6, mid: 8, high: 10 }[tier] ?? 8),
      bell = new Float32Array(count * 4),
      ground = new Float32Array(count * 4),
      share = Float32Array.from({ length: count }, (_, i) => shares[i % outlets.length] ?? 1);
    [1, 0, 2].forEach((part, row) =>
      outlets.forEach(([x, z, scale, y, deep = 1.5], i) => {
        const at = 4 * (row * outlets.length + i),
          X = site.x + x,
          Z = site.z + z,
          d = 1.2;
        bell.set([x, y, z, 0.44 * scale], at);
        ground.set([
          part === 2 ? deep : heightAt(X, Z),
          (heightAt(X + d, Z) - heightAt(X - d, Z)) / (2 * d),
          (heightAt(X, Z + d) - heightAt(X, Z - d)) / (2 * d),
          part,
        ], at);
      }),
    );
    geometry.setAttribute("bell", new InstancedBufferAttribute(bell, 4));
    geometry.setAttribute("ground", new InstancedBufferAttribute(ground, 4));
    geometry.setAttribute("share", new InstancedBufferAttribute(share, 1));
    const uniforms = {
      uHull: { value: new Matrix4() },
      uPower: { value: 0 },
      uHeat: { value: 0 },
      uClock: { value: 0 },
      uCool: { value: new Color(...cool) },
      uHot: { value: new Color(...hot) },
      uGain: { value: gain },
    };
    const material = new ShaderMaterial({
      uniforms,
      vertexShader: vertex(drawn),
      fragmentShader: fragment(drawn),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    material.forceSinglePass = true;
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.name = "landing-exhaust";
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 3;
    let last = null;
    return {
      mesh,
      // The bells take a moment to glow and cool more slowly than the gas stops.
      update(seconds, power, craft) {
        const step = last === null ? 60 : Math.min(60, Math.abs(seconds - last)),
          heat = uniforms.uHeat.value;
        last = seconds;
        uniforms.uClock.value = seconds;
        uniforms.uPower.value = power;
        uniforms.uHeat.value += (power - heat) * (1 - Math.exp(-step / (power > heat ? 0.45 : 1.3)));
        mesh.visible = power > 0.001 || uniforms.uHeat.value > 0.06;
        if (!mesh.visible) return;
        craft.updateWorldMatrix(true, false);
        uniforms.uHull.value.copy(craft.matrixWorld);
      },
      dispose() {
        mesh.removeFromParent();
        mesh.dispose();
        geometry.dispose();
        material.dispose();
      },
    };
  }

  globalThis.BTKLandingExhaust = Object.freeze({ law, shape, vertex, fragment, jets });
})();
