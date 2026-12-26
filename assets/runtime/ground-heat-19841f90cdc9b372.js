/*
 * 엔진의 열과 바람이 눈 덮인 땅에 남기는 자국 · 행성 4와 그 정착지
 *
 * 착륙선이 내려오고 떠오를 때 노즐 아래의 눈이 녹고, 둘레의 가루눈이 쓸려 나갑니다.
 * 지면의 재질에 자리마다 다섯 숫자를 더해 그리므로 입자가 늘지 않습니다.
 * 자국이 닿는 칸만 이 재질로 그리고, 나머지 지면은 원래 재질 그대로입니다.
 *
 * 쓰는 곳   planet-04.html, settlement-*.js (arrival, terraform), end.html
 *
 * 물리: 물의 삼중점 압력은 611Pa입니다. 행성 4(30kPa)와 정착지(90kPa)의 공기는 이보다 빽빽하므로 눈이 곧바로
 *       기체로 바뀌지 않고 물로 녹습니다. 눈 1kg을 영하 7도에서 녹이는 데 약 350kJ가 듭니다.
 *       젖은 눈은 빛을 덜 흩뜨려 어둡고, 물과 얼음의 면은 비스듬히 볼수록 하늘을 비춥니다(Fresnel).
 * 근사: 노즐 바로 아래의 열은 0.2~0.35MW/m2, 머무는 시간은 6~8초로 셈했습니다. 가운데에서 단단한 눈 1~2cm,
 *       물로 5~8mm가 녹습니다. 열은 다섯 분사가 땅을 훑는 세기를 따르고 찬 공기를 들이마시며 식습니다.
 *       기체의 질량, 엔진, 눈의 밀도(400kg/m3)는 가정입니다. 녹은 물이 스며든 눈은 주저앉습니다.
 * 연출: 녹은 자리의 가장자리 모양, 젖은 눈의 색, 물이 다시 어는 데 걸리는 시간.
 */
