# QA Bug Report - Round 2 (after the first 48 were fixed)

Method: API probing as admin / supervisor / entry-only (godown) / User-Master users, concurrency (12 parallel saves, double submit),
code review of the services, and a UI pass. Every item below was reproduced against the running app (test data was removed afterwards).
Severity: **H** high, **M** medium, **L** low.

| # | Sev | Area | Bug | Seen |
|---|---|---|---|---|
| 1 | H | Access | Godown can read Van Sheets list and detail with profit, expenses and rates - bypasses the block on the Van P&L reports | GET /wms/van/sheets, /sheets/:id -> 200 with `profit` |
| 2 | H | Weighment | A bill with 2+ materials gives every material the full net weight (UI sends the same weight for each). Stock, Partywise and Summary count 40,000 kg for a 20,000 kg truck | 2 items x 20000 on net 20000 saved; 2 stock rows of 20000 |
| 3 | M | Access | User-Master users (location users) see every location's bills and the whole-company dashboard | Cheemasandra user saw 9/9 bills incl. Bhosari |
| 4 | M | Access | Godown can create and edit Load Sheets (freight, bank account) and list them with account numbers | POST/PUT/GET /wms/load-sheets -> 2xx |
| 5 | M | Access | Godown can run Bale Conversions, including `allowShortage` (changes stock) | POST /wms/conversions -> 201 |
| 6 | M | Weighment | Weights are typed by the client; the server never checks them against a weighbridge reading (gross 99999 / tare 1 accepted) | POST with made-up weights -> 201 |
| 7 | M | Weighment | Bill number is reused after the latest bill is deleted (BH/GP/2627/00007 -> deleted -> 00007 again) | create, delete, create |
| 8 | M | Weighment | Sale order stays "open" after it is billed (no quantity reduced, no closing) | GET /wms/sale-orders after billing |
| 9 | M | Weighment | Bill against a sale order accepts a material that is not on the order, any quantity | Cable Drum on an Aluminium order -> 201 |
| 10 | M | Weighment | Net Entry ignores the Net Entry Mapping master (any material allowed) | net entry with unmapped material -> 201 |
| 11 | M | Weighment | Sale can take stock below zero (no warning) | sale of 20,000 kg with no stock -> 201 |
| 12 | M | Weighment | Double submit creates two identical bills (no duplicate guard) | 2 parallel identical POSTs -> 2 bills |
| 13 | M | Weighment | Negative moisture and moisture over 100 % accepted | moisture -50 / 500 -> 201 |
| 14 | M | Weighment | Negative rate accepted; rate adjust can make final rate negative | rate -10; adjust -99999 -> 201 |
| 15 | M | Weighment | Rate 1e12 gives HTTP 500 | -> 500 |
| 16 | M | Load sheet | Negative lorry advance accepted (load charge bigger than total) | lorryAdv -40000 |
| 17 | M | Load sheet | Negative advance payable accepted (balance bigger than advance) | advPayable -989999 |
| 18 | L | Load sheet | Balance pay date before the load date accepted | 2020-01-01 -> 201 |
| 19 | L | Load sheet | Material name is free text (any text saved) | "NOT A MATERIAL" -> 201 |
| 20 | M | Van order | HTML accepted in driver / telecaller / names | `<b>x</b>` -> 201 |
| 21 | M | Van order | Estimated quantity 1e15 gives HTTP 500 | -> 500 |
| 22 | M | Van order | Loadman count 1e12 gives HTTP 500 | -> 500 |
| 23 | L | Van order | Vehicle number (100 chars) and km (100 chars) silently cut to 40 / 30; vehicle number has no format check | stored length 40 / 30 |
| 24 | M | Van sheet | Sheet date 1900 accepted | -> 200 |
| 25 | L | Van sheet | Impossible date 2026-02-31 says "Sheet date is required" (wrong message) | -> 400 wrong text |
| 26 | M | Van sheet | Diesel (any expense) 1e15 gives HTTP 500 | -> 500 |
| 27 | M | Van sheet | Rate 1e12 x quantity gives HTTP 500 | -> 500 |
| 28 | M | Van sheet | Odometer 1e12 gives HTTP 500 | -> 500 |
| 29 | L | Van sheet | HTML accepted in GST no | `<b>` -> 200 |
| 30 | L | Van sheet | Same material can be added twice on one sheet | -> 200 |
| 31 | M | Van sheet | Accepted quantity can be larger than godown / party quantity | 500 vs 20 vs 10 -> 200 |
| 32 | L | Van sheet | Remarks / vendor account over 500 chars silently cut | 600 chars saved |
| 33 | M | Weighment | Dispatch (e-way) date unbounded: year 2099 and 1900 accepted | -> 200 |
| 34 | L | Weighment | Dispatch date earlier than the bill date accepted | 2020-01-01 -> 200 |
| 35 | M | Weighment | E-way / dispatch can still be edited after the bill is confirmed | PATCH after confirm -> 200 |
| 36 | L | Weighment | Invalid `locationId` ("abc") silently becomes Bhosari | -> 201 BH bill |
| 37 | L | Weighment | Net is rounded differently from gross-tare (30000.56 - 10000.11 = 20000.45 but net 20000.44) | decimals test |
| 38 | M | Weighment | Inter Godown purchase adds stock but nothing deducts the sending godown | stock +, no source |
| 39 | L | Masters | Group name accepts HTML and symbols only (`<img src=x>`, `!!!`) | -> 201 |
| 40 | L | Masters | Bale user name accepts HTML | -> 201 |
| 41 | M | Masters | Material Rate save with an unknown item id gives HTTP 500 | -> 500 |
| 42 | M | Masters | Business Partner type (Vendor/Customer) can be changed while it is on bills | -> 200 |
| 43 | M | Masters | Renaming a partner leaves the old name on its bills, so reports split one party in two | old bill shows old name |
| 44 | L | Masters | Refresh can be pressed without limit (a row each time) | 3 calls -> 3 rows |
| 45 | L | Reports | Summary report with invalid `locationId` ignores it and shows all locations | locationId=abc -> 200 all |
| 46 | L | Reports | Load sheet / other lists with From after To return an empty list instead of an error | -> 200 [] |
| 47 | M | Reports | Activity Log time: WMS rows are stored in UTC, old imported rows are IST, so new rows show 5 h 30 min early | 06:15 AM shown at 11:45 IST |
| 48 | L | Server | Financial year uses the server's local clock, not IST (wrong for 5.5 h around 1 April on a UTC server) | code: `financialYear()` |
| 49 | L | Auth | Change-password has no attempt limit (only sign-in has) | 12 wrong tries, all 400 |
| 50 | L | Auth | Only the first 72 bytes of a password count (bcrypt): a long password works with any ending | first72 + other -> signed in |
| 51 | L | Access | Godown can read WMS Configuration (machines) | GET -> 200 |
| 52 | L | UI | Weighment Entry screen is not responsive: at ~720 px the Bill Number / supervisor panel is clipped and needs sideways scroll | screenshot |
| 53 | H | Auth (found and fixed) | Introduced by the last round: an entry-only (godown) account from the Users table could not save a weighment ("Choose a valid location") | **fixed**, test added |

