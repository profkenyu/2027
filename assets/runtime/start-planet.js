/*
 * 시작 화면의 행성 1
 *
 * 오프닝이 멈춘 화면(index.html)에서 열린 격납고 문 밖에 떠 있는 첫 목적지입니다.
 * 산줄기는 planet-01의 전단층과 같은 식 |sin(phase)|^n 을 따르고, 붉은 섬유는 그 비탈의 군락 안에만 자랍니다.
 *
 * 높이와 색은 오프닝이 재생되는 동안 화면 갱신마다 한 줄씩 만들어 그림 두 장에 담습니다. 도는 동안에는
 * 그 그림을 읽어 햇빛만 다시 계산합니다. three.js를 쓰지 않습니다.
 *
 * 부르는 법
 *   const planet = BTKStartPlanet.create({ tier, reduced, project });
 *   planet.prepare();   지표를 만들기 시작합니다(오프닝과 함께).
 *   planet.show();      START 화면이 나타날 때. 지표가 아직이면 끝나는 대로 나타납니다.
 *   planet.release();   페이지를 떠날 때 GPU 기억 공간을 비웁니다. 돌아오면 prepare()를 다시 부릅니다.
 * project(points)는 격납고 안의 좌표(미터)를 멈춘 화면의 픽셀로 바꿉니다. 문틀의 안쪽만 보이게 하는 데 씁니다.
 * drawing()은 멈춘 화면의 선 그림을 줍니다. 발판은 면 없이 선으로만 행성 위에 겹칩니다.
 *
 * 연출: 한 바퀴 240초(실제 행성의 자전보다 훨씬 빠름), 실제보다 크게 잡은 높낮이, 태양의 방향.
 */
