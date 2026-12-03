'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./amd_loader');

// Results come from another VM realm: compare as plain JSON.
const deq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

const X = load('id_vat/lib/idl_vat_xml');

const FK = {
    rootNode: 'TaxInvoiceBulk', listNode: 'ListOfTaxInvoice', docNode: 'TaxInvoice', itemListNode: 'ListOfGoodService', itemNode: 'GoodService',
    headSequence: 'TaxInvoiceDate, TaxInvoiceOpt, TrxCode, AddInfo, RefDesc, BuyerTin, BuyerName, ListOfGoodService',
    itemSequence: 'Opt, Code, Name, Price, Qty, TaxBase, VAT',
    rootAttributes: 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"', tinInRoot: true, groupLabel: ''
};
const labels = ['TaxInvoiceDate', 'TaxInvoiceOpt', 'TrxCode', 'RefDesc', 'BuyerName', 'BuyerTin', 'Memo', '_Key', '[Item] Name', '[Item] Price', '[Item] Qty', '[Item] VAT'];
const row = (id, name, price) => ({ id, values: { TaxInvoiceDate: '2026-12-01', TaxInvoiceOpt: 'Normal', TrxCode: '04', RefDesc: `INV/${id}`,
    BuyerName: 'PT A & B <Tbk>', BuyerTin: '0123456789012345', Memo: 'x', _Key: id, '[Item] Name': name, '[Item] Price': price, '[Item] Qty': 1, '[Item] VAT': '' } });

test('nodes follow the configured sequence, empty nodes are written, extra columns are not', () => {
    const r = X.build({ serviceType: FK, labels, rows: [row('1', 'A', 100), row('1', 'B', 200), row('2', 'C', 5)], sellerTin: '0999999999999999' });
    assert.equal(r.count, 2);
    const xml = r.files[0].xml;
    assert.match(xml, /^<\?xml version="1.0" encoding="utf-8"\?>\n<TaxInvoiceBulk xmlns:xsi=/);
    assert.match(xml, /<TIN>0999999999999999<\/TIN>/);
    const first = xml.split('<TaxInvoice>')[1];
    const order = ['TaxInvoiceDate', 'TaxInvoiceOpt', 'TrxCode', 'AddInfo', 'RefDesc', 'BuyerTin', 'BuyerName', 'ListOfGoodService'];
    const pos = order.map((n) => first.indexOf(`<${n}`));
    deq(pos.slice().sort((a, b) => a - b), pos);
    assert.match(first, /<AddInfo\/>/);
    assert.match(first, /<BuyerName>PT A &amp; B &lt;Tbk&gt;<\/BuyerName>/);
    assert.doesNotMatch(xml, /Memo|_Key/);
    assert.equal((first.split('</TaxInvoice>')[0].match(/<GoodService>/g) || []).length, 2);
    assert.match(first, /<Code\/>/);
    assert.match(first, /<VAT\/>/);
    deq(r.files[0].ids, ['1', '2']);
});

test('max documents per file splits the output', () => {
    const r = X.build({ serviceType: FK, labels, rows: [row('1', 'A', 1), row('2', 'B', 1), row('3', 'C', 1)], sellerTin: '1', maxPerFile: 2 });
    deq(r.files.map((f) => f.count), [2, 1]);
});

test('label check reports unlabeled, duplicate and out-of-sequence columns', () => {
    const c = X.checkLabels(['TaxInvoiceDate', 'TaxInvoiceDate', '', 'Memo', '[Item] Foo', 'Bad Name'], FK);
    assert.equal(c.errors.length, 3);
    assert.ok(c.warnings.some((w) => /Memo/.test(w)));
    assert.ok(c.warnings.some((w) => /\[Item\] Foo/.test(w)));
});

test('control characters are removed', () => {
    assert.equal(X.escapeXml('a\u0001b\'"'), 'ab&apos;&quot;');
});
