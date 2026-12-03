#!/usr/bin/env python3
"""
Generates the SDF Object XML files for the Indonesia Localization project (IDL: withholding tax IDWHT + VAT)
from a single declarative definition.

Usage:  python3 tools/generate_objects.py
Output: src/Objects/*.xml and src/FileCabinet/SuiteScripts/id_wht/lib/idwht_listvalues.js

Prefixes: _idwht_ = withholding tax only, _idl_ = VAT and objects shared by both modules (setup, Kurs Pajak,
entity tax identity, NITKU branches).

Keep this file as the source of truth: edit definitions here, re-run, commit the generated output.
"""
import os
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBJ = os.path.join(ROOT, 'src', 'Objects')
LIB = os.path.join(ROOT, 'src', 'FileCabinet', 'SuiteScripts', 'id_wht', 'lib')
SCRIPT_DIR = '/SuiteScripts/id_wht'
VAT_DIR = '/SuiteScripts/id_vat'

# Generic record type IDs used by <selectrecordtype>.
ACCOUNT, ITEM, SUBSIDIARY, CURRENCY, TRANSACTION, ENTITY = '-112', '-10', '-117', '-122', '-30', '-9'
VENDOR, EMPLOYEE, DEPARTMENT, CLASSIFICATION, LOCATION = '-3', '-4', '-102', '-101', '-103'


def ref(scriptid):
    return f'[scriptid={scriptid}]'


def write(name, content):
    path = os.path.join(OBJ, f'{name}.xml')
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(content.strip() + '\n')


def el(tag, value, indent):
    pad = ' ' * indent
    if value is None or value == '':
        return f'{pad}<{tag}></{tag}>'
    return f'{pad}<{tag}>{escape(str(value))}</{tag}>'


# ---------------------------------------------------------------------------------------------
# Custom lists
# ---------------------------------------------------------------------------------------------
LISTS = [
    ('customlist_idwht_article', 'IDWHT Tax Article', [
        ('val_idwht_pph21', 'PPh Pasal 21'),
        ('val_idwht_pph22', 'PPh Pasal 22'),
        ('val_idwht_pph23', 'PPh Pasal 23'),
        ('val_idwht_pph4_2', 'PPh Pasal 4 ayat (2) - Final'),
        ('val_idwht_pph15', 'PPh Pasal 15'),
        ('val_idwht_pph26', 'PPh Pasal 26'),
    ]),
    ('customlist_idwht_form', 'IDWHT Withholding Slip Form', [
        ('val_idwht_bppu', 'BPPU - Unified (PPh 4(2), 15, 22, 23)'),
        ('val_idwht_bpnr', 'BPNR - Non-Resident (PPh 26)'),
        ('val_idwht_bp21', 'BP21 - PPh 21 Non-Employee'),
    ]),
    ('customlist_idwht_method', 'IDWHT Calculation Method', [
        ('val_idwht_flat', 'Flat Rate'),
        ('val_idwht_progressive', 'Progressive (Article 17)'),
    ]),
    ('customlist_idwht_avail', 'IDWHT Code Availability', [
        ('val_idwht_avail_purchase', 'Purchases'),
        ('val_idwht_avail_sale', 'Sales'),
        ('val_idwht_avail_both', 'Purchases and Sales'),
    ]),
    ('customlist_idwht_taxpoint', 'IDWHT Tax Point', [
        ('val_idwht_tp_accrual', 'Accrual (on bill / invoice)'),
        ('val_idwht_tp_payment', 'Payment (on bill payment / customer payment)'),
    ]),
    ('customlist_idl_rounding', 'IDL Rounding', [
        ('val_idl_round_none', 'No Rounding'),
        ('val_idl_round_up', 'Round-Up'),
        ('val_idl_round_down', 'Round-Down'),
        ('val_idl_round_halfup', 'Round-Off'),
    ]),
    ('customlist_idwht_facility', 'IDWHT Tax Facility', [
        ('val_idwht_fac_none', 'None'),
        ('val_idwht_fac_skb', 'SKB - Exemption Letter'),
        ('val_idwht_fac_pp55', 'PP 55/2022 - MSME Final 0.5%'),
        ('val_idwht_fac_treaty', 'Tax Treaty (SKD / DGT Form)'),
        ('val_idwht_fac_dtp', 'DTP - Borne by Government'),
        ('val_idwht_fac_etc', 'Other Facility (Fasilitas Lainnya)'),
    ]),
    ('customlist_idl_idtype', 'IDL Tax ID Type', [
        ('val_idl_id_npwp', 'NPWP (16 digits)'),
        ('val_idl_id_nik', 'NIK (resident individual)'),
        ('val_idl_id_foreign', 'Foreign TIN (non-resident)'),
        ('val_idl_id_passport', 'Passport'),
        ('val_idl_id_other', 'Other ID'),
    ]),
    ('customlist_idwht_direction', 'IDWHT Direction', [
        ('val_idwht_dir_purchase', 'Withheld by Us (Purchases)'),
        ('val_idwht_dir_sales_wh', 'Withheld by Customer (Sales)'),
        ('val_idwht_dir_sales_col', 'Collected by Us (PPh 22 on Sales)'),
    ]),
    ('customlist_idwht_status', 'IDWHT Register Status', [
        ('val_idwht_st_draft', 'Draft - Needs Attention'),
        ('val_idwht_st_ready', 'Ready to Report'),
        ('val_idwht_st_reported', 'Reported (Bukti Potong Issued)'),
        ('val_idwht_st_awaiting', 'Awaiting Bukti Potong from Customer'),
        ('val_idwht_st_received', 'Bukti Potong Received'),
        ('val_idwht_st_cancelled', 'Cancelled'),
    ]),
    ('customlist_idl_vat_cat', 'IDL VAT Category', [
        ('val_idl_vc_standard', 'Standard - 12% on DPP Nilai Lain 11/12 (PMK 131/2024)'),
        ('val_idl_vc_luxury', 'Luxury Goods - 12% on full DPP (with PPnBM)'),
        ('val_idl_vc_specific', 'Specific DPP / Besaran Tertentu'),
        ('val_idl_vc_notcollected', 'VAT Not Collected (Kode 07)'),
        ('val_idl_vc_exempt', 'VAT Exempt (Kode 08)'),
        ('val_idl_vc_zero', 'Zero-Rated (Export)'),
        ('val_idl_vc_outofscope', 'Out of Scope - not reported'),
    ]),
    ('customlist_idl_dp_flag', 'IDL Down Payment Flag', [
        ('val_idl_dp_normal', 'Normal'),
        ('val_idl_dp_downpayment', 'Down Payment (Uang Muka)'),
        ('val_idl_dp_settlement', 'Settlement (Pelunasan)'),
    ]),
    ('customlist_idl_queue_status', 'IDL Coretax XML Queue Status', [
        ('val_idl_q_pending', 'Pending'),
        ('val_idl_q_processing', 'Processing'),
        ('val_idl_q_done', 'Done'),
        ('val_idl_q_nodata', 'Done - No Matching Transactions'),
        ('val_idl_q_error', 'Error'),
    ]),
    ('customlist_idl_goods_opt', 'IDL Goods / Services Option', [
        ('val_idl_opt_goods', 'A - Goods (Barang)'),
        ('val_idl_opt_services', 'B - Services (Jasa)'),
    ]),
    ('customlist_idwht_doctype', 'IDWHT Reference Document Type', [
        ('val_idwht_doc_invoice', 'Commercial Invoice'),
        ('val_idwht_doc_faktur', 'Tax Invoice (Faktur Pajak)'),
        ('val_idwht_doc_contract', 'Contract / Agreement'),
        ('val_idwht_doc_payment', 'Proof of Payment'),
        ('val_idwht_doc_other', 'Other (Lainnya)'),
        ('val_idwht_doc_announce', 'Announcement (Pengumuman)'),
        ('val_idwht_doc_curracct', 'Current Account (Jasa Giro)'),
        ('val_idwht_doc_decree', 'Decree'),
        ('val_idwht_doc_deedeng', 'Deed of Engagement (Akta Perjanjian)'),
        ('val_idwht_doc_deedgen', 'Deed of General Meeting (Akta RUPS)'),
        ('val_idwht_doc_othfac', 'Other Facility Document (Dokumen Fasilitas Lainnya)'),
        ('val_idwht_doc_statement', 'Statement Letter (Surat Pernyataan)'),
        ('val_idwht_doc_taxreg', 'Tax Regulation Document (Dokumen Perpajakan)'),
        ('val_idwht_doc_tradeconf', 'Trade Confirmation'),
    ]),
]


def gen_lists():
    for scriptid, name, values in LISTS:
        vals = '\n'.join(
            f'''    <customvalue scriptid="{vid}">
      <isinactive>F</isinactive>
      <value>{escape(text)}</value>
    </customvalue>''' for vid, text in values)
        write(scriptid, f'''
<customlist scriptid="{scriptid}">
  <customvalues>
{vals}
  </customvalues>
  <description>Indonesia Localization (IDL). Do not rename values: scripts resolve them by script ID.</description>
  <isinactive>F</isinactive>
  <ismatrixoption>F</ismatrixoption>
  <isordered>T</isordered>
  <name>{escape(name)}</name>
</customlist>''')


def gen_listvalues_js():
    lines = ['/**',
             ' * idwht_listvalues.js - GENERATED by tools/generate_objects.py. Do not edit by hand.',
             ' * Fallback names used when custom list script IDs cannot be read through SuiteQL.',
             ' *',
             ' * @NApiVersion 2.1',
             ' * @NModuleScope SameAccount',
             ' */',
             'define([], () => Object.freeze({']
    for i, (scriptid, _, values) in enumerate(LISTS):
        inner = ', '.join(f"{vid}: {repr(text)}" for vid, text in values)
        comma = ',' if i < len(LISTS) - 1 else ''
        lines.append(f'    {scriptid}: Object.freeze({{ {inner} }}){comma}')
    lines.append('}));')
    with open(os.path.join(LIB, 'idwht_listvalues.js'), 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines) + '\n')


