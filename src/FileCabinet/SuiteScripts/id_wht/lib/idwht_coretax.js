/**
 * idwht_coretax.js
 * Builds e-filing exports (Coretax DJP bulk XML and a flat CSV) from WHT register rows.
 * Pure module - no N/ dependencies - so it is unit-testable.
 *
 * IMPORTANT: DJP publishes and revises the Coretax bulk-import XML templates (BPPU, BPNR, BP21)
 * together with an Excel converter. The element names below follow the published BPPU bulk layout
 * and are kept in ONE data structure (TEMPLATES) so they can be aligned with the latest DJP template
 * without touching any logic. Always validate a sample file in Coretax before the first production upload.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], () => {

    /**
     * Coretax facility codes (TaxCertificate) and the forms that accept them.
     * An SKB depends on the tax: PPh 22 / PPh 23 by article, PPh 4(2) by the tax object (interest on deposits and
     * savings, transfer of land / building rights). Other SKB cases have no Coretax code and are reported as errors.
     */
    const FACILITY_CODE = Object.freeze({
        NONE: 'N/A',
        PP55: 'PP23', // Coretax keeps the code PP23 for the MSME final-tax certificate (PP 23/2018, now PP 55/2022)
        TREATY: 'COD', // Surat Keterangan Domisili (SKD / DGT form)
        DTP: 'DTP',
        ETC: 'ETC'
    });
    const SKB_BY_ARTICLE = Object.freeze({ PPH22: 'TaxExAr22', PPH23: 'TaxExAr23' });
    const SKB_BY_KOP_PREFIX = Object.freeze({ '28-401': 'TaxExIntDep', '28-405': 'TaxExIntPhtb' });
    const FACILITY_FORMS = Object.freeze({ NONE: null, DTP: null, ETC: null, SKB: ['BPPU'], PP55: ['BPPU'], TREATY: ['BPNR'] });

    /** Coretax TaxCertificate code of a register row ('' when Coretax has no code for it). */
    const facilityCode = (r) => {
        const f = r.facility || 'NONE';
        if (f !== 'SKB') { return FACILITY_CODE[f] || FACILITY_CODE.NONE; }
        if (SKB_BY_ARTICLE[r.article]) { return SKB_BY_ARTICLE[r.article]; }
        const prefix = Object.keys(SKB_BY_KOP_PREFIX).find((p) => String(r.kop || '').indexOf(p) === 0);
        return prefix ? SKB_BY_KOP_PREFIX[prefix] : '';
    };

    /** Coretax reference document codes. */
    const DOCUMENT_CODE = Object.freeze({
        INVOICE: 'CommercialInvoice',
        TAX_INVOICE: 'TaxInvoice',
        CONTRACT: 'Contract',
        PAYMENT_PROOF: 'PaymentProof',
        OTHER: 'Other',
        ANNOUNCEMENT: 'Announcement',
        CURRENT_ACCOUNT: 'CurrentAccount',
        DECREE: 'Decree',
        DEED_OF_ENGAGEMENT: 'DeedOfEngagement',
        DEED_OF_GENERAL: 'DeedOfGeneral',
        OTHER_FACILITY_DOC: 'OtherFacilityDoc',
        STATEMENT_LETTER: 'StatementLetter',
        TAX_REGULATION_DOC: 'TaxRegulationDoc',
        TRADE_CONFIRMATION: 'TradeConfirmation'
    });

    const val = (v) => (v === null || v === undefined ? '' : v);

    /** Field mapping per bukti potong form. Each entry: [ElementName, (row, header) => value]. */
    const TEMPLATES = Object.freeze({
        BPPU: {
            root: 'BpuBulk',
            list: 'ListOfBpu',
            item: 'Bpu',
            fields: [
                ['TaxPeriodMonth', (r) => r.month],
                ['TaxPeriodYear', (r) => r.year],
                ['CounterpartTin', (r) => r.tin],
                ['IDPlaceOfBusinessActivityOfIncomeRecipient', (r) => r.nitku],
                ['TaxCertificate', (r) => facilityCode(r)],
                ['TaxObjectCode', (r) => r.kop],
                ['TaxBase', (r) => r.dppIdr],
                ['Rate', (r) => r.rate],
                ['Document', (r) => DOCUMENT_CODE[r.docType] || DOCUMENT_CODE.OTHER],
                ['DocumentNumber', (r) => r.docNumber],
                ['DocumentDate', (r) => r.docDate],
                ['IDPlaceOfBusinessActivity', (r, h) => h.nitku],
                ['GovTreasurerOpt', () => 'N/A'],
                ['SP2DNumber', () => ''],
                ['WithholdingDate', (r) => r.taxPointDate]
            ]
        },
        BPNR: {
            root: 'BpnrBulk',
            list: 'ListOfBpnr',
            item: 'Bpnr',
            fields: [
                ['TaxPeriodMonth', (r) => r.month],
                ['TaxPeriodYear', (r) => r.year],
                ['CounterpartTin', (r) => r.tin],
                ['CounterpartName', (r) => r.entityName],
                ['CounterpartCountry', (r) => r.country],
                ['TaxCertificate', (r) => facilityCode(r)],
                ['TaxCertificateNumber', (r) => r.certNumber],
                ['TaxObjectCode', (r) => r.kop],
                ['TaxBase', (r) => r.dppIdr],
                ['Rate', (r) => r.rate],
                ['Document', (r) => DOCUMENT_CODE[r.docType] || DOCUMENT_CODE.OTHER],
                ['DocumentNumber', (r) => r.docNumber],
                ['DocumentDate', (r) => r.docDate],
                ['IDPlaceOfBusinessActivity', (r, h) => h.nitku],
                ['WithholdingDate', (r) => r.taxPointDate]
            ]
        },
        BP21: {
            root: 'Bp21Bulk',
            list: 'ListOfBp21',
            item: 'Bp21',
            fields: [
                ['TaxPeriodMonth', (r) => r.month],
                ['TaxPeriodYear', (r) => r.year],
                ['CounterpartOpt', () => 'Resident'],
                ['CounterpartTin', (r) => r.tin],
                ['IDPlaceOfBusinessActivityOfIncomeRecipient', (r) => r.nitku],
                ['TaxCertificate', (r) => facilityCode(r)],
                ['TaxObjectCode', (r) => r.kop],
                ['Gross', (r) => r.baseIdr],
                ['Deemed', (r) => r.dppPercent],
                ['Rate', (r) => r.rate],
                ['Document', (r) => DOCUMENT_CODE[r.docType] || DOCUMENT_CODE.OTHER],
                ['DocumentNumber', (r) => r.docNumber],
                ['DocumentDate', (r) => r.docDate],
                ['IDPlaceOfBusinessActivity', (r, h) => h.nitku],
                ['WithholdingDate', (r) => r.taxPointDate]
            ]
        }
    });

    const escapeXml = (value) => String(val(value))
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    /** Neutralises CSV/Excel formula injection and quotes the value. */
    const escapeCsv = (value) => {
        let s = String(val(value));
        if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) {
            s = `'${s}`;
        }
        return `"${s.replace(/"/g, '""')}"`;
    };

    /**
     * Validates rows for e-filing. Returns a list of {rowId, message}.
     */
    const validateRows = (rows, header) => {
        const issues = [];
        if (!header || !/^\d{16}$/.test(String(header.tin || ''))) {
            issues.push({ rowId: null, message: 'Company NPWP (16 digits) is missing in WHT Setup.' });
        }
        if (!header || !/^\d{22}$/.test(String(header.nitku || ''))) {
            issues.push({ rowId: null, message: 'Company NITKU (22 digits) is missing in WHT Setup.' });
        }
        rows.forEach((r) => {
            if (!r.kop) { issues.push({ rowId: r.id, message: `${r.tranId}: Kode Objek Pajak is missing on the tax code.` }); }
            if (!r.tin) { issues.push({ rowId: r.id, message: `${r.tranId}: counterparty NPWP/NIK/TIN is missing.` }); }
            if (r.form !== 'BPNR' && r.tin && !/^\d{16}$/.test(r.tin)) {
                issues.push({ rowId: r.id, message: `${r.tranId}: counterparty NPWP/NIK must be 16 digits.` });
            }
            if (r.form === 'BPNR' && !r.country) { issues.push({ rowId: r.id, message: `${r.tranId}: country is required for non-residents.` }); }
            if (r.facility !== 'NONE' && !r.certNumber) { issues.push({ rowId: r.id, message: `${r.tranId}: facility certificate number is missing.` }); }
            const allowed = FACILITY_FORMS[r.facility || 'NONE'];
            if (allowed && allowed.indexOf(r.form) < 0) {
                issues.push({ rowId: r.id, message: `${r.tranId}: facility ${r.facility} cannot be reported on ${r.form}.` });
            } else if (r.facility === 'SKB' && !facilityCode(r)) {
                issues.push({ rowId: r.id, message: `${r.tranId}: Coretax has no SKB code for ${r.typeName || 'this tax'} (KOP ${r.kop}); only PPh 22, PPh 23, deposit interest and land/building transfers.` });
            }
            if (!r.docNumber || !r.docDate) { issues.push({ rowId: r.id, message: `${r.tranId}: reference document number/date is missing.` }); }
        });
        return issues;
    };

    /**
     * Builds a Coretax bulk XML for ONE form type.
     * @param {string} form 'BPPU' | 'BPNR' | 'BP21'
     * @param {Object[]} rows register rows (already filtered to the form)
     * @param {{tin:string, nitku:string}} header withholder identity
     */
    const buildXml = (form, rows, header) => {
        const tpl = TEMPLATES[form];
        if (!tpl) {
            throw new Error(`Unsupported form ${form}`);
        }
        const lines = ['<?xml version="1.0" encoding="utf-8"?>',
            `<${tpl.root} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`,
            `  <TIN>${escapeXml(header.tin)}</TIN>`,
            `  <${tpl.list}>`];
        rows.forEach((r) => {
            lines.push(`    <${tpl.item}>`);
            tpl.fields.forEach(([name, fn]) => {
                const v = val(fn(r, header));
                lines.push(v === '' ? `      <${name} />` : `      <${name}>${escapeXml(v)}</${name}>`);
            });
            lines.push(`    </${tpl.item}>`);
        });
        lines.push(`  </${tpl.list}>`, `</${tpl.root}>`);
        return lines.join('\n');
    };

    const CSV_COLUMNS = Object.freeze([
        ['Register ID', (r) => r.id],
        ['Form', (r) => r.form],
        ['Masa Pajak', (r) => r.month],
        ['Tahun Pajak', (r) => r.year],
        ['Transaction', (r) => r.tranId],
        ['Counterparty', (r) => r.entityName],
        ['ID Type', (r) => r.idType],
        ['NPWP/NIK/TIN', (r) => r.tin],
        ['NITKU', (r) => r.nitku],
        ['Country', (r) => r.country],
        ['Tax Type', (r) => r.typeName],
        ['Tax Code', (r) => r.codeName],
        ['Kode Objek Pajak', (r) => r.kop],
        ['KAP', (r) => r.kap],
        ['KJS', (r) => r.kjs],
        ['Facility', (r) => r.facility],
        ['Certificate No', (r) => r.certNumber],
        ['Gross (IDR)', (r) => r.baseIdr],
        ['DPP (IDR)', (r) => r.dppIdr],
        ['Rate %', (r) => r.rate],
        ['PPh (IDR)', (r) => r.whtIdr],
        ['Currency', (r) => r.currency],
        ['Kurs Pajak', (r) => r.kurs],
        ['Gross (Txn Ccy)', (r) => r.base],
        ['PPh (Txn Ccy)', (r) => r.wht],
        ['Document Type', (r) => r.docType],
        ['Document No', (r) => r.docNumber],
        ['Document Date', (r) => r.docDate],
        ['Tax Point Date', (r) => r.taxPointDate],
        ['Status', (r) => r.status],
        ['Bukti Potong No', (r) => r.bpNumber],
        ['Correction', (r) => (r.isCorrection ? 'Y' : 'N')]
    ]);

    const buildCsv = (rows) => {
        const out = [CSV_COLUMNS.map(([h]) => escapeCsv(h)).join(',')];
        rows.forEach((r) => out.push(CSV_COLUMNS.map(([, fn]) => escapeCsv(fn(r))).join(',')));
        return `﻿${out.join('\r\n')}`; // BOM so Excel opens UTF-8 correctly
    };

    /**
     * Statutory deadlines for a tax period (PMK 81/2024): deposit by the 15th and
     * file the unified monthly return (SPT Masa) by the 20th of the following month.
     * Deadlines falling on weekends/holidays move to the next working day (not computed here).
     */
    const deadlines = (month, year) => {
        const m = Number(month);
        const y = Number(year);
        const nextM = m === 12 ? 1 : m + 1;
        const nextY = m === 12 ? y + 1 : y;
        const pad = (n) => String(n).padStart(2, '0');
        return {
            deposit: `${nextY}-${pad(nextM)}-15`,
            filing: `${nextY}-${pad(nextM)}-20`
        };
    };

    return { FACILITY_CODE, DOCUMENT_CODE, TEMPLATES, escapeXml, escapeCsv, validateRows, buildXml, buildCsv, deadlines };
});
