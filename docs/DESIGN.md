# IDWHT design: standard Withholding Tax SuiteApp vs. Indonesia

This project re-implements the behaviour of NetSuite's standard **Withholding Tax** SuiteApp in
SuiteScript 2.1 / SDF and changes it where Indonesian law (UU PPh as amended by UU HPP, and its
implementing regulations) requires something different.

> Rates and code lists reflect the regulations known when this was written (December 2026).
> Have your tax adviser confirm the seeded rates, Kode Objek Pajak, KAP/KJS and the Coretax XML layout
> before go-live.

## 1. What is kept from the standard SuiteApp

| Standard SuiteApp behaviour | IDWHT implementation |
|---|---|
| Withholding tax **setup per nexus/subsidiary** | `IDWHT Setup` custom record, one per subsidiary |
| **Tax types** with purchase/sales accounts | `IDWHT Tax Type`: payable account, prepaid account, sales item |
| **Tax codes** with rate, % of base, effective dates, "available on" purchases/sales | `IDWHT Tax Code` (+ KOP, KJS, method) |
| Default WHT code on **vendor/customer** | `Default WHT Code` on the entity's *Withholding Tax (PPh)* subtab |
| **Apply WH Tax** checkbox on header and lines, line code, base, rate, amount | `custbody_idwht_apply`, `custcol_idwht_apply/code/base/rate/amount` |
| WHT lines **generated on save**, regenerated on every edit | Generated lines are flagged (`WHT Generated Line`) and rebuilt each save |
| Supported transactions: bills, bill credits, checks, invoices, cash sales, credit memos; **preview on POs/SOs** | Same (orders are calculated but never posted), plus **expense reports** (see 2.11) |
| Tax point **on accrual or on payment** | Kept for WHT withheld by customers; purchases are accrual-only (see 2.1) |
| Payment tax point: WHT settled through a credit applied to the invoice | Customer payment → settlement credit memo + register rows |
| Withholding tax reports / certificates | Register Suitelet: per-period list, totals per KAP-KJS, Coretax XML/CSV, bukti potong tracking |

## 2. What is changed for Indonesia

### 2.1 Tax point (saat terutang)
PPh 21/22/23/26/4(2)/15 is due at the **earliest** of payment, *disediakan untuk dibayarkan* (accrual)
or due date. A vendor bill is an accrual, so **purchases are always on accrual**: the payment tax point
option of the standard SuiteApp is removed for purchases. The tax point date defaults to the transaction
date, may be set **earlier** (e.g. you paid before the invoice arrived) but never later, and drives the
tax period (masa pajak).
For tax withheld **by customers** (our prepaid tax), the accrual/payment choice is kept because it only
affects when we recognise the prepaid tax.

### 2.2 Tax base (DPP)
* Base = line amount **excluding VAT (PPN)**.
* `DPP (% of Gross)` supports deemed bases, e.g. **PPh 21 non-employee = 50 %** of gross (PMK 168/2023).
* Down payments: Indonesian vendors invoice down payments (PPN is also due on uang muka), so post the DP
  bill with its WHT code; on the final bill enter the DP deduction as a negative line **with the same
  WHT code**. The base nets out, so tax is never withheld twice. A negative total base is rejected.

### 2.3 Rates and methods
* Flat rates: PPh 4(2), 15, 22, 23, 26.
* **Progressive Article 17(1)(a) (UU HPP) brackets** for PPh 21: 5 % / 15 % / 25 % / 30 % / 35 % at
  60 M / 250 M / 500 M / 5 B Rupiah. Brackets can be overridden per code (JSON).
* Calculated per code on the **aggregated** base of the transaction (not per line), then allocated to lines.
* Tax groups of the standard SuiteApp are **not** offered: Indonesian law assigns one tax object per income.

### 2.4 Recipients without NPWP
Surcharge per tax type, applied when the counterparty has no valid NPWP/NIK: **PPh 21 +20 %, PPh 22
+100 %, PPh 23 +100 %** (configurable). Non-residents (PPh 26) are exempt from the surcharge.

### 2.5 Taxpayer identity
* NPWP **16 digits** (PMK 112/2022). Legacy 15-digit NPWP is converted by prefixing `0`.
* **NIK** accepted as NPWP for resident individuals, with plausibility checks.
* **NITKU** (22 digits) defaults to NPWP + `000000` (head office) and must start with the NPWP.
* Placeholder NPWP (`000000000000000`) is rejected.

### 2.6 Facilities (certificates with validity dates)
| Facility | Effect |
|---|---|
| **SKB** (exemption letter) | Tax 0, nothing posted, row still **reported** with the SKB number |
| **PP 55/2022** (MSME) | Normal code replaced by the certificate's **0.5 % final** replacement code |
| **Tax treaty** (DGT form / SKD) | Treaty rate on gross replaces 20 % PPh 26 (non-residents only) |
| **DTP** (borne by government) | Tax computed and reported, **not deducted** from the payable |

### 2.7 Gross-up (PPh ditanggung pemberi penghasilan)
`WHT Borne by Payer` grosses the base up so the vendor receives the agreed amount; the tax is booked to
the type's gross-up expense account (usually non-deductible) and to the payable account.

### 2.8 Rupiah reporting and Kurs Pajak
* Foreign-currency transactions post WHT in the transaction currency; the register also stores
  **gross, DPP and PPh in IDR at the Ministry of Finance rate (KMK)** valid on the tax point date.
