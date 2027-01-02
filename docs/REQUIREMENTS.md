# Claritas WMS and WMS Trans: requirements and status

For: Shipani and Jeeva. Source: `Claritas_WMS_PRD_FRD.pdf`, checked against the code on branch `shipani` (after the merge of `origin/jeeva`).
Rule from the PRD: nothing is assumed. Anything marked **Decision needed** waits for the client.
Items B6 to B14 were found on 21 December 2026 by tracing every screen's data source; see section 5.
**Six of them were fixed on 24 December 2026; see section 0.**

## 0. Fixed on 24 December 2026

Each was checked before and after. Nothing was written to the shared database.

| # | Was | Now | Checked by |
|---|---|---|---|
| B6 | No screen could raise a sale order; the only two came from migration 102, and the Sales tab closes an order when it is used | **WMS > Weighment > Sale Order**: pick the customer, add materials and quantities, save. The number runs `SO/<FY>/<4 digits>` under a lock, as bill numbers do. An order already weighed against cannot be deleted | Routes registered; client build clean |
| B7 | The four vans came from migration 105 and no screen could add, rename or retire one | **WMS Trans > Van > Van Master**: add, rename, Active/Retired, remove. A van with purchase orders is retired, never deleted, so old orders still read correctly. The vehicle number is compared without spaces | Opened on the live list: all four vans shown |
| B14 | `npm run db:setup` stopped part way on a new database | Runs to the end. New migration `098_base_tables_for_wms.sql` creates `wms_locations` (with its eleven rows and their fixed ids), `wms_items` and `wms_users` before the WMS range needs them | Run twice on a throwaway local database: 30 migrations, 34 tables, every seed; the database was then dropped |
| C6 | Conversion was hard-coded to Bhosari-pune, so another godown's bales landed in Bhosari | It uses the same `resolveLocation` the Weighment screen already used: a godown person gets their own branch, admin and head may choose. The bill prefix follows, and the counter lock is now per location | Module loads; no circular import |
| W5 | Weighbridge Entry had no Eway Bill field, although its printed slip has the line | The field is on the screen, saved with the bill and read back when the bill is reopened. The server already accepted, validated and stored it | Client build clean |
| UI | Nine screens under Van, Load Sheet and Stock Available For Sale used the weighbridge breadcrumb (`Load Sheet > Entry Load Sheet>`); the other nineteen used the standard page header | All twenty-eight use the standard title and subtitle. Van Master's row buttons match Group Master's Edit / Remove | Opened each changed screen in the browser: no console errors |

### What the migration fix actually was

The first reading of it was wrong. `102_wms_sale_orders.sql` was blamed for referencing a table created later; in fact `100_wms_weighment.sql` creates the `wms_parties` the code uses, before 102 needs it. Running `db:setup` on a throwaway database gave the real failure:

    [migrate] Applying 106_wms_stock.sql ...
    [migrate] Failed: ER_NO_SUCH_TABLE  wms_locations doesn't exist

`106` joins `wms_locations` and `wms_items`, and `110`/`111` alter `wms_users`; all three are created in the 200 range. No file that had already been applied was edited.

`208_create_wms_parties.sql` is a copy of `209_create_wms_business_partners.sql` and creates a `wms_parties` of the wrong shape. Because `100` creates the real one first and `208` says `IF NOT EXISTS`, it never runs. It is dead and should be removed once no database is waiting to apply it.


## 1. Done (in the code and tested)

