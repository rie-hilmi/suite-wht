/**
 * idwht_calc.js
 * Pure calculation engine for Indonesian income-tax withholding (PPh potong/pungut).
 * No N/ module dependencies so it can run in client scripts, server scripts and unit tests.
 *
 * Indonesian rules implemented here:
 *  - Tax base (DPP) is the gross amount EXCLUDING VAT (PPN). Callers must pass net-of-VAT line amounts.
 *  - DPP may be a percentage of gross (e.g. PPh 21 non-employee = 50% of gross, PMK 168/2023).
 *  - Flat rates (PPh 4(2), 15, 22, 23, 26) and progressive Article 17(1)(a) rates (PPh 21, UU HPP).
 *  - Surcharge when the recipient has no valid NPWP/NIK (PPh 21 +20%, PPh 22/23 +100%) - configured per tax type.
 *  - Facilities: SKB (exemption letter -> 0 but reported), tax treaty / SKD (reduced rate, PPh 26),
 *    DTP (borne by government -> reported but not deducted), PP 55/2022 (caller swaps to the 0.5% final code).
 *  - Gross-up (PPh ditanggung pemberi penghasilan): tax computed on net + tax.
 *  - Reporting amounts in Rupiah, converted at the Ministry of Finance rate (Kurs Pajak / KMK).
 *  - Configurable rounding of the tax amount: method (No Rounding, Round-Up, Round-Down, Round-Off) and
 *    precision (step), e.g. 1 = whole Rupiah, 10 = tens, 0.01 = cents. Default: Round-Up to 1.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], () => {

    /** NONE = no rounding, UP = away from zero, DOWN = toward zero, HALF_UP = Round-Off (half away from zero). */
    const ROUNDING = Object.freeze({ NONE: 'NONE', DOWN: 'DOWN', HALF_UP: 'HALF_UP', UP: 'UP' });
    const DEFAULT_ROUNDING = ROUNDING.UP;
    const DEFAULT_PRECISION = 1;
    const METHOD = Object.freeze({ FLAT: 'FLAT', PROGRESSIVE: 'PROGRESSIVE' });
    /** ETC (other facility) is calculated like NONE and reported with its certificate number. */
    const FACILITY = Object.freeze({ NONE: 'NONE', SKB: 'SKB', PP55: 'PP55', TREATY: 'TREATY', DTP: 'DTP', ETC: 'ETC' });

    /**
     * Article 17(1)(a) individual rates as amended by UU 7/2021 (HPP), in Rupiah.
     * upTo = upper bound of the bracket (inclusive), null = no upper bound.
     */
    const ARTICLE_17_BRACKETS = Object.freeze([
        Object.freeze({ upTo: 60000000, rate: 5 }),
        Object.freeze({ upTo: 250000000, rate: 15 }),
        Object.freeze({ upTo: 500000000, rate: 25 }),
        Object.freeze({ upTo: 5000000000, rate: 30 }),
        Object.freeze({ upTo: null, rate: 35 })
    ]);

    const EPSILON = 1e-9;

    const toNumber = (value) => {
        const n = typeof value === 'string' ? parseFloat(value.replace('%', '')) : Number(value);
        return Number.isFinite(n) ? n : 0;
    };

    /**
     * Rounds a value. Rounding is symmetric around zero so negative (credit) amounts mirror positives.
     * @param {number} value
     * @param {number} decimals
     * @param {string} [mode] ROUNDING.*
     */
    const round = (value, decimals, mode) => {
        const v = toNumber(value);
        const d = Math.max(0, Math.floor(toNumber(decimals)));
        const factor = Math.pow(10, d);
        const sign = v < 0 ? -1 : 1;
        // Pre-round to 9 decimals to remove binary floating point noise (e.g. 0.1 * 3).
        const scaled = Math.round(Math.abs(v) * factor * 1e6) / 1e6;
        let r;
        switch (mode) {
            case ROUNDING.DOWN: r = Math.floor(scaled + EPSILON); break;
            case ROUNDING.UP: r = Math.ceil(scaled - EPSILON); break;
            default: r = Math.floor(scaled + 0.5 + EPSILON);
        }
        const out = (sign * r) / factor;
        return out === 0 ? 0 : out; // avoid -0
    };

    /** Number of decimals of a step such as 10, 1, 0.5 or 0.01. */
    const decimalsOf = (step) => {
        const s = String(step);
        const exp = s.indexOf('e-');
        if (exp >= 0) {
            const mantissa = s.slice(0, exp);
            const dot = mantissa.indexOf('.');
            return parseInt(s.slice(exp + 2), 10) + (dot < 0 ? 0 : mantissa.length - dot - 1);
        }
        const dot = s.indexOf('.');
        return dot < 0 ? 0 : s.length - dot - 1;
    };

    /**
     * Rounds a value to a multiple of `precision` (the rounding step).
     *   roundTo(1.1, UP, 1)        = 2         roundTo(111.12, UP, 10)     = 120
     *   roundTo(111.12, DOWN, 10)  = 110       roundTo(111.123, UP, 0.01)  = 111.13
     *   roundTo(111.125, HALF_UP, 0.01) = 111.13 (Round-Off)
     * Symmetric around zero (credits mirror debits). NONE returns the value unchanged.
     * @param {number} value
     * @param {string} mode       ROUNDING.*
     * @param {number} [precision=1] positive step
     */
    const roundTo = (value, mode, precision) => {
        const v = toNumber(value);
        if (mode === ROUNDING.NONE) { return v; }
        const step = toNumber(precision) > 0 ? toNumber(precision) : DEFAULT_PRECISION;
        const sign = v < 0 ? -1 : 1;
        // 15 significant digits removes binary noise (111.125 / 0.01 = 11112.499999999998).
        const q = Number((Math.abs(v) / step).toPrecision(15));
        let n;
        switch (mode) {
            case ROUNDING.DOWN: n = Math.floor(q); break;
            case ROUNDING.UP: n = Math.ceil(q); break;
            default: n = Math.floor(q + 0.5);
        }
        const out = Number((sign * n * step).toFixed(Math.min(20, decimalsOf(step))));
        return out === 0 ? 0 : out;
    };

    /**
     * Validates and normalises a bracket table. Accepts an array or JSON text.
     * @returns {Array<{upTo:number|null, rate:number}>}
     */
    const parseBrackets = (input) => {
        if (input === null || input === undefined || input === '') {
            return ARTICLE_17_BRACKETS;
        }
        const raw = typeof input === 'string' ? JSON.parse(input) : input;
        if (!Array.isArray(raw) || raw.length === 0) {
            throw new Error('Progressive brackets must be a non-empty array.');
        }
        let previous = 0;
        const out = raw.map((b, i) => {
            const upTo = b.upTo === null || b.upTo === undefined || b.upTo === '' ? null : toNumber(b.upTo);
            const rate = toNumber(b.rate);
            if (rate < 0 || rate >= 100) {
                throw new Error(`Bracket ${i + 1}: rate must be between 0 and 100.`);
            }
            if (upTo !== null && upTo <= previous) {
                throw new Error(`Bracket ${i + 1}: upper bounds must be ascending.`);
            }
            if (upTo === null && i !== raw.length - 1) {
                throw new Error('Only the last bracket may be open-ended.');
            }
            previous = upTo === null ? previous : upTo;
            return { upTo, rate };
        });
        if (out[out.length - 1].upTo !== null) {
            throw new Error('The last bracket must be open-ended (upTo: null).');
        }
        return out;
    };

    /**
     * Progressive tax on an amount (Rupiah). Negative amounts mirror positives (credits).
     */
    const progressiveTax = (amount, brackets) => {
        const table = parseBrackets(brackets);
        const sign = amount < 0 ? -1 : 1;
        let remaining = Math.abs(toNumber(amount));
        let lower = 0;
        let tax = 0;
        for (const b of table) {
            if (remaining <= 0) { break; }
            const width = b.upTo === null ? remaining : Math.min(remaining, b.upTo - lower);
            tax += width * b.rate / 100;
            remaining -= width;
            lower = b.upTo === null ? lower : b.upTo;
        }
        return sign * tax;
    };

    /**
     * Distributes a total over weights proportionally, so the parts add up exactly to the total.
     * The rounding difference goes to the line with the largest absolute weight.
     */
    const allocate = (total, weights, decimals) => {
        const sumW = weights.reduce((s, w) => s + toNumber(w), 0);
        if (Math.abs(sumW) < EPSILON) {
            return weights.map(() => 0);
        }
        const parts = weights.map((w) => round(total * toNumber(w) / sumW, decimals));
        const diff = round(total - parts.reduce((s, p) => s + p, 0), decimals);
        if (diff !== 0) {
            let idx = 0;
            weights.forEach((w, i) => { if (Math.abs(toNumber(w)) > Math.abs(toNumber(weights[idx]))) { idx = i; } });
            parts[idx] = round(parts[idx] + diff, decimals);
        }
        return parts;
    };

    /**
     * Computes the withholding for ONE tax code on ONE transaction (lines already aggregated).
     *
     * @param {Object} p
     * @param {number} p.base               Sum of line amounts (net of VAT) in transaction currency.
     * @param {boolean} p.isIdr             Transaction currency is IDR.
     * @param {number} [p.kurs=1]           Kurs Pajak (IDR per 1 unit of transaction currency).
     * @param {number} [p.txnDecimals]      Currency precision of the transaction (default 0 for IDR, else 2).
     * @param {string} p.method             METHOD.FLAT | METHOD.PROGRESSIVE
     * @param {number} p.rate               Nominal rate in percent (flat method).
     * @param {number} [p.dppPercent=100]   DPP as % of gross.
     * @param {Array|string} [p.brackets]   Progressive brackets (defaults to Article 17).
     * @param {number} [p.surchargePercent=0] Surcharge in percent of the tax (applied only if surchargeApplies).
     * @param {boolean} [p.surchargeApplies=false]
     * @param {string} [p.facility=NONE]    FACILITY.*
     * @param {number} [p.facilityRate]     Treaty rate in percent of gross (TREATY only).
     * @param {boolean} [p.grossUp=false]   Tax borne by payer.
     * @param {string} [p.rounding=UP]      Rounding method for the tax amount (ROUNDING.*).
     * @param {number} [p.roundingPrecision=1] Rounding step for the tax amount (e.g. 1, 10, 0.01).
     * @returns {Object} result
     *
     * Rounding: the Rupiah tax is rounded with the configured method and precision. On IDR transactions that
     * amount is also the posted amount; if the currency has fewer decimals than the precision, it is rounded
     * again to the currency's decimals with the same method (Round-Off when No Rounding is selected).
     * On foreign-currency transactions the posted amount is rounded half up to the currency's decimals; the
     * configured method and precision apply to the Rupiah amount reported.
     */
    const computeCode = (p) => {
        const isIdr = !!p.isIdr;
        const kurs = isIdr ? 1 : toNumber(p.kurs);
        if (!isIdr && kurs <= 0) {
            throw new Error('Kurs Pajak (MoF exchange rate) is required for non-IDR transactions.');
        }
        const txnDecimals = p.txnDecimals === undefined || p.txnDecimals === null
            ? (isIdr ? 0 : 2) : toNumber(p.txnDecimals);
        const rounding = p.rounding || DEFAULT_ROUNDING;
        const precision = toNumber(p.roundingPrecision) > 0 ? toNumber(p.roundingPrecision) : DEFAULT_PRECISION;
        /** Configured rounding of a tax amount in Rupiah. NONE keeps 2 decimals (sub-Rupiah is not reportable). */
        const roundTax = (v) => (rounding === ROUNDING.NONE ? round(v, 2, ROUNDING.HALF_UP) : roundTo(v, rounding, precision));
        /** Fits an amount to the transaction currency's decimals without changing it when it already fits. */
        const toCurrency = (v) => round(v, txnDecimals, rounding === ROUNDING.NONE ? ROUNDING.HALF_UP : rounding);
        const facility = p.facility || FACILITY.NONE;
        let method = p.method || METHOD.FLAT;
        let rate = toNumber(p.rate);
        let dppPercent = p.dppPercent === undefined || p.dppPercent === null || p.dppPercent === '' ? 100 : toNumber(p.dppPercent);
        let surchargeApplies = !!p.surchargeApplies && toNumber(p.surchargePercent) > 0;

        if (facility === FACILITY.TREATY) {
            // Treaty (P3B) rate replaces the domestic rate; applied to gross, no surcharge.
            method = METHOD.FLAT;
            rate = toNumber(p.facilityRate);
            dppPercent = 100;
            surchargeApplies = false;
        }
        if (dppPercent < 0 || dppPercent > 100) {
            throw new Error('DPP percentage must be between 0 and 100.');
        }
        const surchargeFactor = surchargeApplies ? 1 + toNumber(p.surchargePercent) / 100 : 1;
        const grossUp = !!p.grossUp && facility !== FACILITY.DTP && facility !== FACILITY.SKB;

        /** Tax for a given gross base in transaction currency. */
        const taxFor = (baseTxn) => {
            // Exact (unrounded) Rupiah base: the tax is computed on it so that 2-decimal IDR ledgers are exact;
            // the reported gross / DPP are whole Rupiah.
            const baseIdrExact = isIdr ? baseTxn : baseTxn * kurs;
            const dppIdrExact = baseIdrExact * dppPercent / 100;
            const baseIdr = round(baseIdrExact, 0, ROUNDING.HALF_UP);
            const dppIdr = round(dppIdrExact, 0, ROUNDING.HALF_UP);
            let whtIdr;
            let whtTxn;
            if (method === METHOD.PROGRESSIVE) {
                whtIdr = roundTax(progressiveTax(dppIdrExact, p.brackets) * surchargeFactor);
                whtTxn = isIdr ? toCurrency(whtIdr) : round(whtIdr / kurs, txnDecimals, ROUNDING.HALF_UP);
            } else {
                const factor = rate / 100 * surchargeFactor;
                whtIdr = roundTax(dppIdrExact * factor);
                whtTxn = isIdr
                    ? toCurrency(whtIdr)
                    : round(round(baseTxn * dppPercent / 100, txnDecimals, ROUNDING.HALF_UP) * factor, txnDecimals, ROUNDING.HALF_UP);
            }
            return { baseIdr, dppIdr, whtIdr, whtTxn };
        };

        const netBase = round(toNumber(p.base), txnDecimals, ROUNDING.HALF_UP);
        let grossBase = netBase;
        let t = taxFor(grossBase);
        if (grossUp) {
            const nominal = method === METHOD.PROGRESSIVE ? 0.35 : rate / 100;
            if (nominal * dppPercent / 100 * surchargeFactor >= 1) {
                throw new Error('Gross-up is impossible when the effective rate is 100% or more.');
            }
            // Seed with the analytical flat-rate solution net / (1 - r), then iterate
            // gross = net + tax(gross) until stable (converges because the tax rate is < 100%).
            if (method === METHOD.FLAT) {
                grossBase = round(netBase / (1 - rate / 100 * dppPercent / 100 * surchargeFactor), txnDecimals, ROUNDING.HALF_UP);
                t = taxFor(grossBase);
            }
            for (let i = 0; i < 100; i++) {
                const next = round(netBase + t.whtTxn, txnDecimals, ROUNDING.HALF_UP);
                if (next === grossBase) { break; }
                grossBase = next;
                t = taxFor(grossBase);
            }
        }

        let wht = t.whtTxn;
        let whtIdr = t.whtIdr;
        let posted = true;
        if (facility === FACILITY.SKB) {
            wht = 0;
            whtIdr = 0;
            posted = false;
        } else if (facility === FACILITY.DTP) {
            posted = false; // Reported in the bukti potong but borne by the government.
        }
        if (wht === 0) {
            posted = false;
        }

        // Effective rate actually applied to DPP (percent), incl. surcharge; informative for progressive.
        let effectiveRate;
        if (method === METHOD.PROGRESSIVE) {
            effectiveRate = t.dppIdr !== 0 ? round(t.whtIdr / t.dppIdr * 100, 4, ROUNDING.HALF_UP) : 0;
        } else {
            effectiveRate = round(rate * surchargeFactor, 4, ROUNDING.HALF_UP);
        }
        if (facility === FACILITY.SKB) {
            effectiveRate = 0;
        }

        return {
            netBase,
            base: grossBase,
            grossUpAmount: grossUp ? round(grossBase - netBase, txnDecimals, ROUNDING.HALF_UP) : 0,
            baseIdr: t.baseIdr,
            dppIdr: t.dppIdr,
            dppPercent,
            wht,
            whtIdr,
            rate: effectiveRate,
            nominalRate: method === METHOD.PROGRESSIVE ? null : rate,
            method,
            surchargeApplied: surchargeApplies,
            facility,
            grossUp,
            posted,
            kurs
        };
    };

    return {
        ROUNDING, DEFAULT_ROUNDING, DEFAULT_PRECISION, METHOD, FACILITY, ARTICLE_17_BRACKETS,
        round, roundTo, toNumber, parseBrackets, progressiveTax, allocate, computeCode
    };
});
