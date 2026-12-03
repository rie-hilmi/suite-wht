/**
 * idwht_constants.js
 * Shared identifiers for the Indonesia Withholding Tax (IDWHT) customization.
 * IDs prefixed _idl_ belong to objects shared with the VAT module (Indonesia Localization, IDL):
 * setup, Kurs Pajak, entity tax identity, NITKU branches, ID type and rounding lists.
 * Plain AMD module - no N/ dependencies, safe for client and server use.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], () => {

    const RECORD = Object.freeze({
        SETUP: 'customrecord_idl_setup',
        TYPE: 'customrecord_idwht_type',
        CODE: 'customrecord_idwht_code',
        KOP: 'customrecord_idwht_kop',
        CERT: 'customrecord_idwht_cert',
        KURS: 'customrecord_idl_kurs',
        REGISTER: 'customrecord_idwht_reg'
    });

    const LIST = Object.freeze({
        ARTICLE: 'customlist_idwht_article',
        FORM: 'customlist_idwht_form',
        METHOD: 'customlist_idwht_method',
        AVAILABILITY: 'customlist_idwht_avail',
        TAXPOINT: 'customlist_idwht_taxpoint',
        ROUNDING: 'customlist_idl_rounding',
        FACILITY: 'customlist_idwht_facility',
        IDTYPE: 'customlist_idl_idtype',
        DIRECTION: 'customlist_idwht_direction',
        STATUS: 'customlist_idwht_status',
        DOCTYPE: 'customlist_idwht_doctype',
        // VAT (PPN) lists: resolved by the same single SuiteQL statement as the WHT lists.
        VAT_CATEGORY: 'customlist_idl_vat_cat',
        DP_FLAG: 'customlist_idl_dp_flag',
        QUEUE_STATUS: 'customlist_idl_queue_status',
        GOODS_OPT: 'customlist_idl_goods_opt'
    });

    /** Custom list value script IDs (resolved to internal IDs at runtime by idwht_lists). */
    const VAL = Object.freeze({
        ARTICLE: { PPH21: 'val_idwht_pph21', PPH22: 'val_idwht_pph22', PPH23: 'val_idwht_pph23', PPH4_2: 'val_idwht_pph4_2', PPH15: 'val_idwht_pph15', PPH26: 'val_idwht_pph26' },
        FORM: { BPPU: 'val_idwht_bppu', BPNR: 'val_idwht_bpnr', BP21: 'val_idwht_bp21' },
        METHOD: { FLAT: 'val_idwht_flat', PROGRESSIVE: 'val_idwht_progressive' },
        AVAILABILITY: { PURCHASE: 'val_idwht_avail_purchase', SALE: 'val_idwht_avail_sale', BOTH: 'val_idwht_avail_both' },
        TAXPOINT: { ACCRUAL: 'val_idwht_tp_accrual', PAYMENT: 'val_idwht_tp_payment' },
        ROUNDING: { NONE: 'val_idl_round_none', UP: 'val_idl_round_up', DOWN: 'val_idl_round_down', HALF_UP: 'val_idl_round_halfup' },
        FACILITY: { NONE: 'val_idwht_fac_none', SKB: 'val_idwht_fac_skb', PP55: 'val_idwht_fac_pp55', TREATY: 'val_idwht_fac_treaty', DTP: 'val_idwht_fac_dtp', ETC: 'val_idwht_fac_etc' },
        IDTYPE: { NPWP: 'val_idl_id_npwp', NIK: 'val_idl_id_nik', FOREIGN: 'val_idl_id_foreign', PASSPORT: 'val_idl_id_passport', OTHER: 'val_idl_id_other' },
        DIRECTION: { PURCHASE: 'val_idwht_dir_purchase', SALES_WITHHELD: 'val_idwht_dir_sales_wh', SALES_COLLECTED: 'val_idwht_dir_sales_col' },
        STATUS: { DRAFT: 'val_idwht_st_draft', READY: 'val_idwht_st_ready', REPORTED: 'val_idwht_st_reported', AWAITING_BP: 'val_idwht_st_awaiting', BP_RECEIVED: 'val_idwht_st_received', CANCELLED: 'val_idwht_st_cancelled' },
        DOCTYPE: { INVOICE: 'val_idwht_doc_invoice', TAX_INVOICE: 'val_idwht_doc_faktur', CONTRACT: 'val_idwht_doc_contract', PAYMENT_PROOF: 'val_idwht_doc_payment', OTHER: 'val_idwht_doc_other',
            ANNOUNCEMENT: 'val_idwht_doc_announce', CURRENT_ACCOUNT: 'val_idwht_doc_curracct', DECREE: 'val_idwht_doc_decree',
            DEED_OF_ENGAGEMENT: 'val_idwht_doc_deedeng', DEED_OF_GENERAL: 'val_idwht_doc_deedgen', OTHER_FACILITY_DOC: 'val_idwht_doc_othfac',
            STATEMENT_LETTER: 'val_idwht_doc_statement', TAX_REGULATION_DOC: 'val_idwht_doc_taxreg', TRADE_CONFIRMATION: 'val_idwht_doc_tradeconf' },
        VAT_CATEGORY: {
            STANDARD: 'val_idl_vc_standard', LUXURY: 'val_idl_vc_luxury', SPECIFIC: 'val_idl_vc_specific',
            NOT_COLLECTED: 'val_idl_vc_notcollected', EXEMPT: 'val_idl_vc_exempt', ZERO: 'val_idl_vc_zero', OUT_OF_SCOPE: 'val_idl_vc_outofscope'
        },
        DP_FLAG: { NORMAL: 'val_idl_dp_normal', DOWN_PAYMENT: 'val_idl_dp_downpayment', SETTLEMENT: 'val_idl_dp_settlement' },
        QUEUE_STATUS: { PENDING: 'val_idl_q_pending', PROCESSING: 'val_idl_q_processing', DONE: 'val_idl_q_done', ERROR: 'val_idl_q_error', NO_DATA: 'val_idl_q_nodata' },
        GOODS_OPT: { GOODS: 'val_idl_opt_goods', SERVICES: 'val_idl_opt_services' }
    });

    const BODY = Object.freeze({
        TAXPOINT_DATE: 'custbody_idwht_tp_date',
        GROSSUP: 'custbody_idwht_grossup',
        DOC_TYPE: 'custbody_idwht_doc_type',
        DOC_NUMBER: 'custbody_idwht_doc_number',
        TOTAL: 'custbody_idwht_total',
        SUMMARY: 'custbody_idwht_summary',
        MESSAGES: 'custbody_idwht_messages',
        SOURCE_PAYMENT: 'custbody_idwht_src_payment',
        IS_WHT_CREDIT: 'custbody_idwht_is_credit',
        PAY_STATUS: 'custbody_idwht_pay_status'
    });

    const COL = Object.freeze({
        TYPE: 'custcol_idwht_type',
        CODE: 'custcol_idwht_code',
        BASE: 'custcol_idwht_base',
        RATE: 'custcol_idwht_rate',
        AMOUNT: 'custcol_idwht_amount',
        IS_WHT_LINE: 'custcol_idwht_line',
        COUNTERPARTY: 'custcol_idwht_vendor'
    });

    const ENTITY = Object.freeze({
        CODE: 'custentity_idwht_code',
        IDTYPE: 'custentity_idl_idtype',
        TIN: 'custentity_idl_tin',
        NITKU: 'custentity_idl_nitku',
        COUNTRY: 'custentity_idl_country',
        GROSSUP: 'custentity_idwht_grossup'
    });

    /** Shared (IDL) transaction fields read by the WHT engine. */
    const IDL_BODY = Object.freeze({
        BRANCH: 'custbody_idl_branch'
    });

    /** Shared (IDL) NITKU branch records. */
    const BRANCH = Object.freeze({
        RECORD: 'customrecord_idl_branch',
        ENTITY: 'custrecord_idl_branch_entity',
        NITKU: 'custrecord_idl_branch_nitku',
        ADDRESS: 'custrecord_idl_branch_address',
        DEFAULT: 'custrecord_idl_branch_default'
    });

    const ITEM = Object.freeze({ CODE: 'custitem_idwht_code' });
    const ACCOUNT = Object.freeze({ CODE: 'custrecord_idwht_acct_code' });

    const SETUP = Object.freeze({
        SUBSIDIARY: 'custrecord_idl_set_subsidiary',
        ENABLED: 'custrecord_idl_set_enabled',
        PURCHASE_TAXPOINT: 'custrecord_idl_set_purch_tp',
        SALES_TAXPOINT: 'custrecord_idl_set_sales_tp',
        ROUNDING: 'custrecord_idl_set_rounding',
        ROUNDING_PRECISION: 'custrecord_idl_set_round_prec',
        REQUIRE_KURS: 'custrecord_idl_set_req_kurs',
        LOCK_REPORTED: 'custrecord_idl_set_lock',
        NPWP: 'custrecord_idl_set_npwp',
        NITKU: 'custrecord_idl_set_nitku',
        SIGNER: 'custrecord_idl_set_signer',
        LINE_TAXCODE: 'custrecord_idl_set_taxcode'
    });

    const TYPE = Object.freeze({
        ARTICLE: 'custrecord_idwht_type_article',
        FORM: 'custrecord_idwht_type_form',
        LIABILITY_ACCOUNT: 'custrecord_idwht_type_liab_acct',
        ASSET_ACCOUNT: 'custrecord_idwht_type_asset_acct',
        SALES_ITEM: 'custrecord_idwht_type_sales_item',
        GROSSUP_ACCOUNT: 'custrecord_idwht_type_grossup_acct',
        EXP_CATEGORY: 'custrecord_idwht_type_exp_cat',
        GROSSUP_EXP_CATEGORY: 'custrecord_idwht_type_gu_cat',
        SURCHARGE: 'custrecord_idwht_type_surcharge',
        KAP: 'custrecord_idwht_type_kap',
        IS_FINAL: 'custrecord_idwht_type_final',
        IS_COLLECTION: 'custrecord_idwht_type_collect'
    });

    const CODE = Object.freeze({
        TYPE: 'custrecord_idwht_code_type',
        DESCRIPTION: 'custrecord_idwht_code_desc',
        RATE: 'custrecord_idwht_code_rate',
        DPP: 'custrecord_idwht_code_dpp',
        METHOD: 'custrecord_idwht_code_method',
        BRACKETS: 'custrecord_idwht_code_brackets',
        KOP: 'custrecord_idwht_code_kopref',
        KJS: 'custrecord_idwht_code_kjs',
        AVAILABILITY: 'custrecord_idwht_code_avail',
        VALID_FROM: 'custrecord_idwht_code_from',
        VALID_TO: 'custrecord_idwht_code_to'
    });

    const KOP = Object.freeze({
        DESCRIPTION: 'custrecord_idwht_kop_desc',
        ARTICLE: 'custrecord_idwht_kop_article',
        FORM: 'custrecord_idwht_kop_form'
    });

    const CERT = Object.freeze({
        ENTITY: 'custrecord_idwht_cert_entity',
        FACILITY: 'custrecord_idwht_cert_facility',
        TYPE: 'custrecord_idwht_cert_type',
        NUMBER: 'custrecord_idwht_cert_number',
        VALID_FROM: 'custrecord_idwht_cert_from',
        VALID_TO: 'custrecord_idwht_cert_to',
        RATE: 'custrecord_idwht_cert_rate',
        ALT_CODE: 'custrecord_idwht_cert_altcode',
        COUNTRY: 'custrecord_idwht_cert_country'
    });

    const KURS = Object.freeze({
        CURRENCY: 'custrecord_idl_kurs_currency',
        RATE: 'custrecord_idl_kurs_rate',
        UNITS: 'custrecord_idl_kurs_units',
        VALID_FROM: 'custrecord_idl_kurs_from',
        VALID_TO: 'custrecord_idl_kurs_to',
        KMK: 'custrecord_idl_kurs_kmk'
    });

    const REG = Object.freeze({
        TRAN: 'custrecord_idwht_reg_tran',
        SOURCE_TRAN: 'custrecord_idwht_reg_srctran',
        PAYMENT: 'custrecord_idwht_reg_payment',
        ENTITY: 'custrecord_idwht_reg_entity',
        SUBSIDIARY: 'custrecord_idwht_reg_subsidiary',
        DIRECTION: 'custrecord_idwht_reg_direction',
        TYPE: 'custrecord_idwht_reg_type',
        CODE: 'custrecord_idwht_reg_code',
        KOP: 'custrecord_idwht_reg_kop',
        KAP: 'custrecord_idwht_reg_kap',
        KJS: 'custrecord_idwht_reg_kjs',
        FORM: 'custrecord_idwht_reg_form',
        FACILITY: 'custrecord_idwht_reg_facility',
        CERT: 'custrecord_idwht_reg_cert',
        CERT_NUMBER: 'custrecord_idwht_reg_certnum',
        TAXPOINT_DATE: 'custrecord_idwht_reg_tpdate',
        PERIOD_MONTH: 'custrecord_idwht_reg_month',
        PERIOD_YEAR: 'custrecord_idwht_reg_year',
        CURRENCY: 'custrecord_idwht_reg_currency',
        KURS: 'custrecord_idwht_reg_kurs',
        BASE: 'custrecord_idwht_reg_base',
        WHT: 'custrecord_idwht_reg_wht',
        BASE_IDR: 'custrecord_idwht_reg_base_idr',
        DPP_IDR: 'custrecord_idwht_reg_dpp_idr',
        WHT_IDR: 'custrecord_idwht_reg_wht_idr',
        RATE: 'custrecord_idwht_reg_rate',
        SURCHARGE: 'custrecord_idwht_reg_surcharge',
        GROSSUP: 'custrecord_idwht_reg_grossup',
        POSTED: 'custrecord_idwht_reg_posted',
        TIN: 'custrecord_idwht_reg_tin',
        IDTYPE: 'custrecord_idwht_reg_idtype',
        NITKU: 'custrecord_idwht_reg_nitku',
        COUNTRY: 'custrecord_idwht_reg_country',
        DOC_TYPE: 'custrecord_idwht_reg_doctype',
        DOC_NUMBER: 'custrecord_idwht_reg_docnum',
        DOC_DATE: 'custrecord_idwht_reg_docdate',
        BP_NUMBER: 'custrecord_idwht_reg_bpnum',
        BP_DATE: 'custrecord_idwht_reg_bpdate',
        STATUS: 'custrecord_idwht_reg_status',
        MESSAGES: 'custrecord_idwht_reg_messages',
        IS_CORRECTION: 'custrecord_idwht_reg_correction'
    });

    /**
     * Transaction types handled by the engine.
     * lineCounterparty: the income recipient and tax point come from each line (expense reports: the vendor on
     *                   the receipt and the expense date), not from the transaction header.
     * direction: PURCHASE = we are the withholder (pemotong).
     *            SALES    = our customer withholds from us, or we collect PPh 22 (pemungut).
     * posting:   'ALWAYS' - WHT lines are always posted on the transaction (accrual tax point).
     *            'SETUP'  - depends on the tax point in setup (accrual vs payment): the purchase tax point for
     *                       purchases, the sales tax point for sales. On payment the transaction only calculates;
     *                       the WHT is posted and registered when it is paid (see idwht_payment).
     *            'NEVER'  - preview only (orders).
     */
    const TRANSACTIONS = Object.freeze({
        vendorbill: { direction: 'PURCHASE', sublists: ['item', 'expense'], posting: 'SETUP', isCredit: false },
        vendorcredit: { direction: 'PURCHASE', sublists: ['item', 'expense'], posting: 'SETUP', isCredit: true },
        check: { direction: 'PURCHASE', sublists: ['item', 'expense'], posting: 'ALWAYS', isCredit: false },
        purchaseorder: { direction: 'PURCHASE', sublists: ['item', 'expense'], posting: 'NEVER', isCredit: false },
        expensereport: { direction: 'PURCHASE', sublists: ['expense'], posting: 'ALWAYS', isCredit: false, lineCounterparty: true, currencyField: 'expensereportcurrency' },
        invoice: { direction: 'SALES', sublists: ['item'], posting: 'SETUP', isCredit: false },
        cashsale: { direction: 'SALES', sublists: ['item'], posting: 'ALWAYS', isCredit: false },
        creditmemo: { direction: 'SALES', sublists: ['item'], posting: 'SETUP', isCredit: true },
        salesorder: { direction: 'SALES', sublists: ['item'], posting: 'NEVER', isCredit: false }
    });

    /** Item line types that never carry WHT (structural / non-amount lines). */
    const SKIP_ITEM_TYPES = Object.freeze(['Description', 'Subtotal', 'Group', 'EndGroup', 'Payment', 'Markup']);

    /** Indonesian currency ISO code. */
    const IDR = 'IDR';

    /** Cache name used across modules. */
    const CACHE_NAME = 'IDWHT_CONFIG_V1';
    const CACHE_TTL = 300;

    /** Version of the JSON summary stored on transactions. */
    const SUMMARY_VERSION = 1;

    return {
        RECORD, LIST, VAL, BODY, COL, ENTITY, IDL_BODY, BRANCH, ITEM, ACCOUNT, SETUP, TYPE, CODE, KOP, CERT, KURS, REG,
        TRANSACTIONS, SKIP_ITEM_TYPES, IDR, CACHE_NAME, CACHE_TTL, SUMMARY_VERSION
    };
});