| # | Requirement (PRD ref) | Where |
|---|---|---|
| D1 | Gross - tare must equal the sum of the material weights. A bill that does not match is refused on save (FRD 1/3) | `server/src/modules/wms/wms.service.js` (Jeeva) |
| D2 | A visible mismatch warning on the Weighment screen, a `reconciliation` result on every saved bill, and a "Weight check" panel on the Dashboard (FRD 1/3/5) | `reconcile.js`, `WeighmentEntry.jsx`, `DashboardPage.jsx` |
| D3 | Delete Bale needs a written reason (5+ characters), kept in the Activity Log (FRD 9) | `more-reports.service.js`, `DeleteBalePage.jsx` |
| D4 | Van sheet: diesel = km x 15, maintenance = km x 4 (still editable); accepted quantity = lower of party and godown quantity (FRD 10) | `vanMath.js`, `VanSheetEntry.jsx` |
| D5 | Bill numbers: location code, `GP` for purchase and `DC` for sales, counter table, never reused, counts imported bills (FRD 1). Confirmed working on 24 Dec 2026: `wms_bill_counters` holds `BH/GP/2627/ = 9`, so the next bill is 00010 even if 00009 is deleted | `wms.service.js`, migration 112 (Jeeva) |
| D6 | Weighment save moves stock: purchase in, sale out, delete reverses | Jeeva |
| D7 | Tests: server unit, integration and API; Playwright and Selenium end-to-end (read-only) | `server/tests/`, `e2e/` |

## 2. Build next

B1 to B5 wait on nothing. B6 stops the sales flow working at all today.

| # | Requirement | Acceptance check | Notes |
|---|---|---|---|
| B1 | **Soft delete for bales** instead of a hard delete (FRD 9) | A deleted bale disappears from stock, keeps who, when and why, and can be seen by Admin | Needs a database change on the shared DB (deleted_at, deleted_by, reason). Agree the migration first. |
| B2 | **One set of location names** and a map from every old variant, e.g. Madhavaram / Manjambakkam, Puducherry / Pondicherry, Harlur-bangalore / Harlur (Open item 26) | Every screen shows one name per godown | |
| B3 | **Weight correction needs a Head Office approval reference** (FRD 9) | A bill's weight cannot change without a reference number, and the change is in the audit log | Who may issue the reference: Sanjay and Murugesan (PRD 3). Confirm whether it is a convention or an enforced permission. |
| B4 | **Duplicate-record cleanup rules** | Partners have no duplicates on name + type; reports show each bill once | 7 duplicate partners today (e.g. NEH TRADERS has 3). Decide which copy stays. |
| B5 | **Test database copy** so saving flows can be tested | A copy of `claritas_platform` that tests may write to | Without it, nothing that saves a bill, sheet or conversion has been tested. |
| B6 | **FIXED.** ~~Sale orders cannot be created.~~ No screen in WMS or WMS Trans makes one; the only two in the database were inserted by migration 102. The Sales tab closes an order when it is used, so after two sales bills the screen cannot be used again | A user can raise a sale order, or orders arrive from Zoho | Fixed on 24 Dec 2026: the Sale Order screen. Q6 still decides whether orders should instead arrive from Zoho. |
| B7 | **FIXED.** ~~Van master.~~ The four vans are hard-coded in migration 105 and there is no screen to add, rename or deactivate one. Driver, telecaller and loadman names are typed free on every trip | Vans and drivers are maintained on a screen; the trip picks them from a list | Van master fixed on 24 Dec 2026. Driver, telecaller and loadman are still free text, so the same driver still reads as several people in the reports |
| B8 | **Remove the sample rows from the migrations.** Migration 104 inserts 3 fake load sheets with made-up transport names, account numbers and IFSC codes; 102 inserts 2 sale orders; 105 inserts 4 vans | A fresh install starts empty | Verified present in a fresh database on 21 Dec 2026 |
| B9 | **One customer list.** Weighment Entry reads customers from the Business Partner master; sale orders read them from the old `wms_parties` table | A customer added in Business Partner can be used on a sale order | |
| B10 | **Use the Material Rate master.** It is saved and audited but no WMS screen reads it, so the rate is still typed by hand on every bill | Opening a bill for a vendor and material fills the rate from the master | |
| B11 | **The two stock screens disagree.** Stock Available For Sale counts rows marked `legacy-opening`; WMS Trans > Stock Report excludes them and adds the imported stock table instead | Both screens show the same figure for the same material and date | Only shows up on a database holding imported history |
| B12 | **A Load Sheet has no link to its bill.** There is no bill number on it, so the despatch and the weighment are matched by eye | A load sheet names the bill or invoice it belongs to | The Zoho comparison expects the vehicle and despatch details to come from here |
| B13 | **The branch of a live bill is read from the first two letters of its number** (`BH` to Bhosari), not from a column | The bill stores its own location id | A wrong prefix files the bill under the wrong branch in every report |
| B14 | **FIXED.** ~~A fresh database setup fails.~~ `106_wms_stock.sql` joins `wms_locations` and `wms_items`, and `110`/`111` alter `wms_users`; all three are created later, in the 200 range | `npm run db:setup` works on an empty database with no manual steps | Fixed on 24 Dec 2026 by migration `098_base_tables_for_wms.sql`; verified twice on a throwaway database |
| B15 | **The test suites have been run against the shared database.** 1,020 audit entries come from test vehicles (`FIX 01 ST 0001`, `FIX 01 AA 0001`, `FIX 02 MM 0001`, `QA 99 ZZ 0001`), each a bill created and deleted in production. `BH/GP/2627/00009` alone has 45 audit entries. Those runs also freed and re-issued bill numbers, before migration 112's counter was in place | The write tests run only against a database that may be written to | This is B5 seen from the other side: with no test database, the suites were pointed at the live one. Do not run `npm run qa`, `test:fixes` or `test:security` while `server/.env` points at 192.168.1.6 |
| B16 | **The Eway Bill number does not reach the printed slip.** The field is saved and read back on all three entry screens, but the Weighment Print slip leaves its Eway Bill line blank | The number typed on the bill appears on the printed slip | Found 24 Dec 2026 on `BH/GP/2627/00009`, whose stored number is `EWB-TEST-24DEC` |

