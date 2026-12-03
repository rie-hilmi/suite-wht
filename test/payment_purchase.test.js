'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, loadWith } = require('./amd_loader');

const C = load('idwht_constants');

function sublistRecord(type, body, sublists) {
    return {
        type,
        id: body.id,
        body: Object.assign({}, body),
        lines: JSON.parse(JSON.stringify(sublists || {})),
        getValue({ fieldId }) { return this.body[fieldId]; },
        setValue({ fieldId, value }) { this.body[fieldId] = value; },
        getLineCount({ sublistId }) { return (this.lines[sublistId] || []).length; },
        getSublistValue({ sublistId, fieldId, line }) { return this.lines[sublistId][line][fieldId]; },
        setSublistValue({ sublistId, fieldId, line, value }) { this.lines[sublistId][line][fieldId] = value; },
        insertLine({ sublistId, line }) { (this.lines[sublistId] = this.lines[sublistId] || []).splice(line, 0, {}); },
        removeLine({ sublistId, line }) { this.lines[sublistId].splice(line, 1); },
        save() { saved.push(this); return `${type}-${saved.length}`; }
    };
}
let saved = [];

function setupPayment({ summary, applied, docTotal, remaining }) {
    saved = [];
    const rows = [];
    const pay = sublistRecord('vendorpayment', { id: 'pay1', subsidiary: '1', trandate: new Date('2026-12-05'), tranid: 'BP-1' }, {
        apply: [{ apply: true, doc: 'bill1', amount: applied }]
    });
    const recordMock = {
        Type: { CUSTOMER_PAYMENT: 'customerpayment', VENDOR_PAYMENT: 'vendorpayment', INVOICE: 'invoice', VENDOR_BILL: 'vendorbill',
            CREDIT_MEMO: 'creditmemo', VENDOR_CREDIT: 'vendorcredit', JOURNAL_ENTRY: 'journalentry' },
        load: () => pay,
        transform: ({ toType }) => sublistRecord(toType, {}, {
            expense: [{ account: '500', amount: docTotal }],
            apply: [{ doc: 'other', apply: false }, { doc: 'bill1', apply: false }]
        }),
        create: ({ type }) => sublistRecord(type, {}, { line: [] }),
        submitFields: () => {},
        delete: () => {}
    };
    const searchMock = {
        Type: { CREDIT_MEMO: 'creditmemo', VENDOR_CREDIT: 'vendorcredit', JOURNAL_ENTRY: 'journalentry', TRANSACTION: 'transaction' },
        lookupFields: () => ({
            type: [{ value: 'VendBill' }], tranid: 'BILL-9', trandate: '2026-11-20', subsidiary: [{ value: '1' }], entity: [{ value: 'v1' }],
            fxamount: -docTotal, fxamountremaining: -remaining, [C.BODY.SUMMARY]: JSON.stringify(summary), [C.BODY.DOC_NUMBER]: 'INV/77'
        })
    };
    const types = {
        t23: { id: 't23', name: 'PPh 23', liabilityAccount: '200', grossUpAccount: '600' }
    };
    const payment = loadWith('idwht_payment', {
        'N/record': recordMock,
        'N/search': searchMock,
        'N/runtime': { getCurrentScript: () => ({ getRemainingUsage: () => 1000 }) },
        'N/error': { create: ({ message }) => new Error(message) },
        './idwht_config': {
            getSetup: () => ({ enabled: true, purchaseTaxPoint: 'PAYMENT', salesTaxPoint: 'ACCRUAL', rounding: 'UP', roundingPrecision: 1, lineTaxCode: '' }),
            toIso: (d) => (typeof d === 'string' ? d : d.toISOString().slice(0, 10)),
            getCurrency: () => ({ iso: 'IDR', precision: 0 }),
            getType: (id) => types[id]
        },
        './idwht_lists': { keyOf: () => '' },
        './idwht_register': {
            find: () => [],
            isLocked: () => false,
            removeUnlocked: () => [],
            create: (d) => rows.push(d),
            rowFromSummary: (p) => Object.assign({ codeId: p.code.codeId, tranId: p.tranId, docNumber: p.docNumber }, p.overrides)
        },
        './idwht_engine': { readSummary: () => null }
    });
    return { payment, rows };
}

const code = (o) => Object.assign({
    codeId: 'c23', codeName: 'PPh23-Jasa', typeId: 't23', direction: 'PURCHASE', kop: '24-104-14', rate: 2, wht: 200000, whtIdr: 200000,
    deductible: true, grossUp: false, register: false, posted: false
}, o);

test('bill payment, payment tax point: partial payment settles the paid proportion with a bill credit', () => {
    // Bill 10,000,000 (WHT not posted). Vendor is paid net 9,800,000 in two halves.
    const summary = { taxPoint: 'PAYMENT', currencyId: '1', codes: [code()] };
    const { payment, rows } = setupPayment({ summary, applied: 4900000, docTotal: 10000000, remaining: 5100000 });
    const r = payment.processPayment('pay1', 'vendorpayment');
    assert.equal(r.complete, true);
    const credit = saved.find((x) => x.type === 'vendorcredit');
    assert.ok(credit);
    assert.equal(JSON.stringify(credit.lines.expense.map((l) => [l.account, l.amount, l[C.COL.CODE]])), JSON.stringify([['200', 100000, 'c23']]));
    assert.equal(credit.lines.apply[1].apply, true);
    assert.equal(credit.lines.apply[1].amount, 100000);
    assert.equal(credit.body[C.BODY.IS_WHT_CREDIT], true);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].wht, 100000);
    assert.equal(rows[0].taxPointDate, '2026-12-05');
    assert.equal(rows[0].sourceTranId, 'bill1');
    assert.equal(rows[0].docNumber, 'INV/77');
});

test('bill payment, payment tax point: gross-up is posted by journal, A/P untouched', () => {
    const summary = { taxPoint: 'PAYMENT', currencyId: '1', codes: [code({ grossUp: true, wht: 204081, whtIdr: 204081 })] };
    const { payment, rows } = setupPayment({ summary, applied: 10000000, docTotal: 10000000, remaining: 0 });
    payment.processPayment('pay1', 'vendorpayment');
    assert.equal(saved.some((x) => x.type === 'vendorcredit'), false);
    const je = saved.find((x) => x.type === 'journalentry');
    assert.equal(JSON.stringify(je.lines.line.map((l) => [l.account, l.debit || 0, l.credit || 0, l.entity])),
        JSON.stringify([['600', 204081, 0, 'v1'], ['200', 0, 204081, 'v1']]));
    assert.equal(rows[0].wht, 204081);
});

test('bill payment ignored when the bill was on accrual', () => {
    const summary = { taxPoint: 'ACCRUAL', currencyId: '1', codes: [code({ register: true, posted: true })] };
    const { payment, rows } = setupPayment({ summary, applied: 9800000, docTotal: 9800000, remaining: 0 });
    payment.processPayment('pay1', 'vendorpayment');
    assert.equal(saved.filter((x) => x.type !== 'vendorpayment').length, 0);
    assert.equal(rows.length, 0);
});
