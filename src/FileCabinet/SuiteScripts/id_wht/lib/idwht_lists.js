/**
 * idwht_lists.js
 * Resolves custom list values (script ID <-> internal ID) so scripts never hard-code account-specific
 * internal IDs. All IDWHT lists are read with ONE SuiteQL statement (10 units) and memoised.
 * Works in client and server scripts. Server callers may inject a cache wrapper via init().
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/query', './idwht_constants', './idwht_listvalues'], (query, C, LIST_NAMES) => {

    let memo = null;
    let cacheWrapper = null;

    /** @param {{cached: function(string, function():string):string}} opts */
    const init = (opts) => { cacheWrapper = opts && opts.cached ? opts.cached : null; };

    const fetchAll = () => {
        const listIds = Object.values(C.LIST);
        const map = {};
        listIds.forEach((l) => { map[l] = { byScriptId: {}, byId: {} }; });
        try {
            // List IDs come from constants (never user input), so building the statement is safe.
            const sql = listIds.map((l) => `SELECT '${l}' AS listid, id, scriptid, name FROM ${l}`).join(' UNION ALL ');
            query.runSuiteQL({ query: sql }).asMappedResults().forEach((r) => {
                const sid = String(r.scriptid || '').toLowerCase();
                map[r.listid].byScriptId[sid] = String(r.id);
                map[r.listid].byId[String(r.id)] = sid;
            });
        } catch (e) {
            // Fallback: match on the value names defined in SDF (idwht_listvalues.js).
            const sql = listIds.map((l) => `SELECT '${l}' AS listid, id, name FROM ${l}`).join(' UNION ALL ');
            const byName = {};
            Object.keys(LIST_NAMES).forEach((l) => {
                byName[l] = {};
                Object.keys(LIST_NAMES[l]).forEach((sid) => { byName[l][LIST_NAMES[l][sid]] = sid; });
            });
            query.runSuiteQL({ query: sql }).asMappedResults().forEach((r) => {
                const sid = byName[r.listid] && byName[r.listid][r.name];
                if (sid) {
                    map[r.listid].byScriptId[sid] = String(r.id);
                    map[r.listid].byId[String(r.id)] = sid;
                }
            });
        }
        return map;
    };

    const all = () => {
        if (memo) { return memo; }
        memo = cacheWrapper ? JSON.parse(cacheWrapper('lists', () => JSON.stringify(fetchAll()))) : fetchAll();
        return memo;
    };

    /** Internal ID of a list value, e.g. idOf(LIST.METHOD, VAL.METHOD.FLAT). */
    const idOf = (listId, scriptId) => {
        const id = all()[listId] && all()[listId].byScriptId[String(scriptId).toLowerCase()];
        return id || null;
    };

    /**
     * Symbolic key (e.g. 'FLAT') of an internal ID, using a VAL group such as C.VAL.METHOD.
     * Returns null when the ID is empty or unknown.
     */
    const keyOf = (listId, internalId, valGroup) => {
        if (internalId === null || internalId === undefined || internalId === '') { return null; }
        const sid = all()[listId] && all()[listId].byId[String(internalId)];
        if (!sid) { return null; }
        const key = Object.keys(valGroup).find((k) => valGroup[k] === sid);
        return key || null;
    };

    const reset = () => { memo = null; };

    return { init, idOf, keyOf, reset };
});
