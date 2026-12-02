/** Dependency-free practice renderer of the recovered ER-03 interaction and Field Ledger CSS. */
import { LIMIT, layout, boardPositions, validRaw } from '../early-release/working.js';
import { groupSnapshot, applyTerms, errorCode, mass as exactMass, money, integerText } from '../early-release/preview.js';
import { riceSheetPreview as sheetPreview, riceGroupPreview as groupPreview } from './calculation.js';
import { convertMass } from '../modules/shared/exact-arithmetic/index.js';
import { LocalStore, newIds, jsonClone, materialize, MAX_BACKUP, MAX_EVENTS } from './store.js';
import { voiceSupported, localVoiceStatus, installLocalVoice, listen, armSound, savedSound } from './voice.js';
const root = document.getElementById('app');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = '<svg class="leaf" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 26C5 10 15 5 27 5c0 13-5 21-18 21M4 30 20 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const errMap = { EXCESS_TARE: 'Bì vượt tổng gộp. Kiểm tra lại trừ bì.', INVALID_RAW: 'Nhập đúng 3 số, khác 000.', INVALID_TARE_KG: 'Kg bì phải lớn hơn 0, tối đa 3 số lẻ.', INVALID_POSITIVE_INTEGER: 'Nhập số nguyên dương, tối đa 12 chữ số.', BUFFER_PENDING: 'Ghi hoặc xóa số đang nhập trước.', STALE_WRITER_OR_VERSION: 'Phiên nhập đã thay đổi. Mở lại để kiểm tra, không nhập trùng.', OUTCOME_UNKNOWN_REOPEN: 'Chưa xác định kết quả ghi. Mở lại và đối chiếu bao trước khi nhập tiếp.', INVALID_GROUP: 'Nhập tên nhóm và năm gồm 4 chữ số.', INVALID_LABEL: 'Nhập tên phiếu.', RESOURCE_LIMIT: 'Đã đạt giới hạn kỹ thuật. Không tự chia phiếu.', UNDO_CREATE_BLOCKED: 'Chỉ hoàn tác tạo nhóm/phiếu còn trống.', VOICE_OFFLINE_UNAVAILABLE: 'Thiết bị chưa hỗ trợ nhận dạng tiếng Việt tại chỗ.' };
const message = (e) => e?.name === 'QuotaExceededError'
    ? 'Bộ nhớ trình duyệt không đủ. Thao tác chưa được xác nhận. Kiểm tra và sao lưu dữ liệu đã ghi.'
    : e?.message === 'BACKUP_SIZE_LIMIT'
    ? 'Tệp sao lưu vượt giới hạn 128 MiB.'
    : e?.message === 'HISTORY_LIMIT_EXPORT_FIRST'
    ? 'Kho đã đạt giới hạn lịch sử. Hãy sao lưu trước khi tiếp tục sử dụng kho khác.'
    : errMap[errorCode(e)] ?? (e instanceof Error ? errMap[e.message] ?? e.message : String(e));
let store, head, ledger, mode = 'practice', writable = false, busy = false, buffer = '', error = '', notice = '', modal = '', formDraft = {}, preview = null, groupResult = null, calcError = '', groupError = '', offlineReady = false, history = [], selectedHistory = null, backup = null, backupFile = '', soundOn = true, archives = [];
let storageStatus = {}, storageRequest = '';
const storageUnits = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const mib = bytes => storageUnits.format(bytes / (1024 * 1024)) + ' MiB';
function storageWarning() {
    const { usage, quota } = storageStatus;
    const remaining = quota - usage;
    if (quota > 0 && (usage / quota >= 0.9 || remaining < 32 * 1024 * 1024))
        return 'Bộ nhớ trình duyệt sắp đầy. Hãy sao lưu dữ liệu.';
    if (head?.version >= MAX_EVENTS * 0.9)
        return 'Kho sắp đạt giới hạn lịch sử. Hãy sao lưu dữ liệu.';
    return '';
}
function storageDetails() {
    const { usage, quota, usageDetails, persistent } = storageStatus;
    return '<p>Dung lượng trình duyệt báo cho địa chỉ web này: '+(Number.isFinite(usage)?mib(usage):'—')+
        ' / '+(Number.isFinite(quota)?mib(quota):'—')+'</p>'+
        (Number.isFinite(usageDetails?.indexedDB)?'<p>IndexedDB: '+mib(usageDetails.indexedDB)+'</p>':'')+
        '<p>Lưu trữ lâu dài: '+(persistent===true?'Đã cấp':persistent===false?'Chưa cấp':'Chưa xác định')+'</p>'+
        '<p>Giới hạn mỗi kho: '+storageUnits.format(LIMIT.slots)+' vị trí có bản ghi, tối đa '+storageUnits.format(LIMIT.sheets)+' phiếu mỗi nông dân. Lịch sử: '+storageUnits.format(head?.version??0)+' / '+storageUnits.format(MAX_EVENTS)+' thay đổi.</p>'+
        (storageWarning()?'<p class="er-warning">'+esc(storageWarning())+'</p>':'');
}
function showStorageStatus() {
    const details=root.querySelector('#storage-details');
    if(details)details.innerHTML=storageDetails();
    const warning=root.querySelector('#storage-warning');
    if(warning){warning.textContent=storageWarning();warning.hidden=!warning.textContent;}
}
async function refreshStorageStatus() {
    const storage=navigator.storage;
    const [estimate,persisted]=await Promise.allSettled([storage?.estimate?.(),storage?.persisted?.()]);
    if(estimate.status==='fulfilled')Object.assign(storageStatus,estimate.value);
    if(persisted.status==='fulfilled')storageStatus.persistent=persisted.value;
    showStorageStatus();
}
let selected, sheet, destruction;
const scopeLabel = scope => scope === 'practice' ? 'dữ liệu thực hành' : 'dữ liệu thật';
const state = () => head.state;
function refreshModels() { ledger = materialize(head.state, newIds()); selected = ledger.groups.find(g => g.groupId === state().groupId); sheet = selected?.sheets.find(s => s.sheetId === state().sheetId); preview = null; groupResult = null; calcError = ''; groupError = ''; try {
    if (sheet)
        preview = sheetPreview(sheet.content());
}
catch (e) {
    calcError = message(e);
} if (selected)
    try {
        groupResult = groupPreview(groupSnapshot(selected));
    }
    catch (e) {
        groupError = message(e);
    } }
const btn = (act, label, cls = '', disabled = false, value = '', aria = '') => `<button type="button" data-act="${esc(act)}"${value ? ` data-value="${esc(value)}"` : ''}${cls ? ` class="${esc(cls)}"` : ''}${disabled ? ' disabled' : ''}${aria ? ` aria-label="${esc(aria)}"` : ''}>${esc(label)}</button>`;
const releaseVersion='2026.12.02.2';
let installPrompt=null;
window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();installPrompt=event;
    if(head && ['settings','welcome','install'].includes(modal) && !busy)render();
});
window.addEventListener('appinstalled',()=>{installPrompt=null;});
let updateFrozen=false;
let checkAppUpdate=async()=>{};
let updateMessage='';
let voiceLocal='unavailable', voiceSession=null;
const voiceMs=(from,to)=>Number.isFinite(from)&&Number.isFinite(to)?Math.round(to-from)+' ms':'—';
function voiceTiming(timing) {
    if(!timing)return '';
    const {start,interim,speechEnd,final,save,ack,restart}=timing;
    return `<p class="voice-timing">Interim ${voiceMs(start,interim)} · Hết lời ${voiceMs(start,speechEnd)} · Final ${voiceMs(speechEnd,final)} · ACK ${voiceMs(save,ack)} · Mic lại ${voiceMs(ack,restart)}</p>`;
}
const voiceErrors={
    'not-allowed':'Mic chưa được cấp quyền. Kiểm tra quyền Micrô của trang và của Chrome trong Android.',
    'service-not-allowed':'Thiết bị không cho phép dịch vụ nhận dạng.',
    'audio-capture':'Mic đang bận hoặc không dùng được.',
    'network':'Mất kết nối với dịch vụ nhận dạng.',
    'timeout':'Hết thời gian nghe. Chạm mic để thử lại.',
    'no-speech':'Chưa nghe được ba chữ số.',
    'language-not-supported':'Thiết bị chưa hỗ trợ tiếng Việt.',
    'aborted':'Mic đã bị ngắt.'
};
const foreground=()=>document.visibilityState==='visible' && document.hasFocus();
const dis = () => busy || !writable || updateFrozen;
function fenced(operation) {
    return navigator.locks ? navigator.locks.request('snd-rice-write-'+mode,operation) : operation();
}
// Gross weights are sums of bags recorded in exact tenths of a kilogram.
const grossInteger = new Intl.NumberFormat('en-US');
function grossKilograms(grams) {
    const tenths=BigInt(grams.numerator)/(BigInt(grams.denominator)*100n);
    return `${grossInteger.format(tenths/10n)}.${tenths%10n}`;
}
function mass(value) {
    const formatted = exactMass(value);
    if (!formatted.endsWith(' kg')) return formatted;
    const [whole, fraction='0'] = formatted.slice(0,-3).split(',');
    return whole.replaceAll('.',',')+'.'+fraction+' kg';
}
const rawWeightDisplay = raw => validRaw(raw) ? boardWeight(raw)+' kg' : '—';
function sheetRows(p, err=calcError) {
    const rows=[['Số bao',p?.count??'—'],['Tổng gộp',mass(p?.grossGram??null)],['Trừ bì',mass(p?.tareGram??null)],['Sau trừ bì',mass(p?.physicalNetGram??null)],['Đơn giá',p?.priceVndPerKg?integerText(p.priceVndPerKg)+' đ/kg':'—']];
    rows.push(['Thành tiền tính lại',money(p?.amountVnd??null)]);
    const note=err || (!p?'Chưa tính được':({EMPTY:'Chưa có bao',MISSING_TARE:'Chưa có tỷ lệ bì',MISSING_PRICE:'Chưa có đơn giá'}[p.completeness]??''));
    return '<dl class="er-rows">'+rows.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')+'</dl>'+(note?`<p class="${err?'er-error':'er-warning'}">${esc(note)}</p>`:'');
}
function groupRows() { const p = groupResult; if (!p)
    return `<p class="er-error">${esc(groupError || 'Chưa tính được nhóm')}</p>`; const a = p.coverage.amountVnd; return `<dl class="er-rows"><div><dt>Số phiếu</dt><dd>${p.sheets.length}</dd></div><div><dt>Số bao</dt><dd>${p.count}</dd></div><div><dt>Tổng gộp</dt><dd>${esc(mass(p.grossGram))}</dd></div><div><dt>Thành tiền · nhóm${a.completeness === 'PARTIAL' ? `<small>Đã tính ${a.knownSheetCount} phiếu: ${esc(money(a.knownSubtotal))} · Thiếu ${a.missingSheetCount}</small>` : ''}</dt><dd>${esc(money(a.completeValue))}</dd></div>${['tareGram', 'physicalNetGram'].map((k, i) => { const a = p.coverage[k]; return `<div><dt>${['Trừ bì', 'Sau trừ bì'][i]}${a.completeness === 'PARTIAL' ? `<small>Đã tính ${a.knownSheetCount} phiếu: ${esc(mass(a.knownSubtotal))} · Thiếu ${a.missingSheetCount}</small>` : ''}</dt><dd>${esc(mass(a.completeValue))}</dd></div>`; }).join('')}</dl>`; }
