/**
 * idl_vat_gl_kmk.js
 * Indonesia Localization - Custom GL Lines plug-in: posts the Kurs KMK VAT adjustment.
 *
 * VAT on a foreign-currency transaction must be booked at the Ministry of Finance rate (Kurs KMK), while NetSuite
 * posts it at the transaction exchange rate. The VAT user event (idl_vat_engine) computes the difference per VAT
 * account and stores balanced lines, in base currency, in custbody_idl_gl_lines; this plug-in only replays them.
 * Example (USD 100 + VAT 11, rate 15,000, KMK 14,000): Dr VAT 11,000 / Cr KMK FX gain 11,000.
 *
 * Applies to the primary accounting book only. Must finish within the plug-in time limit: no searches or loads.
 *
 * VERIFY IN THE ACCOUNT: the 2.x Custom GL plug-in API (property names on custom lines) and that custom line
 * amounts are in the base currency of the subsidiary. Both setter methods and properties are supported below.
 *
 * @NApiVersion 2.1
 * @NScriptType CustomGLPlugin
 * @NModuleScope SameAccount
 */
define(['N/log', './lib/idl_vat_constants'], (log, C) => {

    const isPrimaryBook = (book) => {
        if (!book) { return true; }
        if (typeof book.isPrimary === 'function') { return book.isPrimary(); }
        if (book.isPrimary !== undefined) { return !!book.isPrimary; }
        return true;
    };

    /** Sets a value on a custom line through a setter (setAccountId) or a property (accountId). */
    const put = (line, name, value) => {
        const setter = `set${name.charAt(0).toUpperCase()}${name.slice(1)}`;
        if (typeof line[setter] === 'function') {
            line[setter](value);
        } else {
            line[name] = value;
        }
    };

    const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v));

    const customizeGlImpact = (context) => {
        if (!isPrimaryBook(context.book)) { return; }
        const rec = context.transactionRecord;
        const raw = rec.getValue({ fieldId: C.BODY.GL_LINES });
        if (!raw) { return; }
        let lines;
        try {
            lines = JSON.parse(raw);
        } catch (e) {
            log.error({ title: 'IDL KMK GL lines', details: `Invalid JSON on transaction ${rec.id}` });
            return;
        }
        const debit = lines.reduce((s, l) => s + num(l.debit), 0);
        const credit = lines.reduce((s, l) => s + num(l.credit), 0);
        if (Math.abs(debit - credit) > 0.005) {
            log.error({ title: 'IDL KMK GL lines', details: `Unbalanced lines on transaction ${rec.id}: ${debit} / ${credit}` });
            return;
        }
        lines.forEach((l) => {
            const line = context.customLines.addNewLine();
            put(line, 'accountId', Number(l.account));
            if (num(l.debit)) { put(line, 'debitAmount', num(l.debit)); }
            if (num(l.credit)) { put(line, 'creditAmount', num(l.credit)); }
            put(line, 'memo', l.memo || 'VAT at Kurs KMK');
            if (l.entity) { put(line, 'entityId', Number(l.entity)); }
            if (l.department) { put(line, 'departmentId', Number(l.department)); }
            if (l.class) { put(line, 'classId', Number(l.class)); }
            if (l.location) { put(line, 'locationId', Number(l.location)); }
        });
    };

    return { customizeGlImpact };
});