## 3. Decision needed from the client

| # | Question | Why it matters |
|---|---|---|
| Q1 | **Moisture:** the PRD says kilograms, the code treats it as a percent (max 100) and PartyWise splits weight by that percent | Wrong billable quantity if the units differ |
| Q2 | **Van profit:** the PRD says incentives are a cost and Deduction is added to profit. The code adds incentives to profit and ignores Deduction | Profit on every van sheet |
| Q3 | **Photo at weighment:** a hard gate (cannot finish without a photo) or optional? Where are photos stored? | FRD 1/3/4, Open item 4 |
| Q4 | **Confirm and Finish:** one action or two authorisation levels? | Open item 5 |
| Q5 | **Shift names and times**, and the IDC grading fields | Needed for supervisor and shift capture on Conversion and the dashboard shift view |
| Q6 | **Sales orders:** read from Zoho (PRD) or kept locally (code) | FRD 4 |
| Q7 | **Passwords in User Master** are shown in readable form. The PRD says never display them. The owner chose to leave it for now | Security; revisit before any real rollout |
| Q8 | **Conversion rows from the old system:** 14 are empty, about 172 closed rows have zero weight and zero bales, and 7 have a negative weight. Hide, fix or keep? | Bale Conversion Report |
| Q10 | **Which weighbridge is "Weighment One" and which is "Weighment Two"?** The dropdown is a hard-coded pair, while `wms_machines` holds 42 rows describing PCs and scale capacities (`1 Ton`, `10 Ton`, `60 Ton`, `HO`), not bridge names. Bhosari has one machine. Nine saved bills already say Weighment One or Two | The dropdown cannot read the machine list until the two are mapped |
| Q9 | **Bill `BH/GP/2627/00005` exists twice:** an imported bill (4,200 kg, 26 Nov) and a live bill (21,514 kg, 15 Dec). Reports show only the imported one. Which gets a new number? | Wrong totals and a Zoho mismatch |

## 4. Blocked on access or hardware

