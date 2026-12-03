/**
 * idl_vat_sl_xml.js
 * Indonesia Localization - "Generate e-Faktur XML" button: creates an IDL Coretax XML Request for one transaction
 * (its service type and subsidiary) and opens it. The request's user event starts the generator.
 * Without a transaction it opens a new request form (period export).
 *
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 */
define(['N/record', 'N/search', 'N/redirect', 'N/url', 'N/error', './lib/idl_vat_constants'], (record, search, redirect, url, error, C) => {

    const onRequest = (context) => {
        const tranId = context.request.parameters.tran;
        if (!tranId || !/^\d+$/.test(String(tranId))) {
            redirect.redirect({ url: url.resolveRecord({ recordType: C.RECORD.QUEUE, isEditMode: true }) });
            return;
        }
        const B = C.BODY;
        const v = search.lookupFields({ type: search.Type.TRANSACTION, id: tranId, columns: ['subsidiary', B.SERVICE_TYPE, B.REQUIRED] });
        const sel = (x) => (Array.isArray(x) && x[0] ? x[0].value : '');
        if (!v[B.REQUIRED] || !sel(v[B.SERVICE_TYPE])) {
            throw error.create({ name: 'IDL_VAT_NOT_REPORTED', message: 'This transaction is not marked for Coretax reporting or has no Coretax Document Type.', notifyOff: true });
        }
        const q = record.create({ type: C.RECORD.QUEUE });
        q.setValue({ fieldId: 'name', value: `Transaction ${tranId}` });
        q.setValue({ fieldId: C.QUEUE.TRANSACTION, value: tranId });
        q.setValue({ fieldId: C.QUEUE.SERVICE_TYPE, value: sel(v[B.SERVICE_TYPE]) });
        if (sel(v.subsidiary)) { q.setValue({ fieldId: C.QUEUE.SUBSIDIARY, value: sel(v.subsidiary) }); }
        const id = q.save();
        redirect.toRecord({ type: C.RECORD.QUEUE, id });
    };

    return { onRequest };
});
