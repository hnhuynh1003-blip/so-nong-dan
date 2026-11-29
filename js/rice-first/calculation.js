import { groupPreview, sheetPreview } from '../early-release/preview.js';
import { add, convertMass, fromInteger, multiply } from '../modules/shared/exact-arithmetic/index.js';

function exactAmount(sheet) {
    if (sheet.physicalNetGram === null || sheet.priceVndPerKg === null) return null;
    return multiply(convertMass(sheet.physicalNetGram, 'g', 'kg'), fromInteger(sheet.priceVndPerKg));
}

export function riceSheetPreview(content) {
    const sheet = sheetPreview(content);
    return { ...sheet, amountVnd: exactAmount(sheet) };
}

export function riceGroupPreview(snapshot) {
    const group = groupPreview(snapshot);
    const sheets = group.sheets.map(sheet => ({ ...sheet, amountVnd: exactAmount(sheet) }));
    const coverage = group.coverage.amountVnd;
    const knownSubtotal = sheets.reduce((sum, sheet) =>
        sheet.amountVnd === null ? sum : add(sum, sheet.amountVnd), fromInteger('0'));
    return {
        ...group,
        sheets,
        coverage: {
            ...group.coverage,
            amountVnd: {
                ...coverage,
                knownSubtotal,
                completeValue: coverage.completeness === 'COMPLETE' ? knownSubtotal : null
            }
        }
    };
}
