/**
 * idwht_ue_payment.js
 * Indonesia Withholding Tax - Payment User Event (payment tax point), deployed on:
 *  - Bill Payment (vendorpayment)       : purchases on payment basis - WHT settlement bill credits (withheld)
 *                                          and journals (gross-up), register rows with the payment date.
 *  - Customer Payment (customerpayment) : PPh withheld by customers - settlement credit memos.
 *
 *  beforeSubmit : blocks changes/deletion once the related bukti potong was reported / received.
 *  afterSubmit  : creates the settlement transactions and register rows; reverses them on edit/delete.
 *                 Work that does not fit in the user event governance is queued to the Map/Reduce processor.
 *
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
define(['N/task', 'N/error', 'N/log', './lib/idwht_constants', './lib/idwht_register', './lib/idwht_payment'],
    (task, error, log, C, register, payment) => {

        const queueBackground = () => {
            try {
                task.create({ taskType: task.TaskType.MAP_REDUCE, scriptId: 'customscript_idwht_mr_payment', deploymentId: 'customdeploy_idwht_mr_payment' }).submit();
            } catch (e) {
                // Already running or queued: the pending payment will be picked up by that run or the next one.
                log.audit({ title: 'IDWHT MR not submitted', details: e.message });
            }
        };

        const beforeSubmit = (context) => {
            const E = context.UserEventType;
            if (context.type !== E.DELETE && context.type !== E.EDIT) { return; }
            const old = context.oldRecord;
            if (context.type === E.EDIT && payment.signature(old) === payment.signature(context.newRecord)) { return; }
            if (register.hasLocked(C.REG.PAYMENT, old.id)) {
                const profile = payment.PROFILES[old.type] || payment.PROFILES.customerpayment;
                throw error.create({
                    name: 'IDWHT_LOCKED',
                    message: `${profile.lockedMessage} Applied amounts cannot be changed and the payment cannot be deleted.`,
                    notifyOff: true
                });
            }
        };

        const afterSubmit = (context) => {
            const E = context.UserEventType;
            const rec = context.newRecord || context.oldRecord;
            const id = rec.id;
            const payType = rec.type;
            try {
                if (context.type === E.DELETE) {
                    payment.reversePayment(id, payType);
                    return;
                }
                if (context.type === E.EDIT) {
                    if (payment.signature(context.oldRecord) === payment.signature(context.newRecord)) {
                        // Same applications: only retry when an earlier run did not complete (idempotent per invoice).
                        const status = String(context.newRecord.getValue({ fieldId: C.BODY.PAY_STATUS }) || '');
                        if (status.indexOf(payment.STATUS.ERROR) !== 0 && status.indexOf(payment.STATUS.PENDING) !== 0) { return; }
                    } else {
                        payment.reversePayment(id, payType);
                    }
                } else if (context.type !== E.CREATE) {
                    return;
                }
                const result = payment.processPayment(id, payType);
                if (!result.complete) { queueBackground(); }
            } catch (e) {
                // Never block the payment itself; leave a visible status. Fix the cause and re-save the payment.
                log.error({ title: `IDWHT payment ${id}`, details: e.message });
                if (context.type !== E.DELETE) {
                    try {
                        payment.setStatus(id, payment.STATUS.ERROR, e.message, payType);
                    } catch (ignore) { /* status is informative only */ }
                }
            }
        };

        return { beforeSubmit, afterSubmit };
    });
