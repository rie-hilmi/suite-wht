/**
 * idwht_payment.js
 * Payment tax point for PPh withheld BY CUSTOMERS (sales side), mirroring the standard WHT SuiteApp:
 * the invoice carries the calculated WHT without posting it; when the customer pays net of tax, a WHT
 * settlement credit memo (Dr prepaid PPh / Cr A/R) is created for the withheld portion and applied to
 * the invoice, and the register rows are created with the payment date as tax point.
 *
 * Purchases never use this path: for Indonesian withholding agents the tax is due at accrual
 * (earliest of payment, accrual or due date), so vendor bills always post WHT on save.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/record', 'N/search', 'N/runtime', 'N/error', './idwht_constants', './idwht_calc', './idwht_config', './idwht_register', './idwht_engine'],
    (record, search, runtime, error, C, calc, config, register, engine) => {

        const MIN_UNITS_PER_INVOICE = 150;
        const STATUS = Object.freeze({ DONE: 'DONE', PENDING: 'PENDING', NOT_APPLICABLE: 'N/A', ERROR: 'ERROR' });

        const bool = (v) => v === true || v === 'T';
        const str = (v) => (v === null || v === undefined ? '' : String(v));

        const appliedInvoices = (pay) => {
            const out = [];
            const n = pay.getLineCount({ sublistId: 'apply' });
            for (let i = 0; i < n; i++) {
                if (!bool(pay.getSublistValue({ sublistId: 'apply', fieldId: 'apply', line: i }))) { continue; }
                const id = str(pay.getSublistValue({ sublistId: 'apply', fieldId: 'doc', line: i })
                    || pay.getSublistValue({ sublistId: 'apply', fieldId: 'internalid', line: i }));
                const amount = calc.toNumber(pay.getSublistValue({ sublistId: 'apply', fieldId: 'amount', line: i }));
                if (id && amount) { out.push({ id, amount }); }
            }
            return out;
        };

        /** Signature of the applied documents; used to skip reprocessing when only header fields changed. */
        const signature = (pay) => appliedInvoices(pay).map((a) => `${a.id}:${a.amount}`).sort().join('|');

        const setStatus = (paymentId, status, detail) => {
            const value = `${status}${detail ? `: ${detail}` : ''} (${config.toIso(new Date())})`.substring(0, 300);
            record.submitFields({
                type: record.Type.CUSTOMER_PAYMENT,
                id: paymentId,
                values: { [C.BODY.PAY_STATUS]: value },
                options: { enableSourcing: false, ignoreMandatoryFields: true }
            });
        };

        const readInvoice = (invoiceId) => {
            const v = search.lookupFields({
                type: search.Type.TRANSACTION,
                id: invoiceId,
                columns: ['type', 'tranid', 'trandate', 'subsidiary', 'fxamount', 'fxamountremaining', C.BODY.SUMMARY, C.BODY.DOC_NUMBER]
            });
            const typeVal = Array.isArray(v.type) && v.type[0] ? v.type[0].value : str(v.type);
            let summary = null;
            try {
                summary = v[C.BODY.SUMMARY] ? JSON.parse(v[C.BODY.SUMMARY]) : null;
            } catch (e) {
                // Long text truncated in lookup: fall back to loading the record.
                summary = engine.readSummary(record.load({ type: record.Type.INVOICE, id: invoiceId }));
            }
            return {
                id: invoiceId,
                isInvoice: typeVal === 'CustInvc',
                tranid: str(v.tranid),
                docNumber: str(v[C.BODY.DOC_NUMBER]) || str(v.tranid),
                trandate: v.trandate,
                subsidiary: Array.isArray(v.subsidiary) && v.subsidiary[0] ? v.subsidiary[0].value : '',
                total: Math.abs(calc.toNumber(v.fxamount)),
                remaining: Math.abs(calc.toNumber(v.fxamountremaining)),
                summary
            };
        };

        const createSettlementCredit = ({ inv, pay, lines, total, setup }) => {
            const cm = record.transform({ fromType: record.Type.INVOICE, fromId: inv.id, toType: record.Type.CREDIT_MEMO, isDynamic: false });
            cm.setValue({ fieldId: 'trandate', value: pay.getValue({ fieldId: 'trandate' }) });
            cm.setValue({ fieldId: C.BODY.IS_WHT_CREDIT, value: true });
            cm.setValue({ fieldId: C.BODY.SOURCE_PAYMENT, value: pay.id });
            cm.setValue({ fieldId: C.BODY.APPLY, value: false });
            // Values copied from the invoice by the transform do not describe the settlement credit.
            cm.setValue({ fieldId: C.BODY.SUMMARY, value: '' });
            cm.setValue({ fieldId: C.BODY.MESSAGES, value: '' });
            cm.setValue({ fieldId: C.BODY.TOTAL, value: total });
            cm.setValue({ fieldId: 'memo', value: `PPh withheld by customer on payment ${str(pay.getValue({ fieldId: 'tranid' }))}`.substring(0, 999) });
            for (let i = cm.getLineCount({ sublistId: 'item' }) - 1; i >= 0; i--) {
                cm.removeLine({ sublistId: 'item', line: i });
            }
            lines.forEach((l, idx) => {
                cm.insertLine({ sublistId: 'item', line: idx });
                cm.setSublistValue({ sublistId: 'item', fieldId: 'item', line: idx, value: l.itemId });
                cm.setSublistValue({ sublistId: 'item', fieldId: 'quantity', line: idx, value: 1 });
                cm.setSublistValue({ sublistId: 'item', fieldId: 'rate', line: idx, value: l.amount });
                cm.setSublistValue({ sublistId: 'item', fieldId: 'amount', line: idx, value: l.amount });
                cm.setSublistValue({ sublistId: 'item', fieldId: 'description', line: idx, value: l.description });
                cm.setSublistValue({ sublistId: 'item', fieldId: C.COL.IS_WHT_LINE, line: idx, value: true });
                cm.setSublistValue({ sublistId: 'item', fieldId: C.COL.CODE, line: idx, value: l.codeId });
                try { cm.setSublistValue({ sublistId: 'item', fieldId: 'price', line: idx, value: -1 }); } catch (e) { /* optional */ }
                if (setup.lineTaxCode) {
                    try { cm.setSublistValue({ sublistId: 'item', fieldId: 'taxcode', line: idx, value: setup.lineTaxCode }); } catch (e) { /* SuiteTax */ }
                }
            });
            const n = cm.getLineCount({ sublistId: 'apply' });
            for (let i = 0; i < n; i++) {
                const doc = str(cm.getSublistValue({ sublistId: 'apply', fieldId: 'doc', line: i })
                    || cm.getSublistValue({ sublistId: 'apply', fieldId: 'internalid', line: i }));
                const isTarget = doc === str(inv.id);
                cm.setSublistValue({ sublistId: 'apply', fieldId: 'apply', line: i, value: isTarget });
                if (isTarget) {
                    cm.setSublistValue({ sublistId: 'apply', fieldId: 'amount', line: i, value: total });
                }
            }
            return String(cm.save({ enableSourcing: false, ignoreMandatoryFields: true }));
        };

        /**
         * Processes the WHT for all invoices applied on a customer payment. Idempotent per invoice.
         * @returns {{complete:boolean, credits:string[]}}
         */
        const processPayment = (paymentId) => {
            const pay = record.load({ type: record.Type.CUSTOMER_PAYMENT, id: paymentId });
            const setup = config.getSetup(pay.getValue({ fieldId: 'subsidiary' }));
            const credits = [];
            if (!setup || !setup.enabled || setup.salesTaxPoint !== 'PAYMENT') {
                setStatus(paymentId, STATUS.NOT_APPLICABLE);
                return { complete: true, credits };
            }
            const applied = appliedInvoices(pay);
            const invoiceIds = applied.map((a) => a.id);
            const existing = register.find(C.REG.SOURCE_TRAN, invoiceIds).filter((r) => r.status !== 'CANCELLED');
            const payDateIso = config.toIso(pay.getValue({ fieldId: 'trandate' }));
            const script = runtime.getCurrentScript();

            for (const a of applied) {
                if (existing.some((r) => r.sourceId === a.id && r.paymentId === str(paymentId))) {
                    continue; // already processed for this payment
                }
                if (script.getRemainingUsage() < MIN_UNITS_PER_INVOICE) {
                    setStatus(paymentId, STATUS.PENDING, 'governance limit reached, queued for background processing');
                    return { complete: false, credits };
                }
                const inv = readInvoice(a.id);
                const summary = inv.summary;
                if (!inv.isInvoice || !summary || summary.salesTaxPoint !== 'PAYMENT') { continue; }
                const codes = (summary.codes || []).filter((c) => c.direction === 'SALES_WITHHELD' && !c.register);
                if (!codes.length) { continue; }

                const prec = summary.currencyIso === C.IDR ? 0 : 2;
                const totalWht = codes.filter((c) => c.deductible).reduce((s, c) => s + c.wht, 0);
                const net = inv.total - totalWht;
                const portion = net > 0 ? Math.min(1, a.amount / net) : 1;

                const prior = {};
                existing.filter((r) => r.sourceId === a.id).forEach((r) => { prior[r.codeId] = (prior[r.codeId] || 0) + r.wht; });

                let now = codes.map((c) => {
                    if (!c.deductible) { return 0; }
                    const target = calc.round(c.wht * portion, prec);
                    return Math.max(0, Math.min(target, calc.round(c.wht - (prior[c.codeId] || 0), prec)));
                });
                let totalNow = calc.round(now.reduce((s, x) => s + x, 0), prec);
                if (totalNow > inv.remaining) {
                    // The customer paid more than the net amount: only the open balance can be settled as WHT.
                    now = calc.allocate(inv.remaining, now, prec);
                    totalNow = calc.round(inv.remaining, prec);
                }

                let creditId = '';
                if (totalNow > 0) {
                    const lines = [];
                    codes.forEach((c, i) => {
                        if (!now[i]) { return; }
                        const type = config.getType(c.typeId);
                        if (!type || !type.salesItem) {
                            throw error.create({ name: 'IDWHT_NO_ITEM', message: `Withholding tax type ${c.typeId} has no Sales WHT Item.` });
                        }
                        lines.push({ itemId: type.salesItem, amount: now[i], codeId: c.codeId, description: `${type.name} - ${c.codeName}` });
                    });
                    creditId = createSettlementCredit({ inv, pay, lines, total: totalNow, setup });
                    credits.push(creditId);
                }

                codes.forEach((c, i) => {
                    const hasPrior = existing.some((r) => r.sourceId === a.id && r.codeId === c.codeId);
                    if (!now[i] && (c.deductible || hasPrior)) { return; }
                    const share = c.wht ? now[i] / c.wht : portion;
                    register.create(register.rowFromSummary({
                        summary,
                        code: c,
                        tranId: creditId || a.id,
                        tranName: inv.tranid,
                        subsidiaryId: inv.subsidiary,
                        docType: 'INVOICE',
                        docNumber: inv.docNumber,
                        docDate: config.toIso(inv.trandate),
                        scale: portion,
                        overrides: {
                            sourceTranId: a.id,
                            paymentId: str(paymentId),
                            taxPointDate: payDateIso,
                            wht: now[i],
                            whtIdr: calc.round(c.whtIdr * share, 0, calc.ROUNDING.DOWN),
                            posted: now[i] > 0
                        }
                    }));
                });
            }
            setStatus(paymentId, STATUS.DONE, credits.length ? `${credits.length} WHT credit(s)` : '');
            return { complete: true, credits };
        };

        /** Removes credits and register rows created for a payment (edit/delete). Locked rows block it. */
        const reversePayment = (paymentId) => {
            const rows = register.find(C.REG.PAYMENT, paymentId);
            if (rows.some(register.isLocked)) {
                throw error.create({ name: 'IDWHT_LOCKED', message: 'The customer bukti potong for this payment has been recorded as received. Reverse it in the WHT register first.' });
            }
            register.removeUnlocked(rows);
            search.create({
                type: search.Type.CREDIT_MEMO,
                filters: [[C.BODY.SOURCE_PAYMENT, 'anyof', paymentId], 'AND', ['mainline', 'is', 'T']],
                columns: ['internalid']
            }).run().each((r) => {
                record.delete({ type: record.Type.CREDIT_MEMO, id: r.id });
                return true;
            });
        };

        return { processPayment, reversePayment, signature, appliedInvoices, setStatus, STATUS };
    });
