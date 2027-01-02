/*
 * 행성 4의 협곡과 고원, 공기 · planet-04.html, settlement-*.js(arrival, terraform), end.html
 *
 * 땅의 메시는 꼭짓점 사이가 20~45m라서 절벽의 지층이나 턱, 작은 구덩이를 담지 못합니다. 같은 높이 함수(groundHeight)를
 * 페이지를 열 때 GPU에서 한 번 펼쳐 지층과 너덜, 구덩이를 더하고, 그 높이에서 기울기와 햇빛, 하늘이 보이는 정도, 맨땅의 색,
 * 맞은편에서 되비친 빛을 계산해 그림 세 장에 담습니다. 재생 중에는 이 그림과 절벽 무늬(160m) 한 장만 읽습니다.
 * 분지의 바닥은 쓰던 질감을 그대로 두고 그림도 읽지 않습니다. 메시, heightAt(), 로버의 길, 측정값은 바뀌지 않습니다.
 *
 * 부르는 법
 *   BTKPlanet4.ground(BTKLibraries, { renderer, material, mesh, tier, bankCuts, impacts, floorTone, air });
 *   air는 생략할 수 있습니다. planet-04.html만 정착 전의 차갑고 짙은 공기를 넘기고, 다른 화면은 AIR를 씁니다.
 *   눈(BTKGroundRelief.snow)을 입힌 다음에 부릅니다. 눈의 그림(snowRelief, snowSkin)을 함께 읽기 때문입니다.
 *   셰이더의 문장을 찾아 바꾸므로, 땅의 재질(createSurface)을 고치면 이 파일의 put()도 확인합니다. 못 찾으면 오류를 냅니다.
 *
 * 눈: 네 화면이 같은 눈(snow)을 씁니다. 협곡의 바닥 전체를 덮고, 그 위로는 바람에 날려 쌓인 눈(DRIFT)이 하늘이 덜 보이는
 *   낮은 곳, 바람을 등진 면, 그늘, 완만한 턱에 먼저 얹힙니다. 가파른 바위에는 없습니다. 정착 장면과 마지막 장면(thaw)에서는 분지 모형에
 *   물이 있거나 젖었던 자리에 눈을 그리지 않습니다. 색과 결에만 쓰며 분지 모형의 물과 얼음, 기록값은 바뀌지 않습니다.
 *
 * 물리: 태양의 방향과 땅의 그림자, 높이에 따라 옅어지는 공기를 지나는 빛의 감쇠.
 * 근사: 되비친 빛은 한 번만, 16방향에서 모읍니다. 공기는 메시의 꼭짓점에서 계산합니다.
 * 연출: 모형 밖의 눈이 놓이는 범위와 양, 층의 순서와 두께(UNIT, CLIFF)와 색, 절리, 구덩이의 모양, 공기의 짙기와 색.
 */
