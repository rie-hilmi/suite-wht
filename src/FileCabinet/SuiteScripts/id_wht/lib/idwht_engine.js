/**
 * idwht_engine.js
 * Transaction engine: reads eligible lines, resolves WHT codes and facilities, computes the tax per code,
 * writes line-level results, (re)generates the WHT posting lines and stores a JSON summary on the transaction.
 *
 * Behaviour mirrors the standard NetSuite Withholding Tax SuiteApp (apply flag on header and lines,
 * default codes, WHT lines generated on save and regenerated on every edit, preview on orders),
 * adapted to Indonesian rules (see docs/DESIGN.md).
 *
 * Designed to run in a User Event beforeSubmit on a record in STANDARD mode.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/error', './idwht_constants', './idwht_calc', './idwht_config'], (error, C, calc, config) => {

    const fail = (name, message) => {
        throw error.create({ name, message, notifyOff: true });
    };

    const bool = (v) => v === true || v === 'T';
    const str = (v) => (v === null || v === undefined ? '' : String(v));

    const safeGet = (rec, sublistId, fieldId, line) => {
        try {
            return rec.getSublistValue({ sublistId, fieldId, line });
        } catch (e) {
            return null;
        }
    };

    const safeSet = (rec, sublistId, fieldId, line, value) => {
        if (value === null || value === undefined || value === '') { return; }
        try {
            rec.setSublistValue({ sublistId, fieldId, line, value });
        } catch (e) {
            // Field not on this form/sublist (e.g. class not enabled): ignore.
        }
    };

    const lineCount = (rec, sublistId) => {
        try {
            return Math.max(0, rec.getLineCount({ sublistId }));
        } catch (e) {
            return 0;
        }
    };

    /** Simple deterministic string hash (djb2) used to detect WHT-relevant changes. */
    const hash = (s) => {
        let h = 5381;
        for (let i = 0; i < s.length; i++) {
            h = ((h << 5) + h + s.charCodeAt(i)) | 0; // eslint-disable-line no-bitwise
        }
        return String(h >>> 0); // eslint-disable-line no-bitwise
    };

    const summaryHash = (summary) => hash(JSON.stringify({
        tp: summary.taxPointDate,
        e: summary.entity ? summary.entity.tin : '',
        c: (summary.codes || []).map((c) => [c.codeId, c.base, c.wht, c.facility, c.posted, c.register])
    }));

    /** Parses the summary stored on a record (old or new). */
    const readSummary = (rec) => {
        const raw = rec ? rec.getValue({ fieldId: C.BODY.SUMMARY }) : '';
        if (!raw) { return null; }
        try {
            return JSON.parse(raw);
        } catch (e) {
            return null;
        }
    };

    const removeGeneratedLines = (rec, sublists) => {
        sublists.forEach((sublistId) => {
            for (let i = lineCount(rec, sublistId) - 1; i >= 0; i--) {
                if (bool(safeGet(rec, sublistId, C.COL.IS_WHT_LINE, i))) {
                    rec.removeLine({ sublistId, line: i });
                }
            }
        });
    };

    const clearLineResults = (rec, l) => {
        [C.COL.BASE, C.COL.RATE, C.COL.AMOUNT].forEach((fieldId) => {
            try {
                rec.setSublistValue({ sublistId: l.sublistId, fieldId, line: l.line, value: null });
            } catch (e) {
                // ignore
            }
        });
    };

    const collectLines = (rec, def) => {
        const lines = [];
        def.sublists.forEach((sublistId) => {
            const n = lineCount(rec, sublistId);
            for (let i = 0; i < n; i++) {
                if (sublistId === 'item' && C.SKIP_ITEM_TYPES.indexOf(str(safeGet(rec, sublistId, 'itemtype', i))) >= 0) {
                    continue;
                }
                lines.push({
                    sublistId,
                    line: i,
                    apply: bool(safeGet(rec, sublistId, C.COL.APPLY, i)),
                    codeId: str(safeGet(rec, sublistId, C.COL.CODE, i)),
                    amount: calc.toNumber(safeGet(rec, sublistId, 'amount', i)),
                    ref: str(safeGet(rec, sublistId, sublistId === 'item' ? 'item' : 'account', i)),
                    department: safeGet(rec, sublistId, 'department', i),
                    class: safeGet(rec, sublistId, 'class', i),
                    location: safeGet(rec, sublistId, 'location', i)
                });
            }
        });
        return lines;
    };

    /** Default code resolution: item/account -> transaction default -> entity default. */
    const autoApply = (rec, lines, bodyCode, entity) => {
        const pending = lines.filter((l) => !l.codeId);
        if (!pending.length) { return; }
        const itemDefaults = config.getItemDefaults(pending.filter((l) => l.sublistId === 'item').map((l) => l.ref));
        const accountDefaults = config.getAccountDefaults(pending.filter((l) => l.sublistId === 'expense').map((l) => l.ref));
        pending.forEach((l) => {
            const code = (l.sublistId === 'item' ? itemDefaults[l.ref] : accountDefaults[l.ref])
                || bodyCode || (entity ? entity.defaultCode : '');
            if (code) {
                l.codeId = code;
                l.apply = true;
                rec.setSublistValue({ sublistId: l.sublistId, fieldId: C.COL.APPLY, line: l.line, value: true });
                rec.setSublistValue({ sublistId: l.sublistId, fieldId: C.COL.CODE, line: l.line, value: code });
            }
        });
    };

    const insertLine = (rec, sublistId, values, segments, taxCode) => {
        const line = lineCount(rec, sublistId);
        rec.insertLine({ sublistId, line });
        Object.keys(values).forEach((fieldId) => {
            rec.setSublistValue({ sublistId, fieldId, line, value: values[fieldId] });
        });
        rec.setSublistValue({ sublistId, fieldId: C.COL.IS_WHT_LINE, line, value: true });
        ['department', 'class', 'location'].forEach((f) => safeSet(rec, sublistId, f, line, segments[f]));
        safeSet(rec, sublistId, 'taxcode', line, taxCode);
        return line;
    };

    const addPurchaseLines = (rec, r, setup) => {
        if (!r.type.liabilityAccount) {
            fail('IDWHT_NO_ACCOUNT', `Withholding tax type "${r.type.name}" has no payable account.`);
        }
        const memo = `${r.type.name} - ${r.code.name}${r.code.kop ? ` (${r.code.kop})` : ''}`;
        insertLine(rec, 'expense', {
            account: r.type.liabilityAccount,
            amount: -r.result.wht,
            memo,
            [C.COL.CODE]: r.code.id
        }, r.segments, setup.lineTaxCode);
        if (r.result.grossUpAmount) {
            if (!r.type.grossUpAccount) {
                fail('IDWHT_NO_ACCOUNT', `Withholding tax type "${r.type.name}" has no gross-up expense account.`);
            }
            insertLine(rec, 'expense', {
                account: r.type.grossUpAccount,
                amount: r.result.grossUpAmount,
                memo: `Gross-up ${memo}`,
                [C.COL.CODE]: r.code.id
            }, r.segments, setup.lineTaxCode);
        }
    };

    const addSalesLine = (rec, r, setup) => {
        if (!r.type.salesItem) {
            fail('IDWHT_NO_ITEM', `Withholding tax type "${r.type.name}" has no Sales WHT Item.`);
        }
        const amount = r.direction === 'SALES_COLLECTED' ? r.result.wht : -r.result.wht;
        const line = insertLine(rec, 'item', {
            item: r.type.salesItem,
            quantity: 1,
            rate: amount,
            amount,
            description: `${r.type.name} - ${r.code.name}${r.code.kop ? ` (${r.code.kop})` : ''}`,
            [C.COL.CODE]: r.code.id
        }, r.segments, setup.lineTaxCode);
        safeSet(rec, 'item', 'price', line, -1); // custom price level
    };

    const emptySummary = (recordType) => ({
        v: C.SUMMARY_VERSION, recordType, codes: [], total: 0, hash: summaryHash({ codes: [] })
    });

    const writeBody = (rec, summary, messages) => {
        rec.setValue({ fieldId: C.BODY.TOTAL, value: summary.total || 0 });
        rec.setValue({ fieldId: C.BODY.MESSAGES, value: messages.join('\n').substring(0, 3900) });
        rec.setValue({ fieldId: C.BODY.SUMMARY, value: summary.codes.length ? JSON.stringify(summary) : '' });
    };

    /**
     * Calculates withholding on a transaction and rewrites the generated lines.
     * @param {Object} p
     * @param {record.Record} p.rec       newRecord (standard mode)
     * @param {string} p.recordType       record type id (e.g. 'vendorbill')
     * @returns {Object|null} summary, or null when the record type is not handled
     */
    const process = ({ rec, recordType }) => {
        const def = C.TRANSACTIONS[recordType];
        if (!def) { return null; }
        if (bool(rec.getValue({ fieldId: C.BODY.IS_WHT_CREDIT }))) {
            return null; // settlement credit generated by the payment processor
        }

        const setup = config.getSetup(rec.getValue({ fieldId: 'subsidiary' }));
        removeGeneratedLines(rec, def.sublists);
        const lines = collectLines(rec, def);

        if (!setup || !setup.enabled || !bool(rec.getValue({ fieldId: C.BODY.APPLY }))) {
            lines.forEach((l) => clearLineResults(rec, l));
            const empty = emptySummary(recordType);
            writeBody(rec, empty, []);
            return empty;
        }

        const messages = [];
        const entityId = rec.getValue({ fieldId: 'entity' });
        const entity = entityId ? config.getEntity(entityId) : null;
        const trandateIso = config.toIso(rec.getValue({ fieldId: 'trandate' }) || new Date());
        let tpValue = rec.getValue({ fieldId: C.BODY.TAXPOINT_DATE });
        if (!tpValue) {
            tpValue = rec.getValue({ fieldId: 'trandate' }) || new Date();
            rec.setValue({ fieldId: C.BODY.TAXPOINT_DATE, value: tpValue });
        }
        const tpIso = config.toIso(tpValue);
        if (def.direction === 'PURCHASE' && tpIso > trandateIso) {
            fail('IDWHT_TAX_POINT', 'The WHT tax point date cannot be later than the transaction date. Under the Income Tax Law, withholding is due at the earliest of payment, accrual or due date.');
        }

        // Currency and Kurs Pajak (MoF rate) for reporting in Rupiah.
        const currencyId = rec.getValue({ fieldId: 'currency' });
        const currency = config.getCurrency(currencyId);
        const isIdr = currency.iso === C.IDR;
        let kurs = 1;
        let kursRef = '';
        if (!isIdr) {
            const k = config.getKurs(currencyId, tpIso);
            if (k) {
                kurs = k.rate;
                kursRef = k.kmk;
            } else if (setup.requireKurs) {
                fail('IDWHT_NO_KURS', `No Kurs Pajak (KMK rate) for ${currency.iso} on ${tpIso}. Enter it under IDWHT Kurs Pajak before saving.`);
            } else {
                kurs = calc.toNumber(rec.getValue({ fieldId: 'exchangerate' }));
                messages.push(`No Kurs Pajak for ${currency.iso} on ${tpIso}; the transaction exchange rate was used for Rupiah reporting.`);
            }
        }

        if (setup.autoApply) {
            autoApply(rec, lines, str(rec.getValue({ fieldId: C.BODY.CODE })), entity);
        }

        // Group applicable lines per code.
        const groups = {};
        lines.forEach((l) => {
            if (!l.apply) {
                clearLineResults(rec, l);
                return;
            }
            if (!l.codeId) {
                fail('IDWHT_NO_CODE', `Line ${l.line + 1} (${l.sublistId}) has Apply WHT checked but no WHT code.`);
            }
            groups[l.codeId] = groups[l.codeId] || { codeId: l.codeId, lines: [], base: 0 };
            groups[l.codeId].lines.push(l);
            groups[l.codeId].base += l.amount;
        });

        const tranTaxPoint = def.posting === 'ALWAYS' || (def.posting === 'SETUP' && setup.salesTaxPoint === 'ACCRUAL');
        const results = [];

        Object.keys(groups).forEach((codeId) => {
            const g = groups[codeId];
            let code = config.getCode(codeId);
            if (!code) { fail('IDWHT_BAD_CODE', `WHT code ${codeId} is inactive or does not exist.`); }
            let type = config.getType(code.typeId);
            if (!type) { fail('IDWHT_BAD_TYPE', `WHT code "${code.name}" has no active tax type.`); }

            const allowed = def.direction === 'PURCHASE' ? ['PURCHASE', 'BOTH'] : ['SALE', 'BOTH'];
            if (allowed.indexOf(code.availability) < 0) {
                fail('IDWHT_CODE_NOT_AVAILABLE', `WHT code "${code.name}" is not available on ${def.direction === 'PURCHASE' ? 'purchases' : 'sales'}.`);
            }
            if ((code.validFrom && tpIso < code.validFrom) || (code.validTo && tpIso > code.validTo)) {
                fail('IDWHT_CODE_NOT_EFFECTIVE', `WHT code "${code.name}" is not effective on ${tpIso}.`);
            }

            let direction = def.direction === 'PURCHASE' ? 'PURCHASE' : (type.isCollection ? 'SALES_COLLECTED' : 'SALES_WITHHELD');
            const weWithhold = direction !== 'SALES_WITHHELD';

            // Facility certificates (SKB, PP 55, treaty, DTP) only matter when we are the withholder/collector.
            const cert = weWithhold && entity ? config.findCertificate(entity.id, type.id, tpIso) : null;
            const facility = cert ? cert.facility : 'NONE';
            if (facility === 'PP55') {
                const alt = cert.altCodeId ? config.getCode(cert.altCodeId) : null;
                if (!alt) {
                    fail('IDWHT_PP55_CODE', `PP 55/2022 certificate ${cert.number} has no active replacement tax code.`);
                }
                messages.push(`${code.name} replaced by ${alt.name} (PP 55/2022 certificate ${cert.number}).`);
                code = alt;
                type = config.getType(code.typeId);
                if (!type) { fail('IDWHT_BAD_TYPE', `WHT code "${code.name}" has no active tax type.`); }
                direction = def.direction === 'PURCHASE' ? 'PURCHASE' : (type.isCollection ? 'SALES_COLLECTED' : 'SALES_WITHHELD');
            }
            let effectiveFacility = facility;
            if (facility === 'TREATY' && !(entity && entity.isForeign)) {
                messages.push(`Treaty certificate ${cert.number} ignored: counterparty is not set up as a non-resident.`);
                effectiveFacility = 'NONE';
            }

            const surchargeApplies = weWithhold && type.surcharge > 0 && !(entity && (entity.tinValid || entity.isForeign));
            const grossUp = direction === 'PURCHASE' && bool(rec.getValue({ fieldId: C.BODY.GROSSUP }));

            const result = calc.computeCode({
                base: g.base,
                isIdr,
                kurs,
                txnDecimals: currency.precision,
                method: code.method,
                rate: code.rate,
                dppPercent: code.dppPercent,
                brackets: code.brackets,
                surchargePercent: type.surcharge,
                surchargeApplies,
                facility: effectiveFacility === 'PP55' ? 'NONE' : effectiveFacility,
                facilityRate: cert ? cert.rate : 0,
                grossUp,
                rounding: setup.rounding
            });
            if (result.base < 0) {
                fail('IDWHT_NEGATIVE_BASE', `The WHT base for code "${code.name}" is negative. Down-payment deductions cannot exceed the amount subject to withholding.`);
            }
            result.facility = effectiveFacility; // keep PP55 for reporting

            if (surchargeApplies) {
                messages.push(`${entity ? entity.name : 'Counterparty'} has no valid NPWP/NIK: ${type.name} increased by ${type.surcharge}%.`);
            }
            if (!code.kop && weWithhold) {
                messages.push(`Tax code "${code.name}" has no Kode Objek Pajak (required for the withholding slip).`);
            }
            if (facility === 'SKB') { messages.push(`${type.name} exempted by SKB ${cert.number}; reported with zero tax.`); }
            if (facility === 'DTP') { messages.push(`${type.name} borne by government (DTP ${cert.number}); reported but not deducted.`); }

            // Line-level results.
            const weights = g.lines.map((l) => l.amount);
            const lineWht = calc.allocate(result.wht, weights, currency.precision);
            const lineBase = calc.allocate(result.base, weights, currency.precision);
            g.lines.forEach((l, i) => {
                rec.setSublistValue({ sublistId: l.sublistId, fieldId: C.COL.BASE, line: l.line, value: lineBase[i] });
                rec.setSublistValue({ sublistId: l.sublistId, fieldId: C.COL.RATE, line: l.line, value: result.rate });
                rec.setSublistValue({ sublistId: l.sublistId, fieldId: C.COL.AMOUNT, line: l.line, value: lineWht[i] });
            });

            const register = def.posting !== 'NEVER' && (tranTaxPoint || direction === 'SALES_COLLECTED');
            results.push({
                code, type, direction, cert, result, register,
                post: register && result.posted,
                segments: { department: g.lines[0].department, class: g.lines[0].class, location: g.lines[0].location }
            });
        });

        // Generated posting lines.
        results.filter((r) => r.post).forEach((r) => {
            if (def.direction === 'PURCHASE') {
                addPurchaseLines(rec, r, setup);
            } else {
                addSalesLine(rec, r, setup);
            }
        });

        // Default reference document.
        if (!rec.getValue({ fieldId: C.BODY.DOC_NUMBER }) && def.direction === 'PURCHASE' && rec.getValue({ fieldId: 'tranid' })) {
            rec.setValue({ fieldId: C.BODY.DOC_NUMBER, value: rec.getValue({ fieldId: 'tranid' }) });
        }

        const summary = {
            v: C.SUMMARY_VERSION,
            recordType,
            isCredit: def.isCredit,
            taxPointDate: tpIso,
            trandate: trandateIso,
            currencyId: str(currencyId),
            currencyIso: currency.iso,
            kurs,
            kursRef,
            salesTaxPoint: setup.salesTaxPoint,
            entity: entity ? {
                id: entity.id, name: entity.name, idType: entity.idType, tin: entity.tin, nitku: entity.nitku,
                country: entity.country, tinValid: entity.tinValid
            } : null,
            codes: results.map((r) => ({
                codeId: r.code.id,
                codeName: r.code.name,
                typeId: r.type.id,
                direction: r.direction,
                form: r.type.form,
                kop: r.code.kop,
                kjs: r.code.kjs,
                kap: r.type.kap,
                facility: r.result.facility,
                certId: r.cert && r.result.facility !== 'NONE' ? r.cert.id : '',
                certNumber: r.cert && r.result.facility !== 'NONE' ? r.cert.number : '',
                netBase: r.result.netBase,
                base: r.result.base,
                grossUpAmount: r.result.grossUpAmount,
                baseIdr: r.result.baseIdr,
                dppIdr: r.result.dppIdr,
                dppPercent: r.result.dppPercent,
                wht: r.result.wht,
                whtIdr: r.result.whtIdr,
                rate: r.result.rate,
                surcharge: r.result.surchargeApplied,
                grossUp: r.result.grossUp,
                posted: r.post,
                deductible: r.result.posted,
                register: r.register
            }))
        };
        summary.total = calc.round(summary.codes.filter((c) => c.posted).reduce((s, c) => s + c.wht, 0), currency.precision);
        summary.hash = summaryHash(summary);
        writeBody(rec, summary, messages);
        return summary;
    };

    return { process, readSummary, summaryHash, removeGeneratedLines };
});
