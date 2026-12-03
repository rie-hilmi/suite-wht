/**
 * idl_vat_ue_queue.js
 * Indonesia Localization - IDL Coretax XML Request: defaults a new request (status Pending, requester,
 * subsidiary of a single transaction) and starts the XML generator map/reduce for it.
 * When every generator deployment is busy the request stays Pending: the running generator picks it up when it ends.
 *
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
define(['N/runtime', 'N/search', 'N/task', 'N/log', './lib/idl_vat_constants', '../id_wht/lib/idwht_lists'], (runtime, search, task, log, C, lists) => {

    const Q = C.QUEUE;

    const beforeSubmit = (context) => {
        if (context.type !== context.UserEventType.CREATE) { return; }
        const rec = context.newRecord;
        rec.setValue({ fieldId: Q.STATUS, value: lists.idOf(C.LIST.QUEUE_STATUS, C.VAL.QUEUE_STATUS.PENDING) });
        rec.setValue({ fieldId: Q.REQUESTED_BY, value: runtime.getCurrentUser().id });
        const tran = rec.getValue(Q.TRANSACTION);
        if (tran && !rec.getValue(Q.SUBSIDIARY)) {
            const v = search.lookupFields({ type: search.Type.TRANSACTION, id: tran, columns: ['subsidiary'] });
            if (v.subsidiary && v.subsidiary[0]) { rec.setValue({ fieldId: Q.SUBSIDIARY, value: v.subsidiary[0].value }); }
        }
    };

    /** Starts the generator for a request; false when every deployment is busy. */
    const start = (queueId) => {
        try {
            task.create({ taskType: task.TaskType.MAP_REDUCE, scriptId: C.SCRIPT.MR_XML, params: { [C.SCRIPT.MR_XML_PARAM_QUEUE]: queueId } }).submit();
            return true;
        } catch (e) {
            log.audit({ title: 'Coretax XML request queued', details: `Request ${queueId} waits for a free generator: ${e.message}` });
            return false;
        }
    };

    const afterSubmit = (context) => {
        if (context.type !== context.UserEventType.CREATE) { return; }
        start(context.newRecord.id);
    };

    return { beforeSubmit, afterSubmit, start };
});
