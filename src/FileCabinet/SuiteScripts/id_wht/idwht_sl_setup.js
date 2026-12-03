/**
 * idwht_sl_setup.js
 * Indonesia Withholding Tax - setup check and default data.
 *  - Checks setup per subsidiary (withholder NPWP/NITKU, tax points, rounding), tax types (accounts, items)
 *    and codes (Kode Objek Pajak linked from the IDWHT Kode Objek Pajak list).
 *  - Seeds the Indonesian default tax types and codes (idempotent: matched by name, never overwritten).
 *  - Clears the configuration cache after changes.
 *
 * The seeded rates reflect regulations in force when this project was written. Review rates, Kode Objek
 * Pajak (KOP) and KAP/KJS against current DJP publications before go-live.
 *
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 */
define(['N/ui/serverWidget', 'N/ui/message', 'N/search', 'N/record', 'N/log', './lib/idwht_constants', './lib/idwht_lists', './lib/idwht_config', './lib/idwht_tin'],
    (ui, message, search, record, log, C, lists, config, tin) => {

        const TYPES = [
            { name: 'PPh 21', article: 'PPH21', form: 'BP21', surcharge: 20, kap: '411121', final: false, collect: false },
            { name: 'PPh 22', article: 'PPH22', form: 'BPPU', surcharge: 100, kap: '411122', final: false, collect: false },
            { name: 'PPh 22 Collection', article: 'PPH22', form: 'BPPU', surcharge: 100, kap: '411122', final: false, collect: true },
            { name: 'PPh 23', article: 'PPH23', form: 'BPPU', surcharge: 100, kap: '411124', final: false, collect: false },
            { name: 'PPh 4(2)', article: 'PPH4_2', form: 'BPPU', surcharge: 0, kap: '411128', final: true, collect: false },
            { name: 'PPh 15', article: 'PPH15', form: 'BPPU', surcharge: 0, kap: '', final: true, collect: false },
            { name: 'PPh 26', article: 'PPH26', form: 'BPNR', surcharge: 0, kap: '411127', final: true, collect: false }
        ];

        const CODES = [
            ['PPh21-NONEMP', 'PPh 21', 'PROGRESSIVE', 0, 50, 'PURCHASE', 'PPh 21 non-employee (bukan pegawai): 50% of gross x Article 17(1)(a) rates (PMK 168/2023).'],
            ['PPh22-1.5', 'PPh 22', 'FLAT', 1.5, 100, 'PURCHASE', 'PPh 22 1.5% on purchases of goods by appointed collectors (government treasurers, designated SOEs).'],
            ['PPh23-2', 'PPh 23', 'FLAT', 2, 100, 'BOTH', 'PPh 23 2%: services and rental of assets other than land and buildings.'],
            ['PPh23-15', 'PPh 23', 'FLAT', 15, 100, 'BOTH', 'PPh 23 15%: dividends, interest, royalties, prizes and awards.'],
            ['PPh4(2)-RENT10', 'PPh 4(2)', 'FLAT', 10, 100, 'BOTH', 'Final 10%: rental of land and/or buildings.'],
            ['PPh4(2)-CON1.75', 'PPh 4(2)', 'FLAT', 1.75, 100, 'BOTH', 'Final 1.75%: construction work, small qualification or individual competency certificate (PP 9/2022).'],
            ['PPh4(2)-CON2.65', 'PPh 4(2)', 'FLAT', 2.65, 100, 'BOTH', 'Final 2.65%: construction work by medium/large qualified contractors, or certified integrated construction (PP 9/2022).'],
            ['PPh4(2)-CON4', 'PPh 4(2)', 'FLAT', 4, 100, 'BOTH', 'Final 4%: construction work or integrated construction without certificate (PP 9/2022).'],
            ['PPh4(2)-CSL3.5', 'PPh 4(2)', 'FLAT', 3.5, 100, 'BOTH', 'Final 3.5%: construction consultancy with certificate (PP 9/2022).'],
            ['PPh4(2)-CSL6', 'PPh 4(2)', 'FLAT', 6, 100, 'BOTH', 'Final 6%: construction consultancy without certificate (PP 9/2022).'],
            ['PPh4(2)-DEP20', 'PPh 4(2)', 'FLAT', 20, 100, 'BOTH', 'Final 20%: interest on deposits and savings, discount on Bank Indonesia certificates.'],
            ['PPh4(2)-BOND10', 'PPh 4(2)', 'FLAT', 10, 100, 'BOTH', 'Final 10%: bond interest and discount for resident taxpayers (PP 91/2021).'],
            ['PPh4(2)-LOTTERY25', 'PPh 4(2)', 'FLAT', 25, 100, 'BOTH', 'Final 25%: lottery prizes (hadiah undian).'],
            ['PPh4(2)-LAND2.5', 'PPh 4(2)', 'FLAT', 2.5, 100, 'BOTH', 'Final 2.5%: transfer of land and/or building rights (PP 34/2016); 1% for simple houses / flats by developers.'],
            ['PPh4(2)-SHARE0.1', 'PPh 4(2)', 'FLAT', 0.1, 100, 'BOTH', 'Final 0.1%: sale of listed shares on the stock exchange (founder shares carry an extra 0.5%).'],
            ['PPh4(2)-DIV10', 'PPh 4(2)', 'FLAT', 10, 100, 'BOTH', 'Final 10%: dividends received by resident individuals (exempt when reinvested in Indonesia).'],
            ['PPh4(2)-UMKM0.5', 'PPh 4(2)', 'FLAT', 0.5, 100, 'BOTH', 'Final 0.5% for MSMEs holding a PP 55/2022 certificate. Use as replacement code on the certificate.'],
            ['PPh15-SHIP1.2', 'PPh 15', 'FLAT', 1.2, 100, 'PURCHASE', 'PPh 15 1.2%: domestic shipping companies.'],
            ['PPh15-AIR1.8', 'PPh 15', 'FLAT', 1.8, 100, 'PURCHASE', 'PPh 15 1.8%: domestic airline charter.'],
            ['PPh15-FOREIGN2.64', 'PPh 15', 'FLAT', 2.64, 100, 'PURCHASE', 'PPh 15 2.64%: foreign shipping and airline companies.'],
            ['PPh26-20', 'PPh 26', 'FLAT', 20, 100, 'PURCHASE', 'PPh 26 20% on gross payments to non-residents. Reduced by a tax treaty certificate (DGT form / SKD).']
        ];

        const escapeHtml = (v) => String(v === null || v === undefined ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

        const existingByName = (type) => {
            const map = {};
            search.create({ type, filters: [['isinactive', 'is', 'F']], columns: ['name'] }).run().each((r) => {
                map[String(r.getValue('name')).toLowerCase()] = r.id;
                return true;
            });
            return map;
        };

        const seed = () => {
            let created = 0;
            const typeIds = existingByName(C.RECORD.TYPE);
            TYPES.forEach((t) => {
                if (typeIds[t.name.toLowerCase()]) { return; }
                const r = record.create({ type: C.RECORD.TYPE });
                r.setValue({ fieldId: 'name', value: t.name });
                r.setValue({ fieldId: C.TYPE.ARTICLE, value: lists.idOf(C.LIST.ARTICLE, C.VAL.ARTICLE[t.article]) });
                r.setValue({ fieldId: C.TYPE.FORM, value: lists.idOf(C.LIST.FORM, C.VAL.FORM[t.form]) });
                r.setValue({ fieldId: C.TYPE.SURCHARGE, value: t.surcharge });
                if (t.kap) { r.setValue({ fieldId: C.TYPE.KAP, value: t.kap }); }
                r.setValue({ fieldId: C.TYPE.IS_FINAL, value: t.final });
                r.setValue({ fieldId: C.TYPE.IS_COLLECTION, value: t.collect });
                typeIds[t.name.toLowerCase()] = String(r.save({ ignoreMandatoryFields: true }));
                created += 1;
            });
            const codeIds = existingByName(C.RECORD.CODE);
            CODES.forEach(([name, typeName, method, rate, dpp, avail, desc]) => {
                if (codeIds[name.toLowerCase()]) { return; }
                const r = record.create({ type: C.RECORD.CODE });
                r.setValue({ fieldId: 'name', value: name });
                r.setValue({ fieldId: C.CODE.TYPE, value: typeIds[typeName.toLowerCase()] });
                r.setValue({ fieldId: C.CODE.METHOD, value: lists.idOf(C.LIST.METHOD, C.VAL.METHOD[method]) });
                r.setValue({ fieldId: C.CODE.RATE, value: rate });
                r.setValue({ fieldId: C.CODE.DPP, value: dpp });
                r.setValue({ fieldId: C.CODE.AVAILABILITY, value: lists.idOf(C.LIST.AVAILABILITY, C.VAL.AVAILABILITY[avail]) });
                r.setValue({ fieldId: C.CODE.DESCRIPTION, value: desc });
                r.save({ ignoreMandatoryFields: true });
                created += 1;
            });
            config.clearCache();
            log.audit({ title: 'IDWHT seed', details: `created=${created}` });
            return created;
        };

        const row = (ok, area, item, detail) => `<tr><td style="color:${ok ? '#1a7f37' : '#b42318'};font-weight:bold">${ok ? 'OK' : 'ACTION'}</td>`
            + `<td>${escapeHtml(area)}</td><td>${escapeHtml(item)}</td><td>${escapeHtml(detail)}</td></tr>`;

        const checksHtml = () => {
            const rows = [];
            const setups = config.getSetups();
            if (!setups.length) {
                rows.push(row(false, 'Setup', '-', 'Create an IDL Setup record for each Indonesian subsidiary.'));
            }
            setups.forEach((s) => {
                const label = `Subsidiary ${s.subsidiary}`;
                const npwp = tin.validate({ idType: 'NPWP', tin: s.npwp, nitku: s.nitku });
                rows.push(row(s.enabled, 'Setup', label, s.enabled ? 'Enabled' : 'Withholding tax is disabled.'));
                rows.push(row(npwp.valid && s.nitku.length === 22, 'Setup', label,
                    npwp.valid && s.nitku.length === 22 ? `Withholder NPWP ${s.npwp} / NITKU ${s.nitku}` : `Withholder identity: ${npwp.errors.concat(s.nitku.length === 22 ? [] : ['NITKU must be 22 digits.']).join(' ')}`));
                const roundingLabel = { NONE: 'No Rounding', UP: 'Round-Up', DOWN: 'Round-Down', HALF_UP: 'Round-Off' }[s.rounding] || s.rounding;
                rows.push(row(true, 'Setup', label,
                    `Tax point: purchases on ${s.purchaseTaxPoint.toLowerCase()}, withholding by customers on ${s.salesTaxPoint.toLowerCase()}. `
                    + `WHT rounding: ${roundingLabel}${s.rounding === 'NONE' ? '' : ` to ${s.roundingPrecision}`}.`));
            });
            const categoryAccount = (id) => {
                try {
                    const v = search.lookupFields({ type: search.Type.EXPENSE_CATEGORY, id, columns: ['account'] }).account;
                    return Array.isArray(v) ? (v[0] ? String(v[0].value) : '') : String(v || '');
                } catch (e) {
                    return null;
                }
            };
            const types = config.getTypes();
            Object.keys(types).forEach((id) => {
                const t = types[id];
                const issues = [];
                if (!t.liabilityAccount) { issues.push('payable account missing (needed for purchases / collection)'); }
                if (!t.isCollection && !t.assetAccount) { issues.push('prepaid account missing (needed when customers withhold)'); }
                if (!t.salesItem) { issues.push('Sales WHT Item missing (needed on invoices / credit memos)'); }
                if (!t.isCollection) {
                    if (!t.expenseCategory) {
                        issues.push('expense category missing (needed for expense reports)');
                    } else {
                        const acct = categoryAccount(t.expenseCategory);
                        if (acct === null) {
                            issues.push(`expense category ${t.expenseCategory} not found`);
                        } else if (t.liabilityAccount && acct !== t.liabilityAccount) {
                            issues.push('expense category account must be the payable account (Utang PPh)');
                        }
                    }
                }
                if (!t.kap) { issues.push('KAP missing'); }
                rows.push(row(!issues.length, 'Tax Type', t.name, issues.length ? issues.join('; ') : 'Complete'));
            });
            const codes = config.getCodes();
            const noKop = Object.keys(codes).map((id) => codes[id]).filter((c) => !c.kop).map((c) => c.name);
            rows.push(row(!noKop.length, 'Tax Code', `${Object.keys(codes).length} active`,
                noKop.length ? `Kode Objek Pajak missing on: ${noKop.join(', ')} (create the KOP under IDWHT Kode Objek Pajak, then select it on the code)` : 'All codes are tagged with a Kode Objek Pajak'));
            const today = config.toIso(new Date());
            let kursCount = 0;
            search.create({
                type: C.RECORD.KURS,
                filters: [['isinactive', 'is', 'F'], 'AND', [C.KURS.VALID_FROM, 'onorbefore', config.toFilterDate(today)], 'AND', [C.KURS.VALID_TO, 'onorafter', config.toFilterDate(today)]],
                columns: ['internalid']
            }).run().each(() => { kursCount += 1; return true; });
            rows.push(row(kursCount > 0, 'Kurs Pajak', today, kursCount ? `${kursCount} currency rate(s) valid today` : 'No KMK rate valid today. Enter the weekly Ministry of Finance rates for every foreign currency you use.'));
            return '<table border="1" cellpadding="4" style="border-collapse:collapse"><tr><th>Status</th><th>Area</th><th>Item</th><th>Detail</th></tr>'
                + rows.join('') + '</table>';
        };

        const onRequest = (context) => {
            const { request, response } = context;
            let notice = null;
            if (request.method === 'POST') {
                const action = request.parameters.custpage_action;
                if (action === 'seed') {
                    const n = seed();
                    notice = { type: message.Type.CONFIRMATION, title: 'Defaults loaded', message: `${n} record(s) created. Complete accounts, items and Kode Objek Pajak below.` };
                } else if (action === 'clear') {
                    config.clearCache();
                    notice = { type: message.Type.CONFIRMATION, title: 'Cache cleared', message: 'Configuration changes are effective immediately.' };
                }
            }
            const form = ui.createForm({ title: 'Withholding Tax Setup Check (PPh)' });
            if (notice) { form.addPageInitMessage(notice); }
            const action = form.addField({ id: 'custpage_action', type: ui.FieldType.SELECT, label: 'Action' });
            action.addSelectOption({ value: 'check', text: 'Re-run checks' });
            action.addSelectOption({ value: 'seed', text: 'Create Indonesian default tax types and codes (skips existing names)' });
            action.addSelectOption({ value: 'clear', text: 'Clear configuration cache' });
            const html = form.addField({ id: 'custpage_checks', type: ui.FieldType.INLINEHTML, label: 'Checks' });
            html.defaultValue = checksHtml();
            form.addSubmitButton({ label: 'Run' });
            response.writePage(form);
        };

        return { onRequest };
    });
