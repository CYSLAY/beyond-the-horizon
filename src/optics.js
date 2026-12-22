// All distances in the lens are expressed in Schwarzschild radii.
// Build the ray tables once. u=b/r follows u'' = 3u²/(2b) - u in the orbital plane.
// Cubic spacing samples densely around the unstable circular photon orbit.
function rayTables(T) {
  const width=1536, height=512, critical=Math.sqrt(27)/2;
  const path=new Float32Array(width*height), deflection=new Float32Array(width);
  const step=11/(height-1), h=step/2;
  for (let x=0;x<width;x++){
    const s=x/(width-1)*2-1, k=1+(s<0?1:8)*s**3;
    const ib=k/critical, c=1.5*ib;
    let u=0, v=1, done=false;
    deflection[x]=11;
    for(let y=1;y<height;y++){
      for(let sub=0;sub<2 && !done;sub++){
        const m=u+h*.5*v, a=u*(c*u-1), b=m*(c*m-1);
        const n=m+.25*h*h*a, d=n*(c*n-1);
        const q=u+h*v+.5*h*h*b, e=q*(c*q-1);
        const last=u;
        u+=h*(v+h/6*(a+b+d));
        v+=h/6*(a+2*b+2*d+e);
        if(u<0){deflection[x]=step*(y-1)+h*(sub+last/(last-u));u=0;done=true}
        if(u*ib>=1){u=1/ib; done=true}
      }
      path[y*width+x]=u;
    }
  }
  // Incomplete flight from infinity to the observer. x = 1 - t² regularises grazing rays.
  const w=384, rows=192, phases=new Float32Array(w*rows);
  for(let ix=0;ix<w;ix++){
    const sn=Math.sin(ix/(w-1)*Math.PI/2);
    for(let y=0;y<rows;y++){
      let u=.50*y/(rows-1), total=0;
      for(let i=0;i<40;i++){
        let t=(i+.5)/40,x=1-t*t;
        total+=2*t*sn/Math.sqrt(1-u-sn*sn*x*x*(1-u*x));
      }
      phases[y*w+ix]=total/40;
    }
  }
  function lut(data,w,h){
    const tex=new T.DataTexture(data,w,h,T.RedFormat,T.FloatType);
    // Manual interpolation in shader also works on implementations without float-linear.
    tex.needsUpdate=true; return tex;
  }
  return {path:lut(path,width,height),end:lut(deflection,width,1),phase:lut(phases,w,rows)};
}

