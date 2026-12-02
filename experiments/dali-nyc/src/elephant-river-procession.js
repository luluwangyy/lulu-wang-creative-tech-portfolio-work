// DALI lead elephant, lit to match the East River footage.
// Lighting stays in scene-linear space until the same output transform as the composite.
const DaliElephant = (() => {
  const HEIGHT_WITH_OBELISK = 53.61;
  const HEIGHT_WITHOUT_OBELISK = 47.6;
  const geometryByEngine = new WeakMap();

  function create(THREE, scene, options = {}) {
const V3 = THREE.Vector3, V2 = THREE.Vector2;
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const BY = 41;
const HIPY = 36.7;
const DUTY = 0.62;
const LIFT = 2.6;
const scale = (options.height ?? 1.85) / (options.obelisk === false ? HEIGHT_WITHOUT_OBELISK : HEIGHT_WITH_OBELISK);
const speed = options.speed ?? 0.75;
const gaitPeriod = options.gaitPeriod ?? Math.max(1.35, Math.min(5, 12 * scale / Math.max(speed, 0.01)));
const phase = options.phase ?? 0.32;
const trumpet = options.trumpet !== false;
const trumpetOffset = options.trumpetOffset ?? 0;
const acting = options.acting ?? 0;
const sunDir = (options.sunDir ?? new V3(0.91, 0.183, 0.31)).clone().normalize();
const fogColor = new THREE.Color(options.fogColor ?? 0xb5a4a4);
const uniforms = {
  uTime: { value: 0 },
  uPix: { value: 0.001 },
  uSunDir: { value: sunDir },
  uDaliSun: { value: new THREE.Color(options.sunColor ?? 0xff865a).multiplyScalar(options.sunIntensity ?? 2.22) },
  uDaliAmbient: { value: new THREE.Color(options.ambientColor ?? 0xb4c6de).multiplyScalar(options.ambientIntensity ?? 0.92) },
  uDaliHorizon: { value: new THREE.Color(options.horizonColor ?? 0xc99383).multiplyScalar(options.horizonIntensity ?? .10) },
  uDaliWater: { value: new THREE.Color(options.waterBounceColor ?? 0x7d93ad).multiplyScalar(options.waterBounceIntensity ?? .46) },
  uDaliWaterLevel: { value: options.waterLevel ?? 0 },
  uDaliWetHeight: { value: Math.max(.5, options.wetHeight ?? 6.2) },
  uFogDensity: { value: options.fogDensity ?? .00039 },
  uDaliFog: { value: fogColor }
};

const TRrest = (() => {
  const T = [[9.6, -0.9], [9.95, -2.6], [10.0, -4.4], [9.85, -6.1], [9.8, -7.5], [10.1, -8.6], [10.8, -9.2], [11.55, -9.0], [11.8, -8.3]];
  const cum = [0]; for (let i = 1; i < T.length; i++) cum.push(cum[i - 1] + Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]));
  const out = [];
  for (let k = 0; k < 16; k++) { const d = cum[cum.length - 1] * k / 15; let i = 0; while (i < T.length - 2 && d > cum[i + 1]) i++; const h = (d - cum[i]) / (cum[i + 1] - cum[i]); out.push([lerp(T[i][0], T[i + 1][0], h), lerp(T[i][1], T[i + 1][1], h)]); }
  return out;
})();
const TR = { uTr: { value: TRrest.map(p => new V3(p[0], p[1] + BY, 0)) }, uHead: { value: 0 }, uFlare: { value: 0 } };
// real elephants trumpet in one forceful exhale: wind-up, head and trunk raised, ears spread, release.
// Played slowly here: the lift travels from the base of the trunk to the tip like a wave.
const S5 = u => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };
function trAmt(t) { // one continuous swell: ease up, brief crest, ease down
  const x = t - 4.7; if (x <= 0 || x >= 3.2) return 0;
  return S5(x / 1.45) * (1 - S5((x - 1.75) / 1.45));
}
function setTrunk(t,cycle) {
  const sway=acting*Math.sin(cycle*Math.PI*2+.65);
  const th = i => { const q = i / 15; return trAmt(t - 0.25 * q) * (1.95 * smooth(0, 0.55, q) - 1.75 * smooth(0.7, 1, q))+sway*.17*smooth(.05,.94,q); };
  let cx = TRrest[0][0], cy = TRrest[0][1]; TR.uTr.value[0].set(cx, cy + BY, 0);
  for (let i = 0; i < 15; i++) { const a = (th(i) + th(i + 1)) / 2, dx = TRrest[i + 1][0] - TRrest[i][0], dy = TRrest[i + 1][1] - TRrest[i][1]; cx += Math.cos(a) * dx - Math.sin(a) * dy; cy += Math.sin(a) * dx + Math.cos(a) * dy; TR.uTr.value[i + 1].set(cx, cy + BY, th(i + 1)); }
  const k = trAmt(t + 0.1);
  TR.uHead.value = 0.11 * k+.023*sway; TR.uFlare.value = 0.8 * k+acting*(.07+.07*Math.sin(cycle*4.78+1.0));
}

