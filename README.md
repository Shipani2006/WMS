# Claritas WMS platform (base)

One platform with three sidebar tabs: **Dashboard**, **WMS** and **WMS Trans**.
This is only the base: login, roles, layout and three empty pages. WMS and WMS Trans are built on top of it.

## Stack
React 18 + Vite (client), Node + Express (server), MySQL.

## Quick start
```
npm run install:all
copy server\.env.example server\.env      # then fill in DB_PASSWORD, JWT_SECRET, SEED_ADMIN_PASSWORD
npm run db:setup                          # creates the database, tables and the admin user
npm run dev                               # API on :5100, app on :5174
```

## Structure
| Path | What |
|---|---|
| `client/src/config/menu.js` | The single list of pages and the 3 sidebar tabs. Add a page = add one entry here. |
| `client/src/modules/dashboard`, `wms`, `wms-trans` | The three (empty) pages. |
| `client/src/modules/auth` | Login. |
| `server/src/modules/` | API modules (`auth`, `audit-logs`, `health`). Register new ones in `server/src/app.js`. |
| `server/database/migrations/` | Numbered SQL files, applied in order by `npm run db:migrate`. Never edit an applied file; add a new one. |

## Roles
`admin`, `head`, `supervisor`, `godown` (see `server/src/config/roles.js` and `client/src/config/roles.js`).
`npm run db:seed` creates the `admin` user only.
