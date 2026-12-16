# WMS QA bug report (senior-tester pass, 16 Dec 2026)

Method: API negative/boundary/role/concurrency tests (4 scripts), code reading, DB checks, legacy-system comparison, browser checks.
Every item below was reproduced or confirmed in code. Severity: H = high, M = medium, L = low.

## Fix status (after "fix all 48")

Regression: `npm run qa` in `server` = api 128/128, security 34/34, **fixes 59/59** (`server/tests/fixes.test.mjs`, one check per fixed bug).

| Bugs | Status |
|---|---|
| #1-3 godown saw van profit / van P&L / partywise | **Fixed** - API 403 + menu hidden; dashboard hides profit for godown |
| #4 readable passwords in User Master | **Fixed** - never returned; old encrypted copies wiped |
| #5 weak passwords | **Fixed** - 8+ chars, letter + digit |
| #6 token in localStorage | **Partly** - sign out now cancels the token server-side; moving to an httpOnly cookie is a separate change |
| #7 no change-password / sign-out revocation | **Fixed** - `POST /auth/logout`, `POST /auth/change-password`, token version (migrations 110, 111) |
| #8-11 HTML in names | **Fixed** - rejected |
| #12-17 500 errors | **Fixed** - 400/404 with a message |
| #18-23 weighment items / unknown material / sales without customer / silent truncation | **Fixed** |
| #24-25 bill series | **Fixed** - location code from the user; purchases GP, sales DC; continues after imported numbers |
| #26 bill date UTC | **Fixed** - IST date |
| #27-31 load sheet checks | **Fixed** |
| #32-35 partner checks | **Fixed** (delete blocked while on bills / van orders) |
| #36-37 bill-no rename | **Fixed** - `XX/TYPE/FYFY/NUMBER`, max 40 |
| #38-40 impossible dates | **Fixed** |
| #41 User Master users could not sign in | **Fixed** - they sign in as godown at their location |
| #42 imported bills in Update Bill pages | **Fixed** - bill-no can be changed; status stays "finished" (old bills have no confirm step) |
| #47 only latest 100 weighments | **Fixed** - 500 |
| #43 weighment does not change stock | **Open - needs a business decision** (legacy stock comes from ledger/van sheets) |
| #44 / #45 / #46 missing Dec 1-9 bills, stale stock snapshot, no legs on imported bills | **Open - need the legacy export file** (not available from a browser) |
| #48 misc | **Not a defect** (vague / by design) |

## Access control and security
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 1 | H | Godown (entry-only) role can open the dashboard, which shows van profit | `GET /wms-trans/dashboard` as godown -> 200 with `profit` |
| 2 | H | Godown can read van Profit/Loss reports | `GET /wms/van/reports/monthly` as godown -> 200 |
| 3 | H | Godown can download the vendor-wise purchase register (all locations) | `GET /wms-trans/reports/partywise/download` as godown -> 200 |
| 4 | H | User Master API returns every user's password in readable form (reversible encryption) | `GET /wms-trans/user-master` -> `password` field filled |
| 5 | M | Weak passwords accepted in User Master (`123456`, min length 6 only) | `POST /wms-trans/user-master` -> 201 |
| 6 | L | Login token kept in localStorage (readable by any XSS) | `localStorage.claritas_token` |
| 7 | M | No change-password and no logout revocation: a stolen 8 h token cannot be cancelled | auth routes only have login and me |

## Stored HTML / unvalidated text
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 8 | M | Vehicle number accepts HTML (`<b>QA</b>`) | saved as `<B>QA</B>` |
| 9 | M | Supervisor name is free text, not checked against the supervisor list (`<script>x</script>` saved) | weighment id 37 |
| 10 | M | Business Partner name accepts `<script>` | 201 |
| 11 | M | User Master user name accepts HTML | 201 |

