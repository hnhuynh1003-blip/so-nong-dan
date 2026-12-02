/** Rice-first practice storage. Exact engine contracts stay untouched. */
import { WorkingLedger, IdSource, OWNER, LIMIT, validRaw } from '../early-release/working.js';
import { sheetPreview, errorCode } from '../early-release/preview.js';
const DB = 'snd-rice-first-v1';
const LEASE = 45000;
export const MAX_BACKUP = 128 * 1024 * 1024;
export const MAX_EVENTS = 100000;
export function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
export const newIds = () => new IdSource(uuid());
export const empty = () => ({ ledger: { groups: [] }, route: 'home', groupId: null, sheetId: null, lastCreation: null });
export const jsonClone = (x) => JSON.parse(JSON.stringify(x));
function fail(message) { throw Error(message); }
function safeKey(k) { if (typeof k !== 'string' && typeof k !== 'number')
    fail('BAD_PATCH_KEY'); if (typeof k === 'string' && ['__proto__', 'constructor', 'prototype'].includes(k))
    fail('UNSAFE_KEY'); if (typeof k === 'number' && (!Number.isSafeInteger(k) || k < 0 || k > LIMIT.slots))
    fail('BAD_INDEX'); }
function canon(x, depth = 0) { if (depth > 32)
    fail('DEPTH_LIMIT'); if (x === null || typeof x === 'string' || typeof x === 'boolean')
    return JSON.stringify(x); if (typeof x === 'number') {
    if (!Number.isSafeInteger(x))
        fail('NON_INTEGER_META');
    return String(x);
} if (Array.isArray(x)) {
    if (x.length > MAX_EVENTS)
        fail('ARRAY_LIMIT');
    return '[' + x.map(v => canon(v, depth + 1)).join(',') + ']';
} if (typeof x === 'object' && x) {
    const obj = x;
    return '{' + Object.keys(obj).sort().filter(k => obj[k] !== undefined).map(k => { safeKey(k); return JSON.stringify(k) + ':' + canon(obj[k], depth + 1); }).join(',') + '}';
} return fail('INVALID_JSON'); }
async function digest(x) { const a = new TextEncoder().encode(canon(x)); const hash = await crypto.subtle.digest('SHA-256', a); return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join(''); }
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
function diff(a, b, path = [], out = []) { if (a === b)
    return out; if (Array.isArray(a) && Array.isArray(b)) {
    // Undo retains the last 100 entries. Store a one-entry shift as two existing patch operations.
    if (path[path.length - 1] === 'history' && a.length === LIMIT.undo && b.length === a.length &&
        a.slice(1).every((entry, i) => canon(entry) === canon(b[i]))) {
        out.push({ path: [...path, 0], op: 'delete' });
        out.push({ path: [...path, b.length - 1], op: 'set', value: b[b.length - 1] });
        return out;
    }
    for (let i = 0; i < Math.min(a.length, b.length); i++)
        diff(a[i], b[i], [...path, i], out);
    for (let i = a.length - 1; i >= b.length; i--)
        out.push({ path: [...path, i], op: 'delete' });
    for (let i = a.length; i < b.length; i++)
        out.push({ path: [...path, i], op: 'set', value: b[i] });
}
else if (obj(a) && obj(b)) {
    for (const k of Object.keys(a))
        if (!(k in b))
            out.push({ path: [...path, k], op: 'delete' });
    for (const k of Object.keys(b))
        if (!(k in a))
            out.push({ path: [...path, k], op: 'set', value: b[k] });
        else
            diff(a[k], b[k], [...path, k], out);
}
else
    out.push({ path, op: 'set', value: b }); return out; }
