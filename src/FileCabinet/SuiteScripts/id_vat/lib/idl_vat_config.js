/**
 * idl_vat_config.js
 * Server-side loaders for the VAT module: VAT setup per subsidiary, VAT code mappings, service types,
 * Kode Transaksi and Keterangan Tambahan. Cached with N/cache (5 minutes) and memoised per execution.
 * Shared data (Kurs Pajak, currencies, base currency, list values) come from the IDWHT config module.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/search', 'N/query', 'N/cache', 'N/runtime', 'N/currency', './idl_vat_constants', '../../id_wht/lib/idwht_config',
    '../../id_wht/lib/idwht_lists', '../../id_wht/lib/idwht_tin', './idl_vat_calc'],
(search, query, cache, runtime, currency, C, shared, lists, tin, calc) => {

    const CACHE_KEYS = ['vatsetups', 'vatcodes', 'servicetypes', 'trxcodes'];
    const memo = {};
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const bool = (v) => v === true || v === 'T';

    const getCache = () => cache.getCache({ name: C.CACHE_NAME, scope: cache.Scope.PUBLIC });

    const cachedJson = (key, fn) => {
        if (memo[key] === undefined) {
            let text;
            try {
                text = getCache().get({ key, loader: () => JSON.stringify(fn()), ttl: C.CACHE_TTL });
            } catch (e) {
                text = JSON.stringify(fn());
            }
            memo[key] = JSON.parse(text);
        }
        return memo[key];
    };

    const clearCache = () => {
        try {
            const c = getCache();
            CACHE_KEYS.forEach((key) => c.remove({ key }));
        } catch (e) { /* cache unavailable */ }
        Object.keys(memo).forEach((k) => delete memo[k]);
        shared.clearCache();
    };

    const searchAll = (type, filters, columns) => {
        const out = [];
        const paged = search.create({ type, filters, columns }).runPaged({ pageSize: 1000 });
        paged.pageRanges.forEach((range) => {
            paged.fetch({ index: range.index }).data.forEach((r) => out.push(r));
        });
        return out;
    };

    /** True when the account uses subsidiaries (OneWorld). */
    const isOneWorld = () => {
        if (memo.oneWorld === undefined) {
            memo.oneWorld = runtime.isFeatureInEffect({ feature: 'SUBSIDIARIES' });
        }
        return memo.oneWorld;
    };

    // ------------------------------------------------------------------ setup
    const loadSetups = () => {
        const S = C.SETUP;
        return searchAll(C.RECORD.SETUP, [['isinactive', 'is', 'F']], [S.SUBSIDIARY, S.NPWP, S.NITKU, S.REQUIRE_KURS,
            S.VAT_ENABLED, S.VAT_DEFAULT_REQUIRED, S.WAPU_THRESHOLD, S.XML_FOLDER, S.XML_SENDER, S.XML_MAX_PER_FILE,
            S.KMK_GAIN_ACCOUNT, S.KMK_LOSS_ACCOUNT]).map((r) => ({
            id: r.id,
            subsidiary: str(r.getValue(S.SUBSIDIARY)),
            npwp: tin.digitsOnly(r.getValue(S.NPWP)),
            nitku: tin.digitsOnly(r.getValue(S.NITKU)),
            requireKurs: bool(r.getValue(S.REQUIRE_KURS)),
            vatEnabled: bool(r.getValue(S.VAT_ENABLED)),
            defaultRequired: bool(r.getValue(S.VAT_DEFAULT_REQUIRED)),
            wapuThreshold: str(r.getValue(S.WAPU_THRESHOLD)) === '' ? 10000000 : calc.toNumber(r.getValue(S.WAPU_THRESHOLD)),
            xmlFolder: str(r.getValue(S.XML_FOLDER)),
            xmlSender: str(r.getValue(S.XML_SENDER)),
            xmlMaxPerFile: calc.toNumber(r.getValue(S.XML_MAX_PER_FILE)),
            gainAccount: str(r.getValue(S.KMK_GAIN_ACCOUNT)),
            lossAccount: str(r.getValue(S.KMK_LOSS_ACCOUNT))
        }));
    };

    const getSetups = () => cachedJson('vatsetups', loadSetups);

    /** VAT setup of a subsidiary. Without OneWorld the account has a single setup record. */
    const getSetup = (subsidiaryId) => {
        const all = getSetups();
        if (!isOneWorld()) { return all[0] || null; }
        return all.find((s) => s.subsidiary === str(subsidiaryId)) || null;
    };

    // ------------------------------------------------------------------ VAT code mappings
    const loadMappings = () => {
        const V = C.VAT_CODE;
        const map = {};
        searchAll(C.RECORD.VAT_CODE, [['isinactive', 'is', 'F']], [V.TAX_CODE, V.CATEGORY, V.VAT_RATE, V.DPP_NUMERATOR,
            V.DPP_DENOMINATOR, V.PPNBM_RATE, V.VAT_ACCOUNT, V.INPUT_VAT_ACCOUNT, V.TRX_CODE]).forEach((r) => {
            const rate = str(r.getValue(V.VAT_RATE));
            map[str(r.getValue(V.TAX_CODE))] = {
                id: r.id,
                category: lists.keyOf(C.LIST.VAT_CATEGORY, r.getValue(V.CATEGORY), C.VAL.VAT_CATEGORY) || 'STANDARD',
                vatRate: rate === '' ? '' : calc.toNumber(rate),
                dppNumerator: calc.toNumber(r.getValue(V.DPP_NUMERATOR)),
                dppDenominator: calc.toNumber(r.getValue(V.DPP_DENOMINATOR)),
                ppnbmRate: calc.toNumber(r.getValue(V.PPNBM_RATE)),
                vatAccount: str(r.getValue(V.VAT_ACCOUNT)),
                inputVatAccount: str(r.getValue(V.INPUT_VAT_ACCOUNT)),
                trxCode: str(r.getValue(V.TRX_CODE))
            };
        });
        return map;
    };

    const getMappings = () => cachedJson('vatcodes', loadMappings);

    // ------------------------------------------------------------------ service types
    const loadServiceTypes = () => {
        const T = C.SERVICE_TYPE;
        return searchAll(C.RECORD.SERVICE_TYPE, [['isinactive', 'is', 'F']], ['name', T.CODE, T.DIRECTION, T.TRANSACTIONS, T.SEARCH,
            T.SORT, T.ROOT_NODE, T.LIST_NODE, T.DOC_NODE, T.ITEM_LIST_NODE, T.ITEM_NODE, T.HEADER_SEQUENCE, T.ITEM_SEQUENCE,
            T.ROOT_ATTRIBUTES, T.TIN_IN_ROOT, T.GROUP_LABEL]).map((r) => ({
            id: r.id,
            name: str(r.getValue('name')),
            code: str(r.getValue(T.CODE)).trim().toUpperCase(),
            output: bool(r.getValue(T.DIRECTION)),
            transactions: str(r.getValue(T.TRANSACTIONS)).toLowerCase().split(/[\s,;]+/).filter(Boolean),
            search: str(r.getValue(T.SEARCH)).trim(),
            sort: calc.toNumber(r.getValue(T.SORT)),
            rootNode: str(r.getValue(T.ROOT_NODE)).trim(),
            listNode: str(r.getValue(T.LIST_NODE)).trim(),
            docNode: str(r.getValue(T.DOC_NODE)).trim(),
            itemListNode: str(r.getValue(T.ITEM_LIST_NODE)).trim(),
            itemNode: str(r.getValue(T.ITEM_NODE)).trim(),
            headSequence: str(r.getValue(T.HEADER_SEQUENCE)),
            itemSequence: str(r.getValue(T.ITEM_SEQUENCE)),
            rootAttributes: str(r.getValue(T.ROOT_ATTRIBUTES)),
            tinInRoot: bool(r.getValue(T.TIN_IN_ROOT)),
            groupLabel: str(r.getValue(T.GROUP_LABEL)).trim()
        })).sort((a, b) => a.sort - b.sort);
    };

    const getServiceTypes = () => cachedJson('servicetypes', loadServiceTypes);
    const getServiceType = (id) => getServiceTypes().find((s) => s.id === str(id)) || null;
    const getServiceTypeByCode = (code) => getServiceTypes().find((s) => s.code === str(code).toUpperCase()) || null;

    // ------------------------------------------------------------------ Kode Transaksi
    const loadTrxCodes = () => {
        const T = C.TRX_CODE;
        return searchAll(C.RECORD.TRX_CODE, [['isinactive', 'is', 'F']], [T.CODE, T.REQUIRES_DOC, T.REQUIRES_ADDINFO, T.COLLECTOR])
            .map((r) => ({
                id: r.id,
                code: str(r.getValue(T.CODE)).trim(),
                requiresDoc: bool(r.getValue(T.REQUIRES_DOC)),
                requiresAddInfo: bool(r.getValue(T.REQUIRES_ADDINFO)),
                collector: bool(r.getValue(T.COLLECTOR))
            }));
    };

    const getTrxCodes = () => cachedJson('trxcodes', loadTrxCodes);
    const getTrxCode = (id) => getTrxCodes().find((t) => t.id === str(id)) || null;
    const getTrxCodeByCode = (code) => getTrxCodes().find((t) => t.code === str(code)) || null;

    // ------------------------------------------------------------------ per-record lookups (memoised)
    const sel = (v) => (Array.isArray(v) ? (v[0] ? v[0].value : '') : str(v));

    /** Codes of a Keterangan Tambahan record. */
    const getAddInfo = (id) => {
        if (!id) { return null; }
        const key = `addinfo:${id}`;
        if (memo[key] === undefined) {
            const A = C.ADDINFO;
            const v = search.lookupFields({ type: C.RECORD.ADDINFO, id, columns: [A.ADDINFO_CODE, A.FACILITY_CODE, A.CODE] });
            memo[key] = { infoCode: str(v[A.ADDINFO_CODE]) || str(v[A.CODE]), facilityCode: str(v[A.FACILITY_CODE]) };
        }
        return memo[key];
    };

    const codeOf = (type, field, id) => {
        if (!id) { return ''; }
        const key = `${type}:${id}`;
        if (memo[key] === undefined) {
            memo[key] = str(search.lookupFields({ type, id, columns: [field] })[field]).trim();
        }
        return memo[key];
    };
    const getDocTrxCode = (id) => codeOf(C.RECORD.DOC_TRX, C.DOC_TRX.CODE, id);
    const getDocTypeCode = (id) => codeOf(C.RECORD.DOC_TYPE, C.DOC_TYPE.CODE, id);
    const getSubsidiaryBranchNitku = (id) => tin.digitsOnly(codeOf(C.RECORD.BRANCH_SUB, C.BRANCH_SUB.NITKU, id));

    /** Coretax fields of a customer or vendor. */
    const getCounterparty = (entityId) => {
        if (!entityId) { return null; }
        const key = `cp:${entityId}`;
        if (memo[key]) { return memo[key]; }
        const E = C.ENTITY;
        const v = search.lookupFields({
            type: search.Type.ENTITY,
            id: entityId,
            columns: ['entityid', 'altname', 'email', 'billaddress', E.TAX_NAME, E.TAX_ADDRESS, E.VAT_REQUIRED, E.IS_WAPU, E.TRX_CODE, E.ADDINFO]
        });
        const base = shared.getEntity(entityId) || {};
        memo[key] = Object.assign({}, base, {
            taxName: str(v[E.TAX_NAME]) || str(v.altname) || str(v.entityid),
            taxAddress: str(v[E.TAX_ADDRESS]) || str(v.billaddress),
            email: str(v.email),
            vatRequired: v[E.VAT_REQUIRED] === undefined ? true : bool(v[E.VAT_REQUIRED]),
            isWapu: bool(v[E.IS_WAPU]),
            trxCode: sel(v[E.TRX_CODE]),
            addInfo: sel(v[E.ADDINFO])
        });
        return memo[key];
    };

    /** Item attributes: down payment flag and Coretax goods / unit codes. One SuiteQL per 500 items. */
    const getItems = (itemIds) => {
        const unique = Array.from(new Set(itemIds.filter(Boolean).map(String)));
        const out = {};
        for (let i = 0; i < unique.length; i += 500) {
            const chunk = unique.slice(i, i + 500);
            const sql = `SELECT i.id, i.${C.ITEM.IS_DP} AS isdp, g.${C.GOODS.CODE} AS goodscode, g.${C.GOODS.OPTION} AS goodsopt, `
                + `u.${C.UNIT.CODE} AS unitcode FROM item i `
                + `LEFT JOIN ${C.RECORD.GOODS} g ON g.id = i.${C.ITEM.GOODS} `
                + `LEFT JOIN ${C.RECORD.UNIT} u ON u.id = i.${C.ITEM.UNIT} `
                + `WHERE i.id IN (${chunk.map(() => '?').join(',')})`;
            query.runSuiteQL({ query: sql, params: chunk }).asMappedResults().forEach((r) => {
                out[String(r.id)] = {
                    isDp: r.isdp === 'T' || r.isdp === true,
                    goodsCode: str(r.goodscode),
                    goodsOpt: lists.keyOf(C.LIST.GOODS_OPT, r.goodsopt, C.VAL.GOODS_OPT) || '',
                    unitCode: str(r.unitcode)
                };
            });
        }
        return out;
    };

    /** Goods / unit records selected on lines (overrides). */
    const getGoods = (ids) => {
        const unique = Array.from(new Set(ids.filter(Boolean).map(String)));
        const out = {};
        if (!unique.length) { return out; }
        const sql = `SELECT id, ${C.GOODS.CODE} AS code, ${C.GOODS.OPTION} AS opt FROM ${C.RECORD.GOODS} WHERE id IN (${unique.map(() => '?').join(',')})`;
        query.runSuiteQL({ query: sql, params: unique }).asMappedResults().forEach((r) => {
            out[String(r.id)] = { code: str(r.code), opt: lists.keyOf(C.LIST.GOODS_OPT, r.opt, C.VAL.GOODS_OPT) || '' };
        });
        return out;
    };

    const getUnits = (ids) => {
        const unique = Array.from(new Set(ids.filter(Boolean).map(String)));
        const out = {};
        if (!unique.length) { return out; }
        const sql = `SELECT id, ${C.UNIT.CODE} AS code FROM ${C.RECORD.UNIT} WHERE id IN (${unique.map(() => '?').join(',')})`;
        query.runSuiteQL({ query: sql, params: unique }).asMappedResults().forEach((r) => { out[String(r.id)] = str(r.code); });
        return out;
    };

    /** Coretax data of a returned invoice / bill: {serviceCode, required, fakturNumber}. */
    const getOrigin = (tranId) => {
        if (!tranId) { return null; }
        const key = `origin:${tranId}`;
        if (memo[key] === undefined) {
            const B = C.BODY;
            const v = search.lookupFields({ type: search.Type.TRANSACTION, id: tranId, columns: [B.SERVICE_TYPE, B.REQUIRED, B.FAKTUR_NUMBER] });
            const st = getServiceType(sel(v[B.SERVICE_TYPE]));
            memo[key] = { serviceCode: st ? st.code : '', required: bool(v[B.REQUIRED]), fakturNumber: str(v[B.FAKTUR_NUMBER]).trim() };
        }
        return memo[key];
    };

    /** Faktur number (or document number) of a referenced transaction. */
    const getReferenceNumber = (tranId) => {
        if (!tranId) { return ''; }
        const v = search.lookupFields({ type: search.Type.TRANSACTION, id: tranId, columns: ['tranid', C.BODY.FAKTUR_NUMBER] });
        return str(v[C.BODY.FAKTUR_NUMBER]) || str(v.tranid);
    };

    /** NetSuite exchange rate from IDR to the base currency on a date (1 when the base currency is IDR). */
    const getIdrToBaseRate = (baseIso, date) => {
        if (!baseIso || baseIso === C.IDR) { return 1; }
        const key = `idrbase:${baseIso}:${shared.toIso(date)}`;
        if (memo[key] === undefined) {
            memo[key] = currency.exchangeRate({ source: C.IDR, target: baseIso, date });
        }
        return memo[key];
    };

    return {
        clearCache, isOneWorld, getSetups, getSetup, getMappings, getServiceTypes, getServiceType, getServiceTypeByCode,
        getTrxCodes, getTrxCode, getTrxCodeByCode, getAddInfo, getDocTrxCode, getDocTypeCode, getSubsidiaryBranchNitku,
        getCounterparty, getItems, getGoods, getUnits, getOrigin, getReferenceNumber, getIdrToBaseRate,
        // shared
        toIso: shared.toIso, getKurs: shared.getKurs, getCurrency: shared.getCurrency, getBaseCurrency: shared.getBaseCurrency,
        getBranchNitku: shared.getBranchNitku
    };
});
