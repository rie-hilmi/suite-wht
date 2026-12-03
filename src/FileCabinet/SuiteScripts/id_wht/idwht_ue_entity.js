/**
 * idwht_ue_entity.js
 * Indonesia Withholding Tax - validates and normalises the counterparty tax identity on vendors and customers:
 * 16-digit NPWP (legacy 15-digit NPWP converted), NIK plausibility, 22-digit NITKU and foreign TIN.
 *
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
define(['N/error', './lib/idwht_constants', './lib/idwht_lists', './lib/idwht_tin'], (error, C, lists, tin) => {

    const beforeSubmit = (context) => {
        const E = context.UserEventType;
        if (context.type !== E.CREATE && context.type !== E.EDIT && context.type !== E.XEDIT) { return; }
        const rec = context.newRecord;
        const fields = rec.getFields();
        const has = (f) => fields.indexOf(f) >= 0;
        if (context.type === E.XEDIT && !has(C.ENTITY.TIN) && !has(C.ENTITY.IDTYPE) && !has(C.ENTITY.NITKU)) { return; }

        // On XEDIT only changed fields are present: fall back to the old values.
        const get = (f) => (has(f) ? rec.getValue({ fieldId: f }) : (context.oldRecord ? context.oldRecord.getValue({ fieldId: f }) : ''));
        const idTypeId = get(C.ENTITY.IDTYPE);
        const rawTin = get(C.ENTITY.TIN);
        const rawNitku = get(C.ENTITY.NITKU);
        if (!idTypeId && !rawTin && !rawNitku) { return; }

        const idType = lists.keyOf(C.LIST.IDTYPE, idTypeId, C.VAL.IDTYPE);
        const check = tin.validate({ idType, tin: rawTin, nitku: rawNitku });
        if (!check.valid) {
            throw error.create({ name: 'IDWHT_INVALID_TIN', message: `Withholding tax identity: ${check.errors.join(' ')}`, notifyOff: true });
        }
        if (context.type !== E.XEDIT || has(C.ENTITY.TIN)) {
            rec.setValue({ fieldId: C.ENTITY.TIN, value: check.tin });
        }
        if (!tin.isFreeText(idType) && (context.type !== E.XEDIT || has(C.ENTITY.NITKU))) {
            rec.setValue({ fieldId: C.ENTITY.NITKU, value: check.nitku });
        }
    };

    return { beforeSubmit };
});