function noiseAtlas(T) {
  let seed=975315;
  const rnd=()=>{seed=Math.imul(seed,1664525)+1013904223>>>0;return seed>>>24};
  const p=new Uint8Array(512*512*4);
  for(let i=0;i<p.length;i++)p[i]=rnd();
  const tex=new T.DataTexture(p,512,512);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter; tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true; return tex;
}
const screenVS=`
varying vec2 v;
void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`;
function quad(T,frag, uniforms){
  const q=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false, uniforms:Object.fromEntries(Object.entries(uniforms).map(([k,value])=>[k,{value}])),
    vertexShader:screenVS,fragmentShader:'varying vec2 v;\n'+frag
  }));
  q.frustumCulled=false;
  return q;
}
const galaxyGLSL=`
uniform sampler2D grains;
const float PI=3.14159265359;
float n3(vec3 p){
  vec3 ip=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 uv=ip.xy+vec2(37.,113.)*ip.z+f.xy+.5;
  return mix(textureLod(grains,uv/512.,0.).r,textureLod(grains,(uv+vec2(37.,113.))/512.,0.).r,f.z);
}
float cloud(vec3 p){
  float s=0.,a=.5;
  for(int i=0;i<8;i++){
    s+=a*n3(p);
    p=mat3(.0,.8,.6,-.8,.36,-.48,-.6,-.48,.64)*p*2.08+21.6;a*=.542;
  }
  return s;
}
vec3 stars(vec2 uv,float size,float key,float strength,float sigma,float spikes) {
  vec2 p=uv*vec2(2.,1.)*size;
  vec4 r=textureLod(grains,(floor(p)+.5+vec2(76.,23.)*key)/512.,0.);
  vec4 m=textureLod(grains,(floor(p)*vec2(7.,13.)+.5+vec2(167.,237.)*key)/512.,0.);
  vec2 d=(fract(p)-.5-(r.xy-.5)*.88)*2048./size;
  float scale=sigma*(.75+.7*m.y);
  float s=dot(d,d)/(scale*scale);
  vec3 tint=mix(vec3(.43,.68,1.),vec3(1.),smoothstep(.0,.75,r.z));
  tint=mix(tint,vec3(1.,.62,.36),smoothstep(.74,1.,r.z));
  float mag=pow(r.w,7.)*(.14+.86*m.w);
  float light=exp(-s*1.25)+.065*exp(-sqrt(s)*.58);
  if(spikes>0.)light+=spikes*(.096*exp(-sqrt(s)*.23-abs(d.x*d.y)*.14)+.012*exp(-sqrt(s)*.11));
  return tint*strength*mag*light;
}
void main(){
  float lon=(v.x-.5)*6.2831853,lat=(v.y-.5)*PI;
  vec3 p=vec3(sin(lon)*cos(lat),sin(lat),-cos(lon)*cos(lat));
  float film=dot(p,normalize(vec3(-.59,.88,.32)));
  vec3 t=p*vec3(3.4,5.6,3.7);
  float a=cloud(t+9.7),b=cloud(t*2.5+a*2.78),c=cloud(t*6.7+b*1.3);
  float f=abs(film+.24*(a-.53)+.11*(b-.52));
  float density=exp(-f*5.)*(.16+.84*smoothstep(.32,.71,a*.5+b*.5));
  float gas=pow(max(.001,.47*b+.53*c),4.);
  float dark=1.-.94*smoothstep(.48,.71,b*.4+c*.3+a*.3);
  float milky=density*(.68*dark+.25)*gas;
  vec3 base=vec3(.0013,.0023,.0045);
  vec3 col=base+mix(vec3(.095,.18,.34),vec3(.28,.235,.245),smoothstep(.38,.73,a))*milky*2.1;
  col+=vec3(.032,.059,.102)*density*max(0.,b-.33)*dark;
  col+=vec3(.007,.011,.023)*max(0.,a-.35)*(.6+b);
  // Secondary, finer veil of interstellar dust and dark extinction knots.
  float wisp=cloud(t*18.+c*3.35);
  float ridge=abs(p.y*.72+p.x*.39-.29*p.z+.15*(a-.5)+.16*(b-.5));
  float dust=exp(-ridge*10.)*pow(max(0.,.32*b+.46*c+.22*wisp),4.5);
  float veil=(.5+1.4*wisp)*(.38+.62*dark);
  col+=dust*mix(vec3(.13,.23,.42),vec3(.47,.33,.25),smoothstep(.34,.74,b))*veil;
  float intensity=.15+.71*density;
  vec3 field=stars(v,468.,1.,.21,.47,0.)+stars(v,210.,3.,1.05,.56,0.)
     +stars(v,77.,4.,2.35,.74,.32)+stars(v,20.,7.,4.6,1.04,1.);
  col+=field*intensity*smoothstep(.0,.22,cos(lat));
  // Store HDR-ish range with a cubic transfer curve to preserve dark dust lanes.
  gl_FragColor=vec4(pow(col/8.,vec3(1./3.)),1.);
}`;