function applyPatch(state, patch) { let root = state; for (const p of patch) {
    if (!p || !Array.isArray(p.path) || p.path.length > 25 || !['set', 'delete'].includes(p.op))
        fail('BAD_PATCH');
    exactKeys(p, p.op === 'set' ? ['path', 'op', 'value'] : ['path', 'op']);
    if (p.path.length === 0) {
        if (p.op !== 'set')
            fail('BAD_PATCH');
        root = jsonClone(p.value);
        continue;
    }
    let node = root;
    for (const k of p.path.slice(0, -1)) {
        safeKey(k);
        if (!node || typeof node !== 'object' || !Object.hasOwn(node, k))
            fail('BAD_PATCH_PATH');
        node = node[k];
    }
    const key = p.path[p.path.length - 1];
    safeKey(key);
    if (!node || typeof node !== 'object')
        fail('BAD_PATCH_PATH');
    if (Array.isArray(node)) {
        if (typeof key !== 'number' || key > node.length)
            fail('BAD_PATCH_INDEX');
        if (p.op === 'delete') {
            if (key >= node.length)
                fail('BAD_PATCH_INDEX');
            node.splice(key, 1);
        }
        else
            node[key] = jsonClone(p.value);
    }
    else {
        if (typeof key !== 'string')
            fail('BAD_PATCH_KEY');
        if (p.op === 'delete') {
            if (!Object.hasOwn(node, key))
                fail('BAD_PATCH_KEY');
            delete node[key];
        }
        else
            node[key] = jsonClone(p.value);
    }
} return root; }
const ident = (x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(x);
const label = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 100;
function exactKeys(x, keys) { if (!obj(x) || Object.keys(x).length !== keys.length || keys.some(k => !Object.hasOwn(x, k)))
    fail('BAD_SHAPE'); }
function checkBag(b) { if (b === null)
    return; exactKeys(b, ['bagId', 'raw']); const z = b; if (!ident(z.bagId) || typeof z.raw !== 'string' || !validRaw(z.raw))
    fail('BAD_BAG'); }
function checkTerms(t) { if (t?.noTare !== undefined && (t.noTare !== true || t.hasTare !== false)) fail('BAD_TERMS'); exactKeys(t, [...(t?.noTare ? ['noTare'] : []), 'hasTare', 'tareKgText', 'agreedBagCountText', 'priceText']); const z = t; if (typeof z.hasTare !== 'boolean' || ['tareKgText', 'agreedBagCountText', 'priceText'].some(k => typeof z[k] !== 'string' || z[k].length > 13))
    fail('BAD_TERMS'); }
function validate(s, engine = true) {
    exactKeys(s, ['ledger', 'route', 'groupId', 'sheetId', 'lastCreation']);
    exactKeys(s.ledger, ['groups']);
    if (!['home', 'groups', 'sheets', 'weigh', 'data'].includes(s.route) || !Array.isArray(s.ledger.groups) || s.ledger.groups.length > 1000)
        fail('BAD_STATE');
    const ids = new Set();
    const claim = (x) => { if (!ident(x) || ids.has(x))
        fail('BAD_ID'); ids.add(x); };
    let total = 0;
    for (const g of s.ledger.groups) {
        exactKeys(g, ['groupId', 'label', 'year', 'sheets']);
        claim(g.groupId);
        if (!label(g.label) || typeof g.year !== 'string' || !(/^[1-9][0-9]{3}$/.test(g.year) && g.year.length === 4) || !Array.isArray(g.sheets) || g.sheets.length > LIMIT.sheets)
            fail('BAD_GROUP');
        let count = 0;
        for (const sh of g.sheets) {
            if (sh.weighingDate!==undefined && (typeof sh.weighingDate!=='string' || (sh.weighingDate!=='' && (!/^\d{4}-\d{2}-\d{2}$/.test(sh.weighingDate) || !Number.isFinite(Date.parse(sh.weighingDate)) || new Date(sh.weighingDate).toISOString().slice(0,10)!==sh.weighingDate)))) fail('BAD_DATE');
            exactKeys(sh, [...(sh.weighingDate!==undefined?['weighingDate']:[]),'content', 'label', 'position', 'boards', 'auto', 'history']);
            const c = sh.content;
            exactKeys(c, ['ownerId', 'groupId', 'sheetId', 'revisionId', 'batchId', 'slots', 'terms']);
            if (c.ownerId !== OWNER || c.groupId !== g.groupId || !label(sh.label) || !ident(c.revisionId) || !Array.isArray(c.slots) || c.slots.length > LIMIT.slots)
                fail('BAD_SHEET');
            claim(c.sheetId);
            claim(c.batchId);
            if (!Number.isSafeInteger(sh.boards) || sh.boards < 1 || sh.boards > LIMIT.positions / 25 || !Number.isSafeInteger(sh.position) || sh.position < 1 || sh.position > sh.boards * 25 || typeof sh.auto !== 'boolean' || !Array.isArray(sh.history) || sh.history.length > LIMIT.undo)
                fail('BAD_METADATA');
            checkTerms(c.terms);
            const pos = new Set();
            for (const sl of c.slots) {
                exactKeys(sl, ['position', 'bag']);
                if (typeof sl.position !== 'string' || !(/^[1-9][0-9]{0,6}$/.test(sl.position) && sl.position === String(Number(sl.position))) || Number(sl.position) > sh.boards * 25 || pos.has(sl.position))
                    fail('BAD_SLOT');
                pos.add(sl.position);
                checkBag(sl.bag);
                if (sl.bag)
                    claim(sl.bag.bagId);
            }
            for (const cmd of sh.history) {
                if (!cmd || !['slot', 'terms', 'board'].includes(cmd.kind) || !Number.isSafeInteger(cmd.cursor) || !Number.isSafeInteger(cmd.boards) || cmd.boards < 1 || cmd.boards > LIMIT.positions / 25 || cmd.cursor < 1 || cmd.cursor > cmd.boards * 25)
                    fail('BAD_UNDO');
                if (cmd.kind === 'slot') {
                    if (!Number.isSafeInteger(cmd.position) || cmd.position < 1 || cmd.position > cmd.boards * 25)
                        fail('BAD_UNDO');
                    if (cmd.before !== undefined)
                        checkBag(cmd.before);
                }
                if (cmd.kind === 'terms')
                    checkTerms(cmd.before);
            }
            count += c.slots.length;
            total += c.slots.length;
            if (count > LIMIT.slots || total > LIMIT.slots)
                fail('RESOURCE_LIMIT');
            if (engine) {
                try {
                    sheetPreview(c);
                }
                catch (e) {
                    if (errorCode(e) !== 'EXCESS_TARE')
                        throw e; /* raw invalid draft explicitly retained */
                }
            }
        }
    }
    const g = s.ledger.groups.find(x => x.groupId === s.groupId);
    if (s.groupId !== null && !g || s.sheetId !== null && !g?.sheets.some((x) => x.content.sheetId === s.sheetId) || s.route === 'weigh' && !s.sheetId || s.route === 'sheets' && !g)
        fail('BAD_CURSOR');
    if (s.lastCreation !== null) {
        exactKeys(s.lastCreation, ['kind', 'groupId', 'sheetId']);
        if (!['group', 'sheet'].includes(s.lastCreation.kind) || !ident(s.lastCreation.groupId) || s.lastCreation.sheetId !== null && !ident(s.lastCreation.sheetId))
            fail('BAD_CREATION');
    }
}
const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error ?? Error('IDB_REQUEST_FAILED')); });
function done(tx) { return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error ?? Error('IDB_ABORT')); tx.onerror = () => { }; }); }
function rw(db, names) { try {
    return db.transaction(names, 'readwrite', { durability: 'strict' });
}
catch {
    return db.transaction(names, 'readwrite');
} }
async function txRun(tx, fn) { const finished = done(tx); void finished.catch(() => { }); try {
    const v = await fn();
    await finished;
    return v;
}
catch (e) {
    try {
        tx.abort();
    }
    catch { }
    await finished.catch(() => { });
    throw e;
} }
function assertWriter(actual, expected) { if (!actual || actual.generation !== expected.generation || actual.epoch !== expected.epoch || actual.writer !== expected.writer || actual.version !== expected.version || actual.datasetId !== expected.datasetId)
    fail('STALE_WRITER_OR_VERSION'); }