# ---------------------------------------------------------------------------------------------
# Field helpers
# ---------------------------------------------------------------------------------------------
def F(scriptid, label, fieldtype, select=None, mandatory=False, display='NORMAL', help_text='',
      default_checked=False, showinlist=True, maxlength=None, compare_filter=None):
    return dict(scriptid=scriptid, label=label, fieldtype=fieldtype, select=select, mandatory=mandatory,
                display=display, help=help_text, default_checked=default_checked, showinlist=showinlist,
                maxlength=maxlength, compare_filter=compare_filter)


def field_filters(f, indent):
    """'Filter Using' on a select field: (field on the selected record, field on this record it must equal)."""
    if not f.get('compare_filter'):
        return ''
    target, compare = f['compare_filter']
    pad = ' ' * indent
    return f'''
{pad}<customfieldfilters>
{pad}  <customfieldfilter>
{pad}    <fldcomparefield>{compare}</fldcomparefield>
{pad}    <fldfilter>{target}</fldfilter>
{pad}    <fldfilterchecked></fldfilterchecked>
{pad}    <fldfiltercomparetype>EQ</fldfiltercomparetype>
{pad}    <fldfilternotnull>F</fldfilternotnull>
{pad}    <fldfilternull>F</fldfilternull>
{pad}    <fldfiltersel></fldfiltersel>
{pad}    <fldfilterval></fldfilterval>
{pad}  </customfieldfilter>
{pad}</customfieldfilters>'''


def common_field_body(f, indent):
    rows = [
        ('applyformatting', 'T' if f['fieldtype'] in ('CURRENCY', 'FLOAT', 'INTEGER') else 'F'),
        ('defaultchecked', 'T' if f['default_checked'] else 'F'),
        ('description', f['help']),
        ('displaytype', f['display']),
        ('encryptatrest', 'F'),
        ('fieldtype', f['fieldtype']),
        ('globalsearch', 'F'),
        ('help', f['help']),
        ('isformula', 'F'),
        ('ismandatory', 'T' if f['mandatory'] else 'F'),
        ('isparent', 'F'),
        ('label', f['label']),
    ]
    if f['maxlength']:
        rows.append(('maxlength', f['maxlength']))
    if f['select']:
        rows.append(('onparentdelete', 'NO_ACTION'))
        rows.append(('selectrecordtype', f['select']))
    rows.append(('storevalue', 'T'))
    return '\n'.join(el(t, v, indent) for t, v in rows)


# ---------------------------------------------------------------------------------------------
# Custom records
# ---------------------------------------------------------------------------------------------
LIST_ID = {s: s for s, _, _ in LISTS}
L = lambda s: ref(s)  # noqa: E731

