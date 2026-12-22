const {pathToFileURL}=require('url'),path=require('path'),assert=require('assert/strict');
const browser=require('./browser.cjs');
(async()=>{
 const [b,p]=await browser(1366,768,1);
 let errors=[],external=[];
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 p.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))external.push(r.url())});
 await p.addInitScript(()=>{
   const Real=window.AudioContext;
   if(Real)window.AudioContext=class extends Real{
    constructor(...args){super(...args);window.testSound=this;
      window.loopedScores=[];
      const makeSource=this.createBufferSource.bind(this);
      this.createBufferSource=()=>{
        const node=makeSource(),start=node.start.bind(node);
        node.start=(...params)=>{
          if(node.buffer?.duration>100)loopedScores.push(node);
          return start(...params);
        };
        return node;
      };
      const m=this.createAnalyser();m.fftSize=2048;window.scope=m;
      const gain=this.createGain.bind(this);
      this.createGain=()=>{const node=gain(), connect=node.connect.bind(node);
        node.connect=(dest,...rest)=>{if(dest===this.destination)connect(m);return connect(dest,...rest)};
        return node;
      }
    }
   }
 });
 const wait=ms=>p.waitForTimeout(ms);
 const press=k=>p.keyboard.press(k);
 const state=()=>p.evaluate(()=>({t:time,position:pos.toArray(),speed:velocity.length(),distance:pos.length(),yaw:forward.x,mode:$('mode').innerText,lock:locked,auto:orbit,boost,view,paused,muted,clean,error:gl.getError(),audio:testSound.state,playing:audioOn}));
 try{
  await p.goto(pathToFileURL(path.resolve('视界之外.html')).href);
  await p.waitForFunction(()=>document.querySelector('#loading').hidden);
  const start=await state();
  assert.equal(start.speed,0);assert.equal(start.lock,true);
  const dimensions=await p.evaluate(()=>{
    const radius=pos.length()/RS;
    const halfCone=Math.asin(Math.sqrt(27)/2*Math.sqrt(1-1/radius)/radius);
    const lensTilt=forward.angleTo(camera.getWorldDirection(new T.Vector3()));
    const shadowHeight=(Math.tan(halfCone+lensTilt)+Math.tan(halfCone-lensTilt))/(2*Math.tan(.5*camera.fov*rad));
    const shipBounds=new T.Box3().setFromObject(ship.root);
    const apparentSpan=shipBounds.getSize(new T.Vector3()).x/(-2*ship.root.position.z*Math.tan(chase.fov*rad/2)*chase.aspect);
    const discAngle=Math.asin(9.4/Math.sqrt(1-1/9.4)*Math.sqrt(1-1/radius)/radius);
    const discWidth=Math.tan(discAngle)/(Math.tan(camera.fov*rad*.5)*camera.aspect);
    const wingspan=new T.Box3().setFromObject(ship.root).getSize(new T.Vector3()).x*METRES_PER_HULL_UNIT;
    const angles=[0,6,5].map(i=>{
      restore(i,true);render();
      const r=pos.length()/RS,cone=Math.asin(Math.sqrt(27)/2*Math.sqrt(1-1/r)/r);
      const off=forward.angleTo(camera.getWorldDirection(new T.Vector3()));
      return [Math.tan(cone)/Math.tan(camera.fov*rad*.5),Math.abs(off-cone)<Math.atan(Math.tan(camera.fov*rad*.5)*camera.aspect)];
    });
    restore(0,true);render();
    const rock=worlds[3];
    const loc=rock.model.root.position.clone().project(localSky);
    const apparentRock=rock.radius/pos.distanceTo(rock.center)/Math.tan(localSky.fov*rad*.5)/localSky.aspect;
    return {shadowHeight,apparentSpan,discWidth,wingspan,horizon:RS*KM*2,angles,
      asteroid:[loc.x,loc.y,loc.z,apparentRock,rock.model.root.visible],rockRadius:rock.radius};
  });
  console.log('initial shadow / height and wingspan / width',dimensions);
  assert(dimensions.shadowHeight>.32 && dimensions.shadowHeight<.42);
  assert(dimensions.apparentSpan>.028 && dimensions.apparentSpan<.048);
  assert(dimensions.discWidth>.80&&dimensions.discWidth<.96);
  assert(Math.abs(dimensions.wingspan-32)<.01);
  assert(Math.abs(dimensions.horizon-590650000)<.1);
  assert(dimensions.angles[1][0]>.95&&dimensions.angles[2][0]>2.7);
  assert(dimensions.angles.every(a=>a[1]));
  const [rx,ry,rz,span,visible]=dimensions.asteroid;
  assert(visible&&rx>.35&&rx<.69&&ry<-.04&&ry>-.42&&Math.abs(rz)<1);
  assert(span>.06&&span<.1);
  for(const [key,axis,dir] of [['w',2,-1],['s',2,1],['d',0,1],['a',0,-1],['q',1,-1],['e',1,1]]){
    await press('r');await p.keyboard.down(key);await wait(270);await p.keyboard.up(key);let s=await state();
    // Time slows near the new foreground body. Check motion in its local units.
    assert((s.position[axis]-start.position[axis])*dir>dimensions.rockRadius,key);
  }
  console.log('six axes OK');
  assert.equal((await state()).audio,'running');
  await p.waitForFunction(()=>window.loopedScores.length>0,undefined,{timeout:5000});
  const music=await p.evaluate(()=>{
    const n=loopedScores[0],buf=n.buffer,s=buf.sampleRate;
    const seam=[],rms=[];
    for(let ch=0;ch<buf.numberOfChannels;ch++){
      const x=buf.getChannelData(ch);
      seam.push(Math.abs(x[Math.round(n.loopStart*s)]-x[Math.round(n.loopEnd*s)-1]));
      for(const t of [1,43,61,130,179]){
        const a=x.subarray(t*s,(t+.5)*s);
        rms.push(Math.sqrt(a.reduce((v,q)=>v+q*q,0)/a.length));
      }
    }
    return {seconds:n.loopEnd-n.loopStart,channels:buf.numberOfChannels,loop:n.loop,
      seam:Math.max(...seam),minRMS:Math.min(...rms),maxRMS:Math.max(...rms)};
  });
  console.log('recorded score',music);
  assert(music.loop&&music.seconds===180&&music.channels===2);
  assert(music.seam<.025&&music.minRMS>.015&&music.maxRMS<.4);
  let amplitude=await p.evaluate(()=>{const a=new Float32Array(scope.fftSize);scope.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs))});
  console.log('audio peak',amplitude);assert(amplitude>.0005);
  await press('m');await wait(320);assert.equal((await state()).audio,'suspended');
  await p.click('#sound');await wait(180);assert.equal((await state()).audio,'running');
  await press('r');await p.keyboard.down('d');await p.keyboard.down('Shift');await wait(1000);
  let fast=await state();assert(fast.boost>.65);assert(fast.speed>3.5&&fast.speed<=4.141);assert(Math.abs(fast.distance-start.distance)<.05);
  await p.keyboard.up('Shift');await p.keyboard.up('d');await p.keyboard.down('Space');await wait(400);await p.keyboard.up('Space');
  assert((await state()).speed<.02);
  await press('o');assert((await state()).auto);
  await p.keyboard.down('ArrowLeft');await wait(390);await p.keyboard.up('ArrowLeft');assert(!(await state()).lock);
  await press('l');await wait(720);assert((await state()).lock);
  await p.mouse.move(618,352);await p.mouse.down();await p.mouse.move(755,500,{steps:4});await p.mouse.up();await wait(340);assert(!(await state()).lock);
  await press('c');assert.equal((await state()).view,1);await press('c');assert.equal((await state()).view,2);
  await press('h');assert((await state()).clean);await press('h');assert(!(await state()).clean);
  await press('p');let pause=await state();await wait(310);assert.equal((await state()).t,pause.t);assert.equal((await state()).audio,'suspended');
  await press('Escape');assert(!(await state()).paused);
  await p.click('#guide');await p.selectOption('#quality','low');await p.selectOption('#location','4');await p.click('#resume');await wait(520);
  assert(await p.evaluate(()=>pos.distanceTo(sites[4][0])<worlds[2].radius*.01));
  await press('p');await p.selectOption('#location','5');await p.click('#resume');await wait(520);
  const ring=await p.evaluate(()=>{
    const giant=worlds[2],r=giant.radius*2.24;
    const v=giant.model.root.position.clone().project(localSky);
    const miss=giant.center.clone().cross(homeDirection).length();
    return {distance:giant.center.length()/RS,clearance:miss/r,inView:giant.model.root.visible&&Math.abs(v.x)<.65&&Math.abs(v.y)<.65&&Math.abs(v.z)<1};
  });
  console.log('ringed planet at the light arc',ring);
  assert(ring.distance>3&&ring.distance<3.1&&ring.clearance>2&&ring.inView);
  await press('p');await p.selectOption('#location','7');await p.click('#resume');await wait(520);
  assert(await p.evaluate(()=>pos.distanceTo(sites[7][0])<worlds[3].radius*.01&&!locked));
  await press('r');assert((await state()).lock);
  await p.click('#full');await wait(300);assert(await p.evaluate(()=>!!document.fullscreenElement));await press('f');await wait(270);
  assert(await p.evaluate(()=>!document.fullscreenElement));
  await press('m');
  console.log('audio / flight / camera / help / full screen OK');
  const checks=await p.evaluate(()=>{
    const check=(cond,err)=>{if(!cond)throw Error(err)};
    let top=-Infinity,bottom=Infinity; const step=(keys,num)=>{pressed.clear();keys.forEach(k=>pressed.add(k));for(let i=0;i<num;i++){
      pilot(1/90);top=Math.max(top,pos.y);bottom=Math.min(bottom,pos.y);
      check(Number.isFinite(pos.length())&&Math.abs(attitude.length()-1)<.000001,'attitude');
      check(pos.length()>=NEAR-.00001&&pos.length()<=98.001,'boundary');
      for(const w of worlds)check(w.center.distanceTo(pos)>w.radius,'world');
    }};
    function approach(keys,limit){
      restore(0,true);
      for(let i=1;i<=90*limit;i++){
        step(keys,1);
        if(pos.length()<NEAR+.15)return i/90;
      }
      throw Error('approach timeout');
    }
    const normal=approach(['KeyW'],50),warp=approach(['ShiftLeft'],15);
    console.log('seconds to proximity protection',JSON.stringify({normal,warp}));
    check(normal>40&&warp>10,'flight pacing');
    step(['KeyW','ShiftLeft'],90*2);check(Math.abs(pos.length()-NEAR)<.01,'close');
    release();velocity.setScalar(0);render();
    const before=camera.getWorldDirection(new T.Vector3());
    unlock();render();
    check(before.angleTo(camera.getWorldDirection(new T.Vector3()))<.00001,'unlock alignment');
    setMode(true);
    for(let j=0;j<8;j++){
      step([],6);render();
      check(before.angleTo(camera.getWorldDirection(new T.Vector3()))<.00001,'lock alignment');
    }
    restore(0);step(['KeyS','ShiftLeft'],2020);check(Math.abs(pos.length()-98)<.001,'far');
    restore(0);top=-Infinity;bottom=Infinity;step(['KeyE','ShiftLeft'],90*55);check(top>origin.length()*.999,'north');check(bottom<-origin.length()*.999,'south');
    restore(0);setMode(true,true);step([],90*120);check(orbit,'orbit');
    for(const [site,world] of [[2,0],[3,1],[4,2],[7,3]]){
      restore(site);step(['KeyW','ShiftLeft'],220);
      check(pos.distanceTo(worlds[world].center)<worlds[world].radius*1.4,'safety');
    }
    restore(0);return [gl.getError(),renderer.info.memory];
  });
  console.log('long simulation, both poles and collisions',checks);
  assert.equal(checks[0],0);
  for(const [width,height] of [[1920,1080],[1440,900],[1280,720],[1180,708],[1024,768],[832,650],[768,550],[390,844]]){
    await p.setViewportSize({width,height});await wait(130);
    const issues=await p.evaluate(()=>{
      const ids=['.logo','.tools','#heading','#hints','.telemetry','#status'];
      const r=ids.map(s=>document.querySelector(s).getBoundingClientRect());
      const bad=[];
      const rock=worlds[3],v=rock.model.root.position.clone().project(localSky);
      if(!rock.model.root.visible||v.x<.25||v.x>.84||Math.abs(v.y)>.76||Math.abs(v.z)>=1)bad.push('asteroid clipped');
      for(let i=0;i<r.length;i++){
        const a=r[i];if(!a.width)continue;
        if(a.x<0||a.y<0||a.right>innerWidth+1||a.bottom>innerHeight+1)bad.push('clipped '+ids[i]);
        for(let j=i+1;j<r.length;j++){
          const b=r[j];if(!b.width)continue;
          if(a.x<b.right&&a.right>b.x&&a.top<b.bottom&&a.bottom>b.top)bad.push(ids[i]+' overlaps '+ids[j]);
        }
      }
      return bad;
    });console.log(width,height,issues);assert.deepEqual(issues,[]);
  }
  assert.equal(await p.evaluate(()=>loopedScores.length),1);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS no console or GL errors and no remote requests');
 }finally{await b.close()}
})()