const lensGLSL=`
uniform mat3 axes;
uniform vec2 frame;
uniform float clock,dist,rs;
uniform vec3 radial,normal,discRight,discBack;
uniform sampler2D galaxy,grains,beamTable,endTable,phaseTable;
const float PI=3.14159265359, CRIT=2.59807621135;
float look(sampler2D tex,vec2 coord){
  vec2 size=vec2(textureSize(tex,0)), idx=clamp(coord,0.,1.)*(size-1.);
  ivec2 i=ivec2(idx),j=min(i+ivec2(1),ivec2(size)-1);
  vec2 f=fract(idx);
  return mix(mix(texelFetch(tex,i,0).r,texelFetch(tex,ivec2(j.x,i.y),0).r,f.x),
       mix(texelFetch(tex,ivec2(i.x,j.y),0).r,texelFetch(tex,j,0).r,f.x),f.y);
}
float lookupEnd(float x){
  float idx=clamp(x,0.,1.)*1535.;
  int i=int(idx);
  return mix(texelFetch(endTable,ivec2(i,0),0).r,texelFetch(endTable,ivec2(min(i+1,1535),0),0).r,fract(idx));
}
vec4 noise4(vec2 p,float period){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  i.x=mod(i.x,period);
  if(i.x>period-1.5) return mix(textureLod(grains,(i+vec2(.5,f.y+.5))/512.,0.),textureLod(grains,vec2(.5,i.y+f.y+.5)/512.,0.),f.x);
  return textureLod(grains,(i+f+.5)/512.,0.);
}
vec3 backdrop(vec3 dir,float lod){
  vec2 uv=vec2(atan(dir.x,-dir.z)*.159154943,asin(clamp(dir.y,-1.,1.))*.318309886)+.5;
  vec3 c=textureLod(galaxy,uv,lod).rgb;return 8.*c*c*c;
}
// Local shear, short-lived wisps and several octaves of filamentary emission.
vec4 disc(float r,vec3 axis,float order,float res,float lz){
  vec2 q=vec2(dot(axis,discRight),dot(axis,discBack));
  float x=log(r*.33333),a=atan(q.y,q.x)*.159154943;
  float lane=pow(3./r,1.45);
  float spin=clock*.007+sin(x*1.9+clock*.14)*.031*lane;
  float twist=clock*.002+sin(x*2.+clock*.2)*.035*lane;
  // Integer periods keep the texture continuous at the azimuth seam.
  float angle=a-.143*x+spin;
  vec2 polar=vec2(angle,x);
  vec4 n=noise4(vec2(polar.x*16.,x*11.),16.);
  vec4 m=noise4(vec2((a+twist)*32.,x*39.+n.x*1.2),32.);
  vec4 billow=noise4(vec2((a+spin*.46)*128.,x*66.+n.x),128.);
  float warp=(n.y-.5)*.034+(m.x-.5)*.009+(billow.b-.5)*.022;
  warp+=(noise4(vec2((a+spin*.92)*512.,x*157.+billow.x),512.).y-.5)*.006;
  vec4 g=noise4(vec2(angle*64.,(x+warp)*99.),64.);
  vec4 f=noise4(vec2((a+twist*.62)*128.,(x+warp*.55)*226.),128.);
  vec4 s=noise4(vec2(angle*512.,(x+warp*.35)*449.),512.);
  m=mix(m,vec4(.5),smoothstep(.023,.085,res));
  g=mix(g,vec4(.5),smoothstep(.009,.040,res));
  f=mix(f,vec4(.5),smoothstep(.004,.018,res));
  s=mix(s,vec4(.5),smoothstep(.002,.011,res));
  float turb=.28*n.z+.26*m.g+.22*g.b+.10*f.x+.08*s.b+.06*f.y;
  turb=mix(turb,.52,order*.17);
  float streak=smoothstep(.40,.79,g.x*.44+f.z*.33+m.w*.23);
  float lanes=.078*sin(42.*x+warp*113.+n.z)+.087*sin(143.*x+g.a*2.+billow.a*1.7);
  lanes*=1.-smoothstep(.012,.067,res);
  float peak=exp(-pow(abs(x-.112)*19.,1.4));
  float inner=smoothstep(2.42,3.32,r+warp*3.1);
  float fall=pow(3.12/r,4.7)*(1.-smoothstep(5.45,9.35,r));
  float facing=abs(dot(radial,normal));
  float limb=1.-smoothstep(.04,.6,facing);
  float nearFace=smoothstep(-.27,.52,dot(axis,radial));
  // The tail of the disk has much lower optical depth. A foreground
  // crossing near the camera should not hide the underside of the shadow.
  float span=length(radial*dist-axis*r);
  float window=1.-limb*nearFace*smoothstep(3.75,6.5,r)*.992;
  window*=1.-.82*nearFace*limb*(1.-smoothstep(.36,2.,span));
  float thick=limb*(1.-smoothstep(.3,.95,abs(dot(axis,radial))))*.65+nearFace*.35;
  fall*=mix(.41,2.7,thick);
  fall*=mix(1.,.10,smoothstep(4.35,8.,r)*nearFace*limb);
  fall*=window;
  // Project the gas velocity onto the photon orbit. The projected angular
  // momentum remains signed when the ray loops behind the hole.
  float beam=clamp(lz*sqrt(1.-1./r)/r,-1.,1.);
  float shift=1./(1.-.265*beam*sqrt(3./r));
  float orbitAngle=a+spin;
  // Fine plasma texture is resolved on the near face, with a different shear
  // scale than the broad radial lanes. Each octave wraps once in azimuth.
  vec2 flow=vec2(orbitAngle*512.,x*459.+warp*198.);
  vec4 fine=textureLod(grains,(flow+vec2(11.,g.y*6.3))/512.,clamp(log2(max(.005,res)*184.),0.,4.));
  vec4 high=textureLod(grains,(flow*3.+fine.yz*2.6)/512.,clamp(log2(max(.002,res)*410.),0.,5.));
  float body=exp2(6.3*(turb-.523)+lanes*1.8)*(.54+streak*1.54);
  float filaments=.55*(fine.x-.5)+.35*(high.y-.5)+.21*(fine.z-.5);
  vec4 curls=noise4(vec2((a+twist)*256.+2.1*billow.a,110.*x+warp*26.),256.);
  vec4 smoke=noise4(vec2((a+.78*spin)*512.+4.9*curls.g,x*337.+2.2*curls.a),512.);
  float breaks=mix(1.,.18,1.-smoothstep(.10,.39,mix(billow.g,curls.b,.53)));
  float convection=filaments*3.2+(curls.r-.5)*1.36+(smoke.r-.5)*1.09+(billow.b-.5)*.7;
  body*=mix(1.,exp2(convection)*breaks,1.-smoothstep(.01,.038,res));
  float lum=inner*fall*(body+.25*peak+.084)*pow(shift,3.35);
  // Compress the brightest filaments before sensor bloom.
  lum=lum/(1.+.108*lum);
  float heat=smoothstep(.01,2.3,lum*1.43+peak*.38+.082*shift);
  vec3 tint=mix(vec3(1.,.316,.119),vec3(1.,.60,.29),sqrt(heat));
  tint=mix(tint,vec3(1.,.855,.63),heat*heat);
  float attenuation=order<.5?.96:(order<1.5?.32:.032);
  attenuation=mix(attenuation,.52,1.-smoothstep(.001,.03,facing));
  // The razor-thin component has subpixel coverage edge-on. The finite
  // height term continues to emit across the equatorial plane.
  float coverage=mix(1.,smoothstep(.00008,.0048,facing),nearFace);
  float alpha=inner*window*(1.-smoothstep(5.,9.12,r))*(.72+.26*min(1.,body));
  return vec4(tint*lum*(1.19*attenuation),alpha)*coverage;
}
float hitRadius(float phi,float idx,float phase,float sense,float b){
  float u=look(beamTable,vec2(idx,(phase+phi*sense)/11.));
  if(sense<0.&&phi>phase)return 1000.;
  return b/max(u,1.e-6);
}
void main(){
  vec3 ray=normalize(axes*vec3((v-.5)*frame,-1.));
  float cs=clamp(-dot(ray,radial),-1.,1.);
  vec3 tang=ray+cs*radial;
  float sn=max(length(tang),.000001);
  tang/=sn;
  float b=sn*dist*inversesqrt(1.-1./dist), k=CRIT/b;
  float idx=.5+.5*sign(k-1.)*pow(abs(k-1.)*(k>1.?.125:1.),.33333333);
  float phase=look(phaseTable,vec2(atan(sn,abs(cs))*.636619772,1./(dist*.50)));
  float sense=cs>=0.?1.:-1.;
  float exitAngle=sense>0.?lookupEnd(idx)-phase:phase;
  vec3 outRay=cos(exitAngle)*radial+sin(exitAngle)*tang;
  float edge=b/CRIT-1.;
  float aa=clamp(fwidth(edge),.00003,.035);
  vec3 col=vec3(0.);
  if(cs<0.||b>CRIT){
    float blur=cs<0.?0.:clamp(-log2(abs(edge)+.001)-2.8,0.,3.);
    float arc=cs>0.?smoothstep(.0,.41,abs(sin(exitAngle))/sn):1.;
    col=backdrop(outRay,blur)*mix(1.,.38,blur/3.)*(.5+.5*arc);
    col*=.48+.52*smoothstep(0.,.46,abs(edge));
  }
  float ny=dot(radial,normal),ty=dot(tang,normal);
  float first=mod(atan(-ny,ty)+PI,PI);
  float lz=dot(normal,cross(tang,radial))*b;
  float occ=(cs>0.&&b<CRIT)?max(.03,dist-1.45):500.;
  float trans=1.;
  // Direct image and the far-side image seen as light curls around the shadow.
  for(int i=2;i>=0;i--){
    float order=float(i), phi=first+order*PI;
    float r=hitRadius(phi,idx,phase,sense,b);
    vec3 axis=cos(phi)*radial+sin(phi)*tang;
    vec2 dr=vec2(dFdx(r),dFdy(r));
    float footprint=length(dr);
    float res=clamp(footprint/max(2.54,r),.00001,.18);
    if(r<2.32||r>9.4)continue;
    float separation=length(radial*dist-axis*r);
    // Where lensing compresses many filaments into a single pixel, integrate
    // on either side of its radial center to avoid dotted, shimmering arcs.
    float drSample=min(.072*r,.288675*footprint)*smoothstep(.002,.009,res);
    vec4 layer=disc(r-drSample,axis,order,res,lz);
    if(drSample>0.)layer=.5*(layer+disc(r+drSample,axis,order,res,lz));
    layer*=smoothstep(.035,.78,separation);
    layer.rgb*=mix(.68,1.,smoothstep(4.25,8.35,dist));
    col=col*(1.-layer.a)+layer.rgb;
    if(i==0){
      if(r<5.65&&layer.a>.4)occ=min(occ,separation);
      if(phi<1.57)trans=1.-layer.a;
    }
  }
  // The shadow itself emits nothing. Only a fine, exterior caustic is left
  // unresolved by the three traced images of the luminous gas.
  float capture=cs>0.?1.-smoothstep(-aa*.45,aa*.6,edge):0.;
  if(cs>0.){
    float shift=1.+.58*clamp(lz/CRIT,-1.,1.);
    float outer=max(0.,edge);
    float pixel=max(aa,.00001);
    float caustic=.046*exp(-outer/(.0018+pixel*.55))/(1.+pixel*74.)+.008*exp(-outer*48.);
    col+=vec3(.84,.31,.095)*.011*exp(-outer*11.)*(1.-capture)*trans*shift;
    col+=vec3(1.,.58,.25)*caustic*trans*shift*shift*(1.-capture);
  }
  // Integrate tenuous incandescent gas above and below the disk plane.
  // This finite scale height keeps the edge visible at zero inclination.
  float closest=cs*dist;
  float start=max(0.,closest-8.5);
  float h0=ny*dist,dh=dot(ray,normal);
  float across=sn*dist;
  if(abs(dh)<.28&&abs(h0+dh*closest)<.98+9.*abs(dh)&&across<9.7&&closest>-9.){
    float farZ=max(.0,closest);
    float stepZ=(farZ-start)/24.;
    vec3 haze=vec3(0.);
    if(stepZ>0.)for(int i=0;i<24;i++){
      float z=start+stepZ*(float(i)+.5);
      float rr=sqrt(across*across+(z-closest)*(z-closest));
      float h=abs(h0+z*dh)/(.026+.005*rr);
      if(h>6.||rr<2.5)continue;
      vec3 point=radial*dist+z*ray;
      float a=dot(point,discRight);
      float hot=exp(-abs(rr-3.45)*.78)*(1.-smoothstep(6.,9.,rr))*smoothstep(2.5,3.45,rr);
      float gas=exp(-h*1.35)+.086*exp(-h*.5);
      vec2 n=textureLod(grains,vec2(rr*44.,a*2.-clock*.28)/512.,0.).xy;
      haze+=vec3(1.,.42,.136)*hot*gas*(.82-.065*a)*(.79+.21*n.x+.11*n.y);
    }
    col+=haze*stepZ*.32*(1.-smoothstep(.065,.28,abs(dh)));
  }
  // Keep the central shadow optically black except for foreground emission.
  float mask=cs<0.?1.:smoothstep(-.125,.078,edge);
  gl_FragColor=vec4(col,mask);
  float vz=rs*occ*dot(ray,-axes[2]);
  gl_FragDepth=clamp(400./399.99*(1.-.01/max(.01,vz)),0.,1.);
}`;
function createCosmos(T, renderer, camera, normal,rs){
  const tables=rayTables(T),noise=noiseAtlas(T);
  const sky=new T.WebGLRenderTarget(4096,2048,{depthBuffer:false,wrapS:T.RepeatWrapping,
    minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true});
  const bake=quad(T,galaxyGLSL,{grains:noise});
  function regenerate(){
    renderer.setRenderTarget(sky);renderer.render(bake,camera);renderer.setRenderTarget(null);
  }
  regenerate();
  const right=new T.Vector3(normal.y,-normal.x,0).normalize();
  const q=quad(T,lensGLSL,{rs,axes:new T.Matrix3(),frame:new T.Vector2(),clock:0,radial:new T.Vector3(),normal,
    discRight:right,discBack:right.clone().cross(normal),dist:11.2,galaxy:sky.texture,grains:noise,
    beamTable:tables.path,endTable:tables.end,phaseTable:tables.phase});
  q.material.depthTest=q.material.depthWrite=true;
  const u=q.material.uniforms;
  function update(position,elapsed){
    u.clock.value=elapsed;
    u.dist.value=position.length()/rs;u.radial.value.copy(position).normalize();
    u.axes.value.setFromMatrix4(camera.matrixWorld);
    const h=2*Math.tan(camera.fov*Math.PI/360);
    u.frame.value.set(h*camera.aspect,h);
  }
  return {q,update,regenerate,noise};
}
