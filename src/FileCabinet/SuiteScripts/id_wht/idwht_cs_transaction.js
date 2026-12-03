/**
 * idwht_cs_transaction.js
 * Indonesia Withholding Tax - transaction client script.
 *  - Defaults the header WHT code / gross-up from the counterparty.
 *  - Defaults line WHT codes from item / expense account / header / counterparty.
 *  - Expense reports: the counterparty is the Vendor column on each line, not the employee. The line's WHT
 *    fields (Apply WHT, WHT Code) are disabled until a Vendor is selected and cleared when it is removed;
 *    the line code defaults from that vendor, then from the report's Default WHT Code.
 *  - Shows a live estimate of the line WHT (flat-rate codes). The user event recalculates authoritatively on save
 *    (progressive PPh 21, surcharges, certificates, Kurs Pajak and Rupiah rounding).
 *
 * @NApiVersion 2.1
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 */
define(['N/search', './lib/idwht_constants', './lib/idwht_calc'], (search, C, calc) => {

    const WHT_SUBLISTS = ['item', 'expense'];
    const PREVIEW_FIELDS = ['amount', 'rate', 'quantity', C.COL.APPLY, C.COL.CODE];
    const cache = {};

    const bool = (v) => v === true || v === 'T';
    const firstValue = (v) => (Array.isArray(v) ? (v[0] ? v[0].value : '') : (v || ''));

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
        const v = lookup(C.RECORD.CODE, id, [C.CODE.RATE, C.CODE.DPP, C.CODE.METHOD]);
        if (!v) { return null; }
        const dpp = v[C.CODE.DPP];
        return {
            rate: calc.toNumber(v[C.CODE.RATE]),
            dpp: dpp === '' || dpp === null || dpp === undefined ? 100 : calc.toNumber(dpp),
            progressive: /progressive/i.test(Array.isArray(v[C.CODE.METHOD]) && v[C.CODE.METHOD][0] ? v[C.CODE.METHOD][0].text : '')
        };
    };

    const entityDefaults = (entityId) => {
        const v = lookup(search.Type.ENTITY, entityId, [C.ENTITY.CODE, C.ENTITY.GROSSUP]);
        return v ? { code: firstValue(v[C.ENTITY.CODE]), grossUp: bool(v[C.ENTITY.GROSSUP]) } : { code: '', grossUp: false };
    };

    const hasField = (rec, fieldId) => !!rec.getField({ fieldId });

    /** Expense reports: header entity is the employee, so header defaults from the entity do not apply. */
    const isLineCounterparty = (rec) => !!(C.TRANSACTIONS[rec.type] && C.TRANSACTIONS[rec.type].lineCounterparty);

    const applyEntityDefaults = (rec) => {
        if (!hasField(rec, C.BODY.APPLY) || isLineCounterparty(rec)) { return; }
        const d = entityDefaults(rec.getValue({ fieldId: 'entity' }));
        if (d.code) {
            rec.setValue({ fieldId: C.BODY.CODE, value: d.code });
            rec.setValue({ fieldId: C.BODY.APPLY, value: true });
        }
        if (hasField(rec, C.BODY.GROSSUP)) {
            rec.setValue({ fieldId: C.BODY.GROSSUP, value: d.grossUp });
        }
    };

    const lineDefaultCode = (rec, sublistId) => {
        if (isLineCounterparty(rec)) {
            const vendorId = rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.COUNTERPARTY });
            if (!vendorId) { return ''; }
            return entityDefaults(vendorId).code || rec.getValue({ fieldId: C.BODY.CODE });
        }
        if (sublistId === 'item') {
            const v = lookup(search.Type.ITEM, rec.getCurrentSublistValue({ sublistId, fieldId: 'item' }), [C.ITEM.CODE]);
            if (v && firstValue(v[C.ITEM.CODE])) { return firstValue(v[C.ITEM.CODE]); }
        } else {
            const v = lookup(search.Type.ACCOUNT, rec.getCurrentSublistValue({ sublistId, fieldId: 'account' }), [C.ACCOUNT.CODE]);
            if (v && firstValue(v[C.ACCOUNT.CODE])) { return firstValue(v[C.ACCOUNT.CODE]); }
        }
        return rec.getValue({ fieldId: C.BODY.CODE }) || entityDefaults(rec.getValue({ fieldId: 'entity' })).code;
    };

    const setLine = (rec, sublistId, fieldId, value) => {
        rec.setCurrentSublistValue({ sublistId, fieldId, value, ignoreFieldChange: true });
    };

    /** WHT inputs that may only be entered on an expense report line once its Vendor is selected. */
    const VENDOR_GATED_FIELDS = [C.COL.APPLY, C.COL.CODE];

    /**
     * Expense reports: enables the line's WHT fields only when the Vendor column has a value. Without a vendor
     * any WHT entered on the line is cleared. Returns true when the line has a vendor.
     */
    const gateWhtByVendor = (rec, sublistId) => {
        if (sublistId !== 'expense' || !isLineCounterparty(rec)) { return true; }
        if (bool(rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.IS_WHT_LINE }))) { return true; }
        const hasVendor = !!rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.COUNTERPARTY });
        if (!hasVendor) {
            if (rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.CODE })) { setLine(rec, sublistId, C.COL.CODE, ''); }
            if (bool(rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.APPLY }))) { setLine(rec, sublistId, C.COL.APPLY, false); }
            [C.COL.BASE, C.COL.RATE, C.COL.AMOUNT].forEach((f) => {
                if (rec.getCurrentSublistValue({ sublistId, fieldId: f })) { setLine(rec, sublistId, f, ''); }
            });
        }
        VENDOR_GATED_FIELDS.forEach((fieldId) => {
            try {
                const field = rec.getCurrentSublistField({ sublistId, fieldId });
                if (field) { field.isDisabled = !hasVendor; }
            } catch (e) {
                // Field not on this form.
            }
        });
        return hasVendor;
    };

    const previewLine = (rec, sublistId) => {
        if (bool(rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.IS_WHT_LINE }))) { return; }
        const apply = bool(rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.APPLY }));
        const codeId = rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.CODE });
        const code = apply && codeId ? getCode(codeId) : null;
        if (!code || code.progressive) {
            // Progressive PPh 21 depends on the aggregated base: calculated on save.
            [C.COL.BASE, C.COL.RATE, C.COL.AMOUNT].forEach((f) => setLine(rec, sublistId, f, ''));
            return;
        }
        const amount = calc.toNumber(rec.getCurrentSublistValue({ sublistId, fieldId: 'amount' }));
        setLine(rec, sublistId, C.COL.BASE, amount);
        setLine(rec, sublistId, C.COL.RATE, code.rate);
        setLine(rec, sublistId, C.COL.AMOUNT, calc.round(amount * code.dpp / 100 * code.rate / 100, 2));
    };

    const pageInit = (context) => {
        const rec = context.currentRecord;
        if (context.mode === 'create' && rec.getValue({ fieldId: 'entity' }) && hasField(rec, C.BODY.CODE) && !rec.getValue({ fieldId: C.BODY.CODE })) {
            applyEntityDefaults(rec);
        }
        gateWhtByVendor(rec, 'expense');
    };

    const lineInit = (context) => {
        gateWhtByVendor(context.currentRecord, context.sublistId);
    };

    const postSourcing = (context) => {
        const rec = context.currentRecord;
        const { sublistId, fieldId } = context;
        if (!sublistId && fieldId === 'entity') {
            applyEntityDefaults(rec);
            return;
        }
        if (WHT_SUBLISTS.indexOf(sublistId) < 0) { return; }
        if (!isLineCounterparty(rec)
            && ((sublistId === 'item' && fieldId === 'item') || (sublistId === 'expense' && fieldId === 'account'))) {
            if (!bool(rec.getValue({ fieldId: C.BODY.APPLY })) || rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.CODE })) { return; }
            const code = lineDefaultCode(rec, sublistId);
            if (code) {
                setLine(rec, sublistId, C.COL.CODE, code);
                setLine(rec, sublistId, C.COL.APPLY, true);
                previewLine(rec, sublistId);
            }
        }
    };

    const fieldChanged = (context) => {
        const { sublistId, fieldId } = context;
        const rec = context.currentRecord;
        if (sublistId === 'expense' && fieldId === C.COL.COUNTERPARTY && isLineCounterparty(rec)) {
            if (!gateWhtByVendor(rec, sublistId)) { return; }
            if (!bool(rec.getValue({ fieldId: C.BODY.APPLY })) || rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.CODE })) { return; }
            const code = lineDefaultCode(rec, sublistId);
            if (code) {
                setLine(rec, sublistId, C.COL.CODE, code);
                setLine(rec, sublistId, C.COL.APPLY, true);
                previewLine(rec, sublistId);
            }
            return;
        }
        if (VENDOR_GATED_FIELDS.indexOf(fieldId) >= 0 && !gateWhtByVendor(rec, sublistId)) {
            alert('Select the Vendor on this line before entering withholding tax.'); // eslint-disable-line no-alert
            return;
        }
        if (WHT_SUBLISTS.indexOf(sublistId) >= 0 && PREVIEW_FIELDS.indexOf(fieldId) >= 0) {
            if (fieldId === C.COL.CODE && context.currentRecord.getCurrentSublistValue({ sublistId, fieldId })) {
                setLine(context.currentRecord, sublistId, C.COL.APPLY, true);
            }
            previewLine(context.currentRecord, sublistId);
        }
    };

    const validateLine = (context) => {
        const { sublistId } = context;
        if (WHT_SUBLISTS.indexOf(sublistId) < 0) { return true; }
        const rec = context.currentRecord;
        if (bool(rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.IS_WHT_LINE }))) { return true; }
        if (bool(rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.APPLY })) && !rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.CODE })) {
            alert('Select a WHT Code for this line, or clear Apply WHT.'); // eslint-disable-line no-alert
            return false;
        }
        if (isLineCounterparty(rec)
            && (bool(rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.APPLY })) || rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.CODE }))
            && !rec.getCurrentSublistValue({ sublistId, fieldId: C.COL.COUNTERPARTY })) {
            alert('Withholding tax can only be entered on lines with a Vendor. Select the Vendor or clear the WHT fields.'); // eslint-disable-line no-alert
            return false;
        }
        return true;
    };

    return { pageInit, lineInit, postSourcing, fieldChanged, validateLine };
});