(() => {
  "use strict";
  const CUTOFF = 0.9; // s, the engines run down on the ground
  const REACH = 12; // m, hull height at which the heat on the ground has fallen to half in dense air
  const SPREAD = 16; // m, how far from the middle of a site the marks can go
  const FREEZE = 300; // s, a skin of ice closes over the water

  // Heat taken up by the ground during a descent, 0..1 with 1 after the engines have stopped.
  // approach(t, duration) -> { y } is the flight of the hull; t in s from its start.
  function descent(approach, duration) {
    const n = 160,
      total = duration + CUTOFF,
      sum = new Float32Array(n + 1);
    let before = 0;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * total,
        left = Math.max(0, 1 - Math.max(0, t - duration) / CUTOFF),
        high = t < duration ? Math.max(0, approach(t).y) : 0,
        now = left / (1 + (high / REACH) ** 2);
      sum[i] = i ? sum[i - 1] + (now + before) / 2 : 0;
      before = now;
    }
    return (t) => {
      const x = Math.max(0, Math.min(1, t / total)) * n,
        k = Math.min(n - 1, Math.floor(x));
      return (sum[k] + (sum[k + 1] - sum[k]) * (x - k)) / sum[n];
    };
  }
  // Share of the water that has a skin of ice, `seconds` after the engines stopped.
  const frozen = (seconds) => 1 - Math.exp(-Math.max(0, seconds) / FREEZE);

  const COMMON = (count, tier) => /* glsl */ `
      uniform vec4 jetSite[${count}]; // x, z, powder swept, snow melted
      uniform vec4 jetHull[${count}]; // height of the hull above its stand, refrozen, bells: 0 five, 1 four, 2 one
      uniform vec3 jetCrust, jetWater; // colour of the swept crust and of the soaked snow, against dry snow
      vec2 jetAt;
      float jetFilm, jetWet, jetIce, jetRelief, jetLift;
      float jetHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float jetNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(jetHash(i),jetHash(i+vec2(1,0)),f.x),mix(jetHash(i+vec2(0,1)),jetHash(i+vec2(1,1)),f.x),f.y);
      }
      void jetGround(vec2 p,float snow,inout vec3 color){
        jetFilm=jetWet=jetIce=jetRelief=jetLift=0.;jetAt=vec2(0.);
        float grain=length(fwidth(p));
        if(snow<.01)return;
        vec4 site=vec4(0.),hull=vec4(0.);
        for(int i=0;i<${count};i++){
          vec2 e=p-jetSite[i].xy;
          if(jetSite[i].z>.001&&dot(e,e)<256.){site=jetSite[i];hull=jetHull[i];}
        }
        if(site.z<.001)return;
        // Jet scour, same law as planets 1-3: the bells' wall jets as momentum-flux
        // vectors (|m| = wall shear; opposed jets cancel in fountain seams). Loose powder
        // is stripped to the denser crust where shear x exposure passes the
        // threshold; thrown powder settles a little brighter at the edge.
        vec2 sq=p-site.xy,m=vec2(0.);
        float sr=length(sq),tsum=0.,stag=0.,pA=0.,pB=0.;
        for(int i=0;i<5;i++){
          bool mid=i==0;
          float a=hull.z<.5?(mid?.88:.286):hull.z<1.5?(mid?0.:.475):(mid?1.05:0.),b=a+.312;
          if(a==0.)continue;
          vec2 at=hull.z<.5?vec2(1.45,1.25):vec2(1.54,1.41);
          vec2 e=sq-(mid?vec2(0.):vec2((i==1||i==3)?-at.x:at.x,i<3?-at.y:at.y));
          float rr=dot(e,e)+1e-4,r=sqrt(rr),U=r*(2.*a/.74)/(rr+b*b),U2=U*U;
          m+=U2*e/r;tsum+=U2;stag+=exp(-rr/(b*b))*(a/.88)*(a/.88);
          float th=atan(e.y,e.x);
          pA+=th*(mid?64.:10.);pB+=th*(mid?23.:4.);
        }
        float tau=length(m),kap=tau/(tsum+1e-4),s=site.z,I=1.-exp(-1.4*s),zeta=(tau+.6*stag)*s;
        float th0=atan(sq.y,sq.x);
        float sector=.5+.5*(.4*sin(3.*th0+1.3)+.3*sin(7.*th0+4.1)+.2*sin(11.*th0+2.2)+.1*sin(17.*th0+.4));
        float r0=max(sr,.4);
        float aaA=1.-smoothstep(.6,1.5,grain*64./r0),aaB=1.-smoothstep(.6,1.5,grain*23./r0);
        float rays=(.55*aaA*sin(pA+.8*sr)+.45*aaB*sin(pB-1.3*sr+1.7))*(.3+.9*sector);
        float reach=1.+(.25*rays+.35*(sector-.5))*smoothstep(.8,3.,sr);
        float seam=(1.-smoothstep(.25,.55,kap))*smoothstep(.3,.8,tsum)*I;
        // Powder snow at 0.8 g moves at a lower shear than sand (threshold about 0.4x),
        // so the stripped crust reaches about 7 m solid and breaks into rays near 10 m.
        float zr=zeta*reach;
        float strip=smoothstep(.05,.16,zr)*I*(1.-.85*seam);
        float fringe=(smoothstep(.02,.05,zr)-smoothstep(.05,.16,zr))*I*(1.-smoothstep(13.,16.,sr));
        color*=mix(vec3(1.),jetCrust,strip*(.75+.25*rays)*snow);
        color*=1.+.06*fringe*snow;
        if(site.w<.002)return;
        // Heat: strongest under the bells, then along the ground with the wall jets, which cool as
        // they take in cold air. The water runs outward with the jets, so the edge is fingered.
        float heat=(tsum+.6*stag)*site.w/(1.+.11*sr*sr);
        if(heat<.016)return; // dry even where the edge reaches farthest
        float lumps=jetNoise(sq*1.7+site.xy)-.5${tier === "low" ? "" : ",crumbs=jetNoise(sq*6.1+site.yx)-.5"};
        float front=heat*(1.+.45*rays*smoothstep(1.2,3.2,sr)+.9*lumps${tier === "low" ? "" : "+.45*crumbs"});
        jetFilm=smoothstep(.035,.11,front)*snow;
        jetWet=smoothstep(.12,.27,front)*snow;
        jetIce=hull.y;jetLift=hull.x;jetAt=sq;
        float pool=smoothstep(.45,1.1,front)*snow;
        // Soaked snow lets the light in and gives little back. Under a skin of ice it pales again.
        color*=mix(vec3(1.),vec3(.86,.9,.95),jetFilm);
        color*=mix(vec3(1.),jetWater,jetWet*(1.-.28*jetIce));
        color*=1.-pool*(.34-.16*jetIce);
        color*=1.+jetIce*jetWet*(.16*lumps${tier === "low" ? "" : "+.22*crumbs"});
        // The melted snow is gone and what is soaked has settled: a step at the edge, a shallow bowl.
        jetRelief=-.034*jetWet-.012*jetFilm-.03*smoothstep(.1,1.2,heat)*snow
          +.012*lumps*jetFilm*(1.-pool);
      }
      // The sky of the page towards height h, without its aurora.
      vec3 jetSky(float h){
        vec3 clear=exp(-vec3(.12,.17,.235)/sqrt(h*h+.025));
        return vec3(.014,.023,.042)*clear+(1.-clear)*mix(vec3(.3,.205,.125),vec3(.09,.14,.2),smoothstep(.1,.8,h))*.76;
      }`;
  const COLOR = /* glsl */ `
      jetGround(basinPosition.xz,frost,diffuseColor.rgb);`;
  const ROUGHNESS = /* glsl */ `
      roughnessFactor=mix(roughnessFactor,mix(.46,.1+.16*jetIce,jetWet),jetFilm);`;
  const NORMAL = /* glsl */ `
      if(jetFilm>.004){
        // Water lies level and hides the grain of the snow; its edge is a step down.
        vec3 level=normalize(mix(nonPerturbedNormal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,.6));
        normal=normalize(mix(normal,level,.9*jetWet));
        vec3 jx=dFdx(-vViewPosition),jy=dFdy(-vViewPosition),jgx=cross(jy,normal),jgy=cross(normal,jx);
        float jd=dot(jx,jgx)*faceDirection;
        normal=normalize(max(abs(jd),1e-8)*normal-sign(jd)*(dFdx(jetRelief)*jgx+dFdy(jetRelief)*jgy));
      }`;
  // Mirror image in the water: the sky, and the dark belly of the hull that stands over it.
  const LIGHT = /* glsl */ `
      if(jetFilm>.02){
        vec3 toEye=normalize(vViewPosition),ray=inverseTransformDirection(reflect(-toEye,normal),viewMatrix);
        ray.y=max(ray.y,.02);
        float fresnel=.02+.98*pow(1.-clamp(dot(normal,toEye),0.,1.),5.);
        vec3 size=vec3(3.4,1.7,3.1),o=vec3(jetAt.x,-3.1-jetLift,jetAt.y)/size,d=ray/size;
        float dd=dot(d,d),od=dot(o,d),hit=od*od-dd*(dot(o,o)-1.);
        vec3 seen=mix(jetSky(ray.y),vec3(.012,.014,.017),smoothstep(-.02,.05,hit/dd)*step(od,0.));
        reflectedLight.indirectSpecular+=seen*fresnel*jetFilm*mix(.25,1.-.35*jetIce,jetWet);
      }`;

  // A copy of the page's snow ground (it has basinPosition and frost) that shows the marks. cover()
  // draws only the cells round the sites with it, so the rest of the ground costs nothing more.
  // sites: [{ x, z, bells }], bells 5 (TR-Q), 4 (H-01) or 1 (a pod of CRADLE); crust, water: see COMMON.
  function create(T, ground, { sites, crust, water, tier }) {
    const place = sites.map(({ x, z }) => new T.Vector4(x, z, 0, 0)),
      hull = sites.map(({ bells }) => new T.Vector4(0, 0, { 4: 1, 1: 2 }[bells] ?? 0, 0));
    const uniforms = {
      jetSite: { value: place },
      jetHull: { value: hull },
      jetCrust: { value: new T.Vector3(...crust) },
      jetWater: { value: new T.Vector3(...water) },
    };
    const material = ground.clone();
    material.userData = { ...material.userData };
    material.onBeforeCompile = (shader, renderer) => {
      ground.onBeforeCompile(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      const after = (chunk, code) => {
        const line = `#include <${chunk}>`;
        shader.fragmentShader = shader.fragmentShader.replace(line, `${line}\n${code}`);
      };
      after("common", COMMON(sites.length, tier));
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `${COLOR}\n#include <roughnessmap_fragment>`,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <metalnessmap_fragment>",
        `${ROUGHNESS}\n#include <metalnessmap_fragment>`,
      );
      // After the grain of the ground, before the marks of the pads.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `${NORMAL}\n#include <emissivemap_fragment>`,
      );
      after("aomap_fragment", LIGHT);
    };
    material.customProgramCacheKey = () => `${ground.customProgramCacheKey()}-jet-ground-v1-${sites.length}-${tier}`;
    return {
      material,
      // swept 0..1; melted 0..1 after a landing, more after a lift-off; ice 0..1; rise m of the hull.
      set(site, { swept, melted, ice = 0, rise = 0 }) {
        place[site].z = swept;
        place[site].w = melted;
        hull[site].x = rise;
        hull[site].y = ice;
      },
      // Moves the cells round the sites over to a mesh with this material. The corners stay shared, so
      // there is no seam. To be called once the pads have cut out the cells they need.
      cover({ mesh, xs, zs, segments }) {
        const src = mesh.geometry,
          { index } = src,
          { position } = src.attributes,
          own = [],
          low = [Infinity, Infinity, Infinity],
          high = [-Infinity, -Infinity, -Infinity],
          near = (v, a, b) => Math.max(a - v, v - b, 0);
        for (let iz = 0; iz < segments; iz++)
          for (let ix = 0; ix < segments; ix++) {
            const first = (iz * segments + ix) * 6;
            if (index.getX(first) === index.getX(first + 1)) continue; // cut out already
            if (
              !sites.some(
                ({ x, z }) =>
                  Math.hypot(near(x, xs[ix], xs[ix + 1]), near(z, zs[iz], zs[iz + 1])) < SPREAD,
              )
            )
              continue;
            for (let k = first; k < first + 6; k++) {
              const corner = index.getX(k);
              own.push(corner);
              [position.getX(corner), position.getY(corner), position.getZ(corner)].forEach((v, i) => {
                low[i] = Math.min(low[i], v);
                high[i] = Math.max(high[i], v);
              });
              index.setX(k, 0);
            }
          }
        if (!own.length) return null;
        index.needsUpdate = true;
        const geometry = new T.BufferGeometry();
        for (const [name, attribute] of Object.entries(src.attributes))
          geometry.setAttribute(name, attribute);
        geometry.setIndex(new T.BufferAttribute(new Uint32Array(own), 1));
        geometry.boundingSphere = new T.Sphere(
          new T.Vector3(...low.map((v, i) => (v + high[i]) / 2)),
          Math.hypot(...low.map((v, i) => high[i] - v)) / 2,
        );
        const ground = new T.Mesh(geometry, material);
        ground.name = "jet-ground";
        ground.receiveShadow = mesh.receiveShadow;
        mesh.parent.add(ground);
        return ground;
      },
      snapshot: () => sites.map((_, i) => [...place[i].toArray(), hull[i].x, hull[i].y].map((v) => +v.toFixed(3))),
    };
  }

  globalThis.BTKGroundHeat = Object.freeze({ CUTOFF, REACH, SPREAD, descent, frozen, create });
})();
