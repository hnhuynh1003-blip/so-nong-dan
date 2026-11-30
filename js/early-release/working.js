/** ER-03 synthetic session only. UI metadata and exact calculation inputs are separate. */
export const LIMIT = Object.freeze({ positions: 1_000_000, slots: 100_000, sheets: 1000, undo: 100 });
export const OWNER = 'synthetic-owner';
export const EMPTY_TERMS = Object.freeze({ tareKgText: '', agreedBagCountText: '', priceText: '', hasTare: false });
export class WorkingError extends Error {
    code;
    constructor(code) {
        super(code);
        this.code = code;
    }
}
const fail = (code) => { throw new WorkingError(code); };
export const validRaw = (s) => s.length === 3 && /^[0-9]{3}$/.test(s) && s !== '000';
export function layout(position) { if (!Number.isSafeInteger(position) || position < 1 || position > LIMIT.positions)
    fail('POSITION_LIMIT'); const k = position - 1; return { row: k % 5 + 1, column: Math.floor(k / 5) + 1, columnInBoard: Math.floor(k / 5) % 5 + 1, board: Math.floor(k / 25) + 1, boardInPage: Math.floor(k / 25) % 3 + 1, page: Math.floor(k / 75) + 1 }; }
export function boardPositions(board) { if (!Number.isSafeInteger(board) || board < 1 || board > LIMIT.positions / 25)
    fail('POSITION_LIMIT'); return Array.from({ length: 25 }, (_, i) => (board - 1) * 25 + i + 1); }
