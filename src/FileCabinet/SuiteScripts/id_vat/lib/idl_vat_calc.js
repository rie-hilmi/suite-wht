/**
 * idl_vat_calc.js
 * Pure VAT (PPN / PPnBM) computation for Coretax e-Faktur - no N/ dependencies, unit-tested in Node.
 *
 *  - Line values in Rupiah at Kurs KMK: unit price, quantity, discount, DPP (TaxBase), DPP Nilai Lain (OtherTaxBase),
 *    VAT rate / amount and PPnBM (STLG) rate / amount, from the IDL VAT Code Mapping of the line's tax code.
 *  - Discount lines are allocated to the line before them, or to the lines of their subtotal group when they follow a
 *    subtotal; a header discount and negative down-payment lines (settlement invoice) are allocated pro rata.
 *  - KMK GL difference (D7): VAT posted at the transaction exchange rate minus VAT at Kurs KMK, in base currency,
 *    per VAT account, turned into balanced GL lines for the Custom GL Lines plug-in.
 *
 * PMK 131/2024: standard goods and services use VATRate 12 on DPP Nilai Lain = 11/12 x DPP (effective 11%).
 * Luxury goods use 12 on the full DPP plus PPnBM.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], () => {

    const CATEGORY = Object.freeze({
        STANDARD: 'STANDARD', LUXURY: 'LUXURY', SPECIFIC: 'SPECIFIC', NOT_COLLECTED: 'NOT_COLLECTED',
        EXEMPT: 'EXEMPT', ZERO: 'ZERO', OUT_OF_SCOPE: 'OUT_OF_SCOPE'
    });

    /** Categories whose VAT is reported on the faktur but not charged (Kode Transaksi 07 / 08): nothing is posted. */
    const NOT_CHARGED = [CATEGORY.NOT_COLLECTED, CATEGORY.EXEMPT];

    const DEFAULT_VAT_RATE = 12;

    const toNumber = (v) => {
        if (v === null || v === undefined || v === '') { return 0; }
        const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
        return isFinite(n) ? n : 0;
    };

    /** Half-up rounding to `decimals` places, robust to binary floating point (1.005 -> 1.01). */
    const round = (value, decimals) => {
        const d = decimals === undefined ? 2 : decimals;
        const f = Math.pow(10, d);
        const n = toNumber(value);
        const r = Math.round(Math.abs(n) * f + 1e-7) / f;
        return n < 0 ? -r : r;
    };
    const round2 = (v) => round(v, 2);

    /**
     * Normalises a VAT code mapping.
     * @param {object} m - {category, vatRate, dppNumerator, dppDenominator, ppnbmRate, vatAccount, inputVatAccount, trxCode}
     */
    const normaliseMapping = (m) => {
        if (!m) { return null; }
        const category = m.category || CATEGORY.STANDARD;
        let num = toNumber(m.dppNumerator);
        let den = toNumber(m.dppDenominator);
        // DPP Nilai Lain 11/12 applies to everything but luxury goods and specific (besaran tertentu) DPP.
        if (category !== CATEGORY.LUXURY && category !== CATEGORY.SPECIFIC && !num && !den) { num = 11; den = 12; }
        if (category === CATEGORY.LUXURY) { num = 1; den = 1; }
        if (!num) { num = 1; }
        if (!den) { den = 1; }
        let vatRate = m.vatRate === '' || m.vatRate === null || m.vatRate === undefined ? DEFAULT_VAT_RATE : toNumber(m.vatRate);
        if (category === CATEGORY.ZERO) { vatRate = 0; }
        return Object.assign({}, m, { category, dppNumerator: num, dppDenominator: den, vatRate, ppnbmRate: toNumber(m.ppnbmRate) });
    };

    // ------------------------------------------------------------------ discount allocation

    /** Spreads `amount` over `targets` in proportion to their `net`, so that the parts add up exactly (2 decimals). */
    const spread = (targets, amount) => {
        const total = targets.reduce((s, t) => s + t.net, 0);
        if (!targets.length || !total) { return false; }
        let left = round2(amount);
        targets.forEach((t, i) => {
            const part = i === targets.length - 1 ? left : round2(amount * t.net / total);
            t.net = round2(t.net + part);
            left = round2(left - part);
        });
        return true;
    };

    /**
     * Applies discount lines, header discount and down-payment deductions to the net amounts of the item lines.
     * @param {Array} lines - {kind: 'ITEM'|'DISCOUNT'|'SUBTOTAL'|'OTHER', amount, isDp, ...} in sublist order
     * @param {number} headerDiscount - body discount total in transaction currency (negative = discount)
     * @returns {{lines:Array, messages:string[]}} item lines with `net` (transaction currency)
     */
    const allocate = (lines, headerDiscount) => {
        const messages = [];
        const items = [];
        let group = [];
        let previous = null;
        lines.forEach((l) => {
            if (l.kind === 'ITEM') {
                const item = Object.assign({}, l, { net: round2(l.amount) });
                items.push(item);
                group.push(item);
                previous = item;
            } else if (l.kind === 'SUBTOTAL') {
                previous = { subtotal: group };
                group = [];
            } else if (l.kind === 'DISCOUNT') {
                const targets = previous ? (previous.subtotal ? previous.subtotal : [previous]) : [];
                if (!spread(targets.filter((t) => !t.isDp), toNumber(l.amount))) {
                    messages.push(`Discount line ${l.line + 1} does not follow an item or subtotal: it was spread over all lines.`);
                    spread(items.filter((t) => !t.isDp), toNumber(l.amount));
                }
            }
        });
        if (toNumber(headerDiscount)) {
            spread(items.filter((t) => !t.isDp), toNumber(headerDiscount));
        }
        // Negative down-payment lines (deduction of an earlier down payment invoice) reduce the DPP of the
        // settlement invoice: spread over the other lines.
        const deductions = items.filter((t) => t.isDp && t.net < 0);
        const others = items.filter((t) => !t.isDp);
        deductions.forEach((d) => {
            if (spread(others, d.net)) { d.allocated = true; }
        });
        return { lines: items.filter((t) => !t.allocated), deductions, messages };
    };

    /** Down payment flag of the transaction: positive DP lines = down payment, negative = settlement. */
    const downPaymentFlag = (lines) => {
        const dp = lines.filter((l) => l.kind === 'ITEM' && l.isDp);
        if (dp.some((l) => toNumber(l.amount) < 0)) { return 'SETTLEMENT'; }
        if (dp.some((l) => toNumber(l.amount) > 0)) { return 'DOWN_PAYMENT'; }
        return 'NORMAL';
    };

    // ------------------------------------------------------------------ line computation

    /**
     * Rupiah values of one item line.
     * @param {object} l - {net, quantity, rate (unit price, transaction currency), taxAmount}
     * @param {object} mapping - normalised VAT code mapping
     * @param {number} kmk - IDR per one unit of the transaction currency (1 for IDR)
     */
    const computeLine = (l, mapping, kmk) => {
        let qty = Math.abs(toNumber(l.quantity));
        const dpp = round2(Math.abs(l.net) * kmk);
        let price = round2(Math.abs(toNumber(l.rate)) * kmk);
        if (!qty) { qty = 1; }
        if (!price || round2(price * qty) < dpp) { price = round2(round2(Math.abs(toNumber(l.amount)) * kmk) / qty); }
        if (round2(price * qty) < dpp) { price = round2(dpp / qty); }
        const discount = Math.max(0, round2(price * qty - dpp));
        const otherDpp = round2(dpp * mapping.dppNumerator / mapping.dppDenominator);
        const vat = round2(otherDpp * mapping.vatRate / 100);
        const ppnbm = mapping.ppnbmRate ? round2(dpp * mapping.ppnbmRate / 100) : 0;
        return { price, quantity: qty, discount, dpp, otherDpp, vatRate: mapping.vatRate, vat, ppnbmRate: mapping.ppnbmRate, ppnbm };
    };

    /**
     * Computes all Coretax values of a transaction.
     * @param {object} p
     * @param {Array} p.lines - see allocate(); ITEM lines also carry {line, sublist, taxCode, quantity, rate, taxAmount}
     * @param {number} p.headerDiscount
     * @param {object} p.mappings - taxCodeId -> mapping (raw, normalised here)
     * @param {number} p.kmk - IDR per unit of transaction currency
     * @param {number} p.exchangeRate - transaction currency -> base currency (NetSuite rate on the transaction)
     * @param {number} p.idrBaseRate - IDR -> base currency (1 when the base currency is IDR)
     * @param {number} p.basePrecision - decimals of the base currency (0 for IDR, 2 for USD)
     * @param {string} p.vatSide - 'CREDIT' when the transaction credits VAT (invoice, cash sale, bill credit), 'DEBIT' otherwise
     * @param {string} [p.direction] - 'OUTPUT' (sales, credit memo: output VAT account) or 'INPUT' (bill, bill credit:
     *                                 input VAT account). Blank = derived from vatSide (invoice / bill).
     * @returns {{lines:Array, totals:object, accounts:Array, dpFlag:string, messages:string[]}}
     */
    const compute = (p) => {
        const kmk = toNumber(p.kmk) || 1;
        const { lines, deductions, messages } = allocate(p.lines || [], p.headerDiscount);
        const out = [];
        const totals = { dpp: 0, otherDpp: 0, vat: 0, ppnbm: 0, vatTxn: 0, dpDpp: 0, dpVat: 0 };
        const byAccount = {};
        const unmapped = new Set();

        lines.forEach((l) => {
            const raw = p.mappings ? p.mappings[String(l.taxCode)] : null;
            const mapping = normaliseMapping(raw);
            const taxTxn = toNumber(l.taxAmount);
            if (!mapping) {
                if (taxTxn) { unmapped.add(String(l.taxCode)); }
                out.push({ line: l.line, sublist: l.sublist, include: false });
                return;
            }
            if (mapping.category === CATEGORY.OUT_OF_SCOPE) {
                out.push({ line: l.line, sublist: l.sublist, include: false });
                return;
            }
            const v = computeLine(l, mapping, kmk);
            const sign = l.net < 0 ? -1 : 1;
            out.push(Object.assign({ line: l.line, sublist: l.sublist, include: true, isDp: !!l.isDp, sign }, v));
            totals.dpp = round2(totals.dpp + sign * v.dpp);
            totals.otherDpp = round2(totals.otherDpp + sign * v.otherDpp);
            totals.vat = round2(totals.vat + sign * v.vat);
            totals.ppnbm = round2(totals.ppnbm + sign * v.ppnbm);
            if (NOT_CHARGED.indexOf(mapping.category) >= 0) { return; }
            totals.vatTxn = round2(totals.vatTxn + taxTxn);
            // The VAT account depends on output / input VAT, not on the side: a credit memo debits output VAT.
            const output = p.direction ? p.direction === 'OUTPUT' : p.vatSide === 'CREDIT';
            const account = output ? mapping.vatAccount : mapping.inputVatAccount;
            const key = String(account || '');
            byAccount[key] = byAccount[key] || { account: key, vatTxn: 0, vatIdr: 0 };
            byAccount[key].vatTxn += taxTxn;
            byAccount[key].vatIdr = round2(byAccount[key].vatIdr + sign * v.vat);
            // NetSuite tax amount at KMK vs the Coretax VAT: a different tax code rate shows up here.
            // Tolerance: 1 Rupiah plus the rounding of the tax amount in transaction currency (0.01 x KMK).
            // A tax group of PPN and PPnBM posts both in one tax amount.
            const expected = round2(sign * (v.vat + v.ppnbm));
            if (Math.abs(round2(taxTxn * kmk) - expected) > 1 + 0.01 * kmk) {
                messages.push(`Line ${l.line + 1}: tax amount ${taxTxn} at Kurs KMK (${round2(taxTxn * kmk)}) differs from the Coretax VAT${v.ppnbm ? ' + PPnBM' : ''} ${expected}. Check the rate of the tax code and its IDL VAT Code Mapping.`);
            }
        });
        deductions.filter((d) => !d.allocated).forEach((d) => {
            messages.push(`Down payment deduction on line ${d.line + 1} could not be allocated: the transaction has no other lines.`);
        });
        (p.lines || []).filter((l) => l.kind === 'ITEM' && l.isDp).forEach((l) => {
            const m = normaliseMapping(p.mappings ? p.mappings[String(l.taxCode)] : null);
            if (!m) { return; }
            const dpp = round2(Math.abs(toNumber(l.amount)) * kmk);
            totals.dpDpp = round2(totals.dpDpp + dpp);
            totals.dpVat = round2(totals.dpVat + round2(round2(dpp * m.dppNumerator / m.dppDenominator) * m.vatRate / 100));
        });
        unmapped.forEach((code) => messages.push(`Tax code ${code} has no IDL VAT Code Mapping: its lines are not reported to Coretax.`));

        const accounts = Object.keys(byAccount).map((k) => byAccount[k]);
        return { lines: out, totals, accounts, dpFlag: downPaymentFlag(p.lines || []), messages, kmk };
    };

    // ------------------------------------------------------------------ KMK GL difference (D7)

    /**
     * VAT difference in base currency per VAT account and the balancing GL lines.
     *   posted  = VAT_txn x exchange rate            (what NetSuite posted)
     *   correct = VAT_txn x KMK x rate(IDR -> base)  (VAT at Kurs KMK)
     *   diff    = posted - correct
     * Sales example (VAT credited): USD 11 VAT, rate 15,000, KMK 14,000 -> diff 11,000:
     *   Dr VAT 11,000 / Cr KMK gain 11,000.
     * @param {object} p - {accounts (from compute), kmk, exchangeRate, idrBaseRate, basePrecision, vatSide,
     *                      gainAccount, lossAccount, memo}
     * @returns {{diff:number, lines:Array<{account:string, debit:number, credit:number, memo:string}>, errors:string[]}}
     */
    const glDifference = (p) => {
        const prec = p.basePrecision === undefined ? 2 : p.basePrecision;
        const kmk = toNumber(p.kmk) || 1;
        const fx = toNumber(p.exchangeRate) || 1;
        const idrBase = toNumber(p.idrBaseRate) || 1;
        const errors = [];
        const lines = [];
        let diffTotal = 0;
        const gain = String(p.gainAccount || '');
        const loss = String(p.lossAccount || '') || gain;
        (p.accounts || []).forEach((a) => {
            const posted = round(a.vatTxn * fx, prec);
            const correct = round(a.vatTxn * kmk * idrBase, prec);
            const diff = round(posted - correct, prec);
            if (!diff) { return; }
            diffTotal = round(diffTotal + diff, prec);
            if (!a.account) {
                errors.push('The IDL VAT Code Mapping of a tax code used on this transaction has no VAT account for the Kurs KMK adjustment.');
                return;
            }
            // Moving VAT towards the KMK value: reduce the VAT balance by `diff` on its own side.
            const vatDebit = (p.vatSide === 'CREDIT') === (diff > 0);
            const amt = Math.abs(diff);
            // The other side goes to profit and loss: credited = gain, debited = loss.
            const plAccount = vatDebit ? gain : loss;
            if (!plAccount) {
                errors.push('Set the KMK FX Gain Account (and optionally the Loss Account) in the IDL Setup of this subsidiary.');
                return;
            }
            const memo = p.memo || 'VAT at Kurs KMK';
            lines.push({ account: a.account, debit: vatDebit ? amt : 0, credit: vatDebit ? 0 : amt, memo });
            lines.push({ account: plAccount, debit: vatDebit ? 0 : amt, credit: vatDebit ? amt : 0, memo });
        });
        return { diff: diffTotal, lines: errors.length ? [] : lines, errors };
    };

    return { CATEGORY, NOT_CHARGED, DEFAULT_VAT_RATE, toNumber, round, round2, normaliseMapping, allocate, downPaymentFlag, computeLine, compute, glDifference };
});
