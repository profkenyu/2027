/*
 * 행성 3의 고리 · 2027-01-02
 *
 * 항행 2(space-02.html)에서 다가가며 보는 고리와 planet-03.html의 하늘에 걸린 고리를 함께 정합니다.
 * 두 장면은 같은 반지름, 같은 두께(광학적 깊이), 같은 태양의 기울기를 씁니다. 길이의 단위는 행성의 반지름입니다.
 *
 * 부르는 법
 *   BTKPlanet3Ring.orbit(라이브러리, 행성 메시, 태양 방향, 태양빛 RGB)   고리를 행성의 자식으로 붙입니다.
 *   BTKPlanet3Ring.profile(칸 수)  반지름을 따라 잰 두께 표 (r 채널의 제곱 × THICK = 수직 광학적 깊이)
 *   BTKPlanet3Ring.poleAbove(태양)  착륙지에서 본 행성의 자전축. y가 위입니다.
 *
 * 물리를 따른 부분  고리 면이 행성의 적도와 같음, 행성이 고리에 드리우는 그림자, 반그림자의 너비(태양 0.53도),
 *                 비스듬히 볼수록 짙어지는 정도, 착륙지의 위도와 태양의 높이에 맞는 고리의 자리.
 * 근사한 부분      한 번만 산란한 빛. 알갱이의 밝기는 램버트 구로 계산합니다.
 * 연출한 부분      고리의 두께 무늬와 틈, 색, 자전축의 기울기. 바깥 반지름은 같은 밀도의 부스러기가 달로 뭉치지
 *                 못하는 유체 로슈 한계(2.46) 안에 둡니다.
 */
