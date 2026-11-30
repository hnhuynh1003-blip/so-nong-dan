const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, devices } = require('./.ci/node_modules/playwright-core');
const server = http.createServer((req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    try {
        res.setHeader('Content-Type', {js:'application/javascript', css:'text/css', html:'text/html'}[file.split('.').pop()] || 'application/octet-stream');
        res.end(fs.readFileSync(file));
    } catch { res.writeHead(404).end(); }
});
const locator = (page, act, value) => page.locator(`[data-act="${act}"]${value ? `[data-value="${value}"]` : ''}:visible`).first();
const click = (page,act,value) => locator(page,act,value).click();
const waitCount = (page,n) => page.waitForFunction(n=>document.querySelector('#bag-count')?.textContent===String(n),n);
const speak = (page, transcripts) => page.evaluate(alts=>window.deliver(alts),transcripts);
(async()=>{
    const voice = await import(path.resolve('js/rice-first/voice.js'));
    assert.equal(voice.parseVoice('46,2 kg'),'462');
    assert.equal(voice.parseVoice('46.2'),'462');
    assert.equal(voice.parseVoice('BỐN sáu hai.'),'462');
    assert.equal(voice.parseVoice('không một hai'),'012');
    assert.equal(voice.parseVoice('ba năm bảy'),'357');
    assert.equal(voice.parseVoice('tám chín bốn'),'894');
    for(const bad of ['bốn sáu','bốn sáu hai một','bốn sáu hai bảy tám chín','000','46,22','bốn ô hai']) assert.equal(voice.parseVoice(bad),null);
    for (const spoken of ['cân bao này bốn sáu hai ký nhé','tiếng máy 46,2 kg đây','nông hộ nói, bốn sáu hai!'])
        assert.equal(voice.parseVoice(spoken),'462');
    for (const spoken of ['bốn sáu tiếng máy hai','bốn sáu. hai','462 rồi 463','bốn sáu hai và bảy','1462','-46,2'])
        assert.equal(voice.parseVoice(spoken),null);
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const browser=await chromium.launch({channel:'chromium'});
    try {
        const ctx=await browser.newContext({...devices['Pixel 5'],deviceScaleFactor:1,viewport:{width:390,height:844}});
        await ctx.addInitScript(()=>{
            window.tones=0;
            const orig=OscillatorNode.prototype.start;
            OscillatorNode.prototype.start=function(...args){window.tones++;return orig.apply(this,args)};
            window.sndPack=localStorage.getItem('test-no-local')?'unavailable':'available';
            window.SpeechRecognition=class {
                processLocally=false;
                static async available(){return window.sndPack}
                start(){
                    window.mic=this;
                    const result=this.onresult;
                    window.deliver=(alternatives, final=true)=>{
                        const r=alternatives.map(([transcript,confidence])=>({transcript,confidence}));
                        r.isFinal=final;
                        result({results:[r],resultIndex:0});
                    };
                    queueMicrotask(()=>this.onaudiostart?.());
                }
                abort(){this.aborted=true}
            };
        });
        const page=await ctx.newPage();
        await page.goto('http://127.0.0.1:'+server.address().port);
        await click(page,'modal','farmer-new');
        await page.locator('[name=label]').fill('Nông hộ thử mic');
        await page.locator('form button.er-primary').click();
        await click(page,'modal','sheet-new');
        await page.locator('form button.er-primary').click();
        await waitCount(page,0);
        await ctx.setOffline(true);
        await click(page,'voice');
        await page.waitForFunction(()=>window.mic?.processLocally && !!window.mic.onaudiostart);
        await page.evaluate(()=>{window.incomplete=window.deliver;window.deliver([['bốn sáu',0.96]],false)});
        assert.equal(await locator(page,'voice-edit').isEnabled(),true);
        await click(page,'voice-edit');
        await page.waitForFunction(()=>window.deliver!==window.incomplete);
        await page.evaluate(()=>{window.invalid=window.deliver;window.deliver([['bốn sáu hai bảy',0.999]])});
        await page.waitForFunction(()=>window.deliver!==window.invalid);
        await waitCount(page,0);
        const first=[['bốn sáu hai',0.999],['462',0.995]];
        const height=await page.locator('.voice-dock').evaluate(el=>el.offsetHeight);
        await page.evaluate(()=>{window.firstDelivery=window.deliver;window.deliver([['462',0.999]],false)});
        assert.equal(await locator(page,'voice-confirm').isEnabled(),true);
        assert.equal(await page.evaluate(()=>window.mic.interimResults),true);
        assert.equal(await page.locator('.voice-transcript').innerText(),'462');
        assert.equal(await page.locator('.voice-weight').innerText(),'46.2 kg');
        await page.evaluate(()=>window.deliver([['không rõ '.repeat(20),0.4]],false));
        assert.equal(await page.locator('.voice-dock').evaluate(el=>el.offsetHeight),height);
        assert.equal(await locator(page,'voice-confirm').isEnabled(),false);
        assert.equal(await page.locator('dialog').count(),0);
        assert.equal(await page.locator('.er-keypad').count(),0);
        assert.ok(await page.locator('.board-scroll').isVisible());
        await page.evaluate(()=>window.mic.onspeechend());
        assert.match(await page.locator('.voice-status').innerText(),/Đang xử lý/);
        await page.evaluate(()=>window.deliver([['462',0.999]],false));
        assert.equal(await page.locator('.voice-weight').innerText(),'46.2 kg');
        await page.screenshot({path:path.join(process.env.RICE_EVIDENCE_DIR,'screenshots','voice-confirm-390.png')});
        await click(page,'voice-confirm');
        await waitCount(page,1);
        await page.evaluate(()=>window.firstDelivery([['463',0.999]]));
        await waitCount(page,1);
        await click(page,'voice-settings');
        assert.match(await page.locator('.voice-timing').innerText(),/Interim \d+ ms.*Hết lời \d+ ms.*Final —.*ACK \d+ ms.*Mic lại \d+ ms/);
        await click(page,'voice-settings');
        await page.evaluate(()=>{window.wrong=window.deliver;window.oldMic=window.mic;window.deliver([['431',0.999]],false)});
        await click(page,'voice-edit');
        await page.waitForFunction(()=>window.deliver!==window.wrong && window.oldMic.aborted);
        assert.equal(await page.locator('form[data-form=voice-number]').count(),0);
        assert.match(await page.locator('.voice-position').innerText(),/Bao 2/);
        assert.equal(await page.locator('.voice-weight').innerText(),'—');
        await page.evaluate(()=>window.wrong([['431',0.999]]));
        assert.equal(await locator(page,'voice-confirm').isEnabled(),false);
        await waitCount(page,1);
        await speak(page,[['432',0.999]]);
        await click(page,'voice-confirm');
        await waitCount(page,2);
        assert.match(await page.locator('[data-slot="1"]').innerText(),/46\.2/);
        assert.match(await page.locator('[data-slot="2"]').innerText(),/43\.2/);
        assert.equal(await page.locator('#voice-auto').count(),0);
        await click(page,'voice-settings');
        await page.locator('#voice-auto').check();
        await click(page,'voice-settings');
        await page.evaluate(()=>{
            const result = text => Object.assign([{transcript:text,confidence:.999}],{isFinal:true});
            window.mic.onresult({results:[result('bốn sáu'),result('hai')],resultIndex:1});
        });
        assert.equal(await locator(page,'voice-confirm').isEnabled(),false);
        await click(page,'voice-retry');
        await page.evaluate(()=>{window.quiet=window.deliver;window.deliver([['tiếng máy đang chạy',0.9]])});
        await page.waitForFunction(()=>window.deliver!==window.quiet);
        await waitCount(page,2);
        await speak(page,[['462',0.999],['463',0.99]]);
        assert.match(await page.locator('.voice-status').innerText(),/Nhiều cách hiểu/);
        assert.equal(await locator(page,'voice-confirm').isEnabled(),false);
        await waitCount(page,2);
        await page.evaluate(()=>window.wrong=window.deliver);
        await click(page,'voice-edit');
        await page.waitForFunction(()=>window.deliver!==window.wrong);
        await page.evaluate(()=>window.wrong([['463',0.999]]));
        assert.match(await page.locator('.voice-position').innerText(),/Bao 3/);
        await speak(page,[['462',0.999]]);
        await waitCount(page,2);
        await click(page,'voice-confirm');
        await waitCount(page,3);
        await speak(page,[['bốn sáu',0.999],['462',0.998]]);
        assert.equal(await locator(page,'voice-confirm').isEnabled(),false);
        assert.equal(await page.locator('.voice-transcript').innerText(),'bốn sáu');
        await click(page,'voice-retry');
        await speak(page,[['tiếng máy rồi cân bốn sáu hai nhé',0.999],['462',0.995]]);
        await waitCount(page,3);
        assert.equal(await locator(page,'voice-confirm').isEnabled(),true);
        await click(page,'voice-confirm');
        await waitCount(page,4);
        for(let n=5;n<=5;n++){
            await speak(page,[['462',0.999]]);
            await waitCount(page,n);
        }
        assert.match(await page.locator('.voice-position').innerText(),/Bao 6/);
        assert.equal(await page.evaluate(()=>window.tones),1);
        await page.evaluate(()=>{
            window.stale=window.deliver;
            Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
            document.dispatchEvent(new Event('visibilitychange'));
            window.stale([['462',0.999],['462',0.995]]);
        });
        await waitCount(page,5);
        await page.evaluate(()=>{delete document.visibilityState;window.dispatchEvent(new Event('focus'))});
        await click(page,'voice-retry');
        await page.evaluate(()=>window.mic.onerror({error:'audio-capture'}));
        assert.match(await page.locator('.voice-status').innerText(),/Mic đang bận/);
        await click(page,'voice-keyboard');
        for(const digit of '456')await click(page,'key',digit);
        await waitCount(page,6);
        await ctx.setOffline(false);
        await page.evaluate(()=>localStorage.setItem('test-no-local','1'));
        await page.reload();
        await waitCount(page,6);
        await click(page,'voice');
        assert.equal(await page.locator('[data-act=voice-online]').count(),0);
        assert.equal(await page.evaluate(()=>!!window.mic),false);
        await page.locator('.voice-pad').waitFor();
        if(!await page.locator('#voice-cloud').count())await click(page,'voice-settings');
        await page.locator('#voice-cloud').click();
        await page.waitForFunction(()=>window.mic?.processLocally===false);
        await page.evaluate(()=>{window.stale=window.deliver});
        await ctx.setOffline(true);
        await page.evaluate(()=>{window.dispatchEvent(new Event('offline'));window.stale([['462',0.999],['462',0.995]])});
        assert.match(await page.locator('.voice-status').innerText(),/Mất mạng/);
        await waitCount(page,6);
        await ctx.setOffline(false);
        await page.evaluate(()=>window.dispatchEvent(new Event('online')));
        await page.waitForFunction(()=>window.deliver!==window.stale);
        await click(page,'voice-keyboard');
        await click(page,'key','7');
        await click(page,'voice');
        assert.match(await page.locator('.voice-weight').innerText(),/7··/);
        await click(page,'voice-keyboard');
        assert.equal(await page.locator('#live-entry').innerText(),'7··');
        await click(page,'key','⌫');
        assert.equal(await page.locator('.voice-pad').count(),0);
        await page.reload();
        await waitCount(page,6);
        console.log('PASS simulated manual/edit/auto/ambiguity/duplicate protection, offline local selection, five durable bags and column advance, lock/mic/network interruption and keyboard fallback');
    } finally { await browser.close();server.close(); }
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
