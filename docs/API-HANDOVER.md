# Connecting to Claritas WMS — what to send the other team

Everything below is meant to be read by the developer of the other application.
Send them sections 1 to 6. Keep section 7 for yourself.

---

## 1. What this API is for

Claritas WMS holds the weighbridge, the stock and the bale conversions for every
godown. Your application records a conversion through this API; from that moment it
appears in the WMS **Bale Conversion Report**, **Stock Report** and **Delete Bale**,
under the same rules as the WMS Conversion screen. Nothing else is needed from you —
no file, no nightly job, no second entry.

## 2. Where it is

| | |
|---|---|
| Base address | `https://<your-server>/api/v1` |
| Documentation | `https://<your-server>/api/v1/docs` |
| Machine-readable | `https://<your-server>/api/v1/openapi.json` (OpenAPI 3.1) |

The documentation and the OpenAPI file are open — read them before you have a key.
Generate your client from the OpenAPI file rather than typing the field names.

## 3. How you sign in

Every call carries a key in a header:

```
X-API-Key: wmsk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

There is no login call and no token to refresh. The key is long-lived until it is
revoked.

**A key belongs to one godown.** Every call you make is pinned to that godown, so you
cannot read or change another one's stock, even by sending a different location in the
body. If you work at more than one godown, ask for one key per godown.

Check your key before anything else:

```
GET /api/v1/whoami
-> { "success": true, "message": "Key accepted.",
     "data": { "client": "...", "locationId": 10, "scopes": [...] } }
```

## 4. The calls

One API covers the whole application. Each call names the scope it needs.

| Method | Path | Scope | What it does |
|---|---|---|---|
| GET | `/whoami` | — | Checks the key, reports the godown and scopes |
| | **Masters** | | |
| GET | `/locations` | `masters.READ` | The godowns, and which one this key is for |
| GET | `/partners?kind=vendor\|customer&q=` | `masters.READ` | Vendors or customers |
| GET | `/materials` | `masters.READ` | Loose materials and the bale materials |
| GET | `/options` | `masters.READ` | Everything a weighment entry needs |
| | **Weighments** | | |
| GET | `/weighments?q=&kind=` | `weighments.READ` | Bills of this godown, newest first |
| GET | `/weighments/{id}` | `weighments.READ` | One bill with its materials |
| POST | `/weighments` | `weighments.CREATE` | Records a finished weighment |
| GET | `/sale-orders` | `weighments.READ` | Sale orders waiting |
| | **Stock** | | |
| GET | `/stock/loose` | `stock.READ` | Loose stock on hand |
| GET | `/stock/bales` | `stock.READ` | Bale stock on hand |
| | **Conversions** | | |
| GET | `/conversions` | `conversions.READ` | Conversions recorded here, newest first |
| GET | `/conversions/{billNo}` | `conversions.READ` | One conversion |
| POST | `/conversions` | `conversions.CREATE` | Records a conversion |
| | **Reports** | | |
| GET | `/reports/bills?from=&to=` | `reports.READ` | Bills between two dates |
| GET | `/reports/bills/{billNo}/legs` | `reports.READ` | Every weighing of one bill |
| GET | `/reports/activity?from=&to=` | `reports.READ` | One line per weighing |
| GET | `/reports/partywise?from=&to=` | `reports.READ` | Purchases by vendor and material |

### Scopes

Scopes are written `module.ACTION`, as Zoho writes them. `module.*` gives a whole
module and `*` gives everything. A call outside your key's scopes is refused with
**403**. Ask for the narrowest set that does your job.

Both writes — `POST /weighments` and `POST /conversions` — need an
`Idempotency-Key`; see section 5.

Every answer has the same shape:

```json
{ "success": true, "message": "Conversion recorded.", "data": { } }
```

A failure has `"success": false` and a `message` written to be shown to a person.
The HTTP status says what kind: **400** the request is wrong, **401** the key is
missing or dead, **403** the key lacks that scope, **404** not here, **409** it
clashes with what is stored, **429** too many calls, **503** busy — retry.

## 5. Recording a conversion

```http
POST /api/v1/conversions
X-API-Key: wmsk_…
Idempotency-Key: 9f1c-2026-12-29-0001
Content-Type: application/json

{
  "toMaterial": "1100-LOCAL BOX BALE",
  "items": [
    { "materialName": "1001-LOCAL BOX",      "weight": 500 },
    { "materialName": "3001-OLD NEWS PAPER", "weight": 300 }
  ]
}
```

```http
201 Created
{ "success": true, "message": "Conversion recorded.",
  "data": { "item": { "id": 41, "billNo": "BH/ASM/2627/0007",
                      "weight": 800, "toMaterial": "1100-LOCAL BOX BALE" } } }
```

`billNo` is issued by Claritas WMS. Store it: it is how the two systems refer to the
same conversion.

### Idempotency-Key is required

Pick one string per conversion and send it on **every retry of that same conversion**.

* Same key again → the first answer comes back unchanged. No second bill.
* Same key, different body → **409**. That is a mistake in the caller, not a retry.

Without this, one dropped connection becomes two bills and the stock goes wrong.

### Two refusals to expect

* **409 "Not enough stock"** — the weight asked for is more than the loose stock on
  hand. The body carries `data.shortage` with what is available against what was
  needed. Send `"allowShortage": true` only if a person has decided to go ahead.
* **400 on `toMaterial`** — it must match a bale material exactly. Read them from
  `GET /materials`; do not hard-code the list, it changes.

## 6. Limits and good manners

* **240 calls a minute** per key. Over that is 429.
* Weights are kilograms. At most 100 rows in one conversion, each above 0.
* On a **503**, wait a second and retry with the same Idempotency-Key — the stock was
  locked by another save, which is normal when a sale is going through at that moment.
* Every write is recorded against your client's name in the WMS audit log.

---

## 7. For the Claritas administrator only — not to be sent

### Making a key

From the `server` folder:

```
npm run api:key -- new "Conversion app - Bhosari" 10 conversions:read,conversions:write
```

The key is printed **once**. It is stored only as a SHA-256 hash, so it cannot be
looked up later. Lost key, new key.

* `10` is the location id (`1=CH 2=MV 3=KD 4=PD 5=CO 6=HA 7=TJ 8=DA 9=WG 10=BH 11=HY`).
* Scopes: `conversions:read`, `conversions:write`, or `*` for both.
* Give `conversions:write` only to an application that must record conversions.

`npm run api:key -- list` shows every client, its calls and when it was last used.
`npm run api:key -- revoke <id>` turns one off; it stops working within 15 seconds.

### Sending the key

Send it over something private — a password manager, or a phone call. **Not** in the
same email as the address, not in a group chat, not in a screenshot. If it goes
anywhere it should not have, revoke it and make another; nothing else breaks.

### Before you hand any of this out

1. **The server must be reachable from their network.** Today it runs on
   `localhost:5100` on one laptop. It has to sit somewhere both sides can reach —
   the office server, or a cloud host.
2. **It must be HTTPS.** An API key sent over plain `http://` can be read off the
   wire by anyone on the way. Over the public internet this is not optional.
3. **Migration 219 must have run** on the database the API points at. Without
   `wms_api_clients` no key can be made or checked.