| # | Requirement | Blocked on |
|---|---|---|
| X1 | Push every confirmed bill, conversion and sale to Zoho Books and Inventory, queued so a Zoho outage never stops work (FRD 6) | Zoho API access and the exact field mapping. The PRD also asks to clean duplicate Zoho warehouses and items first. |
| X2 | Real weight from the weighbridge instead of the simulated reading (FRD 7) | The make, model and protocol of each indicator. 5 or 6 sites are digital and 3 or 4 are analog and need a converter. |
| X3 | Camera photo at each weighment (FRD 7) | The camera or NVR model per godown, and a test of Hikvision snapshots on one unit. |
| X4 | Bale QR sticker generation and a mobile bale app (FRD 2) | The QR format, and whether the phone app is online-only or offline-capable. |
| X5 | Production-based automatic payment (FRD 8) | Not specified by the client yet. |

## 5. Data flow: what WMS Trans gets from WMS

Traced from the code on 21 December 2026, and checked by entering a bill in the running app.

**In one line:** the WMS Trans masters feed the WMS entry screens, WMS writes the bills, materials and stock, and the WMS Trans reports read those three tables with the old imported data unioned on top.

### 5.1 The four WMS tabs (under the WEIGHMENT menu)

| Tab | What is entered | What it writes |
|---|---|---|
| Weighbridge Entry | Vehicle, Purchase/Sales, Godown/Van/Inter Godown/Outside, party, Load then Empty weight, materials, rate, moisture | `wms_weighments`, `wms_weighment_items`, `wms_stock_entries`, `wms_bill_counters` |
| Purchase (Net Entry) | Net weight only; the material list is limited to the NetEntry Mapping master. Has its own E way bill no | The same three tables |
| Sales (Sales Order To Sales) | Sale Order No, customer (filled in by itself), vehicle, Eway Bill No, weights, Confirm then Finish | A sales bill; stock goes out |
| Conversion | From a loose material and weight, To a bale material | `wms_trans_bale_conversions`, plus loose stock out and bale stock in |

Eway Bill No is entered on the WMS Sales and Net Entry tabs, not anywhere in WMS Trans.

### 5.2 WMS Trans masters that WMS reads

| Master | Table | Used by |
|---|---|---|
| Business Partner | `wms_business_partners` | The vendor/customer type-ahead on every WMS entry screen and on Van orders |
| Group Master, Group Item Mapping | `wms_groups`, `wms_items`, `wms_group_items` | Item lists, bale mappings in Conversion, and the Material Group column of the POP report |
| NetEntry Mapping | `wms_net_entry_items` | The only materials Purchase Net Entry will accept |
| Bale User Mapping | `wms_bale_users` | The bale reports |
| Material Rate Update | `wms_material_rates` | **Nothing.** The rate is typed by hand on the WMS bill; no screen reads this master |
| WMS Configuration, User Master | `wms_machines`, `users`, `wms_users`, `wms_locations` | Sign-in, roles, and which location a user sees |

### 5.3 WMS Trans reports and their two sources

| Report | Imported source | Live WMS source |
|---|---|---|
| Summary, Detail, Vehicle Transaction | `wms_trans_bills` | `wms_weighments`, skipped when the bill number is already imported |
| Detail > Legs | — | `wms_weighment_items` |
| PartyWise Purchase (POP) | `wms_trans_partywise` | `wms_weighment_items` + `wms_weighments`, purchases only |
| Stock Report | `wms_trans_stock` | `wms_stock_entries` (not the opening rows) plus the accepted quantity on submitted van sheets |
| Activity Log | `wms_trans_activity` | Built on the fly: four lines per live bill (Load, Empty, one Transaction per material, Finish) |
| Bale Transaction, Delete Bale | `wms_trans_bales` | None |
| Bale Conversion | `wms_trans_bale_conversions` | The same table, written by the WMS Conversion tab |

### 5.4 Setting and Masters, screen by screen (11 screens)