window.BTKPlanet4 = (() => {
  "use strict";
  const SIZE = { high: 3072, mid: 2304, low: 1536 };
  const num = (v) => {
    const s = (+v).toPrecision(9);
    return /[.e]/.test(s) ? s : s + ".";
  };
  // The chart: finest at the basin, wider outwards. Metres.
  const CHART = `
    const vec2 P4C=vec2(-1450.,3400.),P4L=vec2(2300.,3600.),P4A=vec2(1.2064,1.1213);
    vec2 p4uv(vec2 p){return .5+.5*atan((p-P4C)/P4L)/P4A;}
    vec2 p4xz(vec2 uv){return P4C+P4L*tan((2.*uv-1.)*P4A);}
    vec2 p4cell(vec2 uv,float size){vec2 t=tan((2.*uv-1.)*P4A);return P4L*2.*P4A/size*(1.+t*t);}`;
  const H0 = "-2700.", HR = "2400.";
  const SUN = [-1400, 2600, 1700];
  // Air: colour of the light it scatters, and more of it towards the sun (as drawn under the light of
  // these pages); extinction at the floor of the canyon (1/m) and the height over which it falls by e.
  const AIR = { colour: [0.205, 0.125, 0.07], glow: [0.13, 0.062, 0.024], thin: 9.5e-5, scale: 2200 };

  // The snow of the canyon, one for all four pages: handed to BTKGroundRelief.snow(). The whole floor lies under
  // it (snowField) and the gentler ledges hold some (snowShelf). `frost` is the ice of the water model.
  // thaw: once the installations warm the ground, none lies where the model has, or had, liquid water.
  const snow = ({ thaw = false } = {}) => ({
    fields: `vec2 snowBend=vec2(sin(basinPosition.z*.0017),sin(basinPosition.x*.0021))*95.;
      float snowField=(1.-smoothstep(380.,1550.,length((basinPosition.xz-vec2(-1456.,3190.)+snowBend)*vec2(1.15,.62))))
        *smoothstep(1360.,1635.,-basinPosition.y)*(1.-smoothstep(.16,.70,basinSlope));
      float snowShelf=.54*(1.-smoothstep(.16,.30,basinSlope))*smoothstep(1290.,1430.,-basinPosition.y);`,
    cover: thaw
      ? "max(frost,max(snowField,snowShelf)*(1.-smoothstep(.001,.02,basinState.g+basinState.a)))"
      : "max(frost,max(snowField,snowShelf))",
    tint: "mix(vec3(.635,.648,.645),vec3(.52,.555,.56),frost)",
    share: 0.96,
    // From several kilometres up the broken edge would only repeat itself: there the cover thins out evenly.
    soft: thaw ? "mix(.09,.55,smoothstep(3500.,7500.,length(vViewPosition)))" : 0.09,
  });

  // Snow that the wind has carried beyond that, onto the ledges and lee slopes above the floor.
  // reach: metres from the landing basin over which it thins out, longer along the canyon. ledge: how deep below
  // the plateau the first ledges carry some. open, lee: cover on open ground and, on top of it, in shelter.
  // hold: 1, or less where dry, cold snow stays on steeper ground.
  const DRIFT = { reach: [1100, 2600], ledge: [980, 1330], open: 0.47, lee: 0.4, hold: 0.78 };

  function groundGLSL({ bankCuts, impacts }) {
    const bankA = bankCuts.map(
      ([head, bank, slope]) => `vec3(${num(head)},${num(bank)},${num(slope)})`,
    );
    const bankB = bankCuts.map(
      ([, , , depth, width, reach]) => `vec3(${num(depth)},${num(width)},${num(reach)})`,
    );
    const impactA = impacts.map(
      ([cx, cz, r, ratio]) => `vec4(${num(cx)},${num(cz)},${num(r)},${num(ratio)})`,
    );
    // sin(angle*5 + cx) is expanded with the angle-sum identity so no GPU has to
    // reduce arguments of several thousand radians.
    const impactB = impacts.map(
      ([cx, cz]) =>
        `vec4(${num(Math.cos(cx))},${num(Math.sin(cx))},${num(Math.cos(cz))},${num(Math.sin(cz))})`,
    );
    const ground = `
      precision highp float; precision highp int;
      const vec3 BANK_A[${bankA.length}]=vec3[${bankA.length}](${bankA.join(",")});
      const vec3 BANK_B[${bankB.length}]=vec3[${bankB.length}](${bankB.join(",")});
      const vec4 IMPACT_A[${impactA.length}]=vec4[${impactA.length}](${impactA.join(",")});
      const vec4 IMPACT_B[${impactB.length}]=vec4[${impactB.length}](${impactB.join(",")});
      float gWall=0.,gIncision=0.;
      float ss(float x,float a,float b){float u=clamp((x-a)/(b-a),0.,1.);return u*u*(3.-2.*u);}
      float canyonHash(int x,int z,int seed){
        uint n=(uint(x)*374761393u)^(uint(z)*668265263u)^(uint(seed)*1442695041u);
        n=(n^(n>>13u))*1274126177u;
        return float(n^(n>>16u))/4294967295.*2.-1.;
      }
      float canyonNoise(float x,float z,int seed){
        float x0=floor(x),z0=floor(z),fx=x-x0,fz=z-z0;int ix=int(x0),iz=int(z0);
        float u=fx*fx*fx*(10.+fx*(-15.+6.*fx)),v=fz*fz*fz*(10.+fz*(-15.+6.*fz));
        float a=canyonHash(ix,iz,seed),b=canyonHash(ix+1,iz,seed),c=canyonHash(ix,iz+1,seed),d=canyonHash(ix+1,iz+1,seed);
        return a+(b-a)*u+(c-a+(d-c-b+a)*u)*v;
      }
      float faultNoise(float z,float scale,int seed){
        float p=z/scale,i0=floor(p),f=p-i0;int i=int(i0);
        float u=f*f*f*(10.+f*(-15.+6.*f));
        return canyonHash(i,seed,223)*(1.-u)+canyonHash(i+1,seed,223)*u;
      }
      float canyonCenter(float z){return -1600.+245.*sin(z*32e-5)+145.*canyonNoise(z/1900.,3.,11)+65.*canyonNoise(z/650.,7.,29);}
      float groundHeight(float x,float z){
        float center=canyonCenter(z),side=x<center?-1.:1.,distance=abs(x-center);int s=int(side);
        float rimEdge=125.*faultNoise(z,1100.,s*41)+48.*faultNoise(z,390.,s*59)+8.*faultNoise(z,170.,s*67);
        float width=710.+70.*canyonNoise(z/1700.,side,17)+rimEdge,q=distance/width;
        float shoulder=.035*canyonNoise(z/780.,side*3.,353);
        float rise=.18*ss(q,.18,.54)+.15*ss(q,.49,.76)+.4*ss(q,.64+shoulder,.98+shoulder)+.27*ss(q,.84+shoulder,1.09+shoulder);
        float incision=1.-rise,wall=incision*(1.-incision)*4.;
        float plain=-620.+29.*canyonNoise(x/2100.,z/1800.,127)+14.*canyonNoise(x/650.,z/900.,139)+2.5*canyonNoise(x/70.,z/90.,317)+.9*canyonNoise(x/24.,z/29.,331);
        float depth=1040.+95.*canyonNoise(z/1700.,2.,101);
        float rockBreak=22.*canyonNoise(x/90.,z/115.,193)*wall+9.*canyonNoise(x/38.,z/51.,197)*wall;
        float buttress=44.*faultNoise(z+x*.32,380.,73)*wall;
        float floorMask=1.-ss(q,.12,.35);
        float floor2=12.*canyonNoise(x/310.,z/500.,97)*floorMask+3.*sin(x*.028+z*.014+canyonNoise(x/420.,z/520.,199)*2.)*floorMask;
        float tributaryAxis=center+760.+(z-2800.)*.4+80.*canyonNoise(z/650.,9.,113);
        float tz=(z-2800.)/1900.;
        float tributary=(1.-ss(abs(x-tributaryAxis),45.,270.))*exp(-tz*tz);
        float bedPhase=(plain-incision*depth+18.*canyonNoise(x/1100.,z/1400.,347))/58.;
        float bed=bedPhase-floor(bedPhase);
        float ledge=ss(bed,.2,.42)-ss(bed,.68,.92)-.5;
        float ledgeRelief=0.;gWall=wall;gIncision=incision;
        float surface=plain-incision*depth+buttress+rockBreak+floor2-tributary*220.+ledgeRelief;
        if(q<1.8)for(int i=0;i<${bankA.length};i++){
          vec3 A=BANK_A[i],B=BANK_B[i];
          float head=A.x,bank=A.y,slope=A.z,cutDepth=B.x,cutWidth=B.y,reach=B.z;
          // groundHeight() skips cuts more than 520 m from their head; that cut-off
          // leaves 10-36 m steps across the banks, which the mesh smears and a 6 m
          // field would draw as hard lines. The field keeps every cut on its side.
          if(bank!=side)continue;
          float axis3=head+slope*(distance-width*.64)+26.*canyonNoise(distance/210.,bank*2.,163);
          float taper=cutWidth*(.62+.52*ss(q,.45,1.1));
          float g=abs(z-axis3)/taper;
          float gully=exp(-g*g);
          float exposed=ss(q,.22+reach*.09,.5)*(1.-ss(q,reach-.22,reach+.18));
          surface-=cutDepth*gully*exposed;
          if(cutDepth>145.){
            float fork=ss(q,.54,1.08);
            float branchAxis=axis3+bank*cutWidth*2.1*fork;
            float branch=exp(-pow(abs(z-branchAxis)/(taper*.36),1.7));
            surface-=cutDepth*.24*branch*exposed*fork;
          }
          float fq=(q-.27)/.17,fz=(z-head+slope*width*.3)/(cutWidth*2.1);
          float fan=exp(-fq*fq)*exp(-fz*fz);
          surface+=cutDepth*fan*(.32+.06*canyonNoise(x/28.,z/37.,317));
        }
        float riftCenter=center-1710.+145.*faultNoise(z,1700.,251)+42.*faultNoise(z,570.,269);
        float chamber=.5+.5*canyonNoise(z/1100.,4.,257);
        float opening=ss(chamber,.28,.78);
        float riftWidth=65.+310.*opening+35.*faultNoise(z,480.,263),riftDepth=100.+690.*opening;
        float rq=abs(x-riftCenter)/riftWidth;
        if(rq<1.5){
          float profile=.38*ss(rq,.1,.78)+.62*ss(rq,.48,1.14);
          surface-=riftDepth*(1.-profile);
          surface+=12.*faultNoise(z+x*.6,280.,293)*(1.-ss(rq,.7,1.3));
        }
        float mesaMask=ss(q,1.04,1.25)*ss(rq,1.12,1.4);
        if(x<center&&mesaMask>0.)for(int m=0;m<2;m++){
          float offset=m==0?1040.:1280.,mesaHead=m==0?1800.:4700.,mesaLength=m==0?1450.:2100.;int seed=m==0?1040:1280;
          float along=(z-mesaHead)/mesaLength;
          if(abs(along)>=1.)continue;
          float envelope=(1.-along*along)*(1.-along*along);
          float axis3=center-offset+62.*faultNoise(z,920.,seed)+along*85.;
          float d=abs(x-axis3);
          float mouth=14.+26.*envelope*(.7+.3*canyonNoise(z/310.,5.,seed));
          float e=d/mouth;
          surface-=12.*envelope*exp(-e*e)*mesaMask;
        }
        for(int i=0;i<${impactA.length};i++){
          vec4 I=IMPACT_A[i];
          if(abs(x-I.x)>I.z*1.6||abs(z-I.y)>I.z*1.6)continue;
          vec4 P=IMPACT_B[i];
          float angle=atan(z-I.y,x-I.x);
          float s5=sin(angle*5.)*P.x+cos(angle*5.)*P.y,s9=sin(angle*9.)*P.z+cos(angle*9.)*P.w;
          float d=length(vec2(x-I.x,z-I.y))/(I.z*(1.+.13*canyonNoise((x-I.x)/I.z*1.3+I.x,(z-I.y)/I.z*1.3,881)+.05*canyonNoise((x-I.x)/I.z*3.4,(z-I.y)/I.z*3.4+I.y,883)));
          if(d>1.55)continue;
          float bowl=1.-ss(d,.42,1.02);bowl+=.10*ss(d,.55,.62)*(1.-ss(d,.70,.80));
          float rr=(d-1.03)/.14,re=(d-1.22)/.28;
          float rimRise=exp(-rr*rr);
          float ejecta=exp(-re*re)*(.65+.35*canyonNoise(x/34.,z/37.,307));
          surface+=I.z*(-I.w*bowl+.085*rimRise+.018*ejecta);
        }
        if(x>-1520.&&x<-1310.&&z>3392.&&z<3690.){
          float ex=(x+1391.)/82.,ez=(z-3524.)/111.;
          float edge=ex*ex*ex*ex+ez*ez*ez*ez;
          float bankWeight=1.-ss(edge,1.,5.);
          float shelfWeight=bankWeight*ss(-1310.-x,0.,17.)*ss(z,3392.,3458.);
          float west=max(0.,-1418.-x);
          float shelf=-1683.+(z-3492.)*.005-(x+1350.)*.008+.0013*west*west+.18*canyonNoise(x/69.,z/81.,463);
          surface+=.98*shelfWeight*(shelf-surface);
        }
        return surface;
      }`;

    return ground;
  }

  // The pattern of the cliffs, 160 m each way: slope (r, g), height of the horizon above (b), tone (a).
  // Worked out once in a Worker while the page loads.
  const WALL = { period: 160, slope: 2.2, reach: 9 };
  const wallWork = () => {
    const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
    const step = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));
    const mix = (a, b, t) => a + (b - a) * t;
    function random(seed) {
      let s = seed >>> 0 || 1;
      return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    // Gradient noise about zero that repeats after one tile: nx by ny cells.
    function field(nx, ny, seed) {
      const next = random(seed),
        g = new Float32Array(nx * ny * 2);
      for (let i = 0; i < nx * ny; i++) {
        const a = next() * 6.283185307;
        g[i * 2] = Math.cos(a) * 1.5;
        g[i * 2 + 1] = Math.sin(a) * 1.5;
      }
      return (u, v) => {
        const x = (u - Math.floor(u)) * nx,
          y = (v - Math.floor(v)) * ny;
        const i = Math.floor(x),
          j = Math.floor(y),
          fx = x - i,
          fy = y - j;
        const i0 = i % nx,
          i1 = (i + 1) % nx,
          j0 = (j % ny) * nx,
          j1 = ((j + 1) % ny) * nx;
        const s = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
          t = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const a = (j0 + i0) * 2,
          b = (j0 + i1) * 2,
          c = (j1 + i0) * 2,
          d = (j1 + i1) * 2;
        const p = g[a] * fx + g[a + 1] * fy,
          q = g[b] * (fx - 1) + g[b + 1] * fy;
        const r = g[c] * fx + g[c + 1] * (fy - 1),
          w = g[d] * (fx - 1) + g[d + 1] * (fy - 1);
        const top = p + (q - p) * s,
          low = r + (w - r) * s;
        return top + (low - top) * t;
      };
    }
    function fractal(nx, ny, octaves, gain, seed) {
      const parts = [];
      let a = 1;
      for (let i = 0; i < octaves; i++)
        (parts.push([field(nx << i, ny << i, seed + i * 101), a]), (a *= gain));
      return (u, v) => {
        let s = 0;
        for (const [f, k] of parts) s += f(u, v) * k;
        return s;
      };
    }
    // Bedded cliff: u along the wall, v up it, height outwards. Metres, 160 by 160.
    const cliff = (() => {
        const next = random(1301), beds = [];
        for (let v = 0; v < 160; ) {
          const hard = next(), t = 0.9 + 7.5 * next() ** 2.2 + (hard > 0.7 ? 3 * next() : 0);
          // Joints stand further apart in thicker beds.
          beds.push({ v, t, hard, out: (hard - 0.45) * 2.1, tone: next(), count: Math.max(8, Math.round(160 / Math.max(2.2 + 9 * next(), 2.6 * t))), k: beds.length });
          v += t;
        }
        const last = beds[beds.length - 1];
        last.t = 160 - last.v;
        const at = new Uint8Array(2048);
        for (let i = 0, b = 0; i < 2048; i++) {
          while (b < beds.length - 1 && beds[b + 1].v <= (i / 2048) * 160) b++;
          at[i] = b;
        }
        const wave = fractal(3, 3, 3, 0.5, 1307), rough = fractal(34, 40, 4, 0.62, 1311), broad = fractal(5, 4, 3, 0.55, 1319),
          rill = field(46, 7, 1327), stain = fractal(30, 3, 3, 0.6, 1331), fray = fractal(50, 8, 2, 0.5, 1361);
        const hash = (i, k) => {
          let n = Math.imul(i, 374761393) ^ Math.imul(k, 668265263);
          n = Math.imul(n ^ (n >>> 13), 1274126177);
          return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
        };
        return (u, v) => {
          const lift = 0.008 * wave(u, v) + 0.0013 * fray(u, v);
          let w = v + lift;
          w -= Math.floor(w);
          const bed = beds[at[Math.min(2047, Math.floor(w * 2048))]];
          const f = clamp((w * 160 - bed.v) / bed.t);
          const R = rough(u, v), B = broad(u, v);
          let h = 0.9 * B + 0.14 * R, tone = 0.5 + 0.34 * (bed.tone - 0.5);
          if (bed.hard > 0.42) {
            // Blocks between joints; some have fallen out.
            const x = u * bed.count + 0.25 * wave(v, u) + 0.05 * R, i = Math.floor(x), g = x - i, id = ((i % bed.count) + bed.count) % bed.count;
            const a = hash(id, bed.k), c = hash(id + 977, bed.k), wide = 160 / bed.count;
            const gap = Math.min(g, 1 - g) * wide;
            const gone = c < 0.16 ? -1.1 * bed.hard : 0;
            const round = Math.min(1, ((1 - f) * bed.t) / 0.7), under = Math.min(1, (f * bed.t) / 0.25);
            h += (bed.out + 0.55 * (a - 0.5) + gone) * under * (0.35 + 0.65 * Math.sqrt(round)) + 0.3 * (a - 0.5) * (g - 0.5);
            h -= 0.55 * (1 - step(0.05, 0.4, gap)) * step(0.45, 0.8, bed.hard);
            tone += 0.13 * (a - 0.5) - 0.14 * (1 - step(0.05, 0.35, gap)) - (gone ? 0.1 : 0);
          } else {
            // Soft beds lie back under their own debris.
            const r = rill(u, v);
            h += bed.out - 0.7 * f + 0.28 * Math.abs(r) + 0.12 * R;
            tone += 0.07 + 0.1 * r;
          }
          tone += 0.1 * R - 0.16 * step(0.05, 0.5, stain(u, v)) + 0.1 * B;
          return [h, clamp(tone)];
        };
      })();
    return (n, { period, slope, reach }) => {
      const cell = period / n, h = new Float32Array(n * n), tone = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
      for (let j = 0, k = 0; j < n; j++)
        for (let i = 0; i < n; i++, k++) [h[k], tone[k]] = cliff((i + 0.5) / n, (j + 0.5) / n);
      const wrap = (i) => ((i % n) + n) % n, steps = [], next = random(977);
      for (let d = 1.2; d * cell < reach; d = d * 1.22 + 0.5) steps.push(d);
      const put = (v) => Math.min(255, Math.floor(clamp(v) * 255 + next()));
      for (let j = 0, k = 0; j < n; j++)
        for (let i = 0; i < n; i++, k++) {
          const gx = (h[j * n + wrap(i + 1)] - h[j * n + wrap(i - 1)]) / (2 * cell),
            gy = (h[wrap(j + 1) * n + i] - h[wrap(j - 1) * n + i]) / (2 * cell);
          let up = -1;
          for (const d of steps) {
            const y = Math.floor(j + d), f = j + d - y;
            up = Math.max(up, (h[wrap(y) * n + i] * (1 - f) + h[wrap(y + 1) * n + i] * f - h[k]) / (d * cell));
          }
          out[k * 4] = put(0.5 + (0.5 * gx) / slope);
          out[k * 4 + 1] = put(0.5 + (0.5 * gy) / slope);
          out[k * 4 + 2] = put(0.5 + (0.5 * up) / slope);
          out[k * 4 + 3] = put(tone[k]);
        }
      return out;
    };
  };
  function wallTile(T, tier) {
    const n = tier === "high" ? 1024 : 512, data = new Uint8Array(n * n * 4);
    for (let k = 0; k < data.length; k += 4) data[k] = data[k + 1] = data[k + 3] = 128;
    const tile = new T.DataTexture(data, n, n);
    tile.wrapS = tile.wrapT = T.RepeatWrapping;
    tile.magFilter = T.LinearFilter;
    tile.minFilter = T.LinearMipmapLinearFilter;
    tile.generateMipmaps = true;
    tile.anisotropy = tier === "high" ? 8 : 4;
    tile.needsUpdate = true;
    const lay = (baked) => (data.set(baked), (tile.needsUpdate = true));
    const here = () => lay(wallWork()(n, WALL)); // no worker allowed: on this thread
    try {
      const address = URL.createObjectURL(
        new Blob([`const bake=(${wallWork})();onmessage=({data:[n,w]})=>{const d=bake(n,w);postMessage(d,[d.buffer])}`], {
          type: "text/javascript",
        }),
      );
      const worker = new Worker(address), end = () => (worker.terminate(), URL.revokeObjectURL(address));
      worker.onmessage = ({ data: baked }) => (end(), lay(baked));
      worker.onerror = (event) => (event.preventDefault(), end(), here());
      worker.postMessage([n, WALL]);
    } catch {
      here();
    }
    return tile;
  }

  const SHAPE = `
    // Beds of uneven thickness: base (x), thickness (y), hardness (z), number (w).
    vec4 bedOf(float s,float mean,int seed){
      float c=floor(s/mean);
      for(int k=0;k<2;k++){
        float lo=(c+.40*canyonHash(int(c),5,seed))*mean,hi=(c+1.+.40*canyonHash(int(c)+1,5,seed))*mean;
        if(s<lo){c-=1.;continue;}
        if(s>=hi){c+=1.;continue;}
        return vec4(lo,hi-lo,.5+.5*canyonHash(int(c),9,seed),c);
      }
      float lo=(c+.40*canyonHash(int(c),5,seed))*mean,hi=(c+1.+.40*canyonHash(int(c)+1,5,seed))*mean;
      return vec4(lo,hi-lo,.5+.5*canyonHash(int(c),9,seed),c);
    }
    float bedDip(vec2 p){return 16.*canyonNoise(p.x/1100.,p.y/1400.,347)+.014*(p.x+1450.)-.009*(p.y-3400.);}
    // Hard beds stand as cliffs, soft beds lie back as ledges: the wall climbs in steps.
    float terrace(float s,float mean,int seed,float resist){
      vec4 b=bedOf(s,mean,seed);
      float f=clamp((s-b.x)/b.y,0.,1.);
      float a=mix(.36,.70,b.z),low=mix(.30,.16,resist);
      float g=f<a?low*(f/a):low+(1.-low)*ss(f,a-.06,1.);
      return b.x+b.y*mix(g,f,.12);
    }
    // A few thick beds that stand as cliffs, and between them slopes of thin beds. Every bed swells and
    // thins along the wall; the thinner ones pinch out. x: base, y: top, z: cliff, w: number.
    const float UNIT[13]=float[13](-1700.,-1575.,-1440.,-1382.,-1350.,-1262.,-1035.,-988.,-964.,-880.,-762.,-700.,-560.);
    const int CLIFF[13]=int[13](0,1,0,1,0,1,0,1,0,1,0,1,0);
    float gUnder=0.;
    float unitBase(int i,vec2 p){return UNIT[i]+16.0*(canyonNoise(p.y/1250.+float(i)*.37,p.x/900.+float(i)*5.3,911)+.35*canyonNoise(p.y/330.,p.x/420.+float(i)*3.7,917));}
    vec4 unitOf(float s,vec2 p){
      float lo=unitBase(0,p),under=0.;
      for(int i=0;i<12;i++){
        float hi=max(lo,unitBase(i+1,p));
        if(s<hi){gUnder=under;return vec4(lo,hi,float(CLIFF[i]),float(i));}
        under=hi-lo;lo=hi;
      }
      gUnder=0.;return vec4(lo,lo+200.,0.,12.);
    }
    float ridge(float n){return 1.-2.*abs(n);}
    float fbm(vec2 p,int seed){return canyonNoise(p.x,p.y,seed)+.5*canyonNoise(p.x*2.03+7.,p.y*2.03,seed+1)+.25*canyonNoise(p.x*4.1,p.y*4.1+3.,seed+2);}
    float pits(vec2 p,float cell,int seed,float share){
      vec2 i=floor(p/cell);float s=0.;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        ivec2 c=ivec2(i)+ivec2(x,y);
        float k=.5+.5*canyonHash(c.x,c.y,seed);
        if(k>share)continue;
        vec2 at=(vec2(c)+.5+.32*vec2(canyonHash(c.x,c.y,seed+1),canyonHash(c.x,c.y,seed+2)))*cell;
        float z=.5+.5*canyonHash(c.x,c.y,seed+3),r=cell*mix(.10,.36,z*z),age=.25+.75*(.5+.5*canyonHash(c.x,c.y,seed+4));
        vec2 q=p-at;
        float d=length(q)/r*(1.+.16*canyonNoise(p.x/r*1.1,p.y/r*1.1,seed+5));
        if(d>2.4)continue;
        float bowl=d<1.?max(d*d-1.,-.72):0.;
        s+=r*age*(.30*bowl+.07*exp(-(d-1.)*(d-1.)*(d<1.?22.:6.)));
      }
      return s;
    }
    // Height used for light and colour only. The mesh keeps groundHeight().
    // level: height of the mesh here. Beds follow it, so they run level across the wall as drawn.
    float shape(vec2 p,float level){
      float z=p.y;
      float center=canyonCenter(z),side=p.x<center?-1.:1.;
      float along=z+30.*canyonNoise(p.x/170.,z/210.,691);
      // Spurs and gullies: the wall itself moves in and out, sharp on the spurs.
      float flute=17.*ridge(canyonNoise(along/165.,side*7.,701))+7.*ridge(canyonNoise(along/71.,side*3.+p.x/420.,709))
        +3.*ridge(canyonNoise(along/31.,side*5.+p.x/160.,719))+.9*ridge(canyonNoise(along/13.,p.x/60.,727));
      groundHeight(p.x,z);
      float w=clamp(gWall*1.5,0.,1.);
      float upper=1.-ss(-level,1250.,1500.);
      float y=groundHeight(p.x+side*w*(.22+.78*upper)*(flute-12.),z);
      float plateau=1.-gIncision,low=ss(-level,1360.,1560.);
      // Steps in the bedded part of the walls, big and small.
      float exposed=ss(-level,650.,730.)*(1.-ss(-level,1400.,1580.));
      float s=level+bedDip(p);
      vec4 unit=unitOf(s,p);float into=s-unit.x,thick=max(unit.y-unit.x,1.);
      float t;
      if(unit.z>.5){
        // A cliff makes up at its foot the height the slope below it lay back, and breaks along upright joints.
        t=s-.52*min(gUnder,90.)*(1.-ss(into/thick,0.,.34));
        float joint=canyonNoise(along/23.,unit.w*3.+p.x/200.,953),pillar=canyonNoise(along/58.,unit.w*5.+p.x/300.,967);
        y+=exposed*(3.4*ridge(joint)+7.5*pillar)*ss(into,0.,8.)*ss(unit.y-s,0.,10.);
      }else{
        t=s-.52*min(into,90.);
        t+=.55*(terrace(s,11.,607,.4)-s);
      }
      y+=(t-s)*exposed;
      // Loose slopes at the foot: runnels down the fall line.
      float foot=w*ss(-level,1180.,1420.);
      y-=foot*3.2*abs(canyonNoise((z+.25*p.x)/19.,p.x/150.,739));
      y+=w*(1.5*canyonNoise(p.x/21.,z/21.,743)+.8*canyonNoise(p.x/9.,z/9.,751));
      // Plateau: worn ground, small old craters.
      float flat_=(1.-w)*(1.-low);
      y+=flat_*(4.2*fbm(p/230.,757)+1.5*fbm(p/47.,761)+.5*fbm(p/15.,769));
      y+=flat_*(pits(p,430.,773,.30)+pits(p+90.,170.,787,.30)+pits(p,71.,797,.26));
      return y;
    }`;

  const HEIGHT_PASS = (ground) => `${ground}${CHART}${SHAPE}
    uniform float size;uniform sampler2D levels;
    void main(){
      vec4 l=texelFetch(levels,ivec2(gl_FragCoord.xy),0);
      float level=${H0}+${HR}*(l.r*65280.+l.g*255.)/65535.;
      float h=shape(p4xz(gl_FragCoord.xy/size),level);
      float v=floor(clamp((h-(${H0}))/${HR},0.,1.)*65535.+.5);
      gl_FragColor=vec4(floor(v/256.)/255.,mod(v,256.)/255.,l.rg);
    }`;
  // The mesh itself, drawn from above into the chart: its height at every place.
  const LEVEL_VERTEX = `precision highp float;${CHART}varying float level;void main(){level=position.y;gl_Position=vec4(2.*p4uv(position.xz)-1.,0.,1.);}`;
  const LEVEL_PASS = `precision highp float;varying float level;
    void main(){float v=floor(clamp((level-(${H0}))/${HR},0.,1.)*65535.+.5);gl_FragColor=vec4(floor(v/256.)/255.,mod(v,256.)/255.,0.,1.);}`;
  const READ = `
    uniform float size;uniform sampler2D heights;
    float tall(ivec2 p){vec4 t=texelFetch(heights,clamp(p,ivec2(0),ivec2(int(size)-1)),0);return ${H0}+${HR}*(t.r*65280.+t.g*255.)/65535.;}
    float height(vec2 xz){
      vec2 g=p4uv(xz)*size-.5,i=floor(g),f=g-i;ivec2 o=ivec2(i);
      return mix(mix(tall(o),tall(o+ivec2(1,0)),f.x),mix(tall(o+ivec2(0,1)),tall(o+ivec2(1,1)),f.x),f.y);
    }
    float heightNear(vec2 xz){return tall(ivec2(p4uv(xz)*size));}`;
  // Normal (rg), sun (b), sky (a).
  const LIGHT_PASS = (sun) => `precision highp float;precision highp int;${CHART}${READ}
    void main(){
      vec2 uv=gl_FragCoord.xy/size,xz=p4xz(uv),e=p4cell(uv,size);
      ivec2 c=ivec2(gl_FragCoord.xy);
      float y=tall(c);
      vec3 n=normalize(vec3(-(tall(c+ivec2(1,0))-tall(c-ivec2(1,0)))/(2.*e.x),1.,-(tall(c+ivec2(0,1))-tall(c-ivec2(0,1)))/(2.*e.y)));
      vec3 S=vec3(${sun.map(num).join(",")});
      vec2 to=normalize(S.xz);float rise=S.y/length(S.xz);
      float open=1.,d=max(e.x,e.y)*.9;
      for(int i=0;i<44;i++){
        open=min(open,rise-(height(xz+to*d)-y-.4)/d);
        if(open<-.12)break;
        d*=1.155;
        if(d>3600.)break;
      }
      float visible=smoothstep(-.03,.06,open);
      float blocked=0.;
      for(int k=0;k<12;k++){
        float a=float(k)*.5236+.2;vec2 v=vec2(cos(a),sin(a));
        float h=dot(-v,n.xz)/max(n.y,.05);h=0.;
        for(int r=0;r<9;r++){
          float far=5.*pow(180.,float(r)/8.);
          h=max(h,(heightNear(xz+v*far)-y)/far);
        }
        blocked+=h/sqrt(1.+h*h);
      }
      float sky=clamp(1.-blocked/12.,.10,1.);
      gl_FragColor=vec4(.5+.5*n.xz,visible,sky);
    }`;
  // Colour of the bare ground, stored as sqrt(1.8 * albedo). a: thick, hard beds.
  const TONE_PASS = (ground) => `${ground}${CHART}${SHAPE}${READ}
    uniform sampler2D shapes;
    vec3 bedTone(float id){
      float a=.5+.5*canyonHash(int(id),21,811),b=.5+.5*canyonHash(int(id),23,821);
      vec3 rust=vec3(.285,.128,.074),dark=vec3(.150,.082,.060),ochre=vec3(.350,.183,.102),pale=vec3(.430,.300,.208);
      vec3 c=mix(rust,ochre,ss(a,.35,.8));
      c=mix(c,dark,ss(b,.62,.80));
      return mix(c,pale,.75*ss(a,.86,.97)*(1.-ss(b,.5,.7)));
    }
    void main(){
      vec2 uv=gl_FragCoord.xy/size,xz=p4xz(uv);
      float y=tall(ivec2(gl_FragCoord.xy));
      vec4 m=texelFetch(shapes,ivec2(gl_FragCoord.xy),0);
      vec3 n=vec3(m.x*2.-1.,0.,m.y*2.-1.);n.y=sqrt(max(1.-dot(n,n),.0004));
      groundHeight(xz.x,xz.y);
      float w=clamp(gWall*1.5,0.,1.);
      vec4 raw=texelFetch(heights,ivec2(gl_FragCoord.xy),0);
      float level=${H0}+${HR}*(raw.b*65280.+raw.a*255.)/65535.;
      float s=level+bedDip(xz);
      vec4 unit=unitOf(s,xz),thin=bedOf(s,11.,607);
      float into=s-unit.x,smear=.5+.5*canyonNoise(xz.x/260.,xz.y/340.,823);
      // Cliffs: one stone each, stained in broad patches. Slopes: thin beds, darker and redder.
      vec3 stone=mix(vec3(.258,.128,.076),vec3(.430,.290,.195),.5+.5*canyonHash(int(unit.w),31,811));
      stone*=1.+.16*canyonNoise(xz.y/190.,s/70.+unit.w*4.,971)-.10*ss(into,18.,0.);
      vec3 slope=mix(vec3(.168,.080,.054),bedTone(thin.w+40.),.30+.20*smear);
      // The border of a bed is as soft as about half a texel of this map is tall on the wall, or it would break into teeth.
      float edge=min(into,unit.y-s),texel=1.+.4*length(vec2(dFdx(s),dFdy(s)));
      float cliffy=.5+(unit.z-.5)*clamp(edge/texel,0.,1.);
      vec3 rock=mix(slope,stone,cliffy);
            float steep=1.-n.y;
      float cliff=smoothstep(.30,.62,steep);
      // Ledges carry what falls from the bed above, and dust.
      vec3 dust=vec3(.315,.160,.094);
      vec3 rubble=mix(stone,dust,.60);
      float along=xz.y+.35*xz.x;
      float streak=canyonNoise(along/17.,y/210.,827)+.6*canyonNoise(along/7.,y/120.,829);
      rock*=1.-.20*cliff*smoothstep(.05,.7,streak);
      float loose=(1.-cliff)*(.55+.45*smoothstep(.45,.2,steep));
      vec3 c=mix(rock,rubble,loose*.80);
      // The foot of the walls, paler with the sediment of the floor.
      float foot=ss(-y,1240.,1600.)*(1.-cliff);
      c=mix(c,vec3(.345,.262,.190),foot*.62);
      // Plateau: rust dust in broad patches, thinner on brows.
      float top=(1.-w)*(1.-ss(-y,760.,900.));
      float patch_=fbm(xz/900.,839)+.45*fbm(xz/190.,853)+.2*fbm(xz/45.,857);
      vec3 plain=mix(vec3(.225,.110,.066),vec3(.345,.178,.100),smoothstep(-.75,.75,patch_));
      plain=mix(plain,vec3(.40,.245,.150),.35*smoothstep(.35,1.,fbm(xz/520.+9.,859)));
      c=mix(c,plain*(1.-.35*smoothstep(.04,.25,steep)),top);
      c*=1.+.10*canyonNoise(xz.x/33.,xz.y/33.,863)+.06*canyonNoise(xz.x/11.,xz.y/11.,877);
      // Thick hard beds break into large blocks, thin ones into small.
      float massive=ss(cliffy,.25,.95);
      gl_FragColor=vec4(sqrt(clamp(c*1.8,0.,1.)),massive);
    }`;
  // Sunlight that the opposite wall and the floor send on: one bounce, gathered over the height field.
  const BOUNCE_PASS = (sun) => `precision highp float;precision highp int;${CHART}${READ}
    uniform sampler2D shapes,tones;uniform vec3 floorTone;uniform float texels;
    void main(){
      vec2 uv=gl_FragCoord.xy/texels,xz=p4xz(uv);
      vec3 S=vec3(${sun.map(num).join(",")});
      vec4 m=textureLod(shapes,uv,2.);
      vec3 n=vec3(m.x*2.-1.,0.,m.y*2.-1.);n.y=sqrt(max(1.-dot(n,n),.0025));
      vec3 at=vec3(xz.x,height(xz)+2.,xz.y)+n*3.,sum=vec3(0.);
      for(int k=0;k<16;k++){
        float a=(float(k)+.5)*.392699;vec2 v=vec2(cos(a),sin(a));
        float top=-9.,d=16.;
        for(int i=0;i<13;i++){
          float next=d*1.45,mid=d*1.204;
          vec2 q=at.xz+v*mid;vec2 u=p4uv(q);
          float h=height(q);
          vec3 to=vec3(q.x,h,q.y)-at;float r2=dot(to,to);float lift=to.y/mid;
          if(lift>top){
            vec4 b=textureLod(shapes,u,3.);
            vec3 nb=vec3(b.x*2.-1.,0.,b.y*2.-1.);nb.y=sqrt(max(1.-dot(nb,nb),.01));
            vec3 dir=to/sqrt(r2);
            float give=max(dot(n,dir),0.)*max(-dot(nb,dir),0.)/(3.14159*r2)*mid*(next-d)*.392699/nb.y;
            vec3 tone=textureLod(tones,u,3.).rgb;tone*=tone/1.8;
            tone=mix(tone,floorTone,smoothstep(1400.,1560.,-h)*smoothstep(.75,.92,nb.y));
            sum+=tone*(b.z*max(dot(nb,S),0.)*min(give,.25));
            top=lift;
          }
          d=next;
        }
      }
      gl_FragColor=vec4(sqrt(clamp(sum*2.,0.,1.)),1.);
    }`;

  function bake(T, renderer, tier, sun, ground, floorTone, mesh) {
    const size = Math.min(SIZE[tier], renderer.capabilities.maxTextureSize);
    const target = (n, mip) => {
      const t = new T.WebGLRenderTarget(n, n, {
        minFilter: mip ? 1008 : 1003, magFilter: mip ? 1006 : 1003,
        generateMipmaps: !!mip, depthBuffer: false, stencilBuffer: false,
      });
      t.texture.anisotropy = mip ? Math.min(tier === "low" ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) : 1;
      return t;
    };
    const levels = target(size), heights = target(size), shapes = target(size, true), tones = target(size, true), bounce = target(384, true);
    const uniforms = {
      size: { value: size }, levels: { value: null }, texels: { value: 384 }, heights: { value: null }, shapes: { value: null }, tones: { value: null },
      floorTone: { value: new T.Vector3(...floorTone) },
    };
    const FLAT = "void main(){gl_Position=vec4(position.xy,0.,1.);}";
    const pass = (fragmentShader, vertexShader = FLAT) =>
      new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: 2, depthTest: false, depthWrite: false });
    const triangle = new T.BufferGeometry();
    triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const quad = new T.Mesh(triangle, null), scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quad.frustumCulled = false;
    scene.add(quad);
    const before = renderer.getRenderTarget(), clear = renderer.autoClear;
    renderer.autoClear = false;
    for (const [code, to, name, vertex] of [
      [LEVEL_PASS, levels, "levels", LEVEL_VERTEX],
      [HEIGHT_PASS(ground), heights, "heights"],
      [LIGHT_PASS(sun), shapes, "shapes"],
      [TONE_PASS(ground), tones, "tones"],
      [BOUNCE_PASS(sun), bounce, null],
    ]) {
      const m = (quad.material = pass(code, vertex));
      quad.geometry = vertex ? mesh.geometry : triangle;
      renderer.setRenderTarget(to);
      renderer.render(scene, camera);
      if (name) uniforms[name].value = to.texture;
      m.dispose();
    }
    renderer.setRenderTarget(before);
    renderer.autoClear = clear;
    heights.dispose();
    levels.dispose();
    triangle.dispose();
    return { shapes: shapes.texture, tones: tones.texture, bounce: bounce.texture };
  }

  // Lays the maps into the canyon material of a page. To be called after its snow is in place.
  // `floorTone`: mean colour of the basin floor, which sends light on into the shaded walls.
  function ground(T, { renderer, material, mesh, tier, bankCuts, impacts, floorTone, air = AIR }) {
    const S = new T.Vector3(...SUN).normalize();
    const maps = bake(T, renderer, tier, S.toArray(), groundGLSL({ bankCuts, impacts }), floorTone, mesh);
    const uniforms = {
      p4Shapes: { value: maps.shapes }, p4Tones: { value: maps.tones }, p4Bounce: { value: maps.bounce },
      p4Wall: { value: wallTile(T, tier) }, p4Sun: { value: S },
      p4Air: { value: new T.Vector3(...air.colour) }, p4Glow: { value: new T.Vector3(...air.glow) },
      p4Haze: { value: new T.Vector2(air.thin, AIR.scale) },
    };
    const before = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, r) => {
      before(shader, r);
      Object.assign(shader.uniforms, uniforms);
      const names = /varying\s+(vec3|float)\s+(basin(?:Position|Normal|Slope|AO|Sun))\s*;/g;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec4 p4AirV;uniform vec3 p4Air,p4Glow,p4Sun;uniform vec2 p4Haze;")
        .replace("#include <fog_vertex>", `#include <fog_vertex>
        {
        // Exponential in height, integrated along the view ray.
        vec3 ray=basinPositionV-cameraPosition;float far=length(ray);
        float a=max(cameraPosition.y+1650.,0.)/p4Haze.y,b=max(basinPositionV.y+1650.,0.)/p4Haze.y;
        float mean=abs(b-a)>.002?(exp(-a)-exp(-b))/(b-a):exp(-a);
        p4AirV=vec4((p4Air+p4Glow*pow(.5+.5*dot(ray/far,p4Sun),3.))/vec3(2.45,1.91,1.38),far*p4Haze.x*mean);
        }`)
        .replace(names, "varying $1 $2V;")
        .replace(/\b(basin(?:Position|Normal|Slope|AO|Sun))\s*=/g, "$1V=");
      let code = shader.fragmentShader.replace(names, "varying $1 $2V; $1 $2;");
      const put = (line, by) => {
        if (!code.includes(line)) throw new Error("planet 4: no " + line.slice(0, 60));
        code = code.replace(line, () => by);
      };
      put("bool buried=false;", `bool buried=false;float p4Rock=0.,p4Away=0.;vec3 p4X,p4Y;
      // Texture gradients follow from the two steps of the position, so the branches below stay exact.
      const mat2 P4T=mat2(.914,-.406,.406,.914);
      vec4 p4Read(sampler2D map,vec2 at,vec2 size){return textureGrad(map,at/size,P4T*p4X.xz/size,P4T*p4Y.xz/size);}
`);
      put("if(buried)return .5;", "if(buried||p4Rock>.995||p4Away>.995)return .5;");
      put(
        "void main() {",
        `
      ${CHART}
      uniform sampler2D p4Shapes,p4Tones,p4Bounce,p4Wall;
      uniform vec3 p4Sun;
      vec3 p4N,p4Lean,p4Bare;vec2 p4At;vec4 p4Wide;float p4Shade,p4Steep,p4Mesh,p4Rise,p4Hollow,p4Grain;varying vec4 p4AirV;
      void p4Open(){
        basinPosition=basinPositionV;basinNormal=normalize(basinNormalV);basinSlope=basinSlopeV;basinAO=basinAOV;basinSun=basinSunV;
        p4Shade=p4Hollow=p4Grain=1.;p4Rise=0.;p4Lean=p4Bare=vec3(0.);
        p4X=dFdx(basinPosition);p4Y=dFdy(basinPosition);
        p4Away=smoothstep(120.,420.,length(vViewPosition));
        p4Mesh=basinSlope;p4N=basinNormal;p4Steep=basinSlope;
        // The floor of the basin keeps its own ground, and there the maps are not read at all.
        p4Rock=1.-smoothstep(1330.,1500.,-basinPosition.y)*(1.-smoothstep(.20,.42,basinSlope));
        if(p4Rock>.002){
          vec2 t=(basinPosition.xz-P4C)/P4L,w=.5/(P4A*P4L*(1.+t*t));
          p4At=.5+.5*atan(t)/P4A;p4Wide=vec4(p4X.xz*w,p4Y.xz*w);
          vec2 edge=min(p4At,1.-p4At);
          p4Rock*=smoothstep(0.,.03,min(edge.x,edge.y));
          vec4 m=textureGrad(p4Shapes,p4At,p4Wide.xy,p4Wide.zw);
          p4N=vec3(m.x*2.-1.,0.,m.y*2.-1.);p4N.y=sqrt(max(1.-dot(p4N,p4N),.0009));p4N=normalize(p4N);
          p4Steep=1.-p4N.y;
          // Where the mesh lies in shade or turns from the sun, the finer map does not light it up.
          basinSun=mix(basinSun,m.b*smoothstep(0.,.10,basinSun)*smoothstep(.02,.20,dot(basinNormal,p4Sun)),p4Rock);
          basinAO=mix(basinAO,m.a,p4Rock);
          basinSlope=mix(basinSlope,p4Steep,p4Rock);
          basinNormal=normalize(mix(basinNormal,p4N,p4Rock));
        }else p4Rock=0.;
      }
      // Beds, joints and shadow lines a few metres apart, on whichever way the wall faces.
      bool p4Turn=false;
      vec4 p4Beds(vec2 uv,vec2 dx,vec2 dy,vec3 t,float weight){
        vec4 k=textureGrad(p4Wall,uv,dx,dy);
        vec2 g=(k.rg*2.-1.)*2.2;if(p4Turn)g=g.yx;
        p4Lean-=(g.x*t+vec3(0.,g.y,0.))*weight;
        float up=(k.b*2.-1.)*2.2;
        return vec4(k.a,1.-smoothstep(p4Rise-.12,p4Rise+.38,up),1.-smoothstep(-.1,1.7,up),0.)*weight;
      }
      void p4Detail(){
        float far=length(vViewPosition),loose=max(p4Rock,p4Away);
        float face=smoothstep(.20,.42,p4Steep)*smoothstep(.16,.34,p4Mesh)*p4Rock;
        if(p4Rock>0.){
          vec4 tone=textureGrad(p4Tones,p4At,p4Wide.xy,p4Wide.zw);
          p4Bare=tone.rgb*tone.rgb/1.8;
          if(face>.01){
            p4Rise=dot(p4Sun,p4N)/max(dot(p4Sun,normalize(vec3(0.,1.,0.)-p4N*p4N.y)),.05);
            float side=smoothstep(.46,.54,abs(p4N.z)/(abs(p4N.x)+abs(p4N.z)+1e-4)),big=tone.a>.5?.34:1.;
            vec3 q=vec3(basinPosition.x,basinPosition.y+.014*(basinPosition.x+1450.)-.009*(basinPosition.z-3400.),basinPosition.z)*big/160.;
            vec3 qx=p4X*big/160.,qy=p4Y*big/160.;
            // The same drawing, turned on its side, gives the joints of the thick beds.
            p4Turn=tone.a>.5;
            vec4 beds=vec4(0.);
            if(side<.99)beds+=p4Beds(p4Turn?q.yz+.31:q.zy,p4Turn?qx.yz:qx.zy,p4Turn?qy.yz:qy.zy,vec3(0.,0.,1.),1.-side);
            if(side>.01)beds+=p4Beds((p4Turn?q.yx:q.xy)+.37,p4Turn?qx.yx:qx.xy,p4Turn?qy.yx:qy.xy,vec3(1.,0.,0.),side);
            // Inside a thick bed there are no lines between beds, only upright joints.
            float ink=face*(1.-.60*tone.a);
            p4Bare*=mix(1.,.62+.76*beds.x,ink);
            p4Shade=mix(1.,beds.y,ink*(1.-.72*tone.a));
            p4Hollow=mix(1.,.50+.62*beds.z,ink);
            p4Lean*=ink*.62;
          }
        }
        float k=(1.-face)*loose;
        if(k>.004){
        vec2 flatUV=P4T*basinPosition.xz;
        vec4 crust=p4Read(snowRelief,flatUV,vec2(48.)),broad=p4Read(snowRelief,flatUV,vec2(310.,270.));
        vec2 lie=(crust.rg*2.-1.)*.42+(broad.rg*2.-1.)*.16;
        float grain=.34*(crust.b-.5)+.22*(broad.b-.5);
        if(far<260.){
          vec4 skin=p4Read(snowSkin,flatUV,vec2(5.));
          lie+=(skin.rg*2.-1.)*.36*p4Rock;grain+=.30*(skin.a-.5)*p4Rock;
        }
        lie=vec2(dot(lie,vec2(.914,-.406)),dot(lie,vec2(.406,.914)))*k;
        p4Lean-=vec3(lie.x,0.,lie.y);
        p4Grain=1.+k*grain;
        p4Bare*=p4Grain;
        }
      }
      void main() {
        p4Open();`,
      );
      put(
        "diffuseColor.rgb=mix(diffuseColor.rgb,snowColor,snowHold);",
        `diffuseColor.rgb=mix(diffuseColor.rgb*p4Grain,p4Bare,p4Rock);
      diffuseColor.rgb=mix(diffuseColor.rgb,snowColor,snowHold);
      frost=max(frost,snowHold);`,
      );
      // Rough ground mirrors the sky no differently from how it scatters it (three.js turns the mirrored
      // ray into the normal as the roughness nears 1), so one reading of the sky serves both.
      put("#include <lights_fragment_maps>", `#if defined(USE_ENVMAP)&&defined(ENVMAP_TYPE_CUBE_UV)
        iblIrradiance+=getIBLIrradiance(geometryNormal);
        if(material.roughness>.8)radiance+=iblIrradiance*RECIPROCAL_PI;
        else radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
      #endif`);
      // The water model covers a small square; outside it there is nothing to read.
      if (code.includes("vec4 basinState=mix(texture2D(basinPrevious,siteUV),texture2D(basinCurrent,siteUV),basinMix)*insideSite;"))
        put("vec4 basinState=mix(texture2D(basinPrevious,siteUV),texture2D(basinCurrent,siteUV),basinMix)*insideSite;",
          "vec4 basinState=vec4(0.);if(insideSite>0.)basinState=mix(textureLod(basinPrevious,siteUV,0.),textureLod(basinCurrent,siteUV,0.),basinMix);");
      // Grains of the snow a few centimetres wide are read only where they can be seen.
      put("near=texture2D(snowSkin,q/4.);", `near=vec4(.5);
        if(length(vViewPosition)<${num(tier === "low" ? 160 : tier === "mid" ? 260 : 400)})near=p4Read(snowSkin,q,vec2(4.));`);
      put("buried=snowClosed;", "if(p4Rock>0.||(p4Away>0.&&!snowClosed))p4Detail();\n      buried=snowClosed;");
      // Shelter: hollows that see little sky, the side away from the wind, and shade. Steep ground holds none,
      // and where the model has water or wet ground (thaw round the installations) none is added.
      const cover = code.match(/float snowCover=(.+);/);
      if (!cover) throw new Error("planet 4: no snow cover");
      put(cover[0], `float snowCover=${cover[1]};
      if(snowCover<.998&&basinPosition.y<-${num(DRIFT.ledge[0])}&&basinSlope*${num(DRIFT.hold)}<.36){
        vec2 away=(basinPosition.xz-vec2(-1430.,3260.)+vec2(sin(basinPosition.z*.0031),sin(basinPosition.x*.0043))*60.)*vec2(1.15,.62);
        float shelter=smoothstep(.10,.50,1.-basinAO)+.45*smoothstep(.02,.30,dot(basinNormal.xz,vec2(.914,.406)))+.35*(1.-basinSun);
        float far=length(away);
        float drift=(${num(DRIFT.open)}+${num(DRIFT.lee)}*min(shelter,1.)+.11*(1.-smoothstep(${num(DRIFT.reach[0])},${num(DRIFT.reach[0])}*1.7,far)))
          *(1.-smoothstep(.15,.36,basinSlope*${num(DRIFT.hold)}))*(1.-.35*smoothstep(.25,.50,p4Mesh))
          *smoothstep(${num(DRIFT.ledge[0])},${num(DRIFT.ledge[1])},-basinPosition.y)*(1.-smoothstep(${num(DRIFT.reach[0])},${num(DRIFT.reach[1])},far))
          *(1.-smoothstep(.001,.02,basinState.g+basinState.a));
        // Less than .05 would hardly show and still be read: it counts as none.
        snowCover=max(snowCover,drift-.05);
      }`);
      // Snow lies on what is level: on the ledges, not on the faces between them.
      put("snowGround(basinPosition,snowCover,bedEdge*bedWall,basinSlope,", `snowGround(basinPosition,snowCover,bedEdge*bedWall*(1.-p4Rock),clamp((basinSlope-p4Rock*.60*p4Lean.y)*${num(DRIFT.hold)},0.,1.),`);
      put(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
      if(p4Rock>0.)normal=normalize(mix(normal,(viewMatrix*vec4(p4N,0.)).xyz,p4Rock));`,
      );
      put("normal-gradient*(.35-.31*snowHold)", "normal-gradient*((.35-.31*snowHold)*(1.-p4Rock))");
      put("#include <emissivemap_fragment>", `normal=normalize(normal+(viewMatrix*vec4(p4Lean,0.)).xyz*(1.-.85*snowHold));
      #include <emissivemap_fragment>`);
      put("directLight.color *= basinSun;", "directLight.color *= basinSun*mix(1.,p4Shade,p4Rock*(1.-snowHold));");
      put(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
      if(p4Rock>0.){
        reflectedLight.indirectDiffuse*=mix(1.,p4Hollow,p4Rock*(1.-snowHold));
        vec3 sent=textureLod(p4Bounce,p4At,0.).rgb;sent*=sent*.5;
        reflectedLight.indirectDiffuse+=directionalLights[0].color*sent*p4Rock*1.4*BRDF_Lambert(material.diffuseColor)*(3.14159*(.35+.65*p4Hollow));
      }`,
      );
      put("#include <fog_fragment>", "");
      put(
        "#include <tonemapping_fragment>",
        `// Air, worked out at the vertices. It is lit by the same sun, so it goes dark with it.
      gl_FragColor.rgb=mix(p4AirV.rgb*directionalLights[0].color,gl_FragColor.rgb,exp(-p4AirV.a*vec3(.88,1.,1.14)));
      #include <tonemapping_fragment>`,
      );
      shader.fragmentShader = code;
    };
    material.customProgramCacheKey = () => key() + "-planet4-ground-v5";
    material.needsUpdate = true;
  }
  return Object.freeze({ ground, snow });
})();
