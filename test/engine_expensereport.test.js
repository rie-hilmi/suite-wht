'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, loadWith } = require('./amd_loader');

const C = load('idwht_constants');

/** Minimal standard-mode record mock with body values and sublists. */
function mockRecord(type, body, sublists) {
    const lines = {};
    Object.keys(sublists).forEach((k) => { lines[k] = sublists[k].map((l) => Object.assign({}, l)); });
    return {
        type,
        body: Object.assign({}, body),
        lines,
        getValue({ fieldId }) { return this.body[fieldId] === undefined ? null : this.body[fieldId]; },
        setValue({ fieldId, value }) { this.body[fieldId] = value; },
        getLineCount({ sublistId }) { return (this.lines[sublistId] || []).length; },
        getSublistValue({ sublistId, fieldId, line }) {
            const v = this.lines[sublistId][line][fieldId];
            return v === undefined ? null : v;
        },
        setSublistValue({ sublistId, fieldId, line, value }) { this.lines[sublistId][line][fieldId] = value; },
        insertLine({ sublistId, line }) { this.lines[sublistId].splice(line, 0, {}); },
        removeLine({ sublistId, line }) { this.lines[sublistId].splice(line, 1); }
    };
}

const iso = (d) => d.toISOString().slice(0, 10);
const VENDORS = {
    v1: { id: 'v1', name: 'PT Konsultan', idType: 'NPWP', tin: '0123456789012345', nitku: '0123456789012345000000', tinValid: true, isForeign: false, defaultCode: 'c23', grossUp: false },
    v2: { id: 'v2', name: 'Budi (no NPWP)', idType: '', tin: '', nitku: '', tinValid: false, isForeign: false, defaultCode: '', grossUp: false }
};

function engineWith(overrides, setupOverrides) {
    const config = Object.assign({
        getSetup: () => Object.assign({ enabled: true, rounding: 'DOWN', roundingPrecision: 1, requireKurs: true, purchaseTaxPoint: 'ACCRUAL', salesTaxPoint: 'ACCRUAL', lineTaxCode: '' }, setupOverrides),
        getEntity: (id) => VENDORS[id] || null,
        getBranchNitku: (id) => ({ b1: '0123456789012345000123', bad: '9999999999999999000001' }[id] || ''),
        getBaseCurrency: () => ({ id: '1', iso: 'IDR', precision: 0 }),
        toIso: (d) => (typeof d === 'string' ? d : iso(d)),
        fromIso: (s) => new Date(`${s}T00:00:00Z`),
        getCurrency: () => ({ iso: 'IDR', precision: 0 }),
        getKurs: () => null,
        getCode: (id) => ({
            c23: { id: 'c23', name: 'PPh23-Jasa', typeId: 't23', method: 'FLAT', rate: 2, dppPercent: 100, kop: '24-104-14', kjs: '104', availability: 'PURCHASE' },
            c42: { id: 'c42', name: 'PPh4(2)-Konstruksi', typeId: 't42', method: 'FLAT', rate: 2.65, dppPercent: 100, kop: '28-409-07', kjs: '409', availability: 'PURCHASE' }
        }[id]),
        getType: (id) => (id === 't42' ? { id: 't42', name: 'PPh 4(2)', form: 'BPPU', kap: '411128', surcharge: 0, liabilityAccount: '201', expenseCategory: '9', grossUpExpenseCategory: '8', grossUpAccount: '600' } : { id: 't23', name: 'PPh 23', form: 'BPPU', kap: '411124', surcharge: 100, liabilityAccount: '200', expenseCategory: '7', grossUpExpenseCategory: '8', grossUpAccount: '600' }),
        findCertificate: () => null,
        getItemDefaults: () => ({}),
        getAccountDefaults: () => ({})
    }, overrides || {});
    return loadWith('idwht_engine', {
        'N/error': { create: ({ name, message }) => Object.assign(new Error(message), { name }) },
        './idwht_config': config
    });
}

