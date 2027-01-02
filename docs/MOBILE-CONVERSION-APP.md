# Building the bale conversion app

For the team writing the phone app. It covers only what is different about a phone;
the API itself is in [API-HANDOVER.md](API-HANDOVER.md), and the live, always-current
reference is at `GET /api/v1/docs` and `GET /api/v1/openapi.json` on the server.

---

## 1. What the app does

An operator stands on the godown floor with loose material in front of them. They
pick what they are baling, say how many kilos, and the press turns it into bales. The
app records that. From the moment it is recorded it is in this application's **Bale
Conversion Report**, **Stock Report** and **Delete Bale** screen, under the same rules
as the web Conversion screen. There is no file to send and no nightly job.

The app never calculates stock itself. The server is the only place that knows what is
on the floor, because the web app is spending the same stock at the same time.

## 2. The whole flow, in five calls

```
GET    /api/v1/whoami                  which godown is this phone?
GET    /api/v1/conversions/options     fills both boxes of the screen
POST   /api/v1/conversions             records one          (Idempotency-Key)
GET    /api/v1/conversions             the day's list
DELETE /api/v1/conversions/{id}        undo a mistake
```

Every call carries the key:

```
X-API-Key: wmsk_...
```

### `GET /conversions/options` — one call fills the screen

```json
{
  "fromMaterials": [ { "materialName": "1001-LOCAL BOX", "available": 22072 } ],
  "toMaterials":  [ "1100-LOCAL BOX BALE", "5100-COLOUR RECORD /SIZE BALE" ]
}
```

`fromMaterials` holds **only what there is stock of at this godown right now**, with
the kilos. Show `available` next to each one: an operator who can see 22,072 kg will
not try to bale 30,000. Call it again after every save, because the figure moves when
the web app saves too.

### `POST /conversions`

```json
{ "toMaterial": "1100-LOCAL BOX BALE",
  "items": [ { "materialName": "1001-LOCAL BOX", "weight": 500 } ] }
```

Several `items` are allowed when one bale is made of more than one material. The
answer carries the bill number **this application issues** — the app must not invent
one:

```json
{ "item": { "id": 25, "billNo": "BH/ASM/2627/0004", "weight": 500,
            "toMaterial": "1100-LOCAL BOX BALE" } }
```

## 3. The phone part: a lost answer is not a lost conversion

A godown has bad signal. The request leaves the phone, the server records it, and the
reply dies on the way back. The phone cannot tell that from a request that never
arrived — and if it simply retries, the godown has baled 500 kg twice on paper.

So **`Idempotency-Key` is required** on `POST /conversions` and `POST /bales`. Not
optional, not a nicety: the call is refused without one.

```
Idempotency-Key: 8f3c1b9e-5a2d-4e77-9c10-2b7a4f6d1e03
```

The rules, which we test on every build:

| | |
|---|---|
| One key per conversion | Generate it when the operator presses Save, **not** per attempt |
| Keep it for every retry of that conversion | Same key → the first answer comes back, with the same bill number |
| Never reuse it for a different conversion | Same key, different body → `409`, because that is a bug in the app |
| No key at all | `400` |

**Build the offline queue around this.** Write `{ body, idempotencyKey }` to the
phone's own storage when the operator saves, show it as pending, and drain the queue
whenever there is signal. Replaying the whole queue after a crash is safe — that is
the entire point of the key. Keep each key for at least 24 hours.

## 4. Sharing the floor with the web app

Both applications spend the same stock. The server settles it, not the app.

We tested this: the web app and the phone each converting 500 kg of the same material
at the same instant both succeeded, and the floor went down by exactly 1,000 kg — not
500. Then both tried to take 80% of what was left; **one got it and the other was
told, by name and by number, that the floor was short**:

```
409  Not enough stock: 1001-LOCAL BOX has 4215 kg, needs 16857 kg.
```

So:

- **Show that message to the operator.** It already names the material and both
  figures. Do not replace it with "Could not save".
- **A `409` is not a retry.** The queue must drop that item and tell the operator, or
  it will spin for ever. Only `5xx` and network failures are worth retrying.
- `503 The system is busy. Try again.` **is** worth retrying — the stock was locked by
  another save that was still finishing. Back off a second and send the same
  `Idempotency-Key`.

## 5. What the key may do

Scopes are `module.ACTION`. A key gets the least it needs:

| Scope | Lets the app |
|---|---|
| `masters.READ` | read the godown list and the bale presses |
| `stock.READ` | see what is on the floor |
| `conversions.READ` | read options and the day's list |
| `conversions.CREATE` | record one |
| `conversions.DELETE` | undo one |
| `bales.READ` `bales.CREATE` `bales.DELETE` | scan stickers, if the app does that |

A key is **pinned to one godown by the server**. It is not a parameter the app sends.
We tested a Bhosari key asking for Madhavaram: it got a Bhosari bill. A key also
cannot read, undo or even see another godown's work — another godown's conversion id
comes back `404`, not `403`, so a key cannot map what it may not touch.

Minting one, on the server:

```
npm run agents -- ...                        # weighbridge agents, unrelated
node scripts/api-key.js new "Conversion app - Bhosari phone 1" 10 \
  "masters.READ,stock.READ,conversions.READ,conversions.CREATE,conversions.DELETE"
```

**The key is shown once.** Only its SHA-256 is stored.

### One key per phone

Do not ship a key inside the APK. Anyone can unzip an APK. Mint one key per handset,
named for that handset, and enter it once on first run. When a phone is lost, revoke
that one key:

```
node scripts/api-key.js revoke <id>
```

It stops working within 15 seconds and no other phone is disturbed. `scripts/api-key.js list`
shows the call count and when each was last used, which is how you spot a phone that
has gone quiet or one that is being used from somewhere it should not be.

## 6. Undo

`DELETE /conversions/{id}` takes a conversion back out and the bales it made leave the
stock again. It is **refused with `409`** once those bales have been sold or put on a
bill — by then it is history, not a typo.

Offer it only for today's work. `GET /conversions` returns `deletable` on each row;
hide the button when it is false.

## 7. Scanning stickers (optional)

A phone has a camera, so it is the natural QR reader. `POST /bales` takes the 40
characters exactly as the scanner read them:

```
1-5 bale number · 6-10 material id · 11-18 weight kg · 19-25 machine code
26-35 date · 36-40 time
```

The server refuses anything that cannot be true: not 40 characters, a date that is not
on the calendar, a time that is not on the clock, a sticker dated after today, a
weight that is not plain digits, a material that is not in the Item Master, a press
that belongs to another godown, or a sticker that has already been scanned. Show the
message as it comes — each one says what to do about it.

`DELETE /bales/{id}` removes a mis-scan so the sticker can be read again.

## 8. Before you ship

- [ ] A key per handset, none in the APK, and revoking one proven on a spare phone
- [ ] `Idempotency-Key` generated at Save, kept across retries, kept across a restart
- [ ] The queue drops `4xx` and retries `5xx` and network failures only
- [ ] `409 Not enough stock` shown to the operator in full
- [ ] `available` shown beside every material, refreshed after each save
- [ ] HTTPS. A key on plain HTTP over godown Wi-Fi is a key anybody can take
- [ ] Tried with the phone in flight mode: save three, turn signal on, exactly three appear

## 9. What the server guarantees you

`/api/v1` is a promise. Once your app ships, a path is not moved and a field is not
renamed; a breaking change becomes `/api/v2`. `server/tests/v1.test.mjs` holds us to
it — 43 cases covering every rule in this document, including the two-at-once stock
test and the replay test. Run it with `npm run test:v1`.
