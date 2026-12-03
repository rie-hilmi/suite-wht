/**
 * idwht_tin.js
 * Validation of Indonesian taxpayer identifiers. Pure module (no N/ dependencies).
 *
 *  - NPWP: 16 digits since PMK 112/PMK.03/2022 (legacy 15-digit NPWP is converted by prefixing "0").
 *  - NIK : 16-digit resident ID (KTP) which serves as NPWP for resident individuals (UU HPP).
 *  - NITKU: 22 digits = 16-digit NPWP/NIK + 6-digit place-of-business suffix ("000000" = head office).
 *  - Foreign TIN: free text (non-resident, PPh 26).
 *  - Passport / Other ID: free text, used for buyers or recipients without NPWP or NIK (Coretax buyer documents
 *    "Passport" and "Other ID"). Passport holders are treated as non-residents; Other ID as an identity
 *    without NPWP (the no-NPWP surcharge applies to withholding).
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], () => {

    const ID_TYPE = Object.freeze({ NPWP: 'NPWP', NIK: 'NIK', FOREIGN: 'FOREIGN', PASSPORT: 'PASSPORT', OTHER: 'OTHER' });

    /** ID types stored as free text (no NPWP check and no NITKU). */
    const FREE_TEXT = Object.freeze([ID_TYPE.FOREIGN, ID_TYPE.PASSPORT, ID_TYPE.OTHER]);
    const isFreeText = (idType) => FREE_TEXT.indexOf(idType) >= 0;

    /** Non-resident identities (PPh 26 instead of the no-NPWP surcharge). */
    const isNonResident = (idType) => idType === ID_TYPE.FOREIGN || idType === ID_TYPE.PASSPORT;

    /** Coretax BuyerDocument value of an ID type. */
    const CORETAX_DOCUMENT = Object.freeze({ NPWP: 'TIN', NIK: 'National ID', FOREIGN: 'Other ID', PASSPORT: 'Passport', OTHER: 'Other ID' });
    const HEAD_OFFICE_SUFFIX = '000000';

    const digitsOnly = (value) => String(value === null || value === undefined ? '' : value).replace(/[^0-9]/g, '');

    const isAllSameDigit = (s) => /^(\d)\1*$/.test(s);

    /** Basic NIK plausibility: province 11-94, day 01-31 (+40 for women), month 01-12. */
    const checkNik = (nik) => {
        const errors = [];
        if (!/^\d{16}$/.test(nik)) {
            errors.push('NIK must be exactly 16 digits.');
            return errors;
        }
        const province = parseInt(nik.substring(0, 2), 10);
        const day = parseInt(nik.substring(6, 8), 10);
        const month = parseInt(nik.substring(8, 10), 10);
        if (province < 11 || province > 94) {
            errors.push('NIK province code (digits 1-2) is not valid.');
        }
        if (!((day >= 1 && day <= 31) || (day >= 41 && day <= 71))) {
            errors.push('NIK date-of-birth day (digits 7-8) is not valid.');
        }
        if (month < 1 || month > 12) {
            errors.push('NIK date-of-birth month (digits 9-10) is not valid.');
        }
        return errors;
    };

    /**
     * Validates and normalises a taxpayer identity.
     * @param {{idType:string, tin:string, nitku?:string}} input
     * @returns {{valid:boolean, idType:string, tin:string, nitku:string, errors:string[], warnings:string[]}}
     */
    const validate = (input) => {
        const idType = input && input.idType ? input.idType : '';
        const errors = [];
        const warnings = [];
        let tin = '';
        let nitku = digitsOnly(input && input.nitku);

        if (!idType) {
            return { valid: false, idType, tin: '', nitku: '', errors: ['Tax ID type is not set.'], warnings };
        }

        if (isFreeText(idType)) {
            const label = { FOREIGN: 'Foreign TIN', PASSPORT: 'Passport number', OTHER: 'Other ID number' }[idType];
            tin = String(input.tin || '').trim();
            if (!tin) {
                errors.push(idType === ID_TYPE.FOREIGN ? 'Foreign TIN is required for non-resident recipients (PPh 26).' : `${label} is required.`);
            } else if (tin.length > 50) {
                errors.push(`${label} must not exceed 50 characters.`);
            }
            return { valid: errors.length === 0, idType, tin, nitku: '', errors, warnings };
        }

        tin = digitsOnly(input.tin);
        if (!tin) {
            errors.push(`${idType} is required.`);
        } else if (idType === ID_TYPE.NPWP) {
            if (tin.length === 15) {
                tin = `0${tin}`;
                warnings.push('Legacy 15-digit NPWP converted to 16 digits (PMK 112/2022).');
            }
            if (tin.length !== 16) {
                errors.push('NPWP must be 16 digits (or a legacy 15-digit NPWP).');
            } else if (isAllSameDigit(tin)) {
                errors.push('NPWP must not be a placeholder such as 0000000000000000.');
            }
        } else if (idType === ID_TYPE.NIK) {
            errors.push(...checkNik(tin));
        } else {
            errors.push(`Unknown tax ID type "${idType}".`);
        }

        if (errors.length === 0) {
            if (!nitku) {
                nitku = tin + HEAD_OFFICE_SUFFIX;
                warnings.push('NITKU not provided; defaulted to head office (NPWP + 000000).');
            } else if (nitku.length !== 22) {
                errors.push('NITKU must be 22 digits (16-digit NPWP/NIK + 6-digit place of business).');
            } else if (nitku.substring(0, 16) !== tin) {
                errors.push('The first 16 digits of NITKU must match the NPWP/NIK.');
            }
        }

        return { valid: errors.length === 0, idType, tin, nitku, errors, warnings };
    };

    /** Formats a 16-digit NPWP for display: 0000.0000.0000.0000 */
    const formatNpwp16 = (tin) => {
        const d = digitsOnly(tin);
        return d.length === 16 ? `${d.substring(0, 4)}.${d.substring(4, 8)}.${d.substring(8, 12)}.${d.substring(12)}` : d;
    };

    return { ID_TYPE, FREE_TEXT, CORETAX_DOCUMENT, HEAD_OFFICE_SUFFIX, digitsOnly, isFreeText, isNonResident, validate, checkNik, formatNpwp16 };
});
