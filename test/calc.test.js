'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./amd_loader');

const calc = load('idwht_calc');
const { ROUNDING, METHOD, FACILITY } = calc;

test('round: modes and negatives', () => {
    assert.equal(calc.round(1234.5, 0, ROUNDING.DOWN), 1234);
    assert.equal(calc.round(1234.5, 0, ROUNDING.HALF_UP), 1235);
    assert.equal(calc.round(1234.01, 0, ROUNDING.UP), 1235);
    assert.equal(calc.round(-1234.5, 0, ROUNDING.DOWN), -1234);
    assert.equal(calc.round(0.1 * 3, 1, ROUNDING.DOWN), 0.3);
    assert.equal(calc.round(-0.0001, 2), 0);
});

test('PPh 23 services 2% on IDR, VAT-exclusive base, default Round-Up and explicit Round-Down', () => {
    const r = calc.computeCode({ base: 10000050, isIdr: true, method: METHOD.FLAT, rate: 2 });
    assert.equal(r.wht, 200001);
    assert.equal(r.whtIdr, 200001);
    assert.equal(r.dppIdr, 10000050);
    assert.equal(r.posted, true);
    const up = calc.computeCode({ base: 1234567, isIdr: true, method: METHOD.FLAT, rate: 2 });
    assert.equal(up.wht, 24692); // 24691.34 -> default Round-Up
    const down = calc.computeCode({ base: 1234567, isIdr: true, method: METHOD.FLAT, rate: 2, rounding: ROUNDING.DOWN });
    assert.equal(down.wht, 24691);
});

test('PPh 23 without NPWP: 100% higher (4%)', () => {
    const r = calc.computeCode({ base: 1000000, isIdr: true, method: METHOD.FLAT, rate: 2, surchargePercent: 100, surchargeApplies: true });
    assert.equal(r.wht, 40000);
    assert.equal(r.rate, 4);
    assert.equal(r.surchargeApplied, true);
});

test('PPh 21 non-employee: 50% DPP x Article 17 progressive', () => {
    // Gross 10,000,000 -> DPP 5,000,000 -> 5% = 250,000
    const a = calc.computeCode({ base: 10000000, isIdr: true, method: METHOD.PROGRESSIVE, dppPercent: 50 });
    assert.equal(a.dppIdr, 5000000);
    assert.equal(a.wht, 250000);
    // Gross 200,000,000 -> DPP 100,000,000 -> 60M*5% + 40M*15% = 3,000,000 + 6,000,000
    const b = calc.computeCode({ base: 200000000, isIdr: true, method: METHOD.PROGRESSIVE, dppPercent: 50 });
    assert.equal(b.wht, 9000000);
    // Without NPWP/NIK: +20%
    const c = calc.computeCode({ base: 10000000, isIdr: true, method: METHOD.PROGRESSIVE, dppPercent: 50, surchargePercent: 20, surchargeApplies: true });
    assert.equal(c.wht, 300000);
});

test('progressive tax across all Article 17 brackets', () => {
    // 6,000,000,000: 60M*5% + 190M*15% + 250M*25% + 4.5B*30% + 1B*35%
    const expected = 3000000 + 28500000 + 62500000 + 1350000000 + 350000000;
    assert.equal(calc.progressiveTax(6000000000), expected);
    assert.equal(calc.progressiveTax(-60000000), -3000000);
});

test('PPh 26 with tax treaty (SKD/DGT) rate replaces 20%', () => {
    const r = calc.computeCode({ base: 100000000, isIdr: true, method: METHOD.FLAT, rate: 20, facility: FACILITY.TREATY, facilityRate: 10, surchargePercent: 100, surchargeApplies: true });
    assert.equal(r.wht, 10000000);
    assert.equal(r.surchargeApplied, false);
});

test('SKB: reported with zero tax and not posted', () => {
    const r = calc.computeCode({ base: 5000000, isIdr: true, method: METHOD.FLAT, rate: 2, facility: FACILITY.SKB });
    assert.equal(r.wht, 0);
    assert.equal(r.posted, false);
    assert.equal(r.dppIdr, 5000000);
});

test('DTP: tax computed for reporting but not posted', () => {
    const r = calc.computeCode({ base: 5000000, isIdr: true, method: METHOD.FLAT, rate: 2, facility: FACILITY.DTP });
    assert.equal(r.wht, 100000);
    assert.equal(r.posted, false);
});

test('gross-up (PPh ditanggung): net received equals agreed amount', () => {
    const r = calc.computeCode({ base: 9800000, isIdr: true, method: METHOD.FLAT, rate: 2, grossUp: true });
    assert.equal(r.base, 10000000);
    assert.equal(r.wht, 200000);
    assert.equal(r.base - r.wht, 9800000);
    assert.equal(r.grossUpAmount, 200000);
    const p = calc.computeCode({ base: 9500000, isIdr: true, method: METHOD.PROGRESSIVE, dppPercent: 50, grossUp: true });
    assert.ok(Math.abs(p.base - p.wht - 9500000) <= 1);
});

