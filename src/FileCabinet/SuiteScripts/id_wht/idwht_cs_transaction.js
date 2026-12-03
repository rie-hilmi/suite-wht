/**
 * idwht_cs_transaction.js
 * Indonesia Withholding Tax - transaction client script.
 *
 * WHT is entered per line only (no Apply checkbox, no header-level code):
 *   1. WHT Tax Type   (e.g. PPh 23, PPh 4(2)) - the WHT Tax Code list is filtered by it;
 *   2. WHT Tax Code   - selecting it sets the type (if blank) and defaults the rate;
 *   3. WHT Rate       - defaulted from the code, can be overridden (not used by progressive codes).
 * A line without a WHT Tax Code is not subject to withholding.
 *
 * Line defaults when an item / expense account is entered and the line has no code yet:
 * item or account Default WHT Code -> counterparty's Default WHT Code.
 * Expense reports: the counterparty is the Vendor column on each line (not the employee). The line's WHT fields
 * are disabled until a Vendor is selected and cleared when it is removed; the code defaults from that vendor.
 *
 * The amounts shown are an estimate (flat codes). The user event recalculates authoritatively on save
 * (progressive PPh 21, surcharges, certificates, Kurs Pajak and the configured rounding).
 *
 * @NApiVersion 2.1
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 */
define(['N/search', './lib/idwht_constants', './lib/idwht_calc'], (search, C, calc) => {

    const WHT_SUBLISTS = ['item', 'expense'];
    const PREVIEW_FIELDS = ['amount', 'rate', 'quantity', C.COL.RATE];
    /** WHT inputs on a line; on expense reports they may only be entered once the line's Vendor is selected. */
    const WHT_INPUT_FIELDS = [C.COL.TYPE, C.COL.CODE, C.COL.RATE];
    const cache = {};

    const bool = (v) => v === true || v === 'T';
    const firstValue = (v) => (Array.isArray(v) ? (v[0] ? v[0].value : '') : (v || ''));
    const firstText = (v) => (Array.isArray(v) ? (v[0] ? v[0].text : '') : (v || ''));
    const blank = (v) => v === null || v === undefined || v === '';

    const lookup = (type, id, columns) => {
        const key = `${type}:${id}`;
        if (!id) { return null; }
        if (cache[key] === undefined) {
            try {
                cache[key] = search.lookupFields({ type, id, columns });
            } catch (e) {
                console.log('IDWHT lookup failed', key, e.message); // eslint-disable-line no-console
                cache[key] = null;
            }
        }
        return cache[key];
    };

    const getCode = (id) => {
        const v = lookup(C.RECORD.CODE, id, [C.CODE.TYPE, C.CODE.RATE, C.CODE.DPP, C.CODE.METHOD]);
        if (!v) { return null; }
        const dpp = v[C.CODE.DPP];
        return {
            typeId: String(firstValue(v[C.CODE.TYPE])),
            rate: calc.toNumber(v[C.CODE.RATE]),
            dpp: blank(dpp) ? 100 : calc.toNumber(dpp),
            progressive: /progressive/i.test(firstText(v[C.CODE.METHOD]))
        };
    };

    const entityDefaults = (entityId) => {
        const v = lookup(search.Type.ENTITY, entityId, [C.ENTITY.CODE, C.ENTITY.GROSSUP]);
        return v ? { code: firstValue(v[C.ENTITY.CODE]), grossUp: bool(v[C.ENTITY.GROSSUP]) } : { code: '', grossUp: false };
    };

    const hasField = (rec, fieldId) => !!rec.getField({ fieldId });

    /** Expense reports: header entity is the employee; the counterparty is the Vendor on each line. */
    const isLineCounterparty = (rec) => !!(C.TRANSACTIONS[rec.type] && C.TRANSACTIONS[rec.type].lineCounterparty);

    const get = (rec, sublistId, fieldId) => rec.getCurrentSublistValue({ sublistId, fieldId });

    const setLine = (rec, sublistId, fieldId, value) => {
        rec.setCurrentSublistValue({ sublistId, fieldId, value, ignoreFieldChange: true });
    };

    const setDisabled = (rec, sublistId, fieldId, disabled) => {
        try {
            const field = rec.getCurrentSublistField({ sublistId, fieldId });
            if (field) { field.isDisabled = disabled; }
        } catch (e) {
            // Field not on this form.
        }
    };

    const isGenerated = (rec, sublistId) => bool(get(rec, sublistId, C.COL.IS_WHT_LINE));

    const clearResults = (rec, sublistId) => {
        [C.COL.BASE, C.COL.AMOUNT].forEach((f) => { if (!blank(get(rec, sublistId, f))) { setLine(rec, sublistId, f, ''); } });
    };

    const clearWht = (rec, sublistId, keepType) => {
        const fields = keepType ? [C.COL.CODE, C.COL.RATE] : [C.COL.TYPE, C.COL.CODE, C.COL.RATE];
        fields.forEach((f) => { if (!blank(get(rec, sublistId, f))) { setLine(rec, sublistId, f, ''); } });
        clearResults(rec, sublistId);
    };

    const previewLine = (rec, sublistId) => {
        if (isGenerated(rec, sublistId)) { return; }
        const codeId = get(rec, sublistId, C.COL.CODE);
        const code = codeId ? getCode(codeId) : null;
        if (!code || code.progressive) {
            // Progressive PPh 21 depends on the aggregated base: calculated on save.
            clearResults(rec, sublistId);
            return;
        }
        const lineRate = get(rec, sublistId, C.COL.RATE);
        const rate = blank(lineRate) ? code.rate : calc.toNumber(lineRate);
        const amount = calc.toNumber(get(rec, sublistId, 'amount'));
        setLine(rec, sublistId, C.COL.BASE, amount);
        setLine(rec, sublistId, C.COL.AMOUNT, calc.round(amount * code.dpp / 100 * rate / 100, 2));
    };

    /** Rate is an input for flat codes and not used by progressive codes. */
    const syncRateField = (rec, sublistId) => {
        const codeId = get(rec, sublistId, C.COL.CODE);
        const code = codeId ? getCode(codeId) : null;
        setDisabled(rec, sublistId, C.COL.RATE, !code || code.progressive);
    };

    /** Applies a WHT code to the current line: type from the code, rate defaulted from the code. */
    const applyCode = (rec, sublistId, codeId) => {
        const code = getCode(codeId);
        if (!code) { return; }
        if (get(rec, sublistId, C.COL.TYPE) !== code.typeId) { setLine(rec, sublistId, C.COL.TYPE, code.typeId); }
        if (get(rec, sublistId, C.COL.CODE) !== codeId) { setLine(rec, sublistId, C.COL.CODE, codeId); }
        setLine(rec, sublistId, C.COL.RATE, code.progressive ? '' : code.rate);
        syncRateField(rec, sublistId);
        previewLine(rec, sublistId);
    };

    /**
     * Expense reports: enables the line's WHT fields only when the Vendor column has a value; without a vendor
     * any WHT entered on the line is cleared. Returns true when WHT may be entered on the line.
     */
    const gateWhtByVendor = (rec, sublistId) => {
        if (sublistId !== 'expense' || !isLineCounterparty(rec) || isGenerated(rec, sublistId)) { return true; }
        const hasVendor = !!get(rec, sublistId, C.COL.COUNTERPARTY);
        if (!hasVendor) { clearWht(rec, sublistId, false); }
        [C.COL.TYPE, C.COL.CODE].forEach((f) => setDisabled(rec, sublistId, f, !hasVendor));
        if (hasVendor) { syncRateField(rec, sublistId); } else { setDisabled(rec, sublistId, C.COL.RATE, true); }
        return hasVendor;
    };

    const lineDefaultCode = (rec, sublistId) => {
        if (isLineCounterparty(rec)) {
            const vendorId = get(rec, sublistId, C.COL.COUNTERPARTY);
            return vendorId ? entityDefaults(vendorId).code : '';
        }
        if (sublistId === 'item') {
            const v = lookup(search.Type.ITEM, get(rec, sublistId, 'item'), [C.ITEM.CODE]);
            if (v && firstValue(v[C.ITEM.CODE])) { return firstValue(v[C.ITEM.CODE]); }
        } else {
            const v = lookup(search.Type.ACCOUNT, get(rec, sublistId, 'account'), [C.ACCOUNT.CODE]);
            if (v && firstValue(v[C.ACCOUNT.CODE])) { return firstValue(v[C.ACCOUNT.CODE]); }
        }
        return entityDefaults(rec.getValue({ fieldId: 'entity' })).code;
    };

    const defaultLine = (rec, sublistId) => {
        if (get(rec, sublistId, C.COL.CODE) || get(rec, sublistId, C.COL.TYPE)) { return; }
        const code = lineDefaultCode(rec, sublistId);
        if (code) { applyCode(rec, sublistId, code); }
    };

    const pageInit = (context) => {
        const rec = context.currentRecord;
        if (context.mode === 'create' && !isLineCounterparty(rec) && rec.getValue({ fieldId: 'entity' }) && hasField(rec, C.BODY.GROSSUP)) {
            rec.setValue({ fieldId: C.BODY.GROSSUP, value: entityDefaults(rec.getValue({ fieldId: 'entity' })).grossUp });
        }
        WHT_SUBLISTS.forEach((sublistId) => {
            try {
                if (!gateWhtByVendor(rec, sublistId)) { return; }
                syncRateField(rec, sublistId);
            } catch (e) {
                // Sublist not on this transaction.
            }
        });
    };

    const lineInit = (context) => {
        const rec = context.currentRecord;
        const { sublistId } = context;
        if (WHT_SUBLISTS.indexOf(sublistId) < 0) { return; }
        if (gateWhtByVendor(rec, sublistId)) { syncRateField(rec, sublistId); }
    };

    const postSourcing = (context) => {
        const rec = context.currentRecord;
        const { sublistId, fieldId } = context;
        if (!sublistId && fieldId === 'entity') {
            if (!isLineCounterparty(rec) && hasField(rec, C.BODY.GROSSUP)) {
                rec.setValue({ fieldId: C.BODY.GROSSUP, value: entityDefaults(rec.getValue({ fieldId: 'entity' })).grossUp });
            }
            return;
        }
        if (WHT_SUBLISTS.indexOf(sublistId) < 0 || isLineCounterparty(rec)) { return; }
        if ((sublistId === 'item' && fieldId === 'item') || (sublistId === 'expense' && fieldId === 'account')) {
            defaultLine(rec, sublistId);
        }
    };

    const fieldChanged = (context) => {
        const { sublistId, fieldId } = context;
        const rec = context.currentRecord;
        if (WHT_SUBLISTS.indexOf(sublistId) < 0 || isGenerated(rec, sublistId)) { return; }

        if (fieldId === C.COL.COUNTERPARTY) {
            if (gateWhtByVendor(rec, sublistId)) { defaultLine(rec, sublistId); }
            return;
        }
        if (WHT_INPUT_FIELDS.indexOf(fieldId) >= 0 && !gateWhtByVendor(rec, sublistId)) {
            alert('Select the Vendor on this line before entering withholding tax.'); // eslint-disable-line no-alert
            return;
        }
        if (fieldId === C.COL.TYPE) {
            const typeId = get(rec, sublistId, C.COL.TYPE);
            const codeId = get(rec, sublistId, C.COL.CODE);
            const code = codeId ? getCode(codeId) : null;
            if (!typeId) {
                clearWht(rec, sublistId, false);
            } else if (code && code.typeId !== String(typeId)) {
                clearWht(rec, sublistId, true); // the code belongs to another type: select a code of the new type
            }
            syncRateField(rec, sublistId);
            return;
        }
        if (fieldId === C.COL.CODE) {
            const codeId = get(rec, sublistId, C.COL.CODE);
            if (codeId) {
                applyCode(rec, sublistId, codeId); // a new code resets the rate to that code's default
            } else {
                setLine(rec, sublistId, C.COL.RATE, '');
                clearResults(rec, sublistId);
                syncRateField(rec, sublistId);
            }
            return;
        }
        if (PREVIEW_FIELDS.indexOf(fieldId) >= 0) {
            previewLine(rec, sublistId);
        }
    };

    const validateField = (context) => {
        const { sublistId, fieldId } = context;
        if (WHT_SUBLISTS.indexOf(sublistId) < 0 || fieldId !== C.COL.RATE) { return true; }
        const v = get(context.currentRecord, sublistId, C.COL.RATE);
        if (!blank(v) && (calc.toNumber(v) < 0 || calc.toNumber(v) >= 100)) {
            alert('WHT Rate must be between 0 and 100%.'); // eslint-disable-line no-alert
            return false;
        }
        return true;
    };

    const validateLine = (context) => {
        const { sublistId } = context;
        if (WHT_SUBLISTS.indexOf(sublistId) < 0) { return true; }
        const rec = context.currentRecord;
        if (isGenerated(rec, sublistId)) { return true; }
        const typeId = get(rec, sublistId, C.COL.TYPE);
        const codeId = get(rec, sublistId, C.COL.CODE);
        if (isLineCounterparty(rec) && (typeId || codeId) && !get(rec, sublistId, C.COL.COUNTERPARTY)) {
            alert('Withholding tax can only be entered on lines with a Vendor. Select the Vendor or clear the WHT fields.'); // eslint-disable-line no-alert
            return false;
        }
        if (typeId && !codeId) {
            alert('Select a WHT Tax Code for this line, or clear the WHT Tax Type.'); // eslint-disable-line no-alert
            return false;
        }
        const code = codeId ? getCode(codeId) : null;
        if (code && typeId && code.typeId !== String(typeId)) {
            alert('The WHT Tax Code does not belong to the selected WHT Tax Type.'); // eslint-disable-line no-alert
            return false;
        }
        if (code && !code.progressive && blank(get(rec, sublistId, C.COL.RATE))) {
            setLine(rec, sublistId, C.COL.RATE, code.rate);
        }
        return true;
    };

    return { pageInit, lineInit, postSourcing, fieldChanged, validateField, validateLine };
});
