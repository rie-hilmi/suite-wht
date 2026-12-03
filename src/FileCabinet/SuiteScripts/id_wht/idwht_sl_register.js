/**
 * idwht_sl_register.js
 * Indonesia Withholding Tax - register workbench for one tax period (masa pajak):
 *  - lists register rows with filters and totals per tax type / KAP (deposit and SPT Masa preparation),
 *  - shows statutory deadlines (deposit by the 15th, filing by the 20th of the following month),
 *  - exports Coretax bulk XML (BPPU / BPNR / BP21) and a full CSV,
 *  - records bukti potong numbers and status changes (Reported, Received, Re-open, Cancel).
 *
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 */
define(['N/ui/serverWidget', 'N/ui/message', 'N/search', 'N/record', 'N/file', 'N/format', 'N/url', 'N/redirect', 'N/runtime', 'N/log',
    './lib/idwht_constants', './lib/idwht_lists', './lib/idwht_config', './lib/idwht_coretax'],
(ui, message, search, record, file, format, url, redirect, runtime, log, C, lists, config, coretax) => {

    const R = C.REG;
    const PAGE_SIZE = 100;
    const ACTIONS = Object.freeze({
        SEARCH: 'search',
        EXPORT_CSV: 'csv',
        EXPORT_XML: 'xml',
        MARK_REPORTED: 'reported',
        MARK_RECEIVED: 'received',
        REOPEN: 'reopen',
        CANCEL: 'cancel'
    });
    const P = Object.freeze({
        SUBSIDIARY: 'custpage_subsidiary', MONTH: 'custpage_month', YEAR: 'custpage_year', FORM: 'custpage_form',
        STATUS: 'custpage_status', DIRECTION: 'custpage_direction', PAGE: 'custpage_page', ACTION: 'custpage_action',
        SUBLIST: 'custpage_rows'
    });

    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const escapeHtml = (v) => str(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const intParam = (v, min, max, dflt) => {
        const n = parseInt(v, 10);
        return Number.isInteger(n) && n >= min && n <= max ? n : dflt;
    };
    const idParam = (v) => (/^\d{1,12}$/.test(str(v)) ? str(v) : '');

    const readParams = (params) => {
        const now = new Date();
        const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        return {
            subsidiary: idParam(params[P.SUBSIDIARY]),
            month: intParam(params[P.MONTH], 1, 12, prev.getMonth() + 1),
            year: intParam(params[P.YEAR], 2000, 2100, prev.getFullYear()),
            form: idParam(params[P.FORM]),
            status: idParam(params[P.STATUS]),
            direction: idParam(params[P.DIRECTION]),
            page: intParam(params[P.PAGE], 0, 100000, 0)
        };
    };

    const buildFilters = (f) => {
        const filters = [['isinactive', 'is', 'F'], 'AND', [R.PERIOD_MONTH, 'equalto', f.month], 'AND', [R.PERIOD_YEAR, 'equalto', f.year]];
        if (f.subsidiary) { filters.push('AND', [R.SUBSIDIARY, 'anyof', f.subsidiary]); }
        if (f.form) { filters.push('AND', [R.FORM, 'anyof', f.form]); }
        if (f.status) { filters.push('AND', [R.STATUS, 'anyof', f.status]); }
        if (f.direction) { filters.push('AND', [R.DIRECTION, 'anyof', f.direction]); }
        return filters;
    };

    const COLUMNS = [R.TRAN, R.ENTITY, R.SUBSIDIARY, R.DIRECTION, R.TYPE, R.CODE, R.KOP, R.KAP, R.KJS, R.FORM, R.FACILITY,
        R.CERT_NUMBER, R.TAXPOINT_DATE, R.PERIOD_MONTH, R.PERIOD_YEAR, R.CURRENCY, R.KURS, R.BASE, R.WHT, R.BASE_IDR, R.DPP_IDR,
        R.WHT_IDR, R.RATE, R.TIN, R.IDTYPE, R.NITKU, R.COUNTRY, R.DOC_TYPE, R.DOC_NUMBER, R.DOC_DATE, R.BP_NUMBER, R.BP_DATE,
        R.STATUS, R.MESSAGES, R.IS_CORRECTION];

    const toRow = (r) => {
        const pct = (v) => calc2(str(v).replace('%', ''));
        const isoOrBlank = (v) => (v ? config.toIso(v) : '');
        const dppIdr = Number(r.getValue(R.DPP_IDR)) || 0;
        const baseIdr = Number(r.getValue(R.BASE_IDR)) || 0;
        return {
            id: r.id,
            tranRef: str(r.getValue(R.TRAN)),
            tranId: str(r.getText(R.TRAN)),
            entityName: str(r.getText(R.ENTITY)),
            direction: lists.keyOf(C.LIST.DIRECTION, r.getValue(R.DIRECTION), C.VAL.DIRECTION),
            typeName: str(r.getText(R.TYPE)),
            article: (config.getType(r.getValue(R.TYPE)) || {}).article || '',
            codeName: str(r.getText(R.CODE)),
            kop: str(r.getValue(R.KOP)),
            kap: str(r.getValue(R.KAP)),
            kjs: str(r.getValue(R.KJS)),
            form: lists.keyOf(C.LIST.FORM, r.getValue(R.FORM), C.VAL.FORM) || 'BPPU',
            facility: lists.keyOf(C.LIST.FACILITY, r.getValue(R.FACILITY), C.VAL.FACILITY) || 'NONE',
            certNumber: str(r.getValue(R.CERT_NUMBER)),
            taxPointDate: isoOrBlank(r.getValue(R.TAXPOINT_DATE)),
            month: Number(r.getValue(R.PERIOD_MONTH)),
            year: Number(r.getValue(R.PERIOD_YEAR)),
            currency: str(r.getText(R.CURRENCY)),
            kurs: Number(r.getValue(R.KURS)) || 1,
            base: Number(r.getValue(R.BASE)) || 0,
            wht: Number(r.getValue(R.WHT)) || 0,
            baseIdr,
            dppIdr,
            dppPercent: baseIdr ? Math.round(dppIdr / baseIdr * 10000) / 100 : 100,
            whtIdr: Number(r.getValue(R.WHT_IDR)) || 0,
            rate: pct(r.getValue(R.RATE)),
            tin: str(r.getValue(R.TIN)),
            idType: lists.keyOf(C.LIST.IDTYPE, r.getValue(R.IDTYPE), C.VAL.IDTYPE) || '',
            nitku: str(r.getValue(R.NITKU)),
            country: str(r.getValue(R.COUNTRY)),
            docType: lists.keyOf(C.LIST.DOCTYPE, r.getValue(R.DOC_TYPE), C.VAL.DOCTYPE) || 'OTHER',
            docNumber: str(r.getValue(R.DOC_NUMBER)),
            docDate: isoOrBlank(r.getValue(R.DOC_DATE)),
            bpNumber: str(r.getValue(R.BP_NUMBER)),
            bpDate: isoOrBlank(r.getValue(R.BP_DATE)),
            status: lists.keyOf(C.LIST.STATUS, r.getValue(R.STATUS), C.VAL.STATUS) || '',
            statusText: str(r.getText(R.STATUS)),
            messages: str(r.getValue(R.MESSAGES)),
            isCorrection: r.getValue(R.IS_CORRECTION) === true || r.getValue(R.IS_CORRECTION) === 'T'
        };
    };

    function calc2(v) {
        const n = parseFloat(v);
        return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
    }

    const allRows = (f) => {
        const out = [];
        const paged = search.create({ type: C.RECORD.REGISTER, filters: buildFilters(f), columns: COLUMNS }).runPaged({ pageSize: 1000 });
        paged.pageRanges.forEach((range) => paged.fetch({ index: range.index }).data.forEach((r) => out.push(toRow(r))));
        return out;
    };

    const totalsHtml = (f) => {
        const s = search.create({
            type: C.RECORD.REGISTER,
            filters: buildFilters(f).concat(['AND', [R.STATUS, 'noneof', lists.idOf(C.LIST.STATUS, C.VAL.STATUS.CANCELLED)]]),
            columns: [
                search.createColumn({ name: R.DIRECTION, summary: search.Summary.GROUP }),
                search.createColumn({ name: R.TYPE, summary: search.Summary.GROUP }),
                search.createColumn({ name: R.KAP, summary: search.Summary.GROUP }),
                search.createColumn({ name: R.KJS, summary: search.Summary.GROUP }),
                search.createColumn({ name: R.DPP_IDR, summary: search.Summary.SUM }),
                search.createColumn({ name: R.WHT_IDR, summary: search.Summary.SUM }),
                search.createColumn({ name: 'internalid', summary: search.Summary.COUNT })
            ]
        });
        const fmt = (n) => format.format({ value: Number(n) || 0, type: format.Type.CURRENCY });
        const rows = [];
        s.run().each((r) => {
            const g = (name) => r.getText({ name, summary: search.Summary.GROUP }) || r.getValue({ name, summary: search.Summary.GROUP });
            rows.push(`<tr><td>${escapeHtml(g(R.DIRECTION))}</td><td>${escapeHtml(g(R.TYPE))}</td><td>${escapeHtml(g(R.KAP))}-${escapeHtml(g(R.KJS))}</td>`
                + `<td style="text-align:right">${escapeHtml(r.getValue({ name: 'internalid', summary: search.Summary.COUNT }))}</td>`
                + `<td style="text-align:right">${escapeHtml(fmt(r.getValue({ name: R.DPP_IDR, summary: search.Summary.SUM })))}</td>`
                + `<td style="text-align:right">${escapeHtml(fmt(r.getValue({ name: R.WHT_IDR, summary: search.Summary.SUM })))}</td></tr>`);
            return true;
        });
        const d = coretax.deadlines(f.month, f.year);
        return `<div style="margin:8px 0">`
            + `<p><b>Masa pajak ${escapeHtml(f.month)}/${escapeHtml(f.year)}</b> - deposit (setor) by <b>${escapeHtml(d.deposit)}</b>, `
            + `file the unified SPT Masa PPh by <b>${escapeHtml(d.filing)}</b> (PMK 81/2024; moves to the next working day on holidays).</p>`
            + '<table border="1" cellpadding="4" style="border-collapse:collapse"><tr><th>Direction</th><th>Tax Type</th><th>KAP-KJS</th><th>Rows</th><th>DPP (IDR)</th><th>PPh (IDR)</th></tr>'
            + (rows.length ? rows.join('') : '<tr><td colspan="6">No rows for this period.</td></tr>')
            + '</table></div>';
    };

    const listOptions = (field, listId, selected) => {
        field.addSelectOption({ value: '', text: '- All -' });
        const n = search.create({ type: listId, columns: ['name', 'internalid'] });
        n.run().each((r) => {
            field.addSelectOption({ value: r.id, text: r.getValue('name'), isSelected: r.id === selected });
            return true;
        });
    };

    const buildForm = (f, notice) => {
        const form = ui.createForm({ title: 'Withholding Tax Register (PPh)' });
        if (notice) {
            form.addPageInitMessage({ type: notice.type, title: notice.title, message: notice.message });
        }
        form.addFieldGroup({ id: 'custpage_grp_filter', label: 'Tax Period' });
        const sub = form.addField({ id: P.SUBSIDIARY, type: ui.FieldType.SELECT, label: 'Subsidiary', source: 'subsidiary', container: 'custpage_grp_filter' });
        sub.defaultValue = f.subsidiary;
        const month = form.addField({ id: P.MONTH, type: ui.FieldType.SELECT, label: 'Month (Masa)', container: 'custpage_grp_filter' });
        for (let m = 1; m <= 12; m++) { month.addSelectOption({ value: String(m), text: String(m), isSelected: m === f.month }); }
        const year = form.addField({ id: P.YEAR, type: ui.FieldType.INTEGER, label: 'Year', container: 'custpage_grp_filter' });
        year.defaultValue = String(f.year);
        listOptions(form.addField({ id: P.FORM, type: ui.FieldType.SELECT, label: 'Form', container: 'custpage_grp_filter' }), C.LIST.FORM, f.form);
        listOptions(form.addField({ id: P.STATUS, type: ui.FieldType.SELECT, label: 'Status', container: 'custpage_grp_filter' }), C.LIST.STATUS, f.status);
        listOptions(form.addField({ id: P.DIRECTION, type: ui.FieldType.SELECT, label: 'Direction', container: 'custpage_grp_filter' }), C.LIST.DIRECTION, f.direction);

        form.addFieldGroup({ id: 'custpage_grp_action', label: 'Action' });
        const action = form.addField({ id: P.ACTION, type: ui.FieldType.SELECT, label: 'Action', container: 'custpage_grp_action' });
        [[ACTIONS.SEARCH, 'Refresh list'], [ACTIONS.EXPORT_XML, 'Export Coretax XML (selected form, Ready/Reported rows)'],
            [ACTIONS.EXPORT_CSV, 'Export CSV (all filtered rows)'], [ACTIONS.MARK_REPORTED, 'Mark selected as Reported (enter Bukti Potong No.)'],
            [ACTIONS.MARK_RECEIVED, 'Mark selected as Bukti Potong Received (from customer)'], [ACTIONS.REOPEN, 'Re-open selected (pembetulan)'],
            [ACTIONS.CANCEL, 'Cancel selected']].forEach(([value, text]) => action.addSelectOption({ value, text }));
        const page = form.addField({ id: P.PAGE, type: ui.FieldType.INTEGER, label: 'Page', container: 'custpage_grp_action' });
        page.defaultValue = String(f.page);

        const totals = form.addField({ id: 'custpage_totals', type: ui.FieldType.INLINEHTML, label: 'Totals' });
        totals.defaultValue = totalsHtml(f);

        const list = form.addSublist({ id: P.SUBLIST, type: ui.SublistType.LIST, label: 'Register' });
        list.addMarkAllButtons();
        list.addField({ id: 'sel', type: ui.FieldType.CHECKBOX, label: 'Select' });
        list.addField({ id: 'regid', type: ui.FieldType.TEXT, label: 'ID' }).updateDisplayType({ displayType: ui.FieldDisplayType.HIDDEN });
        [['reglink', 'Register'], ['tran', 'Transaction'], ['entity', 'Counterparty'], ['tin', 'NPWP/NIK/TIN'], ['type', 'Tax Type'],
            ['code', 'Code'], ['kop', 'KOP'], ['facility', 'Facility'], ['tpdate', 'Tax Point'], ['dpp', 'DPP (IDR)'], ['rate', 'Rate %'],
            ['wht', 'PPh (IDR)'], ['status', 'Status'], ['msg', 'Messages']].forEach(([id, label]) => {
            list.addField({ id, type: ui.FieldType.TEXT, label });
        });
        list.addField({ id: 'bpnum', type: ui.FieldType.TEXT, label: 'Bukti Potong No.' }).updateDisplayType({ displayType: ui.FieldDisplayType.ENTRY });
        list.addField({ id: 'bpdate', type: ui.FieldType.DATE, label: 'Bukti Potong Date' }).updateDisplayType({ displayType: ui.FieldDisplayType.ENTRY });

        const paged = search.create({ type: C.RECORD.REGISTER, filters: buildFilters(f), columns: COLUMNS }).runPaged({ pageSize: PAGE_SIZE });
        const pageCount = paged.pageRanges.length;
        page.setHelpText({ help: `Page number (0-based) of ${pageCount} page(s), ${PAGE_SIZE} rows each.` });
        if (pageCount > 0) {
            const idx = Math.min(f.page, pageCount - 1);
            const regUrl = (id) => url.resolveRecord({ recordType: C.RECORD.REGISTER, recordId: id });
            const tranUrl = (id) => url.resolveRecord({ recordType: 'transaction', recordId: id });
            paged.fetch({ index: idx }).data.forEach((r, i) => {
                const row = toRow(r);
                const set = (id, value) => { if (value !== '' && value !== null && value !== undefined) { list.setSublistValue({ id, line: i, value: String(value) }); } };
                set('regid', row.id);
                set('reglink', `<a href="${escapeHtml(regUrl(row.id))}">${escapeHtml(row.id)}</a>`);
                set('tran', row.tranRef ? `<a href="${escapeHtml(tranUrl(row.tranRef))}">${escapeHtml(row.tranId)}</a>` : '');
                set('entity', escapeHtml(row.entityName));
                set('tin', escapeHtml(row.tin));
                set('type', escapeHtml(row.typeName));
                set('code', escapeHtml(row.codeName));
                set('kop', escapeHtml(row.kop));
                set('facility', escapeHtml(row.facility === 'NONE' ? '' : `${row.facility} ${row.certNumber}`));
                set('tpdate', escapeHtml(row.taxPointDate));
                set('dpp', escapeHtml(format.format({ value: row.dppIdr, type: format.Type.CURRENCY })));
                set('rate', escapeHtml(row.rate));
                set('wht', escapeHtml(format.format({ value: row.whtIdr, type: format.Type.CURRENCY })));
                set('status', escapeHtml(row.statusText));
                set('msg', escapeHtml(row.messages).replace(/\n/g, '<br>'));
                set('bpnum', row.bpNumber);
                if (row.bpDate) { set('bpdate', format.format({ value: config.fromIso(row.bpDate), type: format.Type.DATE })); }
            });
        }
        form.addSubmitButton({ label: 'Run Action' });
        return form;
    };

    const headerFor = (f) => {
        const setup = f.subsidiary ? config.getSetup(f.subsidiary) : null;
        return { tin: setup ? setup.npwp : '', nitku: setup ? setup.nitku : '' };
    };

    const exportFile = (context, f, kind) => {
        const rows = allRows(f).filter((r) => r.status !== 'CANCELLED');
        if (kind === ACTIONS.EXPORT_CSV) {
            context.response.writeFile({
                file: file.create({ name: `PPh_${f.year}${String(f.month).padStart(2, '0')}.csv`, fileType: file.Type.CSV, contents: coretax.buildCsv(rows) }),
                isInline: false
            });
            return null;
        }
        const formKey = f.form ? lists.keyOf(C.LIST.FORM, f.form, C.VAL.FORM) : null;
        if (!formKey) {
            return { type: 'ERROR', title: 'Select a form', message: 'Coretax XML is generated per form: select BPPU, BPNR or BP21 in the Form filter.' };
        }
        if (!f.subsidiary) {
            return { type: 'ERROR', title: 'Select a subsidiary', message: 'Coretax XML is generated per withholder (NPWP): select a subsidiary.' };
        }
        const eligible = rows.filter((r) => r.direction !== 'SALES_WITHHELD' && (r.status === 'READY' || r.status === 'REPORTED'));
        const header = headerFor(f);
        const issues = coretax.validateRows(eligible, header);
        if (!eligible.length) {
            return { type: 'WARNING', title: 'Nothing to export', message: 'No Ready or Reported rows for this form and period. Rows in Draft need attention first (see Messages).' };
        }
        if (issues.length) {
            return { type: 'ERROR', title: 'Fix these issues before exporting', message: issues.slice(0, 20).map((i) => escapeHtml(i.message)).join('<br>') };
        }
        context.response.writeFile({
            file: file.create({
                name: `Coretax_${formKey}_${header.tin}_${f.year}${String(f.month).padStart(2, '0')}.xml`,
                fileType: file.Type.XMLDOC,
                contents: coretax.buildXml(formKey, eligible, header)
            }),
            isInline: false
        });
        return null;
    };

    const TRANSITIONS = Object.freeze({
        [ACTIONS.MARK_REPORTED]: { from: ['READY', 'DRAFT'], to: 'REPORTED', needsBp: true },
        [ACTIONS.MARK_RECEIVED]: { from: ['AWAITING_BP'], to: 'BP_RECEIVED', needsBp: true },
        [ACTIONS.REOPEN]: { from: ['REPORTED', 'BP_RECEIVED', 'CANCELLED'], to: null, needsBp: false },
        [ACTIONS.CANCEL]: { from: ['DRAFT', 'READY', 'AWAITING_BP'], to: 'CANCELLED', needsBp: false }
    });

    const updateRows = (request, action) => {
        const t = TRANSITIONS[action];
        const n = request.getLineCount({ group: P.SUBLIST });
        let ok = 0;
        const errors = [];
        for (let i = 0; i < n; i++) {
            if (request.getSublistValue({ group: P.SUBLIST, name: 'sel', line: i }) !== 'T') { continue; }
            const id = idParam(request.getSublistValue({ group: P.SUBLIST, name: 'regid', line: i }));
            if (!id) { continue; }
            const bpNumber = str(request.getSublistValue({ group: P.SUBLIST, name: 'bpnum', line: i })).trim().substring(0, 100);
            const bpDate = str(request.getSublistValue({ group: P.SUBLIST, name: 'bpdate', line: i }));
            const current = search.lookupFields({ type: C.RECORD.REGISTER, id, columns: [R.STATUS, R.DIRECTION, R.MESSAGES] });
            const statusKey = lists.keyOf(C.LIST.STATUS, current[R.STATUS][0] && current[R.STATUS][0].value, C.VAL.STATUS);
            if (t.from.indexOf(statusKey) < 0) {
                errors.push(`Register ${id}: status ${statusKey || '-'} cannot be changed with this action.`);
                continue;
            }
            if (action === ACTIONS.MARK_REPORTED && statusKey === 'DRAFT') {
                errors.push(`Register ${id}: resolve the validation messages first (status Draft).`);
                continue;
            }
            if (t.needsBp && (!bpNumber || !bpDate)) {
                errors.push(`Register ${id}: enter the Bukti Potong number and date.`);
                continue;
            }
            let to = t.to;
            if (action === ACTIONS.REOPEN) {
                const dir = lists.keyOf(C.LIST.DIRECTION, current[R.DIRECTION][0] && current[R.DIRECTION][0].value, C.VAL.DIRECTION);
                to = dir === 'SALES_WITHHELD' ? 'AWAITING_BP' : (current[R.MESSAGES] ? 'DRAFT' : 'READY');
            }
            const values = { [R.STATUS]: lists.idOf(C.LIST.STATUS, C.VAL.STATUS[to]) };
            if (t.needsBp) {
                values[R.BP_NUMBER] = bpNumber;
                values[R.BP_DATE] = format.parse({ value: bpDate, type: format.Type.DATE });
            }
            record.submitFields({ type: C.RECORD.REGISTER, id, values, options: { enableSourcing: false, ignoreMandatoryFields: true } });
            ok += 1;
            if (runtime.getCurrentScript().getRemainingUsage() < 50) {
                errors.push('Stopped early to stay within governance limits; run the action again for the remaining rows.');
                break;
            }
        }
        log.audit({ title: 'IDWHT register update', details: `action=${action} updated=${ok} errors=${errors.length}` });
        return errors.length
            ? { type: 'WARNING', title: `${ok} row(s) updated`, message: errors.slice(0, 20).map(escapeHtml).join('<br>') }
            : { type: 'CONFIRMATION', title: 'Updated', message: `${ok} row(s) updated.` };
    };

    const onRequest = (context) => {
        const { request, response } = context;
        const f = readParams(request.parameters);
        if (request.method === 'GET') {
            response.writePage(buildForm(f));
            return;
        }
        const action = str(request.parameters[P.ACTION]) || ACTIONS.SEARCH;
        let notice = null;
        if (action === ACTIONS.EXPORT_CSV || action === ACTIONS.EXPORT_XML) {
            notice = exportFile(context, f, action);
            if (!notice) { return; } // file written
        } else if (TRANSITIONS[action]) {
            notice = updateRows(request, action);
        }
        if (!notice) {
            redirect.toSuitelet({
                scriptId: runtime.getCurrentScript().id,
                deploymentId: runtime.getCurrentScript().deploymentId,
                parameters: {
                    [P.SUBSIDIARY]: f.subsidiary, [P.MONTH]: f.month, [P.YEAR]: f.year, [P.FORM]: f.form,
                    [P.STATUS]: f.status, [P.DIRECTION]: f.direction, [P.PAGE]: f.page
                }
            });
            return;
        }
        response.writePage(buildForm(f, { type: message.Type[notice.type], title: notice.title, message: notice.message }));
    };

    return { onRequest };
});
