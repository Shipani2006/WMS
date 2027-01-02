# Weighbridge agent

Reads one weighbridge indicator and serves its live weight to the Claritas API.

## Why it exists

The indicator is cabled to the PC standing beside the weighbridge. The API
server lives elsewhere, and a browser cannot open a serial port at all, so
neither can read the scale directly. This agent sits on that PC, keeps the
latest weight, and hands it over on request.

```
indicator --RS-232/TCP--> weighbridge PC
                          └── agent (this) ──HTTP──> Claritas API ──> browser
```

One agent per bridge, each on its own port.

## Until it is connected

With no agent configured the API **invents** a weight and marks it
`simulated: true`. Weighment Entry then shows a red TEST WEIGHT strip that stays
until the entry is cleared. Nothing stops such a bill being saved, so connect
the hardware before going live, or set `WEIGHBRIDGE_ALLOW_SIMULATED=false`.

## First: what is the indicator saying?

Every make of indicator sends its weight in its own format, so before the agent
can read one you have to see what it actually sends. `sniff.js` does that and
nothing else: it opens the port, prints the bytes as text and as hex, and says
whether the agent's default `--pattern` can read them.

```bash
cd tools/weighbridge-agent
npm install

node sniff.js                          # list the serial ports and stop
node sniff.js --serial COM3            # listen at 9600 8N1 for 15 seconds
node sniff.js --serial COM3 --baud 4800 --databits 7 --parity even
```

Nothing printed means the baud rate is wrong, the indicator prints only when
PRINT is pressed, or the cable is not carrying data. Unreadable characters
almost always mean the baud rate is wrong; try 4800, then 19200, then 2400.

Once it prints clean lines, compare the number it found with the indicator's
own display. A number ten times too big wants `--scale 0.1`, ten times too
small wants `--scale 10`, and anything else wants a `--pattern` written for
that indicator.

## Running it

```bash
cd tools/weighbridge-agent
npm install                                   # only needed for --serial

node agent.js --serial COM3 --baud 9600 --port 9000
node agent.js --tcp 10.0.0.50:4001 --port 9000
node agent.js --demo --port 9000              # no hardware, for wiring the app up
```

| Flag | Default | What it does |
|---|---|---|
| `--serial <port>` | — | Serial device: `COM3`, `/dev/ttyUSB0` |
| `--baud <n>` | 9600 | Serial speed; check the indicator manual |
| `--tcp <host:port>` | — | Indicator that serves over the network instead |
| `--demo` | — | Invents a settling load; no hardware needed |
| `--port <n>` | 9000 | Port this agent listens on |
| `--stable-reads <n>` | 3 | Identical readings needed before a weight counts |
| `--stale-ms <n>` | 10000 | Older than this and `/reading` returns 503 |
| `--pattern <regex>` | `([+-]?\d+(?:\.\d+)?)\s*(?:kg\|KG)?` | First group is the number |
| `--cameras <urls>` | — | Comma-separated camera snapshot URLs, in order |
| `--snapshot-timeout-ms <n>` | 5000 | How long to wait for a still |

### Stability

An indicator streams continuously and the number wobbles while the lorry
settles. A value is accepted only after it repeats `--stable-reads` times, and
`/reading` answers 503 until then, so a weight is never taken mid-settle.

### A different indicator format

Watch the raw stream first:

```bash
node -e "const{SerialPort}=require('serialport');new SerialPort({path:'COM3',baudRate:9600}).on('data',d=>console.log(JSON.stringify(d.toString())))"
```

Then pass a `--pattern` whose **first capture group** is the number. For a
`ST,GS,+001234kg` style indicator:

```bash
node agent.js --serial COM3 --pattern "ST,GS,([+-]?\d+(?:\.\d+)?)" --port 9000
```

## Cameras

The cameras share this PC's network; the API usually cannot reach them. So the
agent fetches each still and the API asks the agent:

```
cameras --LAN--> weighbridge PC (agent) --HTTP--> API --> browser
```

```bash
node agent.js --serial COM3 --port 9000 \
  --cameras "http://192.168.1.64/ISAPI/Streaming/channels/101/picture,http://192.168.1.65/cgi-bin/snapshot.cgi"
```

Order matters: the first URL is camera 1, the second camera 2, and so on. Give
the URL the camera serves a **still JPEG** on, not its video stream. Most makes
offer one:

| Make | Usual snapshot path |
|---|---|
| Hikvision | `/ISAPI/Streaming/channels/101/picture` |
| Dahua | `/cgi-bin/snapshot.cgi?channel=1` |
| CP Plus | `/cgi-bin/snapshot.cgi` |
| ONVIF generic | `/onvif-http/snapshot` |

Test one before wiring it up — if this returns a JPEG, the agent will too:

```bash
curl -o test.jpg "http://192.168.1.64/ISAPI/Streaming/channels/101/picture"
```

A camera needing a login takes it in the URL (`http://user:pass@host/...`).
Give those cameras an account that can only view.

**A camera that is down never stops a weighing.** The weight is still taken and
the screen says which camera failed.

Photos are taken when the weight is read — the moment the lorry is on the
bridge — and are attached to the bill when it is saved. Shots from an entry
that was abandoned are swept after `WEIGHBRIDGE_PHOTO_ORPHAN_HOURS` (24).

