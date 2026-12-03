'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWith } = require('./amd_loader');

const deq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

function makeRecord(type, body, items) {
    return {
        type,
        body: Object.assign({}, body),
        lines: { item: items.map((l) => Object.assign({}, l)) },
        getValue(f) { return typeof f === 'string' ? this.body[f] : this.body[f.fieldId]; },
        setValue({ fieldId, value }) { this.body[fieldId] = value; },
        getLineCount({ sublistId }) { return (this.lines[sublistId] || []).length; },
        getSublistValue({ sublistId, fieldId, line }) { return this.lines[sublistId][line][fieldId]; },
        setSublistValue({ sublistId, fieldId, line, value }) { this.lines[sublistId][line][fieldId] = value; }
    };
}

function engineWith(over) {
    const trx = [{ id: '1', code: '01' }, { id: '3', code: '03', collector: true }, { id: '4', code: '04' },
        { id: '7', code: '07', requiresAddInfo: true }];
    const cfg = Object.assign({
        getSetup: () => ({ vatEnabled: true, defaultRequired: true, npwp: '0999999999999999', nitku: '0999999999999999000000',
            wapuThreshold: 10000000, gainAccount: 'gain', lossAccount: 'loss', requireKurs: true }),
        getCounterparty: () => ({ idType: 'NPWP', tin: '0123456789012345', nitku: '0123456789012345000000', tinValid: true,
            taxName: 'PT Pembeli', taxAddress: 'Jakarta', email: 'a@b.c', vatRequired: true, isWapu: false, trxCode: '', addInfo: '', country: '' }),
        toIso: (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d)),
        getServiceTypeByCode: (c) => (c === 'FK' ? { id: 'st1', code: 'FK', name: 'Faktur', transactions: ['invoice'] } : null),
        getServiceType: (id) => (id === 'st1' ? { id: 'st1', code: 'FK', name: 'Faktur', transactions: ['invoice'] } : null),
        getCurrency: (id) => (id === '2' ? { iso: 'USD', precision: 2 } : { iso: 'IDR', precision: 0 }),
        getBaseCurrency: () => ({ id: '1', iso: 'IDR', precision: 0 }),
        getItems: () => ({ i1: { isDp: false, goodsCode: '123456', goodsOpt: 'GOODS', unitCode: 'UM.0018' } }),
        getKurs: () => ({ rate: 14000, kmk: 'KMK 1/2026' }),
        getMappings: () => ({ t11: { category: 'STANDARD', vatAccount: 'vatOut', inputVatAccount: 'vatIn', trxCode: '' } }),
        getGoods: () => ({}),
        getUnits: () => ({}),
        getTrxCode: (id) => trx.find((t) => t.id === String(id)) || null,
        getTrxCodeByCode: (c) => trx.find((t) => t.code === c) || null,
        getAddInfo: () => null,
        getSubsidiaryBranchNitku: () => '',
        getBranchNitku: () => '',
        getDocTrxCode: () => '',
        getDocTypeCode: () => '',
        getReferenceNumber: () => '',
        getIdrToBaseRate: () => 1
    }, over || {});
    return loadWith('id_vat/lib/idl_vat_engine', {
        'N/error': { create: ({ message }) => new Error(message) },
        './idl_vat_config': cfg,
        '../../id_wht/lib/idwht_lists': { idOf: (l, v) => `id:${v}` }
    });
}

const usdInvoice = () => makeRecord('invoice', {
    subsidiary: '1', entity: 'c1', trandate: new Date('2026-12-01'), currency: '2', exchangerate: 15000, custbody_idl_vat_required: true
}, [{ itemtype: 'InvtPart', item: 'i1', amount: 100, quantity: 1, rate: 100, taxcode: 't11', tax1amt: 11 }]);

