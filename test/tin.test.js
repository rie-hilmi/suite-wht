'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./amd_loader');

const tin = load('idwht_tin');

test('NPWP 16 digits with punctuation', () => {
    const r = tin.validate({ idType: 'NPWP', tin: '0123.4567.8901.2345' });
    assert.equal(r.valid, true);
    assert.equal(r.tin, '0123456789012345');
    assert.equal(r.nitku, '0123456789012345000000');
});

test('legacy 15-digit NPWP is converted', () => {
    const r = tin.validate({ idType: 'NPWP', tin: '01.234.567.8-901.234' });
    assert.equal(r.valid, true);
    assert.equal(r.tin, '0012345678901234');
    assert.equal(r.warnings.length, 2);
});

test('placeholder and wrong-length NPWP are rejected', () => {
    assert.equal(tin.validate({ idType: 'NPWP', tin: '000000000000000' }).valid, false);
    assert.equal(tin.validate({ idType: 'NPWP', tin: '1234' }).valid, false);
});

test('NIK plausibility (female day +40)', () => {
    assert.equal(tin.validate({ idType: 'NIK', tin: '3174054507900001' }).valid, true);
    assert.equal(tin.validate({ idType: 'NIK', tin: '9974051307900001' }).valid, false);
    assert.equal(tin.validate({ idType: 'NIK', tin: '3174053513900001' }).valid, false);
});

test('NITKU must start with the NPWP', () => {
    assert.equal(tin.validate({ idType: 'NPWP', tin: '0123456789012345', nitku: '0123456789012345000001' }).valid, true);
    assert.equal(tin.validate({ idType: 'NPWP', tin: '0123456789012345', nitku: '9999456789012345000001' }).valid, false);
    assert.equal(tin.validate({ idType: 'NPWP', tin: '0123456789012345', nitku: '01234' }).valid, false);
});

test('foreign TIN', () => {
    assert.equal(tin.validate({ idType: 'FOREIGN', tin: 'SG-T12345' }).valid, true);
    assert.equal(tin.validate({ idType: 'FOREIGN', tin: '' }).valid, false);
    assert.equal(tin.validate({ idType: '', tin: '123' }).valid, false);
});