window.BTKPlanet3Ring = (() => {
  "use strict";
  const INNER = 1.42,
    OUTER = 2.2,
    THICK = 0.55;
  // Pole of planet 3 in the frame of voyage 2. The approach stays on its sunlit side:
  // at rest the camera is 0.33 radii above the plane, 1.41 from the centre.
  const POLE = [0.10526, 0.96419, 0.24342];
  // Height of the sun over the ring plane: the same season in both scenes.
  const SEASON = 0.58779;
  const LATITUDE = (41 * Math.PI) / 180;
  // Dark granite dust and rubble. At 233 K this near the star, ice would not last.
  const TONE = [0.118, 0.117, 0.115];
  const SIZE = 1024;

  // Lambert-sphere phase law, c = cosine of the angle between the sun and the viewer.
  const PHASE = "float phase(float c){c=clamp(c,-1.,1.);return (sqrt(1.-c*c)+(3.14159265-acos(c))*c)/3.14159265;}";

  // size: a shorter table, each entry the mean of those it stands for.
  function profile(size = SIZE) {
    const mix = (a, b, t) => a + (b - a) * t;
    const step = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
    const rnd = (n) => ((n = Math.sin(n * 91.345 + 47.13) * 43758.5453), n - Math.floor(n));
    const noise = (x) => mix(rnd(Math.floor(x)), rnd(Math.floor(x) + 1), step(0, 1, x - Math.floor(x)));
    // Bands of unequal width; squaring leaves a few dense strands among thin ones.
    const grain = (u) => (0.46 * noise(u * 19 + 5) + 0.32 * noise(u * 53 + 90) + 0.22 * noise(u * 170 + 300)) ** 2;
    const depths = new Float32Array(size),
      table = new Uint8Array(size * 4);
    for (let i = 0; i < SIZE; i++) {
      const u = (i + 0.5) / SIZE,
        g = grain(u);
      // A faint inner sheet, the main band, an empty gap, a thinner outer band.
      let depth = step(0.01, 0.2, u) * (0.02 + 0.09 * g);
      depth = mix(depth, 0.07 + 0.85 * g, step(0.27, 0.33, u));
      depth = mix(depth, 0.05 + 0.1 * g, step(0.455, 0.462, u) * (1 - step(0.483, 0.49, u)));
      depth = mix(depth, 0.003, step(0.69, 0.697, u));
      depth = mix(depth, 0.035 + 0.34 * g, step(0.752, 0.76, u));
      depth *= 0.55 * (1 - step(0.975, 0.987, u));
      depths[Math.floor((i * size) / SIZE)] += (depth * size) / SIZE;
    }
    depths.forEach((depth, i) => {
      const v = Math.round(255 * Math.sqrt(Math.min(1, depth / THICK)));
      table.set([v, v, v, 255], i * 4);
    });
    return table;
  }

  // The pole seen from the landing site: as high as the latitude, and as far from the sun
  // as the season asks. Of the two bearings that fit, this one puts the arch behind the lander.
  function poleAbove(sun) {
    const length = Math.hypot(...sun),
      level = Math.hypot(sun[0], sun[2]) / length,
      up = Math.sin(LATITUDE);
    const turn = Math.acos((SEASON - (up * sun[1]) / length) / (Math.cos(LATITUDE) * level));
    const bearing = Math.atan2(sun[0], sun[2]) - turn;
    return [Math.cos(LATITUDE) * Math.sin(bearing), up, Math.cos(LATITUDE) * Math.cos(bearing)];
  }

  function orbit(libraries, planet, sun, solarRGB) {
    const { BufferGeometry, Float32BufferAttribute, DataTexture, Mesh, ShaderMaterial, Vector3, Quaternion } = libraries;
    const { DoubleSide, LinearFilter, LinearMipmapLinearFilter } = libraries;
    const map = new DataTexture(profile(), SIZE, 1);
    map.magFilter = LinearFilter;
    map.minFilter = LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    const pole = new Vector3(...POLE).normalize();
    const uniforms = {
      sun: { value: sun }, solarRGB: { value: solarRGB }, pole: { value: pole },
      tone: { value: new Vector3(...TONE) }, thickness: { value: map },
    };
    const READ = `
      uniform sampler2D thickness;
      float depthAt(float r){
        float v=texture2D(thickness,vec2((r-${INNER.toFixed(4)})/${(OUTER - INNER).toFixed(4)},.5)).r;
        return r>${INNER.toFixed(4)}&&r<${OUTER.toFixed(4)}?v*v*${THICK.toFixed(4)}:0.;
      }`;
    // A flat annulus, a little wider than the ring: the edges come from the thickness table.
    const position = [], index = [], turns = 160, slack = 1 / Math.cos(Math.PI / turns);
    for (let i = 0; i <= turns; i++) {
      const a = (i / turns) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      position.push((x * INNER) / slack, 0, (z * INNER) / slack, x * OUTER * slack, 0, z * OUTER * slack);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    const ring = new Mesh(
      geometry,
      new ShaderMaterial({
        name: "planet-3-ring",
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
        blending: 5, blendSrc: 201, blendDst: 205, // CustomBlending: one, one minus source alpha
        side: DoubleSide,
        uniforms,
        vertexShader: `
        varying vec3 at;
        varying vec3 eye;
        void main(){
          vec4 w=modelMatrix*vec4(position,1.);
          at=mat3(modelMatrix)*position/length(modelMatrix[0].xyz);
          eye=cameraPosition-w.xyz;
          gl_Position=projectionMatrix*viewMatrix*w;
        }`,
        fragmentShader: `
        varying vec3 at;
        varying vec3 eye;
        uniform vec3 sun,solarRGB,pole,tone;
        ${READ}
        ${PHASE}
        void main(){
          float depth=depthAt(length(at));
          vec3 view=normalize(eye);
          float side=dot(view,pole),high=dot(sun,pole);
          float m=max(abs(side),.004),m0=max(abs(high),.004);
          float cover=1.-exp(-depth/m);
          // Light scattered once by a thin layer, towards the lit face or through it.
          float lit=side*high>0.
            ? m0/(m0+m)*(1.-exp(-depth*(1./m+1./m0)))
            : m0/max(abs(m0-m),1e-3)*abs(exp(-depth/m0)-exp(-depth/m));
          // The shadow of the planet: a cylinder, its edge as soft as the disc of the sun makes it.
          float behind=-dot(at,sun),off=length(at+behind*sun);
          float soft=max(max(behind,0.)*.0046,fwidth(off)*.7);
          float open=behind>0.?smoothstep(1.-soft,1.+soft,off):1.;
          vec3 color=tone*solarRGB*(2.2*.6667*phase(dot(view,sun))*lit*open);
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.a=cover;
        }`,
      }),
    );
    ring.name = "planet-3-ring";
    ring.scale.setScalar(planet.geometry.parameters.radius);
    ring.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), pole));
    // After the stars, which it covers, and before plumes and vapour, which are nearer.
    ring.renderOrder = -1;
    planet.add(ring);

    // The ring also shades the planet, south of its equator around noon. This camera never sees
    // that side (checked from the first frame of the ring to the fade), so it is not computed.
    return ring;
  }
  return Object.freeze({ INNER, OUTER, THICK, SIZE, SEASON, TONE, profile, poleAbove, orbit });
})();
