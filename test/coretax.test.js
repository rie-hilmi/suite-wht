'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./amd_loader');

const ct = load('idwht_coretax');

const header = { tin: '0123456789012345', nitku: '0123456789012345000000' };
const row = {
    id: 1, form: 'BPPU', month: 11, year: 2026, tin: '0987654321098765', nitku: '0987654321098765000000',
    facility: 'NONE', kop: '24-104-01', dppIdr: 10000000, baseIdr: 10000000, rate: 2, whtIdr: 200000,
    docType: 'INVOICE', docNumber: 'INV/<001>&', docDate: '2026-11-03', taxPointDate: '2026-11-03', tranId: 'BILL-1',
    entityName: '=HYPERLINK("x")'
};

test('BPPU XML is well-formed and escaped', () => {
    const xml = ct.buildXml('BPPU', [row], header);
    assert.match(xml, /<BpuBulk/);
    assert.match(xml, /<TaxObjectCode>24-104-01<\/TaxObjectCode>/);
    assert.match(xml, /INV\/&lt;001&gt;&amp;/);
    assert.match(xml, /<TaxCertificate>N\/A<\/TaxCertificate>/);
    assert.match(xml, /<SP2DNumber \/>/);
});

test('CSV neutralises formula injection', () => {
    const csv = ct.buildCsv([row]);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
});

test('validation catches missing KOP and company identity', () => {
    const issues = ct.validateRows([{ ...row, kop: '' }], { tin: '', nitku: '' });
    assert.equal(issues.length, 3);
});

test('deadlines per PMK 81/2024', () => {
    assert.equal(JSON.stringify(ct.deadlines(12, 2026)), JSON.stringify({ deposit: '2027-01-15', filing: '2027-01-20' }));
    assert.equal(JSON.stringify(ct.deadlines(3, 2026)), JSON.stringify({ deposit: '2026-04-15', filing: '2026-04-20' }));
});

test('facility codes follow the Coretax list', () => {
    const cert = (r) => (ct.buildXml(r.form || 'BPPU', [{ certNumber: 'X1', ...row, ...r }], header).match(/<TaxCertificate>([^<]*)</) || [])[1];
    assert.equal(cert({ facility: 'PP55' }), 'PP23');
    assert.equal(cert({ facility: 'SKB', article: 'PPH23' }), 'TaxExAr23');
    assert.equal(cert({ facility: 'SKB', article: 'PPH22' }), 'TaxExAr22');
    assert.equal(cert({ facility: 'SKB', article: 'PPH4_2', kop: '28-401-01' }), 'TaxExIntDep');
    assert.equal(cert({ facility: 'SKB', article: 'PPH4_2', kop: '28-405-01' }), 'TaxExIntPhtb');
    assert.equal(cert({ facility: 'ETC' }), 'ETC');
    assert.equal(cert({ facility: 'DTP' }), 'DTP');
    assert.equal(ct.DOCUMENT_CODE.OTHER, 'Other');
});

test('facility not allowed on the form or without a Coretax SKB code is reported', () => {
    const v = (r) => ct.validateRows([{ ...row, certNumber: 'X1', ...r }], header).map((i) => i.message).join('|');
    assert.match(v({ facility: 'SKB', article: 'PPH4_2', kop: '28-409-01' }), /no SKB code/);
    assert.match(v({ facility: 'TREATY' }), /cannot be reported on BPPU/);
    assert.match(v({ facility: 'PP55', form: 'BPNR' }), /cannot be reported on BPNR/);
    assert.equal(v({ facility: 'SKB', article: 'PPH23' }), '');
});