test('foreign currency: posting in USD, reporting in IDR at Kurs Pajak', () => {
    const r = calc.computeCode({ base: 1000, isIdr: false, kurs: 15750.25, method: METHOD.FLAT, rate: 20 });
    assert.equal(r.wht, 200);
    assert.equal(r.baseIdr, 15750250);
    assert.equal(r.whtIdr, 3150050);
    assert.throws(() => calc.computeCode({ base: 1000, isIdr: false, kurs: 0, method: METHOD.FLAT, rate: 2 }));
});

test('credit notes: negative base mirrors positive', () => {
    const r = calc.computeCode({ base: -1234567, isIdr: true, method: METHOD.FLAT, rate: 2 });
    assert.equal(r.wht, -24692);
});

test('allocate: parts sum exactly to the total', () => {
    const parts = calc.allocate(1001, [1, 1, 1], 0);
    assert.equal(parts.reduce((a, b) => a + b, 0), 1001);
    assert.equal(JSON.stringify(calc.allocate(10, [0, 0], 0)), '[0,0]');
    const p2 = calc.allocate(33.33, [100, -10, 50], 2);
    assert.equal(Math.round(p2.reduce((a, b) => a + b, 0) * 100) / 100, 33.33);
});

test('parseBrackets validation', () => {
    assert.throws(() => calc.parseBrackets('[{"upTo":100,"rate":5}]'));
    assert.throws(() => calc.parseBrackets([{ upTo: 100, rate: 5 }, { upTo: 50, rate: 10 }, { upTo: null, rate: 20 }]));
    const b = calc.parseBrackets('[{"upTo":100,"rate":5},{"upTo":null,"rate":10}]');
    assert.equal(calc.progressiveTax(150, b), 10);
});

test('roundTo: examples of the rounding configuration', () => {
    const { roundTo } = calc;
    // precision 1, Round-Up
    assert.equal(roundTo(1.1, ROUNDING.UP, 1), 2);
    assert.equal(roundTo(1.7, ROUNDING.UP, 1), 2);
    assert.equal(roundTo(2.3, ROUNDING.UP, 1), 3);
    assert.equal(roundTo(2.7, ROUNDING.UP, 1), 3);
    // precision 10
    assert.equal(roundTo(111.12, ROUNDING.UP, 10), 120);
    assert.equal(roundTo(111.12, ROUNDING.DOWN, 10), 110);
    // precision 0.01
    assert.equal(roundTo(111.123, ROUNDING.UP, 0.01), 111.13);
    assert.equal(roundTo(111.123, ROUNDING.DOWN, 0.01), 111.12);
    assert.equal(roundTo(111.123, ROUNDING.HALF_UP, 0.01), 111.12);
    assert.equal(roundTo(111.125, ROUNDING.HALF_UP, 0.01), 111.13);
    // exact multiples are never moved, no rounding leaves the value as is
    assert.equal(roundTo(120, ROUNDING.UP, 10), 120);
    assert.equal(roundTo(111.1, ROUNDING.UP, 0.01), 111.1);
    assert.equal(roundTo(111.123, ROUNDING.NONE, 10), 111.123);
    // credits mirror debits, large amounts keep precision
    assert.equal(roundTo(-111.12, ROUNDING.UP, 10), -120);
    assert.equal(roundTo(123456789012.4, ROUNDING.DOWN, 1), 123456789012);
});

test('computeCode applies rounding method and precision to the WHT amount', () => {
    const base = { base: 5556.15, isIdr: true, txnDecimals: 2, method: METHOD.FLAT, rate: 2 }; // tax 111.123
    assert.equal(calc.computeCode({ ...base, rounding: ROUNDING.UP, roundingPrecision: 0.01 }).wht, 111.13);
    assert.equal(calc.computeCode({ ...base, rounding: ROUNDING.DOWN, roundingPrecision: 0.01 }).wht, 111.12);
    assert.equal(calc.computeCode({ ...base, rounding: ROUNDING.UP, roundingPrecision: 10 }).wht, 120);
    assert.equal(calc.computeCode({ ...base, rounding: ROUNDING.DOWN, roundingPrecision: 10 }).wht, 110);
    assert.equal(calc.computeCode({ ...base, rounding: ROUNDING.UP, roundingPrecision: 1 }).wht, 112);
    assert.equal(calc.computeCode({ ...base, rounding: ROUNDING.NONE }).wht, 111.12);
    // 0-decimal IDR ledger with 0.01 precision: fitted to whole Rupiah with the same method
    assert.equal(calc.computeCode({ ...base, base: 5556, txnDecimals: 0, rounding: ROUNDING.UP, roundingPrecision: 0.01 }).wht, 112);
});
