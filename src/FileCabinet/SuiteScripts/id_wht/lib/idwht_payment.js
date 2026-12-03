/**
 * idwht_payment.js
 * Payment tax point, mirroring the standard WHT SuiteApp "on payment" option, for both sides:
 *
 *  PURCHASES (setup: Tax Point for Purchases = Payment) - bill payments
 *    The bill only calculates the WHT. When the bill is paid (vendor paid net of tax), the withheld portion
 *    is posted through a WHT settlement BILL CREDIT (Dr A/P / Cr Utang PPh) applied to the bill. Gross-up
 *    codes (tax borne by us, vendor paid in full) are posted through a JOURNAL ENTRY (Dr gross-up expense /
 *    Cr Utang PPh). Register rows are created with the payment date as tax point (= masa pajak).
 *
 *  SALES (setup: Tax Point for Withholding by Customers = Payment) - customer payments
 *    The invoice carries the calculated WHT without posting it; when the customer pays net of tax, a WHT
 *    settlement CREDIT MEMO (Dr prepaid PPh / Cr A/R) is created and applied to the invoice.
 *
 * Partial payments recognise the paid proportion: paid / (document total - WHT withheld).
 * Processing is idempotent per payment and document; reversal removes what a payment created.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/record', 'N/search', 'N/runtime', 'N/error', './idwht_constants', './idwht_calc', './idwht_config',
    './idwht_lists', './idwht_register', './idwht_engine'],
(record, search, runtime, error, C, calc, config, lists, register, engine) => {

    const MIN_UNITS_PER_DOCUMENT = 200;
    const STATUS = Object.freeze({ DONE: 'DONE', PENDING: 'PENDING', NOT_APPLICABLE: 'N/A', ERROR: 'ERROR' });

    /** Per payment record type: the paid document, the settlement credit and the setup switch. */
    const PROFILES = Object.freeze({
        customerpayment: {
            payType: record.Type.CUSTOMER_PAYMENT,
            docTypeCode: 'CustInvc',
            docRecordType: record.Type.INVOICE,
            creditType: record.Type.CREDIT_MEMO,
            creditSearchType: search.Type.CREDIT_MEMO,
            taxPointKey: 'salesTaxPoint',
            direction: 'SALES_WITHHELD',
            lockedMessage: 'The bukti potong withheld by the customer on this payment has been recorded as received.'
        },
        vendorpayment: {
            payType: record.Type.VENDOR_PAYMENT,
            docTypeCode: 'VendBill',
            docRecordType: record.Type.VENDOR_BILL,
            creditType: record.Type.VENDOR_CREDIT,
            creditSearchType: search.Type.VENDOR_CREDIT,
            taxPointKey: 'purchaseTaxPoint',
            direction: 'PURCHASE',
            lockedMessage: 'The withholding tax settled by this bill payment has been reported (bukti potong issued).'
        }
    });

    const profileOf = (payRecordType) => {
        const p = PROFILES[String(payRecordType || 'customerpayment').toLowerCase()];
        if (!p) { throw error.create({ name: 'IDWHT_PAYMENT_TYPE', message: `Unsupported payment type ${payRecordType}.` }); }
        return p;
    };

    const bool = (v) => v === true || v === 'T';
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const sel = (v) => (Array.isArray(v) ? (v[0] ? v[0].value : '') : str(v));

    const appliedDocuments = (pay) => {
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
    const signature = (pay) => appliedDocuments(pay).map((a) => `${a.id}:${a.amount}`).sort().join('|');

    const setStatus = (paymentId, status, detail, payRecordType) => {
        const value = `${status}${detail ? `: ${detail}` : ''} (${config.toIso(new Date())})`.substring(0, 300);
        record.submitFields({
            type: profileOf(payRecordType).payType,
            id: paymentId,
            values: { [C.BODY.PAY_STATUS]: value },
            options: { enableSourcing: false, ignoreMandatoryFields: true }
        });
    };

    const readDocument = (docId, profile) => {
        const v = search.lookupFields({
            type: search.Type.TRANSACTION,
            id: docId,
            columns: ['type', 'tranid', 'trandate', 'subsidiary', 'entity', 'fxamount', 'fxamountremaining',
                C.BODY.SUMMARY, C.BODY.DOC_NUMBER, C.BODY.DOC_TYPE]
        });
        let summary = null;
        try {
            summary = v[C.BODY.SUMMARY] ? JSON.parse(v[C.BODY.SUMMARY]) : null;
        } catch (e) {
            // Long text truncated in lookup: fall back to loading the record.
            summary = engine.readSummary(record.load({ type: profile.docRecordType, id: docId }));
        }
        return {
            id: docId,
            isTarget: sel(v.type) === profile.docTypeCode,
            tranid: str(v.tranid),
            docNumber: str(v[C.BODY.DOC_NUMBER]) || str(v.tranid),
            docType: lists.keyOf(C.LIST.DOCTYPE, sel(v[C.BODY.DOC_TYPE]), C.VAL.DOCTYPE) || 'INVOICE',
            trandate: v.trandate,
            subsidiary: sel(v.subsidiary),
            entity: sel(v.entity),
            total: Math.abs(calc.toNumber(v.fxamount)),
            remaining: Math.abs(calc.toNumber(v.fxamountremaining)),
            summary
        };
    };

    /** Effective tax point stored on the document (older summaries only knew the sales setting). */
    const summaryTaxPoint = (summary) => summary.taxPoint || summary.salesTaxPoint || 'ACCRUAL';

    const safeLine = (rec, sublistId, fieldId, line, value) => {
        if (value === null || value === undefined || value === '') { return; }
        try { rec.setSublistValue({ sublistId, fieldId, line, value }); } catch (e) { /* field not on form */ }
    };

    /**
     * Settlement credit (credit memo for customers, bill credit for vendors) transformed from the document,
     * with one line per code, applied to the document.
     */
    const createSettlementCredit = ({ doc, pay, lines, total, setup, profile }) => {
        const cr = record.transform({ fromType: profile.docRecordType, fromId: doc.id, toType: profile.creditType, isDynamic: false });
        cr.setValue({ fieldId: 'trandate', value: pay.getValue({ fieldId: 'trandate' }) });
        cr.setValue({ fieldId: C.BODY.IS_WHT_CREDIT, value: true });
        cr.setValue({ fieldId: C.BODY.SOURCE_PAYMENT, value: pay.id });
        // Values copied from the document by the transform do not describe the settlement credit.
        cr.setValue({ fieldId: C.BODY.SUMMARY, value: '' });
        cr.setValue({ fieldId: C.BODY.MESSAGES, value: '' });
        cr.setValue({ fieldId: C.BODY.TOTAL, value: total });
        const who = profile.direction === 'PURCHASE' ? 'bill payment' : 'customer payment';
        cr.setValue({ fieldId: 'memo', value: `PPh withheld on ${who} ${str(pay.getValue({ fieldId: 'tranid' }))}`.substring(0, 999) });
        ['item', 'expense'].forEach((sublistId) => {
            let n = 0;
            try { n = cr.getLineCount({ sublistId }); } catch (e) { n = 0; }
            for (let i = n - 1; i >= 0; i--) { cr.removeLine({ sublistId, line: i }); }
        });
        lines.forEach((l, idx) => {
            if (profile.direction === 'PURCHASE') {
                // Bill credit expense line: credits the payable account (Utang PPh), debits A/P.
                cr.insertLine({ sublistId: 'expense', line: idx });
                cr.setSublistValue({ sublistId: 'expense', fieldId: 'account', line: idx, value: l.accountId });
                cr.setSublistValue({ sublistId: 'expense', fieldId: 'amount', line: idx, value: l.amount });
                safeLine(cr, 'expense', 'memo', idx, l.description);
                cr.setSublistValue({ sublistId: 'expense', fieldId: C.COL.IS_WHT_LINE, line: idx, value: true });
                safeLine(cr, 'expense', C.COL.TYPE, idx, l.typeId);
                safeLine(cr, 'expense', C.COL.CODE, idx, l.codeId);
                safeLine(cr, 'expense', 'taxcode', idx, setup.lineTaxCode);
            } else {
                cr.insertLine({ sublistId: 'item', line: idx });
                cr.setSublistValue({ sublistId: 'item', fieldId: 'item', line: idx, value: l.itemId });
                cr.setSublistValue({ sublistId: 'item', fieldId: 'quantity', line: idx, value: 1 });
                cr.setSublistValue({ sublistId: 'item', fieldId: 'rate', line: idx, value: l.amount });
                cr.setSublistValue({ sublistId: 'item', fieldId: 'amount', line: idx, value: l.amount });
                cr.setSublistValue({ sublistId: 'item', fieldId: 'description', line: idx, value: l.description });
                cr.setSublistValue({ sublistId: 'item', fieldId: C.COL.IS_WHT_LINE, line: idx, value: true });
                safeLine(cr, 'item', C.COL.TYPE, idx, l.typeId);
                safeLine(cr, 'item', C.COL.CODE, idx, l.codeId);
                safeLine(cr, 'item', 'price', idx, -1);
                safeLine(cr, 'item', 'taxcode', idx, setup.lineTaxCode);
            }
        });
        const n = cr.getLineCount({ sublistId: 'apply' });
        for (let i = 0; i < n; i++) {
            const d = str(cr.getSublistValue({ sublistId: 'apply', fieldId: 'doc', line: i })
                || cr.getSublistValue({ sublistId: 'apply', fieldId: 'internalid', line: i }));
            const isTarget = d === str(doc.id);
            cr.setSublistValue({ sublistId: 'apply', fieldId: 'apply', line: i, value: isTarget });
            if (isTarget) {
                cr.setSublistValue({ sublistId: 'apply', fieldId: 'amount', line: i, value: total });
            }
        }
        return String(cr.save({ enableSourcing: false, ignoreMandatoryFields: true }));
    };

    /**
     * Gross-up on payment (tax borne by us; the vendor was paid in full, A/P is not affected):
     * Dr gross-up expense / Cr Utang PPh, one pair of lines per code.
     */
    const createGrossUpJournal = ({ doc, pay, lines, setup, summary }) => {
        const je = record.create({ type: record.Type.JOURNAL_ENTRY, isDynamic: false });
        je.setValue({ fieldId: 'subsidiary', value: doc.subsidiary });
        if (summary.currencyId) {
            try { je.setValue({ fieldId: 'currency', value: summary.currencyId }); } catch (e) { /* single currency */ }
        }
        je.setValue({ fieldId: 'trandate', value: pay.getValue({ fieldId: 'trandate' }) });
        je.setValue({ fieldId: C.BODY.IS_WHT_CREDIT, value: true });
        je.setValue({ fieldId: C.BODY.SOURCE_PAYMENT, value: pay.id });
        try { je.setValue({ fieldId: 'approved', value: true }); } catch (e) { /* no JE approval */ }
        je.setValue({ fieldId: 'memo', value: `PPh borne by company (gross-up), bill ${doc.tranid}, payment ${str(pay.getValue({ fieldId: 'tranid' }))}`.substring(0, 999) });
        let line = 0;
        lines.forEach((l) => {
            [[l.grossUpAccountId, 'debit'], [l.accountId, 'credit']].forEach(([account, side]) => {
                je.insertLine({ sublistId: 'line', line });
                je.setSublistValue({ sublistId: 'line', fieldId: 'account', line, value: account });
                je.setSublistValue({ sublistId: 'line', fieldId: side, line, value: l.amount });
                safeLine(je, 'line', 'entity', line, doc.entity);
                safeLine(je, 'line', 'memo', line, l.description);
                line += 1;
            });
        });
        return String(je.save({ enableSourcing: true, ignoreMandatoryFields: true }));
    };

    /** Matches register rows to summary codes; a code may appear once per rate entered on the lines. */
    const codeKey = (codeId, rate) => `${codeId}|${calc.round(rate, 4)}`;

    /**
     * Processes the WHT for all documents applied on a payment. Idempotent per document.
     * @param {string|number} paymentId
     * @param {string} [payRecordType='customerpayment'] 'customerpayment' | 'vendorpayment'
     * @returns {{complete:boolean, credits:string[]}}
     */
    const processPayment = (paymentId, payRecordType) => {
        const profile = profileOf(payRecordType);
        const pay = record.load({ type: profile.payType, id: paymentId });
        const setup = config.getSetup(pay.getValue({ fieldId: 'subsidiary' }));
        const credits = [];
        if (!setup || !setup.enabled || setup[profile.taxPointKey] !== 'PAYMENT') {
            setStatus(paymentId, STATUS.NOT_APPLICABLE, '', payRecordType);
            return { complete: true, credits };
        }
        const applied = appliedDocuments(pay);
        const existing = register.find(C.REG.SOURCE_TRAN, applied.map((a) => a.id)).filter((r) => r.status !== 'CANCELLED');
        const payDateIso = config.toIso(pay.getValue({ fieldId: 'trandate' }));
        const script = runtime.getCurrentScript();

        for (const a of applied) {
            if (existing.some((r) => r.sourceId === a.id && r.paymentId === str(paymentId))) {
                continue; // already processed for this payment
            }
            if (script.getRemainingUsage() < MIN_UNITS_PER_DOCUMENT) {
                setStatus(paymentId, STATUS.PENDING, 'governance limit reached, queued for background processing', payRecordType);
                return { complete: false, credits };
            }
            const doc = readDocument(a.id, profile);
            const summary = doc.summary;
            if (!doc.isTarget || !summary || summaryTaxPoint(summary) !== 'PAYMENT') { continue; }
            const codes = (summary.codes || []).filter((c) => c.direction === profile.direction && !c.register);
            if (!codes.length) { continue; }

            const prec = config.getCurrency(summary.currencyId).precision;
            // Withheld codes reduce what the counterparty is paid; gross-up and DTP codes do not.
            const withheld = (c) => c.deductible && !c.grossUp;
            const totalWithheld = codes.filter(withheld).reduce((s, c) => s + c.wht, 0);
            const net = doc.total - totalWithheld;
            const portion = net > 0 ? Math.min(1, a.amount / net) : 1;

            const prior = {};
            existing.filter((r) => r.sourceId === a.id).forEach((r) => {
                const k = codeKey(r.codeId, r.rate);
                prior[k] = (prior[k] || 0) + r.wht;
            });

            const now = codes.map((c) => {
                if (!c.deductible) { return 0; }
                const target = calc.round(c.wht * portion, prec);
                return Math.max(0, Math.min(target, calc.round(c.wht - (prior[codeKey(c.codeId, c.rate)] || 0), prec)));
            });
            // Only the open balance of the document can be settled by a credit.
            const wIdx = codes.map((c, i) => (withheld(c) ? i : -1)).filter((i) => i >= 0);
            let creditTotal = calc.round(wIdx.reduce((s, i) => s + now[i], 0), prec);
            if (creditTotal > doc.remaining) {
                const capped = calc.allocate(doc.remaining, wIdx.map((i) => now[i]), prec);
                wIdx.forEach((i, k) => { now[i] = capped[k]; });
                creditTotal = calc.round(doc.remaining, prec);
            }

            const typeOf = (c) => {
                const type = config.getType(c.typeId);
                if (!type) { throw error.create({ name: 'IDWHT_BAD_TYPE', message: `Withholding tax type ${c.typeId} is inactive or missing.` }); }
                return type;
            };
            const tranIdOf = {};
            if (creditTotal > 0) {
                const lines = wIdx.filter((i) => now[i]).map((i) => {
                    const c = codes[i];
                    const type = typeOf(c);
                    if (profile.direction === 'PURCHASE' && !type.liabilityAccount) {
                        throw error.create({ name: 'IDWHT_NO_ACCOUNT', message: `Withholding tax type "${type.name}" has no payable account.` });
                    }
                    if (profile.direction !== 'PURCHASE' && !type.salesItem) {
                        throw error.create({ name: 'IDWHT_NO_ITEM', message: `Withholding tax type "${type.name}" has no Sales WHT Item.` });
                    }
                    return {
                        accountId: type.liabilityAccount, itemId: type.salesItem, typeId: c.typeId, codeId: c.codeId,
                        amount: now[i], description: `${type.name} - ${c.codeName}${c.kop ? ` (${c.kop})` : ''}`
                    };
                });
                const creditId = createSettlementCredit({ doc, pay, lines, total: creditTotal, setup, profile });
                credits.push(creditId);
                wIdx.forEach((i) => { tranIdOf[i] = creditId; });
            }

            const guIdx = codes.map((c, i) => (c.deductible && c.grossUp && now[i] ? i : -1)).filter((i) => i >= 0);
            if (guIdx.length) {
                const lines = guIdx.map((i) => {
                    const c = codes[i];
                    const type = typeOf(c);
                    if (!type.liabilityAccount || !type.grossUpAccount) {
                        throw error.create({ name: 'IDWHT_NO_ACCOUNT', message: `Withholding tax type "${type.name}" needs a payable and a gross-up expense account.` });
                    }
                    return {
                        accountId: type.liabilityAccount, grossUpAccountId: type.grossUpAccount, amount: now[i],
                        description: `Gross-up ${type.name} - ${c.codeName}`
                    };
                });
                const jeId = createGrossUpJournal({ doc, pay, lines, setup, summary });
                credits.push(jeId);
                guIdx.forEach((i) => { tranIdOf[i] = jeId; });
            }

            codes.forEach((c, i) => {
                const hasPrior = existing.some((r) => r.sourceId === a.id && codeKey(r.codeId, r.rate) === codeKey(c.codeId, c.rate));
                if (!now[i] && (c.deductible || hasPrior)) { return; }
                const share = c.wht ? now[i] / c.wht : portion;
                const whtIdr = setup.rounding === calc.ROUNDING.NONE
                    ? calc.round(c.whtIdr * share, 2)
                    : calc.roundTo(c.whtIdr * share, setup.rounding, setup.roundingPrecision);
                register.create(register.rowFromSummary({
                    summary,
                    code: c,
                    tranId: tranIdOf[i] || a.id,
                    tranName: doc.tranid,
                    subsidiaryId: doc.subsidiary,
                    docType: doc.docType,
                    docNumber: doc.docNumber,
                    docDate: config.toIso(doc.trandate),
                    scale: portion,
                    overrides: {
                        sourceTranId: a.id,
                        paymentId: str(paymentId),
                        taxPointDate: payDateIso,
                        wht: now[i],
                        whtIdr: share === 1 ? c.whtIdr : whtIdr,
                        posted: now[i] > 0
                    }
                }));
            });
        }
        setStatus(paymentId, STATUS.DONE, credits.length ? `${credits.length} WHT settlement transaction(s)` : '', payRecordType);
        return { complete: true, credits };
    };

    /** Removes settlement credits / journals and register rows created for a payment (edit/delete). */
    const reversePayment = (paymentId, payRecordType) => {
        const profile = profileOf(payRecordType);
        const rows = register.find(C.REG.PAYMENT, paymentId);
        if (rows.some(register.isLocked)) {
            throw error.create({ name: 'IDWHT_LOCKED', message: `${profile.lockedMessage} Reverse it in the WHT register first.` });
        }
        register.removeUnlocked(rows);
        const remove = (searchType, recordType) => {
            const ids = {};
            search.create({
                type: searchType,
                filters: [[C.BODY.SOURCE_PAYMENT, 'anyof', paymentId], 'AND', ['mainline', 'is', 'T']],
                columns: ['internalid']
            }).run().each((r) => { ids[r.id] = true; return true; });
            Object.keys(ids).forEach((id) => record.delete({ type: recordType, id }));
        };
        remove(profile.creditSearchType, profile.creditType);
        if (profile.direction === 'PURCHASE') {
            remove(search.Type.JOURNAL_ENTRY, record.Type.JOURNAL_ENTRY);
        }
    };

    return {
        processPayment, reversePayment, signature, appliedDocuments, appliedInvoices: appliedDocuments, setStatus, STATUS, PROFILES
    };
});
