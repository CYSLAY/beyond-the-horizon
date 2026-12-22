const {pathToFileURL}=require('url'),path=require('path'),assert=require('assert/strict'),fs=require('fs'),os=require('os');
const browser=require('./browser.cjs');
(async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-offline-'));
  const game=path.join(tmp,'Game 独立副本.html');fs.copyFileSync('视界之外.html',game);
  const [b,p]=await browser(1600,900);
  const external=[],errors=[];
  p.on('request',r=>{if(!r.url().startsWith('data:')&&r.url()!==pathToFileURL(game).href)external.push(r.url())});
  p.on('pageerror',err=>errors.push(String(err)));
  try{
    assert.equal(fs.readdirSync(tmp).length,1);
    await p.goto(pathToFileURL(game).href);await p.waitForFunction(()=>document.querySelector('#loading').hidden);
    await p.keyboard.press('o');await p.waitForTimeout(500);
    const old=await p.evaluate(()=>({d:pos.length(),t:time,ready:!failed}));
    assert(old.ready);
    await p.evaluate(()=>{window.dev=gl.getExtension('WEBGL_lose_context');dev.loseContext()});
    await p.waitForFunction(()=>lost);await p.waitForTimeout(330);
    await p.evaluate(()=>dev.restoreContext());await p.waitForFunction(()=>!lost&&!failed);
    await p.waitForTimeout(600);
    const check=await p.evaluate(()=>({err:gl.getError(),d:pos.length(),running:orbit,t:time,ready:!failed}));
    assert.equal(check.err,0);assert(check.running&&check.ready&&check.t>old.t);
    await p.screenshot({path:path.join(os.tmpdir(),'restored-flight.png')});
    assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    console.log('PASS standalone file offline, context restored',check);
  }finally{await b.close();fs.unlinkSync(game);fs.rmdirSync(tmp)}
})();