const COMMON = /* glsl */`
#define S(r,g,b) pow(vec3(r,g,b),vec3(2.2))
uniform float uTime,uFogDensity,uDaliWaterLevel,uDaliWetHeight;
uniform vec3 uSunDir,uDaliSun,uDaliAmbient,uDaliHorizon,uDaliWater,uDaliFog;
float hash21(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float hash31(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
vec2 hash22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+vec2(1.,1.)),f.x),f.y);}
float vnoise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash31(i),hash31(i+vec3(1.,0.,0.)),f.x),mix(hash31(i+vec3(0.,1.,0.)),hash31(i+vec3(1.,1.,0.)),f.x),f.y),
             mix(mix(hash31(i+vec3(0.,0.,1.)),hash31(i+vec3(1.,0.,1.)),f.x),mix(hash31(i+vec3(0.,1.,1.)),hash31(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise3(p);p=p*2.03+vec3(17.1,9.2,5.3);a*=.5;}return s;}
float ridge(float v){return 1.-abs(2.*v-1.);}
vec3 applyFog(vec3 c,vec3 w){
  float distanceToCamera=length(w-cameraPosition);
  float fogDepth=distanceToCamera*uFogDensity;
  vec3 transmittance=exp(-fogDepth*fogDepth*vec3(.92,1.,1.08));
  return c*transmittance+uDaliFog*(1.-transmittance);
}
vec3 surfaceLight(vec3 albedo,vec3 n,vec3 v,float ao,float roughness){
  float dotSun=dot(n,uSunDir);
  float ndl=max(0.,dotSun);
  float ndv=max(.001,dot(n,v));
  float ndh=max(.001,dot(n,normalize(uSunDir+v)));
  float up=.5+.5*n.y;
  vec3 sky=uDaliAmbient*(.24+.53*pow(up,1.25));
  vec3 bounce=uDaliWater*(.09+.54*pow(1.-up,1.55));
  vec3 horizon=uDaliHorizon*pow(1.-abs(n.y),2.4);
  vec3 direct=uDaliSun*(.84*ndl+.10*ndl*ndl);
  vec3 c=albedo*(direct+ao*(sky+bounce+horizon));
  float a=roughness*roughness;
  float a2=a*a;
  float d=ndh*ndh*(a2-1.)+1.;
  float fresnel=.032+.15*pow(1.-ndv,5.);
  float specular=a2*ndl/max(.019,3.14159*d*d);
  c+=uDaliSun*fresnel*specular*.31;
  float edge=pow(1.-ndv,4.7)*(.18+.82*pow(max(0.,dot(-v,uSunDir)),2.));
  c+=uDaliSun*edge*(.009+.020*smoothstep(-.18,.43,dotSun));
  c+=uDaliAmbient*pow(1.-ndv,5.)*roughness*.013;
  return c;
}
`;

const SURF_V = COMMON + /* glsl */`
attribute float aSway;
#ifdef TRUNK
attribute vec3 aTr; uniform vec3 uTr[16]; uniform float uHead,uFlare;
#endif
uniform vec3 uElPos; uniform vec2 uElRot; uniform float uElScale,uElPhase,uLift;
varying vec3 vO,vNo,vN,vW; varying vec2 vUv; varying float vH;
void main(){
  vec3 p=position; vUv=uv; vNo=normal; vec3 nn=normal;
#ifdef EL
  vO=p-vec3(0.,41.,0.);
#ifdef TRUNK
  if(aTr.x>0.0005){ float f=aTr.x*15.; float fi=min(floor(f),14.); int i=int(fi); vec3 a=mix(uTr[i],uTr[i+1],f-fi); float c=cos(a.z),s=sin(a.z);
    p.xy=a.xy+vec2(c*aTr.y-s*aTr.z,s*aTr.y+c*aTr.z); nn.xy=vec2(c*nn.x-s*nn.y,s*nn.x+c*nn.y); }
#ifdef EARS
  { float sg=sign(p.z); float a=0.6*uFlare; float dx=p.x-7.3, dz=(p.z-sg*1.25)*sg; float c=cos(a),s=sin(a);
    p.x=7.3+dx*c+dz*s; p.z=sg*(1.25+(-dx*s+dz*c));
    vec2 en=vec2(nn.x,nn.z*sg); nn.x=c*en.x+s*en.y; nn.z=sg*(-s*en.x+c*en.y); }

  float hw=1.;
#else
  float hw=smoothstep(5.0,7.4,p.x);
#endif
  { float a=uHead*hw; float c=cos(a),s=sin(a); vec2 d=p.xy-vec2(6.0,41.6); p.xy=vec2(6.0,41.6)+vec2(c*d.x-s*d.y,s*d.x+c*d.y); nn.xy=vec2(c*nn.x-s*nn.y,s*nn.x+c*nn.y); }
#endif
  p.z+=aSway*sin(uTime*0.8+uElPhase*6.283)*0.9;
  p.x+=aSway*sin(uTime*0.55+uElPhase*4.+1.3)*0.6;
  p.y+=uLift*sin(uTime*0.7+uElPhase*9.);
  p*=uElScale;
  vec3 W=vec3(p.x*uElRot.x-p.z*uElRot.y,p.y,p.x*uElRot.y+p.z*uElRot.x)+uElPos;
  vN=vec3(nn.x*uElRot.x-nn.z*uElRot.y,nn.y,nn.x*uElRot.y+nn.z*uElRot.x);
#else
  vO=p; vec3 W=(modelMatrix*vec4(p,1.)).xyz; vN=normalize(mat3(modelMatrix)*normal);
#endif
  vH=W.y;
  vW=W; gl_Position=projectionMatrix*viewMatrix*vec4(W,1.);
}`;