test('expense report: per-line vendor, expense date as tax point, category posting lines', () => {
    const engine = engineWith();
    const rec = mockRecord('expensereport', {
        subsidiary: '1', entity: 'emp1', trandate: '2026-11-30', expensereportcurrency: '1'
    }, {
        expense: [
            { category: '3', amount: 10000000, expensedate: '2026-11-10', refnumber: 'INV-01', [C.COL.COUNTERPARTY]: 'v1', [C.COL.CODE]: 'c23' },
            { category: '3', amount: 5000000, expensedate: '2026-11-10', refnumber: 'INV-02', [C.COL.COUNTERPARTY]: 'v1', [C.COL.CODE]: 'c23' },
            { category: '4', amount: 1000000, expensedate: '2026-11-12', refnumber: 'KW-9', [C.COL.COUNTERPARTY]: 'v2', [C.COL.CODE]: 'c23' },
            { category: '5', amount: 250000, expensedate: '2026-11-12' } // meal, no counterparty: untouched
        ]
    });
    const s = engine.process({ rec, recordType: 'expensereport' });

    assert.equal(s.codes.length, 2);
    const [a, b] = s.codes;
    assert.equal(a.entity.id, 'v1');
    assert.equal(a.taxPointDate, '2026-11-10');
    assert.equal(a.base, 15000000);
    assert.equal(a.wht, 300000);
    assert.equal(a.docNumber, 'INV-01, INV-02');
    assert.equal(b.entity.id, 'v2');
    assert.equal(b.wht, 40000); // no NPWP: 2% + 100%
    assert.equal(b.surcharge, true);
    assert.equal(s.entity, null);
    assert.equal(s.total, 340000);

    const generated = rec.lines.expense.filter((l) => l[C.COL.IS_WHT_LINE]);
    assert.equal(generated.length, 2);
    assert.equal(generated[0].category, '7');
    assert.equal(generated[0].amount, -300000);
    assert.equal(generated[0][C.COL.COUNTERPARTY], 'v1');
    assert.equal(iso(generated[0].expensedate), '2026-11-10');
    assert.equal(rec.lines.expense[3][C.COL.CODE], undefined);

    // Re-save is idempotent: generated lines are rebuilt, not duplicated.
    const s2 = engine.process({ rec, recordType: 'expensereport' });
    assert.equal(rec.lines.expense.filter((l) => l[C.COL.IS_WHT_LINE]).length, 2);
    assert.equal(s2.hash, s.hash);
});

test('expense report: gross-up adds the gross-up category line', () => {
    const engine = engineWith();
    const rec = mockRecord('expensereport', {
        subsidiary: '1', trandate: '2026-11-30', [C.BODY.GROSSUP]: true
    }, {
        expense: [{ category: '3', amount: 9800000, expensedate: '2026-11-10', [C.COL.COUNTERPARTY]: 'v1', [C.COL.CODE]: 'c23' }]
    });
    const s = engine.process({ rec, recordType: 'expensereport' });
    assert.equal(s.codes[0].base, 10000000);
    assert.equal(s.codes[0].wht, 200000);
    const gen = rec.lines.expense.filter((l) => l[C.COL.IS_WHT_LINE]);
    assert.equal(JSON.stringify(gen.map((l) => [l.category, l.amount])), JSON.stringify([['7', -200000], ['8', 200000]]));
});

test('expense report: WHT without Vendor is rejected', () => {
    const engine = engineWith();
    const rec = mockRecord('expensereport', { subsidiary: '1', trandate: '2026-11-30' }, {
        expense: [{ category: '3', amount: 1000, expensedate: '2026-11-10', [C.COL.CODE]: 'c23' }]
    });
    assert.throws(() => engine.process({ rec, recordType: 'expensereport' }), /only be entered on lines with a Vendor/);
});

test('expense report: WHT Tax Type without Vendor is rejected', () => {
    const engine = engineWith();
    const rec = mockRecord('expensereport', { subsidiary: '1', trandate: '2026-11-30' }, {
        expense: [{ category: '3', amount: 1000, expensedate: '2026-11-10', [C.COL.TYPE]: 't23' }]
    });
    assert.throws(() => engine.process({ rec, recordType: 'expensereport' }), /only be entered on lines with a Vendor/);
});

test('vendor bill hash is unchanged by the per-code expense report fields', () => {
    const engine = engineWith();
    const rec = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-30', currency: '1' }, {
        expense: [{ account: '500', amount: 10000000, [C.COL.CODE]: 'c23' }]
    });
    const s = engine.process({ rec, recordType: 'vendorbill' });
    assert.equal(s.codes[0].wht, 200000);
    assert.equal(s.codes[0].entity, undefined);
    assert.equal(s.entity.id, 'v1');
    assert.equal(rec.lines.expense[1].account, '200');
});

