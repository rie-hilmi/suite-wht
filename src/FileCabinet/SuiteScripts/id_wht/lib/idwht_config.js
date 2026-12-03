/**
 * idwht_config.js
 * Server-side loaders for IDWHT configuration (setup, tax types, tax codes, certificates, Kurs Pajak,
 * currencies, entity tax identity and item/account default codes).
 * Static configuration is cached with N/cache (PUBLIC scope, 5 minutes) and memoised per execution.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/search', 'N/query', 'N/cache', 'N/format', './idwht_constants', './idwht_lists', './idwht_calc', './idwht_tin'],
    (search, query, cache, format, C, lists, calc, tin) => {

        const CACHE_KEYS = ['lists', 'setups', 'types', 'codes', 'currencies', 'subcurrencies'];
        const memo = {};

        const getCache = () => cache.getCache({ name: C.CACHE_NAME, scope: cache.Scope.PUBLIC });

        const cached = (key, loader) => {
            try {
                return getCache().get({ key, loader, ttl: C.CACHE_TTL });
            } catch (e) {
                return loader();
            }
        };
        lists.init({ cached });

        const cachedJson = (key, fn) => {
            if (memo[key] === undefined) {
                memo[key] = JSON.parse(cached(key, () => JSON.stringify(fn())));
            }
            return memo[key];
        };

        /** Removes cached configuration (used by the setup Suitelet after changes). */
        const clearCache = () => {
            const c = getCache();
            CACHE_KEYS.forEach((key) => c.remove({ key }));
            Object.keys(memo).forEach((k) => delete memo[k]);
            lists.reset();
        };

        const bool = (v) => v === true || v === 'T';
        const str = (v) => (v === null || v === undefined ? '' : String(v));

        const pad = (n) => String(n).padStart(2, '0');

        /** Converts a Date (or a date string in the user's format) to YYYY-MM-DD. */
        const toIso = (value) => {
            if (!value) { return ''; }
            if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) { return String(value); }
            const d = value instanceof Date ? value : format.parse({ value, type: format.Type.DATE });
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        };

        /** Converts YYYY-MM-DD to a Date. */
        const fromIso = (iso) => {
            const [y, m, d] = String(iso).split('-').map(Number);
            return new Date(y, m - 1, d);
        };

        /** Formats YYYY-MM-DD as a date string usable in search filters. */
        const toFilterDate = (iso) => format.format({ value: fromIso(iso), type: format.Type.DATE });

        const searchAll = (type, filters, columns) => {
            const out = [];
            const paged = search.create({ type, filters, columns }).runPaged({ pageSize: 1000 });
            paged.pageRanges.forEach((range) => {
                paged.fetch({ index: range.index }).data.forEach((r) => out.push(r));
            });
            return out;
        };

        // ------------------------------------------------------------------ setup
        const loadSetups = () => {
            const S = C.SETUP;
            const cols = [S.SUBSIDIARY, S.ENABLED, S.PURCHASE_TAXPOINT, S.SALES_TAXPOINT, S.ROUNDING, S.ROUNDING_PRECISION, S.REQUIRE_KURS,
                S.LOCK_REPORTED, S.NPWP, S.NITKU, S.SIGNER, S.LINE_TAXCODE];
            return searchAll(C.RECORD.SETUP, [['isinactive', 'is', 'F']], ['internalid'].concat(cols)).map((r) => ({
                id: r.id,
                subsidiary: str(r.getValue(S.SUBSIDIARY)),
                enabled: bool(r.getValue(S.ENABLED)),
                purchaseTaxPoint: lists.keyOf(C.LIST.TAXPOINT, r.getValue(S.PURCHASE_TAXPOINT), C.VAL.TAXPOINT) || 'ACCRUAL',
                salesTaxPoint: lists.keyOf(C.LIST.TAXPOINT, r.getValue(S.SALES_TAXPOINT), C.VAL.TAXPOINT) || 'ACCRUAL',
                rounding: lists.keyOf(C.LIST.ROUNDING, r.getValue(S.ROUNDING), C.VAL.ROUNDING) || calc.DEFAULT_ROUNDING,
                roundingPrecision: calc.toNumber(r.getValue(S.ROUNDING_PRECISION)) > 0
                    ? calc.toNumber(r.getValue(S.ROUNDING_PRECISION)) : calc.DEFAULT_PRECISION,
                requireKurs: bool(r.getValue(S.REQUIRE_KURS)),
                lockReported: bool(r.getValue(S.LOCK_REPORTED)),
                npwp: tin.digitsOnly(r.getValue(S.NPWP)),
                nitku: tin.digitsOnly(r.getValue(S.NITKU)),
                signer: str(r.getValue(S.SIGNER)),
                lineTaxCode: str(r.getValue(S.LINE_TAXCODE))
            }));
        };

        const getSetups = () => cachedJson('setups', loadSetups);

        const getSetup = (subsidiaryId) => getSetups().find((s) => s.subsidiary === str(subsidiaryId)) || null;

        // ------------------------------------------------------------------ tax types
        const loadTypes = () => {
            const T = C.TYPE;
            const map = {};
            searchAll(C.RECORD.TYPE, [['isinactive', 'is', 'F']],
                ['name', T.ARTICLE, T.FORM, T.LIABILITY_ACCOUNT, T.ASSET_ACCOUNT, T.SALES_ITEM, T.GROSSUP_ACCOUNT,
                    T.EXP_CATEGORY, T.GROSSUP_EXP_CATEGORY, T.SURCHARGE, T.KAP, T.IS_FINAL, T.IS_COLLECTION]).forEach((r) => {
                map[r.id] = {
                    id: r.id,
                    name: str(r.getValue('name')),
                    article: lists.keyOf(C.LIST.ARTICLE, r.getValue(T.ARTICLE), C.VAL.ARTICLE),
                    form: lists.keyOf(C.LIST.FORM, r.getValue(T.FORM), C.VAL.FORM) || 'BPPU',
                    liabilityAccount: str(r.getValue(T.LIABILITY_ACCOUNT)),
                    assetAccount: str(r.getValue(T.ASSET_ACCOUNT)),
                    salesItem: str(r.getValue(T.SALES_ITEM)),
                    grossUpAccount: str(r.getValue(T.GROSSUP_ACCOUNT)),
                    expenseCategory: str(r.getValue(T.EXP_CATEGORY)),
                    grossUpExpenseCategory: str(r.getValue(T.GROSSUP_EXP_CATEGORY)),
                    surcharge: calc.toNumber(r.getValue(T.SURCHARGE)),
                    kap: str(r.getValue(T.KAP)),
                    isFinal: bool(r.getValue(T.IS_FINAL)),
                    isCollection: bool(r.getValue(T.IS_COLLECTION))
                };
            });
            return map;
        };

        const getTypes = () => cachedJson('types', loadTypes);
        const getType = (id) => getTypes()[str(id)] || null;

        // ------------------------------------------------------------------ tax codes
        const loadCodes = () => {
            const K = C.CODE;
            const map = {};
            searchAll(C.RECORD.CODE, [['isinactive', 'is', 'F']],
                ['name', K.TYPE, K.DESCRIPTION, K.RATE, K.DPP, K.METHOD, K.BRACKETS, K.KOP, K.KJS, K.AVAILABILITY,
                    K.VALID_FROM, K.VALID_TO]).forEach((r) => {
                const dpp = str(r.getValue(K.DPP));
                map[r.id] = {
                    id: r.id,
                    name: str(r.getValue('name')),
                    typeId: str(r.getValue(K.TYPE)),
                    description: str(r.getValue(K.DESCRIPTION)),
                    rate: calc.toNumber(r.getValue(K.RATE)),
                    dppPercent: dpp === '' ? 100 : calc.toNumber(dpp),
                    method: lists.keyOf(C.LIST.METHOD, r.getValue(K.METHOD), C.VAL.METHOD) || calc.METHOD.FLAT,
                    brackets: str(r.getValue(K.BRACKETS)) || null,
                    kopId: str(r.getValue(K.KOP)),
                    kop: str(r.getText(K.KOP)).trim(), // KOP record name = the Kode Objek Pajak
                    kjs: str(r.getValue(K.KJS)).trim(),
                    availability: lists.keyOf(C.LIST.AVAILABILITY, r.getValue(K.AVAILABILITY), C.VAL.AVAILABILITY) || 'BOTH',
                    validFrom: r.getValue(K.VALID_FROM) ? toIso(r.getValue(K.VALID_FROM)) : '',
                    validTo: r.getValue(K.VALID_TO) ? toIso(r.getValue(K.VALID_TO)) : ''
                };
            });
            return map;
        };

        const getCodes = () => cachedJson('codes', loadCodes);
        const getCode = (id) => getCodes()[str(id)] || null;

        // ------------------------------------------------------------------ currencies
        const loadCurrencies = () => {
            const map = {};
            query.runSuiteQL({ query: 'SELECT id, symbol, currencyprecision FROM currency' }).asMappedResults().forEach((r) => {
                map[String(r.id)] = {
                    iso: str(r.symbol).toUpperCase(),
                    precision: r.currencyprecision === null || r.currencyprecision === undefined ? 2 : Number(r.currencyprecision)
                };
            });
            return map;
        };

        /** @returns {{iso:string, precision:number}} - IDR when the currency is unknown (single-currency account). */
        const getCurrency = (id) => {
            if (!id) { return { iso: C.IDR, precision: 0 }; }
            return cachedJson('currencies', loadCurrencies)[str(id)] || { iso: C.IDR, precision: 0 };
        };

        // ------------------------------------------------------------------ entity identity
        const getEntity = (entityId) => {
            if (!entityId) { return null; }
            const key = `entity:${entityId}`;
            if (memo[key]) { return memo[key]; }
            const E = C.ENTITY;
            const v = search.lookupFields({
                type: search.Type.ENTITY,
                id: entityId,
                columns: ['entityid', 'altname', E.IDTYPE, E.TIN, E.NITKU, E.COUNTRY, E.CODE, E.GROSSUP]
            });
            const sel = (val) => (Array.isArray(val) ? (val[0] ? val[0].value : '') : str(val));
            const idType = lists.keyOf(C.LIST.IDTYPE, sel(v[E.IDTYPE]), C.VAL.IDTYPE);
            const check = tin.validate({ idType, tin: v[E.TIN], nitku: v[E.NITKU] });
            const entity = {
                id: str(entityId),
                name: str(v.altname) || str(v.entityid),
                idType,
                tin: check.tin,
                nitku: check.nitku,
                tinValid: check.valid,
                tinErrors: check.errors,
                isForeign: tin.isNonResident(idType),
                country: str(v[E.COUNTRY]).toUpperCase(),
                defaultCode: sel(v[E.CODE]),
                grossUp: bool(v[E.GROSSUP])
            };
            memo[key] = entity;
            return entity;
        };

        /** NITKU of a counterparty branch (shared IDL branch record), '' when not found. */
        const getBranchNitku = (branchId) => {
            if (!branchId) { return ''; }
            const key = `branch:${branchId}`;
            if (memo[key] === undefined) {
                const v = search.lookupFields({ type: C.BRANCH.RECORD, id: branchId, columns: [C.BRANCH.NITKU] });
                memo[key] = tin.digitsOnly(v[C.BRANCH.NITKU]);
            }
            return memo[key];
        };

        // ------------------------------------------------------------------ subsidiaries
        const loadSubsidiaryCurrencies = () => {
            const map = {};
            query.runSuiteQL({ query: 'SELECT id, currency FROM subsidiary' }).asMappedResults().forEach((r) => {
                map[String(r.id)] = str(r.currency);
            });
            return map;
        };

        /** Base (functional) currency of a subsidiary: {id, iso, precision}. IDR when unknown. */
        const getBaseCurrency = (subsidiaryId) => {
            const id = cachedJson('subcurrencies', loadSubsidiaryCurrencies)[str(subsidiaryId)] || '';
            return Object.assign({ id }, getCurrency(id));
        };

        // ------------------------------------------------------------------ certificates
        /** All facility certificates of an entity valid on a date. */
        const getCertificates = (entityId, dateIso) => {
            const key = `certs:${entityId}:${dateIso}`;
            if (memo[key]) { return memo[key]; }
            const K = C.CERT;
            const d = toFilterDate(dateIso);
            const certs = searchAll(C.RECORD.CERT, [
                ['isinactive', 'is', 'F'], 'AND',
                [K.ENTITY, 'anyof', entityId], 'AND',
                [K.VALID_FROM, 'onorbefore', d], 'AND',
                [K.VALID_TO, 'onorafter', d]
            ], [K.FACILITY, K.TYPE, K.NUMBER, K.RATE, K.ALT_CODE, K.COUNTRY]).map((r) => ({
                id: r.id,
                facility: lists.keyOf(C.LIST.FACILITY, r.getValue(K.FACILITY), C.VAL.FACILITY) || 'NONE',
                typeId: str(r.getValue(K.TYPE)),
                number: str(r.getValue(K.NUMBER)),
                rate: calc.toNumber(r.getValue(K.RATE)),
                altCodeId: str(r.getValue(K.ALT_CODE)),
                country: str(r.getValue(K.COUNTRY)).toUpperCase()
            }));
            memo[key] = certs;
            return certs;
        };

        /** Best certificate for a tax type: type-specific first, then generic. */
        const findCertificate = (entityId, typeId, dateIso) => {
            if (!entityId) { return null; }
            const certs = getCertificates(entityId, dateIso).filter((c) => c.facility !== 'NONE');
            return certs.find((c) => c.typeId === str(typeId)) || certs.find((c) => !c.typeId) || null;
        };

        // ------------------------------------------------------------------ Kurs Pajak
        /** @returns {{rate:number, id:string, kmk:string}|null} IDR per ONE unit of the currency. */
        const getKurs = (currencyId, dateIso) => {
            const key = `kurs:${currencyId}:${dateIso}`;
            if (memo[key] !== undefined) { return memo[key]; }
            const K = C.KURS;
            const d = toFilterDate(dateIso);
            const rows = search.create({
                type: C.RECORD.KURS,
                filters: [
                    ['isinactive', 'is', 'F'], 'AND',
                    [K.CURRENCY, 'anyof', currencyId], 'AND',
                    [K.VALID_FROM, 'onorbefore', d], 'AND',
                    [K.VALID_TO, 'onorafter', d]
                ],
                columns: [search.createColumn({ name: K.VALID_FROM, sort: search.Sort.DESC }), K.RATE, K.UNITS, K.KMK]
            }).run().getRange({ start: 0, end: 1 });
            let result = null;
            if (rows.length) {
                const units = calc.toNumber(rows[0].getValue(K.UNITS)) || 1;
                result = { id: rows[0].id, rate: calc.toNumber(rows[0].getValue(K.RATE)) / units, kmk: str(rows[0].getValue(K.KMK)) };
            }
            memo[key] = result;
            return result;
        };

        // ------------------------------------------------------------------ default codes
        const idsQuery = (table, column, ids) => {
            const unique = Array.from(new Set(ids.filter(Boolean).map(String)));
            const out = {};
            if (!unique.length) { return out; }
            for (let i = 0; i < unique.length; i += 500) {
                const chunk = unique.slice(i, i + 500);
                const sql = `SELECT id, ${column} AS code FROM ${table} WHERE id IN (${chunk.map(() => '?').join(',')})`;
                query.runSuiteQL({ query: sql, params: chunk }).asMappedResults().forEach((r) => {
                    if (r.code) { out[String(r.id)] = String(r.code); }
                });
            }
            return out;
        };

        /** Map itemId -> default WHT code ID. */
        const getItemDefaults = (itemIds) => idsQuery('item', C.ITEM.CODE, itemIds);
        /** Map accountId -> default WHT code ID. */
        const getAccountDefaults = (accountIds) => idsQuery('account', C.ACCOUNT.CODE, accountIds);

        return {
            clearCache, toIso, fromIso, toFilterDate, bool,
            getSetups, getSetup, getTypes, getType, getCodes, getCode, getCurrency,
            getEntity, getBranchNitku, getBaseCurrency, getCertificates, findCertificate, getKurs, getItemDefaults, getAccountDefaults
        };
    });
