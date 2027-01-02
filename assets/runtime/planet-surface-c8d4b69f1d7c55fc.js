/*
 * 궤도에서 본 행성 2, 3, 4의 지표
 *
 * 항행 1(space-01.html)의 행성 2, 항행 2(space-02.html)의 행성 3, 이주(migration.html)의 행성 4를 그립니다.
 * 행성 4의 번호는 3입니다. 이주의 마지막 장면은 태양의 방향이 달라 그림을 한 장 더 만듭니다.
 * 태양과 지표가 서로 움직이지 않으므로, 높이를 만들고 그 높이로 빛과 그림자를 계산하는 일은
 * 페이지를 열 때 한 번만 합니다. 재생 중에는 그 결과를 펼쳐 놓은 그림 한 장을 읽습니다.
 *
 * 부르는 법
 *   const skin = BTKPlanetSurface.material(항행 번호, 태양 방향, 태양빛 RGB);
 *   await BTKPlanetSurface.bake(renderer, skin, tier, WebGLRenderTarget);
 *
 * 높이는 행성 반지름에 대한 비율입니다. 실제 행성보다 몇 배 크게 잡았습니다(연출).
 */
window.BTKPlanetSurface = (() => {
  "use strict";
  const NEAREST = 1003;
  const SIZE = { high: 3072, mid: 2304, low: 1792 };
  // The chart: a disc around the middle of what the resting camera sees. Its texels are
  // finest there and widen with distance, much as the view does. frame: right, up, centre.
  const CHART = `
    uniform mat3 frame;
    uniform vec2 lens;
    vec2 chart(vec3 n){
      vec3 p=n*frame;
      float s=length(p.xy),a=atan(s,p.z);
      return .5+.5*p.xy/max(s,1e-7)*min(1.,atan(a/lens.x)/lens.y);
    }`;
  const NOISE = `
    vec3 hash3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
    // Gradient noise about zero (w) with its exact slope (xyz).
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
    // Fractal height. worn > 0: slopes hold less of the finer relief, as eroded ground does.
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
    // Impact craters of one size class: x height in units of the radius, y ejecta cover.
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
        // Outlines are never true circles.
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

  // Voyages 1 and 2 bring their own copy of three.js, the migration the one the later pages share.
  const libraries = () => window.BTKTransitLibraries ?? window.BTKLibraries;
  const WORLDS = {
    4: {
      centre: [-0.13, 0.985, -0.12], knee: 0.15, reach: 0.62,
      shape: `
        // The canyon of the landing: its axis, its wandering, and the chain of pits that runs beside it.
        const vec3 heart=vec3(-.1212,.9914,.0501),alongAxis=vec3(.5047,.0179,.8631);
        float crease(vec3 p,float freq,float texel){return shown(freq*1.4,texel)*(1.-min(abs(wave(p*freq).w)*3.2,1.));}
        // Valleys that gather towards the canyon: deep at the rim, gone in the open plain.
        float valley(vec3 p,float freq,float seed,float texel){
          float line=abs(wave(p*freq+seed).w)+.10*wave(p*freq*2.7+seed).w+.06*wave(p*freq*6.1+seed).w+.03*wave(p*freq*15.+seed).w;
          float gate=wave(p*freq*.6+seed*1.7).w+.5*wave(p*freq*1.7+seed).w;
          float deep=smoothstep(-.22,.34,gate);
          return shown(freq*3.,texel)*deep*(1.-smoothstep(0.,.05+.16*deep,line));
        }
        float shape(vec3 n,float texel,out float cover){
          vec3 bend=vec3(wave(n*3.1+6.).w,wave(n*3.1+19.).w,wave(n*3.1+37.).w);
          vec3 fray=vec3(wave(n*41.+6.).w,wave(n*41.+19.).w,wave(n*41.+37.).w);
          vec3 p=n+.05*bend+.004*fray;
          float broad=fractal(p,4.3,10,.54,.7,texel),rough=fractal(p+2.,27.,9,.60,1.1,texel);
          float upland=smoothstep(-.12,.26,broad+.25*rough);
          float land=.0062*broad+(.0012+.0016*upland)*rough+.0016*upland;
          vec2 pits=craters(n,14.,.22,.20,texel)+craters(n,33.,.24,.16,texel)+craters(n,77.,.24,.12,texel)+craters(n,180.,.22,.10,texel);
          land+=pits.x*1.15;
          vec3 at=n-heart;
          float u=dot(at,alongAxis),v=dot(at,cross(alongAxis,heart));
          float wander=.0150*sin(u*21.+.6)+.022*wave(vec3(u*11.,2.,7.)).w+.008*wave(vec3(u*37.,6.,2.)).w;
          float w0=v+wander+.0050*fray.x;
          float reach=1.-smoothstep(.36,.56,abs(u+.05));
          float bank=v+wander>0.?3.:9.;
          float wide=(.0135+.0090*wave(vec3(u*15.,5.,1.)).w+.0080*wave(vec3(u*43.,bank,4.)).w)*(.35+.65*reach);
          wide=max(wide,.0080*reach+.0015);
          float off=abs(w0)-wide;
          float near=1.-smoothstep(0.,.036,off);
          float side=max(.75*valley(p,29.,13.,texel),max(.6*valley(p,61.,29.,texel),.45*valley(p,137.,31.,texel)));
          side*=near*near;
          land-=.0019*side;
          // Spurs and gullies of the walls, three sizes.
          float spur=.0046*crease(p,58.,texel)+.0028*crease(p.yzx,131.,texel)+.0014*crease(p,290.,texel);
          float t=clamp((wide-abs(w0)-spur+.0030)/(.0062+.20*wide),0.,1.);
          t=max(t,.5*side*smoothstep(.72,1.,near));
          float depth=.0092*(.5+.5*reach);
          float slide=smoothstep(.20,.42,wave(p*52.+8.).w);
          float hollow=.50*smoothstep(0.,.26,t)+.50*smoothstep(.16,1.,t);
          land=mix(land,-depth+.0005*rough+.0016*slide+.0009*broad,hollow);
          // The parallel rift: collapse pits strung on one fault, some joined.
          float r0=v+wander*.8+.040+.012*wave(vec3(u*13.,8.,3.)).w+.0022*fray.z;
          float room=smoothstep(-.02,.36,wave(vec3(u*31.,4.,6.)).w+.35*wave(vec3(u*83.,1.,2.)).w);
          float rw=.0006+.0068*room*room,rt=clamp((rw-abs(r0)-.0010*crease(p,190.,texel))/(rw*.6),0.,1.)*(1.-smoothstep(.30,.45,abs(u+.02)));
          land-=(.0002+.0030*room)*smoothstep(0.,1.,rt);
          // Snow fills the bed, as in the later scenes: ragged along the foot of the walls, broken
          // by their slides, thinner in the side valleys. None on the plain.
          float torn=.16*fray.y+.20*shown(210.,texel)*wave(p*210.+5.).w+.12*shown(520.,texel)*wave(p*520.).w;
          float held=smoothstep(.10,.5,reach);
          float bed=smoothstep(.50,.84,t+torn)*(1.-.6*slide*smoothstep(-.1,.3,fray.x+torn));
          cover=held*max(bed,.7*smoothstep(.40,.90,side+.25*fray.z+torn));
          return land;
        }`,
      light: { SOFT: "0.030", GAIN: "1.22", "SKY(m)": "(vec3(.150,.118,.104)*smoothstep(-.16,.30,m))" },
      ground: `
        vec3 albedo(vec3 n,float h,float cover,vec2 slope,float texel){
          vec3 bend=vec3(wave(n*3.1+6.).w,wave(n*3.1+19.).w,wave(n*3.1+37.).w);
          vec3 p=n+.05*bend;
          float province=fractal(p+7.,3.3,9,.60,0.,texel);
          float mottle=fractal(p,43.,7,.62,0.,texel);
          float dust=smoothstep(-.30,.34,province+.34*mottle);
          vec3 tone=mix(vec3(.128,.060,.037),vec3(.330,.162,.088),dust);
          tone=mix(tone,vec3(.400,.235,.142),.55*smoothstep(.05,.42,fractal(p+3.,6.1,8,.60,0.,texel)));
          float steep=smoothstep(.10,.55,length(slope));
          float beds=smoothstep(-.3,.3,fractal(vec3(h*900.,p.x*30.,p.z*30.),1.,3,.6,0.,.001));
          tone=mix(tone,mix(vec3(.100,.050,.034),vec3(.235,.112,.064),beds),.72*steep);
          tone*=1.+.30*mottle;
          return mix(tone,vec3(.585,.610,.625)*(1.+.22*mottle),.96*cover*(1.-.6*steep));
        }`,
      air: ``,
    },
    2: {
      centre: [-0.265, 0.055, 0.963], knee: 0.11, reach: 1.25,
      shape: `
        // The survey's wind axis: dunes, yardangs and streaks all lie along it.
        const vec3 wind=vec3(.9906,0.,.1366);
        vec3 along(vec3 n,float stretch){return n-(1.-1./stretch)*dot(n,wind)*wind;}
        float shape(vec3 n,float texel,out float cover){
          vec3 bend=vec3(wave(n*1.9+4.).w,wave(n*1.9+17.).w,wave(n*1.9+31.).w);
          vec3 p=n+.22*bend;
          float land=.0120*fractal(p,2.9,11,.53,1.0,texel);
          // Bedrock groups into uplands; between them the ground stays low.
          float upland=smoothstep(-.10,.34,wave(p*3.6+9.).w+.42*wave(p*9.+2.).w+.16*wave(p*23.+5.).w);
          land+=.0052*(upland-.45)+.0026*(.35+.65*upland)*fractal(p+.5,19.,8,.60,1.2,texel);
          vec2 pits=craters(n,9.,.14,.12,texel)+craters(n,23.,.13,.08,texel)+craters(n,57.,.10,.08,texel)+craters(n,130.,.13,.10,texel);
          land+=pits.x*.46;
          // Yardangs: hard ground cut into keels by the wind.
          float cut=wave(along(p,6.)*84.).w+.5*wave(along(p,7.)*171.+3.).w,fine=wave(along(p,7.)*330.).w;
          float belt=smoothstep(-.10,.36,wave(p*6.+21.).w+.5*upland-.2);
          land-=belt*(.00125*shown(120.,texel)*(abs(cut)*2.-.5)+.00030*shown(330.,texel)*(abs(fine)*2.-.4));
          // Sand lies level: it fills the lows and the old craters up to a slowly changing height.
          float level=-.0004+.0026*wave(n*2.3+40.).w+.0010*wave(n*7.7+3.).w;
          float crest=wave(along(n+.004*bend,9.)*120.).w+.45*wave(along(n+.006*bend,8.)*270.+5.).w*shown(270.,texel);
          float sea=level+shown(120.,texel)*.00042*(1.-2.2*abs(crest))*smoothstep(-.30,.25,wave(n*9.+8.).w);
          cover=smoothstep(-.0004,.0012,sea-land);
          return smax(land,sea,.0016);
        }`,
      light: { SOFT: "0.024", GAIN: "2.25", "SKY(m)": "(vec3(.125,.098,.080)*smoothstep(-.16,.30,m)+vec3(.006,.0065,.008))" },
      ground: `
        const vec3 wind=vec3(.9906,0.,.1366);
        vec3 along(vec3 n,float stretch){return n-(1.-1./stretch)*dot(n,wind)*wind;}
        vec3 albedo(vec3 n,float h,float cover,vec2 slope,float texel){
          vec3 bend=vec3(wave(n*1.9+4.).w,wave(n*1.9+17.).w,wave(n*1.9+31.).w);
          vec3 p=n+.22*bend;
          // Broad provinces of pale dust and dark sand, then streaks drawn out by the wind.
          float province=fractal(p+3.,2.1,7,.56,0.,texel);
          float streak=fractal(along(n+.03*bend,7.),17.,6,.64,0.,texel);
          float mottle=fractal(p,41.,5,.6,0.,texel);
          float dust=smoothstep(-.34,.36,province+.55*streak+.16*mottle);
          vec3 rock=mix(vec3(.088,.064,.050),vec3(.262,.186,.128),dust);
          vec3 sand=mix(vec3(.142,.100,.070),vec3(.335,.246,.166),smoothstep(-.32,.34,.8*streak+.8*province));
          vec3 tone=mix(rock,sand,.9*cover);
          // Steep ground sheds its dust.
          float steep=smoothstep(.10,.42,length(slope));
          return tone*(1.-.28*steep)*(1.+.14*mottle);
        }`,
      air: `
          // Dust held in the thin air softens the ground toward the limb and warms the terminator.
          float path=1./(max(dot(N,normalize(eye)),0.)+.09);
          float day=smoothstep(-.20,.32,mu);
          float veil=1.-exp(-.060*path);
          color=mix(color,mix(vec3(.070,.040,.022),vec3(.240,.178,.120),day)*day,veil);`,
    },
    3: {
      centre: [0.44, 0.01, 0.898], knee: 0.28, reach: 0.95,
      shape: `
        // Two steep joint sets of the granite. Valleys follow them for a while and stop.
        const vec3 jointA=vec3(.482,.826,-.292),jointB=vec3(.871,-.413,-.266);
        vec3 along(vec3 n,vec3 axis,float stretch){return n-(1.-1./stretch)*dot(n,axis)*axis;}
        // Depth of the valleys of one set: V-shaped, wandering, fading out at both ends.
        float valley(vec3 p,vec3 axis,float freq,float seed,float texel){
          float line=abs(wave(along(p,axis,3.2)*freq+seed).w)+.09*wave(p*freq*3.1+seed).w+.05*wave(p*freq*7.3+seed).w+.03*wave(p*freq*17.+seed).w;
          float gate=wave(p*freq*.45+seed*1.7).w+.5*wave(p*freq*1.3+seed).w;
          float deep=smoothstep(-.10,.62,gate);
          return shown(freq*3.,texel)*deep*(1.-smoothstep(0.,.045+.12*deep,line));
        }
        float shape(vec3 n,float texel,out float cover){
          vec3 bend=vec3(wave(n*2.1+6.).w,wave(n*2.1+19.).w,wave(n*2.1+37.).w);
          vec3 fray=vec3(wave(n*13.+6.).w,wave(n*13.+19.).w,wave(n*13.+37.).w);
          vec3 p=n+.17*bend+.016*fray;
          float broad=fractal(p,2.1,11,.53,.5,texel);
          float rough=fractal(p+2.,13.,9,.58,1.1,texel);
          // The grain of the rock: relief drawn out along the joints, now one set, now the other.
          float turn=smoothstep(-.18,.18,wave(p*4.3+11.).w);
          float grain=mix(fractal(along(p,jointA,3.6),24.,7,.60,.9,texel),fractal(along(p,jointB,3.6),24.,7,.60,.9,texel),turn);
          float cut=max(valley(p,jointA,6.,3.,texel),valley(p,jointB,7.6,8.,texel));
          cut=max(cut,.52*max(valley(p,jointB,16.,13.,texel),valley(p,jointA,19.,29.,texel)));
          cut=max(cut,.34*max(valley(p,jointA,43.,41.,texel),valley(p,jointB,51.,47.,texel)));
          // Highland blocks stand over worn lowland; the scarp is as ragged as the relief itself.
          float high=broad+.34*rough+.20*grain-.55*cut;
          float mesa=smoothstep(-.10,.09,high),upper=smoothstep(-.03,.13,high-.20);
          float land=.0042*broad+(.0012+.0008*mesa)*rough+(.0009+.0010*mesa)*grain;
          land+=.0021*mesa+.0014*upper-.0027*cut;
          vec2 pits=craters(n,8.,.10,.12,texel)+craters(n,21.,.11,.08,texel)+craters(n,52.,.10,.08,texel)+craters(n,118.,.12,.10,texel);
          land+=pits.x*.40;
          // Grit levels the valley floors and the lowest ground.
          float level=-.0016+.0014*wave(n*2.7+50.).w+.0005*wave(n*21.+3.).w+.0005*rough+.0002*grain;
          cover=smoothstep(-.0007,.0010,level-land);
          return smax(land,level,.0014);
        }`,
      light: { SOFT: "0.03", GAIN: "2.2", "SKY(m)": "(vec3(.062,.072,.090)*smoothstep(-.20,.35,m)+vec3(.010,.0115,.014))" },
      ground: `
        vec3 albedo(vec3 n,float h,float cover,vec2 slope,float texel){
          vec3 bend=vec3(wave(n*2.1+6.).w,wave(n*2.1+19.).w,wave(n*2.1+37.).w);
          vec3 p=n+.17*bend;
          float province=fractal(p+7.,1.7,8,.58,0.,texel);
          float mottle=fractal(p,27.,6,.62,0.,texel);
          // Weathered granite runs from slate to pale feldspar; its grit gathers in the lows.
          float pale=smoothstep(-.34,.36,province+.26*mottle+22.*h);
          vec3 rock=mix(vec3(.072,.076,.084),vec3(.202,.197,.189),pale);
          vec3 grit=mix(vec3(.054,.058,.068),vec3(.158,.150,.142),smoothstep(-.4,.4,province-.4*mottle));
          vec3 tone=mix(rock,grit,.8*cover);
          // Fresh faces shed their dust.
          float steep=smoothstep(.10,.40,length(slope));
          tone=mix(tone,vec3(.172,.170,.170),.35*steep);
          return tone*(1.+.30*mottle);
        }`,
      air: `
          float slant=1.-max(dot(N,normalize(eye)),0.);
          float day=smoothstep(-.25,.5,mu);
          color=mix(color,vec3(.046,.056,.074)*day,.10+.30*slant*slant);
          color+=vec3(.032,.044,.062)*slant*slant*slant*slant*day*.8;`,
    },
  };

  const FULL = "varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}";
  const POINT = `
    varying vec2 at;
    uniform float size;
    vec3 globe(vec2 uv,out float texel){
      vec2 q=2.*uv-1.;
      float r=length(q),k=min(r,1.)*lens.y,t=tan(k),a=lens.x*t;
      texel=lens.x*lens.y*(1.+t*t)*2./size;
      return frame*vec3(q/max(r,1e-7)*sin(a),cos(a));
    }`;
  const RANGE = ".12";
  const HEIGHT = (world) => `${CHART}${NOISE}${POINT}
    ${world.shape}
    void main(){
      float texel,cover;
      vec3 n=globe(at,texel);
      float h=clamp(shape(n,texel,cover)/${RANGE}+.5,0.,.999999);
      vec3 e=fract(h*vec3(1.,255.,65025.));
      gl_FragColor=vec4(e-e.yzz*vec3(1./255.,1./255.,0.),cover);
    }`;
  const LIGHT = (world) => `${CHART}${NOISE}${POINT}
    uniform sampler2D heights;
    uniform vec3 sun,solarRGB;
    vec4 raw(ivec2 p){return texelFetch(heights,clamp(p,ivec2(0),ivec2(int(size)-1)),0);}
    float tall(ivec2 p){return (dot(raw(p).xyz,vec3(1.,1./255.,1./65025.))-.5)*${RANGE};}
    float height(vec3 n){
      vec2 p=chart(n)*size-.5,i=floor(p),f=p-i;ivec2 o=ivec2(i);
      return mix(mix(tall(o),tall(o+ivec2(1,0)),f.x),mix(tall(o+ivec2(0,1)),tall(o+ivec2(1,1)),f.x),f.y);
    }
    ${world.ground}
    void main(){
      float texel;
      vec3 n=globe(at,texel);
      ivec2 here=ivec2(gl_FragCoord.xy);
      float h=tall(here),cover=raw(here).a;
      float mu=dot(n,sun);
      vec3 S=normalize(sun-n*mu+1e-5),T=cross(n,S);
      float step1=texel*1.1;
      float gs=(height(normalize(n+S*step1))-height(normalize(n-S*step1)))/(2.*step1);
      float gt=(height(normalize(n+T*step1))-height(normalize(n-T*step1)))/(2.*step1);
      float rise=sqrt(max(1.-mu*mu,0.));
      float direct=max((mu-gs*rise)/sqrt(1.+gs*gs+gt*gt),0.);
      // The shadow the ground throws: follow the ray to the sun above the curved surface.
      float open=1.,phi=texel*1.6,elevation=asin(clamp(mu,-1.,1.));
      if(direct>0.&&mu>-.25){
        for(int i=0;i<54;i++){
          if(elevation+phi>1.5)break;
          float ray=(1.+h)*rise/cos(elevation+phi)-1.;
          if(ray>.055)break;
          open=min(open,(ray-height(n*cos(phi)+S*sin(phi)))/phi);
          if(open<-SOFT)break;
          phi*=1.135;
        }
      }
      direct*=smoothstep(-SOFT,SOFT,open);
      // How much sky a point sees, from the height of its surroundings.
      float around=0.,wide=0.;
      for(int i=0;i<6;i++){
        float a=float(i)*1.0472;vec3 d=S*cos(a)+T*sin(a);
        around+=height(normalize(n+d*.006))/6.;
        wide+=height(normalize(n+d*.022))/6.;
      }
      float hollow=clamp(1.-42.*(around-h)-14.*(wide-h),.35,1.25);
      vec3 ground=albedo(n,h,cover,vec2(gs,gt),texel);
      vec3 color=ground*(solarRGB*direct*GAIN+SKY(mu)*hollow);
      gl_FragColor=vec4(sqrt(clamp(color*2.,0.,1.)),clamp(direct*3.,0.,1.)*mix(1.,.45,cover));
    }`;

  function material(passage, sun, solarRGB) {
    const { ShaderMaterial, Vector3, Matrix3 } = libraries();
    const world = WORLDS[passage + 1];
    const centre = new Vector3(...world.centre).normalize();
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), centre).normalize();
    const up = new Vector3().crossVectors(centre, right);
    const chart = {
      frame: { value: new Matrix3().set(right.x, up.x, centre.x, right.y, up.y, centre.y, right.z, up.z, centre.z) },
      lens: { value: { x: world.knee, y: Math.atan(world.reach / world.knee), isVector2: true } },
    };
    const skin = new ShaderMaterial({
      name: "globe",
      uniforms: { ...chart, sun: { value: sun }, solarRGB: { value: solarRGB }, relief: { value: null } },
      vertexShader:
        "varying vec3 world;varying vec3 eye;void main(){world=normalize(normal);vec4 at=modelMatrix*vec4(position,1.);eye=cameraPosition-at.xyz;gl_Position=projectionMatrix*viewMatrix*at;}",
      fragmentShader: `${CHART}
        uniform vec3 sun,solarRGB;uniform sampler2D relief;varying vec3 world;varying vec3 eye;
        float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
        // Slope of value noise along s.
        float grain(vec3 p,vec3 s){
          vec3 i=floor(p),f=p-i,u=f*f*(3.-2.*f),d=6.*f*(1.-f);
          vec4 x0=vec4(hash(i),hash(i+vec3(0,1,0)),hash(i+vec3(0,0,1)),hash(i+vec3(0,1,1)));
          vec4 x1=vec4(hash(i+vec3(1,0,0)),hash(i+vec3(1,1,0)),hash(i+vec3(1,0,1)),hash(i+vec3(1,1,1)));
          vec4 x=mix(x0,x1,u.x),t=x1-x0;vec2 y=mix(x.xz,x.yw,u.y),k=mix(t.xz,t.yw,u.y);
          return dot(s,d*vec3(mix(k.x,k.y,u.z),mix(x.y-x.x,x.w-x.z,u.z),y.y-y.x));
        }
        void main(){
          vec3 N=normalize(world);
          float mu=dot(N,sun),px=length(fwidth(N));
          vec4 map=texture2D(relief,chart(N));
          vec3 color=map.rgb*map.rgb*.5;
          // Relief finer than the stored map, only where the sun reaches.
          vec3 S=normalize(sun-N*mu+1e-4);
          vec3 near=1.-smoothstep(vec3(.22),vec3(.7),vec3(1350.,3100.,7100.)*px);
          float rough=0.;
          if(near.x>0.)rough+=near.x*grain(N*1350.,S)*.17;
          if(near.y>0.)rough+=near.y*grain(N.yzx*3100.+N*400.,S.yzx)*.17;
          if(near.z>0.)rough+=near.z*grain(N.zxy*7100.,S.zxy)*.13;
          color*=1.-rough*(.35+.65*map.a);
          ${world.air}
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    skin.userData.chart = chart;
    skin.userData.world = world;
    return skin;
  }

  // Heights first, then light, shadow and colour from them. The sun and the globe keep
  // still, so this runs once while the page loads, a strip at a time: no single draw is
  // long enough to stall a phone.
  async function bake(renderer, skin, tier, Target) {
    const { ShaderMaterial, Mesh, PlaneGeometry, Scene, PerspectiveCamera, LinearFilter, LinearMipmapLinearFilter } =
      libraries();
    const { chart, world } = skin.userData;
    const size = Math.min(SIZE[tier], renderer.capabilities.maxTextureSize);
    const options = { depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: NEAREST, magFilter: NEAREST };
    const heights = new Target(size, size, options);
    const relief = new Target(size, size, {
      ...options, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
      anisotropy: Math.min(tier === "low" ? 4 : 8, renderer.capabilities.getMaxAnisotropy()),
    });
    const uniforms = { ...chart, size: { value: size }, heights: { value: null }, sun: skin.uniforms.sun, solarRGB: skin.uniforms.solarRGB };
    const pass = (fragmentShader, defines = {}) =>
      new ShaderMaterial({ uniforms, defines, vertexShader: FULL, fragmentShader, depthTest: false, depthWrite: false });
    const shape = pass(HEIGHT(world)), light = pass(LIGHT(world), world.light);
    const stage = new Scene(), plane = new Mesh(new PlaneGeometry(2, 2), shape), camera = new PerspectiveCamera();
    const second = new Mesh(plane.geometry, light);
    plane.frustumCulled = second.frustumCulled = false;
    stage.add(plane, second);
    await renderer.compileAsync(stage, camera);
    stage.remove(second);
    const before = renderer.getRenderTarget();
    // Timers wait 4 ms each, and a second in a hidden tab. A message does not.
    const { port1, port2 } = new MessageChannel();
    const turn = () => new Promise((next) => ((port1.onmessage = next), port2.postMessage(0)));
    for (const [material, target] of [[shape, heights], [light, relief]]) {
      plane.material = material;
      target.scissorTest = true;
      const strips = 16, tall = Math.ceil(size / strips);
      for (let y = 0; y < size; y += tall) {
        // Mipmaps are made when the target is let go, so only after the last strip.
        target.texture.generateMipmaps = target === relief && y + tall >= size;
        target.scissor.set(0, y, size, tall);
        renderer.setRenderTarget(target);
        renderer.render(stage, camera);
        renderer.setRenderTarget(before);
        renderer.getContext().flush();
        await turn();
      }
      uniforms.heights.value = heights.texture;
    }
    skin.uniforms.relief.value = relief.texture;
    // Let the GPU finish before the working texture goes: freeing it early held up the
    // next compile by 0.8 s now and then.
    const gl = renderer.getContext(), done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (done && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((next) => setTimeout(next, 4));
    gl.deleteSync(done);
    port1.close();
    heights.dispose();
    shape.dispose();
    light.dispose();
    plane.geometry.dispose();
    return relief;
  }
  return Object.freeze({ material, bake, CHART });
})();
