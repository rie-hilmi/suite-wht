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

function engineWith(overrides) {
    const config = Object.assign({
        getSetup: () => ({ enabled: true, autoApply: true, rounding: 'DOWN', requireKurs: true, salesTaxPoint: 'ACCRUAL', lineTaxCode: '' }),
        getEntity: (id) => VENDORS[id] || null,
        toIso: (d) => (typeof d === 'string' ? d : iso(d)),
        fromIso: (s) => new Date(`${s}T00:00:00Z`),
        getCurrency: () => ({ iso: 'IDR', precision: 0 }),
        getKurs: () => null,
        getCode: (id) => ({ c23: { id: 'c23', name: 'PPh23-Jasa', typeId: 't23', method: 'FLAT', rate: 2, dppPercent: 100, kop: '24-104-14', kjs: '104', availability: 'PURCHASE' } }[id]),
        getType: () => ({ id: 't23', name: 'PPh 23', form: 'BPPU', kap: '411124', surcharge: 100, liabilityAccount: '200', expenseCategory: '7', grossUpExpenseCategory: '8', grossUpAccount: '600' }),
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
        subsidiary: '1', entity: 'emp1', trandate: '2026-11-30', [C.BODY.APPLY]: true, expensereportcurrency: '1'
    }, {
        expense: [
            { category: '3', amount: 10000000, expensedate: '2026-11-10', refnumber: 'INV-01', [C.COL.COUNTERPARTY]: 'v1' },
            { category: '3', amount: 5000000, expensedate: '2026-11-10', refnumber: 'INV-02', [C.COL.COUNTERPARTY]: 'v1' },
            { category: '4', amount: 1000000, expensedate: '2026-11-12', refnumber: 'KW-9', [C.COL.COUNTERPARTY]: 'v2', [C.COL.APPLY]: true, [C.COL.CODE]: 'c23' },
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
    assert.equal(rec.lines.expense[3][C.COL.APPLY], undefined);

    // Re-save is idempotent: generated lines are rebuilt, not duplicated.
    const s2 = engine.process({ rec, recordType: 'expensereport' });
    assert.equal(rec.lines.expense.filter((l) => l[C.COL.IS_WHT_LINE]).length, 2);
    assert.equal(s2.hash, s.hash);
});

test('expense report: gross-up adds the gross-up category line', () => {
    const engine = engineWith();
    const rec = mockRecord('expensereport', {
        subsidiary: '1', trandate: '2026-11-30', [C.BODY.APPLY]: true, [C.BODY.GROSSUP]: true
    }, {
        expense: [{ category: '3', amount: 9800000, expensedate: '2026-11-10', [C.COL.COUNTERPARTY]: 'v1' }]
    });
    const s = engine.process({ rec, recordType: 'expensereport' });
    assert.equal(s.codes[0].base, 10000000);
    assert.equal(s.codes[0].wht, 200000);
    const gen = rec.lines.expense.filter((l) => l[C.COL.IS_WHT_LINE]);
    assert.equal(JSON.stringify(gen.map((l) => [l.category, l.amount])), JSON.stringify([['7', -200000], ['8', 200000]]));
});

test('expense report: Apply WHT without counterparty is rejected', () => {
    const engine = engineWith();
    const rec = mockRecord('expensereport', { subsidiary: '1', trandate: '2026-11-30', [C.BODY.APPLY]: true }, {
        expense: [{ category: '3', amount: 1000, expensedate: '2026-11-10', [C.COL.APPLY]: true, [C.COL.CODE]: 'c23' }]
    });
    assert.throws(() => engine.process({ rec, recordType: 'expensereport' }), /only be entered on lines with a Vendor/);
});

test('expense report: WHT code without Vendor is rejected even when Apply Withholding Tax is off', () => {
    const engine = engineWith();
    const rec = mockRecord('expensereport', { subsidiary: '1', trandate: '2026-11-30', [C.BODY.APPLY]: false }, {
        expense: [{ category: '3', amount: 1000, expensedate: '2026-11-10', [C.COL.CODE]: 'c23' }]
    });
    assert.throws(() => engine.process({ rec, recordType: 'expensereport' }), /only be entered on lines with a Vendor/);
});

test('vendor bill hash is unchanged by the per-code expense report fields', () => {
    const engine = engineWith();
    const rec = mockRecord('vendorbill', { subsidiary: '1', entity: 'v1', trandate: '2026-11-30', [C.BODY.APPLY]: true, currency: '1' }, {
        expense: [{ account: '500', amount: 10000000 }]
    });
    const s = engine.process({ rec, recordType: 'vendorbill' });
    assert.equal(s.codes[0].wht, 200000);
    assert.equal(s.codes[0].entity, undefined);
    assert.equal(s.entity.id, 'v1');
    assert.equal(rec.lines.expense[1].account, '200');
});
