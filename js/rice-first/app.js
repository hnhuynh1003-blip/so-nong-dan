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
let store, head, ledger, mode = 'practice', writable = false, busy = false, buffer = '', error = '', notice = '', modal = '', formDraft = {}, preview = null, groupResult = null, calcError = '', groupError = '', offlineReady = false, voiceOK = false, voiceStop = null, voiceQueue = [], history = [], selectedHistory = null, backup = null, backupFile = '', soundOn = false, archives = [];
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
function sheetRows(p, detail = false, err = calcError) { const rows = [['Số bao', p?.count ?? '—'], ['Tổng gộp', mass(p?.grossGram ?? null)], ['Trừ bì', mass(p?.tareGram ?? null)], ['Sau bì (chính xác)', mass(p?.physicalNetGram ?? null)], ['KL tính tiền (thử)', mass(p?.settlementGram ?? null)], ['Đơn giá', p?.priceVndPerKg ? integerText(p.priceVndPerKg) + ' đ/kg' : '—'], ['Tiền tính thử', money(p?.amountVnd ?? null)]]; if (detail)
    rows.push(['Sai số làm tròn', mass(p?.residualGram ?? null)]); return `<dl class="er-rows">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="${err ? 'er-error' : 'er-warning'}">${esc(err || (!p ? 'Chưa tính được' : p.completeness === 'EMPTY' ? 'Chưa có bao' : p.completeness === 'MISSING_TARE' ? 'Chưa có tỷ lệ bì' : p.completeness === 'MISSING_PRICE' ? 'Chưa có đơn giá' : 'Tính thử · Chưa chốt nghiệp vụ'))}</p>${detail && p ? `<details><summary>Giá trị chính xác · B-P1</summary><pre>${esc(JSON.stringify({ revisionId: p.revisionId, grossGram: p.grossGram, tareGram: p.tareGram, physicalNetGram: p.physicalNetGram, settlementGram: p.settlementGram, residualGram: p.residualGram, amountVnd: p.amountVnd }, null, 2))}</pre></details>` : ''}`; }
function groupRows() { const p = groupResult; if (!p)
    return `<p class="er-error">${esc(groupError || 'Chưa tính được nhóm')}</p>`; const a = p.coverage.amountVnd; return `<dl class="er-rows"><div><dt>Số phiếu</dt><dd>${p.sheets.length}</dd></div><div><dt>Số bao</dt><dd>${p.count}</dd></div><div><dt>Tổng gộp</dt><dd>${esc(mass(p.grossGram))}</dd></div><div><dt>Tiền tính thử · nhóm${a.completeness === 'PARTIAL' ? `<small>Đã tính ${a.knownSheetCount} phiếu: ${esc(money(a.knownSubtotal))} · Thiếu ${a.missingSheetCount}</small>` : ''}</dt><dd>${esc(money(a.completeValue))}</dd></div>${['tareGram', 'physicalNetGram', 'settlementGram'].map((k, i) => { const a = p.coverage[k]; return `<div><dt>${['Trừ bì', 'Sau bì (chính xác)', 'KL tính tiền (thử)'][i]}${a.completeness === 'PARTIAL' ? `<small>Đã tính ${a.knownSheetCount} phiếu: ${esc(mass(a.knownSubtotal))} · Thiếu ${a.missingSheetCount}</small>` : ''}</dt><dd>${esc(mass(a.completeValue))}</dd></div>`; }).join('')}</dl>`; }
