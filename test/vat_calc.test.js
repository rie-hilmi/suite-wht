'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./amd_loader');

// Results come from another VM realm: compare as plain JSON.
const deq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

const V = load('id_vat/lib/idl_vat_calc');

const STD = { category: 'STANDARD', vatAccount: 'vatOut', inputVatAccount: 'vatIn' };
const item = (o) => Object.assign({ kind: 'ITEM', line: 0, sublist: 'item', taxCode: 't11', quantity: 1, isDp: false }, o);

test('standard USD invoice: Rupiah values at Kurs KMK, 12% on DPP Nilai Lain 11/12', () => {
    const r = V.compute({
        lines: [item({ rate: 100, amount: 100, taxAmount: 11 })],
        mappings: { t11: STD }, kmk: 14000, vatSide: 'CREDIT'
    });
    const l = r.lines[0];
    assert.equal(l.price, 1400000);
    assert.equal(l.dpp, 1400000);
    assert.equal(l.otherDpp, 1283333.33);
    assert.equal(l.vatRate, 12);
    assert.equal(l.vat, 154000);
    assert.equal(r.totals.vatTxn, 11);
    deq(r.messages, []);
});

test('KMK GL difference reproduces the agreed example (rate 15,000, KMK 14,000)', () => {
    const r = V.compute({ lines: [item({ rate: 100, amount: 100, taxAmount: 11 })], mappings: { t11: STD }, kmk: 14000, vatSide: 'CREDIT' });
    const g = V.glDifference({ accounts: r.accounts, kmk: 14000, exchangeRate: 15000, idrBaseRate: 1, basePrecision: 0,
        vatSide: 'CREDIT', gainAccount: 'fxGain', lossAccount: 'fxLoss' });
    assert.equal(g.diff, 11000);
    deq(g.lines.map((x) => [x.account, x.debit, x.credit]), [['vatOut', 11000, 0], ['fxGain', 0, 11000]]);
});

test('KMK GL difference on a bill when KMK is above the rate: loss side, input VAT credited', () => {
    const r = V.compute({ lines: [item({ rate: 100, amount: 100, taxAmount: 11 })], mappings: { t11: STD }, kmk: 14000, vatSide: 'DEBIT' });
    const g = V.glDifference({ accounts: r.accounts, kmk: 14000, exchangeRate: 15000, idrBaseRate: 1, basePrecision: 0,
        vatSide: 'DEBIT', gainAccount: 'fxGain', lossAccount: 'fxLoss' });
    deq(g.lines.map((x) => [x.account, x.debit, x.credit]), [['vatIn', 0, 11000], ['fxLoss', 11000, 0]]);
});

test('USD book: VAT at KMK converted with the IDR->USD rate', () => {
    // USD invoice in a USD-based subsidiary: exchange rate 1, IDR->USD 1/15000. Correct VAT = 11 x 14000 / 15000.
    const r = V.compute({ lines: [item({ rate: 100, amount: 100, taxAmount: 11 })], mappings: { t11: STD }, kmk: 14000, vatSide: 'CREDIT' });
    const g = V.glDifference({ accounts: r.accounts, kmk: 14000, exchangeRate: 1, idrBaseRate: 1 / 15000, basePrecision: 2,
        vatSide: 'CREDIT', gainAccount: 'fxGain' });
    assert.equal(g.diff, 0.73);
    deq(g.lines.map((x) => [x.account, x.debit, x.credit]), [['vatOut', 0.73, 0], ['fxGain', 0, 0.73]]);
});

test('IDR transaction in an IDR book: no difference', () => {
    const r = V.compute({ lines: [item({ rate: 1000000, amount: 1000000, taxAmount: 110000 })], mappings: { t11: STD }, kmk: 1, vatSide: 'CREDIT' });
    const g = V.glDifference({ accounts: r.accounts, kmk: 1, exchangeRate: 1, idrBaseRate: 1, basePrecision: 0, vatSide: 'CREDIT', gainAccount: 'g' });
    assert.equal(g.diff, 0);
    assert.equal(g.lines.length, 0);
    assert.equal(r.lines[0].vat, 110000);
});

test('missing gain account is reported instead of posting unbalanced lines', () => {
    const r = V.compute({ lines: [item({ rate: 100, amount: 100, taxAmount: 11 })], mappings: { t11: STD }, kmk: 14000, vatSide: 'CREDIT' });
    const g = V.glDifference({ accounts: r.accounts, kmk: 14000, exchangeRate: 15000, idrBaseRate: 1, basePrecision: 0, vatSide: 'CREDIT' });
    assert.equal(g.lines.length, 0);
    assert.match(g.errors[0], /KMK FX Gain Account/);
});

