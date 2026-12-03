/**
 * idl_vat_xml.js
 * Builds Coretax bulk XML (e-Faktur TaxInvoiceBulk, Dokumen Lain, Retur) from saved-search rows - no N/ dependencies.
 *
 * Configurable without code (IDL Coretax Service Type + saved search):
 *  - each search column LABEL is the XML node name; labels starting with "[Item] " fill the item node;
 *  - labels starting with "_" are helper columns and are never written (e.g. "_Key" to group rows into documents);
 *  - the document / item node SEQUENCE comes from the service type, in Coretax XSD order. Every node of the
 *    sequence is written - empty when the search has no value - so the file stays schema-valid. Columns that are
 *    not in the sequence are not written (reported as messages), so helper or debugging columns never leak.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], () => {

    const ITEM_PREFIX = '[Item] ';
    const NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

    /** Escapes text for XML and removes characters XML 1.0 does not allow. */
    const escapeXml = (value) => String(value === null || value === undefined ? '' : value)
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const splitList = (text) => String(text || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);

    const isHelper = (label) => String(label).charAt(0) === '_';
    const isItem = (label) => String(label).indexOf(ITEM_PREFIX) === 0;
    const itemName = (label) => String(label).slice(ITEM_PREFIX.length).trim();

    /**
     * Checks the labels of a search against a service type.
     * @param {string[]} labels - column labels in search order
     * @param {object} st - {headSequence, itemSequence, itemNode, groupLabel}
     * @returns {{errors:string[], warnings:string[]}}
     */
    const checkLabels = (labels, st) => {
        const errors = [];
        const warnings = [];
        const seen = {};
        labels.forEach((l) => {
            if (!l) { errors.push('A search column has no label: every column needs the XML node name as its label.'); return; }
            if (seen[l]) { errors.push(`Column label "${l}" is used twice.`); }
            seen[l] = true;
            if (isHelper(l)) { return; }
            const name = isItem(l) ? itemName(l) : l;
            if (!NAME_RE.test(name)) { errors.push(`Column label "${l}" is not a valid XML node name.`); }
            if (isItem(l) && !st.itemNode) { errors.push(`Column "${l}" is an item column but the service type has no item node.`); }
        });
        const head = splitList(st.headSequence);
        const items = splitList(st.itemSequence);
        if (head.length) {
            labels.filter((l) => l && !isHelper(l) && !isItem(l) && head.indexOf(l) < 0)
                .forEach((l) => warnings.push(`Column "${l}" is not in the document node sequence and is not exported.`));
        }
        if (items.length) {
            labels.filter((l) => l && isItem(l) && items.indexOf(itemName(l)) < 0)
                .forEach((l) => warnings.push(`Column "${l}" is not in the item node sequence and is not exported.`));
        }
        if (st.groupLabel && labels.indexOf(st.groupLabel) < 0) {
            errors.push(`The document key column "${st.groupLabel}" is not in the search.`);
        }
        return { errors, warnings };
    };

    /**
     * Groups rows into documents.
     * @param {Array<{id:string, values:object}>} rows - values keyed by column label
     * @param {string} groupLabel - '' = group by transaction internal ID
     * @returns {Array<{key:string, head:object, items:object[], ids:string[]}>}
     */
    const groupDocuments = (rows, groupLabel) => {
        const docs = [];
        const index = {};
        rows.forEach((r) => {
            const key = String(groupLabel ? r.values[groupLabel] : r.id);
            let doc = index[key];
            if (!doc) {
                doc = { key, head: r.values, items: [], ids: [] };
                index[key] = doc;
                docs.push(doc);
            }
            if (doc.ids.indexOf(String(r.id)) < 0) { doc.ids.push(String(r.id)); }
            const item = {};
            let hasItem = false;
            Object.keys(r.values).forEach((l) => {
                if (isItem(l)) { item[itemName(l)] = r.values[l]; hasItem = true; }
            });
            if (hasItem) { doc.items.push(item); }
        });
        return docs;
    };

    const node = (name, value, pad) => {
        const v = value === null || value === undefined ? '' : String(value).trim();
        return v === '' ? `${pad}<${name}/>` : `${pad}<${name}>${escapeXml(v)}</${name}>`;
    };

    /** Node names in output order: the configured sequence, or the column order when none is configured. */
    const orderOf = (sequence, available) => (sequence.length ? sequence : available);

    const renderDocument = (doc, st, labels) => {
        const headSeq = splitList(st.headSequence);
        const itemSeq = splitList(st.itemSequence);
        const headNames = orderOf(headSeq, labels.filter((l) => l && !isHelper(l) && !isItem(l)));
        const itemNames = orderOf(itemSeq, labels.filter((l) => l && isItem(l)).map(itemName));
        const out = [`    <${st.docNode}>`];
        const renderItems = () => {
            if (!st.itemListNode || !st.itemNode) { return; }
            out.push(`      <${st.itemListNode}>`);
            doc.items.forEach((it) => {
                out.push(`        <${st.itemNode}>`);
                itemNames.forEach((n) => out.push(node(n, it[n], '          ')));
                out.push(`        </${st.itemNode}>`);
            });
            out.push(`      </${st.itemListNode}>`);
        };
        let itemsDone = false;
        headNames.forEach((n) => {
            if (n === st.itemListNode) { renderItems(); itemsDone = true; return; }
            out.push(node(n, doc.head[n], '      '));
        });
        if (!itemsDone) { renderItems(); }
        out.push(`    </${st.docNode}>`);
        return out.join('\n');
    };

    /**
     * Builds the XML file(s).
     * @param {object} p
     * @param {object} p.serviceType - {rootNode, listNode, docNode, itemListNode, itemNode, headSequence, itemSequence,
     *                                   rootAttributes, tinInRoot, groupLabel}
     * @param {string[]} p.labels - search column labels in search order
     * @param {Array<{id:string, values:object}>} p.rows
     * @param {string} p.sellerTin - 16-digit NPWP written under the root when tinInRoot
     * @param {number} [p.maxPerFile] - documents per file, 0 = no limit
     * @returns {{files:Array<{xml:string, count:number, ids:string[]}>, count:number}} ids = transaction internal IDs
     */
    const build = (p) => {
        const st = p.serviceType;
        ['rootNode', 'listNode', 'docNode'].forEach((k) => {
            if (!st[k] || !NAME_RE.test(st[k])) { throw new Error(`The service type has no valid ${k}.`); }
        });
        const docs = groupDocuments(p.rows || [], st.groupLabel);
        const max = Math.max(0, parseInt(p.maxPerFile, 10) || 0) || docs.length || 1;
        const files = [];
        for (let i = 0; i < docs.length; i += max) {
            const chunk = docs.slice(i, i + max);
            const attrs = st.rootAttributes ? ` ${String(st.rootAttributes).trim()}` : '';
            const lines = ['<?xml version="1.0" encoding="utf-8"?>', `<${st.rootNode}${attrs}>`];
            if (st.tinInRoot) { lines.push(node('TIN', p.sellerTin, '  ')); }
            lines.push(`  <${st.listNode}>`);
            chunk.forEach((d) => lines.push(renderDocument(d, st, p.labels || [])));
            lines.push(`  </${st.listNode}>`, `</${st.rootNode}>`);
            files.push({ xml: lines.join('\n') + '\n', count: chunk.length, ids: [].concat(...chunk.map((d) => d.ids)) });
        }
        return { files, count: docs.length };
    };

    return { ITEM_PREFIX, escapeXml, splitList, isHelper, isItem, itemName, checkLabels, groupDocuments, build };
});