let listOpen = true, keyboardOpen = true, focusCell = false;
function preference(key, fallback) {
    try { return JSON.parse(localStorage.getItem('snd-ui-' + key)) ?? fallback; } catch { return fallback; }
}
function remember(key, value) {
    try { localStorage.setItem('snd-ui-' + key, JSON.stringify(value)); } catch {}
}
soundOn = preference('sound', true);
function termsForm(t = {}) {
    const choice = formDraft.choice ?? (t.noTare ? 'none' : t.hasTare ? (t.tareKgText==='1' && ['10','20'].includes(t.agreedBagCountText)?t.agreedBagCountText:'custom') : '');
    const prices = preference('prices', ['7000','7350','7500']);
    const recent = preference('recent-price', '');
    return field('priceText','Đơn giá (đ/kg)',formDraft.priceText ?? t.priceText ?? '',12,'numeric') +
        '<div class="chips">' + [...new Set([recent,...prices].filter(Boolean))].map(n=>btn('price',(n===recent?'Gần nhất · ':'')+integerText(n),'',false,n)).join('') + '</div>' +
        '<label>Trừ bì<select name="choice" id="tare-choice">' +
        [['','Chưa xác định'],['none','Không trừ bì'],['10','10 bao / 1 kg'],['20','20 bao / 1 kg'],['custom','Tỷ lệ khác']].map(([v,n])=>`<option value="${v}" ${v===choice?'selected':''}>${n}</option>`).join('') +
        '</select></label><div id="tare-fields" '+(choice==='custom'?'':'hidden')+'>'+field('agreedBagCountText','Số bao',formDraft.agreedBagCountText ?? t.agreedBagCountText ?? '',12,'numeric')+field('tareKgText','Khối lượng bì (kg)',formDraft.tareKgText ?? t.tareKgText ?? '',13,'decimal')+'</div>';
}
function readTerms(d) {
    const preset = ['10','20'].includes(d.choice);
    return {hasTare:preset || d.choice==='custom', ...(d.choice==='none'?{noTare:true}:{}),
        agreedBagCountText:preset?d.choice:d.choice==='custom'?d.agreedBagCountText:'',
        tareKgText:preset?'1':d.choice==='custom'?d.tareKgText:'', priceText:d.priceText.trim()};
}
let farmerId = null;
const currentFarmer = () => ledger.groups.find(g => g.groupId === farmerId);
let createdOn = new Map();
const shortDate = new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'});
function loadDates() {
    const generation=head.generation;
    createdOn=new Map();
    void store.creationDates(head).then(dates=>{
        if(head.generation!==generation)return;
        for(const [id,date] of dates) createdOn.set(id,date);
        if(dates.size && listOpen && !modal && !busy) render();
    }).catch(()=>{});
}
const dateFor=id=>createdOn.has(id)?shortDate.format(new Date(createdOn.get(id))):'';

