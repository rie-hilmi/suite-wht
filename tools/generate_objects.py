#!/usr/bin/env python3
"""
Generates the SDF Object XML files for the IDWHT project from a single declarative definition.

Usage:  python3 tools/generate_objects.py
Output: src/Objects/*.xml and src/FileCabinet/SuiteScripts/id_wht/lib/idwht_listvalues.js

Keep this file as the source of truth: edit definitions here, re-run, commit the generated output.
"""
import os
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBJ = os.path.join(ROOT, 'src', 'Objects')
LIB = os.path.join(ROOT, 'src', 'FileCabinet', 'SuiteScripts', 'id_wht', 'lib')
SCRIPT_DIR = '/SuiteScripts/id_wht'

# Generic record type IDs used by <selectrecordtype>.
ACCOUNT, ITEM, SUBSIDIARY, CURRENCY, TRANSACTION, ENTITY = '-112', '-10', '-117', '-122', '-30', '-9'
VENDOR = '-3'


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
    ('customlist_idwht_rounding', 'IDWHT Rounding', [
        ('val_idwht_round_none', 'No Rounding'),
        ('val_idwht_round_up', 'Round-Up'),
        ('val_idwht_round_down', 'Round-Down'),
        ('val_idwht_round_halfup', 'Round-Off'),
    ]),
    ('customlist_idwht_facility', 'IDWHT Tax Facility', [
        ('val_idwht_fac_none', 'None'),
        ('val_idwht_fac_skb', 'SKB - Exemption Letter'),
        ('val_idwht_fac_pp55', 'PP 55/2022 - MSME Final 0.5%'),
        ('val_idwht_fac_treaty', 'Tax Treaty (SKD / DGT Form)'),
        ('val_idwht_fac_dtp', 'DTP - Borne by Government'),
    ]),
    ('customlist_idwht_idtype', 'IDWHT Tax ID Type', [
        ('val_idwht_id_npwp', 'NPWP (16 digits)'),
        ('val_idwht_id_nik', 'NIK (resident individual)'),
        ('val_idwht_id_foreign', 'Foreign TIN (non-resident)'),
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
    ('customlist_idwht_doctype', 'IDWHT Reference Document Type', [
        ('val_idwht_doc_invoice', 'Commercial Invoice'),
        ('val_idwht_doc_faktur', 'Tax Invoice (Faktur Pajak)'),
        ('val_idwht_doc_contract', 'Contract / Agreement'),
        ('val_idwht_doc_payment', 'Proof of Payment'),
        ('val_idwht_doc_other', 'Other'),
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
  <description>Indonesia Withholding Tax (IDWHT). Do not rename values: scripts resolve them by script ID.</description>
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
    ('customrecord_idwht_setup', 'IDWHT Setup', 'One record per subsidiary: enables Indonesian withholding tax and holds the withholder (pemotong) identity.', [
        F('custrecord_idwht_set_subsidiary', 'Subsidiary', 'SELECT', SUBSIDIARY, mandatory=True),
        F('custrecord_idwht_set_enabled', 'Enable Withholding Tax', 'CHECKBOX', default_checked=True),
        F('custrecord_idwht_set_purch_tp', 'Tax Point for Purchases', 'SELECT', L('customlist_idwht_taxpoint'),
          help_text='Accrual (default): WHT is posted on the bill. Payment: the bill only calculates the WHT; it is posted when the bill is paid (bill payment creates a WHT settlement bill credit applied to the bill) and the payment date is the tax point. Cash purchases and expense reports are always on accrual (payment and accrual coincide).'),
        F('custrecord_idwht_set_sales_tp', 'Tax Point for Withholding by Customers', 'SELECT', L('customlist_idwht_taxpoint'),
          help_text='When to recognise PPh withheld by customers (prepaid tax): on the invoice (accrual) or on the customer payment.'),
        F('custrecord_idwht_set_rounding', 'WHT Rounding Method', 'SELECT', L('customlist_idwht_rounding'),
          help_text='Rounding of the withholding tax amount: No Rounding, Round-Up (2.3 and 2.7 become 3), Round-Down or Round-Off (half up). Blank = Round-Up.'),
        F('custrecord_idwht_set_round_prec', 'WHT Rounding Precision', 'FLOAT',
          help_text='Step the WHT amount is rounded to: 1 = whole Rupiah, 10 = tens, 0.01 = cents. Example with Round-Up: precision 10 turns 111.12 into 120; precision 0.01 turns 111.123 into 111.13. Blank = 1.'),
        F('custrecord_idwht_set_req_kurs', 'Require Kurs Pajak for Foreign Currency', 'CHECKBOX', default_checked=True,
          help_text='Block saving foreign-currency transactions with WHT when no Ministry of Finance rate (KMK) covers the tax point date.'),
        F('custrecord_idwht_set_lock', 'Lock Reported Transactions', 'CHECKBOX', default_checked=True,
          help_text='Prevent WHT-relevant changes or deletion once the withholding slip has been reported. Corrections must be made through a credit and a pembetulan in Coretax.'),
        F('custrecord_idwht_set_npwp', 'Withholder NPWP (16 digits)', 'TEXT', maxlength=16),
        F('custrecord_idwht_set_nitku', 'Withholder NITKU (22 digits)', 'TEXT', maxlength=22),
        F('custrecord_idwht_set_signer', 'Signer (Penandatangan) NIK/NPWP', 'TEXT', maxlength=16),
        F('custrecord_idwht_set_taxcode', 'Tax Code Internal ID for WHT Lines', 'INTEGER',
          help_text='Internal ID of a non-taxable VAT code (e.g. a zero/out-of-scope code) applied to the generated WHT lines. Leave blank when using SuiteTax.'),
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
    ('customrecord_idwht_kurs', 'IDWHT Kurs Pajak', 'Ministry of Finance exchange rates (Keputusan Menteri Keuangan) used to report WHT in Rupiah.', [
        F('custrecord_idwht_kurs_currency', 'Currency', 'SELECT', CURRENCY, mandatory=True),
        F('custrecord_idwht_kurs_rate', 'Rate (IDR)', 'FLOAT', mandatory=True),
        F('custrecord_idwht_kurs_units', 'Per Units', 'INTEGER', help_text='Units of foreign currency the rate is quoted for (e.g. JPY is quoted per 100). Blank = 1.'),
        F('custrecord_idwht_kurs_from', 'Valid From', 'DATE', mandatory=True),
        F('custrecord_idwht_kurs_to', 'Valid Until', 'DATE', mandatory=True),
        F('custrecord_idwht_kurs_kmk', 'KMK Number', 'TEXT'),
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
        F('custrecord_idwht_reg_idtype', 'Counterparty ID Type', 'SELECT', L('customlist_idwht_idtype'), display='INLINE', showinlist=False),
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


def gen_body_fields():
    for f, applies in BODY_FIELDS:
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
  <subtab>{ref('custtab_idwht_txn')}</subtab>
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


def gen_column_fields():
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


ENTITY_FIELDS = [
    F('custentity_idwht_idtype', 'Tax ID Type', 'SELECT', L('customlist_idwht_idtype')),
    F('custentity_idwht_tin', 'NPWP / NIK / Foreign TIN', 'TEXT', maxlength=50,
      help_text='16-digit NPWP or NIK for residents (legacy 15-digit NPWP is converted automatically); TIN of the country of residence for non-residents.'),
    F('custentity_idwht_nitku', 'NITKU', 'TEXT', maxlength=22,
      help_text='22-digit place-of-business ID. Defaults to NPWP + 000000 (head office).'),
    F('custentity_idwht_country', 'Country of Residence (ISO)', 'TEXT', maxlength=2,
      help_text='Required for non-residents (PPh 26).'),
    F('custentity_idwht_code', 'Default WHT Code', 'SELECT', CODE_REF),
    F('custentity_idwht_grossup', 'WHT Borne by Us (Gross-Up)', 'CHECKBOX'),
]


def gen_entity_fields():
    for f in ENTITY_FIELDS:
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
  <subtab>{ref('custtab_idwht_ent')}</subtab>
</entitycustomfield>''')


def gen_item_and_account_fields():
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


def script_header(tag, sid, name, file, desc):
    return f'''<{tag} scriptid="{sid}">
  <description>{escape(desc)}</description>
  <isinactive>F</isinactive>
  <name>{escape(name)}</name>
  <notifyadmins>F</notifyadmins>
  <notifyowner>T</notifyowner>
  <scriptfile>[{SCRIPT_DIR}/{file}]</scriptfile>'''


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
    print(f'Generated {len([f for f in os.listdir(OBJ) if f.endswith(".xml")])} object files.')
