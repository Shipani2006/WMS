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

## Going live
1. `server/.env`: `NODE_ENV=production`, `CLIENT_URL` = the address people open, a database user that is not root (`server/database/create-app-user.sql`).
2. `npm run db:migrate`, `npm run build`, `npm start` - one server (port `PORT`) gives both the app and the API. Keep it running with a service manager.
3. Change the admin password: the key icon at the top right.
4. Backup: `npm run db:backup`. To run it every night at 9 PM (Windows, from the project folder):
   `schtasks /create /tn ClaritasBackup /sc daily /st 21:00 /tr "cmd /c cd /d %CD% && npm run db:backup"`
   Copy the backups to another disk or PC, and try restoring one.
5. No weighbridge is connected yet: "Get Weight" gives a test number. Do not bill real loads until `readWeighbridge` reads the indicator.
