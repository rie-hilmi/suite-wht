/**
 * idwht_engine.js
 * Transaction engine: reads eligible lines, resolves WHT codes and facilities, computes the tax per code,
 * writes line-level results, (re)generates the WHT posting lines and stores a JSON summary on the transaction.
 *
 * Behaviour follows the standard NetSuite Withholding Tax SuiteApp (WHT lines generated on save and regenerated
 * on every edit, accrual or payment tax point, preview on orders) with these changes (see docs/DESIGN.md):
 *  - WHT is entered per line only: WHT Tax Type -> WHT Tax Code -> WHT Rate. There is no Apply checkbox and no
 *    header-level code: a line is subject to WHT exactly when it has a WHT Tax Code.
 *  - The rate defaults from the code and can be overridden per line (nominal rate before surcharge).
 *  - Indonesian rules (base excl. VAT, surcharge without NPWP, facilities, Kurs Pajak, configurable rounding).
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
        c: (summary.codes || []).map((c) => {
            const row = [c.codeId, c.base, c.wht, c.facility, c.posted, c.register];
            // Per-line counterparty (expense reports): counterparty identity and tax point are part of each code.
            // Only appended when present so hashes of existing summaries stay unchanged.
            if (c.entity || c.taxPointDate) { row.push(c.entity ? c.entity.tin : '', c.taxPointDate || ''); }
            return row;
        })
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

    const REF_FIELD = { item: 'item', expense: 'account' };

    const collectLines = (rec, def) => {
        const lines = [];
        def.sublists.forEach((sublistId) => {
            const n = lineCount(rec, sublistId);
            for (let i = 0; i < n; i++) {
                if (sublistId === 'item' && C.SKIP_ITEM_TYPES.indexOf(str(safeGet(rec, sublistId, 'itemtype', i))) >= 0) {
                    continue;
                }
                const l = {
                    sublistId,
                    line: i,
                    typeId: str(safeGet(rec, sublistId, C.COL.TYPE, i)),
                    codeId: str(safeGet(rec, sublistId, C.COL.CODE, i)),
                    rateRaw: safeGet(rec, sublistId, C.COL.RATE, i),
                    amount: calc.toNumber(safeGet(rec, sublistId, 'amount', i)),
                    ref: str(safeGet(rec, sublistId, def.lineCounterparty ? 'category' : REF_FIELD[sublistId], i)),
                    department: safeGet(rec, sublistId, 'department', i),
                    class: safeGet(rec, sublistId, 'class', i),
                    location: safeGet(rec, sublistId, 'location', i)
                };
                if (def.lineCounterparty) {
                    l.counterparty = str(safeGet(rec, sublistId, C.COL.COUNTERPARTY, i));
                    l.expenseDate = safeGet(rec, sublistId, 'expensedate', i);
                    l.refNumber = str(safeGet(rec, sublistId, 'refnumber', i));
                }
                lines.push(l);
            }
        });
        return lines;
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

    /**
     * Expense report posting. Expense report lines take an expense category (the account comes from the
     * category), so each tax type names the category whose account is the payable account.
     *   WHT line      : category = type.expenseCategory, amount = -wht  -> Cr Utang PPh, reimbursement reduced
     *   Gross-up line : category = type.grossUpExpenseCategory, +gross-up -> Dr expense, reimbursement restored
     */
    const addExpenseReportLines = (rec, r, setup, currencyId) => {
        if (!r.type.expenseCategory) {
            fail('IDWHT_NO_CATEGORY', `Withholding tax type "${r.type.name}" has no Expense Category for Expense Reports.`);
        }
        const memo = `${r.type.name} - ${r.code.name}${r.code.kop ? ` (${r.code.kop})` : ''} - ${r.entity ? r.entity.name : ''}`;
        const add = (category, amount, text) => {
            const sublistId = 'expense';
            const line = lineCount(rec, sublistId);
            rec.insertLine({ sublistId, line });
            rec.setSublistValue({ sublistId, fieldId: 'expensedate', line, value: config.fromIso(r.taxPointDate) });
            rec.setSublistValue({ sublistId, fieldId: 'category', line, value: category });
            safeSet(rec, sublistId, 'currency', line, currencyId);
            safeSet(rec, sublistId, 'exchangerate', line, 1);
            safeSet(rec, sublistId, 'foreignamount', line, amount);
            rec.setSublistValue({ sublistId, fieldId: 'amount', line, value: amount });
            safeSet(rec, sublistId, 'memo', line, text.substring(0, 999));
            rec.setSublistValue({ sublistId, fieldId: C.COL.IS_WHT_LINE, line, value: true });
            safeSet(rec, sublistId, C.COL.CODE, line, r.code.id);
            safeSet(rec, sublistId, C.COL.COUNTERPARTY, line, r.entity ? r.entity.id : '');
            ['department', 'class', 'location'].forEach((f) => safeSet(rec, sublistId, f, line, r.segments[f]));
            safeSet(rec, sublistId, 'taxcode', line, setup.lineTaxCode);
        };
        add(r.type.expenseCategory, -r.result.wht, memo);
        if (r.result.grossUpAmount) {
            if (!r.type.grossUpExpenseCategory) {
                fail('IDWHT_NO_CATEGORY', `Withholding tax type "${r.type.name}" has no Gross-Up Expense Category for Expense Reports.`);
            }
            add(r.type.grossUpExpenseCategory, r.result.grossUpAmount, `Gross-up ${memo}`);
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

    const entitySnapshot = (entity) => (entity ? {
        id: entity.id, name: entity.name, idType: entity.idType, tin: entity.tin, nitku: entity.nitku,
        country: entity.country, tinValid: entity.tinValid
    } : null);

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

        // Expense reports: WHT can only be entered on lines with a Vendor (also enforced for imports and
        // web services, where the client script does not run).
        if (def.lineCounterparty) {
            lines.forEach((l) => {
                if ((l.typeId || l.codeId) && !l.counterparty) {
                    fail('IDWHT_NO_COUNTERPARTY', `Expense line ${l.line + 1}: withholding tax can only be entered on lines with a Vendor (the vendor that earned the income). Select the Vendor or clear WHT Tax Type and WHT Tax Code.`);
                }
            });
        }
        lines.forEach((l) => {
            if (l.typeId && !l.codeId) {
                fail('IDWHT_NO_CODE', `Line ${l.line + 1} (${l.sublistId}) has a WHT Tax Type but no WHT Tax Code. Select the code or clear the type.`);
            }
        });

        if (!setup || !setup.enabled || !lines.some((l) => l.codeId)) {
            lines.forEach((l) => clearLineResults(rec, l));
            const empty = emptySummary(recordType);
            writeBody(rec, empty, []);
            return empty;
        }

        const messages = [];
        const lineMode = !!def.lineCounterparty;
        // Accrual: WHT posted and registered on this transaction. Payment: calculated here, posted when paid.
        const taxPointSetting = def.direction === 'PURCHASE' ? setup.purchaseTaxPoint : setup.salesTaxPoint;
        const tranTaxPoint = def.posting === 'ALWAYS' || (def.posting === 'SETUP' && taxPointSetting !== 'PAYMENT');
        const trandateIso = config.toIso(rec.getValue({ fieldId: 'trandate' }) || new Date());

        // Counterparty and tax point. Standard transactions: header entity and header tax point date.
        // Expense reports: the vendor and expense date of each line (the employee only paid on our behalf).
        let bodyEntity = null;
        let bodyTpIso = trandateIso;
        if (!lineMode) {
            const entityId = rec.getValue({ fieldId: 'entity' });
            bodyEntity = entityId ? config.getEntity(entityId) : null;
            // Counterparty branch (NITKU per place of business) selected on the transaction overrides the default.
            const branchNitku = bodyEntity && !bodyEntity.isForeign ? config.getBranchNitku(rec.getValue({ fieldId: C.IDL_BODY.BRANCH })) : '';
            if (branchNitku) {
                if (branchNitku.length !== 22 || branchNitku.substring(0, 16) !== bodyEntity.tin) {
                    fail('IDWHT_BRANCH', `The NITKU ${branchNitku} of the selected counterparty branch must be 22 digits and start with the counterparty NPWP/NIK ${bodyEntity.tin}.`);
                }
                bodyEntity = Object.assign({}, bodyEntity, { nitku: branchNitku });
            }
            let tpValue = rec.getValue({ fieldId: C.BODY.TAXPOINT_DATE });
            if (!tpValue) {
                tpValue = rec.getValue({ fieldId: 'trandate' }) || new Date();
                rec.setValue({ fieldId: C.BODY.TAXPOINT_DATE, value: tpValue });
            }
            bodyTpIso = config.toIso(tpValue);
            if (def.direction === 'PURCHASE' && tranTaxPoint && bodyTpIso > trandateIso) {
                fail('IDWHT_TAX_POINT', 'The WHT tax point date cannot be later than the transaction date. Under the Income Tax Law, withholding is due at the earliest of payment, accrual or due date.');
            }
        }

        // Currency and Kurs Pajak (MoF rate) for reporting in Rupiah, per tax point date.
        const currencyId = rec.getValue({ fieldId: def.currencyField || 'currency' });
        const currency = config.getCurrency(currencyId);
        const isIdr = currency.iso === C.IDR;
        const baseCurrency = isIdr ? { iso: C.IDR } : config.getBaseCurrency(rec.getValue({ fieldId: 'subsidiary' }));
        const kursByDate = {};
        const kursFor = (tpIso) => {
            if (isIdr) { return { kurs: 1, kursRef: '' }; }
            if (kursByDate[tpIso]) { return kursByDate[tpIso]; }
            const k = config.getKurs(currencyId, tpIso);
            let out;
            if (k) {
                out = { kurs: k.rate, kursRef: k.kmk };
            } else if (setup.requireKurs || baseCurrency.iso !== C.IDR) {
                // The transaction exchange rate converts to the subsidiary's base currency. It can only stand in for
                // the KMK rate when the base currency is IDR (a USD book would otherwise report Rupiah = USD).
                fail('IDWHT_NO_KURS', `No Kurs Pajak (KMK rate) for ${currency.iso} on ${tpIso}. Enter it under IDL Kurs Pajak before saving.`
                    + (baseCurrency.iso !== C.IDR ? ` A KMK rate is always required because the subsidiary's base currency is ${baseCurrency.iso}.` : ''));
            } else {
                out = { kurs: calc.toNumber(rec.getValue({ fieldId: 'exchangerate' })), kursRef: '' };
                if (!(out.kurs > 0)) {
                    fail('IDWHT_NO_KURS', `No Kurs Pajak (KMK rate) for ${currency.iso} on ${tpIso} and no transaction exchange rate to fall back on.`);
                }
                messages.push(`No Kurs Pajak for ${currency.iso} on ${tpIso}; the transaction exchange rate was used for Rupiah reporting.`);
            }
            kursByDate[tpIso] = out;
            return out;
        };

        // Group WHT lines per code and rate (and, for expense reports, per counterparty and expense date).
        const groups = {};
        const groupOrder = [];
        lines.forEach((l) => {
            if (!l.codeId) {
                clearLineResults(rec, l);
                return;
            }
            const lineCode = config.getCode(l.codeId);
            if (!lineCode) { fail('IDWHT_BAD_CODE', `Line ${l.line + 1}: WHT code ${l.codeId} is inactive or does not exist.`); }
            if (l.typeId && l.typeId !== lineCode.typeId) {
                fail('IDWHT_TYPE_MISMATCH', `Line ${l.line + 1} (${l.sublistId}): WHT Tax Code "${lineCode.name}" does not belong to the selected WHT Tax Type.`);
            }
            if (!l.typeId) {
                l.typeId = lineCode.typeId;
                safeSet(rec, l.sublistId, C.COL.TYPE, l.line, l.typeId);
            }
            // Rate: defaults from the code, user override wins (blank = default). Progressive codes use brackets.
            const progressive = lineCode.method === calc.METHOD.PROGRESSIVE;
            const blankRate = l.rateRaw === null || l.rateRaw === undefined || l.rateRaw === '';
            let rate = null;
            if (!progressive) {
                rate = blankRate ? lineCode.rate : calc.toNumber(l.rateRaw);
                if (rate < 0 || rate >= 100) {
                    fail('IDWHT_BAD_RATE', `Line ${l.line + 1} (${l.sublistId}): WHT Rate must be between 0 and 100.`);
                }
                if (blankRate) { safeSet(rec, l.sublistId, C.COL.RATE, l.line, rate); }
            }
            let entity = bodyEntity;
            let tpIso = bodyTpIso;
            if (lineMode) {
                entity = config.getEntity(l.counterparty);
                tpIso = config.toIso(l.expenseDate || rec.getValue({ fieldId: 'trandate' }) || new Date());
            }
            const key = `${l.codeId}|${rate === null ? '' : rate}${lineMode ? `|${l.counterparty}|${tpIso}` : ''}`;
            if (!groups[key]) {
                groups[key] = {
                    codeId: l.codeId, rate, rateOverridden: rate !== null && rate !== lineCode.rate, entity, tpIso, lines: [], base: 0, refs: []
                };
                groupOrder.push(key);
            }
            const g = groups[key];
            g.lines.push(l);
            g.base += l.amount;
            if (l.refNumber && g.refs.indexOf(l.refNumber) < 0) { g.refs.push(l.refNumber); }
        });

        const results = [];

        groupOrder.forEach((key) => {
            const g = groups[key];
            const codeId = g.codeId;
            const entity = g.entity;
            const tpIso = g.tpIso;
            const { kurs, kursRef } = kursFor(tpIso);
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
            let rate = g.rate === null ? code.rate : g.rate;
            if (facility === 'PP55') {
                const alt = cert.altCodeId ? config.getCode(cert.altCodeId) : null;
                if (!alt) {
                    fail('IDWHT_PP55_CODE', `PP 55/2022 certificate ${cert.number} has no active replacement tax code.`);
                }
                messages.push(`${code.name} replaced by ${alt.name} (PP 55/2022 certificate ${cert.number})${g.rateOverridden ? '; the rate entered on the line was replaced by the code rate' : ''}.`);
                code = alt;
                rate = code.rate;
                type = config.getType(code.typeId);
                if (!type) { fail('IDWHT_BAD_TYPE', `WHT code "${code.name}" has no active tax type.`); }
                direction = def.direction === 'PURCHASE' ? 'PURCHASE' : (type.isCollection ? 'SALES_COLLECTED' : 'SALES_WITHHELD');
            }
            let effectiveFacility = facility;
            if (facility === 'TREATY' && !(entity && entity.isForeign)) {
                messages.push(`Treaty certificate ${cert.number} ignored: counterparty is not set up as a non-resident.`);
                effectiveFacility = 'NONE';
            } else if (facility === 'TREATY' && g.rateOverridden) {
                messages.push(`${code.name}: treaty rate of certificate ${cert.number} applied instead of the rate entered on the line.`);
            }
            if (g.rateOverridden && facility !== 'PP55' && effectiveFacility !== 'TREATY') {
                messages.push(`${code.name}: rate ${rate}% entered on the line instead of the code rate ${code.rate}%.`);
            }

            const surchargeApplies = weWithhold && type.surcharge > 0 && !(entity && (entity.tinValid || entity.isForeign));
            const grossUp = direction === 'PURCHASE'
                && (bool(rec.getValue({ fieldId: C.BODY.GROSSUP })) || (lineMode && !!(entity && entity.grossUp)));

            const result = calc.computeCode({
                base: g.base,
                isIdr,
                kurs,
                txnDecimals: currency.precision,
                method: code.method,
                rate,
                dppPercent: code.dppPercent,
                brackets: code.brackets,
                surchargePercent: type.surcharge,
                surchargeApplies,
                facility: effectiveFacility === 'PP55' ? 'NONE' : effectiveFacility,
                facilityRate: cert ? cert.rate : 0,
                grossUp,
                rounding: setup.rounding,
                roundingPrecision: setup.roundingPrecision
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
                rec.setSublistValue({ sublistId: l.sublistId, fieldId: C.COL.AMOUNT, line: l.line, value: lineWht[i] });
            });

            const register = def.posting !== 'NEVER' && (tranTaxPoint || direction === 'SALES_COLLECTED');
            results.push({
                code, type, direction, cert, result, register, entity, kurs, kursRef,
                rateOverridden: g.rateOverridden && facility !== 'PP55' && effectiveFacility !== 'TREATY',
                taxPointDate: tpIso,
                docNumber: g.refs.join(', ').substring(0, 100),
                post: register && result.posted,
                segments: { department: g.lines[0].department, class: g.lines[0].class, location: g.lines[0].location }
            });
        });

        // Generated posting lines.
        results.filter((r) => r.post).forEach((r) => {
            if (lineMode) {
                addExpenseReportLines(rec, r, setup, currencyId);
            } else if (def.direction === 'PURCHASE') {
                addPurchaseLines(rec, r, setup);
            } else {
                addSalesLine(rec, r, setup);
            }
        });

        // Default reference document.
        if (!lineMode && !rec.getValue({ fieldId: C.BODY.DOC_NUMBER }) && def.direction === 'PURCHASE' && rec.getValue({ fieldId: 'tranid' })) {
            rec.setValue({ fieldId: C.BODY.DOC_NUMBER, value: rec.getValue({ fieldId: 'tranid' }) });
        }

        const summary = {
            v: C.SUMMARY_VERSION,
            recordType,
            isCredit: def.isCredit,
            taxPointDate: bodyTpIso,
            trandate: trandateIso,
            currencyId: str(currencyId),
            currencyIso: currency.iso,
            kurs: lineMode ? null : kursFor(bodyTpIso).kurs,
            kursRef: lineMode ? '' : kursFor(bodyTpIso).kursRef,
            salesTaxPoint: setup.salesTaxPoint,
            purchaseTaxPoint: setup.purchaseTaxPoint,
            // Effective tax point of this transaction: ACCRUAL (posted here) or PAYMENT (posted when paid).
            taxPoint: tranTaxPoint ? 'ACCRUAL' : 'PAYMENT',
            lineCounterparty: lineMode,
            entity: lineMode ? null : entitySnapshot(bodyEntity),
            codes: results.map((r) => Object.assign({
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
                nominalRate: r.result.nominalRate,
                rateOverridden: !!r.rateOverridden,
                surcharge: r.result.surchargeApplied,
                grossUp: r.result.grossUp,
                posted: r.post,
                deductible: r.result.posted,
                register: r.register
            }, lineMode ? {
                // Per-code counterparty, tax point and reference document (expense reports).
                entity: entitySnapshot(r.entity),
                taxPointDate: r.taxPointDate,
                kurs: r.kurs,
                kursRef: r.kursRef,
                docNumber: r.docNumber,
                docDate: r.taxPointDate
            } : {}))
        };
        summary.total = calc.round(summary.codes.filter((c) => c.posted).reduce((s, c) => s + c.wht, 0), currency.precision);
        summary.hash = summaryHash(summary);
        writeBody(rec, summary, messages);
        return summary;
    };

    return { process, readSummary, summaryHash, removeGeneratedLines };
});
