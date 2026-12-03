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

test('PPh 23 services 2% on IDR, VAT-exclusive base, rounded down', () => {
    const r = calc.computeCode({ base: 10000050, isIdr: true, method: METHOD.FLAT, rate: 2 });
    assert.equal(r.wht, 200001);
    assert.equal(r.whtIdr, 200001);
    assert.equal(r.dppIdr, 10000050);
    assert.equal(r.posted, true);
    const down = calc.computeCode({ base: 1234567, isIdr: true, method: METHOD.FLAT, rate: 2 });
    assert.equal(down.wht, 24691); // 24691.34 -> rounded down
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
    assert.equal(r.wht, -24691);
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