function sheetList() { return selected?.sheets.map(s => `<button class="er-list-item" data-act="sheet" data-value="${esc(s.sheetId)}"${dis() ? ' disabled' : ''}><strong>${esc(s.label)}</strong><small>${s.content().slots.filter(x => x.bag).length} bao · ${s.terms.priceText ? esc(integerText(s.terms.priceText) + ' đ/kg') : 'Chưa có đơn giá'}</small></button>`).join('') ?? ''; }
function groups() { return ledger.groups.map(g => `<button class="er-list-item" data-act="group" data-value="${esc(g.groupId)}"${dis() ? ' disabled' : ''}><strong>${esc(g.label)}</strong><small>${esc(g.year)} · ${g.sheets.length} phiếu</small></button>`).join('') || '<p class="er-muted">Chưa có nhóm.</p>'; }
function nav() { return `<nav class="er-nav rice-nav" aria-label="Điều hướng">${btn('nav', '⌂  Trang chủ', '', dis(), 'home')}${btn('nav', 'Cân lúa', '', dis(), 'groups')}${btn('nav', 'Dữ liệu', '', dis(), 'data')}</nav>`; }
function weigh() { if (!sheet || !selected)
    return ''; const s = sheet, l = layout(s.position), p = preview; return `<section><div class="er-context"><div><strong>${esc(selected.label)}</strong><small>${esc(selected.year)} · ${esc(mode === 'practice' ? 'Tập cân' : 'Sổ thử')}</small></div><select aria-label="Chọn phiếu" id="sheet-select" ${dis() ? 'disabled' : ''}>${selected.sheets.map(sh => `<option value="${esc(sh.sheetId)}" ${sh.sheetId === s.sheetId ? 'selected' : ''}>${esc(sh.label)}</option>`).join('')}</select></div><div class="er-totals"><div><small>Số bao · phiếu</small><strong id="bag-count">${p?.count ?? '—'}</strong></div><div><small>Gộp · phiếu (kg)</small><strong>${p ? esc(kg(p.grossGram)) : '—'}</strong></div><div><small>Gộp · bảng (kg)</small><strong>${p ? esc(kg(p.boards.find(b => b.index === String(l.board))?.grossGram ?? { numerator: '0', denominator: '1' })) : '—'}</strong></div></div><div class="er-workspace"><div><div class="er-pages">${btn('page', '‹', '', dis() || l.page === 1, String((l.page - 2) * 3 + 1), 'Trang trước')}${btn('modal', `Trang ${l.page}/${Math.ceil(s.boards / 3)}`, '', dis(), 'jump')}${btn('page', '›', '', dis() || l.page >= Math.ceil(s.boards / 3), String(l.page * 3 + 1), 'Trang sau')}<span>3 bảng/trang</span>${btn('board-add', '＋ Bảng', '', dis())}</div><div class="er-tabs">${[0, 1, 2].map(i => { const b = (l.page - 1) * 3 + i + 1; return `<button data-act="page" data-value="${b}" ${dis() || b > s.boards ? 'disabled' : ''} ${l.board === b ? 'aria-current="true"' : ''}><strong>Bảng ${b}</strong><small>${b > s.boards ? 'Chưa tạo' : `${p?.boards.find(x => x.index === String(b))?.count ?? (p ? '0' : '—')}/25 bao`}</small></button>`; }).join('')}</div><div class="er-grid" aria-label="Bảng cân theo cột">${boardPositions(l.board).map(pos => { const bag = s.bag(pos), trace = p?.slots.find(t => t.position === String(pos)); const v = trace?.bag ? kg(trace.bag.grossGram) : bag ? rawWeightDisplay(bag.raw).replace(' kg', '') : '—'; return `<button type="button" data-act="slot" data-value="${pos}" data-slot="${pos}" aria-label="Bao ${pos}, ${bag ? esc(rawWeightDisplay(bag.raw)) : 'chưa nhập'}" aria-pressed="${s.position === pos}" ${dis() ? 'disabled' : ''}><small>${pos}</small><strong>${esc(v)}</strong></button>`; }).join('')}</div><div class="er-columns">${[0, 1, 2, 3, 4].map(i => { const b = p?.columns.find(x => x.index === String((l.board - 1) * 5 + i + 1)); return `<div><small>Cột ${i + 1}</small><strong>${b ? esc(kg(b.grossGram)) : '—'}</strong></div>`; }).join('')}</div></div><div><div class="er-buffer"><div><small id="cursor">Bao ${s.position}${s.bag(s.position) ? ` · Sửa ${esc(rawWeightDisplay(s.bag(s.position).raw))}` : ''}</small><strong aria-label="Số đang nhập">${esc(buffer.padEnd(3, '–'))}</strong></div><div><strong class="er-buffer-mass">${esc(rawWeightDisplay(buffer))}</strong><small>Theo cột · ${s.auto ? 'Tự ghi' : 'Ghi tay'}</small></div>${btn('undo', '↶', '', dis() || (!s.canUndo && !state().lastCreation), '', 'Hoàn tác')}</div>${buffer === '000' ? '<p class="er-error">Khối lượng phải lớn hơn 0.</p>' : ''}<div class="er-keypad">${['1', '2', '3', '⌫', '4', '5', '6', 'Xóa số', '7', '8', '9', 'Ô kế', '0'].map(k => btn('key', k, /^[0-9]$/.test(k) ? 'digit' : 'control', dis(), k, k === '⌫' ? 'Xóa một số' : '')).join('')}${btn('record', s.bag(s.position) ? 'Ghi sửa' : 'Ghi bao', 'er-primary er-record', dis() || !validRaw(buffer))}${btn('delete', 'Xóa ô', '', dis() || !s.bag(s.position) || !!buffer)}</div><small id="save-status" class="${busy ? 'er-warning' : 'er-muted'}" role="status">${busy ? 'Đang ghi trên thiết bị…' : !writable ? 'Chỉ đọc · kiểm tra phiên nhập' : buffer ? 'Số đang nhập chưa lưu' : notice || 'Đã đọc dữ liệu trên thiết bị'}</small><div class="er-actions">${btn('modal', 'Trừ bì', '', dis(), 'terms')}${btn('modal', 'Xem phiếu ›', '', busy, 'review')}</div>${voiceOK ? `<div class="er-actions">${btn('voice', '🎙 Nhập giọng nói', '', dis() || !!buffer)}</div>` : ''}<section class="er-review"><h2>Tạm tính · ${esc(s.label)}</h2>${sheetRows(p)}</section></div></div></section>`; }