test('bill: WHT by line only, type defaulted from code, rate defaulted and overridable', () => {
    const engine = engineWith();
    const rec = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-30', currency: '1' }, {
        expense: [
            { account: '500', amount: 10000000, [C.COL.CODE]: 'c23' },                                   // type + rate defaulted
            { account: '501', amount: 4000000, [C.COL.TYPE]: 't23', [C.COL.CODE]: 'c23', [C.COL.RATE]: 1.5 }, // overridden
            { account: '502', amount: 2000000, [C.COL.TYPE]: 't42', [C.COL.CODE]: 'c42' },
            { account: '503', amount: 999 }                                                              // no WHT
        ]
    });
    const s = engine.process({ rec, recordType: 'vendorbill' });
    const L = rec.lines.expense;
    assert.equal(L[0][C.COL.TYPE], 't23');
    assert.equal(L[0][C.COL.RATE], 2);
    assert.equal(L[1][C.COL.RATE], 1.5);
    assert.equal(JSON.stringify(s.codes.map((c) => [c.codeId, c.nominalRate, c.base, c.wht, c.rateOverridden])),
        JSON.stringify([['c23', 2, 10000000, 200000, false], ['c23', 1.5, 4000000, 60000, true], ['c42', 2.65, 2000000, 53000, false]]));
    assert.equal(L[1][C.COL.AMOUNT], 60000);
    assert.equal(s.taxPoint, 'ACCRUAL');
    assert.match(rec.body[C.BODY.MESSAGES], /rate 1.5% entered on the line instead of the code rate 2%/);
});

test('bill: code of another tax type and type without code are rejected', () => {
    const engine = engineWith();
    const mismatch = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-30' }, {
        expense: [{ account: '500', amount: 1000, [C.COL.TYPE]: 't42', [C.COL.CODE]: 'c23' }]
    });
    assert.throws(() => engine.process({ rec: mismatch, recordType: 'vendorbill' }), /does not belong to the selected WHT Tax Type/);
    const noCode = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-30' }, {
        expense: [{ account: '500', amount: 1000, [C.COL.TYPE]: 't23' }]
    });
    assert.throws(() => engine.process({ rec: noCode, recordType: 'vendorbill' }), /has a WHT Tax Type but no WHT Tax Code/);
});

test('bill on payment tax point: calculated, not posted, not registered', () => {
    const engine = engineWith(null, { purchaseTaxPoint: 'PAYMENT' });
    const rec = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-30' }, {
        expense: [{ account: '500', amount: 10000000, [C.COL.CODE]: 'c23' }]
    });
    const s = engine.process({ rec, recordType: 'vendorbill' });
    assert.equal(s.taxPoint, 'PAYMENT');
    assert.equal(s.codes[0].wht, 200000);
    assert.equal(s.codes[0].posted, false);
    assert.equal(s.codes[0].register, false);
    assert.equal(s.codes[0].deductible, true);
    assert.equal(rec.lines.expense.length, 1); // no generated line
});

test('bill: rounding method and precision from setup', () => {
    const engine = engineWith(null, { rounding: 'UP', roundingPrecision: 10 });
    const rec = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-30' }, {
        expense: [{ account: '500', amount: 5556, [C.COL.CODE]: 'c23' }] // 111.12
    });
    assert.equal(engine.process({ rec, recordType: 'vendorbill' }).codes[0].wht, 120);
});

test('bill: counterparty branch NITKU overrides the default NITKU', () => {
    const engine = engineWith();
    const rec = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-20', currency: '1', [C.IDL_BODY.BRANCH]: 'b1' }, {
        expense: [{ account: '500', amount: 1000000, [C.COL.CODE]: 'c23' }], item: []
    });
    const s = engine.process({ rec, recordType: 'vendorbill' });
    assert.equal(s.entity.nitku, '0123456789012345000123');
    rec.body[C.IDL_BODY.BRANCH] = 'bad';
    assert.throws(() => engine.process({ rec, recordType: 'vendorbill' }), /must be 22 digits and start with the counterparty NPWP/);
});

test('Kurs: the transaction rate stands in for KMK only when the base currency is IDR', () => {
    const usdBill = () => mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-20', currency: '2', exchangerate: 15000 }, {
        expense: [{ account: '500', amount: 100, [C.COL.CODE]: 'c23' }], item: []
    });
    const usd = { getCurrency: (id) => (String(id) === '2' ? { iso: 'USD', precision: 2 } : { iso: 'IDR', precision: 0 }) };
    // IDR book, Require Kurs off: falls back to the transaction rate with a warning.
    const idrBook = engineWith(usd, { requireKurs: false });
    const s = idrBook.process({ rec: usdBill(), recordType: 'vendorbill' });
    assert.equal(s.kurs, 15000);
    // USD book: the exchange rate converts to USD, never to IDR, so a KMK rate is mandatory.
    const usdBook = engineWith(Object.assign({}, usd, { getBaseCurrency: () => ({ id: '2', iso: 'USD', precision: 2 }) }), { requireKurs: false });
    const rec = usdBill();
    rec.body.exchangerate = 1;
    assert.throws(() => usdBook.process({ rec, recordType: 'vendorbill' }), /always required because the subsidiary's base currency is USD/);
});
