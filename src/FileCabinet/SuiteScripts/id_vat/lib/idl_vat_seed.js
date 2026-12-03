/**
 * idl_vat_seed.js
 * Reference data created by the VAT Setup Check Suitelet in a fresh account (no N/ dependencies):
 * Kode Transaksi 01-10, the Coretax service types with their XML node layout, and the default XML saved searches.
 *
 * The searches read the "Coretax:" snapshot fields and the Rupiah line fields written by the VAT user event, so
 * they contain no account-specific internal IDs. Every column label is an XML node name (see idl_vat_xml.js).
 * Users can copy a search, change a formula or a label and point the service type to the copy - no code change.
 *
 * Layouts: FK follows the Coretax files of the previous solution; DK, DM, RDK, RDM and RPM follow the DJP import
 * templates. There is no Retur Faktur Pajak Keluaran: it is no longer reported (valid only up to January 2026); a
 * credit memo is reported only as the retur of a Dokumen Lain Keluaran (RDK).
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], () => {

    const TRX_CODES = [
        { code: '01', name: '01 - Kepada pihak yang bukan pemungut PPN' },
        { code: '02', name: '02 - Kepada pemungut bendaharawan', collector: true },
        { code: '03', name: '03 - Kepada pemungut selain bendaharawan', collector: true },
        { code: '04', name: '04 - DPP nilai lain' },
        { code: '05', name: '05 - Besaran tertentu' },
        { code: '06', name: '06 - Kepada orang pribadi pemegang paspor luar negeri' },
        { code: '07', name: '07 - Penyerahan yang PPN-nya tidak dipungut', requiresAddInfo: true },
        { code: '08', name: '08 - Penyerahan yang dibebaskan dari pengenaan PPN', requiresAddInfo: true },
        { code: '09', name: '09 - Penyerahan aktiva (Pasal 16D UU PPN)' },
        { code: '10', name: '10 - Penyerahan lainnya' }
    ];

    const num = (field) => `TO_CHAR(NVL({${field}},0),'FM999999999999990.00')`;
    const absNum = (field) => `TO_CHAR(ABS(NVL({${field}},0)),'FM999999999999990.00')`;
    const text = (label, formula) => ({ label, formula });
    const field = (label, name) => ({ label, formula: `{${name}}` });

    const HEADER_FILTERS = (types, code) => [
        ['type', 'anyof'].concat(types), 'AND',
        ['mainline', 'is', 'T'], 'AND',
        ['custbody_idl_vat_required', 'is', 'T'], 'AND',
        ['custbody_idl_service_type.custrecord_idl_st_code', 'is', code]
    ];

    const SEARCHES = {
        customsearch_idl_xml_fk: {
            title: 'IDL Coretax XML - Faktur Keluaran',
            filters: [
                ['type', 'anyof', 'CustInvc', 'CashSale'], 'AND',
                ['mainline', 'is', 'F'], 'AND', ['taxline', 'is', 'F'], 'AND', ['shipping', 'is', 'F'], 'AND', ['cogs', 'is', 'F'], 'AND',
                ['custcol_idl_vat_incl', 'is', 'T'], 'AND',
                ['custbody_idl_vat_required', 'is', 'T'], 'AND',
                ['custbody_idl_service_type.custrecord_idl_st_code', 'is', 'FK']
            ],
            columns: [
                text('TaxInvoiceDate', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'YYYY-MM-DD')"),
                text('TaxInvoiceOpt', "'Normal'"),
                field('TrxCode', 'custbody_idl_x_trx_code_c'),
                field('AddInfo', 'custbody_idl_x_addinfo_c'),
                field('CustomDoc', 'custbody_idl_custom_doc'),
                field('CustomDocMonthYear', 'custbody_idl_custom_doc_period'),
                text('RefDesc', 'NVL({custbody_idl_ref_desc},{tranid})'),
                field('FacilityStamp', 'custbody_idl_x_facility_c'),
                field('SellerIDTKU', 'custbody_idl_x_seller_idtku'),
                field('BuyerTin', 'custbody_idl_x_cp_tin'),
                field('BuyerDocument', 'custbody_idl_x_cp_doc'),
                field('BuyerCountry', 'custbody_idl_x_cp_country'),
                field('BuyerDocumentNumber', 'custbody_idl_x_cp_docnum'),
                field('BuyerName', 'custbody_idl_x_cp_name'),
                field('BuyerAdress', 'custbody_idl_x_cp_address'),
                field('BuyerEmail', 'custbody_idl_x_cp_email'),
                field('BuyerIDTKU', 'custbody_idl_x_cp_idtku'),
                field('[Item] Opt', 'custcol_idl_goods_opt'),
                field('[Item] Code', 'custcol_idl_goods_code'),
                text('[Item] Name', 'NVL({memo},{item})'),
                field('[Item] Unit', 'custcol_idl_unit_code'),
                text('[Item] Price', num('custcol_idl_price_idr')),
                text('[Item] Qty', 'TO_CHAR(NVL({custcol_idl_qty},0))'),
                text('[Item] TotalDiscount', num('custcol_idl_disc_idr')),
                text('[Item] TaxBase', num('custcol_idl_dpp_idr')),
                text('[Item] OtherTaxBase', num('custcol_idl_dpp_oth_idr')),
                text('[Item] VATRate', 'TO_CHAR(ROUND(NVL({custcol_idl_vat_rate},0),2))'),
                text('[Item] VAT', num('custcol_idl_vat_idr')),
                text('[Item] STLGRate', 'TO_CHAR(ROUND(NVL({custcol_idl_ppnbm_rate},0),2))'),
                text('[Item] STLG', num('custcol_idl_ppnbm_idr'))
            ]
        },
        // Layouts below follow the DJP Coretax import templates (Dok Lain Keluaran / Masukan, Retur Dok Lain
        // Keluaran / Masukan, Retur Faktur PM v1.1). Node order = column order.
        customsearch_idl_xml_dk: {
            title: 'IDL Coretax XML - Dokumen Lain Keluaran',
            filters: HEADER_FILTERS(['CustInvc', 'CashSale'], 'DK'),
            columns: [
                field('TransactionType', 'custbody_idl_x_doc_trx_c'),
                field('TransactionDetail', 'custbody_idl_x_trx_code_c'),
                field('TransactionDocument', 'custbody_idl_x_doc_type_c'),
                field('AdditionalInformation', 'custbody_idl_x_addinfo_c'),
                text('DocumentNumber', 'NVL({custbody_idl_faktur_no},{tranid})'),
                text('DocumentDate', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'YYYY-MM-DD')"),
                field('Reference', 'custbody_idl_ref_desc'),
                field('BuyerTIN', 'custbody_idl_x_cp_tin'),
                field('BuyerName', 'custbody_idl_x_cp_name'),
                field('BuyerAddress', 'custbody_idl_x_cp_address'),
                text('TaxBase', absNum('custbody_idl_dpp_idr')),
                text('VAT', absNum('custbody_idl_vat_idr')),
                text('STLG', absNum('custbody_idl_ppnbm_idr'))
            ]
        },
        customsearch_idl_xml_dm: {
            title: 'IDL Coretax XML - Dokumen Lain Masukan',
            filters: HEADER_FILTERS(['VendBill'], 'DM'),
            columns: [
                text('SpecialDocNo', 'NVL({custbody_idl_faktur_no},{tranid})'),
                text('SpecialDocDate', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'YYYY-MM-DD')"),
                field('TrxType', 'custbody_idl_x_doc_trx_c'),
                field('TrxCode', 'custbody_idl_x_trx_code_c'),
                field('TrxDocument', 'custbody_idl_x_doc_type_c'),
                text('TaxPeriodMonth', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'FMMM')"),
                text('TaxPeriodYear', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'YYYY')"),
                text('TotalTaxBase', absNum('custbody_idl_dpp_idr')),
                text('TotalVAT', absNum('custbody_idl_vat_idr')),
                text('TotalSTLG', absNum('custbody_idl_ppnbm_idr')),
                field('SellerTin', 'custbody_idl_x_cp_tin'),
                field('SellerName', 'custbody_idl_x_cp_name')
            ]
        },
        customsearch_idl_xml_rdk: {
            title: 'IDL Coretax XML - Retur Dokumen Lain Keluaran',
            filters: HEADER_FILTERS(['CustCred'], 'RDK'),
            columns: [
                text('DocumentNumber', 'NVL({custbody_idl_faktur_no},{tranid})'),
                field('ReturnDocumentNumber', 'custbody_idl_x_ref_no'),
                field('TransactionType', 'custbody_idl_x_doc_trx_c'),
                field('DocumentType', 'custbody_idl_x_doc_type_c'),
                field('TransactionDetail', 'custbody_idl_x_trx_code_c'),
                field('TransactionDocument', 'custbody_idl_x_doc_type_c'),
                text('DocumentDate', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'DD-MM-YYYY')"),
                field('BuyerTIN', 'custbody_idl_x_cp_tin'),
                field('BuyerTaxpayerName', 'custbody_idl_x_cp_name'),
                field('BuyerAddress', 'custbody_idl_x_cp_address'),
                text('ReturnTaxBase', absNum('custbody_idl_dpp_idr')),
                text('ReturnVAT', absNum('custbody_idl_vat_idr')),
                text('ReturnSTLG', absNum('custbody_idl_ppnbm_idr'))
            ]
        },
        customsearch_idl_xml_rdm: {
            title: 'IDL Coretax XML - Retur Dokumen Lain Masukan',
            filters: HEADER_FILTERS(['VendCred'], 'RDM'),
            columns: [
                text('DocumentNumber', 'NVL({custbody_idl_faktur_no},{tranid})'),
                field('ReturnDocumentNumber', 'custbody_idl_x_ref_no'),
                field('TransactionType', 'custbody_idl_x_doc_trx_c'),
                field('DocumentType', 'custbody_idl_x_doc_type_c'),
                field('TransactionDetail', 'custbody_idl_x_trx_code_c'),
                field('TransactionDocument', 'custbody_idl_x_doc_type_c'),
                text('DocumentDate', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'YYYY-MM-DD')"),
                text('Period', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'FMMM')"),
                text('Year', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'YYYY')"),
                field('SellerTIN', 'custbody_idl_x_cp_tin'),
                field('SellerTaxpayerName', 'custbody_idl_x_cp_name'),
                text('ReturnTaxBase', absNum('custbody_idl_dpp_idr')),
                text('ReturnVAT', absNum('custbody_idl_vat_idr')),
                text('ReturnSTLG', absNum('custbody_idl_ppnbm_idr'))
            ]
        },
        customsearch_idl_xml_rpm: {
            title: 'IDL Coretax XML - Retur Faktur Pajak Masukan',
            filters: [
                ['type', 'anyof', 'VendCred'], 'AND',
                ['mainline', 'is', 'F'], 'AND', ['taxline', 'is', 'F'], 'AND', ['cogs', 'is', 'F'], 'AND',
                ['custcol_idl_vat_incl', 'is', 'T'], 'AND',
                ['custbody_idl_vat_required', 'is', 'T'], 'AND',
                ['custbody_idl_service_type.custrecord_idl_st_code', 'is', 'RPM']
            ],
            columns: [
                field('TransactionDocumentData/InvoiceNumber', 'custbody_idl_x_ref_no'),
                field('TransactionDocumentData/SellerTIN', 'custbody_idl_x_cp_tin'),
                text('TransactionDocumentData/ReturnDate', "TO_CHAR(NVL({custbody_idl_vat_tp_date},{trandate}),'DD-MM-YYYY')"),
                text('TransactionDocumentData/ReturnTaxBase', absNum('custbody_idl_dpp_idr')),
                text('TransactionDocumentData/ReturnOtherTaxBase', absNum('custbody_idl_dpp_oth_idr')),
                text('TransactionDocumentData/ReturnVAT', absNum('custbody_idl_vat_idr')),
                text('TransactionDocumentData/ReturnSTLG', absNum('custbody_idl_ppnbm_idr')),
                text('TransactionDetailsData/FooterRow/ReturnTaxBaseTotal', absNum('custbody_idl_dpp_idr')),
                text('TransactionDetailsData/FooterRow/ReturnOtherTaxBaseTotal', absNum('custbody_idl_dpp_oth_idr')),
                text('TransactionDetailsData/FooterRow/ReturnVATTotal', absNum('custbody_idl_vat_idr')),
                text('TransactionDetailsData/FooterRow/ReturnSTLGTotal', absNum('custbody_idl_ppnbm_idr')),
                field('[Item] Type', 'custcol_idl_goods_opt'),
                text('[Item] Name', 'NVL({memo},{item})'),
                field('[Item] Code', 'custcol_idl_goods_code'),
                text('[Item] Quantity', 'TO_CHAR(NVL({custcol_idl_qty},0))'),
                field('[Item] Unit', 'custcol_idl_unit_code'),
                text('[Item] UnitPrice', num('custcol_idl_price_idr')),
                text('[Item] STLGRate', 'TO_CHAR(ROUND(NVL({custcol_idl_ppnbm_rate},0),2))'),
                text('[Item] ReturnQuantity', 'TO_CHAR(NVL({custcol_idl_qty},0))'),
                text('[Item] ReturnDiscount', num('custcol_idl_disc_idr')),
                text('[Item] ReturnTaxBase', num('custcol_idl_dpp_idr')),
                text('[Item] ReturnOtherTaxBase', num('custcol_idl_dpp_oth_idr')),
                text('[Item] ReturnOtherTaxBaseCheck', "'false'"),
                text('[Item] ReturnVAT', num('custcol_idl_vat_idr')),
                text('[Item] ReturnSTLG', num('custcol_idl_ppnbm_idr'))
            ]
        }
    };

    const seqOf = (searchId, item) => SEARCHES[searchId].columns
        .map((c) => c.label)
        .filter((l) => (item ? l.indexOf('[Item] ') === 0 : l.indexOf('[Item] ') !== 0))
        .map((l) => (item ? l.slice(7) : l));

    const XSI = 'xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
    const XSD = (name) => `xsi:noNamespaceSchemaLocation="${name}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"`;

    const SERVICE_TYPES = [
        {
            code: 'FK', name: 'Faktur Pajak Keluaran', output: true, transactions: 'invoice,cashsale', search: 'customsearch_idl_xml_fk', sort: 10,
            root: 'TaxInvoiceBulk', list: 'ListOfTaxInvoice', doc: 'TaxInvoice', itemList: 'ListOfGoodService', item: 'GoodService',
            headSequence: seqOf('customsearch_idl_xml_fk', false).concat(['ListOfGoodService']).join(', '),
            itemSequence: seqOf('customsearch_idl_xml_fk', true).join(', '),
            rootAttributes: XSI, tinInRoot: true
        },
        {
            code: 'DK', name: 'Dokumen Lain Keluaran', output: true, transactions: 'invoice,cashsale', search: 'customsearch_idl_xml_dk', sort: 20,
            root: 'SpecialDocBulk', list: 'ListOfSpecialDoc', doc: 'SpecialDoc',
            headSequence: seqOf('customsearch_idl_xml_dk', false).join(', '), rootAttributes: XSD('schema.xsd'), tinInRoot: true
        },
        {
            code: 'DM', name: 'Dokumen Lain Masukan', output: false, transactions: 'vendorbill', search: 'customsearch_idl_xml_dm', sort: 30,
            root: 'InputSpecialDocBulk', list: 'ListOfSpecialDoc', doc: 'SpecialDoc',
            headSequence: seqOf('customsearch_idl_xml_dm', false).join(', '), rootAttributes: XSD('SpecialInput.xsd'), tinInRoot: true
        },
        {
            code: 'RDK', name: 'Retur Dokumen Lain Keluaran', output: true, transactions: 'creditmemo', search: 'customsearch_idl_xml_rdk', sort: 40,
            root: 'OutputSpecialDocReturn', list: 'OutputReturnDataList', doc: 'OutputReturnData',
            headSequence: seqOf('customsearch_idl_xml_rdk', false).join(', '), rootAttributes: XSD('schema.xsd'), tinInRoot: true
        },
        {
            code: 'RDM', name: 'Retur Dokumen Lain Masukan', output: false, transactions: 'vendorcredit', search: 'customsearch_idl_xml_rdm', sort: 50,
            root: 'InputSpecialDocReturn', list: 'InputReturnDataList', doc: 'InputReturnData',
            headSequence: seqOf('customsearch_idl_xml_rdm', false).join(', '), rootAttributes: '', tinInRoot: true
        },
        {
            code: 'RPM', name: 'Retur Faktur Pajak Masukan', output: false, transactions: 'vendorcredit', search: 'customsearch_idl_xml_rpm', sort: 60,
            root: 'InputTaxInvoiceReturn', list: 'InputReturnDataList', doc: 'InputReturnData', item: 'Rows',
            headSequence: seqOf('customsearch_idl_xml_rpm', false).filter((n) => n.indexOf('TransactionDocumentData/') === 0)
                .concat(['TransactionDetailsData/@items'])
                .concat(seqOf('customsearch_idl_xml_rpm', false).filter((n) => n.indexOf('TransactionDetailsData/') === 0)).join(', '),
            itemSequence: seqOf('customsearch_idl_xml_rpm', true).join(', '),
            rootAttributes: '', tinInRoot: true
        }
    ];

    return { TRX_CODES, SEARCHES, SERVICE_TYPES };
});