function dataScreen() { return `<h2>Dữ liệu</h2>${notice ? `<p class="er-muted" role="status">${esc(notice)}</p>` : ''}<p class="er-muted">${offlineReady ? 'Giao diện đã được cache; cần thử mở khi tắt mạng.' : 'Chưa xác nhận cache offline.'}</p><div class="data-actions">${btn('backup', 'Tải bản sao JSON', 'er-primary', busy)}${btn('pick-file', 'Kiểm tra / khôi phục bản sao', '', busy)}${btn('history', 'Lịch sử', '', busy)}${btn('archives', 'Bản cũ trước khôi phục', '', busy)}${btn('persist', 'Xin giữ dữ liệu trên máy', '', busy)}</div><p class="er-warning">Bản tải xuống chưa phải bản sao độc lập. Chép file sang máy khác và kiểm tra lại.</p><input type="file" id="backup-input" accept=".json,application/json" hidden><h2>Chế độ</h2>${btn('switch', mode === 'practice' ? 'Mở sổ cân thử riêng' : 'Về chế độ tập cân', '', busy, mode === 'practice' ? 'ledger' : 'practice')}<p class="er-muted">Hai kho tách biệt. Bản ứng viên chỉ dùng dữ liệu giả lập.</p>`; }
function field(name, label, value, max = 100, inputMode = 'text') { return `<label>${esc(label)}<input name="${esc(name)}" value="${esc(value)}" maxlength="${max}" inputmode="${inputMode}"></label>`; }
function dialogContents() {
    const s = sheet;
    let title = '', body = '';
    switch (modal) {
        case 'group-new':
        case 'sheet-new':
            title = modal === 'group-new' ? 'Thêm nhóm' : 'Thêm phiếu';
            body = `<form data-form="${modal}">${field('label', modal === 'group-new' ? 'Tên nhóm' : 'Tên phiếu', formDraft.label ?? (modal === 'sheet-new' ? `Phiếu ${String((selected?.sheets.length ?? 0) + 1).padStart(2, '0')}` : ''))}${modal === 'group-new' ? field('year', 'Năm sản xuất', formDraft.year ?? '2026', 4, 'numeric') : ''}<button class="er-primary er-wide">Tạo</button></form>`;
            break;
        case 'terms':
            if (!s)
                return '';
            title = `Trừ bì · ${s.label}`;
            {
                const t = s.terms;
                const has = formDraft.hasTare ?? (t.hasTare ? 'yes' : 'no');
                body = `<form data-form="terms"><label>Trừ bì · toàn phiếu<select name="hasTare" id="tare-choice"><option value="no" ${has === 'no' ? 'selected' : ''}>Chưa xác định</option><option value="yes" ${has === 'yes' ? 'selected' : ''}>Theo tỷ lệ bao / kg bì</option></select></label><div id="tare-fields" ${has === 'yes' ? '' : 'hidden'}>${field('tareKgText', 'Khối lượng bì quy ước (kg)', formDraft.tareKgText ?? t.tareKgText, 13, 'decimal')}${field('agreedBagCountText', 'Số bao quy ước', formDraft.agreedBagCountText ?? t.agreedBagCountText, 12, 'numeric')}</div>${field('priceText', 'Đơn giá (đ/kg)', formDraft.priceText ?? t.priceText, 12, 'numeric')}<button class="er-primary er-wide">Áp dụng</button></form>`;
            }
            break;
        case 'review':
            title = `${s?.label ?? 'Phiếu cân'} · Tính thử`;
            body = sheetRows(preview, true) + `<p class="er-warning">Không phải doanh thu hoặc thanh toán. ${buffer ? 'Số đang nhập chưa lưu.' : 'Phiếu đọc từ bộ nhớ thiết bị.'}</p>${btn('history', 'Lịch sử', 'er-wide', busy)}${btn('backup', 'Tải bản sao', 'er-wide', busy)}`;
            break;
        case 'group':
            title = 'Nhóm phiếu';
            body = `<strong>${esc(selected?.label)}</strong>${groupRows()}${sheetList()}${btn('modal', '＋ Thêm phiếu', 'er-primary er-wide', dis(), 'sheet-new')}`;
            break;
        case 'settings':
            title = 'Thiết lập nhập';
            body = `<p>Theo cột · 5 bao/cột</p>${btn('auto', s?.auto ? 'Tự ghi: Bật' : 'Tự ghi: Tắt', 'er-wide', dis())}${btn('sound', soundOn ? 'Âm báo lưu: Bật' : 'Âm báo lưu: Tắt', 'er-wide')}${btn('voice-check', voiceOK ? 'Giọng nói offline: Có' : 'Kiểm tra giọng nói offline', 'er-wide', busy)}<p class="er-muted">Không dùng nhận dạng qua mạng.</p>${btn('nav', 'Dữ liệu', 'er-wide', dis(), 'data')}`;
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
    const r = state().route, w = r === 'weigh' && !!sheet;
    const brand = `<span class="er-brand">${icon} Sổ Nông Dân</span>`;
    let body = '';
    if (w)
        body = weigh();
    else if (r === 'data')
        body = dataScreen();
    else if (r === 'sheets' && selected)
        body = `<div class="er-section-head">${btn('nav', '‹', '', dis(), 'groups', 'Về nhóm')}<h2>${esc(selected.label)}</h2>${btn('modal', '＋ Thêm phiếu', 'er-primary', dis(), 'sheet-new')}</div>${sheetList() || '<p>Chưa có phiếu.</p>'}<h2>Tổng nhóm</h2>${groupRows()}${state().lastCreation ? btn('undo-create', 'Hoàn tác tạo mới', 'er-wide', dis()) : ''}`;
    else if (r === 'groups')
        body = `<div class="er-section-head"><h2>Nhóm phiếu</h2>${btn('modal', '＋ Thêm nhóm', 'er-primary', dis(), 'group-new')}</div>${groups()}${state().lastCreation ? btn('undo-create', 'Hoàn tác tạo mới', 'er-wide', dis()) : ''}`;
    else
        body = `${btn('nav', 'Cân lúa ›', 'er-primary er-home-action', dis(), 'groups')}<h2>Phiếu gần đây</h2>${groups()}${mode === 'practice' && ledger.groups.length === 0 ? btn('fixture', 'Tạo mẫu 63 bao', 'er-wide', dis()) : ''}${btn('switch', mode === 'practice' ? 'Mở sổ cân thử riêng' : 'Về tập cân', 'er-wide', busy, mode === 'practice' ? 'ledger' : 'practice')}`;
    root.innerHTML = `<div class="er-app${w ? ' er-weigh' : ''}" aria-busy="${busy}"><aside class="er-rail">${brand}${w ? `<hr><small>Nhóm phiếu</small><strong>${esc(selected?.label)}</strong><p>${esc(selected?.year)}</p><hr><small>Phiếu cân</small>${sheetList()}${btn('modal', '＋ Thêm phiếu', 'er-link', dis(), 'sheet-new')}<hr>${btn('modal', 'Tổng nhóm ›', 'er-link', busy, 'group')}${btn('modal', 'Trang cân ›', 'er-link', dis(), 'jump')}${btn('modal', 'Trừ bì ›', 'er-link', dis(), 'terms')}` : nav()}</aside><main class="er-main"><header class="er-header">${w ? `${btn('nav', '‹', '', dis(), 'sheets', 'Quay lại danh sách phiếu')}<h1>Cân lúa</h1><small class="er-warning">${mode === 'practice' ? 'Tập cân' : 'Sổ thử'}</small>${btn('modal', 'Nhóm ›', '', busy, 'group')}${btn('modal', '⚙', '', busy, 'settings', 'Thiết lập nhập')}` : `<h1 class="er-mobile-brand">${brand}</h1><small class="er-warning">${mode === 'practice' ? 'Tập cân' : 'Sổ thử'}</small>`}</header><p class="er-session">Bản tập luyện · Không dùng cân bán thật trước nghiệm thu</p>${!writable ? `<p class="er-warning">Chỉ đọc · Phiên khác có quyền ghi.</p>${btn('takeover', 'Tiếp quản nhập', 'er-primary', busy)}${btn('reload', 'Mở lại để đối chiếu', '', busy)}` : ''}${error && !modal ? `<p class="er-error" role="alert">${esc(error)}</p>` : ''}${body}</main>${!w ? `<div class="er-bottom">${nav()}</div>` : ''}</div>${dialogContents()}`;
    const d = document.getElementById('modal');
    if (d) {
        d.showModal();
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
async function navTo(route) { guard(); await mutate('Điều hướng', (_l, s) => { s.route = route; if (route === 'groups' || route === 'home') {
    s.groupId = null;
    s.sheetId = null;
} }); }
async function selectGroup(id) { guard(); await mutate('Chọn nhóm', (l, s) => { l.group(id); s.groupId = id; s.sheetId = null; s.route = 'sheets'; }); }
async function selectSheet(id) { guard(); await mutate('Mở phiếu', (l, s) => { const g = l.group(s.groupId); if (!g.sheets.some(x => x.sheetId === id))
    throw Error('UNKNOWN_SHEET'); s.sheetId = id; s.route = 'weigh'; }); }
async function commitRaw(raw) { if (!validRaw(raw) || !sheet || sheet.bag(sheet.position))
    throw Error('INVALID_RAW'); return mutate('Ghi bao', (l, s) => { const sh = active(l, s); sh.setVolatileBuffer(raw); sh.commitNew(); s.lastCreation = null; }, true, true); }
async function key(k) { if (dis() || !sheet)
    return; error = ''; if (k === '⌫')
    buffer = buffer.slice(0, -1);
else if (k === 'Xóa số')
    buffer = '';
else if (k === 'Ô kế') {
    guard();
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
    case 'nav':
        await navTo(v);
        break;
    case 'group':
        await selectGroup(v);
        break;
    case 'sheet':
        await selectSheet(v);
        break;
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
        await mutate(v === 'edit' ? 'Sửa bao' : 'Xóa bao', (l, s) => { const sh = active(l, s); sh.setVolatileBuffer(buffer); sh.confirm(sh.prepare(v)); s.lastCreation = null; }, true, true);
        break;
    case 'slot':
    case 'page':
    case 'board-add':
        guard();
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
        soundOn = !soundOn;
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
    case 'fixture':
        guard();
        if (mode !== 'practice' || ledger.groups.length)
            throw Error('FIXTURE_SCOPE');
        await mutate('Tạo mẫu 63 bao', (l, s) => { const g = l.addGroup('Lúa tập cân · Mẫu 63 bao', '2026'), sh = l.addSheet(g.groupId, 'Phiếu mẫu'); const nums = [443, 446, 439, 451, 444, 438, 452, 447, 441, 449, 445, 450, 437, 442, 448, 451, 444, 446, 440, 447, 452, 438, 445, 441, 449]; for (const [n, shift] of [[25, 0], [25, 8], [13, 17]])
            for (let i = 0; i < n; i++) {
                sh.setVolatileBuffer(String(nums[(i + shift) % 25]));
                sh.commitNew();
            } applyTerms(sh, { hasTare: true, tareKgText: '1', agreedBagCountText: '10', priceText: '7350' }); s.groupId = g.groupId; s.sheetId = sh.sheetId; s.route = 'weigh'; s.lastCreation = null; });
        break;
} }
root.addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (!b || b.disabled)
    return; e.preventDefault(); void action(b.dataset.act, b.dataset.value ?? '').catch(e => { error = message(e); render(); }); });
root.addEventListener('submit', e => { const f = e.target; if (!f.dataset.form || busy)
    return; e.preventDefault(); const d = Object.fromEntries(Array.from(new FormData(f), ([k, v]) => [k, String(v)])); formDraft = d; void (async () => { guard(); if (f.dataset.form === 'group-new')
    await mutate('Tạo nhóm', (l, s) => { const g = l.addGroup(d.label ?? '', d.year ?? ''); s.groupId = g.groupId; s.sheetId = null; s.route = 'sheets'; s.lastCreation = { kind: 'group', groupId: g.groupId, sheetId: null }; });
else if (f.dataset.form === 'sheet-new')
    await mutate('Tạo phiếu', (l, s) => { const sh = l.addSheet(s.groupId, d.label ?? ''); s.sheetId = sh.sheetId; s.route = 'weigh'; s.lastCreation = { kind: 'sheet', groupId: s.groupId, sheetId: sh.sheetId }; });
else if (f.dataset.form === 'terms') {
    const t = { hasTare: d.hasTare === 'yes', tareKgText: d.tareKgText ?? '', agreedBagCountText: d.agreedBagCountText ?? '', priceText: d.priceText ?? '' };
    await mutate('Trừ bì và giá', (l, s) => { applyTerms(active(l, s), t); s.lastCreation = null; });
}
else if (f.dataset.form === 'jump') {
    if (!/^[1-9][0-9]{0,4}$/.test(d.page ?? ''))
        throw Error('Trang không hợp lệ');
    await mutate('Đến trang', (l, s) => active(l, s).selectBoard((Number(d.page) - 1) * 3 + 1));
} })().catch(e => { error = message(e); render(); }); });
root.addEventListener('change', e => { const el = e.target; if (el.id === 'tare-choice') {
    document.getElementById('tare-fields').hidden = el.value !== 'yes';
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
window.addEventListener('keydown', e => { if (!head || state().route !== 'weigh' || modal || dis() || voiceStop || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target?.matches('input,select,textarea,[contenteditable]'))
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
window.addEventListener('paste', e => { if (!head || state().route !== 'weigh' || modal || dis() || buffer || e.target?.matches('input,select,textarea'))
    return; e.preventDefault(); const v = e.clipboardData?.getData('text') ?? ''; if (!/^[0-9]{3}$/.test(v)) {
    error = 'Chỉ dán đúng 3 chữ số';
    render();
    return;
} buffer = v; if (validRaw(v) && sheet?.auto && !sheet.bag(sheet.position))
    void commitRaw(v).catch(x => { error = message(x); render(); });
else
    render(); });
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
