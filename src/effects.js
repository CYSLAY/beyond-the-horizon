// Scene-linear, wide-radius diffusion. Each smaller level widens the scatter kernel.
function createPipeline(T, renderer, camera,noise) {
  const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float');
  const target=(depthBuffer=false)=>new T.WebGLRenderTarget(1,1,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,depthBuffer
  });
  const color=target(true);
  // The chase camera clears depth before drawing the hull. Its depth is an
  // exact silhouette even during sharp banks against bright accretion gas.
  color.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  const chain=Array.from({length:6},()=>target());
  const downs=chain.map((_,i)=>quad(T,`
    uniform sampler2D source;
    uniform vec2 px;
    void main(){
      vec2 p=px*.739;
      vec3 c=texture2D(source,v+p).rgb+texture2D(source,v-p).rgb+
      texture2D(source,v+vec2(-p.x,p.y)).rgb+texture2D(source,v+vec2(p.x,-p.y)).rgb;
      c+=texture2D(source,v).rgb*2.;
      c*=.16666667;
      ${i===0?'c=max(c-.048,vec3(0.));':''}
      gl_FragColor=vec4(c,1.);
    }`,{source:i?chain[i-1].texture:color.texture,px:new T.Vector2()}));
  const finish=quad(T,`
    uniform sampler2D source,hullDepth,b0,b1,b2,b3,b4,b5;
    uniform float boost,aspect,clock,exposure,blackout;
    uniform vec3 craft;
    vec3 spread(sampler2D t,vec2 uv) {
      vec2 px=.72/vec2(textureSize(t,0));
      return .25*(texture2D(t,uv+px).rgb+texture2D(t,uv-px).rgb+
       texture2D(t,uv+vec2(px.x,-px.y)).rgb+texture2D(t,uv-vec2(px.x,-px.y)).rgb);
    }
    float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
    uniform sampler2D grains;
    vec3 tunnel(vec2 p,float r,float force){
      float a=atan(p.y,p.x)*.15915494+.5;
      float z=1./(.105+r);
      float lane=a+.013*sin(z*1.73+clock*.93)+clock*.019;


      // Noise octave lengths wrap around the azimuth at integer turns.
      float warp=sin(a*12.56637+clock*.47-z*1.75)+.55*sin(a*31.41593+z*2.56-clock*.62);
      float path=lane+warp*.033;
      vec4 veil=textureLod(grains,vec2(a*1.+warp*.018,.048*z+.064*clock),0.);
      float f=textureLod(grains,vec2(path*512.,z*27.+clock*28.)/512.,0.).x;
      float foam=smoothstep(.2,.88,veil.r*.38+veil.b*.29+f*.33);
      float ring=.50+.5*cos(23.*z+warp*1.75+clock*14.);
      vec3 col=mix(vec3(.039,.16,.53),vec3(.093,.157,.39),.5+.5*warp);
      col*=pow(foam,1.5)*(.46+.55*ring*ring)*smoothstep(.16,.78,r);
      for(int i=0;i<3;i++){
        float n=float(i),scale=151.+n*149.;
        float id=a*scale+n*43.;
        vec4 noise=textureLod(grains,(vec2(floor(id),n*83.)+.5)/512.,0.);
        float pulse=fract(.26*z+clock*(.88+.9*noise.g)+noise.r*14.);
        float sharp=abs(fract(id)-.5)*6.28318*r*1050./scale;
        float shape=exp(-sharp*sharp*(.72+.94*noise.b))*smoothstep(.0,.19,pulse)*(1.-smoothstep(.12,.24,pulse));
        vec3 hot=mix(vec3(.17,.49,1.),vec3(.84,.91,1.),noise.w);
        col+=hot*shape*pow(noise.b,5.)*3.8*smoothstep(.10,.71,r);
      }
      return col*force*smoothstep(.085,.28,r);
    }
    vec3 film(vec3 x){return (x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);}
    void main(){
      vec2 q=v-.5;
      float r=length(q*vec2(aspect,1.)),speed=boost*boost;
      float shipDist=length((q*vec2(aspect,1.)-craft.xy)*vec2(1.,1.64));
      float guard=smoothstep(.87,1.68,shipDist/craft.z);
      vec2 uv=.5+q*(1.-min(.3,r*r*.145)*speed*guard);
      float dither=hash(gl_FragCoord.xy);
      vec4 pixel=texture2D(source,uv);
      vec3 c=pixel.rgb;
      float hull=0.;
      if(guard<1.){
        hull=1.-step(.999998,texture2D(hullDepth,uv).r);
        vec2 px=.57/vec2(textureSize(source,0));
        vec3 a=texture2D(source,uv+px).rgb,b=texture2D(source,uv-px).rgb;
        vec3 d=texture2D(source,uv+vec2(px.x,-px.y)).rgb,e=texture2D(source,uv+vec2(-px.x,px.y)).rgb;
        vec3 avg=(a+b+d+e)*.25;
        vec3 delta=abs(c-avg);
        c=mix(c,avg,.48*smoothstep(.02,.32,max(delta.x,max(delta.y,delta.z))));
      }
      if(boost>.005){
        vec2 stepUV=(uv-vec2(.5,.52))*speed*guard*.007*smoothstep(.10,.72,r);
        vec3 blurred=vec3(0.);
        for(int i=0;i<9;i++){
          float t=float(i)+fract(dither+float(i)*.61803);
          blurred+=texture2D(source,uv-stepUV*t).rgb;
        }
        c=mix(c,blurred/9.,.86*boost*smoothstep(.13,.56,r));
        c+=tunnel(q*vec2(aspect,1.),r,speed)*guard*mix(.28,1.,pixel.a);
      }
      // Suppress large-radius veiling glare on captured rays. Bright foreground
      // gas and opaque meshes retain their own light and tight lens bloom.
      float outside=max(pixel.a,smoothstep(.001,.08,max(c.r,c.b)));
      vec3 halo=(texture2D(b0,uv).rgb*.115+spread(b1,uv)*.105)*mix(.4,1.,outside)
         +(spread(b2,uv)*.103+spread(b3,uv)*.118)*mix(.105,1.,outside)
         +(spread(b4,uv)*.152+spread(b5,uv)*.184)*mix(.019,1.,outside);
      float meter=dot(spread(b5,uv),vec3(.3,.5,.2));
      // Preserve the blue engine lights while reducing veiling on opaque panels.
      float cabin=hull*smoothstep(.028,.42,meter)*(1.-smoothstep(.19,1.5,c.b-c.r));
      c=(c*(1.-.41*cabin)+halo*(.78+.46*boost)*(1.-.93*cabin))*exposure/(1.+.42*meter);
      c*=1.-.64*smoothstep(.18,.79,length(q));
      c=film(c);
      c=mix(12.92*c,1.055*pow(max(vec3(0.),c),vec3(.41666667))-.055,step(vec3(.0031308),c));
      c+=(dither-.5)*.007*outside;
      gl_FragColor=vec4(c*(1.-blackout),1.);
    }`,{source:color.texture,hullDepth:color.depthTexture,b0:chain[0].texture,b1:chain[1].texture,b2:chain[2].texture,b3:chain[3].texture,
      b4:chain[4].texture,b5:chain[5].texture,boost:0,clock:0,craft:new T.Vector3(),grains:noise,aspect:1,exposure:1,blackout:0});
  function resize(w,h){
    color.setSize(w,h);
    for(let i=0;i<chain.length;i++){
      downs[i].material.uniforms.px.value.set(1/w,1/h);
      w=Math.max(1,w>>1);h=Math.max(1,h>>1);
      chain[i].setSize(w,h);
    }
  }
  function post(time,boost,fade,ship){
    for(let i=0;i<chain.length;i++){
      renderer.setRenderTarget(chain[i]);renderer.render(downs[i],camera);
    }
    const u=finish.material.uniforms;
    if(ship){
      const k=1/(-ship.z*2*Math.tan(camera.fov*Math.PI/360));
      u.craft.value.set(ship.x*k,ship.y*k,6.4*k);
    }else u.craft.value.set(0,-3,.01);
    u.clock.value=time;u.boost.value=boost;u.aspect.value=camera.aspect;u.blackout.value=fade;
    renderer.setRenderTarget(null); renderer.render(finish,camera);
  }
  return {resize,color,post};
}

