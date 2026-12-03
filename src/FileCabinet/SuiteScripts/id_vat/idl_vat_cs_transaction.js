/**
 * idl_vat_cs_transaction.js
 * Indonesia Localization - VAT (PPN) form behaviour, replacing the PointStar e-Faktur workflows:
 *  - customer / vendor change: "Require Coretax Reporting", Kode Transaksi and Keterangan Tambahan from the entity;
 *  - Kode Transaksi change clears a Keterangan Tambahan of another code;
 *  - save: mandatory Coretax fields (the user event repeats the check for imports and integrations);
 *  - generateXml(): "Generate e-Faktur XML" button.
 *
 * @NApiVersion 2.1
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 */
define(['N/currentRecord', 'N/search', 'N/url', 'N/ui/dialog', './lib/idl_vat_constants'], (currentRecord, search, url, dialog, C) => {

    const B = C.BODY;
    const sel = (v) => (Array.isArray(v) ? (v[0] ? v[0].value : '') : (v || ''));

    const fieldChanged = (context) => {
        const rec = context.currentRecord;
        const txn = C.TRANSACTIONS[rec.type];
        if (!txn || context.sublistId) { return; }
        if (context.fieldId === 'entity') {
            const entityId = rec.getValue('entity');
            if (!entityId) { return; }
            const E = C.ENTITY;
            const v = search.lookupFields({ type: search.Type.ENTITY, id: entityId, columns: [E.VAT_REQUIRED, E.TRX_CODE, E.ADDINFO] });
            if (txn.direction === 'OUTPUT' && !txn.preview && txn.reportable !== false) {
                rec.setValue({ fieldId: B.REQUIRED, value: v[E.VAT_REQUIRED] === true || v[E.VAT_REQUIRED] === 'T' });
            }
            if (txn.direction === 'OUTPUT') {
                rec.setValue({ fieldId: B.TRX_CODE, value: sel(v[E.TRX_CODE]) });
                rec.setValue({ fieldId: B.ADDINFO, value: sel(v[E.ADDINFO]) });
            }
            rec.setValue({ fieldId: B.BRANCH, value: '' });
        }
        if (context.fieldId === B.TRX_CODE && rec.getValue(B.ADDINFO)) {
            const info = search.lookupFields({ type: C.RECORD.ADDINFO, id: rec.getValue(B.ADDINFO), columns: [C.ADDINFO.TRX_CODE] });
            if (sel(info[C.ADDINFO.TRX_CODE]) !== String(rec.getValue(B.TRX_CODE))) {
                rec.setValue({ fieldId: B.ADDINFO, value: '' });
            }
        }
        if (context.fieldId === B.IS_REVISION && !rec.getValue(B.IS_REVISION)) {
            rec.setValue({ fieldId: B.REVISED_TRAN, value: '' });
            rec.setValue({ fieldId: B.REVISED_MANUAL, value: '' });
        }
    };

    const saveRecord = (context) => {
        const rec = context.currentRecord;
        const txn = C.TRANSACTIONS[rec.type];
        if (!txn || txn.preview || txn.reportable === false || !rec.getValue(B.REQUIRED)) { return true; }
        const missing = [];
        if (!rec.getValue(B.SERVICE_TYPE)) { missing.push('Coretax Document Type'); }
        if (rec.getValue(B.TRX_CODE)) {
            const T = C.TRX_CODE;
            const t = search.lookupFields({ type: C.RECORD.TRX_CODE, id: rec.getValue(B.TRX_CODE), columns: [T.REQUIRES_ADDINFO, T.REQUIRES_DOC] });
            if (t[T.REQUIRES_ADDINFO] && !rec.getValue(B.ADDINFO)) { missing.push('Keterangan Tambahan / Cap Fasilitas'); }
            if (t[T.REQUIRES_DOC] && !rec.getValue(B.CUSTOM_DOC)) { missing.push('Supporting Document Number'); }
        }
        if (rec.getValue(B.IS_REVISION) && !rec.getValue(B.REVISED_TRAN) && !rec.getValue(B.REVISED_MANUAL)) {
            missing.push('Replaces Transaction or Replaces Faktur Number');
        }
        if (txn.isReturn && !rec.getValue(B.RETURNED_TRAN) && !rec.getValue(B.RETURNED_MANUAL) && !rec.getValue('createdfrom')) {
            missing.push('Returned Transaction or Returned Faktur Number');
        }
        if (missing.length) {
            dialog.alert({ title: 'Coretax e-Faktur', message: `Please enter: ${missing.join(', ')}.` });
            return false;
        }
        return true;
    };

    /** "Generate e-Faktur XML" button (view mode). */
    const generateXml = () => {
        const rec = currentRecord.get();
        window.location.href = url.resolveScript({
            scriptId: C.SCRIPT.SL_XML,
            deploymentId: C.SCRIPT.SL_XML_DEPLOY,
            params: { tran: rec.id }
        });
    };

    return { fieldChanged, saveRecord, generateXml };
});
