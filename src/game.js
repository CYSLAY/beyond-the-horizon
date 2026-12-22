const $=id=>document.getElementById(id);
let failed=false;
function fail(reason){
  failed=true;
  $('loading').hidden=false;$('loadText').textContent=reason;$('reload').hidden=false;
}
window.addEventListener('error',()=>!failed&&fail('场景加载异常，请重新载入。'));
const T=THREE,V=T.Vector3,Q=T.Quaternion,rad=Math.PI/180;
const canvas=$('flight');
const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
if(!gl){
  fail('需要 WebGL 2。请检查浏览器的图形加速设置，再重新载入。');
  window.onerror=()=>true;
}
function createRenderer(){
  if(!gl)throw new Error('WebGL 2 is unavailable');
  const r=new T.WebGLRenderer({canvas,context:gl,alpha:false,antialias:false});
  r.autoClear=false;
  // THREE normally prints shader problems without interrupting the animation.
  r.debug.onShaderError=(ctx,program,vs,fs)=>{
    console.error(ctx.getProgramInfoLog(program),ctx.getShaderInfoLog(vs),ctx.getShaderInfoLog(fs));
    fail('显卡未能编译场景，请使用支持 WebGL 2 的浏览器。');
  };
  return r;
}
const renderer=createRenderer();
const camera=new T.PerspectiveCamera(56,1,.01,400);
const system=new T.Scene(), planetary=new T.Scene(), hangar=new T.Scene();
const chase=new T.PerspectiveCamera(40,1,.2,1400);
const localSky=new T.PerspectiveCamera(40,1,.001,50000);
// Schwarzschild lens units and camera-relative local geometry avoid mixing
// hundreds of millions of km with metre-sized surfaces in one float depth buffer.
const SOLAR_MASSES=100_000_000, RS_KM=2.95325*SOLAR_MASSES;
const RS=1.62, KM=RS_KM/RS, SPAN_M=32, LOCAL_KM=10000;
const BASE_RATE=6000, NEAR=2.06*RS, FAR=98;
// Scale movement independently of the steering, braking and camera response.
const FLIGHT_RATE=.60, CRUISE=1.28*FLIGHT_RATE, MAX=6.9*FLIGHT_RATE, ORBIT_SPEED=1.74*FLIGHT_RATE;
const HOME_RS=19.6;
const homeDirection=new V(0,.067,1).normalize();
const keel=new V(-.124,1,0).normalize();
const cosmos=createCosmos(T,renderer,camera,keel,RS);
const pipeline=createPipeline(T,renderer,camera,cosmos.noise);
const ship=createShip(T),dust=flightDust(T,RS),score=createScore();
system.add(dust.points);hangar.add(ship.root);
const METRES_PER_HULL_UNIT=SPAN_M/new T.Box3().setFromObject(ship.root).getSize(new V()).x;
const sun=new T.DirectionalLight(0xffd49b,2.4);
const fill=new T.DirectionalLight(0x9cc5ff,.48);fill.position.set(2,3,3);
hangar.add(sun,fill,new T.HemisphereLight(0xe6efff,0x6f5540,.49));
const origin=homeDirection.clone().multiplyScalar(HOME_RS*RS),pos=origin.clone(),velocity=new V(),attitude=new Q();
const X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1);
const tmp=new V(),forward=new V(),side=new V(),up=new V(),toward=new V(),motion=new V(),local=new V();
const center=new V(),turnQ=new Q(),turnM=new T.Matrix4();

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=(n,dt)=>1-Math.exp(-n*dt);
// Coordinates are kept in double precision. Convert the difference from
// the observer, not the absolute planetary positions, to GPU coordinates.
const offsetKm=(base,x,y,z)=>base.clone().addScaledVector(new V(x,y,z),1/KM);
const arcSite=homeDirection.clone().multiplyScalar(3.04*RS);
const worlds=[
  [offsetKm(origin,-203000,39000,-420000),9900,'冰海星'],
  [offsetKm(origin,134000,-55700,-261000),3170,'岩月'],
  // A forward pass from home sweeps past the rings, clear of their outer edge.
  [offsetKm(arcSite,-395000,19000,-990000),67400,'环星'],
  [offsetKm(origin,885,-507,-2860),150,'小行星']
].map(([center,radiusKm,name],i)=>{
  const model=createPlanet(T,i);
  planetary.add(model.root);
  model.root.scale.setScalar(radiusKm/LOCAL_KM);
  return {model,center,radius:radiusKm/KM,name,smallBody:i===3,light:center.clone().negate().normalize()};
});
function planetarySite(index,x,y,z){
  const p=worlds[index];
  return [p.center.clone().addScaledVector(new V(x,y,z),p.radius),p.center,p.name];
}
const sites=[
  [origin,center,'远航起点'],
  [new V(10.6,23.75,-4.6),center,'吸积盘上方'],
  planetarySite(0,5.65,1.28,-1.13),
  planetarySite(1,-5.49,2.34,-1.35),
  planetarySite(2,-6.65,-1.52,-3.75),
  [arcSite,center,'掠过光弧'],
  [homeDirection.clone().multiplyScalar(7.4*RS),center,'黑洞近景'],
  planetarySite(3,-1.75,.42,4.3)
];
// Slow the passage of simulated time at a planet, not the displayed ship
// speed. At most a small fraction of the remaining altitude is crossed per step.
function clockFraction(speed){
  let gap=Infinity;
  for(const p of worlds){
    const clearance=Math.max(p.radius*.070,pos.distanceTo(p.center)-p.radius);
    // At a small body's surface use the same fine steps as at a planet.
    // Recover cruise time sooner once the small body is well behind us.
    const factor=p.smallBody?1+5*clamp((clearance/p.radius-22)/62,0,1)**2:1;
    gap=Math.min(gap,clearance*factor);
  }
  if(gap>1.6)return 1;
  const rate=gap*(1.95+1.12*Math.log1p(gap/.002))/(1+.29*speed);
  return -Math.expm1(-rate);
}
const pressed=new Set(),pointKeys=new Map();
let locked=true,orbit=false,paused=false,muted=false,audioOn=false,lost=false;
let yawSpeed=0,pitchSpeed=0,dragYaw=0,dragPitch=0,drag=null,roll=0,dip=0;
let tracking=1,driftX=0,driftY=0,thrust=0,boost=0,time=0,fade=0,view=0,autoPhase=0,protectUntil=0,orbitWarm=0;
let renderScale=1,autoFactor=1,redraw=true,prevTime=0,perfWait=1.4;
let lastHud=-1,noticeTimer,clean=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
function notify(message,ms=1700){
  clearTimeout(noticeTimer);$('notice').textContent=message;$('notice').classList.add('show');
  noticeTimer=setTimeout(()=>$('notice').classList.remove('show'),ms);
}
function directions(){
  side.copy(X).applyQuaternion(attitude);up.copy(Y).applyQuaternion(attitude);
  forward.copy(Z).negate().applyQuaternion(attitude);
}
function pointAt(target){
  attitude.setFromRotationMatrix(turnM.lookAt(pos,target,Y)).normalize();
  directions();
}
function release(){
  pressed.clear();pointKeys.clear();drag=null;
  yawSpeed=pitchSpeed=dragYaw=dragPitch=0;
  document.querySelectorAll('kbd.on').forEach(k=>k.classList.remove('on'));
}
function setMode(track,automatic=false){
  orbit=automatic;locked=track;
  $('mode').textContent=orbit?'自动环绕':locked?'已锁定黑洞':'自由飞行';
  $('lock').setAttribute('aria-pressed',String(locked));
  $('lock').title=locked?'切换到自由飞行 (L)':'重新对准黑洞 (L)';
  if(locked)yawSpeed=pitchSpeed=dragYaw=dragPitch=0;
  if(automatic){autoPhase=0;orbitWarm=0}
  showKey('KeyO',orbit);
  redraw=true;
}
function restore(i=0,initial=false){
  release();const [where,focus,name]=sites[i];pos.copy(where);pointAt(focus);
  velocity.set(0,0,0);roll=dip=driftX=driftY=thrust=boost=0;
  setMode(focus===center);tracking=locked?1:0;protectUntil=0;
  fade=initial||reduced?0:.88;
  if(i===0)view=0;
  if(!initial) notify(name);
}
// Preserve the viewing direction when leaving a tracking shot.
function limbOffset(d){
  const a=clamp((8-d)/4.15,0,1);
  const cone=Math.asin(Math.sqrt(27)*.5*Math.sqrt(1-1/d)/d);
  return a*a*(3-2*a)*(cone-.215);
}
function unlock(){
  if(!locked)return;
  attitude.multiply(turnQ.setFromAxisAngle(Y,tracking*limbOffset(pos.length()/RS))).normalize();
  directions();tracking=0;setMode(false);notify('自由飞行　·　L 重新锁定黑洞');
}
function pilot(dt){
  time+=dt;fade=Math.max(0,fade-2.45*dt);
  const key=k=>pressed.has(k)?1:0;
  let dx=key('KeyD')-key('KeyA'),dy=key('KeyE')-key('KeyQ'),dz=key('KeyS')-key('KeyW');
  const steer=key('ArrowLeft')-key('ArrowRight'),tilt=key('ArrowUp')-key('ArrowDown');
  const brake=key('Space'),fast=!brake&&(key('ShiftLeft')||key('ShiftRight'));
  if(orbit&&(brake||dx||dy||dz||fast)){setMode(true)}
  if(steer||tilt)unlock();
  if(fast&&!dx&&!dy&&!dz)dz=-1;
  if(orbit){
    autoPhase+=dt*.151*FLIGHT_RATE;orbitWarm=Math.min(1,orbitWarm+dt*.85);
    dx=.97;dy=.48*Math.cos(autoPhase);
  }
  if(!locked){
    yawSpeed+=(steer*1.14-yawSpeed)*smooth(10,dt);
    pitchSpeed+=(tilt*.97-pitchSpeed)*smooth(10,dt);
    const amount=smooth(19,dt),a=dragYaw*amount,b=dragPitch*amount;
    dragYaw-=a;dragPitch-=b;
    attitude.multiply(turnQ.setFromAxisAngle(Y,yawSpeed*dt+a));
    attitude.multiply(turnQ.setFromAxisAngle(X,pitchSpeed*dt+b)).normalize();
  }
  directions();
  local.set(dx,dy,dz).normalize().multiplyScalar(fast?MAX:orbit?ORBIT_SPEED*orbitWarm:CRUISE);
  if(brake)local.setScalar(0);
  velocity.lerp(local,smooth(brake?20:fast?2.9:local.lengthSq()>.02?5.2:4.7,dt));
  if(velocity.lengthSq()<1e-7)velocity.setScalar(0);
  motion.copy(velocity).applyQuaternion(attitude);
  const distance=pos.length();
  toward.copy(pos).multiplyScalar(-1/distance);
  // Keep a circular strafe at constant altitude. Only the inward component is arrested.
  let inward=motion.dot(toward);
  if(inward>0){
    const inwardLimit=Math.max(0,(distance-NEAR)*1.7);
    if(inward>inwardLimit){motion.addScaledVector(toward,inwardLimit-inward);inward=inwardLimit}
  }
  if(inward>=0 && distance<NEAR+.15 && dz<0 && time>protectUntil){
    notify('近距保护　·　A / D 绕飞或 S 后退',2300);protectUntil=time+5;
  }
  const travel=dt*clockFraction(motion.length());
  pos.addScaledVector(motion,travel);
  // A free heading follows a straight Cartesian path, even at maximum thrust.
  const newRadius=clamp(locked?distance-inward*travel:pos.length(),NEAR,FAR);
  if(locked||newRadius===FAR||newRadius===NEAR)pos.setLength(newRadius);
  if(newRadius>FAR-.04&&inward<0&&time>protectUntil){notify('航区边界　·　L 对准黑洞');protectUntil=time+5}
  for(const world of worlds){
    const safe=world.radius*1.115;
    tmp.copy(pos).sub(world.center);
    if(tmp.lengthSq()<safe*safe){
      tmp.normalize();
      pos.copy(world.center).addScaledVector(tmp,safe);
      const approach=motion.dot(tmp);
      if(approach<0){
        if(approach<-.99995*motion.length())motion.setScalar(0);
        else motion.addScaledVector(tmp,-approach);
      }
      if(time>protectUntil){notify(world.name+'　·　近距保护');protectUntil=time+3.4}
    }
  }
  if(newRadius===FAR && inward<0)motion.addScaledVector(toward,-inward);
  if(locked){
    toward.copy(pos).normalize().negate();
    turnQ.setFromUnitVectors(forward,toward);
    // Transport the camera up vector continuously through both poles.
    const angle=2*Math.acos(clamp(Math.abs(turnQ.w),0,1));
    // Synchronise the turn with the camera offset when reacquiring the limb.
    const remaining=tracking===1?angle:Math.max(angle,(1-tracking)*limbOffset(pos.length()/RS));
    const fraction=remaining>dt*2.34?dt*2.34/remaining:1;
    if(fraction<1)turnQ.slerp(identityQ,1-fraction);
    tracking+=(1-tracking)*fraction;
    attitude.premultiply(turnQ).normalize();directions();
  }
  const speed=motion.length();
  if(speed+.001<velocity.length())velocity.copy(motion).applyQuaternion(turnQ.copy(attitude).invert());
  thrust+=(Math.min(1,speed/CRUISE)-thrust)*smooth(6,dt);
  boost+=((fast?clamp((speed/FLIGHT_RATE-.95)/4.4,0,1):0)-boost)*smooth(fast?4.3:3.65,dt);
  roll+=(clamp(-dx*.295+yawSpeed*.31+dragYaw*.8,-.54,.54)-roll)*smooth(4.8,dt);
  dip+=(clamp(dy*.11+pitchSpeed*.17+dragPitch*.54,-.24,.24)-dip)*smooth(5,dt);
  const follow=smooth(2.7,dt);
  driftX+=((reduced?0:clamp(.014*velocity.x-.019*yawSpeed,-.041,.041))-driftX)*follow;
  driftY+=((reduced?0:clamp(.009*velocity.y+.018*pitchSpeed,-.025,.025))-driftY)*follow;
  score.update(thrust,boost,clamp(1-(pos.length()-NEAR)/(origin.length()-NEAR),0,1));
}
const identityQ=new Q();
// The initial lens accommodates the outermost luminous annulus. Its field
// stays fixed on approach, so the shadow can grow well past the frame.
function render(){
  const aspect=camera.aspect,d=pos.length()/RS;
  const close=clamp((8-d)/(8-NEAR/RS),0,1);
  const tangent=Math.max(.353,.622/aspect);
  const fov=2*Math.atan(tangent)/rad+boost*(reduced?2:8);
  camera.fov=chase.fov=localSky.fov=fov;
  camera.updateProjectionMatrix();chase.updateProjectionMatrix();localSky.updateProjectionMatrix();
  const half=Math.tan(fov*.5*rad);
  camera.quaternion.copy(attitude);
  // Follow the approaching limb in lock mode. It remains in view even when
  // the central shadow is wider than the whole viewport.
  camera.rotateY(tracking*limbOffset(d));
  camera.rotateX(view===2?0:-Math.atan(half*.145));
  camera.rotateZ(roll*(reduced?.045:.148));
  camera.position.copy(pos);
  if(view!==2){
    const offsetM=(view===1?110:660+close*182)+boost*(view===1?8:47);
    const z=offsetM/METRES_PER_HULL_UNIT;
    const bob=reduced?0:.005*(Math.sin(time*.91)+.45*Math.sin(time*1.47));
    const followHeight=view===1?.495:.575-.052*boost;
    ship.root.position.set((driftX-roll*.053)*z,-z*half*(followHeight-bob-.048*dip-driftY),-z);
    ship.root.rotation.set(.126+dip,roll*.25,roll,'ZXY');
    const shipOffset=tmp.copy(ship.root.position).applyQuaternion(camera.quaternion);
    camera.position.addScaledVector(shipOffset,-METRES_PER_HULL_UNIT/(1000*KM));
  }
  camera.updateMatrixWorld();cosmos.update(camera.position,time);
  dust.update(thrust,canvas.height);
  renderer.setRenderTarget(pipeline.color);renderer.clear();
  renderer.render(cosmos.q,camera);renderer.render(system,camera);
  localSky.quaternion.copy(camera.quaternion);
  let anyPlanet=false;
  for(const p of worlds){
    const visual=p.model.root;
    visual.position.copy(p.center).sub(camera.position);
    const range=visual.position.length();
    visual.visible=range<.40 && p.radius/range*canvas.height/half>.32;
    if(!visual.visible)continue;
    anyPlanet=true;
    visual.position.multiplyScalar(KM/LOCAL_KM);
    p.model.update(time,p.light);
  }
  if(anyPlanet){renderer.clearDepth();renderer.render(planetary,localSky)}
  if(view!==2){
    ship.update(time,thrust,boost);
    // Accretion light follows the hole; a cool fill preserves engineering detail on the night side.
    tmp.copy(pos).negate().normalize().applyQuaternion(turnQ.copy(camera.quaternion).invert());
    sun.position.copy(tmp).multiplyScalar(7);sun.position.x-=1.65;sun.position.y+=3.5;
    sun.intensity=2.04+close*1.6;fill.intensity=.37;
    renderer.clearDepth();renderer.render(hangar,chase);
  }
  pipeline.post(time,reduced?boost*.42:boost,fade,view!==2?ship.root.position:null);
  if(time-lastHud>.047||lastHud<0||redraw){display();lastHud=time}
  redraw=false;
}
let pace=0,samples=0,fastWindows=0;
function resize(){
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight),q=$('quality').value;
  const maximum=q==='high'?6100000:q==='medium'?2370000:q==='low'?1120000:3650000;
  const ceiling=q==='high'?2:q==='low'?1:q==='medium'?1.25:1.62;
  const dpr=q==='high'?Math.max(1.52,devicePixelRatio):Math.max(1,devicePixelRatio);
  renderScale=Math.min(ceiling,dpr,Math.sqrt(maximum/(w*h)),gl.getParameter(gl.MAX_TEXTURE_SIZE)/Math.max(w,h))*(q==='auto'?autoFactor:1);
  const width=Math.max(1,Math.round(w*renderScale)),height=Math.max(1,Math.round(h*renderScale));
  if(width!==pipeline.color.width||height!==pipeline.color.height){
    renderer.setSize(width,height,false);pipeline.resize(width,height);
  }
  camera.aspect=chase.aspect=localSky.aspect=w/h;chase.updateProjectionMatrix();
  for(const id of ['heading','radar']){
    const el=$(id),box=el.getBoundingClientRect(),scale=Math.min(devicePixelRatio,2);
    el.width=Math.round(box.width*scale);el.height=Math.round(box.height*scale);
  }
  redraw=true;perfWait=1.7;pace=samples=0;
}
function adapt(dt){
  if($('quality').value!=='auto'||dt>.28)return;
  if(perfWait>0){perfWait-=dt;return}
  pace+=dt;samples++;
  if(pace>1.7){
    const fps=samples/pace;
    fastWindows=fps>56?fastWindows+1:0;
    const next=fps<45?Math.max(.56,autoFactor*.867):fastWindows>=4?Math.min(1,autoFactor+.0625):autoFactor;
    if(next!==autoFactor){autoFactor=next;fastWindows=0;resize()}
    pace=samples=0;
  }
}
function frame(now){
  requestAnimationFrame(frame);
  if(failed||lost||document.hidden)return;
  const dt=Math.max(0,(now-prevTime)*.001);prevTime=now;
  if(!paused){
    // Physics substeps prevent clipping through small worlds on a slow frame.
    const total=Math.min(dt,.10),steps=Math.max(1,Math.ceil(total*90));
    for(let i=0;i<steps;i++)pilot(total/steps);
    adapt(dt);
  }
  if(!paused||redraw)render();
}
const bindings=[
 ['前进 / 后退','W S'],['左移 / 右移','A D'],['下降 / 上升','Q E'],['自由转向','← ↑ ↓ →'],
 ['曲速加速','Shift'],['制动','Space'],['锁定黑洞','L'],['自动环绕','O'],
 ['切换镜头','C'],['隐藏仪表','H'],['声音开关','M'],['全屏','F'],
 ['暂停 / 继续','P'],['回到起点','R']
];
const hintMap=[['移动','W A S D'],['升降','Q E'],['转向','← ↑ ↓ →'],['加速','Shift'],['环绕','O']];
const aliases={'←':'ArrowLeft','↑':'ArrowUp','↓':'ArrowDown','→':'ArrowRight',Shift:'ShiftLeft',Space:'Space'};
const bindingKeys=s=>'<span class="keys">'+s.split(' ').map(k=>'<kbd data-code="'+(aliases[k]||'Key'+k)+'">'+k+'</kbd>').join('')+'</span>';
$('bindings').innerHTML=bindings.map(([label,keys])=>'<div>'+label+bindingKeys(keys)+'</div>').join('');
$('hints').innerHTML=hintMap.map(([label,keys],i)=>'<button class="hint '+(i===2?'optional':'')+'" aria-label="'+label+'" title="'+label+'">'+bindingKeys(keys)+label+'</button>').join('');
for(const k of $('hints').querySelectorAll('kbd')){
  const name={KeyW:'前进',KeyS:'后退',KeyA:'向左',KeyD:'向右',KeyQ:'下降',KeyE:'上升',ShiftLeft:'按住加速',KeyO:'自动环绕'};
  k.title=name[k.dataset.code]||'自由转向';
}
function showKey(code,active){
  if(code==='ShiftRight')code='ShiftLeft';
  document.querySelectorAll('kbd[data-code="'+code+'"]').forEach(k=>k.classList.toggle('on',active));
}
function display(){
  if(clean)return;
  const speed=velocity.length();
  $('speed').textContent=Math.round(KM*speed/BASE_RATE).toLocaleString('en-US');
  $('distance').textContent=(pos.length()*KM/1e8).toFixed(3);
  $('power').style.width=(2+98*Math.pow(speed/MAX,.61))+'%';
  $('speedLabel').textContent=boost>.3?'曲速航行':pressed.has('Space')?'正在制动':'航行速度';
  const heading=(Math.atan2(forward.x,-forward.z)/rad+360)%360;
  const compass=$('heading'),w=compass.clientWidth;
  if(w){
    const ctx=compass.getContext('2d'),scale=compass.width/w;
    ctx.setTransform(scale,0,0,scale,compass.width/2,0);ctx.clearRect(-w/2,0,w,60);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='11px '+getComputedStyle(document.documentElement).getPropertyValue('--mono');
    const base=Math.floor(heading/3);
    for(let i=base-18;i<=base+18;i++){
      const d=(i*3+360)%360,x=(i*3-heading)*w/94;
      if(Math.abs(x)<31)continue;
      const major=i%5===0;
      ctx.fillStyle=major?'#e9ebedd6':'#e1e8ee75';ctx.fillRect(x-.5,29,1,major?10:5);
      if(major)ctx.fillText(d%90===0?'NESW'[d/90]:d.toString().padStart(3,'0'),x,18);
    }
    ctx.fillStyle='#f8f8f6';ctx.font='500 14px '+getComputedStyle(document.documentElement).getPropertyValue('--mono');
    ctx.fillText(String(Math.round(heading)%360).padStart(3,'0')+'°',0,17);
    ctx.fillStyle='#ffbd78';ctx.beginPath();ctx.moveTo(-5,29);ctx.lineTo(5,29);ctx.lineTo(0,36);ctx.fill();
    ctx.fillRect(-.65,38,1.3,8);
  }
  const radar=$('radar'),s=radar.width;
  if(!s)return;
  const pen=radar.getContext('2d');
  pen.setTransform(s/100,0,0,s/100,s/2,s/2);pen.clearRect(-50,-50,100,100);
  function circle(x,y,r,fill,stroke){
    pen.beginPath();pen.arc(x,y,r,0,Math.PI*2);
    if(fill){pen.fillStyle=fill;pen.fill()}
    if(stroke){pen.strokeStyle=stroke;pen.stroke()}
  }
  pen.lineWidth=.85;
  circle(0,0,44,'#03070e52','#b5c5d66e');circle(0,0,29,null,'#bac6d33b');circle(0,0,14,null,'#bac6d33b');
  pen.save();
  for(let i=0;i<48;i++){
    pen.rotate(Math.PI/24);pen.fillStyle=i%12===0?'#f5f7ffcc':'#d1d6df75';
    pen.fillRect(-.55,-47,1.1,i%12===0?8:2.4);
  }
  pen.restore();
  const range=Math.max(2,pos.length()*1.28);
  function blip(p,isHole){
    tmp.copy(p).sub(pos);let x=tmp.dot(side),y=-tmp.dot(forward);
    const projected=Math.hypot(x,y);
    const f=(isHole?32:13+28*Math.min(1,Math.sqrt(projected/range)))/Math.max(projected,1e-12);
    x*=f;y*=f;
    if(isHole){
      circle(x,y,6,'#09090c','#ffbd77');circle(x,y,3,'#ffbd77');
      pen.strokeStyle='#ffbd77';pen.beginPath();pen.moveTo(x-9,y+2);pen.lineTo(x+9,y-2);pen.stroke();
    }else circle(x,y,1.85,'#ccd9e8');
  }
  for(const w of worlds)blip(w.center,false);blip(center,true);
  pen.fillStyle='#f2f7ff';pen.beginPath();pen.moveTo(0,-6);pen.lineTo(4.8,5);pen.lineTo(0,3);pen.lineTo(-4.8,5);pen.fill();
}
function wake(){
  if(!muted){
    try {audioOn=!!score.start()} catch {audioOn=false}
    if(!audioOn)notify('音频设备暂不可用');
  }
  $('sound').classList.toggle('playing',audioOn&&!muted);
  const t=audioOn&&!muted?'静音':'开启声音';
  $('sound').title=t+' (M)';$('sound').setAttribute('aria-label',t);
}
function soundSwitch(){
  muted=audioOn&&!muted;score.setMuted(muted);wake();
  notify(muted?'已静音':'声音已开启');
}
function hiddenUI(){
  clean=!clean;document.body.classList.toggle('clean',clean);redraw=true;
}
function toggleLock(){
  if(locked){unlock();return}
  setMode(true);
  notify('已锁定黑洞　·　A / D 绕飞');
}
function toggleOrbit(){
  setMode(true,!orbit);
  notify(orbit?'自动环绕　·　任意移动键接管':'已退出自动环绕');
}
function pause(label='已暂停'){
  if(paused)return;
  paused=true;score.setPaused(true);release();
  $('caption').textContent=label;$('location').value='';
  $('menu').showModal();$('resume').focus({preventScroll:true});
}
function resume(home=false){
  const site=home?'0':$('location').value;
  if(site!=='')restore(Number(site));
  $('menu').close();canvas.focus({preventScroll:true});paused=false;prevTime=performance.now();
  score.setPaused(false);wake();redraw=true;
}
function onFull(){
  const full=!!(document.fullscreenElement||document.webkitFullscreenElement);
  document.body.classList.toggle('full',full);$('full').title=full?'退出全屏 (F)':'全屏 (F)';
  $('full').setAttribute('aria-label',full?'退出全屏':'全屏');resize();
}
async function fullscreen(){
  try{
    const el=document.documentElement;
    if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
    else await (el.requestFullscreen||el.webkitRequestFullscreen).call(el);
  }catch(e){notify('浏览器未允许全屏，可使用系统全屏快捷键')}
}
const shortcuts={
  KeyM:soundSwitch,KeyL:toggleLock,KeyO:toggleOrbit,KeyH:hiddenUI,KeyF:fullscreen,
  KeyP:()=>pause(),Escape:()=>pause(),Slash:()=>pause('操作指南'),
  KeyR:()=>restore(),KeyC:()=>{view=(view+1)%3;notify(['远景跟随','近距跟随','全景镜头'][view])}
};
const driving=new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight']);
function down(code){
  if(code!=='KeyM'&&code!=='KeyP'&&code!=='Slash'&&code!=='Escape')wake();
  if(shortcuts[code]){shortcuts[code]();return}
  pressed.add(code);showKey(code,true);
}
function lift(code){
  pressed.delete(code);showKey(code,code==='KeyO'&&orbit);
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const code=e.code;
  if(paused){
    if(['KeyP','Slash','Escape'].includes(code)&&!e.repeat){e.preventDefault();resume()}
    return;
  }
  if(!shortcuts[code]&&!driving.has(code))return;
  if(code==='Space'&&e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible'))return;
  e.preventDefault();if(e.repeat)return;
  if(driving.has(code)&&e.target!==canvas)canvas.focus({preventScroll:true});
  down(code);
});
window.addEventListener('keyup',e=>{if(driving.has(e.code))lift(e.code)});
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||paused)return;
  wake();drag={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||paused)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y;
  if(!x&&!y)return;unlock();
  dragYaw-=x*2.7/innerHeight;dragPitch-=y*2.7/innerHeight;drag.x=e.clientX;drag.y=e.clientY;
});
canvas.addEventListener('lostpointercapture',()=>{drag=null});
$('hints').addEventListener('pointerdown',e=>{
  const button=e.target.closest('.hint');if(!button||paused)return;e.preventDefault();
  const code=(e.target.closest('kbd')||button.querySelector('kbd')).dataset.code;
  button.setPointerCapture(e.pointerId);pointKeys.set(e.pointerId,code);down(code);
});
$('hints').addEventListener('lostpointercapture',e=>{
  const code=pointKeys.get(e.pointerId);if(code)lift(code);pointKeys.delete(e.pointerId);
});
$('hints').addEventListener('click',e=>{
  if(e.detail!==0)return;
  const k=e.target.querySelector('kbd');if(!k)return;
  down(k.dataset.code);setTimeout(()=>lift(k.dataset.code),430);
});
// Keep Space available for braking after pointer interaction with the HUD.
$('hud').addEventListener('click',e=>{
  if(e.detail&&!paused)canvas.focus({preventScroll:true});
});
$('lock').onclick=()=>{wake();toggleLock()};
$('guide').onclick=()=>pause('操作指南');$('pause').onclick=()=>pause();
$('resume').onclick=()=>resume();$('returnHome').onclick=()=>resume(true);
$('close').onclick=()=>{$('location').value='';resume()};
$('menu').addEventListener('cancel',e=>{e.preventDefault();resume()});
$('quality').onchange=()=>{autoFactor=1;resize()};
$('sound').onclick=soundSwitch;$('full').onclick=fullscreen;
window.addEventListener('blur',release);
document.addEventListener('visibilitychange',()=>{
  release();score.setPaused(paused||document.hidden);prevTime=performance.now();redraw=true;
});
document.addEventListener('fullscreenchange',onFull);
document.addEventListener('webkitfullscreenchange',onFull);
window.addEventListener('resize',resize);
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();lost=true;release();score.setPaused(true);
  $('loading').hidden=false;$('loadText').textContent='图形设备暂时不可用，正在恢复…';$('reload').hidden=false;
});
canvas.addEventListener('webglcontextrestored',()=>{
  cosmos.regenerate();lost=false;resize();prevTime=performance.now();
  score.setPaused(paused||document.hidden);$('loading').hidden=true;redraw=true;
});
restore(0,true);resize();render();
if(!failed){
  $('loading').hidden=true;prevTime=performance.now();requestAnimationFrame(frame);
}
