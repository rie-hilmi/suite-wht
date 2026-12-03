/**
 * idl_vat_engine.js
 * VAT (PPN / PPnBM) processing of a sales or purchase transaction before it is saved. It replaces the PointStar
 * e-Faktur workflows and the "Transaction Detail" user event:
 *  1. defaults: tax invoice date, service type, returned / down-payment order, Kode Transaksi (customer, VAT code
 *     mapping, WAPU threshold), Keterangan Tambahan;
 *  2. Rupiah values at Kurs KMK per line and in total (idl_vat_calc), down-payment flag;
 *  3. Coretax snapshot fields read by the XML searches (seller / counterparty identity, codes, references);
 *  4. Kurs KMK GL difference (JSON read by the Custom GL Lines plug-in);
 *  5. validation of what Coretax requires, when the transaction must be reported.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/error', './idl_vat_constants', './idl_vat_config', './idl_vat_calc', '../../id_wht/lib/idwht_lists', '../../id_wht/lib/idwht_tin'],
(error, C, config, calc, lists, tin) => {

    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const ZERO_TIN = '0000000000000000';

    /** Debit/credit side of VAT on each transaction type. */
    const VAT_SIDE = { invoice: 'CREDIT', cashsale: 'CREDIT', salesorder: 'CREDIT', creditmemo: 'DEBIT', vendorbill: 'DEBIT', vendorcredit: 'CREDIT' };

    const fail = (messages) => {
        throw error.create({ name: 'IDL_VAT_VALIDATION', message: `VAT / e-Faktur: ${messages.join(' ')}`, notifyOff: true });
    };

    const lineKind = (sublist, itemType) => {
        if (sublist !== 'item') { return 'ITEM'; }
        if (itemType === 'Discount' || itemType === 'Markup') { return 'DISCOUNT'; }
        if (itemType === 'Subtotal') { return 'SUBTOTAL'; }
        if (C.STRUCTURAL_ITEM_TYPES.indexOf(itemType) >= 0) { return 'OTHER'; }
        return 'ITEM';
    };

    /** Reads the lines of all VAT-relevant sublists. */
    const readLines = (rec, sublists) => {
        const lines = [];
        sublists.forEach((sublist) => {
            const n = rec.getLineCount({ sublistId: sublist });
            for (let i = 0; i < n; i++) {
                const get = (fieldId) => rec.getSublistValue({ sublistId: sublist, fieldId, line: i });
                const itemType = sublist === 'item' ? str(get('itemtype')) : '';
                const amount = calc.toNumber(get('amount'));
                lines.push({
                    sublist,
                    line: i,
                    kind: lineKind(sublist, itemType),
                    itemType,
                    item: sublist === 'item' ? str(get('item')) : '',
                    amount,
                    quantity: sublist === 'item' ? calc.toNumber(get('quantity')) : 1,
                    rate: sublist === 'item' ? calc.toNumber(get('rate')) : amount,
                    taxCode: str(get('taxcode')),
                    taxAmount: calc.toNumber(get('tax1amt')),
                    goods: str(get(C.COL.GOODS)),
                    unit: str(get(C.COL.UNIT))
                });
            }
        });
        return lines;
    };

    const optLetter = (key, line) => {
        if (key === 'GOODS') { return 'A'; }
        if (key === 'SERVICES') { return 'B'; }
        return (line.sublist !== 'item' || line.itemType === 'Service' || line.itemType === 'OthCharge') ? 'B' : 'A';
    };

    /** Default Kode Transaksi: customer -> VAT code mapping -> WAPU threshold -> 04 (DPP Nilai Lain) / 01 (full DPP). */
    const defaultTrxCode = ({ cp, setup, mappings, taxCodes, totalIdr }) => {
        const mapped = Array.from(new Set(taxCodes.map((t) => (mappings[t] ? mappings[t].trxCode : '')).filter(Boolean)));
        const categories = taxCodes.map((t) => (mappings[t] ? mappings[t].category : '')).filter(Boolean);
        const own = cp && cp.trxCode ? config.getTrxCode(cp.trxCode) : null;
        if (cp && cp.isWapu) {
            if (totalIdr > setup.wapuThreshold) {
                if (own && own.collector) { return own.id; }
                const c03 = config.getTrxCodeByCode('03');
                if (c03) { return c03.id; }
            }
        } else if (own) {
            return own.id;
        }
        if (mapped.length === 1) { return mapped[0]; }
        const full = categories.length && categories.every((c) => c === 'LUXURY');
        const fallback = config.getTrxCodeByCode(full ? '01' : '04');
        return fallback ? fallback.id : '';
    };

    /**
     * Returns (credit memo, bill credit): the Coretax document follows the returned document.
     *  - credit memo of a Dokumen Lain Keluaran (DK) -> RDK. Credit memo of a faktur keluaran: nothing is reported
     *    (Retur Faktur Pajak Keluaran is no longer valid after January 2026; the buyer records the return).
     *  - bill credit of a Dokumen Lain Masukan (DM) -> RDM; otherwise -> Retur Faktur Pajak Masukan (RPM), reported
     *    when the returned bill carries the vendor's faktur number.
     * @param {object} opts - {setRequired: default "Require Coretax Reporting" (new records), messages: string[]}
     */
    const applyReturnDefaults = (rec, opts) => {
        const B = C.BODY;
        const createdFrom = str(rec.getValue('createdfrom'));
        if (!rec.getValue(B.RETURNED_TRAN) && !rec.getValue(B.RETURNED_MANUAL) && createdFrom) {
            rec.setValue({ fieldId: B.RETURNED_TRAN, value: createdFrom });
        }
        const origin = config.getOrigin(rec.getValue(B.RETURNED_TRAN));
        const stId = (code) => { const st = config.getServiceTypeByCode(code); return st ? st.id : ''; };
        if (rec.type === 'creditmemo') {
            if (origin && origin.serviceCode !== 'DK') {
                rec.setValue({ fieldId: B.REQUIRED, value: false });
                rec.setValue({ fieldId: B.SERVICE_TYPE, value: '' });
                if (opts.messages) { opts.messages.push('Not reported to Coretax: Retur Faktur Pajak Keluaran is no longer valid; the buyer records the return.'); }
                return;
            }
            if (!rec.getValue(B.SERVICE_TYPE)) { rec.setValue({ fieldId: B.SERVICE_TYPE, value: stId('RDK') }); }
            if (opts.setRequired && origin) { rec.setValue({ fieldId: B.REQUIRED, value: !!origin.required }); }
            return;
        }
        const code = origin && origin.serviceCode === 'DM' ? 'RDM' : 'RPM';
        if (!rec.getValue(B.SERVICE_TYPE)) { rec.setValue({ fieldId: B.SERVICE_TYPE, value: stId(code) }); }
        if (opts.setRequired && origin) {
            rec.setValue({ fieldId: B.REQUIRED, value: code === 'RDM' ? !!origin.required : !!origin.fakturNumber });
        }
    };

    /**
     * Processes a transaction record (user event newRecord, standard mode).
     * @param {object} rec
     * @param {object} ctx - {isCreate, isUi}
     * @returns {{skipped?:string, messages:string[]}}
     */
    const process = (rec, ctx) => {
        const txn = C.TRANSACTIONS[rec.type];
        if (!txn) { return { skipped: 'type', messages: [] }; }
        const B = C.BODY;
        const X = C.SNAPSHOT;
        const subsidiary = str(rec.getValue('subsidiary'));
        const setup = config.getSetup(subsidiary);
        if (!setup || !setup.vatEnabled) { return { skipped: 'setup', messages: [] }; }

        const errors = [];
        const messages = [];
        const entityId = str(rec.getValue('entity'));
        const cp = config.getCounterparty(entityId);
        const trandate = rec.getValue('trandate');

        // ---- 1. defaults that do not depend on amounts
        const createdFrom = str(rec.getValue('createdfrom'));
        if (txn.isReturn) {
            applyReturnDefaults(rec, { setRequired: ctx.isCreate && !ctx.isUi, messages });
        } else if (ctx.isCreate && !ctx.isUi && txn.direction === 'OUTPUT' && !rec.getValue(B.REQUIRED)) {
            rec.setValue({ fieldId: B.REQUIRED, value: !!(setup.defaultRequired && (!cp || cp.vatRequired)) });
        }
        const required = !!rec.getValue(B.REQUIRED) && !txn.preview;
        if (!rec.getValue(B.TAXPOINT_DATE) && trandate) { rec.setValue({ fieldId: B.TAXPOINT_DATE, value: trandate }); }
        const tpIso = config.toIso(rec.getValue(B.TAXPOINT_DATE) || trandate);
        if (!rec.getValue(B.SERVICE_TYPE) && !txn.isReturn) {
            const st = txn.services.map((code) => config.getServiceTypeByCode(code)).find(Boolean);
            if (st) { rec.setValue({ fieldId: B.SERVICE_TYPE, value: st.id }); }
        }
        const serviceType = config.getServiceType(rec.getValue(B.SERVICE_TYPE));

        // ---- 2. Rupiah values at Kurs KMK
        const cur = config.getCurrency(rec.getValue('currency'));
        const base = config.getBaseCurrency(subsidiary);
        const isIdr = cur.iso === C.IDR;
        const lines = readLines(rec, txn.sublists);
        const items = config.getItems(lines.filter((l) => l.kind === 'ITEM').map((l) => l.item));
        lines.forEach((l) => { l.isDp = !!(items[l.item] && items[l.item].isDp); });
        const postedTax = lines.reduce((s, l) => s + (l.kind === 'ITEM' ? l.taxAmount : 0), 0);

        let kmk = 1;
        let kmkRef = '';
        if (!isIdr) {
            const k = config.getKurs(rec.getValue('currency'), tpIso);
            if (k) {
                kmk = k.rate;
                kmkRef = k.kmk;
            } else if (required || postedTax || setup.requireKurs) {
                fail([`No Kurs KMK for ${cur.iso} on ${tpIso}. Enter it under IDL Kurs Pajak before saving.`]);
            } else {
                messages.push(`No Kurs KMK for ${cur.iso} on ${tpIso}: Rupiah values not calculated.`);
                rec.setValue({ fieldId: B.MESSAGES, value: messages.join('\n') });
                return { messages };
            }
        }

        const mappings = config.getMappings();
        const result = calc.compute({
            lines,
            headerDiscount: -Math.abs(calc.toNumber(rec.getValue('discounttotal'))),
            mappings,
            kmk,
            vatSide: VAT_SIDE[rec.type],
            direction: txn.direction
        });
        result.messages.forEach((m) => messages.push(m));

        // ---- line fields
        const goods = config.getGoods(lines.map((l) => l.goods));
        const units = config.getUnits(lines.map((l) => l.unit));
        const byKey = {};
        result.lines.forEach((r) => { byKey[`${r.sublist}:${r.line}`] = r; });
        let missingUnit = false;
        lines.forEach((l) => {
            const set = (fieldId, value) => rec.setSublistValue({ sublistId: l.sublist, fieldId, line: l.line, value });
            const r = byKey[`${l.sublist}:${l.line}`];
            const include = !!(r && r.include);
            set(C.COL.INCLUDE, include);
            set(C.COL.IS_DP, !!l.isDp);
            const it = items[l.item] || {};
            const g = goods[l.goods] || null;
            set(C.COL.GOODS_CODE, include ? ((g && g.code) || it.goodsCode || '000000') : '');
            set(C.COL.GOODS_OPT, include ? optLetter((g && g.opt) || it.goodsOpt, l) : '');
            const unitCode = include ? (units[l.unit] || it.unitCode || '') : '';
            if (include && !unitCode) { missingUnit = true; }
            set(C.COL.UNIT_CODE, unitCode);
            const v = (k) => (include ? r[k] : '');
            set(C.COL.PRICE_IDR, v('price'));
            set(C.COL.QTY, v('quantity'));
            set(C.COL.DISCOUNT_IDR, v('discount'));
            set(C.COL.DPP_IDR, v('dpp'));
            set(C.COL.DPP_OTHER_IDR, v('otherDpp'));
            set(C.COL.VAT_RATE, v('vatRate'));
            set(C.COL.VAT_IDR, v('vat'));
            set(C.COL.PPNBM_RATE, v('ppnbmRate'));
            set(C.COL.PPNBM_IDR, v('ppnbm'));
        });

        // ---- body totals
        const T = result.totals;
        rec.setValue({ fieldId: B.KMK_RATE, value: kmk });
        rec.setValue({ fieldId: B.KMK_REF, value: kmkRef });
        rec.setValue({ fieldId: B.DPP_IDR, value: T.dpp });
        rec.setValue({ fieldId: B.DPP_OTHER_IDR, value: T.otherDpp });
        rec.setValue({ fieldId: B.VAT_IDR, value: T.vat });
        rec.setValue({ fieldId: B.PPNBM_IDR, value: T.ppnbm });
        rec.setValue({ fieldId: B.VAT_TXN, value: T.vatTxn });
        if (txn.direction === 'OUTPUT') {
            rec.setValue({ fieldId: B.DP_FLAG, value: lists.idOf(C.LIST.DP_FLAG, C.VAL.DP_FLAG[result.dpFlag]) || '' });
            rec.setValue({ fieldId: B.DP_DPP, value: T.dpDpp });
            rec.setValue({ fieldId: B.DP_VAT, value: T.dpVat });
            if (result.dpFlag !== 'NORMAL' && !rec.getValue(B.DP_ORDER) && createdFrom) {
                rec.setValue({ fieldId: B.DP_ORDER, value: createdFrom });
            }
        }

        // ---- Kode Transaksi and Keterangan Tambahan (sales)
        const isFaktur = serviceType && serviceType.code === 'FK';
        if (txn.direction === 'OUTPUT' && !rec.getValue(B.TRX_CODE)) {
            const taxCodes = Array.from(new Set(lines.filter((l) => l.kind === 'ITEM' && l.taxCode).map((l) => l.taxCode)));
            const code = defaultTrxCode({ cp, setup, mappings, taxCodes, totalIdr: calc.round2(T.dpp + T.vat + T.ppnbm) });
            if (code) { rec.setValue({ fieldId: B.TRX_CODE, value: code }); }
        }
        const trx = config.getTrxCode(rec.getValue(B.TRX_CODE));
        if (trx && trx.requiresAddInfo && !rec.getValue(B.ADDINFO) && cp && cp.addInfo) {
            rec.setValue({ fieldId: B.ADDINFO, value: cp.addInfo });
        }

        // ---- 3. snapshot for the XML searches
        const addInfo = config.getAddInfo(rec.getValue(B.ADDINFO));
        const sellerIdtku = config.getSubsidiaryBranchNitku(rec.getValue(B.BRANCH_SUB)) || setup.nitku
            || (setup.npwp ? setup.npwp + tin.HEAD_OFFICE_SUFFIX : '');
        const doc = cp ? (tin.CORETAX_DOCUMENT[cp.idType] || 'TIN') : 'TIN';
        const usesTin = doc === 'TIN';
        const branchNitku = config.getBranchNitku(rec.getValue(B.BRANCH));
        const cpTin = cp && usesTin ? cp.tin : ZERO_TIN;
        const docNumber = usesTin ? '' : (str(rec.getValue(B.BUYER_DOC_NUMBER)) || (cp ? cp.tin : ''));
        // IDTKU: branch / default NITKU for TIN holders; NIK + 000000 for National ID buyers (review K3); 000000 otherwise.
        let cpIdtku = tin.HEAD_OFFICE_SUFFIX;
        if (usesTin) {
            cpIdtku = branchNitku || (cp ? cp.nitku : '') || (cpTin ? cpTin + tin.HEAD_OFFICE_SUFFIX : '');
        } else if (cp && cp.idType === 'NIK' && /^\d{16}$/.test(docNumber)) {
            cpIdtku = docNumber + tin.HEAD_OFFICE_SUFFIX;
        }
        const refTran = txn.isReturn ? B.RETURNED_TRAN : B.REVISED_TRAN;
        const refManual = txn.isReturn ? B.RETURNED_MANUAL : B.REVISED_MANUAL;
        const snapshot = {
            [X.SELLER_TIN]: setup.npwp,
            [X.SELLER_IDTKU]: sellerIdtku,
            [X.CP_TIN]: cpTin,
            [X.CP_IDTKU]: cpIdtku,
            [X.CP_DOC]: doc,
            [X.CP_DOCNUM]: docNumber,
            [X.CP_COUNTRY]: (cp && cp.country) || 'IDN',
            [X.CP_NAME]: cp ? cp.taxName : '',
            [X.CP_ADDRESS]: cp ? cp.taxAddress : '',
            [X.CP_EMAIL]: cp ? cp.email : '',
            [X.TRX_CODE_CODE]: trx ? trx.code : '',
            [X.ADDINFO_CODE]: addInfo ? addInfo.infoCode : '',
            [X.FACILITY_CODE]: addInfo ? addInfo.facilityCode : '',
            [X.DOC_TRX_CODE]: config.getDocTrxCode(rec.getValue(B.DOC_TRX)),
            [X.DOC_TYPE_CODE]: config.getDocTypeCode(rec.getValue(B.DOC_TYPE)),
            [X.REF_NUMBER]: str(rec.getValue(refManual)) || config.getReferenceNumber(rec.getValue(refTran))
        };
        Object.keys(snapshot).forEach((fieldId) => rec.setValue({ fieldId, value: snapshot[fieldId] }));

        // ---- 4. Kurs KMK GL difference
        let gl = { diff: 0, lines: [], errors: [] };
        if (!txn.preview && result.accounts.length) {
            gl = calc.glDifference({
                accounts: result.accounts,
                kmk,
                exchangeRate: calc.toNumber(rec.getValue('exchangerate')) || 1,
                idrBaseRate: config.getIdrToBaseRate(base.iso, trandate),
                basePrecision: base.precision,
                vatSide: VAT_SIDE[rec.type],
                gainAccount: setup.gainAccount,
                lossAccount: setup.lossAccount,
                memo: `VAT at Kurs KMK ${kmk}${kmkRef ? ` (${kmkRef})` : ''}`
            });
            gl.errors.forEach((e) => errors.push(e));
            const seg = { entity: entityId, department: str(rec.getValue('department')), class: str(rec.getValue('class')), location: str(rec.getValue('location')) };
            gl.lines.forEach((l) => Object.assign(l, seg));
        }
        rec.setValue({ fieldId: B.GL_DIFF, value: gl.diff });
        rec.setValue({ fieldId: B.GL_LINES, value: gl.lines.length ? JSON.stringify(gl.lines) : '' });
        rec.setValue({ fieldId: B.IDR_BASE_RATE, value: txn.preview ? '' : config.getIdrToBaseRate(base.iso, trandate) });

        // ---- 5. validation of what Coretax requires
        if (required) {
            if (!serviceType) {
                errors.push('Select the Coretax Document Type.');
            } else if (serviceType.transactions.length && serviceType.transactions.indexOf(rec.type) < 0) {
                errors.push(`Coretax Document Type ${serviceType.name} does not apply to this transaction type.`);
            }
            if (!setup.npwp) { errors.push('Enter the NPWP of this subsidiary in the IDL Setup.'); }
            if (isFaktur) {
                if (!trx) { errors.push('Select the Kode Transaksi.'); }
                if (trx && trx.requiresAddInfo && !rec.getValue(B.ADDINFO)) { errors.push(`Kode Transaksi ${trx.code} requires Keterangan Tambahan / Cap Fasilitas.`); }
                if (trx && trx.requiresDoc && !rec.getValue(B.CUSTOM_DOC)) { errors.push(`Kode Transaksi ${trx.code} requires the Supporting Document Number.`); }
                if (!cp) {
                    errors.push('Select the customer.');
                } else if (usesTin && !(cp.tinValid && cp.tin)) {
                    errors.push(`Customer ${cp.taxName} has no valid 16-digit NPWP or NIK: ${(cp.tinErrors || []).join(' ') || 'enter it on the Indonesian Tax subtab'}.`);
                } else if (!usesTin && !docNumber) {
                    errors.push(`Enter the ${doc} number of customer ${cp.taxName} (Buyer Document Number).`);
                }
                if (missingUnit) { messages.push('Some reported lines have no Coretax unit of measure: set it on the item or the line.'); }
            }
            if (rec.getValue(B.IS_REVISION) && !rec.getValue(B.REVISED_TRAN) && !rec.getValue(B.REVISED_MANUAL)) {
                errors.push('A replacement faktur needs the transaction or faktur number it replaces.');
            }
            if (txn.isReturn && !rec.getValue(B.RETURNED_TRAN) && !rec.getValue(B.RETURNED_MANUAL)) {
                errors.push('A return needs the returned invoice or bill, or its faktur number.');
            } else if (serviceType && serviceType.code === 'RPM' && !rec.getValue(B.RETURNED_MANUAL)) {
                const origin = config.getOrigin(rec.getValue(B.RETURNED_TRAN));
                if (!origin || !origin.fakturNumber) {
                    errors.push("Retur Faktur Pajak Masukan needs the vendor's faktur number: enter it on the returned bill (Faktur Pajak Number) or in Returned Faktur Number (Manual).");
                }
            }
        }
        if (errors.length) { fail(errors); }
        rec.setValue({ fieldId: B.MESSAGES, value: messages.join('\n') });
        return { messages };
    };

    return { process, applyReturnDefaults, readLines, defaultTrxCode, VAT_SIDE };
});
