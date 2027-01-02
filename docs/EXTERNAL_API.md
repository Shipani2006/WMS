# Claritas WMS: API for other applications

An application can **read** bills and stock with an API key. It cannot add or change anything.

## Get a key

Sign in as an administrator: **WMS Trans > Setting > API Keys > Create key**.
The key is shown once. You can limit it to one location, set an expiry, and revoke it at any time.

## Call the API

Send the key in the `X-API-Key` header. Replace `<server>` with the address of the WMS server.

| Call | Returns |
|---|---|
| `GET <server>/api/external/v1/bills?from=2026-12-01&to=2026-12-31` | Bills of the period (`from` and `to` are required) |
| `GET <server>/api/external/v1/stock?asOf=2026-12-31` | Loose and bale stock (`asOf` defaults to today) |

Add `&locationId=2` to get one location (a key limited to a location always gets its own).

```js
const res = await fetch(`${SERVER}/api/external/v1/stock`, { headers: { 'X-API-Key': process.env.WMS_API_KEY } });
const { data } = await res.json();
```

Replies are `{ success, message, data }`. `401`: key missing, wrong, expired or revoked. `429`: more than 60 calls in a minute.

## Keep the key safe

- Keep it on the other application's **server** (for example in `.env`), never in browser or mobile code.
- Use HTTPS when the call leaves your office network.
- Make one key per application.

## Setup (once)

Run `npm run db:migrate` in `server/` (it adds the `wms_api_keys` table), then restart the server.
