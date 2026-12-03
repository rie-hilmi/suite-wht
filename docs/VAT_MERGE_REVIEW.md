# Review of the VAT (e-Faktur / Coretax) project before merging it into IDWHT

Source: `sdf_conversion_549161.zip`. It holds 130 objects and 524 File Cabinet files. Nothing in this repository has changed yet; this document is for review only.

---

## 0. Summary

| | |
|---|---|
| Deployed scripts (have a script object) | **10** of ~35 `.js` files |
| Dead / orphaned code | ~25 files, mostly the legacy NSFP + CSV e-Faktur 3.x flow |
| IDs referenced in code but **missing** from Objects | 47 (the whole NSFP / CSV-queue / Tax Invoice subsystem) |
| IDs to rename (`_ps_`, `_ps_ef_`, `_psef_`, `_psdp_` → `_idl_`) | 194, no collisions, all ≤ 40 chars |
| Non-`ps` IDs that need a decision | 10 (section 6.2) |
| Critical bugs | 9 |
| Compliance gaps (Coretax / PMK 131/2024) | 8 |

**Headline:** the live Coretax path is small: Transaction Detail UE → workflows → XML Queue → Generate XML MR. That path has several bugs that cause wrong output: wrong line mapping, a queue that gets stuck, unescaped XML, and an exchange rate that isn't Kurs KMK. Everything else is pre-Coretax legacy code that can't work in this account because its objects are missing. I recommend merging **only the live path**, fixing the critical items while we rename it, and leaving the legacy code out.

> **Data warning:** `FileCabinet/SuiteScripts/PS eFaktur/Report Folder/` holds 489 generated faktur XML/CSV files with real customer tax data. These, and the third-party training PDF under `Resources/`, will **not** be copied into the repo.

---

## 1. Critical bugs (wrong tax output or stuck processing)

| # | Where | Problem | Effect | Fix |
|---|---|---|---|---|
| C1 | `PS eFaktur - Transaction Detail (UE).js` (afterSubmit, line mapping) | The search-result → sublist mapping uses a running `lineid` counter that drifts when lines are filtered (tax/shipping/discount/ADVANCETOAPPLY). For expense reports it runs `lineid -= 1` each iteration, so it never advances. | Gross / tax / discount get written to the **wrong lines**; on expense reports everything lands on line 0. | Map on `line` (line unique key), not on a counter. |
| C2 | same | Converts foreign currency with the **transaction exchange rate**. | A faktur in a foreign currency must use **Kurs Menteri Keuangan (KMK)** (PMK on currency conversion for tax), so the DPP/PPN in IDR are wrong. | Reuse IDWHT's `customrecord_idwht_kurs` (already built). |
| C3 | `PS eFaktur - Generate XML (MR).js:24-39, 280, 396` + `MapReduce Caller.js` | The Caller submits the MR **without passing the queue ID**. The MR then picks "the first queue record found". A queue is deleted only when ≥ 1 invoice was produced. | If a queue yields 0 rows, it is never deleted and is picked up again on **every** run, so later queues are never processed. Two users queueing at once → one MR processes the other's queue. If the deployment is busy, `submit()` throws, the error is swallowed, and the queue silently waits forever. | Pass `custscript_…_queue_id` as a task parameter. Use a status field (Pending / Processing / Done / Error) instead of deletion. Retry or queue when no deployment is free. |
| C4 | `PS_EF_LIB_Generate_XML.js` (`generateXML`) | Values are written into XML **without escaping** `& < > " '`. | A customer named "PT A & B" or an address with `<` → invalid XML; **Coretax rejects the whole batch**. | Use `xml.escape` / an escape helper. |
| C5 | `PS_EF_LIB_Generate_XML.js` (`restructureData`) | Assumes rows arrive grouped per invoice; a new identifier "starts" a new invoice. | When rows interleave, earlier header and line data is overwritten and **lines are lost**. | Group with a map keyed by identifier. |
| C6 | `PS_EF_LIB_Generate_XML.js` | `let TIN` is module-level and survives between reduce calls. `summarize` also takes the TIN of the first result. | Batches containing several subsidiaries (different NPWP) export everything under **one seller TIN**. | Group batches per subsidiary TIN; produce one file per TIN. |
| C7 | `customworkflow_psef_inv_xml.xml:1010, 1040` | The condition parameter "EF ID Keterangan Tambahan2" has the value `[SCRIPT_ID_NOT_SPECIFIED]` (export of a record value with no script ID). | The deployment fails, or the mandatory check on `ID Keterangan Tambahan` for code 07/08 is wrong. | Give the `customrecord_ps_ef_ket` value a script ID and re-export, or move the rule to script. |
| C8 | Search `customsearch_ps_ef_vatout_std_2`, column `OtherTaxBase` | Uses `{custbody_transtypecode.id} != '1'` → an **internal ID**, not the code. | Wrong 11/12 DPP Nilai Lain in any other account, sandbox refresh or re-install. | Compare on the code (`SUBSTR(...,1,2)`) or move it to script. |
| C9 | `PS_EF_LIB_Generate_XML.js` (`cleanUpProcessor`) | `typeof null === 'object'` → crash on null. `format.format(value, type)` uses the wrong signature (it takes an options object). Missing `break` in the `switch`. | Random reduce failures; the date and number formatting falls through. | Rewrite (small function). |

