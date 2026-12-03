/**
 * idwht_mr_payment.js
 * Indonesia Withholding Tax - background processor for bill and customer payments whose WHT processing
 * could not complete inside the user event (status PENDING). Safe to run repeatedly (idempotent).
 *
 * @NApiVersion 2.1
 * @NScriptType MapReduceScript
 * @NModuleScope SameAccount
 */
define(['N/search', 'N/log', './lib/idwht_constants', './lib/idwht_payment'], (search, log, C, payment) => {

    const RECORD_TYPE = { CustPymt: 'customerpayment', VendPymt: 'vendorpayment' };

    const getInputData = () => search.create({
        type: search.Type.TRANSACTION,
        filters: [['type', 'anyof', ['CustPymt', 'VendPymt']], 'AND',
            [C.BODY.PAY_STATUS, 'startswith', payment.STATUS.PENDING], 'AND', ['mainline', 'is', 'T']],
        columns: ['internalid', 'type']
    });

    const map = (context) => {
        const r = JSON.parse(context.value);
        const id = r.id;
        const typeValue = r.values && r.values.type ? (r.values.type.value || r.values.type) : '';
        const result = payment.processPayment(id, RECORD_TYPE[typeValue] || r.recordType);
        context.write({ key: id, value: result.complete ? 'complete' : 'partial' });
    };

    const summarize = (summary) => {
        let processed = 0;
        let partial = 0;
        summary.output.iterator().each((key, value) => {
            processed += 1;
            if (value === 'partial') { partial += 1; }
            return true;
        });
        summary.mapSummary.errors.iterator().each((key, err) => {
            log.error({ title: `IDWHT payment ${key} failed`, details: JSON.parse(err).message });
            return true;
        });
        log.audit({ title: 'IDWHT pending payments', details: `processed=${processed} partial=${partial}` });
    };

    return { getInputData, map, summarize };
});
