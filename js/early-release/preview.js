/** Direct imports of the pinned accepted modules; no callback, prototype arithmetic or policy activation. */
import { divide, multiply, fromInteger, normalizeRational, parseRational, convertMass } from '../modules/shared/exact-arithmetic/index.js';
import { previewRiceSheetBP1, previewRiceGroupBP1 } from '../modules/rice/calculation/index.js';
import { OWNER, WorkingError, validRaw } from './working.js';
const fail = (code) => { throw new WorkingError(code); };
function positiveInteger(text) { if (!/^[1-9][0-9]{0,11}$/.test(text) || text.includes('\n'))
    fail('INVALID_POSITIVE_INTEGER'); return text; }
function kg(text) { if (!/^(?:0|[1-9][0-9]{0,8})(?:[.,][0-9]{1,3})?$/.test(text) || /\s/.test(text))
    fail('INVALID_TARE_KG'); const [whole, frac = ''] = text.replace(',', '.').split('.'); const numerator = (whole + frac).replace(/^0+(?=[0-9])/, ''); if (numerator === '0')
    fail('INVALID_TARE_KG'); return normalizeRational({ numerator, denominator: '1' + '0'.repeat(frac.length) }); }
export function sheetInput(c) { if (c.ownerId !== OWNER)
    fail('UNKNOWN_OWNER'); const { terms: t } = c; return { ownerId: c.ownerId, sheetId: c.sheetId, revisionId: c.revisionId, groupId: c.groupId, batches: [{ ownerId: c.ownerId, sheetId: c.sheetId, batchId: c.batchId }], slots: c.slots.map(s => ({ position: s.position, bag: s.bag === null ? null : { ownerId: c.ownerId, sheetId: c.sheetId, batchId: c.batchId, bagId: s.bag.bagId, mode: 'three-digit', raw: s.bag.raw } })), tare: t.hasTare ? { method: 'proportional', scope: 'sheet', bagsPerKg: divide(fromInteger(positiveInteger(t.agreedBagCountText)), kg(t.tareKgText)) } : t.noTare ? { method: 'none', scope: 'sheet' } : null, priceVndPerKg: t.priceText === '' ? null : positiveInteger(t.priceText), saleScope: 'whole-sheet' }; }
function deepFreeze(x) { if (x && typeof x === 'object') {
    for (const v of Object.values(x))
        deepFreeze(v);
    Object.freeze(x);
} return x; }
export function sheetPreview(content) { const out = previewRiceSheetBP1(sheetInput(content)); if (out.ownerId !== content.ownerId || out.sheetId !== content.sheetId || out.groupId !== content.groupId || out.revisionId !== content.revisionId || out.status !== 'PREVIEW' || out.profile !== 'B-P1 v1.0')
    fail('PREVIEW_IDENTITY'); return deepFreeze(out); }
export function groupSnapshot(group) { return Object.freeze({ groupId: group.groupId, contents: Object.freeze(group.sheets.map(s => s.content())) }); }
export function groupPreview(group) { const contents = group.contents; const out = previewRiceGroupBP1({ ownerId: OWNER, groupId: group.groupId, sheets: contents.map(sheetInput) }); if (out.ownerId !== OWNER || out.groupId !== group.groupId || out.sheets.length !== contents.length || out.sheets.some(p => !contents.some(c => p.sheetId === c.sheetId && p.revisionId === c.revisionId && p.ownerId === c.ownerId && p.groupId === c.groupId)))
    fail('PREVIEW_IDENTITY'); return deepFreeze(out); }
export function applyTerms(sheet, terms) { sheet.guard(); const original = sheet.content(); sheetPreview({ ...original, terms }); return sheet.applyValidatedTerms(terms, original.revisionId); }
export function errorCode(e) { return e instanceof Error && 'code' in e && typeof e.code === 'string' ? e.code : 'UNEXPECTED'; }
export class PreviewGate {
    #generation = 0;
    #state = null;
    begin(key) { const generation = ++this.#generation; this.#state = { kind: 'pending', key }; return { key, generation }; }
    complete(ticket, result) { if (ticket.generation !== this.#generation || ticket.key !== this.#state?.key)
        return false; this.#state = { key: ticket.key, ...result }; return true; }
    current(key) { return this.#state?.key === key ? this.#state : { kind: 'pending', key }; }
}
export const sheetKey = (c) => JSON.stringify([c.ownerId, c.groupId, c.sheetId, c.revisionId]);
export const groupKey = (g) => JSON.stringify([OWNER, g.groupId, g.contents.map(s => [s.sheetId, s.revisionId])]);
export function rawWeightDisplay(raw) { return validRaw(raw) ? mass(multiply(fromInteger(raw.replace(/^0+(?=[0-9])/, '')), fromInteger('100'))) : '—'; }
export function integerText(value) { return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function finite(q) { const p = parseRational(q); let d = BigInt(p.denominator), n = BigInt(p.numerator); const sign = n < 0n ? '-' : ''; if (n < 0n)
    n = -n; let reduced = d; while (reduced % 2n === 0n)
    reduced /= 2n; while (reduced % 5n === 0n)
    reduced /= 5n; if (reduced !== 1n)
    return null; const whole = n / d; let r = n % d, f = ''; while (r) {
    r *= 10n;
    f += (r / d).toString();
    r %= d;
} return sign + integerText(String(whole)) + (f ? ',' + f : ''); }
export function money(q) { return q === null ? '—' : (finite(q) ?? `${integerText(q.numerator)}/${integerText(q.denominator)}`) + ' đ'; }
export function mass(q) { if (q === null)
    return '—'; const text = finite(convertMass(q, 'g', 'kg')); return text === null ? `${integerText(q.numerator)}/${integerText(q.denominator)} g` : text + ' kg'; }
