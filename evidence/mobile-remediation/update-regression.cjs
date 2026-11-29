const {chromium}=require('./.ci/node_modules/playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
let stage=0;
const worker=fs.readFileSync('sw.js','utf8');
const version=worker.match(/^const BUILD=['"]([\w.-]+)['"];/m)?.[1];
assert.ok(version,'The service worker must declare a release identifier');
const next=version+'.ci-next';
const app=fs.readFileSync('js/rice-first/app.js','utf8').replaceAll('\r\n','\n');
assert.ok(app.includes(version),'The app must declare the same release identifier');
const upgraded=app.replaceAll(version,next);
const server=http.createServer((req,res)=>{try{
 const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
 let bytes=fs.readFileSync(name);
 if(stage && name==='sw.js')bytes=bytes.toString().replace(version,next).replace(hash(app),hash(upgraded));
 if(stage && name==='js/rice-first/app.js')bytes=stage===1?'broken':upgraded;
 res.setHeader('Content-Type',({'html':'text/html','css':'text/css','js':'application/javascript'})[name.split('.').pop()]||'application/octet-stream');res.end(bytes)
}catch{res.writeHead(404);res.end()}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch();try{
 const ctx=await browser.newContext({hasTouch:true,viewport:{width:360,height:800}});ctx.setDefaultTimeout(9000);
 await ctx.addInitScript(()=>{window.SpeechRecognition=class {processLocally=false;static async available(){return 'available'}start(){window.recognition=this}abort(){}}});
 const a=await ctx.newPage();await a.goto(url);await a.evaluate(async()=>{await navigator.serviceWorker.ready});await a.reload();
 const btn=(p,act,v)=>p.locator('[data-act="'+act+'"]'+(v?'[data-value="'+v+'"]':'')).first();
 const tap=async(p,act,v)=>{await btn(p,act,v).tap();await p.locator('.er-app[aria-busy=false]').waitFor()};
 const number=async(p,digits)=>{for(const d of digits)await tap(p,'key',d)};
 await tap(a,'modal','farmer-new');await a.locator('[name=label]').fill('Test');await a.locator('form button').tap();await tap(a,'modal','sheet-new');await a.locator('form button.er-primary').tap();await a.locator('#cursor').waitFor();await number(a,'441');await number(a,'4');
 const b=await ctx.newPage();await b.goto(url);await b.bringToFront();await b.locator('#cursor').waitFor();await b.waitForFunction(()=>document.querySelector('#live-entry')?.textContent==='4··');console.log('focus',await a.evaluate(()=>[document.hasFocus(),document.visibilityState]),await b.evaluate(()=>[document.hasFocus(),document.visibilityState]));
 assert.equal(await b.locator('#live-entry').innerText(),'4··');await number(b,'42');assert.equal(await b.locator('#bag-count').innerText(),'2');
 // Explicit lifecycle events also exercise hidden-page retry paths in headless Chromium.
 await a.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'))});
 await b.waitForTimeout(3200);await number(b,'443');assert.equal(await b.locator('#bag-count').innerText(),'3');
 stage=1;await b.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;await reg.update();const sw=reg.installing;if(sw)await new Promise(r=>sw.addEventListener('statechange',()=>{if(sw.state==='redundant')r()}))});assert.equal(await b.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting),false);console.log('PASS focused recovery, background fencing, corrupt release rejected');
 await tap(b,'voice');await b.waitForFunction(()=>!!window.recognition);stage=2;
 await b.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;await reg.update()});
 await b.waitForFunction(async()=>!!(await navigator.serviceWorker.ready).waiting);await b.waitForTimeout(3000);
 assert.ok(await b.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting));
 await b.evaluate(()=>{const r=[{transcript:'441'}];r.isFinal=true;window.recognition.onresult({results:[r]})});
 await b.locator('[data-act=voice-confirm]').waitFor();await b.waitForTimeout(2700);assert.ok(await b.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting));const handedOff=await b.evaluate(() => {
     document.querySelector('[data-act=voice-keyboard]').click();
     const draft=document.querySelector('#live-entry').textContent;
     document.querySelector('[data-act=key][data-value="⌫"]').click();
     return draft;
 });
 assert.equal(handedOff,'441');await b.waitForTimeout(2700);assert.equal(await b.locator('#live-entry').innerText(),'44·');console.log('PASS update deferred for voice and confirmation and pending digits');
 assert.ok(await b.evaluate(version=>document.querySelector('script[type=module]').src.includes('/'+version+'/'),version));
 await b.evaluate(async()=>{const {LocalStore}=await import(new URL('store.js',document.querySelector('script[type=module]').src));const fn=LocalStore.prototype.commit;LocalStore.prototype.commit=async function(...args){await new Promise(r=>window.releaseSave=r);return fn.apply(this,args)}});
 await btn(b,'key','4').tap();console.log('after third',await b.evaluate(()=>[document.querySelector('#live-entry')?.textContent,document.querySelector('#bag-count')?.textContent,document.querySelector('.er-error')?.textContent,document.querySelector('[data-act=key]')?.disabled,document.querySelector('script[type=module]').src]));await b.waitForFunction(()=>!!window.releaseSave);await b.waitForTimeout(3100);assert.ok(await b.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting));await b.evaluate(()=>releaseSave());
 // The old tab's volatile display may be stale after handoff; focusing it must reconcile the draft.
 await a.evaluate(()=>delete document.visibilityState);await a.bringToFront();await a.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await a.waitForFunction(()=>document.querySelector('#bag-count')?.textContent==='4');
 for(const p of [a,b])await p.waitForFunction(v=>document.querySelector('script[type=module]')?.src.includes('/'+v+'/'),next,{timeout:20000});
 await a.bringToFront();await a.waitForFunction(()=>document.querySelector('#bag-count')?.textContent==='4');await tap(a,'modal','settings');assert.ok((await a.locator('.release-version').innerText()).includes(next));assert.ok(await a.evaluate(build=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/js/') && r.name.endsWith('.js')).every(r=>r.name.includes('/__snd__/'+build+'/')),next));await tap(a,'close');await ctx.setOffline(true);await a.reload();await a.locator('#cursor').waitFor();assert.equal(await a.locator('#bag-count').innerText(),'4');
 console.log('PASS two open tabs updated coherently after pending input and save ACK, pinned assets, settings version, offline data');
 }finally{await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1})