## Status - all 53 handled

Regression: `npm run qa` = api 128/128, security 34/34, fixes 110/110 (every fixed item has a check in `server/tests/fixes.test.mjs`).

**Fixed (48, incl. #10: Net Entry now only accepts materials in the Net Entry Mapping):** #1 (van sheets, load sheets, conversions and WMS Configuration are now for supervisor and above), #2 (several materials must add up to the net; the screen lets you set each weight), #3 (a location user sees only their location), #4, #5, #7 (bill-number counter never goes back, migration 112), #8, #9 (sale order closes after billing; material must be on the order), #11 (a sale above stock asks "Save anyway?"), #12 (double submit makes one bill), #13-#18, #20-#37 (except #19, #23 now refused instead of cut), #39-#47, #48 (financial year uses India time), #49, #50, #51, #52, #53.

**Not changed, with the reason:**
- #6 weights typed by the client: the weighbridge here is a simulator; checking against the real reading needs the device feed.
- #19 Load Sheet material is the mill's own list (e.g. 1100-LOCAL BOX BALE), not the weighment materials, so free text is correct. Not a bug.
- #38 Inter Godown: the sending godown books its own Sales / Inter Godown bill, so stock is correct per location; no change.

## Round 3 (extra hunt, all fixed)

| # | Bug | Fix |
|---|---|---|
| R3-1 | Stock report "today" used the UTC date while weighment stock entries use the India date: a bill saved between 12:00 am and 5:30 am IST was missing from the default stock report. Conversion entries and the dashboard had the same mix. | `stock.service.js`, `conversion.service.js`, `dashboard.service.js` now use India date (`istNow()`). Not testable live outside those hours; checked by reading the code and the date in the ledger. |
| R3-2 | Load sheet list with `from=0000-00-00` returned 500. | Date check uses `isRealDate` (400). |
| R3-3 | A bill could be renumbered into another location's series (`BH/...` to `CH/...`). | Bill no must keep its own location code (400). |
| R3-4 | Typing `%` in the bill search matched every bill. | `%` and `_` are escaped. |

Also swept 30 id routes x 8 odd ids, 13 create routes x 11 odd bodies and 23 list/report routes x 12 odd query strings: no other 5xx.

## Round 4 (people saving at the same time, all fixed)

| # | Bug | Fix |
|---|---|---|
| R4-1 | Two weighments, two conversions or two van orders saved together: the running-number query locked a range of the table, MySQL found a deadlock and most requests failed with 500 (3 of 4 conversions, 2 of 3 weighments). | Numbers are now given one at a time per series with a named lock (`GET_LOCK`), taken in the same order everywhere (vehicle, stock, series). |
| R4-2 | Three sales saved together against stock that fits only one: the stock check ran before each save, so all could pass. | Sales hold a per-location stock lock from the check to the commit; the others get the "Not enough stock" 409. |

Checked and fine: all 21 screens load without a JS error; dashboard month figures (1,737 bills, 4,041,618 kg) equal the bills report and the database; 3 legacy Net Entry bills have no load/empty weight by design.

## Round 5 (masters and data integrity, all fixed)

| # | Bug | Fix |
|---|---|---|
| R5-1 | Group Item Mapping accepted the same item in two groups. The stock reports join items to groups, so that item's stock would show twice. | An item can be in one group only (409). No existing item is in two groups. |
| R5-2 | User Master accepted the name `admin` (a main account). Sign-in tries main accounts first and then User Master, so a second "admin" with another password could sign in as a limited user under the admin name. | User Master names that belong to a main account are refused (400). |

Checked and fine: no orphan items or ledger rows, net = gross - tare on every bill, ledger matches bills, both Excel downloads are valid .xlsx with the right headers, from>to gives 400 and no token gives 401, inactive User Master users lose their token at once and cannot sign in.
Note: test bill BH/GP/2627/00005 (made before the legacy-number check existed) has the same number as an imported legacy bill. New bills cannot clash now; delete or renumber that test bill if you want the Bills report free of the pair.

## Round 6 (reports and client)

| # | Bug | Fix |
|---|---|---|
| R6-1 | PartyWise Purchase report (screen and Excel) added a live bill's moisture percent to its weight in kg: 4000 kg at 10% showed quantity 4000, moisture 10, total 4010. The old rows hold moisture in kg (up to 1175). | Live bills are split the same way as the old rows: 3600 + 400 = 4000. |

Checked and fine: no `innerHTML`, `dangerouslySetInnerHTML`, `document.write` or `eval` anywhere in the client (no stored-XSS path); the token is the only item in localStorage.

## Round 7 (load)

| # | Bug | Fix |
|---|---|---|
| R7-1 | With more saves at once than database connections (10), a sale held one connection for its stock lock and then asked for a second one for the stock check. The connections ran out, the holder waited, the others waited for the lock, and after 10 seconds 18 of 25 sales failed with "The system is busy" (503). Conversions had the same pattern. | The stock check now runs on the connection the save already holds (`stockReport(q, conn)`, `looseReport({ db: conn })`). 25 sales / 25 purchases / 15 conversions / 15 van orders at once all succeed in under 0.3 s with unique numbers. |

Checked and fine: a live bill shows the same in Bills report, Legs, Activity Log, Stock report, dashboard and the WMS list (weights, location, party, type).
Note: the Bills report and dashboard show status "Closed" for both finished and confirmed live bills.

## Round 8 (same record saved together)

| # | Bug | Fix |
|---|---|---|
| R8-1 | Three identical load sheets (same invoice number) saved at once were all created: the "already exists" check ran before each insert and the table has no unique key on it. | A per-key lock (`utils/keyedLock.js`, inside the server, holds no database connection) makes check + insert one at a time: 1 created, 2 get 409. |
| R8-2 | Same for business partners with no location (the database key does not stop `NULL` locations) and for Group Item Mapping (the new one-group-per-item check). | Same lock. |

Checked and fine: identical groups and User Master users at once (409 from the database key), billing one van order three times at once (one sheet), 15 van orders / conversions at once.
Known and left: deleting the same group three times at once returns 200 each time and writes three audit lines (nothing is lost).

## Round 9 (Weighment screen)

| # | Bug | Fix |
|---|---|---|
| R9-1 | Add two materials (weights split), delete the first row: the one row left kept its partial weight, and Finish failed with "With one material its weight must equal the net weight". Same on the Sales Order screen. | Deleting a row down to one material gives it the whole net weight, and Finish sends the net weight for a single material. Checked in the browser: 1000 + 5225 -> delete first -> 6225 -> Finish saved. |

## Round 10 (Net Entry screen, a regression from Round 2)

| # | Bug | Fix |
|---|---|---|
| R10-1 | Round 2 made the server refuse Net Entry materials that are not in Net Entry Mapping (#10). But the Purchase (Net Entry) screen still listed the five weighment materials (Iron Scrap ...), so every save from that screen was refused. | `/wms/options` now returns `netMaterials` (the mapped items) and the screen lists only those: 1001-LOCAL BOX, 2001-WHITE RECORD, 2002-UNSORTED TEXTBOOK, 3001-OLD NEWS PAPER, 4001-NOTE BOOK, 5001-COLOUR RECORD / SIZE. Checked in the browser and by API tests (R10-1, R10-2). |
| R10-2 | Duplicate `aria-label` on the Bill No box of the Conversion screen (vite warning). | Removed the second one. |

## Round 11 (full exploratory run through the real screens)

Walked a purchase bill, a conversion, the WMS Trans reports and masters in the browser.

| # | Bug | Fix |
|---|---|---|
| R11-1 | A bill saved as `TN 09 AB 1234` could not be found by typing `TN09AB1234` in the Update Bill No / Update Bill Status screens or the Weighment/Sales/Net Entry history boxes (the old data has both spaced and unspaced numbers). | Vehicle searches now ignore spaces (server and the three history boxes). |
| R11-2 | A business partner named only `---` was accepted. | A party name needs at least one letter or digit. |
| R11-3 | Update Bill No / Update Bill Status list only the latest 1,000 bills without saying so. | Sub-title now says it and points to the filters. |

Checked and fine: Aluminium Scrap 3,413 kg shows in Stock Summary after the purchase; the conversion (with the "Not enough stock, convert anyway?" prompt) appears in the Bale Conversion report; all 17 report/master screens load and search with no error.

## Round 12 (fuzz of every list and save endpoint + location-user access)

About 550 requests with wrong types, arrays, objects, huge or negative numbers and odd query strings against the WMS and WMS Trans APIs: no server error (500). Location-user access checked on 16 list endpoints and 5 write endpoints.

| # | Bug | Fix |
|---|---|---|
| R12-1 | Bale User Mapping list showed every location's bale users to a location (godown) user. | List is limited to the user's own location. |