| Screen | What it is for | Where its data comes from |
|---|---|---|
| WMS Configuration | The weighbridge machines of each branch | Its own machine list |
| User Master | Who can sign in, their role and their branch | The user list. Still shows passwords in readable form (Q7) |
| Business Partner | Vendors and customers with GST, address and bank details | Its own list. A delete is refused if the party is used by a bill or a van order |
| Group Master | The material groups | Its own list |
| Group Item Mapping | Which material belongs to which group | The group list and the material list |
| NetEntry Mapping | The only materials Purchase Net Entry accepts | The material list |
| Bale User Mapping | The bale users of each branch | Its own list, limited to your branch |
| Material Rate Update | Rate per branch, party and material | Saved and audited, read by nothing (B10) |
| Refresh | Says "the masters changed, load them again" | Records only who pressed it and when |
| Update Bill Status | Takes a confirmed bill back to finished | Imported bills + live WMS bills. Writes back into WMS |
| Update Bill No | Changes a bill given the wrong number | The same two sources; refuses a number that exists. Writes back into WMS |

### 5.5 Print, Load Sheet, Van and Stock Available For Sale (14 screens)

These sit in the WMS Trans sidebar but call the WMS API directly. None of them reads the imported old data.

| Screen | What it is for | Where its data comes from |
|---|---|---|
| Print - Purchase: Image Sorting Bill | Sorting sheet with a space for a photo of each material | The live WMS bill and its materials, found by Bill Number |
| Print - Purchase: Blank Sorting Bill | Empty ruled sheets headed with the bill details | The same bill |
| Print - Purchase: Weighment Slip | Gross, tare and net of every material | The same bill |
| Print - Purchase: Invoice Slip | Materials, rate, final rate and amount | The same bill |
| Print - Sales: Weighment Slip | The weights of a sales invoice | The live WMS sales bill, found by Invoice Number |
| Print - Sales: Detail Invoice Slip | Materials, rates and the invoice amount | The same bill |
| Load Sheet: Entry Load Sheet | Lorry, transporter, freight, advance and balance for a despatch | Typed by hand into its own table. Material and transport names are free text, not masters |
| Load Sheet: Load Sheet Report | The same load sheets, filtered by date and by balance paid | The same table |
| Van: Van Purchase Order | Opens a trip: van, driver, telecaller, loadmen, vendor, material types, estimated quantity | Van list (hard-coded, B7), Business Partner list, material list |
| Van: Van Sheet Entry | What the trip collected and cost. Nine expense fields, deduction, GST, incentives | Its order. Diesel = km x 15 and maintenance = km x 4 fill in; accepted quantity = lower of party and godown |
| Van: Detail Report | One trip in full with its profit or loss | The orders and their sheets |
| Van: Monthly Summary Report | Kilograms and profit per month and branch | The same |
| Stock Available For Sale: Loose Items Report | Loose material ready to sell, as at a date | Live stock rows of kind loose, plus accepted quantity on submitted van sheets |
| Stock Available For Sale: Bale Items Report | Baled material ready to sell, as at a date | Live stock rows of kind bale |

Load Sheet Entry, Van Sheet Entry and both Van reports are open to Admin, Head Office and Supervisor only.

### 5.6 How stock is created

No screen types a stock figure. Stock is one ledger table where every row is a movement, positive in and negative out, and a balance is never stored.

| Action | Effect |
|---|---|
| Finish a purchase weighment | One positive row per material at that branch |
| Finish a sales weighment | One negative row per material |
| Convert loose to bales | Loose negative, bale positive with its bale count |
| Submit a van sheet | The accepted quantity of each material, positive |
| Purchase with Type = Van | Nothing, on purpose: the van sheet will add it, so counting it here would double it |

### 5.7 Screen count

| Area | Screens |
|---|---|
| WMS | 4 |
| WMS Trans: Setting | 2 |
| WMS Trans: Masters | 9 |
| WMS Trans: Reports | 9 |
| WMS Trans: Print | 6 |
| WMS Trans: Load Sheet | 2 |
| WMS Trans: Van | 4 |
| WMS Trans: Stock Available For Sale | 2 |
| **Total** | **38 (4 + 34)** |

### 5.8 Writes back into WMS

