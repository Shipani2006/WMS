# Weighbridge connection

The agent (`tools/weighbridge-agent`) runs on each weighbridge PC, reads the scale and cameras, and opens a
connection out to the WMS server. Run **one** server process: the live connections are held in memory.

## Set up a PC

1. On the server: `npm run agents -- add ARCTRD172 BH one` (PC name, godown code, scale one or two). The key is shown once.
2. On the PC: install Node.js 18 or newer, copy `tools/weighbridge-agent`, run `npm install`, save the key as `key.txt`.
3. Find out what the indicator sends, before anything else: `node sniff.js` lists the COM ports,
   `node sniff.js --serial COM3` prints what comes out of one. No output means the baud rate is wrong
   or the indicator only prints on demand; unreadable characters mean the baud rate is wrong. The number
   it reads must match the indicator's own display, otherwise the agent needs `--scale` or a `--pattern`.
4. Write the options on one line in `agent-args.txt`:

       --serial COM3 --baud 9600 --server https://YOUR-WMS-ADDRESS --key-file key.txt --cameras "http://USER:PASS@CAM1/...,http://USER:PASS@CAM2/..."

5. Test with `node agent.js ...` and, in a second window, `node check.js`.
6. Start with Windows: `powershell -ExecutionPolicy Bypass -File install-autostart.ps1` (administrator).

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

Without it, every password, token and camera snapshot crosses the office network in the
clear. There are two ways to get it; pick one.

### A. The server holds the certificate (simplest, no extra software)

On an office network there is no public name for Let's Encrypt to answer for, so the
certificate is self-signed. Make one on the server PC:

    cd server
    npm run cert:make

It writes `certs/server.key` and `certs/server.crt`, valid 825 days, naming `localhost`,
this PC's name and its LAN addresses. Add other names with `--host`:

    npm run cert:make -- --host wms.claritas.local --host 192.168.1.5

Put the two lines it prints into `server/.env`, and point `CLIENT_URL` at the https
address:

    HTTPS_KEY_FILE=certs/server.key
    HTTPS_CERT_FILE=certs/server.crt
    CLIENT_URL=https://wms.claritas.local
    HTTPS_REDIRECT_PORT=5101

`HTTPS_REDIRECT_PORT` is optional: a plain-http port that answers every request with a
redirect to the https address, so old bookmarks still land in the right place.

Restart the server. It prints the certificate's expiry on every start, and warns for the
last 30 days — renew with the same command before it runs out, or the weighbridges stop.

**On every PC that opens WMS**, install `server/certs/server.crt` as a trusted root, or the
browser shows a warning on every visit. On Windows: double-click the file, Install
Certificate, Local Machine, "Place all certificates in the following store", Trusted Root
Certification Authorities. The traffic is encrypted either way; this only removes the
warning.

### B. A reverse proxy holds the certificate

Leave `HTTPS_KEY_FILE` and `HTTPS_CERT_FILE` blank, set `TRUST_PROXY=true`, and allow
WebSocket upgrades on `/api/weighbridge/agent`. For nginx:

    location /api/weighbridge/agent {
        proxy_pass http://127.0.0.1:5100;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 60s;
    }

    location / {
        proxy_pass http://127.0.0.1:5100;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

### The weighbridge agents

An agent dials the server, so it has to trust the certificate. Copy `server.crt` to the
weighbridge PC and name it:

    node agent.js --serial COM3 --baud 9600 --server https://wms.claritas.local \
                  --key-file key.txt --ca-file server.crt

There is deliberately no switch to skip the check. An agent that accepts any certificate
is an agent whose weights anyone on the network can rewrite.

`install-autostart.ps1` takes the same arguments, so add `--ca-file` there too.

In the older arrangement, where the server calls the agent instead, the agent can serve
https itself with `--tls-key` and `--tls-cert`, and the server PC needs
`NODE_EXTRA_CA_CERTS` pointing at the agent's certificate. The agent dialling out is
simpler; prefer it.

### Cameras

Most IP cameras only offer http, or https with a certificate of their own. Keep them on a
network segment the office cannot reach, and never give a camera a password that is used
anywhere else. If a camera does serve https with its own certificate, start the agent with
`NODE_EXTRA_CA_CERTS` pointing at it.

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