RECORDS = [
    ('customrecord_idl_setup', 'IDL Setup', 'One record per subsidiary: Indonesian withholding tax (PPh) and VAT (PPN) settings, withholder and seller identity.', [
        F('custrecord_idl_set_subsidiary', 'Subsidiary', 'SELECT', SUBSIDIARY, mandatory=True),
        F('custrecord_idl_set_enabled', 'Enable Withholding Tax', 'CHECKBOX', default_checked=True),
        F('custrecord_idl_set_purch_tp', 'Tax Point for Purchases', 'SELECT', L('customlist_idwht_taxpoint'),
          help_text='Accrual (default): WHT is posted on the bill. Payment: the bill only calculates the WHT; it is posted when the bill is paid (bill payment creates a WHT settlement bill credit applied to the bill) and the payment date is the tax point. Cash purchases and expense reports are always on accrual (payment and accrual coincide).'),
        F('custrecord_idl_set_sales_tp', 'Tax Point for Withholding by Customers', 'SELECT', L('customlist_idwht_taxpoint'),
          help_text='When to recognise PPh withheld by customers (prepaid tax): on the invoice (accrual) or on the customer payment.'),
        F('custrecord_idl_set_rounding', 'WHT Rounding Method', 'SELECT', L('customlist_idl_rounding'),
          help_text='Rounding of the withholding tax amount: No Rounding, Round-Up (2.3 and 2.7 become 3), Round-Down or Round-Off (half up). Blank = Round-Up.'),
        F('custrecord_idl_set_round_prec', 'WHT Rounding Precision', 'FLOAT',
          help_text='Step the WHT amount is rounded to: 1 = whole Rupiah, 10 = tens, 0.01 = cents. Example with Round-Up: precision 10 turns 111.12 into 120; precision 0.01 turns 111.123 into 111.13. Blank = 1.'),
        F('custrecord_idl_set_req_kurs', 'Require Kurs Pajak for Foreign Currency', 'CHECKBOX', default_checked=True,
          help_text='Block saving foreign-currency transactions with WHT when no Ministry of Finance rate (KMK) covers the tax point date.'),
        F('custrecord_idl_set_lock', 'Lock Reported Transactions', 'CHECKBOX', default_checked=True,
          help_text='Prevent WHT-relevant changes or deletion once the withholding slip has been reported. Corrections must be made through a credit and a pembetulan in Coretax.'),
        F('custrecord_idl_set_npwp', 'Withholder NPWP (16 digits)', 'TEXT', maxlength=16),
        F('custrecord_idl_set_nitku', 'Withholder NITKU (22 digits)', 'TEXT', maxlength=22),
        F('custrecord_idl_set_signer', 'Signer (Penandatangan) NIK/NPWP', 'TEXT', maxlength=16),
        F('custrecord_idl_set_taxcode', 'Tax Code Internal ID for WHT Lines', 'INTEGER',
          help_text='Internal ID of a non-taxable VAT code (e.g. a zero/out-of-scope code) applied to the generated WHT lines. Leave blank when using SuiteTax.'),
        # ---- VAT (PPN)
        F('custrecord_idl_set_vat_enabled', 'Enable VAT (PPN) and e-Faktur', 'CHECKBOX', default_checked=True,
          help_text='Calculates the Coretax e-Faktur values (DPP, DPP Nilai Lain, PPN, PPnBM in Rupiah) on sales and purchase transactions of this subsidiary.'),
        F('custrecord_idl_set_vat_required', 'Require Coretax Reporting by Default', 'CHECKBOX', default_checked=True,
          help_text='Default of "Require Coretax Reporting" on new invoices and cash sales when the customer does not set it.'),
        F('custrecord_idl_set_wapu_limit', 'WAPU Threshold (IDR)', 'CURRENCY',
          help_text='Sales to VAT collectors (WAPU) with a total above this amount in Rupiah use Kode Transaksi 02/03 (VAT collected by the buyer); at or below it, 01. Blank = 10,000,000.'),
        F('custrecord_idl_set_xml_folder', 'Coretax XML Folder ID', 'INTEGER',
          help_text='Internal ID of the File Cabinet folder where generated e-Faktur XML files are saved.'),
        F('custrecord_idl_set_xml_sender', 'Coretax XML Email Sender', 'SELECT', EMPLOYEE,
          help_text='Employee used as sender of the e-mail with the generated XML files. Blank = the user who requested the file.'),
        F('custrecord_idl_set_xml_max', 'Max Documents per XML File', 'INTEGER',
          help_text='Splits large exports into several files. Blank = no limit.'),
        F('custrecord_idl_set_kmk_gain_acct', 'KMK FX Gain Account', 'SELECT', ACCOUNT,
          help_text='Account credited (sales) or debited (purchases) for the difference between VAT at the transaction exchange rate and VAT at Kurs KMK when it is a gain. Required for foreign-currency transactions whose KMK differs from the exchange rate.'),
        F('custrecord_idl_set_kmk_loss_acct', 'KMK FX Loss Account', 'SELECT', ACCOUNT,
          help_text='Account for the KMK VAT difference when it is a loss. Blank = the gain account (one account for both).'),
    ]),
    ('customrecord_idwht_type', 'IDWHT Tax Type', 'Income tax article (PPh 21/22/23/4(2)/15/26) with its posting accounts.', [
        F('custrecord_idwht_type_article', 'Tax Article', 'SELECT', L('customlist_idwht_article'), mandatory=True),
        F('custrecord_idwht_type_form', 'Withholding Slip Form', 'SELECT', L('customlist_idwht_form'), mandatory=True),
        F('custrecord_idwht_type_liab_acct', 'Payable Account (Utang PPh)', 'SELECT', ACCOUNT,
          help_text='Liability account credited when we withhold or collect this tax.'),
        F('custrecord_idwht_type_asset_acct', 'Prepaid Account (PPh Dibayar Dimuka)', 'SELECT', ACCOUNT,
          help_text='Asset account debited when a customer withholds this tax from us. Must match the account of the Sales WHT Item.'),
        F('custrecord_idwht_type_sales_item', 'Sales WHT Item', 'SELECT', ITEM,
          help_text='Other Charge item used for WHT lines on invoices, cash sales and credit memos. Its income account must be the prepaid account (or the payable account for collection types).'),
        F('custrecord_idwht_type_grossup_acct', 'Gross-Up Expense Account', 'SELECT', ACCOUNT,
          help_text='Expense account for tax borne by the company (PPh ditanggung). Usually non-deductible.'),
        F('custrecord_idwht_type_exp_cat', 'Expense Category for Expense Reports', 'INTEGER',
          help_text='Internal ID of the expense category used for WHT lines on expense reports. Its expense account must be the payable account (Utang PPh) of this type, so the generated negative line credits the payable and reduces the reimbursement.'),
        F('custrecord_idwht_type_gu_cat', 'Gross-Up Expense Category for Expense Reports', 'INTEGER',
          help_text='Internal ID of the expense category used for the gross-up expense on expense reports (tax borne by the company). Its account should be the gross-up expense account.'),
        F('custrecord_idwht_type_surcharge', 'Surcharge Without NPWP (%)', 'PERCENT',
          help_text='Higher rate for recipients without NPWP/NIK: PPh 21 = 20%, PPh 22 and PPh 23 = 100%.'),
        F('custrecord_idwht_type_kap', 'Tax Account Code (KAP)', 'TEXT', maxlength=6),
        F('custrecord_idwht_type_final', 'Final Tax', 'CHECKBOX'),
        F('custrecord_idwht_type_collect', 'Collection on Sales (Pemungutan)', 'CHECKBOX',
          help_text='Tax is added to our sales invoice and owed by us (e.g. PPh 22 collected by designated industries) instead of being withheld by the customer.'),
    ]),
    ('customrecord_idwht_kop', 'IDWHT Kode Objek Pajak', 'Tax object codes (Kode Objek Pajak) as published in Coretax. Name = the KOP code, e.g. 24-104-01.', [
        F('custrecord_idwht_kop_desc', 'Description (Uraian Objek Pajak)', 'TEXTAREA'),
        F('custrecord_idwht_kop_article', 'Tax Article', 'SELECT', L('customlist_idwht_article')),
        F('custrecord_idwht_kop_form', 'Withholding Slip Form', 'SELECT', L('customlist_idwht_form')),
    ]),
    ('customrecord_idwht_code', 'IDWHT Tax Code', 'Withholding tax code: rate, tax base and tax object code (Kode Objek Pajak).', [
        F('custrecord_idwht_code_type', 'Tax Type', 'SELECT', ref('customrecord_idwht_type'), mandatory=True),
        F('custrecord_idwht_code_desc', 'Description', 'TEXTAREA', showinlist=False),
        F('custrecord_idwht_code_rate', 'Rate (%)', 'PERCENT', help_text='Rate applied to DPP. Ignored for progressive codes.'),
        F('custrecord_idwht_code_dpp', 'DPP (% of Gross)', 'PERCENT', help_text='Tax base as a percentage of the gross amount excluding VAT. Leave blank for 100%. PPh 21 non-employee = 50%.'),
        F('custrecord_idwht_code_method', 'Calculation Method', 'SELECT', L('customlist_idwht_method'), mandatory=True),
        F('custrecord_idwht_code_brackets', 'Progressive Brackets (JSON)', 'TEXTAREA', showinlist=False,
          help_text='Optional override of the Article 17(1)(a) brackets, e.g. [{"upTo":60000000,"rate":5},{"upTo":null,"rate":35}]. Blank = UU HPP brackets.'),
        F('custrecord_idwht_code_kopref', 'Kode Objek Pajak (KOP)', 'SELECT', ref('customrecord_idwht_kop'),
          help_text='Tax object (Kode Objek Pajak) this code withholds on, from the IDWHT Kode Objek Pajak list. Reported on the bukti potong and required for e-filing.'),
        F('custrecord_idwht_code_kjs', 'Deposit Type Code (KJS)', 'TEXT', maxlength=3),
        F('custrecord_idwht_code_avail', 'Available On', 'SELECT', L('customlist_idwht_avail'), mandatory=True),
        F('custrecord_idwht_code_from', 'Effective From', 'DATE'),
        F('custrecord_idwht_code_to', 'Valid Until', 'DATE'),
    ]),
    ('customrecord_idwht_cert', 'IDWHT Tax Facility Certificate', 'SKB, PP 55/2022 certificate, tax treaty (SKD/DGT) or DTP facility held by a counterparty.', [
        F('custrecord_idwht_cert_entity', 'Counterparty', 'SELECT', ENTITY, mandatory=True),
        F('custrecord_idwht_cert_facility', 'Facility', 'SELECT', L('customlist_idwht_facility'), mandatory=True),
        F('custrecord_idwht_cert_type', 'Applies to Tax Type', 'SELECT', ref('customrecord_idwht_type'),
          help_text='Blank = applies to all tax types.'),
        F('custrecord_idwht_cert_number', 'Certificate Number', 'TEXT', mandatory=True),
        F('custrecord_idwht_cert_from', 'Valid From', 'DATE', mandatory=True),
        F('custrecord_idwht_cert_to', 'Valid Until', 'DATE', mandatory=True),
        F('custrecord_idwht_cert_rate', 'Treaty Rate (%)', 'PERCENT', help_text='Tax treaty only: reduced rate on gross amount.'),
        F('custrecord_idwht_cert_altcode', 'Replacement Tax Code', 'SELECT', ref('customrecord_idwht_code'),
          help_text='PP 55/2022 only: the final 0.5% code that replaces the normal code (e.g. PPh 23).'),
        F('custrecord_idwht_cert_country', 'Treaty Country (ISO)', 'TEXT', maxlength=2),
    ]),
    ('customrecord_idl_kurs', 'IDL Kurs Pajak', 'Ministry of Finance exchange rates (Kurs KMK) used to report withholding tax and VAT in Rupiah.', [
        F('custrecord_idl_kurs_currency', 'Currency', 'SELECT', CURRENCY, mandatory=True),
        F('custrecord_idl_kurs_rate', 'Rate (IDR)', 'FLOAT', mandatory=True),
        F('custrecord_idl_kurs_units', 'Per Units', 'INTEGER', help_text='Units of foreign currency the rate is quoted for (e.g. JPY is quoted per 100). Blank = 1.'),
        F('custrecord_idl_kurs_from', 'Valid From', 'DATE', mandatory=True),
        F('custrecord_idl_kurs_to', 'Valid Until', 'DATE', mandatory=True),
        F('custrecord_idl_kurs_kmk', 'KMK Number', 'TEXT'),
    ]),
    ('customrecord_idwht_reg', 'IDWHT Withholding Register', 'One row per transaction and tax code. Basis for bukti potong, SPT Masa and Coretax export. Maintained by script.', [
        F('custrecord_idwht_reg_tran', 'Transaction', 'SELECT', TRANSACTION, display='INLINE'),
        F('custrecord_idwht_reg_srctran', 'Source Transaction', 'SELECT', TRANSACTION, display='INLINE'),
        F('custrecord_idwht_reg_payment', 'Payment', 'SELECT', TRANSACTION, display='INLINE'),
        F('custrecord_idwht_reg_entity', 'Counterparty', 'SELECT', ENTITY, display='INLINE'),
        F('custrecord_idwht_reg_subsidiary', 'Subsidiary', 'SELECT', SUBSIDIARY, display='INLINE'),
        F('custrecord_idwht_reg_direction', 'Direction', 'SELECT', L('customlist_idwht_direction'), display='INLINE'),
        F('custrecord_idwht_reg_type', 'Tax Type', 'SELECT', ref('customrecord_idwht_type'), display='INLINE'),
        F('custrecord_idwht_reg_code', 'Tax Code', 'SELECT', ref('customrecord_idwht_code'), display='INLINE'),
        F('custrecord_idwht_reg_kop', 'Tax Object Code (KOP)', 'TEXT', display='INLINE'),
        F('custrecord_idwht_reg_kap', 'KAP', 'TEXT', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_kjs', 'KJS', 'TEXT', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_form', 'Form', 'SELECT', L('customlist_idwht_form'), display='INLINE'),
        F('custrecord_idwht_reg_facility', 'Facility', 'SELECT', L('customlist_idwht_facility'), display='INLINE'),
        F('custrecord_idwht_reg_cert', 'Certificate', 'SELECT', ref('customrecord_idwht_cert'), display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_certnum', 'Certificate Number', 'TEXT', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_tpdate', 'Tax Point Date', 'DATE', display='INLINE'),
        F('custrecord_idwht_reg_month', 'Tax Period Month', 'INTEGER', display='INLINE'),
        F('custrecord_idwht_reg_year', 'Tax Period Year', 'INTEGER', display='INLINE'),
        F('custrecord_idwht_reg_currency', 'Currency', 'SELECT', CURRENCY, display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_kurs', 'Kurs Pajak', 'FLOAT', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_base', 'Gross (Txn Currency)', 'CURRENCY', display='INLINE'),
        F('custrecord_idwht_reg_wht', 'WHT (Txn Currency)', 'CURRENCY', display='INLINE'),
        F('custrecord_idwht_reg_base_idr', 'Gross (IDR)', 'CURRENCY', display='INLINE'),
        F('custrecord_idwht_reg_dpp_idr', 'DPP (IDR)', 'CURRENCY', display='INLINE'),
        F('custrecord_idwht_reg_wht_idr', 'WHT (IDR)', 'CURRENCY', display='INLINE'),
        F('custrecord_idwht_reg_rate', 'Effective Rate (%)', 'PERCENT', display='INLINE'),
        F('custrecord_idwht_reg_surcharge', 'No-NPWP Surcharge Applied', 'CHECKBOX', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_grossup', 'Gross-Up (Borne by Payer)', 'CHECKBOX', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_posted', 'Posted to GL', 'CHECKBOX', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_tin', 'Counterparty NPWP/NIK/TIN', 'TEXT', display='INLINE'),
        F('custrecord_idwht_reg_idtype', 'Counterparty ID Type', 'SELECT', L('customlist_idl_idtype'), display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_nitku', 'Counterparty NITKU', 'TEXT', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_country', 'Counterparty Country', 'TEXT', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_doctype', 'Reference Document Type', 'SELECT', L('customlist_idwht_doctype'), display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_docnum', 'Reference Document Number', 'TEXT', display='INLINE'),
        F('custrecord_idwht_reg_docdate', 'Reference Document Date', 'DATE', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_bpnum', 'Bukti Potong Number', 'TEXT'),
        F('custrecord_idwht_reg_bpdate', 'Bukti Potong Date', 'DATE'),
        F('custrecord_idwht_reg_status', 'Status', 'SELECT', L('customlist_idwht_status')),
        F('custrecord_idwht_reg_messages', 'Validation Messages', 'TEXTAREA', display='INLINE', showinlist=False),
        F('custrecord_idwht_reg_correction', 'Correction (Credit)', 'CHECKBOX', display='INLINE', showinlist=False),
    ]),
    # ------------------------------------------------------------------ shared: NITKU branches
    ('customrecord_idl_branch', 'IDL Counterparty Branch (NITKU)', 'Places of business (NITKU) of customers and vendors. Name = branch name.', [
        F('custrecord_idl_branch_entity', 'Customer / Vendor', 'SELECT', ENTITY, mandatory=True),
        F('custrecord_idl_branch_nitku', 'NITKU (22 digits)', 'TEXT', mandatory=True, maxlength=22,
          help_text='16-digit NPWP/NIK of the customer or vendor followed by the 6-digit place-of-business number.'),
        F('custrecord_idl_branch_address', 'Branch Address', 'TEXTAREA'),
        F('custrecord_idl_branch_default', 'Default Branch', 'CHECKBOX',
          help_text='Marks the branch used when a transaction does not select one. Its NITKU is copied to the customer/vendor.'),
    ]),
    ('customrecord_idl_branch_s', 'IDL Subsidiary Branch (NITKU)', 'Places of business (NITKU) of our subsidiaries. Name = branch name.', [
        F('custrecord_idl_branch_s_subsidiary', 'Subsidiary', 'SELECT', SUBSIDIARY, mandatory=True),
        F('custrecord_idl_branch_s_nitku', 'NITKU (22 digits)', 'TEXT', mandatory=True, maxlength=22),
        F('custrecord_idl_branch_s_default', 'Default Branch', 'CHECKBOX',
          help_text='Its NITKU is copied to the IDL Setup of the subsidiary (seller / withholder NITKU).'),
    ]),
    # ------------------------------------------------------------------ VAT reference data
    ('customrecord_idl_trx_code', 'IDL Kode Transaksi', 'Coretax e-Faktur transaction codes (Kode Transaksi 01-10). Name = code and description.', [
        F('custrecord_idl_trx_code_code', 'Code (2 digits)', 'TEXT', mandatory=True, maxlength=2),
        F('custrecord_idl_trx_code_req_doc', 'Requires Supporting Document', 'CHECKBOX',
          help_text='The faktur must reference a supporting document (CustomDoc), e.g. for VAT not collected or exempt.'),
        F('custrecord_idl_trx_code_req_info', 'Requires Additional Information', 'CHECKBOX',
          help_text='The faktur must carry an additional information / facility stamp code (Kode 07 and 08).'),
        F('custrecord_idl_trx_code_collector', 'Sale to VAT Collector (WAPU)', 'CHECKBOX',
          help_text='Code used for sales to VAT collectors above the WAPU threshold (02 / 03).'),
    ]),
    ('customrecord_idl_addinfo', 'IDL Keterangan Tambahan', 'Additional information and facility stamp codes for Kode Transaksi 07 / 08 (Coretax reference table).', [
        F('custrecord_idl_addinfo_code', 'Code', 'TEXT', mandatory=True),
        F('custrecord_idl_addinfo_trx_code', 'Kode Transaksi', 'SELECT', ref('customrecord_idl_trx_code'), mandatory=True),
        F('custrecord_idl_addinfo_stamp', 'Facility Stamp Text (Cap Faktur)', 'TEXTAREA'),
        F('custrecord_idl_addinfo_info_code', 'AddInfo Code (Kode Keterangan Tambahan)', 'TEXT'),
        F('custrecord_idl_addinfo_fac_code', 'Facility Stamp Code (Kode Cap Fasilitas)', 'TEXT'),
    ]),
    ('customrecord_idl_unit', 'IDL Coretax Unit of Measure', 'Coretax unit of measure reference (e.g. UM.0018). Name = unit description.', [
        F('custrecord_idl_unit_code', 'Coretax Unit Code', 'TEXT', mandatory=True),
    ]),
    ('customrecord_idl_goods', 'IDL Coretax Goods / Services Code', 'Coretax goods and services reference codes. Name = description.', [
        F('custrecord_idl_goods_code', 'Coretax Code', 'TEXT', mandatory=True),
        F('custrecord_idl_goods_opt', 'Goods or Services', 'SELECT', L('customlist_idl_goods_opt'), mandatory=True),
        F('custrecord_idl_goods_desc', 'Description', 'TEXTAREA', showinlist=False),
    ]),
    ('customrecord_idl_doc_trx', 'IDL Dokumen Lain - Jenis Transaksi', 'Transaction types for other documents (Dokumen Lain) reported in Coretax.', [
        F('custrecord_idl_doc_trx_code', 'Code', 'TEXT', mandatory=True),
        F('custrecord_idl_doc_trx_st', 'Service Types', 'MULTISELECT', ref('customrecord_idl_service_type')),
    ]),
    ('customrecord_idl_doc_type', 'IDL Dokumen Lain - Jenis Dokumen', 'Document types for other documents (Dokumen Lain) reported in Coretax.', [
        F('custrecord_idl_doc_type_code', 'Code', 'TEXT', mandatory=True),
        F('custrecord_idl_doc_type_trx', 'Jenis Transaksi', 'MULTISELECT', ref('customrecord_idl_doc_trx')),
    ]),
    # ------------------------------------------------------------------ VAT configuration
    ('customrecord_idl_vat_code', 'IDL VAT Code Mapping', 'Coretax treatment of a NetSuite tax code or tax group: category, XML VAT rate, DPP Nilai Lain factor, PPnBM rate and accounts.', [
        F('custrecord_idl_vc_taxcode', 'NetSuite Tax Code / Group Internal ID', 'INTEGER', mandatory=True,
          help_text='Internal ID of the tax code or tax group used on transaction lines. One mapping per tax code.'),
        F('custrecord_idl_vc_category', 'VAT Category', 'SELECT', L('customlist_idl_vat_cat'), mandatory=True),
        F('custrecord_idl_vc_rate', 'VAT Rate for Coretax (%)', 'PERCENT',
          help_text='Nominal VAT rate reported in the XML (VATRate). 12% since 1 January 2025 (UU HPP / PMK 131/2024). Blank = 12%.'),
        F('custrecord_idl_vc_dpp_num', 'DPP Nilai Lain Numerator', 'INTEGER',
          help_text='DPP Nilai Lain = DPP x numerator / denominator. Standard goods and services: 11 / 12 (effective 11%). Luxury goods: 1 / 1. Blank = 1.'),
        F('custrecord_idl_vc_dpp_den', 'DPP Nilai Lain Denominator', 'INTEGER', help_text='Blank = 1.'),
        F('custrecord_idl_vc_ppnbm_rate', 'PPnBM Rate (%)', 'PERCENT',
          help_text='Luxury-goods sales tax rate (STLGRate) when this tax code is a tax group of PPN and PPnBM. Blank = none.'),
        F('custrecord_idl_vc_vat_acct', 'Output VAT Account (PPN Keluaran)', 'SELECT', ACCOUNT,
          help_text='Account the output VAT of this code posts to. Used for the Kurs KMK adjustment line on sales.'),
        F('custrecord_idl_vc_input_acct', 'Input VAT Account (PPN Masukan)', 'SELECT', ACCOUNT,
          help_text='Account the input VAT of this code posts to. Used for the Kurs KMK adjustment line on purchases.'),
        F('custrecord_idl_vc_trx_code', 'Default Kode Transaksi', 'SELECT', ref('customrecord_idl_trx_code'),
          help_text='Optional: Kode Transaksi defaulted when all taxed lines use this code (e.g. 07 or 08).'),
    ]),
    ('customrecord_idl_service_type', 'IDL Coretax Service Type', 'Coretax XML document type: which transactions, which saved search supplies the values and the XML node layout.', [
        F('custrecord_idl_st_code', 'Code', 'TEXT', mandatory=True, maxlength=10,
          help_text='Short code used by scripts: FK = Faktur Keluaran, DK = Dokumen Lain Keluaran, DM = Dokumen Lain Masukan, RDK / RDM = Retur Dokumen Lain Keluaran / Masukan, RPM = Retur Faktur Pajak Masukan. Retur Faktur Pajak Keluaran is no longer reported.'),
        F('custrecord_idl_st_direction', 'Output VAT (Keluaran)', 'CHECKBOX', help_text='Checked = output VAT (sales); unchecked = input VAT (purchases).'),
        F('custrecord_idl_st_trantypes', 'Applicable Transactions', 'TEXT',
          help_text='Comma-separated record types this document type applies to, e.g. invoice,cashsale.'),
        F('custrecord_idl_st_search', 'Saved Search ID', 'TEXT', mandatory=True,
          help_text='Script ID (customsearch_...) of the transaction search that supplies the XML values. Each column label is the XML node name; labels starting with "[Item] " fill the item node. Editable without code.'),
        F('custrecord_idl_st_sort', 'Sort Order', 'INTEGER'),
        F('custrecord_idl_st_root', 'XML Root Node', 'TEXT', help_text='e.g. TaxInvoiceBulk'),
        F('custrecord_idl_st_list', 'XML Document List Node', 'TEXT', help_text='e.g. ListOfTaxInvoice'),
        F('custrecord_idl_st_doc', 'XML Document Node', 'TEXT', help_text='e.g. TaxInvoice'),
        F('custrecord_idl_st_item_list', 'XML Item List Node', 'TEXT', help_text='e.g. ListOfGoodService. Blank = documents without items.'),
        F('custrecord_idl_st_item', 'XML Item Node', 'TEXT', help_text='e.g. GoodService'),
        F('custrecord_idl_st_head_seq', 'Document Node Sequence', 'TEXTAREA',
          help_text='Comma-separated document nodes in the order the Coretax XSD requires. Every node is written (empty when the search has no value), so files stay valid when data is missing. Blank = order of the search columns.'),
        F('custrecord_idl_st_item_seq', 'Item Node Sequence', 'TEXTAREA', help_text='Comma-separated item nodes in XSD order. Blank = order of the search columns.'),
        F('custrecord_idl_st_root_attr', 'XML Root Attributes', 'TEXTAREA', help_text='e.g. xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"'),
        F('custrecord_idl_st_tin_root', 'TIN Under Root', 'CHECKBOX', help_text='Writes the seller TIN as the first child of the root node (Coretax bulk files).'),
        F('custrecord_idl_st_group_label', 'Document Key Column Label', 'TEXT',
          help_text='Label of the search column that identifies a document (rows with the same value form one document). Blank = internal ID of the transaction.'),
    ]),
    ('customrecord_idl_xml_queue', 'IDL Coretax XML Request', 'Request to generate Coretax e-Faktur XML. Processed by the IDL Coretax XML Generator map/reduce.', [
        F('custrecord_idl_q_status', 'Status', 'SELECT', L('customlist_idl_queue_status'), display='INLINE'),
        F('custrecord_idl_q_service_type', 'Service Type', 'SELECT', ref('customrecord_idl_service_type'), mandatory=True),
        F('custrecord_idl_q_subsidiary', 'Subsidiary', 'SELECT', SUBSIDIARY, mandatory=True),
        F('custrecord_idl_q_transaction', 'Single Transaction', 'SELECT', TRANSACTION,
          help_text='Generates the XML of one transaction only; the other filters are ignored.'),
        F('custrecord_idl_q_date_from', 'Tax Date From', 'DATE'),
        F('custrecord_idl_q_date_to', 'Tax Date To', 'DATE'),
        F('custrecord_idl_q_entity', 'Customer / Vendor', 'SELECT', ENTITY),
        F('custrecord_idl_q_department', 'Department', 'SELECT', DEPARTMENT),
        F('custrecord_idl_q_class', 'Class', 'SELECT', CLASSIFICATION),
        F('custrecord_idl_q_location', 'Location', 'SELECT', LOCATION),
        F('custrecord_idl_q_docnum_from', 'Document Number From', 'TEXT'),
        F('custrecord_idl_q_docnum_to', 'Document Number To', 'TEXT'),
        F('custrecord_idl_q_max', 'Max Documents per File', 'INTEGER', help_text='Blank = setup default.'),
        F('custrecord_idl_q_requested_by', 'Requested By', 'SELECT', EMPLOYEE, display='INLINE'),
        F('custrecord_idl_q_files', 'Generated Files', 'TEXTAREA', display='INLINE'),
        F('custrecord_idl_q_count', 'Documents Exported', 'INTEGER', display='INLINE'),
        F('custrecord_idl_q_message', 'Messages', 'TEXTAREA', display='INLINE'),
    ]),
]


def gen_records():
    for scriptid, name, desc, fields in RECORDS:
        fx = '\n'.join(f'''    <customrecordcustomfield scriptid="{f['scriptid']}">
      <accesslevel>2</accesslevel>
      <allowquickadd>F</allowquickadd>
{common_field_body(f, 6)}
      <rolerestrict>F</rolerestrict>
      <searchlevel>2</searchlevel>
      <showinlist>{'T' if f['showinlist'] else 'F'}</showinlist>
    </customrecordcustomfield>''' for f in fields)
        write(scriptid, f'''
<customrecordtype scriptid="{scriptid}">
  <accesstype>NONENEEDED</accesstype>
  <allowattachments>T</allowattachments>
  <allowinlinedeleting>F</allowinlinedeleting>
  <allowinlinedetaching>F</allowinlinedetaching>
  <allowinlineediting>F</allowinlineediting>
  <allowmobileaccess>F</allowmobileaccess>
  <allownumberingoverride>F</allownumberingoverride>
  <allowquickadd>F</allowquickadd>
  <allowquicksearch>T</allowquicksearch>
  <allowuiaccess>T</allowuiaccess>
  <description>{escape(desc)}</description>
  <enabledle>T</enabledle>
  <enablekeywords>F</enablekeywords>
  <enablemailmerge>F</enablemailmerge>
  <enablenametranslation>F</enablenametranslation>
  <enablenumbering>F</enablenumbering>
  <enableoptimisticlocking>T</enableoptimisticlocking>
  <enablesystemnotes>T</enablesystemnotes>
  <hierarchical>F</hierarchical>
  <includeinsearchmenu>T</includeinsearchmenu>
  <includename>T</includename>
  <isinactive>F</isinactive>
  <isordered>F</isordered>
  <recordname>{escape(name)}</recordname>
  <showcreationdate>T</showcreationdate>
  <showcreationdateonlist>F</showcreationdateonlist>
  <showid>T</showid>
  <showlastmodified>T</showlastmodified>
  <showlastmodifiedonlist>F</showlastmodifiedonlist>
  <shownotes>T</shownotes>
  <showowner>F</showowner>
  <showownerallowchange>F</showownerallowchange>
  <showowneronlist>F</showowneronlist>
  <customrecordcustomfields>
{fx}
  </customrecordcustomfields>
</customrecordtype>''')


# ---------------------------------------------------------------------------------------------
# Subtabs, transaction body / column fields, entity, item and account fields
# ---------------------------------------------------------------------------------------------
def gen_subtabs():
    write('custtab_idwht_txn', '''
<subtab scriptid="custtab_idwht_txn">
  <tabtype>TRANSACTION</tabtype>
  <title>Withholding Tax (PPh)</title>
</subtab>''')
    write('custtab_idwht_ent', '''
<subtab scriptid="custtab_idwht_ent">
  <tabtype>ENTITY</tabtype>
  <title>Withholding Tax (PPh)</title>
</subtab>''')
    write('custtab_idl_ent', '''
<subtab scriptid="custtab_idl_ent">
  <tabtype>ENTITY</tabtype>
  <title>Indonesian Tax (NPWP / e-Faktur)</title>
</subtab>''')
    write('custtab_idl_vat_txn', '''
<subtab scriptid="custtab_idl_vat_txn">
  <tabtype>TRANSACTION</tabtype>
  <title>VAT (PPN) / e-Faktur</title>
</subtab>''')


CODE_REF = ref('customrecord_idwht_code')

# field -> applies to (P = purchase, S = sale, CP = customer payment, VP = vendor payment, ER = expense report, J = journal)
BODY_FIELDS = [
    (F('custbody_idwht_tp_date', 'WHT Tax Point Date', 'DATE',
       help_text='Date the tax became due (earlier of accrual, payment or due date). Defaults to the transaction date and determines the tax period (masa pajak). Ignored when the tax point is on payment.'), 'P S'),
    (F('custbody_idwht_grossup', 'WHT Borne by Payer (Gross-Up)', 'CHECKBOX'), 'P ER'),
    (F('custbody_idwht_doc_type', 'WHT Reference Document Type', 'SELECT', L('customlist_idwht_doctype')), 'P S ER'),
    (F('custbody_idwht_doc_number', 'WHT Reference Document Number', 'TEXT',
       help_text='Number of the underlying document reported on the withholding slip. Defaults to the reference/document number.'), 'P S'),
    (F('custbody_idwht_total', 'Total Withholding Tax', 'CURRENCY', display='INLINE'), 'P S ER'),
    (F('custbody_idwht_messages', 'WHT Messages', 'TEXTAREA', display='INLINE'), 'P S ER'),
    (F('custbody_idwht_summary', 'WHT Calculation Summary', 'CLOBTEXT', display='HIDDEN', showinlist=False), 'P S ER'),
    (F('custbody_idwht_is_credit', 'WHT Settlement Credit', 'CHECKBOX', display='INLINE'), 'P S J'),
    (F('custbody_idwht_src_payment', 'WHT Source Payment', 'SELECT', TRANSACTION, display='INLINE'), 'P S J'),
    (F('custbody_idwht_pay_status', 'WHT Processing Status', 'TEXT', display='INLINE'), 'CP VP'),
]


ST_REF, TRX_REF, ADDINFO_REF = ref('customrecord_idl_service_type'), ref('customrecord_idl_trx_code'), ref('customrecord_idl_addinfo')

# VAT (PPN) body fields. Applies-to: S = sales (invoice, cash sale, credit memo, sales order), P = purchases.
VAT_BODY_FIELDS = [
    (F('custbody_idl_vat_required', 'Require Coretax Reporting', 'CHECKBOX',
       help_text='Report this transaction to Coretax (e-Faktur or Dokumen Lain). Defaults from the customer/vendor or the IDL Setup.'), 'S P'),
    (F('custbody_idl_service_type', 'Coretax Document Type', 'SELECT', ST_REF,
       help_text='Faktur Keluaran, Dokumen Lain, Retur ... Defaults from the transaction type.'), 'S P'),
    (F('custbody_idl_vat_tp_date', 'Tax Invoice Date', 'DATE',
       help_text='Date of the faktur (TaxInvoiceDate) and of the Kurs KMK. Defaults to the transaction date.'), 'S P'),
    (F('custbody_idl_trx_code', 'Kode Transaksi', 'SELECT', TRX_REF,
       help_text='Coretax transaction code 01-10. Defaults from the customer, the VAT code mapping and the WAPU threshold.'), 'S P'),
    (F('custbody_idl_addinfo', 'Keterangan Tambahan / Cap Fasilitas', 'SELECT', ADDINFO_REF,
       help_text='Additional information and facility stamp for Kode Transaksi 07 and 08.',
       compare_filter=('[scriptid=customrecord_idl_addinfo.custrecord_idl_addinfo_trx_code]', '[scriptid=custbody_idl_trx_code]')), 'S P'),
    (F('custbody_idl_custom_doc', 'Supporting Document Number', 'TEXT',
       help_text='Supporting document (CustomDoc) required by some transaction codes, e.g. the SKB or PIB number.'), 'S P'),
    (F('custbody_idl_custom_doc_period', 'Supporting Document Period (MMYYYY)', 'TEXT', maxlength=6), 'S P'),
    (F('custbody_idl_ref_desc', 'Faktur Reference (RefDesc)', 'TEXT', maxlength=300,
       help_text='Reference printed on the faktur. Blank = the document number.'), 'S P'),
    (F('custbody_idl_branch', 'Counterparty Branch (NITKU)', 'SELECT', ref('customrecord_idl_branch'),
       help_text='Place of business of the customer or vendor. Blank = its default NITKU.',
       compare_filter=('[scriptid=customrecord_idl_branch.custrecord_idl_branch_entity]', 'STDBODYENTITY')), 'S P'),
    (F('custbody_idl_branch_s', 'Our Branch (Seller NITKU)', 'SELECT', ref('customrecord_idl_branch_s'),
       help_text='Our place of business issuing the faktur. Blank = the NITKU of the IDL Setup.',
       compare_filter=('[scriptid=customrecord_idl_branch_s.custrecord_idl_branch_s_subsidiary]', 'STDBODYSUBSIDIARY')), 'S P'),
    (F('custbody_idl_buyer_docnum', 'Buyer Document Number', 'TEXT',
       help_text='Passport or other ID number of a buyer without NPWP / NIK. Blank = the number on the customer.'), 'S'),
    (F('custbody_idl_faktur_no', 'Faktur Pajak Number', 'TEXT', maxlength=20,
       help_text='Faktur number issued by Coretax (sales) or printed on the vendor faktur (purchases).'), 'S P'),
    (F('custbody_idl_is_revision', 'Replacement Faktur (Pengganti)', 'CHECKBOX'), 'S P'),
    (F('custbody_idl_revised_tran', 'Replaces Transaction', 'SELECT', TRANSACTION), 'S P'),
    (F('custbody_idl_revised_manual', 'Replaces Faktur Number (Manual)', 'TEXT'), 'S P'),
    (F('custbody_idl_returned_tran', 'Returned Transaction', 'SELECT', TRANSACTION,
       help_text='Original invoice or bill of a return. Defaults from Created From.'), 'S P'),
    (F('custbody_idl_returned_manual', 'Returned Faktur Number (Manual)', 'TEXT'), 'S P'),
    (F('custbody_idl_creditable', 'Input VAT Creditable', 'CHECKBOX', default_checked=True), 'P'),
    (F('custbody_idl_doc_trx', 'Dokumen Lain - Jenis Transaksi', 'SELECT', ref('customrecord_idl_doc_trx')), 'S P'),
    (F('custbody_idl_doc_type', 'Dokumen Lain - Jenis Dokumen', 'SELECT', ref('customrecord_idl_doc_type'),
       compare_filter=('[scriptid=customrecord_idl_doc_type.custrecord_idl_doc_type_trx]', '[scriptid=custbody_idl_doc_trx]')), 'S P'),
    (F('custbody_idl_dp_flag', 'Down Payment Flag', 'SELECT', L('customlist_idl_dp_flag'), display='INLINE',
       help_text='Set by script from Down Payment items: positive = down payment invoice, negative (deduction) = settlement invoice.'), 'S'),
    (F('custbody_idl_dp_order', 'Down Payment Order', 'SELECT', TRANSACTION,
       help_text='Sales order the down payment belongs to. Defaults from Created From.'), 'S'),
    (F('custbody_idl_dp_dpp', 'Down Payment DPP (IDR)', 'CURRENCY', display='INLINE'), 'S'),
    (F('custbody_idl_dp_vat', 'Down Payment VAT (IDR)', 'CURRENCY', display='INLINE'), 'S'),
    (F('custbody_idl_kmk_rate', 'Kurs KMK (IDR)', 'FLOAT',
       help_text='Ministry of Finance rate for the transaction currency on the tax invoice date, from IDL Kurs Pajak. 1 for IDR.'), 'S P'),
    (F('custbody_idl_kmk_ref', 'KMK Number', 'TEXT', display='INLINE'), 'S P'),
    (F('custbody_idl_idr_base_rate', 'IDR to Base Currency Rate', 'FLOAT', display='INLINE',
       help_text='NetSuite exchange rate from IDR to the subsidiary base currency on the transaction date (1 for IDR books).'), 'S P'),
    (F('custbody_idl_dpp_idr', 'DPP (IDR)', 'CURRENCY', display='INLINE'), 'S P'),
    (F('custbody_idl_dpp_oth_idr', 'DPP Nilai Lain (IDR)', 'CURRENCY', display='INLINE'), 'S P'),
    (F('custbody_idl_vat_idr', 'PPN (IDR)', 'CURRENCY', display='INLINE'), 'S P'),
    (F('custbody_idl_ppnbm_idr', 'PPnBM (IDR)', 'CURRENCY', display='INLINE'), 'S P'),
    (F('custbody_idl_vat_txn', 'VAT Posted (Transaction Currency)', 'CURRENCY', display='INLINE'), 'S P'),
    (F('custbody_idl_gl_diff', 'KMK VAT Difference (Base Currency)', 'CURRENCY', display='INLINE',
       help_text='VAT posted at the exchange rate minus VAT at Kurs KMK, in base currency. Posted by the IDL Kurs KMK GL plug-in.'), 'S P'),
    (F('custbody_idl_gl_lines', 'KMK GL Lines', 'CLOBTEXT', display='HIDDEN', showinlist=False), 'S P'),
    (F('custbody_idl_vat_msgs', 'VAT Messages', 'TEXTAREA', display='INLINE'), 'S P'),
    # Values resolved at save time for the Coretax XML searches: a snapshot of the identity and codes valid when
    # the faktur was issued, so the searches read plain fields (no joins, no account-specific IDs).
    (F('custbody_idl_x_seller_tin', 'Coretax: Seller NPWP', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_seller_idtku', 'Coretax: Seller NITKU (IDTKU)', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_tin', 'Coretax: Counterparty TIN', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_idtku', 'Coretax: Counterparty NITKU (IDTKU)', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_doc', 'Coretax: Counterparty Document Type', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_docnum', 'Coretax: Counterparty Document Number', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_country', 'Coretax: Counterparty Country', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_name', 'Coretax: Counterparty Name', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_address', 'Coretax: Counterparty Address', 'TEXTAREA', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_cp_email', 'Coretax: Counterparty Email', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_trx_code_c', 'Coretax: Kode Transaksi Code', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_addinfo_c', 'Coretax: Keterangan Tambahan Code', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_facility_c', 'Coretax: Cap Fasilitas Code', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_doc_trx_c', 'Coretax: Jenis Transaksi Code', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_doc_type_c', 'Coretax: Jenis Dokumen Code', 'TEXT', display='INLINE', showinlist=False), 'S P'),
    (F('custbody_idl_x_ref_no', 'Coretax: Referenced Faktur / Document Number', 'TEXT', display='INLINE', showinlist=False), 'S P'),
]


def gen_body_fields():
    for f, applies, subtab in [(f, a, 'custtab_idwht_txn') for f, a in BODY_FIELDS] + [(f, a, 'custtab_idl_vat_txn') for f, a in VAT_BODY_FIELDS]:
        a = applies.split()
        yn = lambda k: 'T' if k in a else 'F'  # noqa: E731
        write(f['scriptid'], f'''
<transactionbodycustomfield scriptid="{f['scriptid']}">
{common_field_body(f, 2)}
  <bodycustomerpayment>{yn('CP')}</bodycustomerpayment>
  <bodyexpensereport>{yn('ER')}</bodyexpensereport>
  <bodyjournal>{yn('J')}</bodyjournal>
  <bodypurchase>{yn('P')}</bodypurchase>
  <bodysale>{yn('S')}</bodysale>
  <bodyvendorpayment>{yn('VP')}</bodyvendorpayment>
  <showinlist>{'T' if f['showinlist'] else 'F'}</showinlist>
  <subtab>{ref(subtab)}</subtab>
</transactionbodycustomfield>''')


COLUMN_FIELDS = [
    # WHT is entered per line: Tax Type -> Tax Code (filtered by the type) -> Rate (defaulted, overridable).
    # A line is subject to WHT exactly when it has a WHT Tax Code.
    F('custcol_idwht_type', 'WHT Tax Type', 'SELECT', ref('customrecord_idwht_type'),
      help_text='Withholding tax type of this line, e.g. PPh 23 or PPh 4(2). Select it first: the WHT Tax Code list is filtered by it.'),
    F('custcol_idwht_code', 'WHT Tax Code', 'SELECT', CODE_REF,
      help_text='Withholding tax code (tax object) of this line. Leave blank when the line is not subject to withholding.',
      compare_filter=('[scriptid=customrecord_idwht_code.custrecord_idwht_code_type]', '[scriptid=custcol_idwht_type]')),
    F('custcol_idwht_rate', 'WHT Rate', 'PERCENT',
      help_text='Defaults from the WHT Tax Code and can be overridden. Nominal rate on the DPP; the no-NPWP surcharge and facility certificates are applied on top when the transaction is saved. Not used by progressive codes.'),
    F('custcol_idwht_base', 'WHT Base Amount', 'CURRENCY', display='DISABLED'),
    F('custcol_idwht_amount', 'WHT Amount', 'CURRENCY', display='DISABLED'),
    F('custcol_idwht_line', 'WHT Generated Line', 'CHECKBOX', display='DISABLED'),
]

# Expense report only: the vendor (income recipient) per line. On expense reports the employee is only
# the payer's agent; the person or business that earned the income is the withholding counterparty.
EXPREP_ONLY_COLUMN_FIELDS = [
    F('custcol_idwht_vendor', 'Vendor', 'SELECT', VENDOR,
      help_text='Vendor that earned the income on this expense line (the recipient of the withholding slip). WHT fields on the line can only be entered once a vendor is selected.'),
]


# VAT (PPN) line fields on sales and purchase item / expense lines (not on expense reports).
VAT_COLUMN_FIELDS = [
    F('custcol_idl_goods', 'Coretax Goods / Services Code', 'SELECT', ref('customrecord_idl_goods'),
      help_text='Overrides the code of the item. Blank = the code on the item.'),
    F('custcol_idl_unit', 'Coretax Unit', 'SELECT', ref('customrecord_idl_unit'),
      help_text='Overrides the unit of the item. Blank = the unit on the item.'),
    F('custcol_idl_goods_code', 'Coretax Code', 'TEXT', display='DISABLED'),
    F('custcol_idl_goods_opt', 'Coretax Goods/Services (A/B)', 'TEXT', display='DISABLED'),
    F('custcol_idl_unit_code', 'Coretax Unit Code', 'TEXT', display='DISABLED'),
    F('custcol_idl_vat_incl', 'Reported in e-Faktur', 'CHECKBOX', display='DISABLED'),
    F('custcol_idl_is_dp', 'Down Payment Line', 'CHECKBOX', display='DISABLED'),
    F('custcol_idl_price_idr', 'Unit Price (IDR)', 'FLOAT', display='DISABLED'),
    F('custcol_idl_qty', 'Quantity (e-Faktur)', 'FLOAT', display='DISABLED'),
    F('custcol_idl_disc_idr', 'Discount (IDR)', 'FLOAT', display='DISABLED'),
    F('custcol_idl_dpp_idr', 'DPP (IDR)', 'FLOAT', display='DISABLED'),
    F('custcol_idl_dpp_oth_idr', 'DPP Nilai Lain (IDR)', 'FLOAT', display='DISABLED'),
    F('custcol_idl_vat_rate', 'VAT Rate % (Coretax)', 'FLOAT', display='DISABLED'),
    F('custcol_idl_vat_idr', 'PPN (IDR)', 'FLOAT', display='DISABLED'),
    F('custcol_idl_ppnbm_rate', 'PPnBM Rate %', 'FLOAT', display='DISABLED'),
    F('custcol_idl_ppnbm_idr', 'PPnBM (IDR)', 'FLOAT', display='DISABLED'),
]


def gen_column_fields():
    for f in VAT_COLUMN_FIELDS:
        write(f['scriptid'], f'''
<transactioncolumncustomfield scriptid="{f['scriptid']}">
{common_field_body(f, 2)}
  <colexpense>T</colexpense>
  <colexpensereport>F</colexpensereport>
  <coljournal>F</coljournal>
  <colpurchase>T</colpurchase>
  <colsale>T</colsale>
  <colprintflag>F</colprintflag>
  <showinlist>F</showinlist>{field_filters(f, 2)}
</transactioncolumncustomfield>''')
    for f, other in [(f, True) for f in COLUMN_FIELDS] + [(f, False) for f in EXPREP_ONLY_COLUMN_FIELDS]:
        o = 'T' if other else 'F'
        write(f['scriptid'], f'''
<transactioncolumncustomfield scriptid="{f['scriptid']}">
{common_field_body(f, 2)}
  <colexpense>{o}</colexpense>
  <colexpensereport>T</colexpensereport>
  <coljournal>F</coljournal>
  <colpurchase>{o}</colpurchase>
  <colsale>{o}</colsale>
  <colprintflag>F</colprintflag>
  <showinlist>F</showinlist>{field_filters(f, 2)}
</transactioncolumncustomfield>''')


# Shared tax identity (subtab "Indonesian Tax") and VAT fields, then WHT-only fields (subtab "Withholding Tax").
ENTITY_FIELDS = [
    (F('custentity_idl_idtype', 'Tax ID Type', 'SELECT', L('customlist_idl_idtype'),
       help_text='NPWP or NIK for residents, Foreign TIN or Passport for non-residents, Other ID for buyers without NPWP/NIK (Coretax BuyerDocument).'), 'custtab_idl_ent'),
    (F('custentity_idl_tin', 'NPWP / NIK / Foreign TIN / ID Number', 'TEXT', maxlength=50,
       help_text='16-digit NPWP or NIK for residents (legacy 15-digit NPWP is converted automatically); TIN of the country of residence, passport or other ID number otherwise.'), 'custtab_idl_ent'),
    (F('custentity_idl_nitku', 'Default NITKU', 'TEXT', maxlength=22,
       help_text='22-digit place-of-business ID. Defaults to NPWP + 000000 (head office). Set automatically by the default IDL Counterparty Branch.'), 'custtab_idl_ent'),
    (F('custentity_idl_country', 'Country Code', 'TEXT', maxlength=3,
       help_text='Country of residence as required by Coretax (e.g. IDN, SGP). Required for non-residents (PPh 26) and foreign buyers.'), 'custtab_idl_ent'),
    (F('custentity_idl_tax_name', 'Name on Faktur', 'TEXT',
       help_text='Taxpayer name as registered with DJP. Blank = the company or person name.'), 'custtab_idl_ent'),
    (F('custentity_idl_tax_address', 'Address on Faktur', 'TEXTAREA',
       help_text='Taxpayer address as registered with DJP. Blank = the default billing address.'), 'custtab_idl_ent'),
    (F('custentity_idl_vat_required', 'Require Coretax Reporting', 'CHECKBOX', default_checked=True,
       help_text='Default of "Require Coretax Reporting" on transactions with this customer or vendor.'), 'custtab_idl_ent'),
    (F('custentity_idl_is_wapu', 'VAT Collector (WAPU)', 'CHECKBOX',
       help_text='Government treasurer or designated company that collects the VAT itself: Kode Transaksi 02/03 above the WAPU threshold.'), 'custtab_idl_ent'),
    (F('custentity_idl_trx_code', 'Default Kode Transaksi', 'SELECT', ref('customrecord_idl_trx_code')), 'custtab_idl_ent'),
    (F('custentity_idl_addinfo', 'Default Keterangan Tambahan', 'SELECT', ref('customrecord_idl_addinfo')), 'custtab_idl_ent'),
    (F('custentity_idwht_code', 'Default WHT Code', 'SELECT', CODE_REF), 'custtab_idwht_ent'),
    (F('custentity_idwht_grossup', 'WHT Borne by Us (Gross-Up)', 'CHECKBOX'), 'custtab_idwht_ent'),
]


def gen_entity_fields():
    for f, subtab in ENTITY_FIELDS:
        write(f['scriptid'], f'''
<entitycustomfield scriptid="{f['scriptid']}">
  <accesslevel>2</accesslevel>
  <appliestocontact>F</appliestocontact>
  <appliestocustomer>T</appliestocustomer>
  <appliestoemployee>F</appliestoemployee>
  <appliestopartner>F</appliestopartner>
  <appliestovendor>T</appliestovendor>
{common_field_body(f, 2)}
  <searchlevel>2</searchlevel>
  <showinlist>F</showinlist>
  <subtab>{ref(subtab)}</subtab>
</entitycustomfield>''')


VAT_ITEM_FIELDS = [
    F('custitem_idl_is_dp', 'Down Payment Item (Uang Muka)', 'CHECKBOX',
      help_text='Positive lines of this item make a down payment invoice; negative lines (deduction of an earlier down payment) a settlement invoice.'),
    F('custitem_idl_goods', 'Coretax Goods / Services Code', 'SELECT', ref('customrecord_idl_goods')),
    F('custitem_idl_unit', 'Coretax Unit', 'SELECT', ref('customrecord_idl_unit')),
]


def gen_item_and_account_fields():
    for f in VAT_ITEM_FIELDS:
        write(f['scriptid'], f'''
<itemcustomfield scriptid="{f['scriptid']}">
  <accesslevel>2</accesslevel>
  <appliestogroup>F</appliestogroup>
  <appliestoinventory>T</appliestoinventory>
  <appliestoitemassembly>T</appliestoitemassembly>
  <appliestokit>T</appliestokit>
  <appliestononinventory>T</appliestononinventory>
  <appliestoothercharge>T</appliestoothercharge>
  <appliestopricelist>F</appliestopricelist>
  <appliestoservice>T</appliestoservice>
{common_field_body(f, 2)}
  <itemsubtype>BOTH</itemsubtype>
  <searchlevel>2</searchlevel>
  <showinlist>F</showinlist>
</itemcustomfield>''')
    f = F('custitem_idwht_code', 'Default WHT Code', 'SELECT', CODE_REF,
          help_text='Indonesian withholding tax code defaulted onto transaction lines for this item.')
    write(f['scriptid'], f'''
<itemcustomfield scriptid="{f['scriptid']}">
  <accesslevel>2</accesslevel>
  <appliestogroup>F</appliestogroup>
  <appliestoinventory>F</appliestoinventory>
  <appliestoitemassembly>F</appliestoitemassembly>
  <appliestokit>F</appliestokit>
  <appliestononinventory>T</appliestononinventory>
  <appliestoothercharge>T</appliestoothercharge>
  <appliestopricelist>F</appliestopricelist>
  <appliestoservice>T</appliestoservice>
{common_field_body(f, 2)}
  <itemsubtype>BOTH</itemsubtype>
  <searchlevel>2</searchlevel>
  <showinlist>F</showinlist>
</itemcustomfield>''')
    a = F('custrecord_idwht_acct_code', 'Default WHT Code', 'SELECT', CODE_REF,
          help_text='Indonesian withholding tax code defaulted onto expense lines using this account.')
    write(a['scriptid'], f'''
<othercustomfield scriptid="{a['scriptid']}">
  <accesslevel>2</accesslevel>
{common_field_body(a, 2)}
  <rectype>{ACCOUNT}</rectype>
  <searchlevel>2</searchlevel>
  <showinlist>F</showinlist>
</othercustomfield>''')


# ---------------------------------------------------------------------------------------------
# Scripts
# ---------------------------------------------------------------------------------------------
def deployments(prefix, record_types, extra=''):
    return '\n'.join(f'''    <scriptdeployment scriptid="customdeploy_{prefix}_{rt.lower()}">
      <isdeployed>T</isdeployed>
      <loglevel>AUDIT</loglevel>
      <recordtype>{rt}</recordtype>
      <status>RELEASED</status>{extra}
    </scriptdeployment>''' for rt in record_types)


TXN_TYPES = ['VENDORBILL', 'VENDORCREDIT', 'CHECK', 'PURCHASEORDER', 'INVOICE', 'CASHSALE', 'CREDITMEMO', 'SALESORDER', 'EXPENSEREPORT']


def script_header(tag, sid, name, file, desc, folder=SCRIPT_DIR):
    return f'''<{tag} scriptid="{sid}">
  <description>{escape(desc)}</description>
  <isinactive>F</isinactive>
  <name>{escape(name)}</name>
  <notifyadmins>F</notifyadmins>
  <notifyowner>T</notifyowner>
  <scriptfile>[{folder}/{file}]</scriptfile>'''


def gen_scripts():
    ue_extra = '\n      <allroles>T</allroles>'
    write('customscript_idwht_ue_txn', f'''
{script_header('usereventscript', 'customscript_idwht_ue_txn', 'IDWHT Transaction Withholding (UE)', 'idwht_ue_transaction.js',
               'Calculates Indonesian withholding tax, posts WHT lines and maintains the WHT register.')}
  <scriptdeployments>
{deployments('idwht_ue', TXN_TYPES, ue_extra)}
  </scriptdeployments>
</usereventscript>''')

    write('customscript_idwht_ue_payment', f'''
{script_header('usereventscript', 'customscript_idwht_ue_payment', 'IDWHT Payment Withholding (UE)', 'idwht_ue_payment.js',
               'Payment tax point: posts WHT on bill payments (purchases on payment basis) and records PPh withheld by customers on customer payments.')}
  <scriptdeployments>
{deployments('idwht_ue', ['CUSTOMERPAYMENT', 'VENDORPAYMENT'], ue_extra)}
  </scriptdeployments>
</usereventscript>''')

    write('customscript_idwht_ue_entity', f'''
{script_header('usereventscript', 'customscript_idwht_ue_entity', 'IDWHT Entity Tax ID Validation (UE)', 'idwht_ue_entity.js',
               'Validates and normalises NPWP / NIK / NITKU on vendors and customers.')}
  <scriptdeployments>
{deployments('idwht_ue', ['VENDOR', 'CUSTOMER'], ue_extra)}
  </scriptdeployments>
</usereventscript>''')

    write('customscript_idwht_cs_txn', f'''
{script_header('clientscript', 'customscript_idwht_cs_txn', 'IDWHT Transaction Withholding (CS)', 'idwht_cs_transaction.js',
               'Defaults WHT codes and previews WHT amounts on transaction forms.')}
  <scriptdeployments>
{deployments('idwht_cs', TXN_TYPES)}
  </scriptdeployments>
</clientscript>''')

    write('customscript_idwht_mr_payment', f'''
{script_header('mapreducescript', 'customscript_idwht_mr_payment', 'IDWHT Pending Payment Processor (MR)', 'idwht_mr_payment.js',
               'Completes payment-basis WHT processing for bill and customer payments that exceeded user event governance.')}
  <scriptdeployments>
    <scriptdeployment scriptid="customdeploy_idwht_mr_payment">
      <isdeployed>T</isdeployed>
      <loglevel>AUDIT</loglevel>
      <status>NOTSCHEDULED</status>
      <title>IDWHT Pending Payment Processor</title>
    </scriptdeployment>
  </scriptdeployments>
</mapreducescript>''')

    for sid, file, name, title, desc in [
        ('customscript_idwht_sl_register', 'idwht_sl_register.js', 'IDWHT Withholding Register (SL)', 'Withholding Tax Register (PPh)',
         'Lists the WHT register per tax period, validates it, exports Coretax XML / CSV and records bukti potong numbers.'),
        ('customscript_idwht_sl_setup', 'idwht_sl_setup.js', 'IDWHT Setup Check (SL)', 'Withholding Tax Setup Check (PPh)',
         'Checks configuration completeness and seeds the Indonesian default tax types and codes.'),
    ]:
        dep = sid.replace('customscript_', 'customdeploy_')
        write(sid, f'''
{script_header('suitelet', sid, name, file, desc)}
  <scriptdeployments>
    <scriptdeployment scriptid="{dep}">
      <allroles>F</allroles>
      <audslctrole>ADMINISTRATOR</audslctrole>
      <isdeployed>T</isdeployed>
      <isonline>F</isonline>
      <loglevel>AUDIT</loglevel>
      <status>RELEASED</status>
      <title>{escape(title)}</title>
    </scriptdeployment>
  </scriptdeployments>
</suitelet>''')


VAT_TXN_TYPES = ['INVOICE', 'CASHSALE', 'CREDITMEMO', 'VENDORBILL', 'VENDORCREDIT', 'SALESORDER']


def suitelet_deployment(dep, title, admin_only):
    roles = '<allroles>F</allroles>\n      <audslctrole>ADMINISTRATOR</audslctrole>' if admin_only else '<allroles>T</allroles>'
    return f'''    <scriptdeployment scriptid="{dep}">
      {roles}
      <isdeployed>T</isdeployed>
      <isonline>F</isonline>
      <loglevel>AUDIT</loglevel>
      <status>RELEASED</status>
      <title>{escape(title)}</title>
    </scriptdeployment>'''


def gen_vat_scripts():
    ue_extra = '\n      <allroles>T</allroles>'
    write('customscript_idl_ue_vat', f'''
{script_header('usereventscript', 'customscript_idl_ue_vat', 'IDL VAT e-Faktur Transaction (UE)', 'idl_vat_ue_transaction.js',
               'Defaults and validates the Coretax fields, computes DPP / DPP Nilai Lain / PPN / PPnBM in Rupiah at Kurs KMK and the KMK GL difference. Replaces the PointStar e-Faktur workflows.', VAT_DIR)}
  <scriptdeployments>
{deployments('idl_ue_vat', VAT_TXN_TYPES, ue_extra)}
  </scriptdeployments>
</usereventscript>''')

    write('customscript_idl_cs_vat', f'''
{script_header('clientscript', 'customscript_idl_cs_vat', 'IDL VAT e-Faktur Transaction (CS)', 'idl_vat_cs_transaction.js',
               'Form behaviour of the Coretax fields: defaults, mandatory fields and the Generate e-Faktur XML button.', VAT_DIR)}
  <scriptdeployments>
{deployments('idl_cs_vat', VAT_TXN_TYPES)}
  </scriptdeployments>
</clientscript>''')

    write('customscript_idl_ue_branch', f'''
{script_header('usereventscript', 'customscript_idl_ue_branch', 'IDL NITKU Branch (UE)', 'idl_ue_branch.js',
               'Validates NITKU branches, keeps one default branch per customer/vendor or subsidiary and copies its NITKU to the entity or IDL Setup.', VAT_DIR)}
  <scriptdeployments>
    <scriptdeployment scriptid="customdeploy_idl_ue_branch">
      <allroles>T</allroles>
      <isdeployed>T</isdeployed>
      <loglevel>AUDIT</loglevel>
      <recordtype>{ref('customrecord_idl_branch')}</recordtype>
      <status>RELEASED</status>
    </scriptdeployment>
    <scriptdeployment scriptid="customdeploy_idl_ue_branch_s">
      <allroles>T</allroles>
      <isdeployed>T</isdeployed>
      <loglevel>AUDIT</loglevel>
      <recordtype>{ref('customrecord_idl_branch_s')}</recordtype>
      <status>RELEASED</status>
    </scriptdeployment>
  </scriptdeployments>
</usereventscript>''')

    write('customscript_idl_ue_xml_queue', f'''
{script_header('usereventscript', 'customscript_idl_ue_xml_queue', 'IDL Coretax XML Request (UE)', 'idl_vat_ue_queue.js',
               'Defaults a new Coretax XML request and starts the XML generator for it.', VAT_DIR)}
  <scriptdeployments>
    <scriptdeployment scriptid="customdeploy_idl_ue_xml_queue">
      <allroles>T</allroles>
      <isdeployed>T</isdeployed>
      <loglevel>AUDIT</loglevel>
      <recordtype>{ref('customrecord_idl_xml_queue')}</recordtype>
      <status>RELEASED</status>
    </scriptdeployment>
  </scriptdeployments>
</usereventscript>''')

    mr_deps = '\n'.join(f'''    <scriptdeployment scriptid="customdeploy_idl_mr_xml_{i}">
      <isdeployed>T</isdeployed>
      <loglevel>AUDIT</loglevel>
      <status>NOTSCHEDULED</status>
      <title>IDL Coretax XML Generator {i}</title>
    </scriptdeployment>''' for i in (1, 2, 3))
    write('customscript_idl_mr_xml', f'''
{script_header('mapreducescript', 'customscript_idl_mr_xml', 'IDL Coretax XML Generator (MR)', 'idl_vat_mr_xml.js',
               'Generates Coretax e-Faktur / Dokumen Lain XML for IDL Coretax XML Requests.', VAT_DIR)}
  <scriptcustomfields>
    <scriptcustomfield scriptid="custscript_idl_mr_xml_queue">
      <accesslevel>2</accesslevel>
      <applyformatting>F</applyformatting>
      <checkspelling>F</checkspelling>
      <defaultchecked>F</defaultchecked>
      <description>Internal ID of the IDL Coretax XML Request to process. Blank = the oldest pending request.</description>
      <displaytype>NORMAL</displaytype>
      <fieldtype>INTEGER</fieldtype>
      <isformula>F</isformula>
      <ismandatory>F</ismandatory>
      <label>Coretax XML Request</label>
      <searchlevel>2</searchlevel>
      <setting></setting>
      <storevalue>T</storevalue>
    </scriptcustomfield>
  </scriptcustomfields>
  <scriptdeployments>
{mr_deps}
  </scriptdeployments>
</mapreducescript>''')

    for sid, file, name, title, desc, admin in [
        ('customscript_idl_sl_xml', 'idl_vat_sl_xml.js', 'IDL Coretax XML (SL)', 'Coretax e-Faktur XML',
         'Creates a Coretax XML request for one transaction (form button) or for a period and shows the request status.', False),
        ('customscript_idl_sl_vat_setup', 'idl_vat_sl_setup.js', 'IDL VAT Setup Check (SL)', 'VAT (PPN) Setup Check',
         'Checks the VAT configuration and seeds the Coretax reference data: service types, Kode Transaksi 01-10, default XML searches.', True),
    ]:
        dep = sid.replace('customscript_', 'customdeploy_')
        write(sid, f'''
{script_header('suitelet', sid, name, file, desc, VAT_DIR)}
  <scriptdeployments>
{suitelet_deployment(dep, title, admin)}
  </scriptdeployments>
</suitelet>''')

    # Custom GL Lines plug-in implementation. UNVERIFIED element set: run `suitecloud project:validate`.
    write('customscript_idl_gl_kmk', f'''
<customglplugin scriptid="customscript_idl_gl_kmk">
  <description>{escape('Posts the difference between VAT at the transaction exchange rate and VAT at Kurs KMK to the KMK FX gain/loss accounts of the IDL Setup.')}</description>
  <isinactive>F</isinactive>
  <name>IDL Kurs KMK VAT Adjustment (Custom GL)</name>
  <notifyadmins>F</notifyadmins>
  <notifyowner>T</notifyowner>
  <scriptfile>[{VAT_DIR}/idl_vat_gl_kmk.js]</scriptfile>
  <status>RELEASED</status>
</customglplugin>''')


if __name__ == '__main__':
    os.makedirs(OBJ, exist_ok=True)
    for f in os.listdir(OBJ):
        if f.endswith('.xml'):
            os.remove(os.path.join(OBJ, f))
    gen_lists()
    gen_listvalues_js()
    gen_records()
    gen_subtabs()
    gen_body_fields()
    gen_column_fields()
    gen_entity_fields()
    gen_item_and_account_fields()
    gen_scripts()
    gen_vat_scripts()
    print(f'Generated {len([f for f in os.listdir(OBJ) if f.endswith(".xml")])} object files.')
