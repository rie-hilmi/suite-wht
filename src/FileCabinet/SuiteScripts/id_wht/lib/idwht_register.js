/**
 * idwht_register.js
 * Maintains the IDWHT Withholding Register (customrecord_idwht_reg): one row per transaction and tax code,
 * used for bukti potong issuance/receipt tracking, SPT Masa and the Coretax export.
 * Rows that are Reported / Bukti Potong Received are never changed or deleted by script.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/search', 'N/record', './idwht_constants', './idwht_lists', './idwht_config'], (search, record, C, lists, config) => {

    const R = C.REG;
    const LOCKED_STATUSES = ['REPORTED', 'BP_RECEIVED'];

    const str = (v) => (v === null || v === undefined ? '' : String(v));

    /**
     * Register rows linked to a transaction through a given field (TRAN, SOURCE_TRAN or PAYMENT).
     * @returns {Array<{id:string, status:string|null, codeId:string, rate:number, wht:number, sourceId:string, paymentId:string}>}
     */
    const find = (fieldId, ids) => {
        const list = [].concat(ids).filter(Boolean);
        if (!list.length) { return []; }
        const out = [];
        search.create({
            type: C.RECORD.REGISTER,
            filters: [[fieldId, 'anyof', list], 'AND', ['isinactive', 'is', 'F']],
            columns: [R.STATUS, R.CODE, R.RATE, R.WHT, R.SOURCE_TRAN, R.PAYMENT, R.TRAN]
        }).run().each((r) => {
            out.push({
                id: r.id,
                status: lists.keyOf(C.LIST.STATUS, r.getValue(R.STATUS), C.VAL.STATUS),
                codeId: str(r.getValue(R.CODE)),
                rate: parseFloat(str(r.getValue(R.RATE)).replace('%', '')) || 0,
                wht: Number(r.getValue(R.WHT)) || 0,
                tranId: str(r.getValue(R.TRAN)),
                sourceId: str(r.getValue(R.SOURCE_TRAN)),
                paymentId: str(r.getValue(R.PAYMENT))
            });
            return true;
        });
        return out;
    };

    const isLocked = (row) => LOCKED_STATUSES.indexOf(row.status) >= 0;

    const hasLocked = (fieldId, ids) => find(fieldId, ids).some(isLocked);

    const statusId = (key) => lists.idOf(C.LIST.STATUS, C.VAL.STATUS[key]);

    /** Deletes all non-locked rows; returns the locked rows that were kept. */
    const removeUnlocked = (rows) => {
        const kept = [];
        rows.forEach((row) => {
            if (isLocked(row)) {
                kept.push(row);
            } else {
                record.delete({ type: C.RECORD.REGISTER, id: row.id });
            }
        });
        return kept;
    };

    /** Marks non-locked rows of a transaction as cancelled (e.g. voided transaction). */
    const cancel = (tranId) => {
        find(R.TRAN, tranId).filter((row) => !isLocked(row) && row.status !== 'CANCELLED').forEach((row) => {
            record.submitFields({
                type: C.RECORD.REGISTER,
                id: row.id,
                values: { [R.STATUS]: statusId('CANCELLED') },
                options: { enableSourcing: false, ignoreMandatoryFields: true }
            });
        });
    };

    const validate = (d) => {
        const issues = [];
        if (d.direction === 'SALES_WITHHELD') {
            return issues; // the customer issues the slip
        }
        if (!d.kop) { issues.push('Kode Objek Pajak is missing on the tax code.'); }
        if (!d.tin) { issues.push('Counterparty NPWP/NIK/TIN is missing or invalid.'); }
        if ((d.idType === 'FOREIGN' || d.idType === 'PASSPORT') && !d.country) { issues.push('Country of residence is required for non-residents.'); }
        if (d.facility !== 'NONE' && !d.certNumber) { issues.push('Facility certificate number is missing.'); }
        if (!d.docNumber) { issues.push('Reference document number is missing.'); }
        return issues;
    };

    /**
     * Creates one register row.
     * @param {Object} d see fields below; dates as YYYY-MM-DD, amounts already signed.
     * @returns {string} internal id
     */
    const create = (d) => {
        const issues = validate(d);
        let status;
        if (d.direction === 'SALES_WITHHELD') {
            status = 'AWAITING_BP';
        } else {
            status = issues.length ? 'DRAFT' : 'READY';
        }
        const tp = config.fromIso(d.taxPointDate);
        const rec = record.create({ type: C.RECORD.REGISTER });
        const set = (fieldId, value) => {
            if (value === null || value === undefined || value === '') { return; }
            rec.setValue({ fieldId, value });
        };
        set('name', String(d.name || '').substring(0, 250));
        set(R.TRAN, d.tranId);
        set(R.SOURCE_TRAN, d.sourceTranId);
        set(R.PAYMENT, d.paymentId);
        set(R.ENTITY, d.entityId);
        set(R.SUBSIDIARY, d.subsidiaryId);
        set(R.DIRECTION, lists.idOf(C.LIST.DIRECTION, C.VAL.DIRECTION[d.direction]));
        set(R.TYPE, d.typeId);
        set(R.CODE, d.codeId);
        set(R.KOP, d.kop);
        set(R.KAP, d.kap);
        set(R.KJS, d.kjs);
        set(R.FORM, lists.idOf(C.LIST.FORM, C.VAL.FORM[d.form]));
        set(R.FACILITY, lists.idOf(C.LIST.FACILITY, C.VAL.FACILITY[d.facility || 'NONE']));
        set(R.CERT, d.certId);
        set(R.CERT_NUMBER, d.certNumber);
        set(R.TAXPOINT_DATE, tp);
        set(R.PERIOD_MONTH, tp.getMonth() + 1);
        set(R.PERIOD_YEAR, tp.getFullYear());
        set(R.CURRENCY, d.currencyId);
        set(R.KURS, d.kurs);
        rec.setValue({ fieldId: R.BASE, value: d.base || 0 });
        rec.setValue({ fieldId: R.WHT, value: d.wht || 0 });
        rec.setValue({ fieldId: R.BASE_IDR, value: d.baseIdr || 0 });
        rec.setValue({ fieldId: R.DPP_IDR, value: d.dppIdr || 0 });
        rec.setValue({ fieldId: R.WHT_IDR, value: d.whtIdr || 0 });
        rec.setValue({ fieldId: R.RATE, value: d.rate || 0 });
        rec.setValue({ fieldId: R.SURCHARGE, value: !!d.surcharge });
        rec.setValue({ fieldId: R.GROSSUP, value: !!d.grossUp });
        rec.setValue({ fieldId: R.POSTED, value: !!d.posted });
        rec.setValue({ fieldId: R.IS_CORRECTION, value: !!d.isCorrection });
        set(R.TIN, d.tin);
        set(R.IDTYPE, d.idType ? lists.idOf(C.LIST.IDTYPE, C.VAL.IDTYPE[d.idType]) : '');
        set(R.NITKU, d.nitku);
        set(R.COUNTRY, d.country);
        set(R.DOC_TYPE, lists.idOf(C.LIST.DOCTYPE, C.VAL.DOCTYPE[d.docType || 'INVOICE']));
        set(R.DOC_NUMBER, d.docNumber);
        set(R.DOC_DATE, d.docDate ? config.fromIso(d.docDate) : '');
        set(R.STATUS, statusId(status));
        set(R.MESSAGES, issues.join('\n'));
        return String(rec.save({ enableSourcing: false, ignoreMandatoryFields: true }));
    };

    /** Builds the row data for a code of a transaction summary (scale 1 = whole transaction). */
    const rowFromSummary = ({ summary, code, tranId, tranName, subsidiaryId, docType, docNumber, docDate, scale, overrides }) => {
        const k = scale === undefined ? 1 : scale;
        const sign = summary.isCredit ? -1 : 1;
        // Expense reports carry counterparty, tax point and reference document per code.
        const e = code.entity || summary.entity || {};
        const amt = (v, decimals) => {
            const f = Math.pow(10, decimals);
            return sign * Math.round(Number(v || 0) * k * f) / f;
        };
        const prec = summary.currencyIso === C.IDR ? 0 : 2;
        return Object.assign({
            name: `${tranName} | ${code.codeName}${code.entity ? ` | ${code.entity.name}` : ''}`.substring(0, 300),
            tranId,
            entityId: e.id,
            subsidiaryId,
            direction: code.direction,
            typeId: code.typeId,
            codeId: code.codeId,
            kop: code.kop,
            kap: code.kap,
            kjs: code.kjs,
            form: code.form,
            facility: code.facility,
            certId: code.certId,
            certNumber: code.certNumber,
            taxPointDate: code.taxPointDate || summary.taxPointDate,
            currencyId: summary.currencyId,
            kurs: code.kurs !== undefined && code.kurs !== null ? code.kurs : summary.kurs,
            base: amt(code.base, prec),
            wht: amt(code.wht, prec),
            baseIdr: amt(code.baseIdr, 0),
            dppIdr: amt(code.dppIdr, 0),
            whtIdr: amt(code.whtIdr, 0),
            rate: code.rate,
            surcharge: code.surcharge,
            grossUp: code.grossUp,
            posted: code.posted,
            tin: e.tinValid && e.idType !== 'OTHER' ? e.tin : '',
            idType: e.idType,
            nitku: e.nitku,
            country: e.country,
            docType,
            docNumber: code.docNumber || docNumber,
            docDate: code.docDate || docDate,
            isCorrection: !!summary.isCredit
        }, overrides || {});
    };

    /**
     * Re-synchronises the register for a saved transaction from its summary.
     * Locked (reported) rows are kept untouched; beforeSubmit prevents WHT changes in that case.
     */
    const syncTransaction = ({ rec, summary }) => {
        const tranId = rec.id;
        const kept = removeUnlocked(find(R.TRAN, tranId));
        if (kept.length || !summary || !summary.codes || !summary.codes.length) {
            return;
        }
        const def = C.TRANSACTIONS[summary.recordType] || {};
        // Auto-numbered documents may not expose the final number on newRecord: read it back.
        const tranName = str(search.lookupFields({ type: search.Type.TRANSACTION, id: tranId, columns: ['tranid'] }).tranid) || `#${tranId}`;
        const docTypeKey = lists.keyOf(C.LIST.DOCTYPE, rec.getValue({ fieldId: C.BODY.DOC_TYPE }), C.VAL.DOCTYPE)
            || (summary.recordType === 'check' || summary.recordType === 'cashsale' ? 'PAYMENT_PROOF' : 'INVOICE');
        const docNumber = str(rec.getValue({ fieldId: C.BODY.DOC_NUMBER })) || tranName;
        summary.codes.filter((c) => c.register).forEach((code) => {
            create(rowFromSummary({
                summary,
                code,
                tranId,
                tranName,
                subsidiaryId: rec.getValue({ fieldId: 'subsidiary' }),
                docType: docTypeKey,
                docNumber,
                docDate: summary.trandate,
                overrides: def.isCredit ? { sourceTranId: rec.getValue({ fieldId: 'createdfrom' }) || '' } : null
            }));
        });
    };

    return { find, hasLocked, isLocked, removeUnlocked, cancel, create, rowFromSummary, syncTransaction, statusId, LOCKED_STATUSES };
});
