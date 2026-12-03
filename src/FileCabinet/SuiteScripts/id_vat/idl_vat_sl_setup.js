/**
 * idl_vat_sl_setup.js
 * Indonesia Localization - VAT (PPN) setup check. Lists what is missing for e-Faktur and the Kurs KMK adjustment and,
 * on request, creates the reference data of a fresh account (idempotent - existing records are kept):
 *   Kode Transaksi 01-10, the default Coretax XML saved searches, the Coretax service types and an XML folder.
 *
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 */
define(['N/ui/serverWidget', 'N/search', 'N/record', 'N/runtime', 'N/redirect', 'N/log', './lib/idl_vat_constants', './lib/idl_vat_config',
    './lib/idl_vat_seed'],
(ui, search, record, runtime, redirect, log, C, config, seed) => {

    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

    const exists = (type, filters) => search.create({ type, filters, columns: ['internalid'] }).run().getRange({ start: 0, end: 1 }).length > 0;

    const searchExists = (id) => {
        try { search.load({ id }); return true; } catch (e) { return false; }
    };

    const checks = () => {
        const out = [];
        const add = (ok, text) => out.push({ ok, text });
        const setups = config.getSetups();
        add(setups.length > 0, 'IDL Setup record exists for each Indonesian subsidiary.');
        setups.forEach((s) => {
            const name = `Setup ${s.id} (subsidiary ${s.subsidiary})`;
            add(!!s.npwp, `${name}: NPWP.`);
            add(!!s.nitku, `${name}: NITKU (or a default IDL Subsidiary Branch).`);
            add(!!s.gainAccount, `${name}: KMK FX Gain Account (needed for foreign-currency VAT).`);
            add(!!s.xmlFolder, `${name}: Coretax XML Folder ID.`);
        });
        add(Object.keys(config.getMappings()).length > 0, 'IDL VAT Code Mapping exists for the tax codes used on sales and purchases.');
        add(config.getTrxCodes().length >= 10, 'Kode Transaksi 01-10 exist.');
        seed.SERVICE_TYPES.forEach((st) => {
            const rec = config.getServiceTypeByCode(st.code);
            add(!!rec, `Service type ${st.code} (${st.name}) exists.`);
            if (rec) { add(!!rec.search && searchExists(rec.search), `Service type ${st.code}: saved search ${esc(rec.search || '-')} exists.`); }
        });
        add(runtime.isFeatureInEffect({ feature: 'CUSTOMGLLINES' }), 'Custom GL Lines Plug-in feature is enabled (Kurs KMK adjustment).');
        return out;
    };

    // ------------------------------------------------------------------ seeding
    const createSearch = (id, def) => {
        if (searchExists(id)) { return false; }
        const s = search.create({
            type: search.Type.TRANSACTION,
            title: def.title,
            id,
            filters: def.filters,
            columns: def.columns.map((c) => search.createColumn({ name: 'formulatext', formula: c.formula, label: c.label }))
        });
        s.isPublic = false;
        s.save();
        return true;
    };

    const seedAll = () => {
        const created = [];
        seed.TRX_CODES.forEach((t) => {
            if (exists(C.RECORD.TRX_CODE, [[C.TRX_CODE.CODE, 'is', t.code]])) { return; }
            const r = record.create({ type: C.RECORD.TRX_CODE });
            r.setValue({ fieldId: 'name', value: t.name });
            r.setValue({ fieldId: C.TRX_CODE.CODE, value: t.code });
            r.setValue({ fieldId: C.TRX_CODE.REQUIRES_ADDINFO, value: !!t.requiresAddInfo });
            r.setValue({ fieldId: C.TRX_CODE.COLLECTOR, value: !!t.collector });
            r.save();
            created.push(`Kode Transaksi ${t.code}`);
        });
        Object.keys(seed.SEARCHES).forEach((id) => {
            if (createSearch(id, seed.SEARCHES[id])) { created.push(`Saved search ${id}`); }
        });
        const T = C.SERVICE_TYPE;
        seed.SERVICE_TYPES.forEach((st) => {
            if (exists(C.RECORD.SERVICE_TYPE, [[T.CODE, 'is', st.code]])) { return; }
            const r = record.create({ type: C.RECORD.SERVICE_TYPE });
            const set = (fieldId, value) => r.setValue({ fieldId, value });
            set('name', st.name);
            set(T.CODE, st.code);
            set(T.DIRECTION, !!st.output);
            set(T.TRANSACTIONS, st.transactions);
            set(T.SEARCH, st.search);
            set(T.SORT, st.sort);
            set(T.ROOT_NODE, st.root);
            set(T.LIST_NODE, st.list);
            set(T.DOC_NODE, st.doc);
            set(T.ITEM_LIST_NODE, st.itemList || '');
            set(T.ITEM_NODE, st.item || '');
            set(T.HEADER_SEQUENCE, st.headSequence);
            set(T.ITEM_SEQUENCE, st.itemSequence || '');
            set(T.ROOT_ATTRIBUTES, st.rootAttributes || '');
            set(T.TIN_IN_ROOT, !!st.tinInRoot);
            r.save();
            created.push(`Service type ${st.code}`);
        });
        // XML folder for setups without one.
        const setups = config.getSetups().filter((s) => !s.xmlFolder);
        if (setups.length) {
            const f = record.create({ type: record.Type.FOLDER });
            f.setValue({ fieldId: 'name', value: `Coretax XML ${new Date().getTime()}` });
            const folderId = f.save();
            setups.forEach((s) => record.submitFields({ type: C.RECORD.SETUP, id: s.id, values: { [C.SETUP.XML_FOLDER]: folderId } }));
            created.push(`File Cabinet folder ${folderId}`);
        }
        config.clearCache();
        return created;
    };

    const onRequest = (context) => {
        if (context.request.method === 'POST') {
            let created = [];
            let failure = '';
            try {
                created = seedAll();
            } catch (e) {
                failure = e.message;
                log.error({ title: 'VAT setup seeding', details: e });
            }
            redirect.toSuitelet({
                scriptId: runtime.getCurrentScript().id,
                deploymentId: runtime.getCurrentScript().deploymentId,
                parameters: { done: created.length ? created.join('|').slice(0, 1500) : (failure ? '' : 'nothing'), err: failure.slice(0, 500) }
            });
            return;
        }
        const form = ui.createForm({ title: 'VAT (PPN) / Coretax e-Faktur Setup Check' });
        const p = context.request.parameters;
        let html = '';
        if (p.err) { html += `<p style="color:#b00"><b>Seeding failed:</b> ${esc(p.err)}</p>`; }
        if (p.done === 'nothing') { html += '<p>Reference data already present: nothing created.</p>'; } else if (p.done) {
            html += `<p><b>Created:</b> ${p.done.split('|').map(esc).join(', ')}</p>`;
        }
        html += '<table style="border-collapse:collapse">';
        checks().forEach((c) => {
            html += `<tr><td style="padding:2px 8px;color:${c.ok ? '#070' : '#b00'}">${c.ok ? 'OK' : 'MISSING'}</td><td>${c.text}</td></tr>`;
        });
        html += '</table><p>"Create Reference Data" adds Kode Transaksi 01-10, the default Coretax XML searches, the service types '
            + 'FK / DK / DM / RDK / RDM and an XML folder. Existing records are not changed. Check the DM, RDK and RDM node names '
            + 'against the Coretax import templates.</p>';
        form.addField({ id: 'custpage_report', type: ui.FieldType.INLINEHTML, label: 'Report' }).defaultValue = html;
        form.addSubmitButton({ label: 'Create Reference Data' });
        context.response.writePage(form);
    };

    return { onRequest };
});