const SURF_F = COMMON + /* glsl */`
varying vec3 vO,vNo,vN,vW; varying vec2 vUv; varying float vH;
uniform vec3 uColor;
uniform float uElScale;
#if KIND==0
vec3 reliefNormal(vec3 normal,vec3 world,float height){
  vec3 tx=dFdx(world),ty=dFdy(world);
  vec3 ax=cross(ty,normal),ay=cross(normal,tx);
  float det=dot(tx,ax);
  vec3 g=sign(det)*(dFdx(height)*ax+dFdy(height)*ay);
  return normalize(max(abs(det),1.e-8)*normal-g);
}
#endif
#if KIND==3
vec3 blanket(vec2 uv,out float alpha){
  vec2 sz=vec2(6.2,11.4);
  vec2 m=(uv-0.5)*sz; vec2 am=abs(m);
  float ex=sz.x*0.5-am.x, ey=sz.y*0.5-am.y;
  float bd=min(ex,ey);
  vec3 ivory=S(0.82,0.78,0.68),dark=S(0.20,0.13,0.11),gold=S(0.80,0.60,0.24),red=S(0.56,0.13,0.10),blue=S(0.25,0.34,0.40);
  vec3 c=ivory;
  vec2 l=m/0.55; vec2 dl=vec2(l.x+l.y,l.x-l.y)*0.5; vec2 cell=fract(dl)-0.5; vec2 id=floor(dl);
  float dline=min(abs(cell.x),abs(cell.y));
  c=mix(c,dark,smoothstep(0.07,0.03,dline)*0.8);
  float dd=length(cell);
  c=mix(c,mix(red,blue,step(0.5,hash21(id))),smoothstep(0.24,0.21,dd));
  c=mix(c,gold,smoothstep(0.11,0.09,dd));
  // central medallion
  vec2 mm=m*vec2(1.,0.72); float r=length(mm); float ang=atan(mm.y,mm.x);
  float pet=cos(ang*12.)*0.16;
  vec3 mc=red;
  mc=mix(mc,gold,smoothstep(1.17+pet,1.13+pet,r));
  mc=mix(mc,ivory,smoothstep(0.78+pet*0.6,0.74+pet*0.6,r));
  mc=mix(mc,dark,clamp(smoothstep(0.045,0.015,abs(r-0.76-pet*0.6))+smoothstep(0.045,0.015,abs(r-1.15-pet))+smoothstep(0.04,0.015,abs(r-1.55)),0.,1.));
  mc=mix(mc,blue,smoothstep(0.44,0.41,r)); mc=mix(mc,gold,smoothstep(0.21,0.18,r));
  c=mix(c,mc,smoothstep(1.78,1.74,r));
  c=mix(c,dark,smoothstep(0.06,0.02,abs(r-1.76)));
  // borders
  float along=(ex<ey)?m.y:m.x;
  vec3 bc=red;
  float tri=abs(fract(along/0.42)-0.5)*2.;
  float bv=(bd-0.14)/0.34;
  bc=mix(bc,gold,step(tri,bv)*step(0.,bv)*step(bv,1.));
  bc=mix(bc,dark,clamp(smoothstep(0.035,0.012,abs(bd-0.14))+smoothstep(0.035,0.012,abs(bd-0.48)),0.,1.));
  bc=mix(bc,ivory,step(bd,0.11));
  c=mix(c,bc,step(bd,0.6));
  float d2=length(vec2(fract(along/0.3)-0.5,(bd-0.775)/0.3));
  vec3 b2=mix(blue,ivory,smoothstep(0.32,0.27,d2)); b2=mix(b2,red,smoothstep(0.13,0.10,d2));
  c=mix(c,b2,step(0.6,bd)*step(bd,0.95));
  c=mix(c,dark,clamp(smoothstep(0.04,0.012,abs(bd-0.6))+smoothstep(0.04,0.012,abs(bd-0.95)),0.,1.));
  vec2 texSize=fwidth(m);
  float weave=(1.-smoothstep(.014,.043,max(texSize.x,texSize.y)))*sin(m.x*93.)*sin(m.y*105.);
  c*=.93+.07*weave;
  alpha=1.;
  if(ey<0.34){ float tz=fract(m.x*4.5+0.15*sin(m.y*25.)); alpha=step(tz,0.55); c=mix(gold,dark,step(0.3,tz))*0.9; }
  return c;
}
#endif
void main(){
  vec3 N=normalize(vN); if(!gl_FrontFacing)N=-N;
  vec3 V=normalize(cameraPosition-vW);
  vec3 alb=uColor;
  float ao=1.,roughness=.83;
#if KIND==0
  vec3 p=vO;
  float bodyTone=fbm3(p*.38+9.);
  vec3 q=p+.27*vec3(vnoise3(p*.81+3.),vnoise3(p*.93+18.),vnoise3(p*.73-8.));
  float footPrint=max(length(dFdx(p)),length(dFdy(p)));
  float foldA=pow(ridge(vnoise3(q*vec3(.64,2.12,.87))),5.3);
  float foldB=pow(ridge(vnoise3(q*vec3(2.7,1.33,2.26)+11.)),5.0);
  float folds=.71*foldA+.29*foldB;
  float wrinkleWeight=1.-smoothstep(.13,.52,footPrint);
  float fineWeight=1.-smoothstep(.036,.15,footPrint);
  float pores=vnoise3(q*19.0+13.)-.5;
  float flake=vnoise3(q*vec3(4.2,7.6,4.2)-2.)-.5;
  float plate=fineWeight*(.45*pores+flake);
  float height=(.092*folds*wrinkleWeight+.019*plate)*uElScale;
  N=reliefNormal(N,vW,height);
  alb=mix(S(.34,.333,.330),S(.55,.527,.508),smoothstep(.15,.85,bodyTone));
  float dust=smoothstep(.51,.81,fbm3(p*.82+27.));
  alb=mix(alb,S(.53,.45,.41),dust*.14);
  alb*=1.-.145*folds*wrinkleWeight+.085*plate;
  ao=mix(.61,1.,smoothstep(-.91,.60,vNo.y))*(1.-.10*folds);
  // The eye stays a dark recess, with a small glossy cornea at its center.
  vec2 delta=(p.xy-vec2(9.02,1.22))*vec2(.85,1.3);
  float ed=length(delta);
  float face=step(.50,abs(p.z))*step(8.4,p.x);
  float socket=(1.-smoothstep(.21,.47,ed))*face;
  float eye=(1.-smoothstep(.105,.16,ed))*face;
  alb=mix(alb,alb*.46,socket*.70);
  alb=mix(alb,S(.071,.051,.046),eye);
  roughness=mix(.76+.11*folds,.23,eye);
#elif KIND==1
  float grain=vnoise3(vO*vec3(2.3,11.6,8.4));
  alb=mix(S(.58,.535,.471),S(.81,.754,.681),.1+.8*grain);
  roughness=.49;
#elif KIND==2
  vec3 p=vec3(vO.x+0.2,vO.y-3.9,vO.z);
  alb=mix(S(.39,.385,.370),S(.58,.56,.525),fbm3(p*1.7));
  vec3 an=abs(vNo); float fu=an.x>an.z?p.z:p.x;
  vec2 gq=vec2(fu*3.4,p.y*2.8); vec2 gi=floor(gq); vec2 gf=fract(gq);
  float on=step(0.42,hash21(gi+3.));
  float bx=step(0.2,gf.x)*step(gf.x,0.8)*step(0.22,gf.y)*step(gf.y,0.3+0.5*hash21(gi+7.));
  alb*=1.-0.5*on*bx*step(an.y,0.5);
  alb*=1.-0.4*smoothstep(0.44,0.48,abs(fract(p.y*0.9)-0.5));
  float gilt=smoothstep(7.7,7.9,p.y);
  alb=mix(alb,S(.64,.46,.23),gilt);
  roughness=mix(.82,.52,gilt);
#elif KIND==3
  float al; alb=blanket(vUv,al); if(al<0.5)discard;
  float faded=fbm(vUv*vec2(12.,21.));
  float value=dot(alb,vec3(.2126,.7152,.0722));
  alb=mix(alb,vec3(value)*vec3(1.,.89,.78),.49);
  alb*=.41+.19*faded;
  roughness=.94;
#else
  alb=uColor*(0.82+0.36*vnoise3(vO*1.5));
#endif
  vec3 c=surfaceLight(alb,N,V,ao,roughness);
#ifdef EARS
  float thinEar=smoothstep(1.,3.3,vO.y);
  float through=smoothstep(.18,.92,dot(-V,uSunDir));
  c+=uDaliSun*vec3(.028,.010,.005)*thinEar*through;
#endif
  c=applyFog(c,vW);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const LEG_V = COMMON + /* glsl */`