const glyphs = {
    pencil:"M4 16 16 4l4 4L8 20H4z M13 7l4 4",
    back:'M14 5l-7 7 7 7', forward:'m9 6 6 6-6 6', down:'m6 9 6 6 6-6',
    hide:'M3 5h18v11H3z M7 9h1m3 0h1m3 0h1 M8 19l4 3 4-3',
    erase:'m9 5-7 7 7 7h12V5z M11 9l6 6m0-6-6 6',
    mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v4m-4 0h8',
    more:'M12 5h.01M12 12h.01M12 19h.01',
    settings:'M3 6h8m4 0h6M3 12h2m4 0h12M3 18h12m4 0h2 M11 3v6M7 9v6m10 0v6',
    folder:'M3 6h7l2 3h9v11H3z', sheet:'M5 3h14v18H5z M8 8h8M8 12h8m-8 4h5'
};
const svg = name => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;
function iconButton(act, name, label, disabled=false, value='') {
    return `<button type="button" class="icon-button" data-act="${act}" data-value="${esc(value)}" aria-label="${esc(label)}" ${disabled?'disabled':''}>${svg(name)}</button>`;
}
const priceLabel = value => value ? integerText(value)+' đ/kg' : '—';
function tareAgreement(terms) {
    if (terms.noTare) return 'Không trừ bì';
    if (!terms.hasTare) return 'Chưa xác định';
    return integerText(terms.agreedBagCountText)+' bao / '+(terms.tareKgText.includes('.') ? terms.tareKgText : terms.tareKgText+'.0')+' kg';
}
function exactKilograms(value) {
    const formatted = mass(value);
    if (!formatted.endsWith(' g')) return formatted.replace(/ kg$/, '');
    const {numerator, denominator} = convertMass(value, 'g', 'kg');
    return integerText(numerator)+'/'+integerText(denominator);
}
let needsForegroundClaim=false;
function saveSession() {
    if (!head || !writable || busy || !foreground()) return;
    remember('session-'+mode,{generation:head.generation, listOpen, farmerId, keyboardOpen,
        sheetId:sheet?.sheetId, revision:sheet?.revisionId, position:sheet?.position, buffer});
}
function recoverSession() {
    const saved=preference('session-'+mode,null);
    const matches=saved?.generation===head.generation;
    listOpen=matches?saved.listOpen!==false:state().route!=='weigh';
    farmerId=matches?saved.farmerId:state().groupId;
    if (farmerId && !ledger.groups.some(g=>g.groupId===farmerId)) farmerId=null;
    if(!sheet || state().route!=='weigh')listOpen=true;
    keyboardOpen=!matches || saved.keyboardOpen!==false;
    if(matches && !listOpen && saved.sheetId===sheet.sheetId && saved.revision===sheet.revisionId &&
       saved.position===sheet.position && /^[0-9]{0,3}$/.test(saved.buffer)) buffer=saved.buffer;
    focusCell=!listOpen;
}
function cardTitle(iconName, title, subtitle) {
    return `<span class="summary-title"><span class="card-icon">${svg(iconName)}</span><span class="card-heading"><strong>${esc(title)}</strong>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</span>${svg('forward')}</span>`;
}
function summaryCard(act,id,title,subtitle,count,net,price,amount,coverage,gross,tare) {
    const farmer = act==='farmer';
    if(farmer){
        const metric=coverage?.amountVnd;
        const partial=metric?.completeness==='PARTIAL';
        const missing=metric?.missingSheetCount??0;
        const total=partial?metric.knownSubtotal:amount;
        return `<button type="button" class="summary-card group-card" data-act="farmer" data-value="${esc(id)}">${cardTitle('folder', title, subtitle)}<span class="card-measures"><span>Số bao<b>${esc(count)}</b></span><span>Khối lượng cân<b>${esc(mass(gross??null))}</b></span><span>${partial?'Tiền đã tính':'Tiền tính theo giá'}<b>${esc(money(total))}</b></span></span>${Number(missing)>0?`<span class="partial-note">Còn ${esc(missing)} phiếu chưa tính xong</span>`:''}</button>`;
    }
    const rows=[['Khối lượng cân',mass(gross??null)],['Tổng trừ bì',mass(tare??null)],['Sau trừ bì',mass(net)],['Đơn giá',price],['Tiền tính theo giá',money(amount)]];
    return `<button type="button" class="summary-card sheet-card" data-act="${act}" data-value="${esc(id)}">${cardTitle('sheet', title, subtitle)}<span class="card-measures"><span>Số bao<b>${esc(count)}</b></span>${rows.map(([name,value])=>`<span>${name}<b>${esc(value)}</b></span>`).join('')}</span></button>`;
}
function countRecords(sheets) {
    return { sheets: sheets.length, bags: sheets.reduce((count, sheet) =>
        count + sheet.content().slots.filter(slot => slot.bag).length, 0) };
}
function farmerSummary(farmer, result) {
    const net = result?.coverage.physicalNetGram;
    const amount = result?.coverage.amountVnd;
    const value = metric => metric?.completeValue ??
        (metric?.completeness === 'PARTIAL' ? metric.knownSubtotal : null);
    const partial = [net, amount].some(metric => metric?.completeness === 'PARTIAL');
    const incomplete = farmer.sheets.length > 0 &&
        [net, amount].some(metric => metric?.completeness !== 'COMPLETE');
    const mark = metric => metric?.completeness === 'PARTIAL' ? ' *' : '';
    return `<section class="farmer-summary" aria-labelledby="farmer-total-title">
        <h2 id="farmer-total-title">Tổng cộng (${farmer.sheets.length} phiếu)</h2>
        <dl><div><dt>KL sau trừ bì (kg)</dt><dd>${esc(exactKilograms(value(net)))}${mark(net)}</dd></div>
        <div><dt>Số lần cân</dt><dd>${esc(result?.count ?? countRecords(farmer.sheets).bags)}</dd></div>
        <div><dt>Thành tiền (VNĐ)</dt><dd>${esc(money(value(amount)).replace(/ đ$/, ''))}${mark(amount)}</dd></div></dl>
        ${incomplete ? `<p>${partial ? '* Tạm tính từ phiếu đủ dữ liệu.' : 'Chưa đủ dữ liệu bì hoặc giá để tính.'}</p>` : ''}
    </section>`;
}
const sheetColors = ['leaf', 'rice', 'blue', 'clay', 'lilac'];
function sheetCardColors(farmer) {
    const key = 'sheet-colors-' + farmer.groupId;
    const assigned = preference(key, {});
    let next = Object.keys(assigned).length;
    const previousCount = next;
    for (const sheet of farmer.sheets) {
        if (!Object.hasOwn(assigned, sheet.sheetId))
            assigned[sheet.sheetId] = sheetColors[next++ % sheetColors.length];
    }
    if (next !== previousCount) remember(key, assigned);
    return assigned;
}
function renderList() {
    const farmer=currentFarmer();
    if(farmer){
        const colors=sheetCardColors(farmer);
        const cards=farmer.sheets.map(sh=>{
            let p;try{p=sheetPreview(sh.content())}catch{}
            const card=summaryCard('open-sheet',sh.sheetId,sh.label,sh.weighingDate?sh.weighingDate.split('-').reverse().join('/'):sh.weighingDate===''?'':dateFor(sh.sheetId),p?.count??countRecords([sh]).bags,p?.physicalNetGram??null,priceLabel(sh.terms.priceText),p?.amountVnd??null,null,p?.grossGram,p?.tareGram);
            return `<div class="sheet-list-item" data-sheet-color="${esc(colors[sh.sheetId])}">${card}${`<button type="button" data-act="sheet-menu" data-value="${esc(sh.sheetId)}" class="sheet-edit-button" aria-label="Sửa phiếu ${esc(sh.label)}" ${dis()?'disabled':''}>${svg('pencil')} Sửa</button>`}</div>`;
        });
        let totals;try{totals=groupPreview(groupSnapshot(farmer))}catch{}
        return `<div class="list-heading"><h2>Phiếu cân</h2>${btn('modal','＋ Tạo phiếu','er-primary',dis(),'sheet-new')}</div>
            ${cards.join('') || '<p class="empty-list">Chưa có phiếu cân.</p>'}${farmerSummary(farmer,totals)}`;
    }
    const cards=ledger.groups.map(g=>{
        let p;try{p=groupPreview(groupSnapshot(g))}catch{}
        const rates=[...new Set(g.sheets.map(sh=>sh.terms.priceText))];
        const meta=g.year+' · '+g.sheets.length+' phiếu';
        return summaryCard('farmer',g.groupId,g.label,meta,p?.count??'—',p?.coverage.physicalNetGram.completeValue??null,rates.length>1?'Nhiều mức':priceLabel(rates[0]),p?.coverage.amountVnd.completeValue??null,p?.coverage,p?.grossGram);
    });
    return '<div class="list-heading"><h2>Nông dân</h2>'+btn('modal','＋ Thêm nông dân','er-primary',dis(),'farmer-new')+'</div>'+(cards.join('')||'<p class="empty-list">Chưa có nông dân.</p>');
}
let boardScroll=0, firstBoard=0, lastBoard=0, renderedBoardHeight=0;
const boardWeight = raw => (Number(raw)/10).toFixed(1);
const grossLabel = bucket => bucket ? grossKilograms(bucket.grossGram)+' kg' : preview ? '0.0 kg' : '—';
function renderBoards(scroller, reveal=false) {
    const geometry=getComputedStyle(scroller);
    const pageHeight=parseFloat(geometry.getPropertyValue('--page-height'));
    const boardHeight=parseFloat(geometry.getPropertyValue('--board-height'));
    const gridTop=parseFloat(geometry.getPropertyValue('--board-heading')) +
        parseFloat(geometry.getPropertyValue('--column-heading'));
    const rowPitch=parseFloat(geometry.getPropertyValue('--bag-grid')) / 5;
    const boardOffset=n=>(n-1)*boardHeight+Math.floor((n-1)/3)*pageHeight + (n>sheet.boards && sheet.boards%3 ? pageHeight : 0);
    const active=layout(sheet.position);
    if(reveal){
        const top=boardOffset(active.board)+gridTop+(active.row-1)*rowPitch;
        if(top<boardScroll || top+rowPitch>boardScroll+scroller.clientHeight)
            boardScroll=Math.max(0,top-Math.max(0,(scroller.clientHeight-rowPitch)/2));
    }
    const near=Math.floor(boardScroll/(boardHeight*3+pageHeight))*3+1;
    const start=Math.max(1,near-2), end=Math.min(sheet.boards,near+Math.ceil(scroller.clientHeight/boardHeight)+4);
    if(start!==firstBoard || end!==lastBoard || boardHeight!==renderedBoardHeight || !scroller.firstChild){
        firstBoard=start;lastBoard=end;renderedBoardHeight=boardHeight;
        const blocks=[];
        for(let n=start;n<=end;n++){
            const board=preview?.boards.find(x=>x.index===String(n));
            const totalKg=esc(grossLabel(board));
            blocks.push(`<section class="weigh-board"><header><h2>Bảng ${n}</h2><strong aria-hidden="true">${totalKg}</strong></header><div class="column-headings" aria-hidden="true">${[1,2,3,4,5].map(i=>`<span>C${i}</span>`).join('')}</div><div class="er-grid">${boardPositions(n).map(pos=>{
                const raw=sheet.bag(pos)?.raw, on=pos===sheet.position;
                return `<button data-act="slot" data-slot="${pos}" data-value="${pos}" aria-label="Bao ${pos}, ${raw?esc(rawWeightDisplay(raw)):'trống'}" aria-pressed="${on}" ${dis()?'disabled':''}><small>${pos}</small><strong>${raw?esc(boardWeight(raw)):'—'}</strong></button>`;
            }).join('')}</div><div class="er-columns">${[1,2,3,4,5].map(i=>{const col=preview?.columns.find(x=>x.index===String((n-1)*5+i));const total=col?grossKilograms(col.grossGram):preview?'0.0':'—';return `<div role="group" aria-label="Tổng cột ${i}, ki-lô-gam"><strong>${esc(total)}</strong></div>`}).join('')}</div><footer class="board-total"><strong aria-label="Tổng bảng ${n}: ${totalKg}">${totalKg}</strong></footer></section>`);
            if(n%3===0 || n===sheet.boards){
                const pageIndex=Math.ceil(n/3);
                const page=preview?.pages.find(p=>p.index===String(pageIndex));
                const first=(pageIndex-1)*3+1;
                const range=first===n ? `Bảng ${n}` : `Bảng ${first} - ${n}`;
                blocks.push(`<section class="page-total"><div><h2>Tổng Trang ${pageIndex}</h2><small>${range}</small></div><strong>${esc(grossLabel(page))}</strong></section>`);
            }
        }
        scroller.innerHTML=`<div style="height:${boardOffset(start)}px"></div>${blocks.join('')}<div style="height:${boardOffset(sheet.boards+1)-boardOffset(end+1)}px"></div>`;
    }
    if(reveal || scroller.scrollTop!==boardScroll) scroller.scrollTop=boardScroll;
    if(reveal){
        const cell=scroller.querySelector('[data-slot][aria-pressed=true]');
        if(cell){
            const rect=cell.getBoundingClientRect(), view=scroller.getBoundingClientRect();
            if(rect.bottom>view.bottom-2)scroller.scrollTop+=Math.ceil(rect.bottom-view.bottom+2);
            else if(rect.top<view.top+2)scroller.scrollTop-=Math.ceil(view.top+2-rect.top);
            boardScroll=scroller.scrollTop;
        }
    }
    mirrorBuffer();
}
function mirrorBuffer(){
    const cell=root.querySelector('[data-slot][aria-pressed=true]');
    const digits=buffer?buffer.padEnd(3,'·'):sheet.bag(sheet.position)?rawWeightDisplay(sheet.bag(sheet.position).raw).replace(' kg',''):'···';
    const display=root.querySelector('#live-entry');
    if(display) display.textContent=digits;
    if(cell){cell.classList.toggle('pending',!!buffer);
    cell.querySelector('strong').textContent=buffer?buffer.padEnd(3,'·'):sheet.bag(sheet.position)?boardWeight(sheet.bag(sheet.position).raw):'—';
    cell.setAttribute('aria-label','Bao '+sheet.position+', '+(buffer?'chưa lưu '+buffer:sheet.bag(sheet.position)?rawWeightDisplay(sheet.bag(sheet.position).raw):'trống'));}
    const status=root.querySelector('#cursor');
    if(status)status.textContent='Bao '+sheet.position+(busy?' · Đang lưu':buffer==='000'?' · Phải lớn hơn 0':buffer?' · Chưa lưu':'');
}
function weighHeader() {
    const p=preview;
    return `<header class="er-header weigh-header">
        <div class="weigh-nav">${iconButton('list','back','Danh sách phiếu',busy)}<h1>${esc(sheet.label)}</h1>${iconButton('modal','settings','Cài đặt',busy,'settings')}</div>
        <button type="button" class="weigh-summary" data-act="modal" data-value="review"
            aria-describedby="review-action" ${busy?'disabled':''}>
            <span><strong>${p?esc(grossKilograms(p.grossGram)):'—'} <em>kg</em></strong></span>
            <span><strong><span id="bag-count">${p?.count??'—'}</span> <em>bao</em></strong></span>
            ${svg('forward')}<span id="review-action" class="sr-only">Mở chi tiết tính toán</span>
        </button>
    </header>`;
}
function voiceDock() {
    const v=voiceSession;
    const canConfirm=!!(v.candidate ?? v.interim) && !v.paused && !v.saving && !dis();
    const readyToListen=!v.stop && !v.saving && !v.installing && (!v.candidate || v.paused);
    const shown=v.candidate ?? v.interim;
    return `<section class="entry-dock voice-dock" aria-label="Cân bằng giọng nói"><div class="voice-pad">
        <div class="voice-top"><span class="voice-position">Bao ${sheet.position}</span>
            <div class="voice-tools">${iconButton('voice-retry','mic','Bắt đầu nghe',!readyToListen)}
            ${iconButton('voice-settings','settings','Cài đặt giọng nói',v.saving)}</div></div>
        ${v.settings?`<div class="voice-options">
            <label><input type="checkbox" id="voice-cloud" ${v.online?'checked':''}> Cho phép gửi âm thanh để nhận dạng trực tuyến</label>
            <label class="voice-auto"><input type="checkbox" id="voice-auto" ${v.auto?'checked':''}> Tự nhập khi đủ tin cậy</label>
            ${['downloadable','downloading'].includes(voiceLocal)?btn('voice-install','Tải gói tiếng Việt','',v.installing):''}
            ${voiceTiming(v.lastTiming ?? v.capture?.timing)}
        </div>`:''}
        <p class="voice-status" role="status">${esc(v.status)}</p>
        <p class="voice-transcript" aria-label="Chữ nhận diện" title="${esc(v.transcript || '')}">${esc(v.transcript || '—')}</p>
        <output class="voice-weight" aria-label="Khối lượng nhận diện">${shown?esc(rawWeightDisplay(shown)):buffer?esc(buffer.padEnd(3,'·')):'—'}</output>
        ${btn('voice-confirm','Nhập','er-primary voice-submit',!canConfirm)}
        <div class="voice-actions voice-secondary">
            <button type="button" data-act="voice-edit" title="Nghe lại" ${(v.saving || v.installing || dis())?'disabled':''}>${svg('mic')} Sửa</button>${btn('voice-stop','Dừng','',v.saving||(!v.stop&&!v.candidate))}
            ${btn('voice-keyboard','Bàn phím','',v.saving)}
        </div>
    </div></section>`;
}
function weigh() {
    return `<div class="board-scroll" aria-label="Các bảng cân" tabindex="0"></div>${voiceSession?voiceDock():keyboardOpen?`<section class="entry-dock"><div class="entry-tools"><small id="cursor">Bao ${sheet.position}</small><output id="live-entry" aria-label="Số đang nhập"></output><div class="entry-controls">${sheet.bag(sheet.position)?btn('delete','Xóa bao','context-delete',dis()||!!buffer):''}${validRaw(buffer)?btn('record','Nhập','er-primary',dis()):''}${iconButton('hide-keys','hide','Ẩn bàn phím')}</div></div><div class="er-keypad">${[1,2,3,4,5,6,7,8,9].map(n=>btn('key',String(n),'digit',dis(),String(n))).join('')}${iconButton('voice','mic',voiceSupported()?'Nhập giọng nói':'Trình duyệt chưa hỗ trợ giọng nói',dis()||!!sheet.bag(sheet.position))}${btn('key','0','digit',dis(),'0')}${iconButton('key','erase','Xóa một số',dis(),'⌫')}</div></section>`:''}`;
}
function field(name, label, value, max = 100, inputMode = 'text') { return `<label>${esc(label)}<input name="${esc(name)}" value="${esc(value)}" maxlength="${max}" inputmode="${inputMode}"></label>`; }
function dialogContents() {
    const s = sheet;
    let title = '', body = '';
    switch (modal) {
        case 'farmer-new':
        case 'farmer-edit': {
            const edit=modal==='farmer-edit', g=edit?currentFarmer():null;
            title=edit?'Sửa nông dân':'Thêm nông dân';
            const year=formDraft.year ?? g?.year ?? String(new Date().getFullYear());
            const now=new Date().getFullYear(), years=Array.from(new Set([year,...Array.from({length:11},(_,i)=>String(now+2-i))]));
            body=`<form data-form="${modal}">${field('label','Tên nông dân',formDraft.label??g?.label??'')}<label>Năm sản xuất<input name="year" list="farm-years" inputmode="numeric" maxlength="4" required value="${esc(year)}"><datalist id="farm-years">${years.map(y=>`<option value="${esc(y)}"></option>`).join('')}</datalist></label><button class="er-primary">${edit?'Lưu thay đổi':'Thêm nông dân'}</button></form>`;
            break;
        }
        case 'sheet-new': {
            const farmer=currentFarmer();
            title='Tạo phiếu cân';
            body='<form data-form="sheet-new">'+field('label','Tên phiếu',formDraft.label??'Phiếu '+String(farmer.sheets.length+1).padStart(2,'0'))+termsForm(preference('terms-'+mode,{}))+'<button class="er-primary">Tạo phiếu</button></form>';
            break;
        }
        case 'terms':
            title = 'Giá và trừ bì';
            body = '<form data-form="terms">'+termsForm(s.terms)+'<button class="er-primary">Lưu thay đổi</button></form>';
            break;
        case 'review':
            title = 'Chi tiết phiếu';
            body = '<section class="review-detail"><div class="review-lead"><div><small>Khối lượng cân</small><strong>'+esc(mass(preview?.grossGram??null))+'</strong></div><div><small>Số bao</small><strong>'+esc(preview?.count??'—')+'</strong></div></div>'+
                '<dl class="er-rows">'+[['Tỷ lệ bì đã thỏa thuận',tareAgreement(sheet.terms)],['Tổng trừ bì',mass(preview?.tareGram??null)],['Sau trừ bì (chính xác)',mass(preview?.physicalNetGram??null)],['Đơn giá',sheet.terms.priceText?integerText(sheet.terms.priceText)+' đ/kg':'—']].map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')+
                '</dl><div class="review-amount"><small>Tiền tính theo giá</small><strong>'+esc(money(preview?.amountVnd??null))+'</strong></div></section>'+(calcError?`<p class="er-error">${esc(calcError)}</p>`:'')+btn('modal','Giá và trừ bì','er-wide',dis(),'terms');
            break;
        case 'group':
            title = selected.label;
            body = groupRows();
            break;
        case 'sheet-edit': {
            const target=ledger.group(destruction.farmerId).sheets.find(sh=>sh.sheetId===destruction.id);
            title='Sửa phiếu cân';
            const created=createdOn.get(target.sheetId);
            const date=target.weighingDate??(created?new Date(new Date(created).getTime()-new Date(created).getTimezoneOffset()*60000).toISOString().slice(0,10):'');
            body='<form data-form="sheet-edit">'+field('label','Tên phiếu',formDraft.label??target.label)+
                '<label>Ngày cân<input name="weighingDate" type="date" value="'+esc(formDraft.weighingDate??date)+'"></label>'+
                termsForm(target.terms)+'<div class="edit-form-actions">'+btn('close','Hủy')+'<button class="er-primary">Lưu thay đổi</button></div></form>'+
                '<div class="edit-delete-area">'+btn('request-delete','Xóa phiếu','danger-button er-wide',dis())+'</div>';
            break;
        }
        case 'record-menu':
            title = destruction.label;
            body = '<div class="data-actions">'+(destruction.kind==='farmer'
                ? btn('modal','Sửa nông dân','text-button',dis(),'farmer-edit')
                : '')+btn('request-delete',destruction.kind==='farmer'?'Xóa nông dân':'Xóa phiếu cân','danger-button',dis())+'</div>';
            break;
        case 'data-management':
            title = 'Quản lý dữ liệu';
            body = '<div class="data-actions">'+
                btn('request-reset','Đặt lại dữ liệu thực hành','danger-button',false,'practice')+
                btn('request-reset','Đặt lại dữ liệu thật','danger-button',false,'ledger')+'</div>';
            break;
        case 'confirm-destruction': {
            const {kind,label,counts}=destruction;
            title = kind==='reset' ? 'Đặt lại '+label : 'Xóa '+label;
            const backupAction = mode==='ledger' ? btn('destructive-backup','Sao lưu trước khi xóa','er-wide') : '';
            body = `<p>${counts.sheets} phiếu cân · ${counts.bags} bao</p>`+
                (kind==='reset' ? '<p>Xóa tất cả nông dân, phiếu cân, lịch sử và bản lưu trong kho này.</p>'
                    : '<p>Xóa khỏi danh sách đang dùng. Lịch sử đã lưu vẫn còn cho đối chiếu.</p>')+
                backupAction+`<form data-form="destroy">
                <label><input name="ack" type="checkbox" class="destructive-check" required> Tôi xác nhận xóa ${esc(kind==='reset'?label:'dữ liệu đã chọn')}</label>
                <button class="danger-button er-wide" ${dis()?'disabled':''}>Xác nhận xóa</button></form>`;
            break;
        }
        case 'welcome':
            title='Mở Sổ Nông Dân dễ hơn';
            body='<p>Cài lên màn hình chính để lần sau chỉ cần chạm vào biểu tượng Sổ Nông Dân.</p>'+
                btn('install-pwa','Cài lên màn hình chính','er-primary er-wide')+
                (document.fullscreenEnabled?btn('fullscreen','Dùng toàn màn hình','er-wide'):'')+
                btn('close','Để sau','er-wide');
            break;
        case 'install':
            title='Thêm vào màn hình chính';
            body=(installPrompt?btn('install-pwa','Cài lên màn hình chính','er-primary er-wide'):'<p>Trong Chrome, bấm ⋮ rồi chọn <strong>Thêm vào màn hình chính</strong> hoặc <strong>Cài đặt ứng dụng</strong>.</p>')+
                (document.fullscreenEnabled?btn('fullscreen','Dùng toàn màn hình','er-wide'):'');
            break;
        case 'storage':
            title = 'Dung lượng và lưu trữ';
            body = '<div id="storage-details">'+storageDetails()+'</div>'+
                btn('persist-storage','Yêu cầu lưu trữ lâu dài','er-wide',storageStatus.persistent===true)+
                '<p role="status">'+esc(storageRequest)+'</p>';
            break;
        case 'settings':
            title = 'Cài đặt';
            body = '<p>Đang mở kho '+esc(scopeLabel(mode))+'</p><div class="data-actions">'+btn('install-pwa','Thêm vào màn hình chính')+btn('check-update','Kiểm tra cập nhật')+btn('modal','Dung lượng và lưu trữ','','','storage')+(document.fullscreenEnabled?btn('fullscreen',document.fullscreenElement?'Thoát toàn màn hình':'Dùng toàn màn hình'):'')+btn('history','Lịch sử')+btn('backup','Sao lưu')+btn('pick-file','Khôi phục từ tệp')+btn('archives','Bản lưu trước khôi phục')+btn('modal','Quản lý dữ liệu','','','data-management')+
                btn('sound',soundOn?'Âm báo hết cột · Bật':'Âm báo hết cột · Tắt')+(s&&!listOpen?btn('modal','Giá và trừ bì','',dis(),'terms'):'')+
                btn('modal','Giá chọn nhanh','','','prices')+btn('switch',mode==='practice'?'Mở kho dữ liệu thật':'Mở kho thực hành','',busy,mode==='practice'?'ledger':'practice')+
                `</div><small class="release-version">Phiên bản ${releaseVersion}</small><small role="status">${esc(updateMessage)}</small>`+'<input type="file" id="backup-input" accept=".json,application/json" hidden>';
            break;
        case 'prices':
            title = 'Giá chọn nhanh';
            body = '<form data-form="prices">'+field('prices','Đơn giá cách nhau bằng dấu phẩy',formDraft.prices ?? preference('prices',['7000','7350','7500']).join(', '))+'<button class="er-primary">Lưu</button></form>';
            break;
        case 'jump':
            title = 'Trang cân';
            body = `<form data-form="jump">${field('page', `Trang (1–${Math.ceil((s?.boards ?? 1) / 3)})`, formDraft.page ?? '', 5, 'numeric')}<button class="er-primary er-wide">Đến trang</button></form>`;
            break;
        case 'edit':
        case 'delete':
            title = modal === 'edit' ? 'Xác nhận ghi sửa' : 'Xác nhận xóa ô';
            body = `<p>Bao ${s?.position} · ${esc(s?.bag(s.position)?.raw)}${modal === 'edit' ? ' → ' + esc(buffer) : ''}</p><div class="er-actions">${btn('close', 'Hủy')}${btn('confirm', modal === 'edit' ? 'Ghi sửa' : 'Xóa bao', 'er-primary', dis(), modal)}</div>`;
            break;
        case 'history':
            title = 'Lịch sử cục bộ';
            body = history.length ? history.slice(-100).reverse().map(j => `<button class="er-list-item" data-act="history-version" data-value="${j.version}"><strong>#${j.version} · ${esc(j.kind)}</strong><small>${esc(new Date(j.at).toLocaleString('vi-VN'))}</small></button>`).join('') + '<p class="er-muted">100 thao tác gần nhất trên màn hình; bản sao chứa toàn bộ lịch sử.</p>' : '<p>Chưa có thao tác.</p>';
            break;
        case 'history-view':
            title = 'Phiên bản trước · Chỉ đọc';
            body = selectedHistory?.ledger.groups.map(g => `<h2>${esc(g.label)}</h2>${g.sheets.map(sh => { let p = null, e = ''; try {
                p = sheetPreview(sh.content);
            }
            catch (x) {
                e = message(x);
            } return `<h3>${esc(sh.label)}</h3>${sheetRows(p, e)}<details><summary>Danh sách bao nguyên văn</summary><pre>${esc(sh.content.slots.map(x => `${x.position}: ${x.bag?.raw ?? '—'}`).join('\n'))}</pre></details>`; }).join('')}`).join('') || '<p>Chưa có phiếu.</p>';
            break;
        case 'archives':
            title = 'Bản cũ trước khôi phục';
            body = archives.length ? archives.map(h => btn('archive-export', `Tải kho cũ · ${h.version} thao tác · ${h.generation.slice(0, 8)}`, 'er-wide', busy, h.generation)).join('') : '<p>Chưa có bản cũ.</p>';
            break;
        case 'restore':
            title = 'Kiểm tra bản sao';
            body = `<p>${esc(backupFile)}</p><p>Checksum và lịch sử hợp lệ · ${backup?.payload.version ?? 0} thao tác · ${backup?.payload.state.ledger.groups.length ?? 0} nhóm.</p><p class="er-warning">Khôi phục sẽ thay kho đang mở bằng thế hệ mới; bản cũ được giữ trong DB. Nên tải bản sao kho hiện tại trước.</p>${btn('backup', 'Tải bản sao hiện tại', 'er-wide', busy)}${btn('restore', 'Xác nhận khôi phục', 'er-primary er-wide', dis())}`;
            break;
        default: return '';
    }
    return `<dialog id="modal" aria-labelledby="modal-title"><header class="er-dialog-head"><h2 id="modal-title">${esc(title)}</h2>${btn('close', '×', '', busy, '', 'Đóng')}</header><div class="er-dialog-body">${error ? `<p class="er-error" role="alert">${esc(error)}</p>` : ''}${body}</div></dialog>`;
}
function render() {
    saveSession();
    const old = document.activeElement;
    const previous = old?.dataset.act && old?.dataset.value ? { act: old.dataset.act, value: old.dataset.value } : null;
    const w = !listOpen && !!sheet && state().route==='weigh';
    const brand = `<span class="er-brand">${icon} Sổ Nông Dân</span>`;
    root.innerHTML = `<div class="ledger-shell er-app ${w?'er-weigh':currentFarmer()?'sheet-list':''}" aria-busy="${busy}"><main class="er-main"> ${w?weighHeader():`<header class="er-header">${currentFarmer()?iconButton('farmers','back','Danh sách nông dân',busy):''}<h1>${currentFarmer()?esc(currentFarmer().label):brand}</h1>${currentFarmer()?iconButton('farmer-menu','more','Tùy chọn nông dân',dis()):''}${iconButton('modal','settings','Cài đặt',busy,'settings')}</header>`}${error&&!modal?`<p class="er-error" role="alert">${esc(error)}</p>`:''}${w?weigh():renderList()}</main><p id="storage-warning" class="storage-warning" role="status" hidden></p></div>${dialogContents()}`;
    showStorageStatus();
    if(w){
        const scroller=root.querySelector('.board-scroll');
        renderBoards(scroller,focusCell&&!busy);
        if(!busy)focusCell=false;
        scroller.addEventListener('scroll',()=>{if(scroller.isConnected){boardScroll=scroller.scrollTop;renderBoards(scroller)}},{passive:true});
    }
    const d = document.getElementById('modal');
    if (d) {
        if (typeof d.showModal === 'function') d.showModal();
        else d.setAttribute('open', '');
        d.addEventListener('cancel', e => { e.preventDefault(); if (!busy) {
            modal = '';
            stopVoice();
            render();
        } });
    }
    else if (previous) {
        const target = Array.from(root.querySelectorAll('[data-act][data-value]')).find(x => x.dataset.act === previous.act && x.dataset.value === previous.value);
        if (target && !target.hasAttribute('disabled'))
            target.focus({ preventScroll: true });
    }
}
function guard() { if (buffer)
    throw Error('BUFFER_PENDING'); }
