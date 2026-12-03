/**
 * idl_vat_ue_transaction.js
 * Indonesia Localization - VAT (PPN) / Coretax e-Faktur on invoices, cash sales, credit memos, vendor bills,
 * bill credits and sales orders (preview). Replaces the PointStar e-Faktur workflows.
 *
 *  beforeLoad:   defaults "Require Coretax Reporting" on new sales; adds the "Generate e-Faktur XML" button.
 *  beforeSubmit: defaults, Rupiah values at Kurs KMK, Coretax snapshot, KMK GL lines, validation (idl_vat_engine).
 *
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
define(['N/runtime', './lib/idl_vat_constants', './lib/idl_vat_config', './lib/idl_vat_engine'],
    (runtime, C, config, engine) => {

        const beforeLoad = (context) => {
            const rec = context.newRecord;
            const txn = C.TRANSACTIONS[rec.type];
            if (!txn) { return; }
            const E = context.UserEventType;
            if (context.type === E.CREATE && !txn.preview) {
                const setup = config.getSetup(rec.getValue('subsidiary'));
                if (setup && setup.vatEnabled) {
                    if (txn.isReturn) {
                        // Created from an invoice / bill: report it the way the returned document was reported.
                        if (rec.getValue('createdfrom')) { engine.applyReturnDefaults(rec, { setRequired: true }); }
                    } else if (txn.direction === 'OUTPUT' && !rec.getValue(C.BODY.REQUIRED)) {
                        rec.setValue({ fieldId: C.BODY.REQUIRED, value: setup.defaultRequired });
                    }
                }
            }
            if (context.type === E.VIEW && !txn.preview && rec.getValue(C.BODY.REQUIRED) && rec.getValue(C.BODY.SERVICE_TYPE)) {
                // Client scripts deployed on the record do not run in view mode: attach the module for the button.
                context.form.clientScriptModulePath = './idl_vat_cs_transaction.js';
                context.form.addButton({ id: 'custpage_idl_gen_xml', label: 'Generate e-Faktur XML', functionName: 'generateXml' });
            }
        };

        const beforeSubmit = (context) => {
            const E = context.UserEventType;
            if ([E.CREATE, E.EDIT, E.COPY].indexOf(context.type) < 0) { return; }
            engine.process(context.newRecord, {
                isCreate: context.type !== E.EDIT,
                isUi: runtime.executionContext === runtime.ContextType.USER_INTERFACE
            });
        };

        return { beforeLoad, beforeSubmit };
    });