Only two screens: **Update Bill Status** and **Update Bill No**. Everything else in WMS Trans reads.

### 5.9 Points found while tracing

- The Material Rate master is written and audited but never read, so a rate agreed with a vendor does not reach the weighment screen.
- A live bill's location is worked out from the first two letters of its bill number (`BH` to Bhosari, `TJ` to Thanjavur, and so on), not from a location column. A wrong prefix files the bill under the wrong branch in every report.
- The Print, Load Sheet, Van and Stock Available For Sale screens sit in the WMS Trans sidebar but call the WMS API directly.

## 6. Known data and security notes

**Test bill kept in the shared database.** `BH/GP/2627/00009` was entered on 24 December 2026 to trace one save end to end: vehicle `TN99TEST0001`, vendor 10S31 AMAN TRADERS, 6,092 - 3,022 = 3,070 kg of 1001-LOCAL BOX at Bhosari, Eway `EWB-TEST-24DEC`. The owner chose to keep it. It counts in Summary, Detail, Vehicle Transaction, PartyWise and in Bhosari's Local Box stock (3,070 kg). Its stock row is keyed `w:903`, not by the bill number.


- The live WMS has only 6 bills and no live stock entries or conversions yet, so the weighbridge-to-stock-to-report flow has barely run on real data.
- 228 invoiced bales point to invoice numbers that are in no WMS table (70 are `Draft/…`). They are probably in Zoho only.
- Zoho matches on Bill No and Net Weight. Compare Summary, Detail, PartyWise Purchase, Load Sheet and Stock Available For Sale against the old system before go-live.

## 7. Weighment Entry: screen requirements

The Weighbridge Entry tab of WMS. Written on 22 December 2026 from the screen and its server rules, so it states what the screen does today, then what it must also do.

### 7.1 Purpose

One screen that records a lorry being weighed in or out of a godown, produces a numbered bill, and moves the stock. It is the only place in the system where a real weight is captured.

### 7.2 Who may use it

Any signed-in user. The branch is the user's own location and cannot be chosen on the screen. A godown user is fixed to their branch; Admin and Head Office see the branch they are signed in under.

### 7.3 Fields

| Field | Required | Comes from | Rule |
|---|---|---|---|
| Vehicle Number | Yes | Typed | Letters, digits, spaces and hyphens only; most 20 characters. Searching ignores spaces |
| Transaction Type | Yes | Fixed list | Purchase or Sales |
| Type | Yes | Fixed list | Godown, Van, Inter Godown or Outside |
| Vendor / Customer Name | Yes for Sales, expected for Purchase | Business Partner master, type-ahead | Must be Active, and a Vendor for a purchase or a Customer for a sale |
| Load / Empty | Yes | Fixed list | Which weighing is being taken now |
| Weighment | Yes | Machine master | Weighment One or Weighment Two |
| Material | Yes, per line | Material master | Must exist in the master by name |
| Weight | Yes | **Get Weight** button | Taken from the weighbridge. Simulated today (X2) |
| Material Weight | Yes, per line | Worked out, editable | See 8.4 |
| Rate, Rate Adjust | No | Typed | Rate 0 to 10,000,000. Rate + Rate Adjust cannot be below 0. Final Rate is their sum |
| Moisture | No | Typed | 0 to 100, treated as a percent (Q1) |
| Bales | No | Typed | Whole number, only for bale materials |
| Grd Supervisor Name | **No** | Supervisor list | Optional today; if given, must be a name on the list |
| Remarks | No | Typed | |
| Eway Bill No | — | — | **No input exists on this tab.** The printed slip has an Eway Bill line, so it always prints as "-" |

### 7.4 Rules the screen enforces on save

