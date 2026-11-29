/** Dependency-free practice renderer of the recovered ER-03 interaction and Field Ledger CSS. */
import { layout, boardPositions, validRaw } from '../early-release/working.js';
import { sheetPreview, groupPreview, groupSnapshot, applyTerms, rawWeightDisplay, errorCode, mass, money, integerText } from '../early-release/preview.js';
import { LocalStore, newIds, jsonClone, materialize } from './store.js';
import { voiceAvailable, listen, parseVoice, armSound, savedSound } from './voice.js';
const root = document.getElementById('app');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = '<svg class="leaf" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 26C5 10 15 5 27 5c0 13-5 21-18 21M4 30 20 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const errMap = { EXCESS_TARE: 'Bì vượt tổng gộp. Kiểm tra lại trừ bì.', INVALID_RAW: 'Nhập đúng 3 số, khác 000.', INVALID_TARE_KG: 'Kg bì phải lớn hơn 0, tối đa 3 số lẻ.', INVALID_POSITIVE_INTEGER: 'Nhập số nguyên dương, tối đa 12 chữ số.', BUFFER_PENDING: 'Ghi hoặc xóa số đang nhập trước.', STALE_WRITER_OR_VERSION: 'Phiên nhập đã thay đổi. Mở lại để kiểm tra, không nhập trùng.', OUTCOME_UNKNOWN_REOPEN: 'Chưa xác định kết quả ghi. Mở lại và đối chiếu bao trước khi nhập tiếp.', INVALID_GROUP: 'Nhập tên nhóm và năm gồm 4 chữ số.', INVALID_LABEL: 'Nhập tên phiếu.', RESOURCE_LIMIT: 'Đã đạt giới hạn kỹ thuật. Không tự chia phiếu.', UNDO_CREATE_BLOCKED: 'Chỉ hoàn tác tạo nhóm/phiếu còn trống.', VOICE_OFFLINE_UNAVAILABLE: 'Thiết bị chưa hỗ trợ nhận dạng tiếng Việt tại chỗ.' };
const message = (e) => errMap[errorCode(e)] ?? (e instanceof Error ? errMap[e.message] ?? e.message : String(e));
let store, head, ledger, mode = 'practice', writable = false, busy = false, buffer = '', error = '', notice = '', modal = '', formDraft = {}, preview = null, groupResult = null, calcError = '', groupError = '', offlineReady = false, voiceOK = false, voiceStop = null, voiceQueue = [], history = [], selectedHistory = null, backup = null, backupFile = '', soundOn = true, archives = [];
let selected, sheet;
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
const dis = () => busy || !writable;
const kg = (q) => mass(q).replace(/ kg$/, '');
function sheetRows(p, detail = false, err = calcError) { const rows = [['Số bao', p?.count ?? '—'], ['Tổng gộp', mass(p?.grossGram ?? null)], ['Trừ bì', mass(p?.tareGram ?? null)], ['Sau trừ bì', mass(p?.physicalNetGram ?? null)], ['KL tính tiền', mass(p?.settlementGram ?? null)], ['Đơn giá', p?.priceVndPerKg ? integerText(p.priceVndPerKg) + ' đ/kg' : '—'], ['Thành tiền', money(p?.amountVnd ?? null)]]; if (detail)
    rows.push(['Sai số làm tròn', mass(p?.residualGram ?? null)]); return `<dl class="er-rows">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="${err ? 'er-error' : 'er-warning'}">${esc(err || (!p ? 'Chưa tính được' : p.completeness === 'EMPTY' ? 'Chưa có bao' : p.completeness === 'MISSING_TARE' ? 'Chưa có tỷ lệ bì' : p.completeness === 'MISSING_PRICE' ? 'Chưa có đơn giá' : ''))}</p>`; }
function groupRows() { const p = groupResult; if (!p)
    return `<p class="er-error">${esc(groupError || 'Chưa tính được nhóm')}</p>`; const a = p.coverage.amountVnd; return `<dl class="er-rows"><div><dt>Số phiếu</dt><dd>${p.sheets.length}</dd></div><div><dt>Số bao</dt><dd>${p.count}</dd></div><div><dt>Tổng gộp</dt><dd>${esc(mass(p.grossGram))}</dd></div><div><dt>Thành tiền · nhóm${a.completeness === 'PARTIAL' ? `<small>Đã tính ${a.knownSheetCount} phiếu: ${esc(money(a.knownSubtotal))} · Thiếu ${a.missingSheetCount}</small>` : ''}</dt><dd>${esc(money(a.completeValue))}</dd></div>${['tareGram', 'physicalNetGram', 'settlementGram'].map((k, i) => { const a = p.coverage[k]; return `<div><dt>${['Trừ bì', 'Sau trừ bì', 'KL tính tiền'][i]}${a.completeness === 'PARTIAL' ? `<small>Đã tính ${a.knownSheetCount} phiếu: ${esc(mass(a.knownSubtotal))} · Thiếu ${a.missingSheetCount}</small>` : ''}</dt><dd>${esc(mass(a.completeValue))}</dd></div>`; }).join('')}</dl>`; }