function active(l, s) { const g = l.groups.find(g => g.groupId === s.groupId); const sh = g?.sheets.find(x => x.sheetId === s.sheetId); if (!sh)
    throw Error('UNKNOWN_SHEET'); return sh; }
/** Only the durable ACK publishes a new cursor, new revision, or clears the volatile input. */
async function mutate(kind, fn, clear = false, audible = false, close = true) { if (dis() || document.hidden)
    return false; error = ''; let next; try {
    next = jsonClone(head.state);
    const l = materialize(next, newIds());
    fn(l, next);
    next.ledger = l.snapshot();
}
catch (e) {
    error = message(e);
    render();
    return false;
} busy = true; render(); try {
    head = await fenced(()=>store.commit(head, next, kind));
    if(head.version % 25 === 0) void refreshStorageStatus();
    if (clear)
        buffer = '';
    if (close)
        modal = '';
    formDraft = {};
    notice = 'Đã lưu trên thiết bị';
    refreshModels();
    if (audible && soundOn)
        savedSound();
    return true;
}
catch (e) {
    error = 'Chưa xác nhận ghi · ' + message(e);
    void refreshStorageStatus();
    writable = false;
    return false;
}
finally {
    busy = false;
    render();
} }
async function changeMode(m, resume=false) { if (busy || updateFrozen)
    return; if(!resume)guard(); busy = true; try {
    if(head && writable && head.mode!==m){
        await store.release(head);
        writable=false;
    }
    const x = await (navigator.locks?navigator.locks.request('snd-rice-write-'+m,()=>store.claim(m,foreground)):store.claim(m,foreground));
    const same=resume && head?.generation===x.head.generation && head.version===x.head.version;
    head = x.head;
    writable = x.writable && foreground();
    needsForegroundClaim = !writable;
    mode = m;
    if(same && (modal || voiceSession)){const form=root.querySelector('form');if(form)formDraft=Object.fromEntries(new FormData(form));return;}
    loadDates();
    try {
        localStorage.setItem('snd-rice-mode', m);
    }
    catch { }
    modal = '';
    stopVoice();
    destruction = null;
    buffer = '';
    notice = 'Đã đọc dữ liệu trên thiết bị';
    error = '';
    refreshModels();
    recoverSession();
}
finally {
    busy = false;
    render();
} }
async function selectSheet(id) { guard(); focusCell=true; await mutate('Mở phiếu', (l, s) => { const g = l.group(s.groupId); if (!g.sheets.some(x => x.sheetId === id))
    throw Error('UNKNOWN_SHEET'); s.sheetId = id; s.route = 'weigh'; }); }
