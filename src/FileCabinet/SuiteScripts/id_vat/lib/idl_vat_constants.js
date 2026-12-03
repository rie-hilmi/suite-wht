/**
 * idl_vat_constants.js
 * Identifiers for the Indonesia Localization (IDL) VAT module: PPN / PPnBM, Coretax e-Faktur XML and
 * Kurs KMK GL adjustment. Shared objects (setup, Kurs Pajak, entity tax identity, NITKU branches) are defined in
 * ../id_wht/lib/idwht_constants.js and re-exported here as SHARED.
 *
 * Plain AMD module - no N/ dependencies, safe for client and server use.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['../../id_wht/lib/idwht_constants'], (SHARED) => {

    const RECORD = Object.freeze({
        SETUP: SHARED.RECORD.SETUP,
        KURS: SHARED.RECORD.KURS,
        BRANCH: SHARED.BRANCH.RECORD,
        BRANCH_SUB: 'customrecord_idl_branch_s',
        VAT_CODE: 'customrecord_idl_vat_code',
        SERVICE_TYPE: 'customrecord_idl_service_type',
        TRX_CODE: 'customrecord_idl_trx_code',
        ADDINFO: 'customrecord_idl_addinfo',
        UNIT: 'customrecord_idl_unit',
        GOODS: 'customrecord_idl_goods',
        DOC_TRX: 'customrecord_idl_doc_trx',
        DOC_TYPE: 'customrecord_idl_doc_type',
        QUEUE: 'customrecord_idl_xml_queue'
    });

    const LIST = Object.freeze({
        VAT_CATEGORY: SHARED.LIST.VAT_CATEGORY,
        DP_FLAG: SHARED.LIST.DP_FLAG,
        QUEUE_STATUS: SHARED.LIST.QUEUE_STATUS,
        GOODS_OPT: SHARED.LIST.GOODS_OPT
    });

    const VAL = Object.freeze({
        VAT_CATEGORY: SHARED.VAL.VAT_CATEGORY,
        DP_FLAG: SHARED.VAL.DP_FLAG,
        QUEUE_STATUS: SHARED.VAL.QUEUE_STATUS,
        GOODS_OPT: SHARED.VAL.GOODS_OPT
    });

    /** Setup fields added for VAT (shared setup record, one per subsidiary). */
    const SETUP = Object.freeze(Object.assign({}, SHARED.SETUP, {
        VAT_ENABLED: 'custrecord_idl_set_vat_enabled',
        VAT_DEFAULT_REQUIRED: 'custrecord_idl_set_vat_required',
        WAPU_THRESHOLD: 'custrecord_idl_set_wapu_limit',
        XML_FOLDER: 'custrecord_idl_set_xml_folder',
        XML_SENDER: 'custrecord_idl_set_xml_sender',
        XML_MAX_PER_FILE: 'custrecord_idl_set_xml_max',
        KMK_GAIN_ACCOUNT: 'custrecord_idl_set_kmk_gain_acct',
        KMK_LOSS_ACCOUNT: 'custrecord_idl_set_kmk_loss_acct'
    }));

    const BRANCH_SUB = Object.freeze({
        SUBSIDIARY: 'custrecord_idl_branch_s_subsidiary',
        NITKU: 'custrecord_idl_branch_s_nitku',
        DEFAULT: 'custrecord_idl_branch_s_default'
    });

    /** Mapping of a NetSuite tax code (or tax group) to its Coretax treatment. */
    const VAT_CODE = Object.freeze({
        TAX_CODE: 'custrecord_idl_vc_taxcode',
        CATEGORY: 'custrecord_idl_vc_category',
        VAT_RATE: 'custrecord_idl_vc_rate',
        DPP_NUMERATOR: 'custrecord_idl_vc_dpp_num',
        DPP_DENOMINATOR: 'custrecord_idl_vc_dpp_den',
        PPNBM_RATE: 'custrecord_idl_vc_ppnbm_rate',
        VAT_ACCOUNT: 'custrecord_idl_vc_vat_acct',
        INPUT_VAT_ACCOUNT: 'custrecord_idl_vc_input_acct',
        TRX_CODE: 'custrecord_idl_vc_trx_code'
    });

    const SERVICE_TYPE = Object.freeze({
        CODE: 'custrecord_idl_st_code',
        DIRECTION: 'custrecord_idl_st_direction',
        TRANSACTIONS: 'custrecord_idl_st_trantypes',
        SEARCH: 'custrecord_idl_st_search',
        SORT: 'custrecord_idl_st_sort',
        ROOT_NODE: 'custrecord_idl_st_root',
        LIST_NODE: 'custrecord_idl_st_list',
        DOC_NODE: 'custrecord_idl_st_doc',
        ITEM_LIST_NODE: 'custrecord_idl_st_item_list',
        ITEM_NODE: 'custrecord_idl_st_item',
        HEADER_SEQUENCE: 'custrecord_idl_st_head_seq',
        ITEM_SEQUENCE: 'custrecord_idl_st_item_seq',
        ROOT_ATTRIBUTES: 'custrecord_idl_st_root_attr',
        TIN_IN_ROOT: 'custrecord_idl_st_tin_root',
        GROUP_LABEL: 'custrecord_idl_st_group_label'
    });

    const TRX_CODE = Object.freeze({
        CODE: 'custrecord_idl_trx_code_code',
        REQUIRES_DOC: 'custrecord_idl_trx_code_req_doc',
        REQUIRES_ADDINFO: 'custrecord_idl_trx_code_req_info',
        COLLECTOR: 'custrecord_idl_trx_code_collector'
    });

    const ADDINFO = Object.freeze({
        CODE: 'custrecord_idl_addinfo_code',
        TRX_CODE: 'custrecord_idl_addinfo_trx_code',
        STAMP_TEXT: 'custrecord_idl_addinfo_stamp',
        ADDINFO_CODE: 'custrecord_idl_addinfo_info_code',
        FACILITY_CODE: 'custrecord_idl_addinfo_fac_code'
    });

    const UNIT = Object.freeze({ CODE: 'custrecord_idl_unit_code' });
    const GOODS = Object.freeze({ CODE: 'custrecord_idl_goods_code', OPTION: 'custrecord_idl_goods_opt', DESCRIPTION: 'custrecord_idl_goods_desc' });
    const DOC_TRX = Object.freeze({ CODE: 'custrecord_idl_doc_trx_code', SERVICE_TYPES: 'custrecord_idl_doc_trx_st' });
    const DOC_TYPE = Object.freeze({ CODE: 'custrecord_idl_doc_type_code', DOC_TRX: 'custrecord_idl_doc_type_trx' });

    const QUEUE = Object.freeze({
        STATUS: 'custrecord_idl_q_status',
        SERVICE_TYPE: 'custrecord_idl_q_service_type',
        SUBSIDIARY: 'custrecord_idl_q_subsidiary',
        TRANSACTION: 'custrecord_idl_q_transaction',
        DATE_FROM: 'custrecord_idl_q_date_from',
        DATE_TO: 'custrecord_idl_q_date_to',
        ENTITY: 'custrecord_idl_q_entity',
        DEPARTMENT: 'custrecord_idl_q_department',
        CLASS: 'custrecord_idl_q_class',
        LOCATION: 'custrecord_idl_q_location',
        DOCNUM_FROM: 'custrecord_idl_q_docnum_from',
        DOCNUM_TO: 'custrecord_idl_q_docnum_to',
        MAX_PER_FILE: 'custrecord_idl_q_max',
        REQUESTED_BY: 'custrecord_idl_q_requested_by',
        FILES: 'custrecord_idl_q_files',
        COUNT: 'custrecord_idl_q_count',
        MESSAGE: 'custrecord_idl_q_message'
    });

    const ENTITY = Object.freeze(Object.assign({}, SHARED.ENTITY, {
        TAX_NAME: 'custentity_idl_tax_name',
        TAX_ADDRESS: 'custentity_idl_tax_address',
        VAT_REQUIRED: 'custentity_idl_vat_required',
        IS_WAPU: 'custentity_idl_is_wapu',
        TRX_CODE: 'custentity_idl_trx_code',
        ADDINFO: 'custentity_idl_addinfo'
    }));

    const ITEM = Object.freeze({
        IS_DP: 'custitem_idl_is_dp',
        GOODS: 'custitem_idl_goods',
        UNIT: 'custitem_idl_unit'
    });

    const BODY = Object.freeze({
        REQUIRED: 'custbody_idl_vat_required',
        SERVICE_TYPE: 'custbody_idl_service_type',
        TAXPOINT_DATE: 'custbody_idl_vat_tp_date',
        TRX_CODE: 'custbody_idl_trx_code',
        ADDINFO: 'custbody_idl_addinfo',
        CUSTOM_DOC: 'custbody_idl_custom_doc',
        CUSTOM_DOC_PERIOD: 'custbody_idl_custom_doc_period',
        REF_DESC: 'custbody_idl_ref_desc',
        BRANCH: SHARED.IDL_BODY.BRANCH,
        BRANCH_SUB: 'custbody_idl_branch_s',
        BUYER_DOC_NUMBER: 'custbody_idl_buyer_docnum',
        FAKTUR_NUMBER: 'custbody_idl_faktur_no',
        IS_REVISION: 'custbody_idl_is_revision',
        REVISED_TRAN: 'custbody_idl_revised_tran',
        REVISED_MANUAL: 'custbody_idl_revised_manual',
        RETURNED_TRAN: 'custbody_idl_returned_tran',
        RETURNED_MANUAL: 'custbody_idl_returned_manual',
        CREDITABLE: 'custbody_idl_creditable',
        DOC_TRX: 'custbody_idl_doc_trx',
        DOC_TYPE: 'custbody_idl_doc_type',
        DP_FLAG: 'custbody_idl_dp_flag',
        DP_ORDER: 'custbody_idl_dp_order',
        DP_DPP: 'custbody_idl_dp_dpp',
        DP_VAT: 'custbody_idl_dp_vat',
        KMK_RATE: 'custbody_idl_kmk_rate',
        KMK_REF: 'custbody_idl_kmk_ref',
        IDR_BASE_RATE: 'custbody_idl_idr_base_rate',
        DPP_IDR: 'custbody_idl_dpp_idr',
        DPP_OTHER_IDR: 'custbody_idl_dpp_oth_idr',
        VAT_IDR: 'custbody_idl_vat_idr',
        PPNBM_IDR: 'custbody_idl_ppnbm_idr',
        VAT_TXN: 'custbody_idl_vat_txn',
        GL_DIFF: 'custbody_idl_gl_diff',
        GL_LINES: 'custbody_idl_gl_lines',
        MESSAGES: 'custbody_idl_vat_msgs'
    });

    /** Coretax values resolved at save time (read by the XML searches). */
    const SNAPSHOT = Object.freeze({
            SELLER_TIN: 'custbody_idl_x_seller_tin',
            SELLER_IDTKU: 'custbody_idl_x_seller_idtku',
            CP_TIN: 'custbody_idl_x_cp_tin',
            CP_IDTKU: 'custbody_idl_x_cp_idtku',
            CP_DOC: 'custbody_idl_x_cp_doc',
            CP_DOCNUM: 'custbody_idl_x_cp_docnum',
            CP_COUNTRY: 'custbody_idl_x_cp_country',
            CP_NAME: 'custbody_idl_x_cp_name',
            CP_ADDRESS: 'custbody_idl_x_cp_address',
            CP_EMAIL: 'custbody_idl_x_cp_email',
            TRX_CODE_CODE: 'custbody_idl_x_trx_code_c',
            ADDINFO_CODE: 'custbody_idl_x_addinfo_c',
            FACILITY_CODE: 'custbody_idl_x_facility_c',
            DOC_TRX_CODE: 'custbody_idl_x_doc_trx_c',
            DOC_TYPE_CODE: 'custbody_idl_x_doc_type_c',
            REF_NUMBER: 'custbody_idl_x_ref_no'
    });

    const COL = Object.freeze({
        GOODS: 'custcol_idl_goods',
        UNIT: 'custcol_idl_unit',
        GOODS_CODE: 'custcol_idl_goods_code',
        GOODS_OPT: 'custcol_idl_goods_opt',
        UNIT_CODE: 'custcol_idl_unit_code',
        INCLUDE: 'custcol_idl_vat_incl',
        IS_DP: 'custcol_idl_is_dp',
        PRICE_IDR: 'custcol_idl_price_idr',
        QTY: 'custcol_idl_qty',
        DISCOUNT_IDR: 'custcol_idl_disc_idr',
        DPP_IDR: 'custcol_idl_dpp_idr',
        DPP_OTHER_IDR: 'custcol_idl_dpp_oth_idr',
        VAT_RATE: 'custcol_idl_vat_rate',
        VAT_IDR: 'custcol_idl_vat_idr',
        PPNBM_RATE: 'custcol_idl_ppnbm_rate',
        PPNBM_IDR: 'custcol_idl_ppnbm_idr'
    });

    const SCRIPT = Object.freeze({
        MR_XML: 'customscript_idl_mr_xml',
        MR_XML_PARAM_QUEUE: 'custscript_idl_mr_xml_queue',
        SL_XML: 'customscript_idl_sl_xml',
        SL_XML_DEPLOY: 'customdeploy_idl_sl_xml'
    });

    /**
     * Transactions handled by the VAT engine.
     * direction: OUTPUT = PPN Keluaran (we issue the faktur), INPUT = PPN Masukan (we receive it).
     * isReturn:  credit memo / bill credit (Retur).
     * services:  default Service Type codes, first = default.
     * Returns: the service type follows the returned document (idl_vat_engine.applyReturnDefaults). A credit memo of
     * a faktur keluaran is not reported (Retur Faktur Pajak Keluaran is no longer valid after January 2026).
     */
    const TRANSACTIONS = Object.freeze({
        invoice: { direction: 'OUTPUT', isReturn: false, sublists: ['item'], services: ['FK', 'DK'] },
        cashsale: { direction: 'OUTPUT', isReturn: false, sublists: ['item'], services: ['FK', 'DK'] },
        creditmemo: { direction: 'OUTPUT', isReturn: true, sublists: ['item'], services: ['RDK'] },
        vendorbill: { direction: 'INPUT', isReturn: false, sublists: ['item', 'expense'], services: ['DM'] },
        vendorcredit: { direction: 'INPUT', isReturn: true, sublists: ['item', 'expense'], services: ['RPM', 'RDM'] },
        salesorder: { direction: 'OUTPUT', isReturn: false, sublists: ['item'], services: [], preview: true }
    });

    /** Item line types that never carry VAT (structural lines). Discount lines are allocated to the lines they apply to. */
    const STRUCTURAL_ITEM_TYPES = Object.freeze(['Description', 'Subtotal', 'Group', 'EndGroup', 'Markup', 'Payment']);

    const IDR = SHARED.IDR;
    const CACHE_NAME = 'IDL_VAT_CONFIG_V1';
    const CACHE_TTL = 300;

    return {
        SHARED, RECORD, LIST, VAL, SETUP, BRANCH_SUB, VAT_CODE, SERVICE_TYPE, TRX_CODE, ADDINFO, UNIT, GOODS, DOC_TRX, DOC_TYPE,
        QUEUE, ENTITY, ITEM, BODY, SNAPSHOT, COL, SCRIPT, TRANSACTIONS, STRUCTURAL_ITEM_TYPES, IDR, CACHE_NAME, CACHE_TTL
    };
});
