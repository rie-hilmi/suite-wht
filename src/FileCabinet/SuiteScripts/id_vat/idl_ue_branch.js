/**
 * idl_ue_branch.js
 * Indonesia Localization - NITKU branches (shared by VAT and WHT).
 *  - IDL Counterparty Branch: NITKU must be 22 digits and start with the 16-digit NPWP/NIK of the customer/vendor.
 *  - IDL Subsidiary Branch: NITKU must be 22 digits and start with the NPWP of the subsidiary's IDL Setup.
 *  - Only one default branch per customer/vendor or subsidiary; the default NITKU is copied to the customer/vendor
 *    (Default NITKU) or to the IDL Setup (seller / withholder NITKU).
 *
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
define(['N/error', 'N/record', 'N/search', './lib/idl_vat_constants', '../id_wht/lib/idwht_tin'], (error, record, search, C, tin) => {

    const ENTITY_TYPES = { CustJob: record.Type.CUSTOMER, Vendor: record.Type.VENDOR, Partner: record.Type.PARTNER, Employee: record.Type.EMPLOYEE };

    const defOf = (rec) => (rec.type === C.RECORD.BRANCH_SUB
        ? { owner: C.BRANCH_SUB.SUBSIDIARY, nitku: C.BRANCH_SUB.NITKU, isDefault: C.BRANCH_SUB.DEFAULT }
        : { owner: C.SHARED.BRANCH.ENTITY, nitku: C.SHARED.BRANCH.NITKU, isDefault: C.SHARED.BRANCH.DEFAULT });

    const ownerTin = (rec, ownerId) => {
        if (rec.type === C.RECORD.BRANCH_SUB) {
            const rows = search.create({
                type: C.RECORD.SETUP,
                filters: [[C.SETUP.SUBSIDIARY, 'anyof', ownerId], 'AND', ['isinactive', 'is', 'F']],
                columns: [C.SETUP.NPWP]
            }).run().getRange({ start: 0, end: 1 });
            return { setupId: rows.length ? rows[0].id : '', tin: rows.length ? tin.digitsOnly(rows[0].getValue(C.SETUP.NPWP)) : '' };
        }
        const v = search.lookupFields({ type: search.Type.ENTITY, id: ownerId, columns: ['type', C.ENTITY.TIN] });
        return { entityType: ENTITY_TYPES[v.type && v.type[0] ? v.type[0].value : ''] || '', tin: tin.digitsOnly(v[C.ENTITY.TIN]) };
    };

    const beforeSubmit = (context) => {
        const E = context.UserEventType;
        if ([E.CREATE, E.EDIT, E.XEDIT].indexOf(context.type) < 0) { return; }
        const rec = context.newRecord;
        const f = defOf(rec);
        const get = (id) => {
            const v = rec.getValue({ fieldId: id });
            return (v === undefined || v === null || v === '') && context.oldRecord ? context.oldRecord.getValue({ fieldId: id }) : v;
        };
        const nitku = tin.digitsOnly(get(f.nitku));
        const owner = get(f.owner);
        const problems = [];
        if (nitku.length !== 22) { problems.push('NITKU must have 22 digits (16-digit NPWP/NIK + 6-digit place of business).'); }
        if (owner && nitku.length === 22) {
            const o = ownerTin(rec, owner);
            if (o.tin && o.tin.length === 16 && nitku.slice(0, 16) !== o.tin) {
                problems.push(`NITKU must start with the NPWP ${o.tin}.`);
            }
        }
        if (problems.length) {
            throw error.create({ name: 'IDL_INVALID_NITKU', message: problems.join(' '), notifyOff: true });
        }
        if (context.type !== E.XEDIT || rec.getFields().indexOf(f.nitku) >= 0) {
            rec.setValue({ fieldId: f.nitku, value: nitku });
        }
    };

    const afterSubmit = (context) => {
        const E = context.UserEventType;
        if ([E.CREATE, E.EDIT, E.XEDIT].indexOf(context.type) < 0) { return; }
        const rec = record.load({ type: context.newRecord.type, id: context.newRecord.id });
        const f = defOf(rec);
        if (!rec.getValue(f.isDefault) || rec.getValue('isinactive')) { return; }
        const owner = rec.getValue(f.owner);
        const nitku = rec.getValue(f.nitku);
        // Unmark the other default branches of the same owner.
        search.create({
            type: rec.type,
            filters: [[f.owner, 'anyof', owner], 'AND', [f.isDefault, 'is', 'T'], 'AND', ['internalid', 'noneof', rec.id]],
            columns: ['internalid']
        }).run().each((r) => {
            record.submitFields({ type: rec.type, id: r.id, values: { [f.isDefault]: false }, options: { ignoreMandatoryFields: true } });
            return true;
        });
        const o = ownerTin(rec, owner);
        if (rec.type === C.RECORD.BRANCH_SUB) {
            if (o.setupId) {
                record.submitFields({ type: C.RECORD.SETUP, id: o.setupId, values: { [C.SETUP.NITKU]: nitku }, options: { ignoreMandatoryFields: true } });
            }
        } else if (o.entityType) {
            record.submitFields({ type: o.entityType, id: owner, values: { [C.ENTITY.NITKU]: nitku }, options: { ignoreMandatoryFields: true } });
        }
    };

    return { beforeSubmit, afterSubmit };
});
