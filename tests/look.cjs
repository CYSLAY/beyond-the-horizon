const {pathToFileURL}=require('url'),path=require('path');
const browser=require('./browser.cjs');
(async()=>{
 const [b,p]=await browser(+(process.env.W||1440),+(process.env.H||900),+(process.env.D||1));
 try {
 await p.goto(pathToFileURL(path.resolve('视界之外.html')).href);
 await p.waitForTimeout(600);
 const shots=process.argv.slice(2);
 if(!shots.length) shots.push('');
 for (const [i,code] of shots.entries()){
  if(code)await p.evaluate(code);
  await p.waitForTimeout(300);
  await p.screenshot({path:path.join(process.env.SHOTS||require('os').tmpdir(),'flight'+i+'.png')});
 }
 console.log(await p.evaluate(()=>({size:[canvas.width,canvas.height],time,resources:renderer.info.memory})));
 }finally{await b.close()}
})();