// Two scales of fine suspended particles provide parallax even far from the lens.
function flightDust(T,rs){
  const g=new T.BufferGeometry(), a=new Float32Array(22300*4);
  let seed=47;
  for(let i=0;i<a.length;i++)a[i]=(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  g.setAttribute('position',new T.BufferAttribute(a,4));
  g.setAttribute('seed',new T.BufferAttribute(a,4));
  g.setDrawRange(0,a.length/4);
  const m=new T.ShaderMaterial({uniforms:{weight:{value:0},px:{value:1},rs:{value:rs}},
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      attribute vec4 seed;
      uniform float weight,px,rs;
      varying vec3 tint;
      void main(){
        float range=seed.w<.055?5.5:seed.w<.165?28.:383.;
        vec3 d=fract(seed.xyz-cameraPosition/range)-.5;
        float len=length(d);
        vec3 local=mat3(viewMatrix)*d*range;
        gl_Position=projectionMatrix*vec4(local,1.);
        float fade=(1.-smoothstep(.28,.5,len))*smoothstep(.015,.13,len);
        // No distant points can shine through the photon capture cone.
        vec3 obs=cameraPosition/rs;
        float crit=2.5980762*sqrt(1.-1./length(obs));
        if(dot(d,obs)<0.)fade*=smoothstep(crit,crit*1.06,length(cross(obs,d))/max(.00001,len));
        float intensity=.12+1.4*pow(fract(seed.x*31.),6.);
        tint=mix(vec3(.63,.81,1.),vec3(1.,.77,.59),seed.z)*fade*intensity;
        tint*=seed.w<.055?.29*weight:seed.w<.165?.15:.92;
        gl_PointSize=clamp(px*(.37+.39*intensity)/max(len,.19),1.,5.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(tint,exp(-15.*dot(p,p)));
      }`
  });
  const points=new T.Points(g,m);points.frustumCulled=false;
  points.renderOrder=5;
  return {points,update(speed,pixels){
    m.uniforms.weight.value=speed;m.uniforms.px.value=pixels/1050;
  }};
}
