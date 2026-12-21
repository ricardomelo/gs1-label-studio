# ADR 0011 — Direct printing: a printer on USB from the browser, a network printer through `gs1ls`

| | |
|---|---|
| Status | **Proposed** (20 December 2026); the assessment's recommended option taken under the owner's rule, open to change |
| Decided by | backlog 3.8 (*Direct printing: WebUSB, Zebra Browser Print; a local agent for network printers*); ADR 0002 decision 6 named the three ways and left them for later; ADR 0009 made the local agent possible |

## 1. Context — what exists

- **The print files are made and proved**: ZPL, TSPL, EPL2, DPL, PPLA and PPLB, each read back through Labelary or
  Labelize (ADR 0002). Today the person downloads the file and sends it to the printer themselves (a copy to a shared
  printer, the maker's utility, `nc printer 9100`).
- **A label printer takes its language as raw bytes**: on USB through its bulk OUT endpoint (USB printer class 7),
  on a network through a TCP connection to port 9100 (*raw*, *JetDirect*), which every printer of these languages
  offers. Nothing is translated on the way, so a file printed directly is the same file the tests read back.
- **What a browser can reach**: WebUSB in Chromium browsers (Chrome, Edge, Opera, on desktops and Android), after the
  person picks the device in the browser's own dialog; not in Firefox nor Safari. No browser opens a TCP connection,
  so a network printer needs a program on the person's machine. `gs1ls serve` is that program already (ADR 0009):
  local, on 127.0.0.1, from the same core.
- **Zebra Browser Print** is Zebra's own agent (Windows and macOS) with a JavaScript library under Zebra's licence; it
  reaches Zebra printers only, and its protocol is that library's, not a published one.

## 2. Options

| | Option | For | Against |
|---|---|---|---|
| **A** (recommended) | **USB through WebUSB in the page, a network printer through `gs1ls`**: `gs1ls print` and `POST /v1/print` send a file to `host:9100`; the page's printer section sends the same file by USB or through `gs1ls serve` | every language, every maker; nothing new to install for USB in Chrome or Edge; the network path is the project's own agent, tested here against a fake printer; the bytes are those the download gives, so ADR 0002's proofs hold | USB needs a Chromium browser, and an operating system that lets the browser claim the printer (on Windows the maker's driver usually holds it: WinUSB or the network path instead); the network path needs `gs1ls` running |
| B | **Zebra Browser Print** | Zebra's users may have it; USB and network on Windows and macOS | Zebra printers only (ZPL), a library under another licence, a protocol the tests cannot exercise without Zebra's program |
| C | **Downloads only**, as now | no work | every label goes through a file and another program |

**Option A is taken**, under the owner's rule (the recommended option, open to change). B may follow if the owner
asks, once Zebra's licence has been read.

## 3. Decision

1. **The bytes are the download's.** Direct printing sends exactly the file the Download button gives (the print
   file in the profile's language, the test label), so every proof of ADR 0002 holds; the tests compare the bytes.
2. **`gs1ls print <file|-> --printer <host[:port]>`** (backlog 3.8 a) opens a TCP connection to the printer (port 9100
   unless named), writes the file and closes it; it waits at most `--timeout` seconds (10) for the connection.
3. **`POST /v1/print?printer=<host[:port]>`** in `gs1ls serve`, the file as the body, answers what was sent
   (`{ printer, bytes }`), 502 when the printer refuses the connection, 504 when it does not answer.
4. **Only the studio's pages may ask `gs1ls serve` to print.** A page on any site can make a browser send a request
   to 127.0.0.1; printing is the one route with an effect outside the machine (paper, and a connection to any host
   given). So `/v1/print` refuses a request whose `Origin` is not allowed (403); a request without `Origin` (a script,
   `curl`) is not a browser's and passes. Allowed: the published site (`https://ricardomelo.github.io`), the
   development servers on localhost, and any `--origin` named. The allowed origins get CORS headers on every route
   (and `Access-Control-Allow-Private-Network` on a preflight, which Chromium asks for before a public page reaches a
   local address); a body that is not JSON nor text makes the browser ask first.
5. **The page** (backlog 3.8 b): the printer section's *Send to printer*, by USB (WebUSB, the device the person
   picks; the first bulk OUT endpoint of its printer interface) or to a network printer through `gs1ls serve` at the
   address the person gives; offered only where it can work, and said why not otherwise.
6. **No native command without a test** (ADR 0002): direct printing adds no command; it only delivers the file.
7. **Portable printers** (backlog 8.29, 21 December 2026): two more ways in the page, both Chromium's and both only
   delivering the file. *Bluetooth*: Web Bluetooth to a Zebra printer's Bluetooth Low Energy parser service
   (`38eb4a80-c570-11e3-9507-0002a5d5c51b`), the file written to its "write to printer" characteristic
   (`…4a82…`) in writes of 182 bytes, in order, each acknowledged; other makes' Bluetooth LE services are not
   published alike, so they are not offered. *Serial port*: Web Serial at the speed the person chooses, which also
   lists a Bluetooth printer paired with the computer through its Serial Port Profile. Tested with both APIs stood
   in for; a first print on a physical printer is the owner's (3.9).

## 4. Consequences

- A label prints from the page without a file in between, on USB in Chromium browsers and on any network printer
  when `gs1ls serve` runs.
- What the printer then does is still for the physical tests (3.9).
