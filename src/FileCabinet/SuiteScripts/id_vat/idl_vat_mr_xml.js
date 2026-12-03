/**
 * idl_vat_mr_xml.js
 * Indonesia Localization - Coretax XML generator. Processes one IDL Coretax XML Request: runs the saved search of
 * its service type with the request filters, builds the XML (idl_vat_xml), saves the file(s) in the folder of the
 * IDL Setup and e-mails them to the requester. Afterwards it starts itself again for the oldest Pending request.
 *
 * Parameter custscript_idl_mr_xml_queue: request ID (blank = oldest Pending request).
 *
 * @NApiVersion 2.1
 * @NScriptType MapReduceScript
 * @NModuleScope SameAccount
 */
define(['N/runtime', 'N/search', 'N/record', 'N/file', 'N/email', 'N/task', 'N/format', 'N/log', './lib/idl_vat_constants',
    './lib/idl_vat_config', './lib/idl_vat_xml', '../id_wht/lib/idwht_lists'],
(runtime, search, record, file, email, task, format, log, C, config, xml, lists) => {

    const Q = C.QUEUE;
    const S = C.VAL.QUEUE_STATUS;
    const status = (key) => lists.idOf(C.LIST.QUEUE_STATUS, S[key]);
    const str = (v) => (v === null || v === undefined ? '' : String(v));

    const update = (id, values) => record.submitFields({ type: C.RECORD.QUEUE, id, values, options: { ignoreMandatoryFields: true } });

    const oldestPending = (exceptId) => {
        const filters = [[Q.STATUS, 'anyof', status('PENDING')], 'AND', ['isinactive', 'is', 'F']];
        if (exceptId) { filters.push('AND', ['internalid', 'noneof', exceptId]); }
        const rows = search.create({ type: C.RECORD.QUEUE, filters, columns: [search.createColumn({ name: 'internalid', sort: search.Sort.ASC })] })
            .run().getRange({ start: 0, end: 1 });
        return rows.length ? rows[0].id : '';
    };

    const getInputData = () => {
        const id = str(runtime.getCurrentScript().getParameter({ name: C.SCRIPT.MR_XML_PARAM_QUEUE })) || oldestPending();
        if (!id) { return []; }
        const v = search.lookupFields({ type: C.RECORD.QUEUE, id, columns: [Q.STATUS] });
        const current = v[Q.STATUS] && v[Q.STATUS][0] ? v[Q.STATUS][0].value : '';
        if (current && current !== status('PENDING')) { return []; }
        update(id, { [Q.STATUS]: status('PROCESSING'), [Q.MESSAGE]: '' });
        return [id];
    };

    const map = (context) => { context.write({ key: context.value, value: context.value }); };

    /** Search filters of a request (appended to the filters of the saved search). */
    const requestFilters = (q) => {
        const f = [];
        const add = (expr) => { if (f.length) { f.push('AND'); } f.push(expr); };
        if (q.transaction) {
            add(['internalid', 'anyof', q.transaction]);
            return f;
        }
        if (config.isOneWorld()) { add(['subsidiary', 'anyof', q.subsidiary]); }
        if (q.dateFrom) { add([C.BODY.TAXPOINT_DATE, 'onorafter', q.dateFrom]); }
        if (q.dateTo) { add([C.BODY.TAXPOINT_DATE, 'onorbefore', q.dateTo]); }
        if (q.entity) { add(['entity', 'anyof', q.entity]); }
        if (q.department) { add(['department', 'anyof', q.department]); }
        if (q.cls) { add(['class', 'anyof', q.cls]); }
        if (q.location) { add(['location', 'anyof', q.location]); }
        return f;
    };

    const inDocRange = (docNumber, from, to) => {
        const cmp = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
        return (!from || cmp(docNumber, from) >= 0) && (!to || cmp(docNumber, to) <= 0);
    };

    const reduce = (context) => {
        const id = context.key;
        const r = record.load({ type: C.RECORD.QUEUE, id });
        const g = (f) => r.getValue(f);
        const fmt = (d) => (d ? format.format({ value: d, type: format.Type.DATE }) : '');
        const q = {
            serviceType: g(Q.SERVICE_TYPE), subsidiary: g(Q.SUBSIDIARY), transaction: g(Q.TRANSACTION),
            dateFrom: fmt(g(Q.DATE_FROM)), dateTo: fmt(g(Q.DATE_TO)), entity: g(Q.ENTITY),
            department: g(Q.DEPARTMENT), cls: g(Q.CLASS), location: g(Q.LOCATION),
            docFrom: str(g(Q.DOCNUM_FROM)).trim(), docTo: str(g(Q.DOCNUM_TO)).trim(),
            max: Number(g(Q.MAX_PER_FILE)) || 0, requestedBy: g(Q.REQUESTED_BY)
        };
        const st = config.getServiceType(q.serviceType);
        if (!st) { throw new Error('The service type of this request does not exist or is inactive.'); }
        if (!st.search) { throw new Error(`Service type ${st.name} has no saved search.`); }
        const setup = config.getSetup(q.subsidiary);
        if (!setup || !setup.npwp) { throw new Error('Enter the NPWP of the subsidiary in the IDL Setup.'); }
        if (!setup.xmlFolder) { throw new Error('Set the Coretax XML Folder ID in the IDL Setup.'); }
        if (!q.transaction && !q.dateFrom && !q.dateTo) { throw new Error('Enter a tax date range or a single transaction.'); }

        const s = search.load({ id: st.search });
        const extra = requestFilters(q);
        s.filterExpression = s.filterExpression.length ? [s.filterExpression, 'AND', extra] : extra;
        const labels = s.columns.map((c) => str(c.label).trim());
        const check = xml.checkLabels(labels, st);
        if (check.errors.length) { throw new Error(`Saved search ${st.search}: ${check.errors.join(' ')}`); }

        const docColumn = search.createColumn({ name: 'tranid' });
        s.columns = s.columns.concat([docColumn]);
        const rows = [];
        const paged = s.runPaged({ pageSize: 1000 });
        paged.pageRanges.forEach((range) => {
            paged.fetch({ index: range.index }).data.forEach((res) => {
                if ((q.docFrom || q.docTo) && !inDocRange(res.getValue(docColumn), q.docFrom, q.docTo)) { return; }
                const values = {};
                labels.forEach((l, i) => { values[l] = res.getValue(s.columns[i]); });
                rows.push({ id: res.id, values });
            });
        });

        if (!rows.length) {
            update(id, { [Q.STATUS]: status('NO_DATA'), [Q.COUNT]: 0, [Q.MESSAGE]: check.warnings.join('\n') });
            return;
        }
        const built = xml.build({ serviceType: st, labels, rows, sellerTin: setup.npwp, maxPerFile: q.max || setup.xmlMaxPerFile });
        const stamp = format.format({ value: new Date(), type: format.Type.DATETIMETZ }).replace(/[^0-9]/g, '').slice(0, 14);
        const saved = built.files.map((f, i) => {
            const name = `${st.code}_${setup.npwp}_${stamp}${built.files.length > 1 ? `_${i + 1}` : ''}_${id}.xml`;
            const fileId = file.create({ name, fileType: file.Type.XMLDOC, contents: f.xml, folder: Number(setup.xmlFolder) }).save();
            return { name, fileId };
        });
        update(id, {
            [Q.STATUS]: status('DONE'),
            [Q.COUNT]: built.count,
            [Q.FILES]: saved.map((f) => `${f.name} (file ${f.fileId})`).join('\n'),
            [Q.MESSAGE]: check.warnings.join('\n')
        });
        const recipient = q.requestedBy;
        if (recipient) {
            try {
                email.send({
                    author: Number(setup.xmlSender || recipient),
                    recipients: [Number(recipient)],
                    subject: `Coretax ${st.name}: ${built.count} document(s)`,
                    body: `The Coretax XML request ${id} produced ${saved.length} file(s):\n${saved.map((f) => f.name).join('\n')}`,
                    attachments: saved.map((f) => file.load({ id: f.fileId })),
                    relatedRecords: { customRecord: { id: Number(id), recordType: C.RECORD.QUEUE } }
                });
            } catch (e) {
                log.error({ title: `Coretax XML ${id}: e-mail not sent`, details: e.message });
            }
        }
    };

    const summarize = (summary) => {
        let failed = '';
        const report = (stage) => (key, err) => {
            let message = err;
            try { message = JSON.parse(err).message || err; } catch (e) { /* plain text */ }
            log.error({ title: `Coretax XML ${stage} ${key}`, details: message });
            if (stage === 'reduce') {
                failed = key;
                try { update(key, { [Q.STATUS]: status('ERROR'), [Q.MESSAGE]: String(message).slice(0, 3900) }); } catch (e) { /* ignore */ }
            }
            return true;
        };
        if (summary.inputSummary.error) { log.error({ title: 'Coretax XML input', details: summary.inputSummary.error }); }
        summary.mapSummary.errors.iterator().each(report('map'));
        summary.reduceSummary.errors.iterator().each(report('reduce'));
        // Next request, if any (each deployment runs one request at a time).
        const next = oldestPending(failed);
        if (next) {
            try {
                task.create({ taskType: task.TaskType.MAP_REDUCE, scriptId: C.SCRIPT.MR_XML, params: { [C.SCRIPT.MR_XML_PARAM_QUEUE]: next } }).submit();
            } catch (e) {
                log.audit({ title: 'Coretax XML', details: `Request ${next} waits for a free generator: ${e.message}` });
            }
        }
    };

    return { getInputData, map, reduce, summarize };
});