## 2. Compliance gaps (Coretax e-Faktur, PMK 131/2024, PER-03/PJ/2022 as amended)

| # | Issue | Detail |
|---|---|---|
| K1 | **VAT not recomputed from OtherTaxBase** | `[Item] VAT` takes NetSuite's tax amount; `VATRate` is hard-coded to `12`. Coretax checks `VAT ≈ OtherTaxBase × 12%`. If the NetSuite tax code is 11% on the full price, the results match only by luck of rounding. Luxury goods (PPnBM, full 12% on TaxBase) are not supported at all: the 11/12 factor applies to everything except internal ID 1. |
| K2 | **Price rounded to 0 decimals** | `ROUND(price, 0)` while Qty is not rounded → `Price × Qty − Discount ≠ TaxBase` → Coretax validation errors on fractional unit prices. Coretax accepts 2 decimals. |
| K3 | **Legacy NIK format** | Buyers with a NIK get `BuyerTin = 000000000000000` (15 zeros) and `BuyerName = NIK#NAMA#…`. That is the e-Faktur 3.x convention. Coretax uses 16-digit TINs, `BuyerDocument = National ID`, the NIK in `BuyerDocumentNumber`, and `BuyerIDTKU = NIK + 000000`. |
| K4 | TIN cleaning | `REGEXP_REPLACE(..., '[-,.,a-z,A-Z]')` leaves spaces and slashes. The seller TIN (`subsidiary.taxidnum`) is not cleaned at all. Should be `REGEXP_REPLACE(x,'[^0-9]','')` and a 16-digit check. |
| K5 | WAPU threshold | Hard-coded in a workflow field (Rp 10,000,000) and compared to `Total` **in transaction currency**. It should be in the Setup record and compared in IDR at Kurs KMK. |
| K6 | Returns follow the returned document. Credit memo of a **faktur keluaran**: not reported (Retur Faktur Pajak Keluaran is no longer valid after January 2026; the buyer records it). Credit memo of a **Dokumen Lain Keluaran** → RDK. Bill credit of a **Dokumen Lain Masukan** → RDM; any other bill credit → **Retur Faktur Pajak Masukan (RPM)**, required when the returned bill has the vendor's faktur number (it becomes `InvoiceNumber`). VAT of every return is still valued at Kurs KMK and adjusted in the GL. |
| K7 | Down payment invoices | A DP invoice reports the **SO's lines** (`custbody_ps_ef_so.*`) with full gross. Under Coretax, the uang muka faktur must carry only the DP amount, and the final invoice must deduct earlier DPs. Please confirm this is handled by `custcol_ps_ef_gross` on the DP invoice. |
| K8 | `CustomDoc` = DP code, `CustomDocMonthYear` = `' '` | For code 07/08 these fields should hold the supporting document number and period (e.g. PIB/PEB/SKB). A blank space may fail XSD validation. |

## 3. Important (non-critical) bugs