test('USD invoice: Rupiah values, snapshot, default Kode Transaksi 04 and KMK GL lines', () => {
    const engine = engineWith();
    const rec = usdInvoice();
    engine.process(rec, { isCreate: true, isUi: true });
    const b = rec.body;
    assert.equal(b.custbody_idl_service_type, 'st1');
    assert.equal(b.custbody_idl_kmk_rate, 14000);
    assert.equal(b.custbody_idl_dpp_idr, 1400000);
    assert.equal(b.custbody_idl_vat_idr, 154000);
    assert.equal(b.custbody_idl_trx_code, '4');
    assert.equal(b.custbody_idl_x_trx_code_c, '04');
    assert.equal(b.custbody_idl_x_cp_tin, '0123456789012345');
    assert.equal(b.custbody_idl_x_cp_doc, 'TIN');
    assert.equal(b.custbody_idl_x_cp_idtku, '0123456789012345000000');
    assert.equal(b.custbody_idl_x_seller_idtku, '0999999999999999000000');
    assert.equal(b.custbody_idl_gl_diff, 11000);
    deq(JSON.parse(b.custbody_idl_gl_lines).map((l) => [l.account, l.debit, l.credit]), [['vatOut', 11000, 0], ['gain', 0, 11000]]);
    const l = rec.lines.item[0];
    assert.equal(l.custcol_idl_vat_incl, true);
    assert.equal(l.custcol_idl_goods_code, '123456');
    assert.equal(l.custcol_idl_goods_opt, 'A');
    assert.equal(l.custcol_idl_unit_code, 'UM.0018');
    assert.equal(l.custcol_idl_dpp_oth_idr, 1283333.33);
});

test('WAPU customer above the threshold gets Kode Transaksi 03', () => {
    const engine = engineWith({ getCounterparty: () => ({ idType: 'NPWP', tin: '0123456789012345', tinValid: true, taxName: 'Dinas', isWapu: true }) });
    const rec = usdInvoice();
    rec.lines.item[0].amount = 1000; rec.lines.item[0].rate = 1000; rec.lines.item[0].tax1amt = 110;
    engine.process(rec, { isCreate: true, isUi: true });
    assert.equal(rec.body.custbody_idl_trx_code, '3');
});

test('missing Kurs KMK blocks saving a foreign-currency VAT transaction', () => {
    const engine = engineWith({ getKurs: () => null });
    assert.throws(() => engine.process(usdInvoice(), { isCreate: true, isUi: true }), /No Kurs KMK for USD/);
});

test('missing gain account blocks saving when there is a KMK difference', () => {
    const engine = engineWith({ getSetup: () => ({ vatEnabled: true, npwp: '0999999999999999', wapuThreshold: 1e7 }) });
    assert.throws(() => engine.process(usdInvoice(), { isCreate: true, isUi: true }), /KMK FX Gain Account/);
});

test('reported faktur requires a valid buyer NPWP and the Keterangan Tambahan of Kode 07', () => {
    const engine = engineWith({ getCounterparty: () => ({ idType: 'NPWP', tin: '', tinValid: false, tinErrors: ['NPWP is empty.'], taxName: 'X' }) });
    const rec = usdInvoice();
    rec.body.custbody_idl_trx_code = '7';
    assert.throws(() => engine.process(rec, { isCreate: true, isUi: true }), /Kode Transaksi 07 requires Keterangan Tambahan.*no valid 16-digit NPWP/);
});

test('passport buyer: zero TIN, Passport document and document number', () => {
    const engine = engineWith({ getCounterparty: () => ({ idType: 'PASSPORT', tin: 'A1234567', tinValid: true, taxName: 'Tourist', country: 'SGP' }) });
    const rec = usdInvoice();
    engine.process(rec, { isCreate: true, isUi: true });
    assert.equal(rec.body.custbody_idl_x_cp_tin, '0000000000000000');
    assert.equal(rec.body.custbody_idl_x_cp_doc, 'Passport');
    assert.equal(rec.body.custbody_idl_x_cp_docnum, 'A1234567');
    assert.equal(rec.body.custbody_idl_x_cp_country, 'SGP');
    assert.equal(rec.body.custbody_idl_x_cp_idtku, '000000');
});