* Missing KMK rate blocks the save (configurable). JPY-style "per 100" quotes are supported.
* PPh in Rupiah is rounded to whole Rupiah — **round down by default**, configurable.

### 2.9 PPh 22 collection (pemungutan)
Tax types flagged *Collection on Sales* add PPh 22 **on top of** our sales invoice and post it to the
payable account (we are the collector and issue the slip). Collection is always on accrual.

### 2.10 Register, reporting and controls
* **IDWHT Withholding Register**: one row per transaction × code with KOP, KAP/KJS, form (BPPU, BPNR,
  BP21), facility and certificate, counterparty identity snapshot, document reference, IDR amounts.
* Status flow: `Draft` (needs attention) → `Ready` → `Reported` (bukti potong number/date recorded);
  customer side: `Awaiting Bukti Potong` → `Bukti Potong Received`; `Cancelled` on void.
* **Lock**: once reported, WHT-relevant changes and deletion are blocked; corrections go through a
  credit (registered as a correction row) and a *pembetulan* in Coretax.
* Deadlines shown per period: deposit by the **15th**, unified SPT Masa by the **20th** of the following
  month (PMK 81/2024).
* **Coretax bulk XML** (BPPU / BPNR / BP21) and a full CSV export. Element names are kept in one table
  (`lib/idwht_coretax.js` → `TEMPLATES`) so they can be aligned with the current DJP template.

### 2.11 Expense reports
The standard SuiteApp does not withhold on expense reports. In Indonesia a company still owes PPh 21/23/4(2)
when an employee pays a vendor on its behalf (the company is the payer of the income), so IDWHT supports them:

* **Counterparty per line.** The header entity is the employee, who is not the income recipient. Each expense
  line has a **Vendor** column (`custcol_idwht_vendor`); its NPWP/NIK, surcharge, default code, gross-up flag
  and facility certificates are used. WHT can only be entered on a line once its Vendor is selected: the
  client script disables *Apply WHT* / *WHT Code* until then and clears them if the Vendor is removed, and the
  user event rejects a line with Apply WHT or a WHT code but no Vendor (imports, web services).
* **Tax point = expense date** of the line (the day the income was paid). There is no header tax point date.
  Kurs Pajak is looked up per expense date.
* Calculation is grouped per **code × counterparty × expense date**, one register row each; the line
  reference numbers become the document number, the expense date the document date.
* **Posting** uses expense categories, because expense report lines have no account field: each tax type
  names a WHT category (account = Utang PPh) and a gross-up category.
  * Employee withheld and paid net → line −WHT on the WHT category: Cr Utang PPh, reimbursement reduced.
  * Employee paid in full → gross-up: +gross-up on the gross-up category and −WHT on the WHT category;
    the reimbursement is unchanged.
* Code defaulting: vendor's Default WHT Code → report's Default WHT Code (only on lines with a counterparty).

## 3. Architecture

```
Client Script (idwht_cs_transaction)   defaults codes, live estimate
          │
User Event (idwht_ue_transaction)
  beforeSubmit → lib/idwht_engine  ── lib/idwht_calc (pure), lib/idwht_config (cached), lib/idwht_tin
  afterSubmit  → lib/idwht_register
User Event (idwht_ue_payment) → lib/idwht_payment ──(governance overflow)──► Map/Reduce (idwht_mr_payment)
User Event (idwht_ue_entity)  → lib/idwht_tin
Suitelets: idwht_sl_register (period workbench + Coretax export), idwht_sl_setup (checks + default data)
```

* The engine stores a JSON summary (`custbody_idwht_summary`) on each transaction. afterSubmit, the
  payment processor and the lock check all read it, so the calculation is done exactly once.
* Generated lines carry `custcol_idwht_line = T`; they are removed and rebuilt on every full save.
* Inline edits (XEDIT, approvals) do not recalculate: the summary of the last full save stands.
* Configuration is cached in `N/cache` for 5 minutes (use *Clear configuration cache* after changes).
* Custom list values are resolved by **script ID** at runtime (one SuiteQL query), never hard-coded.

## 4. Posting examples (IDR)

**Vendor bill, consulting fee 10,000,000 + PPN, PPh 23 2 %**

| Line | Account | Debit | Credit |
|---|---|---:|---:|
| Expense | Consulting fees | 10,000,000 | |
| Generated WHT line | Utang PPh 23 | | 200,000 |
| VAT (12 % × DPP nilai lain 11/12) | PPN Masukan | 1,100,000 | |
| A/P | | | 10,900,000 |

**Same bill, vendor without NPWP** → PPh 23 4 % = 400,000.

**Expense report, employee paid a trainer 1,000,000 in full, trainer without NPWP, PPh 21 non-employee
(50 % × 5 % + 20 %), gross-up** → base grossed up to 1,030,927; PPh 30,927:

| Line | Account | Debit | Credit |
|---|---|---:|---:|
| Expense | Training | 1,000,000 | |
| Generated gross-up line (category) | PPh borne by company | 30,927 | |
| Generated WHT line (category) | Utang PPh 21 | | 30,927 |
| Reimbursement (A/P employee) | | | 1,000,000 |

**Invoice, customer withholds PPh 23 (accrual)** → generated item line −200,000 on the prepaid PPh 23
item: Dr PPh 23 Dibayar Dimuka 200,000 / reduced A/R.

**Invoice, payment tax point** → the invoice is not reduced. The customer pays 10,900,000 − 200,000;
the payment creates a settlement credit memo of 200,000 (Dr prepaid PPh 23 / Cr A/R) applied to the invoice.