export class IdSource {
    prefix;
    #n = 0;
    constructor(prefix) {
        this.prefix = prefix;
        if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}(?![\s\S])/.test(prefix))
            fail('INVALID_ID');
    }
    next(kind) { return `${this.prefix}-${kind}-${++this.#n}`; }
}
export class WorkingSheet {
    groupId;
    label;
    weighingDate;
    ids;
    permitSlot;
    ownerId = OWNER;
    sheetId;
    batchId;
    #revisionId;
    #slots = new Map();
    #terms = EMPTY_TERMS;
    #history = [];
    #position = 1;
    #boards = 1;
    #buffer = '';
    #auto = true;
    constructor(groupId, label, ids, permitSlot = () => true, restore) {
        this.groupId = groupId;
        this.label = label;
        this.weighingDate = restore?.weighingDate;
        this.ids = ids;
        this.permitSlot = permitSlot;
        this.sheetId = restore?.content.sheetId ?? ids.next('sheet');
        this.batchId = restore?.content.batchId ?? ids.next('batch');
        this.#revisionId = restore?.content.revisionId ?? ids.next('revision');
        if (restore) {
            this.#slots = new Map(restore.content.slots.map(x => [Number(x.position), x.bag === null ? null : Object.freeze({ ...x.bag })]));
            this.#terms = Object.freeze({ ...restore.content.terms });
            this.#position = restore.position;
            this.#boards = restore.boards;
            this.#auto = restore.auto;
            this.#history = JSON.parse(JSON.stringify(restore.history));
        }
    }
    get revisionId() { return this.#revisionId; }
    get position() { return this.#position; }
    get boards() { return this.#boards; }
    get buffer() { return this.#buffer; }
    get auto() { return this.#auto; }
    get canUndo() { return this.#history.length > 0; }
    get declared() { return this.#slots.size; }
    get terms() { return this.#terms; }
    bag(position) { return this.#slots.get(position); }
    content() { return Object.freeze({ ownerId: this.ownerId, groupId: this.groupId, sheetId: this.sheetId, revisionId: this.#revisionId, batchId: this.batchId, slots: Object.freeze(Array.from(this.#slots, ([position, bag]) => Object.freeze({ position: String(position), bag }))), terms: this.#terms }); }
    snapshot() { return { content: this.content(), label: this.label, ...(this.weighingDate!==undefined?{weighingDate:this.weighingDate}:{}), position: this.#position, boards: this.#boards, auto: this.#auto, history: JSON.parse(JSON.stringify(this.#history)) }; }
    updateDetails(label, date) {
        this.guard();
        if (!label.trim() || label.length > 100) fail('INVALID_LABEL');
        if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date))
            fail('Ngày cân không hợp lệ');
        this.label=label.trim();
        this.weighingDate=date;
    }
    /** Buffer is explicitly volatile; used only to stage a transaction, never in a persisted snapshot. */
    setVolatileBuffer(value) { if (!/^[0-9]{0,3}$/.test(value))
        fail('INVALID_RAW'); this.#buffer = value; }
    guard() { if (this.#buffer !== '')
        fail('BUFFER_PENDING'); }
    setAuto(value) { this.guard(); this.#auto = value; }
    select(position) { this.guard(); layout(position); if (position > this.#boards * 25)
        fail('POSITION_NOT_CREATED'); this.#position = position; }
    selectBoard(board) { this.guard(); if (board < 1 || board > this.#boards)
        fail('BOARD_NOT_CREATED'); const positions = boardPositions(board); this.#position = positions.find(p => !this.#slots.get(p)) ?? positions[0]; }
    skip() { this.guard(); const b = layout(this.#position).board; this.#position = (b - 1) * 25 + this.#position % 25 + 1; }
    addBoard() { this.guard(); if (this.#boards >= LIMIT.positions / 25)
        fail('POSITION_LIMIT'); this.push({ kind: 'board', cursor: this.#position, boards: this.#boards }); this.#position = this.#boards * 25 + 1; this.#boards++; }
    digit(value) { if (value.length !== 1 || !/^[0-9]$/.test(value))
        fail('INVALID_DIGIT'); if (this.#buffer.length >= 3)
        fail('BUFFER_FULL'); this.#buffer += value; return this.autoCommit(); }
    paste(value) { if (value.length !== 3 || !/^[0-9]{3}$/.test(value) || this.#buffer !== '')
        fail('INVALID_PASTE'); this.#buffer = value; return this.autoCommit(); }
    clear() { this.#buffer = ''; }
    backspace() { this.#buffer = this.#buffer.slice(0, -1); }
    autoCommit() { return this.#auto && validRaw(this.#buffer) && !this.bag(this.#position) ? this.commitNew() : null; }
    push(command) { this.#history.push(command); if (this.#history.length > LIMIT.undo)
        this.#history.shift(); }
    revise(position) { this.#revisionId = this.ids.next('revision'); return Object.freeze({ kind: 'WORKING_STATE_ONLY', revisionId: this.#revisionId, position, mutationId: this.ids.next('mutation') }); }
    commitNew() { if (!validRaw(this.#buffer))
        fail('INVALID_RAW'); const p = this.#position, before = this.bag(p); if (before)
        fail('EDIT_CONFIRMATION_REQUIRED'); if (before === undefined && (this.#slots.size >= LIMIT.slots || !this.permitSlot()))
        fail('RESOURCE_LIMIT'); this.push({ kind: 'slot', position: p, before, cursor: p, boards: this.#boards }); this.#slots.set(p, Object.freeze({ bagId: this.ids.next('bag'), raw: this.#buffer })); const ack = this.revise(p); this.#buffer = ''; this.advance(p); return ack; }
    prepare(kind) { const bag = this.bag(this.#position); if (!bag)
        fail('EMPTY_SLOT'); if (kind === 'edit' && !validRaw(this.#buffer))
        fail('INVALID_RAW'); if (kind === 'delete')
        this.guard(); return Object.freeze({ kind, revisionId: this.#revisionId, position: this.#position, bagId: bag.bagId, oldRaw: bag.raw, newRaw: this.#buffer }); }
    confirm(token) { const current = this.prepare(token.kind); if (Object.keys(current).some(k => current[k] !== token[k]))
        fail('STALE_CONFIRMATION'); const p = this.#position, before = this.bag(p); this.push({ kind: 'slot', position: p, before, cursor: p, boards: this.#boards }); this.#slots.set(p, token.kind === 'delete' ? null : Object.freeze({ bagId: before.bagId, raw: this.#buffer })); this.#buffer = ''; return this.revise(p); }
    /** Only call after the adapter validates the proposed exact preview. */
    applyValidatedTerms(terms, expectedRevision) { this.guard(); if (expectedRevision !== this.#revisionId)
        fail('STALE_REVISION'); this.push({ kind: 'terms', before: this.#terms, cursor: this.#position, boards: this.#boards }); this.#terms = Object.freeze({ ...terms }); return this.revise(this.#position); }
    undo() { this.guard(); const c = this.#history.pop(); if (!c)
        return null; this.#position = c.cursor; this.#boards = c.boards; if (c.kind === 'board')
        return null; if (c.kind === 'terms')
        this.#terms = c.before;
    else if (c.before === undefined)
        this.#slots.delete(c.position);
    else
        this.#slots.set(c.position, c.before); return this.revise(c.kind === 'slot' ? c.position : c.cursor); }
    advance(position) { const board = layout(position).board; const inBoard = boardPositions(board); const scan = (ps) => ps.find(p => !this.#slots.get(p)); let next = scan(inBoard.filter(p => p > position)) ?? scan(inBoard.filter(p => p < position)); for (let b = board + 1; next === undefined && b <= this.#boards; b++)
        next = scan(boardPositions(b)); for (let b = 1; next === undefined && b < board; b++)
        next = scan(boardPositions(b)); if (next === undefined && this.#boards < LIMIT.positions / 25) {
        next = this.#boards * 25 + 1;
        this.#boards++;
    } this.#position = next ?? position; }
}
export class WorkingLedger {
    ids;
    #groups = [];
    constructor(ids, restore) {
        this.ids = ids;
        if (restore)
            this.#groups = restore.groups.map(g => Object.freeze({ groupId: g.groupId, label: g.label, year: g.year, sheets: Object.freeze(g.sheets.map(s => new WorkingSheet(g.groupId, s.label, this.ids, () => this.group(g.groupId).sheets.reduce((sum, x) => sum + x.declared, 0) < LIMIT.slots, s))) }));
    }
    snapshot() { return { groups: this.#groups.map(g => ({ groupId: g.groupId, label: g.label, year: g.year, sheets: g.sheets.map(s => s.snapshot()) })) }; }
    /** Only an empty, unmodified latest creation may be undone; other records are never cascaded. */
    undoEmptySheet(groupId, sheetId) { const g = this.group(groupId); const s = g.sheets.find(x => x.sheetId === sheetId); if (!s || s.declared !== 0 || s.canUndo)
        fail('UNDO_CREATE_BLOCKED'); this.#groups = this.#groups.map(x => x === g ? Object.freeze({ ...x, sheets: Object.freeze(x.sheets.filter(y => y !== s)) }) : x); }
    undoEmptyGroup(groupId) { const g = this.group(groupId); if (g.sheets.length)
        fail('UNDO_CREATE_BLOCKED'); this.#groups = this.#groups.filter(x => x !== g); }
    removeSheet(groupId, sheetId) {
        const group = this.group(groupId);
        const sheets = group.sheets.filter(sheet => sheet.sheetId !== sheetId);
        if (sheets.length === group.sheets.length) fail('UNKNOWN_SHEET');
        this.#groups = this.#groups.map(item => item === group
            ? Object.freeze({ ...group, sheets: Object.freeze(sheets) }) : item);
    }
    removeGroup(groupId) {
        const group = this.group(groupId);
        this.#groups = this.#groups.filter(item => item !== group);
    }
    get groups() { return Object.freeze([...this.#groups]); }
    addGroup(label, year) { if (!label.trim() || label.length > 100 || !(/^[1-9][0-9]{3}$/.test(year) && year.length === 4))
        fail('INVALID_GROUP'); const group = Object.freeze({ groupId: this.ids.next('group'), label: label.trim(), year, sheets: Object.freeze([]) }); this.#groups.push(group); return group; }
    updateGroup(id, label, year) {
        const current = this.group(id);
        if (!label.trim() || label.length > 100 || !/^[1-9][0-9]{3}$/.test(year) || year.length !== 4)
            fail('INVALID_GROUP');
        this.#groups = this.#groups.map(group => group === current
            ? Object.freeze({ ...group, label: label.trim(), year }) : group);
    }
    group(id) { const g = this.#groups.find(x => x.groupId === id); if (!g)
        fail('UNKNOWN_GROUP'); return g; }
    addSheet(groupId, label) { const g = this.group(groupId); if (!label.trim() || label.length > 100)
        fail('INVALID_LABEL'); if (g.sheets.length >= LIMIT.sheets)
        fail('RESOURCE_LIMIT'); const s = new WorkingSheet(groupId, label.trim(), this.ids, () => this.group(groupId).sheets.reduce((sum, x) => sum + x.declared, 0) < LIMIT.slots); this.#groups = this.#groups.map(x => x === g ? Object.freeze({ ...x, sheets: Object.freeze([...x.sheets, s]) }) : x); return s; }
}