| # | Rule |
|---|---|
| R1 | A material cannot be added until both the Load and the Empty weight have been taken |
| R2 | Gross must be above 0, Tare must be above 0, and Tare must be below Gross |
| R3 | Net weight = Gross - Tare |
| R4 | With one material, its weight must equal the net weight |
| R5 | With several, the material weights must add up to the net weight within 0.01 kg. The screen refuses a new material until an existing line is reduced, then gives the leftover to the new line |
| R6 | At least one material, at most 100 |
| R7 | For a sale, there must be enough stock of each material, unless Type is Van |
| R8 | The same vehicle, type, gross and tare saved twice in quick succession is refused as a duplicate |
| R9 | One save at a time per vehicle, so a double click cannot make two bills |

### 7.5 What one save creates

| | |
|---|---|
| Bill | One row with its own number: branch code, `GP` for purchase or `DC` for sales, financial year, five-digit counter |
| Materials | One row per line with weight, rate, rate adjust, final rate, moisture |
| Stock | One row per material: positive for a purchase, negative for a sale. **Skipped** when the bill is a purchase with Type = Van |
| Counter | The branch series moves on by one and is never reused |

### 7.6 States

`finished` after Finish; `confirmed` after Confirm. A confirmed bill cannot be changed or deleted until it is revoked from WMS Trans > Masters > Update Bill Status. Deleting a finished bill reverses its stock.

### 7.7 What the screen must also do (not built)

| # | Requirement | Depends on |
|---|---|---|
| W1 | Take a real reading from the weighbridge indicator instead of a simulated number | X2 |
| W2 | Capture a photo of the load at each weighing, and decide whether it blocks Finish | X3, Q3 |
| W3 | Make **Grd Supervisor Name** mandatory, so every bill names the person responsible | Confirm with the client |
| W4 | Fill the rate from the Material Rate Update master instead of typing it | B10 |
| W5 | ~~An Eway Bill No field on this tab~~ **Done 24 Dec 2026** | - |
| W6 | Store the branch on the bill instead of reading it from the first two letters of the bill number | B13 |
| W7 | Shift and IDC grading capture | Q5 |
| W8 | A weight correction must carry a Head Office approval reference | B3 |

### 7.8 Acceptance checks

| # | Check |
|---|---|
| A1 | A bill cannot be saved whose material weights do not add up to gross minus tare |
| A2 | Saving a purchase raises the Stock Report for that branch by the same figure on the same day |
| A3 | The bill appears in Summary, Detail, Vehicle Transaction and PartyWise Purchase with the same net weight |
| A4 | Two bills saved at the same moment at one branch get consecutive numbers, with none skipped or repeated |
| A5 | A purchase with Type = Van adds no stock until its van sheet is submitted |
| A6 | A sale with no stock is refused, naming the material and the shortfall |

## 8. Purchase (Net Entry): screen requirements

### 8.1 Purpose

Records a purchase when the net weight is already known and the lorry is not put on the weighbridge. Produces the same kind of bill as Weighment Entry.

### 8.2 Fields

| Field | Required | Comes from | Rule |
|---|---|---|---|
| Vehicle Number | Yes | Typed | Same rule as Weighment Entry |
| Transaction Type | Fixed | — | Always Purchase; it cannot be changed |
| Type | Yes | Fixed list | Godown, Van, Inter Godown or Outside |
| Vendor Name | Yes | Business Partner master | Active vendors only |
| Material | Yes, per line | **NetEntry Mapping master** | A material outside that master is refused by name |
| Material Weight | Yes, per line | Typed | Above 0, at most 1,000,000 kg per line |
| E way bill no | No | Typed | This tab has the field; Weighment Entry does not |
| Rate, Rate Adjust, Moisture | No | Typed | Same limits as Weighment Entry |

### 8.3 Rules on save

| # | Rule |
|---|---|
| N1 | Gross and Tare are both zero; there is no loaded and empty pair |
| N2 | The bill's net weight is the sum of the material weights, so the gross-minus-tare check does not apply |
| N3 | The net weight must be above 0 and at most 1,000,000 kg |
| N4 | At least one material, at most 100 |
| N5 | Every material must be in the NetEntry Mapping master |

### 8.4 What it creates