attribute float aT,aR,aDR;
uniform vec3 uH,uF,uFwd; uniform float uBend,uPix,uElScale;
varying vec3 vN,vW; varying float vT,vH; varying vec2 vA;
float zig(float t){
  if(t<0.34)return t/0.34;
  if(t<0.58)return mix(1.,-0.8,(t-0.34)/0.24);
  if(t<0.80)return mix(-0.8,0.6,(t-0.58)/0.22);
  return mix(0.6,0.,(t-0.80)/0.20);
}
vec3 ctr(float t){return mix(uH,uF,t)+uFwd*zig(t)*uBend;}
void main(){
  float t=aT; vec3 c0=ctr(t);
  vec3 tg=normalize(ctr(min(t+0.004,1.))-ctr(max(t-0.004,0.)));
  vec3 nx=normalize(uFwd-tg*dot(uFwd,tg)); vec3 bz=cross(tg,nx);
  vec3 radial=nx*position.x+bz*position.y;
  float r=aR*uElScale;
  r=max(r,0.8*uPix*length(c0-cameraPosition)*step(0.001,aR));
  vec3 W=c0+radial*r;
  vN=normalize(radial-tg*aDR);
  vT=t; vA=position.xy; vH=W.y;
  vW=W; gl_Position=projectionMatrix*viewMatrix*vec4(W,1.);
}`;

const LEG_F = COMMON + /* glsl */`
varying vec3 vN,vW; varying float vT,vH; varying vec2 vA;
float kn(float t,float c){float d=(t-c)/0.014;return exp(-d*d);}
void main(){
  vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
  float s=vT*37.;
  float tone=fbm3(vec3(vA*1.19,s*.36));
  float wrinkles=pow(ridge(vnoise3(vec3(vA*vec2(1.1,.92),s*3.0))),4.);
  float textureDetail=vnoise3(vec3(vA*5.7,s*11.2))-.5;
  float footPrint=max(fwidth(s),length(fwidth(vA)));
  textureDetail*=1.-smoothstep(.039,.20,footPrint);
  vec3 alb=mix(S(.324,.313,.310),S(.523,.502,.489),tone);
  alb*=1.-wrinkles*.17+textureDetail*.17;
  float joint=clamp(kn(vT,.34)+kn(vT,.58)+kn(vT,.80),0.,1.);
  alb=mix(alb,S(.54,.489,.456),joint*.25);
  float angle=atan(vA.y,vA.x);
  float nail=smoothstep(.55,.80,cos(angle*3.))*smoothstep(-.31,-.22,vA.x)*smoothstep(.982,.988,vT);
  alb=mix(alb,S(.62,.56,.47),nail*.77);
  float wet=1.-smoothstep(.5,uDaliWetHeight,vW.y-uDaliWaterLevel);
  alb*=1.-wet*.23;
  vec3 c=surfaceLight(alb,N,V,.92,mix(.83,.49,wet));
  c=applyFog(c,vW);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DRAPE_V = COMMON + /* glsl */`
attribute vec3 aP; attribute float aLen;
uniform vec3 uElPos; uniform vec2 uElRot; uniform float uElScale,uElPhase;
varying vec3 vP,vW; varying float vL,vH;
void main(){
  vec3 p=position; float v=aP.y; float ph=aP.z+uElPhase*10.;
  float sw=v*v*aLen*0.11;
  p.z+=sw*sin(uTime*0.9+ph*6.283+v*2.2);
  p.x+=sw*(0.6*sin(uTime*0.6+ph*4.+v*1.5)-0.55);
  p.y+=sw*0.12;
  p*=uElScale;
  vec3 W=vec3(p.x*uElRot.x-p.z*uElRot.y,p.y,p.x*uElRot.y+p.z*uElRot.x)+uElPos;
  vP=aP; vL=aLen; vH=W.y;
  vW=W; gl_Position=projectionMatrix*viewMatrix*vec4(W,1.);
}`;

const DRAPE_F = COMMON + /* glsl */`
varying vec3 vP,vW; varying float vL,vH;
void main(){
  float u=vP.x,v=vP.y,ph=vP.z;
  float tear=vnoise(vec2(u*9.+ph*31.,v*vL*0.35));
  if(v+(tear-0.5)*0.9>0.93)discard;
  float side=abs(u)*2.+(fbm(vec2(v*vL*1.2,ph*17.))-0.5)*0.8*(0.3+v);
  if(side>0.95)discard;
  if(vnoise(vec2(u*6.+ph*5.,v*vL*0.8))<v*0.42-0.08)discard;
  vec3 V=normalize(cameraPosition-vW);
  float th=vnoise(vec2(u*40.+ph*9.,v*vL*0.5));
  vec3 fibers=mix(S(.198,.155,.149),S(.411,.310,.271),th*th);
  float back=pow(max(dot(-V,uSunDir),0.),2.1);
  vec3 c=fibers*(uDaliAmbient*(.34+.31*(1.-v))+uDaliWater*.31+uDaliSun*(.16+.38*back));
  c+=uDaliSun*vec3(.052,.022,.009)*back*th*(.22+.78*v);
  c=applyFog(c,vW);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));
function part(geo, m) { const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(m); return g; }
function mergeGeos(list) {
  let n = 0; list.forEach(g => n += g.attributes.position.count);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return out;
}
function tubeGeo(pts, rFn, radial, segs, swayFn) {
  const curve = new THREE.CatmullRomCurve3(pts), fr = curve.computeFrenetFrames(segs, false);
  const pos = [], nor = [], sway = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, P = curve.getPointAt(u), N = fr.normals[i], B = fr.binormals[i], r = rFn(u);
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const dx = N.x * c + B.x * s, dy = N.y * c + B.y * s, dz = N.z * c + B.z * s;
      pos.push(P.x + dx * r, P.y + dy * r, P.z + dz * r); nor.push(dx, dy, dz); sway.push(swayFn ? swayFn(u) : 0);
    }
  }
  const w = radial + 1;
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) { const a = i * w + j, b = a + w; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1)); g.setIndex(idx);
  return g;
}

// ───────────────────────── elephant body SDF ─────────────────────────
function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
function makeBodySDF() {
  const E = [ // cx,cy,cz, rx,ry,rz, k
    [2.9, 0.1, 0, 3.0, 2.75, 1.85, 0.7],   // chest
    [0.0, 0.25, 0, 4.6, 2.35, 1.7, 0.7],   // mid
    [-3.6, 0.35, 0, 2.5, 2.6, 1.8, 0.7],   // rump
    [2.6, 1.9, 0, 2.0, 1.3, 1.0, 0.6],     // withers
    [-3.5, 2.0, 0, 1.6, 1.1, 1.0, 0.6],    // hip hump
    [7.9, 1.5, 0, 1.75, 1.95, 1.4, 0.7],   // skull
    [8.0, 2.9, 0.62, 0.95, 0.95, 0.95, 0.4], // forehead domes
    [8.0, -0.6, 0, 1.3, 1.0, 0.95, 0.5],   // jaw
    [-3.1, 2.1, 1.05, 0.6, 0.5, 0.5, 0.35],  // hip bones
    [3.3, 2.3, 0.95, 0.7, 0.55, 0.5, 0.35],  // shoulder blades
    [8.75, 1.75, 1.0, 0.55, 0.4, 0.45, 0.3]  // brow ridge
  ];
  const C = [ // ax,ay,az, bx,by,bz, ra,rb, k
    [5.0, 0.9, 0, 7.0, 1.3, 0, 1.9, 1.5, 0.7],     // neck
    [8.9, 0.9, 0, 9.6, -0.9, 0, 1.15, 0.9, 0.5],   // face → trunk base
    [4.6, -1.0, 1.15, 5.0, -5.3, 1.5, 1.45, 0.62, 0.6],   // front thigh
    [-4.2, -0.6, 1.2, -5.0, -5.3, 1.5, 1.6, 0.62, 0.6],   // hind thigh
    [-5.7, 1.3, 0, -6.5, 0.2, 0, 0.45, 0.16, 0.4]         // tail root
  ];
  const T = [[9.6, -0.9, 0.9], [9.95, -2.6, 0.74], [10.0, -4.4, 0.6], [9.85, -6.1, 0.48], [9.8, -7.5, 0.38], [10.1, -8.6, 0.3], [10.8, -9.2, 0.25], [11.55, -9.0, 0.21], [11.8, -8.3, 0.17]];
  for (let i = 0; i < T.length - 1; i++) C.push([T[i][0], T[i][1], 0, T[i + 1][0], T[i + 1][1], 0, T[i][2], T[i + 1][2], 0.25]);
  const CL = C.map(c => { const dx = c[3] - c[0], dy = c[4] - c[1], dz = c[5] - c[2]; return 1 / (dx * dx + dy * dy + dz * dz); });
  return function (x, y, z) {
    const az = Math.abs(z); let d = 1e9;
    for (let n = 0; n < E.length; n++) {
      const e = E[n], a = (x - e[0]) / e[3], b = (y - e[1]) / e[4], c = (az - e[2]) / e[5];
      const k0 = Math.sqrt(a * a + b * b + c * c), a2 = a / e[3], b2 = b / e[4], c2 = c / e[5], k1 = Math.sqrt(a2 * a2 + b2 * b2 + c2 * c2);
      const de = k1 < 1e-9 ? -Math.min(e[3], e[4], e[5]) : k0 * (k0 - 1) / k1;
      d = smin(d, de, e[6]);
    }
    for (let n = 0; n < C.length; n++) {
      const c = C[n], px = x - c[0], py = y - c[1], pz = az - c[2], bx = c[3] - c[0], by = c[4] - c[1], bz = c[5] - c[2];
      const h = clamp((px * bx + py * by + pz * bz) * CL[n], 0, 1);
      const qx = px - bx * h, qy = py - by * h, qz = pz - bz * h;
      d = smin(d, Math.sqrt(qx * qx + qy * qy + qz * qz) - lerp(c[6], c[7], h), c[8]);
    }
    if (d < 0.4 && d > -0.4) {
      const fl = smooth(0.7, 1.3, az) * smooth(-2.9, -1.9, x) * smooth(3.6, 2.6, x) * smooth(-2.3, -1.4, y) * smooth(1.9, 1.0, y);
      if (fl > 0) d -= 0.065 * fl * (0.5 + 0.5 * Math.cos((x + 0.3 * y) * 7.2));
      const sp = smooth(0.55, 0.1, az) * smooth(1.2, 2.0, y) * smooth(-5.2, -4.2, x) * smooth(5.6, 4.6, x);
      if (sp > 0) d -= 0.07 * sp * (0.5 + 0.5 * Math.cos(x * 8.0));
      // temple hollow
      const tx = x - 8.35, ty = y - 1.0, tz = az - 1.75; const ts = 0.62 - Math.sqrt(tx * tx + ty * ty + tz * tz);
      d = -smin(-d, -ts, 0.25);
    }
    return d;
  };
}
function surfaceNets(sdf, mn, mx, cell) {
  const nx = Math.ceil((mx[0] - mn[0]) / cell) + 1, ny = Math.ceil((mx[1] - mn[1]) / cell) + 1, nz = Math.ceil((mx[2] - mn[2]) / cell) + 1;
  const nxy = nx * ny, g = new Float32Array(nxy * nz), B = 6, hd = B * cell * 0.9 + 0.4;
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const dc = sdf(mn[0] + (bx + B * 0.5) * cell, mn[1] + (by + B * 0.5) * cell, mn[2] + (bz + B * 0.5) * cell);
    const far = Math.abs(dc) > hd, k1 = Math.min(bz + B, nz), j1 = Math.min(by + B, ny), i1 = Math.min(bx + B, nx);
    for (let k = bz; k < k1; k++) for (let j = by; j < j1; j++) {
      let o = bx + nx * j + nxy * k;
      for (let i = bx; i < i1; i++, o++) g[o] = far ? dc : sdf(mn[0] + i * cell, mn[1] + j * cell, mn[2] + k * cell);
    }
  }
  const vid = new Int32Array(nxy * nz).fill(-1), P = [];
  const off = [0, 1, nx, nx + 1, nxy, nxy + 1, nxy + nx, nxy + nx + 1];
  const cx = [0, 1, 0, 1, 0, 1, 0, 1], cy = [0, 0, 1, 1, 0, 0, 1, 1], cz = [0, 0, 0, 0, 1, 1, 1, 1];
  const ea = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], eb = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + nx * j + nxy * k; let m = 0;
    for (let c = 0; c < 8; c++) { v[c] = g[o + off[c]]; if (v[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let e = 0; e < 12; e++) {
      const a = ea[e], b = eb[e];
      if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += cx[a] + (cx[b] - cx[a]) * t; sy += cy[a] + (cy[b] - cy[a]) * t; sz += cz[a] + (cz[b] - cz[a]) * t; n++; }
    }
    vid[o] = P.length / 3; P.push(mn[0] + (i + sx / n) * cell, mn[1] + (j + sy / n) * cell, mn[2] + (k + sz / n) * cell);
  }
  const I = [];
  const quad = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + nx * j + nxy * k, s = g[o] < 0;
    if (s !== (g[o + 1] < 0)) quad(vid[o - nx - nxy], vid[o - nxy], vid[o], vid[o - nx]);
    if (s !== (g[o + nx] < 0)) quad(vid[o - 1 - nxy], vid[o - nxy], vid[o], vid[o - 1]);
    if (s !== (g[o + nxy] < 0)) quad(vid[o - 1 - nx], vid[o - nx], vid[o], vid[o - 1]);
  }
  return { P, I };
}
function buildBody(cell) {
  const sdf = makeBodySDF();
  const grad = (x, y, z) => { const h = 0.02; const gx = sdf(x + h, y, z) - sdf(x - h, y, z), gy = sdf(x, y + h, z) - sdf(x, y - h, z), gz = sdf(x, y, z + h) - sdf(x, y, z - h); const l = Math.hypot(gx, gy, gz) || 1; return [gx / l, gy / l, gz / l]; };
  const { P, I } = surfaceNets(sdf, [-7.3, -10.3, -2.9], [12.7, 4.9, 2.9], cell);
  const n = P.length / 3, N = new Float32Array(n * 3), SW = new Float32Array(n), ATR = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], gr = grad(x, y, z);
    N[i * 3] = gr[0]; N[i * 3 + 1] = gr[1]; N[i * 3 + 2] = gr[2];
    if (x > 9.1 && y < -0.8) { const s = clamp((-0.8 - y) / 8.5, 0, 1); SW[i] = s * s * 0.8; }
    ATR[i * 3] = -1;
    if (x > 8.7 && y < -0.3) {
      let best = 1e9, bs = 0, bx = 0, by = 0;
      for (let k = 0; k < 15; k++) { const ax = TRrest[k][0], ay = TRrest[k][1], ex = TRrest[k + 1][0] - ax, ey = TRrest[k + 1][1] - ay; const h = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1); const qx = ax + ex * h, qy = ay + ey * h, d = Math.hypot(x - qx, y - qy); if (d < best) { best = d; bs = (k + h) / 15; bx = qx; by = qy; } }
      if (best < 1.5) { ATR[i * 3] = Math.max(bs, 0.001); ATR[i * 3 + 1] = x - bx; ATR[i * 3 + 2] = y - by; }
    }
    P[i * 3 + 1] = y + BY;
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * (N[a] + N[b] + N[c]) + ny * (N[a + 1] + N[b + 1] + N[c + 1]) + nz * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('aSway', new THREE.BufferAttribute(SW, 1)); geo.setAttribute('aTr', new THREE.BufferAttribute(ATR, 3)); geo.setIndex(I);
  return { geo, sdf, grad };
}
function earGeo(sign) {
  const R = new V3(7.3, BY + 1.9, 1.25 * sign), L = new V3(-0.50, 0.80, 0.33 * sign).normalize();
  const A = new V3(-0.78, -0.55, 0.3 * sign); A.addScaledVector(L, -A.dot(L)).normalize();
  const Nn = new V3().crossVectors(L, A).normalize(); if (Nn.z * sign < 0) Nn.negate();
  const ns = 34, nw = 16, len = 5.6, pos = [], idx = [];
  for (let i = 0; i <= ns; i++) {
    const s = i / ns, W = 0.75 * (1 - s) + 2.3 * Math.pow(s, 0.5) * Math.pow(1 - s, 0.85);
    for (let j = 0; j <= nw; j++) {
      const w = j / nw * 2 - 1;
      const a = w * W * (1 + 0.25 * w), nn = 0.35 * W * w * w + 0.10 * Math.sin(w * 4 + s * 5) * s + 0.9 * s * s - 0.3 * s;
      pos.push(R.x + L.x * s * len + A.x * a + Nn.x * nn, R.y + L.y * s * len + A.y * a + Nn.y * nn, R.z + L.z * s * len + A.z * a + Nn.z * nn);
    }
  }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) { const a = i * (nw + 1) + j, b = a + nw + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function blanketGeo(sdf, grad) {
  const NX = 60, NA = 76, NH = 7, x0 = -2.9, x1 = 3.3, pm = 1.78, NV = NA + 1 + 2 * NH;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(x0, x1, i / NX), row = [];
    for (let j = 0; j <= NA; j++) {
      const phi = lerp(-pm, pm, j / NA), dy = Math.cos(phi), dz = Math.sin(phi);
      let t = 0; const oy = 0.2 + dy * 5.5, oz = dz * 5.5;
      for (let it = 0; it < 90; it++) { const d = sdf(x, oy - dy * t, oz - dz * t); if (d < 0.004) break; t += d * 0.9; }
      const px = x, py = oy - dy * t, pz = oz - dz * t, n = grad(px, py, pz);
      row.push([px + n[0] * 0.07, py + n[1] * 0.07, pz + n[2] * 0.07]);
    }
    const a = row[0], b = row[row.length - 1], full = [];
    for (let h = NH; h >= 1; h--) full.push([a[0], a[1] - h * 0.2, a[2] - 0.012 * h]);
    full.push(...row);
    for (let h = 1; h <= NH; h++) full.push([b[0], b[1] - h * 0.2, b[2] + 0.012 * h]);
    const cum = [0]; for (let j = 1; j < NV; j++) cum.push(cum[j - 1] + Math.hypot(full[j][0] - full[j - 1][0], full[j][1] - full[j - 1][1], full[j][2] - full[j - 1][2]));
    const mid = cum[NV - 1] * 0.5;
    for (let j = 0; j < NV; j++) { pos.push(full[j][0], full[j][1] + BY, full[j][2]); uv.push(i / NX, 0.5 + (cum[j] - mid) / 11.4); }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NV - 1; j++) { const a = i * NV + j, b = a + NV; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nm = g.attributes.normal, midIdx = Math.floor(NX / 2) * NV + Math.floor(NV / 2);
  if (nm.getY(midIdx) < 0) { for (let i = 0; i < nm.count; i++) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i)); }
  return g;
}
function obeliskGeo() {
  const prof = [[0.001, -1.45], [.84, -1.45], [.88, -.45], [1.05, 0], [1.1, 0.25], [0.85, 0.5], [0.9, 0.9], [0.75, 1.0], [0.7, 3.2], [0.95, 3.35], [0.95, 3.6], [0.62, 3.8], [0.5, 5.6], [0.7, 5.75], [0.7, 5.95], [0.4, 6.15], [0.12, 7.6], [.06, 8.14], [0.001, 8.14]];
  const lg = new THREE.LatheGeometry(prof.map(([r, y]) => new V2(r * 1.3, y)), 4, Math.PI / 4).toNonIndexed();
  const p = lg.attributes.position;
  for (let t = 0; t < p.count; t += 3) { // make faces point outward
    const ax = p.getX(t), ay = p.getY(t), az = p.getZ(t), bx = p.getX(t + 1), by = p.getY(t + 1), bz = p.getZ(t + 1), cx = p.getX(t + 2), cy = p.getY(t + 2), cz = p.getZ(t + 2);
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (nx * (ax + bx + cx) + nz * (az + bz + cz) < 0) { p.setXYZ(t + 1, cx, cy, cz); p.setXYZ(t + 2, bx, by, bz); }
  }
  lg.computeVertexNormals();
  const ball = part(new THREE.SphereGeometry(0.36, 18, 12), M4(0, 8.35, 0));
  const g = mergeGeos([lg, ball]); g.applyMatrix4(M4(-0.2, BY + 3.9, 0));
  return g;
}
function drapeGeo() {
  const r = rng(7), pos = [], aP = [], aL = [], idx = [];
  const add = (x, y, z, w, len, yaw, segs = 22) => {
    const ph = r(), base = pos.length / 3, ax = Math.cos(yaw), az = Math.sin(yaw);
    for (let i = 0; i <= segs; i++) { const v = i / segs, wv = w * (1 - 0.35 * v); for (const u of [-0.5, 0, 0.5]) { pos.push(x + ax * u * wv, y - v * len, z + az * u * wv); aP.push(u, v, ph); aL.push(len); } }
    for (let i = 0; i < segs; i++) { const a = base + i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  };
  for (let n = 0; n < 20; n++) {
    const x = lerp(-3.8, 4.0, (n + r()) / 20), z = (r() - 0.5) * 2.0;
    const len = (3.0 + 6.5 * Math.pow(Math.sin(Math.PI * (x + 3.8) / 7.8), 0.8)) * (0.6 + 0.6 * r());
    add(x, BY - 1.6, z, 0.7 + 1.1 * r(), len + 0.6, r() * Math.PI);
  }
  for (let n = 0; n < 5; n++) add(8.2 + r() * 0.9, BY - 1.0, (r() - 0.5) * 1.2, 0.5 + 0.5 * r(), 2.5 + 3 * r(), r() * Math.PI);
  for (let n = 0; n < 4; n++) add(-7.0, BY - 4.9, 0.1, 0.24, 1.3 + 0.6 * r(), r() * Math.PI, 8);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 3)); g.setAttribute('aLen', new THREE.Float32BufferAttribute(aL, 1)); g.setIndex(idx);
  return g;
}
const KNOBS = [0.34, 0.58, 0.80];
function knobAmt(t) { let k = 0; for (const c of KNOBS) { const w = 0.0075; k += Math.exp(-(((t - c - 0.007) / w) ** 2)) + 0.8 * Math.exp(-(((t - c + 0.008) / w) ** 2)); } return Math.min(k, 1.2); }
function legR(t) {
  let r = 0.105 + 0.50 * Math.exp(-t * 7.5) + 0.105 * knobAmt(t);
  const f = smooth(0.955, 0.99, t); r += 0.17 * f - 0.02 * smooth(0.93, 0.955, t) * (1 - f);
  if (t > 0.996) r *= Math.sqrt(Math.max(0, (1 - t) / 0.004));
  return r;
}
function legGeo(rings, radial) {
  const pos = [], aT = [], aR = [], aDR = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, e = 0.001, dr = (legR(Math.min(t + e, 1)) - legR(Math.max(t - e, 0))) / (2 * e) / HIPY;
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(c, s, 0); aT.push(t); aR.push(legR(t) * (1 + 0.22 * c * Math.min(knobAmt(t), 1))); aDR.push(clamp(dr, -3, 3));
    }
  }
  const w = radial + 1;
  for (let i = 0; i < rings; i++) for (let j = 0; j < radial; j++) { const a = i * w + j, b = a + w; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1)); g.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 1)); g.setAttribute('aDR', new THREE.Float32BufferAttribute(aDR, 1)); g.setIndex(idx);
  return g;
}

const group = new THREE.Group();
group.name = options.name ?? 'DALI lead elephant';
scene.add(group);

const position = new V3();
const elephantUniforms = {
  ...uniforms,
  uElPos: { value: position },
  uElRot: { value: new V2(1, 0) },
  uElScale: { value: scale },
  uElPhase: { value: phase }
};

function mesh(geometry, material) {
  const object = new THREE.Mesh(geometry, material);
  // World placement and rig deformation are applied in the vertex shaders.
  object.frustumCulled = false;
  group.add(object);
  return object;
}

function surface(geometry, kind, settings = {}) {
  const { trunk = false, ears = false, side = THREE.FrontSide, lift = 0 } = settings;
  return mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { ...elephantUniforms, ...(trunk ? TR : {}), uLift: { value: lift }, uColor: { value: new THREE.Color(0xffffff) } },
    defines: { KIND: kind, EL: 1, ...(trunk ? { TRUNK: 1 } : {}), ...(ears ? { EARS: 1 } : {}) },
    vertexShader: SURF_V,
    fragmentShader: SURF_F,
    side
  }));
}

// The rig deforms geometry in the shader, so every elephant can share the static vertex buffers.
let shapes = geometryByEngine.get(THREE);
if (!shapes) {
  const tusk = sign => tubeGeo([
    new V3(9.1, BY - 0.7, 0.55 * sign), new V3(9.9, BY - 1.7, 0.95 * sign),
    new V3(11.1, BY - 1.95, 1.1 * sign), new V3(12.3, BY - 1.4, 1.15 * sign)
  ], u => lerp(0.17, 0.02, Math.pow(u, 0.8)), 10, 28);
  const tail = tubeGeo([
    new V3(-6.3, BY + 0.5, 0), new V3(-6.9, BY - 1.0, 0),
    new V3(-7.1, BY - 3.0, 0), new V3(-7.0, BY - 5.0, 0.1)
  ], u => lerp(0.15, 0.06, u), 8, 24, u => u * u * 0.5);
  shapes = {
    bodies: new Map(), ears: [earGeo(1), earGeo(-1)], tusks: [tusk(1), tusk(-1)], tail,
    legs: legGeo(160, 12), obelisk: obeliskGeo(), drape: drapeGeo(),
    contact: new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  };
  geometryByEngine.set(THREE, shapes);
}
const cell = options.cell ?? 0.09;
let body = shapes.bodies.get(cell);
if (!body) {
  const { geo, sdf, grad } = buildBody(cell);
  body = { geo, blanket: blanketGeo(sdf, grad) };
  shapes.bodies.set(cell, body);
}
surface(body.geo, 0, { trunk: true });
for (const ear of shapes.ears) surface(ear, 0, { trunk: true, ears: true, side: THREE.DoubleSide });
for (const tusk of shapes.tusks) surface(tusk, 1, { trunk: true });
surface(shapes.tail, 0);
surface(body.blanket, 3, { side: THREE.DoubleSide });
if (options.obelisk !== false) surface(shapes.obelisk, 2);
mesh(shapes.drape, new THREE.ShaderMaterial({
  uniforms: elephantUniforms,
  vertexShader: DRAPE_V,
  fragmentShader: DRAPE_F,
  side: THREE.DoubleSide
}));

const contactMaterial = new THREE.ShaderMaterial({
  uniforms: { uOpacity: { value: 0.0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform float uOpacity;
    void main(){
      float radius=length(vUv*2.-1.);
      float alpha=pow(max(1.-radius*radius,0.),2.2)*uOpacity;
      gl_FragColor=vec4(.019,.024,.041,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -2
});

function createShadow() {
  if (options.shadows === false) return null;
  const shadow = new THREE.Mesh(shapes.contact, contactMaterial.clone());
  shadow.name = 'Elephant ground shadow';
  group.add(shadow);
  return shadow;
}

const bodyShadow = createShadow();
const uFwd = { value: new V3(1, 0, 0) };
const legs = [
  [5, 1.5, 0.75, 1], [5, -1.5, 0.25, 1],
  [-5, 1.5, 0.50, -1], [-5, -1.5, 0.00, -1]
].map(([hx, hz, offset, direction]) => {
  const uH = { value: new V3() };
  const uF = { value: new V3() };
  const uBend = { value: 0.5 };
  const shadow = createShadow();
  mesh(shapes.legs, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uH, uF, uBend, uFwd, uElScale: elephantUniforms.uElScale },
    vertexShader: LEG_V,
    fragmentShader: LEG_F
  }));
  return { hx, hz, offset, direction, uH, uF, uBend, position: uF.value, lift: 0, planted: false, shadow };
});

const halfSwing = speed * gaitPeriod * DUTY / 2;

function update(t, { x = t * speed, z = 0, heading = 0, groundY = 0, pixelAngle = 0.001 } = {}) {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  const cycle = t / gaitPeriod + phase;
  const bob = 0.10 * scale * Math.sin(cycle * Math.PI * 4);
  position.set(x, groundY + bob, z);
  uFwd.value.set(c, 0, s);
  elephantUniforms.uElRot.value.set(c, s);
  uniforms.uTime.value = t;
  uniforms.uPix.value = pixelAngle;
  if (trumpet||acting) setTrunk(trumpet?t-trumpetOffset:-10,cycle);

  for (const leg of legs) {
    const u = (cycle + leg.offset) - Math.floor(cycle + leg.offset);
    const planted = u < DUTY;
    const q = planted ? 0 : (u - DUTY) / (1 - DUTY);
    const swing = Math.sin(Math.PI * q);
    const stepX = planted ? halfSwing - speed * gaitPeriod * u : lerp(-halfSwing, halfSwing, S5(q));
    const hipX = leg.hx * scale;
    const hipZ = leg.hz * scale;
    const footX = hipX + stepX;
    const footZ = hipZ * 1.12;
    leg.lift = LIFT * scale * Math.pow(swing, 1.3);
    leg.planted = planted;
    leg.uH.value.set(x + c * hipX - s * hipZ, groundY + HIPY * scale + bob, z + s * hipX + c * hipZ);
    leg.uF.value.set(x + c * footX - s * footZ, groundY + leg.lift, z + s * footX + c * footZ);
    leg.uBend.value = leg.direction * scale * (0.5 + 2.5 * Math.pow(swing, 1.2));
    if (leg.shadow) {
      leg.shadow.position.set(leg.position.x, groundY + 0.003, leg.position.z);
      leg.shadow.scale.set(scale * 2.03 + leg.lift * 0.44, 1, scale * 1.80 + leg.lift * 0.40);
      leg.shadow.material.uniforms.uOpacity.value = 0.72 - 0.50 * swing;
    }
  }
  if (bodyShadow) {
    const projectedLength = Math.min(116 * scale, BY * scale / Math.max(sunDir.y, 0.12));
    bodyShadow.position.set(x - sunDir.x * projectedLength, groundY + 0.002, z - sunDir.z * projectedLength);
    bodyShadow.rotation.y = -heading;
    const spread = Math.max(0.4, projectedLength * 0.075);
    bodyShadow.scale.set(scale * 18.4 + spread, 1, scale * 7.2 + spread);
    bodyShadow.material.uniforms.uOpacity.value = 0.20;
  }
  return position;
}

update(0);
return { group, position, feet: legs, update, scale, gaitPeriod };
  }

  return { height: HEIGHT_WITH_OBELISK, naturalHeight: HEIGHT_WITHOUT_OBELISK, create };
})();
