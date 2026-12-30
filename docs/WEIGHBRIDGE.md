# Weighbridge connection

The agent (`tools/weighbridge-agent`) runs on each weighbridge PC, reads the scale and cameras, and opens a
connection out to the WMS server. Run **one** server process: the live connections are held in memory.

## Set up a PC

1. On the server: `npm run agents -- add ARCTRD172 BH one` (PC name, godown code, scale one or two). The key is shown once.
2. On the PC: install Node.js 18 or newer, copy `tools/weighbridge-agent`, run `npm install`, save the key as `key.txt`.
3. Write the options on one line in `agent-args.txt`:

       --serial COM3 --baud 9600 --server https://YOUR-WMS-ADDRESS --key-file key.txt --cameras "http://USER:PASS@CAM1/...,http://USER:PASS@CAM2/..."

4. Test with `node agent.js ...` and, in a second window, `node check.js`.
5. Start with Windows: `powershell -ExecutionPolicy Bypass -File install-autostart.ps1` (administrator).

| Option | Default | Use |
|---|---|---|
| `--scale` | 1 | multiplies the reading (second scale: confirm with a known weight) |
| `--pattern` | first number | finds the weight when the line has other numbers |
| `--stable-reads` | 3 | equal readings before a weight is accepted |
| `--stale-ms` | 2000 | an older reading is refused (cable out) |
| `--port` | 9000 | local port for `check.js`; a second agent on the PC needs its own |
| `--mark-simulated` | off | for the simulator only |

Write `@` in a camera password as `%40`. Never commit keys or camera passwords.

## https

Put the server behind a reverse proxy with a certificate and allow WebSocket upgrades on
`/api/weighbridge/agent`. For nginx:

    location /api/weighbridge/agent {
        proxy_pass http://127.0.0.1:5100;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 60s;
    }

## Photo backup

Run `npm run photos:backup` daily (Windows Task Scheduler) with `PHOTO_BACKUP_DIR` on another disk.
To restore, copy that folder back to `WEIGHBRIDGE_PHOTO_DIR`.

## Trial beside the old WMS (one COM port)

Only one program can hold a COM port. Either:

- **Port sharing:** a tool such as com0com with hub4com copies the scale's port into two virtual ports,
  one for the old WMS and one for the agent. Weights can be compared lorry by lorry.
- **Time slots:** close the old WMS for agreed hours and run the agent. No extra software, but no side-by-side figures.

Do the nine checks of the developer guide, section 7, on the first real PC before any real bill.

## Try without hardware

    cd tools/weighbridge-agent
    npm test              # the agent against pretend devices
    npm run simulate      # pretend scale and cameras; control page http://localhost:8090