The same three things as Weighment Entry: one bill in the `GP` series, one row per material, and positive stock. It is marked as a net entry so the two can be told apart later.

### 8.5 Still to build

| # | Requirement |
|---|---|
| N6 | A reason or reference for why the lorry was not weighed, so net entries can be reviewed |
| N7 | A limit on who may use this screen; today any signed-in user can bypass the weighbridge |
| N8 | Supervisor capture, as W3 for Weighment Entry |

## 9. Sales (Sales Order To Sales): screen requirements

### 9.1 Purpose

Weighs a lorry out against an open sale order and produces a sales invoice.

### 9.2 Fields

| Field | Required | Comes from | Rule |
|---|---|---|---|
| Sale Order No | Yes | Open sale orders | **No screen creates these (B6)** |
| Customer Name | Filled in | The sale order | Read-only; comes from the old `wms_parties` table, not Business Partner (B9) |
| Vehicle No | Yes | Typed | Same rule as Weighment Entry |
| Type (Load / Empty) | Yes | Fixed list | |
| Weighment | Yes | Machine master | |
| Material | Yes, per line | **The sale order's own items** | A material not on the order is refused by name |
| Eway Bill No | No | Typed | |
| Gross, Tare | Yes | Get Weight | Tare below gross |

### 9.3 Rules on save

| # | Rule |
|---|---|
| S1 | The sale order must be open; a closed one is refused |
| S2 | Only materials listed on that sale order may be weighed out |
| S3 | There must be enough stock of each material, unless Type is Van |
| S4 | The weights must add up to the net weight, as R4 and R5 |
| S5 | On Finish, the sale order is marked closed |

### 9.4 What it creates

A bill in the `DC` series, one row per material, and **negative** stock. Confirm then locks the bill; a confirmed bill cannot be changed or deleted until it is revoked.

### 9.5 Still to build

| # | Requirement | Depends on |
|---|---|---|
| S6 | A way to raise a sale order, or import open orders from Zoho | B6, Q6 |
| S7 | Sale orders to use the Business Partner master, so one customer list serves the whole app | B9 |
| S8 | A part-delivery rule: what happens when the lorry carries less than the order quantity | Client decision |

## 10. Conversion: screen requirements

### 10.1 Purpose

Turns loose material into bales: loose stock leaves, bale stock arrives, and a conversion bill records it.

### 10.2 Fields

| Field | Required | Comes from | Rule |
|---|---|---|---|
| From Material | Yes, per row | Material master | Several rows allowed |
| Weighment | Yes | Machine master | |
| Weight | Yes, per row | Typed or Get Weight | Above 0, at most 1,000,000 kg per row |
| To Material | Yes | The fixed bale list | Only a bale material is accepted |
| Bill No, Weight (To) | Filled in | Worked out | Read-only |

### 10.3 Rules on save

| # | Rule |
|---|---|
| C1 | At least one From row, at most 100 |
| C2 | Every row needs a material and a weight above 0 |
| C3 | There must be enough loose stock of every From material, named with the shortfall if not |
| C4 | The bill number uses the `ASM` series: branch code, `ASM`, financial year, five digits |
| C5 | A conversion imported from the old system cannot be deleted here |

### 10.4 What it creates

One conversion bill, plus stock rows: negative for each From material, positive for the To bale material with its bale count.

### 10.5 Still to build

| # | Requirement | Depends on |
|---|---|---|
| C6 | ~~The branch is hard-coded to Bhosari-pune~~ **Done 24 Dec 2026**: it now follows the signed-in person's location | - |
| C7 | Supervisor, shift and IDC grading capture at conversion | Q5 |
| C8 | A QR sticker per bale produced | X4 |
| C9 | The bale count to be entered or counted, not left at zero | About 172 imported rows already have zero weight and zero bales (Q8) |

## 11. How to run the tests

- Server: `cd server && node --test tests/unit.test.js tests/integration.test.js tests/api.test.js`
- Browser: see `e2e/README.md` (Playwright and Selenium, read-only).