- **Transaction Detail UE:**
  - Loads and **re-saves the whole record in afterSubmit**: it doubles governance and re-fires every UE and workflow (including IDWHT's). Move the work to `beforeSubmit` on `newRecord`.
  - `catch` swallows every error, so the record saves with stale tax columns.
  - `Math.round(x, 0)`: the second argument is ignored.
  - `disc_header / subtotal` divides by zero when the subtotal is 0.
  - The "discount before/after tax" logic is inverted.
  - The tax-difference adjustment only runs when `|diff| ≤ 1` and can land on a discount line.
  - `fgSearch.run().each` has no `return true`, so it only reads the first result.
  - `decimal_digit = 0` is hard-coded.
  - It uses `tax1amt` / `taxrate1`, so it is **not SuiteTax-compatible**.
- **Generate XML MR:**
  - The `docnum_from/to` formula interpolates user text straight into SQL: a `'` breaks the search. It also compares strings, so `INV10 < INV9`.
  - Footer sums use `parseFloat` without rounding, which adds float noise.
  - `XMLTree` pretty-printer relies on a fragile regex (`i < 38` hack). Drop it: Coretax doesn't need pretty XML.
  - The email author comes from config with no fallback: if it's blank, `email.send` fails after the files were made, and the queue is not deleted (see C3).
- **Utils / Utils_XML:**
  - `isOneWorld` writes the undeclared `counter` (implicit global).
  - `isEmpty(0) === true`.
  - `getConfiguration` crashes when no config record exists or a select field is blank (`kk[0].value`).
  - `getTopLevelSegment` uses recursive `record.load` (governance).
  - `getXMLQueueTransactionType` reads `[0]` of an empty result.
- **Configuration Suitelets (both):**
  - They crash when no config record exists. The install script defines `createDefaultConfigRecord()` but **never calls it**.
  - On POST they call `redirect` and then `writePage` (the error is swallowed).
  - Every field is mandatory, checkboxes included.
  - There is no role check. Two Suitelets edit the same record.
- **Default Branch UE:**
  - `anyof ''` when the entity is blank throws.
  - `config.load(COMPANY_INFORMATION)` is the fallback for *any* load error, so it can overwrite company info.
  - Its updates on sibling records re-trigger the UE.
- **Purchase Tax Definition UE:** compares the service type by **display text** (`'Dokumen Masukan'`), so it breaks on rename or translation.
- **Installation script:**
  - Has a copy-pasted `TIMEOFFMANAGEMENT` prerequisite (unused, but wrong).
  - Its errors are swallowed.
- **Version annotations:**
  - `PS_EF_LIB_Constants.js`, `PS_EF_LIB_Utils.js`, `Utils_XML`, `Constants_XML` and the eFaktur Configuration Suitelet are `@NApiVersion 2.0`, yet some use `let`, arrow functions, template literals and spread.
  - That code only works when a 2.1 entry script loads it, and fails under 2.0.

## 4. Dead code / duplicates (proposed: do not merge)

These have no script object, and most reference objects that are not in the export. They belong to the **pre-Coretax e-Faktur 3.x flow**: NSFP number ranges, CSV import, and the `customtransaction_ps_ef_taxinvoice` tax-invoice transaction.

- **NSFP flow:** `PS_EF_LIB_NSFP.js`, `Generate Numbers (SS)`, `Generate NSFP POST (SS)`, `Assign NSFP (MR)`, `Create Record (MR)`, `Validate Tax Invoice Number (UE)`, `Single Doc Invoker (UE)`, `PS eFaktur Invoice - Assign Number.js` (×2, root + `src/`).
- **CSV flow:** `Generate CSV (MR)`, `Bulk Exporter (SS)`, `Bulk Exporter (CS)`, `ps_cs_bulk_export.js`, `CS Bill`, `Department Top Level`.
- **Duplicates / other:** `PS eFaktur - Generate XML (MR) copy 4.js` (an older copy), the `ps_ef_wfa_*` scripts except `get_efconfig`, `src/PS eFaktur - Configuration.js` (2.0 duplicate of the Coretax one).
- The NSFP lib also has real bugs (race condition on the "next available" number, `status.available` undefined → orphaned numbers, `trandate` overwritten). They don't matter if the module is retired: under Coretax, **DJP assigns the faktur number**.

> **Your call:** if any client still needs the CSV/NSFP flow (e.g. not migrated to Coretax), say so and I'll port it with fixes. Otherwise it stays out.

## 5. Overlaps with IDWHT (consolidate instead of duplicating)

| VAT project | IDWHT already has | Proposal |
|---|---|---|
| `custentity_ef_vatregnumber`, `custentity_psef_nik`, `custentity_psef_use_nik`, `custentity_psef_buyer_doc`, `custentity_psef_countryref` | `custentity_idwht_tin`, `custentity_idwht_idtype`, `custentity_idwht_country` | One shared identity set: `custentity_idl_tin`, `_idtype`, `_country`, used by both VAT and WHT. |
| `customrecord_psef_branch` / `_branch_s` + `custentity_psef_default_nitku` | `custentity_idwht_nitku` | One NITKU branch record per entity/subsidiary. It also covers the pending WHT item "NITKU per branch". |
| Exchange rate in Transaction Detail UE | `customrecord_idwht_kurs` (Kurs KMK) | VAT uses the same Kurs table. |
| `customrecord_psef_config` + 2 Suitelets | `customrecord_idwht_setup` | One setup record per subsidiary, with a VAT section. |
| Hand-exported object XML | `tools/generate_objects.py` + tests | Generate the renamed objects the same way, keep the workflows and searches as XML. |

Consolidation changes field IDs **beyond** a plain `_ps → _idl` rename. If you only want the rename now, I'll keep both sets and consolidate later.

## 6. Rename plan

### 6.1 Mechanical (194 IDs)
`_ps_ef_`, `_psef_`, `_psdp_`, `_ps_` → `_idl_`. For example:

- `custbody_ps_ef_type` → `custbody_idl_type`
- `custbody_psef_branch` → `custbody_idl_branch`
- `customrecord_ps_ef_service_type` → `customrecord_idl_service_type`
- `customscript_psef_generate_xml` → `customscript_idl_generate_xml`
- `customtransaction_psef_xml_queue` → `customtransaction_idl_xml_queue`

Checked: no two IDs collapse to the same name, and none exceed 40 characters. Script **files** move to `src/FileCabinet/SuiteScripts/id_l10n/vat/` with `idl_` file names. Labels "PS"/"EF" are renamed to "IDL" / "e-Faktur".

**Saved searches are a catch:** the 8 searches store their definition as a NetSuite-generated encoded blob ("must be system-generated, do not edit"). I decoded them, and the field IDs are inside. I can rewrite the blob, but SDF only guarantees blobs that NetSuite generated. Options:
- **(a)** Rewrite the blobs and validate with `suitecloud project:validate` and a sandbox deploy.
- **(b)** Replace the searches with script-built searches / SuiteQL. This is my preference: they become reviewable, testable, and they fix C8/K1–K4 in code.

### 6.2 Non-`ps` IDs. Proposed names, please confirm:

| Current | Proposed |
|---|---|
| `custbody_transtypecode` | `custbody_idl_trx_code` |
| `custbody_transtype` | `custbody_idl_trx_type` |
| `custentity_transtypecode` | `custentity_idl_trx_code` |
| `customrecord_transtypecode_list` | `customrecord_idl_trx_code` |
| `custbody_additionaldescid` | `custbody_idl_addinfo` |
| `custbody_dp` / `customrecord_dplist` | `custbody_idl_dp` / `customrecord_idl_dp` |
| `custbody_sefas_inv_required_efaktur` | `custbody_idl_require_coretax` |
| `custentity_ef_vatregnumber` | merged into `custentity_idl_tin` (section 5) |
| `custtab_28_3956802_208` | `custtab_idl_efaktur` |

**Data migration:** renaming IDs in an account where this is already deployed creates **new, empty fields**. A one-off Map/Reduce would be needed to copy values from the old fields. Is the target a fresh account, or one already running the PS version?

## 7. Also missing for a deployable merge

- `manifest.xml` and `deploy.xml` (the export has neither). The merged project will reuse IDWHT's.
- The two transaction forms that failed to export (`status.xml` warnings, NetSuite tickets) aren't in the zip. The custom form must be re-exported, or the fields set to show on standard forms.
- `custcollection_dl_translations` was skipped (locked).

## 8. Proposed merge order (after you approve)

1. Import only the live path (section 0); exclude section 4 and the Report Folder.
2. Rename (6.1 + your answers to 6.2).
3. Fix C1–C9 and section 3 in the same pass; move the libraries to 2.1 and merge the two constants/utils libraries.
4. Compliance K1–K5 (K6–K8 need your confirmation of current behaviour).
5. Consolidate with IDWHT (section 5): optional, can be a second step.
6. Add unit tests for the XML builder (escaping, grouping, TIN per batch, rounding) and the line mapping, using the same AMD loader as the IDWHT tests.

## 9. Decisions needed from you

1. Drop the legacy NSFP/CSV flow (section 4)? **Recommended: yes.**
2. Saved searches: rewrite the blobs (a) or move them to script / SuiteQL (b)? **Recommended: b.**
3. Consolidate identity / branch / Kurs / setup with IDWHT now, or rename only? **Recommended: now**, it avoids a second migration.
4. Names in 6.2: OK, or different?
5. Fresh account or upgrade of an existing PS install (data migration needed)?
6. K6–K8: confirm how retur, DP invoices and code 07/08 documents work today.

---

## 10. Decisions (round 1)

| # | Decision |
|---|---|
| D1 | Legacy NSFP/CSV flow is dropped. |
| D2 | **Kurs KMK on the transaction body** (`custbody_idl_kmk_rate`, defaulted from the Kurs table by tax point date). A **Custom GL Lines plug-in** (SuiteScript 2.1, `@NScriptType CustomGLPlugin`, SDF object `customglplugin`, feature `CUSTOMGLLINES`, 30 s time limit) posts the VAT difference between the transaction rate and KMK to a configurable FX gain/loss account. Example: USD 100 at rate 15,000, KMK 14,000 → standard lines are Dr A/R 1,665,000, Cr Sales 1,500,000, Cr VAT 165,000; custom lines add Dr VAT 11,000, Cr FX gain/loss 11,000. <br>**FX gain/loss account is configurable** in the Setup record (per subsidiary):<br>- `custrecord_idl_set_kmk_gain_acct`: account for gains (VAT at KMK < VAT at the transaction rate on sales).<br>- `custrecord_idl_set_kmk_loss_acct`: account for losses (optional; blank = use the gain account).<br>- Both are account selects, filtered to Income / Other Income / Expense / Other Expense.<br>- Department, class and location are copied from the transaction.<br>- If KMK ≠ the transaction rate and no account is set, the plug-in adds no lines, and a user event blocks the save with a clear message. Unbalanced VAT never posts silently. |
| D3 | VAT category comes from a **mapping record per NetSuite tax code** (category, nominal XML rate, DPP factor, PPnBM rate). Nothing is hard-coded in formulas. |
| D4 | The XML stays **driven by saved-search column labels**, so it is configurable without code. The tax math moves out of search formulas into computed line fields. Default searches are created by an SDF installation script instead of hand-edited blobs (the blob hash is not reproducible). |
| D5 | Target is a **fresh account**, so no data migration is needed. |
| D6 | `isOneWorld()` becomes `runtime.isFeatureInEffect({ feature: 'SUBSIDIARIES' })`: 0 units, no search. |
| D7 | **Subsidiaries with USD (or any non-IDR) base currency.** VAT is always reported and paid in IDR, so its correct value in the books is the **IDR VAT at KMK, converted to base currency at NetSuite's IDR rate on the transaction date**. One formula covers every case:<br>`VAT_base_correct = VAT_txn × KMK(txn ccy → IDR) × Rate(IDR → base, trandate)`<br>`custom line = VAT_base_posted − VAT_base_correct`, posted to the configured FX gain/loss accounts and rounded to the base currency's decimals.<br>- IDR base: the last factor is 1, which is the D2 example.<br>- IDR invoice in a USD book: KMK = 1, so there's no difference and no custom line.<br>- Worked example, USD book: USD 100 invoice, VAT USD 11.00, KMK 14,000, NetSuite rate 15,000 IDR/USD → faktur DPP IDR 1,400,000 and VAT IDR 154,000; correct VAT USD 10.27 → custom lines Dr VAT 0.73 / Cr FX gain 0.73.<br>- A user event computes and **stores on the body** the KMK rate, the IDR→base rate (N/currency) and the VAT in IDR. The plug-in only reads body fields, which keeps it inside its 30 s limit and leaves an audit trail.<br>- The XML always uses these IDR fields and never base-currency amounts.<br>- **Open:** in USD books the VAT payable/receivable is an IDR debt carried in USD. It needs a month-end remeasurement (a Map/Reduce that revalues the IDR balance and posts a journal entry), because NetSuite's currency revaluation covers open AR/AP and bank accounts, not a VAT GL account. Proposed for phase 2.<br>- **IDWHT bug found:** when "Require Kurs" is off, `idwht_engine.js` `kursFor()` falls back to `exchangerate` (transaction → *base*), which is wrong whenever the base isn't IDR (a USD invoice in a USD book would report Rp = USD). The fallback must be allowed only when the base currency is IDR. |

## 11. Implementation (round 2)

The VAT module is merged as `SuiteScripts/id_vat` (scripts) plus objects generated by `tools/generate_objects.py`.
The PointStar scripts, workflows and searches are **not** copied: every bug above is fixed by replacing the code that
had it. Shared objects (setup, Kurs Pajak, tax identity, NITKU branches) now use `_idl` IDs and serve both VAT and WHT.

| Script | Replaces |
|---|---|
| `idl_vat_ue_transaction.js` + `lib/idl_vat_engine.js` | Transaction Detail UE and the e-Faktur workflows (defaults, mandatory fields, Kode Transaksi by WAPU threshold, returned invoice from Created From) |
| `idl_vat_cs_transaction.js` | Workflow field behaviour on the form, the XML button |
| `lib/idl_vat_calc.js` | Search formulas for price / discount / DPP / DPP Nilai Lain / VAT / PPnBM |
| `lib/idl_vat_xml.js` + `idl_vat_mr_xml.js` | `PS_EF_LIB_Generate_XML.js`, Generate XML MR, MapReduce Caller |
| `idl_vat_ue_queue.js`, `idl_vat_sl_xml.js` | Queue custom transaction and its Suitelets |
| `idl_ue_branch.js` | Default Branch UE |
| `idl_vat_sl_setup.js` + `lib/idl_vat_seed.js` | Config Suitelets; creates Kode Transaksi 01-10, the XML searches and service types |
| `idl_vat_gl_kmk.js` | (new) Custom GL Lines plug-in for the Kurs KMK difference |

### How each finding is fixed

| # | Fix |
|---|---|
| C1 | Line values are computed in `beforeSubmit` from the record's own lines (index by sublist + line), no search-to-line mapping. |
| C2 | Kurs KMK from IDL Kurs Pajak by tax invoice date; the save is blocked when it is missing for a foreign-currency VAT transaction. |
| C3 | The request ID is passed to the MR; without one it takes the oldest **Pending** request. A request stuck in Processing no longer blocks others; when every deployment is busy the request stays Pending and the running MR starts the next one in `summarize`. Three MR deployments. |
| C4 | `escapeXml()` escapes `& < > " '` and strips characters XML 1.0 forbids. |
| C5 | Rows are grouped by document key (transaction ID or a configured key column), not by row order. |
| C6 | Seller TIN comes from the IDL Setup of the request's subsidiary; no module-level state. |
| C7, C8 | Workflows and instance-specific IDs removed; the 11/12 factor comes from the VAT Code Mapping category. |
| C9 | Rewritten (no `typeof null` / wrong `format.format` call). |
| C10 | The service type's node sequence is written in full (empty nodes as `<Node/>`), and columns outside the sequence or starting with `_` are never written. |
| K1 | VAT = DPP Nilai Lain × VATRate per line from the mapping; a NetSuite tax amount that does not match is reported in *VAT Messages*. |
| K2 | Price, discount and DPP with 2 decimals; `Price × Qty − Discount = TaxBase` holds per line. |
| K3 | Coretax identity: 16-digit TIN, `BuyerDocument` from the ID type, document number for non-TIN buyers, IDTKU from the branch or TIN + 000000. Values are snapshotted on the transaction (`custbody_idl_x_*`). |
| K4 | All TINs are digits-only and validated (16 / 22 digits; NITKU must start with the owner's NPWP). |
| K5 | WAPU threshold in the IDL Setup (default 10,000,000), compared with DPP + VAT + PPnBM **in Rupiah**. |
| K6 | **Retur Pajak Keluaran is no longer valid** (only up to January 2026, per your confirmation): credit memos are never flagged for Coretax reporting and have no service type; RDK was removed. Their VAT is still valued at Kurs KMK and adjusted in the GL. Bill credit → RDM; the returned bill defaults from Created From and its faktur number is in `custbody_idl_x_ref_no`. |
| K7 | Down payment invoice: its own lines. Settlement invoice: the negative down-payment line is spread over the other lines as a discount, so the DPP is reduced (otherwise the settlement faktur would carry the full amount). **Confirmed by you.** The DP amounts are shown on the body. |
| K8 | `CustomDoc` / `CustomDocMonthYear` come from *Supporting Document Number / Period*; Kode Transaksi records can make them mandatory. |
| D7 / IDWHT | `kursFor()` falls back to the exchange rate only when the subsidiary's base currency is IDR. |

Also fixed in round 2: the Kurs KMK adjustment picked the VAT account by debit/credit side, so a credit memo would
have adjusted the input VAT account and a bill credit the output VAT account. It now follows output / input VAT.

### Deviations from the earlier plan

* **Default searches, service types and Kode Transaksi** are created by the *VAT Setup Check* Suitelet
  (*Create Reference Data*, idempotent), not by an SDF installation script: SDF custom-record instance XML and
  saved-search blobs could not be verified. Same approach as the IDWHT setup Suitelet.
* **Saved search and transaction types on the service type** are text fields (search script ID, record types)
  instead of selects, because the generic record type IDs for those selects could not be verified.
* The **KMK gain / loss account** selects are not filtered by account type in SDF; the setup check lists them.
* XML request **customer and vendor** filters are one *Customer / Vendor* field.

### Verify in the account before go-live

1. `suitecloud project:validate` - in particular the `customglplugin` object (element names unverified) and the
   new feature dependency `CUSTOMGLLINES`.
2. Custom GL plug-in: that custom-line amounts are in the **base currency** (the plug-in assumes so) and the 2.x
   line API (the plug-in supports both setter methods and properties).
3. Legacy tax: line tax is read from `tax1amt` and the tax code from `taxcode`. SuiteTax is not supported.
4. XML layouts: DK, DM, RDK, RDM and RPM are built from the DJP import templates you sent (checked tag by tag);
   FK follows the files of the previous solution. In RDK / RDM both `DocumentType` and `TransactionDocument` are
   filled with the Jenis Dokumen code, and RPM `Quantity` (original faktur quantity) is the returned quantity and
   `ReturnOtherTaxBaseCheck` is `false`: please confirm.
5. Default Kode Transaksi: customer → VAT code mapping → WAPU (03 above the threshold) → **04** (DPP Nilai Lain)
   or **01** for luxury goods. Please confirm this matches your tax adviser's reading of PER-1/PJ/2025.

## 12. Decisions (round 3)

* **Default Kode Transaksi** (customer → mapping → WAPU 03 → 04, or 01 for luxury goods): confirmed.
* **Month-end revaluation** of the IDR VAT balance in non-IDR books: phase 2.
* **Bendaharawan / WAPU accounting** (VAT reported but not collected): set aside.
* **WHT forms BPSP, BPCY, DDBU:** out of scope.
* **KOP import list** (`setup-data/kode_objek_pajak_import_template.csv`): codes and descriptions confirmed by the
  user; 28-499-XX (placeholder) excluded.
* **Compliance K1–K8:** all implemented (section 11); nothing left to prioritise.
* Still open: DJP reference lists (units, goods codes, Keterangan Tambahan, Jenis Transaksi / Dokumen) and the
  RDK / RDM `DocumentType` code; RPM keeps item rows because the DJP template requires them.
