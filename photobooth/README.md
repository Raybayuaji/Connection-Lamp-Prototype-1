# Struk Muka

A photo booth in a browser tab. Guests tap, pose four times, and get a
thermal-receipt photo strip with an itemised bill for things like *OTW (masih
mandi) / On my way (in the shower)*. Vite, TypeScript, no backend.

*Struk* is a till receipt, *muka* is a face. Bayar pakai muka.

![Attract screen](docs/attract.png)
![A finished strip](docs/review.png)

The smiley is the fake camera feed used in the tests.

## Run it

You need Node 22.12 or newer (or 20.19+).

```sh
cd photobooth
npm install
npm start            # builds, then serves http://localhost:4173
```

**On a tablet**, a plain `http://192.168…` address will not work: browsers only
allow cameras on `https://` or `localhost`. Two ways around it:

- `npm run start:lan`, then open the `https://` Network address on the tablet and
  accept the self-signed certificate warning. Good for a try-out.
- For the party, put `dist/` (from `npm run build`) on any static HTTPS host.
  Paths are relative, so a subfolder is fine. The photos still never leave the tablet.

`npm run dev` is the live-reload version for working on it.

## Running the party

| Do this | How |
| --- | --- |
| Start | Tap anywhere, or Space |
| Cancel / back to start | Esc |
| Open settings | Shift+S, or hold the **top-left corner** for 1.5 s, on the start screen |
| Go fullscreen | Settings > Kiosk mode. It then re-enters fullscreen each time a guest starts |

Settings: event name, dithering, contrast, paper width, idle reset time. The
picture on the start screen updates live, so tune contrast in the real room light.

Before guests arrive:

- Start one session yourself, so the camera permission is granted.
- Turn the volume up, and turn off sleep and notifications.
- For a real lock-down, use the system: `chrome --kiosk http://localhost:4173`,
  Guided Access on iPad, or app pinning on Android. A web page cannot block
  Alt+Tab or the home gesture.
- On iPad, *Share > Add to Home Screen* also gets rid of the address bar.
- Saved PNGs land in the booth's own Downloads folder, not on the guest's phone.
  Guests can tap **See whole strip** and photograph the screen.

## Defaults I picked

| Decision | Default | Reason |
| --- | --- | --- |
| Countdown | 3-2-1 before **every** shot | Each shot has its own pose prompt, and people need time to regroup |
| Dithering | Atkinson, contrast 100% | Clean faces, and it uses less ink-heat than the others |
| Exposure | Automatic, per photo | Parties are dark |
| Paper | 58 mm | The most common cheap printer |
| Mirroring | Preview mirrored, photo not | Posing feels natural, and text on shirts reads correctly |
| Photo shape | 3:2 | Fits a group and keeps the strip near 30 cm (58 mm) or 40 cm (80 mm) |
| Capture screen | Plain white | Works as a fill light |
| PNG | 3x zoom, black and white only | 384 px wide gets blurred by chat apps. Width is 1152 or 1728 px |
| Idle reset | 30 s, warning in the last 10 | Adjustable from 5 to 300 |
| Order number | Counts up across reloads | The barcode is real Code 39 and scans |
| Language | Indonesian first, English below | Settings are English only |
| Event name | "Pesta Tanpa Nama" | "Party with no name", until you give it one |
| Kiosk mode | Off | Surprise fullscreen is rude |

All the jokes, poses and prices are in [`src/content.ts`](src/content.ts).

## Privacy

Photos exist only in memory and are dropped when the booth resets. Only a tap on
**Save** writes one to disk. The page's Content-Security-Policy blocks requests
to any other host, and an end-to-end test checks that a session sends nothing.
Local storage holds just the settings and the order counter.

## Tests

```sh
npm test                         # unit: ESC/POS bytes, dithering, receipt maths
npx playwright install chromium  # once
npm run test:e2e                 # full flow with a fake camera, about 90 s
```

The end-to-end tests run at laptop and tablet sizes, in Chromium only. Safari,
Firefox, a physical tablet and a physical printer have **not** been tested.

## Printing on paper

Not connected yet. Output goes through a `Printer` interface with a mock behind
it, plus a tested ESC/POS encoder. **[docs/PRINTING.md](docs/PRINTING.md)** compares
Web Serial, WebUSB and a Raspberry Pi, with code sketches and a way to test a
printer today using the `.bin` file from settings.

### Shopping list

**Buy one printer.** Whatever the brand, the listing must say:

- **ESC/POS** compatible (not "app only" pocket printers, which use private protocols)
- **203 dpi**, with **384 dots** per line (58 mm) or **576 dots** (80 mm)
- **USB**. Bluetooth-only models rule out most options

| | 58 mm | 80 mm (my pick for a party) |
| --- | --- | --- |
| Look for | Xprinter XP-58 class | Epson TM-T20 series, or an Xprinter-class 80 mm |
| Cutter | Usually none, tear by hand | Get one with an **auto-cutter** |
| Best for | Testing, small gatherings | Larger photos, faster, no queue at the tear bar |

**Also:**

- Paper rolls that match the width, ideally labelled BPA-free or phenol-free
  since guests handle it. A strip uses about 31 cm (58 mm) or 42 cm (80 mm), so a
  30 m roll of 58 mm gives roughly 95 strips and an 80 m roll of 80 mm about 190.
  Check the maximum roll diameter your printer takes.
- The printer's own power supply, if the listing sells it separately.
- USB cable, usually A-to-B. Add a USB-C adapter for a newer laptop or an Android tablet.
- **Only for an iPad, or to avoid Windows driver trouble:** a Raspberry Pi (any
  model with Wi-Fi), its power supply and a microSD card.

Nice to have: an external webcam at eye level, a small lamp, a speaker.

Thermal prints fade with heat and sunlight, so the PNG is the copy to keep.