test('IDR invoice in an IDR book posts no GL lines', () => {
    const engine = engineWith();
    const rec = makeRecord('invoice', { subsidiary: '1', entity: 'c1', trandate: new Date('2026-12-01'), currency: '1', exchangerate: 1,
        custbody_idl_vat_required: true }, [{ itemtype: 'Service', item: 'i1', amount: 1000000, quantity: 1, rate: 1000000, taxcode: 't11', tax1amt: 110000 }]);
    engine.process(rec, { isCreate: true, isUi: true });
    assert.equal(rec.body.custbody_idl_gl_lines, '');
    assert.equal(rec.body.custbody_idl_vat_idr, 110000);
});

const ST = { st1: { id: 'st1', code: 'FK', transactions: ['invoice'] }, sdk: { id: 'sdk', code: 'DK', transactions: ['invoice'] },
    srdk: { id: 'srdk', code: 'RDK', name: 'Retur DK', transactions: ['creditmemo'] }, srpm: { id: 'srpm', code: 'RPM', name: 'Retur PM', transactions: ['vendorcredit'] },
    srdm: { id: 'srdm', code: 'RDM', name: 'Retur DM', transactions: ['vendorcredit'] } };
const stMocks = {
    getServiceTypeByCode: (c) => Object.values(ST).find((s) => s.code === c) || null,
    getServiceType: (id) => ST[id] || null
};
const returnOf = (type, origin) => {
    const engine = engineWith(Object.assign({ getOrigin: () => origin }, stMocks));
    const rec = usdInvoice();
    rec.type = type;
    rec.body.createdfrom = 'orig1';
    rec.body.custbody_idl_vat_required = false;
    return { engine, rec };
};

test('credit memo of a faktur keluaran: not reported (Retur Faktur Pajak Keluaran no longer valid), still adjusted at Kurs KMK', () => {
    const { engine, rec } = returnOf('creditmemo', { serviceCode: 'FK', required: true, fakturNumber: '04002600000000001' });
    rec.body.custbody_idl_vat_required = true;
    engine.process(rec, { isCreate: true, isUi: true });
    assert.equal(rec.body.custbody_idl_vat_required, false);
    assert.equal(rec.body.custbody_idl_service_type, '');
    assert.equal(rec.body.custbody_idl_returned_tran, 'orig1');
    assert.match(rec.body.custbody_idl_vat_msgs, /no longer valid/);
    // Return of a sale: VAT debited, posted 165,000 vs 154,000 at KMK -> Cr output VAT 11,000 / Dr KMK loss 11,000.
    deq(JSON.parse(rec.body.custbody_idl_gl_lines).map((l) => [l.account, l.debit, l.credit]), [['vatOut', 0, 11000], ['loss', 11000, 0]]);
});

test('credit memo of a Dokumen Lain Keluaran: Retur Dokumen Lain Keluaran, reported like the original', () => {
    const { engine, rec } = returnOf('creditmemo', { serviceCode: 'DK', required: true, fakturNumber: '' });
    engine.process(rec, { isCreate: true, isUi: false });
    assert.equal(rec.body.custbody_idl_service_type, 'srdk');
    assert.equal(rec.body.custbody_idl_vat_required, true);
});

test('bill credit of a bill with a vendor faktur: Retur Faktur Pajak Masukan, faktur number as reference', () => {
    const { engine, rec } = returnOf('vendorcredit', { serviceCode: '', required: false, fakturNumber: '04002500000348920' });
    engine.process(rec, { isCreate: true, isUi: false });
    assert.equal(rec.body.custbody_idl_service_type, 'srpm');
    assert.equal(rec.body.custbody_idl_vat_required, true);
    assert.equal(rec.body.custbody_idl_dpp_oth_idr, 1283333.33);
});

test('bill credit of a Dokumen Lain Masukan: RDM; Retur PM without vendor faktur number is rejected', () => {
    const a = returnOf('vendorcredit', { serviceCode: 'DM', required: true, fakturNumber: '' });
    a.engine.process(a.rec, { isCreate: true, isUi: false });
    assert.equal(a.rec.body.custbody_idl_service_type, 'srdm');
    const b = returnOf('vendorcredit', { serviceCode: '', required: false, fakturNumber: '' });
    b.rec.body.custbody_idl_vat_required = true;
    assert.throws(() => b.engine.process(b.rec, { isCreate: false, isUi: true }), /needs the vendor's faktur number/);
});
