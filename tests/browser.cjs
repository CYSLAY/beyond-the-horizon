const {chromium} = require(process.env.PW || 'playwright');
module.exports = async (w=1440,h=900,scale=1)=>{
 const b=await chromium.launch({channel:"chrome",headless:true,args:['--enable-gpu','--disable-background-timer-throttling']});
 const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:scale,offline:true});
 p.on('pageerror',err=>console.error(err));p.on('console',msg=>console.log(msg.text().slice(0,3600)));
 p.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))console.error('NONLOCAL',r.url().slice(0,128))});
 return [b,p];
};
if (require.main===module) module.exports().then(async([b,p])=>{
 console.log(await p.evaluate(()=>{let gl=document.createElement('canvas').getContext('webgl2');return gl&&[gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),gl.getSupportedExtensions()]}));await b.close();
});
