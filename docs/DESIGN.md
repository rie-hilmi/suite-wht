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
| Withholding tax **setup per nexus/subsidiary** | `IDL Setup` custom record (shared with VAT), one per subsidiary |
| **Tax types** with purchase/sales accounts | `IDWHT Tax Type`: payable account, prepaid account, sales item |
| **Tax codes** with rate, % of base, effective dates, "available on" purchases/sales | `IDWHT Tax Code` (+ Kode Objek Pajak, KJS, method) |
| Default WHT code on **vendor/customer** | `Default WHT Code` on the entity's *Withholding Tax (PPh)* subtab |
| Line code, base, rate, amount | **Changed** (see 2.12): no Apply checkboxes; `custcol_idwht_type` → `custcol_idwht_code` → `custcol_idwht_rate` (overridable), `custcol_idwht_base/amount` |
| WHT lines **generated on save**, regenerated on every edit | Generated lines are flagged (`WHT Generated Line`) and rebuilt each save |
| Supported transactions: bills, bill credits, checks, invoices, cash sales, credit memos; **preview on POs/SOs** | Same (orders are calculated but never posted), plus **expense reports** (see 2.11) |
| Tax point **on accrual or on payment** | Kept, per subsidiary, separately for purchases and for WHT withheld by customers (see 2.1) |
| Payment tax point: WHT settled through a credit applied to the bill / invoice | Bill payment → settlement bill credit (gross-up: journal); customer payment → settlement credit memo; register rows with the payment date |
| Withholding tax reports / certificates | Register Suitelet: per-period list, totals per KAP-KJS, Coretax XML/CSV, bukti potong tracking |

## 2. What is changed for Indonesia

### 2.1 Tax point (saat terutang)
PPh 21/22/23/26/4(2)/15 is due at the **earliest** of payment, *disediakan untuk dibayarkan* (accrual)
or due date. Both options of the standard SuiteApp are offered, chosen per subsidiary in IDL Setup:

* **Tax Point for Purchases = Accrual** (default): WHT is posted on the bill. The tax point date defaults
  to the transaction date, may be set **earlier** (e.g. you paid before the invoice arrived) but never
  later, and drives the tax period (masa pajak).
* **Tax Point for Purchases = Payment**: for companies whose income becomes payable only at payment (e.g.
  bills recorded on receipt but payable on approval / settlement). The bill calculates the WHT and stores
  it, without posting. The **bill payment** posts the paid proportion through a WHT settlement bill credit
  (Dr A/P / Cr Utang PPh) applied to the bill — or, for gross-up, a journal (Dr gross-up expense / Cr Utang
  PPh) — and creates the register rows with the **payment date as tax point**. Checks and expense reports
  stay on accrual (payment and accrual coincide). Bill credits on a payment-basis bill calculate but do
  not post. Once a payment has settled WHT, the bill's WHT can no longer be changed (reverse the payment
  first). Confirm with your tax adviser that payment basis fits the client's facts: the tax is due at the
  earlier of the two events.
* **Tax Point for Withholding by Customers**: the same choice for our prepaid tax (invoice vs customer
  payment).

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
* WHT rounding is configured per subsidiary: **method** No Rounding / Round-Up / Round-Down / Round-Off
  (half up) and **precision** (rounding step: 1 = whole Rupiah, 10 = tens, 0.01 = cents). Default
  **Round-Up to 1** (2.3 → 3 and 2.7 → 3). Examples: precision 10, Round-Up: 111.12 → 120, Round-Down →
  110; precision 0.01: Round-Up 111.123 → 111.13, Round-Down → 111.12, Round-Off 111.123 → 111.12 and
  111.125 → 111.13. The tax is computed on the exact (unrounded) DPP, so ledgers keeping IDR with 2
  decimals are exact. On IDR transactions the rounded amount is posted (fitted to the currency's decimals
  with the same method if the precision is finer); on foreign-currency transactions the configured
  rounding applies to the Rupiah amount reported, the posted amount is rounded to the currency's decimals.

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
  client script disables *WHT Tax Type* / *WHT Tax Code* / *WHT Rate* until then and clears them if the Vendor
  is removed, and the user event rejects a line with WHT but no Vendor (imports, web services).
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

### 2.12 Line entry: Tax Type → Tax Code → Rate (changed from the standard SuiteApp)
The standard SuiteApp uses an *Apply WH Tax* checkbox on the header and on each line, a header-level code,
and the rate always follows the code. IDWHT changes this:

* No Apply checkboxes and no header-level code: WHT is **always by line**, and a line is subject to WHT
  exactly when it has a **WHT Tax Code**.
* The user selects the **WHT Tax Type** first (e.g. PPh 23, PPh 4(2)); the **WHT Tax Code** list is
  filtered by that type. Selecting a code directly also fills the type.
* The **WHT Rate** is sourced from the code as a **default** and can be overridden on the line. It is the
  nominal rate on the DPP: the DPP percentage and the no-NPWP surcharge still apply on top. Selecting a
  different code resets the rate to that code's default. Progressive codes (PPh 21, Article 17) ignore it.
  Lines of the same code with different rates are calculated and registered separately. A PP 55 or treaty
  certificate replaces an overridden rate (a message says so).
* Defaults on the form: item / expense account Default WHT Code, else the counterparty's Default WHT Code.

### 2.13 Kode Objek Pajak
`IDWHT Kode Objek Pajak` (`customrecord_idwht_kop`) is the list of tax objects as published in Coretax
(name = KOP code, description, article, form). Each `IDWHT Tax Code` is tagged with one KOP
(`custrecord_idwht_code_kopref`); the KOP code is copied onto every register row and into the Coretax
export, and a code without KOP leaves its register rows in *Draft*.

## 3. Architecture

```
Client Script (idwht_cs_transaction)   defaults codes, live estimate
          │
User Event (idwht_ue_transaction)
  beforeSubmit → lib/idwht_engine  ── lib/idwht_calc (pure), lib/idwht_config (cached), lib/idwht_tin
  afterSubmit  → lib/idwht_register
User Event (idwht_ue_payment, bill + customer payments) → lib/idwht_payment ──(governance overflow)──► Map/Reduce (idwht_mr_payment)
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
(50 % × 5 % + 20 %), gross-up** → base grossed up to 1,030,928; PPh 30,928 (default Round-Up):

| Line | Account | Debit | Credit |
|---|---|---:|---:|
| Expense | Training | 1,000,000 | |
| Generated gross-up line (category) | PPh borne by company | 30,928 | |
| Generated WHT line (category) | Utang PPh 21 | | 30,928 |
| Reimbursement (A/P employee) | | | 1,000,000 |

**Bill on payment tax point, PPh 23 2 % on 10,000,000** → the bill posts Dr expense 10,000,000 / Cr A/P
10,000,000 (WHT shown, not posted). Bill payment of 9,800,000 → settlement bill credit 200,000:
Dr A/P 200,000 / Cr Utang PPh 23 200,000, applied to the bill; register row dated the payment date.
A payment of 4,900,000 settles half: credit 100,000.

**Invoice, customer withholds PPh 23 (accrual)** → generated item line −200,000 on the prepaid PPh 23
item: Dr PPh 23 Dibayar Dimuka 200,000 / reduced A/R.

**Invoice, payment tax point** → the invoice is not reduced. The customer pays 10,900,000 − 200,000;
the payment creates a settlement credit memo of 200,000 (Dr prepaid PPh 23 / Cr A/R) applied to the invoice.
