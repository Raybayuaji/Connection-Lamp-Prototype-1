# Printing for real

Today the booth prints to `MockPrinter`. It runs the real ESC/POS encoder and
the on-screen animation, then throws the bytes away. **Nothing here has been
tested on a physical printer yet.** This page is the plan for that step.

## What already exists

```
strip (1-bit bitmap) ──> Printer.print(job) ──> MockPrinter ──> encodeEscPos() ──> bytes, dropped
                                           └──> your printer ─> encodeEscPos() ──> bytes, sent
```

- `src/printer/types.ts`: the `Printer` interface. One method, `print(job, { onProgress, signal })`.
- `src/printer/escpos.ts`: bitmap to bytes. Unit-tested byte by byte.
- `src/printer/mock.ts`: the stand-in.
- `src/main.ts`: `const printer: Printer = new MockPrinter()` is the line to swap.

| Bytes | Command | Why |
| --- | --- | --- |
| `1B 40` | `ESC @` | reset |
| `1B 61 00` | `ESC a 0` | align left |
| `1D 76 30 00 xL xH yL yH …` | `GS v 0` | raster band, up to 128 rows, repeated |
| `1B 64 05` | `ESC d 5` | feed past the tear bar (58 mm default) |
| `1D 56 42 00` | `GS V 66 0` | feed and partial cut (80 mm default) |

Epson lists `GS v 0` as [obsolete](https://download4.epson.biz/sec_pubs/pos/reference_en/escpos/gs_lv_0.html)
in favour of `GS ( L`. It is used here anyway because it is the raster command
that inexpensive ESC/POS clones generally understand. If a newer Epson refuses it,
add a `GS ( L` variant to `escpos.ts`.

## Step 1: check the printer before writing any code

Open the booth's settings, pick the paper width, and click **Download ESC/POS
test print (.bin)**. It contains smileys, no guest photos. Send it raw:

```sh
# Linux / Raspberry Pi
sudo sh -c 'cat struk-muka-test-58mm.bin > /dev/usb/lp0'

# macOS, after adding the printer (find its name with: lpstat -p)
lp -d PRINTER_NAME -o raw struk-muka-test-58mm.bin

# Windows cmd, after sharing the printer as "receipt"
copy /b struk-muka-test-58mm.bin \\localhost\receipt
```

- A good picture means encoder, width and cutter are all fine.
- Pages of garbage text mean the printer does not speak ESC/POS raster.
- A picture that shears or stops halfway points to a small buffer. Lower
  `bandRows`, or send slower.
- Too dark: lower the contrast setting, or the density in the printer's own setup.

## Step 2: choose a connection

| | Web Serial | WebUSB | Raspberry Pi print server |
| --- | --- | --- | --- |
| Printer must be | a serial port: RS-232, USB "virtual COM", or paired Bluetooth serial | any USB printer | any USB printer |
| Chrome / Edge, laptop | yes | yes, but see Windows | yes |
| Chrome on Android | [since 148](https://web.dev/blog/web-platform-05-2026) | yes, with a USB-OTG cable | yes |
| Firefox | [desktop, since 151](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/), behind an add-on prompt | no | yes |
| Safari / iPad | no | no | **yes** |
| Main trap | Most cheap USB printers show up as printers, not serial ports, so they never appear in the picker | On Windows the [system printer driver holds the device](https://github.com/NielsLeenheer/WebUSBReceiptPrinter); you must replace it with WinUSB | One more box to power, network and set up |
| Extra hardware | none | none | Pi, SD card, power supply |
| New code | about 40 lines | about 50 lines | about 30 lines, plus a small server |

**Recommendation**

- Mac, Linux or Chromebook with a USB printer: **WebUSB**.
- Printer with a real serial or virtual COM port: **Web Serial**. It is the simplest API.
- iPad, or a Windows laptop whose drivers you would rather leave alone: **Raspberry Pi**.

### Web Serial sketch (untested)

```ts
export class WebSerialPrinter implements Printer {
  readonly name = 'Web Serial';
  constructor(private port: SerialPort) {} // from navigator.serial.requestPort(), in a click handler

  async print({ bitmap, paper }: PrintJob, { onProgress, signal }: PrintOptions = {}) {
    const bytes = encodeEscPos(bitmap, { cut: DEFAULT_CUT[paper] });
    if (!this.port.writable) await this.port.open({ baudRate: 115200, flowControl: 'hardware' });
    const writer = this.port.writable!.getWriter();
    try {
      for (let i = 0; i < bytes.length; i += 1024) {
        signal?.throwIfAborted();
        await writer.write(bytes.subarray(i, i + 1024));
        onProgress?.(Math.min(bitmap.height, Math.round((i / bytes.length) * bitmap.height)), bitmap.height);
      }
      onProgress?.(bitmap.height, bitmap.height);
    } finally {
      writer.releaseLock();
    }
  }
}
```

Check the baud rate on the printer's self-test page. At 9600 baud a 58 mm strip
takes about two minutes. Browser typings: `npm i -D @types/w3c-web-serial`.

### WebUSB sketch (untested)

Same shape. `navigator.usb.requestDevice({ filters: [{ classCode: 7 }] })`, then
`open()`, `selectConfiguration(1)`, `claimInterface(n)`, and
`transferOut(endpoint, chunk)` on the bulk OUT endpoint. Read the interface and
endpoint numbers from `device.configuration`; do not hard-code them. On Linux
you may need a udev rule, and to stop the `usblp` driver from holding the printer.

### Raspberry Pi sketch (untested)

The Pi accepts bytes and writes them to `/dev/usb/lp0`:

```python
# POST /print with the ESC/POS bytes as the body
class Handler(SimpleHTTPRequestHandler):       # also serves the built booth from ./dist
    def do_POST(self):
        job = self.rfile.read(int(self.headers["Content-Length"]))
        with open("/dev/usb/lp0", "wb") as printer:
            printer.write(job)
        self.send_response(204)
        self.end_headers()
```

- Serve the booth **from the Pi, over HTTPS**, with the printer endpoint on the
  same address. The camera needs HTTPS on a tablet, and one origin avoids CORS,
  mixed content, Chrome's
  [local network prompt](https://developer.chrome.com/blog/local-network-access),
  and this app's own Content-Security-Policy, which blocks every other host.
- Cap the body size, print one job at a time, and keep it off the venue's guest Wi-Fi.
- Photos then travel from the tablet to the Pi. The "photos stay on the device"
  promise becomes "photos stay on your own network"; do not log or store jobs.

## Decide before wiring it up

The mock prints *before* the guest chooses save or retake, as the on-screen flow
needs. With paper, every retake would waste a strip. I would keep the mock for the
animation and send the hardware job when the guest taps **Save** or **Done**.

Also handle what the mock never does: paper out, cover open, cable pulled.
`print()` should reject, and the booth should say so without losing the strip,
so that the PNG can still be saved.
