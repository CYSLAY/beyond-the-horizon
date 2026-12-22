// Local, deterministic worlds. Radii, relief and ray tests use body units.
const createPlanet = (() => {
  let weather, impacts;
  function randStream(seed) {
    return () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  }
  function map(T, data, width, height, mips) {
    const t = new T.DataTexture(data,width,height,T.RGBAFormat);
    t.magFilter = T.LinearFilter;
    t.minFilter = mips ? T.LinearMipmapLinearFilter : T.LinearFilter;
    t.wrapS = T.RepeatWrapping;
    t.wrapT = mips ? T.ClampToEdgeWrapping : T.RepeatWrapping;
    t.generateMipmaps = mips;
    t.needsUpdate = true;
    return t;
  }
  // Two adjacent slices in one bilinearly filtered lookup. No seams at the poles.
  function weatherMap(T) {
    const rng = randStream(142457), a = new Uint8Array(256*256*4);
    for(let i=0; i<a.length; i+=4) a[i]=rng()*256;
    for(let y=0; y<256; y++) for(let x=0; x<256; x++)
      a[(y*256+x)*4+1] = a[(((y+17)&255)*256+((x+37)&255))*4];
    return map(T,a,256,256,false);
  }
  // Bake impact bowls, central peaks, weathered rims & ejecta into tangent slopes,
  // albedo and occlusion. Small impacts are superposed on older larger basins.
  function impactMap(T) {
    const w=2048, h=w>>1, a=new Uint8ClampedArray(w*h*4), rng=randStream(74677);
    new Uint32Array(a.buffer).fill(0xff808080);
    const profile=new Float32Array(512*4);
    for (let j=0;j<512;j++) {
      const x=1.63*j/511, rim=Math.exp(-((x-.94)**2)*43), floor=Math.exp(-x*x*2.3);
      profile[j*4]=(.5*x+1.6*x*x*x)*floor - (x-.93)*4.5*rim;
      profile[j*4+1]=35*rim - 17*floor + 4*Math.exp(-((x-1.18)**2)*26);
      profile[j*4+2]=69*floor + 33*Math.exp(-((x-.68)**2)*36);
      profile[j*4+3]=-x*5*Math.exp(-x*x*37);
    }
    for(const [count,lo,hi] of [[10,48,100],[63,20,46],[530,7,20],[4300,2,7],[8400,.9,2.3]]) {
      for(let c=0;c<count;c++) {
        const r=lo+(hi-lo)*rng()**2;
        const lat=Math.asin(2*rng()-1);
        const y0=h*(.5+lat/Math.PI), x0=w*rng();
        const sy=r*(.94+rng()*.12), sx=r/Math.cos(lat);
        if(y0<sy*1.7 || y0>h-sy*1.7) continue;
        const weathering=.39+rng()*.61, peak=r>10?rng():0;
        const tilt=(rng()-.5)*.18;
        for(let y=Math.floor(y0-1.64*sy);y<=y0+1.64*sy;y++) {
          const v=(y-y0)/sy;
          for(let x=Math.floor(x0-1.64*sx);x<=x0+1.64*sx;x++) {
            const u=(x-x0)/sx+tilt*v, d=Math.sqrt(u*u+v*v);
            if (d>1.63) continue;
            const rough=rng()-.5;
            const p=Math.min(511,Math.max(0,(d*(313+rough*13))|0))*4;
            const i=(y*w+(x&(w-1)))*4;
            const f=weathering*(1+rough*.34), over=1-f*Math.min(1,(1.63-d)*1.85);
            const slope=(profile[p]+profile[p+3]*peak)*(136*f)/(d+.001);
            a[i]=128+(a[i]-128)*over-u*slope;
            a[i+1]=128+(a[i+1]-128)*over-v*slope;
            a[i+2]=128+(a[i+2]-128)*over+profile[p+1]*f;
            a[i+3]=255+(a[i+3]-255)*over-profile[p+2]*f;
          }
        }
      }
    }
    return map(T,new Uint8Array(a.buffer),w,h,true);
  }
  const vertexShader = `
    varying vec3 p, radial, axis, toEye;
    varying vec2 st;
    #ifdef ASTEROID
      attribute float cavity;
      varying float shade;
      varying vec3 surface;
    #endif
    void main() {
      p=position;
      #ifdef ASTEROID
        shade=cavity;
        surface=normalize(mat3(modelMatrix)*normal);
      #endif
      st=uv;
      float radius=length(modelMatrix[0].xyz);
      radial=mat3(modelMatrix)*position/radius;
      axis=modelMatrix[1].xyz/radius;
      vec4 mv=modelViewMatrix*vec4(position,1.);
      toEye=-mv.xyz*mat3(viewMatrix);
      gl_Position=projectionMatrix*mv;
    }`;
  const common = `
    uniform float t;
    uniform vec3 sun;
    uniform sampler2D field;
    varying vec3 p, radial, axis, toEye;
    varying vec2 st;
    const vec3 solar=vec3(1.26,1.055,.845);
    float sat(float x){return clamp(x,0.,1.);}
    float field3(vec3 x){
      vec3 i=floor(x), f=fract(x);
      f=f*f*(3.-2.*f);
      vec2 k=texture2D(field,(i.xy+i.z*vec2(37.,17.)+f.xy+.5)/256.).rg;
      return mix(k.x,k.y,f.z)*2.-1.;
    }
    const mat3 basis=mat3(.0,.8,.6, -.8,.36,-.48, -.6,-.48,.64);
    float cloud(vec3 q){
      float n=.548*field3(q);
      q=basis*q*2.09+7.36; n+=.275*field3(q);
      q=basis*q*2.13+3.87; n+=.148*field3(q);
      return n+.078*field3(basis*q*2.04+2.83);
    }
    vec3 perturb(vec3 n, float h) {
      vec3 a=dFdx(radial), b=dFdy(radial);
      vec3 r=cross(b,n), s=cross(n,a);
      float det=dot(a,r);
      return normalize(n - (dFdx(h)*r+dFdy(h)*s)*(sign(det)/max(1.e-13,abs(det))));
    }
    // A pressure vortex with elliptical streamlines in a tangent plane.
    vec3 gyre(vec3 q, vec3 center, vec3 east, float radius, float turns) {
      vec3 north=cross(center,east);
      vec2 v=vec2(dot(q,east),1.42*dot(q,north));
      float a=turns*exp(-dot(v,v)/(radius*radius))*smoothstep(.32,.78,dot(q,center));
      vec2 swirl=mat2(cos(a),sin(a),-sin(a),cos(a))*v-v;
      return q+east*swirl.x+north*(swirl.y/1.42);
    }
    vec3 skyRim(vec3 n, vec3 eye, vec3 tint, float amount){
      float sl=dot(n,sun);
      float rim=1.-sat(dot(n,eye));
      float day=smoothstep(-.21,.34,sl);
      float flare=.36+pow(sat(dot(-sun,eye)),5.);
      return tint*amount*(pow(rim,3.)*.17+pow(rim,9.)*.94)*
             (day*(.56+flare)+.026);
    }
    vec3 bounce(float nv){
      return vec3(.011,.017,.030)*(1.0-.42*sat(nv));
    }
  `;
  const rings = `
    // Integrate the narrow gaps over a pixel as the ring goes edge-on.
    float gap(float delta,float halfWidth,float footprint) {
      float w=max(footprint*.65,.002);
      return sat((halfWidth+w-abs(delta))/(2.*w))*min(1.,halfWidth/w*2.);
    }
    float belts(float r) {
      float fine=field3(vec3(2034.*r,4.5,0.));
      float med=field3(vec3(276.*r,5.0,3.1));
      float coarse=field3(vec3(41.*r,3.3,3.1));
      float footprint=fwidth(r);
      float optical=.65+coarse*.18*(1.-smoothstep(.012,.05,footprint))
          +med*.21*(1.-smoothstep(.003,.012,footprint))
          +.27*fine*(1.-smoothstep(.0006,.002,footprint));
      optical*=mix(.18,1.,smoothstep(1.30,1.46,r));
      optical*=mix(1.,.66,smoothstep(1.975,2.0,r));
      optical*=1.-.94*gap(r-1.90,.026,footprint);
      optical*=1.-.88*gap(r-2.093,.007,footprint);
      optical*=1.-.76*gap(r-1.57,.009,footprint);
      return sat(optical)*smoothstep(1.18,1.26,r)*(1.-smoothstep(2.19,2.23,r));
    }
  `;
  const moon = common + `
    uniform sampler2D crater;
    void main() {
      vec3 q=normalize(p), n=normalize(radial), eye=normalize(toEye);
      float nl=dot(n,sun), nv=dot(n,eye);
      vec3 T=normalize(cross(axis,n)+vec3(1e-6)), B=cross(n,T);
      vec4 hit=texture2D(crater,st);
      vec2 slopes=(hit.rg-.50196)*2.6;
      float old=cloud(q*3.4+1.6);
      float plains=cloud(q*12.6+old*.6);
      float hills=cloud(q*37.+plains*1.52);
      float dust=cloud(q*202.);
      float rock=field3(q*1091.);
      float fine=1.-smoothstep(.002,.024,length(fwidth(q)));
      float mare=smoothstep(-.40,.1,old+plains*.65+hills*.34);
      float relief=.0036*old+.0021*plains+.0013*hills+.00021*dust+.00002*rock;
      vec3 m=normalize(perturb(n,relief*(.46+mare*.46))+T*slopes.x+B*slopes.y);
      float gloss=sat(dot(m,eye));
      float incidence=dot(m,sun);
      float shade=.5*(incidence+sqrt(.0016+incidence*incidence))*smoothstep(-.094,.136,nl);
      vec3 stone=mix(vec3(.105,.091,.082),vec3(.286,.252,.23),mare);
      stone*=max(.24,(.98+.35*hills+(.34*dust+.085*rock)*fine+.20*plains)*(hit.b*2.));
      // Rough regolith, with a small opposition surge and lunar limb brightening.
      float diffuse=shade*(.50+.88/(gloss+shade+.31));
      vec3 col=stone*hit.a*(solar*diffuse+bounce(nv)*1.76);
      gl_FragColor=vec4(col,1.);
    }`;
  const ocean = common + `
    void main() {
      vec3 q=normalize(p), n=normalize(radial), eye=normalize(toEye);
      float nl=dot(n,sun), nv=sat(dot(n,eye));
      float span=length(fwidth(q));
      float fine=1.-smoothstep(.002,.019,span);
      float continents=cloud(q*3.14+4.2);
      float coasts=cloud(q*17.+continents*.7);
      float ridges=cloud(q*79.+coasts*2.3);
      float ice=cloud(q*414.);
      float height=continents+.31*coasts+.085*ridges+.024*ice;
      float land=smoothstep(.107,.158,height);
      float cap=smoothstep(.70,.87,abs(q.y)+.31*coasts+.13*ridges+.037*ice);
      float snow=smoothstep(.16,.30,height+.16*ridges+.06*ice);
      vec3 sea=mix(vec3(.008,.031,.066),vec3(.036,.135,.165),smoothstep(.012,.169,height));
      vec3 shore=mix(vec3(.061,.074,.092),vec3(.46,.58,.68),snow);
      vec3 ground=mix(mix(sea,shore,land),vec3(.62,.71,.78),cap);
      float mountain=max(land,cap);
      float relief=.00124*coasts+.00091*ridges+.00016*ice;
      vec3 m=normalize(mix(n,perturb(n,relief),mountain*(.47+.53*fine)));
      float light=max(dot(m,sun),0.)*smoothstep(-.075,.13,nl);
      vec3 h=normalize(eye+sun);
      float spec=(.54*pow(sat(dot(n,h)),530.)+.125*pow(sat(dot(n,h)),67.))*
                 (.83+(.42*ice+.23*ridges)*fine)*
                 smoothstep(-.015,.27,nl)*(1.-mountain);
      vec3 a=gyre(q,vec3(-.8,.36,.48),vec3(.5145,0.,.8575),.214,3.68);
      a=gyre(a,vec3(.6,-.48,.64),vec3(.7295,0.,-.6839),.244,-4.15);
      a=gyre(a,vec3(-.28,-.6,-.75),vec3(-.9368,0.,.3497),.26,-4.16);
      float advect=sin(a.y*11.1+t*.02)*.085+t*.0036;
      a.xz=mat2(cos(advect),sin(advect),-sin(advect),cos(advect))*a.xz;
      vec3 wind=a*vec3(4.1,5.6,4.1);
      float low=cloud(wind+vec3(11.,5.,2.));
      vec3 humidity=wind*3.4+low*2.64;
      float mid=cloud(humidity);
      float high=cloud(3.8*humidity+mid*1.58);
      float wisps=cloud(19.2*humidity+high*1.5);
      float cover=low+.58*mid+.22*high+(.11*high+.125*wisps)*fine;
      float vapor=smoothstep(-.130,.56,cover);
      vec3 cloudNormal=perturb(n,.00073*mid+.00033*high+.000084*wisps);
      float cloudLight=max(0.,mix(nl,dot(cloudNormal,sun),.54+.46*fine));
      float day=smoothstep(-.16,.24,nl);
      vec3 color=ground*(solar*light+bounce(nv))+solar*spec;
      vec3 white=vec3(.73,.82,.91)*(solar*(.10*day+.83*cloudLight*smoothstep(-.09,.07,nl))+bounce(nv));
      color=mix(color,white,vapor*.93);
      float depth=1.-nv;
      vec3 haze=vec3(.073,.28,.73);
      color+=haze*(.044+.20*depth*depth)*day;
      color+=skyRim(n,eye,vec3(.24,.64,1.48),1.);
      gl_FragColor=vec4(color,1.);
    }`;
  const giant = common + rings + `
    void main() {
      vec3 q=normalize(p), n=normalize(radial), eye=normalize(toEye);
      float nl=dot(n,sun), nv=sat(dot(n,eye));
      vec3 g=gyre(q,vec3(-.48,-.28,.832),vec3(.866,0.,.50),.16,-5.18);
      g=gyre(g,vec3(.6,.48,-.64),vec3(-.7295,0.,-.6839),.21,5.9);
      float plume=cloud(g*7.1);
      float jet=cloud(g*vec3(19.,33.,19.)+plume*2.4);
      float eddy=cloud(g*vec3(66.,160.,66.)+jet*3.+plume*3.);
      float curl=cloud(g*vec3(446.,780.,446.)+eddy*3.);
      float y=g.y+plume*.023+jet*.012+eddy*.0042+curl*.00086;
      float stripe=.46*field3(vec3(y*8.4,2.2,6.))+.27*field3(vec3(y*34.,1.,0.))
                   +.16*field3(vec3(y*112.,6.,1.))+.08*field3(vec3(y*346.,1.,2.));
      float fine=1.-smoothstep(.005,.031,length(fwidth(q)));
      float density=sat(.54+stripe+.16*jet+.144*eddy+(.035*eddy+.105*curl)*fine);
      vec3 ground=mix(vec3(.113,.058,.038),vec3(.47,.31,.19),smoothstep(.05,.64,density));
      ground=mix(ground,vec3(.77,.655,.502),smoothstep(.50,.99,density));
      float syn=dot(sun,axis);
      float dist=-dot(n,axis)/(syn+(syn<0.?-.0001:.0001));
      float crossing=length(n+dist*sun);
      float shade=belts(crossing)*smoothstep(.0,.28,dist);
      float diffuse=pow(sat(nl),.71)*(1.-.84*shade);
      vec3 color=ground*(solar*diffuse+bounce(nv));
      color+=skyRim(n,eye,vec3(.84,.50,.27),.62);
      gl_FragColor=vec4(color,1.);
    }`;
  const disk = common + rings + `
    void main() {
      float r=length(radial), tau=belts(r);
      float height=abs(dot(axis,sun));
      float d=length(radial-sun*min(dot(radial,sun),0.));
      float litRing=smoothstep(.97,1.034,d);
      float forward=pow(sat(dot(-sun,normalize(toEye))),5.);
      vec3 dust=mix(vec3(.24,.19,.14), vec3(.59,.48,.36),tau);
      vec3 color=dust*(vec3(.02,.025,.036)+solar*litRing*(.29+.64*height+.26*forward));
      gl_FragColor=vec4(color,tau*.92);
    }`;
  const limb = common + `
    uniform vec3 hue;
    uniform float thickness;
    void main() {
      vec3 eye=normalize(toEye), n=normalize(radial);
      vec3 contact=n-dot(n,eye)*eye;
      float h=(length(contact)*(1.+thickness)-1.)/thickness;
      float falloff=exp(-4.8*max(0.,h))*(1.-smoothstep(.4,1.,h));
      float nl=dot(normalize(contact),sun);
      float glow=smoothstep(-.22,.35,nl)*(.68+pow(sat(dot(-sun,eye)),6.));
      gl_FragColor=vec4(hue*(glow+.016)*falloff,1.);
    }`;
  // Sculpt the outline and larger impact basins into the mesh, so a close
  // flyby sees a changing horizon and the craters retain their depth.
  function asteroid(T) {
    const w=160,h=108, geo=new T.SphereGeometry(1,w,h);
    const pos=geo.attributes.position, rng=randStream(11727);
    const ao=new Float32Array(pos.count), point=new T.Vector3();
    const bowls=[];
    for(let i=0;i<53;i++){
      const z=2*rng()-1,theta=rng()*Math.PI*2,s=Math.sqrt(1-z*z);
      const size=i===0?.34:i<5?.19+.08*rng():.045+.105*rng();
      bowls.push([new T.Vector3(Math.cos(theta)*s,z,Math.sin(theta)*s),size]);
    }
    let maxR=0;
    for(let i=0;i<pos.count;i++){
      const {x,y,z}=point.fromBufferAttribute(pos,i);
      let r=.92+.085*Math.sin(x*4+y*2.3-z)*Math.sin(3*y-z*4+1)
        +.047*Math.cos(z*6+y*4.2-x*2)+.046*Math.sin(7*x+5*z)*Math.sin(6*y-2*x);
      let shade=1;
      for(const [axis,size] of bowls){
        const d2=(2-2*point.dot(axis))/(size*size);
        if(d2>1.96)continue;
        const d=Math.sqrt(Math.max(0,d2)), crater=Math.exp(-2.8*d2);
        r+=size*(.086*Math.exp(-39*(d-.94)**2)-.38*crater);
        shade*=1-.51*crater;
      }
      for(let f=11;f<110;f*=2.03){
        const ridge=Math.abs(Math.sin(f*(x*.81+z*.5-y*.29)+.8)
                         *Math.sin(f*(y+z*.53+x*.42)) * Math.cos(f*(z-x*.48)));
        r+=(.245-ridge)*.79/f;
        shade*=1.03-.25*ridge;
      }
      point.set(1.14*x,.78*y,.89*z).multiplyScalar(r);
      pos.setXYZ(i,point.x,point.y,point.z);
      maxR=Math.max(maxR,point.length());
      ao[i]=shade;
    }
    geo.scale(1/maxR,1/maxR,1/maxR);
    geo.computeVertexNormals();
    // Merge the normals of the vertices duplicated across the UV seam.
    const n=geo.attributes.normal,other=new T.Vector3();
    for(let y=1;y<h;y++){
      const i=y*(w+1);
      point.fromBufferAttribute(n,i).add(other.fromBufferAttribute(n,i+w)).normalize();
      for(const j of [i,i+w])n.setXYZ(j,point.x,point.y,point.z);
    }
    for(const i of [0,h*(w+1)]){
      point.set(0,0,0);
      for(let j=i;j<=i+w;j++)point.add(other.fromBufferAttribute(n,j));
      point.normalize();
      for(let j=i;j<=i+w;j++)n.setXYZ(j,point.x,point.y,point.z);
    }
    geo.setAttribute('cavity',new T.BufferAttribute(ao,1));
    return geo;
  }
  const rockFS=common+`
    uniform sampler2D crater;
    varying vec3 surface;
    varying float shade;
    void main(){
      vec3 n=normalize(surface), eye=normalize(toEye);
      float px=length(fwidth(p));
      vec4 hits=texture2D(crater,st);
      float strata=cloud(p*8.+2.3);
      float shale=cloud(p*32.+.22*strata);
      float fine=1.-smoothstep(.003,.029,px);
      float grit=field3(p*204.)*fine;
      float height=.013*strata+.0072*shale+.0012*grit+.014*(hits.b-.5);
      vec3 m=perturb(n,height);
      // The bright side of the broad accretion disc lights the ridges.
      vec3 key=normalize(sun+vec3(-1.45,.99,.46));
      float illumination=sat(dot(m,key)) * smoothstep(-.35,.20,dot(normalize(radial),key));
      float rim=pow(1.-sat(dot(m,eye)),3.);
      float sky=.11+.65*sat(dot(m,normalize(vec3(.82,.54,.21))));
      float mineral=clamp(.57+.53*strata+.31*shale+.20*grit,.11,1.);
      vec3 stone=mix(vec3(.09,.078,.066),vec3(.53,.508,.46),mineral);
      stone*=shade*hits.a*(.82+.4*hits.b);
      vec3 light=vec3(2.55,1.71,1.04)*illumination*(.85+.52*rim)
        +vec3(.068,.107,.182)*sky*(.70+rim)+vec3(.013,.018,.032);
      gl_FragColor=vec4(stone*light,1.);
    }`;
  return function createPlanet(THREE, kind) {
    const root = new THREE.Group(), pivot=new THREE.Group();
    root.add(pivot);
    pivot.rotation.set([.11,-.19,.40,.37][kind],0,[.29,.15,-.32,-.46][kind],'ZXY');
    const thickness=kind===0 ? .036 : .024;
    const uniforms={
      sun:{value:new THREE.Vector3(1,.3,-.4).normalize()},
      t:{value:0},
      field:{value: weather ||= weatherMap(THREE)},
      hue:{value:kind===0?new THREE.Vector3(.20,.57,1.34):new THREE.Vector3(.45,.236,.124)},
      thickness:{value:thickness}
    };
    if(kind===1||kind===3) uniforms.crater={value: impacts ||= impactMap(THREE)};
    const mesh = (geometry,fragmentShader,options={})=>{
      const material=new THREE.ShaderMaterial({
        vertexShader,fragmentShader,uniforms, ...options
      });
      const obj=new THREE.Mesh(geometry,material);
      pivot.add(obj);
      return obj;
    };
    const sphere=kind===3?asteroid(THREE):new THREE.SphereGeometry(1,160,104);
    const body=mesh(sphere,[ocean,moon,giant,rockFS][kind],kind===3?{defines:{ASTEROID:1}}:{});
    if(kind===0||kind===2) {
      const shell=mesh(sphere,limb,{ side:THREE.BackSide,transparent:true,
        depthWrite:false,blending:THREE.AdditiveBlending });
      shell.scale.setScalar(1+thickness);
      shell.renderOrder=2;
    }
    if(kind===2) {
      const ring=new THREE.RingGeometry(1.17,2.24,256);
      ring.rotateX(-Math.PI*.5);
      mesh(ring,disk,{side:THREE.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true});
    }
    const speed=[.014,.0045,.022,.034][kind];
    return { root, update(timeSeconds, lightDirectionVector3) {
      body.rotation.y=timeSeconds*speed;
      uniforms.t.value=timeSeconds;
      uniforms.sun.value.copy(lightDirectionVector3).normalize();
    }};
  };
})();