let listOpen = true, keyboardOpen = true, focusCell = false;
function preference(key, fallback) {
    try { return JSON.parse(localStorage.getItem('snd-ui-' + key)) ?? fallback; } catch { return fallback; }
}
function remember(key, value) {
    try { localStorage.setItem('snd-ui-' + key, JSON.stringify(value)); } catch {}
}
soundOn = preference('sound', true);
function termsForm(t = {}) {
    const choice = formDraft.choice ?? (t.noTare ? 'none' : t.hasTare ? 'custom' : '');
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
function renderList() {
    return '<div class="er-section-head"><h2>Phiếu cân lúa</h2>'+btn('modal','＋ Tạo phiếu','er-primary',dis(),'sheet-new')+'</div>'+
        (ledger.groups.map(g=>`<section class="sheet-group"><h3>${esc(g.label)} <small>${esc(g.year)}</small></h3>${g.sheets.map(sh=>`<button type="button" data-act="open-sheet" data-value="${esc(sh.sheetId)}" class="er-list-item" ${dis()?'disabled':''}>${esc(sh.label)}<small>${sh.content().slots.filter(slot=>slot.bag).length} bao</small></button>`).join('') || '<p>Chưa có phiếu</p>'}</section>`).join('') || '<p>Chưa có phiếu cân.</p>');
}
function weigh() { if (!sheet || !selected)
    return ''; const s = sheet, l = layout(s.position), p = preview; return `<section><div class="er-context"><div><strong>${esc(selected.label)}</strong><small>${esc(selected.year)}</small></div><select aria-label="Chọn phiếu" id="sheet-select" ${dis() ? 'disabled' : ''}>${selected.sheets.map(sh => `<option value="${esc(sh.sheetId)}" ${sh.sheetId === s.sheetId ? 'selected' : ''}>${esc(sh.label)}</option>`).join('')}</select></div><div class="er-totals"><div><small>Số bao · phiếu</small><strong id="bag-count">${p?.count ?? '—'}</strong></div><div><small>Tổng gộp (kg)</small><strong>${p ? esc(kg(p.grossGram)) : '—'}</strong></div><div><small>Gộp · bảng (kg)</small><strong>${p ? esc(kg(p.boards.find(b => b.index === String(l.board))?.grossGram ?? { numerator: '0', denominator: '1' })) : '—'}</strong></div></div><div class="er-workspace"><div><div class="er-pages">${btn('page', '‹', '', dis() || l.page === 1, String((l.page - 2) * 3 + 1), 'Trang trước')}${btn('modal', `Trang ${l.page}/${Math.ceil(s.boards / 3)}`, '', dis(), 'jump')}${btn('page', '›', '', dis() || l.page >= Math.ceil(s.boards / 3), String(l.page * 3 + 1), 'Trang sau')}<span>3 bảng/trang</span>${btn('board-add', '＋ Bảng', '', dis())}</div><div class="er-tabs">${[0, 1, 2].map(i => { const b = (l.page - 1) * 3 + i + 1; return `<button data-act="page" data-value="${b}" ${dis() || b > s.boards ? 'disabled' : ''} ${l.board === b ? 'aria-current="true"' : ''}><strong>Bảng ${b}</strong><small>${b > s.boards ? 'Chưa tạo' : `${p?.boards.find(x => x.index === String(b))?.count ?? (p ? '0' : '—')}/25 bao`}</small></button>`; }).join('')}</div><div class="er-grid" aria-label="Bảng cân theo cột">${boardPositions(l.board).map(pos => { const bag = s.bag(pos), trace = p?.slots.find(t => t.position === String(pos)); const v = trace?.bag ? kg(trace.bag.grossGram) : bag ? rawWeightDisplay(bag.raw).replace(' kg', '') : '—'; return `<button type="button" data-act="slot" data-value="${pos}" data-slot="${pos}" aria-label="Bao ${pos}, ${bag ? esc(rawWeightDisplay(bag.raw)) : 'chưa nhập'}" aria-pressed="${s.position === pos}" ${dis() ? 'disabled' : ''}><small>${pos}</small><strong>${esc(v)}</strong></button>`; }).join('')}</div><div class="er-columns">${[0, 1, 2, 3, 4].map(i => { const b = p?.columns.find(x => x.index === String((l.board - 1) * 5 + i + 1)); return `<div><small>Cột ${i + 1}</small><strong>${b ? esc(kg(b.grossGram)) : '—'}</strong></div>`; }).join('')}</div></div><div><div class="entry-dock" ${keyboardOpen?"":"hidden"}><div class="er-buffer"><div><small id="cursor">Bao ${s.position}${s.bag(s.position) ? ` · Sửa ${esc(rawWeightDisplay(s.bag(s.position).raw))}` : ''}</small><strong aria-label="Số đang nhập">${esc(buffer.padEnd(3, '–'))}</strong></div><div><strong class="er-buffer-mass">${esc(rawWeightDisplay(buffer))}</strong><small>Theo cột · ${s.auto ? 'Tự ghi' : 'Ghi tay'}</small></div>${btn('hide-keys','Ẩn bàn phím')}${btn('undo', '↶', '', dis() || (!s.canUndo && !state().lastCreation), '', 'Hoàn tác')}</div>${buffer === '000' ? '<p class="er-error">Khối lượng phải lớn hơn 0.</p>' : ''}<div class="er-keypad">${['1', '2', '3', '⌫', '4', '5', '6', 'Xóa số', '7', '8', '9', 'Ô kế', '0'].map(k => btn('key', k, /^[0-9]$/.test(k) ? 'digit' : 'control', dis(), k, k === '⌫' ? 'Xóa một số' : '')).join('')}${btn('record', s.bag(s.position) ? 'Ghi sửa' : 'Ghi bao', 'er-primary er-record', dis() || !validRaw(buffer))}${btn('delete', 'Xóa ô', '', dis() || !s.bag(s.position) || !!buffer)}</div></div><small id="save-status" class="${busy ? 'er-warning' : 'er-muted'}" role="status">${busy ? 'Đang ghi trên thiết bị…' : !writable ? 'Chỉ đọc · kiểm tra phiên nhập' : buffer ? 'Số đang nhập chưa lưu' : notice || 'Đã đọc dữ liệu trên thiết bị'}</small><div class="er-actions">${btn('modal', 'Giá và trừ bì', '', dis(), 'terms')}${btn('modal', 'Xem phiếu ›', '', busy, 'review')}</div>${voiceOK ? `<div class="er-actions">${btn('voice', '🎙 Nhập giọng nói', '', dis() || !!buffer)}</div>` : ''}<section class="er-review"><h2>Tạm tính · ${esc(s.label)}</h2>${sheetRows(p)}</section></div></div></section>`; }
function field(name, label, value, max = 100, inputMode = 'text') { return `<label>${esc(label)}<input name="${esc(name)}" value="${esc(value)}" maxlength="${max}" inputmode="${inputMode}"></label>`; }
function dialogContents() {
    const s = sheet;
    let title = '', body = '';
    switch (modal) {
        case 'sheet-new': {
            title = 'Tạo phiếu cân';
            const defaultGroup = formDraft.group ?? selected?.groupId ?? ledger.groups[0]?.groupId ?? '';
            body = '<form data-form="sheet-new">'+field('label','Tên phiếu',formDraft.label ?? 'Phiếu '+String(ledger.groups.reduce((n,g)=>n+g.sheets.length,0)+1).padStart(2,'0'))+
                '<label>Nhóm phiếu<select name="group">'+ledger.groups.map(g=>`<option value="${esc(g.groupId)}" ${g.groupId===defaultGroup?'selected':''}>${esc(g.label)} · ${esc(g.year)}</option>`).join('')+`<option value="" ${defaultGroup?'':'selected'}>Nhóm mới</option></select></label><div id="group-name" ${defaultGroup?'hidden':''}>`+field('groupName','Tên nhóm',formDraft.groupName ?? String(new Date().getFullYear()))+'</div>'+
                termsForm(preference('terms-'+mode,{}))+'<button class="er-primary">Tạo phiếu</button></form>';
            break;
        }
        case 'terms':
            title = 'Giá và trừ bì';
            body = '<form data-form="terms">'+termsForm(s.terms)+'<button class="er-primary">Lưu thay đổi</button></form>';
            break;
        case 'review':
            title = s.label;
            body = sheetRows(preview,true);
            break;
        case 'group':
            title = selected.label;
            body = groupRows();
            break;
        case 'settings':
            title = 'Cài đặt';
            body = '<div class="data-actions">'+btn('history','Lịch sử')+btn('backup','Sao lưu')+btn('pick-file','Khôi phục từ tệp')+btn('archives','Bản lưu trước khôi phục')+
                btn('sound',soundOn?'Âm báo hết cột · Bật':'Âm báo hết cột · Tắt')+(s&&!listOpen?btn('auto',s.auto?'Tự ghi · Bật':'Tự ghi · Tắt','',dis()):'')+
                btn('modal','Giá chọn nhanh','','','prices')+btn('switch',mode==='practice'?'Mở kho phiếu thứ hai':'Mở kho phiếu thứ nhất','',busy,mode==='practice'?'ledger':'practice')+
                '</div><input type="file" id="backup-input" accept=".json,application/json" hidden>';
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
            } return `<h3>${esc(sh.label)}</h3>${sheetRows(p, false, e)}<details><summary>Danh sách bao nguyên văn</summary><pre>${esc(sh.content.slots.map(x => `${x.position}: ${x.bag?.raw ?? '—'}`).join('\n'))}</pre></details>`; }).join('')}`).join('') || '<p>Chưa có phiếu.</p>';
            break;
        case 'archives':
            title = 'Bản cũ trước khôi phục';
            body = archives.length ? archives.map(h => btn('archive-export', `Tải kho cũ · ${h.version} thao tác · ${h.generation.slice(0, 8)}`, 'er-wide', busy, h.generation)).join('') : '<p>Chưa có bản cũ.</p>';
            break;
        case 'restore':
            title = 'Kiểm tra bản sao';
            body = `<p>${esc(backupFile)}</p><p>Checksum và lịch sử hợp lệ · ${backup?.payload.version ?? 0} thao tác · ${backup?.payload.state.ledger.groups.length ?? 0} nhóm.</p><p class="er-warning">Khôi phục sẽ thay kho đang mở bằng thế hệ mới; bản cũ được giữ trong DB. Nên tải bản sao kho hiện tại trước.</p>${btn('backup', 'Tải bản sao hiện tại', 'er-wide', busy)}${btn('restore', 'Xác nhận khôi phục', 'er-primary er-wide', dis())}`;
            break;
        case 'voice':
            title = 'Xác nhận số nhận dạng';
            body = `<p>${voiceQueue.map(x => esc(rawWeightDisplay(x))).join(' · ')}</p><p>Kiểm tra từng số trước khi ghi. Không tự sửa số.</p>${btn('voice-confirm', 'Đúng, ghi lần lượt', 'er-primary er-wide', dis() || !voiceQueue.length)}${btn('close', 'Không đúng · Hủy', 'er-wide')}`;
            break;
        default: return '';
    }
    return `<dialog id="modal" aria-labelledby="modal-title"><header class="er-dialog-head"><h2 id="modal-title">${esc(title)}</h2>${btn('close', '×', '', busy, '', 'Đóng')}</header><div class="er-dialog-body">${error ? `<p class="er-error" role="alert">${esc(error)}</p>` : ''}${body}</div></dialog>`;
}
function render() {
    const old = document.activeElement;
    const previous = old?.dataset.act && old?.dataset.value ? { act: old.dataset.act, value: old.dataset.value } : null;
    const w = !listOpen && !!sheet && state().route==='weigh';
    const brand = `<span class="er-brand">${icon} Sổ Nông Dân</span>`;
    root.innerHTML = `<div class="ledger-shell er-app ${w?'er-weigh':''}" aria-busy="${busy}"><main class="er-main"><header class="er-header">${w?btn('list','‹ Phiếu cân','',dis()):''}<h1>${w?esc(sheet.label):brand}</h1>${btn('modal','⚙','','','settings','Cài đặt')}</header>${!writable?'<p>Phiếu đang mở ở phiên khác.</p>'+btn('takeover','Tiếp quản nhập'):''}${error&&!modal?`<p class="er-error" role="alert">${esc(error)}</p>`:''}${w?weigh():renderList()}</main></div>${dialogContents()}`;
    const dock = root.querySelector('.entry-dock');
    if (dock && !dock.hidden && !modal) {
        const fit = () => {
            if (!dock.isConnected) return;
            const height = getComputedStyle(dock).position==='fixed'?dock.getBoundingClientRect().height:0;
            root.style.setProperty('--dock-height',height+'px');
            if (focusCell && !busy) {
                focusCell=false;
                const cell=root.querySelector('[data-slot][aria-pressed=true]');
                if(cell) cell.scrollIntoView({block:'nearest'});
            }
        };
        fit();
    } else root.style.setProperty('--dock-height','0px');
    const d = document.getElementById('modal');
    if (d) {
        if (typeof d.showModal === 'function') d.showModal();
        else d.setAttribute('open', '');
        d.addEventListener('cancel', e => { e.preventDefault(); if (!busy) {
            modal = '';
            voiceQueue = [];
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
async function mutate(kind, fn, clear = false, audible = false, close = true) { if (busy || !writable)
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
    head = await store.commit(head, next, kind);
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
    writable = false;
    return false;
}
finally {
    busy = false;
    render();
} }
async function changeMode(m, force = false) { if (busy)
    return; guard(); busy = true; try {
    const x = await store.claim(m, force);
    head = x.head;
    writable = x.writable;
    mode = m;
    try {
        localStorage.setItem('snd-rice-mode', m);
    }
    catch { }
    modal = '';
    buffer = '';
    notice = 'Đã đọc dữ liệu trên thiết bị';
    error = '';
    refreshModels();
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
} if (validRaw(buffer) && sheet.auto && !sheet.bag(sheet.position)) {
    await commitRaw(buffer);
    return;
} render(); }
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
function showModal(m) { if (m !== 'review' && m !== 'settings' && m !== 'group')
    guard(); modal = m; formDraft = {}; error = ''; render(); }
async function downloadBackup(archive) { guard(); busy = true; render(); try {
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
async function startVoice() { guard(); if (dis() || !sheet || sheet.bag(sheet.position))
    throw Error('Chọn ô trống trước'); armSound(); soundOn = true; notice = 'Đang nghe tại chỗ…'; render(); try {
    voiceStop = await listen(text => { voiceStop = null; const parsed = parseVoice(text); if (!parsed) {
        error = 'Không nhận dạng được chuỗi 3 chữ số. Nhập tay.';
        render();
        return;
    } voiceQueue = parsed; modal = 'voice'; render(); }, e => { voiceStop = null; error = 'Không nghe được: ' + e; render(); });
}
catch (e) {
    voiceStop = null;
    throw e;
} }
async function action(a, v) { if (busy)
    return; error = ''; if (voiceStop && a !== 'close') {
    voiceStop();
    voiceStop = null;
} switch (a) {
    case 'price': document.querySelector('[name=priceText]').value=v; break;
    case 'list': guard(); listOpen=true; render(); break;
    case 'hide-keys': keyboardOpen=false; render(); break;
    case 'open-sheet': {const g=ledger.groups.find(g=>g.sheets.some(sh=>sh.sheetId===v)); listOpen=false; keyboardOpen=true; focusCell=true; await mutate('Mở phiếu',(_,s)=>{s.groupId=g.groupId;s.sheetId=v;s.route='weigh'});break;}
    case 'modal':
        showModal(v);
        break;
    case 'close':
        modal = '';
        voiceQueue = [];
        voiceStop?.();
        voiceStop = null;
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
    case 'sound':
        soundOn = !soundOn; remember('sound',soundOn);
        if (soundOn)
            armSound();
        render();
        break;
    case 'voice-check':
        voiceOK = await voiceAvailable();
        notice = voiceOK ? 'Nhận dạng tại chỗ khả dụng' : 'Không có gói tiếng Việt tại chỗ';
        if (!voiceOK)
            error = notice;
        render();
        break;
    case 'voice':
        await startVoice();
        break;
    case 'voice-confirm': {
        const q = [...voiceQueue];
        modal = '';
        voiceQueue = [];
        for (const raw of q) {
            if (!sheet || sheet.bag(sheet.position)) {
                error = 'Dừng: vị trí kế tiếp đã có bao.';
                render();
                break;
            }
            buffer = raw;
            const ok = await commitRaw(raw);
            if (!ok)
                break;
        }
        break;
    }
    case 'switch':
        listOpen=true;
        await changeMode(v);
        break;
    case 'takeover':
        if (confirm('Tiếp quản trên tab này? Tab cũ sẽ không còn quyền ghi.')) {
            if (buffer && !confirm('Số chưa xác nhận sẽ bị bỏ. Hãy đối chiếu phiếu.'))
                return;
            buffer = '';
            await changeMode(mode, true);
        }
        break;
    case 'reload':
        if (!buffer || confirm('Bỏ số chưa xác nhận và mở lại để đối chiếu?')) {
            buffer = '';
            await changeMode(mode);
        }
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
            head = await store.restore(head, backup);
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
root.addEventListener('submit', e => { const f = e.target; if (!f.dataset.form || busy)
    return; e.preventDefault(); const d = Object.fromEntries(Array.from(new FormData(f), ([k, v]) => [k, String(v)])); formDraft = d; void (async () => { guard(); if (f.dataset.form === 'prices') {
    const prices=d.prices.split(',').map(x=>x.trim()).filter(Boolean);
    if(prices.some(x=>!(/^[1-9][0-9]{0,11}$/).test(x))) throw Error('Đơn giá phải là số nguyên dương.');
    remember('prices',[...new Set(prices)]); modal='settings';render();
} else if (['terms','sheet-new'].includes(f.dataset.form)) {
    const t=readTerms(d), creating=f.dataset.form==='sheet-new';
    const ok=await mutate(creating?'Tạo phiếu':'Giá và trừ bì',(l,s)=>{
        if(creating){
            const g=d.group?l.group(d.group):l.addGroup(d.groupName,String(new Date().getFullYear()));
            const sh=l.addSheet(g.groupId,d.label);
            s.groupId=g.groupId;s.sheetId=sh.sheetId;s.route='weigh';
        }
        applyTerms(active(l,s),t);s.lastCreation=null;
    });
    if(ok){remember('terms-'+mode,t);if(t.priceText)remember('recent-price',t.priceText);
        if(creating){listOpen=false;keyboardOpen=true;focusCell=true;render();}}
}
else if (f.dataset.form === 'jump') {
    if (!/^[1-9][0-9]{0,4}$/.test(d.page ?? ''))
        throw Error('Trang không hợp lệ');
    await mutate('Đến trang', (l, s) => active(l, s).selectBoard((Number(d.page) - 1) * 3 + 1));
} })().catch(e => { error = message(e); render(); }); });
root.addEventListener('change', e => { const el = e.target; if(el.name==='group') document.getElementById('group-name').hidden=!!el.value; if (el.id === 'tare-choice') {
    document.getElementById('tare-fields').hidden = el.value !== 'custom';
} if (el.id === 'sheet-select')
    void selectSheet(el.value).catch(e => { error = message(e); render(); }); if (el.id === 'backup-input' && el.files?.[0]) {
    const f = el.files[0];
    void (async () => { if (f.size > 32 * 1024 * 1024)
        throw Error('File quá lớn'); busy = true; render(); try {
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
window.addEventListener('keydown', e => { if (!head || listOpen || state().route !== 'weigh' || modal || dis() || voiceStop || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target?.matches('input,select,textarea,[contenteditable]'))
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
} buffer = v; if (validRaw(v) && sheet?.auto && !sheet.bag(sheet.position))
    void commitRaw(v).catch(x => { error = message(x); render(); });
else
    render(); });
window.addEventListener('resize', () => {
    const dock = root.querySelector('.entry-dock:not([hidden])');
    if (!dock || modal) return;
    root.style.setProperty('--dock-height', (getComputedStyle(dock).position==='fixed'?dock.offsetHeight:0)+'px');
    root.querySelector('[data-slot][aria-pressed=true]')?.scrollIntoView({block:'nearest'});
});
window.addEventListener('beforeunload', e => { if (busy || buffer || voiceStop) {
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
    setInterval(() => { if (!busy && writable)
        void store.heartbeat(head).then(h => { if (h.generation === head.generation && h.epoch === head.epoch && h.version === head.version)
            head = h; }).catch(e => { writable = false; error = message(e); render(); }); }, 12000);
    void voiceAvailable().then(v => { voiceOK = v; if (v && !busy && !modal)
        render(); });
    if ('serviceWorker' in navigator) {
        void navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => { offlineReady = true; if (!busy && !modal)
            render(); }).catch(() => { });
    }
}
catch (e) {
    root.innerHTML = `<div class="er-main"><h1>Sổ Nông Dân</h1><p class="er-error">Không mở được kho trên thiết bị: ${esc(message(e))}</p><p>Không nhập cân khi chưa mở được kho.</p><button id="retry">Thử lại</button></div>`;
    document.getElementById('retry').addEventListener('click', () => location.reload());
} }
void init();