## https

The server's address is `https://...` on a real install, and the certificate on an office
network is self-signed, so the agent has to be told to trust it. Copy `server/certs/server.crt`
from the server PC and name it:

    node agent.js --serial COM3 --baud 9600 --server https://wms.claritas.local \
                  --key-file key.txt --ca-file server.crt

Without `--ca-file` the link fails with `DEPTH_ZERO_SELF_SIGNED_CERT`. There is no switch to
skip the check, on purpose: an agent that trusts any certificate is an agent whose weights
anyone on the network can rewrite.

If the server calls the agent instead (the older `WEIGHBRIDGE_AGENTS` arrangement), this agent
can serve https on its own port with `--tls-key` and `--tls-cert`, and the server PC needs
`NODE_EXTRA_CA_CERTS` pointing at the agent's certificate. The agent dialling out is simpler.

Cameras usually speak plain http. Keep them on a segment the office cannot reach, and give
them a password used nowhere else.

## Endpoints

```
GET /reading       200  { "weight": 12040, "stable": true, "at": "...", "raw": "+0012040 kg" }
                   503  { "error": "no reading from the indicator yet" }
GET /health        200  { "ok": true, "source": "serial", "lastAt": "...", "fresh": true }
GET /cameras       200  { "count": 2 }
GET /snapshot/1    200  (image/jpeg)
                   404  { "error": "no camera 1 is configured on this agent" }
                   502  { "error": "camera 1: HTTP 401" }
```

## Pointing the API at it

In `server/.env`:

```ini
WEIGHBRIDGE_AGENTS={"Weighment One":"http://10.0.0.21:9000","Weighment Two":"http://10.0.0.22:9000"}
WEIGHBRIDGE_TIMEOUT_MS=4000
WEIGHBRIDGE_ALLOW_SIMULATED=false
```

`WEIGHBRIDGE_ALLOW_SIMULATED=false` is what you want in production: a bridge
whose agent is down then refuses the reading with a 503 instead of inventing a
number. Leave it unset in development.

Bridge names must match the app's exactly — currently `Weighment One` and
`Weighment Two` (`BRIDGES` in `server/src/modules/wms/wms.service.js`).

## How a photo reaches the bill

Nobody presses anything. With the cameras configured:

1. The four boxes on Weighment Entry show **what the cameras see right now**,
   marked LIVE, so the lorry can be lined up.
2. **Get Weight** reads the indicator and photographs the vehicle in the same
   moment. Those boxes freeze to the shots taken; the rest stay live.
3. **Finish** attaches the shots to the bill.

Photos from an entry that was never saved are swept after 24 hours.

## Adding a photo by hand

This is the fallback, not the normal path. A bridge with no camera yet, or one
whose camera failed, can still get a real picture onto the bill: click any of
the four boxes and choose a file — a phone photo copied to the PC, or a still saved from the DVR.

It is stored exactly like a captured shot, so the bill, the print and the
24-hour sweep treat the two alike. Click a filled box again to replace it.

Only JPEG and PNG are taken, up to 10 MB, and the check is on the file's real
bytes: renaming `notes.txt` to `photo.jpg` is refused. Photos cannot be changed
once the bill is saved.

## Checking it on site

`check.js` tests the indicator and every camera and says in plain words what
works. It only reads; it changes nothing.

```bash
node check.js                              # the agent on this PC
node check.js --agent http://10.0.0.21:9000  # an agent on another PC
node check.js --watch                      # live weight, until Ctrl+C
```

A good result:

```
  OK  the agent is running, reading from: serial
  OK  the indicator is sending a weight: 12040 kg
      raw line from the device: "+0012040 kg"
  OK  the reading is fresh (0.2 seconds old)
  OK  2 camera(s) configured
  OK  camera 1: a picture arrived (84.2 kB, JPEG)
  OK  camera 2: a picture arrived (91.7 kB, JPEG)

Everything checked out.
```

It fails loudly on the things that matter: demo mode still on, no weight from
the indicator, a camera that refuses the login or cannot be reached, and two
cameras that look like the same URL twice.

### Watching a real weighing

`node check.js --watch` prints the weight twice a second with the raw line from
the indicator. Drive a lorry on and off: the number should follow it and then
hold. If it never holds, raise `--stable-reads`; if it holds at the wrong
value, the `--pattern` is picking up the wrong number on the line.

## Keeping it running

The agent must start with the weighbridge PC. On Windows, run it as a service:

```powershell
npm install -g node-windows   # or use NSSM, or a Task Scheduler task at logon
```

Check it with `curl http://localhost:9000/health` from the weighbridge PC
itself, then from the API server, which proves the firewall allows the port.

## What has been tested

The agent, and the API's four paths through it, were tested against the demo
source: agent reachable, no agent configured, agent configured but down, and
both failure cases with `WEIGHBRIDGE_ALLOW_SIMULATED=false`.

The camera path was tested the same way, against stand-in cameras serving
JPEGs: capture on both legs, the four boxes filling on screen, attaching to a
bill, the sweep of an abandoned entry, and photos following a deleted bill.

**It has not been tested against a real indicator or a real camera.** The
serial path, the default pattern and the snapshot URLs above are written from
the common formats and need checking against your actual devices.