window.BTKStartPlanet = (() => {
  "use strict";
  const SIZE = { high: 4096, mid: 3072, low: 2048 }; // width of the unrolled ground
  const PIXELS = { high: 4e6, mid: 2.4e6, low: 1.2e6 }; // most pixels drawn per picture
  const RATE = { high: 30, mid: 30, low: 20 }; // pictures per second
  const TURN = (2 * Math.PI) / 240;
  const FIRST = 1.3; // the face shown when START appears
  const AXIS = [-0.28, 0.94, 0.18];
  const DECLINE = -0.3615; // sine of the sun's height above the equator
  const rad = Math.PI / 180;
  const norm = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  };
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

  const HEAD = `#version 300 es
    precision highp float;precision highp int;
    const float PI=3.14159265;`;
  const FULL = `#version 300 es
    in vec2 a;out vec2 at;void main(){at=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
  const NOISE = `
    vec3 hash3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
    vec4 wave(vec3 p){
      vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.),d=30.*f*f*(f*(f-2.)+1.);
      vec2 o=vec2(0.,1.);
      vec3 g0=hash3(i)*2.-1.,g1=hash3(i+o.yxx)*2.-1.,g2=hash3(i+o.xyx)*2.-1.,g3=hash3(i+o.yyx)*2.-1.;
      vec3 g4=hash3(i+o.xxy)*2.-1.,g5=hash3(i+o.yxy)*2.-1.,g6=hash3(i+o.xyy)*2.-1.,g7=hash3(i+o.yyy)*2.-1.;
      float a=dot(g0,f),b=dot(g1,f-o.yxx),c=dot(g2,f-o.xyx),e=dot(g3,f-o.yyx);
      float k=dot(g4,f-o.xxy),l=dot(g5,f-o.yxy),m=dot(g6,f-o.xyy),n=dot(g7,f-o.yyy);
      float x0=mix(a,b,u.x),x1=mix(c,e,u.x),x2=mix(k,l,u.x),x3=mix(m,n,u.x),y0=mix(x0,x1,u.y),y1=mix(x2,x3,u.y);
      vec3 g=mix(mix(mix(g0,g1,u.x),mix(g2,g3,u.x),u.y),mix(mix(g4,g5,u.x),mix(g6,g7,u.x),u.y),u.z);
      return vec4(g+d*vec3(mix(mix(b-a,e-c,u.y),mix(l-k,n-m,u.y),u.z),mix(x1-x0,x3-x2,u.z),y1-y0),mix(y0,y1,u.z));
    }
    const mat3 turned=mat3(.7232,.4426,-.5301,-.2595,.8855,.3854,.6400,-.1412,.7553);
    float shown(float freq,float texel){return 1.-smoothstep(.22,.6,freq*texel);}
    float fractal(vec3 p,float freq,int octaves,float gain,float worn,float texel){
      float a=1.,s=0.;vec3 d=vec3(0.);
      for(int i=0;i<octaves;i++){
        float k=shown(freq,texel);
        if(k<=0.)break;
        vec4 g=wave(p*freq+float(i)*vec3(3.1,1.7,5.3));
        d+=g.xyz*a;
        s+=k*a*g.w/(1.+worn*dot(d,d));
        a*=gain;freq*=2.03;p=turned*p;
      }
      return s;
    }
    vec2 craters(vec3 n,float freq,float share,float fresh,float texel){
      vec2 sum=vec2(0.);
      if(shown(freq*1.6,texel)<=0.)return sum;
      vec3 p=n*freq,cell=floor(p);
      for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
        vec3 id=cell+vec3(x,y,z),r=hash3(id+freq);
        vec3 c=id+.15+.7*r;
        float depth=length(c);
        if(abs(depth-freq)>.5)continue;
        vec3 q=hash3(id*1.7+freq*3.+11.);
        if(q.x>share)continue;
        float size=mix(.16,.46,q.y*q.y*q.y);
        vec3 away=n-c/depth;
        float d=length(away)*freq/size;
        if(d>2.6)continue;
        vec4 bent=wave(n*freq*2.3/size*.5+q*9.);
        d*=1.+.13*bent.w+.05*wave(n*freq*3.1/size+q*5.).w;
        float age=mix(fresh,1.,q.z)*mix(.35,1.,r.x);
        float bowl=d<1.?max(d*d-1.,-.62-.25*r.y):0.;
        float rim=exp(-(d-1.)*(d-1.)*(d<1.?26.:7.));
        sum.x+=size/freq*age*(.30*bowl+.085*rim);
        sum.y=max(sum.y,age*exp(-max(d-1.,0.)*2.4)*smoothstep(.75,1.05,d));
      }
      return sum;
    }
    float smax(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}`;

  // The globe is unrolled about its own axis (y), so turning it is a shift of longitude.
  const GLOBE = `
    uniform vec2 size;
    vec3 globe(vec2 uv,out float texel){
      float lon=(uv.x-.5)*2.*PI,lat=(uv.y-.5)*PI;
      texel=PI/size.y;
      return vec3(sin(lon)*cos(lat),sin(lat),cos(lon)*cos(lat));
    }`;

  // Shear belts. The ground of planet-01 folds along phase = warped distance; |sin(phase)|^n
  // is a crest and its flank carries the fibre. Here two belts follow the same rule.
  const SHEAR = `
    vec3 bent(vec3 n){return n+.24*vec3(wave(n*1.7+4.).w,wave(n*1.7+17.).w,wave(n*1.7+31.).w)+.022*vec3(wave(n*8.+6.).w,wave(n*8.+19.).w,wave(n*8.+37.).w)+.0035*vec3(wave(n*31.+6.).w,wave(n*31.+19.).w,wave(n*31.+37.).w);}
    // x: shear coordinate, y: how deep inside the belt. A belt runs for a while and stops.
    vec2 beltA(vec3 p){
      float c=wave(p*vec3(.80,1.55,.80)+vec3(12.3,4.1,7.7)).w+.05*wave(p*4.1+3.).w;
      float edge=.17+.10*wave(p*3.3+71.).w+.05*wave(p*11.+5.).w;
      return vec2(c,(1.-smoothstep(edge*.55,edge,abs(c+.02)))*smoothstep(-.20,.08,wave(p*1.5+88.).w+.3*wave(p*5.+2.).w));
    }
    vec2 beltB(vec3 p){
      float c=wave(p*vec3(1.35,.75,1.05)+vec3(41.7,22.9,3.3)).w+.05*wave(p*4.7+9.).w;
      float edge=.115+.07*wave(p*3.9+23.).w+.035*wave(p*12.+15.).w;
      return vec2(c,(1.-smoothstep(edge*.55,edge,abs(c-.03)))*smoothstep(-.16,.10,wave(p*1.4+53.).w+.3*wave(p*5.+12.).w));
    }
    // Relief drawn out along the belt: noise whose third direction is the shear coordinate.
    float lineated(vec3 p,float c,float freq,int octaves,float gain,float texel){
      float a=1.,s=0.;
      for(int i=0;i<octaves;i++){
        float k=shown(freq*1.4,texel);
        if(k<=0.)break;
        float g=wave(p*freq*.40+vec3(.62,.51,.59)*c*freq*1.15+float(i)*vec3(5.1,2.7,8.3)).w;
        // Sharp crests and open troughs, as in broken rock.
        s+=k*a*mix(g,.34-1.5*abs(g),i<2?.35:.7);
        a*=gain;freq*=1.93;
      }
      return s;
    }
    float foldPhase(vec3 p,float c){return c*118.+3.4*wave(p*4.3+27.).w+2.6*wave(p*11.+8.).w+1.5*wave(p*27.+18.).w;}
    float flank(float w){return smoothstep(.32,.74,w)*(1.-smoothstep(.79,.99,w));}`;

  const HEIGHT = `${HEAD}in vec2 at;out vec4 o;${NOISE}${GLOBE}${SHEAR}
    void main(){
      float texel;vec3 n=globe(at,texel),p=bent(n);
      float land=.0120*fractal(p,2.3,12,.56,.7,texel);
      float rough=fractal(p+.5,15.,9,.66,.8,texel);
      // Broken ground: sharp crests at every scale the map can hold.
      float craggy=0.,am=1.,fr=34.;vec3 cq=p+1.7;
      for(int i=0;i<6;i++){float k=shown(fr*1.3,texel);if(k<=0.)break;craggy+=k*am*(.30-1.4*abs(wave(cq*fr).w));am*=.62;fr*=2.07;cq=turned*cq;}
      float upland=smoothstep(-.12,.26,wave(p*3.1+9.).w+.42*wave(p*8.+2.).w+.20*wave(p*21.+5.).w);
      land+=.0058*(upland-.45)+.0050*(.35+.65*upland)*rough+.0034*(.22+.78*upland)*craggy;
      vec2 pits=craters(n,6.,.20,.14,texel)+craters(n,15.,.17,.10,texel)+craters(n,37.,.17,.08,texel)+craters(n,84.,.17,.10,texel)+craters(n,170.,.20,.12,texel)+craters(n,330.,.22,.16,texel);
      vec2 A=beltA(p),B=beltB(p);
      float belts=max(A.y,B.y);
      land+=pits.x*.62*(1.-.75*belts);
      for(int i=0;i<2;i++){
        vec2 S=i==0?A:B;
        if(S.y<=0.)continue;
        float crest=pow(abs(sin(foldPhase(p,S.x))),2.4);
        // Folds rise and die out along their length.
        float run=smoothstep(-.10,.34,wave(p*9.+S.x*22.+float(i)*13.).w+.6*wave(p*23.+S.x*41.).w);
        float lines=lineated(p,S.x,30.,8,.70,texel);
        float ground=-.0016+.0020*crest*run+.0054*lines+.0050*rough+.0030*craggy;
        land=mix(land,land*.70+ground,S.y*.88);
      }
      float level=-.0034+.0016*wave(n*2.7+50.).w+.0011*rough+.0007*craggy;
      float cover=smoothstep(-.0006,.0011,level-land);
      land=smax(land,level,.0014);
      float h=clamp(land/.12+.5,0.,.999999);
      vec3 e=fract(h*vec3(1.,255.,65025.));
      o=vec4(e-e.yzz*vec3(1./255.,1./255.,0.),cover);
    }`;

  // Colour, slope, and the angle at which the sunrise clears the ground to the east.
  const SKIN = `${HEAD}in vec2 at;layout(location=0) out vec4 tone;layout(location=1) out vec4 form;
    ${NOISE}${GLOBE}${SHEAR}
    uniform sampler2D heights;uniform float decline;
    vec4 raw(ivec2 p){ivec2 s=ivec2(size);p.x=(p.x+s.x)%s.x;p.y=clamp(p.y,0,s.y-1);return texelFetch(heights,p,0);}
    float tall(ivec2 p){return (dot(raw(p).xyz,vec3(1.,1./255.,1./65025.))-.5)*.12;}
    float height(vec3 n){
      vec2 p=vec2(atan(n.x,n.z)/(2.*PI)+.5,asin(clamp(n.y,-1.,1.))/PI+.5)*size-.5,i=floor(p),f=p-i;ivec2 q=ivec2(i);
      return mix(mix(tall(q),tall(q+ivec2(1,0)),f.x),mix(tall(q+ivec2(0,1)),tall(q+ivec2(1,1)),f.x),f.y);
    }
    void main(){
      float texel;vec3 n=globe(at,texel),p=bent(n);
      ivec2 here=ivec2(gl_FragCoord.xy);
      float h=tall(here),sand=raw(here).a;
      vec3 E=normalize(vec3(n.z,0.,-n.x)+1e-6),N=cross(n,E);
      float st=texel*1.1;
      float ge=(height(normalize(n+E*st))-height(normalize(n-E*st)))/(2.*st);
      float gn=(height(normalize(n+N*st))-height(normalize(n-N*st)))/(2.*st);
      // Azimuth of the rising sun at this latitude.
      float ca=clamp(decline/max(cos(asin(n.y)),1e-3),-1.,1.);
      vec3 S=E*sqrt(1.-ca*ca)+N*ca;
      float rise=0.,phi=texel*1.6;
      for(int i=0;i<46;i++){
        if(phi>.42)break;
        float far=1.+height(n*cos(phi)+S*sin(phi));
        rise=max(rise,atan(far*cos(phi)-1.-h,far*sin(phi)));
        phi*=1.135;
      }
      float around=0.,wide=0.;
      for(int i=0;i<6;i++){
        float a=float(i)*1.0472;vec3 d=E*cos(a)+N*sin(a);
        around+=height(normalize(n+d*.006))/6.;wide+=height(normalize(n+d*.022))/6.;
      }
      float hollow=clamp(1.-42.*(around-h)-14.*(wide-h),.35,1.25);

      // Colours of planet-01's ground: slate, cold veins on the crests, crimson fibre on the flanks.
      float slope=length(vec2(ge,gn));
      vec2 A=beltA(p),B=beltB(p);
      float belts=max(A.y,B.y),c=mix(A.x,B.x,step(A.y,B.y+.001));
      float province=fractal(p+7.,1.5,9,.60,0.,texel),mottle=fractal(p,33.,6,.66,0.,texel);
      float lines=lineated(p+2.,c,38.,7,.70,texel);
      float pale=smoothstep(-.40,.44,province*.9+.10*mottle+17.*h+.16*belts*lines);
      vec3 rock=mix(vec3(.026,.032,.045),vec3(.108,.128,.154),pale);
      rock=mix(rock,mix(vec3(.022,.026,.036),vec3(.062,.072,.086),smoothstep(-.4,.4,province-.3*mottle)),.7*sand);
      float w=abs(sin(foldPhase(p,c)));
      rock=mix(rock,vec3(.129,.180,.220),belts*smoothstep(.70,1.,w+.55*lines)*.34);
      rock=mix(rock,vec3(.118,.142,.168),.34*smoothstep(.18,.60,slope));
      // Colonies: only part of the planet carries fibre, thickest on the flanks and in the lows.
      float colony=smoothstep(.03,.30,wave(p*2.1+61.).w+.40*wave(p*5.3+3.).w+.30*fractal(p,12.,7,.62,0.,texel));
      float low=smoothstep(.0035,-.0035,h+.0016*mottle);
      float stand=mix(.55*low+.45*sand,.30+.70*flank(w),belts)*smoothstep(-.42,.34,mix(mottle,lines+.4*mottle,belts));
      float mat=clamp(colony*stand*(1.-smoothstep(.25,.75,slope)),0.,1.);
      vec3 ground=mix(rock,vec3(.118,.0205,.0200),mat*.90);
      ground*=1.+.16*mottle;
      tone=vec4(sqrt(clamp(ground*2.,0.,1.)),clamp(mat,0.,1.));
      form=vec4(clamp(vec2(ge,gn)*.5+.5,0.,1.),clamp(rise*2.2,0.,1.),hollow/1.25);
    }`;

  const VIEW = `${HEAD}out vec4 o;
    uniform sampler2D tones,forms;
    uniform vec2 centre;uniform float radius,turn,fill,exposure;
    uniform vec3 sun;uniform mat3 body;uniform float GAIN;
    uniform sampler2D lines;uniform vec4 sheet,shade;uniform float soft;
    float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float vnoise(vec3 p){vec3 i=floor(p),f=p-i,u=f*f*(3.-2.*f);
      vec4 x0=vec4(hash(i),hash(i+vec3(0,1,0)),hash(i+vec3(0,0,1)),hash(i+vec3(0,1,1)));
      vec4 x1=vec4(hash(i+vec3(1,0,0)),hash(i+vec3(1,1,0)),hash(i+vec3(1,0,1)),hash(i+vec3(1,1,1)));
      vec4 x=mix(x0,x1,u.x);vec2 y=mix(x.xz,x.yw,u.y);return mix(y.x,y.y,u.z);}
    vec3 aces(vec3 c){
      c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*(c*exposure/.6);
      c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);
    }
    void main(){
      vec2 q=(gl_FragCoord.xy-centre)/radius;
      float r=length(q),aa=1./radius;
      float inside=1.-smoothstep(1.-aa,1.+aa,r);
      vec3 rgb=vec3(0.);float alpha=inside;
      if(r<1.+aa){
        vec2 k=r>.9995?q*.9995/r:q;
        vec3 V=vec3(k,sqrt(1.-dot(k,k)));
        vec3 m=V*body;                       // view -> body axes (y = spin axis)
        float lon=atan(m.x,m.z)-turn,lat=asin(clamp(m.y,-1.,1.));
        vec2 uv=vec2(lon/(2.*PI)+.5,lat/PI+.5);
        vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=round(dx.x);dy.x-=round(dy.x);
        vec4 t=textureGrad(tones,uv,dx,dy),f=textureGrad(forms,uv,dx,dy);
        vec3 ground=t.rgb*t.rgb*.5;
        vec3 E=body*normalize(vec3(m.z,0.,-m.x)),N=cross(V,E);
        vec2 g=(f.xy-.5)*2.;
        // Grain finer than the stored map.
        float mu=dot(V,sun);
        vec3 b=vec3(sin(lon)*cos(lat),sin(lat),cos(lon)*cos(lat));
        float px=length(vec2(dx.x*6.283,dx.y*3.1416))+length(vec2(dy.x*6.283,dy.y*3.1416));
        float fine=1.-smoothstep(.25,.8,900.*px*.7);
        if(fine>0.)g+=fine*.34*vec2(vnoise(b*900.)-.5,vnoise(b.yzx*900.+7.)-.5);
        float direct=max((mu-g.x*dot(sun,E)-g.y*dot(sun,N))/sqrt(1.+dot(g,g)),0.);
        float e=asin(clamp(mu,-1.,1.));
        direct*=smoothstep(-.012,.020,e-f.z/2.2);
        vec3 light=vec3(1.,.955,.89)*GAIN*direct*mix(1.,min(f.w*1.25,1.1),.45);
        // Night side: a trace of light, enough to tell ground from sky.
        vec3 n=normalize(V-g.x*E-g.y*N);
        float dim=.35+.65*max(dot(n,normalize(vec3(.25,.55,.8))),0.);
        light+=vec3(.60,.80,1.)*fill*dim*f.w;
        rgb=ground*light;
        // 50 Pa of air: about one percent of the light at the edge.
        rgb+=vec3(.010,.017,.024)*pow(1.-V.z,3.)*smoothstep(-.12,.35,mu);
        rgb=aces(rgb);
        rgb=mix(rgb*12.92,1.055*pow(max(rgb,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,rgb));
      }
      // Dimmed behind the key guide.
      vec2 off=max(shade.xy-gl_FragCoord.xy,gl_FragCoord.xy-shade.zw);
      rgb*=mix(.30,1.,smoothstep(-.2*soft,soft,length(max(off,0.))));
      // The line drawing as it looks under the START screen (its ground #060b0d, dimmed by .56).
      rgb+=max(texture(lines,sheet.xy+gl_FragCoord.xy*sheet.zw).rgb-vec3(6.,11.,13.)/255.,0.)*.44;
      o=vec4(min(rgb,1.)*alpha,alpha);
    }`;

  // Inner edge of the open hatch (metres in the bay). The ramp and the floor do not hide the planet.
  const run = (a, b, n = 14) =>
    Array.from({ length: n + 1 }, (_, i) => a.map((v, k) => v + ((b[k] - v) * i) / n));
  const OPENING = [
    ...run([-1.65, 2.02, -4], [-1.65, 4.9, -4]),
    ...run([-1.65, 4.9, -4], [1.65, 4.9, -4]),
    ...run([1.65, 4.9, -4], [1.65, 2.02, -4]),
  ];
  const within = (poly, x, y) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  };
  const frame = () => new Promise((done) => requestAnimationFrame(done));

  class StartPlanet {
    constructor({ tier, reduced, project, drawing }) {
      this.tier = SIZE[tier] ? tier : "low";
      this.still = !!reduced;
      this.project = project;
      this.drawing = drawing;
      this.turned = 0;
      this.scale = 1;
      this.epoch = 0;
      const canvas = (this.canvas = document.createElement("canvas"));
      canvas.id = "ti-planet-one";
      canvas.setAttribute("aria-hidden", "true");
      // Without a real GPU the START screen stays as it was, with no planet.
      this.gl = canvas.getContext("webgl2", {
        alpha: true,
        antialias: false,
        depth: false,
        premultipliedAlpha: true,
        failIfMajorPerformanceCaveat: true,
        powerPreference: this.tier === "high" ? "high-performance" : "low-power",
      });
      if (!this.gl) return;
      this.root = document.getElementById("ti-prologue");
      this.root.prepend(canvas);
      canvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        this.release(true);
      });
      canvas.addEventListener("webglcontextrestored", () => this.prepare());
      this.replace = () => {
        this.placing ||= requestAnimationFrame(() => {
          this.placing = 0;
          this.shown && this.ground && this.place();
        });
      };
      this.observer = new ResizeObserver(this.replace);
      this.observer.observe(this.root);
      this.observer.observe(this.root.querySelector(".inner"));
      addEventListener("resize", this.replace, { passive: true });
    }

    // ── the ground, made once ──
    async prepare() {
      const gl = this.gl;
      if (!gl || gl.isContextLost() || this.ground || this.making) return;
      const epoch = this.epoch;
      this.making = true;
      try {
        const ground = await this.bake(() => epoch !== this.epoch || gl.isContextLost());
        // Nothing was made if the context went away; its lost and restored events start again.
        if (epoch !== this.epoch || !ground) return;
        this.making = false;
        this.ground = ground;
        this.shown && this.appear();
      } catch (error) {
        if (epoch !== this.epoch) return;
        this.making = false;
        console.warn("START planet left out:", error);
        this.canvas.hidden = true;
      }
    }
    async programs(sources) {
      const gl = this.gl;
      const later = gl.getExtension("KHR_parallel_shader_compile");
      const vertex = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vertex, FULL);
      gl.compileShader(vertex);
      const made = sources.map((source) => {
        const program = gl.createProgram();
        const shader = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, vertex);
        gl.attachShader(program, shader);
        gl.bindAttribLocation(program, 0, "a");
        gl.linkProgram(program);
        return { program, shader };
      });
      for (const { program } of made)
        while (
          later &&
          !gl.isContextLost() &&
          !gl.getProgramParameter(program, later.COMPLETION_STATUS_KHR)
        )
          await frame();
      return made.map(({ program, shader }) => {
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
          throw new Error(gl.getShaderInfoLog(shader) || gl.getProgramInfoLog(program) || "link");
        gl.deleteShader(shader);
        const at = {};
        for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
          const { name } = gl.getActiveUniform(program, i);
          at[name] = gl.getUniformLocation(program, name);
        }
        return { program, at };
      });
    }
    texture(width, mips) {
      const gl = this.gl;
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const levels = mips ? Math.floor(Math.log2(width)) + 1 : 1;
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, width, width / 2);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        mips ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mips ? gl.LINEAR : gl.NEAREST);
      const fine = mips && gl.getExtension("EXT_texture_filter_anisotropic");
      if (fine)
        gl.texParameterf(
          gl.TEXTURE_2D,
          fine.TEXTURE_MAX_ANISOTROPY_EXT,
          this.tier === "low" ? 4 : 8,
        );
      return texture;
    }
    async bake(stopped) {
      const gl = this.gl;
      const wide = SIZE[this.tier];
      const tall = wide / 2;
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const [height, skin, view] = await this.programs([HEIGHT, SKIN, VIEW]);
      if (stopped()) return null;
      const heights = this.texture(wide, false);
      const tones = this.texture(wide, true);
      const forms = this.texture(wide, true);
      const target = gl.createFramebuffer();
      const abandon = () => {
        for (const texture of [heights, tones, forms]) gl.deleteTexture(texture);
        return null;
      };
      // One strip per screen refresh, and never a second one before the GPU has finished the first.
      // The strip shrinks on a slow GPU, so the opening keeps its own pace.
      const most = tall / 32;
      let rows = most / 2;
      let waited = 0;
      for (const pass of [0, 1]) {
        const { program, at } = pass ? skin : height;
        for (let y = 0; y < tall;) {
          const count = Math.min(rows, tall - y);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target);
          const attach = (slot, texture) =>
            gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, texture, 0);
          attach(gl.COLOR_ATTACHMENT0, pass ? tones : heights);
          attach(gl.COLOR_ATTACHMENT1, pass ? forms : null);
          gl.drawBuffers(
            pass ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1] : [gl.COLOR_ATTACHMENT0],
          );
          gl.viewport(0, 0, wide, tall);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(0, y, wide, count);
          gl.useProgram(program);
          gl.uniform2f(at.size, wide, tall);
          gl.uniform1f(at.decline ?? null, DECLINE);
          gl.uniform1i(at.heights ?? null, 0);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, pass ? heights : null);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const sent = performance.now();
          y += count;
          let refreshes = 0;
          do {
            await frame();
            if (stopped()) return abandon();
            refreshes++;
          } while (
            performance.now() - sent < 4000 &&
            gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED
          );
          gl.deleteSync(fence);
          // Half a minute of work is too much to ask of a device for a background.
          waited += refreshes;
          if (waited > 1800) {
            abandon();
            throw new Error("this GPU is too slow for it");
          }
          rows = refreshes > 2 ? Math.max(4, rows >> 1) : Math.min(most, rows + (most >> 3));
        }
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (const texture of [tones, forms]) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.generateMipmap(gl.TEXTURE_2D);
        await frame();
        if (stopped()) return abandon();
      }
      gl.deleteTexture(heights);
      gl.deleteFramebuffer(target);
      gl.deleteProgram(height.program);
      gl.deleteProgram(skin.program);
      return { view, tones, forms };
    }

    // ── where it stands ──
    // The planet is concentric with START, so the text lies on its night side. On a phone held
    // sideways START moves to a second column: there the planet stands behind the first one and its
    // day side fills the gap. The sun moves behind the planet until no text is left on the day side.
    place() {
      const pixels = (selector) => {
        for (const element of document.querySelectorAll(selector)) {
          const box = element.getBoundingClientRect();
          if (box.width) return box;
        }
        return null;
      };
      const start = pixels("#ti-start,#ti-mobile-start");
      const title = pixels("#ti-prologue h1");
      const outline = this.project?.(OPENING);
      if (!start || !title || !outline) return this.hide();
      const inner = this.root.querySelector(".inner");
      const lift = new DOMMatrixReadOnly(getComputedStyle(inner).transform).m42;
      const W = innerWidth;
      const H = innerHeight;
      const top = pixels(".bar.t")?.bottom ?? 0;
      const bottom = pixels(".bar.b")?.top ?? H;
      outline.push([outline.at(-1)[0], bottom + 1], [outline[0][0], bottom + 1]);
      const upright = W < H;
      let x = start.x + start.width / 2;
      let y = start.y + start.height / 2 - lift;
      let radius = upright ? Math.min(W * 0.76, y - top) : Math.min(H * 0.528, W * 0.3);
      const column = title.x + title.width / 2;
      if (x - column > start.width) {
        const next = pixels("#ti-prologue .controls")?.x ?? start.x;
        x = column;
        y = (top + bottom) / 2;
        radius = Math.min(next - 12 - x, H * 0.8);
      }
      const roll = upright ? 84 * rad : 0;
      const spin = ([a, b, c]) => [
        a * Math.cos(roll) - b * Math.sin(roll),
        a * Math.sin(roll) + b * Math.cos(roll),
        c,
      ];
      const lines = this.lines(lift);
      let sun;
      let behind = upright ? 52 : 33;
      for (; behind <= 70; behind += 2) {
        sun = norm(spin([0.9994, -0.035, -Math.tan(behind * rad)]));
        const lit = lines.some(([px, py]) => {
          const u = (px - x) / radius;
          const v = (y - py) / radius;
          const out = 1 - u * u - v * v;
          return (
            out > 0 &&
            u * sun[0] + v * sun[1] + Math.sqrt(out) * sun[2] > -0.03 &&
            py > top &&
            py < bottom &&
            within(outline, px, py)
          );
        });
        if (!lit) break;
      }
      this.behind = behind;
      const xs = outline.map((p) => p[0]);
      const ys = outline.map((p) => p[1]);
      const left = Math.floor(Math.max(0, x - radius - 1, Math.min(...xs)));
      const right = Math.ceil(Math.min(W, x + radius + 1, Math.max(...xs)));
      const high = Math.floor(Math.max(top, y - radius - 1, Math.min(...ys)));
      const low = Math.ceil(Math.min(bottom, y + radius + 1, Math.max(...ys)));
      if (right - left < 8 || low - high < 8) return this.hide();
      const density =
        this.scale *
        Math.min(
          devicePixelRatio || 1,
          2,
          Math.sqrt(PIXELS[this.tier] / ((right - left) * (low - high))),
        );
      const canvas = this.canvas;
      const width = Math.round((right - left) * density);
      const height = Math.round((low - high) * density);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      canvas.style.cssText = `left:${left}px;top:${high}px;width:${right - left}px;height:${low - high}px;clip-path:polygon(${outline
        .map(([a, b]) => `${(a - left).toFixed(1)}px ${(b - high).toFixed(1)}px`)
        .join(",")})`;
      const axis = norm(spin(AXIS));
      const east = norm(cross(axis, [0, 0, 1]));
      this.pose = {
        x: (x - left) * density,
        y: height - (y - high) * density,
        radius: radius * density,
        sun,
        body: new Float32Array([...east, ...axis, ...cross(east, axis)]),
        sheet: [left / W, 1 - low / H, 1 / density / W, 1 / density / H],
        soft: 30 * density,
      };
      // The key guide stands on the ramp, partly over the day side: the ground is dimmed behind it.
      const guide = pixels("#ti-prologue .controls");
      this.pose.shade = guide
        ? [
            (guide.left - left) * density,
            height - (guide.bottom - high) * density,
            (guide.right - left) * density,
            height - (guide.top - high) * density,
          ]
        : [-1e5, -1e5, -1e5, -1e5];
      this.trace();
      this.draw();
    }
    // The held line drawing, laid over the planet so the ramp stays as lines only.
    trace() {
      const { gl, ground } = this;
      const drawing = this.drawing?.();
      if (!drawing?.width) return;
      gl.activeTexture(gl.TEXTURE2);
      ground.lines ||= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, ground.lines);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, drawing);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    // Corners and middles of every line of text that needs the night side.
    lines(lift) {
      const points = [];
      const range = document.createRange();
      const texts = document.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const text = texts.currentNode;
        if (!text.data.trim() || text.parentElement.closest("#ti-start,#ti-mobile-start,.controls"))
          continue;
        range.selectNodeContents(text);
        const drop = text.parentElement.closest(".inner") ? lift : 0;
        for (const box of range.getClientRects())
          if (box.width > 2)
            for (const px of [box.left, (box.left + box.right) / 2, box.right])
              for (const py of [box.top, box.bottom]) points.push([px, py - drop]);
      }
      return points;
    }
    hide() {
      this.pose = null;
      this.canvas.style.cssText = "display:none";
    }

    // ── on the START screen ──
    show() {
      if (!this.gl) return;
      this.shown = true;
      this.ground ? this.appear() : this.prepare();
    }
    appear() {
      this.place();
      this.canvas.classList.add("ti-planet-lit");
      this.last = 0;
      cancelAnimationFrame(this.loop);
      if (!this.still) this.loop = requestAnimationFrame(this.step);
    }
    step = (now) => {
      this.loop = requestAnimationFrame(this.step);
      const gap = now - (this.seen || now);
      this.seen = now;
      // A pause (hidden tab, long stall) does not move the planet.
      if (gap > 250) {
        this.last = now;
        return;
      }
      // Too heavy for this device: fewer pixels first, then a planet at rest.
      this.pace = (this.pace ?? 16) * 0.96 + gap * 0.04;
      if (this.pace > 45) {
        this.pace = 16;
        if (this.scale < 0.6) {
          cancelAnimationFrame(this.loop);
          return;
        }
        this.scale *= 0.7;
        this.place();
      }
      this.last ||= now;
      if (now - this.last < 1000 / RATE[this.tier] - 4) return;
      this.turned += ((now - this.last) / 1000) * TURN;
      this.last = now;
      this.draw();
    };
    draw() {
      const { gl, ground, pose } = this;
      if (!ground || !pose || gl.isContextLost()) return;
      const { program, at } = ground.view;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, ground.forms);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, ground.tones);
      gl.uniform1i(at.tones, 0);
      gl.uniform1i(at.forms, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, ground.lines ?? null);
      gl.uniform1i(at.lines, 2);
      gl.uniform4fv(at.sheet, pose.sheet);
      gl.uniform4fv(at.shade, pose.shade);
      gl.uniform1f(at.soft, pose.soft);
      gl.uniform2f(at.centre, pose.x, pose.y);
      gl.uniform1f(at.radius, pose.radius);
      gl.uniform1f(at.turn, FIRST + this.turned);
      gl.uniform1f(at.fill, 0.05);
      gl.uniform1f(at.exposure, 1.05);
      gl.uniform1f(at.GAIN, 2);
      gl.uniform3fv(at.sun, pose.sun);
      gl.uniformMatrix3fv(at.body, false, pose.body);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    release(lost = false) {
      this.epoch++;
      this.making = false;
      cancelAnimationFrame(this.loop);
      this.canvas.classList.remove("ti-planet-lit");
      if (this.ground && !lost) {
        this.gl.deleteTexture(this.ground.tones);
        this.gl.deleteTexture(this.ground.forms);
        this.gl.deleteTexture(this.ground.lines ?? null);
        this.gl.deleteProgram(this.ground.view.program);
      }
      this.ground = null;
    }
  }
  return { create: (options) => new StartPlanet(options) };
})();