export class LocalStore {
    db;
    writer = uuid();
    tab;
    constructor() { let tab = ''; try {
        tab = sessionStorage.getItem('snd-rice-tab') ?? '';
        if (!tab) {
            tab = uuid();
            sessionStorage.setItem('snd-rice-tab', tab);
        }
    }
    catch {
        tab = uuid();
    } this.tab = tab; }
    async open() { this.db = await new Promise((resolve, reject) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('heads', { keyPath: 'mode' }); const j = db.createObjectStore('journal', { keyPath: ['mode', 'generation', 'version'] }); j.createIndex('generation', ['mode', 'generation']); db.createObjectStore('receipts', { keyPath: ['mode', 'generation', 'mutationId'] }); db.createObjectStore('archives', { keyPath: ['mode', 'generation'] }); }; r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); r.onblocked = () => reject(Error('DATABASE_BLOCKED')); }); this.db.onversionchange = () => this.db.close(); }
    async read(mode) { const t = this.db.transaction('heads'); return req(t.objectStore('heads').get(mode)); }
    async claim(mode, mayWrite) { const t = rw(this.db, ['heads']); return txRun(t, async () => { const st = t.objectStore('heads'); let h = await req(st.get(mode)); if (!h)
        h = { mode, datasetId: uuid(), generation: uuid(), version: 0, epoch: 0, writer: '', tab: '', lease: 0, state: empty() }; validate(h.state); if (!mayWrite())
        return { head: h, writable: false }; h = { ...h, epoch: h.epoch + 1, writer: this.writer, tab: this.tab, lease: Date.now() + LEASE }; await req(st.put(h)); return { head: h, writable: true }; }); }
    async release(expected) {
        const tx = rw(this.db, ['heads']);
        return txRun(tx, async () => {
            const heads = tx.objectStore('heads');
            const h = await req(heads.get(expected.mode));
            if (h?.writer === this.writer && h.epoch === expected.epoch && h.generation === expected.generation) {
                h.lease = 0;
                await req(heads.put(h));
            }
        });
    }
    async heartbeat(expected) { const t = rw(this.db, ['heads']); return txRun(t, async () => { const st = t.objectStore('heads'); const h = await req(st.get(expected.mode)); if (!h || h.generation !== expected.generation || h.writer !== this.writer || h.epoch !== expected.epoch)
        fail('STALE_WRITER_OR_VERSION'); h.lease = Date.now() + LEASE; await req(st.put(h)); return h; }); }
    async commit(expected, state, kind, mutationId = uuid()) {
        const next = jsonClone(state);
        validate(next, false);
        const patch = diff(jsonClone(expected.state), next);
        if (patch.length === 0) {
            const actual = await this.read(expected.mode);
            assertWriter(actual, expected);
            return actual;
        }
        if (expected.version >= MAX_EVENTS)
            fail('HISTORY_LIMIT_EXPORT_FIRST');
        const version = expected.version + 1;
        const payload = { version, mutationId, kind, patch };
        const hash = await digest(payload);
        const event = { ...payload, mode: expected.mode, generation: expected.generation, digest: hash, at: new Date().toISOString() };
        const receipt = { mode: expected.mode, generation: expected.generation, mutationId, version, digest: hash };
        const t = rw(this.db, ['heads', 'journal', 'receipts']);
        const committed = await txRun(t, async () => { const heads = t.objectStore('heads'), rs = t.objectStore('receipts'); const existing = await req(rs.get([expected.mode, expected.generation, mutationId])); const current = await req(heads.get(expected.mode)); if (existing) {
            if (existing.digest !== hash || existing.version !== version || current?.generation !== expected.generation || current.version !== version || current.writer !== expected.writer || current.epoch !== expected.epoch)
                fail('MUTATION_CONFLICT');
            return current;
        } assertWriter(current, expected); const h = { ...current, version, state: next, lease: Date.now() + LEASE }; await req(t.objectStore('journal').add(event)); await req(rs.add(receipt)); await req(heads.put(h)); return h; });
        // Only return a durable acknowledgement after complete and matching readback.
        const verify = this.db.transaction(['heads', 'receipts']);
        const [h, r] = await Promise.all([req(verify.objectStore('heads').get(expected.mode)), req(verify.objectStore('receipts').get([expected.mode, expected.generation, mutationId]))]);
        if (!h || !r || h.generation !== committed.generation || h.version !== version || h.writer !== expected.writer || h.epoch !== expected.epoch || r.digest !== hash || r.version !== version || canon(h.state) !== canon(next))
            fail('OUTCOME_UNKNOWN_REOPEN');
        return h;
    }
    async creationDates(head) {
        const dates = new Map();
        const tx = this.db.transaction('journal');
        const index = tx.objectStore('journal').index('generation');
        const cursor = index.openCursor([head.mode, head.generation]);
        const recordSheet = (snapshot, at) => {
            if (snapshot?.content?.sheetId && !dates.has(snapshot.content.sheetId))
                dates.set(snapshot.content.sheetId, at);
        };
        cursor.onsuccess = () => {
            const row = cursor.result;
            if (!row) return;
            const event = row.value;
            if (event.version <= head.version && Number.isFinite(Date.parse(event.at))) {
                for (const patch of event.patch) {
                    const value = patch.value;
                    if (patch.op !== 'set' || !value || typeof value !== 'object') continue;
                    if (value.groupId && Array.isArray(value.sheets)) {
                        if (!dates.has(value.groupId)) dates.set(value.groupId, event.at);
                        for (const sheet of value.sheets) recordSheet(sheet, event.at);
                    } else recordSheet(value, event.at);
                }
            }
            row.continue();
        };
        return new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve(dates);
            tx.onabort = () => reject(tx.error);
        });
    }
    async journal(head) { const t = this.db.transaction('journal'); const a = await req(t.objectStore('journal').index('generation').getAll([head.mode, head.generation])); return a.sort((x, y) => x.version - y.version).filter(x => x.version <= head.version); }
    async historical(head, version) { let s = empty(); for (const j of await this.journal(head)) {
        if (j.version > version)
            break;
        s = applyPatch(s, j.patch);
    } validate(s); return s; }
    async listArchives(mode) { const t = this.db.transaction('archives'); const all = await req(t.objectStore('archives').getAll()); return all.filter(h => h.mode === mode); }
    async export(head, archived = false) { const t = this.db.transaction([archived ? 'archives' : 'heads', 'journal']); const [h, events] = await Promise.all([req(t.objectStore(archived ? 'archives' : 'heads').get(archived ? [head.mode, head.generation] : head.mode)), req(t.objectStore('journal').index('generation').getAll([head.mode, head.generation]))]); if (!h || h.generation !== head.generation || h.version !== head.version)
        fail('STALE_BACKUP_REOPEN'); const payload = { format: 'SND-RICE-FIRST-1', engineA: '80fb95175e902e6bea3caac518a8a6b25b9c1815', engineB: 'b4f94a3fe24c02be292247184aeaca33b2375a4a', mode: h.mode, datasetId: h.datasetId, version: h.version, state: h.state, events: events.sort((a, b) => a.version - b.version).map(({ version, mutationId, kind, at, patch, digest }) => ({ version, mutationId, kind, at, patch, digest })) }; const text = canon({ payload, sha256: await digest(payload) }); if (new TextEncoder().encode(text).length > MAX_BACKUP)
        fail('BACKUP_SIZE_LIMIT'); return text; }
    async inspect(text, mode) { if (new TextEncoder().encode(text).length > MAX_BACKUP)
        fail('BACKUP_SIZE_LIMIT'); const x = JSON.parse(text); exactKeys(x, ['payload', 'sha256']); const b = x; if (canon(b) !== text)
        fail('NONCANONICAL_OR_DUPLICATE_KEYS'); const p = b.payload; exactKeys(p, ['format', 'engineA', 'engineB', 'mode', 'datasetId', 'version', 'state', 'events']); if (p.format !== 'SND-RICE-FIRST-1' || p.engineA !== '80fb95175e902e6bea3caac518a8a6b25b9c1815' || p.engineB !== 'b4f94a3fe24c02be292247184aeaca33b2375a4a' || p.mode !== mode || !ident(p.datasetId) || !Number.isSafeInteger(p.version) || p.version < 0 || p.version > MAX_EVENTS || !Array.isArray(p.events) || p.events.length !== p.version || await digest(p) !== b.sha256)
        fail('BACKUP_INVALID_OR_WRONG_MODE'); let state = empty(); const seen = new Set(); for (let i = 0; i < p.events.length; i++) {
        const e = p.events[i];
        exactKeys(e, ['version', 'mutationId', 'kind', 'at', 'patch', 'digest']);
        if (e.version !== i + 1 || !ident(e.mutationId) || seen.has(e.mutationId) || typeof e.kind !== 'string' || e.kind.length > 100 || typeof e.at !== 'string' || e.at.length > 40 || !Array.isArray(e.patch) || e.patch.length > MAX_EVENTS || await digest({ version: e.version, mutationId: e.mutationId, kind: e.kind, patch: e.patch }) !== e.digest)
            fail('BAD_HISTORY');
        seen.add(e.mutationId);
        state = applyPatch(state, e.patch);
    } validate(state, false); validate(p.state); if (canon(state) !== canon(p.state))
        fail('HISTORY_MISMATCH'); return b; }
    async reset(expected) {
        const generation = uuid();
        const range = IDBKeyRange.bound([expected.mode], [expected.mode, []], false, true);
        const tx = rw(this.db, ['heads', 'journal', 'receipts', 'archives']);
        const next = await txRun(tx, async () => {
            const heads = tx.objectStore('heads');
            const current = await req(heads.get(expected.mode));
            assertWriter(current, expected);
            const head = { ...current, datasetId: uuid(), generation, version: 0,
                epoch: current.epoch + 1, lease: Date.now() + LEASE, state: empty() };
            await Promise.all([
                req(tx.objectStore('journal').delete(range)),
                req(tx.objectStore('receipts').delete(range)),
                req(tx.objectStore('archives').delete(range)),
                req(heads.put(head))
            ]);
            return head;
        });
        const current = await this.read(expected.mode);
        assertWriter(current, next);
        return current;
    }
    async restore(expected, b) { const checked = await this.inspect(canon(b), expected.mode); const p = checked.payload; if (p.mode !== expected.mode)
        fail('WRONG_MODE'); const generation = uuid(); const t = rw(this.db, ['heads', 'archives', 'journal', 'receipts']); const h = await txRun(t, async () => { const st = t.objectStore('heads'); const old = await req(st.get(expected.mode)); assertWriter(old, expected); await req(t.objectStore('archives').add(old)); for (const e of p.events) {
        await req(t.objectStore('journal').add({ ...e, mode: p.mode, generation }));
        await req(t.objectStore('receipts').add({ mode: p.mode, generation, version: e.version, mutationId: e.mutationId, digest: e.digest }));
    } const next = { ...old, datasetId: p.datasetId, generation, version: p.version, epoch: old.epoch + 1, lease: Date.now() + LEASE, state: jsonClone(p.state) }; await req(st.put(next)); return next; }); const got = await this.read(expected.mode); if (!got || got.generation !== generation || got.version !== h.version || canon(got.state) !== canon(h.state))
        fail('RESTORE_OUTCOME_UNKNOWN'); return got; }
}
export function materialize(state, ids) { return new WorkingLedger(ids, state.ledger); }
