const { chromium, devices } = require('./.ci/node_modules/playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    try {
        res.setHeader('Content-Type', { js:'application/javascript', html:'text/html', css:'text/css' }[name.split('.').pop()] || 'application/octet-stream');
        res.end(fs.readFileSync(name));
    } catch {
        res.writeHead(404).end();
    }
});
const button = (page, action, value) => page.locator(`[data-act="${action}"]${value ? `[data-value="${value}"]` : ''}:visible`).first();
async function act(page, action, value) {
    await button(page, action, value).click();
    await page.locator('.er-app[aria-busy=false]').waitFor();
}
async function form(page, name) {
    await page.locator(`form[data-form="${name}"] button:not([type=button])`).click();
    await page.locator('.er-app[aria-busy=false]').waitFor();
}
async function farmer(page, name) {
    await act(page, 'modal', 'farmer-new');
    await page.locator('[name=label]').fill(name);
    await form(page, 'farmer-new');
    await page.locator('.farmer-summary').waitFor();
}
async function sheet(page, name, price, tare, raw) {
    await act(page, 'modal', 'sheet-new');
    await page.locator('[name=label]').fill(name);
    await page.locator('[name=priceText]').fill(price);
    await page.locator('#tare-choice').selectOption(tare);
    if (tare === 'custom') {
        await page.locator('[name=agreedBagCountText]').fill('1');
        await page.locator('[name=tareKgText]').fill('1');
    }
    await form(page, 'sheet-new');
    for (const digit of raw) await act(page, 'key', digit);
    await page.waitForFunction(() => document.querySelector('#bag-count')?.textContent === '1');
    await act(page, 'list');
}
async function confirm(page, count) {
    await page.locator('form[data-form=destroy]').waitFor();
    assert.match(await page.locator('dialog').innerText(), count);
    await page.locator('form[data-form=destroy] button').click();
    assert.ok(await page.locator('form[data-form=destroy]').isVisible(), 'confirmation must be explicit');
    await page.locator('[name=ack]').check();
    await form(page, 'destroy');
    await page.locator('form[data-form=destroy]').waitFor({state:'detached'});
}
const totals = page => page.locator('.farmer-summary dd').allTextContents();
async function dataMenu(page) {
    await act(page,'modal','settings');
    await act(page,'modal','data-management');
}
async function db(page) {
    return page.evaluate(async () => {
        const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('snd-rice-first-v1');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        const names = ['heads','journal','receipts','archives'];
        try{
            const tx = db.transaction(names);
            return Object.fromEntries(await Promise.all(names.map(name => new Promise((resolve,reject) => {
                const req = tx.objectStore(name).getAll();
                req.onsuccess=()=>resolve([name,req.result]);
                req.onerror=()=>reject(req.error);
            }))));
        } finally { db.close(); }
    });
}
async function cannotReplay(page, head) {
    const result = await page.evaluate(async expected => {
        const url = new URL('store.js',document.querySelector('script[type=module]').src);
        const {LocalStore}=await import(url);
        const store=new LocalStore();
        await store.open();
        try{
            const state=structuredClone(expected.state);
            state.route='home';state.groupId=null;state.sheetId=null;
            await store.commit(expected,state,'Stale replay');
            return 'committed';
        }catch(e){return e.message}finally{store.db.close()}
    }, head);
    assert.equal(result,'STALE_WRITER_OR_VERSION');
}
(async()=>{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port;
    const browser=await chromium.launch({channel:'chromium'});
    try{
        const ctx=await browser.newContext({...devices['Pixel 5'],deviceScaleFactor:1,viewport:{width:390,height:881}});
        const page=await ctx.newPage();
        page.on('dialog',dialog=>dialog.accept());
        await page.goto(url);
        await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
        await farmer(page,'Nông hộ giả lập');
        assert.deepEqual(await totals(page),['—','0','—']);
        await sheet(page,'Giá 7000','7000','none','445');
        await sheet(page,'Giá 8000','8000','custom','442');
        assert.deepEqual(await totals(page),['87.7','2','657.100']);
        await sheet(page,'Thiếu điều kiện','','','450');
        assert.deepEqual(await totals(page),['87.7 *','3','657.100 *']);
        assert.equal(await page.locator('.farmer-summary p').count(),1);
        const dir=path.join(process.env.RICE_EVIDENCE_DIR,'screenshots');
        await page.screenshot({path:path.join(dir,'farmer-totals-390.png'),fullPage:true});
        const old=(await db(page)).heads.find(h=>h.mode==='practice');
        await page.getByRole('button',{name:'Tùy chọn phiếu Giá 8000',exact:true}).click();
        await act(page,'request-delete');
        await confirm(page,/1 phiếu cân · 1 bao/);
        assert.deepEqual(await totals(page),['44.5 *','2','311.500 *']);
        await cannotReplay(page,old);
        await page.reload();
        await page.locator('.farmer-summary').waitFor();
        assert.deepEqual(await totals(page),['44.5 *','2','311.500 *']);
        await page.evaluate(()=>{
            Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});
            document.dispatchEvent(new Event('visibilitychange'));
        });
        const other=await ctx.newPage();
        await other.goto(url);
        await other.locator('.farmer-summary').waitFor();
        await other.bringToFront();
        await act(other,'farmer-menu');
        await act(other,'request-delete');
        await confirm(other,/2 phiếu cân · 2 bao/);
        await other.locator('.empty-list').waitFor();
        await page.bringToFront();
        await page.evaluate(()=>{
            delete document.visibilityState;
            window.dispatchEvent(new Event('focus'));
        });
        await page.locator('.empty-list').waitFor();
        await other.close();
        assert.equal(await page.locator('.group-card').count(),0);
        await farmer(page,'Kho thực hành còn lại');
        await sheet(page,'Phiếu thực hành','7000','none','411');
        const practiceBefore=(await db(page)).heads.find(h=>h.mode==='practice');
        await act(page,'modal','settings');
        await act(page,'switch','ledger');
        await farmer(page,'Kho thật giả lập');
        await sheet(page,'Phiếu thật','8000','none','500');
        await dataMenu(page);
        await act(page,'request-reset','ledger');
        const download=page.waitForEvent('download');
        await act(page,'destructive-backup');
        const backup=await (await download).path();
        await act(page,'close');
        await act(page,'modal','settings');
        await page.locator('#backup-input').setInputFiles(backup);
        await act(page,'restore');
        assert.ok((await db(page)).archives.some(h=>h.mode==='ledger'));
        await dataMenu(page);
        await act(page,'request-reset','ledger');
        const stale=(await db(page)).heads.find(h=>h.mode==='ledger');
        await page.screenshot({path:path.join(dir,'reset-real-390.png')});
        await confirm(page,/1 phiếu cân · 1 bao/);
        await cannotReplay(page,stale);
        let records=await db(page);
        assert.deepEqual(records.heads.find(h=>h.mode==='practice').state,practiceBefore.state);
        assert.equal(records.heads.find(h=>h.mode==='ledger').version,0);
        for(const key of ['journal','receipts','archives']) assert.ok(records[key].every(item=>item.mode!=='ledger'));
        await page.reload();
        await page.locator('.empty-list').waitFor();
        await act(page,'modal','settings');
        await page.locator('#backup-input').setInputFiles(backup);
        await act(page,'restore');
        await act(page,'farmer');
        assert.deepEqual(await totals(page),['50.0','1','400.000']);
        await dataMenu(page);
        await act(page,'request-reset','practice');
        await confirm(page,/1 phiếu cân · 1 bao/);
        records=await db(page);
        assert.ok(records.heads.find(h=>h.mode==='ledger').state.ledger.groups.length===1);
        assert.ok(records.heads.find(h=>h.mode==='practice').state.ledger.groups.length===0);
        for(const key of ['journal','receipts','archives']) assert.ok(records[key].every(item=>item.mode!=='practice'));
        await ctx.setOffline(true);
        await page.reload();
        await page.locator('.empty-list').waitFor();
        console.log('PASS exact mixed-price/tare totals, incomplete and empty states, deletion, stale replay, scope isolation, backup restore, and offline restart');
    } finally {
        await browser.close();
        server.close();
    }
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
