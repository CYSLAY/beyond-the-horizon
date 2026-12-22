const {pathToFileURL}=require('url'),path=require('path');
const browser=require('./browser.cjs');
(async()=>{
 const [b,p]=await browser(1440,900,2);
 try{
 const at=Date.now();
 await p.goto(pathToFileURL(path.resolve('视界之外.html')).href);
 await p.waitForFunction(()=>document.querySelector('#loading').hidden);
 console.log('load to ready',Date.now()-at,await p.evaluate(()=>gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)));
 await p.keyboard.press('o');
 async function measure(name,ms){
 const a=await p.evaluate(async(ms)=>{
  const start=performance.now();
  let ts=[],sizes=[],times=[];
  while(performance.now()-start<ms){
    const t=await new Promise(requestAnimationFrame);
    if(!sizes.includes(canvas.width))sizes.push(canvas.width);
    if(ts.length)times.push(t-ts.at(-1));ts.push(t);
  }
  let mean=(ts.at(-1)-ts[0])/(ts.length-1);
  times.sort((a,b)=>a-b);
  return {fps:Math.round(10000/mean)/10,p95:times[Math.floor(times.length*.95)],worst:times.at(-1),sizes,pixels:[canvas.width,canvas.height],mem:renderer.info.memory}
 },ms);console.log(name,a)
 }
 await measure('autoOrbit',6000);
 await p.keyboard.down('d');await p.keyboard.down('Shift');
 await measure('warp',6500);
 await p.keyboard.up('Shift');await p.keyboard.up('d');
 await p.evaluate(()=>restore(1,true));
 await measure('pole',4000);
 await p.evaluate(()=>restore(6,true));await p.keyboard.down('w');
 await measure('close',13200);
 await p.keyboard.up('w');
 console.log('gl',await p.evaluate(()=>gl.getError()));
 }finally{await b.close()}
})()
