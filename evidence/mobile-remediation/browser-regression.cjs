const {chromium, devices}=require('./.ci/node_modules/playwright-core'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'),os=require('node:os'),http=require('node:http'),cp=require('node:child_process');
(async()=>{
 const legacy=process.env.RICE_LEGACY_SHA;
 assert.match(legacy ?? '', /^[0-9a-f]{40}$/, 'RICE_LEGACY_SHA must be a full commit SHA');
 cp.execFileSync('git',['cat-file','-e',legacy+'^{commit}']);
 const root=process.cwd(), profile=fs.mkdtempSync(path.join(os.tmpdir(),'snd-profile-')); let baseline=true;
 const server=http.createServer((req,res)=>{let f=decodeURIComponent(req.url.split('?')[0]).slice(1)||'index.html';try{let bytes=baseline?cp.execFileSync('git',['show',legacy+':'+f],{stdio:['ignore','pipe','ignore']}):fs.readFileSync(path.join(root,f));res.setHeader('Content-Type',({js:'application/javascript',css:'text/css',html:'text/html',webmanifest:'application/manifest+json'})[f.split('.').pop()]||'application/octet-stream');res.end(bytes)}catch{res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 let ctx,p;let desktopMode=false;
 const launch=async(desktop=false)=>{desktopMode=desktop;ctx=await chromium.launchPersistentContext(profile,{...(desktop
   ? {viewport:{width:1280,height:720}}
   : {...devices['Pixel 5'],deviceScaleFactor:1,viewport:{width:390,height:881}}),channel:'chromium',headless:true});p=ctx.pages()[0];p.setDefaultTimeout(6000);p.on('dialog',d=>d.accept());p.on('pageerror',e=>console.error(e))};
 const tap=async(sel)=>{const target=p.locator(sel+':visible').first();if(desktopMode)await target.click();else await target.tap();await p.locator('.er-app[aria-busy=false]').waitFor()};
 const act=(a,v)=>tap('[data-act="'+a+'"]'+(v?'[data-value="'+v+'"]':''));
 const count=async(n)=>{await p.waitForFunction(n=>document.querySelector('#bag-count')?.textContent===String(n),n)};
 const digits=async(s)=>{for(const d of s)await act('key',d)};
 const evidence=path.resolve(process.env.RICE_EVIDENCE_DIR || 'rice-first-evidence','screenshots');fs.mkdirSync(evidence,{recursive:true});
 const shot=async name=>p.screenshot({path:path.join(evidence,name+'.png')});
 try{
 await launch();await p.goto(url);await act('modal','farmer-new');await p.locator('[name=label]').fill('Vụ Đông Xuân');await tap('form button.er-primary');await act('modal','sheet-new');await p.locator('[name=label]').fill('Ruộng nhà · OM 18');await act('price','7350');await p.locator('#tare-choice').selectOption('10');await tap('form button.er-primary');await count(0);await digits('443');await count(1);
 await p.evaluate(async()=>navigator.serviceWorker.ready);await p.reload();await count(1);
 baseline=false;await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()});await p.waitForFunction(async()=>!!(await navigator.serviceWorker.ready).waiting);await p.close();await new Promise(r=>setTimeout(r,900));p=await ctx.newPage();p.setDefaultTimeout(6000);p.on('dialog',d=>d.accept());await p.goto(url);await p.locator('#cursor').waitFor();if(await p.locator('[data-act=takeover]').count())await act('takeover');await count(1);
 assert.match(await p.locator('[data-slot="1"]').getAttribute('aria-label'),/44.3/);
 await act('modal','review');assert.equal(await p.locator('.review-amount strong').innerText(),'324.870 đ');await act('close');
 await p.evaluate(()=>{window.tones=0;const orig=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(...args){tones++;return orig.apply(this,args)}});
 for(let n=2;n<=76;n++){
 const raw=String(435+n%18);
 for(const [i,d] of Array.from(raw).entries()){await act('key',d);if(i<2)assert.equal(await p.locator('.pending strong').innerText(),raw.slice(0,i+1).padEnd(3,'·'))}
 await count(n);if(n===2){
  const board=p.locator('.weigh-board').first();
  assert.equal(await board.locator('header strong').innerText(),'88.0 kg');
  assert.equal(await board.locator('.board-total strong').innerText(),'88.0 kg');
 }if(n===25||n===75){await shot('after-bag-'+n);console.log('PASS visible next cell at boundary',n)}assert.equal(await p.evaluate(()=>tones),Math.floor(n/5));assert.ok(await p.evaluate(()=>{const r=document.querySelector('[aria-pressed=true]').getBoundingClientRect(),s=document.querySelector('.board-scroll').getBoundingClientRect();return r.top>=s.top-1&&r.bottom<=s.bottom+1}),'cell at '+n)
 }
 console.log('PASS baseline update, 76 bags, pending digits, cell visibility and ACK audio');
 await act('hide-keys');await p.locator('.board-scroll').evaluate(el=>el.scrollTop=0);await act('slot','2');await digits('456');await act('confirm','edit');assert.match(await p.locator('[data-slot="2"]').getAttribute('aria-label'),/45.6/);await act('delete');await act('confirm','delete');await count(75);assert.equal(await p.locator('.entry-tools [data-act=undo]').count(),0);await act('slot','2');await digits('456');await count(76);
 assert.ok((await p.locator('.er-columns strong').allTextContents()).every(value=>/^\d+\.\d$/.test(value)));
 await act('slot','77');await act('key','4');await act('key','4');await shot('workspace');await act('key','3');await count(77);await act('hide-keys');await p.locator('.board-scroll').evaluate(el=>el.scrollTop=650);await shot('hidden');const summary=p.locator('.weigh-header .weigh-summary');
 assert.equal(await summary.count(),1);assert.equal(await p.locator('.review-link').count(),0);
 assert.match((await summary.innerText()).replace(/\s+/g,' ').trim(),/^3,415\.1 kg 77 bao Mở chi tiết tính toán$/u);
 assert.deepEqual(await p.locator('.page-total small').allTextContents(),['Bảng 1 - 3','Bảng 4']);
 await p.locator('.page-total').first().scrollIntoViewIfNeeded();
 assert.ok(await p.locator('.page-total').first().evaluate(card=>{
   const ratio=card.offsetWidth/card.parentElement.clientWidth;
   return ratio>=0.60 && ratio<=0.65 && card.firstElementChild.offsetWidth===card.clientWidth && card.scrollWidth===card.clientWidth;
 }));
 await shot('page-total');
 const pageWeights=await p.locator('.page-total strong').allTextContents();
 assert.ok(pageWeights.every(weight=>/^\d{1,3}(?:,\d{3})*\.\d kg$/.test(weight)));
 assert.equal(pageWeights.reduce((sum,weight)=>sum+Number(weight.replace(/[, .]|kg/g,'')),0),34151);
 assert.ok(await p.locator('.weigh-header').evaluate(el=>el.offsetHeight<=94));
 await act('modal','review');const review=await p.locator('.review-detail').innerText();for(const x of ['3,415.1 kg','77','10 bao / 1.0 kg','7.7 kg','3,407.4 kg','7.350 đ/kg','25.044.390 đ'])assert.ok(review.includes(x),x);assert.doesNotMatch(review,/Chênh lệch làm tròn|Khối lượng tính tiền/);await shot('review');await act('close');await act('list');await act('farmer-menu');await act('modal','farmer-edit');await p.locator('[name=label]').fill('Nông hộ Bình An');await p.locator('[name=year]').fill('2027');await tap('form button.er-primary');assert.equal(await p.locator('.farmer-tools').count(),0);await act('farmer-menu');await act('modal','farmer-edit');assert.equal(await p.locator('[name=year]').inputValue(),'2027');await act('close');
 await act('modal','sheet-new');await shot('creation');await p.locator('[name=label]').fill('Ruộng bờ kênh');await tap('form button.er-primary');await count(0);await act('list');assert.equal(await p.locator('.sheet-card').count(),2);await shot('sheets');await act('farmers');await act('modal','farmer-new');await p.locator('[name=label]').fill('Nông hộ Đồng Xanh');await p.locator('[name=year]').fill('2026');await shot('farmer-form');await tap('form button.er-primary');assert.equal(await p.locator('.sheet-card').count(),0);await act('farmers');const card=p.locator('.group-card').first();const text=await card.innerText();assert.match(text,/Tiền đã tính/);assert.match(text,/Còn 1 phiếu chưa tính xong/);assert.match(text,/3,415.1 kg/);assert.doesNotMatch(text,/Đơn giá|Sau bì|1\/2 phiếu/);await shot('farmers');await act('farmer');assert.equal(await p.locator('.sheet-card').count(),2);
 for(const width of [320,360,390,412]){await p.setViewportSize({width,height:width===1280?720:844});await act('open-sheet');await count(77);
 assert.ok(await p.evaluate(()=>{const button=document.querySelector('[data-act=hide-keys]'), header=document.querySelector('.weigh-board header');return button.offsetWidth>=56 && button.offsetHeight>=52 && getComputedStyle(header).backgroundColor==='rgb(23, 73, 50)' && getComputedStyle(header).color==='rgb(255, 255, 255)' && header.offsetHeight>=36}));
 assert.ok(await p.evaluate(()=>{
   const rect=selector=>document.querySelector(selector).getBoundingClientRect();
   const bar=rect('.entry-tools'), digits=rect('#live-entry');
   const hide=rect('[data-act=hide-keys]'), cursor=rect('#cursor');
   return bar.height===56 && Math.abs((digits.left+digits.right-bar.left-bar.right)/2)<1 &&
     hide.right===bar.right && cursor.left===bar.left;
 }));
 const ok=await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&Array.from(document.querySelectorAll('.er-keypad button,.icon-button,.er-grid button')).every(b=>b.offsetHeight>=44&&b.offsetWidth>=44));assert.ok(ok,'targets '+width);assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.er-columns strong')].every(e=>e.scrollWidth<=e.clientWidth+1)),'column width '+width);assert.ok(await p.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('.er-keypad .digit')).fontSize)>=32));await shot('workspace-'+width);await p.evaluate(()=>document.documentElement.style.fontSize='20px');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.evaluate(()=>document.documentElement.style.fontSize='');await act('list')}
 await ctx.close();await launch(true);await p.goto(url);await act('open-sheet');await count(77);
 assert.equal(await p.evaluate(()=>innerWidth),1280);await shot('workspace-1280');await act('list');
 await ctx.close();await launch();await p.goto(url);
 await ctx.setOffline(true);await act('open-sheet');await count(77);await act('key','4');await p.reload();await count(77);assert.equal(await p.locator('#live-entry').innerText(),'4··');await act('key','⌫');await ctx.close();await launch();await ctx.setOffline(true);await p.goto(url);await p.locator('#cursor').waitFor();if(await p.locator('[data-act=takeover]').count())await act('takeover');await count(77);
 await act('modal','settings');const download=p.waitForEvent('download');await act('backup');const backup=path.join(profile,'synthetic-backup.json');await(await download).saveAs(backup);await ctx.close();
 ctx=await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(),'snd-restored-')),{channel:'chromium',headless:true,hasTouch:true});p=ctx.pages()[0];p.on('dialog',d=>d.accept());await p.goto(url);await act('modal','settings');await p.locator('#backup-input').setInputFiles(backup);await act('restore');await p.locator('.group-card').first().waitFor();assert.equal(await p.locator('.group-card').count(),2);await act('farmer');assert.equal(await p.locator('.farmer-tools').count(),0);await act('farmer-menu');await act('modal','farmer-edit');assert.equal(await p.locator('[name=year]').inputValue(),'2027');await act('close');assert.equal(await p.locator('.sheet-card').count(),2);await act('open-sheet');await count(77);console.log('PASS farmer rename/year, isolation, multiple sheets, independent restore');
 await act('list');await act('modal','sheet-new');await p.locator('#tare-choice').selectOption('none');await p.locator('[name=priceText]').fill('7350');await tap('form button.er-primary');await count(0);await digits('445');await count(1);await act('modal','review');assert.match(await p.locator('.review-detail').innerText(),/327\.075 đ/);await act('close');await digits('445');await count(2);await act('modal','review');assert.match(await p.locator('.review-detail').innerText(),/654\.150 đ/);await act('modal','terms');await p.locator('#tare-choice').selectOption('custom');await p.locator('[name=tareKgText]').fill('1');await p.locator('[name=agreedBagCountText]').fill('3');await p.locator('[name=priceText]').fill('1');await tap('form button.er-primary');await act('modal','review');assert.match(await p.locator('.review-detail').innerText(),/2\.000\/3 g/);assert.equal(await p.locator('.review-amount strong').innerText(),'265/3 đ');await act('close');await act('list');await act('open-sheet');await count(77);console.log('PASS direct pricing for fractional kilograms and nonterminating tare and amount');
 await act('list');await act('modal','sheet-new');await tap('form button.er-primary');await count(0);for(let i=1;i<=25;i++){await digits('999');await count(i)}await act('hide-keys');await p.locator('.board-scroll').evaluate(e=>e.scrollTop=0);
 for(const width of [320,360,390,412,1280]){
 await p.setViewportSize({width,height:800});const result=await p.locator('.weigh-board').first().evaluate(board=>{
 const q=s=>[...board.querySelectorAll(s)];const totals=q('.er-columns strong');
 return {labels:q('.column-headings span').map(e=>e.textContent).join(' '),numbers:totals.map(e=>e.textContent),fit:totals.every(e=>{const b=e.parentNode.getBoundingClientRect(),r=e.getBoundingClientRect();return r.left>=b.left+3.5 && r.right<=b.right-3.5}),bagPadding:q('.er-grid button strong').every(e=>{const c=e.parentNode.getBoundingClientRect(),r=e.getBoundingClientRect();return r.left>=c.left+3.5&&r.right<=c.right-3.5}),height:board.offsetHeight,font:getComputedStyle(totals[0]).fontSize,body:document.documentElement.scrollWidth<=innerWidth
 && board.parentNode.scrollWidth===board.parentNode.clientWidth,
 margin:board.getBoundingClientRect().left,
 gap:getComputedStyle(board.querySelector('.er-grid')).columnGap,
 total:board.querySelector('.board-total strong').textContent,
 yellow:getComputedStyle(totals[0].parentNode).backgroundColor}});
 assert.equal(result.labels,'C1 C2 C3 C4 C5');assert.deepEqual(result.numbers,Array(5).fill('499.5'));assert.ok(result.fit && result.body && result.bagPadding,JSON.stringify({width,result}));assert.equal(result.total,'2,497.5 kg');assert.equal(result.yellow,'rgb(249, 229, 160)');assert.equal(result.gap,'2px');
 if(width<=412){assert.ok(result.margin>=4&&result.margin<=6);await shot('board-totals-'+width)}
 assert.ok(result.height>=365 && result.height<=390,'board height '+result.height);console.log('PASS 499.5 kg x 5 columns',width,result.font);
 }
 await p.setViewportSize({width:320,height:800});await p.locator('.board-scroll').evaluate(e=>e.scrollTop=0);await shot('column-totals-320');await act('list');await act('open-sheet');await count(77);
 for(const viewport of [{width:360,height:540},{width:740,height:400}]){
   await p.setViewportSize(viewport);
   await p.locator('.board-scroll').evaluate(el=>{el.scrollTop=0});
   await act('key','4');
   assert.match(await p.locator('#live-entry').innerText(),/^4/);
   assert.ok(await p.evaluate(()=>{
     const board=document.querySelector('.weigh-board'), scroller=document.querySelector('.board-scroll');
     const cell=scroller.querySelector('[aria-pressed=true]').getBoundingClientRect(), view=scroller.getBoundingClientRect();
     return board.offsetHeight>=340 && board.offsetHeight<365 && cell.height>=44 && cell.top>=view.top-1 &&
       cell.bottom<=view.bottom+1 && document.documentElement.scrollWidth<=innerWidth;
   }),JSON.stringify(viewport));
   await shot('short-'+viewport.width+'x'+viewport.height);
   await act('key','⌫');
 }
 await p.setViewportSize({width:390,height:844});
 console.log('PASS compact portrait and landscape, scrolling to the active cell after input');
 await digits('44');await p.evaluate(()=>{const orig=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){if(this.name==='heads'){this.transaction.abort();throw Error('simulated disk error')}return orig.apply(this,args)}});await act('key','3');await p.locator('.er-error').waitFor();await count(77);assert.equal(await p.locator('.pending strong').innerText(),'443');console.log('PASS confirmed edit/delete, group navigation, target sizes, screenshots, offline restart, failed save preserves pending input');
 }catch(error){
   await shot('browser-failure').catch(()=>{});
   throw error;
 }finally{await ctx?.close();server.close();fs.rmSync(profile,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})