test('luxury goods: 12% on full DPP plus PPnBM', () => {
    const r = V.compute({
        lines: [item({ taxCode: 'lux', rate: 1000000, amount: 1000000, taxAmount: 320000 })],
        mappings: { lux: { category: 'LUXURY', ppnbmRate: 20, vatAccount: 'v' } }, kmk: 1, vatSide: 'CREDIT'
    });
    const l = r.lines[0];
    assert.equal(l.otherDpp, 1000000);
    assert.equal(l.vat, 120000);
    assert.equal(l.ppnbmRate, 20);
    assert.equal(l.ppnbm, 200000);
});

test('discount line after an item reduces that item; header discount spread pro rata', () => {
    const r = V.compute({
        lines: [
            item({ line: 0, rate: 100, quantity: 10, amount: 1000, taxAmount: 99 }),
            { kind: 'DISCOUNT', line: 1, amount: -100 },
            item({ line: 2, rate: 500, quantity: 2, amount: 1000, taxAmount: 110 })
        ],
        headerDiscount: -200, mappings: { t11: STD }, kmk: 1, vatSide: 'CREDIT'
    });
    assert.equal(r.lines[0].price, 100);
    assert.equal(r.lines[0].quantity, 10);
    // 1000 - 100 - 200 x 900/1900
    assert.equal(r.lines[0].dpp, 805.26);
    assert.equal(r.lines[0].discount, 194.74);
    assert.equal(r.lines[1].dpp, 894.74);
    assert.equal(r.totals.dpp, 1700);
});

test('discount after a subtotal applies to the whole group', () => {
    const r = V.compute({
        lines: [
            item({ line: 0, rate: 300, amount: 300, taxAmount: 0 }),
            item({ line: 1, rate: 100, amount: 100, taxAmount: 0 }),
            { kind: 'SUBTOTAL', line: 2 },
            { kind: 'DISCOUNT', line: 3, amount: -40 }
        ],
        mappings: { t11: STD }, kmk: 1, vatSide: 'CREDIT'
    });
    deq(r.lines.map((l) => l.dpp), [270, 90]);
});

test('down payment invoice and settlement invoice', () => {
    assert.equal(V.downPaymentFlag([item({ isDp: true, amount: 300 })]), 'DOWN_PAYMENT');
    const r = V.compute({
        lines: [item({ line: 0, rate: 1000, amount: 1000, taxAmount: 77 }), item({ line: 1, isDp: true, rate: -300, amount: -300, taxAmount: -33 })],
        mappings: { t11: STD }, kmk: 1, vatSide: 'CREDIT'
    });
    assert.equal(r.dpFlag, 'SETTLEMENT');
    assert.equal(r.lines.length, 1);
    assert.equal(r.lines[0].dpp, 700);
    assert.equal(r.lines[0].discount, 300);
    assert.equal(r.totals.dpDpp, 300);
    assert.equal(r.totals.dpVat, 33);
});

test('unmapped tax code with tax is reported; out-of-scope lines are not reported', () => {
    const r = V.compute({
        lines: [item({ taxCode: 'x', rate: 10, amount: 10, taxAmount: 1 }), item({ line: 1, taxCode: 'oos', rate: 10, amount: 10, taxAmount: 0 })],
        mappings: { oos: { category: 'OUT_OF_SCOPE' } }, kmk: 1, vatSide: 'CREDIT'
    });
    deq(r.lines.map((l) => l.include), [false, false]);
    assert.match(r.messages[0], /Tax code x has no IDL VAT Code Mapping/);
});

test('VAT exempt (Kode 08): VAT reported, nothing posted so no GL difference', () => {
    const r = V.compute({ lines: [item({ taxCode: 'ex', rate: 100, amount: 100, taxAmount: 0 })],
        mappings: { ex: { category: 'EXEMPT', vatAccount: 'v' } }, kmk: 14000, vatSide: 'CREDIT' });
    assert.equal(r.lines[0].vat, 154000);
    assert.equal(r.accounts.length, 0);
    deq(r.messages, []);
});

test('tax code rate that does not match the mapping is flagged', () => {
    const r = V.compute({ lines: [item({ rate: 1000000, amount: 1000000, taxAmount: 120000 })], mappings: { t11: STD }, kmk: 1, vatSide: 'CREDIT' });
    assert.match(r.messages[0], /differs from the Coretax VAT/);
});

test('bill credit adjusts the input VAT account (credit side), credit memo the output VAT account (debit side)', () => {
    const lines = [item({ rate: 100, amount: 100, taxAmount: 11 })];
    const bc = V.compute({ lines, mappings: { t11: STD }, kmk: 14000, vatSide: 'CREDIT', direction: 'INPUT' });
    assert.equal(bc.accounts[0].account, 'vatIn');
    const cm = V.compute({ lines, mappings: { t11: STD }, kmk: 14000, vatSide: 'DEBIT', direction: 'OUTPUT' });
    assert.equal(cm.accounts[0].account, 'vatOut');
});