async function commitRaw(raw) { if (!validRaw(raw) || !sheet || sheet.bag(sheet.position))
    throw Error('INVALID_RAW'); const start = Math.floor((sheet.position-1)/5)*5+1;
    const completes = Array.from({length:5},(_,i)=>sheet.bag(start+i)).filter(Boolean).length===4;
    focusCell=true;
    return mutate('Ghi bao', (l, s) => { const sh = active(l, s); sh.setVolatileBuffer(raw); sh.commitNew(); s.lastCreation = null; }, true, completes); }
async function key(k) { if (soundOn) armSound(); if (dis() || !sheet)
    return; error = ''; if (k === '⌫')
    buffer = buffer.slice(0, -1);
else if (k === 'Xóa số')
    buffer = '';
else if (k === 'Ô kế') {
    guard(); focusCell=true;
    await mutate('Chọn ô', (l, s) => active(l, s).skip());
    return;
}
else {
    if (buffer.length >= 3)
        return;
    buffer += k;
    const scroller=root.querySelector('.board-scroll');
    if(scroller){
        boardScroll=scroller.scrollTop;
        renderBoards(scroller,true);
    }
} saveSession(); if (validRaw(buffer) && sheet.bag(sheet.position)) {modal='edit';render();return;}
if (validRaw(buffer) && !sheet.bag(sheet.position)) {
    await commitRaw(buffer);
    return;
} mirrorBuffer(); }
async function undoCreate() { guard(); const c = state().lastCreation; if (!c)
    throw Error('UNDO_CREATE_BLOCKED'); await mutate('Hoàn tác tạo mới', (l, s) => { if (c.kind === 'sheet') {
    l.undoEmptySheet(c.groupId, c.sheetId);
    s.route = 'sheets';
    s.groupId = c.groupId;
    s.sheetId = null;
}
else {
    l.undoEmptyGroup(c.groupId);
    s.route = 'groups';
    s.groupId = null;
    s.sheetId = null;
} s.lastCreation = null; }); }
function showModal(m) { if (m !== 'review' && m !== 'settings' && m !== 'group' && m !== 'data-management')
    guard(); modal = m; formDraft = {}; error = ''; render(); }