## Server errors (HTTP 500 instead of a clear message)
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 12 | M | Vehicle number of 200 characters -> 500 | POST /wms/weighments |
| 13 | M | Gross weight 1e15 -> 500 | POST /wms/weighments |
| 14 | M | Conversion weight 1e15 -> 500 | POST /wms/conversions |
| 15 | M | Load sheet with impossible date `2026-02-31` -> 500 | POST /wms/load-sheets |
| 16 | M | Non-numeric id on 8 WMS Trans routes (partners, users, groups, group-items, bale-users, net-entry-items, delete-bale, configuration) -> 500 instead of 404 | `DELETE .../abc` (WMS routes already guard this) |
| 17 | L | `PUT /wms-trans/business-partners/abc` and `PUT /wms-trans/bills/abc/bill-no` -> 500 | `Unknown column 'NaN'` |

## Weighment data integrity
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 18 | H | Negative material weight on an item line is saved (-1.00) | wms_weighment_items |
| 19 | H | Item weights are not reconciled with gross - tare (item of 99999 kg on a 3000 kg load; two items of 2000 on a 3000 net) | accepted, 201 |
| 20 | M | Unknown material name is saved (`NO SUCH MATERIAL ZZZ`) | 201 |
| 21 | M | Sales weighment saved with no customer | 201 |
| 22 | M | Remarks longer than 500 are silently cut | 5000 -> 500 chars |
| 23 | L | E-way bill number longer than 30 is silently cut | 500 -> 30 chars |

## Bill numbering and dates
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 24 | H | Every new bill is numbered `BH/GP/...` (Bhosari) whatever the location the user works in | `wms.service.js` hard-codes `BH/GP`; DB: all 39 live bills `BH/GP` |
| 25 | H | Sales bills also use `GP`; the old system uses DC / IN series for sales | DB: Sales bills `BH/GP/...` |
| 26 | M | Bill date is the UTC date (DB session time zone +00:00): bills made 00:00-05:30 IST are dated the previous day in reports | `DATE(created_at)` in report queries |

## Load sheet
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 27 | M | Load dates `1900-01-01` and `2031-12-16` accepted | 201 |
| 28 | M | Lorry number of 300 characters silently cut to 30 | DB length 30 |
| 29 | M | Bank account number accepts letters | `ABCDEFG` saved |
| 30 | M | Invalid IFSC accepted | `ZZZ` saved |
| 31 | H | Duplicate invoice number accepted | `QA/DUP/1` twice |

## Business partner
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 32 | M | 400-character party name accepted (silently cut to 150) | 201 |
| 33 | M | GSTIN whose PAN part differs from the PAN field accepted | 201 |
| 34 | L | Bank account number accepts letters/symbols | 201 |
| 35 | M | A partner can be deleted while bills still point to it | bill keeps a dangling `partner_id` |

## Update Bill No
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 36 | M | A 200-character bill number accepted | 200 |
| 37 | H | Any text accepted as bill number (breaks the number sequence, which reads the part after the last `/`) | `garbage no format` saved |

## Parameter validation
| # | Sev | Bug | Evidence |
|---|-----|-----|----------|
| 38 | L | Report date `2026-02-30` accepted (empty result) | 200 |
| 39 | L | Stock `asOf=not-a-date` accepted and ignored | 200 |
| 40 | L | Van monthly report `month=2026-13` accepted | 200 |

## Functional gaps against the old system
| # | Sev | Bug |
|---|-----|-----|
| 41 | H | Users made in User Master cannot sign in; Inactive status has no effect (two separate user tables) |
| 42 | M | Update Bill No / Update Bill Status only find bills made in the WMS tab, not the imported bills |
| 43 | H | Weighments do not change stock (purchase does not add, sale does not subtract) |
| 44 | H | Bills of 1-9 Dec 2026 are missing (only 10-15 Dec imported) |
| 45 | H | Stock Report is an old snapshot: 130 of 302 location/material rows differ from the live old system |
| 46 | M | Imported bills have no weighing legs, so Detail > Legs is empty for them |
| 47 | L | WMS tab bill list shows only the latest 100 bills |
| 48 | L | Load sheets: no uniqueness or format checks on invoice number, vehicle no (`vehNo` is a number) |

Test data created during this pass was deleted (QA weighments, load sheets, partners, users).
