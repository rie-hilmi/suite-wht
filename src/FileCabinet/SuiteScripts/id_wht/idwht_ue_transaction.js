/**
 * idwht_ue_transaction.js
 * Indonesia Withholding Tax - transaction User Event.
 *
 * Deployed to: Vendor Bill, Bill Credit, Check, Purchase Order (preview), Invoice, Cash Sale,
 * Credit Memo and Sales Order (preview).
 *
 *  beforeLoad   : read-only banner when the WHT has already been reported (bukti potong issued).
 *  beforeSubmit : calculates WHT, (re)generates WHT lines, stores the summary; blocks WHT-relevant
 *                 changes or deletion of reported transactions.
 *  afterSubmit  : synchronises the WHT register (create/edit), cancels it on void, removes it on delete.
 *
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
define(['N/runtime', 'N/error', 'N/log', 'N/ui/message', './lib/idwht_constants', './lib/idwht_config', './lib/idwht_engine', './lib/idwht_register'],
    (runtime, error, log, message, C, config, engine, register) => {

        const PROCESS_EVENTS = ['create', 'edit', 'dropship', 'specialorder', 'orderitems'];

        const bool = (v) => v === true || v === 'T';

        const lockEnabled = (rec) => {
            const setup = config.getSetup(rec.getValue({ fieldId: 'subsidiary' }));
            return !!(setup && setup.lockReported);
        };

        const beforeLoad = (context) => {
            if (context.type !== context.UserEventType.VIEW && context.type !== context.UserEventType.EDIT) { return; }
            if (runtime.executionContext !== runtime.ContextType.USER_INTERFACE || !context.newRecord.id) { return; }
            try {
                if (register.hasLocked(C.REG.TRAN, context.newRecord.id)) {
                    context.form.addPageInitMessage({
                        type: message.Type.WARNING,
                        title: 'Withholding tax reported',
                        message: 'The withholding slip (bukti potong) for this transaction has been reported. Changes to amounts, WHT codes, counterparty or tax point date are blocked; use a credit and a correction (pembetulan) in Coretax instead.'
                    });
                }
            } catch (e) {
                log.error({ title: 'IDWHT beforeLoad', details: e.message });
            }
        };

        const beforeSubmit = (context) => {
            const { newRecord, oldRecord, type } = context;
            const E = context.UserEventType;

            if (type === E.DELETE) {
                if (oldRecord && lockEnabled(oldRecord) && register.hasLocked(C.REG.TRAN, oldRecord.id)) {
                    throw error.create({ name: 'IDWHT_LOCKED', message: 'This transaction cannot be deleted: its withholding tax has been reported. Issue a credit instead.', notifyOff: true });
                }
                return;
            }
            // XEDIT (inline edit / approvals / mass update) only carries changed fields; WHT is recalculated on the next full save.
            if (PROCESS_EVENTS.indexOf(type) < 0) { return; }

            const summary = engine.process({ rec: newRecord, recordType: newRecord.type });
            if (!summary) { return; }

            if (type === E.EDIT && oldRecord) {
                const old = engine.readSummary(oldRecord);
                const oldHash = old ? old.hash : engine.summaryHash({ codes: [] });
                // Payment tax point: once a payment settled WHT of this document, its WHT basis is fixed.
                if (oldHash !== summary.hash && old && old.taxPoint === 'PAYMENT'
                    && register.find(C.REG.SOURCE_TRAN, newRecord.id).some((r) => r.status !== 'CANCELLED')) {
                    throw error.create({
                        name: 'IDWHT_SETTLED',
                        message: 'Withholding tax on this transaction has already been settled by a payment (tax point on payment). Withholding lines, amounts and counterparty cannot be changed; unapply or delete the payment first.',
                        notifyOff: true
                    });
                }
            }
            if (type === E.EDIT && oldRecord && lockEnabled(newRecord)) {
                const old = engine.readSummary(oldRecord);
                const oldHash = old ? old.hash : engine.summaryHash({ codes: [] });
                if (oldHash !== summary.hash && register.hasLocked(C.REG.TRAN, newRecord.id)) {
                    throw error.create({
                        name: 'IDWHT_LOCKED',
                        message: 'Withholding tax on this transaction has already been reported. Amounts, WHT codes, counterparty and tax point date cannot be changed; record a credit and file a correction (pembetulan) instead.',
                        notifyOff: true
                    });
                }
            }
        };

        const afterSubmit = (context) => {
            const { newRecord, oldRecord, type } = context;
            const E = context.UserEventType;
            try {
                if (type === E.DELETE) {
                    register.removeUnlocked(register.find(C.REG.TRAN, oldRecord.id));
                    return;
                }
                if (bool(newRecord.getValue({ fieldId: C.BODY.IS_WHT_CREDIT }))) { return; }
                if (bool(newRecord.getValue({ fieldId: 'voided' }))) {
                    register.cancel(newRecord.id);
                    return;
                }
                if (PROCESS_EVENTS.indexOf(type) < 0) { return; }
                const def = C.TRANSACTIONS[newRecord.type];
                if (!def || def.posting === 'NEVER') { return; }

                const summary = engine.readSummary(newRecord);
                const old = type === E.EDIT ? engine.readSummary(oldRecord) : null;
                const unchanged = old && summary && old.hash === summary.hash
                    && oldRecord.getValue({ fieldId: C.BODY.DOC_NUMBER }) === newRecord.getValue({ fieldId: C.BODY.DOC_NUMBER })
                    && oldRecord.getValue({ fieldId: C.BODY.DOC_TYPE }) === newRecord.getValue({ fieldId: C.BODY.DOC_TYPE });
                if (unchanged && register.find(C.REG.TRAN, newRecord.id).length) { return; }
                register.syncTransaction({ rec: newRecord, summary });
            } catch (e) {
                // Never break the save chain: the transaction is posted; log so the register can be rebuilt by re-saving.
                log.error({ title: `IDWHT register sync failed for ${newRecord ? newRecord.type : ''} ${newRecord ? newRecord.id : ''}`, details: e.message });
            }
        };

        return { beforeLoad, beforeSubmit, afterSubmit };
    });