async function downloadBackup(archive, allowDraft=false) { if(!allowDraft)guard(); busy = true; render(); try {
    const target = archive ?? head;
    const text = await store.export(target, !!archive);
    await store.inspect(text, mode);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `SND-${mode}-${target.version}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice = 'Đã tạo file kiểm tra được · cần chép sang nơi khác';
    error = '';
}
finally {
    busy = false;
    render();
} }
async function openHistory() { guard(); history = await store.journal(head); modal = 'history'; render(); }
function stopVoice() {
    const session=voiceSession;
    voiceSession=null;
    session?.stop?.();
}

function pauseVoice(status) {
    const session=voiceSession;
    if (!session) return;
    const stop=session.stop;
    session.stop=null;
    session.capture=null;
    session.interim=null;
    stop?.();
    session.paused=true;
    session.status=status;
    if (!busy && !modal && document.visibilityState==='visible') render();
}

function startPreferredVoice() {
    const session=voiceSession;
    if(!session || session.stop || session.saving || (session.candidate && !session.paused))return;
    if(!voiceSupported())session.status='Thiết bị thiếu API nhận dạng.';
    else if(voiceLocal==='available'){listenForBag('local');return;}
    else if(session.online && navigator.onLine){listenForBag('online');return;}
    else {
        session.status=session.online?'Mất mạng.':'Chưa có gói tiếng Việt tại chỗ.';
        session.settings=!session.online;
    }
    render();
}

function listenForBag(source) {
    const session=voiceSession;
    if(!session || session.stop || session.saving || dis() || !foreground() || !sheet) return;
    if(sheet.bag(sheet.position)){
        session.status='Ô kế tiếp đã có bao. Chọn ô trống bằng bàn phím.';
        render();return;
    }
    if(source==='online' && !navigator.onLine){
        session.status='Đang ngoại tuyến. Dùng bàn phím hoặc nhận dạng tại chỗ.';
        render();return;
    }
    session.source=source;
    session.reconnect=false;
    session.paused=false;
    session.candidate=null;
    session.transcript='';
    session.interim=null;
    session.ambiguous=false;
    session.audioStarted=false;
    session.status='Đang mở mic…';
    const capture={sheetId:sheet.sheetId,revision:sheet.revisionId,position:sheet.position,timing:{start:performance.now()}};
    session.capture=capture;
    const isCurrent=()=>voiceSession===session && session.capture===capture && !session.paused;
    try {
        session.stop=listen(source==='local',{
            onTiming:stage=>{
                if(!isCurrent())return;
                capture.timing[stage] ??= performance.now();
                if(stage==='audio' && session.lastTiming?.ack && session.lastTiming.restart===undefined)
                    session.lastTiming.restart=capture.timing.audio;
            },
            onStatus:status=>{if(isCurrent()){session.status=status;session.audioStarted=true;render()}},
            onTranscript:(transcript, raw)=>{if(isCurrent()){
                session.transcript=transcript;
                const output=root.querySelector('.voice-transcript');
                if(output){output.textContent=transcript||'—';output.title=transcript;}
                session.interim=raw;
                const button=root.querySelector('[data-act="voice-confirm"]');
                if(button)button.disabled=!raw || dis() || !!session.paused;
                const weight=root.querySelector('.voice-weight');
                if(weight)weight.textContent=session.interim?rawWeightDisplay(session.interim):buffer?buffer.padEnd(3,'·'):'—';
            }},
            onResult:result=>{
                if(!isCurrent())return;
                session.stop=null;
                session.interim=null;
                if(!foreground() || dis()) {pauseVoice('Mic tạm dừng. Bấm nghe lại để tiếp tục.');return;}
                if(result?.ignored || !result){
                    session.status=result?.ignored?'Chưa nghe thấy số cân.':'Chưa nghe rõ ba chữ số. Bấm Sửa để nghe lại.';
                    if(!session.retriedChatter){
                        session.retriedChatter=true;
                        setTimeout(()=>{if(isCurrent() && !modal && foreground())listenForBag(source)},150);
                    }
                    render();return;
                }
                session.retriedChatter=false;
                if(result?.ambiguous){
                    session.ambiguous=true;
                    session.status='Nhiều cách hiểu. Bấm Sửa để nghe lại.';
                    render();return;
                }
                session.candidate=result.raw;
                session.status='Xác nhận số cân';
                if(session.auto && !session.correcting && result.trusted) void saveVoiceBag(result.raw);
                else render();
            },
            onError:code=>{
                if(!isCurrent())return;
                session.stop=null;
                session.interim=null;
                if(source==='local' && ['language-not-supported','service-not-allowed'].includes(code)){
                    voiceLocal='unavailable';
                    if(session.online && navigator.onLine){listenForBag('online');return;}
                    session.settings=true;
                }
                if(code==='no-speech' && !session.retriedChatter){
                    session.retriedChatter=true;
                    setTimeout(()=>{if(isCurrent() && !modal && foreground())listenForBag(source)},150);
                }
                session.reconnect=source==='online' && code==='network';
                session.status=voiceErrors[code] ?? 'Mic gặp lỗi. Bấm nghe lại hoặc dùng bàn phím.';
                render();
            }
        });
    } catch(error) {
        session.status=message(error);
    }
    render();
}

async function saveVoiceBag(raw) {
    const session=voiceSession;
    const capture=session?.capture;
    if(!capture || session.saving || session.paused || dis() || !foreground() || (!session.candidate && !session.interim)) return;
    if(!validRaw(raw)){session.status='Nhập đúng ba chữ số, khác 000.';render();return;}
    if(sheet?.sheetId!==capture.sheetId || sheet.revisionId!==capture.revision ||
        sheet.position!==capture.position || sheet.bag(sheet.position)){
        pauseVoice('Vị trí bao đã đổi. Kiểm tra lại trước khi cân tiếp.');return;
    }
    session.saving=true;
    const stop=session.stop;
    session.stop=null;
    session.capture=null;
    stop?.();
    capture.timing.save=performance.now();
    session.interim=null;
    session.candidate=null;
    session.status='Đang lưu bao…';
    focusCell=true;
    const nextCount=session.saved+1;
    const ok=await mutate('Ghi bao',(l,s)=>{
        const activeSheet=active(l,s);
        activeSheet.setVolatileBuffer(raw);
        activeSheet.commitNew();
        s.lastCreation=null;
    },true,nextCount%5===0,false);
    if(voiceSession!==session)return;
    session.saving=false;
    if(ok){
        session.saved=nextCount;
        session.correcting=false;
        capture.timing.ack=performance.now();
        session.lastTiming=capture.timing;
    }
    if(ok && !session.paused && foreground())listenForBag(session.source);
    else {
        session.status=ok?'Đã lưu. Mic tạm dừng.':'Chưa xác nhận lưu. Kiểm tra phiếu trước khi nhập lại.';
        render();
    }
}

async function action(a, v) { if (busy || updateFrozen || document.hidden)
    return; error = ''; switch (a) {
    case 'farmer-menu':
    case 'sheet-menu': {
        const farmer=currentFarmer();
        const target=a==='farmer-menu' ? farmer : farmer?.sheets.find(sheet=>sheet.sheetId===v);
        if (!target || dis()) return;
        destruction={kind:a==='farmer-menu'?'farmer':'sheet', id:v, farmerId:farmer.groupId,
            label:target.label, counts:countRecords(a==='farmer-menu'?farmer.sheets:[target])};
        modal=a==='sheet-menu'?'sheet-edit':'record-menu';formDraft={};render();break;
    }
    case 'request-delete':
        guard();
        if (!destruction || dis()) return;
        modal='confirm-destruction';render();break;
    case 'request-reset':
        if (!['practice','ledger'].includes(v)) return;
        if (v!==mode) await changeMode(v);
        if (v!==mode || dis()) return;
        destruction={kind:'reset',label:scopeLabel(mode),counts:countRecords(ledger.groups.flatMap(g=>g.sheets))};
        modal='confirm-destruction';render();break;
    case 'destructive-backup':
        if (modal==='confirm-destruction' && mode==='ledger') await downloadBackup(undefined,true);
        break;
    case 'farmer': farmerId=v;render();window.scrollTo(0,0);break;
    case 'farmers': farmerId=null;render();window.scrollTo(0,0);break;
    case 'price': document.querySelector('[name=priceText]').value=v; break;
    case 'list': guard(); stopVoice(); farmerId=sheet.groupId;listOpen=true; render(); break;
    case 'hide-keys': keyboardOpen=false; render(); break;
    case 'open-sheet': {boardScroll=0;const g=ledger.groups.find(g=>g.sheets.some(sh=>sh.sheetId===v)); listOpen=false; keyboardOpen=true; focusCell=true; await mutate('Mở phiếu',(_,s)=>{s.groupId=g.groupId;s.sheetId=v;s.route='weigh'});break;}
    case 'modal':
        if(v==='storage') void refreshStorageStatus();
        if(voiceSession)pauseVoice('Mic tạm dừng. Bấm nghe lại để tiếp tục.');
        showModal(v);
        break;
    case 'close':
        modal = '';
        render();
        break;
    case 'key':
        await key(v);
        break;
    case 'record':
        if (!validRaw(buffer))
            throw Error('INVALID_RAW');
        if (sheet?.bag(sheet.position)) {
            modal = 'edit';
            render();
        }
        else
            await commitRaw(buffer);
        break;
    case 'delete':
        guard();
        modal = 'delete';
        render();
        break;
    case 'confirm':
        if (v !== 'edit' && v !== 'delete')
            return;
        await mutate(v === 'edit' ? 'Sửa bao' : 'Xóa bao', (l, s) => { const sh = active(l, s); sh.setVolatileBuffer(buffer); sh.confirm(sh.prepare(v)); s.lastCreation = null; }, true, false);
        break;
    case 'slot':
        if(voiceSession){pauseVoice('Mic tạm dừng khi đổi ô.');return;}
        keyboardOpen=true; focusCell=true;
        if (sheet.position===Number(v)) { render(); break; }
    case 'page':
    case 'board-add':
        guard(); focusCell=true;
        await mutate('Chọn vị trí', (l, s) => { const sh = active(l, s); if (a === 'slot')
            sh.select(Number(v));
        else if (a === 'page')
            sh.selectBoard(Number(v));
        else
            sh.addBoard(); });
        break;
    case 'undo':
        guard();
        if (sheet?.canUndo)
            await mutate('Hoàn tác', (l, s) => { active(l, s).undo(); s.lastCreation = null; });
        else
            await undoCreate();
        break;
    case 'undo-create':
        await undoCreate();
        break;
    case 'auto':
        guard();
        await mutate('Thiết lập nhập', (l, s) => active(l, s).setAuto(!active(l, s).auto), false, false, false);
        break;
    case 'persist-storage':
        try {
            const granted = await navigator.storage?.persist?.();
            storageRequest = granted===true ? 'Trình duyệt đã cấp quyền lưu trữ lâu dài.' :
                granted===false ? 'Trình duyệt chưa cấp quyền lưu trữ lâu dài. Hãy giữ bản sao lưu.' :
                'Trình duyệt này chưa hỗ trợ yêu cầu lưu trữ lâu dài.';
        } catch { storageRequest='Chưa yêu cầu được quyền lưu trữ lâu dài.'; }
        await refreshStorageStatus();
        if(modal==='storage')render();
        break;
    case 'check-update':
        await checkAppUpdate();break;
    case 'fullscreen':
        try{
            if(document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
            modal='';render();
        }catch{
            error='Chrome chưa cho phép toàn màn hình. Bạn vẫn có thể cân bình thường.';
            render();
        }
        break;
    case 'install-pwa':
        if(installPrompt){
            const prompt=installPrompt;installPrompt=null;
            try{
                await prompt.prompt();await prompt.userChoice;
                modal='';render();
            }catch{showModal('install');}
        }else showModal('install');
        break;
    case 'sound':
        soundOn = !soundOn; remember('sound',soundOn);
        if (soundOn)
            armSound();
        render();
        break;
    case 'voice':
        if(dis() || !sheet || sheet.bag(sheet.position)) return;
        if(soundOn)armSound();
        voiceSession={status:'',saved:0,auto:false,online:preference('voice-online',false),transcript:''};
        focusCell=true;
        startPreferredVoice();
        break;
    case 'voice-retry':
        if(soundOn)armSound();
        startPreferredVoice();
        break;
    case 'voice-install': {
        const session=voiceSession;
        if(!session || session.installing)return;
        session.installing=true;session.status='Đang tải gói tiếng Việt…';render();
        try {voiceLocal=await installLocalVoice()} catch {voiceLocal='unavailable'}
        if(voiceSession!==session)return;
        session.installing=false;
        session.status=voiceLocal==='available'?'Đã có gói tiếng Việt tại chỗ.':'Thiết bị chưa cài được gói tiếng Việt.';
        render();break;
    }
    case 'voice-edit': {
        const session=voiceSession;
        if(!session || session.saving || session.installing || dis())break;
        const stop=session.stop;
        session.capture=null;
        session.stop=null;
        session.candidate=null;
        session.interim=null;
        session.ambiguous=false;
        session.transcript='';
        // Confirm this correction explicitly, then resume the selected auto mode.
        session.correcting=true;
        session.retriedChatter=false;
        stop?.();
        startPreferredVoice();
        break;
    }
    case 'voice-confirm':
        await saveVoiceBag(voiceSession?.candidate ?? voiceSession?.interim);
        break;
    case 'voice-settings':
        if(voiceSession){voiceSession.settings=!voiceSession.settings;render();}
        break;
    case 'voice-stop':
        if(voiceSession)voiceSession.reconnect=false;
        pauseVoice('Mic đã dừng.');
        break;
    case 'voice-keyboard': {
        const draft=voiceSession?.candidate ?? voiceSession?.interim;
        if(/^[0-9]{1,3}$/.test(draft ?? ''))buffer=draft;
        stopVoice();
        keyboardOpen=true;
        focusCell=true;
        render();break;
    }
    case 'switch':
        guard();
        farmerId=null;listOpen=true;
        await changeMode(v);
        break;
    case 'backup':
        await downloadBackup();
        break;
    case 'archives':
        guard();
        archives = await store.listArchives(mode);
        modal = 'archives';
        render();
        break;
    case 'archive-export': {
        const h = archives.find(x => x.generation === v);
        if (h)
            await downloadBackup(h);
        break;
    }
    case 'pick-file':
        guard();
        document.getElementById('backup-input')?.click();
        break;
    case 'history':
        await openHistory();
        break;
    case 'history-version':
        selectedHistory = await store.historical(head, Number(v));
        modal = 'history-view';
        render();
        break;
    case 'restore':
        if (!backup || !writable)
            return;
        if (!confirm('Khôi phục bản sao vào kho hiện tại? Kho cũ được giữ riêng.'))
            return;
        busy = true;
        render();
        try {
            head = await fenced(()=>store.restore(head, backup));
            listOpen=true;farmerId=null;
            loadDates();
            modal = '';
            backup = null;
            notice = 'Đã khôi phục và đọc lại';
            refreshModels();
        }
        catch (e) {
            error = message(e);
            writable = false;
        }
        finally {
            busy = false;
            render();
        }
        break;
    case 'persist':
        try {
            const ok = await navigator.storage.persist();
            notice = ok ? 'Trình duyệt đã cấp chế độ giữ dữ liệu' : 'Chưa được cấp chế độ giữ dữ liệu';
            alert(notice);
        }
        catch {
            alert('Thiết bị chưa hỗ trợ yêu cầu giữ dữ liệu');
        }
        break;
} }
root.addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (!b || b.disabled)
    return; e.preventDefault(); void action(b.dataset.act, b.dataset.value ?? '').catch(e => { error = message(e); render(); }); });
async function confirmDestruction() {
    if (modal!=='confirm-destruction' || dis() || !destruction || !foreground()) return;
    const {kind, id, farmerId: parent}=destruction;
    if(kind==='reset'){
        busy=true;render();
        try {
            head=await fenced(()=>store.reset(head));
            buffer='';formDraft={};backup=null;backupFile='';history=[];archives=[];selectedHistory=null;stopVoice();
            farmerId=null;listOpen=true;keyboardOpen=true;boardScroll=0;
            try {localStorage.removeItem('snd-ui-terms-'+mode)}catch{}
            refreshModels();loadDates();
            modal='';destruction=null;
        } catch(e) {
            error=message(e);writable=false;needsForegroundClaim=true;
        } finally {busy=false;render()}
        return;
    }
    guard();
    const ok=await mutate(kind==='farmer'?'Xóa nông dân':'Xóa phiếu cân',(l,s)=>{
        if(kind==='farmer') l.removeGroup(parent);
        else l.removeSheet(parent,id);
        if(s.groupId===parent && (kind==='farmer' || s.sheetId===id)){
            s.groupId=kind==='farmer'?null:parent;
            s.sheetId=null;
            s.route=kind==='farmer'?'groups':'sheets';
        }
        s.lastCreation=null;
    });
    if(ok){
        if(kind==='farmer')farmerId=null;
        destruction=null;render();
    }
}
root.addEventListener('submit', e => { const f = e.target; if (!f.dataset.form || busy || updateFrozen || document.hidden)
    return; e.preventDefault(); const d = Object.fromEntries(Array.from(new FormData(f), ([k, v]) => [k, String(v)])); formDraft = d; void (async () => { if(f.dataset.form==='destroy'){if(d.ack==='on')await confirmDestruction();return;} guard(); if (f.dataset.form === 'prices') {
    const prices=d.prices.split(',').map(x=>x.trim()).filter(Boolean);
    if(prices.some(x=>!(/^[1-9][0-9]{0,11}$/).test(x))) throw Error('Đơn giá phải là số nguyên dương.');
    remember('prices',[...new Set(prices)]); modal='settings';render();
} else if (['farmer-new','farmer-edit'].includes(f.dataset.form)) {
    const create=f.dataset.form==='farmer-new';
    let id=farmerId;
    const ok=await mutate(create?'Thêm nông dân':'Sửa nông dân',(l,s)=>{
        if(create) id=l.addGroup(d.label,d.year).groupId;
        else l.updateGroup(id,d.label,d.year);
        s.groupId=id;s.sheetId=null;s.route='sheets';s.lastCreation=null;
    });
    if(ok){farmerId=id;if(create)loadDates();render()}
} else if (f.dataset.form==='sheet-edit') {
    if(!destruction || destruction.kind!=='sheet')return;
    const target={...destruction},terms=readTerms(d);
    const ok=await mutate('Sửa thông tin phiếu',(l,s)=>{
        const sh=l.group(target.farmerId).sheets.find(sh=>sh.sheetId===target.id);
        if(!sh)throw Error('Không tìm thấy phiếu');
        sh.updateDetails(d.label,d.weighingDate);
        applyTerms(sh,terms);s.lastCreation=null;
    });
    if(ok){remember('terms-'+mode,terms);if(terms.priceText)remember('recent-price',terms.priceText);destruction=null;}
} else if (['terms','sheet-new'].includes(f.dataset.form)) {
    const t=readTerms(d), creating=f.dataset.form==='sheet-new';
    const ok=await mutate(creating?'Tạo phiếu':'Giá và trừ bì',(l,s)=>{
        if(creating){
            const g=l.group(farmerId);
            const sh=l.addSheet(g.groupId,d.label);
            s.groupId=g.groupId;s.sheetId=sh.sheetId;s.route='weigh';
        }
        applyTerms(active(l,s),t);s.lastCreation=null;
    });
    if(ok){remember('terms-'+mode,t);if(t.priceText)remember('recent-price',t.priceText);
        if(creating){loadDates();boardScroll=0;listOpen=false;keyboardOpen=true;focusCell=true;render();}}
}
else if (f.dataset.form === 'jump') {
    if (!/^[1-9][0-9]{0,4}$/.test(d.page ?? ''))
        throw Error('Trang không hợp lệ');
    await mutate('Đến trang', (l, s) => active(l, s).selectBoard((Number(d.page) - 1) * 3 + 1));
} })().catch(e => { error = message(e); render(); }); });
root.addEventListener('change', e => { const el = e.target; if(el.id==='voice-cloud' && voiceSession){
    voiceSession.online=el.checked;remember('voice-online',el.checked);
    if(!el.checked && voiceSession.source==='online')pauseVoice('Nhận dạng trực tuyến đã tắt.');
    if(el.checked && !voiceSession.stop){voiceSession.settings=false;startPreferredVoice();}
} if(el.id==='voice-auto' && voiceSession)voiceSession.auto=el.checked; if(el.name==='group') document.getElementById('group-name').hidden=!!el.value; if (el.id === 'tare-choice') {
    document.getElementById('tare-fields').hidden = el.value !== 'custom';
} if (el.id === 'sheet-select')
    void selectSheet(el.value).catch(e => { error = message(e); render(); }); if (el.id === 'backup-input' && el.files?.[0]) {
    const f = el.files[0];
    void (async () => { if (f.size > MAX_BACKUP)
        throw Error('BACKUP_SIZE_LIMIT'); busy = true; render(); try {
        backup = await store.inspect(await f.text(), mode);
        backupFile = f.name;
        modal = 'restore';
        error = '';
    }
    finally {
        busy = false;
        render();
    } })().catch(e => { backup = null; error = 'Bản sao không hợp lệ: ' + message(e); render(); });
} });
window.addEventListener('keydown', e => { if (!head || listOpen || state().route !== 'weigh' || modal || dis() || voiceSession || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target?.matches('input,select,textarea,[contenteditable]'))
    return; let job = null; if (/^[0-9]$/.test(e.key))
    job = key(e.key);
else if (e.key === 'Backspace')
    job = key('⌫');
else if (e.key === 'Escape')
    job = key('Xóa số');
else if (e.key === 'Enter' && (!e.target?.closest('button') || e.target?.closest('[data-slot]')))
    job = action('record', '');
else if (e.key.startsWith('Arrow') && e.target?.closest('[data-slot]') && sheet) {
    const l = layout(sheet.position), off = e.key === 'ArrowUp' && l.row > 1 ? -1 : e.key === 'ArrowDown' && l.row < 5 ? 1 : e.key === 'ArrowLeft' && l.columnInBoard > 1 ? -5 : e.key === 'ArrowRight' && l.columnInBoard < 5 ? 5 : 0;
    if (off)
        job = action('slot', String(sheet.position + off));
} if (job) {
    e.preventDefault();
    void job.catch(x => { error = message(x); render(); });
} });
window.addEventListener('paste', e => { if (!head || listOpen || state().route !== 'weigh' || modal || dis() || buffer || e.target?.matches('input,select,textarea'))
    return; e.preventDefault(); const v = e.clipboardData?.getData('text') ?? ''; if (!/^[0-9]{3}$/.test(v)) {
    error = 'Chỉ dán đúng 3 chữ số';
    render();
    return;
} buffer = v; saveSession(); if (validRaw(v) && !sheet.bag(sheet.position))
    void commitRaw(v).catch(x => { error = message(x); render(); });
else {if(validRaw(v))modal='edit'; render();} });
window.addEventListener('resize', () => {
    const scroller=root.querySelector('.board-scroll');
    if(scroller && !modal) renderBoards(scroller,true);
});
function resumeWriter(check=false){
    if(!head || !foreground() || busy || updateFrozen)return;
    if(check || !writable || needsForegroundClaim) void changeMode(mode,true);
}
function stepAside(event){
    if(!head)return;
    writable=false;needsForegroundClaim=true;
    // Android can briefly blur the page while its mic permission prompt is open.
    if(event?.type!=='blur' || !voiceSession?.stop || voiceSession.audioStarted || document.hidden)
        pauseVoice('Mic tạm dừng vì ứng dụng mất tiêu điểm.');
    if(!busy)void store.release(head).catch(()=>{});
}
// A passive window follows the acknowledged session without ever claiming a writer epoch.
window.addEventListener('storage',async event=>{
    if(event.key!=='snd-ui-session-'+mode || foreground() || writable || busy || modal || !head)return;
    const expected=head;
    const next=await store.read(mode).catch(()=>null);
    if(!next || head!==expected || foreground() || writable || busy || modal)return;
    head=next;buffer='';refreshModels();recoverSession();render();
});
window.addEventListener('offline',()=>{
    if(voiceSession?.source==='online' && voiceSession.stop){
        voiceSession.reconnect=true;
        pauseVoice('Mất mạng.');
    }
});
window.addEventListener('online',()=>{
    if(voiceSession?.online && voiceSession.reconnect && foreground())startPreferredVoice();
});
window.addEventListener('blur',stepAside);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')stepAside();else resumeWriter(true)});
window.addEventListener('focus',()=>resumeWriter(true));
window.addEventListener('pagehide',stepAside);
window.addEventListener('pageshow',e=>{if(e.persisted)resumeWriter(true)});
document.addEventListener('pointerdown',()=>resumeWriter(),{capture:true});
window.addEventListener('beforeunload', e => { if (busy || buffer || voiceSession?.stop) {
    e.preventDefault();
    e.returnValue = '';
} });
async function init() { try {
    store = new LocalStore();
    await store.open();
    let m = 'practice';
    try {
        if (localStorage.getItem('snd-rice-mode') === 'ledger')
            m = 'ledger';
    }
    catch { }
    await changeMode(m);
    void refreshStorageStatus();
    window.addEventListener('focus',()=>void refreshStorageStatus());
    if(/Android/i.test(navigator.userAgent) &&
       !matchMedia('(display-mode: standalone)').matches &&
       !matchMedia('(display-mode: fullscreen)').matches && !navigator.standalone &&
       !buffer && !modal && !busy){
        modal='welcome';render();
    }
    setInterval(() => {
        if(!foreground())return;
        if(needsForegroundClaim && !busy){resumeWriter();return;}
        if(!busy && writable){
            const expected=head;
            void store.heartbeat(expected).catch(()=>{
                if(head===expected){writable=false;needsForegroundClaim=false;}
            });
        }},3000);
    void localVoiceStatus().then(status => {
        voiceLocal=status;
        if(voiceSession && !voiceSession.source && !busy && !modal)render();
    });
    if ('serviceWorker' in navigator) {
        const workers=navigator.serviceWorker;
        let token='',registration,initialController=workers.controller;
        const safe=()=>!!head && !busy && !buffer && !voiceSession &&
            (!modal || ['settings','welcome','install','review','history','archives','group'].includes(modal));
        const offer=()=>{if(workers.controller && registration?.active && registration.waiting && registration.waiting!==registration.active && safe() && !updateFrozen)registration.waiting.postMessage({type:'offer-update'})};
        workers.addEventListener('message',event=>{
            const data=event.data;
            if(data?.type==='prepare-update'){
                const ready=Date.now()<data.deadline && safe() && (!updateFrozen || token===data.token);
                if(ready){saveSession();token=data.token;updateFrozen=true;}
                event.ports[0]?.postMessage({ready});
            }else if(data?.type==='cancel-update' && token===data.token){
                updateFrozen=false;token='';resumeWriter();
            }
        });
        workers.addEventListener('controllerchange',()=>{
            if(updateFrozen || (initialController && safe())) location.reload();
            initialController=workers.controller;
        });
        workers.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
            registration=reg;offer();
            checkAppUpdate=async()=>{
                updateMessage='Đang kiểm tra bản mới…';
                if(modal==='settings')render();
                try{
                    await reg.update();offer();
                    updateMessage=reg.installing?'Đang tải bản mới…':reg.waiting?'Bản mới đang chờ áp dụng.':'Đã kiểm tra bản cập nhật.';
                }catch{updateMessage='Chưa kiểm tra được. Hãy thử lại khi có mạng.';}
                if(modal==='settings')render();
            };
            const check=()=>{if(navigator.onLine && document.visibilityState==='visible')void checkAppUpdate();};
            window.addEventListener('online',check);
            setInterval(check,60000);
            reg.addEventListener('updatefound',()=>{
                const worker=reg.installing;
                worker?.addEventListener('statechange',()=>{if(worker.state==='installed')offer()});
            });
            setInterval(offer,2500);
            window.addEventListener('focus',()=>{offer();void reg.update().catch(()=>{})});
            return workers.ready;
        }).then(()=>{offlineReady=true}).catch(()=>{});
    }
}
catch (e) {
    root.innerHTML = `<div class="er-main"><h1>Sổ Nông Dân</h1><p class="er-error">Không mở được kho trên thiết bị: ${esc(message(e))}</p><p>Không nhập cân khi chưa mở được kho.</p><button id="retry">Thử lại</button></div>`;
    document.getElementById('retry').addEventListener('click', () => location.reload());
} }
if (/Zalo|; wv\)|\bwv\b/i.test(navigator.userAgent)) {
    location.replace(new URL('open.html#help',location.href).href);
} else {
    void init();
}
